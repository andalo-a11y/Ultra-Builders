# Plan: message anyone who accepted an invite, shown by the name entered when inviting

Status: **APPROVED by the owner 2026-12-09 ("I okay that plan") for parts A and B plus an addition: all
subcontractors preloaded in Messages (see "Owner approval 2026-12-09" below). BUILT in
`supabase/migrations/0040_messaging_people.sql`** (the number moved from 0031: 0031–0039 were taken), with attack tests in
`supabase/tests/messaging.sql` and browser checks in `scripts/rehearsal/messages.cjs`. **NOT approved, not built:** part C
(unsent-upload clean-up) and question 2 (switching people already in to the portal contact name — the backfill).
Nothing here is deployed; the migration has not run in production. Related: `docs/plans/messaging-and-plan-markup.md` (approved 2026-12-09), DATA-MAP §2,
§8r, §8w, migrations `0001`, `0024`, `0027`, `0029`.

## Owner approval 2026-12-09 (what was built)

- **A. Name box on invites:** optional Name on the staff invite (Team page) and the project guest invite;
  `invitations.full_name` (1–120 characters, no bank/tax numbers). On accept the person's name is filled **only** if it is
  empty or just the start of their email; a name they typed is never overwritten; re-opening the link changes nothing.
  Portal invites fill the portal contact name the same way, only when the portal link is first accepted. Pending invites
  show the name.
- **B. Company chats:** staff (owner/admin/office/field) can 1:1 or group-chat without a job; every accepted team member is
  listed in New chat; clients, subs and architects never are. Owner/admin/office may read them (each opening logged) and
  never post into someone else's 1:1. Push title is the company name. Export per company ("Company chats" on Oversight).
- **Subcontractors preloaded (addition):** managers see a "Subcontractors" section in New chat from the Hub subs list
  (group "sub"), greyed "Not invited yet" or "Invite sent · expires …" until someone from that sub accepts. Invite opens a
  form prefilled from the Hub (company, an email from the sub's list, the contact name, the sub's open linked jobs) and
  makes one guest invite (role sub) per job through the existing path; links are shown to copy, nothing is sent. EAS
  Framing (our payroll crew) is never listed and can't be invited as a sub. Field staff and guests can't list subs or
  invite (checked in the database). Managers also see pending staff invites greyed ("Invite sent").

## The owner's request (2026-12-08, verbatim)

> "I need to be able to message anyone on the app that has an invite or whose email has been added. Anybody with this
> who accepted the invitation, I should be able to message. And so if you need me to add in the name of the person when
> inviting them to the app, then do that, so then it automatically gets updated in the messaging system. So when I go
> to create a message, their name is there."

## 1. What happens today (facts, from the code)

### Who the New chat list shows
- **Every chat belongs to one project** (`conversations.project_id` is required, `0029` line ~121). New chat made you
  pick a project first, then listed `msg_people(project)` for that one project
  (`src/components/messages/Messages.tsx`, `NewChat`).
- `msg_people` (`0029`) lists, for that project:
  - the company's **owner, admin and office** people (they are on every project);
  - **field staff assigned to that project** (`project_assignments`);
  - that project's **guests**: client, architect, subs (`project_guests`, filled by an accepted invite or a Portal);
  - minus anyone the mixing rule hides (`private.msg_mix_ok`, below).
- Names come from `profiles.full_name` plus the sub's company in brackets (`private.msg_name`): "Sam (Sam's Electric)".
  Never an email address. If the person never typed a name it is **the start of their email** ("pat.rivera"),
  because the sign-up trigger fills that in (`0001`, `handle_new_user`).
