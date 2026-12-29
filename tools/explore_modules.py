"""Read-only tour of modules (reports, settings, admin...) via driver.py (must be running).
For each page: capture filters, buttons, table COLUMN HEADERS (never rows), export buttons.
For each listed button: click it, capture the popup's labels, fields, options, radio groups,
permission trees and table headers, then close it. Writes stay OFF the whole time.
Usage: python -I tools/explore_modules.py  -> research/raw/modules/modules.json"""
import json, sys, urllib.request
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "research" / "raw" / "modules"; OUT.mkdir(parents=True, exist_ok=True)
B = "https://acdl.pmsapp.cloud"

def d(c):
    r = urllib.request.Request("http://127.0.0.1:8765", data=json.dumps(c).encode(), method="POST")
    return json.load(urllib.request.urlopen(r, timeout=180))

PAGE_JS = r"""() => {
  const vis = e => !!(e.offsetWidth || e.offsetHeight);
  const t = e => (e.innerText || e.value || e.getAttribute('title') || e.getAttribute('placeholder') || '').trim().replace(/\s+/g,' ').slice(0,70);
  const root = document.querySelector('#kt_app_content, .app-content, main') || document.body;
  return {
    title: (root.querySelector('h1,h3,.page-heading,.card-title')||{}).innerText || document.title,
    buttons: [...new Set([...root.querySelectorAll('button,.btn,a.btn')].filter(vis).map(t).filter(Boolean))],
    filters: [...root.querySelectorAll('input:not([type=hidden]),select')].filter(e => vis(e) || e.tagName==='SELECT').filter(e => !e.closest('tbody') && !e.closest('.modal')).map(e => ({
      id: e.id || e.name, ph: e.placeholder || '', type: e.type,
      label: (e.closest('label') || {}).innerText || (e.id && document.querySelector(`label[for="${e.id}"]`)?.innerText) || '',
      options: e.tagName==='SELECT' ? [...e.options].map(o=>o.text.trim()).filter(Boolean).slice(0,20) : undefined })),
    columns: [...root.querySelectorAll('table')].filter(tb => !tb.closest('.modal')).map(tb => [...tb.querySelectorAll('thead th')].map(th => th.innerText.trim()).filter(Boolean)),
    summary_labels: [...root.querySelectorAll('.card .fs-6, .card .fw-bold, tfoot th, .summary span, .card-body h4, .card-body h5')].filter(vis).map(e=>e.innerText.trim()).filter(x=>x && x.length<40 && !/\d{3,}/.test(x)).slice(0,30),
  };
}"""

MODAL_JS = r"""() => {
  const ms = [...document.querySelectorAll('.modal.show')]; const m = ms[ms.length-1]; if (!m) return {none:true, swal: [...document.querySelectorAll('.swal2-popup')].map(e=>e.innerText.slice(0,200))};
  const t = e => (e.innerText || '').trim().replace(/\s+/g,' ');
  const lab = el => { if (el.id) { const l = m.querySelector(`label[for="${el.id}"]`); if (l) return t(l); }
     const p = el.closest('.form-group,.mb-3,.mb-5,.fv-row,.col,[class*=col-],td,tr,li,div'); const l = p && p.querySelector('label,span.fw-bold,.form-label'); return l ? t(l).slice(0,50) : (el.placeholder||''); };
  const radios = {}; m.querySelectorAll('input[type=radio]').forEach(r => { (radios[r.name] ||= []).push((lab(r)||r.value).slice(0,40) + '=' + r.value); });
  return {
    id: m.id, title: t(m.querySelector('.modal-title') || m).slice(0,80),
    labels: [...new Set([...m.querySelectorAll('label, .form-label, h4, h5, h6, th, .fw-bolder, .section-title')].map(t).filter(x => x && x.length < 60))].slice(0,120),
    fields: [...m.querySelectorAll('input:not([type=hidden]):not([type=radio]),select,textarea')].map(e => ({ name: e.name || e.id, type: e.type, label: lab(e),
       options: e.tagName==='SELECT' ? [...e.options].map(o=>o.text.trim()).filter(Boolean).slice(0,25) : undefined })).slice(0,150),
    radios,
    tree: [...m.querySelectorAll('.jstree-anchor, [role=treeitem] > a, .permission-tree li > span')].map(a => ('  '.repeat(Math.max(0,(a.closest('li')?.getAttribute('aria-level')||1)-1))) + t(a)).slice(0,400),
    buttons: [...new Set([...m.querySelectorAll('button,.btn')].map(t).filter(Boolean))],
    tabs: [...m.querySelectorAll('.nav-link,[role=tab]')].map(t).filter(Boolean),
  };
}"""

