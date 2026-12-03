# DATA-MAP

This is every piece of data the platform stores or sends anywhere, as of migration `0001_foundation.sql` (2026-12-03). The privacy policy will be written from this file, never from memory.

**Status: DRAFT, waiting for owner OK.** Anything marked **Needs input** is a decision for the owner, or for the owner's accountant or lawyer.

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
- **Supabase** is the processor for everything stored. It hosts the database, Auth and Storage in the region chosen at setup (**Needs input:** confirm a US region).

## C3 data: none stored

The app stores **no** tax IDs, SSNs, bank or routing numbers, insurance policy numbers or signatures.

**Rule:** keep W-9s, certificates of insurance (COIs) and bank details in QuickBooks or a payment processor. If the app ever needs them, it stores only a status, such as "W-9 on file" or "COI expires 2027-03-01". Adding any C3 field needs a new row here and owner approval first (playbook Phase 0).

`item_costs.amount` is money, but it is a **job cost estimate, not a payment or account number**. It is classed C1-financial: managers only, never clients, subs or field staff.

## 1. People and logins

| Field | Example | Class | Why we need it | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Login email | pat@example.com | C2 | Sign-in codes; invite matching | Nobody through the app. Supabase admins in the dashboard | Supabase Auth | `auth.users.email` | While the account exists | Yes (it *is* the account) | No (users exist apart from companies) | Supabase Auth; email sender (SMTP, **Needs input:** which provider) |
| Sign-in metadata (last sign-in time, IP address, user agent) | 2026-12-03 09:14, 203.0.113.7 | C2 | Session security; Supabase keeps it automatically | Supabase admins only | Supabase Auth | `auth.users`, `auth.sessions`, Supabase auth logs | Supabase defaults (**Needs input:** confirm log retention on the chosen plan) | Sessions yes; Supabase logs age out | No | Supabase |
| One-time sign-in code / magic link | 482913 | C2 | Passwordless login | Recipient only | Supabase Auth | Supabase Auth (hashed); the email | Expires per Supabase setting (default 1 hour) | n/a | n/a | Supabase; email sender |
| Session cookies (`sb-*-auth-token`) | (signed JWT) | C2 | Keeps you signed in | The user's browser; our server reads them | Supabase client library | Browser cookie | Until sign-out or expiry | Cleared on sign-out | n/a | none |
| Profile: full name | Pat Rivera | C2 | Shown on assignments, comments, team list | The user, and anyone who shares a company or project with them (`shares_context`) | The user (`profiles` update policy) | `profiles.full_name` | While the account exists | Yes (cascade from `auth.users`) | No | Supabase |
| Profile: email copy | pat@example.com | C2 | Team and People lists | Same as full name | Copied by the sign-up trigger. **Gap:** the user can edit it through the API, and nothing keeps it in sync with the login email | `profiles.email` | While the account exists | Yes (cascade) | No | Supabase |
| Preferences (theme, density, default view, home sections) | `{"theme":"dark"}` | C1 | Personal customization | The user only | The user only | `user_preferences.prefs` | While the account exists | Yes (cascade) | No | Supabase |
| Active-company cookie `ub_company` | (company uuid) | C1 | Remembers which company you are working in | Our server | Our server | Browser cookie (httpOnly, 1 year) | 1 year or until changed | No (harmless; points at nothing) | No (ignored if you are no longer a member) | none |
| Last view per project | `board` | C1 | Reopens your preferred view | The browser only | The browser | `localStorage` key `ub:view:<project id>` | Until browser data is cleared | **No: not cleared on sign-out** (minor, no personal data) | n/a | none |

