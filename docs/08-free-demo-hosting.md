# 08 · Free demo/trial site: setup guide

**What you get:** a public Labdost site at `https://labdost-demo.onrender.com` with a ready **Demo Diagnostic Lab** for prospects, plus sign-up for trial labs. It costs nothing. You move to DigitalOcean for the first paying lab (doc 03 §6.2).

> ⚠️ **Sample data only.** Free Neon keeps just 6 hours of restore history and Render's free tier has no uptime promise. Never let a lab put real patients here. Every page shows a banner that says so.

**Time:** about 30 minutes. **You need:** a GitHub account (private repo), a Neon account and a Render account. All are free, and Render and Neon can both sign you in with GitHub.

```mermaid
flowchart LR
  A[1. Code on GitHub<br/>private repo] --> C[3. Render builds<br/>and runs it]
  B[2. Neon database<br/>+ logins + tables + demo lab] --> C
  C --> D[4. Share the link]
```

---

## Step 1 · Put the code on GitHub (private)

Render deploys from a Git repository. Claude can set this up: ask *"set up git and push to a private GitHub repo"*. You will need the GitHub CLI logged in (`gh auth login`).

Never push `.env` files: `.gitignore` already blocks them.

## Step 2 · Create the Neon database

1. Go to **neon.tech** → sign up → **New project**.
   - Name: `labdost-demo`
   - Region: **AWS Asia Pacific (Singapore)**. This must match Render's region.
   - Postgres version: the newest offered.
2. Open **Connect**. You need two addresses, both for the owner login (`neondb_owner`):
   - **Direct** (connection pooling **off**): used once from your PC to set things up.
   - **Pooled** (pooling **on**, the host has `-pooler` in it): used by the website.
3. Make two long random passwords, one for each app login. Run this twice in PowerShell and keep the results in your password manager:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
   ```
4. In PowerShell, in `D:\Projects\Apexcare`, run the setup. Replace the `<...>` parts. Each line's purpose is in its comment.
   ```powershell
   # who: the owner login (Direct address). These only last for this PowerShell window.
   $env:OWNER_DATABASE_URL = "<direct owner address from Neon>"
   $env:APP_DB_PASSWORD    = "<password 1>"
   $env:ADMIN_DB_PASSWORD  = "<password 2>"

   npm run db:roles -w apps/api          # creates the two limited logins (labdost_app, labdost_admin)
   $env:DB_URL = $env:OWNER_DATABASE_URL
   npm run migrate -w apps/api           # creates the tables and the lab-isolation rules

   # The superadmin login uses the Direct address, but with labdost_admin and password 2:
   $env:ADMIN_DATABASE_URL = "postgres://labdost_admin:<password 2>@<direct host>/neondb?sslmode=require"
   npm run seed:admin -w apps/api -- you@yourmail.com "Your Name" "<a 12+ character password>"
   #   → prints a QR link ONCE: add it to Google/Microsoft Authenticator now.

   $env:LAB_FROM = "header"
   $env:DEMO_PASSWORD = "<a password to give prospects>"
   npm run seed:demo -w apps/api         # Starter plan + Demo Diagnostic Lab + 3 fake staff + 1 free month
   ```
5. Build the **website's address** for Render: take the **Pooled** address and change the login part to `labdost_app:<password 1>`:
   `postgres://labdost_app:<password 1>@<pooled host>/neondb?sslmode=require`

## Step 3 · Deploy on Render

1. **render.com** → sign in with GitHub → **New → Blueprint** → choose the Labdost repo. Render reads `render.yaml` and fills in everything.
2. It asks for one secret, **APP_DATABASE_URL**: paste the address from Step 2.5.
3. Click **Apply**. The first build takes about 5 minutes. When it finishes, open:
   - `https://labdost-demo.onrender.com/` (home page)
   - `https://labdost-demo.onrender.com/l/demo` (the demo lab: log in as `owner@demo.labdost.online` with your `DEMO_PASSWORD`)

After this, every push to `main` redeploys by itself. If a change adds a database migration, run `npm run migrate -w apps/api` from your PC first (Step 2.4, with the owner address).

## Step 4 · Using it

| Task | How |
|---|---|
| Demo to a prospect | Open the site **a minute before**. The free server sleeps after 15 minutes and takes about a minute to wake. |
| Prospect's own trial lab | They sign up at `/signup`. In the superadmin, open **Labs → their lab → Give free months**. It is recorded as Rs 0, so revenue reports stay true. |
| Superadmin | On your PC: `$env:ADMIN_DATABASE_URL="<labdost_admin address>"; npm run admin`, then open **http://127.0.0.1:3001**. Log in with your password + the 6-digit code. Pages: **Payments** (verify/reject receipts), **Labs** (free months, add/subtract invoices, extend the end date), **Plans** (plan builder; private plans locked to chosen labs). It never runs on the internet. |
| Reset the demo lab | Not built yet. For now, give prospects their own trial lab rather than sharing one demo password widely. |

## Free-tier limits (checked 2026-12-22, may change)

| Service | Limit | What it means for us |
|---|---|---|
| Render free | Sleeps after 15 minutes idle; 750 hours a month | First visit is slow. One always-on service would fit, but see Neon below. |
| Neon free | 100 compute-hours a month per project; 1 GB storage; sleeps after 5 minutes | Don't run an "uptime pinger" that keeps it awake 24/7: that would use about 186 hours. |
| Neon free | 6 hours of restore history | **Sample data only.** |

## Moving to production (later)

Same code. Change `LAB_FROM=subdomain`, remove `DEMO_MODE`, point at a DigitalOcean managed database, and put Cloudflare in front of `*.labdost.online`. Trial labs start fresh on production. We never copy anything from the demo database.
