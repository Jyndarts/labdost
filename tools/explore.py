"""Read-only crawler for the PMS app, using the session saved by login.py.

Safety rules built in:
  * Every non-GET request (POST/PUT/PATCH/DELETE) is BLOCKED and logged, so
    nothing in the real account can be created, changed or deleted, and no
    invoice quota is used. Blocked calls are still useful: they show the API.
  * No record data is saved. For each page we keep only its STRUCTURE:
    title, headings, menu links, buttons, form field labels/names and table
    column headers. Table cells and input values are never read.
  * Screenshots are taken with table bodies and input values blurred.
  * Logout/delete-looking links are never followed.

Usage:  python -I tools/explore.py [max_pages]
Output: research/raw/pages.json, research/raw/network.json, research/raw/shots/*.png
"""
import json, re, sys
from pathlib import Path
from urllib.parse import urlparse, urljoin
from playwright.sync_api import sync_playwright

BASE = "https://acdl.pmsapp.cloud"
ROOT = Path(__file__).resolve().parent.parent
STATE = ROOT / ".session" / "state.json"
OUT = ROOT / "research" / "raw"
SHOTS = OUT / "shots"
SHOTS.mkdir(parents=True, exist_ok=True)
MAX_PAGES = int(sys.argv[1]) if len(sys.argv) > 1 else 150
SEED_MODE = len(sys.argv) > 2 and sys.argv[2] == "seeds"
SUFFIX = "_seeds" if SEED_MODE else ""

SKIP = re.compile(r"logout|signout|delete|remove|cancel|void|send|sms|whatsapp|email|print|approve|verify|mark|pay|refund|lock|reset|generate|download|export|/Account/|\.(pdf|xlsx?|csv|zip)$", re.I)
# Record-detail pages (with an id) are sampled only once per path, so we learn
# the screen layout without walking through every patient.
ID_QS = re.compile(r"[?&](id|patientId|invoiceId)=", re.I)

BLUR_CSS = """
tbody td, tbody td *, input, textarea, select, .select2-selection__rendered,
.kt-user-card, .symbol, [class*='user'] img { filter: blur(6px) !important; }
"""

DETAIL_CSS = """
.app-content *, .content *, main * { color: transparent !important; text-shadow: 0 0 9px rgba(0,0,0,.55) !important; }
.app-content label, .app-content th, .app-content .btn, .app-content .card-title, .app-content .nav-link,
main label, main th, main .btn { color: #333 !important; text-shadow: none !important; }
"""

STRUCTURE_JS = r"""
() => {
  const txt = e => (e.innerText || e.value || e.getAttribute('title') || e.getAttribute('aria-label') || '').trim().replace(/\s+/g,' ').slice(0,80);
  const uniq = a => [...new Set(a.filter(Boolean))];
  const labelFor = el => {
    if (el.id) { const l = document.querySelector(`label[for="${el.id}"]`); if (l) return txt(l); }
    const p = el.closest('.form-group, .mb-3, .fv-row, div'); const l = p && p.querySelector('label');
    return l ? txt(l) : (el.getAttribute('placeholder') || '');
  };
  return {
    title: document.title,
    headings: uniq([...document.querySelectorAll('h1,h2,h3,h4,.card-title,.modal-title')].map(txt)),
    menu: uniq([...document.querySelectorAll('.menu a[href], aside a[href], nav a[href], #kt_aside a[href], #kt_header a[href]')]
            .map(a => JSON.stringify({text: txt(a), href: a.getAttribute('href')}))).map(JSON.parse),
    links: uniq([...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))),
    buttons: uniq([...document.querySelectorAll('button, a.btn, input[type=submit], input[type=button]')].map(txt)),
    fields: [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].map(el => ({
      tag: el.tagName.toLowerCase(), type: el.type || '', name: el.name || el.id || '', label: labelFor(el).slice(0,60),
      required: el.required || el.getAttribute('data-val-required') ? true : false,
      options: el.tagName === 'SELECT' && el.options.length <= 25 ? [...el.options].map(o => o.text.trim()).slice(0,25) : undefined,
    })),
    tables: [...document.querySelectorAll('table')].map(t => ({
      id: t.id || '', columns: [...t.querySelectorAll('thead th')].map(txt), rowCount: t.querySelectorAll('tbody tr').length,
    })),
    modals: uniq([...document.querySelectorAll('.modal')].map(m => m.id + ': ' + txt(m.querySelector('.modal-title') || m))),
    scripts: uniq([...document.querySelectorAll('script[src]')].map(s => s.getAttribute('src').split('?')[0])),
  };
}
"""

