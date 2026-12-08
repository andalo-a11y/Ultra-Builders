// Rewrites the EXISTING live "Needs Your Call" items and long record notes into the structured form (owner 2026-12-09;
// RULES §5 and §8 in 04-projects-app/RULES.md). Same meaning, same facts: the text is only re-arranged, never reworded.
//
//   node scripts/review-tidy.mjs dry   <workdir> [overrides.json]   reads the live Hub, writes <workdir>/plan.json and
//                                                                   <workdir>/review-tidy-dry.txt (a diff). NO writes.
//   node scripts/review-tidy.mjs apply <workdir>                    writes plan.json, version-checked, one record at a time
//
// What changes
//   Review items (open ones): `detail` is split into the fields facts[] / assumptions[] / opinion[] (+ sources[] for
//   extra links), exactly as the website shows it (src/lib/notefmt.ts), and `detail` is rewritten from those fields
//   as labelled text ("Facts: a • b", "Assumptions: …", "Opinion: …", "Source: …") so the Projects artifact still reads
//   it. title / question / summary change only from an overrides file ({"<path>": {"title": "…", "summary": "…"}})
//   written by Claude, and only if they pass the guards below.
//   Record notes (any record's `notes`): only notes that hold several labels on one line, " • " bullets, a
//   Facts/Assumptions/Opinion run-on or a "Source:" link inside a line are re-laid out one label per line. Notes that
//   are already one label per line are left alone (the website lays them out); paragraphs with no labels can't be
//   labelled without rewording, so they are listed as "needs wording" and not changed.
// Guards (a record that fails one is left alone and listed):
//   - the words, numbers, amounts, dates, names and links of the old text are exactly the words of the new text
//     (same multiset; only separators and the words Facts / Assumptions / Opinion / Source move);
//   - overrides: title at most 70 characters, summary one line at most 140; no number, date, amount or link that the
//     item didn't already have;
//   - apply: the record's version must still be the one the dry run read (someone changed it → skipped, re-run dry).
// Every write keeps the old text in the record's change history (hub_changes). Env: SUPABASE_URL (default the live
// Hub), SUPABASE_PUBLISHABLE_KEY, sync key via the network proxy (or HUB_SYNC_TOKEN); NODE_USE_ENV_PROXY=1.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parseNote, noteToText } from "../src/lib/notefmt.ts";
import { nums, dates, urls, money } from "./hub-notes.mjs";

