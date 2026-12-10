# Plan: Messages (WhatsApp-style) and plans you can mark up

Status: **APPROVED by the owner 2026-12-09 ("approve all") and BUILT on a branch, not deployed.** Migration
`supabase/migrations/0029_messaging_markup.sql` is final (not applied anywhere yet); its attack tests
`supabase/tests/messaging.sql` run in `bash scripts/test-db.sh`. Pages: `/messages` (list, chat, new chat, chat info,
`/messages/settings`, `/messages/oversight`) and `/plans` (sheets, viewer, markup). Push: Edge Function
`supabase/functions/message-push`. Go-live steps: `docs/runbooks/messages.md`. The owner's answers are in §13.

## 1. In plain words

**Messages.** Every project gets a chat area that works like WhatsApp:
- **"Everyone on 103 Granite Ridge"**: our staff on the job, the subs and the architect. The client is left out
  unless the office adds them (question 1).
- **Group chats** ("Rough-in: Peak Plumbing + Volt + Marco") and **1:1 chats**.
- Messages can carry photos, PDFs, voice notes and short videos. You can reply to a message or @mention someone, and
  you can link a message to an RFI, a punch item or a plan markup.
- Ticks show when the message was sent and when it was seen. Unread counts appear on the project and in the menu, and
  phones get a push notification. Spanish works everywhere.
- Subs and clients only ever see the chats they are in.
- The office can read any chat on its projects, for disputes (question 2). Every message is dated and kept, and the
  office can export a project's messages as a record for a claim.
- Bank, card and tax numbers are refused when someone types them.

**Plans.** A plan set (the PDF already attached to a document in the Hub) opens inside the project on a phone or a
computer:
- You swipe through the sheets and pinch to zoom in on details.
- Anyone who can see the sheet can mark it up like Apple's Markup: cloud or circle, arrow, pen, box, text and
  highlight.
- When a sub circles something and presses **Ask as an RFI**, it lands in the RFIs tab as "Submitted". It carries the
  marked-up picture and "Sheet A2.1 · page 14 · Permit set · rev B", and a chat opens with the person who asked so the
  office can reply.
- Instead of an RFI, they can **Send to…** a person (the architect, Nicole, another sub when allowed), and it arrives
  as a message with the picture.

## 2. What we build on (already in the app)

| Piece | Where | Used for |
|---|---|---|
| People on a project: staff (managers on every project, field when assigned) and guests (client / architect / sub with its company) | `0001` `project_assignments`, `project_guests`; guests are created by Portals `0024` (`portal_sync`) | Who can be in a chat. Remove someone from a project or portal and they drop out of its chats at once |
| Plan sets = Hub documents with a PDF attached (stored in `hub-files`, up to 500 MB) | `0003/0004/0020`; Documents tab; guests see files through `private.hub_guest_file_ok` (`0019`) | Sheet viewer. A guest sees a sheet only if their portal already lets them open that PDF |
| RFIs in the Hub (`projects/<id>/rfis/*`), guest questions arrive as "Submitted" | `0017`, `guest_rfi_submit` (`0018`), `src/hub/rfis.ts` | Markup → RFI writes the same record shape through `private.hub_apply`, so the RFIs tab, history, two-way sync and portals keep working unchanged |
| Web push (VAPID, encrypted, service worker) | `0010`, `public/sw.js`, Edge Function `clock-out-reminders` | Message notifications (same subscriptions; guests may now subscribe) |
| C3 detector (routing numbers with checksum, SSN/EIN, card-length runs, "account #…") | `private.no_c3` (`0021`) | Refuses bank/tax numbers in messages, markup notes and markup text |
| Standing attack sweeps | `tests/attacks14.sql`, `tests/security.sql`, `tests/walls.sql` | They already cover the 13 new company/project functions automatically (probe: 85 functions, 0 answered for another company) |
| Owner decisions 2026-12-07 | DATA-MAP §8n, `docs/adr/plan-hub-main.md` §4 | Sub-to-sub messages **off by default**, the office turns them on per project, and staff always see those chats. Edit/delete own message for 15 minutes. Push and in-app for everyone; email digest is opt-in |

What competitors do (from `research_notes/Construction software competitive analysis/`):
- **Procore** (`enterprise_platforms.md`):
  - links RFIs, photos and punch items to a spot on a drawing;
  - caches drawings for offline use;
  - syncs markups made offline when the signal comes back.
- **Fieldwire** (`field_and_smb_tools.md`): people love dropping pins on a sheet, and the offline mode is good.
- **Buildertrend** (`residential_platforms.md`, `user_complaints.md`):
  - subs ignore notification emails;
  - too many alerts make people stop paying attention;
  - subs who don't use the app need a text or email fallback.
- **CompanyCam** (`field_and_smb_tools.md`) auto-translates team chat.

