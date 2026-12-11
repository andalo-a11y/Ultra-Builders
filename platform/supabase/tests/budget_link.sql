-- Estimate / Takeoff ↔ Budget vs. Actual link (0053, owner-approved plan 2026-12-11; DATA-MAP §8an). Attack cases first.
-- Cast on company A: owner o, admin n, office f, field d (no money switch), field m (money switch on), client c and sub s
-- (project guests on pj1). Company B: owner z with its own project pz1. Projects on A: pj1 (normal budget), pj2 (another
-- job), ar54 (the bank's budget, by its id), pj3 (marked bankBudget). Made-up data only.
-- Run by scripts/test-db.sh (fails before 0053 exists).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
create function pg_temp.code(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok'; exception when others then return sqlstate; end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlerrm); end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
create function pg_temp.n(t text) returns bigint language plpgsql as $$
declare v bigint;
begin execute 'select count(*) from ' || t into v; return v;
exception when insufficient_privilege then return -1; end $$;
create function pg_temp.ver(p text) returns bigint language sql as $$
  select version from public.hub_docs where company_id = '53100000-0000-0000-0000-00000000000a' and path = p
$$;
create function pg_temp.budget(p text, line text) returns numeric language sql as $$
  select (x->>'budget')::numeric from public.hub_docs d, jsonb_array_elements(d.data->'categories') x
   where d.company_id = '53100000-0000-0000-0000-00000000000a' and d.path = p and x->>'id' = line
$$;
-- an apply call as text, for blocked() / code()
create function pg_temp.ap(cid text, ref text, ver bigint, p jsonb) returns text language sql as $$
  select format('select public.budget_apply(%L, %L, %s, %L)', cid, ref, ver, p)
$$;
-- rows of hub_read(parent) as the signed-in person that carry any of these keys (a refusal counts as none)
create function pg_temp.leaks(parent text, keys text[]) returns bigint language plpgsql as $$
declare v bigint;
begin select count(*) into v from public.hub_read('53100000-0000-0000-0000-00000000000a', parent) where data ?| keys; return v;
exception when others then return 0; end $$;
create function pg_temp.rows(parent text) returns bigint language plpgsql as $$
declare v bigint;
begin select count(*) into v from public.hub_read('53100000-0000-0000-0000-00000000000a', parent); return v;
exception when others then return 0; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
\o /dev/null

-- ---------- fixture ----------
insert into auth.users (id, email) values
 ('53000000-0000-0000-0000-0000000000a1','o@bl53.test'), ('53000000-0000-0000-0000-0000000000a2','f@bl53.test'),
 ('53000000-0000-0000-0000-0000000000a3','d@bl53.test'), ('53000000-0000-0000-0000-0000000000a4','m@bl53.test'),
 ('53000000-0000-0000-0000-0000000000a5','n@bl53.test'), ('53000000-0000-0000-0000-0000000000a7','s@bl53.test'),
 ('53000000-0000-0000-0000-0000000000a8','c@bl53.test'), ('53000000-0000-0000-0000-0000000000b1','z@bl53.test');
update public.profiles set full_name = 'Made-Up Office' where id = '53000000-0000-0000-0000-0000000000a2';
insert into public.companies (id, name) values ('53100000-0000-0000-0000-00000000000a','BudgetCo'), ('53100000-0000-0000-0000-00000000000b','OtherCo');
insert into private.hub_settings (company_id, mode) values ('53100000-0000-0000-0000-00000000000a','live'), ('53100000-0000-0000-0000-00000000000b','live');
insert into public.company_members (company_id, user_id, role, money) values
 ('53100000-0000-0000-0000-00000000000a','53000000-0000-0000-0000-0000000000a1','owner', false),
 ('53100000-0000-0000-0000-00000000000a','53000000-0000-0000-0000-0000000000a2','office', false),
 ('53100000-0000-0000-0000-00000000000a','53000000-0000-0000-0000-0000000000a3','field', false),
 ('53100000-0000-0000-0000-00000000000a','53000000-0000-0000-0000-0000000000a4','field', true),
 ('53100000-0000-0000-0000-00000000000a','53000000-0000-0000-0000-0000000000a5','admin', false),
 ('53100000-0000-0000-0000-00000000000b','53000000-0000-0000-0000-0000000000b1','owner', false);
insert into public.projects (id, company_id, name, hub_ref) values
 ('53200000-0000-0000-0000-000000000001','53100000-0000-0000-0000-00000000000a','J','pj1'),
 ('53200000-0000-0000-0000-000000000002','53100000-0000-0000-0000-00000000000a','K','pj2'),
 ('53200000-0000-0000-0000-000000000003','53100000-0000-0000-0000-00000000000a','Bank job','ar54'),
 ('53200000-0000-0000-0000-000000000004','53100000-0000-0000-0000-00000000000a','Flagged bank job','pj3'),
 ('53200000-0000-0000-0000-000000000009','53100000-0000-0000-0000-00000000000b','Z','pz1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('53200000-0000-0000-0000-000000000001','53000000-0000-0000-0000-0000000000a3','53100000-0000-0000-0000-00000000000a'),
 ('53200000-0000-0000-0000-000000000001','53000000-0000-0000-0000-0000000000a4','53100000-0000-0000-0000-00000000000a');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('53200000-0000-0000-0000-000000000001','53000000-0000-0000-0000-0000000000a8','53100000-0000-0000-0000-00000000000a','client', null),
 ('53200000-0000-0000-0000-000000000001','53000000-0000-0000-0000-0000000000a7','53100000-0000-0000-0000-00000000000a','sub', 'Made-Up Electric');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money, version) values
 ('53100000-0000-0000-0000-00000000000a','projects/pj1','projects','pj1',
  '{"name":"Job One","address":"1 Made-Up St","categories":[{"id":"elec","name":"Electrical","budget":0,"keepme":"yes"},{"id":"plumb","name":"Plumbing","budget":500},{"id":"cont","name":"Contingency","budget":0},{"id":"gc","name":"General Conditions & GC Fee","budget":0}]}', false, 10),
 ('53100000-0000-0000-0000-00000000000a','projects/pj2','projects','pj2','{"name":"Job Two","categories":[{"id":"elec","name":"Electrical","budget":0}]}', false, 11),
 ('53100000-0000-0000-0000-00000000000a','projects/ar54','projects','ar54','{"name":"Bank job","categories":[{"id":"b1","name":"Electrical","budget":1000},{"id":"b2","name":"Plumbing","budget":2000}]}', false, 12),
 ('53100000-0000-0000-0000-00000000000a','projects/pj3','projects','pj3','{"name":"Flagged","bankBudget":true,"categories":[{"id":"x1","name":"Electrical","budget":700}]}', false, 13),
 ('53100000-0000-0000-0000-00000000000b','projects/pz1','projects','pz1','{"name":"Theirs","categories":[{"id":"elec","name":"Electrical","budget":0}]}', false, 14),
 ('53100000-0000-0000-0000-00000000000a','projects/pj1/estimates/e1','projects/pj1/estimates','e1','{"vendor":"Made-Up Sparks","status":"accepted","amount":300,"category":"elec"}', true, 20),
 ('53100000-0000-0000-0000-00000000000a','projects/pj1/estimates/e2','projects/pj1/estimates','e2','{"vendor":"Made-Up Volt","status":"open","amount":700,"category":"elec"}', true, 21),
 ('53100000-0000-0000-0000-00000000000a','projects/pj1/estimates/e3','projects/pj1/estimates','e3','{"vendor":"Made-Up Drip","status":"accepted","amount":400,"category":""}', true, 22),
 ('53100000-0000-0000-0000-00000000000a','projects/pj2/estimates/k1','projects/pj2/estimates','k1','{"vendor":"Made-Up Other","status":"accepted","amount":9,"category":"elec"}', true, 23),
 ('53100000-0000-0000-0000-00000000000a','projects/ar54/estimates/a1','projects/ar54/estimates','a1','{"vendor":"Made-Up Bank Sub","status":"accepted","amount":50,"category":""}', true, 24);
-- takeoffs: t1 on pj1 (tax 8%, contingency 5%, fee 10%); t2 on pj1 with a line over $50M; t3 on pj2; t4 on ar54; tz on pz1
insert into public.takeoffs (id, company_id, project_ref, name, tax_rate, contingency_pct, fee_pct) values
 ('53300000-0000-0000-0000-000000000001','53100000-0000-0000-0000-00000000000a','pj1','Made-up model',0.08,5,10),
 ('53300000-0000-0000-0000-000000000002','53100000-0000-0000-0000-00000000000a','pj1','Huge',0,0,0),
 ('53300000-0000-0000-0000-000000000003','53100000-0000-0000-0000-00000000000a','pj2','Other job',0,0,0),
 ('53300000-0000-0000-0000-000000000004','53100000-0000-0000-0000-00000000000a','ar54','Bank job model',0,0,0),
 ('53300000-0000-0000-0000-000000000009','53100000-0000-0000-0000-00000000000b','pz1','Theirs',0,0,0);
insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, category, description, qty, unit, rate_cents, basis, source_note, removed_reason) values
 ('53100000-0000-0000-0000-00000000000a','53300000-0000-0000-0000-000000000001','P26-001','26 05 00','Electrical','Made-up wiring',1,'LS',2000000,'material',null,null),
 ('53100000-0000-0000-0000-00000000000a','53300000-0000-0000-0000-000000000001','P26-002','26 51 00','Lighting','Made-up fixtures',10,'EA',11200,'material','MARKET | Made-Up Lights | x | $100.00/EA (2025-11) ×1.12 esc',null),
 ('53100000-0000-0000-0000-00000000000a','53300000-0000-0000-0000-000000000001','P22-001','22 11 00','Plumbing','Made-up plumbing',1,'LS',1500000,'sub',null,null),
 ('53100000-0000-0000-0000-00000000000a','53300000-0000-0000-0000-000000000001','P01-001','01 41 00','Permits/Fees','Made-up permit',1,'LS',500000,'sub',null,null),
 ('53100000-0000-0000-0000-00000000000a','53300000-0000-0000-0000-000000000001','P26-003','26 05 00','Electrical','Removed dup',1,'LS',999900,'material',null,'duplicate'),
 ('53100000-0000-0000-0000-00000000000a','53300000-0000-0000-0000-000000000002','P26-001','26 05 00','Electrical','Made-up huge',1,'LS',6000000000,'sub',null,null),
 ('53100000-0000-0000-0000-00000000000a','53300000-0000-0000-0000-000000000003','P26-001','26 05 00','Electrical','Other job',1,'LS',100,'sub',null,null),
 ('53100000-0000-0000-0000-00000000000a','53300000-0000-0000-0000-000000000004','P26-001','26 05 00','Electrical','Bank job line',1,'LS',99900,'sub',null,null),
 ('53100000-0000-0000-0000-00000000000b','53300000-0000-0000-0000-000000000009','P26-001','26 05 00','Electrical','Theirs',1,'LS',100,'sub',null,null);
insert into public.budget_line_rules (company_id, kind, pattern, target_code, target_name) values
 ('53100000-0000-0000-0000-00000000000a','takeoff_category','Made-Up Trade','elec',''),
 ('53100000-0000-0000-0000-00000000000b','takeoff_category','Their Trade','elec','');

-- the picks a correct "Set up budget" sends for t1 on pj1 (fee / escalation / tax become new lines)
create temp table picks (p jsonb); grant select on picks to anon, authenticated, service_role;
insert into picks values ('{"takeoffs":["53300000-0000-0000-0000-000000000001"],
  "place":{"53300000-0000-0000-0000-000000000001":{"P26-001":"elec","P26-002":"elec","P22-001":"plumb","P01-001":"","~fee":"fee","~contingency":"cont","~escalation":"esc","~tax":"tax"}},
  "new_lines":[{"id":"fee","name":"GC Fee"},{"id":"esc","name":"Escalation"},{"id":"tax","name":"Sales tax on materials"}],
  "links":{"e3":"plumb"}}');

-- ---------------------------------------------------------------- 1. who may apply
set role anon; select pg_temp.login(null);
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, (select p from picks)), '1 signed out sets up a budget');
select pg_temp.blocked($q$select public.budget_rule_save('53100000-0000-0000-0000-00000000000a', 'takeoff_category', 'X', 'elec', '')$q$, '1 signed out saves a rule');
reset role;
do $$
declare u uuid;
begin
  foreach u in array array['53000000-0000-0000-0000-0000000000a3','53000000-0000-0000-0000-0000000000a4','53000000-0000-0000-0000-0000000000a7',
                           '53000000-0000-0000-0000-0000000000a8','53000000-0000-0000-0000-0000000000b1']::uuid[] loop
    perform pg_temp.login(u); set local role authenticated;
    perform pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, (select p from picks)), '1 sets up a budget: ' || u);
    perform pg_temp.blocked($q$select public.budget_rule_save('53100000-0000-0000-0000-00000000000a', 'takeoff_category', 'X', 'elec', '')$q$, '1 saves a rule: ' || u);
    perform pg_temp.blocked(format($q$select public.budget_rule_delete('53100000-0000-0000-0000-00000000000a', %L)$q$,
      (select id from public.budget_line_rules where pattern = 'Made-Up Trade')), '1 deletes a rule: ' || u);
    perform pg_temp.blocked($q$insert into public.budget_line_rules (company_id, kind, pattern) values ('53100000-0000-0000-0000-00000000000a', 'takeoff_category', 'Y')$q$, '1 writes the rules table: ' || u);
    perform pg_temp.blocked($q$update public.budget_line_rules set target_code = 'plumb'$q$, '1 updates the rules table: ' || u);
    reset role;
  end loop;
