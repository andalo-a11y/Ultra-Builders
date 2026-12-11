# Speed step 2: a copy on the device, and saving with weak signal

The owner approved this on 2026-12-11. Step 1 is live (`docs/runbooks/hub-speed.md`, DATA-MAP §8x / §8ae).
The data rows are in DATA-MAP §8ao. **No schema change.** One part (clocking in offline with the time it was tapped)
needs a database function, so it is **described here and not built** (see "Needs the owner").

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

   Until then the Hub's clock button says "No signal: the clock needs a connection" when offline, and nothing is
   queued.
2. **Expiry period.** 14 days, to match step 1. A shorter period is safer on shared phones. A longer one keeps saves
   made on a long job with no signal.
3. **Opening the Hub with no signal at all.** The Hub page itself (with names, company, Today) is not stored on the
   device. With no signal at all it can't open; with weak signal it opens slowly, then works from the copy.
   - Storing the page would put more personal data on the device (crew on the clock, names) in Cache Storage. It would
     also reuse its security nonce.
   - Not done. It is the next step if the owner wants it.
4. **The chat list and daily-log screens** are not added to the list copy in this step. Only their unsent work is
   kept. Adding them is the same pattern, if wanted.

## Tests

- `scripts/offline.test.mjs` (unit):
  - the queue (combining edits, order, scope, expiry);
  - replay decisions (no change / other fields / same field / deleted / new record);
  - the money-never-offline rule;
  - the file id swap;
  - the sign-out wipe.
- `scripts/rehearsal/offline.cjs` (browser, Playwright offline mode):
  - lists from the device copy;
  - clock offline refused clearly (timestamped clock-in waits for the owner, D1);
  - a daily log offline that lands later;
  - a punch note offline that lands later, and the conflict dialog;
  - a photo offline that uploads later;
  - a money edit refused with the message;
  - sign-out wipes the store;
  - no money fields in the device store for field staff without the switch;
  - a guest gets no store.
