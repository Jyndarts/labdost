# 01 — Competitor Research: PMS Lab Software

**Studied:** 2026-12-21 · **Target:** `acdl.pmsapp.cloud` (our own paid tenant) · **Plan studied:** PKR 2,000 / month, 300 invoices

**How we studied it:** We clicked through the app with an automated browser (Playwright), logged in as our own paid account.
The crawler **blocked every write request**, so nothing was created or changed and no invoice quota was used. It **saved only the structure of each screen**: field labels, buttons, table column headers and API method names. Patient values were never read and screenshots were blurred.
Raw evidence is in `research/raw/` (`pages*.json`, `network*.json`, `api_map.json`, `shots/`).

Confidence labels: **[Seen]** = observed directly · **[Inferred]** = strong evidence, not directly confirmed · **[Guess]** = educated guess.

---

## 1. What the product is

A **multi-tenant SaaS for small and mid-size pathology labs** in Pakistan. Each lab is a "tenant" with its own subdomain (`acdl.` = our lab). It covers the full lab day:

```
Patient walks in → Invoice + tests booked → Sample collected (barcode sticker)
   → Results entered (manual or from analyzer) → Approved → Report printed / SMS / WhatsApp / email
   → Money tracked (dues, referral commissions, expenses, ledgers) → Reports
```

The vendor also sells it to **collection centers** (small branches or medical stores that collect samples for the lab) and **referrals** (doctors, agents or other labs who send patients and earn a commission).

## 2. Modules and screens (complete map)

