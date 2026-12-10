-- 0048: Needs Your Call buttons (owner-approved 2026-12-10; src/hub/needs.ts, tests in supabase/tests/needs.sql).
-- No new table and no new personal data in a new place: the buttons write fields on the review items that already
-- exist (review/<id>, projects/<id>/review/<id>: money records, private.hub_is_money; DATA-MAP "Needs Your Call items"),
-- and one new record, ops/needs-rules, holds the "Ignore everything from this supplier/sender" list:
--   {rules: [{match: "<normalised name>", label: "<name as typed>", by: <user id>, byName: "<who>", at: "<ISO time>"}],
--    updatedAt}
-- ops/* is already a money record (readable by owner/admin/office and field staff with the money switch, never by
-- field staff without it, subs, clients or another company). New here: ONLY owners and admins may change
-- ops/needs-rules — a rule silently hides every future item from that name, so office staff and the money switch are
-- not enough (owner 2026-12-10: "managers only"). Everything else private.hub_can_write allowed stays as in 0023.
-- The two-way sync (hub_sync_write, the company's own key) still copies the record both ways like every ops/ record.
-- private.hub_apply is NOT changed (0045's body stays; the file_link_hardening suite still runs after this).

create or replace function private.hub_can_write(cid uuid, p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.hub_path_ok(p) and (
    private.can_money(cid)
    or (private.is_staff(cid) and p ~ '^projects/[A-Za-z0-9_.~:@+-]{1,200}/(punch|events|photos|documents|phases|rfis|guestphotos|closeout)/[A-Za-z0-9_.~:@+-]{1,200}$')
  ) and (p <> 'ops/needs-rules' or private.is_admin(cid))
$$;
revoke all on function private.hub_can_write(uuid, text) from public, anon, authenticated;