end $$;
-- the table: money people of the company read it; nobody else
do $$
declare u uuid; c bigint;
begin
  foreach u in array array['53000000-0000-0000-0000-0000000000a3','53000000-0000-0000-0000-0000000000a7','53000000-0000-0000-0000-0000000000a8']::uuid[] loop
    perform pg_temp.login(u); set local role authenticated;
    if pg_temp.n('public.budget_line_rules') > 0 then insert into pg_temp.failures values ('1 reads the trade map without the money switch: ' || u); end if;
    reset role;
  end loop;
  perform pg_temp.login('53000000-0000-0000-0000-0000000000b1'); set local role authenticated;
  select count(*) into c from public.budget_line_rules where company_id = '53100000-0000-0000-0000-00000000000a';
  if c > 0 then insert into pg_temp.failures values ('1 company B reads company A''s trade map'); end if;
  reset role;
  perform pg_temp.login('53000000-0000-0000-0000-0000000000a4'); set local role authenticated;
  if (select count(*) from public.budget_line_rules) <> 1 then insert into pg_temp.failures values ('1 a money person does not see exactly the company''s own rule'); end if;
  reset role;
end $$;
-- other company: company B's owner on A's project, and A's takeoff on B's project
select pg_temp.login('53000000-0000-0000-0000-0000000000b1');
set role authenticated;
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000b', 'pz1', 14, '{"takeoffs":["53300000-0000-0000-0000-000000000001"]}'), '1 company B uses company A''s takeoff');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000b', 'pj1', 10, '{}'), '1 company B writes a project of company A by its id');
reset role;

