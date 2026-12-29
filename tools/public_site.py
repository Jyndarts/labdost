"""Crawls PUBLIC pages as an anonymous visitor (no login, no session):
  - the lab's white-labelled website  (acdl.pmsapp.cloud, outside /App and /Account)
  - the vendor's marketing site       (pmsapp.cloud)
Saves per page: nav, headings, section text (trimmed), forms + fields, images, scripts,
plus a full-page screenshot. GET only; forms are never submitted.
Usage: python -I tools/public_site.py   -> research/raw/public/"""
import json, re, sys
from pathlib import Path
from urllib.parse import urlparse, urljoin
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "research" / "raw" / "public"
(OUT / "shots").mkdir(parents=True, exist_ok=True)
START = ["https://acdl.pmsapp.cloud/", "https://pmsapp.cloud/"]
HOSTS = {"acdl.pmsapp.cloud", "pmsapp.cloud", "www.pmsapp.cloud"}
SKIP = re.compile(r"/app|/account|logout|\.(pdf|apk|zip|xlsx?|png|jpe?g|svg|webp)$", re.I)
MAX = int(sys.argv[1]) if len(sys.argv) > 1 else 60

JS = r"""
() => {
  const t = e => (e.innerText || '').trim().replace(/\s+/g, ' ');
  const uniq = a => [...new Set(a.filter(Boolean))];
  return {
    title: document.title,
    meta: document.querySelector('meta[name=description]')?.content || '',
    nav: uniq([...document.querySelectorAll('nav a, header a, .navbar a, .menu a')].map(a => t(a) + ' -> ' + a.getAttribute('href'))),
    headings: [...document.querySelectorAll('h1,h2,h3,h4')].map(h => h.tagName + ': ' + t(h)).filter(x => x.length > 4).slice(0, 80),
    text: t(document.body).slice(0, 6000),
    forms: [...document.querySelectorAll('form')].map(f => ({
      action: f.getAttribute('action'), method: f.getAttribute('method'), id: f.id,
      fields: [...f.querySelectorAll('input,select,textarea,button')].map(i => [i.tagName, i.type, i.name || i.id, i.placeholder || t(i)].join('|')) })),
    images: uniq([...document.querySelectorAll('img')].map(i => i.getAttribute('src'))).slice(0, 40),
    links: uniq([...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))),
    scripts: uniq([...document.querySelectorAll('script[src]')].map(s => s.getAttribute('src').split('?')[0])),
  };
}
"""

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1440, "height": 900})   # anonymous: no storage_state
    ctx.route("**/*", lambda r, q: r.abort() if q.method != "GET" else r.continue_())
    page = ctx.new_page()
    queue, seen, pages = list(START), set(), []
    while queue and len(pages) < MAX:
        url = queue.pop(0).split("#")[0]
        if url in seen: continue
        seen.add(url)
        try:
            page.goto(url, wait_until="networkidle", timeout=45_000)
        except Exception as e:
            pages.append({"url": url, "error": str(e)[:150]}); continue
        d = page.evaluate(JS); d["url"] = page.url
        name = re.sub(r"[^A-Za-z0-9]+", "_", urlparse(page.url).netloc + urlparse(page.url).path).strip("_")[:80]
        page.screenshot(path=str(OUT / "shots" / f"{len(pages):02d}_{name}.png"), full_page=True)
        pages.append(d)
        print(f"[{len(pages):2d}] {page.url}  — {d['title']}", flush=True)
        for h in d["links"]:
            u = urljoin(page.url, h)
            pu = urlparse(u)
            if pu.scheme.startswith("http") and pu.netloc in HOSTS and not SKIP.search(pu.path) and u.split("#")[0] not in seen:
                queue.append(u)
    b.close()
(OUT / "pages.json").write_text(json.dumps(pages, indent=1, ensure_ascii=False), encoding="utf-8")
print("done", len(pages))
