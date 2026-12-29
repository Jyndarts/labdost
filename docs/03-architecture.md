# 03 — Architecture: Labdost LIMS

Status: **proposed**. Built by you + Claude (no team), so every choice favours fewer moving parts and managed services.

## 1. The big picture

```mermaid
flowchart TB
  subgraph Clients
    W["Lab web app (React PWA)<br/>reception · tech · pathologist · owner"]
    D[Doctor portal]
    PP[Patient report page<br/>QR verify]
  end
  subgraph LabSite["At the lab"]
    AB["Analyzer bridge<br/>(small Windows service)"]
    AN[Analyzers] -- "ASTM / HL7 over serial or TCP" --> AB
    SG["Android SMS gateway app<br/>(lab's own SIM)"]
  end
  CF[Cloudflare: DNS, CDN, WAF, rate limiting]
  W & D & PP --> CF
  AB -- "HTTPS + device key" --> CF
  CF --> API
  subgraph Core["Labdost backend (one deployable app: modular monolith)"]
    API["API (NestJS)<br/>modules: auth · patients · billing · tests · results<br/>samples · referrals · finance · stock · qc · messaging · subscription"]
    WK["Workers (same codebase)<br/>PDF · messages · analyzer ingest · reports"]
  end
  API --> PG[("PostgreSQL<br/>tenant_id + row-level security")]
  API --> RD[(Redis: cache + job queue)]
  RD --> WK
  WK --> PG
  WK --> R2[(Cloudflare R2: report PDFs, logos)]
  WK --> WA[WhatsApp Cloud API / email]
  WK -- "push job" --> SG
  ADM["Platform admin app<br/>(separate, private)"] --> PG
```

**In plain words:** one backend app does everything, but its code is split into clear modules. Slow work (making PDFs, sending messages, processing analyzer data) goes into a **queue** and is handled by **workers**, so the reception screen never waits for it.

## 2. Architecture decisions (ADRs)

### ADR-01: Tech stack: TypeScript end to end
- **Decision:** React (Vite) PWA frontend + NestJS backend + PostgreSQL + Redis (BullMQ queue).
- **Who builds it:** just you and Claude, with Claude writing the code. That favours **one language everywhere**, **popular, well-documented tools** (AI writes them most reliably), and **managed services** over anything that needs an operations person.
- **Why:** one language across front and back; React has the best ecosystem for the complex forms a lab needs (the test builder, result entry); a PWA gives an installable app and later offline mode without separate mobile apps.
- **Rejected:** *.NET + ABP (what PMS uses).* Mature, but it pulls us towards the same server-page UI they have, and ABP's best parts are commercial. *Laravel + Inertia.* Cheap to host and popular in Pakistan, but it means two languages (PHP + JavaScript) and weaker real-time and offline support.
- **Keep it small:** managed Postgres + managed Redis + one container host. No Kubernetes, no microservices, no self-run servers.

### ADR-02: Multi-tenancy: shared database, `tenant_id` on every row, enforced by PostgreSQL row-level security
- **Why:** hundreds of small labs at PKR 1,500 each, so the cost per lab must be near zero. One database is cheap to run, back up and upgrade.
- **Safety net:** **row-level security (RLS)** means the *database itself* refuses to return another lab's rows, even if a developer forgets a `WHERE tenant_id = …`. PMS (ABP) relies on an application filter only.
- **Rejected:** *database per lab.* Strongest isolation, but 500 databases means 500 migrations and 500 backups. **Kept as a paid option** for a large lab chain later.

### ADR-03: Modular monolith, not microservices
- **Why:** a small team, one product, strong links between modules (an invoice touches patients, tests, money, stock and quota). Microservices would add network failures and deployment complexity for no gain at this size.
- **Guardrail:** modules talk to each other only through their public service interfaces, never to each other's tables. If one module later needs to scale separately (for example analyzer ingestion), it can be split out cleanly.

### ADR-04: Asynchronous jobs for anything slow or external
- PDF rendering, WhatsApp/SMS/email, analyzer message processing, Excel exports and monthly reports all run as **queue jobs with retries**.
- **Why:** if WhatsApp is down, invoice creation must still succeed. The message just waits and retries.
- **Idempotency:** every job has a unique key (e.g. `report-sent:{resultVersionId}`), so a retry never sends the same report twice.

### ADR-05: Offline reception: DEFERRED (decided 2026-12-21: MVP is online-only)
> Kept here as the agreed design for later. Nothing in ADR-05 / 05a / 05b is built in the MVP. The expiry banners from ADR-05b **are** built, since they work online too.

