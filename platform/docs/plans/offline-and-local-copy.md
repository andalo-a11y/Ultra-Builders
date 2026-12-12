# Speed step 2: a copy on the device, and saving with weak signal

The owner approved this on 2026-12-11. Step 1 is live (`docs/runbooks/hub-speed.md`, DATA-MAP §8x / §8ae).
The data rows are in DATA-MAP §8ao. **No schema change.** One part (clocking in offline with the time it was tapped)
needed a database function: the owner said yes on 2026-12-12 and it is **built in `0054_offline_clock_and_speed.sql`**
(see "Built 2026-12-12: clock taps with no signal" below; DATA-MAP §8ap).

## What the owner was promised

1. **The person's own lists stay on their device.** Screens show at once from it, then refresh from the server.
2. **On job sites with weak signal, some saves wait on the phone.** They are sent when signal returns.
3. **Money always saves live, never offline.** With no signal, money screens say
   "You're offline: money changes need a connection".

## What already existed (step 1 and earlier)

- **The Hub's lists:** IndexedDB `ub-hub` store `cols`, per person + company + role + money switch.
  This covers projects, invoices, schedule, punch, RFIs, documents and photos lists.
  - Loan numbers are removed before saving.
  - Guests and portals: none.
  - Deleted on the sign-in page and after 14 days unused.
- **Photo links:** localStorage `ubh-lnk:<scope>`, 50 minutes.
- **Unsent daily logs:** localStorage `ubh-dl:<project>:<day>`.
- **Unsent chat messages:** localStorage `ub-msg-outbox`.

## What step 2 adds

### A. Lists (reads)

- With no signal, the Hub now **waits for the device copy** instead of failing the list. Before, a failed request
  could win the race against the copy, so the screen said "couldn't load".
- A list that was never opened on this device still can't show offline. The page says so, as before.

### B. Saves that wait on the device (the outbox)

- **Where:** a second store `outbox` in the same IndexedDB `ub-hub` (version 2). Each entry is keyed by the same scope
  (person + company + role + money switch).
- **Who:** staff only. Guests and portals never get one: their page has no scope, so nothing is kept.
- **Which saves:**
  - any Hub record that is **not money**: punch, schedule (phases, events), notes, RFIs, closeout, documents without a
    change-order amount, photos, selections lists;
  - **photos and files** added on those screens. The file is prepared on the phone first (GPS and camera data removed,
    as always), then kept on the phone until it can be uploaded;
  - **daily logs:** the existing "kept on this phone" copy is now sent on its own when signal returns. If the person
    pressed Send, it is submitted too.
- **Money is never queued.** It is refused on the phone with the offline message, and the screen goes back to what it
  was. "Money" here is exactly the database's own rule (`private.hub_is_money`): invoices/bills, estimates, draws,
  change orders, review items, job cost, company-wide review / runs / A/P sheet. It also includes:
  - the **project record** (contract, budget, loan number, status);
  - a **document with a change-order amount** (`coAmount`);
  - **any file added on a money screen**.

  The pages that live outside the Hub page (Unpaid Bills, Estimate / Takeoff, Cost Book, the money switch on Team)
  already save live only. They show the same offline line when the connection drops.
- **Replay goes through the same door.** Every waiting save is sent to `/api/hub/write` with the version it was based
  on, one at a time and in the order made. The database stays the judge: it checks the person's rights and the version,
  as for any save.
  - **If nobody else changed the record:** it is saved.
  - **If someone else changed other fields:** both changes are kept, the same way an online save combines them.
  - **If someone else changed the same field (or deleted the record) while this person was offline:** nothing is
    overwritten. The person sees **"This changed while you were offline"** with both values, and two buttons:
    - **Keep mine**: saved on top of their version, on purpose, still version-checked;
    - **Take theirs**: this person's change is dropped.
  - **If the server refuses** (no permission any more, a bad value): the change is dropped and the person sees why.
