# DATA-MAP

This is every piece of data the platform stores or sends anywhere, as of migrations `0001_foundation.sql` + `0002_hardening.sql` (2026-12-03). The privacy policy will be written from this file, never from memory.

**Status: APPROVED by owner 2026-12-03** (all 7 decisions below accepted as proposed). Items still marked **Needs input** need the accountant or lawyer.

## Owner decisions (2026-12-03)
1. **Supabase region:** US West.
2. **Sign-in email sender:** Resend chosen, then **superseded the same day**: sign-in is email + password with "Confirm email" off, so no email sender is needed yet (see ADR-0001 update).
3. **Record retention:** keep project, item, cost and file records **7 years** after a project closes or a company leaves; *provisional until the accountant/lawyer confirms*.
4. **Change history:** kept for the life of the company plus the same 7-year hold. When a user is deleted, their comment text and name copies in the history are blanked; who/what/when stays.
5. **Invitations:** deleted 30 days after they are accepted or expire.
6. **Job-site photos:** GPS location and all other hidden photo data are **stripped** on the device before upload (done in 0002 / `src/lib/upload.ts`).
7. **No C3 data in the app:** no tax IDs, SSNs, bank/routing numbers, insurance policy numbers or signatures. These stay in QuickBooks or a payment processor; the app may store only a status.

## Owner decisions (2026-12-06)
1. **Clients and subs each get their own login** (no open share links). They sign in with a **code emailed to them** instead of a password; staff keep passwords. This brings back an email sender (Resend, §7) — superseding decision 2 of 2026-12-03.
2. **Sharing views with clients/subs:** owner, admin and office (Nicole).
3. **Schedule notes from clients and subs:** our staff only (§8k).
4. **Client/sub views (§8l):** the per-item "Shared with" switch stays the gate; a published view only narrows rows and picks fields. Default when nothing is published: title, status, location, due date, plus description for clients/architects (not subs). Clients never see which of our crew is assigned (the company name shows instead).

## Owner decisions (2026-12-07) — Hub plan (`docs/adr/plan-hub-main.md`)
1. **Data rows in §8n approved** as written (owner OK 2026-12-07).
2. **The Hub's Punch tab becomes the only punch list.** Website-only punch items are copied in (add-only, nothing deleted) after the owner sees the list.
3. **Sub-to-sub messages: off by default**; the office turns them on per project. Staff always see these threads.
4. **Clients may submit RFIs/questions too** (when their share includes RFIs); everything arrives as "Submitted" for the office to review.
5. **Notifications:** push + in-app inbox for everyone; email digest only for people who turn it on.

## Key

- **Classes:**
  - **C0** public
  - **C1** internal (tasks, notes)
  - **C2** personal (names, emails, phones, photos, job-site addresses)
  - **C3** financial or regulated (tax IDs, bank numbers, payment amounts, policy numbers, signatures)
- **Roles:**
  - **Owner, Admin, Office** together are called **managers**.
  - **Field** staff see only the projects they are assigned to.
  - **Guests** are invited per project: **Client**, **Architect** or **Sub**. A Sub is scoped to their own company's name.
  - **Project staff** means managers plus Field staff assigned to that project.
  - **"Sees item"** follows `private.can_see()`: staff always; Client and Architect when the item is marked *client* or *everyone*; Sub when it is marked *subs* or *everyone* **and** is assigned to the Sub's company.
- **Deleted columns** say what happens **today**. Account and company deletion are not built yet; see "Deletion gaps" below.
- **Supabase** is the processor for everything stored. It hosts the database, Auth and Storage in the US West region (owner decision 1).

## C3 data: one approved exception (Project Hub)

The app's own tables store **no** tax IDs, SSNs, bank or routing numbers, insurance policy numbers or signatures.

**Exception approved by the owner 2026-12-03:** the Project Hub copy (section 8) includes the Projects artifact's **loan numbers** (project records) and **payment-proof images** (check/bill-payment screenshots attached to invoices, which can show bank details). They are copied unchanged so the hub matches the artifact exactly. Controls: owner/admin/office only (database-enforced, tested in `supabase/tests/hub.sql`); private storage bucket; 5-minute file links; no client, sub, architect or field access. Nothing new of this kind may be added outside the hub without another approval.

**Rule:** keep W-9s, certificates of insurance (COIs) and bank details in QuickBooks or a payment processor. If the app ever needs them, it stores only a status, such as "W-9 on file" or "COI expires 2027-03-01". Adding any C3 field needs a new row here and owner approval first (playbook Phase 0).

`item_costs.amount` is money, but it is a **job cost estimate, not a payment or account number**. It is classed C1-financial: managers only, never clients, subs or field staff.

## 1. People and logins

