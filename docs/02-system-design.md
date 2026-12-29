# 02 — System Design: Labdost LIMS

**Goal:** a lab management SaaS (a LIMS: Laboratory Information Management System) for Pakistani pathology labs. It matches everything PMS does, adds the gaps found in `01-competitor-research.md`, and sells at **PKR 1,500 / month for 350 invoices** (PMS: PKR 2,000 for 300).

---

## 1. Users (actors)

| Actor | What they need |
|---|---|
| **Receptionist** | Book a patient and tests in under 60 seconds, take payment, print an invoice and stickers |
| **Technician** | See pending samples, enter results quickly (or receive them from the analyzer), flag abnormal values |
| **Pathologist** | Review, approve and digitally sign reports; see critical values first |
| **Lab owner** | Money (cash per user, dues, referral payouts, expenses), performance and TAT, branch control |
| **Collection center** | Book patients and track sample status |
| **Referral doctor / agent** | See results of their patients, get critical alerts, see commission statements |
| **Patient** | Get the report on WhatsApp, verify it with a QR code, view history, book a home collection |
| **Platform admin (us)** | Labs, plans, billing, support login (with consent and an audit trail) |

## 2. Feature scope

### 2.1 Parity: match PMS (MVP)
Invoices and payments · patients · test catalog with the full parameter builder (10 input types, formulas, gender-wise, critical ranges, culture & sensitivity, rich-text reports) · profiles · departments · referrals + rate lists + lab/referral share · collection center tree · sample collection + barcode stickers · result entry + approval · print settings (invoice/report/sticker) · 11 reports (4 referral share modes) + PDF/Excel export · expenses · ledgers · advance payments · stock with automatic use per test · SMS templates · users/roles/permissions · subscription and quota.

