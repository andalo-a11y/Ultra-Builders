// Daily health check of the LIVE Project Hub (read-only). Owner 2026-12-08: "things like this and anything
// else that just makes the app not function correctly or requires more work for the user can't happen."
// Catches the kinds of problems people would otherwise find themselves:
//   files    every file/photo a record points to is really in website storage (broken photos, dead "Open" links)
//   attach   documents / change orders / estimates / draws whose only copy is a Gmail link (RULES §8)
//   notes    notes and Needs Your Call text that are walls of text (over 8 lines / 700 chars, raw links pasted inline)
//   links    links that can't be opened by staff: javascript:, http:, or Gmail-only links on field-visible records
//   shape    records missing the fields the screens need (title on documents, vendor/amount on invoices, date on
//            events, number on draws) — they show as blank rows
//   dupes    the same file attached twice to one record
//   reraised open Needs Your Call items with the same topic (dismissKey) as a closed one: a run raised again a
//            question someone already answered, ignored or fixed (RUNBOOK §5.2) — new in 36 h = a problem
//   supplierOpen open Needs Your Call items about a supplier (RULES §10): suppliers never get their own item
//   projectText  a project `address` that is more than the street (over 120 chars, " · ", owner, $, email) or a
//            finaled/closed permit still in Project facts (RULES §2, migration 0047)
//
//   node scripts/hub-health.mjs <workdir>    → <workdir>/health.json + a summary; exit 0 = healthy, 3 = problems
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY; sync key header via the network proxy (or HUB_SYNC_TOKEN).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileRefs } from "./hub-twoway.mjs";
import { NL } from "../src/lib/needs-rules.ts";
import { projectTextIssues } from "./hub-notes.mjs";

const W = process.argv[2];
if (!W) { console.error("usage: node scripts/hub-health.mjs <workdir>"); process.exit(1); }
mkdirSync(W, { recursive: true });
const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const TOKEN = process.env.HUB_SYNC_TOKEN || "proxy-injected";
const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": TOKEN };
async function rpc(name, body) {
  for (let i = 1; ; i++) {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text();
    if (r.ok) return t ? JSON.parse(t) : null;
    if (i >= 3 || r.status < 500) throw new Error(`${name} ${r.status}: ${t.slice(0, 200)}`);
    await new Promise((res) => setTimeout(res, 1000 * i));
  }
}
const who = await rpc("hub_sync_whoami", {});
if (!who) { console.error("sync key not accepted"); process.exit(1); }
const state = (await rpc("hub_sync_get", { p_paths: ["ops/hubsync"] }))[0];
// No sync state = no list of records: say so (exit 2) instead of reporting "0 records, healthy".
if (!state || state.version === -1 || !state.data) { console.error("health: no two-way sync state (ops/hubsync) yet, so no list of records to check; nothing checked"); process.exit(2); }
// The sync's list holds the records as of its last run; records people added or changed since then are added from the
// change log (found by the rehearsal 2026-12-08: a Gmail-only document made after the last sync run was never reported).
const since = new Set();
for (let seq = Number(state.data.seq) || 0; ;) {
  const rows = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 });
  if (!rows.length) break;
  for (const c of rows) if (c.op !== "delete" && c.path !== "ops/hubsync") since.add(c.path);
  seq = rows[rows.length - 1].seq;
}
const paths = [...new Set(Object.keys(state.data.h || {}).concat([...since]))];
const recs = new Map();
for (let i = 0; i < paths.length; i += 400) for (const r of await rpc("hub_sync_get", { p_paths: paths.slice(i, i + 400) })) if (r.version !== -1) recs.set(r.path, r.data);

