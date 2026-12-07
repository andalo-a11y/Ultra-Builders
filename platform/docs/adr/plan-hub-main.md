# Plan: Project Hub as the main place, sharing chosen parts, RFIs, messages, logo and backgrounds

Status: **approved** 2026-12-07 (owner requests 2026-12-06; decisions below). Data rows recorded in DATA-MAP.md §8n.

## What the owner asked for (2026-12-06)
- "Let's make the project hub the main thing." Today there are two separate project lists (the website's Projects
  and the Hub's projects); a new company saw an empty Projects page and a Hub with different projects.
- Sharing with subs and clients: "select specific projects … select stuff, create it, and then share it. And then
  that's the exact display they're going to see based off what I choose or one of the admins choose."
- An **RFI** section ("the word needs to be there"), and a way for clients and subs to ask questions or leave notes,
  with a **push notification** to our staff, and even messages between subs, inside the app.
- **Company logo** in Settings, used across the site (the Hub's main screen, next to company names). The person's
  own circle in the side menu keeps their initial.
- **Backgrounds** like choosing an iPhone wallpaper: a gallery of free-license stock photos plus "upload your own";
  a new company starts plain and gets an obvious "Choose your background" step.

## 1. One project list: the Hub's
- The Hub's projects are **the** projects. Home and the Projects page list them (same cards, saved views still work);
  opening one opens it in the Hub. **Add a Project** exists in one place (the Hub's dialog: address / lot + type).
- Each Hub project gets its website side (punch & tasks, client & sub sharing) automatically: the website's
  `projects` table gets a `hub_ref` column linking it to the Hub project, created on first use.
- **Existing website projects** are matched to Hub projects by name/address. Claude lists the proposed matches;
  the owner confirms them; unmatched ones are listed, never deleted.
- **Punch lists:** the Hub's Punch tab becomes the one punch list. Punch items that exist only on the website are
  copied into the Hub punch list (add-only, nothing deleted), after the owner sees the list.
- **Status (2026-12-07): built, migration 0016.** Projects lists the Hub's projects (a card opens the Hub; its ⋯ menu
  has "Items & client sharing"); "+ New project" opens the Hub's Add a Project; owners/admins match old website
  projects on Projects → Match. Still to do: saved views (filter/sort/group) on the Hub list (they work on the
  unmatched list today), and copying website-only punch items into the Hub, which waits for step 4 because clients
  and subs see shared website items today.

## 2. Sharing chosen parts with a client or sub ("Share builder")
On a Hub project, owner/admin/office press **Share**, then choose, step by step:
1. **Who:** the client and architect, a sub company, or chosen people (they get an invite and sign in with an
   emailed code, as today).
2. **What sections:** Punch list, Phases / Schedule, Photos, Documents & plans, RFIs, Selections. **Money**
   (invoices, bills, draws, budget, job cost, change-order amounts) is never on the list for subs. For clients, money
   is off unless the owner turns on a specific section later.
3. **Which items:** everything in that section, only items matching a condition ("Location is Kitchen"), or
   hand-picked items (tick boxes).
4. **What details:** the same field checkboxes as today's Client & sub views. Our crew's names are never shown;
   the company name and logo are.
5. **Preview as them**, then **Publish**. Changes apply right away; **Unpublish** removes it.

The database enforces all of it, as with 0014: guests read only through a function that returns exactly the
published sections, items and fields, and can't read the Hub tables directly. It reuses 0014's audiences, filters
and preview, extended from website items to Hub sections.

### 2b. Share builder part 2: Photos and Documents (owner OK 2026-12-07; built, migration 0019)
Owner decisions: guests get only the photos stored on our site (never Dropbox links); change orders never go out;
contracts and Loan / Legal documents only when hand-picked.
Today a Hub file (`/_blob/<id>`) opens only for company staff (money files only for owner/admin/office), and guests
never read `hub_files` or the `hub-files` bucket. Part 2 adds two sections to the Share page and one file rule.
- **Site Photos** (Hub Photos tab): shared by site visit (day). Which items: all days, days matching a condition
  (date before/after, building), or hand-picked days. Guests see the day, building, and the thumbnails stored on
  our site, with a lightbox. **Never the Dropbox links** (they open our own Dropbox folders).
- **Plans & Documents** (Hub Documents tab): shared by document. Which items: all, matching a condition (type,
  discipline, status), or hand-picked. Details to tick: date, discipline, rev/set, status, from, notes, files.
  **Change orders (type "co") never go out** (amounts); `coAmount`, budget line and linked estimate are never fields.
- **Photos on punch items**: a new "Photos" detail on punch list shares, so a sub sees the picture of the issue.
- **File rule:** a new database check `guest_hub_file(project, file id)` answers yes only if the file is attached to
  a record the guest can see right now through a published share (and the file is not a money file). The `hub-files`
  storage read rule gets the same check for guests, so `/_blob/<id>` gives them the same 1-hour link staff get,
  signed with their own session (no service key). Guests still can't list the bucket or read `hub_files`. Unpublishing stops new links at once; a link already handed out works
  until its hour ends.
- Attack tests: a guest can't open a file from an unshared record, a money file, another project's or another
  company's file, a change-order file, or a file after unpublish; field-only details never leak.

## 3. RFIs (Requests for Information)
An RFI is a formal written question, usually from us or a sub to the architect or engineer, when the drawings or
specs are unclear, conflict, or are missing something ("Detail 4/A5.1 doesn't show the beam pocket; what size?").
It is numbered, dated, has a "response needed by" date, and records the answer and whether it changes cost or time.
Contracts often require questions to go through RFIs, so the record matters in disputes.
- New Hub tab **RFIs** (in the Field group, next to Documents): list with number (RFI-001, auto), subject, status
  (Draft, Sent, Answered, Closed), sent to, response needed by (overdue in red), ball in court.
- RFI page: question, suggested answer (optional), drawing/spec reference (sheet and detail, links to the plan page
  from Documents), attachments/photos, the answer, who answered and when, **cost impact** and **schedule impact**
  (Yes / No / Not yet known; amounts are never filled in by Claude), and a link to a change order if one follows.
- **Subs and clients can submit an RFI or a question** from their shared view (if the share includes RFIs).
  It arrives as "Submitted" for the office to review, number and send on.
- Export: RFI log as CSV/PDF for meetings.
- **Status (2026-12-07): built for staff, migration 0017.** RFIs tab (Field group): numbered RFI-001…, Draft / Sent /
  Answered / Closed, overdue in red, ball in court, cost/schedule impact (Yes / No / Not yet known), history, CSV log
  and Print. All staff, field included, can write RFIs; only drafts can be deleted. Still to do: attachments/photos
  and links to plan pages, and client/sub submissions (step 4).

## 4. Messages and notifications
- **Conversations live on things**: each RFI, punch item, phase and photo has a thread. A client or sub can write
  in the threads of items shared with them. "Visible to client/sub" vs "Staff only" per message, as today.
- **Project messages:** one general thread per project per audience (e.g. "Client", "Sam's Electric").
- **Sub-to-sub messages:** off by default; the office turns them on per project. Staff always see these threads.
- **Notifications:** push (the reminders system from 0010, extended), an in-app Inbox count, and an optional email
  digest. Who gets what: whoever the item is assigned to or the ball is with, plus the project's office people.
  Everyone can mute a project or switch email off.

## 5. Company logo
- Company settings → **Logo**: upload PNG, JPG or WebP (no SVG: it can carry scripts), up to 2 MB. Cropped square
  in the browser and re-saved (strips hidden photo data).
- Used on: the Hub's top badge and company view header, the side menu's top brand mark, the company switcher, client
  and sub views ("Handled by" + logo), and later emails and PDFs. The person's own circle keeps their initial.
- No logo: the letters, as today.

## 6. Backgrounds
- Company settings → **Background**: a gallery of about 12 **free-license stock photos** (Unsplash/Pexels license:
  free for commercial use, no permission needed), served from our own site (no calls to the stock site), plus plain
  dark and two soft gradients, plus **Upload your own** (JPG/PNG/WebP, up to 5 MB, re-saved in the browser).
  Photos: a mix of construction (timber frame, job site at dusk, concrete, blueprints) and general (mountains,
  forest, desert, city, abstract), so it works for any business. Credits listed in `public/wallpapers/CREDITS.md`.
- New companies start on **plain dark**; setup shows "Choose your background" (with Skip).
- **Each person can override** the company background for themselves (My settings), like a phone wallpaper.

## Data (DATA-MAP rows to add — owner OK needed first)
| Field | Class | Who reads / writes | Stored in | Retention / deletion |
|---|---|---|---|---|
| Hub link on website project (`projects.hub_ref`) | C1 | Company staff / created automatically | `projects` | With the project |
| Share builder settings (who, sections, items, fields) | C1 | Staff of the project / owner, admin, office | `view_shares` (extended) | Until unpublished; with the project |
| RFI records (question, answer, references, dates, impacts, asked by, sent to) | C1, names C2 | Project staff; shared clients/subs per share | `hub_docs` `projects/<id>/rfis/*` | With the project; copied to the Projects artifact by the two-way sync |
| Messages (text, author, audience, time) | C2 (personal communications) | Author, project staff, and the audience it was written for | new `messages` table, RLS + attack tests | With the project; author can edit/delete own for 15 min |
| Notification settings and inbox entries | C2 | The person only | `user_preferences`, new `notifications` table | 90 days for inbox entries |
| Company logo file | C1 | Everyone who can see the company (incl. its guests) / owner, admin | Storage bucket `branding` | Until replaced; deleted with the company |
| Company background choice / uploaded background file | C1 | Company members and guests / owner, admin | `companies.branding` jsonb + bucket `branding` | Same |
| Personal background choice | C1 | The person | `user_preferences` | Same as preferences |

No new outside service, except that stock photos are copied once from Unsplash/Pexels into our site.

## Order of work (each step: tests, nightly run, then deploy when the owner says so)
1. Logo + backgrounds (visible right away; small).
2. One project list (Hub = main), with the owner confirming project matches.
3. RFIs tab (staff first).
4. Share builder on Hub projects (clients and subs see exactly what was chosen), including RFI submissions. **Part 1 built (0018): punch, schedule, RFIs + client/sub questions. Part 2 built (0019): site photos, plans & documents, photos on punch items.**
5. Messages + push notifications, then sub-to-sub messages.

## Owner decisions (2026-12-07)
1. DATA-MAP rows above: **approved** (DATA-MAP.md §8n).
2. The Hub's Punch tab becomes the only punch list (website-only punch items copied in after the owner sees the list, nothing deleted): **yes**.
3. Sub-to-sub messages: **off by default**, turned on per project by the office.
4. Clients may also submit RFIs/questions: **yes**.
5. Notifications: **push + in-app for everyone, email digest opt-in**.
6. Start with step 1 (logo + backgrounds).
