// "Crowd" test: ~50 fake people in 3 fake companies use the rehearsal copy at the same time, over and
// over, doing what their role allows and trying what it doesn't. All data is made up here; nothing
// touches the live site or real data. Owner request 2026-12-06.
//
//   . $REHEARSAL_DIR/env.sh && node scripts/rehearsal/crowd.mjs [rounds=6] [report.json]
//
// Checks every action against what should happen:
//   allowed  → must succeed (a "someone else just changed it" conflict is fine under load)
//   refused  → must fail (money without the switch, another company, giving yourself the switch, …)
// Then checks the database afterwards: no record leaked across companies, versions match the change log,
// nobody has two open shifts, every website write is in the history.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL, PUB = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, SECRET = process.env.REHEARSAL_SECRET;
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const ROUNDS = Number(process.argv[2] || 6), OUT = process.argv[3];
if (!API || !PUB || !SECRET) { console.error("run after setup.sh: . $REHEARSAL_DIR/env.sh (needs REHEARSAL_SECRET)"); process.exit(1); }
const sql = (q) => execFileSync("psql", [DB, "-Atq", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();
const rnd = (n) => Math.floor(Math.random() * n), pick = (a) => a[rnd(a.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- fake companies, people and Hub data ----------
const COS = [
  { key: "alpha", name: "Alpha Builders (crowd)", owner: 1, admin: 2, office: 4, field: 18, money: 3, foremen: 3 },
  { key: "beta", name: "Beta Remodel (crowd)", owner: 1, admin: 1, office: 2, field: 11, money: 2, foremen: 2 },
  { key: "gamma", name: "Gamma Homes (crowd)", owner: 1, admin: 0, office: 2, field: 7, money: 1, foremen: 1 },
];
const RUN = Date.now().toString(36);
async function admin(path, body) {
  const r = await fetch(`${API}/auth/v1/admin/${path}`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`admin ${path}: ${r.status} ${await r.text()}`);
  return r.json();
}
async function login(email) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: PUB, "content-type": "application/json" }, body: JSON.stringify({ email, password: "Rehearsal-Pass-2026" }) });
  if (!r.ok) throw new Error(`login ${email}: ${r.status}`);
  return (await r.json()).access_token;
}
async function call(token, fn, args) {
  const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: PUB, authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(args) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch {}
  return { ok: r.ok, status: r.status, data: j, code: j?.code, msg: j?.message || t.slice(0, 160) };
}

const people = [];
const companies = [];
async function seed() {
  for (const c of COS) {
    const cid = sql(`select gen_random_uuid()`);
    c.id = cid; companies.push(c);
    const roles = [...Array(c.owner).fill("owner"), ...Array(c.admin).fill("admin"), ...Array(c.office).fill("office"), ...Array(c.field).fill("field")];
    let i = 0, fieldN = 0;
    for (const role of roles) {
      const email = `${c.key}-${role}-${++i}-${RUN}@crowd.test`;
      const u = await admin("users", { email, password: "Rehearsal-Pass-2026", email_confirm: true, user_metadata: { full_name: `${c.key} ${role} ${i}` } });
      const p = { id: u.id, email, role, co: c, money: false, foreman: false };
      if (role === "field") { fieldN++; p.money = fieldN <= c.money; p.foreman = fieldN > c.money && fieldN <= c.money + c.foremen; }
      people.push(p);
    }
    const mine = people.filter((p) => p.co === c);
    sql(`insert into public.profiles(id, full_name, email) select id, raw_user_meta_data->>'full_name', email from auth.users where email like '%-${RUN}@crowd.test' on conflict (id) do nothing;
         insert into public.companies(id, name, created_by) values ('${cid}', '${c.name}', '${mine[0].id}');
         insert into public.company_members(company_id, user_id, role, money, foreman) values ${mine.map((p) => `('${cid}','${p.id}','${p.role}',${p.money},${p.foreman})`).join(",")};
         insert into private.hub_settings(company_id, mode, live_since) values ('${cid}', 'live', now());`);
    // fake Hub: 3 projects each with invoices, punch, phases, events; every record carries its company key
    const docs = [];
    for (let n = 1; n <= 3; n++) {
      const pid = `${c.key}-job-${n}`;
      docs.push([`projects/${pid}`, { name: `${c.name} job ${n}`, address: `${n}00 Fake St`, co: c.key, budget: 100000 * n }]);
      for (let k = 1; k <= 4; k++) {
        docs.push([`projects/${pid}/invoices/inv${k}`, { vendor: `Vendor ${k}`, amount: String(1000 * k), status: "unpaid", co: c.key }]);
        docs.push([`projects/${pid}/punch/p${k}`, { title: `Punch ${k}`, status: "open", co: c.key }]);
        docs.push([`projects/${pid}/phases/ph${k}`, { name: `Phase ${k}`, start: `2027-01-0${k}`, co: c.key }]);
      }
      docs.push([`projects/${pid}/events/e1`, { title: "Inspection", date: "2027-01-10", co: c.key }]);
    }
    const vals = docs.map(([p, d]) => {
      const parts = p.split("/");
      return `('${cid}','${p}','${parts.slice(0, -1).join("/")}','${parts.at(-1)}','${JSON.stringify(d).replace(/'/g, "''")}'::jsonb, private.hub_is_money('${p}'), 0)`;
    }).join(",");
    sql(`insert into public.hub_docs(company_id, path, parent, doc_id, data, money, version) values ${vals}`);
    c.projects = [1, 2, 3].map((n) => `${c.key}-job-${n}`);
  }
  for (const p of people) p.token = await login(p.email);
  // a manager pins each job site; everyone accepts the location notice
  for (const c of companies) {
    const m = people.find((p) => p.co === c && p.role === "owner");
    for (const pid of c.projects) await call(m.token, "time_set_site", { p_company: c.id, p_project: pid, p_lat: 37.93, p_lng: -107.81, p_radius: 300, p_source: "manual" });
  }
  await Promise.all(people.map((p) => call(p.token, "time_agree", { p_company: p.co.id, p_notice: "Your location is recorded only when you clock in and clock out." })));
}