## 2. Companies, membership and invitations

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Company name | Example Builders LLC | C1 | Tenant identity | Company members; guests on its projects | Created by the creator through the `create_company` RPC; renamed by Owner or Admin | `companies.name` | While the company exists | No | Yes | Supabase |
| Company creator | (user uuid) | C2 (link to a person) | Record of who created it | Same as company name | Server default `auth.uid()` | `companies.created_by` | While the company exists | **Blocks user deletion** (foreign key with no `on delete` rule) | Yes | Supabase |
| Membership and role | Pat: Field | C1 | Access control | Staff of that company | Owner and Admin (`keep_an_owner` stops removing the last owner; only an owner can make an owner) | `company_members` | While a member | Yes (cascade) | Yes | Supabase |
| Job title | Superintendent | C2 | Display | Staff of that company | Owner, Admin | `company_members.title` (not used in the UI yet) | While a member | Yes | Yes | Supabase |
| Project assignment (Field staff) | Pat → 123 Main St | C1 | Field staff see only assigned projects | Company staff | Managers | `project_assignments` | While assigned | Yes (cascade) | Yes | Supabase |
| Guest access: role and sub company | Client; Sub = "Acme Masonry" | C2 | Scopes what an outsider sees | Project staff, and the guest themselves | Managers | `project_guests` | While invited | Yes (cascade). **`invited_by` blocks deletion** of the person who invited them | Yes | Supabase |
| Invitation: invitee email | sub@acme.com | C2 | Sending and matching the invite | Managers of that company | Created through the `create_invitation` RPC (Admin for staff, managers for guests) | `invitations.email` | **Kept forever after acceptance** (**Needs input:** proposed delete 30 days after accepted or expired) | **`accepted_by` and `invited_by` block deletion** | Yes | Supabase |
| Invitation token | (48 hex chars) | C2 (grants access) | One-time join link | Only its SHA-256 hash is stored; the raw link is shown once to the inviter | RPC | `invitations.token_hash` | Same as invitation | Same as invitation | Yes | Sent by the inviter through their own text or email |

## 3. Projects and work items

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Project name and address | 123 Main St, Telluride CO | C2 (job-site address) | Identifies the job | Company managers; assigned Field staff; guests on that project | Managers create and edit; Owner and Admin delete | `projects.name`, `.address` | **Needs input** (project records likely kept for warranty and lien periods) | No | Yes | Supabase |
| Client name | J. Smith | C2 | Display | Same as project | Managers | `projects.client_name` | Same as project | No | Yes | Supabase |
| Project dates and status | active, 2026-05-01 → 2026-12-15 | C1 | Planning | Same as project | Managers | `projects` | Same as project | No | Yes | Supabase |
| Item content: title, location, notes, checklist, status, priority, dates, type | "Kitchen: replace outlet cover" | C1 (can contain C2 if typed in) | The core work record | Anyone who "sees item" (see Key) | Project staff create and edit; managers delete. **Only managers can change who sees it** (`item_rules` trigger) | `items` | Same as project | No | Yes | Supabase |
| Item: who it's assigned to; who it's waiting on | (user uuids) | C2 | Assignment | Same as item content | Project staff | `items.assignee_ids`, `.ball_in_court` | Same as project | `assignee_ids` keeps stale ids (no foreign key). **`ball_in_court` blocks deletion** | Yes | Supabase |
| Item: sub company | Acme Masonry | C1 | Scopes Sub visibility | Same as item content | Project staff | `items.assigned_org` | Same as project | No | Yes | Supabase |
| Item: who can see it | internal / client / subs / everyone | C1 | Sharing control | Same as item content | Managers only | `items.visibility` | Same as project | No | Yes | Supabase |
| Item: creator | (user uuid) | C2 | Accountability | Same as item content | Meant to be server-set. **Gap:** the client can set it on insert and update | `items.created_by` | Same as project | **Blocks user deletion** | Yes | Supabase |
| Item: source link | Old Notion page URL | C1 | Import trail | Same as item content | **Gap:** not in the website's field list, but writable through the API | `items.source_url` | Same as project | No | Yes | none |
| Cost amount and cost code | 1,250.00 · 06-100 | C1-financial | Job costing | **Managers only.** Field staff, Clients and Subs can't read the table at all | Managers | `item_costs` (separate table) | **Needs input** (job-cost records; ask the accountant) | No | Yes | Supabase |
| Cost notes | (text) | C1-financial | Job costing | Managers only | Managers | `item_costs.notes` (not used in the UI yet) | Same as cost | No | Yes | Supabase |

## 4. Messages and files

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Comment text | "Tile arrives Tuesday" | C1 (can contain C2) | Conversation on an item | Anyone who sees the item, **if** shared. Staff-only comments go to project staff only | Anyone who sees the item, as themselves (author checked). Guests can only post shared comments | `comments.body` | Same as project | **`author_id` blocks user deletion** | Yes | Supabase |
| Comment visibility flag | shared = false | C1 | Staff-only vs shared | Same as comment | Author at creation | `comments.shared` | Same as comment | Same as comment | Yes | Supabase |
| Uploaded photo or file | IMG_2041.jpg | C2 (photos of homes and people; **GPS location is kept in photo data**) | Job documentation | Anyone who "sees item", based on the file's own sharing setting; read through signed links that expire after 1 hour | Project staff upload as internal; only managers share files outward | Supabase Storage, private bucket `project-files`, path `<company>/<project>/<file id>/<name>` | Same as project | **No** | **Storage files are NOT deleted.** The `files` rows cascade, so the files are orphaned | Supabase Storage |
| File metadata: name, type, size, uploader | IMG_2041.jpg, image/jpeg, 3.1 MB | C2 | File list | Same as file | Project staff (**gap:** `uploaded_by` can be spoofed) | `files` | Same as project | **`uploaded_by` blocks user deletion** | Yes (rows) | Supabase |

