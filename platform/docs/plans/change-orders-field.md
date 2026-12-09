# Plan: change orders for the field crew and subs, without prices

Owner request 2026-12-08: "the people in the field should know about the change order, but maybe they shouldn't see the
price … the subcontractor is going to need to know if something has changed in the plans." Owner said yes to writing
this plan the same day.

**Status: approved by the owner 2026-12-09** (plan and data rows; answers to the questions below: 1 approved only,
2 owner, admin and office, 3 the "new" number only, no phone notification). Built in
`supabase/migrations/0041_change_orders_field.sql` (tests `supabase/tests/co_field.sql`), `src/hub/cofield.ts`,
`/api/hub/cofield`, `/api/portal/cofield`; DATA-MAP §8af. Added while building: subs no longer get the amount on the
0024 Change Orders screen either (the price stays out of every sub view).

## What we have today (facts)

- Change orders live in each Hub project (`projects/<id>/changeOrders`): number, status, "what changed", amount, dates.
  That collection is money, so field staff without the "Can handle money" switch and subs do not see it at all
  (`src/app/hub/route.ts` MONEY_TABS; `supabase/migrations/0022_share_builder_v2.sql` `private.hub_money_page`).
- A Plans & Documents record of type "Change Orders" (the drawing or PDF) is already visible to the field crew, with its
  cost cut out by the database (`supabase/migrations/0023_documents_money.sql`).
- Portals (0024) can show a client the Change Orders screen under the money rules; subs get no change-order screen.

## What we'd build

1. **"Changes" in the Field section of the menu** (after Punch List). One list per project:
   - CO number, title / "what changed", status, date approved, and links to the drawings or PDFs attached to it.
   - **No prices anywhere.** No amount, no totals, no budget line. The database leaves the money fields out before
     anything reaches the page (the same way 0023 cuts `coAmount`), so it can't leak through the phone, the live feed
     or the assistant.
   - Shown: approved change orders. (Question 1 below: also show proposed ones, marked "Proposed"?)
2. **Field crew** (and anyone on staff) sees every change order on their projects in that list.
3. **Subs see only the change orders that affect them**, in their portal, as a "Changes" screen with the same no-price
   list. On the change order form the office ticks **"Affects:"** and picks the subs on that project (from the
   project's portals). Only those subs see it. A sub never sees another sub's change orders or any amount.
4. **Clients: no change.** What a client sees stays as it is in their portal settings.
5. **How people find out:** a "new" number on the Changes menu entry (like Needs Your Call) until they open the list.
   Remembered per person on their device. No phone notification at first; if it isn't enough, a later step can send
   one through the messaging notifications already running (`message-push`).

## Data (DATA-MAP rows to add, §8 "Change orders for field and subs")

| What | Where | Who can read | Personal data? |
|---|---|---|---|
| `affects`: list of portal ids a change order affects | on the change order record (`projects/<id>/changeOrders/<id>`) | staff; the database uses it to decide which subs see the record | No (ids only) |
| The no-price change-order view | built by a database function from the record (number, title, what changed, status, dates, linked documents) | staff on the project; subs only for records whose `affects` includes their portal | No new data |
| "Last opened Changes" time | the person's own device (localStorage) | that person | No |

No new table. No C3 data. Money fields (amount, totals, budget line, markup) are never part of the no-price view.

## Tests (before it goes live)

- Database attack tests (`supabase/tests/`): field without the switch gets no amount through every read path; a sub gets
  only change orders that list its portal; a sub can't read another sub's, a client's view is unchanged, another
  company and signed-out people get nothing; a sub can't set `affects`.
- Browser test (`scripts/rehearsal/`): office ticks a sub → that sub sees it with no price, the other sub doesn't; field
  sees the list and the "new" number; phone layout in dark 95% boxes.

## Steps

1. Owner OK on this plan and the data rows above.
2. Migration (database function + `affects` rules + portal screen) with attack tests; owner runs it in the SQL Editor.
3. Website: Field "Changes" list, "Affects:" on the change order form, sub portal screen, the "new" number.
4. Rehearsal, then deploy.

## Questions for the owner (answered 2026-12-09: the suggested answer each time)

1. Should the field list also show **proposed** change orders (marked "Proposed", so the crew knows something may be
   coming), or **approved only**? Suggested: approved only.
2. Who ticks "Affects:"? Suggested: owner, admin and office (whoever enters the change order).
3. Start with the "new" number only, and add a phone notification later if needed? Suggested: yes.
