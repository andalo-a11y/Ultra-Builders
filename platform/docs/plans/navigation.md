# Plan: one app, one menu (navigation redesign)

Status: **approved 2026-12-09** (owner: "go ahead with the navigation redesign"). Every question in section (e) is
answered with its **Suggested** answer. Being built in the safe steps of section (d); progress under "Build log" at the end.
Built ahead of it (owner asked, 2026-12-09), **field crew only** (role field, foremen included): big Clock and Messages
buttons first on landing; Hub menu starts Schedule, Punch List, Messages, Time Clock, Site Photos; phone bar
Schedule · Punch List · Clock · Messages · More (Site Photos first in More). Office, owner and guests unchanged.
`src/hub/crew.ts`, `src/hub/nav.ts`; rehearsal `field-home.cjs`. When step 4 lands, the crew bar is the field preset.
Mockup: [navigation/mockup.html](navigation/mockup.html) and the picture [navigation/mockup.png](navigation/mockup.png).

## What the owner said (2026-12-08)
"There's just so many pages that I'm getting really confused when I'm on the main part and then go to Project Hub
and I have to switch back. We have to reconfigure our whole design in terms of the organization of the pages and the
submenus, or the menus, side menus, all of it."

## The short version
- Today the app is **two apps glued together**: the website and the Project Hub. Each has its own side menu, its
  own phone bar, its own clock, its own assistant button and its own settings link.
- The fix: **one menu, the same on every page.** A project picker at the top. Pick a project once; every project
  page follows it. Company pages (Team, Portals, Subcontractor Contacts) don't need a project.
- Nothing you use goes away. Some things move, a few duplicates merge, and old links keep working.

## Decisions already made (kept as they are)
These come from the owner on 2026-12-07 to 2026-12-09 and are not reopened here:
- Money order: Invoices, Estimate / Takeoff (one entry; a Sub Proposals | Takeoff switch inside), Budget vs. Actual,
  Job Cost, Change Orders, Draws. (`src/hub/nav.ts`, `src/hub/estimator.ts`)
- Tools: Search Invoices, Assistant, Needs Your Call, Update Log, then More Tools (All Projects, 3-Week Lookahead,
  My Settings). Project Settings is a button at the top of each project. (`src/hub/topbar.ts`)
- Company group: Subcontractor Contacts; Leads goes there too (`docs/plans/leads.md` §5).
- Field group gets "Changes", a list of change orders without prices (`docs/plans/change-orders-field.md`).
- Title Case for menu labels. Staff land in the Hub after sign-in (`src/app/page.tsx`).
- Dark 95% boxes behind text. Motion tokens from `docs/design/MOTION.md`. Phones: a bottom bar of at most 5 items.
- Hub = the main place (`docs/adr/plan-hub-main.md`). Personal menus and saved views stay
  (`docs/adr/plan-views-and-motion.md`).

---

## (a) Today's map

### The website (React pages under `src/app/(app)/`)
Menu built in `src/lib/menu.ts`, drawn by `src/components/Nav.tsx` (side menu, top bar, phone bar).
Side menu groups: **Main** · **Projects** · **Company**. Each person can hide and reorder entries
(My Settings → Menu, `src/lib/nav.ts`); Home can't be hidden, and Time can't be hidden for field crew.

| Menu entry (group) | Opens | Owner | Admin | Office | Field | Field + money | Client / architect | Sub |
|---|---|---|---|---|---|---|---|---|
| Home (Main) | `/home` dashboard | ✓ | ✓ | ✓ | ✓ | ✓ | – (sent on) | – (sent on) |
| Messages (Main) | `/messages` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Time (Main) | `/time` clock | ✓ | ✓ | ✓ | ✓ locked | ✓ locked | – | – |
| My Work (Main) | `/my-work` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ but it redirects away | ✓ but it redirects away |
| Assistant (Main) | `/assistant` | ✓* | ✓* | only if switched on* | only if switched on* | only if switched on* | – | – |
| Project Hub (Projects) | `/hub` (full page change) | ✓ | ✓ | ✓ | ✓ | ✓ | – | – |
| Projects (Projects) | `/projects` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Plans (Projects) | `/plans` sheet viewer | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Portals (Projects) | `/portals` | ✓ | ✓ | ✓ | – | – | – | – |
| Team / Company (Company) | `/settings/company` ("Team" for owner/admin, "Company" for others) | ✓ | ✓ | ✓ | ✓ | ✓ | – | – |

