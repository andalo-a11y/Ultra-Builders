# Plan: client selections (finishes the client picks, against allowances)

**Status: approved by the owner 2026-12-09** ("yes, build all of it"): the plan and its data rows, with every question
in section 7 answered by its **Suggested** answer (1 contract/accepted estimate with document + page, else Needs input
and hidden from the client; 2 per contract, markup Needs input until set; 3 office and owner build, only
owner/admin/office share; 4 one draft per approval, the office merges; 5 the office presses "Send reminder", nothing
automatic; 6 architects only if switched on per portal; 7 field with the money switch see client prices, our cost and
markup office only; 8 the office reopens with a reason if nothing is ordered; 9 office may approve on the client's
behalf with a required note). DATA-MAP section **§8ah** (owner OK 2026-12-09). Built in
`supabase/migrations/0043_client_selections.sql` (see "As built" at the end). Working agreement followed: plan → owner
OK → code. Related: `docs/plans/daily-logs.md`,
`docs/plans/client-section.md`, `docs/plans/change-orders-field.md`, DATA-MAP §8r (portals), §8v (estimator),
§8ab (supplier materials).

## What are client selections? (plain answer to the owner's question)

1. **Selections are the finishes and fixtures the client chooses**: tile, faucets, appliances, paint colours, cabinets,
   lights, hardware. Each one usually has an **allowance** in the contract (e.g. "Kitchen fixtures allowance $4,000").
2. For each item the office posts **2–4 options with prices, photos and spec sheets**, and a **needed-by date** tied to
   the schedule, so a late choice doesn't hold up the crew or a long-lead order.
3. The client sees a **running total**: how much of each allowance they've used, and whether they're **over or under**.
4. The client **approves online** in their portal; the app keeps a dated record of who approved what, and when.
5. Going **over** an allowance turns into a **change-order draft** for the office to send; approved picks go onto an
   **order list**, and the sub who installs it sees exactly what was chosen (never the price).

## 1. What we have today (facts, from the code)

- **No selections and no client allowances** in the app today.
- The estimator has a cost **basis** and cost source called "allowance" (`takeoff_lines.basis = 'allowance'`,
  `cost_source = 'ALLOWANCE'`, `supabase/migrations/0030_estimator_costbook.sql`; meaning in `src/lib/estimator/model.ts`:
  "Not fully designed or not in the plan set; an allowance the owner should expect to refine"). That is an
  **estimating** allowance, not necessarily a **contract** allowance the client spends. It can be a starting point, but
  only the signed contract/estimate sets the client's allowance (question 1).
- Hub project records hold budget categories (`hub_docs` `projects/<id>`, money fields, office-only, DATA-MAP §8).
- **Change orders** are Hub records (`projects/<id>/changeOrders`), money-only (MONEY_TABS in `src/app/hub/route.ts`);
  the CO log template's statuses are Identified / Notice Sent / Pricing / Submitted / Approved / Rejected / Disputed /
  Void (`02-change-orders/change-order-log.csv`).
- **Portals** (`0024`) give each client/sub/architect a menu of screens; a sub portal can never have `draws`,
  `estimates` or `budget` (`private.portal_kind_ok` in `0024`). Field staff without the money switch never get money
  (`0009`, `0023` cuts amounts out in the database).
- **Hub files** (`hub-files` bucket, 500 MB, image/PDF/Office types, never HTML/SVG; photos stripped of GPS on the
  device) — reused for product photos and spec sheets.
- **Schedule phases** (`projects/<id>/phases`) and calendar events — used for needed-by dates.
- **Messaging** (`0029`) — a client's question about an option goes into the project chat with the office.
- **Owner rule (root CLAUDE.md):** never invent unit prices or clause numbers; anything missing is **Needs input**.
  Also: C3 data includes **signatures**, which the app must not store (`platform/CLAUDE.md`, DATA-MAP decision 7).