-- ---------------------------------------------------------------- 2. bad picks (as office)
select pg_temp.login('53000000-0000-0000-0000-0000000000a2');
set role authenticated;
select pg_temp.check(pg_temp.code(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 9, (select p from picks))) = 'PT409', '2 a stale version is not refused with PT409');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"takeoffs":["53300000-0000-0000-0000-000000000003"]}'), '2 another project''s takeoff');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"links":{"k1":"elec"}}'), '2 links another project''s proposal');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"links":{"e3":"nope"}}'), '2 links to a line the project does not have');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"takeoffs":["53300000-0000-0000-0000-000000000001"],"place":{"53300000-0000-0000-0000-000000000001":{"P26-001":"nope"}}}'), '2 places on a line the project does not have');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"place":{"53300000-0000-0000-0000-000000000003":{"P26-001":"elec"}}}'), '2 places a takeoff that was not picked');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"takeoffs":["53300000-0000-0000-0000-000000000002"],"place":{"53300000-0000-0000-0000-000000000002":{"P26-001":"elec"}}}'), '2 a line budget over $50,000,000');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"new_lines":[{"id":"x9","name":"card 4111 1111 1111 1111"}]}'), '2 a new line named with a card number');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"new_lines":[{"id":"elec","name":"Again"}]}'), '2 a new line that reuses an id');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"new_lines":[{"id":"a/b","name":"Slash"}]}'), '2 a new line with a path in its id');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, '{"takeoffs":["not-a-uuid"]}'), '2 a takeoff id that is not an id');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'nope', 10, '{}'), '2 a project that does not exist');
-- bank budgets: never new lines, never a changed amount
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'ar54', 12, '{"new_lines":[{"id":"fee","name":"GC Fee"}]}'), '2 a new line on the bank budget (ar54)');
select pg_temp.blocked(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj3', 13, '{"new_lines":[{"id":"fee","name":"GC Fee"}]}'), '2 a new line on a budget marked as the bank''s');
select pg_temp.allowed(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'ar54', 12, '{"takeoffs":["53300000-0000-0000-0000-000000000004"],"place":{"53300000-0000-0000-0000-000000000004":{"P26-001":"b1"}},"links":{"a1":"b2"}}'), '2 linking on the bank budget');
reset role;
select pg_temp.check(pg_temp.budget('projects/ar54', 'b1') = 1000 and pg_temp.budget('projects/ar54', 'b2') = 2000 and pg_temp.ver('projects/ar54') = 12, '2 the bank budget''s amounts changed');
select pg_temp.check((select data->>'category' = 'b2' from public.hub_docs where company_id = '53100000-0000-0000-0000-00000000000a' and path = 'projects/ar54/estimates/a1'), '2 the proposal was not linked on the bank budget');
-- rules: no card numbers, at most 1,000
set role authenticated;
select pg_temp.blocked($q$select public.budget_rule_save('53100000-0000-0000-0000-00000000000a', 'takeoff_category', 'card 4111 1111 1111 1111', 'elec', '')$q$, '2 a rule with a card number');
select pg_temp.blocked($q$select public.budget_rule_save('53100000-0000-0000-0000-00000000000a', 'markup', 'profit', 'fee', '')$q$, '2 a markup rule that is not a markup');
select pg_temp.allowed($q$select public.budget_rule_save('53100000-0000-0000-0000-00000000000a', 'csi_division', '09', 'intfin', '')$q$, '2 office saves a rule');
reset role;
insert into public.budget_line_rules (company_id, kind, pattern) select '53100000-0000-0000-0000-00000000000a', 'takeoff_category', 'Cap ' || g from generate_series(1, 998) g;
set role authenticated;
select pg_temp.blocked($q$select public.budget_rule_save('53100000-0000-0000-0000-00000000000a', 'takeoff_category', 'One too many', 'elec', '')$q$, '2 rule 1,001');
select pg_temp.allowed($q$select public.budget_rule_save('53100000-0000-0000-0000-00000000000a', 'csi_division', '09', 'insul', '')$q$, '2 changing a rule at the cap');
reset role;
delete from public.budget_line_rules where pattern like 'Cap %';

