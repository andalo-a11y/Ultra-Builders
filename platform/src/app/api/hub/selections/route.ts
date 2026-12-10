import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE, safeRecord } from "@/lib/hub-api";

export const dynamic = "force-dynamic";
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IDEM = /^[A-Za-z0-9_-]{8,64}$/;
const okRef = (r: unknown): r is string => typeof r === "string" && REF.test(r) && r !== "." && r !== "..";
const isMissing = (e: { code?: string }) => e.code === "PGRST202" || e.code === "42883";

// Client selections, staff side (0043, src/hub/selections.ts; plan docs/plans/client-selections.md, DATA-MAP §8ah).
// Every rule lives in the database: these routes only pass the signed-in person's own session to the 0043 functions,
// which decide who may read or change what (prices only to money people, our cost only to owner / admin / office).
//   GET ?project=<ref>              → selection_hub_list (full view, or the no-price view for field without money)
//   GET ?due=1                      → {due: [...]} selection_due (shared, open, due within 14 days; money people)
//   GET ?project=<ref>&estimate=1   → {lines: [...]} the estimate's allowance lines (names only are used; owner/admin/office)
// {off: true} while the database doesn't have 0043 yet: the page then keeps the Selections tab hidden.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const due = sp.get("due") === "1", ref = sp.get("project") ?? "", est = sp.get("estimate") === "1";
  if (!due && !okRef(ref)) return NextResponse.json({ error: "bad project" }, { status: 400, headers: NO_STORE });
  const { data, error } = due ? await c.sb.rpc("selection_due", { p_company: c.cid })
    : await c.sb.rpc(est ? "selection_estimate_lines" : "selection_hub_list", { p_company: c.cid, p_ref: ref });
  if (error) {
    if (isMissing(error)) return NextResponse.json({ off: true }, { headers: NO_STORE });
    return NextResponse.json({ error: "not allowed" }, { status: error.code === "42501" ? 403 : 500, headers: NO_STORE });
  }
  if (due) return NextResponse.json({ due: Array.isArray(data) ? data : [] }, { headers: NO_STORE });
  if (est) return NextResponse.json({ lines: Array.isArray(data) ? data : [] }, { headers: NO_STORE });
  return NextResponse.json(data && typeof data === "object" ? data : { selections: [] }, { headers: NO_STORE });
}

type B = Record<string, unknown>;
const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.slice(0, max) : null);
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : typeof v === "number" && Number.isFinite(v) ? v : NaN);
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