# (page path, [buttons/selectors to open, each captured then closed])
PLAN = [
  ("/Dashboard", []),
  ("/App/Reports/CashFlowReport", []), ("/App/Reports/CashFlowSummary", []), ("/App/Reports/LabsReport", []),
  ("/App/Reports/OutsourceTestReport", []), ("/App/Reports/RefferalsReport", []),
  ("/App/Reports/TestPerformanceReport", []), ("/App/Reports/TATReport", []),
  ("/app/PatientInvoice", ["#btnExportResults"]),
  ("/App/OrganizationUnits/TenantOrganisations", ["text=Create", "text=Add member", "text=Add role"]),
  ("/app/Referral", ["text=Create new referral"]),
  ("/app/TestRateList", ["text=Create new list", "text=Add Discount"]),
  ("/app/Test", ["text=Medicine List", "text=Create Profile", "text=Add New Test"]),
  ("/app/Test/Departments", ["text=Create new department"]),
  ("/app/Stock", ["text=Create Stock"]),
  ("/app/DailyExpense", ["text=Create new expense"]),
  ("/App/Ledgers", []),
  ("/app/Emails", ["text=Create new contact"]),
  ("/app/SmsCampaign", ["text=Create Campaign"]),
  ("/Users", ["text=Create"]),
  ("/Roles", ["text=Create", "text=Permissions Filter"]),
  ("/App/Notifications", ["text=Notification Settings"]),
  ("/app/Subscription", ["text=Payment history"]),
  ("/Users/profile", []), ("/Users/ChangePassword", []),
  # header gear settings (open from any page)
  ("/app/PatientInvoice", ["#btnLayoutPatientFormSetting", "#btnLayoutInvoiceSetting", "#btnLayoutReportFormatSetting",
                           "#btnLayoutStickerSetting", "#btnLayoutAccountSetting"]),
]

results = []
d({"cmd": "writes", "on": False})
for path, opens in PLAN:
    r = d({"cmd": "goto", "url": B + path})
    page = d({"cmd": "eval", "js": f"({PAGE_JS})()"}).get("result")
    entry = {"path": path, "page": page, "popups": []}
    for o in opens:
        d({"cmd": "net"})
        if o.startswith("#"):
            # header gear items live in a closed dropdown: trigger their click handler directly
            c = d({"cmd": "eval", "js": f"(()=>{{const e=document.querySelector('{o}'); if(!e) return 'missing'; e.click(); return 'ok'}})()"})
            d({"cmd": "wait", "ms": 3500})
        else:
            c = d({"cmd": "click", "text": o[5:], "exact": True, "after": 3500})
        info = d({"cmd": "eval", "js": f"({MODAL_JS})()"}).get("result")
        net = [n for n in d({"cmd": "net"}).get("result", []) if n["m"] != "GET"]
        safe = os_name = o.replace("#", "").replace("text=", "").replace(" ", "_")[:30]
        d({"cmd": "snap", "name": f"mod_{path.strip('/').replace('/', '_')}_{safe}"})
        entry["popups"].append({"open": o, "click": c.get("result") or c.get("error", "")[:120], "popup": info,
                                "calls": [f"{n['m']} {n['url'][:80]} [{'sent' if n['allowed'] else 'BLOCKED'}]" for n in net]})
        d({"cmd": "press", "key": "Escape"}); d({"cmd": "eval", "js": "document.querySelectorAll('.modal.show [data-bs-dismiss=modal]').forEach(b=>b.click()); 1"})
    d({"cmd": "snap", "name": f"mod_{path.strip('/').replace('/', '_')}"})
    results.append(entry)
    print(f"{path:48} popups={len(opens)} cols={[len(c) for c in (page or {}).get('columns', [])]}", flush=True)

(OUT / "modules.json").write_text(json.dumps(results, indent=1, ensure_ascii=False), encoding="utf-8")
print("saved", OUT / "modules.json")