network, blocked = [], []

def norm(href, current):
    if not href or href.startswith(("#", "javascript", "mailto", "tel", "data:")):
        return None
    u = urljoin(current, href)
    pu = urlparse(u)
    if pu.netloc != urlparse(BASE).netloc or not pu.path.lower().startswith("/app") or SKIP.search(pu.path + "?" + pu.query):
        return None
    return u.split("#")[0]

def main():
    if not STATE.exists():
        sys.exit("No session. Run tools/login.py first.")
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(storage_state=str(STATE), viewport={"width": 1440, "height": 900})

        def guard(route, request):
            if request.method != "GET":
                blocked.append({"method": request.method, "url": request.url,
                                "post_keys": list(_keys(request.post_data))})
                return route.abort()
            return route.continue_()
        ctx.route("**/*", guard)

        def on_response(resp):
            r = resp.request
            if r.resource_type in ("xhr", "fetch", "document"):
                network.append({"method": r.method, "url": r.url.split("?")[0],
                                "query_keys": sorted(dict(q.split("=",1) for q in urlparse(r.url).query.split("&") if "=" in q).keys()),
                                "status": resp.status, "type": r.resource_type,
                                "content_type": resp.headers.get("content-type", "")})
        ctx.on("response", on_response)

        page = ctx.new_page()
        queue, seen, seen_id_paths, pages = ([BASE + l.strip() for l in (ROOT/"tools"/"seeds.txt").read_text().splitlines() if l.strip()] if SEED_MODE else [f"{BASE}/App/PatientInvoice", f"{BASE}/App"]), set(), set(), []
        while queue and len(pages) < MAX_PAGES:
            url = queue.pop(0)
            if url in seen:
                continue
            seen.add(url)
            path = urlparse(url).path
            if ID_QS.search(url):
                if path in seen_id_paths:
                    continue
                seen_id_paths.add(path)
            try:
                page.goto(url, wait_until="networkidle", timeout=45_000)
            except Exception as e:
                pages.append({"url": url, "error": str(e)[:200]}); continue
            if "/Account/Login" in page.url:
                sys.exit("Session expired. Run tools/login.py again.")
            s = page.evaluate(STRUCTURE_JS)
            s["url"], s["path"] = page.url, urlparse(page.url).path
            is_detail = bool(ID_QS.search(url)) or bool(re.search(r"/\d+$", path))
            if is_detail:
                s["headings"], s["modals"] = ["<detail page: text withheld>"], []
                page.add_style_tag(content=DETAIL_CSS)
            page.add_style_tag(content=BLUR_CSS)
            shot = re.sub(r"[^A-Za-z0-9]+", "_", s["path"]).strip("_") or "home"
            page.screenshot(path=str(SHOTS / f"{len(pages):03d}_{shot[:60]}{SUFFIX}.png"), full_page=True)
            pages.append(s)
            print(f"[{len(pages):3d}] {s['path']}  — {s['title']}", flush=True)
            for href in ([] if SEED_MODE else s["links"]):
                n = norm(href, page.url)
                if n and n not in seen:
                    queue.append(n)
        browser.close()

    (OUT / f"pages{SUFFIX}.json").write_text(json.dumps(pages, indent=1, ensure_ascii=False), encoding="utf-8")
    dedup = {(n["method"], n["url"]): n for n in network}
    (OUT / f"network{SUFFIX}.json").write_text(json.dumps({"calls": list(dedup.values()), "blocked_writes": blocked},
                                                 indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"\nDone: {len(pages)} pages, {len(dedup)} distinct calls, {len(blocked)} writes blocked.")

def _keys(post):
    """Only the NAMES of posted fields, never their values."""
    if not post:
        return []
    try:
        d = json.loads(post)
        return d.keys() if isinstance(d, dict) else []
    except Exception:
        return [kv.split("=")[0] for kv in post.split("&") if "=" in kv]

if __name__ == "__main__":
    main()
