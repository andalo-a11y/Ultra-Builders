# Plan: the project journal (each day fills itself in; clients see it after one tap)

Status: **OK TO BUILD** (owner, 2026-12-23), with the four suggestions in section 7 and the database update, "as long as
you're actually referring to effective daily logs and other applications and referring to what people find easy to
understand and comprehend, as well as use and have it look nice". Section 9 is that check. The production database
update is still run by the owner. **Built on the branch 2026-12-23, not live** (0059, `src/hub/journal.ts`). Builds on `docs/plans/daily-logs.md` (0042, already built).

**Owner, 2026-12-23:** photos coming in from Dropbox and timesheets marked for a project should go to that project's
daily log; keep it "as like a journal"; look at it by day, week or month, "kind of like the calendar"; show clients
what was done on a specific day. **Decided:** a client sees a day only after one-tap approval.

## 1. Why the Daily Log looks empty today
- A day is saved only when someone opens it, fills it in and presses Send. That day's photos, crew and inspections are
  looked up when the day is opened (`daily_log_get`), but a day nobody opened has no log.
- Clients see only "Updates" that the office writes by hand and publishes, and only if that screen is on in their portal.

## 2. What it does

**A day appears on its own** as soon as one of these exists for that project and date. Nobody has to start it.

| Source (already in the app) | Your team sees | The client sees after approval |
|---|---|---|
| Site photos with that date, from Dropbox or added in the app | All of them | The ones picked (up to 12) |
| Time clock entries for that project | Who, what work, their notes; hours for owner / admin / office only | The kind of work: "Framing and drywall". No names, hours or notes |
| Calendar inspections | All results | Passed ones |
| Calendar deliveries | All | Ones marked done |
| Punch items finished that day | Titles | How many |
| Weather, where the job has a map pin and a reading came in | Yes | Yes |
| The foreman's daily log, if one was sent | All of it | Only what the approver adds to the text |

Never shown to a client: hours, costs, names of crew, visitors, delays and problems, raw notes, failed inspections.
Time entries for "Other location" belong to no project, so they never appear.

**Three views, on phone and computer:**
- **Day:** a short "what was done", then the photos. Arrows go to the previous and next day that has something.
- **Week:** one line per day with its best photo.
- **Month:** a calendar with a photo on each day that has one, and a dot on days with work but no photo. Tap to open.

**Approving**
1. The office sees **Waiting for approval**: each day exactly as the client will see it, text and photos together.
2. **Approve** shares that day. **Approve week** shares the days shown on that screen, after listing them.
3. The text can be edited, photos added or taken out, and a day marked **Don't share**.
4. **Undo** and **Take back** hide a day from the client again.
5. Owner, admin and office can approve. Field staff can't.

**After approval the client's copy is frozen.** If more photos or time come in later, the client's day does not change;
the office sees "4 new photos since you approved" and can approve again.

**The client's page** ("Updates" today, renamed **Journal**) gets the same Day / Week / Month views, with approved days
only. Weekly updates written by hand stay and show in the same place.

## 3. How the text is written
From fixed wording, not AI: the work buttons on the time clock become a sentence, for example "Framing and electrical
work. Framing inspection passed. 2 punch items finished." Crew notes are never copied in, because they can be blunt or
name people. The approver can add a line. If there are only photos, the text says "Site photos from this day".

An AI-written version could come later using the existing "Draft it for me" button. It isn't needed for this.

## 4. How it is built
- **Days are worked out when the page is opened**, from the records above. There is no nightly job to fail, nothing is
  stored twice, and past days show up for the team straight away.
- **Approving saves a copy** in its own table, `project_journal` (migration `0059_project_journal.sql`), at most one live
  copy per project and day. A shared copy can't be edited, only taken back; sharing again adds a new one, so the record of
  what the client saw stays.
- `journal_days` (read, staff on the job), `journal_share` and `journal_unshare` (owner / admin / office), `journal_portal`
  (what a client gets). The approver sends exactly the text and photos on the screen, how many photos the day had, and
  which copy they saw; if any of that changed, nothing is shared and they are asked to look again.
- **Changed from the first plan** (after comparing with an independent Claude design, not Codex): a separate table instead
  of adding to `client_updates`, whose rules (title, day range, drafts, locks) would have had to be loosened; and photos
  must belong to that day, not just to the project.
- **Independent Claude review** (not Codex, 2026-12-23), all fixed and tested: switching projects kept the old project's
  Journal (an approval would have gone to the wrong job); words typed but never shared looked shared; a day with only a
  sent daily log was missing; a day could wait for approval with nothing to approve; a photo moved to another day blocked
  sharing again; a client's read error looked like an empty Journal; weather now shows in the week too. Month view with two
  years of photos: about 260 ms before, about 40 ms after (practice database).
- **Where:** the first choice in the Daily Log tab for the office; the crew still opens on today's log to fill in. Clients
  see it as "Journal" (the Updates screen).