## 5. Change history (audit log)

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Change records: who, what, when, and the **full row before and after** | Pat changed status todo → done | C1 + C2 + C1-financial | Accountability; dispute evidence | Company managers only | **Only database triggers.** Nobody can insert, edit or delete through the API, including admins | `activity_log` | **Needs input** (proposed: life of the company, plus whatever legal hold your lawyer requires) | **No.** It keeps copies of the user's comments, names in membership rows and cost amounts. **Deleting a comment keeps its text here** | Yes | Supabase |

## 6. Data export

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Company export (everything above for one company, as JSON; file contents not included) | example-builders-export-2026-12-03.json | Up to C2 + C1-financial | Data portability; backup | Owner and Admin (`export_company` checks this) | n/a | Downloaded to the admin's device; not stored by us | n/a | n/a | n/a | none |

## 7. Services that receive data

| Service | What it receives | Why | Status |
|---|---|---|---|
| Supabase (database, Auth, Storage) | Everything in this file | Backend (processor) | Chosen; account not created yet |
| Netlify | Every page request: IP address, user agent, URLs visited (which contain project and item ids). Server logs | Website hosting | Chosen; not set up yet |
| Email sender (SMTP) | Recipient email address; sign-in code and link | Sign-in emails | **Needs input:** Resend, Postmark or SendGrid |
| Browser APIs (camera, clipboard) | Nothing leaves the device except uploaded files | Photo capture; copy link | Live |
| *Not used:* analytics, error tracking (Sentry), push notifications, maps, payments, AI | — | — | If any is added, it needs a row here first, consent before analytics, and C2 scrubbed from error reports |

## Deletion gaps (to fix in the deletion step; nothing deletes users or companies yet)

1. **Deleting a user fails today.** These columns reference the user without an `on delete` rule, so the database refuses:
   - `companies.created_by`, `projects.created_by`, `items.created_by`, `items.ball_in_court`
   - `comments.author_id`, `files.uploaded_by`
   - `invitations.invited_by` and `accepted_by`, `project_guests.invited_by`

   Proposed fix: `set null`, or keep the record and show the person as "Former member".
2. **Company delete** cascades every row, but **not the files in Storage**. It needs a server-side function that removes `<company id>/…` from Storage too.
3. **The change history keeps copies of personal data** (comment text, names) after the original is deleted.
   - **Needs input:** keep it (the audit value) or blank the personal fields on user deletion. Proposed: blank comment text and names, keep who, what and when.
4. **Legal retention** for job-cost and project records before a company can be fully wiped. **Needs input** from the accountant or lawyer. Commonly cited is about 7 years for financial records.
5. **Invitations** are never cleaned up after acceptance or expiry.
6. **`assignee_ids`** keeps ids of deleted users (no foreign key on array items). Remove them as part of user deletion.

## Other gaps found while writing this (for the hardening step)

- **Fields the client can set but shouldn't:**
  - `items.created_by`, `items.source_url`, `items.closed_at`
  - `files.uploaded_by`
  - `profiles.email`
  - `projects.created_by`
- **No size limits** on `items.description`, `items.location`, `items.checklist`, `items.assigned_org`, `projects.address`, `projects.client_name`, `profiles.full_name` or `cost_code`.
- **The file bucket** has no allowed-types list (SVG would be accepted) and no size limit.
- **Photos keep their GPS location data.** **Needs input:** keep it on job-site photos on purpose (useful as proof of location), or strip it. The privacy policy must say which.

## Needs input (owner decisions)

1. Supabase region (proposed: US West).
2. Email provider for sign-in emails.
3. How long to keep project, item and cost records after a project closes, and after a company leaves. Ask the accountant or lawyer.
4. How long to keep the change history, and whether to blank personal text in it when a user is deleted.
5. Invitation cleanup (proposed: delete 30 days after accepted or expired).
6. Keep or strip GPS location on job-site photos.
7. Confirm the C3 rule: no tax IDs, bank details, policy numbers or signatures stored in the app.