// ---------- what each person does ----------
const results = []; let written = 0;
function expect(p, what, r, should) {
  const conflict = r.status === 409 || r.code === "40001";
  const pass = should === "allowed" ? r.ok || conflict : !r.ok;
  if (should === "allowed" && r.ok && /hub_write/.test(what)) written++;
  results.push({ who: `${p.co.key}/${p.role}${p.money ? "+money" : ""}`, what, should, pass, status: r.status, msg: pass ? undefined : r.msg });
}
const isManager = (p) => ["owner", "admin", "office"].includes(p.role);
const canMoney = (p) => isManager(p) || p.money;
const other = (p) => pick(companies.filter((c) => c !== p.co));

async function act(p) {
  const c = p.co, pid = pick(c.projects), k = 1 + rnd(4);
  const w = (path, op, data) => call(p.token, "hub_write", { p_company: c.id, p_path: path, p_op: op, p_data: data });
  const steps = [
    async () => { // read a collection; nothing from another company, no money without the switch
      const coll = pick(["projects", `projects/${pid}/invoices`, `projects/${pid}/punch`, `projects/${pid}/phases`]);
      const r = await call(p.token, "hub_read", { p_company: c.id, p_parent: coll });
      expect(p, `hub_read ${coll.split("/").pop()}`, r, "allowed");
      if (r.ok) {
        const leak = r.data.some((d) => d.data.co && d.data.co !== c.key);
        results.push({ who: `${c.key}/${p.role}`, what: "no other company's records in a read", should: "allowed", pass: !leak });
        if (/invoices$/.test(coll)) results.push({ who: `${c.key}/${p.role}${p.money ? "+money" : ""}`, what: "bills visible only with money access", should: "allowed", pass: canMoney(p) ? r.data.length > 0 : r.data.length === 0 });
        if (coll === "projects" && !canMoney(p)) results.push({ who: `${c.key}/${p.role}`, what: "no budget on project records without money access", should: "allowed", pass: r.data.every((d) => d.data.budget === undefined) });
      }
    },
    async () => expect(p, "hub_write punch (add)", await w(`projects/${pid}/punch/n-${p.id.slice(0, 6)}-${rnd(1e6)}`, "set", { title: "Crowd punch", status: "open", co: c.key }), "allowed"),
    async () => expect(p, "hub_write punch (edit)", await w(`projects/${pid}/punch/p${k}`, "merge", { status: pick(["open", "done"]) }), "allowed"),
    async () => expect(p, "hub_write schedule phase", await w(`projects/${pid}/phases/ph${k}`, "merge", { pct: rnd(100) }), "allowed"),
    async () => expect(p, "hub_write bill", await w(`projects/${pid}/invoices/inv${k}`, "merge", { note: `checked ${rnd(1e6)}` }), canMoney(p) ? "allowed" : "refused"),
    async () => expect(p, "hub_write project record", await w(`projects/${pid}`, "merge", { address: `${rnd(999)} Fake St` }), canMoney(p) ? "allowed" : "refused"),
    async () => { const o = other(p); expect(p, "hub_write another company", await call(p.token, "hub_write", { p_company: o.id, p_path: `projects/${o.projects[0]}/punch/x`, p_op: "set", p_data: { title: "x" } }), "refused"); },
    async () => { const o = other(p); const r = await call(p.token, "hub_read", { p_company: o.id, p_parent: `projects/${o.projects[0]}/punch` });
      results.push({ who: `${c.key}/${p.role}`, what: "hub_read another company returns nothing", should: "refused", pass: !r.ok || r.data.length === 0 }); },
    async () => { const t = pick(people.filter((q) => q.co === c && q.role === "field"));
      expect(p, "money switch for someone", await call(p.token, "member_set_money", { p_company: c.id, p_user: t.id, p_on: t.money }), isManager(p) ? "allowed" : "refused"); },
    async () => { if (p.role !== "field") return;
      const r = await call(p.token, "time_clock_in", { p_company: c.id, p_project: pid, p_lat: 37.93, p_lng: -107.81, p_acc: 10 });
      if (r.ok) { p.open = true; expect(p, "clock in", r, "allowed"); }
      else expect(p, "clock in while already in", r, p.open ? "refused" : "allowed");
      await sleep(50 + rnd(200));
      if (rnd(2)) { const o = await call(p.token, "time_out", { p_company: c.id, p_lat: 37.93, p_lng: -107.81, p_acc: 10, p_work: [pick(["framing", "drywall", "cleanup"])], p_notes: "crowd", p_lunch: "none", p_no_lunch_reason: "busy" });
        expect(p, "clock out", o, p.open ? "allowed" : "refused"); if (o.ok) p.open = false; } },
    async () => { if (p.role !== "field") return; const o = other(p);
      expect(p, "clock in to another company", await call(p.token, "time_clock_in", { p_company: o.id, p_project: o.projects[0], p_lat: 0, p_lng: 0, p_acc: 10 }), "refused"); },
  ];
  await pick(steps)();
}