| Field | Example | Class | Why we need it | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Login email | pat@example.com | C2 | Sign-in; invite matching (**not verified**: "Confirm email" is off, see ADR-0001 update) | Nobody through the app. Supabase admins in the dashboard | Supabase Auth | `auth.users.email` | While the account exists | Yes (it *is* the account) | No (users exist apart from companies) | Supabase Auth |
| Sign-in metadata (last sign-in time, IP address, user agent) | 2026-12-03 09:14, 203.0.113.7 | C2 | Session security; Supabase keeps it automatically | Supabase admins only | Supabase Auth | `auth.users`, `auth.sessions`, Supabase auth logs | Supabase defaults (**Needs input:** confirm log retention on the chosen plan) | Sessions yes; Supabase logs age out | No | Supabase |
| Password | (never shown) | C2 (credential) | Sign-in | Nobody, not even admins; stored only as a one-way hash | The user (sign-up; **Me → Change password**). Minimum 10 characters | Supabase Auth (bcrypt hash) | While the account exists | Yes | No | Supabase |
| Session cookies (`sb-*-auth-token`) | (signed JWT) | C2 | Keeps you signed in | The user's browser; our server reads them | Supabase client library | Browser cookie | Until sign-out or expiry | Cleared on sign-out | n/a | none |
| Profile: full name | Pat Rivera | C2 | Shown on assignments, comments, team list | The user, and anyone who shares a company or project with them (`shares_context`) | The user; max 120 characters | `profiles.full_name` | While the account exists | Yes (cascade from `auth.users`) | No | Supabase |
| Profile: email copy | pat@example.com | C2 | Team and People lists | Same as full name | Copied by the sign-up trigger only. Not writable through the API (0002). Still not re-synced if the login email changes | `profiles.email` | While the account exists | Yes (cascade) | No | Supabase |
| Preferences (theme, density, default view, home sections) | `{"theme":"dark"}` | C1 | Personal customization | The user only | The user only | `user_preferences.prefs` | While the account exists | Yes (cascade) | No | Supabase |
| Active-company cookie `ub_company` | (company uuid) | C1 | Remembers which company you are working in | Our server | Our server | Browser cookie (httpOnly, 1 year) | 1 year or until changed | No (harmless; points at nothing) | No (ignored if you are no longer a member) | none |
| Language cookie `ub_lang` | `es` | C1 | Shows the site in your language, also before you sign in (sign-in page) | Our server | Our server (first-visit "Choose your language" screen, EN/ES switch in the account menu, My settings, sign-in page, Time clock) | Browser cookie (httpOnly, 1 year) | 1 year or until changed | No (harmless) | No (your profile's `profiles.lang` wins when signed in) | none |
| Last view per project | `board` | C1 | Reopens your preferred view | The browser only | The browser | `localStorage` key `ub:view:<project id>` | Until browser data is cleared | **No: not cleared on sign-out** (minor, no personal data) | n/a | none |
| Project Hub box order and hidden boxes | box keys (e.g. `invoices-invoices`) | C1 | Your own arrangement of the Hub overview and company pages (drag, keyboard, Customize layout → Hide/Show, Reset) | The browser only | The browser | `localStorage` keys `ubp-order-<project id or __company>`, `ubp-hide-<…>` (plus `_lastproj` as the default for new projects) | Until browser data is cleared, or Reset to default | **No: not cleared on sign-out** (minor, no personal data) | n/a | none |
| Plans viewer: markup hint seen | `"1"` once dismissed or after the first saved markup | C1 | Shows the one-time hint "Draw on the sheet, Save, then Ask as RFI or Send as message" only until it is used (owner 2026-12-10, `src/components/plans/Plans.tsx`) | The browser only | The browser | `localStorage` key `ubp-pl-hint` | Until browser data is cleared | **No: not cleared on sign-out** (minor, no personal data) | n/a | none |
| Plans & Documents: List or Sheets | `"list"` or `"sheets"` | C1 | Reopens the "Plans & Drawings" chip the way you left it: the document list or the sheet pictures (owner 2026-12-11: one menu item for plans, `src/hub/plans.ts`; links to the old Plans tab always open Sheets without changing it) | The browser only | The browser | `localStorage` key `ubp-pl-view` (a choice only, no project or plan data) | Until browser data is cleared | **No: not cleared on sign-out** (minor, no personal data) | n/a | none |
| Invoice list view choices | `unpaid` / `by project` / full ledger open | C1 | Reopens the Invoices list (Unpaid Bills layout, 2026-12-09) the way you left it: Unpaid / Paid / All, By Subcontractor / By Project, and whether the full ledger is open | The browser only | The browser | `sessionStorage` keys `ub-invlist-all`, `ub-invlist-project`, `ub-inv-ledger` (choices only, no invoice data) | Until the browser tab is closed | Yes (gone when the tab closes) | n/a | none |
| Daily Log: open in All Jobs / which day | `"all"`; a date (`YYYY-MM-DD`) | C1 | An old `/daily-logs` link opens the Daily Log tab's All Jobs view, and an All Jobs row opens that job on that day (one menu, owner 2026-12-11, `src/hub/dailylog.ts`, `src/app/hub/route.ts`); no log content | The browser only | The browser | `sessionStorage` keys `ub-dl-mode`, `ub-dl-date` (read once, then removed) | Until read, or the browser tab is closed | Yes (gone when the tab closes) | n/a | none |

## 2. Companies, membership and invitations

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Company name | Example Builders LLC | C1 | Tenant identity | Company members; guests on its projects | Created by the creator through the `create_company` RPC; renamed by Owner or Admin | `companies.name` | While the company exists | No | Yes | Supabase |
| Company creator | (user uuid) | C2 (link to a person) | Record of who created it | Same as company name | Server default `auth.uid()` | `companies.created_by` | While the company exists | **Blocks user deletion** (foreign key with no `on delete` rule) | Yes | Supabase |
| Membership and role | Pat: Field | C1 | Access control | Staff of that company | Joined **only** through an accepted invitation (0002). Owner and Admin change roles (`keep_an_owner` stops removing the last owner; only an owner can make an owner) | `company_members` | While a member | Yes (cascade) | Yes | Supabase |
| Job title | Superintendent | C2 | Display | Staff of that company | Owner, Admin; max 80 characters | `company_members.title` (not used in the UI yet) | While a member | Yes | Yes | Supabase |
| Project assignment (Field staff) | Pat → 123 Main St | C1 | Field staff see only assigned projects | Company staff | Managers | `project_assignments` | While assigned | Yes (cascade) | Yes | Supabase |
| Guest access: role and sub company | Client; Sub = "Acme Masonry" | C2 | Scopes what an outsider sees | Project staff, and the guest themselves | Added **only** through an accepted invitation (0002); managers remove | `project_guests` | While invited | Yes (cascade). **`invited_by` blocks deletion** of the person who invited them | Yes | Supabase |
| Invitation: invitee email | sub@acme.com | C2 | Sending and matching the invite | Managers of that company | Created through the `create_invitation` RPC only (Admin for staff, managers for guests); valid email, max 254 characters | `invitations.email` | Delete 30 days after accepted or expired (decision 5; **cleanup job not built yet**) | **`accepted_by` and `invited_by` block deletion** | Yes | Supabase |
| Invitation: invitee name (**0040, owner OK 2026-12-09**) | Pat Rivera | C2 | Shown on the pending invite; becomes the person's name when they accept, if they didn't type one | Managers of that company (same as the invite email) | `create_invitation` only (admin for staff, managers for guests; optional `p_name`); 1–120 characters, no `<`, `>` or control characters, no bank/tax numbers (`private.person_name_ok`) | `invitations.full_name` | Same as the invitation (delete 30 days after accepted/expired; job not built yet) | Same as invitation | Yes | Supabase |
| Profile name filled from an invite or portal contact (**0040, owner OK 2026-12-09**) | Pat Rivera | C2 | So Messages shows the name the office entered | As `profiles.full_name` today (`shares_context`) | `accept_invitation` (first accept only) / `portal_accept` (contact name, only when the portal link is first accepted), and **only** when the name is empty or equals the start of the email; never overwrites a typed name; afterwards the person (Me → name). No backfill of people already in (not approved) | `profiles.full_name` (existing column) | While the account exists | Yes | No | Supabase |
| Invitation token | (48 hex chars) | C2 (grants access) | One-time join link | Only its SHA-256 hash is stored; the raw link is shown once to the inviter | RPC | `invitations.token_hash` | Same as invitation | Same as invitation | Yes | Sent by the inviter through their own text or email |

## 3. Projects and work items

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Project name and address (street address only, at most 120 characters — §8aj) | 123 Main St, Telluride CO | C2 (job-site address) | Identifies the job | Company managers; assigned Field staff; guests on that project | Managers create and edit; Owner and Admin delete | `projects.name`, `.address` | 7 years after close (decision 3, provisional) | No | Yes | Supabase |
| Client name | J. Smith | C2 | Display | Same as project | Managers | `projects.client_name` | Same as project | No | Yes | Supabase |
| Project dates and status | active, 2026-05-01 → 2026-12-15 | C1 | Planning | Same as project | Managers | `projects` | Same as project | No | Yes | Supabase |
| Item content: title, location, notes, checklist, status, priority, dates, type | "Kitchen: replace outlet cover" | C1 (can contain C2 if typed in) | The core work record | Anyone who "sees item" (see Key) | Project staff create and edit (whitelisted columns only; notes ≤ 20,000 characters, location and sub name ≤ 120, checklist ≤ 200 steps of {text ≤ 500, done}, ≤ 50 assignees); managers delete. **Only managers can change who sees it** (`item_rules` trigger) | `items` | Same as project | No | Yes | Supabase |
| Item: who it's assigned to; who it's waiting on | (user uuids) | C2 | Assignment | Same as item content | Project staff | `items.assignee_ids`, `.ball_in_court` | Same as project | `assignee_ids` keeps stale ids (no foreign key). **`ball_in_court` blocks deletion** | Yes | Supabase |
| Item: sub company | Acme Masonry | C1 | Scopes Sub visibility | Same as item content | Project staff | `items.assigned_org` | Same as project | No | Yes | Supabase |
| Item: who can see it | internal / client / subs / everyone | C1 | Sharing control | Same as item content | Managers only | `items.visibility` | Same as project | No | Yes | Supabase |
| Item: creator | (user uuid) | C2 | Accountability | Same as item content | Set by the database to the signed-in user; not writable (0002) | `items.created_by` | Same as project | **Blocks user deletion** | Yes | Supabase |
| Item: source link | Old Notion page URL | C1 | Import trail | Same as item content | Import tools only (service role); not writable through the API (0002) | `items.source_url` | Same as project | No | Yes | none |
| Cost amount and cost code | 1,250.00 · 06-100 | C1-financial | Job costing | **Managers only.** Field staff, Clients and Subs can't read the table at all | Managers | `item_costs` (separate table) | 7 years (decision 3, provisional). Amount between −10,000,000 and 50,000,000 (sanity bound; credits allowed), cost code ≤ 40 characters; a cost can't be moved to another item | No | Yes | Supabase |
| Cost notes | (text) | C1-financial | Job costing | Managers only | Managers | `item_costs.notes` (not used in the UI yet) | Same as cost | No | Yes | Supabase |

## 4. Messages and files

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Comment text | "Tile arrives Tuesday" | C1 (can contain C2) | Conversation on an item | Anyone who sees the item, **if** shared. Staff-only comments go to project staff only | Anyone who sees the item, as themselves (author checked). Guests can only post shared comments | `comments.body` | Same as project | **`author_id` blocks user deletion** | Yes | Supabase |
| Comment visibility flag | shared = false | C1 | Staff-only vs shared | Same as comment | Author at creation | `comments.shared` | Same as comment | Same as comment | Yes | Supabase |
| Uploaded photo or file | IMG_2041.jpg | C2 (photos of homes and people; **photos are re-encoded on the device: GPS, camera and time-stamp data are stripped** (decision 6)) | Job documentation | Anyone who "sees item", based on the file's own sharing setting; read through signed links that expire after 1 hour | Project staff upload as internal, only into their own `<company>/<project>/` folder; JPEG/PNG/WebP/PDF only, ≤ 25 MB; files can't be renamed or overwritten; only managers share files outward | Supabase Storage, private bucket `project-files`, path `<company>/<project>/<file id>/<name>` | Same as project | **No** | **Storage files are NOT deleted.** The `files` rows cascade, so the files are orphaned | Supabase Storage |
| File metadata: name, type, size, uploader | IMG_2041.jpg, image/jpeg, 3.1 MB | C2 | File list | Same as file | Project staff; `uploaded_by` set by the database (0002); the record must point at its own folder | `files` | Same as project | **`uploaded_by` blocks user deletion** | Yes (rows) | Supabase |

## 5. Change history (audit log)

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Change records: who, what, when, and the **full row before and after** | Pat changed status todo → done | C1 + C2 + C1-financial | Accountability; dispute evidence | Company managers only | **Only database triggers.** Nobody can insert, edit or delete through the API, including admins | `activity_log` | Life of the company + 7-year hold (decision 4) | **No.** It keeps copies of the user's comments, names in membership rows and cost amounts. **Deleting a comment keeps its text here** | Yes | Supabase |

## 6. Data export

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Company export (everything above for one company, as JSON; file contents not included) | example-builders-export-2026-12-03.json | Up to C2 + C1-financial | Data portability; backup | Owner and Admin (`export_company` checks this) | n/a | Downloaded to the admin's device; not stored by us | n/a | n/a | n/a | none |

## 8. Project Hub (copy of the "Ultra Builders Projects" artifact) — `0003_project_hub.sql`

Owner decisions 2026-12-03: the artifact stays the master and is copied here nightly, unchanged; money is for owner/admin/office only; loan numbers and payment images are copied too (see C3 exception above).

| Data | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|
| Project records: name, address (street only), team, contacts, Project facts (`facts`, §8aj) | `hub_docs` (path `projects/<id>`) | C1 | All company staff (`factsMoney` and `notesArchive`: money people only, §8aj) | Nightly copy only | Mirrors the master: removed when the master removes them |
| Project budget/loan fields: budget categories, bank budget doc, lender, **loan number**, loan amount, draw notes | same records | C1-financial / **C3 (loan number)** | Owner, admin, office (field staff get the record with these fields removed) | Nightly copy only | Mirrors the master |
| Invoices (vendor, amounts, dates, payment method, check #, notes), estimates, draws, change orders | `hub_docs` | C1-financial | Owner, admin, office | Nightly copy only | Mirrors the master |
| "Needs your call" review items, run logs, A/P summary (`review`, `runs`, `ops`). Review items since 2026-12-09 also carry `summary`, `facts[]`, `assumptions[]`, `opinion[]`, `sources[]` — the same content as `detail`, split into lists (RULES §5); no new kind of data. Since 2026-12-10 `ops/state` also holds run markers (`lastInspectionWatchAt`, `inspectionWatchLock`, `eveningRunStartedAt`: timestamps only) and review items closed by a result carry `resolvedBy` (the run's name) — no personal data. **Since 2026-12-10 (Needs Your Call buttons, `0048_needs_your_call.sql`)** review items also carry: `status` done / snoozed (besides open, accepted, ignored, applied), `resolvedAt`, `resolvedBy` (the person's user id, or a run's name), **`resolvedByName` (staff name, C2)**, `resolution` (done / ignored / updated / answered), `snoozeUntil` / `snoozedAt` / `snoozedByName` (C2), `reopenedAt` / `reopenedByName` (C2), `ignoreReason` and `answers[]` (free text typed by staff; may name vendors, amounts, people — no C3 asked for), `links[]` (paths of the records an item is about), `resolvedRecord` (path of the record saved through Update…), `parent` (path of the closed item a follow-up narrows), `dismissKey` (the topic: kind \| vendor \| ref \| amount, or `sync\|<path>`), `ignoreRule` (the rule text that closed it) | `hub_docs` | C1-financial (can name vendors, amounts, people); names C2 | Owner, admin, office, field with the money switch (`hub_is_money`); never field without it, guests or portals | Staff with money access in the page (`/api/hub/write`, version-checked); the runs; the two-way sync with the Projects artifact (`scripts/hub-twoway.mjs`) merges the two copies of a review item instead of asking (the newest person's answer wins) | Kept with the project (closed items stay as history; the Resolved list shows the last 30 days). Removed only with the project or the company |
| "Ignore everything from …" rules for Needs Your Call (2026-12-10, `0048_needs_your_call.sql`) | `hub_docs` path `ops/needs-rules`: `rules[]` of {`match` (vendor/sender words), `label`, `by` (user id), `byName` (staff name, C2), `at`}, `updatedAt` | C1-financial (vendor names); C2 (`byName`) | Same as review items (money staff) | **Owner and admin only** (`private.hub_can_write`, 0048; office, field, guests refused — attack test `supabase/tests/needs.sql`) | Until a manager removes the rule; with the company |
| Calendar events, schedule phases, documents list, photo-folder records, punch items (titles, locations, assignee names, comments with names), closeout | `hub_docs` | C1 / C2 (names in comments and assignees) | All company staff | Nightly copy only | Mirrors the master |
| Event invites (2026-12-17, Calendar › Add / edit event › Invite people; `src/hub/invites.ts`, migration 0057): `projects/<id>/events/<id>.attendees[]` of {`kind` staff/sub, `ref` (user id or Subcontractors-page id), `name`} (C2, max 30). **No email or phone is stored on the event** | `hub_docs` | C2 | All company staff (same as the event) | All staff (owner 2026-12-17: everyone can invite) | With the event; removed with it |
| Event email queue `public.event_notices` (0057): company, event path, recipient kind + ref + name, notice kind (added / changed / removed / cancelled / day_before / morning / hour_before), send time, status, attempts, error text, sent time, and for cancellations a snapshot of title/date/time/location. **No email address is stored here**: the sender looks it up at send time (staff: `profiles.email` of a current member; subs: the first email on the Subcontractors page) | Postgres table, RLS on | C2 | Managers (select only); the sending function (service role) | Database trigger on event saves only; nobody through the API | Finished rows (sent / skipped / failed) deleted 90 days after creation, except the sent "added"/"changed" rows of an event still ahead (they decide "changed" vs "added" and cancel notes); queued reminders are never deleted by age (0058, Codex R6-06); a retry looks everything up again and no copy of the email, address or place is kept for it, and Resend's error text is saved with any address taken out (0058, Codex R7-04/05); on company delete (cascade) |
| "No event emails" flags: `company_members.no_event_emails` (staff), `subs/<id>.noEventEmails` (subs) | Postgres / `hub_docs` | C1 | Managers | Owner/admin (SQL for now; a switch in the UI is a later step) | With the member / sub record |
| Closeout binder (2026-12-17, Closeout tab › Closeout binder; no migration): `projects/<id>/binder/<row>` with `kind` (team / finish / product / warranty) and only that kind's fields — team: group, company, role, address, scope, `contacts` (names, titles, work phones and emails of the job's trades), warranty; finish: room, surface, item, brand, color, sheen, installer; product: group, item, location, model, description, supplier, serial; warranty: item, inBinder, notes — plus `files[]` ({id, `url` `/_blob/<id>`, name, contentType, size}: warranty PDFs and manuals uploaded as non-money files), `status` (confirmed / suggested / dismissed), `sourceKey`/`source` (the invoice a suggestion came from: id, number, vendor, date only; suggested text is built only from approved product words, brands, model numbers and sizes found on the invoice, never its own sentences or prices (Codex R7-01), and a "Not needed" row keeps only its kind and sourceKey). Print closeout builds the PDF in the browser; nothing is sent to an outside service | `hub_docs` | C1 / C2 (trade contact names, phones, emails) | Read: all company staff (field staff without the money switch see it read-only). Write: owner, admin, office and people with the money switch (private.hub_can_write). On no client or sub portal list | Nightly copy only | Mirrors the master |
| Attached files: invoices and estimates (PDF), plans/permits/reports, inspection proof (reports, and inspector/portal emails rendered to PDF: names, emails, phones; signatures and invoice pages left out), punch photos, Dropbox photo thumbnails (copied daily by `scripts/dropbox-photo-audit.mjs`, 1024 px previews without GPS/camera data), **payment-proof images** | Storage bucket `hub-files` (private), `<company>/<asset id>`; list in `hub_files` | C1 / C1-financial / **C3 (payment images)** | A file used by any non-money, non-project record: all staff. Everything else: owner, admin, office | Nightly copy only | Kept (files are not removed when the master drops them; to clean up later) |
| **Unpaid Bills list** (owner request 2026-12-09; no schema change): every row of the Unpaid Bills sheet (artifact VMeh5h9nuMeq6pdD48jhYB) — vendor, project, invoice #, invoiced/due dates, amount, billing status, short note and longer note, link to the bill/invoice (QuickBooks bill, Gmail message URL that carries the A/P mailbox address in `authuser=`, or a file published on the sheet), pay-online link, NEW flag, sheet order; plus the sheet's company name, snapshot/aging date, draw tags and project notes, "how to read it" text, totals. Not copied: the markup form, its answers and trigger id, PDF list | `hub_docs` path `ops/apbills` (one record), history in `hub_changes` | C1-financial (vendor names, amounts, pay links; C2: the mailbox address inside Gmail links). No C3 (no bank, tax or card numbers on the sheet) | Money people only (`ops` is a money collection: owner, admin, office, staff with the money switch) through `hub_read` and the page `/hub/bills`; never guests (Portals refuse `ops`), never the client side | `scripts/ap-import.mjs` with the sync key (`hub_sync_write`, source "sync"; validates statuses, amounts, dates, https-only links, refuses EAS Framing rows); website-only, the two-way sync with the Projects app does not copy it. Money people could also overwrite it through `/api/hub/write` (same as `ops/apsheet` today) | Replaced on each import (only when the sheet changed); history 1 year like other Hub records |
| Sync key fingerprint | `private.hub_sync_keys` (sha256 only) | Secret (hash) | Nobody (server only) | Owner/admin on the Team page | Until replaced |

- The key itself is shown once on the Team page and saved only as an environment network secret (header `x-hub-sync-token` for the Supabase host). It never appears in code, chat or logs.
- Guests (subs, clients, architects) never see the hub. Photos may show people on job sites (C2).
- The page code is the artifact's own page, copied into `src/hub/page.ts` by `scripts/hub-page.mjs`; before switch-over it is read-only; after switch-over saves go through `hub_write` (below).

### 8b. Editing on the website — `0004_hub_editing.sql`

Owner decisions 2026-12-03: the website becomes the main record at switch-over; staff edit there and everyone sees changes within ~10 s; Claude keeps the artifact matched with a two-way sync every 2 hours 7am–7pm plus before the evening update; nothing is overwritten (conflicts become "Needs your call" items); field staff edit punch, calendar, photos and documents but never money; change history kept 1 year.

| Data | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|
| Version number and "last changed by" (user id + name) on every Hub record | `hub_docs.version`, `updated_by`, `updated_by_name` | C2 (name) | Same as the record | Set by the database on every change | Same as the record |
| Change history: path, before and after copies of the record, who, when, from website or sync | `public.hub_changes` | Same as the record it copies (up to C1-financial / C3 loan number) | Nobody directly (RLS on, no policies, all revoked). Through `hub_changes_since` staff get the latest change per record they may see (money removed for field staff); the sync key gets all | Database only (`private.hub_apply`) | 1 year (purged by the sync) |
| Website editing switch (copy / live, date) | `private.hub_settings` | Internal | Nobody (server only) | Sync key (`hub_sync_go_live`) | Until company is deleted |
| Files staff upload from the site (photos, screenshots, PDFs, video, Office files, CSV/text, CAD drawings; 500 MB max; the type list in `private.hub_type_ok` / `src/lib/file-types.ts` since 0020) | Bucket `hub-files`, listed in `hub_files` with `created_by` | C1 / C2 (people in photos); money files if uploaded by office | Field uploads: all staff once attached to a non-money record. Office/owner uploads: office until attached to a non-money record | Staff upload only to a file id the database registered for them; unattached uploads can be removed by their uploader | Kept |
| Plan sets / drawings imported by Claude from Gmail attachments and Dropbox (2026-12-06 owner request), plus page extracts attached to punch items | Bucket `hub-files`, listed in `hub_files` (money = false); records in `projects/<id>/documents` and punch `attachments` | C1 (drawings; may show owner names/addresses already in the Hub) | All staff (plans are not money records) | Written by `scripts/hub-add-files.mjs` with the sync key: add-only, version-checked, reviewed manifest first | Kept |

- Who can change what (enforced in the database, tested in `supabase/tests/hub_edit.sql`): owner/admin/office any Hub record; field staff only `projects/<id>/punch|events|photos|documents/<id>`; guests and other companies nothing. Later additions: `phases` (0009), `rfis` (0017), `guestphotos` (0020) and `closeout` (0023, owner decision 2026-12-07: "field staff should be able to add closeout items, as well as punch list items, RFIs… they just can't do anything with invoices / money"; closeout items carry no money; tested in `supabase/tests/documents_money.sql`: field adds/edits/deletes closeout but still can't write invoices, estimates, draws, change orders, job cost or the budget; subs, clients and other companies can't write closeout). Field staff never write a change-order cost on a document (0023, §8g).
- Hub files (`/_blob/<id>`): after the database check, the browser gets a storage link valid 1 hour and may reuse that answer for 50 minutes (private browser cache only, never shared caches), so photos don't re-load on every screen. On a shared device, sign out and close the browser. Since 2026-12-09 (§8x) `/_blob/<id>?s=t` sends the photo's small preview instead, after the same check on the photo itself; signing out also clears this browser cache (`Clear-Site-Data`).
- Website saves are last-save-wins per record (most edits are merges that only touch the fields changed); every earlier version is kept in `hub_changes` for 1 year so nothing is lost. The Claude sync is stricter: it writes only if the record is still at the version it read, otherwise it files a "Needs your call" item.

### 8c. Automatic access by Google Workspace domain — `0005_domain_join.sql`

Owner decision 2026-12-03: anyone signing in with an @ultrabuildersllc.com Google account gets into the company and the Project Hub without an invite.

| Data | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|
| Company's domain + starting role (Field/Office) | `private.company_domains` | Internal | Owner/admin via `get_company_domain` | Owner via `set_company_domain`, only for the domain of their own Google Workspace sign-in | Until turned off / company deleted |
| People removed from (or who left) the company, so they don't rejoin automatically | `private.company_domain_blocks` (company, user, date) | C2 (who left) | Nobody (server only) | Database triggers on member removal/add | Until re-added or account deleted |

- Reads Supabase's own `auth.identities` row for the person's Google sign-in (email, verified flag, Workspace `hd`). Nothing new is collected. Email + password accounts never qualify.
- Tested in `supabase/tests/domain.sql` (password account, personal Google, unverified email, other company claiming our domain, removed person: all blocked).

### 8d. Time tracking — `0006_timesheets.sql`

Owner decisions 2026-12-03: build it in the Hub; location **only at clock-in and clock-out** (no background tracking); Owner + Office review and approve each week.

| Data | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|
| Time entry: person, Hub project, clock-in/out time (server clock, not the phone's), break minutes, "what I did" notes (required, 10+ characters) | `time_entries` | C2 (hours worked by a named person) | The person (own entries); owner, admin, office. Not coworkers, not clients/subs | Only through `time_clock_in` / `time_clock_out` (the person) and `time_add` / `time_correct` / `time_delete` (managers, reason required). No direct table writes | 3 years (Colorado wage-record rule). **No automatic delete** |
| Location at clock-in and clock-out: latitude, longitude, accuracy, distance from the job pin, flag (ok / off site / no location / no pin / manual) | `time_entries.in_*`, `out_*` | **C2 (precise location)** | Same as the entry | Captured once at the tap, after the person accepts the location notice. Never tracked in between | **Location erased after 1 year**; the hours stay |
| Location notice acceptance (what notice, when) | `time_consents` | C2 | The person; managers | The person, via `time_agree` | Life of employment record (3 years) |
| Job-site pin per Hub project (lat/lng, radius, who set it) | `job_sites` | C2 (job-site location) | Company staff | Managers, by "use my location" standing on site or typed coordinates | Until changed / company deleted |
| Change history of every add, correction, delete, approve and un-approve: who, when, before/after, reason | `time_entry_changes` | C2 | The person (own entries); managers | Database only | Same as the entry (3 years) |
| Approval (who, when) | `time_entries.approved_at/by` | C1 | Same as the entry | Owner/admin/office via `time_approve`; approved entries are locked until un-approved with a reason | Same as the entry |

- No new third party: location comes from the phone's browser (Geolocation API) and is sent only to our database. No map service, no geocoder.
- Exports (client hours report, QuickBooks time CSV) are downloaded by managers to their device; not stored by us.
- Tested in `supabase/tests/time.sql` (no clock-in before notice, server time, one open shift, notes required, workers can't edit/approve/add their own hours, coworkers and other companies see nothing, approval locks, reason required, off-site flag, 1-year location erase). Mutation-checked.

### 8f. Time clock v2 — `0008_time_clock_v2.sql`

Owner request 2026-12-04 ("ship"): several jobs a day with what was done at each, lunch, Spanish, foremen clocking their crew, auto-close of forgotten shifts. Same location rule as 8d: only at taps.

| Data | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|
| Work done per job entry (from a fixed list: framing, concrete, drywall, paint, plumbing, electrical, carpentry, demo, material, cleanup, other) | `time_entries.work` | C2 | Same as the entry (8d) | The person via `time_switch` / `time_out` / `time_set_work` / `time_add_stop`; foreman crew out; managers via correction | Same as the entry (3 years) |
| Lunch start/end taps, lunch answer (30/45/60/none) and no-lunch reason (busy / ate while working / other) | `time_entries.lunch_start`, `lunch_end`, `lunch_answer`, `no_lunch_reason` | C2 (break record) | Same as the entry | The person via `time_lunch` / `time_out` / `time_report_out`; foreman via `time_crew_out` | Same as the entry |
| Auto-close status of a forgotten shift (auto-closed at 6 pm Denver or 12 h; counts 0 h until the worker reports a leave time or the office fixes it) | `time_entries.out_status`, `out_flag='auto'` | C2 | Same as the entry | Database (`time_sweep`, every 15 min by pg_cron and on page load); worker via `time_report_out` | Same as the entry |
| Who clocked someone in/out (foreman) and the source (`foreman` / `worker`). The foreman's phone location is stored for crew taps | `time_entries.clocked_by`, `source`, `in_*`/`out_*` | C2 (precise location of the foreman) | Same as the entry | Foreman via `time_crew_in` / `time_crew_out`, for anyone on the team of the same company (field, office/PM, admin, owner — 0056, owner 2026-12-15; before: field staff and foremen only). Never another company's people or guests | Hours 3 years; **location erased after 1 year** (same rule as 8d) |
| Worker's dispute note about time someone else entered (≤500 characters) | `time_entries.dispute` | C2 | Same as the entry | The person via `time_dispute` | Same as the entry |
| Office "checked" mark (who, when) | `time_entries.checked_at/by` | C1 | Same as the entry | Managers via `time_accept` / `time_correct` | Same as the entry |
| Foreman flag | `company_members.foreman` | C1 | Company staff (via `time_crew` board: names and current job only — no history, pay or locations). Since 0056 the board lists every member of the company (office/PM and owner too), still only to foremen and managers | Owner/admin/office via `time_set_foreman`; any member can be ticked (Review page lists everyone with their role) | Membership lifetime |
| Language choice (en / es); the Spanish notice text is stored on consent | `profiles.lang`, `time_consents` | C1 | The person; managers | The person via `set_my_lang` (first-visit "Choose your language" screen; empty = not chosen yet, shown that screen) / `time_agree` | Profile lifetime |

- No new third party. pg_cron runs inside Supabase (job `time-auto-close`). Push reminders: see 8h.
- Tested in `supabase/tests/time2.sql` (lunch rule, switch/add stop, lunch question, auto-close + report, foreman limits incl. other company (0056: a foreman now clocks office/PM staff in and out; the board lists all 5 members), dispute, accept, anon blocked). Mutation-checked (crew limit, 30-min lunch rule).

### 8e. Job Cost tab — `0007_jobcost.sql`

Owner decision 2026-12-04: every project gets a Job Cost tab that tracks what the 225 N Willow sub audit tracked (subs paid vs. contract, overpayments, open bills, change orders, lien waivers), starting with 225.

| Data | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|
| Project job-cost audit: sub/vendor names, contract and paid amounts, overpayments, open bills, change-order amounts and status, lien-waiver status, audit notes and source documents named | `hub_docs` (path `projects/<id>/jobcost/<doc>`) | C1-financial | Owner, admin, office (marked money; tab hidden from field staff) | Nightly copy of the master only (Claude writes the master record on the owner's request) | Mirrors the master |

- No new personal data, table or third party: the same kind of vendor/amount data already in invoices and change orders.
- Tested in `supabase/tests/hub.sql` (office reads it; field staff get nothing). Failing-then-passing checked.

### 8g. Money switch and staff Schedule editing — `0009_money_switch.sql`

Owner decisions 2026-12-06: employees get access to everything except money; selected people get a "Can handle money" switch; all staff can edit the Schedule.

| Data | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|
| "Can handle money" switch (yes/no) per team member. With it, a field team member reads and changes the Hub's money records and files (bills/invoices, estimates, draws, change orders, budget, job cost) like the office. It does not open other people's timesheets or team settings | `company_members.money` | C1 | Company staff (the team list); the person via `my_money` | Owner/admin/office via `member_set_money` only (no direct update grant) | Membership lifetime |
| Schedule phases written by field staff | `hub_docs` (path `projects/<id>/phases/<doc>`), history in `hub_changes` | C1 | Company staff (not money) | All staff via `hub_write` (was managers only) | Same as other Hub records (history 1 year) |
| Change-order cost on a Plans & Documents record (`coAmount`, e.g. CO # 3 +$1,250) — **money** (0023, 2026-12-07). The document itself (title, CO #, type, status, file) stays visible to all staff. **Owner decision 2026-12-07: field staff may open the CO document's file (PDF) even though it may show the price** | `hub_docs` (path `projects/<id>/documents/<doc>`, field `coAmount`), history in `hub_changes` | C1-financial | Money people only. The database cuts `coAmount` out for everyone else on every read path (`hub_read`, `hub_changes_since`, assistant `assistant_get`/`assistant_search`/`assistant_history`; rule `private.hub_view`); direct selects stay closed; guest shares never carry it (0019/0020) | Money people via `hub_write`. Without the switch: a real amount is refused (page rolls back), a blank/0 is ignored, a full save keeps the stored cost, deleting a document that carries a cost is refused; assistant suggestions that set a cost are marked money | Same as other Hub records (history 1 year) |

- No new personal data, table or third party.
- Also fixes the time-clock auto-close: a shift started after 6 pm Denver was closed at once with a stop time 12 hours later.
- Change-order costs on documents (0023): tested in `supabase/tests/documents_money.sql` (field without the switch: document visible but no `coAmount` through Hub read, live feed, history, assistant get/search, direct selects or a guest share; setting / changing / deleting a cost refused; notes edits and the page's full save keep the cost; owner approving a field assistant suggestion keeps it; money switch, office and owner see and change it). Failing-then-passing checked. The Hub page also hides the "Pending / Approved change orders" totals and the cost input for field staff without the switch.
- Tested in `supabase/tests/money.sql` (switch off: no bills read or changed; field adds/changes phases but not the project record; nobody turns on their own switch, directly or by function; another company's owner can't; switch on: reads and changes bills; switch does not manage switches or reach another company; switch off again: blocked). Failing-then-passing checked.

### 8h. Clock-out push reminders — `0010_push_reminders.sql`

Owner OK 2026-12-06 ("yes build it, opt-in at 5:30"); plan in `docs/adr/plan-clock-out-reminders.md`. Each person turns reminders on per device. Nothing is on by default.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Push subscription: push-service address (endpoint URL), the browser's public encryption key (p256dh) and auth secret | `https://web.push.apple.com/…`; 87 + 22 characters | `push_subscriptions.endpoint`, `.p256dh`, `.auth` | C2 (device identifier; lets us send to that browser) | **Nobody through the app, not even the person**: there is no read grant on these columns. Only the sender (Edge Function, service role) | The person, via `push_subscribe` only. The endpoint must be a real push service (Google FCM, Mozilla, Apple, Microsoft WNS); anything else is refused | Until the person turns it off, signs out (sign-out removes **all** their devices), the push service says it's gone (404/410), 60 days without opening the Time page, or they leave every company. Max 10 devices per person |
| Device label, added / last used | "iPhone Safari", 2026-12-06 | `push_subscriptions.device`, `.created_at`, `.last_used_at` | C1 | The person only (RLS: own rows; managers and other companies get nothing) | Same as above | Same as above |
| When the reminder was sent | 2026-12-06 17:30 | `time_entries.reminded_at` | C1 | Same as the time entry | The sender only (`push_claim_due`; no direct write grant) | Same as the time entry |
| VAPID key pair (signs our pushes) | (secret) | Supabase Edge Function secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`; made in the owner's browser on `/settings/push-keys` (never sent or saved by the app) | Secret | The function only. The public half is served to the Time page | The owner, in the Supabase dashboard | Until replaced |

- **No message content is stored.** The text ("Still clocked in at <job>. Tap to clock out." / Spanish) is built at send time and sent end-to-end encrypted (RFC 8291); the push service can't read it.
- **New third parties:** the browser's push service (see §7). The sender logs counts only (due, sent, failed, gone): no names, jobs or endpoints.
- **Sent:** one reminder per person per day, at or after 5:30 pm Denver and before the 6:00 pm auto-close, only while clocked in. pg_cron job `clock-out-reminders` asks the sender every 5 minutes from 5 to 7 pm Denver; the sender is safe to call repeatedly.
- **Tested** in `supabase/tests/push.sql`: signed out, coworker, office, owner and another company can't read or remove a person's devices; nobody (the person included) reads the endpoint or secret; no direct insert/update/delete; no non-push or look-alike addresses; only the service role runs the sender; rehearsal at 5:29 / 5:31 / 5:36 / after switching jobs / after clock-out / 6:01 pm; retention (60 days, left the company, sign-out). 18 attack cases checked failing-then-passing. The push encryption and signature are checked against two independent libraries (`supabase/functions/clock-out-reminders/crypto.test.mjs`).

### 8i. Assistant (chat + suggestions the owner approves) — `0011_assistant.sql`

Owner OK 2026-12-06 ("you're okay to build it … I'll approve the suggestions"); plan in `docs/adr/plan-assistant-phase1.md` §2a. **Not turned on for the crew yet**: tested with the 50 fake users first.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Assistant settings: model, monthly spending cap, chat retention days, company instructions | `claude-opus-5-5`, $50, 90 days, "EAS Framing is our crew" | `assistant_settings` | C1 | Company staff | Owner/admin via `assistant_set` only | Company lifetime |
| Chats: title (first words of the question), dates | "Is Stone Ridge #7 billed?" | `assistant_chats` | C2 (can mention people, money) | **The person only** (RLS: own chats; the owner does not read others' chats) | The person via `assistant_chat_new` / the function | Deleted after `chat_days` (default 90) without activity, or when the person deletes it |
| Chat messages: question, answer text, sources (Hub paths) | "Stone Ridge #7 is in Draw 25 …" | `assistant_messages` | C2 | The person only (through their own chat) | The function, as the person (`assistant_chat_add`) | With the chat |
| Suggestions: Hub path, change, why, source, status, who decided, when, note | `projects/306/invoices/…` → billStatus "open" | `assistant_proposals` | C1/C2 (money ones need the money switch) | **0028: the person who asked only** (money ones only with the money switch). ~~Owner/admin read all~~ (changed in 0028, see below) | Created by the assistant as the person (`assistant_propose`, max 100 waiting each). **0028:** approved (optionally with edited values), rejected or undone **by that same person, in the chat**, with their own Hub rights (`assistant_decide`, `assistant_undo`). Approved ones are written through the normal Hub write, with history "<name> (approved assistant suggestion)" / "<name> (undid assistant change)", source `assistant` | Waiting ones until decided; decided ones 1 year (erased when anyone in the company starts a chat) |
| **0028:** which Hub history entry an approval made, whether the person edited the values, when it was undone | 4182, true, 2026-12-09 10:14 | `assistant_proposals.applied_seq`, `.edited`, `.undone_at` | C1 | Same as the suggestion | `assistant_decide` / `assistant_undo` only | Same as the suggestion |
| Usage: model, tokens in/out, cost | 12,400 / 900 tokens, $0.07 | `assistant_usage` | C1 | Owner/admin | The function (`assistant_usage_add`) | 2 years (same clean-up) |

- **No C3 goes to the AI:** routing/account/card/SSN/tax-ID numbers are masked in every tool result and file text before the model sees them (`supabase/functions/assistant/mask.ts`, checked in `agent.test.mjs`).
- **Speed update (2026-12-14, owner OK; not deployed yet):** nothing new is stored by us. Prompt caching now also covers the tool list and the conversation within a chat: Anthropic keeps the cached (already masked) prompt for about 5 minutes to reuse it on the next round, as it already did for the system prompt. The fast lookups (`assistant/lookups.ts`) read through `hub_read` / `hub_read_many` as the person (no new function or permission), refuse money questions without the money switch before reading, and return only listed fields. The stream's `done` event carries counts only (rounds, tokens, cost).
- **The assistant only sees what the person may see**: every database call uses the person's own login (RLS). It cannot write: changes come back as cards in the chat that the person approves, edits, rejects or undoes (0028). It can draft new punch items, calendar events, schedule phases, RFIs and closeout items (only the fields the Hub form has) and put a file the person can open onto a record (`add_record`, `attach_file`); both are suggestions like any other.
- **CHANGED RULE in 0028 (owner request 2026-12-09, "specific to each personal account — I don't want to see changes someone else made with the assistant"):** until 0028, owner/admin read every suggestion in the company and were the only ones who approved. Now each person sees and decides **only their own**; nobody (owner included) sees another person's chats or suggestions. A person can only approve what they could change by hand on the Hub (`hub_can_write` + money switch); anything else stays waiting with "You don't have permission to make this change yourself". The Hub history still shows every change, with the person's name, to anyone who can see the record. Owner to confirm (see Needs input).
- **Assistant page** (`/assistant`, replaces `/inbox`): past chats, the chat full size, and "What the assistant changed" (the person's own suggestions by day and project). Reads through the person's login only.
- **Logs:** counts only (tokens, number of sources and suggestions), never questions, answers or names.
- **New third party:** the AI provider (Anthropic API, §7). Web search/fetch are run by the provider on public pages the model chooses.
- **Tested** in `supabase/tests/assistant.sql` (signed out, coworker, other company, field without money, money suggestions, deciding without admin, settings without admin, retention), failing-then-passing checked; plus `supabase/tests/security.sql`. **0028:** owner, office, coworker, other company and signed-out can't read, approve, reject, edit or undo someone else's suggestion; edits can't add fields or edit a delete; undo refused after a newer edit; money switch off hides money suggestions and blocks undo. Browser + API: `scripts/rehearsal/assistant-page.cjs`.

### 8s. Morning clock-in reminder — `0028_assistant_page_clock_in.sql`

Owner request 2026-12-09 ("remind these guys to clock in at 8 o'clock with a push notification"). Uses the 8h opt-in (the person's own phone switch) and the same sender. **Needs the owner's OK on 0028** and the schedule in `docs/runbooks/clock-in-reminder.md`.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Company setting: on/off, time, work days, who changed it, when | on, 08:00, Mon–Fri | `time_reminder_settings` | C1 | Company staff | Owner/admin/office via `time_reminders_set` only | Company lifetime |
| Who was reminded which day (so nobody gets two) | (user id, 2026-12-09, 8:00 am) | `time_clock_in_reminders` | C1 | **Nobody through the app** (no grants; policy using false) | The sender only (`push_claim_clock_in`, service role) | **30 days** (the sender deletes older rows each run) |

- **Who gets it:** reminders on for that device (8h), agreed to the time-clock notice, at least one clock-in in that company in the last 14 days, no clock-in today and no open shift in any company. Work days and time from the company setting (Denver). One per person per day, Spanish unless the person chose English.
- **No new third party, no message content stored** (same as 8h). Sender logs counts only (`kind`, due, sent, failed, gone).
- **Days off are not tracked**; someone off on a work day still gets it (proposal in the hand-off).
- **Tested** in `supabase/tests/clock_in.sql`: 7:59 / 8:00 / 8:05 / 9:29 / 9:31, after a clock-in, open shift, weekend, Saturday crew with its own time, office changes the setting, owner switches it off, 30-day clean-up; anon, worker, other company, bad time or day refused.

### 8j. Saved views (personal and company) — `0012_saved_views.sql`

Owner OK 2026-12-06 ("whatever is best", on the rows described: view settings only, no personal or money data). Plan: `docs/adr/plan-views-and-motion.md` steps 3–4.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Personal views: which fields show and in what order, filters, sort, grouping, per list | "Kitchen walk": hide Sub, status is not Done, group by Status | `user_preferences.prefs.views` (existing table) | C1 (a filter value can name a person or place, e.g. "assigned includes Ricky") | The person only | The person (`saveViews`, max 32 KB a page, 40 pages, 64 KB all prefs) | Until the person changes it, or the account is deleted |
| Company views: page, name, the same settings, who made/last changed it, when | "Walkthrough" on project items | `saved_views` | C1 (same note on filter values) | Company staff (owner, admin, office, field). **Not** project guests (clients, architects, subs) | Owner/admin/office via `saved_view_save` / `saved_view_delete` only (name 1–40 chars, settings ≤ 16 KB, 30 views a page) | Until deleted; with the company |

- **A view never widens access:** it only hides, orders, filters and groups rows the person's own RLS already returns. Showing a view to a client or sub (step 5) needs its own table and database-enforced field filtering, not this one.
- **Tested** in `supabase/tests/saved_views.sql` (signed out, field crew, project guest, other company, office create/change/delete, name/page/size/count limits), failing-then-passing checked.

### 8k. Schedule notes from clients and subs — `0013_guest_notes.sql`

Owner OK 2026-12-06: "clients … and subs should be able to add to the schedule … if our client's coming into town … or if there's specific things they need us to know"; then "yes" to keeping them separate from our schedule and **visible to our staff only**.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Note: kind (in town / on site / something to know), title, details, start and end dates, who wrote it (person, guest role, sub company), status (new / seen / added to schedule / dismissed), who handled it and when | "In town Dec 18–20", "Electric on site Tue" | `guest_notes` | **C2** (a client's travel dates show when the house is empty) | The person who wrote it; **our staff on that project** (owner/admin/office, field crew assigned to it). **Never other guests** (not the client, other subs or the architect) | Clients and subs on that project add, change and delete **their own** notes (`guest_note_save` / `guest_note_delete`; 100 open each per project; title ≤ 120, details ≤ 1,000 chars, dates ≤ 1 year apart). A change sends the note back to "new". Staff on the project mark the status (`guest_note_mark`); they can't edit a guest's words | Deleted 1 year after its date (undated: after it was written), checked whenever a note is added; deleted with the project, the company, or the writer's account |

- Architects can't add notes (owner said clients and subs). Easy to add later.
- **Tested** in `supabase/tests/guest_notes.sql` (signed out, other company, unassigned field crew, architect, client of another project, a sub reading the client's dates, a sub posing as the client, limits, retention), failing-then-passing checked.

### 8l. Views shared with clients and subs — `0014_view_shares.sql`

Owner OK 2026-12-06: "yes to all four, include description for clients" (plan: `docs/adr/plan-client-views.md`).

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Published view: project, page (items / change orders), name, audience (all clients + architect, all subs, or chosen people on the project), fields shown, filters, display settings (order, sort, grouping), who published, when | "Kitchen only — status, location, due" for the clients of 225 N Willow | `view_shares` | **C1** (a filter value can name a place) | Our staff on the project (owner/admin/office, assigned field crew). Guests **only the views published to them**, through `guest_views()`; never another audience's views | Owner/admin/office (`view_share_save` / `view_share_delete`), max 20 per project page; fields limited to status, location, due, description, priority, checklist, last changed | Until unpublished; with the project or company |
| No new personal data. Guests now receive **less**: items only through `guest_items()`, which returns id, title, type and only the fields allowed (published view, or the default above). Never: assigned crew, ball in court, creator, source link, position, sub company, sharing setting, checklist authors | — | `items` via `guest_items()` | — | — | — | — |

- Guests can no longer select from `items` directly (policy "project staff see items"). The files rule now looks up an item's sub company through `private.item_org()` so subs keep their own files.
- Staff preview: `view_share_preview()` (owner/admin/office) returns exactly what a guest audience, or one guest, would get.
- **Tested** in `supabase/tests/view_shares.sql` (signed out, other company, field crew assigned / not assigned, client, architect, two subs, forbidden fields and filters, another audience's view, a removed guest, limits), failing-then-passing checked; `walls.sql` updated to the new rule.

### 8m. Type of construction on Hub projects (owner request 2026-12-06) — no schema change
- **New field:** `type` on a Hub project record (`hub_docs.data` for `projects/<id>`), e.g. "Bathroom remodel",
  "Commercial new build". Picked from a fixed list in **Add a Project** and **Project Settings**. Class **C1**
  (business information, not personal). Same readers, writers, retention and deletion as the rest of the project
  record (§8). Copied to the Projects artifact by the two-way sync like every other project field. No new third party.
- The Add a Project box "Project name" is now "Project address / lot" (the address is the project's name, as today);
  it also fills the project's address.

### 8n. Hub as the main place: logo, backgrounds, one project list, RFIs, share builder, messages (planned)

Owner OK 2026-12-07 on these rows (plan: `docs/adr/plan-hub-main.md`). Each is built in its own step, with RLS,
policies and attack tests in the same migration where a table is involved; this section is updated as each ships.

| Field | Class | Who reads / writes | Stored in | Retention / deletion |
|---|---|---|---|---|
| Hub link on website project (`projects.hub_ref`) — **Built (0016)** | C1 | Company staff read it with the project. Set only by database functions: `project_for_hub` (staff open a Hub project's website side; owner/admin/office create it on first use, name/address copied from the Hub) and `link_hub_project` / `unlink_hub_project` (owner/admin, Projects → Match). No column grant, one website project per Hub project, same company only. Attack tests `supabase/tests/hub_link.sql`; rehearsal `projects-hub` | `projects` | With the project; unmatching never deletes anything |
| Share builder settings (who, sections, items, fields) — **Built part 1 (0018)**: punch list, schedule (phases) and RFIs. Owner/admin/office set them (`hub_share_save`, max 30 per project; chosen items or conditions, not both); guests read only the shared rows and fields through `guest_hub` (titles always, crew names and money never; RFIs only once sent, plus their own questions). Clients and subs with a published RFI share can ask a question (`guest_rfi_submit`, 20 a day, stored with their name). Photos/documents come in part 2. Attack tests `supabase/tests/hub_shares.sql`; rehearsal `share` | C1, names C2 | Staff of the project / owner, admin, office | `view_shares` (extended: pages `hub-punch`/`hub-phases`/`hub-rfis`, `pick` column) | Until unpublished; with the project |
| RFI records (question, answer, references, dates, impacts, asked by, sent to) — **Built for staff (0017)**: every staff member reads and writes them (`hub_can_write` adds `rfis`); not money (cost/schedule impact is Yes / No / Not yet known only, amounts go on change orders); attack tests `supabase/tests/rfis.sql`, rehearsal `rfis`. Client/sub submissions come with the share builder | C1, names C2 | Project staff; shared clients/subs per share (step 4) | `hub_docs` `projects/<id>/rfis/*` | With the project; copied to the Projects artifact by the two-way sync |
| Share builder part 2 — **Built (0019), owner OK 2026-12-07** (Dropbox links never; contracts and Loan / Legal only when hand-picked). Attack tests `supabase/tests/hub_shares_files.sql`; rehearsal `share-files`: shared Site Photos days (date, building, thumbnails on our site; never Dropbox links), shared Plans & Documents (chosen details and files; change orders never), photos on shared punch items | C1, photos C2 | Owner/admin/office choose; guests of the project see only what a published share gives, files through `guest_hub_file` + the `hub-files` read rule (1-hour links) | `view_shares` (pages `hub-photos`, `hub-documents`), `hub_docs`, bucket `hub-files` (no copies) | Until unpublished; with the project |
| Every jobsite photo copied from Dropbox (proposed 2026-12-07, waiting for owner OK of the plan; plan `docs/adr/plan-photos-copy.md`): viewing copy ≈2,400 px + 640 px preview per photo, **GPS, camera and time-stamp data stripped by re-encoding**; photos only (videos stay in Dropbox); Dropbox path kept privately to avoid copying twice | C2 (photos of homes and people) | All company staff (not money); clients/subs only through a published Site Photos share (0019). Written only by the copy job (read-only Dropbox key + Hub sync key, add-only) | Bucket `hub-files`, listed in `hub_files`; records `projects/<id>/photos/<day>` | Kept while the project exists; originals remain in Dropbox. A photo removed in Dropbox raises a review item (never auto-deleted) |
| Files uploaded on the site by staff, subs and clients (built 2026-12-07 in `0020_site_uploads.sql`, not deployed; owner decisions in `docs/adr/plan-photos-copy.md`): attachments on every section (punch, RFIs, schedule, events, change orders, draws, invoices, estimates, documents, closeout, Photos tab) and guests' "Send files to the office"; photos, PDFs, videos, Office, CSV/text, CAD; up to 500 MB; uploader name/role and optional note (≤500 chars) kept in `projects/<id>/guestphotos/g_<id>` | C2 (photos of homes and people; GPS/camera data stripped on the device for photos); documents may contain C2 business data. No C3 expected; office removes any that arrive | Staff: all staff of the company (money files only with the money switch). Guest uploads: the uploader and our staff; other guests only once the office adds it to a shared item. Guests upload only to shared punch/RFI items, a shared Site Photos section, or the office; type, 500 MB, 60/day and 20-waiting limits; enforced in the database with attack tests (`supabase/tests/site_uploads.sql`) | Bucket `hub-files` (500 MB limit, type allowlist), `hub_files`, records in `hub_docs` (`guestphotos` inbox, website only, not synced to the Projects app; office adds a file to an item's `attachments` or to a `photos/web_<YYYYMMDD>` day); **photos copied nightly into the job's Dropbox day folder (add only, never overwrite or delete)** — step 2 | Kept while the project exists; photos also kept in Dropbox |
| Messages (text, author, audience, time) — **Built as 8w (0029)** | C2 (personal communications) | See 8w | See 8w | See 8w |
| Notification settings and inbox entries — **Built as 8w (0029)**: push notices in `message_notifications` (30 days), preview switch in `user_preferences`; no separate inbox table | C2 | The person only | See 8w | See 8w |
| Company logo file | C1 | Everyone who can see the company (incl. its guests) / owner, admin | Storage bucket `branding` | Until replaced (the old file is removed when a new one is saved). **Built 0015.** Like `project-files`, files are not yet removed automatically when a company is deleted (same open item) |
| Company background choice / uploaded background file | C1 | Company members and guests / owner, admin | `companies.branding` jsonb + bucket `branding` | Same. **Built 0015** |
| Personal background choice | C1 | The person | `user_preferences` (`prefs.background`) | Same as preferences. **Built** |

**Built 2026-12-07 (`0015_branding.sql`, `lib/branding.ts`, `components/LookSettings.tsx`, `app/api/branding`):**
- `companies.branding` jsonb `{logo, bg, bgFile, chosen}`; a trigger refuses unknown keys, files outside the company's own folder, SVG or other types, and unknown backgrounds. Only owners and admins can change it (existing company update policy, column grant).
- Private bucket `branding`, path `<company>/logo-<random>.webp|png` or `<company>/bg-<random>.jpg`, PNG/JPEG/WebP only, ≤ 5 MB, no overwrite or rename, folders can't be listed by others. Read: the company's staff and its clients/subs; add/remove: owner and admin. Served through `/api/branding/…` with the viewer's own login (404 for anyone else).
- Pictures are re-saved in the browser before upload (logo: fitted into 512 px square; background: ≤ 2560 px JPEG), which drops hidden photo data such as GPS. Originals: logo ≤ 2 MB, background ≤ 15 MB (the stored file must be ≤ 5 MB).
- Existing companies keep the mountain-house photo; new ones start plain and owners/admins see "Choose your background" on Home (Skip sets `chosen`).
- Tests: `supabase/tests/branding.sql` (database), `scripts/rehearsal/look.cjs` (32 checks incl. storage attacks).

No new outside service: free-license stock photos (Unsplash/Pexels) are copied once into `public/wallpapers/`, credits in `public/wallpapers/CREDITS.md`; no calls to those sites at runtime.

### 8o. Built-in playbooks and tool connections — `0021_playbooks_connections.sql`

**Status: APPROVED by owner 2026-12-07; tables built in migration 0021 (not deployed).** Nothing is connected yet: no
worker, no OAuth app, no tool reads anything. The pure code (`supabase/functions/_shared/playbooks/`, `_shared/connectors/`)
is still not wired to these tables.

Plans: `docs/adr/plan-playbooks.md`, `spec-playbook-unpaid-bills.md` §9, `spec-playbooks-next.md`, `spec-connectors.md` §3.
**Money people** below = owner, admin, office, or a team member with the money switch (`private.can_money`, §8g).
Staff without it get **no rows at all** from these tables, so they never see amounts. Every table has `company_id`, RLS
on, no access for signed-out users, and company A can never read or change company B's rows (tested).

| Field | Class | Who reads / writes | Stored in | Retention / deletion |
|---|---|---|---|---|
| Tool connections: tool, account shown ("ricky@…"), granted scopes, capabilities, health (status, last success/error/use, subscription expiry), default flag, connected by/when. **Token only as a Vault secret id** (`vault_secret_id`); nobody can read even that id through the API | C2 (account email) | Owner/admin read (every column except the Vault id); written only by the server worker and the OAuth callback (service role; signed, expiring state + PKCE) | `connections` | Until disconnected. Disconnect = the row is deleted: a trigger deletes the Vault secret; resources, cursors, jobs and inbox go with it; the worker revokes at the tool first |
| What was linked: mailbox, folder, calendar, Notion page, base, drive, channel, ledger; optional Hub project link and column mapping | C1 | Owner/admin read and write directly (only their own company, only their own company's connections; `created_by` set by the database) | `connection_resources` | With the connection |
| Sync cursors, job queue, verified webhook ids (ids and types only, no payload column) | C1 | **Server only**: no grants for any signed-in user, not even owners; the only policy is a deny-all (`using (false)`) | `sync_cursors`, `sync_jobs`, `webhook_inbox` | With the connection; inbox 14 days; finished jobs 14 days |
| Connector audit events (connected, scopes changed, refreshed, failed, paused, resource linked/unlinked, disconnected; who; short detail) | C1 | Owner/admin read; worker writes; append-only (no update, the worker's included) | `connector_events` | 7 years like the change history; **kept after a disconnect** |
| Mirror of accounting bills and bill payments (vendor, number, dates, amounts in cents, balance, status, check number/method, memo, the accounting system's own id for the paying account — never the bank account number) | C3 (payment amounts) | Money people read; written by the worker only | `ap_acct_bills`, `ap_acct_payments` | Rolling 400 days + anything still open |
| Unpaid bills list rows (vendor, ref, invoiced, received, due, due override, amount, billing status, project, note, pay link, draw tag), cards (new bill, looks paid, couldn't read, draw funded, not in accounting; with evidence, and "Keep and stop asking" stored on the card as `suppressed` + the evidence signature), decisions, ignores, chores, follow-ups, company rules, vendor rules (payroll / statement / excluded / not-an-invoice sender), vendor aliases | C3 (amounts), names C2 | Money people read. People change things **only through functions** that check the money right on the record's own company and log every tap to `ap_decisions` (who, name, when, before/after; append-only): `ap_card_answer`, `ap_bill_edit`, `ap_unignore`, `ap_chore_mark`, `ap_rules_save`, `ap_vendor_rule_save/delete`, `ap_vendor_alias_save/delete`. A row is added only by a person's Add; removed only by Paid/Voided. The worker writes the rest | `ap_bills`, `ap_cards`, `ap_decisions`, `ap_ignores`, `ap_chores`, `ap_follow_ups`, `company_rules`, `vendor_rules`, `vendor_aliases` | 7 years (accounting records) after a row is removed, a card answered, an ignore undone, a chore closed or a follow-up done; decisions 7 years with who/when. Company rules, vendor rules and aliases: until changed, deleted with the company (their changes stay in `ap_decisions`) |
| Company rules include **`due_from`**: `received` (default, owner 2026-12-07: net 30 counted from the day the bill reached us — email date, or the day entered in accounting) or `invoice` (the printed date); plus net days, aging date, billing statuses, payment-check and backfill start dates, run time and time zone | C1 | Same as above | `company_rules` | Same as above |
| Documents found in email: file hash, message id, mailbox, sender, subject, date, folder, what was read (kind, vendor, number, amount, dates, retainage, project hint), outcome; **pay links only from trusted payment sites** (others in `pay_link_unverified`, shown with a warning); payment-confirmation emails (vendor, invoice #, amount, date, message id) | C3 (amounts), C2 (sender) | Money people read; worker writes | `ap_documents`, `ap_confirmations` | 7 years; the PDF itself stays in the mailbox unless a person attaches it to a bill (`attached_file_id` → `hub_files`). **Email bodies are read in memory and not stored** (no column for them) |
| Run log: playbook, start/end, trigger, windows covered, counts, gaps, cost, summary. **One live run per company + playbook** (unique lock; a crashed run's lock expires and is taken over), and a double fire of the same scheduled run is a no-op | C1 | Owner/admin read; worker writes (`playbook_run_start` / `playbook_run_finish`, service role only) | `playbook_runs` | 400 days |
| Text sent to the AI to read a document | C2/C3 | — (not stored) | Anthropic API, **C3 numbers masked first** (bank/routing/card/IBAN/SSN/EIN) | Per Anthropic commercial API terms (owner OK 2026-12-09) |

**Never stored:** mail bodies, file contents, signed PDFs (e-sign status only), tokens, bank/routing/card numbers, SSNs/EINs,
passwords. The worker masks text with `maskC3` before writing; as a backstop, CHECK constraints refuse a row whose text
holds a card-length number, a routing number (ABA checksum), a number after a banking/tax word, an SSN/EIN or IBAN shape
(`private.no_c3`), or something that looks like a token (`private.no_secret`); pay links must be plain `https://` to a
named host (no `user@host`, no IP address). Money is integer cents, bounded to ±$1 billion.

- **Retention** runs through `playbooks_retention()` (service role only; the worker calls it daily; returns counts only).
- **Not built (not in the approved rows):** `project_aliases` from the unpaid-bills spec §9, a 15-minute Undo on removal, and
  drafts of half-answered cards. Each needs a row here first.
- **Tested** in `supabase/tests/playbooks.sql`: for all 20 tables, other company read / insert / update / delete, signed
  out, staff without the money switch, office/field on connections, every signed-in role on the server-only tables,
  direct writes by B's own owner, spoofed `created_by`, linking another company's connection, card answers (double tap,
  wrong answer, bad status, card number in a note, a draw card that lists another company's row), rules (`due_from`
  values, unknown keys), append-only audit, run lock and double fire, C3/token/link backstops, retention, disconnect
  deleting the Vault secret. Every attack statement is first run as the superuser to prove it is valid. Failing-then-passing
  checked with 10 mutations of the migration (all caught).

### 8p. Share builder v2: a page per person or group, money sections, who each item is for — `0022_share_builder_v2.sql`

Owner OK 2026-12-07 ("yes to all"; plan `docs/adr/plan-share-builder-v2.md`, decisions and "As built" at the end).
Not deployed. No new third party. Nothing here is C3: payment-proof images, bank details, check numbers and loan
numbers are refused by the database on every section.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Share page (portal): project, name, audience (client side / all subs / one sub company / chosen people), sub company, people, who and when | "Sam's Electric" page on 103 Granite Ridge | `hub_portals` | **C1**, people ids C2 | Our staff on the project (RLS). Guests never read it | Owner/admin/office through `hub_portal_save` / `hub_portal_delete` (max 30 per project) | Until removed; deleted with the project or company. **Owner OK 2026-12-07 ('yes to all')** |
| Section rows of a page: `portal_id`, `item_mode` (all / open / mine / pick / custom), `org` audience, new pages closeout, change orders, draws, invoices, estimates, budget; cap 120 per project | Draws: amount, date sent, paid, line items | `view_shares` (columns added) | **C1** | As §8l / §8n; guests only through `guest_hub` / `guest_hub_sections` | Owner/admin/office through `hub_portal_save`; a CHECK constraint refuses locked fields even in a direct insert | Until switched off or the page is removed (cascade). **Owner OK 2026-12-07 ('yes to all')** |
| Who each item is for: per Hub item on punch, RFIs, closeout, change orders, invoices — shared with (internal / client side / their sub / client side + sub) and sub company | Punch p2 → "Their sub · Sam's Electric" | `hub_item_tags` | **C1** | Our staff on the project; tags on change orders and invoices only with the money switch (`can_money`) | Owner/admin/office through `hub_item_tags_save` (the company must be a sub on the project) | With the item's project; existing punch/RFI/closeout items start **Internal**. **Owner OK 2026-12-07 ('yes to all')** |
| Client reimburses costs (cost-plus) switch | on / off | `projects.cost_plus` | **C1** | Our staff on the project | Owner or admin, `project_set_cost_plus` | With the project. **Owner OK 2026-12-07 ('yes to all')** |
| **Money to the client side** (built rows, each section off by default): change orders (description, amount, pending / approved / rejected, date signed); draws already sent (number, amount, date sent, paid / unpaid, line items as category subtotals); invoices with cost-plus only (vendor, date, amount, invoice PDF); estimates with cost-plus (total + category subtotals); budget vs spent with cost-plus (by category). Fee / markup categories never | CO 11 · Add skylight · $4,200 · Approved | Built from `hub_docs` by `private.hub_rows`; never stored again | **C1-financial** | The client / architect on a page that has the section on. Architects only on their own page | — (read only) | Not stored; stops at once when switched off, the page is removed or cost-plus goes off. **Owner OK 2026-12-07 ('yes to all')** |
| **Money to subs:** only items linked to that sub's company — its bills (amount, paid / unpaid, date paid) and its change orders. Never draws, estimates, budget, vendors or PDFs | Invoice #S-5 · $1,800 · Paid Nov 30 | Same | **C1-financial** | That sub's company only (an "All subs" page gives each sub its own items) | — | As above. **Owner OK 2026-12-07 ('yes to all')** |
| Invoice PDFs to the client side | lumber-invoice.pdf | `hub-files` storage via `/_blob/<id>?p=` (`hub_guest_file_ok`) | **C1-financial** | Client side, only an invoice's own `kind: invoice` attachment on a shown invoice with "Invoice PDF" ticked. Payment-proof images and waivers never | — | 1-hour signed link; closes when the share does. **Owner OK 2026-12-07 ('yes to all')** |

- **Locked on every section, enforced twice** (allow-list per section + `hub_locked_key`): markup / fee, our costs,
  crew names (assignees, who, created by), comments and history, loan numbers, bank / payment details, payment
  method, check numbers / reference, payment-proof images, Dropbox links; on money sections also notes.
- **EAS Framing** is our payroll crew: it is not a sub company and gets no sub page or bills.
- **Tested** in `supabase/tests/share_v2.sql` (owner, office, field without money, client, architect, two subs,
  another project's client, another company's owner and client, signed out; locked fields in save, preview and
  direct / crafted inserts; second wall with the CHECK constraint dropped; cost-plus on then off; fee invoices).
  Failing-then-passing checked with 12 mutations (11 caught; the 12th is still blocked by the CHECK constraint).
  Browser: `scripts/rehearsal/share-v2.cjs` (retired with the share-v2 pages; now `scripts/rehearsal/portals.cjs`).

### 8q. English and Spanish for the whole app (`docs/adr/plan-spanish.md`)

**Status: APPROVED by owner 2026-12-07; step 1 built (staff screens, no schema change).** Staff use the existing `profiles.lang` (§8f), plus the `ub_lang` device cookie (§2 table). One new field (later step):

| What | Field | Class | Who sees | Who changes | Kept |
|---|---|---|---|---|---|
| Guest's language for a shared view (en / es) | share/guest row `lang` (on the share page row, `0022`) | C1 | Staff who manage the share; the guest's own view | Owner/office in the share builder | While the share exists |


### 8r. Portals: one portal per client, sub or architect across their projects, opening the real Project Hub — `0024_portals.sql`

Owner OK 2026-12-07 (Portals decisions, design `docs/design/portals.html`). Not deployed. No new third party.
Contact data is **C2 only**: name, company, type, trade, email, phone. Never tax IDs, bank details or insurance policy
numbers. **EAS Framing** is our payroll crew: the database refuses it as a contact, a sub or a portal.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Contact directory ("Subcontractor directory", task #37): name, company, type (client / sub / architect / other), trade, email, phone (optional), who and when | Sam Ortiz · Sam's Electric · Sub · Electrical · sam@example.com | `contacts` | **C2** | Our staff (RLS `is_staff`). Guests never | Owner/admin/office through `contact_save` (max 2,000 per company); changing the email removes whoever signed in with the old one | Until removed; deleted with the company. **Owner OK 2026-12-07** |
| Portal: the contact it is for, sign-in link hash and when it was made, who and when | Sam's Electric portal | `portals` | **C1**; link hash is a secret (column not readable by anyone) | Owner/admin/office (RLS `is_manager`) | `portal_create`, `portal_invite` (new link each time; 30 days), `portal_delete` | Until removed; deleted with the contact. **Owner OK 2026-12-07** |
| Their projects | 103 Granite Ridge, 88 Oak St | `portal_projects` | **C1** | Owner/admin/office | `portal_create`, `portal_set_projects` (Hub projects only, max 50) | With the portal or project. **Owner OK 2026-12-07** |
| Their menu: which Hub screens are on, which items (all / open / theirs / picked), which details | Punch list · Theirs · status, location, due | `portal_screens` | **C1** | Owner/admin/office | `portal_save_screens` (allow-lists per screen; locked keys and sub money refused) | With the portal. **Owner OK 2026-12-07** |
| People signed in to a portal (their sign-in email matched the contact email) | user id, accepted at | `portal_users`; mirrored into `project_guests` (+ `portal_id`) and 0022 `hub_portals` / `view_shares` by `portal_sync` | **C2** (user id) | Owner/admin/office | `portal_accept` (signed-in guest, email must match) | With the portal; removed when the email changes. **Owner OK 2026-12-07** |
| Office phone guests see ("Your contact: <company> office") | (555) 010-2000 | `companies.contact_phone` | **C2** (business) | Staff; guests only on a portal with Overview → contact ticked | Owner/admin/office, `company_set_contact_phone` | With the company. **Owner OK 2026-12-07** |
| What a guest gets in the Hub: only the switched-on screens, only allowed items, only allowed keys of each record (Overview: address, progress, coming up, contact; Calendar: time, status, location, notes; other screens: the 0022 allow-lists); files only as stored `/_blob/<id>` | Punch "Outlet cover missing": status, location, due | Built from `hub_docs` by `portal_hub_read` / `portal_rows`; never stored again | **C1** / **C1-financial** for money screens (0022 money rules, cost-plus) | That portal's signed-in people; staff through "Open as them" (`portal_hub_read_as`, read only) | — | Not stored; stops at once when switched off. **Owner OK 2026-12-07** |
| A sub marks its own punch item Done | status → done, activity "Marked Done" by "Sam (Sam's Electric)" | `hub_docs` through `portal_punch_done` → `hub_apply` (logged in `hub_changes`) | **C1** | As the punch item | Only a sub, only items on its portal punch list linked to its company | With the item. **Owner OK 2026-12-07** |

- **Locked forever** (0022 rules, reused): markup / fee, our costs on fixed-price jobs, crew names, internal comments
  and history, loan numbers and the lender, bank / check details, payment proofs, Dropbox links. Subs never get draws,
  estimates or the budget.
- The old share-v2 pages (§8p, never live) are removed by `0024`; their save functions are retired.
- **Tested** in `supabase/tests/portals.sql`; browser: `scripts/rehearsal/portals.cjs`.

### 8t. "Prepare next draw" (owner request and answers 2026-12-09) — no schema change, **awaiting owner OK on these rows**

A button in a project's Invoices section (`src/hub/drawdraft.ts`, added by the route only for staff who can handle
money) prepares a **draft** draw for Nicole: the bills that came in after the last draw that went out (and earlier
never-billed ones, flagged), EAS Framing's invoices as labor (Ultra payroll, never a sub in A/P or audits) and our crew's
labor from the time clock (this project's approved entries only), both in the sheet's "Framing / GC Labor" section, the
project's fee %, and a cumulative sheet. **Per-person crew lines and hours are office-only** (owner, admin, office —
owner 2026-12-09), enforced where the data is served: they come only from `/api/hub/draw-labor` (403 for anyone else)
and are never written to the draft, so field staff with the money switch (who can read drafts) get only crew totals. It is stored as an ordinary record in the
existing `draws` collection with status `draft`; the app never sets submitted/funded and never sends anything. Plan and
history: `docs/plans/draw-history-map.md`. No new table, policy or third party; no C3 (no bank, loan or check numbers).

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Draft draw: number, status `draft`, notes, `prepared` {by "app", byName, at, label}, `review` (draft / ready), `readyAt`, `readyBy`, `basedOn` {drawId, number, sentDate}, `cutoff`, `billingDate`, `cumulative` | Draw 26 · Draft — for Nicole · bills after Draw 25 (sent 11/23/2026) | `hub_docs` `projects/<id>/draws/<id>` (money collection) | **C1-financial** (`byName`/`readyBy`: staff name, C2) | Owner, admin, office, field with the money switch (`hub_is_money`) | Money staff in the page (`/api/hub/write`) | Until Nicole deletes it, or as any draw once she submits it; copied to the Projects artifact by the two-way sync |
| Draft lines: invoice id, vendor, invoice #, date, amount, section (EAS Framing in "Framing / GC Labor"), flag, notes; `removed` invoice ids | EAS Framing 11202026 · $4,000 · Framing / GC Labor | same record | **C1-financial** | as above | as above | as above |
| **Crew labor totals only**: `laborTotal` ($), `laborHours` (all crew together), `laborPeople` (count), `laborOpen` (count still needing a trade), `laborUnapproved` {n, hours}; `laborState`, `laborFrom`, `laborTo`. **No names, user ids or per-person hours** (the round-2 `labor` list is cleared to null on the next save) | $720.00 · 18 h · 1 person · 0 open | same record | C1-financial (no person named) | as above | Totals written by owner/admin/office from the live lines; others can't load them | as above |
| Nicole's own entries: `extra` lines (label, section, amount), one-off `feePct`, `retainerCredit`, `client` block, `scope`, `terms`; at Ready: `totals`, `feePctUsed`, `requestedAmount`, `requestedDate` | PM (5 weeks) $1,750 · 10% one-off · "PAYMENT TERMS: DUE IN 14 DAYS" | same record | **C1-financial**; client block is C2 (business name/address) | as above | as above | as above |
| Project draw settings (`drawSettings`): fee % (default 12%), **billing** rates per trade (carpentry, framing, general, trim, cleaning; **no default since 2026-12-10** — the earlier $40/$50/$60 were not confirmed billing rates; blank = Needs input; see §8aj), trade per person (`crewTrade`: user id → trade) | 12% · carpentry $75 · {user: carpentry} | `hub_docs` `projects/<id>` (the project record) | **C1-financial**; `crewTrade` links a person to a billing rate (C2) | Money staff only: `hub_view` already gives people without the switch only name/address/team/contacts of a project. `crewTrade` holds no hours or amounts | Owner/admin/office in the panel (rates and trades are hidden from others) | With the project |
| Time-clock entries read for the period (date, person, paid minutes, approved yes/no, work types) | 12/02 · Ana R. · 8.00 h · framing | Read from `time_entries` by `/api/hub/draw-labor` (owner/admin/office only, 403 for others; the user's own session, RLS applies) | C2 | Owner, admin, office | — (read only) | **Not stored**: per-person lines shown in the panel (office only) and printed on the LABOR SUPPORT page of the backup PDF (office only). No locations, notes or lunch details are read |
| Bills on the draft | invoice `drawId` = the draft's id | existing `invoices` records | C1-financial | as invoices | as invoices | unchanged |
| Downloaded sheet (.xlsx / PDF) and supporting-invoices PDF ("FRAMING / GC LABOR" divider; LABOR SUPPORT page listing time entries for owner/admin/office only; others get one "Crew labor (office only)" total line and no LABOR SUPPORT page) | `Ultra Builders_Peaks 617_Draw 5_12092026.pdf` | Built in the browser, saved to the person's device | C1-financial; C2 (crew hours, office downloads only) | The person who downloads | — | Not stored by us |

- PDFs are made in the browser with **pdf-lib 1.17.1** (MIT), served from our own site (`public/vendor/`, SRI-pinned).
  No third party receives any data.
- **Tested:** `scripts/drawdraft.test.mjs` (cutoff, duplicates, EAS as labor, fee default/one-off, crew labor, cumulative
  sheet, totals, en/es words, never "sent", per-person crew lines never written to the draft); browser
  `scripts/rehearsal/draw-draft.cjs` (money gating, crew-hours API office-only, crew hours per project, field with the
  money switch reads a draft with crew totals only and gets no crew table / LABOR SUPPORT page, field refused, no
  submitted/funded status ever set, Spanish panel).

### 8u. Subcontractors directory (owner request 2026-12-09) — no schema change

A staff page, **Subcontractors** (`/hub/subs`, `src/hub/subs.ts`; linked from the Hub's side menu under "Company"),
with the business contact info of every sub, supplier, designer / engineer and town we use. One record per business in
a new top-level Hub collection `subs` (website only: the two-way sync with the Projects app skips it,
`scripts/hub-twoway.mjs` `WEB_ONLY`). First filled by `scripts/subs-import.mjs` from `scripts/data/subs.json`, which
was built from the businesses' own invoices (Hub invoice records, Gmail invoice PDFs / emails, read only), the
QuickBooks A/P vendor list (read only) and public web pages. Every value carries its source. No new table, policy or
third party. **No C3**: tax IDs / W-9 numbers, SSNs, bank / routing numbers and insurance policy numbers are refused by
the save and the import (`src/lib/subs-core.ts` `c3Reason`); no money is stored (amounts stay on invoices).

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Business: name, other names, type (sub / supplier / design-engineering / town-utility / our crew), trade, projects used on (Hub project ids), notes | Diaz Tile · Tile · 150 Fox Farm, 225 N Willow | `hub_docs` `subs/<id>` (not money), history in `hub_changes` | **C1** | All staff of the company (`hub_read` → `private.is_staff`), page `/hub/subs`; never guests (Portals read `projects/…` only; the page answers 404), never another company | `scripts/subs-import.mjs` with the sync key (`hub_sync_write` with the record's version; never overwrites a card staff edited), and in the page the money people (owner, admin, office, field with the money switch: `private.hub_can_write`) through `/api/hub/subs` (checks the card's `rev` just before `hub_write`) | Until removed on the page; history 1 year like other Hub records |
| Business phones, emails, addresses (mailing / street), website, each with its source | (970) 901-0892 · diaztileac@gmail.com · 1837 Nichols Way, Montrose · "Invoice 4041, 10/30/26" | same record | **C2** (business contact info; some small businesses print a gmail address or an apartment address as their business contact — kept only when printed on their own invoice/email as the business contact) | as above | as above | as above |
| Contact person printed on their paperwork or in our project records: name, role, source | Patrick Berge · Owner / countertops | same record | **C2** | as above | as above | as above |
| Who last changed a card: `updatedBy` (staff name), `updatedAt`, `rev`, `origin` (import / staff) | Olivia Owner · 2026-12-09 | same record | C2 (staff name) | as above | set by the server | as above |
| Data file for the import | `scripts/data/subs.json` (101 businesses) | git repository (not under `public/`, not served) | **C2** business contact info | People with repo access | Claude (built from read-only invoices / email / QuickBooks / web) | Kept with the code; replaceable |

- EAS Framing is our payroll crew (owner rule): stored with type "our crew" only; the save, the import and the page
  refuse or re-file it anywhere else.
- **Tested:** `scripts/subs-import.test.mjs` (C3 refusals, https-only, EAS rule, sources on every value, merge rules
  from `04-projects-app/RULES.md`, re-import keeps staff edits); browser `scripts/rehearsal/subs.cjs` (staff see it,
  guests / other company / signed out get nothing from page or API, field without the switch can't change it, stale
  version → 409, search and filters, phone layout); hostile `subs/*` record in `scripts/rehearsal/attacks14.cjs`.

### 8w. Messages and plan markup — `0029_messaging_markup.sql`

**Built, migration not applied yet.** Plan `docs/plans/messaging-and-plan-markup.md` (owner approved 2026-12-09,
"approve all"); runbook `docs/runbooks/messages.md`. Every table has RLS with a deny-all policy: reads and writes go
only through database functions that check the person's own login (anon key + session; no service-role key in the
website). No C3: bank, card, routing and tax numbers are refused in message text, chat names, markup notes and text,
and RFI subjects/questions (`private.no_c3`). Attack tests `supabase/tests/messaging.sql`; browser rehearsals
`scripts/rehearsal/messages.cjs` and `markup.cjs`.

**Owner answers 2026-12-09 that shape these rows:** (1) the client is in "Everyone on <project>" only when the office
switches it on per project, otherwise they have their own chat; (2) owner, admin **and** office can read every chat on
a project, each opening of a chat they are not in is logged and everyone sees a first-open notice; (3) deleted
messages are hidden in the chat with a copy only the office and the export can see, and the office's "Remove" truly
erases; (4) subs and architects may submit a markup as an RFI even if their portal hides RFIs (it arrives
"Submitted", answers in Messages); (5) lock-screen previews show the text by default, each person can turn them off.
Earlier (2026-12-07): sub-to-sub chat off by default, on per project; edit/delete own message for 15 minutes; push and
in-app for everyone, email digest opt-in (**not built yet**).

| Data | Example | Class | Who reads | Who writes | Stored in | Retention |
|---|---|---|---|---|---|---|
| Chat: kind (everyone / group / 1:1), name, members, link to an RFI/punch/markup, who made it, when | "Rough-in coordination": Sam, Val, Marco | C1, names C2; C3 refused in the name | Members; owner/admin/office of the company (each opening of a chat they're not in is logged) | Members through `msg_start` / `msg_add_people` / `msg_leave`; "Everyone" made by `msg_everyone` | `conversations`, `conversation_members` | With the project |
| Message: text, author and author name, time, reply-to, @mentions, link, edited/deleted marks, hash chain | "Cleanout at grid B5" | **C2** (personal communications); C3 refused | Members; office (logged); export | Author through `msg_send`; edit/delete own for 15 minutes (`msg_edit`, `msg_delete`) | `messages` | With the project (7-year hold) |
| Earlier versions of edited/deleted messages | "Cleanout at grid B4" | C2 | Owner/admin/office only (in the chat: "Earlier versions"; in the export) — never the author or other members | Database only | `message_revisions` | With the message; wiped by Remove |
| Removal (office "Remove"): who, when, why; the text, earlier versions and files are erased | "Bank number posted" | C1 | Owner/admin/office, export | Owner/admin/office (`msg_redact`, reason required) | `messages.redacted_*`, `message_access_log` | Life of the company |
| Attachments: photos (redrawn on the phone: GPS/camera data dropped, max 2560 px), PDFs, voice notes (≤10 min), videos, Office/text/CSV; up to 100 MB; never HTML or SVG | IMG_2041.jpg, voice 0:12 | C2 (homes, people, voices) | Members of that chat; office; served as 1-hour links through `/_msg/<id>` | Uploader (`msg_new_file` → storage rule → `msg_file_done`), **only when Send is pressed** (owner 2026-12-08: a picked, pasted, dropped or recorded file first waits in the composer as a chip in the page's memory; removing it or leaving the chat uploads nothing) | Bucket `message-files` (private), `message_files` | With the project; Remove deletes; unfinished uploads 1 day. **Gap:** a file uploaded by a Send that then failed, whose chip is removed, stays stored-but-unsent (clean-up proposed in `docs/plans/messaging-people.md` §3C) |
| Read receipts and mute | Seen 10:42; muted 1 week | C2 | Chat members (seen times); the person (mute) | The person (`msg_mark_read`, `msg_mute`) | `conversation_reads` | With the chat |
| Push notices (who, which message, when sent) | — | C1 | Nobody through the app | Database (on send), the `message-push` function (service role, marks sent) | `message_notifications` | 30 days after sending |
| Lock-screen preview switch and "first-open notice seen" | `msgPreview: off` | C1 | The person | The person (Messages → ⋯) | `user_preferences.prefs` (`msgPreview`, `msgNotice`) | With the preferences |
| Push devices of clients, subs and architects (change to 0010: guests may now turn notifications on) | iPhone Safari | C2 | Nobody (as 0010) | The person (`push_subscribe`) | `push_subscriptions` | Kept while they are on a project; 60 days unused |
| Reports | "Wrong grid" | C2 | Owner/admin/office | Members (`msg_report`); office closes (`msg_report_close`) | `message_reports` | With the message |
| Office access log (opened / exported / removed) | Nicole opened "Sam ↔ Marco" | C1 | Owner/admin/office (`msg_oversight`) | Database only | `message_access_log` | Life of the company |
| Per-project chat switches: subs (and client/architect) may message each other; client in "Everyone"; only office posts in "Everyone" | guest-to-guest off | C1 | People on the project | Owner/admin/office (`msg_settings_save`) | `message_settings` | With the project |
| Exports (ZIP: record.json, messages.csv, files; printable page) | messages-103-granite-ridge-2026-12-09.zip | C2 | Made in the browser for owner/admin/office (`msg_export`, logged); never stored by us | — | Downloaded to the person's device | Not stored |
| Plan sheets: document, PDF, page, sheet no., title, size, rotation, thumbnail (≈400 px) and preview (≈2400 px) pictures | A2.1 "Floor plan" | C1 (plans show a home's layout) | Staff on the project; guests whose share/portal shows that PDF | Staff on the project ("Prepare sheets": pdf.js in the browser, pictures uploaded with their own login, `plan_sheets_save`) | `plan_sheets`, pictures in bucket `hub-files` (`hub_files`, not money) | With the document/project |
| Markups: shapes (points as fractions of the page), colour, width, text, note, author name, scope (private / team / published), marked-up picture, RFI link | Cloud at C/4 "Beam size?" | C1, names C2; C3 refused | Author; our staff once shared, published or on an RFI; everyone who sees the sheet once published (staff only publish); members of a chat it was sent into (`plan_markup_where` answers only them) | Author (`plan_markup_save`, locked once on an RFI); picture via `plan_markup_snapshot` → storage → `plan_markup_snapshot_done` | `plan_markups`, picture in `hub-files` | With the project |
| RFIs asked from a markup | "Beam pocket size at C/4?" | C1, names C2 | As RFIs (8n): staff; the asker | Asker (`plan_markup_to_rfi`: clients need RFIs in their portal; subs/architects always; arrives "Submitted" from guests, "Draft" from staff; 20 a day) | `hub_docs` `projects/<id>/rfis/*` | As RFIs |

- **Outside services:** none new. Push uses the browser push services already listed in §7 (now also for messages,
  and for clients, subs and architects who turn it on). pdf.js is a library served from our own site (bundled; worker
  from `/_next/static`). Realtime pings (ids only, no content) go through Supabase Realtime, part of Supabase.
- **Not built yet:** email digest (opt-in), "Keep on this phone" offline sets, markups offline, retention job beyond
  the 30-day / 1-day clean-ups in `msg_push_claim`.
- **New chat by name (owner request 2026-12-08), no new data:** the list shows everyone the person may message on any
  of their projects (`msg_people` per project, merged in the browser), each once, by name; nothing is stored.
- **`0040_messaging_people.sql` (owner OK 2026-12-09, plan `docs/plans/messaging-people.md`; built, not applied yet):**
  the name typed when inviting (§2), company chats outside a job and the subcontractor list in New chat (rows below).
  The unsent-upload clean-up (plan §3C) and renaming people already in were **not approved** and are not built.

| Data | Example | Class | Who reads | Who writes | Stored in | Retention |
|---|---|---|---|---|---|---|
| Company chats (no project): kind (group / 1:1), name, members, messages, files, reads, access log (**owner OK 2026-12-09**) | "Shop crew": Nicole, Marco | C1, names C2, messages **C2**; C3 refused | Members (staff only); owner/admin/office of that company (each opening of a chat they're not in is logged, project empty); export per company (`msg_export_company`, logged); office never posts into someone else's 1:1 | Staff through `msg_start` (with `p_company`, staff only, no topic) / `msg_send` / `msg_add_people` (`msg_people_company` lists every accepted team member); clients, subs and architects are refused by the database | `conversations`, `conversation_members`, `messages`, `message_revisions`, `message_files`, `message_access_log` with `project_id` empty (existing tables; bucket `message-files`) | Life of the company; messages stay when a person leaves (as today); Remove erases |
| Push title for company chats | "Ultra Builders LLC" | C1 | The person's device (encrypted, §7) | `msg_push_claim` (chat name, else the company name) | Not stored beyond `message_notifications` (30 days) | 30 days |
| Subcontractors in New chat (**owner OK 2026-12-09**), no new storage: Hub sub name, trade, up to 6 emails, first contact name, open linked jobs, and whether someone from that sub accepted ("active") or has an unexpired invite ("Invite sent · expires …") | Diaz Tile · Tile · Not invited yet | C1, contact names/emails C2 | Owner/admin/office only (`msg_subs`); never field staff, guests or another company. EAS Framing (payroll crew, `private.is_payroll_crew`) is never listed | Nobody: read from `hub_docs` `subs/*` (group "sub"), `projects`, `project_guests`, `invitations`. The Invite button makes ordinary guest invites (role sub, one per job) through `create_invitation`; the link is shown to copy, nothing is sent; EAS can't be invited as a sub | Not stored (read live) | — |
| Pending staff invites in New chat (**owner OK 2026-12-09**), no new storage: name, email, role, expiry | Pat Rivera · Field · Invite sent · expires Dec 16 | C2 | Owner/admin/office only (`msg_pending_invites`) | Nobody (reads `invitations`) | Not stored | — |

### 8v. Estimator: cost book, invoice prices, estimates, 3D walkthrough — `0030_estimator_costbook.sql`, `0036_costbook_all_staff.sql`

**Built (phases 1–2); 0030 is applied on the live site and the Master Cost Book is imported** (plan
`docs/plans/estimator.md`; owner decisions 2026-12-09; runbook `docs/runbooks/estimator.md`). Every row below is money
data except the walkthrough. Estimates and the estimate defaults are readable only by people with the money switch
(`can_money`: owner, admin, office, or field with "Can handle money").

**Cost book: all staff (owner decision 2026-12-09: "everyone should be able to see the cost book") — `0036`, awaiting
the owner's OK on these rows to run the SQL.** Once 0036 runs, every staff member of the company (`is_staff`: owner,
admin, office, field, with or without the money switch) reads the cost book: items, price history (vendor, project,
date, qty, unit cost) and unit aliases. Until then they stay money-switch only and field staff without the switch see
no Cost Book (the page says "no access" and the menu has no button). Changing prices, accepting or rejecting them and
adding items stay office/admin. Clients, subs, architects (guests and Portals), other companies and signed-out people
never read these tables. No C3: card, bank, routing and tax-ID numbers are refused by the database (`private.no_c3` on every text column).
Worker names and per-person hours are never stored; labor is kept by role and rate. **EAS Framing** is our payroll crew
(`own_crew`), never a sub.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Estimate defaults and company facts for exports: fee %, contingency %, escalation %/yr, comparable-home naming (anonymous / address), company facts (name, office, phone, email, mailing address for checks, payment terms, team names and phones, website and project-page links), observed tax rates, labor rates by role, source-document list | 15 % · 12 % · 4 % · anonymous · "P.O. Box 1084" | `estimator_settings` | **C1-financial**; C2 only as business contact details | Money people | Office/admin (`estimator_settings_save`); the cost-book import (sync key) for the reference tables and the first company facts | With the company |
| Cost items (catalog): CSI division/section, category, name, unit, notes, retired | 2x6x16 SPF #2 · EA · 06 11 00 | `cost_items` | **C1-financial** | **All staff (0036, owner 2026-12-09)**; money people until 0036 runs | Office/admin (`cost_item_save`); the cost-book import | Until removed; with the company |
| Price history: vendor, own-crew flag, project, date, line text, qty, unit, unit cost, line total, tax rate, confidence, review status, who decided and when | vendor · month · item text · qty @ unit cost | `cost_observations` | **C1-financial** (vendor pricing); C2 only as business names | **All staff (0036, owner 2026-12-09)**, waiting prices included (read-only); money people until 0036 runs | Cost-book import (accepted, sync key); nightly invoice job (accepted clear matches / pending, sync key, 8v-daily, awaiting owner OK); office/admin add prices (`cost_price_add`) and accept/reject (`cost_observation_decide`) | Accepted: with the company. Rejected: 400 days |
| Unit aliases | "bx/50" → EA ×50 | `cost_unit_aliases` | C1 | **All staff (0036)**; money people until it runs | Office/admin (`cost_unit_alias_save`) | With the company |
| Estimates: project, plan set, status, tax %, contingency %, fee %, escalation %, livable and gross SF, pricing basis, project facts for the cover (owner, architect, plan set, notes, comparable-home figures) | Project A · PM review · 3.15 % · 10 % · 15 % | `takeoffs` | **C1-financial** | Money people | Money people (column grants; stamped); the estimate import (sync key, `source = import`) | Archived: 7 years |
| Estimate lines: Line ID, CSI, category, description, qty, unit, unit cost, extended (computed), basis, cost source, confidence, plan ref, takeoff math, source as carried, note, prior-estimate section, cost trace (matched cost-book record), PM removal reason | P05-014 · Wall framing · qty SF | `takeoff_lines` | **C1-financial** | Money people | Money people; the estimate import; frozen when delivered | With the estimate |
| Estimate notes: assumptions, RFIs, PM notes, exclusions, alternates, risks, plan index, prior-estimate sections | RFI: no structural sheets → framing allowance | `takeoff_notes` | **C1-financial** | Money people | Same as lines | With the estimate |
| 3D walkthrough model (walls, rooms, fixtures JSON ≤ 4 MB) and warnings | levels, walls, rooms, fixtures | `walkthrough_models` | **C1** (the client's house layout) | ~~Our staff (`is_staff`)~~ **changed by 0035, see §8ac** | ~~Worker only~~ §8ac | ~~3 years~~ §8ac |

- **The Cost Book page** (`/hub/costbook`, the Master Cost Book artifact's layout) reads the book with the person's own
  session and builds the tables on the server (`src/lib/estimator/book.ts`). The computed book is **kept in the
  server's memory for one minute**, per company and per money switch (never shared between the two, never written to
  disk), so the page opens fast; nothing is cached in the browser (`no-store`). Staff without the money switch get Unit
  Rates, Line Items, Vendors, item price histories and the review list read-only; the labor-rate, tax and
  source-document tables and the Defaults tab come from `estimator_settings` and stay money-only.
- **Exports** (workbook, Line Item Detail PDF, Client Summary PDF) are built on request from these rows with the
  person's own session and downloaded; they are never stored. Owner decision 2026-12-09: **clients see the full
  estimate, including fee and contingency %**. Comparable homes are named anonymously (type, size, year) unless the
  company switches to addresses. The workbook's cost-database tabs (vendor prices) are in the full workbook only; the
  "estimate tabs only" workbook and the two PDFs leave the rows out. Review every export before it goes out.
- **Sent to the AI provider**: nothing yet. Later phases (AI takeoff, invoice reading) will send plan page images, spec
  text, invoice pages and cost-book excerpts (see §7).
- **Tested** in `supabase/tests/estimator.sql` (RLS, column grants, office/admin-only functions, no-C3, frozen
  estimates, imports), `supabase/tests/costbook_staff.sql` (0036: field without the money switch reads the cost book
  but not estimates or settings and can't change a price; sub and client guests, another company, a stranger and
  signed-out people read nothing; fails without 0036), `scripts/rehearsal/estimator.cjs` (pages, API, exports and the
  database API as owner, office, field with and without the money switch, a sub guest, another company and signed out)
  and `scripts/rehearsal/costbook.cjs` (the Cost Book page on a production-size made-up book, per role, before and after
  0036, iPhone / iPad / computer, Spanish).

#### 8v-daily. Nightly invoices → cost book (owner approval 2026-12-09) — `0037_costbook_daily.sql`, **awaiting owner OK on these rows** before 0037 runs

Runbook `docs/runbooks/costbook-daily.md`; script `scripts/costbook-daily.mjs`. A scheduled Claude session reads the
day's invoice emails (Gmail, read-only) and the invoices staff added in the Hub, writes their item lines to a JSON file
in a throwaway folder, and the script writes the prices: clear matches **accepted**, unsure lines **pending** for
office/admin in Review (odd/unknown unit, no confident item match, > 30 % from the item's median, credit/return, low
confidence). Repeats (same line hash, or same vendor + invoice no + line), statement summary rows, lines without a price,
C3-shaped text and **EAS Framing** (our payroll crew) are skipped. No new table, column, bucket or person data.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Invoice prices from the nightly job: the existing price-history columns, plus `doc_hash` (sha256 of vendor + invoice no: the repeat check), `line_no`, `project_ref` (Hub project id, Hub invoices only), `source_ref` "Invoice <no> · gmail:<message id>" or "· hub:<record path>", `match_note` (why it needs review) | Lumber Yard · Invoice 1001 · line 3 · 2x6 · 10 @ $9.85 · pending "price +35% from the median" | `cost_observations` (existing; new index only) | **C1-financial**; C2 only as business names | As §8v (all staff once 0036 runs; money people until then) | `estimator_sync_invoice_lines` (sync key only; accepted only if the database's own check agrees, else pending; `decided_by` empty = automatic) | As §8v |
| New catalog items for unsure lines with no book match (name and unit as printed) | "Simpson LUS26 hanger" · EA | `cost_items` (existing) | C1-financial | As §8v | Same function (pending lines only) | As §8v (an item with only a rejected price shows nowhere) |
| Book index read by the job: item id, name, unit, division, category, count, median, latest price, last date; unit aliases | `[id, "2x6x16 SPF #2", "EA", "06", "Lumber", 5, 10.00, …]` | Not stored: returned by `estimator_sync_book_index` (sync key only) to the job | C1-financial | The sync key's own company only (tested) | — | Not kept |
| The job's working files: downloaded invoice PDFs/images, Hub invoice files, `lines.json`, the run summary (vendors, invoice numbers, items, prices, review reasons) | `summary.json` | The scheduled session's temporary folder only; never in git, never uploaded | C1-financial; a ship-to on an invoice can name a client's job address (C2) | The scheduled session | The scheduled session | Deleted with the session's machine (same night) |

- **Gmail access** is the scheduled session's Gmail connector, **read-only** by rule (search, read, download): no labels,
  moves, replies or drafts. Invoice emails and pages are read by Claude (Anthropic) in that session — see §7 Anthropic
  row (same open item: the owner confirms the data terms).
- Hub invoices and their files are read with the sync key (`hub_sync_changes`, `hub_sync_get`, storage "hub sync read"),
  read-only.
- **Before 0037 runs** the job writes only clear matches, as accepted, through the existing `estimator_sync_costbook`
  (matched against a saved copy of the Master Cost Book artifact) and lists the unsure lines in its report instead.
- **Tested:** `supabase/tests/costbook_daily.sql` (no key / wrong key / signed-in staff refused; other company's item
  refused and other company's book unreadable; C3, own crew, non-invoice kinds, no price and bad units refused; > 30 %,
  credit, other unit, low confidence and no item held as pending; repeats by hash and by invoice + line; dry run writes
  nothing; no direct write grant or policy on the cost book; fails without 0037), `scripts/costbook-daily.test.mjs`
  (made-up lines), `scripts/rehearsal/costbook-daily.cjs` (made-up invoices on a rehearsal stack, the Cost Book page).

### 8ac. 3D walkthroughs (owner decisions 2026-12-09) — `0035_walkthroughs.sql` — **owner decisions 2026-12-09; awaiting owner OK to run the SQL**

Plan `docs/plans/walkthrough.md` (§0 has the owner's answers). Replaces the 0030 walkthrough row above. The page is
`/hub/walkthrough` (Walkthroughs: build from a plan set, Completed walkthroughs, the 3D viewer); clients see theirs on
their portal's own "Walkthrough" page. Everything is labelled **"Illustrative, not for dimensions"**. No money in any
of it. No C3: room names, titles and build notes are refused by the database if they hold tax / bank / card numbers
(`private.no_c3`). The website works before this SQL is run (the page says "not set up yet").

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| 3D walkthrough model: levels, walls, glass, floors, rooms (names + positions), fixtures, furniture, stairs, roofs, start points, site look; JSON ≤ 4 MB | 1 level, 14 walls, "Kitchen" | `walkthrough_models.model` | **C1** (the client's house layout, from their plans) | Owner/admin/office: all. Field staff: only projects they are assigned to (`is_project_staff`, same as plan sheets). A **client** only through their portal sign-in, only **Reviewed + shared** ones of their own projects (`walkthrough_portal_list/get`). Subs, architects, other companies, signed out: never. Never an open link or a download | Owner/admin/office (`walkthrough_save`); the Appel import (sync key, `walkthrough_sync_import`) | **With the project** (deleted with the project or company; the 7-year project hold). Not deleted by age |
| Walkthrough facts: title, Hub project, plan set (document + PDF), spec book (document + PDF, optional), sheets used, look (neutral / appel), source (build / import), status Draft → Reviewed, shared with the client (yes/no), archived, who/when made, changed, reviewed, shared | "Made Up Cottage study" · plans.pdf · Reviewed by Oscar | `walkthrough_models` columns | C1; our staff's ids C2 | Staff as above (client: title and project name only) | Owner/admin/office: `walkthrough_save`, `walkthrough_set_status`, `walkthrough_share` (Reviewed only), `walkthrough_archive`, `walkthrough_delete` (Drafts only). Saving a change puts a Reviewed walkthrough back to Draft and stops the sharing | As above. **A Draft nobody changed for 90 days is archived** (hidden from lists, kept in our storage, restorable; `walkthrough_retention`, daily, service role). Moving archived drafts to Dropbox is a later option, not built |
| Build notes: scale used, sheets, guesses, Claude's questions, check results, warnings | "Scale 1/4\" = 1'-0\" from the note" · "Bed placed by guess" | `walkthrough_models.meta`, `.warnings` | C1 | Staff as above; **never clients** | As above | As above |
| AI spend per build: calls, input/output tokens, cost (also added to the company's assistant usage log and monthly budget) | 3 calls · 41,200 / 6,900 tokens · $0.30 | `walkthrough_models.ai_*`; `assistant_usage` | C1 | Staff as above (usage log: owner/admin, as §8i) | `walkthrough_ai_spend` (owner/admin/office, through the AI function as the signed-in person) | With the walkthrough; usage log as §8i |
| Plan set and spec book PDFs uploaded on the Walkthroughs page | plans.pdf, specs.pdf | A new Hub document on that project (bucket `hub-files`, not money) — the normal Documents upload | C1 | As Hub documents (§8, §8w) | Owner/admin/office | As Hub documents |
| **Sent to the AI provider (Anthropic) during a build**, as the signed-in person through the `walkthrough` Edge Function: (1) a picture of each floor-plan sheet used (≤ 1600 px JPEG, rendered in the browser; the title block is **not** blanked: owner 2026-12-09 "not totally necessary"), (2) the text found on it (room names, tags, dimension strings, scale note) and a numbers-only summary of the shapes, (3) if a spec book is attached: only the text of its pages about finishes, fixtures, appliances, cabinets and flooring (≤ 30,000 characters, C3 numbers masked), (4) the rules. **Not sent:** the PDF files, other sheets, estimates or money, people's names or emails, our records | A2.1 picture, "KITCHEN", "09 30 00 Tile: porcelain 12x24" | Anthropic API (§7) | C1 | Anthropic, per its API terms (Needs input 3) | The office person's build | Not stored by us beyond the build notes and the usage numbers |

- **Spend limits:** a build stops at **$10** of AI use (`walkthrough_ai_check` / `walkthrough_ai_spend`; the page says so and keeps what was built so far), and the company's monthly assistant cap (Settings → Assistant) applies too. The model is the company's assistant model. Logs hold counts only.
- **Building** reads the PDF in the person's browser (pdf.js, served from our own site); **viewing** uses three.js served from our own site (`/vendor/three-0.160.0/`, MIT). Neither is a new outside service.
- **Tested:** `supabase/tests/walkthroughs.sql` (signed out, field assigned / unassigned, client, sub, architect, another project's client, other company, spoofed company, plan set from another project / money document / other company, oversize and C3, Draft never shared, edit unshares, archive, delete Reviewed refused, $10 cap, usage log, retention archives and never deletes, cascade with the project, the sync-key import), failing-then-passing checked; `estimator.sql` updated for the new read rule; browser: `scripts/rehearsal/walkthrough.cjs` (every role, phone / iPad / desktop, the disclaimer, a build with the fake model, archive).

### 8x. Speed: browser copy of Hub lists, photo previews, cached page code (2026-12-09, owner complaint "way too slow") — `0031_hub_photo_previews.sql` (functions only; **owner OK 2026-12-09**)

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Browser copy of the Hub lists the person opened (the same answers `/api/hub/read` gave them: projects, invoices, punch… with field staff's money already removed by the database), shown at once on the next visit and then replaced by fresh data from the server | `projects/200-aspen/punch` → 22 items | The person's own browser: IndexedDB `ub-hub`, key `<user>:<company>:<role>:<money switch>|<list>` (`src/hub/shim.ts`) | Up to **C1-financial** for owner/office (what they already see); **loan numbers are never kept** (removed before saving); no C3 payment images (files are not copied, only their ids) | Only that browser profile; a copy kept for another person, company, role or money setting is never shown and is deleted 4 s after the Hub opens | The Hub page in that browser | 14 days unused; **deleted when the sign-in page shows (sign-out or session ended)**. Guests and portals: never kept |
| Which lists to ask for first | `projects/{p}/invoices` (names only, no data) | `localStorage` `ubh-pre:<scope>` | Internal | That browser | The Hub page | Deleted with the copy above |
| Photo previews (≤ 512 px JPEG, no camera/GPS data) of Hub photos | `<photo id>.thumb.jpg` | Bucket `hub-files`, listed in `hub_files` with **the photo's own money setting** | Same as the photo (C1 / C2 people in photos; previews of money photos stay office-only) | Anyone who may open the photo: `/_blob/<photo>?s=t` checks the photo, then sends the preview if that person may also see the preview (else the photo). Guests and portals always get the photo itself through their own checks | New uploads: the uploader's browser (same upload rules as the photo). Photos already stored: `scripts/hub-thumbs.mjs` with the sync key (`hub_sync_thumb_todo`, `hub_sync_thumb_add`; attack tests `supabase/tests/thumbs.sql`) | Kept with the photo |
| Hub page code | ~~`/hub/a/hub-office.<hash>.js`, signed-in staff, `private`~~ **changed by speed step 1, see §8ae:** one file `/hub/a/all-<parts>.<hash>.js` | Browser and Netlify CDN cache (`public, immutable`) | Code only, no data (names, company and per-person settings come with the page) | Anyone with the address (it is the same for every company) | Built with the site | 1 year |
| Next.js code files | `/_next/static/*` | Browser and Netlify cache (`public, immutable`, `scripts/deploy.sh`) | Public code | Anyone | Built with the site | 1 year |

- On a shared device the Hub copy stays until someone signs out there or 14 days pass; sign out on shared devices.
- Speed step 2 (§8ao) adds saves made with no signal (`outbox` in the same database), with the same scope, wipe and expiry.

### 8y. Time clock "Other location" — `0032_time_other_location.sql` (owner request 2026-12-09, **schema rows approved by the owner 2026-12-09**)

Owner: "sometimes they might be somewhere that is not a project … type in the location they're at." In the job picker
(Time page and the Hub clock panel) a person can choose **Other location…** and type where they are (2–120 characters,
one line). It is stored on the time entry with the reserved job id `_other`; it is never a Hub project, never billed on a
draw, and has no job-site pin.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Typed place for time not on a project (`project_ref = '_other'`; the same text is kept in `project_name`, so every screen and export shows it) | Home Depot Montrose · shop · office | `time_entries.other_place` (+ `project_name`) | **C2** (where a named person was during paid hours). **C3 refused**: bank, card, routing, SSN/EIN numbers are rejected (`private.no_c3`, function and table check) | Same as the entry (8d): the person and owner/admin/office (RLS unchanged). Foremen see a crew member's **current** place on the crew board, as they see the current job (`time_crew`), nothing older. Not coworkers, clients, subs or other companies | The person via `time_clock_in` / `time_switch` / `time_add_stop` (new last argument `p_place`); a foreman (or owner/admin/office) for the crew via `time_crew_in` (same `p_place`, same place on each entry, owner answer 2026-12-09); office via `time_correct` / `time_add`. No direct table writes. Required when the job is `_other`, refused otherwise (table check) | Same as the entry: **3 years** (wage records). It is not GPS, so the 1-year location erase does not apply; the GPS reading at the tap (if any) is erased after 1 year as before |
| GPS flag for an Other entry | `no_pin` (or `no_location`) | `time_entries.in_flag` / `out_flag` | C2 | as 8d | Database (`site_check`: no pin exists for `_other`; never `off_site`) | as 8d |
| "Not on a project" hours on the draw panel: person, day, place, hours of the same people who worked on that project in the period | Ana R. · 12/09 · Home Depot Montrose · 0.75 h | Read live by `/api/hub/draw-labor` (owner/admin/office only, 403 otherwise) | C2 | Owner, admin, office (panel only; not on the client sheet or PDF) | — (read only) | **Not stored**; never priced or added to the draft |

- The place is **not kept on the phone** (the "last job" memory on the device stores only real job ids; owner OK 2026-12-09).
- Owner answers 2026-12-09: workers type any place, there are no categories, and the office decides what to do with those
  hours ("Not on a project" list unchanged). Other hours are normal paid wage hours, kept 3 years. A foreman may clock
  the crew in at Other: the crew screen has the same "Other location…" choice and place box, one place for everyone picked.
- Shown in: Time page (clock, my weeks), the Hub clock panel and Today tile, Home "On the clock now", foreman crew board,
  time/review (lists, Needs a look, edit form), payroll CSV ("Other location (not a project): …"). The client hours report
  is per project, so Other time never appears there.
- Clock-out reminders (8h) say "Still clocked in at <place>", built at send time and end-to-end encrypted, as for a job.
- No new table, policy, bucket or third party.
- Tested in `supabase/tests/time_other.sql` (table shape, bad values incl. control characters and C3, a place on a real
  project, foreman crew clock-in at Other (same bad values refused, not the office or another company's worker, stored
  with `no_pin`, logged), `_other` through job pins, a Hub record using the reserved id, other company, coworker,
  foreman and anon reads, direct writes, office correct/add) and `scripts/rehearsal/time.cjs` (phone in Spanish: Other,
  too-short place refused, stored with `no_pin`, Home and review show it with its tag, draw-labor lists it as not on a
  project and stays 403 for field; a foreman clocks a worker in at Other from the crew screen). Failing-then-passing: the suite fails on the migrations before 0032.

### 8z. One Estimate / Takeoff page, proposals linked to a takeoff, All Projects lists (owner request 2026-12-09) — no schema change, **approved by the owner 2026-12-09 on this row**

Owner: "Estimates and proposals on the one page, and then I can link them to a project and a specific takeoff, or the both
of them." A proposal (the Hub's `projects/<id>/estimates/<id>` record) always belongs to one project (its path, as today);
it can now also name one takeoff of that same project.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Takeoff a proposal is linked to (optional) | `2f0c…-uuid` (a `takeoffs.id`) | `takeoffId` inside the proposal record (`hub_docs.data`, path `projects/<id>/estimates/<id>`) | **C1** (business; an id, no personal data) | Same as the proposal: people who handle money (the estimates collection is money, `hub_read`); never field staff without the switch, clients, subs or other companies | Money people through `/api/hub/write` → `hub_write` (the Hub's own write path, same checks and history), from `/hub/estimate`; the Hub's own proposal form keeps it when it saves (page fix `estimate-keeps-takeoff-link`) | Same as the proposal record (§8); copied to the Projects artifact by the two-way sync like every other field. If the takeoff is deleted the id simply points nowhere and is not shown |

- **New project** on `/hub/estimate` writes the same project record as the Hub's own Add a Project (name, address, type,
  empty lender/loan fields, default budget categories) through the same `hub_write` path; nothing new. There is no project
  status/stage field in the Hub, so an estimate-only project is not marked as such (none invented).
- **The takeoff drop zone** ("Upload plans (PDF)" on `/hub/estimate`, owner OK 2026-12-10, §8ai) can create a new-bid project
  the same way (same record, same `hub_write` path; name and address prefilled from the PDF's file name and editable), and
  then runs `project_for_hub` (0016) so its website project exists too (status **active**: owner OK, new bids show as normal
  projects). Owner / admin / office only (the database refuses `project_for_hub` creation for anyone else). No new field.
- **All Projects lists** in the Hub (`src/hub/allprojects.ts`) only show records the page already loads; Company View now
  also loads each project's Plans & Documents (same `hub_read` rules: a document's change-order cost is never sent to
  people without the money switch). Amounts are shown only to people who handle money. Nothing is stored.
- No new table, policy, bucket or third party.

### 8aa. Translation of typed text, Spanish ↔ English (owner request 2026-12-09) — **approved by the owner 2026-12-09** (`docs/plans/translation.md`) — `0033_translations.sql` (built 2026-12-09, not deployed)

| Data | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|
| Translated copy of text someone typed (message, punch title/description, time note, schedule note from clients/subs, RFI subject/question/answer, guest photo caption): company, record path (`msg/…`, `time/…`, `gnote/…`, `hub/projects/<p>/(punch\|rfis\|guestphotos)/<id>`), field, target language (en/es), source language, SHA-256 hash of the original, translated text, unsure phrases with their possible meanings, who asked first (`created_by`), who last fixed it (`corrected_by`), time | `text_translations` | Same class as the original text (C2 at most; C3 masked before translating, never stored) | Staff of the company who can read the original record right now (RLS re-runs the record's own check: chat member/oversight, own time entry or manager, note author or project staff, Hub record visibility); never other companies, guests, or anyone after 1 year | Only through `translation_save` (the `translate` Edge Function as the signed-in reader: re-checks access, refuses the reader's own text and stale hashes, company switch must be on) and `translation_fix` ("Fix translation": anyone who can read the original). No direct insert/update/delete | Deleted with the original record (trigger on delete of messages, time entries, schedule notes, Hub records; and when a message is deleted or removed); anything older than 1 year is hidden at once and deleted on the next save |
| Company word list for translations (crew term → meaning, e.g. "tablaroca" → "drywall"), who added it, when | `translation_terms` | C1 | Staff of the company | Owner/admin/office (`translation_term_add` / `_remove`; up to 300 words; from "Fix translation" or Settings → Assistant) | Until removed |
| Company switch "Translate what people type" (default **off**) and the translation model name (configuration, like the assistant's) | `assistant_settings.translate_on`, `assistant_settings.translate_model` | C1 | Staff (through `translation_config`) | Owner/admin (`translation_set`, Settings → Assistant) | With the company |
| Per-person switch "Translate what others write" (default on) | `user_preferences.prefs.translate` ("off" turns it off) | C1 | The person | The person (My settings) | With the account |

Third party: the Anthropic API (the assistant's provider, `ANTHROPIC_API_KEY`) receives only the texts being translated (C3 masked with the assistant's `mask.ts`), the target language and the company word list: no names, record ids or company name. Cost counts toward the assistant's monthly budget (`assistant_usage`). Logs hold counts only, never text.

### 8ab. Supplier materials: one row per job per supplier (owner request 2026-12-09) — no schema change, **approved by the owner 2026-12-09 (rows and import)**

Plan: `docs/plans/supplier-materials.md`. Each supplier invoice (Builders FirstSource from the newest statement; Ace
Hardware, Fuel Express, Bruin Waste Management, Viking Rentals, England Fence from unpaid QuickBooks bills) becomes its
own record on its project, with its file; screens group them into one row per job per supplier. Written only by
`scripts/supplier-import.mjs --apply` after the owner OKs the dry-run report (production refused without
`SUPPLIER_IMPORT_OWNER_OK=yes`). EAS Framing is never imported (Ultra payroll, not a supplier or A/P bill).

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Supplier invoice record: vendor, invoice #, date, amount, due, paid amount/date, notes, plus `supplierGroup`, `rollup`, `supplierSource` {kind statement: statement date, job name, sales order # / kind quickbooks: bill id, vendor name / kind email: job name (invoice emailed after the statement)}, `supplierHash`, `supplierSeen` (date of the document behind the balance: statement as-of / QuickBooks read / invoice date), `apOn`/`apAmount`/`apDue` or `apOff`, `billStatus` (paid/open = billed to the client, from the sent draw that covered an invoice dated before the project's last sent draw), `supplierIgnored` / `supplierIgnoredReason` / `supplierIgnoredOn` (owner 2026-12-09 "ignore anything past 60 days": dated more than 60 days back, rolling, with nothing owed; reversible flag, the record is kept) | Builders FirstSource #9000001 · 11/18/2026 · $375.25 · job SAMPLE CABIN | `hub_docs` `projects/<id>/invoices/sup-<supplier>-<#>` (existing money collection) | **C1-financial** (business; no personal data) | As invoices: money people only (`hub_read`); never field staff without the switch, clients, subs or other companies | The import through `hub_sync_write` (version-checked; skips records a person changed); people through the page as any invoice | As any invoice record; copied to the Projects artifact by the two-way sync |
| Invoice file: the picture of the invoice cut from the statement PDF, or a page picture of the supplier's invoice email (Gmail, read-only download; only invoices for each project's next draw need one) | `sup-bfs-9000001.png` | Existing `hub-files` bucket, attachment kind `invoice` on that record (`hub_sync_files` + `hub_mark_stored`) | **C1-financial**; a ship-to address on a page can name a client's job address (C2) | As the record's files (`/_blob/…`, same checks) | The import | With the record |
| Unpaid Bills roll-up `ops/supplierbills`: as-of date, suppliers, rows {supplier, project name/id or Other jobs label, owed, count, items {record id/path, invoice #, date, due, amount, owed, seen (date of the document behind it), file id, file type}}, `settled` {per invoice that came off as paid: supplier, invoice #, amount, document date, why} (so a replayed original can't put it back; no bank/card data), source, importedAt | Builders FirstSource · 200 Sample Rd · $1,575.75 · 2 invoices | `hub_docs` `ops/supplierbills` (ops record; read by the Unpaid Bills route like the A/P sheet) | **C1-financial** | Same as Unpaid Bills (money people) | The import | Replaced at each full (statement) import; nightly runs (`--merge`, 2026-12-16) add new invoices to it and keep the rest |
| Supplier job table `ops/supplierjobs` (2026-12-16; no schema change): supplier names + name-matching patterns, rules that turn the job / PO / ship-to written on a supplier invoice into a Hub project name or an Other jobs label, optional per-supplier hold note (owner question open), updatedAt. Read by the nightly supplier import (`scripts/supplier-import.mjs --jobs hub`), which starts from a fresh clone with no local copy | `{suppliers:[{name:"Ace Hardware", match:"\\bace\\b", hold:"…"}], statementJobs:[{match:"^225\\b", project:"225 N Willow"}], noJob:"Shop / no job"}` | `hub_docs` `ops/supplierjobs` (ops record) | **C1-financial** (job names can name clients, e.g. a residence name); no amounts, no C3 | Same as Unpaid Bills (money people; `ops` is refused to field without the switch, guests and portals) | The import with the sync key (`--save-jobs`, production needs `SUPPLIER_IMPORT_OWNER_OK=yes`); money people could also overwrite it through `/api/hub/write` like other `ops/*` records | Until replaced; history in `hub_changes` |

- Screens only read these: `src/hub/invoicelist.ts`, `src/hub/bills.ts` (+ `src/app/hub/bills/route.ts` merge), draw
  draft (`src/hub/drawdraft-core.ts` / `drawdraft.ts`: each invoice a line, all its `invoice` pages in the backup PDF).
- The owner's job table (`scripts/supplier-jobs.json`) and the dry-run reports hold real job names and amounts: kept
  out of git (`.gitignore`), only on the office machine running the import.
- No new table, policy, bucket or third party. QuickBooks and Gmail are not called by the app or the import (read-only
  exports prepared by hand).
- The dry run reads the Hub's draws read-only (status and requested date per project, via `hub_sync_get`) to find each project's last draw that went out; nothing is stored from it.
- **Tested:** `scripts/supplier-import.test.mjs`, `scripts/drawdraft.test.mjs` (supplier block), rehearsal
  `scripts/rehearsal/supplier-materials.cjs` (made-up data).

### 8ad. Hub hardening after the 2026-12-09 stress test (owner "yes to all", 2026-12-09) — `0034_hub_hardening.sql` — **awaiting owner OK on these rows**

Plan in plain words: `docs/plans/hub-hardening.md`. **No new personal data, table, field, bucket or third party.**
Only checks on data the Hub already stores, one extra answer column, and storage rules (a guest's own unfinished upload; removing forgotten objects).

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Record version sent back to the page (already stored since 0004; now also returned by `hub_read`, and by `/api/hub/read` as `v`) | `{id: "p7", data: {…}, v: 18342}` | `hub_docs.version` (existing column); held in the page's memory only (not in the browser copy of §8x) | Internal (a change number) | Exactly who can read the record already (`hub_read`: company staff; money records only for money people) | The database (each change's number) | As the record |
| Versioned website saves: the page sends the version it read; a save based on an older version is refused (HTTP 409) and the page shows the other person's version with "Re-apply my change" / "Keep their version" | Tab B's notes vs tab A's notes on the same punch item | `hub_write_checked` (new function, same permission rules as `hub_write`); nothing new stored — the change log `hub_changes` keeps each save as before | Same as the record | — | Staff through the page (`/api/hub/write` with `base`); scripts keep using `hub_write` / `hub_sync_write` | — |
| Conflict code: a stale write is refused with SQLSTATE `PT409` (HTTP 409 at once), never `40001` (bug D: the database API retried 40001 forever) | sync / hub-attach / hub-notes / website writing over a newer version | `private.hub_apply` (re-created; same as 0026 plus the checks below) | — | — | — | — |
| Amount and date checks on every Hub write (website, assistant approvals, client/sub uploads, two-way sync): `amount`, `paidAmount`, `apAmount`, `coAmount`, `requestedAmount`, `fundedAmount` must be blank, a number, or a number written as text, between −$50,000,000 and $50,000,000; `date`, `endDate`, `start`, `finish`, `expires`, `invoiceDate`, `dueDate`, `due`, `paidDate`, `requestedDate`, `fundedDate`, `identified`, `noticeDue`, `apDue` must be blank or a real date `YYYY-MM-DD` (a time after it, or a month alone `YYYY-MM`, also allowed). Only the fields a save changes are checked; records already holding a bad value stay readable and editable | `"amount": "abc"` → HTTP 400 "That amount isn't a number or is too large (amount)…" | `private.hub_values_check` inside `private.hub_apply`; project records `projects/<id>/<list>/<id>` only | C1-financial (existing money fields) | — | — | — |
| Upload content check: the website reads back the first 4 KB of each Hub upload **as the uploader** (one-minute storage link made with their session) and compares it with the registered type and file name; a mismatch is refused (HTTP 400) and the staff upload removed. The bytes are not kept or logged | A text file named `photo.jpg` sent as `image/jpeg` → refused | `src/lib/upload-check.ts` + `src/lib/file-sniff.mjs` in `/api/hub/upload` and `/api/guest/upload`; `scripts/hub-attach.mjs` checks email attachments the same way | Same as the file (C1/C2) | — | — | Nothing new kept |
| A client's or sub's own unfinished upload (so the website can check its first bytes as them) | their `photo.jpg` before "done" | Storage rule "hub guest read own pending upload" on bucket `hub-files` (same test as their upload rule 0020: registered by them, not finished, guest of that company) + `guest_upload_pending(project, file)` (company, name and type of their own unfinished upload; nothing for anyone else) | C2 (their photo) | **Only the person who uploaded it**, only until it is finished; after that the share rules (0019) apply as before | The uploader | Unfinished uploads as before |
| Removing a file that no record points to any more (a refused upload, a removed attachment): staff can now actually delete the leftover object. Before, the 0004 delete rule never matched (storage deletes also need a read rule), so such objects stayed in storage; and its "no record" test ran under the person's own row rules, so a money file's object looked forgotten to field staff | the refused fake `photo.jpg` is deleted from storage | Storage rules "hub staff remove forgotten read" (new) and "hub staff delete forgotten" (re-created) on bucket `hub-files`, both through `private.hub_object_forgotten(name)` (checks ALL file records, not only those the person can see) | Same as the file | Staff of that company, live Hub, **only objects with no file record** (nothing a record points to, money or not) | Staff (the upload and forget routes) | Leftover objects are now removed instead of kept |
| Bucket `hub-files` allowed types (repeated from 0020, unchanged list: photos, PDF, video, Office, CSV/text, DWG/DXF; never HTML/SVG/scripts) | — | `storage.buckets.allowed_mime_types` | — | — | Migration | — |

- **Tested:** `supabase/tests/hub_hardening.sql` (stale write → PT409; versioned saves; bad amounts/dates refused with
  22023 on the website and sync paths, good ones accepted, stored bad values still readable; other company and
  signed-out refused; guest read rule present; bucket list; a forgotten object is removable by staff only, never by the
  other company, and a money file's object is neither visible nor removable for field staff), `src/lib/file-sniff.test.mjs`, rehearsal `abuse.cjs`
  (server-side amount/date refusals, 409 at once, same-field dialog both ways, fake `.jpg` via the API), `uploads.cjs`
  (client's fake `.jpg` via the API), `attach-e2e.mjs` (fake `.jpg` email attachment skipped).
- **Deploy order does not matter:** the website falls back to the old unversioned save when `hub_write_checked` is
  missing, reads no `v` from an old `hub_read`, and skips the guest byte check when `guest_upload_pending` is missing.
  The staff byte check needs nothing new. Old website code keeps working on a database with 0034 (`hub_write` and the
  `doc_id`/`data` columns of `hub_read` are unchanged).

### 8ae. Speed step 1 (owner OK 2026-12-09, "yes" to the speed fixes) — `0038_hub_read_many.sql`, `0039_costbook_read_speed.sql`

**No new personal data, table, field, bucket or third party** (one third party removed: Google Fonts, see §7). The same
people read the same rows as before; what changed is how many requests it takes and what browsers and the CDN cache.

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Many Hub lists in one database call (was one call per list, ~130 per Hub load) | `{"projects/p7/punch": [{id, data, v}]}` | `public.hub_read_many(company, parents[])` (security definer; access checked once with `private.is_staff` / `private.can_money`) + `private.hub_view_as(money, parent, data)` (= `hub_view` with the money switch passed in). Used by `/api/hub/read`; falls back to `hub_read` per list until 0038 runs | Same as `hub_read` (up to C1-financial) | Exactly who `hub_read` lets read each list (tests compare the two for every role) | — (read only) | Nothing stored |
| Photo and preview links for a whole screen in one call (Photos tab, project covers on Home): which object to sign for each file id, then one storage call signs them all for 1 hour | `{"<file id>": "https://…/hub-files/…?token=…"}` | `public.hub_file_links(company, ids[], thumb)` (**security invoker**: `hub_files`' own read rule decides every row) + `src/lib/blob-links.ts`; `/api/hub/read` (`links`) and `src/lib/hub-summary.ts` | Same as the file (C1/C2; money files C1-financial) | Same as `/_blob`: company staff; **field staff without the money switch never get money files**; guests and portals get no links (they keep `/_blob` with their own checks); another company or signed-out: nothing | — (read only) | Nothing stored on the server |
| Browser copy of those signed links (so a photo seen once is not asked for again) | `ubh-lnk:<scope>` → `{<file id>: [link, time]}` | The person's own browser, `localStorage` (`src/hub/shim.ts`), per person/company/role/money scope like §8x; other scopes' keys removed when the Hub opens | Links to files the person may open (each link works for 1 hour for anyone holding it, as `/_blob` redirects already did) | That browser profile | The Hub page | **50 minutes** (links expire at 60); **deleted when the sign-in page shows** |
| Cost book read rule checked once per query instead of once per row | — | `private.my_staff_companies()` (security definer, the caller's own company ids) used by the read policies of `cost_items`, `cost_observations`, `cost_unit_aliases` (0039; same people as 0036's `private.is_staff`) | — | Unchanged (staff of the company) | — | — |
| Cost Book rows a page at a time (the page used to receive the whole book, ~4.9 MB) | `/hub/costbook/rows?tab=rates&q=2x6&page=1` → 60 rows | `src/lib/estimator/book-query.ts`, `src/app/hub/costbook/rows` (same access checks as the page; the same per-company, per-money-switch book the page used) | C1-financial (prices, as before) | Unchanged: staff of the company once 0036 runs; never Labor/Sources/Defaults for staff without the switch | — | Not stored (`private, no-store`) |
| Hub page code: one bundled file per role combination, the same for every company | `/hub/a/all-0jeds.<hash>.js` | Browser and Netlify CDN (`public, immutable`, 1 year) | Public code: **no data**; checked by `scripts/security-scan.mjs` (no keys, emails, phone numbers) and rehearsal `routes.cjs` (no company, person or project names) | Anyone with the address | Built with the site | 1 year |
| Fonts (Archivo, IBM Plex Sans/Mono, Poppins), favicon, background picture | `/fonts/archivo-latin.e3a28eade2.woff2` | Our site, `public/` (long cache) | Public | Anyone | Built with the site | — |

- **Tested:** `supabase/tests/hub_read_many.sql` (same rows and versions as `hub_read` for owner, office, field with and
  without the switch, other company, stranger, signed out), `supabase/tests/hub_file_links.sql` (attack tests: field
  without the switch gets no money file, guest/other company/stranger/signed out get nothing, preview only when stored
  by the photo's uploader or the sync, at most 1,000 ids; fails if the function is made security definer or trusts any
  preview), `supabase/tests/costbook_policy.sql` (for every user, the rows each policy shows equal the old
  `is_staff` rule's; sub guest, anon and a stranger see none), `src/lib/estimator/book-query.test.mjs`, rehearsal
  `costbook.cjs` (rows route: refused before 0036 for field without the switch, none of the book for guests, another
  company or signed out) and `routes.cjs` (public code file has no names).
- **Deploy order does not matter:** without 0038 the website reads list by list and photo links come back empty (the
  page uses `/_blob` as before); 0039 only changes how the read rule is written (run after 0036).

### 8af. Change orders for the field crew and subs, without prices (owner request 2026-12-08) — `0041_change_orders_field.sql` — **approved by the owner 2026-12-09 (plan and rows)**

Plan in plain words: `docs/plans/change-orders-field.md`. **No new table, bucket or third party; no new personal data, no C3 data.**
Owner answers 2026-12-09: approved change orders only; owner, admin and office tick "Affects:"; a "new" number on the menu entry only (no phone notification).

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| `affects`: list of sub portal ids a change order affects (at most 50; each must be a sub portal of the same company) | `["5c1e…", "9a02…"]` | on the change order record `projects/<id>/changeOrders/<id>` (`hub_docs.data`) | Internal (ids only) | Money staff, like the rest of the change order (the record stays money); the database uses it to pick which subs see the record | Owner / admin / office only (trigger `hub_docs_co_affects`: anyone else, a sub, another company or a bad list is refused; a save without `affects` keeps the stored list); two-way sync only with a valid list | With the change order |
| The no-price change-order view: number, "what changed" (up to 500 characters), "Signed", signed date, date found, "work started", and the Plans & Documents records of type "Change Orders" with that number (title, revision, date, files the person may open) | `{number: "3", description: "Move kitchen wall 2 ft", approvedOn: "2026-12-03", docs: […]}` | Built on request by `co_field_list` (staff) and `co_portal_list` / `co_portal_list_as` (subs; "Open as them"); nothing stored. **Never** amount, notes, totals, markup, budget lines or the change order's own attachments | No new data | Staff of the company (field crew included), approved change orders only; a sub only for approved records whose `affects` lists its portal, on projects shared with it; clients, architects, other subs, other companies and signed-out people get nothing | — (read only) | Not stored |
| A sub's portal menu gets a "Changes" screen | `{screen: "cofield", mode: "all", fields: []}` | `private.portal_menu` (re-created: the 0024 rows plus this one, sub portals only) | — | The sub | — | — |
| Subs never get the amount on the 0024 Change Orders screen any more (even if it was ticked) | — | `private.hub_role_field_ok` (re-created: page `hub-changeorders`, role `sub`, field `amount` → refused) | — | — | — | — |
| Sub portals offered in the "Affects:" picker (company or person name, trade, number of people) | `{id: "5c1e…", name: "Peak Plumbing", trade: "Plumbing", people: 2}` | `co_affects_options` (owner / admin / office only) | Business contact (already stored) | Owner / admin / office | — | Not stored |
| Which signed changes this device has shown (the "new" number on the Changes menu entry) | key `ubp-cof-seen:p7`, value: record id, signed date and a short hash of "what changed" per change order (never the text) | The person's own browser (localStorage; in "Open as them" kept in memory only) | Internal | That person on that device | The page | Until the browser storage is cleared |

- **Tested:** `supabase/tests/co_field.sql` (who may set Affects across `hub_write`, `hub_write_checked` and new change
  orders; bad lists refused; a save without Affects keeps it; field list approved only, with no amount, notes, markup,
  budget or priced number through `co_field_list`, `hub_read`, `hub_changes_since`, `assistant_search`,
  `assistant_get`, `assistant_history`; another company refused; each sub sees only its own change orders and never an
  amount through any portal read; client, deleted portal and other company see nothing; "Open as them"), the automatic
  probe in `attacks14.sql`, and rehearsal `scripts/rehearsal/change-orders.cjs`.
- **Deploy order does not matter:** before 0041 runs, `/api/hub/cofield` and `/api/portal/cofield` answer `{off: true}`
  (function missing) and the page keeps the Changes tab and the "Affects:" picker hidden; a sub's portal menu has no
  "Changes" screen until 0041 adds it. Old website code keeps working on a database with 0041 (no function it uses
  changed shape; a change order saved without `affects` keeps its list).

### 8ag. Daily logs and client updates (owner request; plan `docs/plans/daily-logs.md`) — `0042_daily_logs.sql` — **approved by the owner 2026-12-09 (plan, rows and the NWS row; "yes, build all of it")**

Kept **out of the Hub record store** on purpose: a log needs a lock after sign-off, append-only notes and a 7-year
life; the Hub's change history keeps 1 year (§8b). **No C3** (`private.no_c3` on every typed text) and **no money
field** anywhere on a log or an update. EAS Framing is our payroll crew (owner rule): refused as a "sub on site",
typed or picked, and never offered in the sub list. Every write goes through database functions (`daily_log_*`,
`client_update_*`); people get read-only table access under the rules below, and nobody (owner included) can write a
table directly.

"On the job" = owner / admin / office (every project), or field staff assigned to the project on the website
(`project_assignments` through `projects.hub_ref`) **or who clocked in on it in the last 30 days** (assumption
recorded in the plan §8: foremen move between jobs faster than assignments are kept up to date).

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Log header: company, Hub project id, date, state (draft / submitted / signed off), version, started / submitted / signed-off by (id + name copy) and when, last change by / when, linked change-order record id | `103-granite-ridge · 2027-03-14 · signed_off · Nicole 3/15 9:02` | `daily_logs` (one row per company + project + day; never "Other location", never a future day) | C1 | People on the job (table rule `private.dl_on_project`, and `daily_log_get`) | Field on the job and managers until sign-off; sign-off by owner / admin / office only. **Locked after sign-off** (trigger `dl_lock`: every field frozen for every writer, the database owner included; the change-order link can be set once) | 7 years after the project closes (decision 3); deleting a signed-off log is refused while the company exists |
| Work done (≤ 4,000 chars), phase (≤ 120) | "Set trusses east side" | `daily_logs.work_text`, `.phase` | C1 (may name people) | As the log | As the log | With the log |
| Subs on site: name, head count (0–200), note (≤ 200), Hub sub-directory id | `Peak Plumbing · 2 · rough-in` | `daily_logs.subs` (≤ 30) | C1 | As the log | As the log; EAS Framing refused | With the log |
| Inspections and deliveries: calendar event id, kind, title, result, note | `Framing inspection · passed` | `daily_logs.events` (≤ 30) | C1 | As the log | As the log. At submit and sign-off an inspection result also goes on the calendar event (passed → done, failed → failed; owner answer 7) through the Hub's one write path when the person may edit the calendar | With the log |
| Visitors: name, company, reason (≤ 120 each) | `Ivy Inspector · City · framing` | `daily_logs.visitors` (≤ 20) | **C2** | As the log (never sent to the AI) | As the log | With the log |
| Delay / problem: reason (weather, decision, inspection, material, sub, access, other), note (≤ 500), "could cost time or money" | `weather · wind stopped roof crew · yes` | `daily_logs.issue` | C1 | As the log (never sent to the AI) | As the log | With the log |
| Weather on the log: summary copied at sign-off, the foreman's note (≤ 300), "weather stopped work" | `Sunny 71/44 °F, KDEN` | `daily_logs.weather`, `.weather_note`, `.weather_affected` | C1 | As the log | Database at sign-off; note / flag as the log | With the log |
| Crew left off by the foreman (people ids), names typed by hand (no hours) | `[uuid]`, `[{name: "Luis (no phone)"}]` | `daily_logs.crew_off`, `.crew_typed` (≤ 60 / ≤ 30) | C1 | As the log | As the log; **hours can't be typed** | With the log |
| Photo ids of the day, up to 6 starred for the client | 6 ids, 2 starred | `daily_logs.photo_ids`, `.starred` (≤ 60 / ≤ 6) | C2 (people may appear) | As the log; the files keep their own Hub rules | As the log; only stored, non-money photos of **this** project's Site Photos or client/sub uploads | With the log; files stay in `hub-files` |
| **Crew snapshot**: person id, name copy, work chips, **minutes that day**, approved yes/no, number of shifts | `Ana R. · framing · 480 · approved` | `daily_log_crew` (copied from `time_entries` at submit and again at sign-off; never typed) | **C2** (hours worked by a named person) | **Per-person minutes: owner / admin / office only** (table rule `is_manager`). Field on the job get names, work chips and the crew **total** only, from the functions | Database only | 7 years with the log (longer than the 3-year time records; owner answer 4) |
| Notes after sign-off: text (≤ 2,000), why (≤ 300), author id + name copy, when | "Two more sheets of OSB came at 4 pm" | `daily_log_notes` | C1 | As the log | Field on the job and managers, **add only**: update and delete refused for everyone (trigger), except when the log or the company is deleted | With the log |
| Automatic weather per job per day: status (ok / retry / unavailable), summary (conditions, °F high/low, precipitation, wind, NWS station id + name, observation count, fetched at), tries | `ok · {cond: "Light snow", hi: 31, lo: 18, station: "KTEX"}` | `daily_log_weather` | C1 | Nobody directly (no table access); shown on the log through `daily_log_get` | The weather job only (service key: `daily_log_weather_put`), one retry, then "Weather not available" | With the company (one row per job-day) |
| What the weather job is given per job-day | company id, Hub project id, day, **pin rounded to 2 decimals (~1 km)** | `daily_log_weather_todo` (service key only) | C1 | The weather job | — | Not stored |
| Client update: project, days covered (≤ 31), title (≤ 120), text (≤ 4,000), photo ids (≤ 12, stored, non-money, this project), state (draft / published / withdrawn), "AI draft", version, written / published / withdrawn by (id + name copy) and when | "Second floor framed" · 3 photos · published by Nicole 3/15 | `client_updates` | C1 (shared with the client) | Drafts: owner / admin / office. Published: those, field on the job, and portal people of **that** project whose portal has the **Updates** screen on (clients, architects, "other"; **never subs**: the screen can't be switched on for a sub portal). Withdrawn: office only. Portal people get title, text, days, photos and the published date only (no names, state or version) | Owner / admin / office only (write, publish, withdraw; field and guests can't). Published text is frozen (trigger); "withdraw" keeps the record of what was shown and when; only drafts can be deleted. Publishing clears "AI draft" | While the project's portal exists + 7 years |
| Journal day (`0059_project_journal.sql`, plan `docs/plans/project-journal.md`, owner OK 2026-12-23): project, day, state (shared / held / withdrawn), the approved text (≤ 1,000), photo ids (≤ 12, that day's stored, non-money site photos), which photos the day had then, weather (word + high), approved / withdrawn by (id + name copy) and when | "Framed the north wall." · 3 photos · Sunny, high 41° | `project_journal` | C1 (shared with the client; photos C2) | The table: owner / admin / office only. A **shared** day: portal people of **that** project whose portal has the **Updates** screen on (now shown as Journal; never subs); they get day, text, photos and weather only. Days not approved are never stored: `journal_days` works them out from site photos, the time clock, calendar and punch list for staff on the job (crew names and hours keep the daily log's rules) | Owner / admin / office only, through `journal_share` / `journal_unshare`. A shared day can't be edited, only withdrawn; withdrawn days stay as the record of what was shown | While the project's portal exists + 7 years |
| A published update's photos open for its portal people | file id | `private.hub_guest_file_ok` (re-created: 0022's body plus this case) | — | As above; never a money file | — | — |
| Portals: a new **Updates** screen | `{screen: "updates", mode: "all"}` | `private.portal_screen_list()` / `portal_kind_ok` / `portal_save_screens` (re-created; up to 14 screens) | — | — | Owner / admin / office (Portals page) | — |
| What "Draft it for me" sends to the assistant: per submitted / signed-off day, work text, phase, weather in words, passed inspections and arrived deliveries | `{date, work, weather: "Sunny"}` | `client_update_source` (owner / admin / office); nothing stored. **Never** crew names or hours, subs, visitors, delay notes, notes after sign-off or photos | C1 | The office person asking | — | Not stored; Anthropic (§7) receives it with C3 masked |
| 4:30 pm reminder sent (one per foreman per day) | `user, 2027-03-14, company, project id` | `daily_log_reminders` | Internal | Nobody directly | The reminder sender only (`push_claim_daily_log`, service key) | 30 days |
| Unsent log draft on the phone | the form's contents | The person's browser (localStorage), cleared on send and on sign-out; "Not sent yet" banner | C2 | That person on that device | The page | Until sent or signed out |

- **Tested:** `supabase/tests/daily_logs.sql` (in `scripts/test-db.sh`): who reads and writes a log (assigned
  foreman, field who clocked in, field not on the job, another company with a project of the same id, every portal
  guest kind, signed out; direct table writes by the owner refused); stale / unknown / future / "Other location" /
  C3 / typed hours / other project's photo / money file refused; EAS Framing refused typed, by alias and by directory
  pick, and never offered; per-person minutes never reach field staff (live and snapshot, table and functions, list,
  export) while the crew total and the office's minutes are right; sign-off office-only and locked on every path
  including the database owner; notes append-only; change-order record Identified, sourced, no amount, once;
  all-jobs list with Missing days; client updates (field / other company can't write, publish or withdraw; money and
  other-project photos refused; drafts and withdrawn never shown; client with / without Updates, sub, architect
  before / after switching on, other company; photo opens only for the right people; published text frozen); the
  weather and reminder functions are the server's only (pin rounded to 2 decimals, retry then unavailable, extra
  summary keys refused); the 4:30 pm window, weekdays, once a day; company delete leaves nothing. The standing probe
  in `attacks14.sql` covers every new public function.
- **Deploy order:** the website hides every daily-log and client-update screen until 0042 has run (`/api/hub/dailylog`
  and `/api/portal/updates` answer `{off: true}` while the functions are missing). Old website code keeps working on
  a database with 0042 (re-created portal functions keep their shape; one more screen name).
### 8ah. Client selections (plan `docs/plans/client-selections.md`) — `0043_client_selections.sql` — **approved by the owner 2026-12-09 ("yes, build all of it"; plan and rows)**

Owner answers 2026-12-09 (the plan's suggested answers): allowances come from the contract with a source document and page,
or show "Needs input"; an approval over the allowance makes a change-order draft (status Identified) for the office; markup
shows "Needs input" until the contract terms are set; architects see selections only if the office switches the screen on;
"Send reminder" only makes an in-portal notice. **No new bucket or third party. No C3 data: no signatures are stored**
(an approval keeps the person's name, the server time and the exact text they approved).

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Contract terms for allowances: basis (cost / cost + fee), markup %, source document and page (terms without a source are refused) | `{basis: "cost", markup: null, doc: "Contract", page: "Exhibit B"}` | `selection_terms` | Internal (money) | Owner / admin / office, field with the money switch | Owner / admin / office (`selection_terms_save`) | With the project |
| Allowances: name, amount, source document and page (an amount without a source is refused; no amount = "Needs input", never shown to the client) | `{name: "Kitchen fixtures", amount: 517.83, doc: "Contract", page: "p.12"}` | `selection_allowances` | Internal (money); the client sees name and amount once set | Money staff; the project's client (set allowances only) | Owner / admin / office (`selection_allowance_save` / `_delete`) | With the project |
| Selections: room, category, title, needed-by date or schedule phase and lead days, who installs it (a sub portal on the project), notes, shared flag, status, approved option | `{room: "Kitchen", category: "plumbing", title: "Kitchen faucet", phase: "ph3", lead: 21}` | `selections` | Internal | Money staff; field without the money switch: approved items, no prices; the project's client when shared; the installing sub: approved items it installs, no prices; architect / other: only when the office switched the screen on, no prices | Owner / admin / office (`selection_save`, `selection_share`, `selection_copy_from`) | With the project |
| Options (2–4 per selection): name, maker, model, finish, qty, unit, client price (empty = "Needs input"), lead days, supplier name and https link, up to 8 photo ids and 4 spec-sheet ids (files already in the company's Hub files), notes, withdrawn | `{name: "Delta Trinsic", model: "9159-BL-DST", qty: 1, unit: "ea", price: 612.41}` | `selection_options` | Internal; the price is money | As selections; prices only to money staff and the project's client (priced, not withdrawn options) | Owner / admin / office (`selection_option_save` / `_delete`); the approved option's name, qty, price and withdrawn flag are locked | With the project |
| Our cost and markup per option | `{unitCost: 333.33, markup: null, notes: "…"}` | `selection_option_costs` (separate table) | Internal (money) | **Owner / admin / office only** (never field, clients, subs or architects) | Owner / admin / office (`selection_option_cost_save`) | With the project |
| Approval records (append-only): approve / reopen; how (client portal, office on the client's behalf with a required note, office reopen with a required reason); person id and name; server time; the exact text shown; language; unit price, qty, line total; allowance snapshot; over/under; overage | `{how: "portal", by: "Cora Client", at: "2026-12-09T17:02Z", text: "I approve Option B: … This is $94.58 over …"}` | `selection_approvals` (no update ever; delete only with the project) | Personal (name) + money | Money staff; the client sees its latest approval | `selection_approve` (the project's client, or owner / admin / office with a note), `selection_reopen` (owner / admin / office, before ordering) | With the project (project record, retention decision 3) |
| Change-order draft from an over-allowance or upgrade approval (status Identified, amount = overage, markup "Needs input" until terms are set; never sent) | change order `projects/<ref>/changeOrders/sel-<id>` + link row | `hub_docs` (money path) and `selection_co_drafts` | Internal (money) | Money staff (change order); link row owner / admin / office | The database, inside `selection_approve` (skipped while the Hub is not live) | With the change order |
| Order list: to order / ordered / delivered, dates, order number, who ordered | `{status: "ordered", orderedOn: "2026-12-10", orderNo: "…"}` | `selection_purchasing` | Internal | Money staff | Money staff (`selection_purchase_set`); made at approval | With the project |
| Reminder notices (in the client's portal only; nothing is emailed or pushed): portal, selections due, count, who sent it, note | `{count: 3, by: "Nicole Office", note: "Tile is due Friday"}` | `selection_reminders` (append-only) | Internal | Owner / admin / office; that client portal (latest notice) | Owner / admin / office (`selection_remind`, at most one a minute) | With the project |
| A client / sub / architect opens a selection photo or spec sheet only while their portal shows that option | `/_blob/<file id>?p=<project>` | `selection_file`, storage policy "selection file read" | — | As above | — | — |
| Portal menu: "Selections" appears for the client once something is shared, for a sub once it installs an approved item, and for architect / other only when the office ticks the screen | `{screen: "selections", mode: "all"}` | `private.portal_menu`, `portal_save_screens` (re-created) | — | That portal | Owner / admin / office (Portals page) | — |

- **Tested:** `supabase/tests/selections.sql` (allowance source and "Needs input"; no direct table writes; input attacks:
  links, HTML, C3, qty, price, another company's files, unknown fields, an installer not on the project; share rules;
  who reads what for owner, office, field with and without the switch, client, a client of another project, both subs,
  architect off and on, other company, signed out; approving: refusals, another project, idempotency, one CO draft,
  office on behalf needs a note, upgrade draft; append-only even for the database owner; no-price views and files;
  reopen and order list; reminders; copy; moved phase; project delete), plus the standing probes in `attacks14.sql`.
- **Deploy order:** run 0043, then deploy the website. If the website goes first, `/api/hub/selections` and
  `/api/portal/selections` answer `{off: true}` (function missing) and the page keeps Selections hidden.
### 8aj. Draw package builder (owner-approved design 2026-12-10) — `0050_draw_package.sql` — **owner-approved design 2026-12-10; SQL not run yet**

Loan Draws → **Create draw** (owner, admin, office; the Invoices tab's "Prepare next draw" opens the same panel) builds on
§8t: a checklist of everything since the last SENT draw in four blocks (Overhead, Labor, Subcontractors, Materials by
supplier), then **Build PDFs** makes the two PDFs Nicole sends today (draw sheet + Supporting Invoices, optionally one
combined PDF and/or the materials as a second PDF) in the browser with pdf-lib and keeps them on the **draft** draw.
Nothing is sent; the draw is never set to submitted or funded; a sent draw is never changed. Plan:
`docs/plans/draw-package.md`. **No new table, bucket or third party; no C3.** One new column (`hub_files.office_only`).

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Package attachments on the draft: `packages` [{kind (sheet / package / combined / materials), fileId, url, name, builtAt, builtBy (staff name), pages, bytes, items (invoice ids)}], `pkgBuiltAt`, `laborRatesUsed` (trade → $/h billed, also written at Ready; the next draft's hint) | `{kind: "package", name: "Ultra Builders_306 N Willow_Draw 26_Supporting Invoices_12102026.pdf", pages: 152, bytes: 8.4 MB}` | `hub_docs` `projects/<id>/draws/<id>` (money collection) | **C1-financial** (`builtBy`: staff name, C2) | As the draft (§8t): owner, admin, office, field with the money switch. Never on Portals or share links (`portal_native` / `hub_guest_record` copy only number, status, amounts, dates) | Owner/admin/office in the page; the database (`hub_docs_draw_pkg` trigger, 0050) refuses packages from anyone else, on a draw that isn't a draft, with files of another project or company, or a supporting-invoices PDF not marked office-only | Until replaced by a rebuild (the old files are forgotten) or the draft is deleted; as any draw once Nicole sends it |
| Checklist choices on the draft: line `block` (overhead / labor / subs / materials), `pkgOrder` (block → invoice ids), `materialsLabel`, `pkg` {summary, bva, combined, split} | Paint moved to Overhead · "Framing Materials — Draw Nine" | same record | C1-financial | as above | as above | as above |
| **Stored draw sheet PDF** (`kind: sheet`) | the sheet Nicole sends | `hub_files` + the private `hub-files` bucket, money file | **C1-financial** | Money staff of the company (as any money file) | Owner/admin/office (upload with `money: true`) | Until a rebuild replaces it or the draft is deleted |
| **Stored Supporting Invoices PDF / combined PDF** (`kind: package / combined / materials`): every invoice file in order, the optional summary sheets and, for owner/admin/office builds, the **LABOR SUPPORT** page (each crew member's dated approved hours, trade and billing rate) | 152 pages · LABOR SUPPORT: Ana R. 12/02 8.00 h … | same, with `office_only = true` | **C1-financial; C2 (crew names and hours)** | **Owner, admin, office only** (0050: restrictive rules on the file row and the stored object, so `/_blob`, signed links, `hub_file_link`, `assistant_file` and forget all refuse field staff with the money switch, guests and other companies) | Owner/admin/office (`/api/hub/upload` with `office: true` → `hub_file_office_only`; refused 403 for anyone else) | as above |
| `hub_files.office_only` (new column, default false) | true | `public.hub_files` | Internal | (the row's readers, as above) | Only `hub_file_office_only` (owner/admin/office, own unstored file) | With the file |
| Loose supporting files on the draft: `pkgLoose` [{id, url, name, contentType, size, at (start / overhead / labor / subs / end)}] — card receipts, cost trackers (PDF or picture) | `amex-nov.pdf` · after labor | `hub_docs` draft + `hub_files` money files | C1-financial | Money staff | Owner/admin/office in the panel | With the draft (removed from the draft = file forgotten) |
| Summary sheets inside the PDF: billed to date / cost to date per section (budget, billed previous, this draw, to date, %), Budget vs Actual per budget category | Electrical · $20,000 · $1,000 · $2,500 · 17.5% | only inside the stored PDF | C1-financial | as the PDF | — (built from app data only; a missing budget prints "Needs input") | as the PDF |
| Project **billing** rates (`drawSettings.laborRates`), now with no default | carpentry $75 · general $50 · cleaning $50 | `hub_docs` project record (§8t row) | **C1** | Money staff (as §8t) | Owner/admin/office | With the project |

- **Crew pay rates are never used here.** The $25–$40/h crew is paid (owner 2026-12-10) is C2 / office-only and is not
  read, stored or printed by the draw tools; a billing rate typed under $40/h only shows "below crew pay — check".
- PDFs are built in the browser with the existing pdf-lib 1.17.1 (our own site, SRI-pinned); pictures are redrawn as
  JPEG about 150 dpi; password-protected or broken files become a labeled page. **No third party receives any data.**
- **Tested:** `supabase/tests/draw_package.sql` (in `scripts/test-db.sh`: office marks/attaches, field with the money
  switch can't mark, attach, read the office-only row/object/link/assistant details or forget it, can read the sheet;
  field without money, client and sub guests, other company and signed out get nothing; another project's or company's
  file, a missing file, a non-office-only supporting PDF, bad kinds and a sent draw refused; Portals and guest records
  carry no files; rebuild replace; the sync key), `scripts/drawdraft.test.mjs` (blocks, materials roll-up, supplier
  groups, no default rate / Needs input, low-rate warning, page order, summary math, never Submitted), rehearsal
  `scripts/rehearsal/draw-package.cjs` (plus `draw-draft.cjs`, `draws.cjs`).
- **Deploy order:** run 0050 first (the website's upload with `office: true` calls `hub_file_office_only`; before 0050
  the Build button's upload of the supporting PDF fails with an error and nothing is attached).

### 8ai. Plans tab in each Hub project, and the AI takeoff queue (owner OK 2026-12-09) — `0044_plans_tab_takeoff.sql` — **owner OK 2026-12-09 (plans tab, AI takeoff option A); SQL run in production**

Plans: `docs/plans/messaging-and-plan-markup.md` "Plans tab"; `docs/plans/estimator.md` Phase 4; runbook
`docs/runbooks/takeoff-worker.md`. **One new table (`takeoff_jobs`); no new bucket; no C3 data.** The Plans tab adds no
stored data: it shows the 0029 plan sheets through one read function.

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| The Plans tab view: website project id, plan sets (Hub "Plans & Documents" records of type plans / spec with a PDF, or with prepared sheets) and the sheets this person may see (sheet no., title, page, size, picture ids) | `{project: "…", sets: [{doc: "d7", title: "Permit set", rev: "B", current: true, sheets: 12, pdfs: […]}], sheets: […]}` | Built on request by `plan_hub(company, hub ref)`; nothing stored | Internal / Project | **Staff on the project** (owner, admin, office; field crew assigned to it): every set, its revision, status, date and non-money PDFs (to prepare sheets). **A client, sub or architect of the project**: only sets with at least one sheet `private.plan_sheet_visible` (0029) lets them see (their portal must share that PDF, `hub_guest_file_ok`), and only each set's **title and "current"**; never its revision, notes, "from", PDF list or unshared sets. Other companies, staff not on the project and signed-out people are refused | — (read only) | Not stored |
| "Upload plans" in the Plans tab, or from the drop zone on Estimate / Takeoff (owner/admin/office; owner OK 2026-12-10): same Plans & Documents record, same non-money file rules (`money: false`; the drop zone also saves an optional spec book as a `type: "spec"` record and never marks older sets superseded; pdf.js counts the pages in the browser first and sets over 120 pages are never uploaded) | a PDF → a new Plans & Documents record `{title, type: "plans", status: "current", rev, attachments: [the PDF]}`; "replaces the current set" marks the older plans records `superseded` (kept, shown under Older revisions; nothing deleted) | `hub_docs` + `hub_files` (the existing document and upload paths, not a money file), then the 0029 sheet pictures (`plan_sheets_save`) prepared by the viewer without a review step | Project | As any Plans & Documents record and plan sheet | Staff on the project (field crew included: the same rule as documents) | With the project |
| `takeoff_jobs`: one AI takeoff request — project, estimate name, plan-set and spec PDF ids, status (queued / running / done / failed / cancelled), who started it (user id and name), when queued / claimed / finished, attempts, a progress line, an error line, the estimate it made, a summary (line counts, total, RFIs, Ask-subs trades, drafts, sheets), when the starter was notified | `{name: "Job One AI takeoff", status: "done", started_by_name: "Nicole Office", summary: {lines: 84, low: 12, ask_subs: 5, rfis: 7, total_cents: 41250000}}` | new table `takeoff_jobs` | Internal (money: the summary has the estimate total) | **Money people of the company** (`can_money`: owner, admin, office, field with the money switch). Field without money, guests, other companies: nothing | Owner / admin / office start (`takeoff_job_start`) and cancel a waiting job; only the worker (sync key) moves a job (`takeoff_sync_next` / `_progress` / `_finish` / `_fail`); nobody writes the table directly | Finished jobs removed after **400 days** (on the worker's next claim); a job running for 4 hours is failed |
| Spend guard | 3 waiting/running per company, 10 started per 30 days, one per plan PDF at a time, plan sets over 120 pages refused | `private.takeoff_caps()`, `takeoff_job_start`, the worker script | — | — | — | — |
| The estimate the takeoff writes | a new `takeoffs` row (status `pm_review`, `source = 'takeoff'`) with `takeoff_lines` (plan ref, takeoff math, source note, confidence, Ask-subs trade and question) and `takeoff_notes` (RFIs, assumptions, plan index, PM notes) | existing 0030 tables (§8v) | Internal (money) | As §8v: money people | The worker through `takeoff_sync_finish` only, which refuses a priced line with no source, a cost-book price that doesn't name a cost-book item of this company, a line with no quantity or price that isn't low confidence, and any low-confidence line without an RFI note or Ask-subs question | As §8v |
| The worker's read of the cost book | item id, division, CSI, category, name, unit, number of accepted prices, median, 24-month median, latest price and date | `takeoff_sync_book()` (sync key, read only; no vendor names, projects or invoice numbers) | Internal | The sync key's own company only | — | Not stored (the session's temporary folder) |
| The worker's copies of the plan set | the plan / spec PDF, one picture per page (110 dpi), the page text | the scheduled Claude session's temporary folder (`mktemp`), downloaded with the sync key | Project | The session | — | Gone when the session ends; never in the repo |
| "Ask subs" e-mails | one Gmail **draft** per trade: subject, the scope lines and questions, plan refs; no prices of ours; "To" empty; ends "DRAFT — review before sending" | the company's Gmail (drafts folder), through the session's Gmail connector | Business contact | The mailbox owner | The session creates drafts only; **never sends**; Nicole / the estimator checks and sends | Until deleted in Gmail |
| Phone notification when a job ends | title "Takeoff ready" / "Takeoff failed", body "<estimate name> · 84 lines", the estimate id | `takeoff_push_claim()` (service role, the message-push function) → the starter's push subscriptions (§7 browser push services) | Internal | The person who started the job | — | Not stored (the push service holds it until delivered) |

- **AI use:** the scheduled session runs on the company's own Claude plan (no API key; §7 Anthropic row: plan page images,
  spec text and cost-book rows for the estimator). It is **started by the owner** as a scheduled task; nothing in the
  website calls an AI service for this.
- **Tested:** `supabase/tests/plans_takeoff.sql` (plan_hub per role: staff on / off the project, field, each guest kind,
  other company, signed out; guests get only shared sets with title + current, never revision / notes / PDFs, and never
  another guest's private markup; start / cancel only owner, admin, office; caps; who reads jobs (money people only; field
  without money, guests and other companies see none); the worker key only, its own company's jobs and cost book; every
  "never invent" rejection; a good finish; the 4-hour stuck job; one push per job), the automatic probe in
  `attacks14.sql`, `scripts/takeoff-worker.test.mjs`, the push payload test, and rehearsal `scripts/rehearsal/plans.cjs`.
- **Deploy order:** the website first is safe: before 0044 runs, `/api/hub/plans` and `/api/estimator/takeoff` answer
  `{off: true}`; the Plans tab stays hidden and "Start takeoff" says it isn't switched on. Then the owner runs 0044, then
  creates the scheduled task (runbook). The message-push function tolerates a database without 0044.

### 8aj. Inspections tab in each Hub project (owner OK 2026-12-10: "yes build inspections tab and give me 46 to deploy when ready") — `0046_inspections.sql` — **owner OK 2026-12-10 (plan and rows); SQL not run yet**

Plan: `docs/plans/inspections.md`. **No new table, collection or bucket; no C3 data.** An inspection is its calendar
event (`hub_docs` path `projects/<id>/events/<id>`, type `inspection`, §8 "Calendar events" row) with the details below
added. 0046 only adds checks on those details (lengths, allowed words, https-only links, file ids that look like file ids).

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| (1) Inspection details on the calendar event: stage (requested / scheduled / passed / failed / partial / cancelled; it sets the calendar status), inspection type, permit #, agency, requested date, inspection date, time window, result date, result (≤ 500 characters), links to the inspection before and after it (`prevId` / `nextId`) | `{stage: "failed", inspType: "Framing", permitNo: "B-2026-0412", agency: "Town of Telluride", requestedDate: "2026-12-11", date: "2026-12-14", window: "8 am – noon", resultDate: "2026-12-14", result: "Failed: missing hold-downs", nextId: "ev_…"}` | `hub_docs` (the event record) | C1 | All company staff (field crew included), like every calendar event | Staff (field crew included) in the Inspections tab or the calendar; Claude runs through the sync key (RULES §4/§9, the "Rules for runs" in the plan) | Mirrors the master (the Projects artifact): kept while the event exists; the nightly sync copies it both ways |
| (2) The inspector: name, phone, email | `{inspector: {name: "Ray Smith", phone: "970-555-0100", email: "ray@town.example"}}` | same record | **C2** (a person's work contact details) | All company staff | Same as (1) | Same as (1) |
| (3) Corrections required and their punch items: up to 50 lines (text ≤ 500, done yes/no, the id of the punch item made from it). "Make punch items" creates ordinary punch items (§8 punch row) with `links.events: [<inspection id>]` | `{corrections: [{t: "Add hold-down at grid C4", done: false, punchId: "pi_…"}]}` | same record + `projects/<id>/punch/<id>` | C1 | All company staff | Staff in the Inspections tab. **Claude runs never create punch items** (RULES) — they may write the correction lines only | Same as (1) |
| (4) Step history: up to 30 steps (request / schedule / result / correction / photo), each with a date, who recorded it (a staff name or "Claude run"), the ids of its files and the link to the original email; plus a list of source links (https only) | `{steps: [{kind: "result", date: "2026-12-14", by: "Ricky", fileIds: ["3f…"], source: "https://mail.google.com/mail/u/0/?authuser=…#all/…"}], sources: ["https://…"]}` | same record | C1; **a Gmail link carries the mailbox address in `authuser=` (C2)**, the same precedent as `ops/apbills` (§8 Unpaid Bills row) | All company staff | Same as (1) | Same as (1) |
| (5) Inspection files (extends the §8 "Attached files … inspection proof" row): request confirmations, inspection cards / reports, correction notices, inspection photos. Kept in the event's `attachments` (so sync, the files check and the health check see them); `steps[].fileIds` point at them | a PDF of the county's request confirmation; a photo of the signed-off card taken on site | Storage bucket `hub-files` through `/api/hub/upload` (**not** a money file) | C1 / C2 (names, phones, emails on the documents; people in photos). **Photos lose GPS / camera data on the device before upload.** Signatures and invoice pages are still left out (C3 / money) | All company staff; never guests (a guest page has no Inspections tab, and the portal calendar sends no attachments) | Staff (field crew included); Claude runs through the sync key | As the §8 "Attached files" row |
| What guests see | nothing new. The portal calendar (0024 allow-list) sends only title, type, date, end date and the time / status / location / notes the company ticked; **never** stage, permit #, agency, inspector, window, result, corrections, steps, sources or files | `portal_native('hub-calendar')` (unchanged) | — | Clients, subs, architects with the calendar screen on | — | — |

- **Watch out (for runs):** the portal's calendar can show the event's `notes` when the company ticks "notes". So the
  inspector's name, phone and email go in `inspector{}` only, never in `notes` or the title; the RULES §9 Proof line in
  notes reads `Proof: Result <passed / failed / partial> · <date> · <what is attached>` (no inspector name).
- **Tested:** `supabase/tests/inspections.sql` (staff incl. field crew write and read every detail; client, sub and
  architect writes refused and their portal reads never contain the details; another company and signed-out refused;
  ~24 bad values refused with a plain message — unknown stage, long text, too many lines, a step with an unknown kind or
  a bad date, a file id that isn't one, an `http:` or `javascript:` link, unknown keys inside inspector / corrections /
  steps; through both the website and the sync key; a money file id placed in a step stays a money file; old events and
  meetings without these keys still save; the daily log's "passed / failed" still updates the status and keeps the
  details), the rehearsal `scripts/rehearsal/inspections.cjs` and the extended calendar, daily-logs, attacks14,
  allprojects and spanish suites.
- **Deploy order:** either order is safe. The website first: the tab works and saves the details (before 0046 the
  database stores them unchecked, like any other key on an event). 0046 first: the old website never sends these keys,
  and events without them pass unchanged.

### 8ak. Project facts: short project text (owner OK 2026-12-10, "I approve project note cleanup") — `0047_project_facts.sql`

Plan: `docs/plans/project-notes-cleanup.md`; drafts `docs/plans/project-notes-cleanup.drafts.json`; rule text
`04-projects-app/RULES.md` §2 "Project record". **No new table, bucket or service; no C3 data.** The long project
`address` paragraph is split into the street address and structured facts. The old text is kept verbatim, office-only.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Project address (now **street address only**, ≤ 120 characters, enforced by 0047) | 103 Granite Ridge Drive, Mountain Village, CO 81435 | `hub_docs` `projects/<id>`.`address`; website `projects.address` | C2 (job-site address) | Staff; portal guests when their Overview shows Address | Owner/admin/office (Settings); Claude (evening run, cleanup) | With the project |
| Project facts: owner/contact name and role, lot, contract type and signed date, a short "now" status, open permits (no., agency, kind, status, date), at most 5 key dates, "needs input", each with its source | Owner: Michael Plank · Permit BLD-25-54 issued 6/15/2026 | `hub_docs` `projects/<id>`.`facts` | C1; names C2. **No personal emails, no links, no C3** | All company staff (0047 adds `facts` to `hub_view` / `hub_view_as`); **never guests** (portals read a fixed list without it) | Owner/admin/office (`hub_write`); Claude via the Projects artifact + two-way sync; `hub-notes.mjs project` | With the project; change history 1 year |
| Project money facts: fee %, budget, labor rates, CO fee, draw terms, retainer, how the owner pays, contract clauses, money "needs input", Gmail links to the source | 25% · carpenters $75/hr · due 7 days · 3%/week late | `projects/<id>`.`factsMoney` | C1-financial | Money people only (default `hub_view`) | Same as above | Same |
| Older notes: the previous long project text, verbatim, the old lender text, and lines moved out of the facts | the 12/02 first-load paragraph | `projects/<id>`.`notesArchive` | C1-financial; **C2 (contains personal emails)** | Money people only | The cleanup script once; Claude when it moves a line | With the project (owner may choose: delete after 1 year) |

- **Checks in the database (0047, trigger `hub_docs_project_facts`):** only on a value that changes, so records written
  before 0047 stay readable and savable: address text ≤ 120; `facts` an object ≤ 8,000 characters, ≤ 20 permits, ≤ 5 key
  dates, real dates; `factsMoney` ≤ 8,000 with fee % a number 0–100; `notesArchive` ≤ 40,000. A refused save says why
  (code 22023 → "bad value" on the website).
- **Display:** lists (All Projects fallback rows, the project picker) show one line ≤ 70 characters ("Owner: X · T&M ·
  Permit Y"; money people also see the fee %); with no facts yet, the street part of the address. Overview has a
  "Project facts" card, closed until tapped; Settings edits the fields. The website and the Hub cut a still-long
  address at the first " · ", " — ", "; ", " (" or new line until the cleanup has run.
- **Field › Changes in All Projects** lists signed change orders across projects from the existing 0041 read (no
  prices; no new data).
- **Cleanup:** `node scripts/hub-notes.mjs project <drafts> <export>` — dry run by default; `--apply` is run by the
  office, never automatically. It refuses invented numbers / dates / links, personal emails in facts, and records
  changed since the export. 40 Mt. Wilson Bathroom and Appel are **not hidden** by the cleanup; since 0052 (§8am) the office can mark them Closed.
- **Tested:** `supabase/tests/money.sql`, `hub_read_many.sql`, `documents_money.sql` (field sees `facts`, never
  `factsMoney` / `notesArchive`, through every read and the change feed); `portals.sql` (no guest read path returns any
  of the three); `hub_hardening.sql` (every size/date check, an old long address stays readable and savable, the sync
  door is checked too); `hub_link.sql` (the website copies only the street); `scripts/hub-notes.test.mjs`,
  `scripts/facts.test.mjs`, `scripts/hub-twoway.test.mjs`; `hub-health.mjs` lists project text still to clean.

### 8al. "Upload a completed takeoff" on Estimate / Takeoff (owner OK 2026-12-10, "yes to all and build") — `0051_takeoff_import.sql` — **owner OK 2026-12-10 (design and rows); SQL run in production** (0053 adds the quote amount below)

Plan: `docs/plans/estimator.md` "Upload a completed takeoff". **One new table (`takeoff_import_maps`); no new bucket;
no C3 data** (bank / card / tax-ID shaped text in a file is left out of every line and counted, never stored). An owner,
admin or office person drops a sub's or supplier's takeoff or quote, our budget estimate, or one of our own estimate
workbooks (.xlsx / .csv / PDF) on the page; it becomes a NEW estimate (status PM review, `source = 'upload'`).

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| The uploaded file (a quote, a takeoff sheet, a budget estimate, a PDF kept as a reference) | `Made-Up Lumber quote 64477.xlsx` | the existing `hub-files` bucket + `hub_files` row, uploaded as a **money** file and attached to a new Estimates & Proposals record (`projects/<ref>/estimates/est_…`, money). A **quantity-only** takeoff (no prices at all) is filed under Plans & Documents instead (`documents/imp_…`, not money; the 0045 rule makes the file ordinary only because a money person adds it there and no money record holds it) | C1 financial (prices); C2 only the supplier's business contact details printed on it | Priced / reference: money people (§8v rules). Quantity-only: staff on the project, like other Plans & Documents | Owner / admin / office (the route checks the role, `takeoff_import` checks `private.is_manager`) | Like every Hub file: until the record or the project is deleted |
| What the server reads from it | sheets, rows (cached cell values only — never formulas; text starting with "=" is stripped; dates read as dates), the header row, the quote number / date / expiry | read by `/api/estimator/import` **as the signed-in person** from storage (rows the browser sends are never used); caps 25 MB file, 80 MB unzipped, 50 sheets, 20,000 rows, 200 columns; old `.xls` refused ("Save as .xlsx or .csv") | — | — | — | Not stored, apart from what becomes the estimate below |
| The imported estimate | a `takeoffs` row (`source = 'upload'`, status `pm_review`, `facts.import` = file id and name, record, format, sheet, row / imported / skipped / flagged / needs-input counts, the skipped subtotal and tax rows (≤ 200, their text), quote no. / date / expiry, expired, supplier name, who and when) with `takeoff_lines` (every line: `trace.src` = file, sheet and row, or PDF page; `plan_ref` "Quote 64477 · Sheet1 row 48"; flags: uom, total_mismatch, list_price, expired, no_qty, needs_input, book_diff, no_unit; supplier price and price unit; the suggested cost-book item and median) and `takeoff_notes` (exclusions such as "Paid by Owner") | existing 0030 tables (§8v) | Internal (money) | As §8v: money people | Owner / admin / office through `takeoff_import` only (one transaction; ≤ 3,000 lines; the never-invent checks of 0044 plus "every line names the file and its row or page") | As §8v estimates |
| Import column mappings (`takeoff_import_maps`) | signature `3f2a…` (hash of the header row's column names), label "Made-Up Lumber quotes", mapping `{header_row: 6, cols: {description: 2, qty: 3, …}, default_div: "06", basis: "material", vendor: "Made-Up Lumber", sheet: "Sheet1"}`, who saved it, when, last used | new table, RLS on | Internal | Money people of the company | Owner / admin / office through `takeoff_import_map_save` / `_delete` (no direct writes; ≤ 500 per company) | Until deleted on the page |
| Supplier prices from an imported quote | one **pending** `cost_observations` row per priced line (`source_kind = 'quote'`, vendor, date, description, qty, unit, unit cost, line total, the file and row in `source_ref`) | existing table (§8v) | Internal | All staff (cost book rule, 0036) | `takeoff_import` only; never accepted there and no cost-book item is created or changed; office / admin accept or reject in the cost book's Review. EAS Framing (our payroll crew) is never stored as a supplier price | As §8v |
| The link on the record | `takeoffId` on the Estimates & Proposals / Plans & Documents record | `hub_docs` | as the record | as the record | `takeoff_import` (through `hub_apply`, so the change history shows it) | as the record |

- **Never invent (CLAUDE.md):** quantities and prices come only from the file; a row without one is a low-confidence
  "Needs input" line; quantity × price ≠ the file's total keeps the file's total and flags it; a price per another unit
  (EA bought, priced per MBF) keeps the quantity and takes unit cost = line total ÷ qty; a list price (no net shown) is
  labelled; an expired quote is flagged on every priced line. The cost book is only a suggestion (flag when > 15% apart);
  `DB INVOICE` only when the file's price IS a cost-book price of a named item.
- **Phase B, "Read it with AI" (0051 section 4):** a finished takeoff or quote that is a **PDF or a picture** can be queued
  for the scheduled takeoff session instead of being kept only as a reference. Rows:

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| An "AI read" job | `takeoff_jobs` row with `kind = 'extract'`, `plan_doc` = the new Estimates & Proposals record id, `plan_file` = the money PDF / JPG / PNG, status, progress, summary counts | existing `takeoff_jobs` (§8ai) + new column `kind` (`plans` / `extract`) | Internal (C1) | money people (RLS as §8ai) | started by owner / admin / office (`takeoff_extract_start`: only a stored money PDF / picture on that project's Estimates & Proposals record; shares the 3-active / 10-per-30-days guard); moved only by the sync-key worker | as §8ai (finished jobs removed after 400 days) |
| What the session reads | the file's page pictures and, for a PDF, each page's own text (`pdftotext`) | downloaded by the scheduled session with the company sync key into a temporary folder, deleted with the session | as the file (money, C1/C2) | the scheduled Claude session only | — | not kept |
| The estimate it writes | a NEW `takeoffs` row (`source = 'upload'`, PM review, `facts.import.ai = true`) and lines whose `trace.src` = file, page, the words copied from the page and how they were checked (`text` / `scan`) | existing tables | as §8al above | as §8al | `takeoff_sync_finish_extract` (sync key only; every line needs its page and words; scans and pictures always low; the worker script also checks the quantity and price are printed on that page) | as the estimate |
| Supplier prices read from it | pending `cost_observations` rows, as above | existing table | Internal | as above | `takeoff_sync_finish_extract` (EAS Framing skipped) | as above |

- **Third party (Phase B only):** the scheduled takeoff session runs on the company's Claude plan (Anthropic, §7, owner OK
  2026-12-09 for the AI takeoff). It now also reads the pages of a quote or takeoff someone chose to "Read it with AI".
  Nothing new is sent anywhere else; no new key. Bank / card / tax-ID shaped text is refused in every line and note.
- **No new third party for Phase A.** Uploading, the column check and the import call no AI service.
- **Tested:** `supabase/tests/takeoff_import.sql` (owner / admin / office allowed; field with and without the money
  switch, client, sub, other company and signed out refused; file ownership (other record, unstored, other company,
  path tricks, prices on a Plans & Documents record); every never-invent rule; the 3,000-line cap; the `source` can't be
  faked; delivered estimates stay frozen; quote prices pending, foreign items dropped, EAS Framing skipped; who reads;
  mapping save / delete per role, validation, C3; section 7: who can start an AI read, which files, the shared spend
  guard, the worker key confined to its company, every extract rule, pictures always scans, plan-set and AI-read jobs
  can't be finished as each other), `scripts/takeoff-worker.test.mjs` (the page-text checks), `src/lib/estimator/xlsx-read.test.mjs`,
  `src/lib/estimator/takeoff-import.test.mjs` (header detection, made-up lumber / window / budget sheets, A/R refused,
  units, totals, CSV edge cases, own workbook export → import round trip).
- **Deploy order:** the website first is safe: before 0051 runs, `/api/estimator/import` answers `{off: true}` and the
  page shows only "Upload plans (PDF)". Then the owner runs 0051.

### 8am. Project status: Bidding / Active / On hold / Closed (owner OK 2026-12-11, "Yes every project is going to need a status.") — `0052_project_status.sql` — **SQL run in production 2026-12-11; live (deploy 6b1c52662a5fde3ffd84fc6d)**

**No new table, bucket, service or personal data; no C3.** One short field on the Hub project record, and the website
project's existing `projects.status` follows it.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Project status | `closed` | `hub_docs` `projects/<id>`.`status` (one of `bidding`, `active`, `on_hold`, `closed`; missing = Active) | C1 | All company staff (0052 adds it to `hub_view` / `hub_view_as`, so field staff without the money switch see it read-only); **never guests** (portal reads pass a fixed list without it; `portals.sql`) | Owner / admin / office (header chip, Settings, Reopen); the company's sync key (Projects app two-way sync, `scripts/hub-status.mjs`); a new project may START as `bidding` / `active` by anyone who may create it (the drop zone's "New bid" writes `bidding`). Field staff with the money switch can't change it (trigger `hub_docs_project_status`, 42501) | With the project; change history 1 year (`hub_changes`) |
| Website project status (existing column) | `closed` | `projects.status` (0001 enum lead / active / closeout / closed) | C1 | As before | Now also set by trigger `hub_docs_project_status_site` when the Hub status changes: bidding → lead, closed → closed, active / on hold → active (a website `closeout` is kept); `project_for_hub` creates a website side with the mapped status | With the project |

- **Checks in the database (0052):** only the four values or none (22023); only owner / admin / office or the sync key
  change it; a whole-record save that leaves `status` out keeps the stored one (an older page or the Projects app never
  wipes it). Records written before 0052 have no status and read as Active: nothing changes until someone sets one.
- **What Closed does:** the project leaves the default lists (the Hub's project picker, Company View's Projects box,
  All Projects) and the website's own menus (website side `closed`); "Show closed (n)" brings it back for that browser
  tab. Opening it directly still works and shows a Closed banner (Reopen for owner / admin / office). Its records, files,
  money and history are untouched. Its open items stay in the cross-job lists: Needs Your Call, Needs Attention (overdue
  bills, change-order flags, overdue closeout items), draws waiting for funding, unpaid invoices in All Projects ›
  Invoices, open inspections. Only an expired estimate on a closed project is no longer flagged.
- **Two-way sync:** project records are copied whole, so `status` round-trips with the Projects app; a status changed on
  one side is copied like any other field (`scripts/hub-twoway.test.mjs`).
- **Runs (RULES §2):** never set Closed themselves; no new Needs Your Call items for a Closed project except money still
  owed. Claude sets a status the owner names with `node scripts/hub-status.mjs <project> <status> [--apply]` (dry run by
  default, version-checked, sync key).
- **Tested:** `supabase/tests/project_status.sql` (owner / admin / office / sync key set it; field with the money switch,
  field without it, a sub, a client and another company refused; bad values refused for everyone; a save without status
  keeps it; new-project rule; who reads it; the website side follows; fails without 0052), `portals.sql` (guests never
  get it), `scripts/hub-status.test.mjs`, `scripts/rehearsal/project-status.cjs` (set, hidden, show closed, reopen, roles).

### 8an. Estimate / Takeoff ↔ Budget vs. Actual (owner-approved plan 2026-12-11) — `0053_budget_link.sql` — **owner OK 2026-12-11; SQL run in production 2026-12-11; live (deploy 6b1c64f6f5c2bbee0729da93)**

**One new table (`budget_line_rules`, no amounts); no new bucket; no new third party; no C3 data; no personal data
beyond the name of the person who set the budget up (already on every Hub change).** Time-clock labour and crew pay
rates are not part of any of this (owner decision 6). Guests and portals get nothing new (tested).

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| A proposal's budget line | `category: "elec"` on an Estimates & Proposals record (it already had this field, labelled "Budget category"; now "Budget line"), `lineAuto: true` when it was filled from the takeoff's trade | `hub_docs` `projects/<ref>/estimates/<id>` (money) | Internal (C1 with the amount) | money people (as before) | money people on the Estimate / Takeoff page or the Hub; `budget_apply` | as the record |
| A bill's budget line, set automatically | `category: "elec"`, `estimateId: "e1"`, `lineAuto: true` on an invoice, when the vendor has exactly ONE accepted proposal on that project | `hub_docs` `projects/<ref>/invoices/<id>` (money) | Internal | money people | the Hub's invoice form, the supplier import, the two-way sync (one shared rule, `src/hub/budgetlink-core.ts`); a person changing it sets `lineAuto: false`. Never EAS Framing (our crew) | as the record |
| Where the budget came from | `budgetFrom: {takeoffs: [{id, name}], basis: "cost", at: "2026-12-11T…Z", by: "Made-Up Office"}` and new lines `fee` "GC Fee", `esc` "Escalation", `tax` "Sales tax on materials" in `categories` | `hub_docs` `projects/<ref>` | Internal | staff who see the budget (money people; field staff get only name and address, as before) | `budget_apply` only (owner / admin / office), through `hub_apply` (history, version check, two-way sync) | as the project |
| Bank budget flag | `bankBudget: true` (ar54 and 122-adams-way count as bank budgets always) | `hub_docs` `projects/<ref>` | Internal | as the project | Edit budget (owner / admin / office) | as the project |
| The company's trade map (`budget_line_rules`) | `{kind: "takeoff_category", pattern: "Lighting", target_code: "elec"}`; `kind` = takeoff_category / csi_section / csi_division / markup | new table, RLS on | Internal (no amounts) | money people of the company | owner / admin / office through `budget_rule_save` / `budget_rule_delete` (no direct writes; ≤ 1,000 per company; card / bank / tax-ID shaped text refused) | until deleted |
| An AI-read quote's amount | `amount: 5040, amountAuto: true` on the Estimates & Proposals record, = the lines read, added up, only when the record had no amount | `hub_docs` (money) | Internal (C1) | money people | `takeoff_sync_finish_extract` (sync key only) | as the record |
| "Which budget line?" question | a Needs Your Call `assign` item: vendor, invoice no., amount, the candidate lines, `dismissKey: "assign\|line\|projects/<ref>/invoices/<id>"` | `hub_docs` `projects/<ref>/review/<id>` | Internal | as Needs Your Call review items (money staff; never field without the switch, guests or portals) | the Hub, the supplier import and the sync, only when a vendor has several accepted proposals; never for suppliers (Builders FirstSource incl. Montrose Millwork, Timberline Ace, Viking Rentals, England Fence, Bruin Waste, Fuel Express) nor EAS Framing | until answered or dismissed |
| A budget line someone typed (owner request 2026-12-11, "Budget line" type-ahead; **no schema change**) | `{id: "u-garage-doors", name: "Garage Doors", code: "", group: "", note: "", budget: 0}` appended to `categories` | `hub_docs` `projects/<ref>` (the project's own lines) | Internal (C1; no amount until someone types a budget) | as the project's lines | money people (owner / admin / office, staff with the money switch: the people who can edit the budget today) through `POST /api/hub/budget/lines` → `hub_write_checked` as the person (history, version check, `private.hub_can_write`). Name Title-Cased, matched case-insensitively (an existing line is reused, never duplicated), ≤ 80 characters, card / bank / tax-ID shapes refused (`LP.noC3` = `private.no_c3`). **Refused on bank-budget projects** (ar54, 122-adams-way, `bankBudget`, a bank `budgetSource`: owner decision 7) by the route before any write. Copied to the Projects app with the project record by the two-way sync (the new id survives: `scripts/hub-twoway.test.mjs`) | as the project |
| **Budget line names** — the company list the type-ahead suggests on every project (owner request 2026-12-11; **no schema change, no new table**) | `{names: ["Awnings", "Garage Doors"], updatedAt: "2026-12-11T…Z"}` — names only: no amounts, no people, no project | `hub_docs` `ops/budget-line-names` (one record; `ops/*` is a money record) | Internal (C1, no amounts; never C3: `no_c3` check on every name) | money people (owner / admin / office, staff with the money switch), through the Hub's own read (`hub_read`) and the Estimate / Takeoff page; never field staff without the switch, guests, portals or another company (`ops` is refused to them by 0023 / 0024) | **Add:** the same money people, only through `POST /api/hub/budget/lines` (a name joins when someone adds a line; ≤ 500 names; same checks as above). **Remove** (× on a "from your list" suggestion): owner / admin / office only, enforced by the route (the database's `hub_can_write` lets money people write `ops/*`, so a money-switch person could still rewrite it through `/api/hub/write`, the same as `ops/apsheet` today). Website only: the two-way sync leaves it out (`WEB_ONLY_PATHS`) | until removed; history in `hub_changes` like every Hub record |

- **Amounts are never taken from the browser:** "Set up budget" sends only picks (takeoffs, where each line goes, which
  line each proposal is on, new line names); `budget_apply` adds the amounts up again from `takeoff_lines` and the
  proposal records, at our cost, and refuses a line over $50,000,000, a stale version (PT409), another project's
  takeoff or proposal, new lines or changed amounts on a bank budget.
- **"Budget line" type-ahead (owner request 2026-12-11; `src/hub/linepick-core.ts`):** one box everywhere a budget line
  is picked (Set up budget's rows, "Not on a line yet" → Assign, the Hub's proposal form, the Estimate / Takeoff proposal
  form and the "Upload a completed takeoff" dialog). Typing filters the project's lines; if nothing matches, the last
  choice is `+ Add "Garage Doors" as a new line` (on bank-budget projects a note instead: "This project uses the bank's
  lines. Pick the closest one."). Names from the company list that aren't lines on this project yet show "from your
  list"; choosing one adds it to the project. In the upload dialog the line is added when Import is pressed (the
  project may not exist yet). Tested: `scripts/linepick.test.mjs` (matching, dedupe, Title Case, bank refusal, no C3),
  `scripts/hub-twoway.test.mjs` (typed line ids survive the sync), `scripts/rehearsal/budgetlink.cjs` (add, see it on
  the budget table, suggested on a second project, bank project refused, field staff without money refused).
- **Tested:** `supabase/tests/budget_link.sql` (signed out, field with and without the money switch, client, sub and
  another company refused; the table read by money people only; bad picks; bank budgets unchanged; rule cap and C3;
  the numbers line by line; history as the person; the share builder (0022 `hub_cats`, `hub_money_summary`), portals
  (`portal_project_docs`) and field / guest `hub_read` show none of the new fields), `supabase/tests/takeoff_import.sql`
  (the AI-read quote amount), `scripts/budgetlink.test.mjs`.
- **Deploy order:** the website first is safe: before 0053 runs, the trade map reads as empty, "Set up budget" answers
  with an error and the rest (Committed / Pending bids / Remaining, budget line picker) works on the existing fields.

### 8ao. Speed step 2: copy on the device and saves with weak signal (owner OK 2026-12-11; plan `docs/plans/offline-and-local-copy.md`) — no schema change; live 2026-12-11 (deploy 6b1c8d389e7cb9e700186bd2)

**No new table, field, bucket or third party.** What is new is what the person's own browser keeps, and for how long.
The lists copy (§8x) is unchanged. Money is never kept to be sent later. Clocking in offline with the time it was
tapped needs a database function, which the owner has not OK'd. It is **not built** (plan, "Needs the owner" 1).

| Data / behaviour | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Saves made with no signal, waiting to be sent: the record path, the change, the record as the person saw it before (to spot a clash), the version it was based on | `{path: "projects/103/punch/p7", op: "merge", data: {status: "done"}, before: {…}, base: 41}` | The person's own browser: IndexedDB `ub-hub`, store `outbox` (version 2), key `<user>:<company>:<role>:<money switch>\|<time>-<n>` (`src/hub/shim.ts`, rules `src/hub/offline-core.ts`) | Up to C2 (punch, schedule, notes, RFIs, closeout, documents, photo lists, selections: what the person typed plus what the server already showed them). **Never money**: invoices/bills, estimates, draws, change orders, review, job cost, the project record (contract, budget, loan number, status), a document with a change-order amount, or a file added on a money screen are refused offline ("You're offline: money changes need a connection"). So no money field and no C3 is ever in it | Only that browser profile, only the same scope. Another person, company, role or money setting never sends it; their entries are deleted 4 s after the Hub opens | The Hub page in that browser, **staff only**. Guests and portals: never (their page has no scope) | Until sent; **deleted on the sign-in page** (sign-out or session ended; the Hub asks first if some are unsent) and **after 14 days** |
| Photos and files taken with no signal, waiting to upload | the file (already prepared on the phone: GPS and camera data removed), its name, type, size and a local id | Same store (`outbox`, `file` + `blob`) | C2 (job-site photos), never money files (refused offline) | That browser profile | The Hub page | Until uploaded (then the waiting saves that mention it get the real id); deleted on sign-in page and after 14 days |
| How waiting saves are sent | One at a time, in order, through `/api/hub/write` with the version (`base`) it was based on, after reading the record again with `/api/hub/read`. Same rights checks as any save. If someone else changed the same field, or deleted the record, nothing is sent until the person picks **Keep mine** (still version-checked) or **Take theirs** ("This changed while you were offline"). A refused save is dropped and the person is told | — | — | — | — | Nothing new stored on the server |
| Unsent daily logs (§8ag, existing `ubh-dl:<project>:<day>`) now **sent on their own when signal returns** (saved; submitted too if Send was pressed), with the version they were based on. If the log changed meanwhile: marked `stale` and the day shows Keep mine / Take theirs | `{v: 3, f: {work: "…"}, send: true}` | localStorage (as before) | C2 (as before) | That browser profile | The Hub page | Until sent or signed out (as before) |
| Unsent chat messages (§8w, existing `ub-msg-outbox`) | `[{conv, body, …}]` | localStorage (as before) | C2 | That browser profile | Messages page | **Fixed:** now also deleted on the sign-in page. It used to survive sign-out and was not per person, so the next person on a shared phone could have sent it |

- **Money screens outside the Hub page** (Unpaid Bills, Estimate / Takeoff, Cost Book) and the Team money switch keep
  nothing on the device. With no connection they show the same offline line, or refuse the switch.
- **Wipe:** `src/lib/device-copy.ts` (used by the sign-in page) deletes `ub-hub` (lists + outbox), `ubh-pre:`,
  `ubh-lnk:`, `ubh-dl:` and `ub-msg-outbox`.
- **Tested:** `scripts/offline.test.mjs` (queue, conflicts, money rule, wipe) and rehearsal `scripts/rehearsal/offline.cjs`
  (browser offline mode: lists from the copy, waiting saves land, conflict dialog, photo uploads later, money refused,
  sign-out wipes, field without the switch has no money fields on the device, a guest has no store).
- **Owner to decide:** the 14-day expiry; whether the Hub page itself should open with no signal at all (stores more
  personal data on the device). Offline clock-in with the tapped time: **owner yes 2026-12-12, LIVE (§8ap)**.

### 8ap. Clock in / out with no signal, keeping the tapped time (owner "yes" 2026-12-12; plan `docs/plans/offline-and-local-copy.md` decision 1) — `0054_offline_clock_and_speed.sql` — **LIVE 2026-12-12 (SQL run by owner; deploy 6b1cbd31e35df4ad9cb04ce9)**

No new table. Two new columns on `time_entries`, one new flag value, one new function (`time_clock_offline`). Same
readers as every time entry (§8d): the person and owner/admin/office; not coworkers, clients, subs or other companies.

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Clock tap made with no signal, waiting on the phone: action, the tap's device time, project id and name, lunch answer, a location only if the phone already had one | `{clock: {action: "in", at: "2026-12-12T14:02:11Z", project: "103", name: "Granite Ridge"}}` | The person's own browser: IndexedDB `ub-hub` / `outbox` (§8ao; same key `<scope>\|<time>-<n>`) | C2 (hours and, if any, location of a named person) | Only that browser profile, same scope | The Hub's clock (`src/hub/clock.ts`), staff only | Until sent; deleted on the sign-in page and after 14 days (§8ao) |
| **Device time** of an offline tap: stored as the entry's `clock_in` / `clock_out` (the phone's clock, not the server's) | 7:02 AM | `time_entries.clock_in` / `clock_out` | C2 | as 8d | Database via `time_clock_offline`: own shifts only, ≤ 12 h old, not in the future (2 min skew), not before the last clock-out, unapproved only | 3 years (as 8d) |
| **Sent time**: when the server received the offline tap | 9:15 AM | `time_entries.in_sent_at`, `out_sent_at` (new) | C2 | as 8d | Database (`now()` in `time_clock_offline`) only; no direct writes | 3 years (as 8d) |
| **Offline flag** ("recorded offline; location not checked against the job pin") | `offline` | `time_entries.in_flag` / `out_flag` (check widened) | C2 | as 8d | Database; an office correction turns it into `manual` (sent time kept as history) | 3 years (as 8d) |
| Location reading at an offline tap, only if the phone already allowed location and had a fix within 4 s (+ its distance to the pin) | 38.47, -107.87 ± 10 m | `time_entries.in_*` / `out_*` (existing) | **C2 (precise location)** | as 8d | as above | **erased after 1 year** (as 8d) |
| Change-history note | "Recorded offline: tapped 7:02 AM, sent 9:15 AM" | `time_entry_changes.reason` | C2 | as 8d | Database | 3 years |

- Shown on the office review page (Needs a look + each entry; flag pill "Recorded offline") and in the person's own week
  on the Time page. The tapped time is the phone's clock: every such entry needs a look until the office accepts it.
- No new third party. The clock page `/time` itself still needs signal.
- Tested in `supabase/tests/time_offline.sql` (future time, > 12 h, before the last clock-out, before the shift's own
  clock-in, someone else's shift, approved entry, client guest, other company, anon, direct writes, coworker reads,
  lunch question, repeat of the same tap, switch, auto-closed shift) — mutation-checked (the 12 h limit) — plus
  `scripts/offline.test.mjs` and rehearsal `offline`.

- Owner decisions 2026-12-12 (plan `docs/plans/offline-and-local-copy.md`): the phone also sends its clock at sending time (not stored; used only to correct the tapped time when the phone is set wrong, a phone more than a day off is refused); only the Hub clock works offline; clock taps are refused after 12 hours.

### 8aq. Real-phone Hub speed timer (owner "yes" 2026-12-12; `docs/runbooks/hub-speed.md` "Step 3") — `0054_offline_clock_and_speed.sql` — **LIVE 2026-12-12 (SQL run by owner; deploy 6b1cbd31e35df4ad9cb04ce9)**

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| One Hub page load's timing: first content, first list on screen, full load (ms), data transferred (KB), lists from the phone's copy (yes/no) | 820 / 1,940 / 2,600 ms, 350 KB, yes | `hub_speed` (new; `company_id`, `at`, `first_ms`, `usable_ms`, `load_ms`, `kb`, `copy`) | C1 (no person in it) | **Owner, admin** of that company (RLS); not office, field, guests or other companies | Staff of that company through `hub_speed_add` only (no direct insert/update/delete); at most 200 a person a day | **60 days** (older rows deleted on each new report) |
| Kind of page and device: Today or a project, phone or desktop, connection type from the browser | `project`, `phone`, `3g` | `hub_speed.view`, `form`, `net` | C1 | as above | as above | 60 days |
| Random device id (to count devices; not linked to a person in the table) | `9f2c41…` (24 hex) | `hub_speed.device`; on the device: localStorage `ub-speed-dev` | C1 (pseudonymous; could only be tied to a person by someone holding the phone) | as above | Made on the device (`src/hub/speedtimer.ts`) | 60 days on the server; **deleted on the sign-in page** (`src/lib/device-copy.ts`) |
| Rate-limit counter: person, day, count | `<user id>, 2026-12-12, 37` | `private.hub_speed_quota` (not reachable through the API) | C1 | Nobody through the app | Database (`hub_speed_add`) | 2 days |

- Not stored: user id with the timings, names, emails, addresses/URLs, projects, record ids, location.
- Owner/admin view: `/settings/speed` (median and 90th percentile per day for phone/computer and per connection type,
  7 or 30 days), through `hub_speed_summary` (owner/admin only).
- No new third party. Tested in `supabase/tests/hub_speed.sql` (other company, guest, anon, worker/office can't read,
  no direct writes, bad values, 200 a day, 60 days, no personal columns) — mutation-checked (read policy, daily limit)
  — and rehearsal `offline`.

### 8ar. Photo copy job: every Dropbox site photo on our site, website photos into Dropbox (owner OK 2026-12-14, "Photo copy job: still wanted? - yes"; plan `docs/adr/plan-photos-copy.md`, runbook `docs/runbooks/photos-copy.md`) — no schema change (uses 0003/0004 sync functions and 0031 previews) — **owner OK 2026-12-14; not running yet** (needs the Dropbox app key, a dry run and the owner's go)

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Viewing copy of each Dropbox site photo (≈2,400 px, JPEG ~82), **redrawn from the pixels: no GPS, camera or time stamps** | `<32 hex>` (md5 of company + Dropbox file id) | Bucket `hub-files`, listed in `hub_files` (not money once on a photo record) | C1 / C2 (people on job sites) | All company staff; clients/subs only through a published Site Photos share (0019), as today | `scripts/photos-copy.mjs` with the Hub sync key (`hub_sync_files` → upload → `hub_mark_stored`) | Until deleted by hand; never deleted by the job; originals stay in Dropbox |
| Preview of it (640 px, JPEG ~72, no metadata) | `<viewing copy id>.thumb.jpg` | Same; registered by `hub_sync_thumb_add` (§8x) | Same as the viewing copy | Same (`/_blob/<id>?s=t`) | Same job | Same |
| Photo record fields added by the job (`projects/<id>/photos/<day>`): `thumbs[].id` = **Dropbox file id, kept as a private key** so a photo is never copied twice (staff only: the database builds guests' records from `f` + `name` only), `thumbs[].pv` (preview id), `f0` (the evening update's old small picture, kept), `w`, `h`, `size`, `sha`, `copied` (time); `copy` = {`at`, `left` (photos not copied, e.g. HEIC), `videos`} on the day | `id:AbC…`, `copy: {left: 0, videos: 1}` | `hub_docs` (photo-folder records, §8) | C1 | All company staff | The job (`hub_sync_write`, version-checked, add-only) | Mirrors the record |
| "Site Photos Removed From Dropbox" review items: day, Dropbox folder path, missing file names and ids | `projects/<id>/review/remove-dropbox-ph_20261207` | `hub_docs` (review items, money records §8) | C1 | Money staff (as every review item) | The job; people answer them | Until closed (never deleted by the job) |
| Website photos copied **into** Dropbox (staff "+ Add photos" and client/sub photos the office added to Site Photos), re-encoded without metadata; the record keeps `thumbs[].dbx` (Dropbox file id) and `dbxAt` | `103 Granite Ridge/December 2026/12 - 07 - 26/web_20261207_Olivia-Owner_1.jpg` (uploader's name in the file name: C2) | The company's Dropbox team folder "Jobsite Progress Photos Hub" | C1 / C2 | Whoever the company lets see that Dropbox folder | The job, add-only (Dropbox "add" mode, never overwrite, rename, move or delete) | The company's Dropbox archive (company-managed) |
| **Dropbox app key** for the job (scoped app, permissions `files.metadata.read`, `files.content.read`, `files.content.write` — write only to ADD website photos) | — | **Environment network secret** for hosts `api.dropboxapi.com` and `content.dropboxapi.com`, saved through the secure credential form; the script sends `Bearer proxy-injected` | Secret | Nobody (the network proxy only) | Owner (Dropbox App Console → secure form) | Until revoked in the App Console |

- No new table, column, bucket or function. Nothing is deleted by the job, on the site or in Dropbox.
- Tested: `scripts/photos-copy.test.mjs` (script-units; GPS/EXIF gone, never twice, skips, review item, nothing deleted,
  resume) and rehearsal `photos-copy` (real script, stand-in Dropbox, Hub Photos tab).

### 8as. Leads and lead contacts (owner OK 2026-12-14, "Leads plan: build it? - yes"; plan `docs/plans/leads.md`) — `0055_leads_managers_only.sql` — **LIVE 2026-12-15** (owner ran 0055; website deploy 6b20f92a; first import 2026-12-15: 60 leads + 19 contacts, 79 records, 0 failed)

No new table: records in `hub_docs` (website only; the two-way sync skips every lead collection, `scripts/hub-twoway.mjs`
`WEB_ONLY`). 0055 adds the **managers-only rule** (owner answer Q4): every lead collection — `leads/…`, `lead_contacts/…`,
`lead_campaigns/…`, `lead_optouts/…`, `lead_inbox/…` — is read and written only by the company's **owner, admin and
office** (`private.is_manager`) through `hub_read`, `hub_read_many`, `hub_changes_since`, the assistant (`assistant_visible`,
`assistant_history`, proposals) and `private.hub_can_write`; field logins (with or without the money switch), guests
(clients, subs, architects), other companies and signed-out visitors get nothing, and the page `/hub/leads` and its API
`/api/hub/leads` answer 404 to anyone else. Phase 1 builds `leads/…` and `lead_contacts/…` only; the other three are
phase 2 (email import, campaigns), already covered by the rule.

| Data | Example (made up) | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Lead: title, stage, type (incl. "Partner" for lenders, owner Q5), town, lot / address and description, how we heard, referred by, contact route, score boxes (owns lot, budget fits yes/no, starts within 18 months, has architect), next step and date, who follows up, evidence links (https only), possible-duplicate flags, Notion Lead ID / page id, closed date | "Example LLC: Lot 999-X" · Meeting · score 8 | `hub_docs` `leads/<id>`, history in `hub_changes` | **C1**; the job-site address of a private home is **C2** | Owner, admin, office of the company (0055); page `/hub/leads` | Managers on the page through `/api/hub/leads` (`hub_write_checked` with the record's version: a stale save is refused, 409); `scripts/leads-import.mjs` with the sync key (one-time Notion + email import, run by a person; never overwrites a lead staff edited, `origin: "staff"`) | Open leads: kept. **Lost / Not a fit: names and contact details removed 2 years after `closedAt`** (owner Q7). History 1 year like other Hub records |
| People on a lead: name, role, firm, email, phone, contact link — each with its source | "Jane Doe · owner · jane@example.com · inquiry email 2026-12-07" | inside `leads/<id>` | **C2** | as above | as above | as above; deleted on request |
| Lead contacts (architects, planners, agents, lenders): name, kind, firm, emails and phones each with its source, website, notes, next step and date, who follows up, Notion Lead ID | "Example Architects · architect · studio@example.com" | `hub_docs` `lead_contacts/<id>` | **C2** (business contact data of named people) | as above | as above | Kept while useful; deleted on request |
| Timeline lines on a lead or contact: date, kind (note, stage change, added, email, meeting, call), short text, author | "2026-12-07: call booked for Dec 9" | inside the record | C2 (summaries of personal communications) | as above | Staff add notes and stage changes (the server writes the line; a save can't rewrite the history); the import | with the record |
| Import data files (Notion export, leads found in email) | `docs/plans/leads-sources/private/*.json` | **outside git** (git-ignored folder), never under `public/` | C2 | People with the machine, not the repo | Claude, read only from Notion / Gmail | Deleted after the import is done and checked |

- **C3 is refused** in every field (the Subcontractors page's check in `src/lib/leads-core.ts` and, again, the database
  trigger `hub_docs_lead_c3` in 0055: tax IDs, SSNs, bank / routing / card numbers, insurance policy numbers). A county
  parcel number (PIN) has a C3 shape, so the import replaces it with "parcel number on the county record".
- **2-year rule (owner Q7):** recorded here only. Phase 1 has **no automatic job** and nothing deletes leads on its
  own; a later step (a list of Lost / Not a fit leads closed more than 2 years ago, removed by a person) is still to
  build. Until then a manager removes the names and contact details by hand.
- **Notion stays the source of truth for the two-week trial (owner Q2):** the import can run again; each Notion row is
  keyed by its Lead ID (the 2026-12-08 export has no Notion page ids; the field is kept for a later export); an unchanged
  record is skipped; a record staff edited on the website is never overwritten. The 2 known duplicate pairs are flagged
  on both records for a person to merge; nothing is merged or deleted by the import.
- No budgets or prices are stored ("budget fits" is yes / no). No new outside service in phase 1.
- Tested first (failed before 0055, pass after): `supabase/tests/leads.sql` (managers read and write all five
  collections; field with and without money, client, sub, other company, stranger and anon get nothing through
  `hub_read`, `hub_read_many`, the change feed, the assistant or direct table reads; no field writes or proposals; stale
  version 409; C3 refused, also through the sync door) — plus `scripts/leads-import.test.mjs`, `src/lib/menu-def.test.mjs`
  and rehearsal `leads`.

## 7. Services that receive data

| Service | What it receives | Why | Status |
|---|---|---|---|
| Supabase (database, Auth, Storage) | Everything in this file | Backend (processor) | Chosen; account not created yet |
| Netlify | Every page request: IP address, user agent, URLs visited (which contain project and item ids). Server logs | Website hosting | Chosen; not set up yet |
| Google sign-in (employees only: Google app is Internal to the ultrabuildersllc.com Workspace) | When someone chooses it: their Google name, email, profile photo link and Google account ID go to Supabase. Google learns that the person signed in to this app | "Continue with Google" | Code ready; turned on only when configured |
| Email sender (Resend, connected to Supabase Auth as its SMTP server) | Recipient email address, the 6-digit sign-in code, the subject line. **No project, company or personal data** (template: `supabase/templates/sign-in-code.html`) | Sign-in by emailed code for clients and subs (owner decision 2026-12-06); also "forgot password" for anyone | **Built, not live.** 2026-12-06: Resend account created by the owner; sending domain `mail.ultrabuildersllc.com` (region us-east-1) **verified**. Supabase SMTP set to Resend; templates (Magic Link, Confirm signup) show only a 6-digit code, 10-minute expiry; test code delivered to the admin address. **Goes live for people with the next site deploy** (runbook `docs/runbooks/sign-in-codes.md`). Resend keeps sent-email logs per its terms; owner to set the shortest log retention offered |
| Email sender for event invites (Resend API, from the `event-notices` Edge Function, 0057) | For each notice: recipient email address and name, company name, event title, date, time, end date, location, project name and address, a Hub link (staff only), and a calendar (.ics) file. **Never** event notes, money, other attendees' emails or phone numbers | Tell invited staff and subs they were added to an event, of changes or cancellations, and remind them (5 pm the day before; 7 am on the day, or 1 hour before a timed event) | **Built, not live.** Needs: owner runs 0057, sets the `RESEND_API_KEY` function secret, and OKs the function deploy. Sender "Ultra Builders <admin@mail.ultrabuildersllc.com>" (domain already verified), replies to admin@ultrabuildersllc.com. Limits: 5 per person per event per day, 300 per company per day. Anyone can opt out ("No event emails") |
| Browser APIs (camera, clipboard, **location**) | Nothing leaves the device except uploaded files, and the clock-in/out location (to our database only, see 8d/8f) | Photo capture; copy link; clock-in location | Live |
| ~~Google Fonts (fonts.googleapis.com, fonts.gstatic.com)~~ | ~~Visitors' IP address and user agent when the Project Hub page loads its fonts~~ | ~~The hub page is the artifact's page unchanged, and it uses Google Fonts~~ | **Removed by speed step 1 (§8ae):** the fonts are served from our own site (`public/fonts/`, SIL Open Font License); the browser no longer contacts Google for them (CSP `font-src 'self'`) |
| Browser push services: Google (FCM, Chrome/Android), Apple (iPhone/Mac Safari), Mozilla (Firefox), Microsoft (Edge) | Only for people who turn reminders on: an encrypted message they can't read, the device address, and our public key. They learn that a message was sent to that device at that time (and its size) | Clock-out reminder at 5:30 pm (8h); new-message notifications (8w: chat name and, unless the person turned previews off, the sender and text, all encrypted) | Built (0010, 0029); live once the owner runs the migration, sets the keys and deploys the functions |
| Supabase Edge Functions | Same data as the database (it runs inside Supabase) | Sends the reminders (5:30 pm clock-out, 8h; morning clock-in, 8s) and message notifications (`message-push`, 8w) | Same as Supabase |
| Anthropic API (api.anthropic.com), the AI provider | When someone uses the assistant: their question, the company's instructions, their name and role, and the Hub records/file text the assistant reads for that answer, **with C3 numbers masked**. How long the provider keeps it and whether it trains on it follow its commercial API terms: **owner OK 2026-12-09** | The assistant (8i); translation of typed text between Spanish and English (8aa: only the texts, C3 masked, and the company word list) 3D walkthrough builds (8ac: floor-plan sheet pictures, the text on them, spec-book finish pages, C3 masked). *Nightly invoice job (8v-daily, awaiting owner OK):* the scheduled Claude session reads the day's invoice emails, attachments and Hub invoice files to extract their lines. *Later estimator phases (8v):* also plan page images, spec text, invoice pages and cost-book excerpts for the estimator. *AI takeoff (8ai, owner OK 2026-12-09):* the scheduled takeoff session (the company's Claude plan) reads a queued job's plan page pictures and text, spec text and the cost book, and creates Gmail drafts (never sends); *"Read it with AI" (8al, 0051 section 4, owner OK 2026-12-10):* the same session reads the pages (pictures and PDF text) of a finished takeoff or supplier quote that a staff member chose to have read | Built (0011); live once the owner runs the migration, sets `ANTHROPIC_API_KEY` and deploys the function. Swappable: only `supabase/functions/_shared/ai.ts` is provider-specific |
| Cloudflare Turnstile (challenges.cloudflare.com), bot check on the sign-in page | Only on the sign-in page, from people signing in: IP address, user agent and browser signals Cloudflare uses to tell people from bots. **No email, name, password or code** goes to Cloudflare; the email goes only to Supabase with a one-time pass token that Supabase checks with Cloudflare | Stops bots creating accounts, guessing passwords and spamming sign-in codes (security audit 2026-12-06, owner to-do 3) | **Built, off.** Turns on only when the owner sets a site key at deploy and turns on CAPTCHA protection in Supabase (`docs/runbooks/bot-protection.md`). Privacy policy must name Cloudflare once on |
| US National Weather Service API (api.weather.gov) | From our server only (Edge Function `daily-log-weather`): job-site coordinates **rounded to 2 decimals (~1 km)**, the station and date asked about, and our User-Agent: the app name and a **generic company contact address** the owner sets (`NWS_CONTACT`; never a person's own email). No names, addresses, people or photos. NWS learns our server's IP address | Weather on daily logs (8ag) | **Approved by the owner 2026-12-09.** Built, not live: runs once the owner runs 0042, sets `NWS_CONTACT` and schedules the function (`docs/runbooks/daily-log-weather.md`). Free, no key, US government open data |
| Dropbox (photo copy job, §8ar; `scripts/photos-copy.mjs`) | **Receives** from us: the job's API requests (folder paths and file ids of the "Jobsite Progress Photos Hub" team folder) and the **website photos it adds** to the job's day folders (re-encoded without GPS/camera data; the uploader's name in the file name). We read from it the photos we copy. Dropbox already holds the crews' originals (company account) | Site photos on our site; website photos kept in the company's Dropbox archive (owner decision 2026-12-07) | **Owner OK 2026-12-14; not running yet** (no app key saved; runbook `docs/runbooks/photos-copy.md`) |
| *Planned (8o), not connected:* Google (Gmail read-only, Calendar, Drive file picker), Microsoft 365 (Outlook mail, calendar, OneDrive/SharePoint), Intuit QuickBooks Online, Xero, Dropbox, Notion, Slack/Teams webhooks, DocuSign/Dropbox Sign status | We **read** from these with the company's permission; we send them only our OAuth requests and API queries (dates, ids). Slack/Teams receive the notice text a company chooses (titles, counts; no amounts unless the company turns that on) | Built-in playbooks | 8o approved 2026-12-07; tables built (0021, not deployed); **nothing connected yet**. Google/Microsoft/Intuit app reviews before other companies can connect |
| *Not used:* analytics, error tracking (Sentry), maps, payments | — | — | If any is added, it needs a row here first, consent before analytics, and C2 scrubbed from error reports |

## Deletion gaps (to fix in the deletion step; nothing deletes users or companies yet)

1. **Deleting a user fails today.** These columns reference the user without an `on delete` rule, so the database refuses:
   - `companies.created_by`, `projects.created_by`, `items.created_by`, `items.ball_in_court`
   - `comments.author_id`, `files.uploaded_by`
   - `invitations.invited_by` and `accepted_by`, `project_guests.invited_by`

   Proposed fix: `set null`, or keep the record and show the person as "Former member".
2. **Company delete** cascades every row, but **not the files in Storage**. It needs a server-side function that removes `<company id>/…` from Storage too.
3. **The change history keeps copies of personal data** (comment text, names) after the original is deleted.
   - Decided (decision 4): blank comment text and names on user deletion; keep who, what and when.
4. **Legal retention:** 7-year hold on job-cost and project records before a company is fully wiped (decision 3, provisional until the accountant/lawyer confirms).
5. **Invitations** must be deleted 30 days after acceptance or expiry (decision 5); the cleanup job isn't built yet.
6. **`assignee_ids`** keeps ids of deleted users (no foreign key on array items). Remove them as part of user deletion.
7. **Daily logs (8ag)** keep name copies (started / submitted / signed by, crew snapshot, note authors, update writers) after a user is deleted (`set null` on the id). Plan: blank the crew-snapshot name to "Former member" and keep the hours; keep the other names as the signed record (decision 4). `daily_logs.crew_off` keeps ids of deleted users (no foreign key on array items).

## Fixed in 0002_hardening (attack tests: `supabase/tests/hardening.sql`)

- **Cross-company file leak (found by the new tests):** the 0001 storage read rule compared the object path to `files.name` by mistake, so one crafted file record could unlock every company's files. Fixed; the record must now also live in its own company folder.
- **Field whitelists:** the API can write only listed columns. `created_by`, `created_at`, `uploaded_by`, `author_id`, `source_url`, `company_id`, ids and the profile email are set by the database only. Members and guests join only through invitations.
- **Size, shape and number limits** on every free-text field, the checklist, assignees, costs and preferences.
- **Files:** JPEG/PNG/WebP/PDF only, ≤ 25 MB, own folder only, no rename or overwrite, attach only to items on the same project. Photos are stripped of GPS on the device.
- **Browser:** Content-Security-Policy with a per-request nonce, plus HSTS.
- (Correction: `items.closed_at` was never client-controllable; a trigger always sets it.)

## Fixed in 0014_view_shares
- **Guests got whole item rows** (found 2026-12-06): a client or sub who could see an item also received its crew ids, ball in court, creator, source link and every other column. Guests now read items only through `guest_items()` with the allowed fields (§8l).

## Fixed in 0045_file_link_hardening (2026-12-10, reported by the automated AI testers; no new data)
- **Money files unlocked through a punch item:** a money file (bill / draw / estimate PDF, payment proof) became an
  ordinary file, readable by all field staff and by guests the record was shared with, as soon as any field-visible record
  (punch item, RFI, phase, event, document…) contained its id, whoever wrote it. Now only a write that adds the id, by
  someone with money access (or the company's own sync), unlocks it, and never while a money record also uses the file.
  Attack test: `supabase/tests/file_link_hardening.sql` (in `scripts/test-db.sh`); browser check in `attacks14.cjs`.
- **Open redirect after sign-in** (website only, no SQL): `/login?next=/\evil.com` and `/auth/callback` could send
  people to another site. One rule for every `?next=`: `src/lib/safe-next.mjs` (unit test `safe-next.test.mjs`).

## Changed in 0049_draw_names (2026-12-10, owner request; no new data, table or field)
- **A draw can have a name instead of a number** ("Retainer", "Final", "3A"): the Hub's draw box takes text (page fix
  `draw-number-words`). The draw's existing `number` value in `hub_docs` just holds the words; nothing new is stored.
- **What the client side sees of a sent draw** (the "Money to the client side" row above, share links and Portals):
  the draw's name now goes out as well as a plain number, only when it is a short safe name (letters, digits, spaces,
  `. # & ( ) / + -`, at most 40 characters); anything else still shows as just "Draw". Same people, same sections,
  same switches as before. Test: `supabase/tests/draw_names.sql` (in `scripts/test-db.sh`). **Owner must run 0049.**

## Changed in 0050_draw_package (2026-12-10, owner-approved design; §8aj)
- `hub_files.office_only` + restrictive read rules on the file row and its stored object (owner/admin/office only), a
  trigger on draw records that checks package attachments, and `hub_file_forget` / `assistant_file` respecting
  office-only files. `hub_apply` (0045) is not re-created. **Owner must run 0050.**

## Still open
- **Server-side photo stripping:** stripping happens in the browser. Someone calling the API directly could skip it, but that only exposes their own photo's data. Enforcing it on the server needs an Edge Function.
- **PDF content check:** the PDF signature is checked in the browser only; Storage trusts the declared file type.
- **Bot protection on sign-in is built but off** (Cloudflare Turnstile, §7; `docs/runbooks/bot-protection.md`). Supabase Auth's own rate limits apply to sign-in. Still no rate limit of our own on invites and uploads.

## Needs input

1. Accountant or lawyer: confirm the 7-year retention (decision 3) and whether lien waivers or pay records need longer.
2. Supabase plan: confirm how long Supabase keeps sign-in logs (IP addresses) on the plan you choose.
3. ~~AI provider (assistant, 8i): confirm the Anthropic commercial API terms.~~ **Done: owner OK'd the Anthropic data terms 2026-12-09** (covers the assistant, translation, walkthrough builds and the estimator).
4. Assistant (8i, 0028): confirm the changed rule: each person sees and decides only their own assistant suggestions; owner/admin no longer see or approve other people's. (Built that way per the 2026-12-09 request; say if owner/admin should keep a read-only view.)
