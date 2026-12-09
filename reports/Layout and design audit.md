# Layout and design audit (web app)

Date: 2026-12-09 · Audit only: no app code changed, nothing committed or deployed.

**How this was checked.** I ran the private rehearsal copy of the site on this machine with **made-up data and fake accounts only**
(`platform/scripts/rehearsal/`, fake export, no production data). The company background was set to the **"Mountain house" photo**
in that copy, because the photo is what you complained about (the default is plain dark). A script opened every main page as
**owner, office, field (no money switch), sub, client (portal), and field, sub and office in Spanish**, on a **computer (1440 px wide)**
and an **iPhone 14 (390 px)**: 219 page views, plus a second script that opened drawers, sheets and forms on the phone, tried a wrong
password, and loaded pages on a simulated slow phone connection. Every page was measured in the browser (what is behind each
piece of text, contrast, tap-target sizes, tables wider than the screen, fonts, button shapes, page length).

**Labels used below.** **[Fact]** = measured or seen in a screenshot. **[Opinion]** = my judgment.
Contrast is the standard WCAG ratio: **4.5 : 1 is the minimum for normal text**; 1 : 1 is invisible. For text with a see-through
box behind it I measured against a bright patch of the mountain photo (the brightest 10% of the picture), i.e. the worst spot.

**Screenshots** are all in
`/tmp/claude-0/-home-user-Ultra-Builders/87a173c9-0dbe-519a-83a0-6923a4f77b66/scratchpad/design-audit/`
(below, only the file name is given; it is always in that folder). Names are `<who>-<desktop|phone>-<page>.png`; `-full.png` is
the whole phone page top to bottom; `x-...` are the drawer / sheet / slow-connection shots. Raw measurements: `_measure.jsonl`.

**Navigation (menus, two apps, duplicate clocks/assistants, phone bars):** already covered by `platform/docs/plans/navigation.md`;
not repeated here except one line where it touches a layout problem.

---

## Top 10 problems (ranked by how much they hurt daily use)

