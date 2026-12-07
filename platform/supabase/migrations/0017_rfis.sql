-- 0017: RFIs tab in the Project Hub (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §3; DATA-MAP §8n).
-- RFI records live in the Hub copy like punch items: projects/<id>/rfis/<rfi id>. Not money (cost and schedule
-- impact are only Yes / No / Not yet known; amounts go on change orders), so every staff member can read them, and
-- every staff member can add and change them (the superintendent in the field is often the one asking).
-- Clients and subs can't read the Hub tables at all; RFI submissions from them come with the share builder (step 4).

create or replace function private.hub_can_write(cid uuid, p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.hub_path_ok(p) and (
    private.can_money(cid)
    or (private.is_staff(cid) and p ~ '^projects/[A-Za-z0-9_.~:@+-]{1,200}/(punch|events|photos|documents|phases|rfis)/[A-Za-z0-9_.~:@+-]{1,200}$')
  )
$$;
