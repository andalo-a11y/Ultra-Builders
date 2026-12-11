import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE } from "@/lib/hub-api";
import { isManager } from "@/lib/roles";
import { loadSettings } from "@/lib/estimator/data";
import { companyRules, linesOf, okLineId } from "@/lib/budget-lines";
import { BL } from "@/hub/budgetlink-core";
import { getBook } from "@/lib/estimator/book";
import { readXlsx, ReadError, READ_MESSAGES, sniff, MAX_FILE, type SheetRows } from "@/lib/estimator/xlsx-read";
import { decodeText, readCsv } from "@/lib/estimator/csv-read";
import {
  buildImport, flaggedLines, FIELDS, guessMapping, headerSignature, indexBook, isOwnWorkbook, parseOwnWorkbook, quoteFacts, type BookIndex, type Mapping,
} from "@/lib/estimator/takeoff-import";

export const dynamic = "force-dynamic";
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const FILE = /^[0-9a-f]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const okRef = (v: unknown): v is string => typeof v === "string" && REF.test(v) && v !== "." && v !== "..";
const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
const bad = (error = "Bad request.") => NextResponse.json({ error }, { status: 400, headers: NO_STORE });
// {off: true} while the database doesn't have 0051 yet (the page then hides "Upload a completed takeoff")
const off = (e: { code?: string }) => e.code === "PGRST202" || e.code === "42883" || e.code === "42P01" || e.code === "PGRST205";

// "Upload a completed takeoff" (0051; owner OK 2026-12-10; DATA-MAP §8al). Owner / admin / office only (the database
// checks private.is_manager again in every function). The browser uploads the file through /api/hub/upload as a money
// file; everything after that reads the STORED file as the signed-in person — rows the browser sends are never used.
//   GET                                  → {maps} saved column mappings (or {off: true})
//   POST {action:"read", file}           → what the file is: format, sheets, column guess, first 20 rows, a remembered
//                                          mapping for this header, quote facts; our own workbook → {own: summary}
//   POST {action:"import", project, file, name, sheet?, mapping?, kind: "auto" | "reference", saveMap?}
//                                        → {takeoff, summary, flagged, record}: a NEW estimate (PM review) from the file
//   POST {action:"map_delete", id}       → {ok}
//   POST {action:"extract", project, file, name} → {job, record, queued}: a PDF or a picture read by the scheduled
//                                          takeoff session (0051 section 4; GET says {extract: true} once it exists)
async function load(c: { sb: Awaited<ReturnType<typeof import("@/lib/supabase/server").supabaseServer>>; cid: string }, file: string) {
  const { data: meta } = await c.sb.from("hub_files").select("id, name, content_type, size_bytes, stored").eq("company_id", c.cid).eq("id", file).maybeSingle();
  if (!meta || !meta.stored) return { error: "That file isn't uploaded yet." };
  if (Number(meta.size_bytes) > MAX_FILE) return { error: READ_MESSAGES.too_big };
  const { data, error } = await c.sb.storage.from("hub-files").download(`${c.cid}/${file}`);
  if (error || !data) return { error: "That file couldn't be opened." };
  const bytes = new Uint8Array(await data.arrayBuffer());
  return { bytes, name: String(meta.name ?? "file"), type: String(meta.content_type ?? "") };
}
type Kind = "xlsx" | "csv" | "pdf" | "image";
async function sheetsOf(bytes: Uint8Array, name: string): Promise<{ kind: Kind; sheets: SheetRows[] }> {
  const s = sniff(bytes);
  if (s === "pdf") return { kind: "pdf", sheets: [] };
  if (s === "jpeg" || s === "png") return { kind: "image", sheets: [] };
  if (s === "xls") throw new ReadError("xls", READ_MESSAGES.xls);
  if (s === "xlsx") return { kind: "xlsx", sheets: (await readXlsx(bytes)).sheets };
  if (s === "text" || /\.(csv|txt|tsv)$/i.test(name)) return { kind: "csv", sheets: [readCsv(decodeText(bytes), name.replace(/\.[a-z0-9]+$/i, "").slice(0, 31) || "CSV")] };
  throw new ReadError("not_xlsx", READ_MESSAGES.not_xlsx);
}
function cleanMapping(m: unknown, fallback: Mapping): Mapping {
  const o = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
  const cols: Mapping["cols"] = {};
  const src = (o.cols && typeof o.cols === "object" ? o.cols : {}) as Record<string, unknown>;
  for (const f of FIELDS) { const v = Number(src[f]); if (Number.isInteger(v) && v >= 1 && v <= 200) cols[f] = v; }
  const hr = Number(o.header_row);
  return {
    header_row: Number.isInteger(hr) && hr >= 1 && hr <= 20000 ? hr : fallback.header_row,
    cols: Object.keys(cols).length ? cols : fallback.cols,
    default_div: typeof o.default_div === "string" && /^[0-9]{2}$/.test(o.default_div) ? o.default_div : fallback.default_div,
    basis: (["material", "sub", "labor", "equipment", "allowance"] as const).find((b) => b === o.basis) ?? fallback.basis,
    vendor: str(o.vendor, 120) ?? fallback.vendor, label: str(o.label, 120) ?? fallback.label,
  };
}
const preview = (s: SheetRows, n = 20, from = 1) => s.rows.filter((r) => r.r >= from).slice(0, n).map((r) => ({ r: r.r, cells: r.cells.slice(0, 30).map((v) => (typeof v === "string" ? v.slice(0, 120) : v)) }));