\* The assistant shows only for roles listed in `NEXT_PUBLIC_ASSISTANT_ROLES` (default owner and admin).

Also on the website, outside the menu:
- **Top bar:** company switcher, search (pages and projects, `QuickSearch`), ✦ Ask (assistant), your circle → My Settings.
- **Bottom of the side menu:** your circle → My Settings, Language, Sign Out.
- **Pages reached only by buttons:** Time → Review, Client Report, Job Sites, Reminders; Messages → New, Settings,
  Oversight; Projects → Match; a project's Items, Notes, People, Send, Share, Client View; My Settings, Assistant
  settings, Push keys. `/inbox` now just forwards to `/assistant`.

### The Project Hub (`/hub`, one generated page plus add-ons injected by `src/app/hub/route.ts`)
Side menu from `src/hub/nav.ts`; groups **Project** · **Field** · **Money** · **Tools** · **Company**, then "Back to Website".

| Menu entry (group) | Owner | Admin | Office | Field | Field + money | Client / architect (portal) | Sub (portal) |
|---|---|---|---|---|---|---|---|
| Overview, Calendar, Phases / Schedule (Project) | ✓ | ✓ | ✓ | ✓ | ✓ | if shared | if shared |
| From Clients & Subs (Project) | ✓ | ✓ | ✓ | ✓ | ✓ | – | – |
| Plans & Documents, RFIs, Site Photos, Punch List, Closeout (Field) | ✓ | ✓ | ✓ | ✓ | ✓ | if shared | if shared |
| Invoices, Estimate / Takeoff, Budget vs. Actual, Job Cost, Change Orders, Loan Draws (Money) | ✓ | ✓ | ✓ | – hidden | ✓ | only summaries, if shared | never |
| Search Invoices, Assistant*, Needs Your Call, Update Log, More Tools (Tools) | ✓ | ✓ | ✓ | ✓ | ✓ | – | – |
| Subcontractor Contacts (Company) → `/hub/subs` | ✓ | ✓ | ✓ | ✓ (view) | ✓ (edit) | – | – |
| Back to Website → `/home` | ✓ | ✓ | ✓ | ✓ | ✓ | – | – |

Also in the Hub, outside the menu:
- **Top bar:** project picker (with Company View and + Add a Project), clock (`src/hub/clock.ts`), ✦ Ask
  (`src/hub/assistant.ts`). Project Settings button on each project.
- **Today boxes** on Overview / Company View (`src/hub/today.ts`): my clock, who's on the clock, my to-dos, notes
  from clients and subs, and a link "Old Home page" back to the website.
- A floating **Home pill** (bottom left) back to the website's Home.
- **Stand-alone pages, no side menu, only a "back to Hub" pill:** Subcontractor Contacts `/hub/subs`, Unpaid Bills
  `/hub/bills` (money), Takeoff `/hub/estimate` (money), Cost Book `/hub/costbook` (money).
- **Unpaid Bills** has no menu entry: only the Unpaid Bills / Overdue tiles open it.
  **Cost Book** has no menu entry: only a link on the Takeoff page.

### Phones
| | Website bottom bar | Hub bottom bar | Portal (guests) |
|---|---|---|---|
| Items | your first 4 pages (default Home, Messages, Time, My Work) + More | Overview, Calendar, Site Photos, Punch List + More | up to 5 of their screens, or 4 + More |
| "More" | every page as a list | Tools first, then Project / Field / Money / Company, then Back to Website | their other screens |

---

## (b) The problems

### 1. Two menus that don't match
- The website groups are Main / Projects / Company. The Hub groups are Project / Field / Money / Tools / Company.
  "Company" means different things in each.
- Moving between them is a full page change. The menu changes shape under your hand, and so does the phone bar.
- Your own menu choices (hide and reorder) only work on the website menu.

### 2. The same thing in two to four places
| What | Where it is today |
|---|---|
| Start screen | website Home, Hub Today boxes, Hub Company View, My Work |
| Project list | website Projects, project cards on Home, Hub "All Projects", Hub picker |
| Clock | Time page, Hub clock button, Today clock box |
| Assistant | Assistant page, ✦ Ask on the website, ✦ Ask in the Hub, Tools › Assistant |
| My Settings | website circle (top and bottom), Hub circle, Hub More Tools › My Settings |
| Plans | website Plans viewer, Hub Plans & Documents |
| Search | website search (pages, projects), Hub Search Invoices |
| Talking to clients and subs | Messages (website), From Clients & Subs (Hub) |