- **The signed daily log stays** behind a "Full log" button on each day. It is the locked record for delays and change
  orders, and the journal never changes it.

**Considered and not chosen:** a nightly job that writes a log for every job and day. It would fill the formal log with
days nobody checked, and would go stale whenever a photo or timesheet arrived late.

## 5. Privacy and security
- The database, not the page, decides what a client gets: approved copies only, for projects in their portal. Subs get
  nothing, as today.
- A photo in an approved day opens for that portal's people; taking the day back closes it, unless they can see the
  photo another way.
- **Site Photos is separate.** If a client's portal has that screen on, they already see site photos without approval.
- The approver checks photos for people, plates and papers. The app can't judge that.
- Data rows to add to DATA-MAP §8ag before the migration: journal day (C1), "not shared" state (C1), and an approved
  day's text and photo ids (C1 shared with the client; photos C2). No new outside service. No C3.

## 6. Steps
1. **Team journal:** Day / Week / Month for staff.
2. **Approval:** the waiting list, Approve, Approve week, Don't share, Take back.
3. **Client Journal page** in the portal, in English and Spanish.
4. **Later, if wanted:** a weekly reminder to the approver, PDF of a month, AI wording.

Steps 1–3 go live together, so the team doesn't get a page that leads nowhere.

**Tests:** attack tests (client, sub, field, other company, signed out; unapproved and taken-back days and their
photos); time zone at midnight; late photos after approval; two people approving at once; a project with hundreds of
photo days; phone, tablet and computer; Spanish; Reduce Motion; keeping your place when you return to the list.

**Before building** (the 9-step workflow): get Codex's own proposal without showing it this one, then compare. This
session can only reach Codex through GitHub.

## 7. Questions, with my suggestion
1. **Who approves?** Owner, admin and office. *Suggested: yes; Nicole day to day.*
2. **Past days:** let the team see them right away, and show clients none until approved? *Suggested: yes.*
3. **Site Photos in client portals:** leave as it is, or turn it off for clients who get the Journal, so every photo is
   approved first? *Suggested: turn it off per client as you turn the Journal on.*
4. **Punch items:** show clients only the number finished? *Suggested: yes; titles can read badly out of context.*

## 8. Limits
- The journal is only as good as its sources: photos in the wrong Dropbox day folder, or a crew clocked in on the wrong
  job, show on the wrong day or project until someone fixes the record.
- Dropbox photos appear after the photo copy has run, not the moment they are taken. Videos stay in Dropbox.
- Subs' work shows only if the foreman logs it or someone adds it, because subs don't use our time clock.
- Not checked yet: how many past days have photos or time on each live project, and whether each project has a map pin
  for weather.

## 9. What other apps do, and what we take from it (checked 2026-12-23)
Read on the makers' own pages unless marked. Vendor pages describe their product at its best, and review sites are
individual opinions.

| What we found | What the journal does |
|---|---|
| CompanyCam shares one project timeline link: it updates itself, single photos can be hidden, and it can be switched off ([page](https://companycam.com/blog/share-projects-from-start-to-finish)) | Fills itself in; tap a photo to leave it out; take a day back. We add approval, because the owner wants to check first |
| Buildertrend daily logs: choose who may view each one, weather filled in from the job's address, several photos at once ([page](https://buildertrend.com/help-article/daily-logs-on-mobile/)) | Same, without anyone having to start a log |
| Raken: search summaries of its reviews praise quick phone entry, dated photos and automatic weather (review pages not read directly) | Nobody types anything unless they want to add a line |
| Houzz survey: once work starts, understanding timeline changes and staying on schedule is the top challenge (28% of those who had one), then timely, accurate communication (19%) ([page](https://pro.houzz.com/pro-learn/blog/what-homeowners-want-from-pros-right-now)) | Short, dated, plain-words entries. **Idea for later, needs the owner's OK:** a "Coming up next" line from the schedule |
| One review blog says Buildertrend clients were "drowning in daily log updates they didn't want" ([page](https://contractors.stackedoperator.com/reviews/buildertrend-review-2026); not confirmed elsewhere) | No email or alert per day. Any alert would be weekly and is not part of this build |
| A G2 reviewer said Buildertrend loads every entry at once and hangs with dozens of them; CompanyCam reviewers disliked the Back button losing their place (both from search summaries, not read directly) | Loads one month at a time, small pictures first; going back returns to the same day and scroll position |

**Rules for the look:** the photo leads and the sentence is short; one main button per screen; the same Day / Week / Month
switch as the calendar; no empty days to page through; plain words, no codes; buttons at least 44 px; motion from
`docs/design/MOTION.md`.

**Check before release:** someone who has never seen it can find what was done on a given day, and an office user can
approve a day, without instructions. Claude can only test this with scripted and AI testers; a real client or crew
member should try it too.