- The reception PWA stores today's tests, prices and recent patients in the browser (IndexedDB). Offline invoices go to a local **outbox** and sync when the connection returns.
- **No collisions:** each device gets a reserved block of invoice numbers.
- **Conflicts are rare by design:** invoices are append-only. Only patient-detail edits can conflict, and the newest edit wins, with history kept.
- **Limit:** offline mode covers booking and payment only. Results and approval require a connection, which keeps the medical record authoritative on the server.

#### ADR-05a: Subscription and quota while offline: a signed "offline lease"
**Rule: the device never decides billing. It only borrows a small, time-limited allowance, and the server settles the bill at sync.**

```mermaid
sequenceDiagram
  participant D as Reception device (PWA)
  participant S as Labdost server
  D->>S: Online: sync (normal use)
  S-->>D: Offline lease, digitally signed by the server:<br/>tenant, device, plan, invoices allowed offline (e.g. 40),<br/>number block 000401-000440, issued at (server time),<br/>valid until = subscription end (see ADR-05b)
  Note over D: Internet drops
  D->>D: Each new invoice: check the lease signature, check the time,<br/>use the next number from the block, put it in the outbox
  Note over D: Lease used up OR expired → "read-only":<br/>can view and print existing invoices, can't create new ones
  D->>S: Back online: upload outbox
  S->>S: Count every invoice against the real quota,<br/>check numbers came from this device's block,<br/>flag anything odd (times, duplicates, gaps)
  S-->>D: Fresh lease (or none, if the subscription has ended)
```