### 3. Places where you have to leave and come back
- **Hub → Messages, Time, Portals, Team, Projects:** none of these are in the Hub menu. You press "Back to Website",
  land on Home (not the page you wanted), then click again. To return, you press "Project Hub" and the page reloads.
- **Website → a project's Punch List:** Project Hub → pick the project → pick Punch List. Three steps every time.
- **Subcontractor Contacts, Unpaid Bills, Takeoff, Cost Book:** no menu on these pages. The only way out is the
  back pill to the Hub. They are dead ends.
- **Unpaid Bills** and **Cost Book** can't be found from any menu.
- **Today's "Old Home page" link** and the **Home pill** send you to the website on purpose.
- **Plans:** opening a sheet from the Hub's Plans & Documents opens the website's viewer, with the other menu.
- **Project Settings → Items & client sharing** opens a website page (`/projects/[id]`), with the other menu.
- **Guests:** "My Work" is in their menu but sends them away. Guests in a portal have no menu link to Messages
  (it is only in the website menu, and the portal hides "Back to Website").

### 4. Small leftovers
- The website menu still has a group slot for "Inbox" (`GROUPS` in `Nav.tsx`), but Inbox now forwards to Assistant.
- Labels not yet in Title Case: "Phases / Schedule", "Loan Draws" (owner order says "Draws"), "My settings".

---

## (c) The proposal: one app shell

### The idea
- **One side menu**, the same on every page, website pages and Hub pages alike. Computers: menu with words (can
  shrink to icons, remembered per device, as today). iPad: icons, opens over the page.
- **One top bar** on every page: **project picker** (left), then the clock and ✦ Ask (right). Your circle sits at
  the bottom of the side menu (My Settings, Language, Sign Out).
- **One phone bottom bar**: 4 items + More. More opens the whole menu as a sheet.
- **The project picker is global.** Pick "Maple Ridge" once. Every Project, Field and Money page shows Maple Ridge
  until you pick another. Company pages ignore it. The pick is remembered on the device (the Hub already does this
  with `ubp-project`; the website reuses the same key).
- **Company View** stays in the picker ("All Projects"): Today and money pages show every project when it's chosen.

### How it's built underneath (one paragraph for the record)
The Hub is a generated page, not React, so it can't simply be dropped inside the website. Instead there is **one
menu definition** (one file) and **one stylesheet** for the menu. The website draws it with React; the Hub and its
stand-alone pages draw the same thing with a small script. Same entries, same order, same look, same behaviour.

### The menu (staff)
Top, no heading:
- **Today**: the Hub's Today boxes plus Company View (start page after sign-in). Takes over website Home and My Work.
- **Messages**: all chats, with the unread number.

**Project** (follows the picker)
- Overview · Calendar · Schedule · From Clients & Subs
- Project Settings stays a **button at the top of each project** (not in the menu). It also holds "Items & Client
  Sharing", People and Share.

**Field** (follows the picker)
- Plans & Documents (the sheet viewer opens inside it) · RFIs · Site Photos · Punch List · Changes (new, no prices)
  · Closeout · Time (the clock page; clocking in starts on the picked project)

**Money** (follows the picker; hidden without the money switch)
- Invoices · Estimate / Takeoff · Budget vs. Actual · Job Cost · Change Orders · Draws · Unpaid Bills
- Unpaid Bills shows the picked project's bills, or all bills when "All Projects" is picked.

**Company** (no picker needed)
- Projects (the one project list; Match for owner/admin) · Subcontractor Contacts · Leads (when built) · Cost Book
  · Portals · Team & Settings

**Tools**
- Search Invoices · Assistant · Needs Your Call · Update Log · More Tools (All Projects, 3-Week Lookahead, My Settings)

### Where each of the asked-about pages goes
| Page | New place |
|---|---|
| Messages | Top of the menu, under Today. Also in the phone bar. |
| Plans viewer | Inside Field › Plans & Documents. Opening a sheet opens the viewer in the same shell. No separate "Plans" entry. |
| Time | Field › Time, and in the phone bar. Review / Report / Job Sites stay as buttons on the Time page (managers). |
| Assistant | Tools › Assistant (full page with past chats). ✦ Ask in the top bar on every page opens the same panel. |
| Inbox | Gone (it already forwards to Assistant). |
| My Work | No menu entry. Its list is the "My To-Dos" box on Today, with "See All" opening the full list. |
| Portals | Company › Portals (owner, admin, office). "Open as them" works as today. |
| Settings | Company › Team & Settings (company). My Settings: your circle and More Tools. Project Settings: the button on each project. |

