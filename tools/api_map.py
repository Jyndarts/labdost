"""Builds a map of the app's API and hidden screens from METADATA only:
  1. /AbpServiceProxies/GetAll  -> every app service + method name + HTTP verb
  2. each page script (view-resources) -> URL routes and service calls it uses
Only names/routes are saved, never record data. GET requests only.
Output: research/raw/api_map.json"""
import json, re
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "https://acdl.pmsapp.cloud"
ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "research" / "raw"
pages = json.loads((RAW / "pages.json").read_text(encoding="utf-8"))
scripts = sorted({s for p in pages for s in p.get("scripts", []) if "view-resources" in s or s.startswith("/js/")})

# routes written with or without a leading slash, e.g. 'App/PatientInvoice/AddResult' or "/app/print/x"
ROUTE = re.compile(r"""['"`]/?((?:app|App|Dashboard|Users|Roles|Print|print)/[A-Za-z0-9_/\-]+)""")
SVC = re.compile(r"abp\.services\.app\.(\w+)\.(\w+)")

with sync_playwright() as p:
    b = p.chromium.launch()
    req = b.new_context(storage_state=str(ROOT / ".session" / "state.json")).request
    proxies = req.get(f"{BASE}/AbpServiceProxies/GetAll").text()
    # each proxied method is its own abp.ajax({...}) block: split on it, read url + verb inside
    services = {}
    for block in proxies.split("abp.ajax(")[1:]:
        u = re.search(r"api/services/app/(\w+)/(\w+)", block)
        v = re.search(r"type:\s*['\"](\w+)['\"]", block)
        if u:
            services.setdefault(u.group(1), set()).add(f"{v.group(1) if v else 'GET'} {u.group(2)}")
    page_refs = {}
    for s in scripts:
        js = req.get(BASE + s).text()
        page_refs[s] = {"routes": sorted({"/" + r for r in ROUTE.findall(js)}),
                        "service_calls": sorted({f"{a}.{m}" for a, m in SVC.findall(js)})}
    b.close()

out = {"services": {k: sorted(v) for k, v in sorted(services.items())}, "page_refs": page_refs}
(RAW / "api_map.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
print(f"services: {len(services)}, methods: {sum(len(v) for v in services.values())}, scripts: {len(page_refs)}")