| Attack / problem | Why it doesn't work |
|---|---|
| Edit the lease to say "valid until 2030" or "1,000 invoices" | The lease is **signed with the server's private key**; the app only has the public key and rejects any lease whose signature doesn't match |
| Set the PC clock back | The lease records the **server's** time when issued. The app stores the latest time it has ever seen (server time + time elapsed since). If the clock is suddenly earlier than that, it goes read-only. And the allowance caps how many invoices it could ever make |
| Never go online again | The lease runs out at subscription end or when its allowance is used, whichever comes first. After that the device is read-only |
| Copy the lease to a second PC | Each lease is tied to one device key, and each device gets its **own number block**. Duplicates show up at sync |
| Hack the app itself (it's JavaScript on their PC) | Possible in theory, but pointless: reports, the patient portal, WhatsApp, analyzer results and backups all live on the server. An invoice that never syncs is useless to the lab, and one that does sync gets counted |
| Subscription ends while offline | The lease never lasts beyond the subscription end date, so the device stops creating invoices at that moment |

**Trade-off:** a hard cutoff could block a patient at the counter. We soften it with the same **5% grace** as online (the lease allowance includes it). Long outages are handled by ADR-05b: the lease lasts as long as the paid subscription.

#### ADR-05b: Offline lease = the paid subscription (decided 2026-12-21)

**Decision (the user):** no emergency invoices and no superadmin unlock codes. Instead, a **banner warns that the subscription is expiring**, and the lab renews while it is online.

**How the lease changes:** we drop the 72-hour cap. The signed lease now simply mirrors what the lab has paid for:
- **valid until** = subscription end date
- **allowance** = invoices left in the current quota period (+5% grace, same as online)
- a number block large enough for that allowance

So a 4-day outage is a non-event: if the subscription is paid and quota is left, the patient at the counter is booked as normal. The app only stops creating invoices when the subscription has ended or the quota is used up, **exactly the same rule as online**. Viewing and printing existing invoices always works.

**Banners (shown online and offline, because the dates are inside the signed lease):**

| When | Banner |
|---|---|
| 7 days before end (30 days for yearly plans) | "Subscription ends on 28 Dec. Renew now" (yellow) |
| 1 day before end | Same, red, can't be dismissed |
| Quota at 80% / 100% | "280 of 350 invoices used" / grace message |
| Offline for 2+ days | "**N invoices are only on this PC.** Connect to back them up" |

The last banner isn't about billing; it's about **data safety**. With a long lease, a lab could run offline for weeks. Those invoices live only in the browser until sync, so a dead PC or a cleared browser loses them. The banner keeps that risk visible.

**What still protects us:** the signature (lease can't be edited), the clock-rollback check, the per-device number block, and counting at sync (ADR-05a table). The only thing we gave up is the "check in every 72h" rule, and its only job was limiting unsynced invoices, which the allowance already caps.

**Known limit:** a lab that pays while its own internet is down (e.g. via JazzCash on a phone) won't see the renewal on the reception PC until that PC connects once. The early banner exists so they renew *before* the end date, not on it.

### ADR-06: Analyzer bridge as a small local service
- A tiny Windows service (Go or .NET, a single installer) on the lab PC. It reads analyzers over serial/TCP in **ASTM E1394 / HL7 v2**, **buffers to disk**, and pushes to our API with a per-device key.
- **Why local:** analyzers sit on the lab LAN or a serial cable; the cloud can't reach them directly. The disk buffer means that **if the internet drops, no result is lost**.
- Results arrive as **"pending review"**. A human always approves before a report goes out.

### ADR-07: Reports as HTML templates → PDF via headless Chromium
- One template system drives screen preview, print and PDF, so what you see is exactly what prints. (PMS uses wkhtmltopdf 0.12.4, an unmaintained engine; Chromium renders modern layouts and Urdu text correctly.)
- The renderer runs with **no network and no file access**, so text typed by users can't make it fetch or leak anything. The lab's print settings (paper size, margins, header, watermark, field order) are template variables.
- The PDF is generated once per approved result version and stored in R2; later downloads are just served from storage.

## 3. Security design

| Threat | Control |
|---|---|
| One lab sees another lab's data | Postgres RLS on every table (lab app logs in as `labdost_app`; the lab is set per transaction) + automated cross-tenant tests (`apps/api/test/isolation.test.ts`) |
| Guessable public report links | 128-bit random token + expiry + optional access code; QR verification page shows only name, test and date |
| Staff misuse (deleting invoices, editing results) | Role permissions, soft delete with reason, **append-only audit log**, owner alerts for deletes |
| Stolen password | 2FA for owners and pathologists; login-attempt log; rate limiting at Cloudflare |
| Support "login as lab" | Only with the lab's consent, time-limited, every action tagged as impersonated |
| Platform-admin APIs | **Separate admin app and route**, never shipped to tenant users (a lesson from PMS) |
| Superadmin account misuse or takeover (it can give away free invoices and change any lab's plan) | 2FA required; admin app reachable only through Cloudflare Access (login wall in front of the site); every plan change and ledger adjustment needs a reason and goes to the append-only audit log; a daily summary of all adjustments to the owner (you) |
| Leaked analyzer/SMS device key | Per-device, revocable, scoped to one tenant and one purpose |
| Data at rest / in transit | TLS everywhere; encrypted disk and backups; CNIC/phone encrypted at column level |

## 4. Scale: what breaks at 10× and 100×

Baseline assumption: 200 labs × 350 invoices = **70k invoices/month** (about 2.3k a day). That is small; one database handles it easily.

| Scale | What breaks first | Fix |
|---|---|---|
| **10×** (2,000 labs, ~23k invoices/day) | Morning peak on reception and report PDFs | Add API instances behind the load balancer (the API is stateless); more workers; cache the test catalog and rate lists in Redis |
| | Reports scanning large tables | Indexes on `(tenant_id, created_at)`, monthly partitions for invoices/results, a read replica for reporting |
| **100×** (20,000 labs) | A single database's write capacity | Shard by tenant (groups of labs per database cluster; the `tenant_id` design makes this a routing change); move analyzer ingest to its own service |
| | Big labs slowing down small ones ("noisy neighbor") | Per-tenant rate limits and queue fairness; big chains on dedicated databases (ADR-02 option) |

## 5. Failure and reliability

| If this fails… | What happens | Our handling |
|---|---|---|
| Lab internet | Reception can't reach the server | **MVP is online-only:** advise every lab to keep a backup connection (phone hotspot or a second ISP); booking resumes the moment it's back. The analyzer bridge buffers results to disk. Offline booking comes later (ADR-05) |
| WhatsApp / SMS provider | Reports not delivered | Queue retries with backoff; fall back to SMS or email; "undelivered" list for staff |
| A worker crashes mid-PDF | Job not finished | Job returns to the queue and is retried; idempotency keys prevent duplicates |
| Database primary | App down | Managed Postgres with automatic failover; point-in-time restore |
| Whole region | App down | Daily encrypted backup copied to a second provider; documented restore drill every quarter |
| Our cloud bill unpaid or account locked | Total outage | Infrastructure as code + backups outside the main account |

## 6. Tech stack and deployment (decided 2026-12-22)

### 6.1 Tech stack

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** everywhere | One language for front, back and shared rules (ADR-01) |
| Lab web app | **React + Vite**, **shadcn/ui + Tailwind** (doc 07), TanStack Query (server data) + TanStack Table (dense lists), React Hook Form + Zod (forms and validation), Recharts (dashboard charts) | Most common React stack, so AI-written code is most reliable; we own the UI code |
| Superadmin app | Same React stack, a **separate app** on its own address behind Cloudflare Access | Admin code never ships to labs (doc 03 §3) |
| API | **NestJS** (modules = the modular monolith) | Clear module boundaries, guards for permissions, built-in validation |
| Database | **PostgreSQL 18**, **Drizzle ORM** + its migrations (RLS rules in a hand-written SQL migration) | Drizzle stays close to SQL and can declare **row-level security policies** in the schema (ADR-02) |
| Jobs | **Redis + BullMQ** | Retries, delays, per-lab fairness (ADR-04) |
| PDFs | **Puppeteer (headless Chromium)** in the worker | ADR-07 |
| Files | **Cloudflare R2** | Logos, report PDFs; no download fees |
| Email | A transactional email service (Resend / Postmark / Amazon SES) | Reliable delivery, cheap |
| Monitoring | **Sentry** (errors) + uptime checks | Know about a problem before a lab calls |
| Tests | **Vitest** (logic) + **Playwright** (whole screens) + cross-tenant isolation suite | The isolation suite is the most important test |
| Code layout | One repo (**npm workspaces**: already installed, one tool fewer than pnpm): `apps/api` now; `apps/web`, `apps/admin`, `packages/shared` added when the screens start | Shared rules are written once and used by both front and back |

### 6.2 Where it runs

Two stages (decided 2026-12-22): a **free demo/trial site now**, then **DigitalOcean** for the first paying lab.

**Now: free demo/trial site (sample data only)**

```mermaid
flowchart LR
  P[Prospects / trial labs] --> RW["Render free web service (Singapore)<br/>one Node process: screens + /api<br/>labs at /l/&lt;lab&gt;"]
  RW --> NE[(Neon free PostgreSQL (Singapore)<br/>labdost_app login, pooled)]
  ME["Your PC<br/>superadmin app · migrations · seeds"] --> NE
```

- **One service, one address:** the server also serves the built screens, so login cookies are first-party (no CORS, no cross-site cookie problems). Labs are told apart by the path (`/l/carelab`, sent as an `X-Lab` header) because free hosts don't give wildcard subdomains. Production switches to subdomains with one setting (`LAB_FROM=subdomain`).
- **The superadmin never runs on the internet.** It runs on your PC against the same database. The Render service only holds the limited `labdost_app` login.
- **Migrations run from your PC**, not on Render. *Trade-off:* one manual step per schema change, but the public server never holds the table-owner password (least privilege). Render's automatic pre-deploy step is a paid feature anyway.
- **Limits:** Render sleeps after 15 minutes idle (first visit takes about a minute), and Neon sleeps after 5 minutes (about 1 second to wake). There are 100 compute-hours a month on Neon, so we do **not** keep it awake with a pinger. Open the site a minute before a demo instead. Neon free keeps only 6 hours of restore history: **sample data only, never real patients.** The demo banner says so on every page.
- Step-by-step setup: `docs/08-free-demo-hosting.md`.

**First paying lab: DigitalOcean (Frankfurt), about USD 27-30 a month at the start**

```mermaid
flowchart LR
  U[Labs and patients<br/>in Pakistan] --> CF["Cloudflare<br/>DNS · SSL · WAF · *.labdost.online"]
  CF --> VM["DO Droplet (Frankfurt)<br/>Caddy → Node app + worker<br/>(same code as the demo)"]
  VM --> PG[(DO Managed PostgreSQL<br/>daily backup + point-in-time restore)]
  VM --> R2[(Cloudflare R2<br/>PDFs, logos)]
  PG -. nightly encrypted copy .-> BK[(Backup in a second provider)]
```

**Design decision: a small droplet + DO *managed* PostgreSQL, Frankfurt, Cloudflare in front.**
- **Why:** the database is the one thing we must not lose, so it is managed (backups and point-in-time restore done for us). The app itself is cheap and easy to rebuild, so a plain droplet is enough. This is cheaper than App Platform, and it fits a solo builder.
- **Latency:** Pakistan → Frankfurt is about 120-180 ms, which is fine for form-based screens. Cloudflare serves the app files from nearby.
- **Rejected:** *Hetzner* (we'd run and back up the database ourselves, and it had big 2026 price rises). *Cloudways* (simpler panel, but less control over Postgres backups). *AWS/Azure in the Gulf* (closest, but costly and complex). *Shared hosting* (can't run a Node server and Postgres properly).
- **Exit plan:** standard Node + standard Postgres. Moving providers needs no code changes, only a database copy and DNS.

**Domains:** `labdost.online` (chosen by the user) with a wildcard `*.labdost.online` for lab subdomains. Also register `labdost.pk` (PKNIC; free on 2026-12-22) to protect the name; `labdost.com` is owned by someone else (registered Aug 2026). A lab's own domain comes later through Cloudflare's custom-hostname feature (doc 02 §5.5).

### 6.3 Built in Slice 0 (2026-12-22)
- **Logins are server-side sessions, not JWTs:** a random token in an httpOnly cookie, only its hash in the database. This makes "max 2 devices" and "log out now" one database update. A JWT can't be cancelled before it expires.
- **Three database logins:** `labdost_owner` (migrations only), `labdost_app` (lab app, limited by RLS), `labdost_admin` (superadmin app, separate program, own policies). The lab app process never holds the admin login.
- **Narrow database functions** (SECURITY DEFINER) for the few jobs that must cross the lab boundary: find a lab by subdomain, sign-up, use one invoice (with a row lock so the last invoice can't be used twice).
- **Anti-forgery header** (`X-Labdost: 1`) on every change, because all labs share the parent domain, so browsers treat them as the same site.
- **TypeScript 5.9** (not 7: too new for the tooling). Dev runs through SWC so NestJS decorators work.
- **Local development without Docker** (the PC's hypervisor is off): `npm run db:local -w apps/api` runs PostgreSQL 18 from `node_modules`, data in `apps/api/.pgdata` on D:. Docker files remain for later.

- **Web app (React + Tailwind + shadcn/ui):** PMS-style top menu, coloured stat tiles, dark table headers. Screens: home, sign-up, lab login with the 2-step code, dashboard, collection centers, staff, roles, subscription (plans, live price, "I have paid", top-up, invoice ledger), history log, 2-step setup. Menus hide what your role can't use, and a typed-in address shows "No access". **The server still checks every request**: hiding a button is convenience, not security.
- **Two lab-address modes, one setting:** `LAB_FROM=subdomain` (production: `carelab.labdost.online`) or `LAB_FROM=header` (free demo: `/l/carelab`, sent as `X-Lab`). `DEMO_MODE=true` adds the "sample data only" banner.
- **Renewal/quota banner for all staff:** warns 7 days before the end (30 for terms of 3+ months), when 80% of invoices are used, and when the plan has ended.
- **`npm run seed:demo`:** Starter plan + Demo Diagnostic Lab + fake staff + one complimentary month. It is built by the same `setupNewLab()` code as a real sign-up.

- **Superadmin screens:** a separate build of the same web project (`admin.html` → `dist-admin/`), served only by the admin server on 127.0.0.1:3001. The public lab bundle contains no admin code (checked). Payments inbox, labs (free months / invoice adjust / extend, each with a reason in the lab's history log), plan builder with private plans locked to labs.
- **Log out reloads the page**, so no lab or patient data stays in the browser's memory on a shared reception PC.

- **Lab branding (white label basics):** owner page *Administration → Lab branding* (permission `settings.manage`) for logo, accent colour, phone and address, with a live preview. The colour overrides the theme's `--primary`, so every button follows; the text colour on buttons is picked automatically for contrast. In demo mode only the logo address may name its lab (`?lab=`), because an `<img>` can't send the `X-Lab` header.

### 6.4 Operations
- **Environments:** dev → staging (with fake data only) → production. **Real patient data is never copied out of production.**
- **CI/CD (GitHub Actions):** tests + the cross-tenant isolation suite + a database migration check on every merge; zero-downtime rolling deploys.
- **Monitoring:** Sentry, uptime checks, queue depth alerts ("reports waiting > 5 min"), and a per-lab usage dashboard in the superadmin app.

## 7. Production-readiness checklist (before the first paying lab)

- [ ] Legal: terms of service + privacy policy + data processing terms with labs (Pakistan: PECA 2016; the Personal Data Protection Bill is pending, so design for consent and data-subject requests now)
- [ ] Restore from backup tested end to end
- [ ] Cross-tenant access test suite green
- [ ] Penetration test by a third party
- [ ] Pathologist sign-off and amendment flow reviewed by a practicing pathologist
- [ ] Reference ranges and formulas validated by the lab, not by us (we provide the tool, the lab owns the clinical content)