### What merges or disappears
| Today | After |
|---|---|
| Website Home (`/home`) | Merged into **Today**. `/home` forwards to Today. |
| My Work menu entry | Merged into **Today** (box + "See All"). |
| "Project Hub" menu entry, "Back to Website", the Home pill, "Old Home page" link | Gone: there is nothing to switch between. |
| Website Projects + Home project cards + Hub "All Projects" | One page: **Company › Projects**. More Tools › All Projects opens the same page. Day to day you use the picker. |
| Website "Plans" entry | Gone; Plans & Documents has the viewer. |
| Two clocks (website Time button, Hub clock) | One clock button in the top bar everywhere. |
| ✦ Ask on the website and in the Hub | One ✦ Ask in the top bar everywhere (same panel). |
| Two phone bars | One. |
| Stand-alone pages with only a back pill | Same pages, now with the side menu and top bar. |

### Per role
| | Today | Messages | Project | Field | Money | Company | Tools |
|---|---|---|---|---|---|---|---|
| Owner | ✓ | ✓ | all | all | all | all | all |
| Admin | ✓ | ✓ | all | all | all | all (no ownership transfer, as today) | all |
| Office | ✓ | ✓ | all | all | all | all; Team & Settings is called "Company" | all; Assistant if switched on |
| Field | ✓ (own clock and to-dos) | ✓ | all, assigned projects only | all; Time locked in | **hidden** | Projects, Subcontractor Contacts (view), Team & Settings (view) | all except Search Invoices (no invoices to search); Assistant if switched on |
| Field + money | ✓ | ✓ | all | all | **shown** | + Cost Book; Subcontractor Contacts (edit) | all; Assistant if switched on |
| Client / architect | – | ✓ | the screens shared with them | the screens shared with them | only shared summaries | – | – |
| Sub | – | ✓ | the screens shared with them | shared screens + Changes that affect them | never | – | – |

Notes:
- Guests (clients, architects, subs) get the **same shell** with their own short menu: their shared screens,
  Messages, and their circle. No Today, Company or Tools, no clock, no ✦ Ask. Their picker lists only their projects.
- Leads: owner, admin and office only, unless the owner decides otherwise (`docs/plans/leads.md` question 4).
- Hiding a menu entry never grants or removes access. The database stays the real guard, as today.
- Personal menus stay: each person can hide and reorder entries inside each group (My Settings → Menu).
  Today can't be hidden; Time can't be hidden for field crew.

### Phone bottom bar (4 + More)
- **Staff:** Today · Project · Messages · Time · More
  - **Project** opens the picked project's Overview, with a row of section chips at the top (Calendar, Schedule,
    Photos, Punch, Plans, RFIs…) so the busy screens are one tap away.
  - **More** opens the full menu as a sheet: Tools first (as today), then Project, Field, Money, Company.
  - Each person can swap the middle items in My Settings → Menu (for example Punch List instead of Time).
- **Guests:** up to 4 of their screens + More (Messages inside More, or in the bar if they have 3 screens or fewer).

### Old links keep working (redirects)
| Old address | Goes to |
|---|---|
| `/home` | Today (`/hub`) for staff; guests keep their own start (as today) |
| `/my-work` | stays (the "See All" list); no menu entry |
| `/plans` | Plans & Documents of the picked project (`/hub#documents`) |
| `/plans/<project>` | stays: the sheet viewer, now inside the shell |
| `/projects` | stays: Company › Projects |
| `/inbox` | `/assistant` (already) |
| `/hub#<tab>` links | keep working exactly as today |
| `/hub#estimator` | `/hub/estimate` (already) |
| Saved personal menus with old entries (`/home`, `/hub`, `/plans`, `/inbox`) | mapped to the new entries on first load; nothing lost |

Later and optional: tidier addresses such as `/p/maple-ridge/punch`. Not needed for this plan.

---

## (d) How to build it, in safe steps
Each step can ship and be tested on its own. Each step: unit tests, the rehearsal suites listed, the nightly run,
then deploy when the owner says so. No step changes the database or stores new personal data; the remembered
project is an id kept on the device (the Hub already does this), so no new DATA-MAP row is expected. If that changes,
the row comes first.

