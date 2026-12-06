-- 0009: who can change what (owner decisions 2026-12-06)
--   * "Can handle money": a per-person switch that owner/admin/office set. A team member with it sees and
--     changes money records in the Project Hub (bills/invoices, estimates, draws, change orders, budget,
--     job cost) exactly like the office does. Without it: no money records, as before.
--     It does NOT open timesheets/pay of other people; those stay owner/admin/office only.
--   * All staff can add and change Schedule phases (projects/<id>/phases/<id>).
-- No new personal data: one yes/no per team member (DATA-MAP §8g).

alter table public.company_members add column money boolean not null default false;

-- owner/admin/office, or a team member with the money switch on
create or replace function private.can_money(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_manager(cid)
      or exists (select 1 from public.company_members
                  where company_id = cid and user_id = (select auth.uid()) and money)
$$;
revoke all on function private.can_money(uuid) from public, anon;
grant execute on function private.can_money(uuid) to authenticated;

create or replace function private.hub_can_write(cid uuid, p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.hub_path_ok(p) and (
    private.can_money(cid)
    or (private.is_staff(cid) and p ~ '^projects/[A-Za-z0-9_.~:@+-]{1,200}/(punch|events|photos|documents|phases)/[A-Za-z0-9_.~:@+-]{1,200}$')
  )
$$;

-- Switch (owner/admin/office only). Turning it on for someone already in the office changes nothing.
create or replace function public.member_set_money(p_company uuid, p_user uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.company_members set money = coalesce(p_on, false) where company_id = p_company and user_id = p_user;
  if not found then raise exception 'Not on this team' using errcode = '22023'; end if;
end $$;
revoke all on function public.member_set_money(uuid, uuid, boolean) from public, anon;
grant execute on function public.member_set_money(uuid, uuid, boolean) to authenticated;

-- Do I have the money switch? (the website uses this to show the money tabs)
create or replace function public.my_money(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_staff(p_company) and private.can_money(p_company)
$$;
revoke all on function public.my_money(uuid) from public, anon;
grant execute on function public.my_money(uuid) to authenticated;

-- Reads: "money" records and files now follow can_money instead of the office roles.
create or replace function public.hub_read(p_company uuid, p_parent text)
returns table (doc_id text, data jsonb) language sql stable security definer set search_path = '' as $$
  select d.doc_id,
         case when private.can_money(p_company) or d.parent <> 'projects' then d.data
              else (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                      from jsonb_each(d.data) e
                     where e.key in ('name', 'address', 'team', 'contacts', 'createdAt', 'updatedAt'))
         end
    from public.hub_docs d
   where d.company_id = p_company
     and d.parent = p_parent
     and private.is_staff(p_company)
     and (not d.money or private.can_money(p_company))
   order by d.doc_id
$$;

create or replace function public.hub_changes_since(p_company uuid, p_after bigint)
returns table (seq bigint, path text, parent text, doc_id text, op text, data jsonb)
language sql stable security definer set search_path = '' as $$
  with latest as (
    select distinct on (c.path) c.seq, c.path, c.parent, c.doc_id, c.money
      from public.hub_changes c
     where c.company_id = p_company and c.seq > p_after and private.is_staff(p_company)
     order by c.path, c.seq desc
  )
  select l.seq, l.path, l.parent, l.doc_id,
         case when d.path is null then 'delete' else 'set' end,
         case when d.path is null then null
              when private.can_money(p_company) or d.parent <> 'projects' then d.data
              else (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(d.data) e
                     where e.key in ('name', 'address', 'team', 'contacts', 'createdAt', 'updatedAt')) end
    from latest l
    left join public.hub_docs d on d.company_id = p_company and d.path = l.path
   where not l.money or private.can_money(p_company)
   order by l.seq
   limit 1000
$$;

create or replace function public.hub_new_file(p_company uuid, p_name text, p_type text, p_size bigint)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare fid text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  if not private.is_staff(p_company) or not private.hub_is_live(p_company) then
    raise exception 'You don’t have permission to upload here.' using errcode = '42501';
  end if;
  if p_type !~ '^(image/(jpeg|png|webp|gif|heic|heif)|application/pdf|video/(mp4|quicktime))$' then
    raise exception 'unsupported_type';
  end if;
  if p_size is null or p_size <= 0 or p_size > 52428800 then raise exception 'too_large'; end if;
  insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by)
  values (p_company, fid, left(coalesce(nullif(trim(p_name), ''), 'file'), 255), p_type, p_size,
          private.can_money(p_company), false, (select auth.uid()));
  return fid;
end $$;

create or replace function public.hub_file_forget(p_company uuid, p_id text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.hub_is_live(p_company) then return false; end if;
  delete from public.hub_files f
   where f.company_id = p_company and f.id = p_id
     and (private.can_money(p_company) or (private.is_staff(p_company) and f.created_by = (select auth.uid())))
     and not exists (select 1 from public.hub_docs d where d.company_id = p_company and strpos(d.data::text, p_id) > 0);
  return found;
end $$;

drop policy "staff read hub files" on public.hub_files;
create policy "staff read hub files" on public.hub_files for select to authenticated
  using (private.is_staff(company_id) and (not money or private.can_money(company_id)));

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    execute 'drop policy if exists "hub staff read" on storage.objects';
    execute $p$create policy "hub staff read" on storage.objects for select to authenticated
      using (storage.objects.bucket_id = 'hub-files'
             and exists (select 1 from public.hub_files f
                          where f.company_id::text = (storage.foldername(storage.objects.name))[1]
                            and storage.objects.name = f.company_id::text || '/' || f.id
                            and private.is_staff(f.company_id)
                            and (not f.money or private.can_money(f.company_id))))$p$;
  end if;
end $$;

-- ---------- bug fix (found 2026-12-06 by the timesheet tests run after 6 pm) ----------
-- A shift started AFTER 6:00 pm was closed the next time anyone opened the Time page, with a stop time
-- 12 hours after its start. The close rule now uses the same stop time it records: 6:00 pm if the shift
-- started before it, otherwise 12 hours after the start.
create or replace function private.time_sweep(cid uuid)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb; stop timestamptz; n int := 0;
begin
  for e in select * from public.time_entries
            where company_id = cid and clock_out is null
              and now() >= least(case when private.cutoff_of(clock_in) > clock_in then private.cutoff_of(clock_in) else clock_in + interval '12 hours' end,
                                 clock_in + interval '12 hours') for update loop
    stop := least(case when private.cutoff_of(e.clock_in) > e.clock_in then private.cutoff_of(e.clock_in) else e.clock_in + interval '12 hours' end,
                  e.clock_in + interval '12 hours');
    b := to_jsonb(e);
    update public.time_entries set clock_out = stop, out_flag = 'auto', out_status = 'auto_closed', break_min = 0,
           lunch_end = case when lunch_start is not null and lunch_end is null then greatest(lunch_start, least(stop, now())) else lunch_end end,
           checked_at = null
     where id = e.id returning * into e;
    perform private.time_log(e, 'auto_close', b, 'Still clocked in at the cutoff');
    n := n + 1;
  end loop;
  return n;
end $$;