### 1. Same problem as the Add time form, on other pages: text and boxes you can't read over the photo
- **What's wrong [Fact]:** on several pages, buttons, search boxes and headings sit straight on the background photo with
  almost nothing behind them. Measured: search and "Add an item" boxes are **6% opaque**, buttons like *Mine, Hide done, Fields,
  Filter, Sort, Group* are **8% opaque**, contrast **1.31 : 1** (needs 4.5). Headings with **no box at all**: contrast **1.23–1.34 : 1**.
  Pages where this happens (same result for office and Spanish office on the pages checked):
  - **Project items page** (`/projects/<id>`, the website's punch & tasks page): search, Mine, Hide done, Fields / Filter / Sort /
    Group, the "Add an item" box. Owner, office, field, sub; computer and phone.
  - **Plans viewer** (`/plans/<project>`): the project name, the "Messages" button and the "No sheets yet…" message. Everyone,
    including **clients and subs**.
  - **Portals:** the "Their menu" and "What they see" headings; the "New portal" button is 70% opaque.
  - **Projects list for a sub** (`/projects`): the "Shared with you" heading.
- **Where:** `owner-phone-projects_33333333_3333_3333_3333_333333333333.png` (worst), `owner-desktop-projects_33333333_3333_3333_3333_333333333333.png`,
  `owner-desktop-plans.png`, `owner-phone-plans.png`, `client-desktop-plans.png`, `owner-desktop-portals.png`, `sub-desktop-projects.png`.
- **Who:** everyone who picked a photo background (company or personal); worst on phones outdoors.
- **Why it keeps coming back [Fact]:** the photo look makes every normal button 8% white and every input 6% white by default
  (`globals.css`, `[data-skin="glass"] .btn` / `.input`). They only look fine inside a dark box. And the "no white text on the
  wallpaper" test (`scripts/rehearsal/boxes.cjs`) **never looks at input boxes**, counts any gradient as a box, and does not open
  `/projects/<id>`, `/plans/<project>`, `/messages` or the Hub tabs — so this exact bug can pass the nightly run.
- **Fix:** make the photo look's default button and input solid dark (95%) everywhere, put the loose headings inside their box, and
  extend the boxes test to inputs and the missing pages.
- **Size:** small (style change) + small (test).

### 2. Boxes that are still see-through (below your 90–95% rule)
- **What's wrong [Fact]:** measured box opacity behind text: Hub **Punch List board columns 74–76%**, **Site Photos day box 74%**,
  **client portal "Hi Dana" and "Coming up" boxes 72–74%**, Portals small boxes 70–82%, and the **fixed Add time / Client hours form
  88%** (readable, but under the 90% minimum the test uses and the 95% you asked for). The phone clock sheet lets the page title show
  through behind "Time clock".
- **Where:** `owner-desktop-hub_punch.png`, `owner-desktop-hub_photos.png`, `client-desktop-hub.png`, `owner-desktop-time_report.png`,
  `x-owner-phone-hub-clock-sheet.png`.
- **Who:** everyone; clients see the weakest boxes on their very first screen.
- **Fix:** raise these five boxes to the same 95% dark as the rest.
- **Size:** small.

### 3. Tables on phones are three times wider than the screen
- **What's wrong [Fact]:** only one page scrolls sideways as a whole (Spanish Home, see the per-page list), but inside the box, Hub tables are **900–1,110 px wide on a
  390 px phone**: Change Orders, Plans & Documents, RFIs, Closeout (980 px, 5–7 columns), Estimates (1,110 px, 9 columns),
  Budget (900 px), Invoices "Full ledger" (1,062 px, 10 columns). The columns people need (Amount, Status, Due) are off-screen; you
  must swipe sideways inside a box while the page scrolls up and down. Item names are cut ("Add window in mudroom (made…").
- **Where:** `owner-phone-hub_changes.png`, `x-owner-phone-hub-invoice-ledger.png`, `owner-phone-hub_documents-full.png`,
  `owner-phone-hub_budget-full.png`.
- **Who:** owner and office on phones; field on Documents / RFIs / Closeout.
- **Fix:** on phones show each row as a two-line card (name + amount/status), the way the new invoice list already does.
- **Size:** medium (one shared pattern, applied to 7 tables).

### 4. Every Hub tab spends the top of the screen on the same header
- **What's wrong [Fact]:** every Hub tab repeats the project title box (name, address, "Share with client & subs", date) plus a
  separate row holding only "Project Settings". On a phone that is about **250 px, ~40% of the first screen**; on Punch List the
  first item appears only after scrolling; on Calendar the first screen is header + 12 filter chips and **no calendar**.
- **Where:** `owner-phone-hub_punch.png`, `owner-phone-hub_calendar.png`, `owner-phone-hub_documents.png`, `owner-desktop-hub_rfis.png`.
- **Who:** everyone in the Hub, worst for field crew on phones.
- **Fix [Opinion]:** keep the big title box on Overview only; on other tabs show one slim line (project name + a settings icon), and
  fold the calendar's 12 filter chips into one "Filter" button on phones.
- **Size:** medium.

### 5. Hub Overview on a phone is 7½ screens long, mostly empty space
- **What's wrong [Fact]:** owner's Overview on iPhone measures **7.5 screen-heights** (field: 7.7). Twelve boxes each keep a tall
  fixed height even with one line inside (e.g. Draws, Plans & Documents, Change Orders each hold one row and ~150 px of nothing).
  The phone bottom bar sits over the money tiles on first view.
- **Where:** `owner-phone-hub_overview-full.png`, `owner-phone-hub_overview.png`, `field-phone-hub_overview-full.png`.
- **Who:** owner, office, field on phones.
- **Fix:** let each box shrink to its content, hide boxes with nothing in them, and show at most 3 rows per box with "Open ›".
- **Size:** medium.

### 6. Tap targets too small on phones
- **What's wrong [Fact]:** of 1,528 tappable things measured on the iPhone, **961 are under the 44 px minimum** and **302 are under
  32 px**. Worst pages: My settings (42 under 32 px: switches, up/down arrows), Hub Calendar (16), Portals (15), project items page
  (14), Time pages (the Prev / Next / Download CSV / Review & approve / Show hours buttons are about 28–30 px tall), sign-in (EN/ES
  32 px, "Email me a sign-in code" 30 px).
- **Where:** `owner-phone-settings_me-full.png`, `owner-phone-time_review.png`, `x-owner-phone-time-review-addtime.png`, `owner-phone-portals.png`.
- **Who:** field crew most (gloves, outdoors); everyone on phones.
- **Fix:** a 44 px minimum height for every button, switch and link-button on touch screens (one rule in the shared stylesheet).
- **Size:** medium (one rule, then a visual pass for crowded rows).

### 7. Two different looks: fonts, headings and buttons don't match between the Hub and the website
- **What's wrong [Fact]:** the Hub uses **Poppins**; the website uses **IBM Plex Sans with Archivo headings**; the website's top-bar
  and menu buttons (search, Ask, collapse, avatar) fall back to **Arial** because they don't inherit the font. Page titles come in
  **8 different styles** (Poppins 20/22/24, Archivo 18/20/21/22/24 px). On computer screens I counted **55 different button shapes**
  (heights 30–53 px, corners from square to pill). Toggle switches (Unpaid / Paid / All, By Subcontractor) look the same as action
  buttons (Print, Prepare next draw). The clock sheet in the Hub is a website page inside the Hub, so one screen mixes both fonts.
  15 different text sizes are used, from 8 px up; 1,412 of 6,946 text pieces are smaller than 12 px.
- **Where:** compare `owner-desktop-hub_overview.png` with `owner-desktop-home.png`; `owner-desktop-hub_invoices.png` (toggles vs
  buttons); `x-owner-phone-hub-clock-sheet.png`; the big green ALL-CAPS "I UNDERSTAND" in `owner-desktop-time.png` vs white pills elsewhere.
- **Who:** everyone; it is the main reason the app feels like "two apps" even apart from the menus.
- **Fix:** pick one font set and one small button set (primary, secondary, quiet, toggle), and have the Hub use the same stylesheet tokens.
- **Size:** large (the Hub page is generated and patched in layers; best done together with the navigation rebuild, which already plans one shared stylesheet for the menu).

### 8. Wrong or broken words on screen
- **[Fact]** Overview → Budget vs. Actual box on a project with no budget shows **"undefined — $4,200 of no budget — 100% Over"**
  (`owner-phone-hub_overview-full.png`, about halfway down).
- **[Fact]** Phases / Schedule: the purple milestone dot sits on top of the word "Framing" and its date (`owner-desktop-hub_schedule.png`).
- **[Fact]** Closeout: a row shows only a "?" bubble and no item name (`owner-desktop-hub_closeout.png`).
- **[Fact]** Plans: "Rev Rev 0" (`owner-desktop-plans.png`). Create-a-portal box: "only **them's** items" (`x-owner-phone-portals-new.png`).
  Draws box points to the "(Loan draws tab)", which is now called Draws (`owner-desktop-hub_draws.png`).
- **[Fact]** Calendar month view cuts event names to "Walkthroug…" and "2 Site Photo…" while the cells are mostly empty (`owner-desktop-hub_calendar.png`).
- **Who:** owner/office (money boxes), everyone (schedule, plans), clients (portal wording if it ever shows).
- **Fix:** fix each text; show "No budget set" instead of "undefined / 100% Over".
- **Size:** small.

### 9. Empty pages are dead ends (or a wall of dashes)
- **What's wrong [Fact]:** Budget vs. Actual with no budget shows **about 30 rows of "—"** (2.7 phone screens). Job Cost, Cost Book
  ("The cost book is empty: nothing has been imported yet") and Subcontractors ("The list hasn't been loaded yet.") give a sentence but
  **no button**; the Subcontractors wording reads like an error. Punch List columns say "Nothing here." in grey at 4.29 : 1 on a
  see-through column. The website project page says "No items yet — type one above", but "above" is the see-through box from problem 1.
- **Where:** `owner-desktop-hub_budget.png`, `owner-desktop-hub_jobcost.png`, `owner-desktop-hub_costbook.png`, `owner-desktop-hub_subs.png`.
- **Who:** owner/office on new or small jobs; new staff.
- **Fix:** one empty-state box everywhere: one plain sentence + the one button that fills it ("Set up budget", "Import cost book", "Add business").
- **Size:** small–medium.

### 10. The Hub "jumps" while it loads on a slow phone
- **What's wrong [Fact]:** the Hub is one big page (**about 297 KB** of page before any project data). On a simulated slow phone
  connection the field worker first sees a **different temporary layout** at 0.9 s — a placeholder project called
  "Ultra Builders (rehearsal) Proj…", "Add address in Project settings", **Lender / Loan No. / Loan Amount labels** (shown to a field
  worker without money access, empty), and a bottom bar of 9 unlabeled icons — and then the real layout replaces it at about 3–4.4 s.
  Website pages took about 3.5 s on the same connection and show a calm grey skeleton first (good).
  On this machine (fast), Hub tabs were ready in a median 0.9 s and website pages in 1.7 s.
- **Where:** `x-field-phone-slow3g-hub-punch-0.9s.png` then `x-field-phone-slow3g-hub-punch-3s.png`; compare `x-field-phone-slow3g-home-0.9s.png`.
- **Who:** field crew on job-site signal; anyone on a weak connection.
- **Fix:** show a skeleton in the final layout (or nothing) until the first project data arrives, and never render money labels for field.
- **Size:** medium. (The real speed fix — making the Hub page smaller — is larger and outside a design audit.)

---

## Per-page list

Shots are for the owner unless named. "Phone" = iPhone 14.

### Sign-in
- Good: card is 95% dark and readable; the wrong-password message is clear and in a red box (`x-login-phone-wrong-password.png`). [Fact]
- EN/ES switch and the text links are 30–32 px tall on the phone. [Fact]
- Fields are slightly see-through (the house shows faintly in them); readable. [Fact/Opinion]

### Hub — Overview
- Phone: 7.5 screens long; tall half-empty boxes; "undefined … 100% Over" in Budget box (problems 5, 8). [Fact]
- Computer: "Project Settings" and "Customize layout" each sit alone on a row of their own; the four money tiles are fine. [Fact]
- Field phone: big Clock In button, My Clock box "Clock in ›" and the top-bar clock icon all on one screen (three clocks; covered by the navigation plan). [Fact]

### Hub — Punch List
- Board columns 74–76% opaque; "Nothing here." 4.29 : 1 (problems 2, 9). Phone: first card below the fold (problem 4). [Fact]
- New item drawer (phone): field labels use emoji (👤 📍 ⚑ 📅) unlike the line icons elsewhere; placeholder "+ Add person or su…" is cut; "Delete" is the most prominent button on a brand-new item (`x-owner-phone-hub-punch-newitem.png`). [Fact / Opinion]

### Hub — Phases / Schedule
- Milestone dot covers the "Framing" label (problem 8). Chart is mostly empty grid with one red today-line. [Fact]

### Hub — Calendar
- Phone: first screen has no calendar (header, view switch, 12 filter chips). Desktop: event names truncated in mostly empty cells; "Bills Due" chip nearly invisible when off. [Fact]

### Hub — RFIs
- Desktop fine; "RFI-001" in a monospace font wraps onto two lines. Phone: table 980 px wide (problem 3). [Fact]

### Hub — Plans & Documents
- Filter chips wrap to 2 rows on desktop, 3+ on phone; table 980 px on phone. "Open ↗" is the only underlined blue link style in the Hub. [Fact]

### Hub — Site Photos
- Day box 74% opaque (house clearly visible through it). [Fact]

### Hub — Closeout
- Row with no name shows only "?"; table 980 px on phone. [Fact]

### Hub — Change Orders
- Desktop clean. Phone: amount and status off-screen (problem 3). [Fact]

### Hub — Invoices
- New Unpaid-Bills-style list is good on phone (stats 2×2, two lines per bill). [Fact]
- Desktop: the hint "Invoice numbers are links…" is squeezed into a narrow column under "Total owed"; Unpaid/Paid/All and By Subcontractor toggles look like action buttons. [Fact/Opinion]
- Phone "Full ledger": 4 stacked dropdowns + 10-column table 1,062 px wide. Add-invoice form is a 1,207 px tall box (almost 2 screens) with Documents sections in tiny capital labels (`x-owner-phone-hub-invoice-add.png`). [Fact]

### Hub — Draws
- "What the Lender Will Ask For" uses tiny grey code-like tags (INV, PMT, LW, BVA, DRW) and names the old "Loan draws tab". [Fact]

### Hub — Estimates, Budget vs. Actual, Job Cost
- Estimates table 1,110 px on phone. Budget: wall of dashes when empty. Job Cost: one sentence, no next step. [Fact]

### Estimate / Takeoff, Cost Book, Subcontractors, Unpaid Bills (Hub stand-alone pages)
- Clean dark boxes, readable. No side menu (covered by the navigation plan). [Fact]
- Subcontractors uses the browser's plain dropdowns, not the app's own dropdown style used elsewhere. [Fact]
- Empty states have no button; "The list hasn't been loaded yet." sounds like an error (problem 9). [Fact/Opinion]

### Home (website)
- Readable; good skeleton while loading. [Fact]
- **Spanish phone: the whole page slides sideways.** The calendar header (‹ › and "Abrir ›") is too wide in Spanish, so the page is 397 px wider than the phone and "Abrir ›" is cut off at the edge. It is the only page of 108 phone views that does this (`es-office-phone-home.png`, also `x-field-phone-slow3g-home-0.9s.png`). Fix: let the calendar header wrap or drop the word "Abrir" to an icon on narrow screens. Small. [Fact]

### Time (clock)
- ES/EN and Me/Crew switches float on the photo; which side is selected is hard to tell on ES/EN. Big green ALL-CAPS "I UNDERSTAND" differs from every other main button. On phone the bottom bar covers half of that button at first view (`field-phone-time.png`). [Fact/Opinion]

### Time — Review
- Add time form now solid and readable on phone (`x-owner-phone-time-review-addtime.png`). [Fact]
- Prev / Next / Download CSV / Add time are about 28 px tall; "Download CSV" looks disabled. [Fact]

### Time — Client hours (report)
- **No page title**: the page starts with "Job". Form box 88% (problem 2). [Fact]

### Messages
- First-time "Before you start" box is clear. Empty state "No chats yet" + New chat button: good. [Fact]

### Assistant
- Clean; plain text, no code look. Phone side panel fine (`x-owner-phone-hub-ask.png`). [Fact]

### My settings / Team (company settings)
- Long on phone (4.2 and 4.6 screens). Many small controls (42 under 32 px on My settings). Background thumbnails clear. [Fact]

### Portals
- Two headings straight on the photo; "New portal" 70% opaque (problem 1). Phone: "Copy their sign-in link" text cut at the right edge (`owner-phone-portals.png`). 4.3 screens on phone. [Fact]
- Create-a-portal box on phone is well laid out (except "them's"). [Fact]

### Plans viewer
- Title, Messages button and empty message on the photo, contrast 1.23–1.34 : 1 (problem 1). "Rev Rev 0". Back arrow has no label for screen readers. [Fact]

### Projects list / My Work
- Owner fine. Sub: "Shared with you" heading on the photo. [Fact]

### Project items page (website, `/projects/<id>`)
- The worst page for problem 1 (see-through search, filters, Add box). On phone the project name is cut to "Rehear…" while the address wraps to 3 lines; the tab row runs off the right edge. [Fact]

### Client portal (client)
- Simple and friendly, but "Hi Dana" / "Coming up" boxes 72–74% (problem 2). Top-right avatar is a dark circle with a green dot and no name. [Fact]

### Sub
- Sees "Shared with you" on the photo; project page see-through toolbar. A sub who opens `/hub` (without a portal) lands on **"Set up your company — Create company"**, which invites them to make their own company by mistake (`sub-phone-hub.png`). [Fact/Opinion]

### Spanish
- Field, sub and office in Spanish: labels mostly wrap cleanly. One real break: Home on the phone slides sideways because of the calendar header ("Abrir ›"). Company settings in Spanish has 3 cut-off labels on both screens. [Fact]

### Dark / light
- Consistent: every page is the dark photo look; no page flips to light. White is used for "selected" in some switches and for "primary action" in others, which makes some switches unclear (ES/EN, Unpaid/Paid). [Fact/Opinion]

---

## What's already good (honest)
- **Pages almost never scroll sideways on a phone**: 1 of 108 phone page views (Spanish Home). [Fact]
- **Most Hub boxes are the 95% dark you asked for**, and the Hub tabs read well on a computer. [Fact]
- **The Add time / Fix time form fix works** on phone and computer. [Fact]
- **Spanish mostly fits**: apart from Home's calendar header and a few labels in Company settings, Spanish text wraps without breaking the layout. [Fact]
- **Sign-in, Messages, Assistant and the Create-a-portal box** are clean, readable and use plain language. [Fact/Opinion]
- **The new invoice list** is a good phone pattern (stats 2×2, two lines per bill) — reuse it for the other tables. [Opinion]
- **Website loading**: a calm grey skeleton in the final shape instead of a blank page. [Fact]
- **Motion is restrained** and follows `docs/design/MOTION.md` (no bouncing, drawers slide on the drawer curve). [Opinion]
- **Fast on a good connection**: Hub tabs ready in a median 0.9 s, website pages 1.7 s on this machine. [Fact]

## Limits of this audit
- Made-up data with few records: long real lists (many bills, many punch items) were not seen, so density problems may be worse in real use.
- Contrast for see-through boxes was measured against a bright patch of the default mountain photo; a darker company photo would score better, a brighter one worse. With the "Plain dark" background, problems 1–2 mostly disappear.
- Office pages looked the same as the owner's on every page compared. Spanish office was checked on 6 pages (Invoices, Change Orders, Time review, Portals, Company settings, Home).
- Speed numbers come from this machine and a simulated slow connection, not a real phone on a job site.

DRAFT — review before sending