-- ---------------------------------------------------------------- 3. a correct Set up budget (as office)
select pg_temp.login('53000000-0000-0000-0000-0000000000a2');
set role authenticated;
create temp table r3 as select public.budget_apply('53100000-0000-0000-0000-00000000000a', 'pj1', 10, (select p from picks)) r;
reset role;
-- our cost: elec 2,000,000 + 100,000 (escalation taken out); plumb 1,500,000; tax = 8% of 2,112,000 material; hard 4,280,960;
-- contingency 5% = 214,048; fee 10% = 428,096; escalation 12,000; the permit (500,000) is not placed
select pg_temp.check(pg_temp.budget('projects/pj1', 'elec') = 21000 and pg_temp.budget('projects/pj1', 'plumb') = 15000
  and pg_temp.budget('projects/pj1', 'cont') = 2140.48 and pg_temp.budget('projects/pj1', 'fee') = 4280.96
  and pg_temp.budget('projects/pj1', 'esc') = 120 and pg_temp.budget('projects/pj1', 'tax') = 1689.60 and pg_temp.budget('projects/pj1', 'gc') = 0,
  '3 the budget is not the takeoff at our cost, line by line');
select pg_temp.check((select (r->>'placed_cents')::bigint + (r->>'not_placed_cents')::bigint = 4923104 and (r->>'not_placed_cents')::bigint = 500000 from r3), '3 placed + not placed is not the estimate''s total');
select pg_temp.check((select x->>'keepme' = 'yes' from public.hub_docs d, jsonb_array_elements(d.data->'categories') x where d.company_id = '53100000-0000-0000-0000-00000000000a' and d.path = 'projects/pj1' and x->>'id' = 'elec'), '3 a line lost a field it had');
select pg_temp.check((select data->'budgetFrom'->>'basis' = 'cost' and data->'budgetFrom'->>'by' = 'Made-Up Office' and data->'budgetFrom'->'takeoffs'->0->>'name' = 'Made-up model'
  and data->>'name' = 'Job One' from public.hub_docs where company_id = '53100000-0000-0000-0000-00000000000a' and path = 'projects/pj1'), '3 budgetFrom missing (or the project lost its name)');
