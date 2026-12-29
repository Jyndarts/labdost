# 07: UI/UX direction

**Starting point:** the user likes the PMS look. PMS uses **Metronic**, a commercial admin theme by Keenthemes (doc 01 §3). From the user's screenshots (Dashboard, Invoices): a **top navigation bar** (not a sidebar), a light grey page with white rounded cards, bright stat tiles, and dense tables with a dark header.

## Design decision: same *feel*, our own build

| Option | For | Against |
|---|---|---|
| **A. shadcn/ui + Tailwind (chosen)** | Free (MIT licence); the components are copied into *our* code, so we own and can change everything; the most common React stack, which AI writes most reliably; easy to give a Metronic-like light admin feel | We design our own colours and spacing (a small one-time job) |
| B. Buy Metronic (it has a React + Tailwind edition) | Exactly the look you like, ready-made | A SaaS that charges its users needs the theme's **extended / SaaS licence** (check the price and terms on Keenthemes before buying). Also, **our app would look the same as PMS**, so a lab switching over sees "the same thing" instead of "the better thing" |
| C. Ant Design / MUI | Many ready data components | Heavy, with a recognisable "generic admin" look; harder to make feel like ours |

**Never** copy PMS's CSS, images or layout files. Their theme is licensed to them, and their brand is theirs. General layout ideas (top menu + cards + tables) belong to nobody and are fine to use.

## What we keep from PMS (it works)

- **Top navigation bar** with the modules (Dashboard, Invoices, Patients, Collection Centers, Reports, Administration) and icons on the right for **Create Invoice**, settings, notifications, light/dark theme, menu
- Light theme, white cards on a soft grey background, one accent colour
- Dense tables with filters on top, an actions menu per row, and a column chooser
- Pop-ups for quick tasks, accordion per test in result entry
- Live red flags on out-of-range values

## What the user likes in the screenshots (2026-12-22)

| Element | Seen in PMS | Labdost keeps it as |
|---|---|---|
| **Stat tiles** | 6 bold colour tiles (Patient Visit, Test Booked, Pending Reports, Cash Receive, Dues, Invoice Delete) with a textured pattern | Same idea, one colour per meaning; each tile **clickable** to the filtered list, and showing **change vs yesterday** |
| **Charts** | Money donut, report-status donut, most-demanded tests, invoices per day | Same, plus clear empty states |
| **Top lists** | Top centers / referrals, sort by receivables, patients or tests | Same |
| **Invoice table** | Dark header; invoice no. + patient no. stacked; **gender pills** (pink/blue); green dues tick; **tests as green chips** | Same layout, plus a **status chip per test** (Collected / Ready / Approved) so staff see progress without opening the invoice |
| **Row actions** | One "Actions" dropdown with 11 coloured-icon items | Same dropdown + the 2-3 most used actions (Enter result, Print report, Payment) as **one-click icons** |
| **Filters** | Date range, search, tests, center, referral, department, dues only; Search / Reset; Customize Table; Excel | Same; filters apply instantly (no Search button needed) |

**Bugs seen in PMS to avoid:**
- The empty "Invoices Per Day" chart shows **"Infinity"** on its axis.
- The empty "Most Demanded Tests" chart draws a numbered axis with no data.
- "Ceneter" is misspelt in the table header.

We design **empty states** on purpose, e.g. "No invoices yet today".

## What we do better (UX)

| Where | PMS today | Labdost |
|---|---|---|
| Reception | Mouse-heavy pop-up form | **Keyboard-first screen**: phone → Enter → tests by typing → amount → `Ctrl+Enter` saves and prints. Target < 60 s |
| Result entry | Pop-up; mouse between fields | **Full-screen grid**, Tab/Enter moves down the values, flags and calculations live, previous result shown beside each value |
| Settings | Save → print → check | **Live preview** beside every print setting |
| Status | Hidden columns, icons | Clear coloured status chips: Booked → Collected → In process → Ready for approval → Approved → Delivered |
| Errors | SMS fails silently; payment delete with no confirmation | Every failure is shown; risky actions ask for confirmation and a reason |
| Owner on the phone | Desktop pages squeezed onto a phone | A **mobile-first owner dashboard**: today's cash, dues, pending approvals, alerts |
| Customisation | Column choice saved in one browser only | Saved per user on the server |

## Design system basics

- **Font:** Inter for English (as PMS uses), with an Urdu-ready font (Noto Nastaliq Urdu) added later for Urdu text.
- **Colours:** one brand accent (Labdost's, not PMS's), plus fixed meanings: red = critical/high, amber = attention, green = normal/approved, grey = pending.
- **Sizes:** an 8-pixel spacing grid; tables in a compact density by default (labs work with long lists).
- **Accessibility:** colour is never the only signal (a flag also shows ↑/↓ and text); keyboard focus is always visible.
- **Screens to design first** (they decide whether labs switch): Reception, Result entry, Report print preview, Owner dashboard.

## Before building the UI

The Dashboard and Invoices screenshots have been received (see above). Still useful: the **Create Invoice** form and **Enter Result** screen, since those are where staff spend most of their time.
