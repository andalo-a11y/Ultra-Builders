// Purpose-built read-only lookups for the common questions (plan-assistant-v2 phase A "speed"; owner OK 2026-12-14),
// so "unpaid bills on 306", "billed and not funded", "budget vs spent" or "what's on this week" take one tool call
// instead of a dozen record-by-record reads. No provider or Deno imports (runs in Node for agent.test.mjs).
//
// Access: nothing new. Every read goes through the database functions the website itself uses, AS THE SIGNED-IN
// PERSON (hub_read for the project list, hub_read_many for many lists in one call, 0038). Those already leave money
// records out and cut project records to name/address/team for anyone without the money switch. On top of that:
//   - the money lookups (unpaid_bills, billed_not_funded, money_summary) refuse before reading anything when the
//     person can't see money (ctx.money false), with the same plain answer the prompt gives;
//   - every lookup returns only the fields listed here (a whitelist), never whole records, so a field added to a
//     record later can't leak through a lookup;
//   - text from records still goes through maskC3 in agent.ts (bank, card, SSN and tax-ID numbers).
// No new database function, permission or stored data.
//
// Business rules are the Hub's own, copied here in plain words with where they come from:
//   - what is still owed on a bill: src/hub/budgetlink-core.ts owedOf (the Unpaid Bills sheet's rule);
//   - billing status: src/hub/page.ts billStatus (a set billStatus wins; blank + drawId follows the draw);
//   - EAS Framing is our own crew (owner rule, CLAUDE.md): never listed as an unpaid bill or a sub; counted apart.
//   - project budget: the sum of the project's budget lines (projects/<id>.categories[].budget, budget link 0053).
//   - inspections are calendar events of type "inspection" (0046).
import type { Db } from "./agent.ts";

export type LookupCtx = { db: Db; company: string; money: boolean; today?: string; sources: Set<string>; names?: Map<string, string> };
type Row = { id: string; data: Record<string, unknown>; v?: number };

export const MONEY_LOOKUPS = ["unpaid_bills", "billed_not_funded", "money_summary"];
export const NO_MONEY = "Money records are limited to people with money access. This person can't see bills, draws or budgets, so this lookup returned nothing. Tell them so plainly.";
const PID = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const LOOKUP_DAY = /^\d{4}-\d{2}-\d{2}$/;
const EAS = /\beas\s*framing\b/i;

