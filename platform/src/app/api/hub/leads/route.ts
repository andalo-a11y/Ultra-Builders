import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE, safeRecord } from "@/lib/hub-api";
import { c3Reason } from "@/lib/subs-core";
import {
  cleanContact, cleanLead, CONTACT_COLL, denverToday, isStage, LEAD_COLL, LIMITS, newId, okDate, okLeadId, withStage,
  type Lead, type LeadContact, type Line,
} from "@/lib/leads-core";

export const dynamic = "force-dynamic";

// Save one lead or one lead contact from the Leads page (src/hub/leads.ts). Owner / admin / office only (0055; the
// page and this route answer 404 to everyone else, and the database refuses them again).
//   {coll: "leads"|"contacts", id: null, v: null, op: "save", data}     add one (the id is made here, no names in it)
//   {coll, id, v: <version>, op: "save", data}                          change it
//   {coll: "leads", id, v, op: "stage", stage}                          move it (board drag, "Change stage")
//   {coll, id, v, op: "note", note: {text, date}}                       add a dated note to its timeline
//   {coll, id, v, op: "delete"}                                         remove it
// Every write goes through hub_write_checked with the version the page read: if someone changed it since, the database
// refuses it (PT409) and this answers 409; nothing is overwritten. The timeline is kept from the stored record (the
// page can only add to it). A stage change adds a dated line and sets / clears closedAt (DATA-MAP §8as 2-year rule).
// C3-looking values are refused with the Subcontractors page's check (src/lib/subs-core.ts); the database checks again.
type Body = { coll?: unknown; id?: unknown; v?: unknown; op?: unknown; data?: unknown; stage?: unknown; note?: unknown };
const bad = (error = "Bad request.") => NextResponse.json({ error }, { status: 400, headers: NO_STORE });
const gone = () => NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
const MANAGERS = new Set(["owner", "admin", "office"]);

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  if (!MANAGERS.has(String(c.ctx.active?.role))) return gone();   // field crew and guests: no leads (0055)
  const raw = await request.text();
  if (raw.length > 200_000) return bad("That lead is too large to save.");
  let body: Body | null = null;
  try { body = JSON.parse(raw) as Body; } catch { return bad(); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad();
  const coll = body.coll === "leads" ? LEAD_COLL : body.coll === "contacts" ? CONTACT_COLL : null;
  const op = body.op ?? "save";
  if (!coll || !["save", "stage", "note", "delete"].includes(String(op))) return bad();
  if (op === "stage" && coll !== LEAD_COLL) return bad();
  if (body.id != null && !okLeadId(body.id)) return bad();
  if (body.id == null && op !== "save") return bad();
  if (body.id != null && !(typeof body.v === "number" && Number.isInteger(body.v) && body.v >= 0)) return bad();

  const who = c.ctx.name ?? "Staff", now = new Date().toISOString(), today = denverToday();
  const write = async (id: string, data: unknown, base: number, del = false) => {
    const { data: v, error } = await c.sb.rpc("hub_write_checked", { p_company: c.cid, p_path: `${coll}/${id}`, p_op: del ? "delete" : "set", p_data: del ? null : data, p_base: base });
    if (error) { if (error.code !== "PT409") console.error("hub_write leads", error.code, error.message); return { error }; }
    return { v: Number(v) };
  };
  const answer = (id: string, r: { error?: { code?: string; message?: string }; v?: number }, data: unknown) => {
    if (r.error) {
      if (r.error.code === "22023" && /^That lead has/.test(r.error.message ?? "")) return NextResponse.json({ error: r.error.message, code: "c3" }, { status: 400, headers: NO_STORE });
      return dbError(r.error);
    }
    return NextResponse.json({ id, v: r.v, data }, { headers: NO_STORE });
  };

  // what is stored now (owner / admin / office only; the database returns nothing to anyone else)
  let cur: { data: Lead | LeadContact; v: number } | null = null;
  const id = body.id != null ? (body.id as string) : newId(coll === LEAD_COLL ? "l" : "c");
  if (body.id != null) {
    const { data: rows, error } = await c.sb.rpc("hub_read", { p_company: c.cid, p_parent: coll });
    if (error) { console.error("hub_read leads", error.code, error.message); return dbError(error); }
    const row = ((rows ?? []) as { doc_id: string; data: Lead | LeadContact | null; version: number }[]).find((r) => r.doc_id === id);
    if (!row || !row.data) return NextResponse.json({ error: "That card isn’t there any more. Refresh the page.", code: "conflict" }, { status: 409, headers: NO_STORE });
    if (Number(row.version) !== body.v) return NextResponse.json({ error: "Someone else just changed this. Refresh and try again.", code: "conflict" }, { status: 409, headers: NO_STORE });
    cur = { data: row.data, v: Number(row.version) };
  }
  const stamp = { name: who, origin: "staff" as const, now };

  if (op === "delete") return answer(id, await write(id, null, cur!.v, true), null);

  if (op === "note") {
    const n = body.note && typeof body.note === "object" && !Array.isArray(body.note) ? (body.note as { text?: unknown; date?: unknown }) : null;
    const text = typeof n?.text === "string" ? n.text.trim().slice(0, LIMITS.line) : "";
    if (!text) return bad("Write the note first.");
    const date = n?.date == null || n.date === "" ? today : okDate(n.date) ? String(n.date) : null;
    if (!date) return bad("Use a real date.");
    const line: Line = { date, kind: "note", text, by: who.slice(0, 120) };
    const next = { ...cur!.data, timeline: [...(cur!.data.timeline ?? []), line] };
    return saveClean(next);
  }
  if (op === "stage") {
    if (!isStage(body.stage)) return bad();
    const { lead, errors } = cleanLead(cur!.data, stamp, c3Reason);
    if (errors.length) return NextResponse.json({ error: `Not saved: ${errors[0]}.`, errors }, { status: 400, headers: NO_STORE });
    const next = withStage(lead, body.stage, who.slice(0, 120), today);
    return answer(id, await write(id, next, cur!.v), next);
  }

  // save: the page's fields, the stored timeline
  if (!body.data || typeof body.data !== "object" || Array.isArray(body.data) || !safeRecord(body.data)) return bad();
  return saveClean({ ...(body.data as object), timeline: cur ? cur.data.timeline ?? [] : [] });

  async function saveClean(input: object) {
    if (coll === CONTACT_COLL) {
      const { contact, errors } = cleanContact(input, stamp, c3Reason);
      if (errors.length) return NextResponse.json({ error: `Not saved: ${errors[0]}.`, errors }, { status: 400, headers: NO_STORE });
      if (!cur) contact.timeline = [{ date: today, kind: "added", text: "Added in the Hub", by: who.slice(0, 120) }];
      return answer(id, await write(id, contact, cur ? cur.v : -1), contact);
    }
    const wanted = (input as { stage?: unknown }).stage;
    const { lead, errors } = cleanLead({ ...input, stage: cur ? (cur.data as Lead).stage : "new", closedAt: cur ? (cur.data as Lead).closedAt : "" }, stamp, c3Reason);
    if (errors.length) return NextResponse.json({ error: `Not saved: ${errors[0]}.`, errors }, { status: 400, headers: NO_STORE });
    if (wanted != null && !isStage(wanted)) return bad();
    // only the server writes timeline lines: the stored ones stay (input.timeline is the stored list, plus a new note
    // on op "note"); a stage change adds its own
    let next = lead;
    if (!cur) next = { ...lead, timeline: [{ date: today, kind: "added", text: "Added in the Hub", by: who.slice(0, 120) }] };
    if (isStage(wanted)) next = withStage(next, wanted, who.slice(0, 120), today);
    return answer(id, await write(id, next, cur ? cur.v : -1), next);
  }
}
