"""Clicks through the LOCAL Labdost demo (http://127.0.0.1:3000) and saves screenshots.
Sample data only; never points at PMS or any real lab.
Usage: python -I tools/ui_check.py [base_url]
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000"
OUT = Path(__file__).resolve().parent.parent / ".session" / "ui"
OUT.mkdir(parents=True, exist_ok=True)
PW = "labdost-demo-2026"
errors: list[str] = []


def shot(page, name):
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
    print("saved", name)


def login(page, email):
    page.goto(f"{BASE}/l/demo/login")
    page.fill("#email", email)
    page.fill("#password", PW)
    page.click("button[type=submit]")
    page.wait_for_url(f"{BASE}/l/demo/")


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1366, "height": 800})
    page = ctx.new_page()
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(BASE); shot(page, "01-home")
    page.goto(f"{BASE}/signup"); shot(page, "02-signup")
    page.goto(f"{BASE}/l/demo/login"); shot(page, "03-login")

    # Wrong password shows a friendly message
    page.fill("#email", "owner@demo.labdost.online"); page.fill("#password", "wrong-password")
    page.click("button[type=submit]"); page.wait_for_selector("text=Wrong email or password"); shot(page, "04-login-error")

    login(page, "owner@demo.labdost.online"); shot(page, "05-dashboard")
    for path, name in [("branches", "06-branches"), ("staff", "07-staff"), ("roles", "08-roles"),
                       ("subscription", "09-subscription"), ("history", "11-history"), ("invoices", "12-coming-soon")]:
        page.goto(f"{BASE}/l/demo/{path}"); page.wait_for_load_state("networkidle"); shot(page, name)

    page.goto(f"{BASE}/l/demo/subscription"); page.get_by_role("tab", name="Invoice usage").click(); shot(page, "10-subscription-usage")
    page.get_by_role("tab", name="Plans").click(); page.get_by_role("button", name="Renew").click(); shot(page, "10b-pay-dialog")
    page.keyboard.press("Escape")

    page.goto(f"{BASE}/l/demo/roles"); page.get_by_role("button", name="Edit").first.click(); shot(page, "13-role-edit")
    page.keyboard.press("Escape")

    # Dark mode
    page.goto(f"{BASE}/l/demo/"); page.get_by_label("Switch light/dark").click(); shot(page, "14-dashboard-dark")
    page.get_by_label("Switch light/dark").click()

    # A receptionist must NOT see Administration
    ctx2 = b.new_context(viewport={"width": 1366, "height": 800}); p2 = ctx2.new_page()
    login(p2, "reception@demo.labdost.online"); shot(p2, "15-receptionist")
    print("receptionist sees Administration:", p2.get_by_text("Administration").count() > 0)
    p2.goto(f"{BASE}/l/demo/staff"); p2.wait_for_load_state("networkidle"); shot(p2, "16-receptionist-staff-url")

    # Phone size
    ctx3 = b.new_context(viewport={"width": 390, "height": 844}); p3 = ctx3.new_page()
    login(p3, "owner@demo.labdost.online"); shot(p3, "17-mobile-dashboard")

    b.close()

print("console errors:", errors or "none")