We copy these:
- links from a sheet to an item;
- offline sheets;
- quiet, bundled notifications (one push per chat, nothing when you are already reading);
- an email nudge for people who never open the app (phase 5).

## 3. User flows (phone first)

**Office (Nicole):**
1. Bell/Messages icon → list of chats across projects, unread first.
2. Opens "RFI: Beam pocket at grid C". It came from the architect's markup and shows the picture, the sheet link and
   the question. She replies: "Forwarding to engineer".
3. She opens the RFI in the RFIs tab, numbers it and sends it as today.
4. Project → Messages → ⋯ → **Chat settings**: subs can chat with each other (off/on), client in "Everyone" (off/on),
   "Everyone" is announcements only (off/on).
5. **Oversight**: "All chats on this project" lists every chat (read-only for 1:1s). Opening a chat she isn't in is
   logged.
6. **Export** (project or one chat) gives a PDF for reading plus a ZIP of the files and a JSON/CSV record. The record
   has the dates, earlier versions, removals and the hash chain (§9).

**Field worker (Marco), on site, one bar of signal:**
1. Messages → "Everyone on 103 Granite Ridge" → takes a photo → "Pour moved to Thu" → Send. The message shows a clock
   while waiting, ✓ once stored and ✓✓ once seen. If the signal drops, it stays in the phone's outbox and goes when it
   can, never twice.
2. Holds the mic for a voice note (Spanish speakers often prefer it).
3. Plans → Permit set → swipes to A2.1 → pinches in. The picture is already on the phone if he opened it before or
   pressed "Keep on this phone".

**Sub (Sam, Peak Plumbing), signed in through his portal:**
1. Sees only "Everyone", the chats he is in, and the people he may message: our staff on the job and his own crew.
   Other subs appear only when the office turned that on.
2. Plans (only if his portal shares Plans & Documents) → sheet P1.2 → **Mark up** → cloud around a pipe run + text
   "Conflict with beam?" → **Ask as RFI** (subject + question) → done: "Sent to Ultra Builders as an RFI. Replies come
   in your Messages."
3. Or **Send to…** → picks the architect or Nicole → it arrives as a message with the picture.

**Client:** sees the chats the office puts them in (by default a 1:1 or group with the office). They are in "Everyone"
only if the office says so.

**Architect:** like a sub. They are typically shared the plan sets and RFIs, so most of their markups become RFIs or
messages to the office.

## 4. Screens

1. **Messages list** (tab in the bottom bar on phones; icon with badge on desktop): search, filter by project,
   unread first, mute indicator.
