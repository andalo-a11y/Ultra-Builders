import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE } from "@/lib/hub-api";
import { getLang } from "@/lib/i18n/server";
import { t } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";
import { loadSettings } from "@/lib/estimator/data";
import {
  BASES, CONFIDENCES, LINE_ID, NOTE_KINDS, SOURCES, STATUSES, classifySource, divOf, nextLineId, noFormula, packageOfDiv, sourceString, totals,
  type Line,
} from "@/lib/estimator/model";

export const dynamic = "force-dynamic";

// The estimator's reads and writes (pages: src/hub/estimator.ts). Every call runs as the signed-in person: the database's
// row-level security lets money people read and write estimates, and only office/admin change the cost book
// (cost_* functions check private.is_manager). This route only shapes input; it never widens access.
const bad = (msg = "Bad request.") => NextResponse.json({ error: msg }, { status: 400, headers: NO_STORE });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PROJ = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const CSI = /^[0-9]{2} [0-9]{2} [0-9]{2}$/;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown) => { if (v === "" || v == null) return null; const n = Number(v); return Number.isFinite(n) ? n : NaN; };

// GET ?project=<ref>: that project's estimates with totals (the Hub's Estimate tab).
export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const project = request.nextUrl.searchParams.get("project") ?? "";
  if (!PROJ.test(project)) return bad();
  const lang = await getLang();
  const { data: tks, error } = await c.sb.from("takeoffs").select("id, name, status, tax_rate, contingency_pct, fee_pct, livable_sf, gross_sf, updated_at")
    .eq("company_id", c.cid).eq("project_ref", project).order("updated_at", { ascending: false }).limit(100);
  if (error) return dbError(error);
  const ids = (tks ?? []).map((x) => x.id as string);
  const lines: (Pick<Line, "qty" | "rate_cents" | "basis" | "removed_reason"> & { takeoff_id: string })[] = [];
  for (let from = 0; ids.length && from < 200000; from += 1000) {
    const { data, error: e2 } = await c.sb.from("takeoff_lines").select("takeoff_id, line_id, csi, qty, rate_cents, basis, removed_reason").in("takeoff_id", ids).order("id").range(from, from + 999);
    if (e2) return dbError(e2);
    lines.push(...((data ?? []) as typeof lines));
    if (!data || data.length < 1000) break;
  }
  const estimates = (tks ?? []).map((x) => {
    const ls = lines.filter((l) => l.takeoff_id === x.id).map((l) => ({ ...l, qty: l.qty == null ? null : Number(l.qty), rate_cents: l.rate_cents == null ? null : Number(l.rate_cents) })) as unknown as Line[];
    const tt = totals({ tax_rate: Number(x.tax_rate), contingency_pct: Number(x.contingency_pct), fee_pct: Number(x.fee_pct), livable_sf: null, gross_sf: null }, ls);
    return { id: x.id, name: x.name, status: x.status, status_label: t(lang, `est.st.${x.status}` as Key), lines: tt.lines, total_cents: tt.total, updated_at: x.updated_at };
  });
  return NextResponse.json({ estimates }, { headers: NO_STORE });
}

