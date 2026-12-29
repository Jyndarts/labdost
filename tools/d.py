"""Tiny client for driver.py.  Usage:  python -I tools/d.py '<json command>' ['<json command>' ...]
'ui' results are printed compactly; 'net' shows only write attempts (bodies of PatientService calls hidden)."""
import json, sys, urllib.request
sys.stdout.reconfigure(encoding="utf-8")

def send(c):
    req = urllib.request.Request("http://127.0.0.1:8765", data=json.dumps(c).encode(), method="POST")
    return json.load(urllib.request.urlopen(req, timeout=180))

for arg in sys.argv[1:]:
    c = json.loads(arg); r = send(c)
    if not r["ok"]: print("ERROR:", r["error"]); continue
    res = r["result"]
    if c["cmd"] == "ui" and isinstance(res, dict) and "buttons" in res:
        if res.get("modals"): print("OPEN:", [m for m in res["modals"] if m.split(":")[1].strip()][:6])
        if res.get("tabs"): print("TABS:", res["tabs"])
        seen = set()
        for b in res["buttons"]:
            k = (b["text"], b["sel"])
            if k in seen: continue
            seen.add(k); print(f"  BTN  {b['text'][:50]:50} {b['sel'][:35]:35} {b['href'][:40]} {b['data'][:70]}")
        for i in res["inputs"]:
            print(f"  IN   {i['label'][:35]:35} {i['sel'][:35]:35} {i['type']:10} {'REQ' if i['required'] else '   '} {i.get('options') or ''}")
    elif c["cmd"] == "net":
        for e in res:
            if e["m"] != "GET":
                body = "(patient body hidden)" if "Patient" in e["url"] and not r["writes"] else e["body"][:300]
                print(f"  {e['m']} {e['url'][:90]}  [{e.get('kind')}, {'sent' if e['allowed'] else 'BLOCKED'}]  {body}")
    else:
        print(json.dumps(res, ensure_ascii=False, indent=1)[:6000] if not isinstance(res, str) else res[:6000])
