# 06: Feature spec for the MVP (what each module must do)

Docs 02-03 say *how the system is shaped*. This doc says *what each screen must do*, using what we saw in PMS (docs 04-05) plus our improvements. Every item is tagged:

- **=PMS**: match PMS
- **+Better**: our improvement
- **Later**: not in the MVP

---

## 1. Test catalog (test addition)

**Test** fields:
- Name, short code
- Department (with a head department)
- Type: Routine / Special / PCR / Biopsy
- Sample type + container
- Price, cost
- Processing time, which gives the expected report time
- Outsource lab (optional)
- "Print on separate page"
- Interpretation / comments (rich text)

Status: =PMS

**Parameters** (the rows of a result), each with a unit, a sub-heading and a print order. **10 input types** (=PMS):

| Type | Example |
|---|---|
| Numeric | Hb 13.2 g/dL |
| Text | "Clear" |
| Positive / Negative (and similar lists) | HBsAg: Non-reactive |
| Fixed dropdown | Colour: Yellow / Amber / … |
| Calculated: A ± × ÷ B | VLDL = TG ÷ 5 |
| Formula / multi-calculation | LDL = TC − HDL − TG/5 |
| Culture & sensitivity | organism + medicine grid (§2) |
| Rich-text narrative | biopsy report |
| eGFR calculator | CKD-EPI 2021 |

**Reference ranges** (=PMS):
- A single range, gender-wise, **age-wise** (+Better: PMS has gender only), cut-off, ≤ / ≥ / =, or custom text
- **Critical low/high**, which drives the critical-value log and alerts

**Formulas** (+Better):
- Formulas are checked when saved: unknown names and circular references are refused, and a test calculation shows the result. PMS accepts free text, and we found a seeded formula that counts cholesterol twice (doc 04 §3).
- *Security:* formulas run in a **safe expression parser**, never as code (`eval`).

**Profiles** (panels): several tests at one price. =PMS

**Starter catalog** (+Better): a new lab starts with about 300 common Pakistani tests, with parameters and typical ranges, **marked "verify before use"**. The lab must confirm ranges for its own machines (doc 03 §7). This is the biggest time-saver when a lab switches from PMS.

**Import from PMS Excel exports** (tests, rate lists, patients): +Better, in the MVP.

## 1a. Fees and prices

| Price item | Where it's set | Rule |
|---|---|---|
| **Test price** (what the patient pays) + **cost** (what it costs the lab) | Test form | =PMS. Cost feeds the Test Performance report |
| **Profile (panel) price** | Profile form | One price for a group of tests, usually lower than the sum |
| **Rate lists** | Per referral **and per collection center** | Override the price per test; set referral share % and lab share; bulk discount by test type; duplicate a list (=PMS) |
| **Extra charges** | Settings → Charges | **+Better:** home-sampling fee, urgent/priority fee, report-copy fee, each a line on the invoice |
| **Discounts** | Invoice | Per test (Rs or %) and on the whole invoice; **limited by role** ("up to 10%"), and a bigger one needs the owner's approval (+Better) |
| **Less (write-off)** | Payment | =PMS; reason required (+Better) |
| **Price history** | Automatic | Every price change is logged; **old invoices keep the price they were booked at** (doc 02 §4) |
| Tax | | Not in the MVP. Lab tests are generally not taxed; to be confirmed with an accountant before launch |

**Money rules:** all amounts are stored in **paisa as whole numbers**, so shares and discounts never round wrongly. The lab/referral split is calculated once when the invoice is saved and stored with it.

## 2. Medicines (for culture & sensitivity)

- **Medicine list** grouped by **antibiotic class** (e.g. Penicillins, Cephalosporins, Quinolones). Each medicine has a name, class, active flag and print order. =PMS
- **Organism list** (E. coli, Klebsiella, …), editable. =PMS
- A C&S parameter links to the medicines it reports. In result entry each one gets **S / weak S / I / R** (+ optional zone size / MIC: +Better). The report prints them grouped by class.
- Starter lists come with the catalog. +Better

## 3. Patients

- Fields as PMS:
  - phone with the Pakistani mask, name, father/husband, age (Y/M/D) or DOB
  - gender (incl. Newborn/Child), marital status, city, CNIC, passport, blood group, occupation, photo