- **Not reachable by anyone today:**
  - field staff **not assigned to any open project**: their project list is empty, so they can't message or be
    messaged;
  - people whose invite is **not accepted yet**: they have no account (this is expected, and matches "who accepted the
    invitation");
  - closed projects: they are left out of the Messages project list (`src/lib/messages-server.ts`).

### How invites store a person's name
| Way in | Where | Name stored? |
|---|---|---|
| Staff invite (Team page → "Invite", `InviteStaff` in `src/app/(app)/settings/company/TeamClient.tsx` → `create_invitation`) | `invitations` (`0001`) | **No.** Email and role only |
| Guest invite on a project (Project → People → invite client/architect/sub → `create_invitation`) | `invitations` | **No.** Email, guest role, sub company only |
| Portal (client/sub/architect contact → portal link, `0024`) | `contacts.name` (required, 1–120) | **Yes, on the contact**, but `portal_accept` doesn't copy it to the person's profile, so Messages shows whatever they typed at sign-up (or the start of their email) |
| Google Workspace domain auto-join (`0005`) | Google sign-in | The name from Google |
| Sign-up / code sign-in from an invite link (`src/app/login/LoginForm.tsx`) | `profiles.full_name` | The invitee may type their own name (optional) |

So the owner can't type a name when inviting staff or project guests, and a portal contact's name never reaches
Messages.

### What the messaging rules allow (0029)
| Pair | Allowed? |
|---|---|
| Staff ↔ staff | Yes, **on a project they share**. Owner/admin/office are on every project; field only on assigned ones |
| Staff ↔ client / architect / sub | Yes, on that guest's project. A client is in "Everyone on <project>" only if the office switched "client in Everyone" on for that project; 1:1s and groups with staff are always allowed |
| Sub ↔ another sub, client ↔ sub, client ↔ architect (no staff in the chat) | **No by default.** Only when the office turns on "subs can message each other" for that project (`message_settings.guest_to_guest`). People of the **same** sub company can always message each other |
| Office reading other people's chats | Owner/admin/office can read any chat on their projects (each opening is logged); they never post into someone else's 1:1 |
| Other companies, signed out, removed people | Nothing |

## 2. Built now (no schema change)

**New chat lists people first, by name.** With more than one project:
- the list starts as **everyone you may message on any of your projects**, merged so each person appears **once**,
  with a **search box** ("Find a person"). Under each name: their role and the jobs you share ("Our team · 103 Granite
  Ridge, 88 Oak St +2");
- pick one name → if you share one job, the chat starts on it; if you share several, "Which job is this chat about?"
  asks first; if a group's people share no job, it says so (the rule that every chat belongs to a job stays);
- the project box is now a filter ("All projects" or one project); choosing one project works as before and shows
  "Everyone on <project>".

The database still checks every start (`msg_start`), so the walls are unchanged: a sub still doesn't see the other
subs unless the office switched it on. Tested in `scripts/rehearsal/messages.cjs` ("New chat: people by name …").

This means: **everyone who accepted an invite and is on one of your jobs is now in the list by name**, without hunting
for the right project. What it can't do without a schema change is below.

## 3. Needs a migration (A and B approved 2026-12-09 and built in `0040_messaging_people.sql`; C not approved)

One new migration, three parts. Each can be approved on its own.

### A. A "Name" box when inviting, carried into Messages automatically
- Add **Name** (optional, up to 120 characters) to the staff invite form (Team page) and the project guest invite form
  (Project → People). The pending-invite rows show it ("Pat Rivera · pat@… · Field · expires Dec 22").
- `invitations.full_name` (new column, nullable, 1–120 characters, no C3: `private.no_c3`).
- `create_invitation(…, p_name text default null)` stores it. Same permission checks as today (admin for staff,
  owner/admin/office for guests).
- `accept_invitation` (0027 body + one step): when the person accepts, **if their profile name is empty or is just the
  start of their email** (what the sign-up trigger fills in), set it to the invited name. A name the person typed
  themselves is never overwritten. From then on Messages (and Team, Time, the Hub crew list) show that name.
- `portal_accept` (0024 + one step): the same, using the portal contact's name.
- **One-time fill for people already in** (needs a separate yes): for accepted invites/portals created after this
  migration only, nothing changes for anyone already in. Optionally, the migration fills the name for people who
  already accepted a **portal** and whose profile name is still the start of their email (contact names already
  exist). Staff who already joined have no invited name to use.
- Rejected alternative: putting the name in the invite link (`?name=Pat`). It would put a person's name in links
  that get texted and logged, and it can't update someone who already has an account.

### B. Staff chats that aren't about one job (company chats)
For "message anyone": field crew who aren't assigned to a job (and anyone the owner wants to reach outside a job).
- `conversations.project_id` becomes nullable; a chat without a project is a **company chat**, kind `direct` or
  `group` only (no "Everyone"; a company "Everyone" could come later).
- **Only our staff** (owner/admin/office/field of that company) can be in a company chat. **Clients, subs and
  architects never** (they are always reached through a job, so every existing wall stays).
- New `msg_people_company(p_company)`: every staff member of the company, by name. `msg_start` with `p_project null`
  plus `p_company`; `msg_access`, `msg_is_member`, `msg_readers`, `msg_send`, `msg_conversations`, `msg_unread`,
  `msg_open`, `msg_export`, `msg_push_claim` taught that a chat may have no project (push title "Ultra Builders"
  instead of the project name).
- Oversight: owner/admin/office can read company chats like project chats (each opening logged), never post into
  someone else's 1:1. Export: per company ("Company chats").
- Retention: with the company (no project to follow).
- In the app: New chat shows a "Company (not about a job)" choice for staff; the picker then lists all staff.

### C. Small clean-up for attachments (from the attach fix, same migration) — NOT approved, not built
Attachments now upload only when Send is pressed. If Send fails after some files uploaded and the person then removes
that chip, the uploaded file stays stored but never sent, and today nothing clears it (0029's 1-day clean-up only
removes uploads that never arrived; only the office can delete stored files).
- `msg_push_claim` retention also deletes `message_files` rows that are stored, never sent (`message_id is null`) and
  older than 1 day; and a storage rule lets the uploader delete their **own unsent** file (so removing that chip
  deletes it at once). Nothing sent, nobody else's file, and nothing outside `message-files` is touched.

### DATA-MAP rows (added to §2 and §8w 2026-12-09 for A and B; the C row was not added)

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Invitation: invitee name | Pat Rivera | C2 | Shown on the pending invite; becomes the person's name when they accept, if they didn't type one | Managers of that company (same as the invite email) | `create_invitation` only (admin for staff, managers for guests); 1–120 characters; no bank/tax numbers | `invitations.full_name` | Same as the invitation (delete 30 days after accepted/expired; job not built yet) | Same as invitation | Yes | Supabase |
| Profile name filled from an invite or portal contact | Pat Rivera | C2 | So Messages shows the name the office entered | As `profiles.full_name` today (`shares_context`) | `accept_invitation` / `portal_accept`, only when the name is empty or the start of the email; afterwards the person (Me → name) | `profiles.full_name` (existing column) | While the account exists | Yes | No | Supabase |
| Company chats (no project): kind, name, members, messages, files, reads | "Shop crew": Nicole, Marco | C1 / messages C2; C3 refused | Talking to staff outside a job | Members; owner/admin/office (opening logged) | Staff members through `msg_start` / `msg_send` | `conversations` (project_id null), `messages`, `message_files`, … (existing tables) | Life of the company | Messages stay (as today) | Yes | Supabase (+ push services already in §7) |
| Unsent uploads (stored, never sent) | IMG_2041.jpg | C2 | — (left over when a chip is removed after a failed Send) | The uploader | The uploader (delete own unsent) | `message_files`, bucket `message-files` | **1 day**, then deleted | Yes | Yes | Supabase |

### Walls that stay exactly as they are
- Sub ↔ sub (different companies), client ↔ sub, client ↔ architect: **off by default**, per-project switch only.
- Client in "Everyone": only when the office switches it on for that project.
- Guests are never in company chats; they are only reached through a job they are on.
- Removing someone from a project or portal still drops them from its chats at once.
- Office oversight is still logged; the office still never posts into someone else's 1:1.
- Other companies, signed-out visitors and people not on anything: nothing.
- EAS Framing is still refused as a contact, sub or portal (0024).

### Attack tests to add (`supabase/tests/messaging.sql`, browser: `scripts/rehearsal/messages.cjs`)
- **Invite name:** a field user, a guest and another company's owner can't call `create_invitation` with a name (as
  today for the email); a name with a bank number, 121 characters, or HTML is refused; guests and field can't read
  `invitations.full_name`; another company can't read it.
- **Name on accept:** accepting fills an empty / email-prefix name; it does **not** overwrite a typed name; someone
  else's token can't change your name; re-opening the link (0027) doesn't change it again; `portal_accept` with a
  mismatched email changes nothing.
- **Company chats:**
  - a client/sub/architect can't list company people, can't start, open, post in, or be added to a company chat,
    even when guest-to-guest is on;
  - another company's owner can't list our staff, open, post or export;
  - a removed staff member drops out at once (no read, no post, no push);
  - field staff can't read company chats they're not in; owner/admin/office can (logged) and can't post into someone
    else's 1:1;
  - `msg_start` refuses a project chat with `p_company` of another company, and a company chat with a guest in
    `p_people`;
  - the standing sweeps (`attacks14.sql`, `security.sql`, `walls.sql`) pick up the new function automatically; check
    they still report 0 answers for another company.
- **Unsent uploads:** the uploader can delete their own unsent file; can't delete a sent one, someone else's, or one in
  another chat; the 1-day clean-up removes stored-but-unsent rows only.

## 4. Questions for the owner (plain English)

1. **Name when inviting:** shall we add a "Name" box to the staff and guest invite forms? If the person types a
   different name when they sign up, whose wins? (Proposal: theirs wins if they type one; yours fills in if they
   leave it blank or only have their email.)
2. **People already in:** for clients/subs/architects who already signed in through a portal and show up as their
   email (like "sam.ortiz"), shall we switch them to the contact name you entered?
3. **Chats outside a job:** shall staff be able to message each other without picking a job ("company chats"), so you
   can reach a crew member who isn't assigned to any job? Staff only, never clients or subs?
4. **Office reading company chats:** like job chats, can owner/admin/office read company chats (each opening logged)?
5. **Unsent uploads:** OK to delete files that were uploaded but never sent after 1 day?

## 5. Assumptions and limits
- "Anyone with an invite" means people who **accepted** (the owner's words: "who accepted the invitation"). People
  with a pending invite have no account and can't receive messages; the list says "People appear here once they
  accept their invitation."
- The new picker asks the database once per project (6 at a time). With hundreds of open projects it would be slow;
  a single `msg_people_all` function would fix that (could join part B).
- Estimates: part A about half a day, part B about two days, part C an hour, each with tests.
