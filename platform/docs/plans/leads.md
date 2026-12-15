# Plan: Leads in the Hub (from Notion, email, email blasts and public records)

Status: **PLAN, waiting for the owner's OK.** No code, no migration, nothing deployed.
Researched 2026-12-08, read only: Notion, Gmail, the Lead-Finder GitHub repo, and the town/county agenda sites.
Nothing was written to Notion, no email was sent, drafted, labelled or moved.

The real lead list (names, emails, phones, lots) is **not** in this file. It is in
`docs/plans/leads-sources/private/leads-inventory-2026-12-08.md`, which git ignores
(`docs/plans/leads-sources/.gitignore`). This plan uses counts and made-up examples only.

**Time-sensitive (facts, from Ricky's mailbox):**
- A remodel lead has a call booked for **Wed Dec 9, 2026, 1:00 pm Mountain** with Ricky, Nick, Nicole and Andalo
  (calendar invite received 2026-12-07; the owner's first email is dated 2026-12-06). It is not in Notion yet.
- A homeowner asked on **Dec 7, 2026 (evening)** for a site visit and a quote for a kitchen and bath job. I found
  no reply in Ricky's Sent mail. It is not in Notion yet.
- No notice deadlines, liquidated damages, pay-when-paid, no-damage-for-delay or waiver language came up. (This is
  sales work, not a contract.)

---

## 1. What the owner asked (2026-12-08)

In his words, shortened: "I don't see our leads tab from Notion. It needs to be filled from Notion, from your own
research on projects in the area, and from emails. A few came into Ricky's inbox today about meetings and potential
projects. Also add the email blasts I created. They're in my admin email."

He attached one blast as an example: subject "Checking in", sent 2026-11-18 from the admin mailbox to an architect.
It thanks the architect for working together and names four lots in approvals (two in Telluride, two in Mountain
Village). It is a branded HTML email with a "reply remove" unsubscribe line.

So the Leads tab needs four inputs:
1. the Notion "Leads" database (today's list);
2. our own research on local projects (public agendas);
3. emails that come in about new work;
4. the email blasts, shown with the leads they mention.

---

## 2. What I found, source by source (facts)

### 2a. Notion (read only)

| What | Count | Source |
|---|---|---|
| Database "Leads" (workspace UltraBuilders) | **76 rows** | Notion database "Leads", queried 2026-12-08 |
| Stage | New 72 · Contacted 1 · Nurture 3 · (Qualified, Meeting, Proposal, Won, Lost, Not a fit: 0) | same |
| Type | Owner building 37 · Architect / planner 14 · Public / government 11 · Developer 9 · Agent 5 | same |
| Source | HARC / P&Z notice 22 · Lot sale record 16 · Mountain Village DRB 12 · Referral 12 · Listing agent 5 · Public bid / RFP 3 · County agenda 1 · blank 5 | same |
| Town | Telluride 29 · Mountain Village 23 · County 14 · blank 10 | same |
| Owner (who follows up) | Andalo 44 · Ricky 32 | same |
| Rows with an email / a phone | 46 / 19 (26 different emails; most are architect firm addresses shared by several lots) | same |
| Rows whose "Next date" is already past | 8 | same |
| Known duplicates | 2 pairs (one Telluride address entered twice; one Mountain Village lot entered twice) | Notion page "Lead report 2026-12-04" |
| Weekly research reports | page "Lead Finder Reports", newest "Lead report 2026-12-04" | Notion |
| The research rules | page "Lead Finder: Project Brief" (13 sections) | Notion |

The Notion fields are: Name, Stage, Type, Source, Town, Project or lot, Contact route, Email, Phone, Owns lot,
Budget fits, Starts within 18 months, Has architect, Score (a formula: 3+3+2+2 = 10 points), Next step, Next date,
Owner, Evidence (a link), Notes (dated history lines), Lead ID, Added.
(Source: Notion database "Leads", schema fetched 2026-12-08.)

**Important fact from the brief:** the Notion list is kept up to date by a **weekly Claude scheduled task** (Fridays
9:36 am Mountain). It reads the Mountain Village DRB, Telluride HARC / P&Z, Town Council and San Miguel County
agendas, adds new leads to Notion and writes a report. It never contacts anyone and does not record personal cell
numbers or home addresses from public records. (Source: Notion "Lead Finder: Project Brief", §1, §3, §12.)
**This weekly task is the "our own research" input the owner asked for.** It already exists.

### 2b. Gmail

**The connected mailbox is Ricky's, not the admin mailbox.** Every message link the connector returns is for Ricky's
account, and the admin mailbox's own Sent folder is not visible.

| What | Count | Source |
|---|---|---|
| New project leads in Ricky's inbox, Dec 6 to 8 | **2** (one remodel with a call booked Dec 9; one kitchen + bath quote request) | Ricky's inbox, emails of 2026-12-06 and 2026-12-07 (thread ids in the private inventory) |
| Emails from people already in Notion | 1 (a planner offering consulting help; his phone differs from Notion) | Ricky's inbox, 2026-12-07 |
| Partner emails (not a building lead) | 1 (a construction lender "checking in" today about upcoming spec projects; met on site 2026-10-21) | Ricky's inbox, thread "Telluride Financing Intro", 2026-10-13 to 2026-12-08 |
| Cold sales pitches skipped | 5 | Ricky's inbox, Dec 7 to 8 |
| Outreach emails from admin visible here (Ricky was BCC'd) | **2**, both 2026-05-20, one to a planner and one to an architect, about HARC applications. No replies seen | Ricky's inbox |
| The "Checking in" blast of 2026-11-18 | **Not visible** (searched by subject, sender and date) | — |

So, to the owner's question "are Ricky's emails reachable?": **yes**, Ricky's mailbox is the one connected, and I
read today's lead emails (listed above). **The admin mailbox, where the blasts are, is not reachable.** I could not
count the blast campaigns, their recipients or their replies. See §7 for how to connect it.

### 2c. GitHub repo `andalo-a11y/Ultra-Builders-Lead-Finder`

It exists and is public, but it is **empty** (no commits, no branches; cloned 2026-12-08). The real Lead Finder is
the Notion brief plus the weekly scheduled task (§2a). Its output already lands in the Notion "Leads" database, so it
reaches the Leads tab through the Notion import (§8). Later it can write to the Hub directly (Phase 3).

### 2d. Public sources (a light check only, 2026-12-08)

All four sources the Lead Finder uses answered normally today (no scraping beyond a reachability check):

| Source | What it gives | Checked |
|---|---|---|
| Mountain Village Design Review Board page (agenda, packet and minutes PDFs) | newest posted: Dec 3, 2026 agenda and packet | 2026-12-08 |
| Town of Telluride HARC and P&Z public-notice pages | notice PDFs | 2026-12-08 |
| Telluride CivicWeb meeting list (agendas) | HARC Dec 16 and P&Z Dec 17 agendas published; HARC Jan 20 and P&Z Jan 28, 2027 not yet | 2026-12-08 |
| San Miguel County CivicClerk (Planning Commission, Commissioners) | agendas and packets | 2026-12-08 |

These stay with the weekly Lead Finder. The Hub does not need its own scraper (opinion: one researcher is enough).

---

## 3. What a lead record holds (each field with its source)

One record per **project or opportunity** (a lot, an address, a remodel), with **people** attached. Architects,
planners, agents and lenders are **contacts** that link to many leads (one architect firm is on several Notion rows
today, and the "Checking in" blast names four lots of one architect).

| Field | Example (made up) | Comes from |
|---|---|---|
| Title | "Example LLC: Lot 999-X" | Notion Name; email subject; Lead Finder |
| Stage | Meeting | Notion Stage; staff |
| Type | Owner building / Remodel / Developer / Architect-planner / Agent / Public bid / Partner (lender) | Notion Type; staff. "Remodel" and "Partner" are new |
| Town | Telluride / Mountain Village / County | Notion Town; staff |
| Lot / address and a one-line description | "Lot 999-X, TBD Example Rd: new house, final DRB Jan 7" | Notion "Project or lot"; email body; agenda |
| How we heard | HARC / P&Z notice, MV DRB, County agenda, Lot sale record, Listing agent, Referral, Website form, Ads, Public bid, **Email inquiry**, **Blast reply** | Notion Source; importer |
| Referred by | "Architect X" / "Kitchen shop Y" | email body; staff |
| People on this lead (each: name, role, firm, business email, business phone, source) | "Jane Doe, owner" · "Studio Z, architect" | Notion Email / Phone / Contact route; email From and signature; agenda title block |
| Architect / planner (a link to a contact) | Studio Z | Notion Contact route; agenda |
| Score checkboxes: owns lot, budget fits, starts within 18 months, has architect (and the 10-point score) | 3 + 0 + 2 + 2 = 7 | Notion; staff |
| Next step and next date | "Ricky calls Studio Z before final DRB" · 2027-01-07 | Notion; staff |
| Who follows up | Ricky / Nick / Nicole / Andalo | Notion Owner; staff |
| Evidence links | the agenda PDF, the Notion page, the Gmail message link | Notion Evidence; importer |
| Timeline (one dated line per event: added, stage change, email in/out, blast sent, reply, meeting, note) | "2026-12-07: call booked for Dec 9 (email)" | Notion Notes (split by date); Gmail; staff |
| Do-not-email mark (per person) | "Asked to be removed 2026-11-20 (reply to 'Checking in')" | blast replies; staff |
| Import keys (to avoid duplicates) | Notion page id, Gmail thread id, lot number, address | importer |
| Who changed it last, when, version | "Andalo · 2026-12-10" | server |

Every value keeps its source, like the Subcontractors directory does (§8u of DATA-MAP).

**Not stored:** no C3 (tax IDs, bank or card numbers, policy numbers, signatures). The save and the import refuse
them, with the same check the Subcontractors page uses (`src/lib/subs-core.ts` `c3Reason`). No budgets or prices in
Phase 1 (a "budget fits" yes/no only). From public records, no personal cell numbers or home addresses of private
people: only the architect or planner firm's business route (the same rule as the Lead Finder brief §3.3). People who
write to us themselves (an inquiry) may be kept with the contact details they gave us.

---

## 4. Pipeline stages

Keep Notion's nine stages, so the import is one to one:

**New → Qualified → Contacted → Meeting → Proposal → Won**, plus **Nurture** (not now, keep in touch),
**Lost** and **Not a fit** (a GC is already named, or it is not our kind of work).

- Board columns: New, Qualified, Contacted, Meeting, Proposal, Nurture. Won, Lost and Not a fit sit under a "Closed"
  filter.
- Only a person moves a lead past Qualified. Imports never move a stage a person has set (the Lead Finder rule, brief
  §3.4).
- "Won" offers a button "Start a project in the Hub" (later phase; it fills the project's name, address, client and
  architect).

---

## 5. The page in the Hub

**Where:** side menu, **Company** group, a new entry **"Leads"** right next to **"Subcontractor Contacts"**
(same pattern as `src/hub/subs.ts`, link added after the menu is built). Address `/hub/leads`. Phone first.

**Top of the page:** search box, "+ New lead", and three tabs:
1. **List**: one row per lead: title, town, stage, score, who follows up, next date (red when past), how we heard,
   last activity.
2. **Board**: the stage columns; drag a card to change the stage (asks "Are you sure?" for Won / Lost).
3. **Inbox** (to review): leads the importers *propose* (from new emails, from the weekly research, from blast
   replies). Each shows why it was proposed and offers **Accept**, **Merge into…** (an existing lead) or **Dismiss**.

**Filters:** stage, town, type, how we heard, who follows up, has architect, score 7+, "next date past",
"mentioned in a blast", architect / firm.

**Lead card** (opens from list or board):
- the title, stage, score and next step at the top;
- **Lot / address** and description, with the evidence links;
- **People**: owner, architect / planner, agent, each with business email and phone and where we got them; a
  "do not email" badge where someone opted out;
- **Architect** section: the firm and its other leads ("this firm is on 4 other lots");
- **Timeline**: dated lines from Notion notes, emails in and out (subject, date, from/to and a link to Gmail; the
  email text is not copied), blasts that named this lead, replies, meetings, stage changes, staff notes;
- buttons: change stage, set next step, add note, "Open in Gmail", and (later) "Start a project".

**Contacts view** (a sub-tab of Leads): one card per architect, planner, agent or lender, with every lead and blast
linked to them. (Opinion: this is where Ricky will spend his time, since in this market the architect picks the
builder; brief §1.)

---

## 6. How email blasts show

Each blast becomes a **Campaign** record:

| Campaign field | Example (made up) | Source |
|---|---|---|
| Subject and date sent | "Checking in" · 2026-11-18 | admin mailbox, Sent |
| Sending mailbox | admin | same |
| Template name | "Branded check-in (HTML)" | staff picks or the importer reads the layout |
| Short summary of the text (not the whole HTML) | "Thanks for working together; lists lots in approvals" | importer |
| Recipients: each person, their firm and role, linked to a contact | 1 architect | To / CC / BCC of the sent email |
| Lots / projects named in the email, each linked to its lead | 4 lots | the email text, matched to leads by lot number or address |
| Replies (date, who, short gist, link) and outcome | "Replied 11-20: call next week" | replies in the same thread |
| Opt-outs from this campaign | 0 | replies saying "remove" (or similar) |

**Where blasts appear:**
- a **Campaigns** sub-tab: one row per blast with date, subject, number of recipients, lots named, replies,
  opt-outs;
- on each **lead card** timeline: "Named in 'Checking in' (2026-11-18) sent to <architect>";
- on each **contact card**: every blast that person received and whether they replied.

Example: the owner's "Checking in" blast would link one architect contact and four leads. All four of those lots
are already Notion leads that list the same architect firm's email (private inventory §C).

**Sending blasts stays outside the app** (in Gmail, as today). The app only *records* them. (Assumption: the owner
does not want the app to send email to prospects now. See question 6.)

---

## 7. How new emails become leads (never silently)

**Step 1: connect the mailboxes, read only.**
- **Ricky's mailbox**: already connected to Claude. Works today.
- **Admin mailbox**: not connected. Two ways, owner's choice:
  - (a) connect the admin Google account to Claude's Gmail connector (read only, same as Ricky's); or
  - (b) in the admin mailbox, add a Gmail filter that **BCCs or forwards** outgoing blasts and incoming
    "new project" emails to Ricky's mailbox (Ricky was already BCC'd on two outreach emails in May 2026).
  - Later, the Hub's own Google connection (DATA-MAP §8o, planned, not connected) can replace both.
  - Opinion: (a) is cleaner; (b) works today with no new access.

**Step 2: a standing import** (a scheduled Claude task, like the Lead Finder; at first daily on weekdays) that:
1. reads new mail in the connected mailboxes (inbox and sent) since the last run;
2. picks out: inquiries about new work, meeting invites about a project, replies to blasts, and our own outreach
   emails;
3. skips our own jobs, vendors, invoices, newsletters and cold sales pitches (I skipped 5 such pitches in two days);
4. matches each to an existing lead or contact (by email address, lot, address, firm);
5. **puts a proposal in the Leads Inbox** ("New lead from email", "Add this email to lead X", "Mark X as do not
   email"). It **never adds or changes a lead by itself.** A staff member accepts, merges or dismisses.

The import copies only: subject, date, sender and recipients (names, business emails), a two-line summary written for
the card, and the Gmail link. It never copies attachments, and never sends, drafts, labels or moves email.

---

## 8. Moving the Notion list in, and which side is the truth

**One-time import** (a script like `scripts/subs-import.mjs`):
- reads all 76 Notion rows (read only) into a data file kept **outside git** (it holds personal data);
- writes one Hub record per lead, keeping the Notion page id so the import can be re-run without duplicates;
- splits the Notion "Notes" text into dated timeline lines;
- turns the architect / planner rows (14) and agent rows (5) into **contacts**, and links them to their lots;
- flags the 2 known duplicate pairs for a person to merge (it does not merge them itself);
- never overwrites a lead staff already edited in the Hub (same rule as the Subcontractors import).

**Which side is the truth:**
- **Weeks 1–2 (trial):** Notion stays the truth. The import can be re-run; the Hub page is read mostly.
- **Then (recommended):** the **Hub becomes the truth.** The weekly Lead Finder is changed to propose its findings
  into the Hub's Leads Inbox instead of writing to Notion, and the Notion database is kept read only as an archive.
- Opinion: running both as "live" for long leads to two different answers; pick one date to switch. (Question 2.)

---

## 9. Who can see leads

- **Staff only.** Clients, subs and architects never see Leads, Campaigns or Contacts: not in portals, not in shared
  views, not through the API (the page and API answer 404 to guests, like `/hub/subs`).
- Recommended: **owner, admin and office** (the "managers") see and edit leads. Field staff do not, unless the owner
  wants Nick (or others) in. (Question 4.)
- Note for the build: today any staff member can read any Hub record (`hub_read` → `private.is_staff`). Limiting
  leads to managers needs a small rule change in the database so field logins cannot read `leads/…` records, with
  attack tests. If the owner is fine with all staff seeing leads, no database change is needed.
- Leads never go to the AI assistant's answers for guests, never into exports for clients, and never into push
  notifications with names (a notice says "New lead to review", no name).

---

## 10. DATA-MAP rows to add (owner OK needed before any code)

Proposed as **§8x. Leads, contacts and email campaigns** — no new table if all staff may see leads (records in
`hub_docs`, website only, skipped by the two-way sync like `subs`); a small policy migration if managers only.

| Data | Example (made up) | Class | Who reads | Who writes | Stored in | Retention |
|---|---|---|---|---|---|---|
| Lead: title, stage, type, town, lot/address and description, how we heard, score boxes, next step and date, who follows up, evidence links | "Example LLC: Lot 999-X" · Meeting | **C1**; a job-site address of a private home is **C2** | Managers (or all staff, Q4); never guests or another company | Staff on the page; the Notion import, the email import and the Lead Finder only through **proposals** a person accepts | `hub_docs` `leads/<id>`, history in `hub_changes` | Open leads: kept. Lost / Not a fit: contact details removed 2 years after closing (Q7). History 1 year like other Hub records |
| People on a lead and contacts (architects, planners, agents, lenders, owners): name, role, firm, business email, business phone, each with its source | "Jane Doe · owner · jane@example.com · inquiry email 2026-12-07" | **C2** (prospects' and architects' personal data) | as above | as above | `hub_docs` `leads/<id>` and `lead_contacts/<id>` | as above; deleted on request |
| Timeline lines: date, kind (note, email in/out, blast, reply, meeting, stage), short summary, Gmail link, author | "2026-12-07: call booked for Dec 9" | C2 (summaries of personal communications) | as above | staff; importers through accepted proposals | inside the lead record | with the lead |
| Campaign: subject, date, sending mailbox, template name, short summary, recipients (links to contacts), lots named (links to leads), replies, opt-outs | "Checking in" · 2026-11-18 · 1 recipient · 4 lots | C1; recipients C2 | as above | the email import (proposal) and staff | `hub_docs` `lead_campaigns/<id>` | 3 years, then counts only |
| Do-not-email list: email address, date, how they asked, which campaign | "x@example.com · 2026-11-20 · replied 'remove'" | C2 | as above | staff; the email import proposes, a person confirms | `hub_docs` `lead_optouts/<id>` | **Kept while we send any email** (so we never email them again), even after the lead is deleted |
| Proposals waiting in the Leads Inbox (what was found, why, source link) | "New lead from email of 2026-12-07" | C2 | as above | the importers | `hub_docs` `lead_inbox/<id>` | Dismissed or accepted: deleted after 30 days |
| Import data files (Notion export, email extract) | `leads-sources/private/*.json` | C2 | People with the machine, not the repo | Claude, read only from Notion / Gmail | **outside git** (git-ignored folder), never under `public/` | Deleted after the import is done and checked |

- **C3 is refused** in every field above (same check as the Subcontractors page).
- **Outside services:** none new for Phase 1. The email import reads Gmail through the Claude Gmail connector
  (Ricky's mailbox now; admin mailbox if connected). That access is already used by Claude for this repo's work;
  if it becomes a standing task it gets a row in DATA-MAP §7 ("Claude scheduled tasks: read Notion / Gmail").
- **Tests to write first (they must fail before the rule exists):** a guest (client, sub, architect) gets 404 from
  the page and the API and nothing from a direct `leads/…` read; another company gets nothing; a field login (if
  managers only) gets nothing; a stale version is refused (409); C3 is refused; the import never overwrites a staff
  edit; an opted-out address can never be added back to a campaign list.

---

## 11. Retention and opt-outs

- **"Reply remove" is honored.** When anyone replies "remove", "unsubscribe" or similar to a blast, the email import
  proposes "Do not email"; the person who reviews it confirms with one tap. The address goes on the do-not-email list
  with the date and the email it came from.
- Every campaign list and the "Email this contact" button check that list first. An opted-out person shows a red
  badge on their card.
- The do-not-email entry is kept even if the lead is deleted (keeping only the address and date), so they are never
  emailed again by mistake.
- Speed: handle a remove request within **10 business days** (the U.S. CAN-SPAM rule for commercial email).
  Assumption: the blasts are commercial email, so the same rule also asks for the company's **postal address** in
  each blast. I have not seen the full template, so I cannot say if it has one (question 6).
- Closed leads (Lost, Not a fit): after 2 years, names, emails and phones are removed; the lot, stage and dates stay
  for our numbers. Anyone who asks to be deleted is deleted right away (except the do-not-email line).
- Import files with personal data are deleted once an import is checked.

---

## 12. Phases

| Phase | What | Needs |
|---|---|---|
| 0 | Owner OKs this plan, the DATA-MAP rows (§10) and the answers to §13 | owner |
| 1 | Leads page in the Hub: list, board, filters, lead card, contacts; **one-time Notion import** (76 rows, 2 duplicate pairs flagged); the two new email leads added by hand from the private inventory | access tests; maybe a small policy migration (Q4) |
| 2 | **Email import** proposing leads into the Inbox; **Campaigns** tab; blast import from the admin mailbox; do-not-email list | admin mailbox connected (Q1) |
| 3 | The weekly **Lead Finder** writes its proposals into the Hub instead of Notion; Notion becomes an archive | owner picks the switch date (Q2) |
| 4 | "Won → start a project"; simple numbers (leads by source, by stage, time to meeting); Monday call list from the Hub | later |

---

## 13. Questions for the owner (short)

1. **The admin mailbox.** It is not connected; only Ricky's is. Should we connect the admin Google account to Claude
   (read only), or set a Gmail rule that BCCs blasts and new-work emails to Ricky?
   **Answer (owner, 2026-12-15):** the owner set up automatic forwarding so everything goes to the admin mailbox.
   All email-based work (the phase-2 email import, blasts, scheduled tasks that read email) uses the **admin mailbox
   only**. Phase 2 is not built yet; this is recorded for it.
2. **Notion or Hub?** After a short trial, may the Hub become the one true lead list, with Notion kept as a read-only
   archive and the weekly research feeding the Hub?
3. **Ricky's inbox today:** I found 2 new project leads (one call booked Wed Dec 9, 1 pm; one quote request from Dec 7
   with no reply yet), 1 planner and 1 lender. Are those the emails you meant, or were there others (maybe in another
   mailbox)?
4. **Who sees leads?** Owner, admin and office only, or field staff (for example Nick) too?
5. **Lenders and partners** (like the construction lender who wrote today): keep them in Leads as "Partner", or
   somewhere else?
6. **Blasts:** should the app only *record* blasts (recommended for now), or later also help *send* them? And does
   your blast template show the company's mailing address?
7. **Keeping closed leads:** OK to remove names and contact details 2 years after a lead is Lost or Not a fit?

Other answers (owner, 2026-12-14, with "Leads plan: build it? - yes"): **Q2** Notion stays the source of truth for a
two-week trial; the import is re-runnable and never overwrites a lead staff edited in the Hub. **Q4** managers only
(owner, admin, office; 0055). **Q5** lenders and partners stay in Leads with type "Partner". **Q7** yes, remove names
and contact details 2 years after Lost / Not a fit (rule in DATA-MAP §8as; no automatic job in phase 1). Q1, Q3 and
Q6 belong to phase 2 (email import, campaigns).

---

## 14. Assumptions and limits

- **Facts** are the counts and dates above, quoted from the Notion database "Leads" (queried 2026-12-08), the
  Notion pages "Lead Finder: Project Brief" and "Lead report 2026-12-04", and Ricky's Gmail (emails dated
  2026-05-20, 2026-10-13 to 2026-12-08).
- **Not checked:** the admin mailbox (not connected), so the number of blasts, their recipients and replies are
  unknown. The owner's "Checking in" example is known only from his message.
- **Assumptions:** blasts are sent by hand from the admin Gmail; the owner does not want the app to email prospects
  yet; "staff only" means not clients, subs or architects.
- **Opinions** are marked "Opinion" above.
