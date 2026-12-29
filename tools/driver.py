"""Interactive browser driver for step-by-step exploration.
Keeps one logged-in browser open and takes commands over local HTTP (127.0.0.1:8765 only).

SAFETY: non-GET requests are BLOCKED unless writes are switched on with {"cmd":"writes","on":true}.
Every request that tries to write is logged (allowed or blocked).

Commands (POST JSON):
  goto {url}                  click {sel} | {text}          fill {sel, value}
  select {sel, value|label}   press {key}                   wait {ms}
  snap {name}  (always blurred)     ui {scope?}  -> visible buttons/links/inputs/menus in scope
  html {sel}  -> outerHTML (trimmed)        eval {js}       writes {on}
  net  -> requests since last 'net' call    dialogs -> JS alert/confirm texts seen
"""
import json, re, time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "research" / "raw" / "invoice" / "shots"
SHOTS.mkdir(parents=True, exist_ok=True)
# Blur is MANDATORY (no off switch): table cells always; when a modal/popup is open, everything behind it too.
# POSTs that only READ (modal HTML, dropdown lists, getters) are allowed; anything that looks like a change is not.
SAFE_POST = re.compile(r"(Modal|DD|^Get\w*|^Find\w*|List$|^TestDetailForIds$|^Count\w*|^Check\w*|Detail$)", re.I)
UNSAFE = re.compile(r"(Create(?!Modal)|Add(?!Edit\w*Modal)|Update|Save|Delete|Remove|Send|Clear|Set|Change|Reset|Approve|Mark)", re.I)
BLUR = "tbody tr:not(.demo-keep) td, tbody tr:not(.demo-keep) td * { filter: blur(7px) !important; }"
BLUR_BEHIND_MODAL = ".modal-backdrop.show { background:#000 !important; opacity:.93 !important; }"

UI_JS = r"""
(scope) => {
  const root = scope ? document.querySelector(scope) : document;
  if (!root) return {error: 'scope not found'};
  const vis = e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length) && getComputedStyle(e).visibility !== 'hidden';
  const t = e => (e.innerText || e.value || e.getAttribute('title') || e.getAttribute('aria-label') || e.getAttribute('data-original-title') || '').trim().replace(/\s+/g,' ').slice(0,90);
  const lab = el => { if (el.id) { const l = document.querySelector(`label[for="${el.id}"]`); if (l) return t(l); }
                      const p = el.closest('.form-group,.mb-3,.fv-row,.col,.col-md-6,.col-md-4,.col-md-3,td,div'); const l = p && p.querySelector('label'); return l ? t(l) : (el.placeholder||''); };
  const sel = e => e.id ? '#' + e.id : (e.name ? `${e.tagName.toLowerCase()}[name="${e.name}"]` : '');
  return {
    modals: [...document.querySelectorAll('.modal.show, .swal2-popup, .sweet-alert, .dropdown-menu.show')].map(m => (m.id||m.className.split(' ')[0]) + ': ' + t(m.querySelector('.modal-title, h2, .swal2-title') || m).slice(0,80)),
    buttons: [...root.querySelectorAll('button, a.btn, .btn, input[type=submit], input[type=button], a.dropdown-item, a.menu-link, [onclick]')].filter(vis)
              .map(e => ({text: t(e), sel: sel(e), cls: (e.className||'').toString().slice(0,60), href: e.getAttribute('href')||'', data: [...e.attributes].filter(a=>a.name.startsWith('data-')).map(a=>a.name+'='+a.value.slice(0,40)).join(' ')}))
              .filter(b => b.text || b.sel),
    inputs: [...root.querySelectorAll('input:not([type=hidden]), select, textarea')].filter(vis).map(e => ({
              label: lab(e).slice(0,50), sel: sel(e), type: e.type||e.tagName.toLowerCase(), required: !!(e.required || e.getAttribute('data-val-required')),
              options: e.tagName==='SELECT' ? [...e.options].map(o=>o.text.trim()).slice(0,30) : undefined })),
    tabs: [...root.querySelectorAll('.nav-tabs a, .nav-link, [role=tab]')].filter(vis).map(t),
  };
}
"""