select pg_temp.check((select data->>'category' = 'plumb' and data->'lineAuto' = 'false'::jsonb from public.hub_docs where company_id = '53100000-0000-0000-0000-00000000000a' and path = 'projects/pj1/estimates/e3'), '3 the proposal was not linked');
select pg_temp.check((select count(*) = 2 from public.hub_changes where company_id = '53100000-0000-0000-0000-00000000000a' and source = 'web'
  and path in ('projects/pj1', 'projects/pj1/estimates/e3') and actor = '53000000-0000-0000-0000-0000000000a2'), '3 the writes are not in the history as the office person');
select pg_temp.check(pg_temp.ver('projects/pj1') = (select (r->>'version')::bigint from r3) and pg_temp.ver('projects/pj1') > 10, '3 the project version did not move');
-- the same version again: refused (someone just saved)
set role authenticated;
select pg_temp.check(pg_temp.code(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj1', 10, (select p from picks))) = 'PT409', '3 a second apply on the old version is not refused');
-- no takeoff: accepted proposals set an uncovered line; open bids never do
select pg_temp.login('53000000-0000-0000-0000-0000000000a1');
select pg_temp.allowed(pg_temp.ap('53100000-0000-0000-0000-00000000000a', 'pj2', 11, '{}'), '3 owner applies on pj2');
reset role;
select pg_temp.check(pg_temp.budget('projects/pj2', 'elec') = 9, '3 accepted proposals did not set the line''s budget');

-- ---------------------------------------------------------------- 4. nothing new reaches guests or field staff
-- the share builder (0022): categories without the fee line, and only id / name / budget / ord
select pg_temp.check((select bool_and(id <> 'fee' and id <> 'gc') from private.hub_cats('53100000-0000-0000-0000-00000000000a', 'pj1')), '4 the GC Fee line reaches guests');
select pg_temp.check(not exists (select 1 from private.hub_money_summary('hub-budget', '53100000-0000-0000-0000-00000000000a', 'pj1', array['budget','spent','left']) x(v),
                                 jsonb_array_elements(x.v) e where e::text ~ '(budgetFrom|lineAuto|committed|keepme|takeoff|cat_fee)'), '4 the guest budget summary shows new fields or the fee');
select pg_temp.check(not exists (select 1 from private.hub_money_summary('hub-estimates', '53100000-0000-0000-0000-00000000000a', 'pj1', array['sections','total']) x(v),
                                 jsonb_array_elements(x.v) e where e::text ~ '(budgetFrom|lineAuto|committed|keepme|takeoff|cat_fee)'), '4 the guest estimates summary shows new fields or the fee');
insert into public.contacts (id, company_id, name, kind, email) values ('53400000-0000-0000-0000-000000000001','53100000-0000-0000-0000-00000000000a','Made-Up Client','client','c@bl53.test');
insert into public.portals (id, company_id, contact_id) values ('53500000-0000-0000-0000-000000000001','53100000-0000-0000-0000-00000000000a','53400000-0000-0000-0000-000000000001');
insert into public.portal_projects (portal_id, project_id, company_id) values ('53500000-0000-0000-0000-000000000001','53200000-0000-0000-0000-000000000001','53100000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) = 1 and bool_and(not (data ?| array['budgetFrom','categories','bankBudget'])) from private.portal_project_docs('53500000-0000-0000-0000-000000000001')),
  '4 a portal''s project record shows the budget');
-- field staff without the money switch: the project record has no budget
select pg_temp.login('53000000-0000-0000-0000-0000000000a3');
set role authenticated;
select pg_temp.check(pg_temp.rows('projects') > 0, '4 (fixture) field staff should see their project');
select pg_temp.check(pg_temp.leaks('projects', array['budgetFrom','categories','bankBudget']) = 0, '4 field staff read the budget on the project record');
select pg_temp.check(pg_temp.rows('projects/pj1/estimates') = 0, '4 field staff read proposals');
-- guests
select pg_temp.login('53000000-0000-0000-0000-0000000000a8');
select pg_temp.check(pg_temp.leaks('projects', array['budgetFrom','categories','bankBudget']) = 0 and pg_temp.rows('projects/pj1/estimates') = 0, '4 a client reads the budget through hub_read');
select pg_temp.login('53000000-0000-0000-0000-0000000000a7');
select pg_temp.check(pg_temp.leaks('projects', array['budgetFrom','categories','bankBudget']) = 0 and pg_temp.rows('projects/pj1/estimates') = 0, '4 a sub reads the budget through hub_read');
reset role;

-- ---------------------------------------------------------------- report
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
select case when count(*) = 0 then 'budget_link: all attack checks passed' else 'budget_link: ' || count(*) || ' HOLE(S)' end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'budget_link attack tests failed'; end if; end $$;