// One action → one 0043 function with exactly these arguments (anything else is refused here before the database).
function call(a: string, b: B, cid: string): { fn: string; args: Record<string, unknown> } | null {
  const ref = okRef(b.project) ? b.project : null;
  switch (a) {
    case "terms": {
      const m = num(b.markup); if (!ref || Number.isNaN(m)) return null;
      return { fn: "selection_terms_save", args: { p_company: cid, p_ref: ref, p_basis: b.basis === "cost" || b.basis === "cost_fee" ? b.basis : null, p_markup: m, p_doc: str(b.doc, 200), p_page: str(b.page, 100) } };
    }
    case "allowance": {
      const amt = num(b.amount); if (!ref || Number.isNaN(amt) || (b.id != null && !uuid(b.id))) return null;
      return { fn: "selection_allowance_save", args: { p_company: cid, p_ref: ref, p_id: uuid(b.id), p_name: str(b.name, 200), p_amount: amt, p_doc: str(b.doc, 200), p_page: str(b.page, 100), p_from: str(b.from, 300) } };
    }
    case "allowanceDelete": return ref && uuid(b.id) ? { fn: "selection_allowance_delete", args: { p_company: cid, p_ref: ref, p_id: uuid(b.id) } } : null;
    case "save": {
      if (!ref || (b.id != null && !uuid(b.id)) || !b.data || typeof b.data !== "object" || Array.isArray(b.data)) return null;
      return { fn: "selection_save", args: { p_company: cid, p_ref: ref, p_id: uuid(b.id), p_data: b.data } };
    }
    case "neededOk": return uuid(b.id) ? { fn: "selection_needed_ok", args: { p_id: uuid(b.id) } } : null;
    case "delete": return uuid(b.id) ? { fn: "selection_delete", args: { p_id: uuid(b.id) } } : null;
    case "option": {
      if (!uuid(b.selection) || (b.id != null && !uuid(b.id)) || !b.data || typeof b.data !== "object" || Array.isArray(b.data)) return null;
      return { fn: "selection_option_save", args: { p_selection: uuid(b.selection), p_id: uuid(b.id), p_data: b.data } };
    }
    case "optionDelete": return uuid(b.id) ? { fn: "selection_option_delete", args: { p_id: uuid(b.id) } } : null;
    case "cost": {
      const u = num(b.unitCost), m = num(b.markup); if (!uuid(b.id) || Number.isNaN(u) || Number.isNaN(m)) return null;
      return { fn: "selection_option_cost_save", args: { p_option: uuid(b.id), p_unit_cost: u, p_markup: m, p_notes: str(b.notes, 500) } };
    }
    case "share": return uuid(b.id) && typeof b.on === "boolean" ? { fn: "selection_share", args: { p_id: uuid(b.id), p_on: b.on } } : null;
    case "copy": return ref && okRef(b.from) ? { fn: "selection_copy_from", args: { p_company: cid, p_from_ref: b.from, p_to_ref: ref } } : null;
    case "review": return uuid(b.selection) && uuid(b.option) ? { fn: "selection_review", args: { p_selection: uuid(b.selection), p_option: uuid(b.option), p_lang: b.lang === "es" ? "es" : "en" } } : null;
    case "approve":   // office, on the client's behalf: the note is required (the database refuses without it)
      return uuid(b.selection) && uuid(b.option) && typeof b.idem === "string" && IDEM.test(b.idem)
        ? { fn: "selection_approve", args: { p_selection: uuid(b.selection), p_option: uuid(b.option), p_lang: b.lang === "es" ? "es" : "en", p_idem: b.idem, p_note: str(b.note, 500) ?? "" } } : null;
    case "reopen": return uuid(b.id) ? { fn: "selection_reopen", args: { p_selection: uuid(b.id), p_reason: str(b.reason, 500) } } : null;
    case "purchase":
      return uuid(b.id) && typeof b.status === "string" && (b.date == null || b.date === "" || date(b.date))
        ? { fn: "selection_purchase_set", args: { p_selection: uuid(b.id), p_status: b.status, p_date: date(b.date), p_order_no: str(b.orderNo, 60) } } : null;
    case "remind": return ref && uuid(b.portal) ? { fn: "selection_remind", args: { p_company: cid, p_ref: ref, p_portal: uuid(b.portal), p_note: str(b.note, 300) } } : null;
    default: return null;
  }
}

// POST {action, ...}: one change. The database's own words come back for refusals it explains (22023 / 54000).
export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const raw = await request.text();
  if (raw.length > 32_000) return NextResponse.json({ error: "That is too large to save." }, { status: 400, headers: NO_STORE });
  let body: B | null = null;
  try { body = JSON.parse(raw) as B; } catch { /* below */ }
  if (!body || typeof body !== "object" || Array.isArray(body) || !safeRecord(body) || typeof body.action !== "string") {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  const q = call(body.action, body, c.cid);
  if (!q) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  const { data, error } = await c.sb.rpc(q.fn, q.args);
  if (error) {
    if (isMissing(error)) return NextResponse.json({ off: true, error: "Selections aren't switched on yet." }, { status: 409, headers: NO_STORE });
    if (error.code === "22023" || error.code === "54000") return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
    // a table rule (no < or >, lengths, amounts within limits, no account numbers): a plain refusal, not a server error
    if (error.code === "23514" || error.code === "22001" || error.code === "22003" || error.code === "22P02") return NextResponse.json({ error: "Check what you typed: no < or >, no account numbers, and keep it short." }, { status: 400, headers: NO_STORE });
    if (error.code === "42501") return NextResponse.json({ error: "You don’t have permission to do that." }, { status: 403, headers: NO_STORE });
    console.error("selections", q.fn, error.code, error.message);
    return NextResponse.json({ error: "Couldn’t save that. Please try again." }, { status: 500, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, result: data ?? null }, { headers: NO_STORE });
}
