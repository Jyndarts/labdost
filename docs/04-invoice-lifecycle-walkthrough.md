# 04 — Invoice Lifecycle Walkthrough (every button)

**Method:** On 2026-12-21 we created **one dummy invoice** in our own PMS account (patient `DEMO TEST - DO NOT PROCESS`, no phone number, no referral, auto-send off). It had 6 tests chosen to cover all 10 result input types. We pressed every button on it and then deleted it. Screenshots are in `research/raw/invoice/shots/` (other patients blurred).
**Side effects:** 2 quota units used (see §9), 1 WhatsApp link counted, the dummy patient record (PRN-18941) is still in Patients, and the deleted invoice is in Deleted Invoices.

```mermaid
flowchart LR
  A[Create invoice] --> B[Collect sample<br/>test-tube icon]
  B --> C[Print sticker<br/>PDF 38x28mm]
  B --> D[Enter results<br/>accordion per test]
  D --> E[Approve<br/>tick box, own permission]
  E --> F[Print report<br/>plain / letterhead]
  E --> G[Patient portal<br/>dues gate + approval gate]
  A --> H[Dues - Payments]
  H --> G
  A --> I[Send: WhatsApp link / Email / SMS]
  A --> J[Edit · Notes · History · Lab order · Delete]
```

## 1. Create invoice (header pencil icon, or "Create Invoice" on a patient page)
| Control | What it does |
|---|---|
| Phone | Pakistani mobile mask `03__-_______`; optional |
| Name\*, Gender\* | The only required fields |
| Father/Husband, DOB or Age (+ Year/Month/Day), Marital status, City | Patient details; per-lab show/hide/required via *Patient Fields* setting |
| Collection Center | Defaults to "Self" |
| Date\* | Invoice date-time (editable, so back-dating is possible) |
| Referred By | Referral (doctor/agent/lab); drives rate list and commission. "Referred By Name" = free-text referrer |
| Samples (multi) + source | Auto-filled from chosen tests (Blood, Urine, Specimen…); source = Taken in lab / Brought / Home sampling |
| Select Tests | **Awesomplete** client-side search over the whole catalog (instant). Picking a test adds a row with price, sample container, processing time and **expected result date** (now + processing time) |
| Per-test discount | Rs or %; delete-row button |
| Priority | Regular / High / Top |
| Auto Send Report When Ready | Sends a report link automatically on approval |
| Note | Free text |
| Discount on invoice, Received + mode (Cash/Online/Card), **Less** | Less = write-off |
| **Save** / **Save & Print** | Both call `CreateInvoice`; Save & Print opens the invoice print |

**Numbering:** `AC-1226-000400` = lab prefix + MMYY + lab counter; `PRN-18941` = patient registration no.; `66` = serial no.; internal id `19077` (also shown as **LIS Id** for analyzers).

## 2. Row "Actions" menu (11 items, each behind its own permission)
| Action | Permission | What happens |
|---|---|---|
| Enter Result | `TestResult.Add` | §3 |
| Print Report | `TestResult.PrintReport` | Test list → per-test **Print** / **Print All** / **Download PDF**, "Do Not Print Previous Report" |
| Send Report | `TestResult.SendReport` | Choose WhatsApp or Email → pick saved Contact, type number/email, or "send to patient" |
| Send Notification | `TestResult.SendNotification` | Invoice-created / Report-ready message × WhatsApp or SMS |
| Print Invoice | `TestResult.PrintInvoice` | Bill + "how to get your report online" text, **Print**, **Download PDF**, **WhatsApp Invoice** |
| Dues - Payments | `TestResult.PaymentsDetail` | §5 |
| Edit Invoice | `Invoice.Edit` | Same form as create (`CreateInvoice` again). Edited invoices get a `*` in the list |
| Delete Invoice | `Invoice.Delete` | "Are you sure?" (no reason asked). Soft delete → Deleted Invoices (who + when) |
| History | `Invoice.History` | Audit trail: invoice created/updated, payment received/deleted, with amounts. **Result entry and approval are NOT logged here** |
| Lab Order | `LabOrder` | Per-test paper **worksheet** listing the parameters for the bench |
| View Patient | `ViewPatient` | Patient profile (photo, all fields, invoice history, Create Invoice, Edit, PDF) |

Approving is a separate permission: `TestResult.MarkComplete`.

