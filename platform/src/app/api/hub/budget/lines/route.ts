import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE } from "@/lib/hub-api";
import { isManager } from "@/lib/roles";
import { BL } from "@/hub/budgetlink-core";
import { LP } from "@/hub/linepick-core";
import { HUB_DEFAULT_CATEGORIES } from "@/hub/projectdefaults";
import { companyLineNames, NAMES_PATH } from "@/lib/budget-lines";
import type { SupabaseClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
const PROJECT = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const out = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status, headers: NO_STORE });
// the page shows its own words for these codes (hub.lp.err.*); the English here is for anything else that calls it
const ERR: Record<string, string> = {
  empty: "Type a name for the line.",
  long: "A line name can be at most 80 characters.",
  c3: "That looks like a bank, card or tax number. Budget lines are names only.",
  bank: "This project uses the bank's lines. Pick the closest one.",
  forbidden: "Only people who can edit the budget can add a line.",
  managers: "Only owner, admin or office can remove a name from the list.",
  conflict: "Someone else just changed this. Try again.",
  missing: "No such project.",
};
const fail = (status: number, code: string) => out(status, { error: ERR[code] ?? "Couldn’t save that. Please try again.", code });

// The "Budget line" type-ahead's "+ Add" and "from your list" (owner request 2026-12-11; src/hub/linepick-core.ts;
// DATA-MAP §8an "Budget line names"). Everything is read and written with the person's OWN session (anon key + their
// login) through the Hub's existing write path (hub_write_checked: history, version check, the database's own
// permission check private.hub_can_write); no service key, no new table.
//   POST {action: "add", project, name}  → the line is put on THAT project's budget lines (budget $0, a new stable id
//        "u-<words>"), unless a line with that name is already there (any case: its id comes back, nothing is added);
//        the name is remembered in the company list. Refused on bank-budget projects (owner decision 7: ar54,
//        122-adams-way, or marked as the bank's), for names that are empty / over 80 characters / card, bank or tax-ID
//        shaped, and for anyone who can't edit the budget (owner, admin, office, or staff with the money switch).
//        → {id, name, existed, version (the project record's), remembered}
//   POST {action: "forget", name}       → the name leaves the company list (owner / admin / office only). Lines already
//        on projects stay. → {removed}
export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const role = c.ctx.active!.role;
  const manager = isManager(role);
  const money = manager || (role === "field" && (await c.sb.rpc("my_money", { p_company: c.cid })).data === true);
  if (!money) return fail(403, "forbidden");
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || typeof b.name !== "string" || b.name.length > 400) return out(400, { error: "Bad request." });

  if (b.action === "forget") {
    if (!manager) return fail(403, "managers");
    const r = await updateNames(c.sb, c.cid, (names) => LP.removeName(names, b.name).names);
    if ("error" in r) return fail(r.status, r.error);
    return out(200, { removed: r.changed });
  }
  if (b.action !== "add" || typeof b.project !== "string" || !PROJECT.test(b.project)) return out(400, { error: "Bad request." });
  const chk = LP.checkName(b.name);
  if (chk.error) return fail(400, chk.error);
  const ref = b.project;

  // the project's lines, saved with a version check (someone saving the budget at the same moment → read again)
  let res: { id: string; name: string; existed: boolean; version: number } | null = null;
  for (let attempt = 0; attempt < 4 && !res; attempt++) {
    const { data, error } = await c.sb.rpc("hub_read", { p_company: c.cid, p_parent: "projects" });
    if (error) return fail(500, "conflict");
    const doc = ((data ?? []) as { doc_id: string; data: Record<string, unknown>; version: number }[]).find((r) => r.doc_id === ref);
    if (!doc) return fail(404, "missing");
    const d = doc.data ?? {};
    const plan = LP.planAdd({ project: d, defaults: HUB_DEFAULT_CATEGORIES ?? [], name: chk.name, bank: BL.isBank(ref, d) });
    if (plan.error) return fail(plan.error === "bank" ? 409 : 400, plan.error);
    if (plan.existed) { res = { id: plan.line.id, name: plan.line.name, existed: true, version: doc.version }; break; }
    const w = await c.sb.rpc("hub_write_checked", { p_company: c.cid, p_path: "projects/" + ref, p_op: "merge",
      p_data: { categories: plan.categories, updatedAt: new Date().toISOString() }, p_base: doc.version });
    if (w.error) {
      if (w.error.code === "PT409" || w.error.code === "40001") continue;
      if (w.error.code === "42501") return fail(403, "forbidden");
      console.error("budget line add", w.error.code, w.error.message);
      return fail(500, "conflict");
    }
    res = { id: plan.line.id, name: plan.line.name, existed: false, version: Number(w.data) };
  }
  if (!res) return fail(409, "conflict");
  // remembered company-wide (a list that can't be saved right now doesn't undo the line)
  const r = await updateNames(c.sb, c.cid, (names) => LP.addName(names, res!.name).names);
  return out(200, { ...res, remembered: !("error" in r) });
}

// Read → change → save the company list (ops/budget-line-names) with a version check; a few tries when two people add at once.
async function updateNames(sb: SupabaseClient, cid: string, change: (names: string[]) => string[]): Promise<{ changed: boolean } | { error: string; status: number }> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = await companyLineNames(sb, cid);
    const next = change(cur.names);
    if (next.length === cur.names.length && next.every((n, i) => n === cur.names[i])) return { changed: false };
    const w = await sb.rpc("hub_write_checked", { p_company: cid, p_path: NAMES_PATH, p_op: "set",
      p_data: { names: next, updatedAt: new Date().toISOString() }, p_base: cur.version ?? -1 });
    if (!w.error) return { changed: true };
    if (w.error.code === "PT409" || w.error.code === "40001" || w.error.code === "23505") continue;
    if (w.error.code === "42501") return { error: "forbidden", status: 403 };
    console.error("budget line names", w.error.code, w.error.message);
    return { error: "conflict", status: 500 };
  }
  return { error: "conflict", status: 409 };
}