type Body = Record<string, unknown> & { action?: string };

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const b = (await request.json().catch(() => null)) as Body | null;
  if (!b || typeof b !== "object" || Array.isArray(b) || typeof b.action !== "string") return bad();
  const { sb, cid } = c;
  const id = typeof b.id === "string" && UUID.test(b.id) ? b.id : null;
  const done = (extra: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...extra }, { headers: NO_STORE });

  switch (b.action) {
    case "takeoff_create": {
      const project = typeof b.project === "string" && PROJ.test(b.project) ? b.project : null, name = str(b.name, 160);
      if (!project || !name) return bad();
      const s = await loadSettings(sb, cid, c.ctx.active!.name);
      const { data, error } = await sb.from("takeoffs").insert({ company_id: cid, project_ref: project, name, plan_set_label: str(b.plan_set_label, 160),
        fee_pct: s.fee_pct, contingency_pct: s.contingency_pct, escalation_pct: s.escalation_pct, status: "intake" }).select("id").single();
      if (error) return dbError(error);
      return done({ id: data.id });
    }
    case "takeoff_update": {
      if (!id) return bad();
      const u: Record<string, unknown> = {};
      if (typeof b.status === "string") { if (!STATUSES.includes(b.status as never)) return bad(); u.status = b.status; }
      const tax = num(b.tax_pct), cont = num(b.contingency_pct), fee = num(b.fee_pct), liv = num(b.livable_sf), gro = num(b.gross_sf);
      for (const v of [tax, cont, fee, liv, gro]) if (Number.isNaN(v)) return bad();
      if (b.tax_pct !== undefined) u.tax_rate = tax == null ? 0 : Math.round(tax * 100) / 10000;
      if (b.contingency_pct !== undefined && cont != null) u.contingency_pct = cont;
      if (b.fee_pct !== undefined && fee != null) u.fee_pct = fee;
      if (b.livable_sf !== undefined) u.livable_sf = liv;
      if (b.gross_sf !== undefined) u.gross_sf = gro;
      if (typeof b.name === "string") { const n = str(b.name, 160); if (!n) return bad(); u.name = n; }
      if (b.plan_set_label !== undefined) u.plan_set_label = str(b.plan_set_label, 160);
      if (!Object.keys(u).length) return bad();
      const { data, error } = await sb.from("takeoffs").update(u).eq("company_id", cid).eq("id", id).select("id");
      if (error) return dbError(error);
      if (!data?.length) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
      return done();
    }
    case "takeoff_delete": {
      if (!id) return bad();
      const { error } = await sb.from("takeoffs").delete().eq("company_id", cid).eq("id", id);
      return error ? dbError(error) : done();
    }
    case "line_save": {
      const tid = typeof b.takeoff_id === "string" && UUID.test(b.takeoff_id) ? b.takeoff_id : null;
      const csi = typeof b.csi === "string" ? b.csi.trim() : "", desc = str(b.description, 600);
      if (!tid || !CSI.test(csi) || !desc) return bad();
      const qty = num(b.qty), rate = num(b.rate);
      if (Number.isNaN(qty) || Number.isNaN(rate) || (qty != null && qty < 0) || (rate != null && rate < 0)) return bad();
      const basis = BASES.includes(b.basis as never) ? (b.basis as Line["basis"]) : "allowance";
      const source_note = str(b.source_note, 600);
      const cost_source = SOURCES.includes(b.cost_source as never) ? (b.cost_source as Line["cost_source"]) : classifySource(source_note, basis);
      const row = {
        csi, category: str(b.category, 80), description: desc, qty, unit: str(b.unit, 12)?.toUpperCase() ?? null,
        rate_cents: rate == null ? null : Math.round(rate * 100), basis, cost_source,
        confidence: CONFIDENCES.includes(b.confidence as never) ? b.confidence : "low",
        plan_ref: str(b.plan_ref, 200), takeoff_math: noFormula(str(b.takeoff_math, 2000)) || null, source_note, note: str(b.note, 1000),
      };
      if (id) {
        const { data, error } = await sb.from("takeoff_lines").update(row).eq("company_id", cid).eq("takeoff_id", tid).eq("id", id).select("id");
        if (error) return dbError(error);
        if (!data?.length) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
        return done({ id });
      }
      // a new line: the next Line ID in the package its CSI division belongs to (§5/§6)
      const { data: ex, error: e1 } = await sb.from("takeoff_lines").select("line_id, sort").eq("company_id", cid).eq("takeoff_id", tid).limit(5000);
      if (e1) return dbError(e1);
      const line_id = nextLineId(packageOfDiv(divOf(csi)), (ex ?? []).map((x) => x.line_id as string));
      if (!LINE_ID.test(line_id)) return bad("Too many lines in this package.");
      const sort = Math.min(1000000, Math.max(0, ...(ex ?? []).map((x) => Number(x.sort) || 0)) + 10);
      const { data, error } = await sb.from("takeoff_lines").insert({ ...row, company_id: cid, takeoff_id: tid, line_id, sort }).select("id").single();
      if (error) return dbError(error);
      return done({ id: data.id, line_id });
    }
    case "line_delete": {
      if (!id) return bad();
      const { error } = await sb.from("takeoff_lines").delete().eq("company_id", cid).eq("id", id);
      return error ? dbError(error) : done();
    }
    case "line_remove":
    case "line_restore": {
      if (!id) return bad();
      const reason = b.action === "line_remove" ? str(b.reason, 500) : null;
      if (b.action === "line_remove" && !reason) return bad();
      const { data, error } = await sb.from("takeoff_lines").update({ removed_reason: reason }).eq("company_id", cid).eq("id", id).select("id");
      if (error) return dbError(error);
      return data?.length ? done() : NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
    }
    case "note_save": {
      const tid = typeof b.takeoff_id === "string" && UUID.test(b.takeoff_id) ? b.takeoff_id : null, body = str(b.body, 2000);
      if (!tid || !body || !NOTE_KINDS.includes(b.kind as never)) return bad();
      const pkg = typeof b.pkg === "string" && /^(P[0-9]{2}|PM|ALL)$/.test(b.pkg) ? b.pkg : null;
      const { error } = await sb.from("takeoff_notes").insert({ company_id: cid, takeoff_id: tid, kind: b.kind, pkg, body, sort: 100000 });
      return error ? dbError(error) : done();
    }
    case "note_delete": {
      if (!id) return bad();
      const { error } = await sb.from("takeoff_notes").delete().eq("company_id", cid).eq("id", id);
      return error ? dbError(error) : done();
    }
    case "costbook_search": {
      const q = str(b.q, 80);
      if (!q) return bad();
      const words = q.toLowerCase().replace(/[%_,()]/g, " ").split(/\s+/).filter(Boolean).slice(0, 5);
      let query = sb.from("cost_item_rates").select("item_id, name, unit, div, n, median, latest, last_on").eq("company_id", cid).eq("retired", false);
      for (const w of words) query = query.ilike("name", `%${w}%`);
      const { data, error } = await query.order("n", { ascending: false }).limit(20);
      if (error) return dbError(error);
      const ids = (data ?? []).map((r) => r.item_id as string);
      const { data: obs } = ids.length
        ? await sb.from("cost_observations").select("item_id, vendor, project_label, observed_on, source_kind, unit_cost").eq("company_id", cid).eq("status", "accepted").in("item_id", ids).order("observed_on", { ascending: false }).limit(400)
        : { data: [] as never[] };
      const items = (data ?? []).map((r) => {
        const o = (obs ?? []).find((x) => x.item_id === r.item_id);
        const legacy = o?.source_kind === "legacy";
        const source = o ? (legacy ? `LEGACY REV 2 | ${o.vendor ?? "—"} | ${r.name} | $${Number(r.median).toFixed(2)}/${r.unit}`
          : sourceString({ vendor: o.vendor, project: o.project_label, item: r.name as string, unitCost: Number(r.median), unit: r.unit as string, on: String(o.observed_on) })) : "";
        return { item_id: r.item_id, name: r.name, unit: r.unit, n: r.n, median: Number(r.median), source, cost_source: legacy ? "DB LEGACY" : "DB INVOICE" };
      });
      return done({ items });
    }
    case "obs_decide": {
      if (!id) return bad();
      const item = typeof b.item === "string" && UUID.test(b.item) ? b.item : null;
      const { error } = await sb.rpc("cost_observation_decide", { p_id: id, p_accept: b.accept === true, p_item: item, p_unit: str(b.unit, 12), p_note: str(b.note, 500) });
      return error ? dbError(error) : done();
    }
    case "price_add": {
      const item = typeof b.item === "string" && UUID.test(b.item) ? b.item : null, cost = num(b.unit_cost), qty = num(b.qty);
      const on = typeof b.on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.on) ? b.on : null;
      if (!item || cost == null || Number.isNaN(cost) || cost < 0 || Number.isNaN(qty) || !on) return bad();
      const { error } = await sb.rpc("cost_price_add", { p_company: cid, p_item: item, p_on: on, p_vendor: str(b.vendor, 200), p_unit_cost: cost, p_qty: qty, p_note: str(b.note, 500), p_own_crew: /^(eas\b|ultra builders)/i.test(String(b.vendor ?? "").trim()) });
      return error ? dbError(error) : done();
    }
    case "item_save": {
      const name = str(b.name, 300), unit = str(b.unit, 12)?.toUpperCase();
      const div = typeof b.div === "string" && /^[0-9]{2}$/.test(b.div) ? b.div : null;
      if (!name || !unit) return bad();
      const { data, error } = await sb.rpc("cost_item_save", { p_company: cid, p_id: id, p_name: name, p_unit: unit, p_div: div, p_csi: null, p_category: str(b.category, 80), p_notes: str(b.notes, 1000), p_retired: b.retired === true });
      return error ? dbError(error) : done({ id: data });
    }
    case "settings_save": {
      const p: Record<string, unknown> = {};
      for (const k of ["fee_pct", "contingency_pct", "escalation_pct"]) { const v = num(b[k]); if (Number.isNaN(v)) return bad(); if (v != null) p[k] = v; }
      if (b.benchmark_names === "anonymous" || b.benchmark_names === "address") p.benchmark_names = b.benchmark_names;
      const { error } = await sb.rpc("estimator_settings_save", { p_company: cid, p });
      return error ? dbError(error) : done();
    }
  }
  return bad();
}