- **A small status line** at the bottom of the Hub reads "Offline: 3 changes waiting to send", then "Sending 3
  changes…". On a money tab it reads "You're offline: money changes need a connection".
- **Signing out with changes still waiting** asks first: "2 changes made offline haven't been sent yet. Signing out
  deletes them." Signing out (or the session ending) deletes them, like the rest of the copy.

### C. What is wiped, and when

- **Sign-out:** the sign-in page deletes the whole `ub-hub` database (lists + outbox), the `ubh-*` keys, and (new) the
  chat outbox `ub-msg-outbox`.
  - The chat outbox was not cleared before and was not per person. On a shared phone, the next person could have sent
    the first person's unsent message. That is fixed.
- **Account, company, role or money-switch change:** the scope changes, so the old scope's lists **and its waiting
  saves** are deleted when the Hub opens. They are never replayed as someone else.
- **14 days unused:** lists and waiting saves older than 14 days are deleted.

### D. Needs the owner (not built)

1. **Clock in / out offline with the time it was tapped.** Today `time_clock_in`, `time_switch` and `time_out` always
   use the server's clock (`now()`). No existing function lets a worker record an earlier time for themself. So a
   replayed tap would land with the wrong time, and the brief says it must not. This needs one new database function
   (a migration). **It is not written.** The proposal:
   - `time_clock_offline(p_company, p_action 'in'|'out'|'switch', p_project, p_at timestamptz, p_lat, p_lng, p_acc, …)`.
     It runs the same checks as the live functions, but uses `p_at` as the time.
   - Limits against abuse: `p_at` must be in the past and at most 12 hours ago. It must also be after the person's
     last clock-out. An "in" must come before any "out".
   - The entry is marked offline-recorded so the office sees it: `in_flag` / `out_flag = 'offline'` (needs the check
     constraint widened), plus a time-log note "Tapped offline at 7:02 AM, sent 9:15 AM".
   - Unapproved entries only. The office review page shows the mark.
   - DATA-MAP: the device time and the sent time (both already personal C2 time data in §8d/§8f).

   **Owner said yes 2026-12-12: built, see the next section.**
2. **Expiry period.** 14 days, to match step 1. A shorter period is safer on shared phones. A longer one keeps saves
   made on a long job with no signal.
3. **Opening the Hub with no signal at all.** The Hub page itself (with names, company, Today) is not stored on the
   device. With no signal at all it can't open; with weak signal it opens slowly, then works from the copy.
   - Storing the page would put more personal data on the device (crew on the clock, names) in Cache Storage. It would
     also reuse its security nonce.
   - Not done. It is the next step if the owner wants it.
4. **The chat list and daily-log screens** are not added to the list copy in this step. Only their unsent work is
   kept. Adding them is the same pattern, if wanted.

## Built 2026-12-12: clock taps with no signal (decision 1; `0054_offline_clock_and_speed.sql`, DATA-MAP §8ap)

**What the person sees (Project Hub, staff only):**
- With no signal, the clock button opens a small **"No signal"** panel instead of the clock page (which needs signal):
  - off the clock: **"Clock in at <the project open in the Hub> now"** (no project open: "Open a project first");
  - on the clock: **"Lunch today?"** (30 min / 45 min / 1 hour / No lunch; the database asks for it on a long day, so it
    is asked up front), then **"Clock out now"**; and **"Switch to <open project> now"** when another project is open.
- The tap's time is read first. Then: "**Saved on this phone — will send when you have signal**". The clock button
  shows the new state with an amber ring and "waiting to send" in its tooltip; the bottom line counts it with the other
  waiting changes.
