"""Opens a visible browser at the PMS login page. The user logs in by hand;
once the app leaves the login page, the session (cookies) is saved to
.session/state.json so the exploration scripts can reuse it.
The password never passes through this script or the chat."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "https://acdl.pmsapp.cloud"
STATE = Path(__file__).resolve().parent.parent / ".session" / "state.json"
STATE.parent.mkdir(exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=False)
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    page.goto(f"{BASE}/Account/Login")
    print("Waiting for you to log in (up to 10 minutes)...", flush=True)
    page.wait_for_url(lambda u: "/Account/Login" not in u, timeout=600_000)
    page.wait_for_load_state("networkidle")
    ctx.storage_state(path=str(STATE))
    print(f"Logged in. Landed on: {page.url}")
    print(f"Session saved to {STATE}")
    browser.close()
sys.exit(0)