// The proposal's "Budget line" (budget link, owner 2026-12-11): the line picked in the upload card, or "~auto" = suggested
// from the file's own lines (every priced line maps to the same budget line through the approved trade map: that line,
// marked lineAuto so the page shows it was suggested; otherwise "Not on a line yet"). Never a guess.
async function lineFor(c: { sb: Awaited<ReturnType<typeof import("@/lib/supabase/server").supabaseServer>>; cid: string }, ref: string, want: unknown, lines: unknown) {
  if (want !== "~auto") return { category: okLineId(want) ?? "" };
  const { data } = await c.sb.rpc("hub_read", { p_company: c.cid, p_parent: "projects" });
  const proj = ((data ?? []) as { doc_id: string; data: Record<string, unknown> }[]).find((r) => r.doc_id === ref);
  const cat = BL.suggest(Array.isArray(lines) ? lines : [], linesOf(proj?.data), await companyRules(c.sb, c.cid)) as string;
  return cat ? { category: cat, lineAuto: true } : { category: "" };
}

export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  if (!isManager(c.ctx.active?.role)) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers: NO_STORE });
  const { data, error } = await c.sb.from("takeoff_import_maps").select("id, signature, label, mapping, used_at").eq("company_id", c.cid).order("updated_at", { ascending: false }).limit(200);
  if (error) return off(error) ? NextResponse.json({ off: true }, { headers: NO_STORE }) : dbError(error);
  // Phase B ("Read it with AI"): on once takeoff_jobs has its kind column (0051 section 4) and the AI takeoff queue exists
  const { error: kindErr } = await c.sb.from("takeoff_jobs").select("kind").limit(0);
  return NextResponse.json({ maps: data ?? [], extract: !kindErr }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  if (!isManager(c.ctx.active?.role)) return NextResponse.json({ error: "Only owner, admin or office can import a takeoff." }, { status: 403, headers: NO_STORE });
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return bad();

  if (b.action === "map_delete") {
    if (typeof b.id !== "string" || !UUID.test(b.id)) return bad();
    const { error } = await c.sb.rpc("takeoff_import_map_delete", { p_id: b.id });
    if (error) return off(error) ? NextResponse.json({ off: true }, { status: 400, headers: NO_STORE }) : dbError(error);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  }
  if (typeof b.file !== "string" || !FILE.test(b.file)) return bad();
  const f = await load(c, b.file);
  if ("error" in f) return bad(f.error);
  let kind: Kind, sheets: SheetRows[];
  try { ({ kind, sheets } = await sheetsOf(f.bytes, f.name)); }
  catch (e) { return e instanceof ReadError ? NextResponse.json({ error: e.message, code: e.code }, { status: 400, headers: NO_STORE }) : bad("That file couldn't be read."); }
  const own = kind === "xlsx" && isOwnWorkbook(sheets);

  if (b.action === "read") {
    if (kind === "pdf" || kind === "image") return NextResponse.json({ kind, name: f.name }, { headers: NO_STORE });
    if (own) {
      const w = parseOwnWorkbook(sheets, { fileId: b.file, fileName: f.name });
      return NextResponse.json({ kind, own: true, name: f.name, lines: w.lines.length, notes: w.notes.length, priced: w.lines.filter((l) => l.rate_cents != null).length, truncated: w.truncated }, { headers: NO_STORE });
    }
    const usable = sheets.filter((s) => s.rows.length).slice(0, 50);
    const want = str(b.sheet, 120);
    const sheet = usable.find((s) => s.name === want) ?? usable.find((s) => !guessMapping(s, f.name).refuse) ?? usable[0];
    if (!sheet) return bad("That file has no rows.");
    const g = guessMapping(sheet, f.name);
    const signature = g.header ? headerSignature(g.header.names) : null;
    type Saved = { id: string; mapping: unknown; label: string };
    let remembered: Saved | null = null;
    if (signature) {
      const { data } = await c.sb.from("takeoff_import_maps").select("id, mapping, label").eq("company_id", c.cid).eq("signature", signature).order("used_at", { ascending: false, nullsFirst: false }).limit(1);
      remembered = (data?.[0] as Saved | undefined) ?? null;
    }
    return NextResponse.json({
      kind, own: false, name: f.name, sheets: usable.map((s) => ({ name: s.name, rows: s.rows.length })), sheet: sheet.name,
      mapping: remembered ? cleanMapping(remembered.mapping, g.mapping) : g.mapping, remembered: remembered ? { id: remembered.id, label: remembered.label } : null,
      signature, refuse: g.refuse, header: g.header?.names.slice(0, 30) ?? [], rows: preview(sheet, 20, (g.header?.row ?? 1)),
      facts: quoteFacts(sheet, g.mapping.header_row), fields: FIELDS,
    }, { headers: NO_STORE });
  }

  if (b.action === "extract") {
    // a PDF or a picture read by the scheduled takeoff session (0051 section 4): the file goes on a new Estimates &
    // Proposals record, then takeoff_extract_start queues the job (same queue and spend guard as the AI takeoff)
    if (!okRef(b.project)) return bad();
    if (kind !== "pdf" && kind !== "image") return bad("Only a PDF or a picture is read with AI; a spreadsheet is imported directly.");
    const name = str(b.name, 160) ?? f.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 160);
    const id = "est_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), now = new Date().toISOString(), today = now.slice(0, 10);
    const path = `projects/${b.project}/estimates/${id}`;
    const w = await c.sb.rpc("hub_write", { p_company: c.cid, p_path: path, p_op: "set", p_data: {
      vendor: f.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 120), type: "Quote", number: "", date: today, expires: "", amount: 0, status: "open", description: name,
      notes: "Uploaded on Estimate / Takeoff (read with AI)", attachments: [{ id: b.file, name: f.name, kind: "estimate", contentType: f.type, added: now }],
      // the "Budget line" picked in the upload card (budget link, owner 2026-12-11); an AI read has no lines yet to suggest from
      category: okLineId(b.category) ?? "", createdAt: now, updatedAt: now } });
    if (w.error) return dbError(w.error);
    const { data, error } = await c.sb.rpc("takeoff_extract_start", { p_company: c.cid, p_ref: b.project, p_doc: id, p_file: b.file, p_name: name });
    if (error) {
      await c.sb.rpc("hub_write", { p_company: c.cid, p_path: path, p_op: "delete", p_data: null });
      if (off(error)) return NextResponse.json({ off: true }, { status: 400, headers: NO_STORE });
      const code = error.code === "23505" ? "busy" : error.code === "54000" ? "limit" : error.code === "22023" ? "bad" : null;
      if (code) return NextResponse.json({ error: error.message, code }, { status: 400, headers: NO_STORE });
      return dbError(error);
    }
    return NextResponse.json({ job: data, record: `estimates/${id}`, queued: true }, { headers: NO_STORE });
  }
  if (b.action !== "import" || !okRef(b.project)) return bad();
  const name = str(b.name, 160) ?? f.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 160);
  const today = new Date().toISOString().slice(0, 10);
  const reference = b.kind === "reference";
  if ((kind === "pdf" || kind === "image") && !reference) return bad("A PDF or a picture is kept as a reference, or read by the AI takeoff (Read it with AI).");
  let payload: Record<string, unknown>, priced = 0, flagged: { id: string; flags: string[] }[] = [], amount = 0, mappingId: string | null = null, quote: { no: string | null; date: string | null; expires: string | null } = { no: null, date: null, expires: null };
  if (reference) {
    payload = { format: kind, reference: true, lines: [], notes: [{ kind: "pm_note", pkg: "ALL", body: `Kept as a reference: ${f.name}. No lines were read from it.`.slice(0, 2000) }], facts: {} };
  } else if (own) {
    const w = parseOwnWorkbook(sheets, { fileId: b.file, fileName: f.name });
    if (!w.lines.length) return bad("That workbook has no estimate lines.");
    priced = w.lines.filter((l) => l.rate_cents != null).length;
    amount = w.lines.filter((l) => !l.removed_reason).reduce((s, l) => s + Math.round((l.qty ?? 0) * (l.rate_cents ?? 0)), 0) / 100;
    payload = { format: "workbook", lines: w.lines, notes: w.notes, markups: w.markups, facts: { import: { rows: w.lines.length, c3_dropped: w.c3_dropped, truncated: w.truncated } } };
  } else {
    const sheet = sheets.find((s) => s.name === str(b.sheet, 120)) ?? sheets.find((s) => s.rows.length);
    if (!sheet) return bad("That file has no rows.");
    const g = guessMapping(sheet, f.name);
    const mapping = cleanMapping(b.mapping, g.mapping);
    if (!mapping.cols.description && !mapping.cols.code) return bad(g.refuse ?? "Pick the description column.");
    if (g.refuse && !b.mapping) return bad(g.refuse);
    let book: BookIndex | null = null;
    try {
      const bk = await getBook(c.sb, c.cid, await loadSettings(c.sb, c.cid, c.ctx.active!.name), today, true);
      book = indexBook(bk.rates.filter((r) => !r.rv).map((r) => ({ id: r.id, i: r.i, u: r.u, n: r.n, md: r.md, la: r.la })));
    } catch { book = null; }   // the cost book is a suggestion only: the import works without it
    const res = buildImport(sheet, mapping, { fileId: b.file, fileName: f.name, sheet: sheet.name, today, book });
    if (!res.lines.length) return bad(res.notes.length ? "Only exclusions were found; nothing to price." : "No estimate lines were found with this mapping.");
    priced = res.facts.priced; flagged = flaggedLines(res.lines);
    amount = res.lines.reduce((s, l) => s + Math.round((l.qty ?? 0) * (l.rate_cents ?? 0)), 0) / 100;
    quote = { no: res.facts.quote_no, date: res.facts.quote_date, expires: res.facts.expires };
    if (b.saveMap === true && g.header) {
      const { data } = await c.sb.rpc("takeoff_import_map_save", { p_company: c.cid, p_signature: headerSignature(g.header.names), p_label: mapping.label ?? "", p_mapping: { ...mapping, sheet: sheet.name } });
      if (typeof data === "string") mappingId = data;
    }
    payload = { format: kind === "csv" ? "csv" : res.facts.format, lines: res.lines, notes: res.notes, observations: res.observations, mapping_id: mappingId,
      facts: { import: { sheet: sheet.name, rows: res.facts.rows, imported: res.facts.imported, skipped: res.skipped.slice(0, 200), flagged: res.facts.flagged,
        needs_input: res.facts.needs_input, quote_no: res.facts.quote_no, quote_date: res.facts.quote_date, expires: res.facts.expires, expired: res.facts.expired,
        vendor: mapping.vendor, c3_dropped: res.facts.c3_dropped } } };
  }
  // the record the file lives on: priced (or a reference) → Estimates & Proposals (money); quantities only → Plans & Documents
  const toDocs = !reference && priced === 0;
  const id = (toDocs ? "imp_" : "est_") + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const record = `${toDocs ? "documents" : "estimates"}/${id}`;
  const now = new Date().toISOString();
  const att = [{ id: b.file, name: f.name, kind: toDocs ? "file" : "estimate", contentType: f.type, added: now }];
  const data = toDocs
    ? { title: name, type: "other", date: today, status: "current", notes: "Quantity takeoff uploaded on Estimate / Takeoff", attachments: att }
    : { vendor: str((payload.facts as { import?: { vendor?: string } }).import?.vendor, 120) ?? f.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 120), type: reference ? "Quote" : "Estimate",
        number: quote.no ?? "", date: quote.date ?? today, expires: quote.expires ?? "", amount: Math.round(amount * 100) / 100, status: "open",
        description: name, notes: "Uploaded on Estimate / Takeoff", attachments: att, createdAt: now, updatedAt: now, ...(await lineFor(c, b.project, b.category, payload.lines)) };
  const w = await c.sb.rpc("hub_write", { p_company: c.cid, p_path: `projects/${b.project}/${record}`, p_op: "set", p_data: data });
  if (w.error) return dbError(w.error);
  const { data: out, error } = await c.sb.rpc("takeoff_import", { p_company: c.cid, p_ref: b.project, p_record: record, p_file: b.file, p_name: name, p: payload });
  if (error) {
    await c.sb.rpc("hub_write", { p_company: c.cid, p_path: `projects/${b.project}/${record}`, p_op: "delete", p_data: null });
    if (off(error)) return NextResponse.json({ off: true }, { status: 400, headers: NO_STORE });
    if (error.code === "22023" || error.code === "23514") return NextResponse.json({ error: error.message, code: "bad" }, { status: 400, headers: NO_STORE });
    return dbError(error);
  }
  const o = out as { takeoff: string; summary: Record<string, unknown> };
  return NextResponse.json({ takeoff: o.takeoff, summary: o.summary, flagged: flagged.slice(0, 200), record, quote, expired: !!quote.expires && quote.expires < today }, { headers: NO_STORE });
}