- When signal returns it is sent in order with the other waiting saves. If the database refuses it (more than 12 hours
  old, before the last clock-out, the week approved, …) it is **dropped and the reason is shown** ("A clock tap made
  offline couldn't be recorded: That tap is more than 12 hours old…"). Nothing is dropped silently.
- The clock page (`/time`) and the other pages' clocks still need signal (they have no outbox).

**What is stored:**
- **On the phone** (IndexedDB `ub-hub` / `outbox`, same scope, 14-day expiry and sign-out wipe as above):
  `{clock: {action: "in" | "out" | "switch", at: <tap time>, project: <id>, name: <project name>, lunch?, lat?, lng?, acc?}}`.
  A location is added only if the phone already allows location for the site and has a reading within 4 seconds;
  otherwise none.
- **In the database** (`time_entries`, existing table): the entry with the **tapped time** as `clock_in` / `clock_out`,
  `in_flag` / `out_flag = 'offline'` (= recorded offline, location not checked against the pin; a reading the phone had
  is kept with its distance), and the new `in_sent_at` / `out_sent_at` (when the server got it). The change history
  gets "Recorded offline: tapped 7:02 AM, sent 9:15 AM".

**The database's limits** (`time_clock_offline`; tests `supabase/tests/time_offline.sql`):
- own shifts only (no person argument; foreman crew taps stay live), staff of that company only (guests, other
  companies and anon refused);
- the tapped time at most 12 hours before now, not in the future (2 minutes' clock skew allowed, recorded as now);
- not before the person's last clock-out, a clock-out not before its own clock-in or lunch start;
- unapproved entries only;
- the live clock's rules otherwise (location notice, a real project or "Other location", one open shift, the lunch
  question);
- the same tap sent twice (an answer lost on a weak connection) returns the same entry, never a second shift;
- a clock-out that arrives after the 6 pm / 12-hour sweep auto-closed the shift closes it at the tapped time.

**Known limit:** the tapped time is the phone's own clock. Someone could set their phone's clock back (within the
12 hours and after their last clock-out). That is why every such entry is marked, shows "Recorded offline: tapped …,
sent …" under **Needs a look** on the office review page, and is never counted as checked until the office accepts it.

**Shown:** office review (Needs a look and each entry's line), the person's own week on the Time page
("Recorded offline · tapped 7:02 AM, sent 9:15 AM"), and the flag pill "Recorded offline".

## Tests

- `scripts/offline.test.mjs` (unit):
  - the queue (combining edits, order, scope, expiry);
  - replay decisions (no change / other fields / same field / deleted / new record);
  - the money-never-offline rule;
  - the file id swap;
  - the sign-out wipe.
- `scripts/rehearsal/offline.cjs` (browser, Playwright offline mode):
  - lists from the device copy;
  - clock in and out offline: waits on the phone, lands with the tapped time and the offline mark, a 13-hour-old tap is
    refused with its reason; the office review and the person's week show "Recorded offline";
  - a daily log offline that lands later;
  - a punch note offline that lands later, and the conflict dialog;
  - a photo offline that uploads later;
  - a money edit refused with the message;
  - sign-out wipes the store;
  - no money fields in the device store for field staff without the switch;
  - a guest gets no store.

## Owner decisions on the offline clock (2026-12-12: "whatever is best and whatever keeps it working and secure")

1. **Phone clock set wrong:** accepted, with a guard. When a waiting tap is sent, the phone also sends its own clock
   at that moment. The server compares it with its own clock and moves the tapped time by the difference (when the
   phone is more than 2 minutes off), so setting a phone's clock back does not change the recorded time. A phone more
   than a day off is refused ("Your phone's clock is wrong…"). Every offline entry is still flagged for the office.
   Remaining gap: someone who sets the clock back, taps, and sets it right again before signal returns. The 12-hour
   limit, the flag and the office review cover that.
2. **/time page offline:** no. Only the Hub's clock button works offline (it is what the crew uses); the Time page
   (week, crew list, office pages) stays online-only. Less to keep on the phone.
3. **Waiting time:** the outbox keeps 14 days, but a clock tap older than 12 hours is refused by the server with the
   reason shown ("tell the office"), so in practice clock taps wait at most 12 hours.