class Driver:
    def __init__(self):
        self.p = sync_playwright().start()
        self.b = self.p.chromium.launch(headless=False)
        self.ctx = self.b.new_context(storage_state=str(ROOT / ".session" / "state.json"),
                                      viewport={"width": 1440, "height": 900}, accept_downloads=True)
        self.writes, self.netlog, self.dialogs = False, [], []
        self.ctx.route("**/*", self.guard)
        self.page = self.ctx.new_page()
        self.page.on("dialog", lambda d: (self.dialogs.append(f"{d.type}: {d.message}"), d.dismiss()))
        self.page.on("response", self.on_resp)
        self.page.on("popup", lambda pg: self.dialogs.append(f"popup opened: {pg.url}"))
        self.page.on("download", lambda d: self.dialogs.append(f"download: {d.suggested_filename}"))

    def guard(self, route, req):
        if req.method != "GET" and "signalr" not in req.url and "cdn-cgi" not in req.url:
            last = req.url.split("?")[0].rstrip("/").rsplit("/", 1)[-1]
            # '...Modal' endpoints only return a popup's HTML in this app (ABP ModalManager) -> read-only
            read_only = last.endswith("Modal") or (bool(SAFE_POST.search(last)) and not UNSAFE.search(last))
            entry = {"m": req.method, "url": req.url.replace("https://acdl.pmsapp.cloud", ""), "body": (req.post_data or "")[:1500],
                     "allowed": self.writes or read_only, "kind": "read-post" if read_only else "WRITE"}
            self.netlog.append(entry)
            pms = req.url.startswith("https://acdl.pmsapp.cloud/")
            entry["allowed"] = pms and (self.writes or read_only)
            if not entry["allowed"]:   # writes only ever reach the PMS site, never third parties
                return route.abort()
        elif req.method != "GET":
            return route.abort()
        return route.continue_()

    def on_resp(self, r):
        q = r.request
        if q.resource_type in ("xhr", "fetch", "document") and q.method == "GET":
            self.netlog.append({"m": "GET", "url": q.url.replace("https://acdl.pmsapp.cloud", "")[:200], "status": r.status})

    def run(self, c):
        pg, cmd = self.page, c["cmd"]
        if cmd == "goto": pg.goto(c["url"], wait_until="networkidle", timeout=60_000); return {"url": pg.url, "title": pg.title()}
        if cmd == "click":
            loc = pg.locator(c["sel"]) if "sel" in c else pg.get_by_text(c["text"], exact=c.get("exact", False))
            loc.nth(c.get("nth", 0)).click(timeout=15_000, force=c.get("force", False))
            pg.wait_for_timeout(c.get("after", 1500)); return {"url": pg.url}
        if cmd == "fill": pg.locator(c["sel"]).nth(c.get("nth", 0)).fill(c["value"]); return "ok"
        if cmd == "type": pg.locator(c["sel"]).nth(c.get("nth", 0)).press_sequentially(c["value"], delay=60); pg.wait_for_timeout(c.get("after", 1200)); return "ok"
        if cmd == "select":
            kw = {"label": c["label"]} if "label" in c else {"value": c["value"]}
            pg.locator(c["sel"]).nth(c.get("nth", 0)).select_option(**kw); pg.wait_for_timeout(800); return "ok"
        if cmd == "press": pg.keyboard.press(c["key"]); pg.wait_for_timeout(800); return "ok"
        if cmd == "wait": pg.wait_for_timeout(c["ms"]); return "ok"
        if cmd == "snap":
            # only rows of OUR dummy patient stay readable; every other row is blurred
            # a row stays readable only if it is the DEMO patient's row, or it sits inside an open popup about the DEMO patient
            pg.evaluate("""() => { const D = /DEMO TEST - DO NOT PROCESS/;
              document.querySelectorAll('tbody tr').forEach(r => { const m = r.closest('.modal.show');
                r.classList.toggle('demo-keep', D.test(r.innerText) || (!!m && D.test(m.innerText))); }); }""")
            pg.add_style_tag(content=BLUR); pg.add_style_tag(content=BLUR_BEHIND_MODAL)
            path = SHOTS / f"{c['name']}.png"; pg.screenshot(path=str(path), full_page=c.get("full", False)); return str(path)
        if cmd == "ui": return pg.evaluate(UI_JS, c.get("scope"))
        if cmd == "html":
            h = pg.locator(c["sel"]).nth(c.get("nth", 0)).evaluate("e => e.outerHTML")
            h = re.sub(r"\s+", " ", h); return h[: c.get("max", 6000)]
        if cmd == "text": return pg.locator(c["sel"]).nth(c.get("nth", 0)).inner_text()[: c.get("max", 4000)]
        if cmd == "eval": return pg.evaluate(c["js"])
        if cmd == "writes": self.writes = bool(c["on"]); return {"writes": self.writes}
        if cmd == "net": out, self.netlog = self.netlog, []; return out
        if cmd == "dialogs": out, self.dialogs = self.dialogs, []; return out
        if cmd == "save": self.ctx.storage_state(path=str(ROOT / ".session" / "state.json")); return "saved"
        return {"error": "unknown cmd"}

D = None
class H(BaseHTTPRequestHandler):
    def do_POST(self):
        c = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        try: res = {"ok": True, "result": D.run(c), "writes": D.writes}
        except Exception as e: res = {"ok": False, "error": str(e)[:800], "writes": D.writes}
        body = json.dumps(res, ensure_ascii=False, indent=1).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass

if __name__ == "__main__":
    D = Driver()
    print("driver ready on 127.0.0.1:8765", flush=True)
    HTTPServer(("127.0.0.1", 8765), H).serve_forever()