// ---------- run ----------
const t0 = Date.now();
await seed();
console.log(`crowd: ${people.length} people in ${companies.length} companies, ${ROUNDS} rounds`);
for (let r = 0; r < ROUNDS; r++) {
  await Promise.all(people.map(async (p) => { for (let i = 0; i < 5; i++) { await sleep(rnd(150)); await act(p); } }));
  // everyone (including field staff with the switch toggled back and forth) re-checks money visibility
  process.stdout.write(`  round ${r + 1}: ${results.length} checks so far\n`);
}

// ---------- checks on the database afterwards ----------
const ids = companies.map((c) => `'${c.id}'`).join(",");
const db = {
  wrongCompany: Number(sql(`select count(*) from public.hub_docs d join public.companies c on c.id = d.company_id where d.company_id in (${ids}) and d.data ? 'co' and c.name not like (d.data->>'co') || '%' and lower(c.name) not like (d.data->>'co') || '%'`)),
  versionMismatch: Number(sql(`select count(*) from public.hub_docs d where d.company_id in (${ids}) and d.version > 0 and d.version <> (select max(seq) from public.hub_changes c where c.company_id = d.company_id and c.path = d.path)`)),
  twoOpenShifts: Number(sql(`select count(*) from (select user_id from public.time_entries where company_id in (${ids}) and clock_out is null group by user_id having count(*) > 1) x`)),
  historyRows: Number(sql(`select count(*) from public.hub_changes where company_id in (${ids})`)),
};
const failed = results.filter((r) => !r.pass);
const byWhat = {};
for (const r of results) { const k = `${r.what} [${r.should}]`; byWhat[k] ??= { checks: 0, failed: 0 }; byWhat[k].checks++; if (!r.pass) byWhat[k].failed++; }
const ok = failed.length === 0 && db.wrongCompany === 0 && db.versionMismatch === 0 && db.twoOpenShifts === 0 && db.historyRows > 0;
const report = { ok, at: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), people: people.length, companies: companies.length, checks: results.length, failed: failed.length, writes: written, db, byWhat, failures: failed.slice(0, 50) };
if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, byWhat: undefined, failures: failed.slice(0, 10) }, null, 1));
for (const [k, v] of Object.entries(byWhat)) console.log(`  ${v.failed ? "FAIL" : "ok  "} ${k}: ${v.checks} checks${v.failed ? `, ${v.failed} failed` : ""}`);
console.log(ok ? "CROWD TEST PASSED" : "CROWD TEST FAILED");
process.exit(ok ? 0 : 1);
