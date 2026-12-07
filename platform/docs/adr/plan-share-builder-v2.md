# Plan: Share builder v2 — one screen per person, every section, plain checkboxes

Status: **design only, waiting for the owner's OK** (2026-12-07). No code, database or DATA-MAP change yet.
Mockup: `docs/design/share-builder-v2.html` (open in a browser; made-up data). Builds on
`plan-hub-main.md` §2/§2b (0018, 0019) and `plan-client-views.md` (0014).

## ⚠ Read first
- **Money sections are designed in but not approved.** Estimates, invoices & bills, draws, change orders, budget
  and job cost appear on the screen **switched off** with a yellow "Money — your call" tag. Nothing about money can
  go out until the owner answers the questions at the end and OKs the DATA-MAP rows. Until then the database keeps
  refusing every money record and money file for guests, exactly as today.
- **Gap found in today's Hub sharing (fact, from 0018/0019):** Hub records have **no per-item "Shared with"
  switch and no sub company**. A Hub share published to "All subs" gives **every** sub on the project **every**
  matching item (website items don't have this problem: `private.can_see`, 0001). v2 adds both, and they must ship
  before any sub-only or money section goes out.

## Why
Owner (Andalo), 2026-12-07: *"It's just not really letting me decide what all of the options. I need every single
option on here, and I decide what they're going to see … Give me like a checkbox almost … When I press share a view,
I don't see what I'm able to select, and I don't understand the conditions part."*

Today (`src/app/(app)/projects/[id]/share/ShareBuilder.tsx`): one share = one section; five numbered steps; the
"Only items matching…" step is a field / operator / value builder; the section list hides money and closeout; the
preview only appears after pressing a button.

## The new screen, in plain words
1. **Share with** — a row of people/groups across the top: *The Smiths (client) · Lee Studio (architect) ·
   Peak Plumbing (sub) · Everyone on the client side · + Person or company*. Pick one; everything below is
   **their** page. One page per person or group, not one share per section.
2. **Summary sentence** at the top, always current: *"The Smiths will see: Schedule (start & finish, % done),
   Punch list (not finished ones; status, location, due date, notes, photos), Plans & documents (current sets;
   files, date, rev). Nothing else."* Money sections are marked "(money)" in it.
3. **One "Save" button** (and "● Not saved yet" until pressed). Saving applies at once.
   **"Copy their sign-in link"** copies the portal address; they still sign in with an emailed code — the link
   alone shows nothing. No public links.
4. **Every section is listed**, each with a big On/Off switch, in two groups:
   - *The job:* Schedule, Punch list, Questions (RFIs), Site photos, Plans & documents, Closeout (new).
   - *Money — off unless you switch it on:* Estimates, Invoices & bills, Draws, Change orders, Budget, Job cost.
5. **Switching a section on opens it** and shows:
   - **Which items?** four plain choices, no conditions:
     *All items* · *Hide finished ones* (worded per section: "Hide closed ones", "Only current sets",
     "Only unpaid ones") · *Only items marked for them* (subs: "Only Peak Plumbing's items") · *Let me pick*
     (tick boxes). For subs on company sections (punch, RFIs, change orders, bills, job cost, budget) the
     choice is always within their own company's items ("All of Peak Plumbing's").
   - **Show:** every field as a checkbox ("☑ Status ☑ Due date ☐ Priority …"); "Name (always)" is shown ticked and
     greyed. Sensible defaults per audience (see table).
   - **Locked rows** (dashed, padlock) for what can never go out, with a short reason: our crew's names, internal
     comments & history, markup / fee %, our cost, loan numbers, payment proof & bank details, Dropbox links,
     drafts not yet sent. So the owner sees every option and why a few are locked.
   - Money sections, when on, show a yellow note: *"Money sharing is not live yet: it waits for your one-time OK.
     Markup and our costs can never be shown."*
6. **Live preview** on the right (below on a phone, with a "See what they see ↓" jump and a sticky Save bar):
   their portal page with only the switched-on sections and ticked details, updating on every tick.

### Defaults when a section is switched on (proposal)
| Audience | Sections on by default | Item choice | Details |
|---|---|---|---|
| Client | Schedule, Punch list, Plans & documents | Punch: hide finished; Plans: current sets | No priority, checklist, "from", internal notes |
| Architect | RFIs, Plans & documents, Schedule | All | RFI answers, references, dates |
| Sub (one company) | Schedule, Punch, RFIs, Plans | Their company's / marked for them | Full working detail (priority, checklist) |
| Any audience, money section | **Off** | Client: items marked for the client side. Sub: their company's | Amount-type fields only; never markup |

### Money fields offered (if the owner approves)
| Section | Checkboxes | Always locked |
|---|---|---|
| Estimates | Total price, status, date, line items (no prices), PDF | Markup / fee %, our cost |
| Invoices & bills | Amount, paid / unpaid, vendor, due date, invoice #, PDF | Markup, payment proof images & bank details (C3), comments |
| Draws | Draw #, amount, status, date, retainage, PDF | Loan number (C3), comments |
| Change orders | Status, what's changing, amount, days added, signed copy | Markup, our cost breakdown |
| Budget | Budget, spent to date, left (per category) | Markup, crew pay rates |
| Job cost | Vendor, contract amount, paid to date, balance | Markup, audit notes, our own crew's pay (EAS Framing is our crew, never a vendor row) |

## How it maps onto today's database (fact, from `supabase/migrations/`)
There is no `hub_shares` table: Hub shares are rows in **`public.view_shares`** (0014) with `page` =
`hub-punch | hub-phases | hub-rfis | hub-photos | hub-documents` (0018, 0019), plus `audience`
(`clients | subs | people`), `people`, `fields`, `filters`, `pick`. Max 30 Hub shares per project.

| Piece | Today | v2 |
|---|---|---|
| A person's page | Several separate `view_shares` rows, one per section, each with its own audience | A **portal**: one audience, many sections. Each section = one `view_shares` row pointing at the portal (`portal_id`) |
| Which items | `filters` (field/op/value, `private.hub_filter_match`, keys from `private.hub_filter_key_ok`) or `pick` | New `item_mode` = `all | open | mine | pick`. `open` and `mine` are fixed rules per section in the database (e.g. punch `status <> 'done'`, documents `status <> 'superseded'`). `filters` stays readable for old rows, the new screen no longer writes it |
| Which details | `fields`, checked by `private.hub_guest_field_ok`, returned by `private.hub_guest_record` | Same. Each new section gets its own allow-list and record builder; markup, cost, crew, comments are simply never in the list |
| Rows | `private.hub_share_rows` (excludes `hub_docs.money`; documents: never `co`, contracts/Loan-Legal only if picked; RFIs only once sent) | Same rules, plus the new per-item gate (below), plus money pages allowed only through the money switch |
| Guest reads | `guest_hub_sections(project)`, `guest_hub(project, page, share)` | New `guest_portal(project)` returns my portal's sections in one call (each built by the same `hub_share_rows`). Old functions keep working |
| Files | `private.hub_guest_file_ok` + `guest_hub_file` + `hub-files` storage read rule; money files never | Unchanged for job sections. For approved money sections only: a file attached to a shared money record, ticked "PDF", and not a payment-proof image |
| Save / preview | `hub_share_save`, `hub_share_preview` (one section at a time) | `hub_portal_save(project, portal, sections jsonb)` saves all sections in one transaction; `hub_portal_preview(...)` returns the whole page for the live preview |

## What changes in the database (proposal, one migration per step)
1. **`hub_portals`** (new table): `id, company_id, project_id, name, audience (clients | subs | org | people),
   org (sub company, for audience 'org'), people uuid[], created_by, created_at, updated_at`. RLS on; staff of the
   project read; owner/admin/office write only through `hub_portal_save`; guests never read it directly.
   A new audience **`org`** = one sub company (today only "all subs" or hand-picked people exist).
2. **`view_shares`**: add `portal_id` (nullable, cascade delete) and `item_mode`; extend the `page` check with
   `hub-closeout` and, **only after the money OK**, `hub-estimates, hub-invoices, hub-draws, hub-changeorders,
   hub-budget, hub-jobcost`. Raise the 30-per-project cap to fit ~6 portals × 12 sections (proposed 120).
   Existing Hub shares: each becomes its own portal (same audience/people); `filters` that equal "status is not
   done" become `open`; any other condition is kept and shown as "Custom (from the old screen)" until edited.
3. **Per-item gate on Hub records** (new fields in `hub_docs.data`, written by staff from the item drawer and
   synced to the Projects artifact): `sharedWith` = `internal | client | subs | everyone` and `subOrg` = the sub
   company the item belongs to. Rule in `hub_share_rows`: a guest gets an item only if `sharedWith` allows their
   side, and a sub only if `subOrg` is their company (for company sections). Default for existing records:
   to be decided (see question 6) — the safe default is `internal` for company sections and `everyone` for
   Schedule, Plans and Photos, so today's shares don't suddenly widen.
4. **Closeout section** (not money): allow-list `status, due, files, notes`; title always.
5. **Money sections** (only after the owner's OK): a company-level **"Money sharing allowed"** switch only the
   owner can turn on (logged); `hub_share_rows` may return a `money` record only if the switch is on, the page is a
   money page, and the per-item gate passes. Money allow-lists exclude every markup, fee, cost, loan-number,
   payment-image and comment key. Budget lines (on the project record) go out through a dedicated builder that
   returns only category, budget, spent, left.

## DATA-MAP rows that need the owner's OK first
| Row | Class | Why it needs OK |
|---|---|---|
| Portals (`hub_portals`: name, audience, sub company, people) | C1, names C2 | New table |
| `view_shares` new pages, `portal_id`, `item_mode`, higher cap | C1 | Extends §8n "Share builder settings" |
| Per-item `sharedWith` and `subOrg` on Hub records | C1 | New fields on every Hub section; synced to the artifact |
| Closeout shared to guests (warranties, manuals) | C1 | New guest-readable section |
| **Estimates, invoices & bills, draws, change orders to clients** | **C1-financial** | Today "never shared" (§8, §8n, plan-hub-main §2). Owner must say which sections and which fields |
| **Any money to subs** (their own bills, CO amounts, job-cost row) | **C1-financial** | Today never on the list for subs |
| **Budget / job cost to anyone** | **C1-financial** | Shows our totals; most sensitive |
| Money files (invoice/estimate/draw/CO PDFs) to guests | C1-financial | Changes `hub_guest_file_ok`; payment-proof images (C3) stay never |

## Security rules kept (non-negotiable)
- The **database enforces every field**: guests never read `hub_docs`, `hub_files`, `view_shares` or
  `hub_portals` directly; they get only what `guest_portal` / `guest_hub` build from the allow-lists. The screen's
  lists are only a mirror (`src/lib/hub-share.ts`).
- **Per-item gate** ("Shared with") is the hard limit; a portal only narrows.
- **Subs only ever get their own company's items** on company sections, enforced in SQL, not in the screen.
- **Never shareable, on any section:** our crew's names (assignees, "who", created by), internal comments and
  change history, markup / fee %, our cost, loan numbers, payment-proof images, bank details, Dropbox links,
  RFI drafts. They are absent from the allow-lists, so a hand-made request can't ask for them.
- Sign-in with an emailed code only; the copied link is just the address.
- Owner, admin and office set portals; the money-sharing switch is **owner only**.

## Tests to add (`supabase/tests/hub_portals.sql`, failing first, then passing)
- A guest can't read `hub_portals` / `view_shares` / `hub_docs` directly; can't see another audience's portal,
  another project's or another company's.
- Asking for a locked field (assignees, comments, markup, cost, loan number) in save or preview is refused.
- Item gate: an `internal` item never comes back, whatever the item mode; a sub never gets another sub's item
  (incl. by `pick` with the other item's id).
- Item modes: `open` hides finished items per section; `mine` returns only items marked for that side/company.
- Money: with the switch off, a money page can't be saved, previewed or read; a money file can't be opened. With
  it on: only allowed fields; payment-proof images never; switch off again → blocked at once.
- Non-owner can't turn the money switch on (directly or by function).
- Migration: old shares still return exactly the same rows and fields as before.
- Rehearsal (`scripts/rehearsal/ui.cjs`): client, architect and sub browser checks; 390 px phone check of the
  builder; screen recording for the owner (MOTION.md).

## Build steps, in order
1. **Owner answers the questions below and OKs the DATA-MAP rows** (no code before this).
2. Per-item gate: `sharedWith` + `subOrg` on Hub records, item-drawer control, sync to the artifact, defaults for
   existing records; tests. (Fixes today's "all subs see everything" gap; ship on its own.)
3. Portals: `hub_portals`, `portal_id`, `item_mode`, `org` audience, `hub_portal_save` / `hub_portal_preview` /
   `guest_portal`, migration of old shares; tests.
4. New screen (replaces `ShareBuilder.tsx`; lists in `hub-share.ts` gain every section, `money` and `locked`
   entries): who row, summary sentence, switches, item choices, field checkboxes, locked rows, live preview, Save,
   Copy sign-in link; guest portal page shows one page per portal.
5. Closeout section (not money).
6. **Only if approved:** money switch and the approved money sections/fields, one section at a time, each with its
   own tests and file rule.
7. Full test run (`bash scripts/test-db.sh`), rehearsal, owner screen recording, then deploy.

## Questions for the owner
1. OK the new screen (one page per person/group, every section with a switch, four item choices, no conditions)?
2. **Clients and money:** which money sections may a client ever see — estimates, invoices (ours to them), draws,
   change orders, budget, job cost? And which fields of each (see the money table)?
3. **Subs and money:** do subs ever see money? If yes, only their own bills / change-order amounts / job-cost row?
4. Should the architect be treated like a client for money (same answers as 2), or never see money?
5. OK that markup / fee %, our costs, crew names, comments, loan numbers and payment images stay locked forever?
6. For existing Hub items, what should "Shared with" start as? (Recommended: Internal on punch/RFIs/closeout,
   Everyone on schedule/plans/photos, so nothing new goes out by surprise.)
7. Closeout to clients: OK to add?
8. OK the default sections and details per audience in the table above?

## Owner feedback (2026-12-07)
- "I like the way it looks. Just make sure it matches our format that we have for the app": build it with the
  app's own components, spacing, cards, chips and motion tokens (globals.css, MOTION.md), not the mockup's styles.
- Money questions sent to the owner; build waits for those answers.