### 2.2 Better: our differentiators
| Priority | Feature | Why it wins |
|---|---|---|
| **P1** | **Fast keyboard-first reception screen** (search by phone → auto-fill patient → tests → pay → print) | Reception speed is what lab owners feel every day |
| **v1** | **Automatic WhatsApp delivery** (official API on the lab's own number) with delivery status | PMS only opens click-to-chat links that staff send by hand |
| **P1** | **Secure report links + QR verification** (random expiring token; QR opens a "this report is genuine" page) | PMS links are guessable (doc 04 §11) |
| **P1** | **Dues gate, kept exactly like PMS** (reports locked until dues are cleared; only approved tests downloadable) + online payment (JazzCash/Easypaisa) so paying unlocks the report instantly | Decided 2026-12-21: the lock is good for both lab and patient; no override |
| **P1** | **Full medical audit trail**: result versions, approvals, discards, deletes, all with who/when/why | PMS logs money only; payment delete has no confirmation |
| **v1** | **Editable lab website** (services, test menu with prices, photos, map, booking) on the lab's subdomain or own domain | PMS gives every lab the same fixed template with dead links |
| **P1** | **Delta check + critical value alerts** (to pathologist and referring doctor), keeping PMS's critical-value log | Patient safety; PMS has critical ranges but no delta check |
| **P1** | **Starter roles + center data scope + limit-based permissions** ("discount up to 10%", "delete payment same day only") | PMS has 94 on/off checkboxes and no ready roles (doc 05 §3) |
| **P1** | **Owner alerts** (critical value, quota 80%, payment deleted, big discount, approval overdue, daily cash close) on WhatsApp | PMS notifies only 3 events (doc 05 §4) |
| **P1** | **Print settings with live preview**, same coverage as PMS | The printout is the lab's brand; PMS needs save → print → check (doc 05 §5) |
| **v1** | **Analyzer integration in the base plan** (ASTM / HL7 bridge) | Removes typing errors and saves technician time |
| **v1** | **QC module** (Levey-Jennings charts, Westgard rules) | Needed for PHC inspection and ISO 15189; PMS has none |
| **P2** | **Doctor portal / app** with live results and commission statement | Referral doctors bring the patients |
| **Later** | **Offline reception** (installable web app, syncs later): **deferred, MVP is online-only** | Internet outages and load-shedding |
| **P3** | Home-sampling booking + rider assignment | PMS only has a dropdown value |
| **P3** | Patient portal + online booking + JazzCash/Easypaisa | Self-service |
| **P3** | Urdu SMS/WhatsApp + bilingual report header | Local market fit |

## 3. Core workflows

### 3.1 Patient visit (the main flow)
```mermaid
sequenceDiagram
  participant R as Reception
  participant API as Labdost API
  participant Q as Job queue
  participant T as Technician / Analyzer
  participant P as Pathologist
  participant Pt as Patient (WhatsApp)
  R->>API: Create invoice (patient, tests, payment)
  API->>API: Check invoice pool, write ledger line −1
  API-->>R: Invoice + sample barcodes (print)
  API->>Q: "Invoice created" message job
  Q-->>Pt: Invoice SMS/WhatsApp
  T->>API: Results (typed, or pushed by analyzer bridge)
  API->>API: Reference ranges, delta check, critical check
  API-->>P: Critical? → instant alert
  P->>API: Approve + sign
  API->>Q: Render PDF + send report job
  Q-->>Pt: WhatsApp report link (QR-verifiable)
```

### 3.2 Result state machine
Each test on an invoice moves through these states, and every move is written to the audit log:
```
Booked → SampleCollected → InProcess → ResultEntered → Approved → Delivered
                                   ↘ Rejected sample → Recollect
Approved → Amended (new version; old version kept, reason required)
```
**Design decision:** amended reports create a **new version** instead of overwriting. A medical record must show what was reported and when; overwriting destroys evidence.

## 4. Data model (core entities)

```mermaid
erDiagram
  TENANT ||--o{ BRANCH : has
  BRANCH ||--o{ BRANCH : "parent of"
  TENANT ||--o{ USER : has
  TENANT ||--o{ PATIENT : has
  TENANT ||--o{ TEST : defines
  TEST ||--o{ PARAMETER : has
  PARAMETER ||--o{ REFERENCE_RANGE : "by gender/age"
  TEST }o--o{ PROFILE : "grouped in"
  REFERRAL }o--|| RATE_LIST : uses
  RATE_LIST ||--o{ RATE_ITEM : "price + share per test"
  PATIENT ||--o{ INVOICE : has
  INVOICE }o--o| REFERRAL : "referred by"
  INVOICE ||--o{ INVOICE_ITEM : "tests"
  INVOICE ||--o{ PAYMENT : receives
  INVOICE_ITEM ||--o{ SAMPLE : needs
  INVOICE_ITEM ||--o{ RESULT_VERSION : "versions"
  RESULT_VERSION ||--o{ RESULT_VALUE : "per parameter"
  ANALYZER ||--o{ RESULT_VALUE : "may supply"
  TEST ||--o{ STOCK_RULE : consumes
  STOCK_ITEM ||--o{ STOCK_BATCH : "batch + expiry"
  ANALYZER ||--o{ QC_RUN : "QC results"
  TENANT ||--o{ SUBSCRIPTION : buys
  PLAN ||--o{ SUBSCRIPTION : "snapshot of"
  TENANT ||--o{ QUOTA_LEDGER : "+/- invoice lines"
  DEPARTMENT ||--o{ TEST : groups
  ANTIBIOTIC_CLASS ||--o{ MEDICINE : groups
  PARAMETER }o--o{ MEDICINE : "C&S panel"
  OUTSOURCE_LAB ||--o{ TEST : "sent to"
  BRANCH ||--o| PRINT_SETTINGS : "own or shared"
  TENANT ||--o{ AUDIT_LOG : records
```

Key rules:
- **Every table has `tenant_id`** (see ADR-02 in the architecture doc).
- **Money as integers in paisa** (no floating-point rounding errors in shares and discounts).
- **Prices are copied onto the invoice item** at booking time. Changing a rate list later must not change old invoices.
- **Soft delete** for invoices, with reason and user, and a "deleted invoices" report (fraud control, as PMS does).
- **Invoice numbers** per branch per year (`ACDL-MAIN-26-000123`), issued by the server (online-only MVP).

## 5. Subscription and quota

- **Plans:** Starter PKR 1,500 / 350 invoices / month (headline plan). Higher plans add branches, more invoices, and paid add-ons (bulk SMS campaigns, automated WhatsApp API on the lab's own number).
- **What counts:** one invoice = one quota unit **when created. Edits never cost a unit** (PMS charged us an extra unit for an edit, doc 04 §9). An invoice deleted within 24 hours (a typo) gives the unit back; a later delete does not. This stops "delete and re-create" abuse.
- **Higher plans:** PMS gets cheaper per invoice as plans grow (Bronze PKR 6.7 → Diamond PKR 2.9 per invoice). Our higher plans should stay below theirs **at every level**, not just at the entry plan.
- **At the limit:** don't block the patient in front of the counter. Allow a **grace of 5%**, show a banner, and the lab buys a top-up or upgrades (§5.1). The grace used is taken from the next purchase. Blocking a lab mid-day is the fastest way to lose a customer.
- **Counting:** the `quota_ledger` (§5.1) is the record. A **balance column on the subscription row** is updated in the **same database transaction** as the invoice insert and its ledger line, with a row lock, so two receptionists can't both use the last unit and the balance never needs re-adding.

### 5.1 Flexible terms and the invoice pool (decided 2026-12-21)
- **Any length from 1 to 12 months.** The lab picks a plan *and* a number of months.
- **Invoice pool:** invoices = monthly allowance × months, usable any time in the term (e.g. Starter for 4 months = **1,400 invoices**). Covers seasonal peaks such as dengue season.
- **Price** = monthly price × months × (1 − discount for that length). The **discount table is editable by the superadmin**, starting at **0% for every length**, so offers can be run later without code changes.
- **Price lock** for the whole term, even if list prices change.
- **Top-ups (decided):** packs of 50 invoices at the lab's **own plan rate + 20%** (confirmed by the user 2026-12-22) (Starter: 1,500 ÷ 350 ≈ PKR 4.3 → **PKR 5 per invoice, PKR 250 a pack**). The rate is editable by the superadmin. Priced a little above the plan on purpose, so a lab that keeps topping up is better off upgrading. Top-ups join the pool and follow its expiry rule. The 5% grace still applies, so no patient is turned away mid-day.
- **Carry-over (decided by the user):** if the lab **renews before the term ends**, unused invoices carry over to the new term. If the term **ends without renewal**, the leftover invoices expire (written as an `expired −N` ledger line). No cap: the invoices were prepaid and cost us almost nothing to serve.
- **Upgrade mid-term = start a new term today, and the unused invoices come with you.** The old term closes, its leftover invoices carry over, and the lab pays the full price of the new plan for the months it picks. No refund maths. *Why:* in a pool, a plan's value is **in the invoices, not the months**, so crediting unused *months* would refund invoices the lab has already used. **Downgrades** take effect at renewal and **carry the unused invoices over too** (decided 2026-12-22): they were paid for at whatever plan's price, so they belong to the lab. What a downgrade does change is the **branch and user limits**: if the lab now has more than the new plan allows, the owner picks which ones stay active. The rest become inactive, but nothing is deleted, and upgrading again brings them back.
- **Renewal reminders:** banner + WhatsApp to the owner, 7 days before the end for terms of 1-2 months and 30 days for longer ones.

```mermaid
flowchart LR
  P[Plan<br/>Starter: 1,500/month,<br/>350 invoices, branches, users] --> S[Subscription<br/>term 1-12 months<br/>price locked]
  D[Discount table<br/>set by superadmin<br/>starts at 0%] --> S
  S --> Q[Invoice pool<br/>350 × months<br/>+ top-ups]
  Q -->|each new invoice<br/>-1 atomically| I[Invoice]
```

**Data model:** `plan` (monthly price, invoices/month, branch limit, user limit, top-up rate) → `subscription` (tenant, plan, months, starts_at, ends_at, locked price) → `quota_ledger` (one row per change: `+purchase`, `+carry-over`, `+top-up`, `−1 invoice`, `+1 typo delete within 24h`, `−expired`). The balance is the sum of the lines. Like a bank statement, any number can be explained line by line, which matters when a lab disputes its bill.

### 5.2 What "branches" and "users" mean in a plan
- **Branch** = one physical place that books patients under the lab's name: the **main lab** itself, plus each **collection center** (a small point, often in a medical store or clinic, that takes the sample and sends it to the main lab for testing). Each branch has its own invoice-number prefix, staff, rate list and print settings, and the owner sees money per branch. In PMS these are the "Labs" in the plan and the Collection Center tree; the main lab counts as one (our account's Subscription page shows "Collection Centers 2/2" with the main lab + one center). [Seen]
- **User** = one staff login (receptionist, technician, pathologist, accountant). The limit counts people who log in to the lab software.
- **Referral doctor logins are free and unlimited (decided).** They are a fixed, read-only **referral portal** account, not a staff account: each must be linked to a referral record, shows only that doctor's own referred patients (approved reports) and their commission statement, and **can never be given staff permissions** (the permission system refuses). It can't create invoices, enter results or see other patients, so it can't stand in for a paid staff login. Invoices are counted when staff create them, whoever logs in. Patients and the public report page don't count either.
- **The real misuse is login sharing** (5 receptionists on 1 login). Limit each staff login to **2 active devices**. Owners also want separate logins, because the audit trail shows *who* gave a discount or deleted a payment.
- **At the limit:** adding a branch or user beyond the plan shows "upgrade or buy an add-on". Existing ones keep working.

### 5.3 Superadmin controls (decided 2026-12-22)
Late renewal: leftover invoices expire on time (a fair push to renew on time), but the superadmin can always make an exception by hand.

**Plan builder.** The superadmin creates and edits plans without code:

| Field | Example |
|---|---|
| Name | Starter, Gold, "City Hospital custom" |
| Monthly price (PKR) | 1,500 |
| Invoices per month (pool = this × months) | 350 |
| Branches / users | 2 / 5 |
| Top-up rate (default: plan rate + 20%) | PKR 5 |
| Allowed lengths and discounts | 1-12 months, 0% |
| Visibility | **Public** (on the pricing page) · **Private** (locked to specific labs, like PMS's "Custom Plan") · **Retired** (no new sales; current labs keep it) |

**Private plans are locked to specific labs (decided 2026-12-22).** A `plan_access` list links a private plan to the labs allowed to buy it. The server checks that list on every purchase and renewal, so a shared link or a guessed plan id gets "plan not available" for any other lab. Removing a lab from the list stops future purchases only: its current term and price are untouched (the snapshot), and at renewal it moves to a public plan unless you add it back.

**Rule: plans are templates; subscriptions take a snapshot.** When a lab buys, its subscription *copies* the plan's price and limits. Editing a plan later changes it only for new purchases and never changes what an existing lab already paid for (the price lock). Plans are retired, never deleted, because old subscriptions point to them.

**Manual adjustments.** Every adjustment is a ledger line, never a silent edit of a number:

| Action | Ledger line |
|---|---|
| Add free invoices (goodwill, compensation for downtime) | `+N grant` |
| Restore invoices that expired on a late renewal | `+N restore` |
| Correct a mistake | `−N correction` |
| Extend the end date (e.g. +7 days) | subscription change, logged |
| Change one lab's branch/user limit | subscription override, logged |

Each requires a **reason** and records **who did it and when**. The lab owner sees these lines on their usage page, so a free grant also works as visible goodwill.

**New branch of a chain on a private plan (decided 2026-12-22):** never automatic. If a chain's new branch signs up as its own lab account, the superadmin approves it by hand and adds it to the private plan's lab list. (Normally a chain is *one* lab account with several branches, so this is the rare case.)

### 5.4 How labs sign up and pay us (MVP)
- **Sign-up:** the lab fills a short form (lab name, owner, phone, city) → a **lab account with its own subdomain** is created on Starter → a guided setup (logo, starter test catalog, rate list, staff). **No free trial (decided 2026-12-22):** a new lab starts on the Starter plan (1 month minimum), which is low-risk for both sides.
- **Payment, MVP:** bank transfer / JazzCash / Easypaisa to our account → the lab uploads the receipt screenshot in **Subscription** → the superadmin **verifies** it → the ledger gets `+purchase`. This is how PMS does it too (manual verification), and it needs no payment-gateway contract to launch.
- **Later:** an online gateway, so verification is instant and automatic.

### 5.5 Lab branding (white label) (decided 2026-12-22)
Each lab sees **its own brand**, not ours, everywhere its patients look:

| Where | MVP | Later |
|---|---|---|
| Web address | `carelab.labdost.online` (own subdomain) | **Own domain** (`reports.carelab.pk`) via Cloudflare custom hostnames, SSL automatic |
| Login page, app header | Lab logo, name, accent colour, phone, address (**built 2026-12-29**) | |
| Invoice, report, sticker | Logo, header/footer images, watermark (print settings) | |
| Patient report page + QR verify page | Lab logo, name, phone, address | |
| SMS / WhatsApp / email | Sent in the lab's name; SMS from the lab's SIM | WhatsApp API from the lab's own number |
| Public lab website | | Editable website (v1) |

**How it's stored (built):** a separate `lab_branding` table (one row per lab, same lab wall as every lab table), not columns on `tenants`, because the lab lookup reads `tenants` on every request. Logos are PNG/JPG/WebP only (SVG refused, since it can carry scripts), checked by their real first bytes, shrunk in the browser to 512 px, max 300 KB, and served with a version number so browsers cache each one for a year. They live in the database for now; they move to Cloudflare R2 when reports produce PDFs.

A small **"Powered by Labdost"** line stays on the patient page and footer. It's free marketing, the same as PMS does. *(Optional later: remove it on higher plans as a paid extra.)*

### How the price stays profitable
Our cost per invoice is tiny, because the expensive parts are designed out:

| Cost item | Design choice | Cost per invoice |
|---|---|---|
| Hosting + database | Shared modular monolith, one database for all labs | Fractions of a paisa |
| PDF storage + delivery | Cloudflare R2 (no download fees), PDFs generated once and cached | ~0 |
| SMS | **Lab's own Android phone as SMS gateway** (lab's SIM bundle) | 0 to us |
| WhatsApp | Free click-to-send link in every plan; automated API on the lab's own WhatsApp Business number (Meta bills the lab) | 0 to us |
| Email | Transactional email service | ~0 |

## 6. Non-functional requirements

| Requirement | Target |
|---|---|
| Reception "create invoice" | < 300 ms server time; full flow < 60 s for a trained user |
| Availability | 99.5% (about 3.5 h of downtime a month) for MVP. **Online-only**: if the lab's internet is down, reception can't book (see doc 03 §5) |
| Data durability | Daily full backup + continuous log backup (restore to any minute in the last 7 days) |
| Security | Tenant isolation enforced in the database, 2FA for owners and pathologists, full audit log |
| Privacy | Patient data stays inside the tenant; report links are random, expiring tokens |
| Compliance | PHC registration fields, report signatures, amendment history; designed so ISO 15189 audit evidence can be exported |

## 7. Roadmap

| Phase | Scope | Outcome |
|---|---|---|
| **MVP (parity)** | §2.1 + P1 features | A lab can switch from PMS without losing anything |
| **v1** | P2: analyzer bridge, QC, doctor portal | Clear reasons to switch |
| **Later** | Offline reception (lease = subscription, expiry banners; ADR-05b) | Moved later: it's the most complex feature, and we're a two-person build (you + Claude) |
| **v2** | P3: home sampling, patient portal + payments, Urdu | Growth features |

**Migration helper (MVP):** import patients, tests and rate lists from PMS Excel exports. PMS exports Excel almost everywhere, and switching cost is the biggest barrier to winning their customers.
