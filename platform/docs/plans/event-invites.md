# Event invites and email reminders — plan (owner request 2026-12-17)

Status: **plan, waiting for the owner's OK on the data rows (§4) and the owner steps (§6).** Nothing is built yet.

## 1. What the owner asked for
- In the Calendar's Add event form, a **people picker**: a dropdown of everyone in the company and every subcontractor.
  Picking one makes a chip (like starting an iMessage group), and the next tap opens the dropdown again. Several people per event.
- The picker knows each person's email (and phone, for texts later).
- A person added to an event gets an **email right away** ("you've been added"), then **reminders**:
  the day before at about 5 pm, and the morning of the event at about 7 am, or 1 hour before if the event has a start time (owner, 2026-12-17: "this is good and the initial notification").
- **Everyone** who can add events can invite people, field foremen included (owner, 2026-12-17).
- Subs' emails only need to say that there is an event (owner: "whatever is best for them, just know there is an event").
- The email comes **from admin@ultrabuildersllc.com** (owner: "admin may be best").
- Text messages come later on the same setup.

## 2. How it works (proposal)
**Picker (Hub page add-on, like the other `src/hub/*.ts` modules).**
- The list comes from:
  - company staff (the same list New chat uses, `msg_people_company`);
  - subcontractors (`subs/*` in the Hub, plus the portal `contacts` table).
- Typing filters the list. A person with no email on file shows "no email on file": they can still be added, but they get no email.
- EAS Framing appears as our crew, never as a sub (CLAUDE.md).

**What is stored on the event.** `attendees[]` holds `{kind: staff|sub|contact, ref, name}` only.
- The email address is **not** copied onto the event. It is looked up when the email is sent, so a corrected address is used, and the event record holds no extra personal data.

**Queue.** When an event is saved, a database trigger compares the old and new versions and writes rows to a new `event_notices` table:
- "added" for each new person;
- "changed" when the date or time moves (and the reminders are re-planned);
- "removed" for a person taken off;
- "cancelled" when the event's status becomes Cancelled;
- plus the planned reminders.
Times are in Denver time. A reminder whose time has already passed is never sent.

**Sender.** A new server function, `event-notices`, runs every 5 minutes (the same pg_cron set-up as the clock-out reminders).
- It sends the due rows through Resend from admin@ultrabuildersllc.com, with replies going to admin@.
- It records what was sent or what failed.
- It runs only on the server, with a key held only there.

**What the email says.**
- **Sub:** "Ultra Builders added you to: *Plumbing rough-in inspection*, *Mon Dec 22, 9:00 am*, *40 Mt Wilson Rd, Telluride*. Questions? Reply to this email." It also carries an **Add to calendar** attachment (.ics). There are no notes, no money and no other attendees' names.
- **Staff:** the same, plus a link to the event in the Hub.
- **Every email:** a footer saying "You got this because Ultra Builders added you to a job event. Reply STOP and we'll take you off."
  - The office can then tick "No event emails" on that person, and the sender skips them.

**Limits.**
- No more than 5 emails per person per event per day.
- No more than 300 a day for the company.
- An event edited several times within a few minutes sends one "changed" email, not several.

## 3. What does not change
- Who can add or change events stays as it is (staff, field included).
- Subs and clients still can't add events.
- Nothing is sent from Gmail. The admin@ mailbox only receives replies.

## 4. Data rows for DATA-MAP.md (need the owner's OK before building)

| What | Where | Class | Who can read | Kept | Notes |
|---|---|---|---|---|---|
| Event attendees: `attendees[]` {kind, ref, name} on `projects/<id>/events/<id>` | `hub_docs` | C1 / C2 (names) | All company staff (as events today); not on client/sub portals | With the event | No emails or phones stored on the event |
| Event notices: event path, recipient ref, kind (added / changed / removed / cancelled / day-before / morning / hour-before), send time, sent time, status, error text | `event_notices` (new table, RLS: staff of the company read; nobody writes from the browser; only the trigger and the server function) | C2 (who was told about what) | Owner, admin, office | Finished rows: 90 days, then deleted; queued reminders and the "already told" rows of an event still ahead are kept (0058) | Attack tests: guest / other company / field can't read or write |
| "No event emails" flag on a person | `subs/<id>` field `noEventEmails`; staff: `company_members.no_event_emails` | C1 | Staff | Until changed | Set when someone replies STOP |
| Resend (email sending) for event emails | Third-party processor | Sends: recipient email, name, event title, date/time, project address | — | Resend's own log retention | Already our provider for sign-in codes; this adds a second use |

## 5. Tests
- **Unit tests:**
  - reminder times: 5 pm the day before and 7 am the morning of (Denver, including daylight-saving days), or 1 hour before when there is a start time;
  - skipping times that have passed;
  - re-planning when the date moves;
  - nothing for cancelled or removed people;
  - limits and folding of rapid edits.
- **Database tests:** RLS on `event_notices` (attack tests), and the trigger output for add / change / remove / cancel.
- **Rehearsal (browser):**
  - chips: add, remove, filter, "no email on file";
  - attendees saved;
  - the queue filled;
  - the sender run against a **fake** email server on the local copy (no real email leaves the test stack), with the emails checked for their content: no notes, no money, the right sender and reply-to.
- **Phone check** of the picker at 390 px.

## 6. Owner steps (the owner does these; nothing goes live without them)
1. **OK the data rows in §4.**
2. **A Resend key with sending access**, saved as a server-function secret in the Supabase dashboard. Claude never sees it.
3. **Sender:** the domain verified in Resend is mail.ultrabuildersllc.com (sign-in codes use it), so emails come from "Ultra Builders <admin@mail.ultrabuildersllc.com>" and replies go to admin@ultrabuildersllc.com. No new domain needed.
4. **Run the database change** (the new table, the trigger and the 5-minute schedule). Claude gives the SQL; the owner runs it.
5. **Deploy the `event-notices` server function** (an Edge Function deploy needs the owner's OK).
- Texts later need a text provider (e.g. Twilio): another account, another key and another DATA-MAP row, as a separate plan.

## 7. Open points (defaults unless the owner says otherwise)
- **Staff phone numbers** aren't stored anywhere usable today. They aren't needed for email. For texts, a phone field on each team member's profile would be added later.
- **Many subs have no email on file.** The picker shows that, and adding the email on the Subs page fixes it for every future event.
- **Client invites** (homeowners) are not part of this. They can be added later the same way.

## Reliability fixes (Codex review round 6, 2026-12-21; migration 0058 + function update, NOT yet run / deployed)
- **Retention (R6-06):** only finished rows are cleaned up after 90 days; a reminder queued months ahead and the "already
  told" rows of a live event are kept.
- **Bad data (R6-07):** a sub card's "No event emails" is read safely; an unreadable value means "don't email" and closes
  only that row. Each row is handled on its own, so bad data can't stop the queue for anyone else.
- **Sending (R6-08):** each email has a 10-second limit and the run a 90-second budget; results are saved one at a time;
  rows not tried in time go back to the queue without using an attempt; the calendar file's DTSTAMP / SEQUENCE come from
  the notice, so a retry is the same email and Resend's idempotency key matches (a 409 means an earlier try was accepted).
- **Stale notes (R6-09):** a removal or cancel note is checked again on every claim and closed if the person is back on a
  live event or a newer invite was queued.
- Tests: `supabase/tests/event_notices_r6.sql`, `supabase/functions/event-notices/notices.test.mjs` (mock provider).