1. **One menu definition (no visible change).**
   A new file (for example `src/lib/menu-def.ts`) lists every entry: id, group, label word key, icon, address or Hub
   tab, who sees it (role, money switch, guest screens), and phone slot. The website's `menuItems()` and the Hub's
   `nav.ts` ORDER and `topbar.ts` MOVE are built from it. Remove the stale "inbox" slot. Unit test like
   `src/lib/views.test.mjs`: the exact menu for each role.
   Rehearsals: `roles.cjs`, `ui.cjs` (menu editor), `hub-today.cjs`, `subs.cjs` must pass unchanged.

2. **The Hub menu becomes the full menu.**
   The Hub's side menu adds Today, Messages, Time, Unpaid Bills, and the Company group (Projects, Subcontractor
   Contacts, Cost Book, Portals, Team & Settings). "Back to Website", the Home pill and "Old Home page" go.
   Labels in Title Case ("Schedule", "Draws"). After this step nobody has to leave the Hub to reach anything.
   Rehearsals: `hub-today.cjs` (landing, Today boxes, no Old Home link), `clicks.cjs` (click paths), `roles.cjs`
   (each role's menu), `subs.cjs`, `unpaid-bills.cjs`, `estimator.cjs`, `look.cjs`, `layout.cjs`, `reorder.cjs`,
   `owner-fixes.cjs`, `spanish.cjs` / `spanish-office.cjs` / `language-first.cjs` (new words in Spanish).

3. **Website pages and the stand-alone Hub pages get the same menu and top bar.**
   `Nav.tsx` draws the shared definition with the Hub's look (group headings, white selected pill, dark 95% menu
   box). The project picker moves into the website top bar (same picker, same remembered project). Project entries
   link to `/hub#<tab>` for the picked project. `/hub/subs`, `/hub/bills`, `/hub/estimate`, `/hub/costbook` get the
   side menu instead of the back pill. One clock button and one ✦ Ask everywhere.
   Rehearsals: `boxes.cjs` (text in dark boxes on every page, computer and phone), `account.cjs` (your circle menu,
   now on every page), `picker.cjs` (picker on website pages), `assistant-bar.cjs` / `assistant.cjs` (one Ask),
   `time.cjs`, `messages.cjs`, `projects-hub.cjs`, `portals.cjs`, `ui.cjs` (motion tokens).

4. **One phone bar.**
   Today · Project · Messages · Time · More for staff; the More sheet shows the whole menu; section chips on the
   project screen. Person's swaps saved with their menu.
   Rehearsals: `roles.cjs` and `clicks.cjs` phone runs, `boxes.cjs` (390 px), `hub-today.cjs` (phone).

5. **Redirects and removing duplicates.**
   `/home` → Today; `/plans` → Plans & Documents; old saved menus mapped. Website Home page code removed after two
   weeks with no visits. Website "Plans" and "My Work" entries removed.
   Rehearsals: `hub-today.cjs`, `roles.cjs`, `projects-hub.cjs`, `documents.cjs`, `guests.cjs`.

6. **Guests in the same shell.**
   Portal guests get the shell with their short menu plus Messages. Guests without a portal see the same shell
   with their shared projects.
   Rehearsals: `portals.cjs`, `guests.cjs`, `shares.cjs`, `messages.cjs`, `files-shown.cjs`.

7. **New entries slot in when their plans are approved:** Company › Leads, Field › Changes.

A new suite **`scripts/rehearsal/nav.cjs`** comes with step 1 and grows each step. For every role, on a computer,
an iPad and a phone: every menu entry opens with the side menu (or phone bar) still there; the picked project stays
picked across pages; no page is a dead end; the phone bar never has more than 5 items; no "Back to Website" anywhere.

---

