"""End-to-end money flow on the LOCAL servers (lab :3000 demo mode, superadmin :3001). Sample data only.
Lab owner sends a receipt -> superadmin verifies it, makes a private plan for the lab, grants invoices -> lab sees it all.
Needs .session/dev-admin-otp.txt (dev superadmin's otpauth link). Usage: python -I tools/admin_check.py
"""
import base64, hashlib, hmac, re, struct, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / ".session" / "ui"; OUT.mkdir(parents=True, exist_ok=True)
LAB, ADMIN = "http://127.0.0.1:3000", "http://127.0.0.1:3001"
SECRET = re.search(r"secret=([A-Z2-7]+)", (ROOT / ".session" / "dev-admin-otp.txt").read_text()).group(1)
REF = f"TXN-{int(time.time())}"
PLAN = f"City Hospital custom {int(time.time()) % 10000}"
errors: list[str] = []


def totp(secret: str) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    h = hmac.new(key, struct.pack(">Q", int(time.time()) // 30), hashlib.sha1).digest()
    o = h[-1] & 15
    return str((struct.unpack(">I", h[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000).zfill(6)


def shot(page, name):
    page.wait_for_timeout(400); page.screenshot(path=str(OUT / f"{name}.png"), full_page=True); print("saved", name)


def watch(page):
    page.on("pageerror", lambda e: errors.append(str(e)))


with sync_playwright() as p:
    b = p.chromium.launch()
    lab = b.new_context(viewport={"width": 1366, "height": 800}).new_page(); watch(lab)
    adm = b.new_context(viewport={"width": 1366, "height": 800}).new_page(); watch(adm)

    # 1. Lab owner sends a receipt for a renewal
    lab.goto(f"{LAB}/l/demo/login")
    lab.fill("#email", "owner@demo.labdost.online"); lab.fill("#password", "labdost-demo-2026"); lab.click("button[type=submit]")
    lab.wait_for_url(f"{LAB}/l/demo/")
    lab.goto(f"{LAB}/l/demo/subscription")
    lab.get_by_role("button", name="Renew").click()
    lab.fill("#ref", REF); lab.get_by_role("button", name="I have paid").click()
    expect(lab.get_by_text("Receipt sent")).to_be_visible()

    # 2. Superadmin: wrong code is refused, right code works
    adm.goto(ADMIN); shot(adm, "a1-admin-login")
    adm.fill("#ae", "admin@labdost.local"); adm.fill("#ap", "dev-admin-password-1"); adm.fill("#ac", "000000")
    adm.get_by_role("button", name="Log in").click(); expect(adm.get_by_text("Wrong email or password")).to_be_visible()
    adm.fill("#ac", totp(SECRET)); adm.get_by_role("button", name="Log in").click()
    adm.wait_for_url(f"{ADMIN}/payments")
    expect(adm.get_by_text(REF)).to_be_visible(); shot(adm, "a2-payments-waiting")
    adm.get_by_role("row", name=re.compile(REF)).get_by_role("button", name="Verify").click()
    shot(adm, "a3-verify-confirm")
    adm.get_by_role("button", name="Yes, money received").click()
    expect(adm.get_by_text("Verified: the plan")).to_be_visible()

    # 3. Private plan locked to the demo lab
    adm.goto(f"{ADMIN}/plans"); adm.get_by_role("button", name="New plan").click()
    adm.fill("#pn", PLAN)
    adm.get_by_label("Who can see it").select_option("private")
    adm.get_by_label("Price per month (Rs)").fill("1200")
    adm.get_by_role("button", name="Save plan").click(); expect(adm.get_by_text("Plan saved")).to_be_visible()
    adm.get_by_role("row", name=re.compile(PLAN)).get_by_role("button", name="Edit").click()
    adm.locator("select").filter(has_text="Choose a lab").select_option(label="Demo Diagnostic Lab (demo)")
    adm.get_by_role("button", name="Add", exact=True).click()
    expect(adm.get_by_label("Remove Demo Diagnostic Lab")).to_be_visible(); shot(adm, "a4-private-plan")
    adm.keyboard.press("Escape")

    # 4. Grant 50 invoices with a reason
    adm.goto(f"{ADMIN}/labs"); shot(adm, "a5-labs")
    adm.get_by_text("Demo Diagnostic Lab").first.click()
    adm.get_by_label("How many invoices").fill("50")
    adm.locator("form").filter(has_text="How many invoices").get_by_label("Reason").fill("Goodwill for testing")
    adm.get_by_role("button", name="Add 50").click(); expect(adm.get_by_text("Invoices adjusted")).to_be_visible()
    adm.get_by_role("tab", name="Invoice ledger").click(); shot(adm, "a6-lab-detail")

    # 5. Lab sees the result
    lab.goto(f"{LAB}/l/demo/subscription"); lab.wait_for_load_state("networkidle")
    expect(lab.get_by_text(PLAN)).to_be_visible(); expect(lab.get_by_text("Made for you").first).to_be_visible()
    shot(lab, "a7-lab-subscription-after")
    lab.get_by_role("tab", name="Payments").click(); expect(lab.get_by_text("Verified").first).to_be_visible()
    lab.get_by_role("tab", name="Invoice usage").click(); shot(lab, "a8-lab-ledger-after")

    # 6. Log out ends the admin session
    adm.get_by_role("button", name="Log out").click(); expect(adm.get_by_text("Only on this computer")).to_be_visible()
    # 7. Lab log out returns to the login page, and a reload doesn't log back in
    lab.get_by_role("button", name="Demo Owner").click(); lab.get_by_role("menuitem", name="Log out").click()
    expect(lab.get_by_text("Staff login")).to_be_visible()
    lab.goto(f"{LAB}/l/demo/subscription"); expect(lab.get_by_text("Staff login")).to_be_visible()
    b.close()

print("ALL STEPS PASSED", "| page errors:", errors or "none")