- **Patient Fields setting:** 21 fields, each Show / Required. =PMS
- Registration number (`PRN-…`). **Returning patient:** search by phone, auto-fill, past invoices, **previous results** (used on reports and for the delta check). =PMS / +Better

## 4. Invoices (reception)

- **Create invoice:**
  - patient → collection center → date → referred by (this loads that referral's rate list)
  - sample source (in lab / brought / home sampling)
  - tests via instant type-ahead, with a per-test discount (Rs or %)
  - priority (Regular / High / Top), auto-send report, note, invoice discount
  - payment (Cash / Online / Card), **Less** (write-off)
  - **Save** / **Save & Print**

  Status: =PMS
- Keyboard-first: the whole flow works without the mouse, with a target of **under 60 seconds**. +Better
- **Numbering:** branch prefix + year + counter; patient number; LIS id for analyzers. =PMS
- **Edit:** shows a `*` like PMS, **never costs a quota unit**, and the change is logged with before/after. +Better
- **Delete:** soft delete **with a reason**, a Deleted Invoices screen, and an owner alert; the unit is refunded within 24h. +Better
- **History:** money **and** medical events (results, approvals, amendments). +Better: PMS logs money only.
- **Dues / payments:** receive, mode, Less, balance, payment history. **Delete last payment asks for confirmation and a reason** (+Better: PMS deletes instantly).
- **List screen:**
  - filters: date, text, test, center, referral, department, dues only
  - column chooser **saved on the server per user** (+Better: PMS saves it only in the browser)
  - Excel export

## 5. Samples

- Receive sample per test or **Receive All**; this starts the TAT clock. =PMS
- **Reject sample with a reason → recollect** (+Better: PMS only has "discard", which just undoes).
- **Barcode stickers** (Code 128) with the invoice/sample id, sized in mm by the sticker settings. =PMS

## 6. Results and approval

- One screen per invoice, a section per test:
  - grid with Test | Value | Range | Unit
  - **live flags**: High / Low, and Critical (red)
  - live calculations
  - reporting time

  Status: =PMS
- **Critical value log:** who was informed, when, and comments. =PMS. **Plus an automatic alert** to the pathologist (and the referring doctor, if chosen). +Better
- **Delta check:** warns when a value differs sharply from this patient's previous result. +Better
- **Approve** has its own permission; **digital signature** of the pathologist on the report. =PMS / +Better
- **Amend after approval** creates a new version with a reason; the old version is kept. +Better
- **Analyzer results** arrive as "pending review". Later (v1)

## 7. Printing (all printouts)

All printouts are HTML templates. Invoice and lab order print straight from the browser; reports and stickers are also made as PDFs (doc 03 ADR-07). Every setting shows a **live preview** (+Better).

| Printout | Contents | Options |
|---|---|---|
| **Invoice / receipt** | Lab header, patient, tests, money, **"get your report online" instructions + QR**, bottom text | A4 / A5 / **A8 = 80 mm thermal receipt** · margins · font size · header/footer image · designs · watermark · 24 drag-ordered fields · show username / result time · **Print, PDF, WhatsApp** (=PMS) |
| **Report** | Header (logo, **barcodes, QR "verify online"**), patient block, results with ↑/↓ flags and gender/age range, **previous result column**, interpretation, C&S grid, doctors section, signature, "printed by / at" | A4 / A5 / Letter / Legal · **plain paper** (prints header/footer) vs **letterhead** (hides them, own margins) · **colour / black & white** · **break pages per test** · print selected / all · **Do not print previous** · PDF · only approved tests print (=PMS) |
| **Sticker** | Barcode, patient name, age/gender, invoice no., test/sample, date | width × height in mm (PMS default 38 × 28), line height, font 7-11, 9 drag-ordered fields (=PMS) |
| **Lab order (worksheet)** | Blank parameter sheet per test for the bench | per test / all (=PMS) |
| **Reports & lists** | Any report or list | PDF + Excel (=PMS) |

- Every print is recorded ("Printing detail"). =PMS
- Collection centers can use their own print settings or share the main lab's. =PMS
- *Printing tech:* thermal receipt and label printers work through the normal browser print dialog with the right paper size. "Silent" one-click printing needs a small helper app on the PC. **Later**, if labs ask for it.

## 8. Delivery to patients

- **Secure report link** (random, expiring) + **QR verify page**. +Better
- **Patient page:** invoice no. + access code, **dues gate + approval gate exactly like PMS** (decided), Download / Download All. =PMS
- **WhatsApp:**
  - MVP: click-to-chat, like PMS
  - **Later (v1):** automatic sending via the official API on the lab's own number
- **SMS** via the lab's Android phone. **Shows an error when there's no phone number** (+Better: PMS fails silently). *Build note:* first check whether an existing open-source Android SMS-gateway app can be used before writing our own.
- **Email** for reports and invoices. =PMS
- Templates with smart tags (`{name}`, `{invoice}`, `{link}`…), and **auto-send on invoice create / report approved**. =PMS

## 9. Referrals, rate lists, money

- **Referrals** (Doctor / Agent / Lab) with a rate list, **free read-only portal login** (decided). =PMS / +Better
- **Rate lists:** per-test patient price, referral share %, lab share; discount by test type; duplicate a list. =PMS
- **4 commission modes:** discount from the lab / from the referral / from both / on the total received. =PMS
- **Expenses, ledgers, advance payments.** =PMS
- **Outsource labs:** send tests out, receiving report. =PMS

## 10. Reports (11) and dashboard

Cash Flow (incl. "today & tomorrow only" permission), Cash Flow Summary, Labs Report, Outsource, Referrals, Test Performance, TAT, Critical Values, Financial Summary, Pending Samples, Pending Tests. All have PDF + Excel. =PMS

Dashboard: totals, top tests, invoices per day, top centers and referrals. =PMS

## 11. Stock

Items (unit, qty, batch, expiry), **automatic use per test**, low-stock and expiry alerts (+Better). =PMS

## 12. Admin and settings

- **Users** with a **2-device limit**; **starter roles** + permissions with limits (e.g. "discount up to 10%"); branch data scope. +Better
- **Collection center tree** with members and roles. =PMS
- **Account settings:** lab name, phone, owner, city, address, PHC Reg #, SMS app token. =PMS
- **Notifications:** owner alerts (doc 02). +Better
- **Subscription page:** pool balance, ledger lines, renew / top-up, upload a payment receipt (doc 02 §5). +Better
- **Lab website:** Later (v1) (+Better)

---

## 13. MVP build order (thin slices, each one usable)

Design decision: **build in vertical slices, not layer by layer.** Each slice goes from the database to a working screen, so a real lab could try it early. I rejected building "all database tables first, then all screens" because nothing works until the very end, and mistakes surface late.

| Slice | Delivers | Done when |
|---|---|---|
| 0. Foundation | Lab accounts + subdomain, login + 2FA, users/roles, branches, audit log, superadmin (plans, subscriptions, ledger, receipt verify) | Two test labs can't see each other's data (automated test) |
| 1. Catalog | Departments, sample types, test builder (all 10 types + formulas), profiles, medicines/organisms, starter catalog, Excel import | A full CBC, LFT and urine C&S can be defined |
| 2. Reception | Patients, invoice create/edit/delete, payments, quota pool, **invoice print + stickers** | A patient can be booked and the receipt printed in < 60 s |
| 3. Lab bench | Sample receive/reject, lab order worksheet, result entry with live flags and calculations, critical log, approval, **report print + PDF** | A CBC report prints on plain paper and letterhead |
| 4. Delivery | Secure link + QR, patient page with dues/approval gates, click-to-chat WhatsApp, SMS app, email, auto-send | A patient receives and opens a report |
| 5. Money | Referrals + portal, rate lists + 4 commission modes, expenses, ledgers, outsource, 11 reports + dashboard | The owner closes a day's cash |
| 6. Settings polish | Print settings with live preview, patient fields, owner alerts, stock | A lab can make its printouts look like its current ones |

**Scope (decided 2026-12-22):** editable lab website, automatic WhatsApp API, analyzer bridge and QC move to **v1**. Branding (logo, subdomain, printouts, patient page) stays in the MVP.