const SECTION_WORDS = /^(facts?|hechos|assumptions?|supuestos|opinions?|opini[oó]n(?:es)?|summary|resumen|sources?|fuentes?)$/i;
// the words of a text as a sorted list: links whole, everything else split on separators and punctuation
export function words(s) {
  const t = String(s || "");
  // a link counts once (the same link pasted twice is shown once)
  const links = [...new Set((t.match(/https?:\/\/[^\s<>"'`]+/g) || []).map((u) => u.replace(/[.,;:!?'")\]]+$/, "")))];
  const rest = t.replace(/https?:\/\/[^\s<>"'`]+/g, " ")
    .split(/[\s·•|,;:—–()\[\]"“”]+/).map((w) => w.replace(/^[.'’!?-]+|[.'’!?-]+$/g, "")).filter((w) => w && !SECTION_WORDS.test(w));
  return rest.concat(links).sort();
}
export const sameWords = (a, b) => { const x = words(a), y = words(b); return x.length === y.length && x.every((w, i) => w === y[i]); };
const itemText = (it) => (it.label ? `${it.label}: ` : "") + (it.parts.length ? it.parts.join(" · ") : it.text);

// one review item → the changed fields, or {skip: reason}
export function tidyReview(d, over = null) {
  if (d.facts || d.assumptions || d.opinion) return { skip: "already structured" };
  const detail = typeof d.detail === "string" ? d.detail : "";
  if (!detail.trim()) return { skip: "no detail" };
  const p = parseNote(detail, null, true);
  const pick = (k) => p.sections.filter((s) => s.key === k || (k === "facts" && s.key === "details")).flatMap((s) => s.items.map(itemText));
  const after = { facts: pick("facts"), assumptions: pick("assumptions"), opinion: pick("opinion") };
  const extra = p.sources.filter((u) => u !== d.source);
  if (extra.length) after.sources = extra;
  if (p.summary) after.summary = p.summary;
  if (p.question && !String(d.question || "").trim()) after.question = p.question;
  const flags = [];
  if (p.sections.length && p.sections.every((s) => s.key === "details")) flags.push("no Facts/Assumptions/Opinion labels in the old text: every line put under Facts — check");
  // overrides (title / summary), worded by Claude, guarded
  const oldAll = [d.title, detail, d.question].join(" ");
  const invented = (t) => {
    const n = nums(t).filter((x) => !nums(oldAll).includes(x) && !/^[0-9]$/.test(x));
    const dt = dates(t).filter((x) => !dates(oldAll).includes(x));
    const u = urls(t).filter((x) => !urls(oldAll).includes(x));
    const m = money(t).filter((x) => !money(oldAll).includes(x));
    return [...n, ...dt, ...u, ...m];
  };
  if (over && typeof over.title === "string" && over.title.trim() !== d.title) {
    const t = over.title.trim(), bad = invented(t);
    // nothing dropped: every number / date / amount of the old title is in the new title, the detail or the question
    const keep = [t, detail, d.question].join(" ");
    const lost = [...nums(d.title).filter((x) => !nums(keep).includes(x)), ...money(d.title).filter((x) => !money(keep).includes(x))];
    if (t.length > 70) flags.push(`title override not used: ${t.length} characters (max 70)`);
    else if (bad.length) flags.push(`title override not used: not in the item: ${bad.join(", ")}`);
    else if (lost.length) flags.push(`title override not used: would drop ${lost.join(", ")} (not in the detail)`);
    else after.title = t;
  }
  if (over && typeof over.summary === "string" && over.summary.trim()) {
    const s = over.summary.trim(), bad = invented(s);
    if (s.length > 140 || /\n/.test(s)) flags.push("summary override not used: more than one line / 140 characters");
    else if (bad.length) flags.push(`summary override not used: not in the item: ${bad.join(", ")}`);
    else after.summary = s;
  }
  if (!after.title && String(d.title || "").length > 70) flags.push(`title is ${String(d.title).length} characters (rule: 70) — needs a shorter wording`);
  if (!after.summary) flags.push("no one-line summary yet — needs wording");
  after.detail = noteToText({ summary: after.summary, facts: after.facts, assumptions: after.assumptions, opinion: after.opinion, sources: after.sources });
  // same facts: the new detail (minus an authored summary) has exactly the old detail's words
  const body = noteToText({ facts: after.facts, assumptions: after.assumptions, opinion: after.opinion, sources: after.sources });
  // the item's own source link stays in its `source` field (shown as the "Source ↗" chip)
  const srcWords = [body, p.summary, after.question ? "Question " + after.question : "", p.sources.includes(d.source) ? d.source : ""].join(" ");
  if (!sameWords(detail, srcWords)) return { skip: "guard: words differ after re-arranging", flags, debug: diffWords(detail, srcWords) };
  if (!after.facts.length && !after.assumptions.length && !after.opinion.length) return { skip: "nothing to put in sections" };
  return { after, flags };
}
function diffWords(a, b) {
  const x = words(a), y = words(b), cx = {}, cy = {};
  x.forEach((w) => (cx[w] = (cx[w] || 0) + 1)); y.forEach((w) => (cy[w] = (cy[w] || 0) + 1));
  return { missing: Object.keys(cx).filter((w) => (cy[w] || 0) < cx[w]).slice(0, 8), added: Object.keys(cy).filter((w) => (cx[w] || 0) < cy[w]).slice(0, 8) };
}

// one record's notes → new notes text, or {skip}
export function tidyNotes(text) {
  const t = typeof text === "string" ? text.replace(/\r\n?/g, "\n").trim() : "";
  if (!t) return { skip: "empty" };
  const p = parseNote(t, null, false);
  const out = [];
  for (const s of p.sections) {
    if (s.key === "details") { s.items.forEach((it) => out.push(itemText(it))); continue; }
    const word = s.key === "facts" ? "Facts" : s.key === "assumptions" ? "Assumptions" : "Opinion";
    const plain = s.items.filter((it) => !it.label).map(itemText), lab = s.items.filter((it) => it.label).map(itemText);
    if (plain.length) out.push(`${word}: ${plain.join(" • ")}`);
    else if (s.key !== "facts") out.push(`${word}: ${lab.shift()}`);
    lab.forEach((l) => out.push(l));
  }
  p.sources.forEach((u) => out.push(`Source: ${u}`));
  const next = out.join("\n");
  const norm = (x) => x.split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
  if (norm(next) === norm(t)) {
    const labelled = p.sections.some((s) => s.items.some((i) => i.label));
    const long = t.length > 400 || t.split("\n").filter(Boolean).length > 5;
    return { skip: labelled || !long ? "already one label per line" : "needs wording (a paragraph with no labels; not changed)" };
  }
  if (!sameWords(t, next)) return { skip: "guard: words differ after re-arranging", debug: diffWords(t, next) };
  return { next };
}

// ---------------------------------------------------------------- live run
async function main() {
  const [mode, W, overPath] = process.argv.slice(2);
  if (!["dry", "apply"].includes(mode) || !W) { console.error("usage: node scripts/review-tidy.mjs dry|apply <workdir> [overrides.json]"); process.exit(1); }
  mkdirSync(W, { recursive: true });
  const URL_ = process.env.SUPABASE_URL || "https://owxqtppmlwajfxphromd.supabase.co";
  const KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_uUWfXtRNxeDFUn6MT5L96w_OZiNQZQC";
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  const rpc = async (name, body) => {
    for (let i = 1; ; i++) {
      const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
      const t = await r.text();
      if (r.ok) return t ? JSON.parse(t) : null;
      if (i >= 3 || r.status < 500) throw new Error(`${name} ${r.status}: ${t.slice(0, 200)}`);
      await new Promise((res) => setTimeout(res, 1000 * i));
    }
  };
  if (!(await rpc("hub_sync_whoami", {}))) { console.error("sync key not accepted"); process.exit(1); }

  if (mode === "apply") {
    const plan = JSON.parse(readFileSync(join(W, "plan.json"), "utf8"));
    let ok = 0, moved = 0, failed = 0; const report = [];
    for (const x of plan.changes) {
      const cur = (await rpc("hub_sync_get", { p_paths: [x.path] }))[0];
      if (!cur || cur.version === -1 || cur.version !== x.version) { moved++; report.push({ path: x.path, why: "changed since the dry run; skipped (run dry again)" }); continue; }
      try { await rpc("hub_sync_write", { p_path: x.path, p_op: "set", p_data: { ...cur.data, ...x.after }, p_base: cur.version }); ok++; }
      catch (e) { failed++; report.push({ path: x.path, why: String(e.message).slice(0, 160) }); }
    }
    writeFileSync(join(W, "applied.json"), JSON.stringify({ at: new Date().toISOString(), ok, moved, failed, report }, null, 1));
    console.log(`apply: ${ok} written, ${moved} skipped (changed since the dry run), ${failed} failed`);
    process.exit(failed ? 1 : 0);
  }

  // dry: every record the two-way sync knows plus everything changed since (same list as scripts/hub-health.mjs)
  const state = (await rpc("hub_sync_get", { p_paths: ["ops/hubsync"] }))[0];
  if (!state || state.version === -1) { console.error("no ops/hubsync state: no list of records"); process.exit(2); }
  const since = new Set();
  for (let seq = Number(state.data.seq) || 0; ;) {
    const rows = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 });
    if (!rows.length) break;
    for (const c of rows) if (c.op !== "delete") since.add(c.path);
    seq = rows[rows.length - 1].seq;
  }
  const paths = [...new Set(Object.keys(state.data.h || {}).concat([...since]))].filter((p) => !p.startsWith("ops/") && !p.startsWith("runs/"));
  const recs = [];
  for (let i = 0; i < paths.length; i += 400) for (const r of await rpc("hub_sync_get", { p_paths: paths.slice(i, i + 400) })) if (r.version !== -1 && r.data) recs.push(r);
  const overrides = overPath && existsSync(overPath) ? JSON.parse(readFileSync(overPath, "utf8")) : {};
  const changes = [], skipped = [], txt = [];
  const counts = { reviewOpen: 0, reviewChanged: 0, notesLong: 0, notesChanged: 0, notesNeedWording: 0, flagged: 0 };
  for (const r of recs.sort((a, b) => a.path.localeCompare(b.path))) {
    const d = r.data;
    if (/(^|\/)review\/[^/]+$/.test(r.path)) {
      if (d.status && d.status !== "open") continue;
      counts.reviewOpen++;
      const t = tidyReview(d, overrides[r.path]);
      if (t.skip) { skipped.push({ path: r.path, why: t.skip, debug: t.debug }); continue; }
      counts.reviewChanged++; if (t.flags.length) counts.flagged++;
      changes.push({ path: r.path, version: r.version, after: t.after });
      txt.push(`=== ${r.path}  (review, version ${r.version})`, ...t.flags.map((f) => `  ! ${f}`));
      if (t.after.title) txt.push(`- title: ${d.title}`, `+ title: ${t.after.title}`);
      txt.push(`- detail:`, ...String(d.detail).split("\n").map((l) => `-   ${l}`));
      if (t.after.summary) txt.push(`+ summary: ${t.after.summary}`);
      for (const k of ["facts", "assumptions", "opinion", "sources"]) if (t.after[k] && t.after[k].length) txt.push(`+ ${k}:`, ...t.after[k].map((l) => `+   • ${l}`));
      txt.push(`+ detail (rewritten from the fields, for the Projects artifact):`, ...t.after.detail.split("\n").map((l) => `+   ${l}`), "");
    } else if (typeof d.notes === "string" && d.notes.trim()) {
      const long = d.notes.length > 400 || d.notes.split("\n").filter(Boolean).length > 5;
      if (long) counts.notesLong++;
      const t = tidyNotes(d.notes);
      if (t.skip) { if (/needs wording/.test(t.skip)) { counts.notesNeedWording++; skipped.push({ path: r.path, why: t.skip }); } else if (/guard/.test(t.skip)) skipped.push({ path: r.path, why: t.skip, debug: t.debug }); continue; }
      counts.notesChanged++;
      changes.push({ path: r.path, version: r.version, after: { notes: t.next } });
      txt.push(`=== ${r.path}  (notes, version ${r.version})`, ...d.notes.split("\n").map((l) => `-   ${l}`), ...t.next.split("\n").map((l) => `+   ${l}`), "");
    }
  }
  const head = [`review-tidy dry run ${new Date().toISOString()} — NOTHING WRITTEN`,
    `records read: ${recs.length}`,
    `review items open: ${counts.reviewOpen} · would change: ${counts.reviewChanged} (${counts.flagged} with notes to check, marked "!")`,
    `record notes would change: ${counts.notesChanged} · long notes (>400 chars or >5 lines): ${counts.notesLong} · paragraphs that need wording (left alone): ${counts.notesNeedWording}`,
    `skipped: ${skipped.length} (see plan.json "skipped")`,
    `apply: node scripts/review-tidy.mjs apply ${W}`, ""];
  writeFileSync(join(W, "plan.json"), JSON.stringify({ at: new Date().toISOString(), counts, changes, skipped }, null, 1));
  writeFileSync(join(W, "review-tidy-dry.txt"), head.concat(txt, ["--- skipped ---", ...skipped.map((s) => `${s.path}: ${s.why}${s.debug ? " " + JSON.stringify(s.debug) : ""}`)]).join("\n"));
  console.log(head.join("\n"));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