const out = { at: new Date().toISOString(), records: recs.size, files: [], attach: [], notes: [], links: [], shape: [], dupes: [], mailOnly: [], newAttach: [], newNotes: [], inspProof: [], newInspProof: [], reraised: [], newReraised: [], supplierOpen: [], projectText: [], newProjectText: [] };
// "new" = written by a person or a run in the last 36 h: these break the standing rules and must be fixed now
const SINCE = new Date(Date.now() - 36 * 3600e3).toISOString();
const isNew = (d) => [d.autoAt, d.createdAt, d.updatedAt].some((t) => typeof t === "string" && t > SINCE);
const GMAIL = /https:\/\/mail\.google\.com\//;
const urlsIn = (s) => String(s || "").match(/https?:\/\/[^\s)|]+|javascript:[^\s"']+/gi) || [];
const realFiles = (d) => (Array.isArray(d.attachments) ? d.attachments : []).filter((a) => a && (/^\/_blob\/[0-9a-f]{32}$/.test(a.url || "") || /^[0-9a-f]{32}$/.test(a.id || "")));

// files: ask storage itself
const refs = new Map(), where = new Map();
for (const [p, d] of recs) for (const [id, f] of fileRefs(d)) { refs.set(id, f); if (!where.has(id)) where.set(id, p); }
const ids = [...refs.keys()];
for (let i = 0; i < ids.length; i += 10) {
  await Promise.all(ids.slice(i, i + 10).map(async (id) => {
    const r = await fetch(`${URL_}/storage/v1/object/info/hub-files/${who}/${id}`, { headers: { apikey: KEY, "x-hub-sync-token": TOKEN } });
    if (!r.ok) out.files.push({ path: where.get(id), id, name: refs.get(id).name });
  }));
}

// Project text: long text written in the last 36 h is a problem (the database refuses a new address over 120
// characters); the older backlog is listed until the one-time cleanup (hub-notes.mjs project) has run.
for (const [p, d] of recs) {
  if (!/^projects\/[^/]+$/.test(p) || !d) continue;
  const why = projectTextIssues(d).join("; ");
  if (why) { out.projectText.push({ path: p, why }); if (isNew(d)) out.newProjectText.push({ path: p, why }); }
}
for (const [p, d] of recs) {
  const parts = p.split("/"), col = parts[0] === "projects" && parts.length === 4 ? parts[2] : parts[0] === "review" ? "review" : null;
  if (!col || !d) continue;
  // attach: a record about a document whose only copy is a Gmail link
  // A "File: …" line in the notes says where the file really lives (SmartGov, inside a draw package, no file
  // exists — e.g. a county status notice); those are checked by a person, not flagged again.
  const fileNoted = /^File: /m.test(String(d.notes || ""));
  if (["documents", "changeOrders", "estimates", "draws"].includes(col) && !realFiles(d).length && !fileNoted && GMAIL.test(JSON.stringify(d))) {
    out.attach.push({ path: p, label: d.title || d.vendor || d.number || d.description || "" });
    if (isNew(d)) out.newAttach.push({ path: p, label: d.title || d.vendor || d.number || "" });
  }
  // inspections (0046, docs/plans/inspections.md): a result step needs its proof: a file on the step (also in the
  // record's attachments) or a "File: …" line saying where it lives; a step's file id must be one of the attachments
  if (col === "events" && d.type === "inspection" && Array.isArray(d.steps)) {
    const att = new Set(realFiles(d).map((a) => a.id || String(a.url || "").slice(7)));
    const why = [];
    if (d.steps.some((st) => st && st.kind === "result" && !(Array.isArray(st.fileIds) && st.fileIds.length)) && !d.steps.some((st) => st && st.kind === "result" && Array.isArray(st.fileIds) && st.fileIds.length) && !fileNoted) why.push("result with no file and no File: line");
    if (d.steps.some((st) => st && Array.isArray(st.fileIds) && st.fileIds.some((id) => !att.has(id)))) why.push("a step names a file that isn't in attachments");
    if (why.length) { out.inspProof.push({ path: p, label: d.title || "", why: why.join("; ") }); if (isNew(d)) out.newInspProof.push({ path: p, label: d.title || "", why: why.join("; ") }); }
  }
  // notes / review detail readability
  const field = col === "review" ? "detail" : "notes", t = d[field];
  if (typeof t === "string" && t.trim() && !(col === "review" && d.status && d.status !== "open")) {
    const lines = t.split("\n").filter((l) => l.trim()).length, inline = urlsIn(t).length && !/^Source: /m.test(t);
    if (t.length > 700 || lines > 8 || inline) { out.notes.push({ path: p, chars: t.length, lines, inlineLinks: !!inline }); if (isNew(d)) out.newNotes.push({ path: p, chars: t.length }); }
  }
  // new open review items must be written structured (RULES §5, owner 2026-12-09): title ≤ 70, question, one-line
  // summary, facts[] (each one line), assumptions[] / opinion[] as arrays
  if (col === "review" && (!d.status || d.status === "open") && isNew(d)) {
    const arr = (v) => v === undefined || (Array.isArray(v) && v.every((x) => typeof x === "string"));
    const why = [];
    if (String(d.title || "").length > 70) why.push("title over 70 characters");
    if (!String(d.question || "").trim()) why.push("no question");
    if (!String(d.summary || "").trim() || /\n/.test(d.summary)) why.push("no one-line summary");
    if (!Array.isArray(d.facts) || !d.facts.length) why.push("no facts[]");
    else if (d.facts.some((f) => typeof f !== "string" || f.length > 160)) why.push("a fact longer than one line (160)");
    if (!arr(d.assumptions) || !arr(d.opinion)) why.push("assumptions / opinion not lists");
    if (why.length) out.newNotes.push({ path: p, unstructured: why.join("; ") });
  }
  // links that can't work
  for (const a of Array.isArray(d.attachments) ? d.attachments : []) {
    const u = String((a && a.url) || "");
    if (/^javascript:/i.test(u) || /^http:\/\//i.test(u)) out.links.push({ path: p, url: u.slice(0, 80) });
  }
  if (["punch", "closeout", "events", "phases", "rfis"].includes(col) && GMAIL.test(JSON.stringify(d)) && !realFiles(d).length && (d.links || d.link || d.source || "").toString().match(GMAIL)) {
    out.mailOnly.push({ path: p, why: "field-visible record whose only link is the office mailbox" });
  }
  // shape
  const need = ({ documents: ["title"], invoices: ["vendor", "amount"], events: ["title", "date"], draws: ["number"], estimates: ["vendor"], changeOrders: ["number"], punch: ["title"] })[col]?.slice();
  // a change order only gets a number once it is written up; "identified" ones are potential COs
  if (col === "changeOrders" && ["identified", "potential", ""].includes(String(d.status || ""))) need.splice(need.indexOf("number"), 1);
  if (need) { const miss = need.filter((k) => d[k] === undefined || d[k] === null || d[k] === ""); if (miss.length) out.shape.push({ path: p, missing: miss }); }
  // dupes
  const seen = new Set();
  for (const a of realFiles(d)) { const k = a.sha || `${a.name}|${a.size}`; if (seen.has(k)) { out.dupes.push({ path: p, name: a.name }); break; } seen.add(k); }
}

// Needs Your Call: closed topics raised again, and supplier items (owner 2026-12-10)
{
  const today = new Date().toISOString().slice(0, 10), closed = new Map(), open = [];
  for (const [p, d] of recs) {
    if (!d || !(/^review\/[^/]+$/.test(p) || /^projects\/[^/]+\/review\/[^/]+$/.test(p))) continue;
    if (NL.isOpen(d, today)) open.push([p, d]);
    else if (d.status !== "snoozed") { const k = NL.dismissKey(d); if (k && !closed.has(k)) closed.set(k, p); }
  }
  for (const [p, d] of open) {
    const k = NL.dismissKey(d);
    if (k && closed.has(k)) { const row = { path: p, closed: closed.get(k), dismissKey: k }; out.reraised.push(row); if (isNew(d)) out.newReraised.push(row); }
    // a draw-check card may list supplier invoices as lines inside it (AGENTS C); any other supplier item is wrong
    if (NL.isSupplierItem(d) && !/draw/i.test(String(d.kind || ""))) out.supplierOpen.push({ path: p, vendor: NL.vendorOf(d) || d.title || "" });
  }
}

writeFileSync(join(W, "health.json"), JSON.stringify(out, null, 1));
const counts = Object.fromEntries(["files", "attach", "notes", "links", "shape", "dupes", "mailOnly", "newAttach", "newNotes", "inspProof", "newInspProof", "reraised", "newReraised", "supplierOpen", "projectText", "newProjectText"].map((k) => [k, out[k].length]));
console.log(`health: ${recs.size} records, ${refs.size} files · PROBLEMS: missing files ${counts.files}, bad links ${counts.links}, duplicate files ${counts.dupes}, new Gmail-only documents ${counts.newAttach}, new long notes ${counts.newNotes}, new inspection results without proof ${counts.newInspProof}, closed questions raised again ${counts.newReraised}, open supplier items ${counts.supplierOpen}, new long project text ${counts.newProjectText} · BACKLOG: Gmail-only documents ${counts.attach}, long/unlabeled notes ${counts.notes}, incomplete records ${counts.shape}, field items linking only to the mailbox ${counts.mailOnly}, inspection results without proof ${counts.inspProof}, closed questions open again ${counts.reraised}, project text to clean up ${counts.projectText}`);
// exit 3 = something broke or a standing rule was broken in the last 36 h → the scheduled check notifies
if (counts.files || counts.links || counts.dupes || counts.newAttach || counts.newNotes || counts.newInspProof || counts.newReraised || counts.supplierOpen || counts.newProjectText) process.exitCode = 3;