## 3. Enter Result
- One pop-up, **accordion per test**, each with **Reporting Time** and an **Approve** tick box.
- Grid per parameter: **Test | Value | Limit | Unit**, with sub-headings (e.g. *Leucocytes*, *DLC*).
- **Live checks while typing:** out of range → red box; at or past critical → **"Critical"** button. That button opens a **Critical Value** log (Inform To, Comments, Save/Delete).
- **Live calculations:** e.g. Lipid Profile LDL = TC − HDL − TG/5, VLDL = TG/5, TC/HDL ratio.
- **Input types seen:** numeric with ranges (gender-wise), dropdown (Positive/Negative/Reactive/Seen…), culture outcome list, **antibiotic sensitivity grid** (S / weak S / I / R), free text, **TinyMCE** rich-text (biopsy narratives and interpretive comments on every test).
- **eGFR calculator** (2021 CKD-EPI) button appears when a test has an "eGFR" parameter.
- **Save** / **Save & Print**: one call `TestService/TestReport` for the whole invoice (stores `IsCritical`, `CriticalInformTo`).
- **When reopened:** each value is labelled High / Normal / Low.
- **Data-quality example:** the seeded "Total Lipids" formula counts Total Cholesterol twice. Formulas are free text with no validation.

## 4. Sample collection (test-tube icon in the hidden "Sample" column)
- List: Test | Sample | Sample Id | action.
- **Receive Sample** (per test) ↔ **Discard Sample** (just undoes; no rejection reason, no recollection flow).
- **Receive All Samples**, **Print Sticker**. The sticker is a **server-made PDF, 38 × 28 mm, one label per invoice**, generated by **wkhtmltopdf 0.12.4**.
- Receive time is the start of the TAT clock (TAT report: S.R.D → R.A.D).

## 5. Dues - Payments
Fields: Total, **Receive** + mode, **Less**, Balance (auto). Payment history table (each row: total, less, received, balance, mode). **Delete Last Payment** acts **instantly, with no confirmation**.

## 6. Printing the report
- Per-test HTML page (`/App/Print/PrintReport?invoiceId&TestId&printPrevious`).
- **Only filled parameters print**; ↑/↓ arrows; gender-aware normal range; lab-logo watermark.
- Header: lab logo, **barcodes** (invoice no., date-serial), **"Track Online" QR code** (→ online report with access code), patient block.
- Footer: "Electronically Verified Report, No Signature(s) required" + the lab's doctors and staff with qualifications.
- Buttons: **Color Report** ↔ Black & White (default), **Break All Pages** ↔ Remove page breaks, **Print On Plain Paper** (prints header/footer), **Print On Letterhead** (hides them; own margins).
- Every print calls `MarkInvoicePrinted` ("Printing Detail" column).

## 7. Sending
| Channel | How it really works |
|---|---|
| WhatsApp (report, invoice, notification) | Server returns a **click-to-chat link** (`api.whatsapp.com/send?phone=…&text=…`); staff press Send in WhatsApp themselves. No WhatsApp API. Counted in the "WhatsApp Messages Counter" |
| Email | Sent by the server; counted |
| SMS | Sent by the server via the lab's **Android SMS app**. With no phone number it **fails silently** (no error shown) |

Message template (Report Ready): greeting + invoice no. + "collect from lab" + short link `acdl.pmsapp.cloud/rp?l=rp{invoiceId}-{tenantId}` + lab phone.

## 8. Patient portal (public)
- Entry: lab website → "Check Online Report" → **Invoice Number + Access Code** (4 digits), or the QR code, or the short link.
- Branded with the lab logo; "Powered by PMS".
- **Dues gate:** with a balance owed, every test says "Pending Dues" and nothing downloads.
- **Approval gate:** after payment, only approved tests show **Download**; others say "Pending…". "Download All" is also available.
- Download opens `/App/Print/OnlinePrintReport?invoiceId&TestId&printPrevious=true&tenant=…`.
- After the invoice is deleted, the link says "Invoice number or access code is incorrect".

## 9. Quota and counters (Subscription page)
- Before: **21/300**. After create + results + payment + edit + delete: **23/300**. The total invoice count rose by only 1 (472 → 473 → 472 after delete), so **one of our saves after creation (most likely Edit, which re-calls `CreateInvoice`) used an extra unit**, and **deleting gives nothing back**.
- Counters shown: SMS, Promotional SMS, WhatsApp, Email, Invoices, Users (1/5), Collection Centers (2/2), Balance. Payment is by bank transfer to the vendor.