2. **Chat**:
   - bubbles with name and company;
   - day separators;
   - reply quote;
   - attachments grid;
   - voice note player;
   - linked-item card (RFI #, punch item, sheet thumbnail);
   - ✓ / ✓✓ and "Seen by 3" (tap for names and times).

   Long-press a message for: Reply · Copy · Edit/Delete (15 min) · Report · Remove (office) · Link to RFI/punch.
3. **New chat**: people on this project (staff first, then the client, architect and subs, with company), group name.
4. **Chat info**: members, add people, mute (1 h / 8 h / 1 week / always), leave group, files in this chat.
5. **Project chat settings** (office): the three switches.
6. **Plans**:
   - the set list (from Documents);
   - a sheet grid of thumbnails with sheet numbers;
   - the **sheet viewer** with pinch/zoom, prev/next swipe, sheet picker, "markups on this sheet" layer toggle and
     "Keep on this phone".
7. **Markup tools** (bottom toolbar on the phone, side toolbar on desktop): cloud, circle, arrow, pen, box, text and
   highlight; 6 colours, 3 widths; undo/redo; note. Then **Done → Ask as RFI · Send to… · Share with Ultra Builders
   staff · Keep private**.
8. **Oversight & export** (office): all chats, access log, export.

All text goes in the word lists `src/lib/i18n/en.ts` and `es.ts` (glossary `docs/i18n/GLOSSARY.md`). Motion uses the
tokens in `docs/design/MOTION.md`.

## 5. Data model (draft migration 0029)

No direct table access at all: RLS is on with an explicit deny policy, and every read and write goes through
security-definer functions with a pinned `search_path`. Project = website `projects.id` (linked to the Hub project by
`hub_ref`), the same key Portals uses.

| Table | Key columns | Notes / limits | Indexes |
|---|---|---|---|
| `message_settings` | project_id PK, company_id, guest_to_guest, clients_in_everyone, everyone_staff_only, updated_by/at | All three default **off** | PK |
| `conversations` | id, company_id, project_id, kind (`everyone` / `group` / `direct`), title (1–80), dm_key (sorted pair), topic (link to RFI/punch/markup), created_by, created_at, last_message_at | One "Everyone" per project; one 1:1 per pair per project | unique (project) where everyone; unique (project, dm_key) where direct; (project_id, last_message_at desc); (company_id) |
| `conversation_members` | conversation_id + user_id PK, company_id, added_by, added_at | Groups ≤ 50. "Everyone" has no rows: membership = being on the project | (user_id) |
| `conversation_reads` | conversation_id + user_id PK, company_id, last_read_at, muted_until | Read receipts and mute | PK |
| `messages` | id, conversation_id, company_id, project_id, author_id, author_name (as shown when sent), kind (text/system), body ≤ 4,000, files (≤ 10 ids), link, mentions (≤ 20), reply_to, client_key (outbox id, unique per author), created_at, edited_at, deleted_at, redacted_at/by/reason, prev_hash, hash | Body refused if `no_c3` fails; 30 messages a minute per person | (conversation_id, created_at desc); (company_id, project_id, created_at); unique (author_id, client_key) |
| `message_revisions` | message_id, company_id, action (edit/delete/redact), body, files, by_user, at | Earlier text; office + export only; "Remove" wipes them | (message_id) |
| `message_files` | id (32 hex), company/project/conversation, message_id, name, content_type, size_bytes (≤ 100 MB), seconds (voice ≤ 10 min), created_by, stored, redacted | Types: photos, PDF, audio, MP4/MOV, Word/Excel, CSV/text; **never SVG/HTML**; 200 a day, 20 unfinished | (conversation_id); (created_by, created_at) |
| `message_notifications` | user_id, conversation_id, message_id, reason (message/mention), created_at, sent_at | Push outbox, server only; kept 30 days after sending | (created_at) where unsent |
| `message_reports` | message_id, reported_by, reason ≤ 500, handled_at/by | "Report" (20 a day) | — |
| `message_access_log` | company/project/conversation, user_id, action (open/export/redact), at | Append-only; one "open" per person per chat per day | (company_id, at desc) |
| `plan_sheets` | id, company/project, doc_id (Hub document), file_id (the PDF), page, sheet_no, title, width/height (PDF points), rotation, thumb_id, preview_id, created_by | Staff on the project index a set; PDF must be a stored non-money file **on that document**; ≤ 2,000 pages | unique (company, file, page); (project, doc_id) |
| `plan_markups` | id, company/project, sheet_id, author_id, author_name, shapes (validated JSON), note ≤ 2,000, scope (`mine` / `team` / `published`), snapshot_id (picture), rfi_doc, created/updated | Shapes: ≤ 200, known types only, points as 0–1 of the page, `#rrggbb` colours, text ≤ 500 and no C3; ≤ 1,000 per person per project; locked once it is an RFI | (sheet_id); (project_id, author_id) |

Changed: `push_subscribe` now also accepts project guests, and the clock-out clean-up (`private.push_claim`) keeps a
guest's device while they are on a project. Storage:
- new private bucket **`message-files`** (`<company>/<conversation>/<file>`, 100 MB, type list);
- sheet pictures and markup pictures go in the existing `hub-files` bucket (they are Hub files and become RFI
  attachments), with one new read rule for guests.

Functions (all refuse signed-out users and other companies):
- **Messages:**
  - `msg_people`, `msg_everyone`, `msg_start`, `msg_send`, `msg_open`;
  - `msg_conversations`, `msg_unread`, `msg_mark_read`, `msg_mute`;
  - `msg_add_people`, `msg_leave`, `msg_edit`, `msg_delete`, `msg_redact`, `msg_report`;
  - `msg_settings`, `msg_settings_save`;
  - `msg_new_file`, `msg_file_done`, `msg_file`, `msg_export`.
- **Plans:**
  - `plan_sheets_save`, `plan_sheets`, `plan_file`;
  - `plan_markup_save`, `plan_markup_delete`, `plan_markups`;
  - `plan_markup_snapshot`, `plan_markup_snapshot_done`;
  - `plan_markup_to_rfi`, `plan_markup_send`.
- **Sender** (service role only): `msg_push_claim`.

## 6. Who sees what

"On the project" means one of: owner/admin/office (every project); field staff assigned to it; or its client,
architect or subs. A person who is removed from the project or portal leaves all of its chats at once, though the
messages they sent stay in the record.

| | Everyone chat | Chats I'm in | Other people's chats | Sub↔sub / client↔sub chat | Plan sheets | Others' markups | Ask as RFI from a markup | Switches, Remove, Export |
|---|---|---|---|---|---|---|---|---|
| Owner / Admin / Office | Read, post | Read, post | **Read** (logged); can post into groups (joins), **never into someone else's 1:1** | Read (logged) | All sets of the project | Shared with team, published, on an RFI, or sent to them. **Not** private drafts | Yes (arrives as Draft) | Yes |
| Field, assigned | Read, post | Read, post | No | No | All sets of the project | Same as office | Yes (Draft) | No |
| Field, not assigned | No | No (drops out of chats on that project) | No | No | No | No | No | No |
| Client | Only if "client in Everyone" is on | Read, post | No | Only if the project switch is on | Only sets their portal shares (with files) | Published ones on those sheets, and ones sent to them | Yes, own markups (arrives as Submitted) | No |
| Architect | Read, post | Read, post | No | Only with the switch | As client | As client | Yes (Submitted) | No |
| Sub | Read, post (unless announcements mode) | Read, post | No | Only with the switch (own company's people always) | As client | As client | Yes (Submitted) | No |
| Other company / signed out / on no project | Nothing | Nothing | Nothing | Nothing | Nothing | Nothing | No | No |

Rules worth calling out:
- **Groups** may mix anyone on the project as long as one of our staff is in it. Chats that are only outside people
  (two subs, or a client and a sub) need the switch. If the office turns it off later, those chats stay readable but
  nobody can post in them.
- **Markup scope:** a guest's markup starts **private** (only them). It reaches our staff when they share it with the
  team, ask it as an RFI, or send it. Only our staff can **publish** a markup onto the sheet for everyone who sees that
  sheet.
- **Message links** carry ids only (never a URL). The reader opens the RFI/punch/markup with their own rights; a link
  never grants access, except a markup sent in a message, which the chat's members can see.

## 7. Plans: storage, rendering, big files

- **Source:** the plan PDF stays where it is, in `hub-files` (500 MB limit). Uploads already use Supabase resumable
  uploads with progress (`src/hub/shim.ts`). Dropbox links can't be shown inside the app (guests must never get
  Dropbox), so a set must be uploaded to the Hub to appear in Plans; the Documents tab shows "Upload to view in Plans".
- **Preparing a set** happens once, in the browser of the staff member who adds it. We use **pdf.js** (pinned
  `pdfjs-dist`, ≥ 4.2.67, `isEvalSupported:false`, worker served from our own site).
  1. Read the page count and sizes.
  2. Read the sheet number and title from the page text (title block; editable afterwards).
  3. Render a **thumbnail** (~400 px) and a **phone preview** (~2,400 px long side, WebP, typically 200–600 KB) per
     page.
  4. Upload them as Hub files and call `plan_sheets_save`.

  A 300-page set takes a few minutes in the background with a progress bar; the set is usable as pages finish.
  Server-side rendering was ruled out for now: Supabase Edge Functions and Netlify functions are too short-lived and
  small for big PDFs. We can move it to a worker later without changing the data.
- **Viewing:**
  - The phone first shows the preview picture: fast, light, and it works offline once cached.
  - Zooming past what the preview can show makes pdf.js render **just the visible area** from the original PDF.
  - It fetches only the bytes it needs (HTTP range requests on the 1-hour signed link, `disableAutoFetch`).
  - Tiles of 512 px are kept in memory with a size cap. iPhones crash above ~16 million pixels per canvas, so we never
    render a whole E-size sheet at full zoom.
  - On desktop, pdf.js renders the page directly.
- **Coordinates:** markups are stored as fractions of the page (0–1), so they line up on the preview, on a
  zoomed-in tile and when printed.
- **Revisions:**
  - A new set (rev C) gets its own sheets; old sheets and their markups stay as they were (evidence).
  - Later: "carry my open markups to the new revision" and a side-by-side compare.
- **Content Security Policy:** `worker-src 'self'` is already allowed. pdf.js may need `'wasm-unsafe-eval'` for some
  image types (JPX); we will try without it first and decide in the security review. Range fetches to the storage
  origin are already within `connect-src`.
- **Offline sets:** "Keep on this phone" stores the previews (and optionally the PDF) in the browser's storage.
  - This is a change to `public/sw.js`, which today keeps nothing.
  - It must be cleared on sign-out and listed in the privacy policy.

## 8. How a markup becomes an RFI (or a message)

1. Draw on the sheet, then **Done**. The browser saves the shapes (`plan_markup_save`, private by default) and renders
   the **marked-up picture**: the area around the drawing plus a small key map of the sheet. It uploads the picture to
   `hub-files` (`plan_markup_snapshot` → upload → `plan_markup_snapshot_done`).
2. **Ask as RFI** → subject + question → `plan_markup_to_rfi`:
   - writes `projects/<ref>/rfis/rfi_m…` through `hub_apply`, exactly like other RFIs. Status is **Submitted** (from
     a client, sub or architect) or **Draft** (from staff). Reference is "Sheet A2.1 · page 14 · Permit set · rev B";
     the picture is attached; `markup` holds the link back to the sheet and page;
   - is limited to 20 a day, the same as guest questions;
   - locks the markup (the RFI's picture must keep matching);
   - opens a chat "RFI: <subject>" with the person who asked. The office joins it by replying.

   The RFIs tab then shows the RFI with a **"View on sheet"** button. The two-way sync copies it to the Projects
   artifact like any website change.
3. **Send to…** → choose people → `plan_markup_send` opens a 1:1 (one person) or a group (several) and posts the note
   with the markup link. The people in that chat can then see the markup. The same mixing rule as chats applies.

## 9. Records, privacy and safety

- **Dated records for claims:**
  - Server time on every message.
  - Edits and deletes are allowed for 15 minutes (owner decision); earlier text is kept for the office and the export
    (question 3).
  - Every message carries a SHA-256 hash that includes the previous message's hash, so an exported chat shows that
    nothing was inserted, removed or changed afterwards. The export lists hashes and any removals with who, when and
    why.
  - Reads ("seen by … at …") are in the export too.
- **Remove (moderation):** the office can remove a message (a reason is required). The text and its earlier versions
  are wiped for good, files are hidden, then deleted from storage, and the removal is logged. Anyone can **Report** a
  message.
- **C3 (bank, card, tax numbers):** people *will* try to text their bank details to get paid.
  - **Text:** the database refuses routing numbers (with checksum), account numbers after "acct/routing/ACH…",
    13–19-digit runs and SSN/EIN shapes. The person sees: "This looks like a bank, card or tax number. Please don't
    send those here; call the office instead." The page warns before sending, too.
  - **Photos of checks, W-9s, voided checks** can't be detected. The Remove tool and a short line in the chat
    composer cover them ("Don't send bank details, W-9s or checks here").
  - **Owner decision 2026-12-03 #7 stands:** that data belongs in QuickBooks.
- **Photos:** re-saved on the phone before upload (strips GPS and camera data), as for site photos. Voice notes and
  videos go up as recorded; they can carry no GPS in the file we create, but uploaded videos can. Same open item as
  site photos.
- **Push text:** encrypted end-to-end to the phone (Apple/Google can't read it). It shows "Sam (Peak Plumbing): text…"
  on the lock screen unless the person turns previews off (question 5).
- **Retention:**
  - Messages, files and markups are kept with the project (7-year hold, provisional decision 3).
  - Push notices: 30 days after sending.
  - Unfinished uploads: 1 day.
  - The access log is kept for the life of the company.
  - User deletion: author names stay as written (the record); profiles follow the deletion step already planned.
- **New outside services:** none. Push uses the browser push services already listed. pdf.js is a library served from
  our own site. Translation (later, optional) would use the assistant's existing AI provider and needs its own row.

### DATA-MAP rows to add (owner OK needed)

| Field | Example | Class | Read | Write | Stored in | Retention |
|---|---|---|---|---|---|---|
| Chat: kind, name, members, link to an item, who made it, when | "Rough-in coordination": Sam, Val, Marco | C1, names C2 | Members; owner/admin/office of the company (logged) | Members through `msg_start` / `msg_add_people` | `conversations`, `conversation_members` | With the project |
| Message: text, author name, time, replies, @mentions, link, edits/deletes | "Cleanout at grid B5" | **C2** (personal communications); C3 refused | Members; office (logged); export | Author through `msg_send` (15-min edit/delete) | `messages` | With the project (7-year hold) |
| Earlier versions of edited/deleted messages | "Cleanout at grid B4" | C2 | Owner/admin/office, export | Database only | `message_revisions` | With the message; wiped by Remove |
| Attachments: photos, PDFs, voice notes, videos, Office/text files | IMG_2041.jpg, voice 0:12 | C2 (homes, people, voices) | Members of that chat; office | Uploader | Bucket `message-files`, `message_files` | With the project; Remove deletes |
| Read receipts and mute | Seen 10:42; muted 1 week | C2 | Chat members (times), the person (mute) | The person | `conversation_reads` | With the chat |
| Push notices (who, which message, when sent) | — | C1 | Nobody through the app | Database, sender | `message_notifications` | 30 days after sending |
| Reports | "Wrong grid" | C2 | Owner/admin/office | Members | `message_reports` | With the message |
| Office access log (opened / exported / removed) | Nicole opened "Sam ↔ Marco" | C1 | Owner/admin/office | Database only | `message_access_log` | Life of the company |
| Per-project chat switches | guest-to-guest off | C1 | People on the project | Owner/admin/office | `message_settings` | With the project |
| Plan sheets: page, sheet no., title, size, pictures | A2.1 "Floor plan" | C1 (plans may show a home's layout) | Staff on the project; guests whose portal shares that PDF | Staff on the project | `plan_sheets`, pictures in `hub-files` | With the document/project |
| Markups: shapes, note, author, scope, picture, RFI link | Cloud at C/4 "Beam size?" | C1, names C2; C3 refused | Author; staff once shared/published/RFI; viewers of the sheet if published; members of a chat it was sent to | Author (locked once an RFI) | `plan_markups`, picture in `hub-files` | With the project |
| Push devices of clients/subs/architects (change) | iPhone Safari | C2 | Nobody (as 0010) | The person | `push_subscriptions` | Kept while they are on a project |
| Sets kept on a phone for offline use (planned, phase 3) | Previews of A-sheets | C1 | That device | The person | Browser storage | Cleared on sign-out |

## 10. Realtime, push, offline

- **Realtime:** Supabase Realtime **Broadcast** on private channels. When a message is stored, a database trigger
  sends only ids to `conv:<id>` and to each member's `inbox:<user>`. The page then reads through `msg_open`, so
  message text never travels outside the access check.
  - Channel access is checked by a rule on `realtime.messages` using the same `msg_access`. The draft creates it only
    where Realtime exists; it is tested in the browser rehearsal, not the local DB.
  - Typing indicators and "online" dots (Presence) are skipped in phase 1: fewer moving parts, less tracking.
- **Push:** a new Edge Function `message-push` (same encryption code as `clock-out-reminders`) runs every minute and
  calls `msg_push_claim`:
  - it waits 20 seconds, so nothing is sent if you are reading the chat;
  - it sends nothing for what you already read;
  - it sends one push per chat ("3 new messages");
  - @mentions get through mute;
  - Spanish by the person's language;
  - tapping opens that chat (`sw.js` gets a message route, still only our own URLs).

  Email digest (opt-in, decision 2026-12-07 #5) comes in phase 5: "3 unread messages on 103 Granite Ridge", with no
  message text.
- **Offline / slow signal:**
  - The send box writes to an outbox on the phone (IndexedDB) with an id (`client_key`). It retries until the server
    answers, and the database refuses duplicates.
  - Photos are shrunk before upload, and uploads resume where they stopped.
  - Opened chats and sheet previews are cached for reading offline; a banner says "Offline: will send when connected".
  - Markups drawn offline are saved on the phone and sent when connected.

## 11. Attack tests

**Done in the draft** (`supabase/tests/messaging.sql`, about 160 checks, all passing). We checked that they fail when the
rules are weakened: with the mixing rule, the markup visibility rule and oversight loosened on purpose, 19 checks
failed.
- Signed out: no list, chat, people, sheets or tables.
- Other company's owner: can't open our "Everyone", people, chats by id, post, export, switches, counts or tables. The
  14-attacks sweep also probes every new function with our ids, and none answers.
- Unassigned field crew: no project chat.
- Client out of "Everyone" until switched in.
- Sub↔sub and sub+sub+client chats refused while the switch is off; allowed after; posting stops when it goes off
  again.
- No chats with people not on the project, or on another company's project.
- Same pair always gets the same 1:1.
- A sub can't read or post into a 1:1 or group he's not in, or mark it read; a client can't read a subs' group.
- Field crew can't read chats they're not in, change switches or export.
- Office oversight works, is logged, can't post into a 1:1, and posting into a group joins it; the oversight list
  stays out of the normal inbox.
- What a message may carry:
  - limits: 4,001 characters; empty; 30 a minute;
  - C3: routing + account number, SSN, card number;
  - @mention of a non-member; reply into another chat;
  - links: URL, path trick, extra key, unseen markup;
  - attachments: someone else's Hub file;
  - outbox retry stores once; bad outbox id.
- Direct inserts and updates to messages, members and switches, earlier versions read by a guest, and the push sender
  run by a website user: all refused.
- Edit/delete only own, only for 15 minutes; earlier versions kept. Remove: office only, reason required, wipes
  earlier versions, closes reports.
- Hash chain links every message and matches its content.
- Removed sub loses the chat and gets no notifications.
- Notifications:
  - none to the author, to muted people or to non-members; @mention gets through mute;
  - the sender sends one push per chat, never twice, and nothing for a chat already read;
  - the unread badge clears.
- Guests can turn on push; people on nothing can't; the reminder clean-up keeps guests' devices.
- Attachments:
  - SVG/HTML refused; over 100 MB refused; voice notes over 10 minutes refused;
  - storing a file someone else registered, or an unregistered path, is refused; no overwriting;
  - a file can't be sent into another chat or sent twice;
  - members can open files; a client or outsider can't;
  - a removed file is hidden and the office can delete it.
- Export: office only, logged, includes earlier versions and hashes, excludes removed text.
- Sheets:
  - indexing refused for subs and outsiders, for a PDF not on that document, a money PDF, a money picture, or page 0;
  - field staff on the job can index;
  - the architect with Plans shared sees sheets and pictures; the client without it sees none and can't mark up.
- Markups:
  - refused: unknown shape, point off the page, extra key, C3 in text, CSS in a colour, 201 shapes, a guest
    publishing;
  - private drafts stay private (guest's and a coworker's);
  - a sub can't use the architect's markup;
  - no RFI without the picture; SVG picture refused;
  - the RFI is correct (status, reference, picture, link) and shows in the Hub RFIs tab for field staff;
  - double RFI refused; locked after RFI; the RFI chat opens;
  - the client can't open the markup picture;
  - published markups show to guests who see the sheet;
  - sending a markup lets the recipient see it, but not before; sending to a sub while the switch is off is refused.

**To add with the build:**
- `scripts/rehearsal/messages.cjs` (browser): two phones, realtime arrival, ✓✓, offline outbox, voice note, push tap
  opens the chat, Spanish UI.
- The Realtime channel rule: another person subscribing to `conv:<id>` or `inbox:<someone else>` gets nothing.
- `/_msg/<id>` and `/_blob` for sheet pictures: 404 for outsiders.
- Hostile message text and file names (script tags, RTL, 10k emoji) in `attacks14.cjs`; `security-scan.mjs` for any
  new HTML sink (chat bubbles must render text only).
- pdf.js with a hostile PDF (font/JS tricks): no script runs; eval is off.
- Synthetic users: 3 companies × staff/subs/clients chatting and marking up, then cross-company attacks from the
  browser.

## 12. Build order and estimates

Working days of build time, each step ending with its tests, the nightly run and a deploy when the owner says so.

| Phase | What | Estimate |
|---|---|---|
| 0 | Owner answers §13 and OKs the DATA-MAP rows. Adjust the draft migration | — |
| 1 | **Messages core:** migration (tables, functions, bucket); Messages list and chat on phone and desktop; "Everyone", groups, 1:1s; photos and files; replies; @mentions; ✓ / ✓✓ and unread badges; Realtime pings; outbox; chat switches; Spanish | 7–9 |
| 2 | **Notifications:** `message-push` function, guest push sign-up, mute, tap-to-open, quiet bundling | 3–4 |
| 3 | **Plans viewer:** "Prepare sheets" (pdf.js in the browser), sheet grid, viewer with pinch and region re-render, "Keep on this phone", "Upload to view in Plans" on Documents | 6–8 |
| 4 | **Markup:** tools, marked-up picture, Ask as RFI (with "View on sheet" in the RFIs tab), Send to…, published layer for staff, markups offline | 5–7 |
| 5 | **Records & extras:** voice notes, link a message to an RFI/punch item, export (PDF + ZIP + record), Report/Remove, office oversight screen, email digest, retention job | 4–6 |
| 6 | **Hardening:** browser rehearsals, synthetic users, security scan, privacy policy update from DATA-MAP | 2–3 |
| | **Total** | **27–37 days** |

Phases 1–2 can go live before plans; 3–4 can follow without waiting for 5.

## 13. Questions for the owner — answered 2026-12-09

**Owner's answers (2026-12-09), as built:**
1. **Client in "Everyone on <project>"** only when the office switches it on for that project (Chat settings →
   "Client is in Everyone"). Otherwise the client has their own chat with the office.
2. **Reading every chat on a project** (for disputes): owner, admin **and** office. Each opening of a chat they are
   not in is logged (Oversight & export → Access log), and everyone sees the first-open notice in Messages.
3. **Deleted messages** are hidden in the chat; a copy is kept that only the office (in the chat: "Earlier versions")
   and the export can see. The office's "Remove" truly erases text and files, and keeps only who, when and why.
4. **Subs and architects** may submit a markup as an RFI even if their portal hides the RFIs tab. It arrives as
   "Submitted"; answers come back in Messages ("RFI: <subject>" chat). Clients still need RFIs in their portal
   (decision 2026-12-07); without it they use "Send to…".
5. **Lock-screen previews** show the message text by default; each person can turn previews off (Messages → ⋯ →
   "Show the message text on the lock screen"). Off: "2 new messages" only.

The questions as they were asked:

1. **Client in the project-wide chat?** Proposal: "Everyone on <project>" is our staff, subs and architect. The client
   is added only when the office switches it on for that project, and you talk to the client in their own chat.
   OK?
2. **Office can read every chat on your projects**, including a sub's 1:1 with a worker, for disputes. Each time they
   open one they are not in, it's logged, and everyone is told when they first open Messages ("Your company can review
   project messages"). Who should have this: owner, admin **and** office (Nicole), or owner and admin only?
3. **Deleted messages:** hidden from the chat, but a copy kept that only the office and the export can see (claims
   need it). The office's "Remove" truly erases (for bank numbers and the like). OK?
4. **RFIs from the plans:** may a sub or architect submit a markup as an RFI even if their portal doesn't show the RFIs
   tab? (Proposal: yes. It arrives as "Submitted" for the office, and they get answers in Messages.)
5. **Lock-screen previews:** show the message text in the notification (like WhatsApp), with each person able to turn
   it off? Or never show text, only "New message from Sam"?

Already decided, so not asked again: sub-to-sub chats off by default with the office switch; edit/delete own messages
for 15 minutes; push and in-app for everyone with email optional; no bank or tax data in the app.

## 14. Assumptions and limits

- Supabase Realtime Broadcast "from database" (`realtime.send`) and private channels are enabled on the project, and
  storage range requests work on signed links. Both are checked in the first rehearsal; if not, Postgres Changes is
  the fallback.
- Plan sets come from Hub documents with an uploaded PDF. Dropbox-only sets must be uploaded once.
- Sheet number and title detection depends on the title block having real text. Scanned sets get "Page 14" until
  someone types the number.
- The local test database has no Realtime or Storage API; their rules are tested in the browser rehearsal.
- Estimates assume one builder working on this alone and no surprises from pdf.js on old iPhones.

## Plans tab in the Hub (owner OK 2026-12-09; built 2026-12-09, `0044_plans_tab_takeoff.sql`, DATA-MAP §8ai)
Owner: "allow subs and other people to view plans within the project, much like we have the photo preview … I okay it."
- **Where:** a "Plans" entry in each Hub project's menu (Field group, after Plans & Documents), for staff and, in their
  portal, for clients, subs and architects (with their Documents screen on). Code: `src/hub/plans.ts`, API
  `/api/hub/plans` → `plan_hub`.
- **What:** a grid of sheet pictures (2 across on a phone), grouped by plan set. The current set comes first; older
  revisions (records marked Superseded / Void) sit under "Older revisions" and are kept, never deleted. Tapping a sheet
  opens the existing viewer (`/plans/<project>?sheet=…&from=hub`): pinch-zoom, markup, comments, "Make RFI"; its back
  button returns to the Hub's Plans tab.
- **Upload plans** (staff on the project, field crew included, the same rule as documents): the PDF is saved as a "plans"
  record in Plans & Documents (not a money file), optionally marking the current set Superseded, and the viewer then
  prepares the sheet pictures by itself with a progress bar (no review step; sheet numbers are read from the page and
  can be corrected with "Prepare again"). A set with a PDF but no sheets shows "Prepare sheets".
- **Who sees what:** unchanged from §6–§8: guests see only sheets whose PDF their portal shares (`plan_sheet_visible` →
  `hub_guest_file_ok`), and only the set's title; private markups stay private. "Open as them" doesn't show the tab.
- **Start takeoff** (owner / admin / office) links to Estimate / Takeoff with the current set picked (AI takeoff,
  estimator Phase 4).
- `/plans` keeps working as before and has a "Plans in the Hub" link.

## Mark up from inside the project (owner 2026-12-10, usability fix)
Owner: "When I press a specific plan, it opens the little menu … when I press Open, it just takes me to another browser tab.
I need it to be within the project." Cause: plan PDFs in Plans & Documents only had the raw file link (`target=_blank`), so
the viewer above was reachable only from the Plans tab, which the owner hadn't found. Fix (`src/hub/plans.ts`,
`src/components/plans/Plans.tsx`), no data or rule changes:
- **Plans & Documents:** every plans / spec document with a PDF has a primary **View & mark up** on its row and at the top of
  its form; "Open" on those PDFs opens the viewer in the same browser tab, with a small **Download** for the raw file. A set
  whose sheets aren't prepared yet is prepared on the way (progress bar), then its first sheet opens
  (`/plans/<project>?prepare=<file>&doc=<doc>&from=hub&open=1&back=documents`).
- **Plans tab:** each set has **View & mark up** (its first sheet; prepared first if needed); "Prepare sheets" also opens the
  sheet when done.
- **Viewer:** "← Back to <project>" returns to the Hub tab it came from (`/hub#documents` or `/hub#plans`, kept in the
  address); a big **Mark up** button (pencil) under the sheet, tools 44 px tall on a phone; a one-time hint "Draw on the
  sheet, Save, then Ask as RFI or Send as message" (`localStorage` `ubp-pl-hint`, DATA-MAP); after Save the markup shows
  under the sheet with **Ask as RFI** and **Send as message** (was "Send to…", EN/ES). The viewer's top bar was clipped to
  8 px by a class shared with the progress bar; fixed.
- Tests: `scripts/rehearsal/plans.cjs` walks the owner's path on a computer and a phone (Documents → View & mark up →
  prepare → cloud → Save → Ask as RFI → RFI in the Hub; → Send as message → message; Back; Plans tab set) and fails on any
  new browser tab. Screenshots: `docs/screenshots/plan-markup/`.