| Module | Screens [Seen] | What it does |
|---|---|---|
| **Dashboard** | `/Dashboard` | Revenue for a date range, most-requested tests, invoices per day, top centers and top referrals by performance |
| **Invoices** (core) | List, Create (modal), Deleted Invoices, Payment modal, History, Notes | Book tests for a patient, take payment, track dues, send report/invoice by WhatsApp, email or SMS, print lab order |
| **Patients** | List, Detail, Search | Patient register (MR#, name, age, city, phone) |
| **Collection Centers** | Tree view + users/roles per center | Branches arranged in a tree, each with its own staff, settings and invoice prefix |
| **Reports** (7) | Cash Flow, Cash Flow Summary, Labs Report, Outsource Test, Referrals, Test Performance, Turnaround Time (TAT) | Money and operations reporting; each exports to PDF and Excel |
| **Tests** | Test List, Add/Edit Test, Test Profile (panel), Departments, Medicines (for culture sensitivity), Test cost | Test catalog with a powerful result-template builder (see §4) |
| **Rate Lists** | Rate lists per referral | Different prices per referral, with automatic lab-share/referral-share split, bulk discount by test type, duplicate list |
| **Referrals** | List, Create | Doctor / Agent / Lab, each linked to a rate list; can get their **own login** |
| **Finance** | Daily Expense, Ledgers, Advance Payments | Lab running costs, party ledgers, advance deposits |
| **Stock** | List, Create, Assign to test | Reagent inventory with batch and expiry; **automatically used up per test** (`UpdateStockUsage`, `GetTestStock`) |
| **Messaging** | Contacts, SMS Templates, WhatsApp Templates (plan-locked), SMS Campaign ("Paid Service"), Android SMS app | Report-ready and invoice SMS with smart tags; bulk marketing SMS to past patients |
| **Lab Machines** | Analyzer list, generate analyzer key [Seen in API] | Analyzer (lab machine) integration through a per-machine API key |
| **Settings** | Invoice print, Report print, Sticker print, Patient form fields, Lab/account info, Notification settings | Very detailed print layouts (paper size, margins, header image, watermark, which fields appear and in what order) |
| **Admin** | Users, Roles (with permissions), Organization units, Subscription & payment history, Profile, Login attempts | Standard SaaS admin |
| **Patient-facing** | Lab website, "Check Online Report" (invoice no. + access code), patient portal with dues gate [Seen] | See §2.1 and doc 04 §8 |
| **Hidden until enabled** | Sample collection (test-tube icon), stickers, critical value log, eGFR calculator, Export Results [Seen] | Revealed by the "Customize Table" columns and in Enter Result; see doc 04 |

### 2.1 White-label: every lab gets its own branded site [Seen]
Each lab (tenant) gets its own subdomain (`acdl.pmsapp.cloud`) with:
- **A public one-page website** built from a bought HTML template (asset folder `chemlabassets`). Sections: Home, About, Why Us, Services, Insights, Experience, Work Steps. Top bar: phone, location, hours, Login, **Check Online Report**.
- **Filled automatically from the lab's Account Setting:** lab name, logo, phone, address, email, opening hours. Everything else is **generic template copy shared by all labs** (even "Leader in Drug Development"). Labs can't edit sections, services or pictures.
- **Broken links:** `contact-us.html` and `tests-single-test.html` return empty pages.
- **Lab branding everywhere else:** login page logo, report header/watermark, invoice, patient portal ("Powered by PMS" in the footer).
- **Report check page:** `/home/PatientReport?id=138` asks for **Invoice Number + Access Code**. `138` is the **tenant id**, not a report id. If tenant ids are given out in order, about 138 labs have signed up.

### 2.2 Vendor pricing (pmsapp.cloud) [Seen]
| Plan | PKR/month | Invoices | Labs (branches = main lab + collection centers) [Inferred] | Users (staff logins) |
|---|---|---|---|---|
| Bronze | 2,000 | 300 | 2 | 5 |
| Silver | 3,000 | 600 | 4 | 10 |
| Gold | 4,000 | 1,000 | 6 | 15 |
| Platinum | 5,000 | 1,500 | 8 | 20 |
| Diamond | 6,000 | 2,100 | 10 | 24 |

**Billing:** the public site shows **monthly prices only**: no yearly price, no free trial ("Call for Demo"), plus a **"Need a Custom Plan?"** option for hospital networks and lab chains. [Seen] The in-app Subscription → Payment history table has a **Period** column, so the system can probably bill other periods (the ABP starter kit supports monthly and yearly out of the box). [Inferred] Plans differ only by invoices, branches and users. Every plan has all features.

All plans claim "all features" and "SMS & WhatsApp alerts". The site also claims **Android and iOS apps** and "dozens of report templates". Sales run through WhatsApp; there's an SEO blog; payment is by bank transfer.

**Size of the backend:** 33 services and 234 API methods [Seen via `/AbpServiceProxies/GetAll`].

## 3. Tech stack

| Layer | Technology | Confidence | Evidence |
|---|---|---|---|
| Backend framework | **ASP.NET Core** (C#) | Seen | `x-powered-by: ASP.NET`, `.AspNetCore.Antiforgery` cookie |
| App framework | **ABP Framework** (ASP.NET Zero-style starter kit) | Seen | `abp.js`, `Abp.TenantId`, `/api/services/app/...`, `AbpServiceProxies`, Editions, Impersonate |
| UI rendering | **Server-rendered Razor pages + jQuery** (not a SPA) | Seen | `view-resources/Views/*.js`, jQuery plugins, modals fetched as HTML |
| UI theme | **Metronic** admin theme (Bootstrap 5, Inter font) | Seen | `style.bundle.css`, `plugins.bundle.js`, `scripts.bundle.js` |
| Tables | DataTables (server-side paging) | Seen | `abp.dataTable.js`, `columns[n]` query params |
| Real-time | **SignalR** (notifications) | Seen | `/signalr/negotiate` |
| Edge | **Cloudflare** (CDN, WAF, email obfuscation, RUM analytics) | Seen | `server: cloudflare`, `cf-ray`, `/cdn-cgi/` |
| Database | **SQL Server** with Entity Framework Core | Inferred | ABP default for .NET; not visible from outside |
| Multi-tenancy | **One shared database, one `TenantId` column** per row | Inferred | ABP default; subdomain → tenant |
| PDF | **wkhtmltopdf 0.12.4** (Qt 4.8.7): old, unmaintained HTML→PDF | Seen | PDF metadata of the sticker file |
| Report pages | Server HTML + **JsBarcode** (barcodes) + server-made QR image | Seen | Report page source |
| Rich text | **TinyMCE** | Seen | Result modal script |
| Test search | **Awesomplete** (client-side autocomplete) | Seen | Invoice form markup |
| Public lab site | Bought HTML template ("chemlab") + jQuery 3.5 | Seen | `/chemlabassets/` |
| SMS | **Android app on the lab's own phone (lab's own SIM)** + paid campaign SMS | Seen | `PMS_SMS_App.apk`, "SMS App Token" in lab settings |
| WhatsApp | Click-to-send or plan-locked templates | Inferred | WhatsApp template screen returns Access Denied on our plan |
| Hosting | Probably Windows/IIS or a .NET Linux container behind Cloudflare | Guess | `x-powered-by: ASP.NET` hints at IIS |

### Architecture as it works today

```mermaid
flowchart LR
  subgraph Lab["Lab premises"]
    B[Reception browser]
    A[Analyzer machine] --> AB[Analyzer bridge / key]
    P[Android phone with<br/>PMS SMS App] -->|sends SMS from lab SIM| PT[Patients]
  end
  B -->|HTTPS| CF[Cloudflare]
  AB -->|HTTPS + analyzer key| CF
  CF --> APP["ASP.NET Core + ABP<br/>(Razor pages + REST API + SignalR)<br/>one monolith"]
  APP --> DB[(SQL Server<br/>shared, TenantId per row)]
  APP -->|push| P
  PT -->|report link + access code| CF
```

**Plain-language take:** it is one big application (a **monolith**) that serves every lab from one database. That is a sensible, cheap design for this market. The weakness is not the architecture. It is the **older UI technology**: server pages with jQuery are hard to make fast, mobile-friendly or usable offline.

## 4. How the key parts work

### 4.1 Creating an invoice [Seen: fields]
Phone (Pakistani mobile mask `03__-_______`) → name, father/husband name, DOB or age (years/months/days), gender (incl. Newborn/Child), marital status, city → collection center → referred by (this pulls in that referral's rate list) → sample source (in lab / brought in / **home sampling**) → tests (with per-test discount) → **priority** (Regular / High / Top) → "auto-send report when ready" → invoice discount → payment (Cash / Online / Card) → "less" (write-off). Buttons: **Save** and **Save & Print**.

Patient form fields can be shown, hidden or made required per lab (CNIC, passport, blood group, occupation and more).

### 4.2 Test definition: the strongest feature [Seen: fields]
Each test has a price, cost, department, type (Routine / Special / PCR / Biopsy), outsource lab, sample type, processing time, and a list of **parameters**. Each parameter has:
- **10 input types**: numeric, text, positive/negative, calculated field (Test1 ± × ÷ Test2), formula, multi-calculation, fixed dropdown, and **culture & sensitivity** (with a medicine list).
- **Reference limits**: range, gender-wise (M/F low/high), cut-off, ≤ / ≥ / =, or custom text.
- **Critical range** (critical low/high), which feeds `GetCriticalValueList`.
- Interpretation/comments, sub-headings, "print on a separate page", and a rich-text editor report for narrative tests (e.g. biopsy).
- **Profiles** (panels) group several tests under one price.

### 4.3 Sample → result → report [Seen: API names]
`GetPendingSamplesList` → `AddEditTestSampleModal` / `UpdateSampleBit` (sample collected, barcode sticker printed) → `GetPendingTestList` → `AddEditTestResultModal` / `GetTestResult` (enter results) → approve (an "Approve" tick box in the same screen, guarded by its own `TestResult.MarkComplete` permission; the TAT report shows "Approve By") → `ReportModal` (print) / `SendReportOnWatsapp` / `SendReportInEmail` / `SendSMSNotification`.
**TAT** is measured from sample-received date (S.R.D) to result-approved date (R.A.D).

### 4.4 Money [Seen]
- Every invoice splits into **lab share** and **referral share**, based on the referral's rate list. The Referrals report can "cut discounts from lab shares".
- Dues and partial payments: `AddInvoicePayment`, `ClearInvoicePayment`, `DeleteLastInvoicePayment`.
- Cash flow by user ("Received By"), so the owner can reconcile each receptionist's cash.
- Deleted invoices are **soft-deleted** and listed separately, which helps with fraud control.

### 4.5 Subscription model [Seen]
ABP "Editions" = plans. Plans are limited by **invoice count per month**. Payment uses online gateways (`GetActiveGateways`) and also **manual verification** (`ChangePaymentVerifcationStatus`), which suggests bank transfer plus an admin approving it. Some features are locked per plan (WhatsApp templates are locked on ours).

## 5. Strengths (what we must match)

1. Very flexible **test/result template builder** (10 input types, formulas, gender-wise and critical ranges).
2. **Referral economics** built in (rate lists, shares, referral logins). This is how Pakistani labs actually make money.
3. **Collection center tree** with separate staff and print settings.
4. **Print customisation** for invoice, report and sticker. Labs care about this a lot.
5. **Near-zero SMS cost** thanks to the Android-phone gateway.
6. Breadth: stock, expenses, ledgers, TAT, outsource tracking.

Also strong (seen in the invoice walkthrough, doc 04): the **dues-gated patient portal**, live result **calculations and critical flags with a critical-value log**, per-action **permissions** (approval is its own permission), the **audit history** for money, **soft delete** with a Deleted list, and the **`*` marker on edited invoices**.

## 6. Weaknesses and gaps (where we win)

| # | Gap | Evidence | Our opportunity |
|---|---|---|---|
| 1 | Old-style UI: server pages + jQuery, heavy pages, many modals; key features hidden (sample collection only appears after turning on a table column) | Seen | Fast modern web app, keyboard-first reception, clear workflow screens per role |
| 2 | No offline mode | Inferred | Reception keeps working during internet outages (common in Pakistan) |
| 3 | No **Quality Control** (QC) module: no Levey-Jennings charts or Westgard rules | No QC service among 234 API methods | QC module → helps labs pass PHC inspection and ISO 15189 |
| 4 | No **delta check** (compare with the patient's previous result) | Not in API; "previous report" only prints side by side | Automatic warning when a result changes suspiciously |
| 5 | Home sampling is just a dropdown value, with no scheduling or rider app | Seen | Home-collection booking, rider assignment, live status |
| 6 | No online booking or payment for patients | Not in API | Patient portal + JazzCash/Easypaisa (pay dues online → report unlocks instantly) |
| 7 | **WhatsApp is manual** (click-to-chat links; staff press Send each time); templates plan-locked | Seen | Automatic WhatsApp delivery (lab's own number on the official API) |
| 8 | **Report links are not secret** (sequential short link reveals the access code; 4-digit codes) | Seen (doc 04 §11) | Long random, expiring links; QR verification page |
| 9 | **Weak audit for medical changes:** result entry/approval not in History; sample "discard" has no reason; payment delete has no confirmation; invoice delete has no reason | Seen | Every change versioned with who/when/why; reasons required for deletes and discards |
| 10 | **Quota punishes edits:** an edit used an extra invoice unit, and deleting gives nothing back | Seen | Edits and same-day typo deletes are free |
| 11 | Generic, non-editable lab website with dead links | Seen | Editable lab website (services, test menu and prices, photos, Google Maps, booking) |
| 12 | Formulas are free text with no validation (seeded "Total Lipids" counts cholesterol twice) | Seen | Formula builder with unit checks and test values |
| 13 | Customize Table settings saved only in one browser | Seen | Per-user saved views |
| 14 | SMS fails silently when there's no phone | Seen | Clear delivery status per message (sent / failed / why) |
| 15 | Doctor portal is basic (referral login) | Seen | Doctor app: live results, critical alerts, monthly commission statement |
| 16 | Urdu output | Not observed | Urdu SMS/WhatsApp and bilingual report headers |
| 17 | Old PDF engine (wkhtmltopdf, unmaintained) | Seen | Modern headless-Chromium PDFs |

## 7. Security observations (from passive observation only; nothing was tested)

We did not probe any of these with other patients' data and we won't.
1. ~~Public report URLs use a small numeric id~~ **Correction:** `?id=138` on the report-check page is the **tenant id**; the page asks for invoice number + access code.
2. **The short report link sent in messages carries no secret** (`rp?l=rp{invoiceId}-{tenantId}`, both sequential) and **redirects with the access code filled in**. Changing the number would very likely open other patients' report pages (names visible; download if dues are paid). Observed on our own dummy invoice only. (Decision: not reported to PMS; kept as a lesson.) **Our rule:** long random, expiring tokens; never derive a link from database ids.
3. **Tenant users receive the API proxy for platform-owner methods** (`Tenant.Delete`, `Edition.*`, `Impersonate`). The server most likely checks permissions, but this exposes the admin surface. **Our rule:** platform-owner APIs live in a separate app/route that tenant users never see.
4. The Android SMS app holds a token that can send messages to patients. **Our rule:** short-lived, per-device, revocable tokens.
5. PDFs come from wkhtmltopdf 0.12.4, which is unmaintained and known to be risky if user text reaches its HTML. **Our rule:** a maintained renderer, with no network or file access during rendering.

## 8. Screens not studied in the first pass

Now done: see **doc 04** for the full invoice lifecycle (every button), studied with one dummy invoice.