## 10. Other screen controls
- **Customize Table:** 25 optional columns (incl. Sample, LIS Id, Printing Detail, CNIC, Passport…) + zoom; saved **only in that browser** (localStorage).
- **Excel** export of the list; **Export Results** (monthly patient reports to Excel; not run, because it would export real patient data); refresh; filters (date range, text, tests, collection center, referral, department, due-only).
- **Header:** create-invoice pencil, **settings gear** (Patient Fields, Invoice, Report, Sticker, Account settings), notifications bell, light/dark theme, profile menu (My Profile, Update Password, Subscription, Apps → PMS SMS App APK, Logout), and a subscription-warning slot.

## 11. Button coverage (the 11 actions)

✅ pressed and observed · 🔎 opened, and behaviour read from the page's own script (not pressed: it would send to a real person, export real data, or needed a test we didn't have)

| Action | Inside it | Status | What it does |
|---|---|---|---|
| Enter Result | value entry, live flags, calculations | ✅ | §3 |
| | Approve tick box | ✅ | Marks a test complete (own permission) |
| | Critical button → Inform To / Comments → Save / Delete | ✅ opened, 🔎 Save/Delete | Save stores who was informed + comments on that value (sent with the results save); Delete clears them |
| | Save / Save & Print | ✅ | One call saves all tests; Save & Print opens Test Reports |
| | eGFR calculator | 🔎 | Button appears only when a test has an "eGFR" parameter; none of our 6 tests had one |
| Print Report | per-test Print | ✅ | Report page in a pop-up (§6) |
| | Print All | 🔎 | All tests in one print view (`PrintReport?TestId=a,b,c`) |
| | Download PDF | 🔎 | No tests ticked → PDF of all tests; some ticked → only those (`OnlinePrintReport`, opens in a new tab) |
| | Do Not Print Previous Report | 🔎 | Switches off the "previous result" column (`printPrevious=false`) |
| | Color / Break pages / Plain paper / Letterhead | ✅ | §6 |
| Send Report | WhatsApp → contact / number / to patient → Send | ✅ | Opens a click-to-chat link (§7) |
| | Email → contact / email / to patient → Send | 🔎 | Server sends the email; "Email sent." message; counted |
| Send Notification | Invoice / Report → SMS | ✅ | SMS via lab phone; silent failure without a phone number |
| | → WhatsApp | 🔎 | Same click-to-chat link mechanism |
| Print Invoice | invoice view | ✅ | Bill + online-report instructions |
| | Print Invoice / Download PDF | 🔎 | Browser print / server PDF |
| | WhatsApp Invoice | 🔎 | Pick number → click-to-chat link with the invoice (same mechanism as reports) |
| Dues - Payments | Receive, mode, Less, Save, Delete Last Payment | ✅ | §5 |
| Edit Invoice | change + Save | ✅ | Same form as create; used an extra quota unit; marks invoice with `*` |
| | add/remove test, Save & Print | 🔎 | Same as create (rows can be removed even after results exist) |
| Delete Invoice | Are you sure? → Yes | ✅ | Soft delete; patient link stops working; no quota refund |
| History | list | ✅ | Money/invoice events only |
| Lab Order | per-test Print | ✅ | Blank parameter worksheet |
| | Print All | 🔎 | All tests on one worksheet |
| View Patient | profile page | ✅ | §2 |
| | Create Invoice | 🔎 | Opens the invoice form with this patient pre-filled (returning patient) |
| | Edit Patient / Change Image / PDF | 🔎 | Edit pop-up then page reload / photo upload (png, jpg) / patient list PDF |
| Row extras | Sample test-tube, Notes, LIS Id, Print column | ✅ | §4, §10 |

**Not run on purpose:** Excel export and Export Results (they would export real patients' data), and the final "Send" for email (it would email a real address).

## 12. Security observations (passive; nothing was tried on other patients)
1. **The short report link carries no secret.** `rp?l=rp{invoiceId}-{tenantId}` redirects to the report page **with the access code filled in**. Both numbers are sequential, so changing the number would very likely open other patients' report pages. We did **not** try any number other than our own. (Decision 2026-12-21: we will not report this to PMS; it's recorded as a lesson for our own design.)
2. The download URL `OnlinePrintReport?invoiceId&TestId&tenant` also has no secret in it. Whether the server checks anything else is unknown and untested.
3. The access code is only 4 digits.
4. Payment deletion has no confirmation; invoice deletion has no reason; result changes are not in History.
