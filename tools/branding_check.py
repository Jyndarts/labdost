"""Branding flow on the LOCAL demo (http://127.0.0.1:3000). Sample data only.
Owner uploads a logo + colour + contact -> login page and top bar show them -> receptionist can't open the page -> SVG refused.
Usage: python -I tools/branding_check.py
"""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / ".session" / "ui"; OUT.mkdir(parents=True, exist_ok=True)
LAB = "http://127.0.0.1:3000"
PW = "labdost-demo-2026"
errors: list[str] = []


def shot(page, name):
    page.wait_for_timeout(500); page.screenshot(path=str(OUT / f"{name}.png"), full_page=True); print("saved", name)


def login(page, email):
    page.goto(f"{LAB}/l/demo/login")
    page.fill("#email", email); page.fill("#password", PW); page.click("button[type=submit]")
    page.wait_for_url(f"{LAB}/l/demo/")


with sync_playwright() as p:
    b = p.chromium.launch()

    # A sample logo (transparent PNG), drawn in the browser
    maker = b.new_page()
    maker.set_content("""<div id=l style="display:inline-flex;align-items:center;gap:10px;padding:8px 14px;font:700 34px system-ui;color:#6d28d9">
      <svg width=46 height=46 viewBox="0 0 24 24" fill="none" stroke="#6d28d9" stroke-width="2.2"><path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/></svg>Demo Diagnostics</div>""")
    logo_png = ROOT / ".session" / "sample-logo.png"
    maker.locator("#l").screenshot(path=str(logo_png), omit_background=True)
    svg = ROOT / ".session" / "evil.svg"; svg.write_text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')

    page = b.new_context(viewport={"width": 1366, "height": 860}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    login(page, "owner@demo.labdost.online")

    # Menu item exists for the owner
    page.get_by_role("button", name="Administration").click()
    page.get_by_role("menuitem", name="Lab branding").click()
    page.wait_for_url(f"{LAB}/l/demo/branding")

    # SVG is refused in the browser (and by the server, see the API tests)
    page.locator("input[type=file]").set_input_files(str(svg))
    expect(page.get_by_text("SVG isn’t allowed").first).to_be_visible()

    page.locator("input[type=file]").set_input_files(str(logo_png))
    expect(page.get_by_text("Logo updated")).to_be_visible()
    page.get_by_label("Colour #7c3aed").click()
    page.get_by_label("Phone").fill("041-1234567")
    page.get_by_label("Address").fill("Main Bazaar, Sample City")
    page.get_by_role("button", name="Save colour and contact details").click()
    expect(page.get_by_text("Branding saved")).to_be_visible()
    shot(page, "b1-branding-page")

    # The whole lab now uses the colour and logo
    page.goto(f"{LAB}/l/demo/"); page.wait_for_load_state("networkidle")
    expect(page.locator("header img")).to_be_visible()
    primary = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()")
    print("accent applied:", primary)
    assert primary == "#7c3aed", primary
    shot(page, "b2-dashboard-branded")

    # Login page (after log out) shows logo, colour and contact details
    page.get_by_role("button", name="Demo Owner").click(); page.get_by_role("menuitem", name="Log out").click()
    expect(page.get_by_alt_text("Demo Diagnostic Lab logo")).to_be_visible()
    expect(page.get_by_text("041-1234567 · Main Bazaar, Sample City")).to_be_visible()
    shot(page, "b3-login-branded")

    # Receptionist: no menu item, typed address shows No access, but sees the brand
    login(page, "reception@demo.labdost.online")
    page.goto(f"{LAB}/l/demo/branding"); expect(page.get_by_text("No access")).to_be_visible()
    shot(page, "b4-receptionist-no-access")

    # Mobile login
    m = b.new_context(viewport={"width": 390, "height": 844}).new_page()
    m.goto(f"{LAB}/l/demo/login"); expect(m.get_by_alt_text("Demo Diagnostic Lab logo")).to_be_visible(); shot(m, "b5-mobile-login")
    b.close()

print("ALL STEPS PASSED | page errors:", errors or "none")