const s = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
export function cents(v: unknown) {
  const n = typeof v === "number" ? v : parseFloat(s(v).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
const usd = (c: number) => Math.round(c) / 100;

/** What is still owed on a bill, in cents (src/hub/budgetlink-core.ts owedOf). */
export function owedCents(inv: Record<string, unknown>) {
  const amt = cents(inv.amount), paid = cents(inv.paidAmount);
  if (amt > 0 && paid >= amt) return 0;
  if (inv.apOff) return 0;
  if (inv.apOn && inv.apAmount != null) return Math.max(0, cents(inv.apAmount));
  return Math.max(0, amt - paid);
}
/** The bill's billing status as the Hub shows it (src/hub/page.ts billStatus); "" = not set. */
const BILL = ["paid", "open", "draw", "unbilled", "personal", "hold", "othersub", "done"];
export function billStatusOf(inv: Record<string, unknown>, draws: Map<string, Record<string, unknown>>) {
  const b = s(inv.billStatus);
  if (BILL.includes(b)) return b;
  const d = draws.get(s(inv.drawId));
  if (d) return d.status === "funded" ? "paid" : d.status === "submitted" ? "open" : "draw";
  return "";
}
export const BILL_WORDS: Record<string, string> = { paid: "Billed and Funded", open: "Billed and Not Funded", draw: "Draw for Review",
  unbilled: "Unbilled", personal: "Personal", hold: "Holding", othersub: "Paid by Other Sub", done: "Paid", "": "Not set" };

/** "306-n-willow" → "306 N Willow" (for step labels and when a project has no name). */
export const prettyId = (id: string) => id.split(/[-_]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

// ---- reading ----
type Proj = { id: string; data: Record<string, unknown> };
// The projects and their lists. Speed: with one project asked for, ONE database call (hub_read_many reads the project
// list and that project's lists together); for all projects, two (the list, then every project's lists in one call).
async function load(c: LookupCtx, only: unknown, colsOf: (id: string) => string[]): Promise<{ ps: Proj[]; L: Record<string, Row[]> }> {
  if (only === "" || only === null) only = undefined;   // "" = all projects
  if (only !== undefined && (typeof only !== "string" || !PID.test(only) || only.startsWith("__"))) throw new Error("bad project_id (use list_projects for ids)");
  let list: Proj[], L: Record<string, Row[]> = {};
  if (typeof only === "string") {
    L = await lists(c, ["projects", ...colsOf(only)]);
    list = (L.projects ?? []).map((r) => ({ id: r.id, data: r.data ?? {} }));
  } else {
    const rows = await c.db.rpc("hub_read", { p_company: c.company, p_parent: "projects" }) as { doc_id: string; data: Record<string, unknown> }[];
    list = rows.map((r) => ({ id: r.doc_id, data: r.data ?? {} }));
  }
  for (const p of list) c.names?.set(p.id, s(p.data.name) || prettyId(p.id));
  if (typeof only === "string") {
    const p = list.find((x) => x.id === only);
    if (!p) throw new Error(`project "${only}" not found (use list_projects for ids)`);
    return { ps: [p], L };
  }
  return { ps: list, L: await lists(c, list.flatMap((p) => colsOf(p.id))) };
}
async function lists(c: LookupCtx, parents: string[]) {
  if (!parents.length) return {} as Record<string, Row[]>;
  const out: Record<string, Row[]> = {};
  for (let i = 0; i < parents.length; i += 500) {   // hub_read_many takes at most 500 lists per call
    const r = await c.db.rpc("hub_read_many", { p_company: c.company, p_parents: parents.slice(i, i + 500) }) as Record<string, Row[]> | null;
    Object.assign(out, r ?? {});
  }
  return out;
}
const nameOf = (p: { id: string; data: Record<string, unknown> }) => s(p.data.name) || prettyId(p.id);
const vendorMatch = (q: unknown) => {
  if (q === undefined || q === null || q === "") return () => true;
  if (typeof q !== "string" || q.length > 120) throw new Error("vendor must be short text");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (v: unknown) => { const t = s(v).toLowerCase(); return words.every((w) => t.includes(w)); };
};
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);

// ---- the lookups ----
async function bills(c: LookupCtx, input: Record<string, unknown>, which: "unpaid" | "bnf") {
  const match = vendorMatch(input.vendor);
  const { ps, L } = await load(c, input.project_id, (id) => [`projects/${id}/invoices`, `projects/${id}/draws`]);
  const today = c.today && LOOKUP_DAY.test(c.today) ? c.today : new Date().toISOString().slice(0, 10);
  const out: Record<string, unknown>[] = [];
  const byProject: Record<string, { project: string; count: number; total: number }> = {};
  let ourCrew = 0, total = 0;
  for (const p of ps) {
    const draws = new Map((L[`projects/${p.id}/draws`] ?? []).map((d) => [d.id, d.data] as const));
    for (const r of L[`projects/${p.id}/invoices`] ?? []) {
      const inv = r.data ?? {};
      if (!match(inv.vendor)) continue;
      const owed = owedCents(inv), bs = billStatusOf(inv, draws);
      if (which === "unpaid" && owed <= 0) continue;
      if (which === "bnf" && bs !== "open") continue;
      if (EAS.test(s(inv.vendor))) { ourCrew++; continue; }   // our own crew (owner rule): never an unpaid bill or a sub
      const amount = which === "unpaid" ? owed : cents(inv.amount);
      const due = s(inv.dueDate);
      const draw = draws.get(s(inv.drawId));
      out.push({ project: nameOf(p), path: `projects/${p.id}/invoices/${r.id}`, vendor: s(inv.vendor), invoiceNo: s(inv.invoiceNo),
        invoiceDate: s(inv.invoiceDate), dueDate: due, amount: usd(cents(inv.amount)), paidAmount: usd(cents(inv.paidAmount)),
        ...(which === "unpaid" ? { owed: usd(owed), daysPastDue: LOOKUP_DAY.test(due) && due < today ? daysBetween(due, today) : 0 } : {}),
        billing: BILL_WORDS[bs], ...(draw ? { draw: s(draw.number) || s(draw.name) || s(inv.drawId), drawStatus: s(draw.status) } : {}) });
      const k = p.id; byProject[k] ??= { project: nameOf(p), count: 0, total: 0 };
      byProject[k].count++; byProject[k].total += amount; total += amount;
      c.sources.add(`projects/${p.id}/invoices/${r.id}`);
    }
  }
  out.sort((a, b) => String(a.project).localeCompare(String(b.project)) || String(a.dueDate || "9").localeCompare(String(b.dueDate || "9")));
  return {
    lookup: which === "unpaid" ? "unpaid bills (still owed to the vendor)" : "billed and not funded (the owner was billed, the draw isn't funded yet)",
    scope: input.project_id && ps.length === 1 ? nameOf(ps[0]) : "all projects", ...(input.vendor ? { vendor: input.vendor } : {}), today,
    count: out.length, total: usd(total), totalMeaning: which === "unpaid" ? "sum of what is still owed" : "sum of the bill amounts",
    byProject: Object.values(byProject).map((x) => ({ ...x, total: usd(x.total) })),
    ...(ourCrew ? { ourCrewLeftOut: `${ourCrew} EAS Framing invoice(s) left out: EAS Framing is our own crew (on payroll), not a vendor or sub.` } : {}),
    bills: out.slice(0, 300), ...(out.length > 300 ? { cut: `${out.length - 300} more not listed; narrow by project or vendor` } : {}),
  };
}

async function moneySummary(c: LookupCtx, input: Record<string, unknown>) {
  const { ps, L } = await load(c, input.project_id, (id) => [`projects/${id}/invoices`, `projects/${id}/draws`, `projects/${id}/changeOrders`]);
  const rows = ps.map((p) => {
    const cats = Array.isArray(p.data.categories) ? p.data.categories as Record<string, unknown>[] : [];
    const budget = cats.reduce((t, x) => t + cents(x?.budget), 0);
    const draws = new Map((L[`projects/${p.id}/draws`] ?? []).map((d) => [d.id, d.data] as const));
    const by: Record<string, number> = {};
    let invoiced = 0, owed = 0, n = 0, ourCrew = 0;
    for (const r of L[`projects/${p.id}/invoices`] ?? []) {
      const inv = r.data ?? {};
      const a = cents(inv.amount);
      if (EAS.test(s(inv.vendor))) ourCrew += a;   // our crew: counted as cost, not as an unpaid bill
      else owed += owedCents(inv);
      invoiced += a; n++;
      const bs = billStatusOf(inv, draws); by[bs] = (by[bs] ?? 0) + a;
    }
    let requested = 0, funded = 0, waiting = 0;
    const drawRows = [...draws.values()];
    for (const d of drawRows) {
      requested += cents(d.requestedAmount);
      if (d.status === "funded") funded += cents(d.fundedAmount) || cents(d.requestedAmount);
      if (d.status === "submitted") waiting += cents(d.requestedAmount);
    }
    const cos = (L[`projects/${p.id}/changeOrders`] ?? []).map((r) => r.data ?? {});
    const approvedCO = cos.filter((x) => x.status === "approved").reduce((t, x) => t + cents(x.amount), 0);
    const pendingCO = cos.filter((x) => ["identified", "notice", "submitted"].includes(s(x.status))).reduce((t, x) => t + cents(x.amount), 0);
    c.sources.add(`projects/${p.id}`);
    return {
      project: nameOf(p), project_id: p.id, ...(s(p.data.status) ? { status: s(p.data.status) } : {}),
      budget: cats.length ? usd(budget) : null, budgetLines: cats.length,
      spent: usd(invoiced), bills: n, remaining: cats.length ? usd(budget - invoiced) : null,
      stillOwedToVendors: usd(owed), ...(ourCrew ? { ourCrewEAS: usd(ourCrew) } : {}),
      billing: Object.fromEntries(Object.entries(by).map(([k, v]) => [BILL_WORDS[k], usd(v)])),
      draws: { count: drawRows.length, requested: usd(requested), funded: usd(funded), submittedNotFunded: usd(waiting) },
      changeOrders: { count: cos.length, approved: usd(approvedCO), pending: usd(pendingCO) },
    };
  });
  return {
    lookup: "money summary per project", scope: input.project_id && rows.length === 1 ? rows[0]?.project : "all projects",
    notes: "spent = sum of bill amounts (EAS Framing invoices included as our crew's cost; time-clock labor not included). remaining = budget − spent. budget null = no budget lines on the project.",
    projects: rows,
  };
}

/** Monday..Sunday of the week holding `day` (YYYY-MM-DD). */
export function weekOf(day: string) {
  const d = new Date(day + "T12:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7;   // Monday = 0
  const mon = new Date(d.getTime() - dow * 86_400_000), sun = new Date(mon.getTime() + 6 * 86_400_000);
  return { from: mon.toISOString().slice(0, 10), to: sun.toISOString().slice(0, 10) };
}
async function week(c: LookupCtx, input: Record<string, unknown>) {
  const day = typeof input.week_of === "string" && LOOKUP_DAY.test(input.week_of) ? input.week_of : (c.today && LOOKUP_DAY.test(c.today) ? c.today : new Date().toISOString().slice(0, 10));
  if (input.week_of !== undefined && input.week_of !== day) throw new Error("week_of must be a date YYYY-MM-DD");
  const want = typeof input.include === "string" ? input.include : "all";
  if (!["all", "phases", "events", "inspections"].includes(want)) throw new Error("include must be all, phases, events or inspections");
  const { from, to } = weekOf(day);
  const { ps, L } = await load(c, input.project_id, (id) => [...(want === "all" || want === "phases" ? [`projects/${id}/phases`] : []),
    ...(want !== "phases" ? [`projects/${id}/events`] : [])]);
  const phases: Record<string, unknown>[] = [], events: Record<string, unknown>[] = [], inspections: Record<string, unknown>[] = [];
  for (const p of ps) {
    for (const r of L[`projects/${p.id}/phases`] ?? []) {
      const x = r.data ?? {}, a = s(x.start), b = s(x.finish) || s(x.end) || a;
      if (!LOOKUP_DAY.test(a) || a > to || b < from) continue;
      phases.push({ project: nameOf(p), path: `projects/${p.id}/phases/${r.id}`, name: s(x.name), start: a, finish: b, ...(s(x.status) ? { status: s(x.status) } : {}) });
    }
    for (const r of L[`projects/${p.id}/events`] ?? []) {
      const x = r.data ?? {}, a = s(x.date), b = s(x.endDate) || a;
      if (!LOOKUP_DAY.test(a) || a > to || b < from) continue;
      const base = { project: nameOf(p), path: `projects/${p.id}/events/${r.id}`, title: s(x.title), date: a, ...(b !== a ? { endDate: b } : {}),
        ...(s(x.time) ? { time: s(x.time) } : {}), status: s(x.status) || "scheduled", ...(s(x.who) ? { who: s(x.who) } : {}), ...(s(x.location) ? { location: s(x.location) } : {}) };
      if (x.type === "inspection") {
        const insp = x.inspector && typeof x.inspector === "object" ? s((x.inspector as Record<string, unknown>).name) : "";
        if (want !== "events") inspections.push({ ...base, ...(s(x.inspType) ? { inspType: s(x.inspType) } : {}), ...(s(x.stage) ? { stage: s(x.stage) } : {}),
          ...(s(x.agency) ? { agency: s(x.agency) } : {}), ...(s(x.permitNo) ? { permitNo: s(x.permitNo) } : {}), ...(s(x.window) ? { window: s(x.window) } : {}),
          ...(insp ? { inspector: insp } : {}), ...(s(x.result) ? { result: s(x.result).slice(0, 300) } : {}) });
      } else if (want !== "inspections") events.push({ ...base, type: s(x.type) || "work" });
    }
  }
  const byDate = (k: string) => (a: Record<string, unknown>, b: Record<string, unknown>) => String(a[k]).localeCompare(String(b[k])) || String(a.project).localeCompare(String(b.project));
  phases.sort(byDate("start")); events.sort(byDate("date")); inspections.sort(byDate("date"));
  for (const p of ps) c.sources.add(`projects/${p.id}/${want === "phases" ? "phases" : "events"}`);
  return { lookup: "this week's schedule", week: { from, to }, scope: input.project_id && ps.length === 1 ? nameOf(ps[0]) : "all projects",
    ...(want === "all" || want === "phases" ? { phases } : {}), ...(want === "all" || want === "events" ? { events } : {}),
    ...(want === "all" || want === "inspections" ? { inspections } : {}) };
}

export const LOOKUP_TOOLS = [
  { name: "unpaid_bills", description: "FAST: every bill still owed to a vendor (the Unpaid Bills rule), on one project or all projects, optionally for one vendor. One call returns the list with owed amount, due date, days past due, billing status and draw, plus totals per project. Use this first for unpaid / owed / overdue / open-bills / 'what do we owe X' questions. Money: only for people with money access.",
    input_schema: { type: "object", properties: { project_id: { type: "string", description: "Leave out for all projects." }, vendor: { type: "string", description: "Words of the vendor name." } }, additionalProperties: false } },
  { name: "billed_not_funded", description: "FAST: bills whose billing status is Billed and Not Funded (set on the bill, or the bill is on a submitted draw that isn't funded), on one project or all, with the draw and totals. Use this first for 'billed and not funded' / 'waiting on the bank or owner' questions. Money: only for people with money access.",
    input_schema: { type: "object", properties: { project_id: { type: "string", description: "Leave out for all projects." } }, additionalProperties: false } },
  { name: "money_summary", description: "FAST: per project: budget (sum of budget lines), spent (bills), remaining, still owed to vendors, bills by billing status, draws (requested, funded, submitted and not funded) and change orders (approved, pending). Use this first for budget vs spent, 'how is the job doing', draw totals. Money: only for people with money access.",
    input_schema: { type: "object", properties: { project_id: { type: "string", description: "Leave out for all projects." } }, additionalProperties: false } },
  { name: "week_schedule", description: "FAST: what's on in one week (Monday to Sunday): schedule phases running that week, calendar events (deliveries, meetings, deadlines, work) and inspections (with stage, agency, permit and inspector name), on one project or all. Default: this week. Use this first for 'this week' / 'next week' / 'what's due' / 'inspections' questions.",
    input_schema: { type: "object", properties: { project_id: { type: "string", description: "Leave out for all projects." },
      week_of: { type: "string", description: "Any date YYYY-MM-DD in the week wanted (default today)." },
      include: { type: "string", enum: ["all", "phases", "events", "inspections"] } }, additionalProperties: false } },
];
export const LOOKUP_NAMES = LOOKUP_TOOLS.map((t) => t.name);

export async function runLookup(name: string, input: Record<string, unknown>, c: LookupCtx): Promise<unknown> {
  if (MONEY_LOOKUPS.includes(name) && !c.money) return NO_MONEY;   // refuse before reading anything
  switch (name) {
    case "unpaid_bills": return bills(c, input ?? {}, "unpaid");
    case "billed_not_funded": return bills(c, input ?? {}, "bnf");
    case "money_summary": return moneySummary(c, input ?? {});
    case "week_schedule": return week(c, input ?? {});
    default: throw new Error(`unknown lookup ${name}`);
  }
}