## Owner addition (2026-12-09): a "Clients" group
"Clients" (Spanish "Clientes") goes right after Project in the staff side menu, owner / admin / office only (field crew
don't see it; guests never see staff menus). It holds the client-facing features:
- **Client Portals** (the Portals page, moved here from Company).
- **Share With Client** (the share builder for the picked project; the Hub's "Share" button). Hidden in Company View.
- **From Clients & Subs** (moved here from Project for owner / admin / office; field crew keep it in their Project group).
- **Change Orders as clients see them**: there is no client-facing change-order view yet (clients only see shared
  summaries inside their portal), so no entry is added. It slots in when such a page exists.
- **Selections**: a reserved slot, hidden until its page exists (planned separately; not built here).
Also reserved and hidden until their pages exist: **Daily Logs** (Field, after Changes). A reserved slot shows only
when its id is listed as built (`slots` in `src/lib/menu-def.ts` / `window.__ubMenu.slots`), like Field › Changes.
The database stays the guard; role rules are unchanged.

## (e) Questions for the owner (each with a suggested answer)
Answered 2026-12-09: the owner approved the plan with every **Suggested** answer below.

1. **Retire the website Home page into Today?** Suggested: yes. `/home` forwards to Today; the page code is removed
   after two weeks.
2. **My Work: a menu entry, or a box on Today with "See All"?** Suggested: the box only. It's the same list.
3. **Phone bar for staff: Today · Project · Messages · Time · More?** Suggested: yes for everyone; each person can
   swap the middle items.
4. **All Projects is in More Tools (your choice) and would also be Company › Projects. Keep both?** Suggested: keep
   both for now, opening the same page; drop the More Tools copy later if nobody uses it.
5. **Time under Field, or at the top next to Messages?** Suggested: under Field on computers, and in the phone bar
   for everyone.
6. **Messages and From Clients & Subs: keep both?** Suggested: keep both for now. From Clients & Subs is the
   per-project to-do list of notes and questions; Messages are conversations. Revisit after a month of use.
7. **Search Invoices: should it also find projects and pages (what the website search does today)?** Suggested:
   yes, one search; the label stays "Search Invoices" unless you'd rather call it "Search".
8. **Field crew and Leads / Cost Book?** Suggested: Leads for owner, admin and office only; Cost Book for anyone
   with the money switch.
9. **Group order: Today, Messages, Project, Field, Money, Company, Tools?** Suggested: yes (mockup shows it).
10. **Should the owner set a company default menu (for example a short menu for field crew)?** Suggested: later.
    Personal hide / reorder covers it for now.

## Assumptions
- The Hub page stays a generated page (`src/hub/page.ts`); this plan wraps it, it doesn't rewrite it.
- Role rules are read from `src/lib/roles.ts`, `src/lib/menu.ts`, `src/app/hub/route.ts` and `src/hub/portal.ts`
  as of 2026-12-08. The database stays the only real access guard.
- The mockup uses made-up projects and people.

## Build log
- **Step 1 (2026-12-09):** `src/lib/menu-def.ts` is the one menu definition (every entry, group, word key, icon,
  address / Hub tab / Tools button, who sees it, reserved slots, the field crew preset). The website's `menuItems()`
  (`src/lib/menu.ts`) and the Hub's Tools (`src/hub/topbar.ts`) are built from it; no visible change. Stale "inbox"
  group slot removed from `Nav.tsx`. Unit test `src/lib/menu-def.test.mjs` (in the nightly `units` suite).
- **Step 2 (2026-12-09):** the Hub's side menu is the whole menu for staff, built per person on the server from the
  definition (`hubMenu` in `src/hub/nav.ts` → `window.__ubMenu`, set in `src/app/hub/route.ts`). Today (opens Company
  View, the Today boxes on top, and is the selected entry), Messages (with the unread number for every staff member),
  the Clients group (From Clients & Subs, Client Portals, Share With Client), Field › Time, Money › Unpaid Bills, and
  the Company group (Projects, Subcontractor Contacts, Cost Book, Team & Settings / Company) are in the Hub menu.
  "Back to Website", the Home pill and the "Old Home page" link are gone. Labels in Title Case ("Schedule",
  "My Settings", "Sign Out"). The menu title is the company's name. Tools show only what the person's menu lists (no
  Search Invoices without the money switch). Cost Book: question 8 suggested "money switch only", but the owner's
  later 0036 decision (2026-12-09, "everyone should be able to see the cost book") wins: it shows for any staff member
  the database lets read a cost book (the page's own button decides; no link fallback). Field crew keep their
  preset on top (now with Today first) and their phone bar. Guests (Portals) unchanged until step 6.
  Rehearsal `scripts/rehearsal/nav.cjs` (new) plus the step 2 list.
  - Differs from the mockup: only the Hub has the new menu so far (website pages and the stand-alone Hub pages keep
    theirs until step 3); the phone bar is still the old one (step 4); the Hub's tab labels keep their
    count badges (the mockup has them only on Messages / From Clients & Subs / Needs Your Call); the Company group shows
    "3D Walkthroughs" when that page is on (it was already in the Hub menu).

### Step 3 needs splitting before it is built (found 2026-12-09)
Step 3 is several separate pieces of work, each about the size of step 2, and two of them overlap other projects in
flight (the speed project changes `Nav.tsx` and `src/app/hub/route.ts`; the messaging project changes the website's
Messages pages). Suggested split, each shippable and testable on its own:
- **3a. Website side menu from the definition.** `Nav.tsx` draws `menuFor()` (group headings, white selected pill,
  dark 95 % box, menu `<Link prefetch={false}>`); Project / Field / Money entries open `/hub#<tab>` for the picked
  project. Needs React icons for the Hub tabs and the step 5 mapping of saved personal menus (`/home`, `/hub`, `/plans`,
  `/inbox`) at the same time, or people's saved orders lose their first entries.
- **3b. The project picker in the website top bar** (same picker as `src/hub/picker.ts`, same `ubp-project` key, as a
  React component reading the Hub's project list).
- **3c. The stand-alone Hub pages** (`/hub/subs`, `/hub/bills`, `/hub/estimate`, `/hub/costbook`) get the side menu
  instead of the back pill: they are server-built HTML without the Hub's `nav.side`, so they need a small shared menu
  renderer (HTML + the same script and stylesheet).
- **3d. One clock and one ✦ Ask on every page** (the website top bar gets the Hub's clock button and panel).


- **Step 3, simplified (owner 2026-12-11: "it should just be the project hub").** The website's Main menu is gone for
  staff; the Hub's menu is the only menu. Instead of 3a/3b (a second, React copy of the menu), every page draws the
  same menu from one small HTML renderer, `src/hub/sitemenu.ts` (data from `hubMenu()`; server side in
  `src/lib/menu-server.ts`), so 3a, 3c and 3d are one piece:
  - Website pages (`src/app/(app)/layout.tsx`, staff only) and the stand-alone Hub pages (`/hub/bills`, `/hub/subs`,
    `/hub/costbook`, `/hub/estimate`: `withStaffMenu`) carry the menu: same groups, words, icons, size switch,
    iPad overlay and phone bar (4 + More, the crew preset for field crews). Hub tabs link to `/hub#<tab>`; Today to
    `/hub?go=today`; Tools to `/hub?tool=<id>` (the Hub opens that tool), Assistant to `/assistant`, My Settings to
    `/settings/me`. No back pill. One clock (`src/hub/clock.ts`) and one ✦ Ask (`src/hub/assistant.ts`) in the top
    bar; the website's own Ask bar and account circle are gone for staff (Sign Out and the language switch are on My
    Settings). Guests (clients, subs) keep their own menu and pages unchanged.
  - Old addresses (`STAFF_REDIRECTS` in `menu-def.ts`): `/home`, `/my-work` → Today (`/hub?go=today`); `/plans` →
    Plans & Documents (`/plans?ref=<project>` picks that project, `/plans/<project>` viewer unchanged); `/daily-logs`
    → the Daily Log tab's new **All Jobs** view (managers only, same database rule; field crews get not found).
    `/inbox` → `/assistant` as before. The Hub reads `?go=`, `?project=`, `?dl=` once and takes them off the address.
  - My Work moved into Today: the "My Work" box (`src/lib/my-work.ts`, same sections, rules and My Settings toggles
    as the old page) replaces the "My to-dos" count.
  - Saved personal menus keep working: old keys are mapped (`mapSavedMenu`: `/home`, `/my-work` → Today, `/plans` →
    Plans & Documents, `/inbox` → Assistant, `/daily-logs` → Daily Log) and hide / order now apply to the one menu
    (inside each group; Today, and Time for crews, can't be hidden). My Settings lists the one menu's entries.
  - Not done here: the project picker in the website top bar (3b; the Hub's picker is one click away), the 3D
    walkthrough page still has its back pill, and the background chooser that was on the old Home page for new
    companies is only on Team & Settings now.
  - 2026-12-12 (owner, iPhone): the plans page (`/plans/<project>`, `src/components/plans/Plans.tsx`) lost its
    "← Back to <project>" pill and "←" too; the menu's Plans & Documents goes back. Its title sits on a dark panel and
    wraps (2 lines at most). The sheet viewer keeps its own "← Back" because it covers the whole screen (menu included).
