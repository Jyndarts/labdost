# 05: PMS modules, reports and settings (read-only tour)

Explored 2026-12-21 on the live account, **read-only**: every request that would change data was blocked by the browser tool, and no exports were run. Patient rows were blurred throughout. Raw capture: `research/raw/modules/modules.json`.

## 1. Reports

| Report | What it shows | Filters / options | Labdost note |
|---|---|---|---|
| **Cash Flow** | 11 columns of money in, per invoice | collection center, user, "dues received" | Permission option *"Only View Today & Tomorrow"*, so receptionists can't see history. **Copy this idea.** |
| **Cash Flow Summary** | Totals by day | date range | |
| **Labs Report** | 14 columns, including **Lab Share** and **Ref. Share** | center, referral | |
| **Outsource** | 2 types: *Test Report* and *Receiving Report* | outsource lab | Tests sent to other labs |
| **Referrals** | Commission per referral | **4 share modes**: cut discount from the lab, from the referral, from both, or calculate on total receivable | The share mode is a real business rule. Our model must support all 4 |
| **Test Performance** | Count and cost per test | "Don't print cost" | |
| **Turnaround Time (TAT)** | Sample received → result → approved, and who approved | date range | |
| Also in permissions, not explored | Critical Value, Financial Summary, Pending Samples, Pending Tests | | So there are **11 reports**, not 7 (doc 01/02 said 7) |

All reports have **PDF and Excel** export. The **Dashboard** shows totals, top tests, invoices per day, and top centers and referrals by receivables, patients or tests.

**Gap for Labdost:** every report is a flat table to print. Nothing tells the owner *what changed* (e.g. "Dr. X sent 40% fewer patients this month"). A short **"owner's weekly summary"** on WhatsApp is cheap to build and very visible.

## 2. Master data modules

| Module | Fields captured |
|---|---|
| Collection Center | Name, CC code, email, rate list. It's a **tree** (centers inside centers). Each center has **Members** (users) and **Roles** tabs, with "Add member". Right-click menu: Edit, Delete |
| Referral | Name, phone, type (Doctor / Agent / LAB), rate list, address, **login access** (email + password), active |
| Rate List | Per test: patient price, referral share %, lab share; "add discount by test type" |
| Test | Processing-time options; profiles; medicine list grouped by antibiotic class; department with a head department |
| Stock | Name, unit, qty, batch, expiry |
| Daily Expense | Date, name, amount, notes; PDF/Excel |
| Contacts | Display name, email, WhatsApp |
| SMS Campaign ("paid service") | Name, message, date range → counts unique phone numbers |
| Users | Details tab + roles tab, admin flag |

## 3. Roles and permissions: 94 checkboxes

PMS uses ABP's permission tree. Grouped:

- **Pages**: Account settings · Collection Center (C/E/D) · Contacts · Daily Expense · **Invoice** (Create, Edit, Delete, *Edit Test Price*, History) · Lab Order (*Update Sample Collection Status*) · Ledger · Referral Rate List · Referrals · Reports (11 + *Only View Today & Tomorrow*) · Roles · *Show Deleted Invoices Screen* · SMS Campaign · Stock · WhatsApp Templates · **Test Result** (Add/Edit, *Approve Report*, *Update Reporting Time*, Dues-Payments, Export, *Payment Delete*, Print Invoice/Report/*Pending Approval*/*Pending Dues*, Send Notification, Send Report) · Tests (*Change Price*) · Test Department · Test Stock · Users
- **Settings**: Dashboard · Invoice / Report / Sticker / Patient Form settings · Notifications · Subscription Management · View Patients

**What's good:** it is fine-grained around **money risk**, for example separate permissions for *Edit Test Price*, *Payment Delete* and *Print Pending Dues Report*. This matches how lab owners think: "I don't trust staff with discounts."

**Gaps (our chance to be better):**
1. **No starter roles.** The owner must tick 94 boxes. Labdost ships ready roles (Receptionist, Technician, Pathologist, Accountant, Center Staff) that the owner can adjust.
2. **No data scope.** A permission says *what* you can do, not *whose data*. A center's staff should see only that center's patients. (The Members tab hints at this, but it isn't visible in permissions.)
3. **No limits, only on/off.** Better: "can give discount **up to 10%**", "can delete payment **only same day**".

## 4. Notifications

Only **3 event types** (invoice deleted, invoice edited, new user registered) plus PMS announcements, which can't be turned off. There's one master on/off switch.

**Gap:** nothing about the things owners actually lose sleep over. Labdost should add: critical value found, quota at 80%/100%, a payment deleted, a discount above X, a report pending approval more than N hours, and the daily closing cash total. These go out via WhatsApp/push, not only as a bell icon.

## 5. Print settings (the deepest module in PMS)

| Setting | Options |
|---|---|
| **Invoice** | A4/A5/A8 · margins · font 11-16 · orientation · font style · header image + 4 header designs · footer image · 7 patient-detail designs · 3 border designs · watermark · 3 body designs · **24 printable fields, drag to reorder** · auto-send message on create · show result time · show username · bottom text · centers can share settings |
| **Report** | A4/A5/Letter/Legal · separate margins for plain paper, letterhead and PDF · font 12-16, body 12-20 · 4 header, 10 patient-detail, 3 border, 5 body designs · watermark + transparency · drag-ordered fields · doctor names / doctors section · auto-SMS on completion · approved-by name · printing detail · WhatsApp Web vs Desktop app · centers can share |
| **Sticker** | Height/width in mm, line height, font 7-11, 9 drag-ordered fields |
| **Patient form** | 21 fields, each Show / Required |
| **Account** | Lab name/phone, owner, city, address, **SMS App token**, **PHC Reg #** |

**Lesson:** labs care a lot about how the printout looks, because the report *is* their brand. PMS answers this with many fixed "design 1..10" choices. **Labdost should match the coverage**, but with a live preview (change a setting and see the page update), which PMS lacks: there you save, print and check.

## 6. What this changes in our plan

- Reports: plan for **11**, not 7, and support all **4 referral share modes**.
- Roles: starter roles + center data scope + limit-based permissions (doc 02 P1).
- Notifications: owner-focused alert list (doc 02 P1, small build).
- Print settings: same coverage + live preview (doc 02 P1, since this is what a lab compares first when switching).