## 2. How three competitors do it (from their own help pages; not tested by us)

| | Buildertrend | JobTread | Houzz Pro |
|---|---|---|---|
| Structure | Options grouped into Groups, each Group linked to one Allowance; options start Draft (internal), become Pending when shared, client approves or declines; builder can recall to Draft ([Selections and Allowances Overview](https://buildertrend.com/help-article/selections-and-allowances-overview/)). New workflow for accounts from 12/17/2025; older accounts use a legacy version (same page) | A Selections tab per job, also shown in the Customer Portal; each "Selection Document" lists options ([JobTread blog](https://www.jobtread.com/blog/enhanced-selections-and-allowances); [help: make selections](https://jobtread.com/resources/help/customer-portal/make-selections)) | "Selection boards" of products and finishes; placeholders for later choices ([Houzz Pro help](https://pro.houzz.com/pro-help/r/how-to-use-selections-in-houzz-pro)) |
| Deadlines | Due date per selection, fixed or **linked to a schedule item**; reminders a set number of days before ([Selections overview](https://helpcenter.buildertrend.net/en/articles/9407249-selections-overview); [PM settings](https://buildertrend.com/help-article/project-management-settings/)) | Not described in the pages we read (**unverified**) | Not described (**unverified**) |
| Client approval | In the Client Portal; "Confirm and sign" with an e-signature; recorded in an activity log; builder can approve on the client's behalf ([overview](https://buildertrend.com/help-article/selections-and-allowances-overview/); [on mobile](https://buildertrend.com/help-article/selections-on-mobile/)) | Customers "electronically sign off" (marketing page, [JobTread selections](https://jobtread.com/selections); exact steps **unverified**) | Clients approve or decline items online; the pro controls whether pricing and specs show ([Houzz Pro selections](https://pro.houzz.com/for-pros/selections)) |
| Over / under allowance | Clients see option prices, allowance balances and overages; overage shows in the revised budget. **No automatic change order** is described; approved selections are added to invoices by hand ([overview](https://buildertrend.com/help-article/selections-and-allowances-overview/)) | Options deduct from the allowance; overage shown as extra cost; unused allowance can be moved to other selections ([JobTread product update 2024-01-24](https://www.jobtread.com/product-updates/2024-01-24-allowance-and-overage-totals); [blog](https://www.jobtread.com/blog/enhanced-selections-and-allowances)) | Approved items feed budget; an approved concept can become a proposal or invoice ([Houzz Pro](https://pro.houzz.com/for-pros/selections)) |
| Subs / vendors | Subs and vendors don't get option comment threads; approved options can go on purchase orders (overview) | Not described (**unverified**) | Not described (**unverified**) |
| Adding products | Typed in | Typed in / from catalog (**unverified**) | Paste a product URL, Chrome clipper, showroom QR codes ([Houzz Pro](https://pro.houzz.com/for-pros/selections)) |

Reviewers single out Buildertrend's selections with a running total as a reason they stay
([ContractorToolStack](https://contractortoolstack.com/software/buildertrend/), cited in `reports/Construction software
competitive analysis.md`), and also complain its client portal "has become more convoluted over time" (Capterra, same
report).

**Copy:** allowance groups with a running over/under total; needed-by dates linked to the schedule; options start
internal and are shared on purpose; a dated approval record; approving on the client's behalf (with a reason) when the
client calls instead of clicking; approved items → order list; the pro decides whether prices show.

**Skip:** a drawn or typed **signature** (we may not store signatures; the approval is a signed-in click with a dated
record, and anything needing a legal signature, like the change order, goes through **DocuSign**, which the owner
already uses — `client-section.md`); mood boards, Chrome clippers and showroom QR scanning; automatic invoicing of
selections (Nicole builds draws); moving unused allowance between groups automatically (office decision, by hand).

## 3. What we'd build

### 3a. Allowances (office, per project)
- **Allowances** screen in the project (Money group, office only): name, amount, and **where the number comes from**
  (document + page/section, required, e.g. "Contract Exhibit B p.3, Kitchen fixtures"). Root CLAUDE.md: never invent
  numbers. If the contract has no amount for something, the allowance shows **Needs input** and stays hidden from the
  client until the office fills it in.
- "Fill from estimate": lists the estimate lines marked ALLOWANCE (`takeoff_lines`) so the office can copy names and
  amounts in **with the estimate name as the source**; nothing is copied without a click (question 1).
- Whether the allowance means **cost only** or **cost plus our fee**, and how overages are marked up, follows the
  contract: *Needs input: contract allowance and markup terms* until the office sets it per project (question 2).

### 3b. Selection sheets (office builds them)
- One selection = one decision: room/area, category (tile, plumbing fixtures, appliances, paint, cabinets, lighting,
  hardware, other), allowance it counts against (or "no allowance": an upgrade), **needed-by date**, and **"Installed
  by"** (our crew or one of the project's sub portals).
- **Needed-by date:** pick a schedule phase or calendar event ("before Tile phase starts 4/2") minus the lead time;
  if the phase moves, the date moves and the office sees "Needed-by changed". Or a fixed date.
- **Options** (2–4 usually): name, maker, model/SKU, finish/colour, quantity and unit, **client price**, lead time,
  supplier name, supplier **link** (https only, shown as plain text with the site name, opened in a new tab), photos
  and spec sheet PDFs (Hub file upload rules), notes.
- **Our cost and markup** for an option are typed in a separate money-only box and stored in a **separate table** the
  client and field screens can never read (playbook Part 2: keep internal cost in its own table because protection
  works on whole rows).
- Options start **Internal**. "Share with client" makes them visible in the portal. "Recall" hides them again (only
  if not yet approved).
- Templates: "Copy from another project" (names, categories, options without prices) to save typing.

### 3c. The client's screen (portal → "Selections")
- Top: **allowance summary** — each allowance, used so far, **over/under**, and the total over/under for the job.
- A list by **due date** ("Due in 5 days", "Overdue" in red) and by room. Each selection opens to option cards:
  photo, name, finish, price, **"$X over / $Y under the Kitchen fixtures allowance"**, spec sheet, supplier link.
- **Choose → review → Approve.** The review screen shows exactly what they are approving, in words:
  *"I approve Option B: Delta Trinsic kitchen faucet, Matte Black, 1 × $612.00. This is $112.00 over the Kitchen
  Fixtures allowance. The overage will be added by change order, which Ultra Builders will send you to sign."*
  Approve is a button, not a signature.
- "Ask a question" opens the project chat with the office (existing messaging). "Ask for another option" sends a note
  to the office. Clients can't change an approved choice themselves; they ask, and the office reopens it.
- Phone first: one selection per screen, big photo, one Approve button.

### 3d. The approval record (dated, can't be changed)
Each approval writes one **append-only** row: who (signed-in person id + their name as shown), **when** (server time),
**what** (selection, option, the exact text of the review screen, the price, allowance and over/under at that
moment), **how** (client in portal, or **office on the client's behalf** with a required note like "Client approved by
phone 3/14, 10:20, talked to Jane"). A later change is a new row ("reopened by Nicole, reason …"); nothing is
overwritten. The office can download the record as a PDF for the project file.

### 3e. Over-allowance → change-order **draft** (office sends)
- When an approval puts an allowance over, the app creates a **change-order record** in `projects/<id>/changeOrders`
  with status **Identified**, description "Selections over allowance: Kitchen fixtures", the amount over **at client
  prices**, and source "Selection approval by Jane Doe 3/14/2027 10:20". The markup line says *Needs input: contract
  allowance/markup terms* until set (3a). Several overages in a week can be grouped into one CO (question 4).
- **Nothing is sent.** The office checks it, prices it, and sends it (by DocuSign today; later the optional DocuSign
  button, `client-section.md`). The client sees the change order only through the existing Change Orders screen of
  their portal, under its current money rules.
- Under-allowance (a credit) is shown to the office as a suggested credit on the CO; the office decides.
- Top-of-answer flags from root CLAUDE.md apply: if the contract has a notice or allowance-reconciliation deadline,
  the CO record shows *"Check contract for deadline"*; the app never invents one.

### 3f. Deadlines and reminders
- Office dashboard: "Selections due in the next 14 days" and "Overdue" across jobs (also on the client-section page).
- **Reminders to the client are never sent automatically.** The office sees "3 selections due in 7 days for Jane
  Doe" with a **Send reminder** button (in-app notice + push in the portal; email later). Question 5 asks whether the
  owner wants an automatic reminder instead.
- An overdue selection that blocks a schedule phase shows a warning on that phase ("Tile choice overdue, phase starts
  4/2"), and the daily log can record "waiting on owner decision" (`daily-logs.md`) for a delay claim.

### 3g. Ordering
- Approved options land on an **Order list** per project (office and field with the money switch): item, SKU, qty,
  supplier, needed on site (needed-by date), "Order by" (needed-by minus lead time), status: to order / ordered (date,
  by whom, order number) / delivered. "Delivered" can add a delivery to that day's calendar and daily log.
- No purchase orders or supplier ordering connection in this plan; later it can link to supplier materials (§8ab).

### 3h. What the field crew and subs see (no prices)
- A **no-price view** built by the database (like `0023` cuts `coAmount`): room, item, maker, model/SKU, finish, qty,
  spec sheet, install notes, status (approved / ordered / delivered). **No client price, no cost, no allowance, no
  over/under.**
- **Field staff** on the project: all approved selections in that view (Field group, "Selections").
- **Subs:** only selections where "Installed by" is their portal, in their portal's "Selections" screen, same view.
  A sub never sees another sub's items, options that weren't chosen, or any amount.
- **Architect:** no-price view of approved selections, if the office switches it on (question 6).

### 3i. Money rules (summary)

| Who | Client prices, allowance, over/under | Our cost and markup |
|---|---|---|
| Owner, admin, office | Yes | Yes |
| Field with the money switch | Yes | Yes (same as other money screens) — question 7 |
| Field without the switch | **Never** | **Never** |
| Client (own portal, own projects) | **Their own** prices only | **Never** |
| Sub, architect | **Never** | **Never** |
| Other companies, signed out | Nothing | Nothing |

## 4. Data (DATA-MAP rows, added as §8ah "Client selections", owner OK 2026-12-09)

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Allowance: project, name, amount, source document + page, cost-only/with-fee, status | Kitchen fixtures · $4,000 · Contract Exh. B p.3 | **C1-financial** | Contract allowances | Managers, field+money; client of that project (name, amount, used, over/under only) | Managers | `selection_allowances` | 7 years after the project closes | — | Yes | Supabase |
| Selection: project, room, category, allowance id, needed-by (date or phase/event link), installed-by portal id, status, shared yes/no | Kitchen · Faucet · due 3/20 · installed by Sam's Plumbing | C1 | The decision to make | Managers; field on the project (no-price view); client when shared; the installing sub (no-price view, approved only) | Managers | `selections` | As above | — | Yes | Supabase |
| Option: name, maker, model/SKU, finish, qty/unit, **client price**, lead time, supplier name, supplier link, photo/spec file ids, notes, shared yes/no | Delta Trinsic · Matte Black · $612 · 2 weeks | C1-financial (price) / C1 | What the client chooses from | Price: managers, field+money, the client. Everything else: also field and the installing sub, **approved option only** | Managers; link must be https, ≤ 500 chars; text C3-checked | `selection_options` | As above | — | Yes | Supabase (supplier site only when someone clicks the link) |
| Our cost and markup per option | $480 cost · 20% | **C1-financial** | Our margin | Managers, field+money only. Never clients, subs, field | Managers | `selection_option_costs` (separate table) | As above | — | Yes | Supabase |
| Approval record: selection, option, person id + name copy, server time, how (portal / office on behalf + note), exact review text, price, allowance and over/under at that moment, reopen rows | Jane Doe · 3/14/2027 10:20 MT · Option B · $112 over | C2 (a named person's decision) + C1-financial | Dated proof of what the client approved | Managers, field+money; the client (their own) | Database only, through `selection_approve` / `selection_reopen`; append-only | `selection_approvals` | 7 years after the project closes | Name kept ("Former client") | Yes | Supabase |
| Over-allowance change-order draft | CO "Selections over allowance: Kitchen fixtures" · $112 · Identified | C1-financial | Turn overages into a CO | As change orders today | Database creates; managers edit and send | Hub `projects/<id>/changeOrders` (existing) | As change orders | — | Yes | Supabase |
| Order list status: ordered date/by, order number, delivered date | Ordered 3/16 by Nicole · #SO-4471 | C1 | Get it on site in time | Managers, field+money; field and installing sub see status words only | Managers; field+money | `selection_orders` | As selections | — | Yes | Supabase |
| Reminder log: when the office sent a reminder, to which portal, which selections | 3/13 · Jane Doe · 3 due | C1 | Proof we asked in time (delay claims) | Managers | Managers via **Send reminder** | `selection_reminders` (append-only) | As selections | — | Yes | Supabase (+ push services in §7) |

- **No signatures** are stored (C3, decision 7). **No new third party.** Supplier links are only opened by the person
  clicking; the app never fetches them (no link previews, so no supplier learns anything from our server).
- Photos and spec sheets stay in `hub-files` under the existing rules; a client/sub can open a file only if it
  belongs to an option they may see.
- Portals: `private.portal_screen_list()` gains `selections`; for subs it serves only the no-price view.

## 5. Tests (before anything goes live)

**Database attack tests** (`supabase/tests/selections.sql`, written failing first):
- Signed-out and another company: nothing through any table, function, file or live feed.
- **Field without the money switch:** no price, cost, allowance or over/under through any path (table, function,
  Hub read, assistant, export). Field with the switch: prices and cost, as other money screens.
- **Client:** only their own projects' shared selections and allowances; never internal (unshared) options, never
  `selection_option_costs`, never another client's; can approve only their own open selection; can't approve twice,
  can't approve a recalled or closed option, can't change price, time, name or text of the approval (server fills
  them); can't write allowances or options.
- **Sub:** only approved options where installed-by is their portal, with every money field absent (not zero, absent);
  not another sub's; no unchosen options; can't approve anything.
- Approvals table: insert only through the function; update/delete refused for everyone (owner included).
- "Office on behalf" approval needs a note; field and clients can't use it.
- Over-allowance: one approval creates exactly one CO draft (double-click / retry safe, idempotency key); status is
  Identified, never Submitted or Approved; amount equals the over amount at client prices.
- Inputs: negative or absurd prices (over $50M, per 0034's limits), 0 quantity, `javascript:` or `http:` supplier
  links, HTML in names, C3 numbers in notes — refused or stored escaped.
- EAS Framing can't be "installed by" (it's our crew, not a sub portal).
- Standing sweeps (`attacks14.sql`, `security.sql`, `walls.sql`) cover the new tables and functions.

**Browser rehearsal** (`scripts/rehearsal/selections.cjs`): office builds an allowance (with source) and a selection
with 3 options, shares it → client (phone) sees the running total, approves Option B → approval record with name and
time → CO draft appears for the office, nothing sent → order list row → field (no switch) and the installing sub see
the chosen faucet and spec sheet with no $ anywhere on the page or in the network answers → the other sub sees nothing.

## 6. Steps

1. **Owner OK** on this plan and the data rows (questions below).
2. Migration (next free number): the tables, no-price view function, approve/reopen/CO-draft functions, RLS,
   `selections` portal screen, attack tests. Owner runs it in the SQL Editor.
3. Office screens: Allowances, selection sheets and options, copy from another project.
4. Client portal "Selections" screen with running total and approval.
5. Over-allowance CO draft; order list; field and sub no-price view.
6. Due-soon dashboard, schedule-linked needed-by dates, "Send reminder".
7. Later: DocuSign for the overage change order (`client-section.md`); supplier ordering; email reminders.

Rough size: steps 2–3 about three days, step 4 two days, step 5 two days, step 6 one day, each with tests.

## 7. Questions for the owner (with suggested answers)

1. **Where do allowance amounts come from?** Suggested: the **signed contract** (or the accepted estimate if the
   contract points to it), typed in by the office with the document and page. The estimator's ALLOWANCE lines are only
   a starting list. Anything missing stays "Needs input" and hidden from the client.
2. **Are allowances cost only, or cost plus our fee, and how is an overage marked up?** Suggested: follow each
   contract; the office sets it per project. Until set, the CO draft shows "Needs input" for markup.
3. **Who builds selection sheets and shares them?** Suggested: office (Nicole) and owner; the PM can add options;
   only owner/admin/office share with the client.
4. **Overage change orders:** one CO per approval, or group them? Suggested: the app makes a draft per approval and
   the office can **merge** drafts into one CO before sending (e.g. weekly).
5. **Reminders to clients:** office presses "Send reminder" each time, or an automatic reminder 7 days and 2 days
   before the due date? Suggested: **office presses the button** (no automatic messages to clients) for the first jobs;
   switch on automatic later if it's working.
6. **Architects:** should they see the chosen items (no prices)? Suggested: yes, if the office switches it on per
   portal.
7. **Field staff with the money switch:** see our cost and markup on options, like other money screens? Suggested:
   client prices yes, our cost and markup **office only** (safer; one less place margin can leak).
8. **Can a client change their mind after approving?** Suggested: only by asking; the office reopens it (with a
   reason) if nothing has been ordered yet.
9. **Approving on the client's behalf** (client calls or texts): allowed for office with a required note? Suggested:
   yes, and the client sees "Approved by Nicole on your behalf (phone call 3/14)" in their portal.

## 8. Assumptions and limits
- Prices are what the office types; the app never looks up or guesses a price.
- Sales tax and delivery charges are typed as their own lines or included in the option price; the app does no tax
  maths (question for the accountant if needed).
- Competitor details come from vendor help and marketing pages, not from using those products; items marked
  **unverified** were not found in the pages we read.

## 9. As built (2026-12-09)
Built as planned, with the owner's suggested answers (§7). Differences and limits:
- **Names from estimate** copies only the estimate's line *names* into new selections; amounts are not copied and
  stay **Needs input** until the office types them from the contract (root rule: never invent numbers).
- **Upgrade with no allowance**: approving it makes a CO draft for the full option price (markup Needs input).
- **Record "PDF"** is a print view of the approval record (browser Print / Save as PDF), not a stored PDF file.
- **Reminders** are in-portal notices only (shown on the client's Selections screen and Overview); no email, text or
  push is sent. The office still presses "Send reminder" each time (§7 Q5).
- **No signature** is stored: the record is the exact approval text, the person, the time and how (portal / on
  behalf with a required note). DocuSign is not connected.
- **Menu**: Selections sits in the Hub's Project group (one line in `src/hub/nav.ts`) until the nav redesign's own
  "selections" slot is ready.
- **Before migration 0043 runs**, the APIs answer `{off:true}` and the tab stays hidden, so the app can deploy first
  safely; the screen appears once 0043 is applied.
- Tested: `supabase/tests/selections.sql` (in `scripts/test-db.sh`), `attacks14`, and the rehearsal
  `scripts/rehearsal/selections.cjs` (73 checks, every role, phone and desktop, fake data only).
