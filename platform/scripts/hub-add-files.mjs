// Adds drawings to the website Project Hub from a reviewed manifest (owner request 2026-12-06:
// "get all the projects plan sets ... and add them in" + "upload those specific PDFs or images into
// the punch list items"). Manifests come from scripts/plans (see docs/runbooks/plan-sets.md).
//
// Only ADDS: new file records, new Plans & Documents records, and attachments appended to existing
// records. Never deletes, never overwrites a field that has a value, every write is version-checked
// (if a person changed the record meanwhile, that record is skipped and reported).
//
//   node scripts/hub-add-files.mjs plan  <staging dir> <project> [<project> …]   (no writes; prints what would happen)
//   node scripts/hub-add-files.mjs apply <staging dir> <project> [<project> …]
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY; the sync key header is added by the network proxy
// (or HUB_SYNC_TOKEN for the rehearsal copy).
import { readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";

const [mode, stage, ...projects] = process.argv.slice(2);
if (!["plan", "apply"].includes(mode) || !stage || !projects.length) {
  console.error("usage: node scripts/hub-add-files.mjs plan|apply <staging dir> <project> [...]"); process.exit(1);
}
const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!URL_ || !KEY) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); }
const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
const MAX = 52428800, TODAY = new Date().toISOString().slice(0, 10), BY = "Claude (plan sets from email/Dropbox)";
async function rpc(name, body) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const text = await r.text();
    if (r.ok) return text ? JSON.parse(text) : null;
    const err = new Error(`${name} failed (${r.status}): ${text.slice(0, 300)}`);
    try { err.code = JSON.parse(text).code; } catch {}
    err.status = r.status;
    // 504 = the API gave up waiting: a write refused for a version conflict is retried by the database API itself, endlessly
    // (rehearsal 2026-12-08); sending it again only starts another such loop, so a gateway timeout is not retried.
    if (attempt >= 3 || r.status < 500 || r.status === 504) throw err;
    await new Promise((res) => setTimeout(res, 1000 * attempt));
  }
}
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const typeOf = (n) => ({ pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" })[(n.split(".").pop() || "").toLowerCase()];
const blank = (v) => v === undefined || v === null || v === "" || v === "unknown";
const cid = await rpc("hub_sync_whoami", {});
if (!cid) { console.error("sync key not accepted"); process.exit(1); }

let uploads = 0, bytes = 0; const report = [];
const pending = [];   // files registered but not yet uploaded: {id, path, type}
async function store(path, name) {   // register + upload one file; returns the attachment object
  const size = statSync(path).size, contentType = typeOf(name);
  if (!contentType) throw new Error(`unsupported file type: ${name}`);
  if (size > MAX) throw new Error(`too large (${(size / 1048576).toFixed(1)} MB): ${name}`);
  const id = randomBytes(16).toString("hex");
  uploads++; bytes += size;
  if (mode === "apply") {
    await rpc("hub_sync_files", { p_files: [{ id, name, contentType, size }] });
    const r = await fetch(`${URL_}/storage/v1/object/hub-files/${cid}/${id}`, {
      method: "POST", headers: { apikey: KEY, "x-hub-sync-token": headers["x-hub-sync-token"], "content-type": contentType, "x-upsert": "false" }, body: readFileSync(path),
    });
    if (!r.ok) throw new Error(`upload failed for ${name}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    await rpc("hub_mark_stored", { p_ids: [id] });
  }
  return { id, name, contentType, size, kind: "file", url: `/_blob/${id}`, added: new Date().toISOString(), by: BY };
}
async function getDoc(path) { const [r] = await rpc("hub_sync_get", { p_paths: [path] }); return r; }
async function write(path, data, base, what) {
  if (mode === "plan") { report.push(`would ${base === -1 ? "create" : "update"} ${path}: ${what}`); return true; }
  try { await rpc("hub_sync_write", { p_path: path, p_op: "set", p_data: data, p_base: base }); report.push(`${base === -1 ? "created" : "updated"} ${path}: ${what}`); return true; }
  catch (e) { if (e.code === "40001" || e.code === "PT409" || e.status === 504) { report.push(`SKIPPED ${path}: someone changed it meanwhile — rerun`); return false; } throw e; }
}

for (const project of projects) {
  const dir = join(stage, project), m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  if (m.project !== project) throw new Error(`${dir}/manifest.json is for ${m.project}`);
  const done = existsSync(join(dir, "applied.json")) ? JSON.parse(readFileSync(join(dir, "applied.json"), "utf8")) : { files: {}, punch: {} };
  const seen = new Set();
  // ---- 1. plan sets → Plans & Documents ----
  for (const f of m.files) {
    const p = join(dir, f.file), h = sha(p);
    if (f.sha256 && f.sha256 !== h) throw new Error(`${f.file}: sha256 does not match the manifest`);
    if (seen.has(h)) { report.push(`duplicate in manifest, skipped: ${f.file}`); continue; } seen.add(h);
    if (done.files[h]) { report.push(`already added: ${f.file}`); continue; }
    const docPath = f.existingDocId ? `projects/${project}/documents/${f.existingDocId}` : `projects/${project}/documents/d${h.slice(0, 19)}`;
    const cur = await getDoc(docPath);
    if (f.existingDocId && cur.version === -1) { report.push(`NEEDS INPUT ${f.file}: record ${f.existingDocId} not found`); continue; }
    const have = (cur.data?.attachments || []).some((a) => a.name === basename(f.file) && Number(a.size) === statSync(p).size);
    if (have) { report.push(`already attached: ${f.file}`); done.files[h] = docPath; continue; }
    let att; try { att = await store(p, basename(f.file)); } catch (e) { report.push(`NEEDS INPUT ${f.file}: ${e.message}`); continue; }
    const src = `Source: ${f.source}. Added ${TODAY} by Claude from ${/dropbox/i.test(f.source) || f.source?.startsWith("/") ? "Dropbox" : "email"}.`;
    let data;
    if (cur.version === -1) {
      data = { title: f.title, type: f.type || "plans", category: "", discipline: blank(f.discipline) ? "" : f.discipline, rev: blank(f.rev) ? "" : f.rev,
        date: blank(f.date) ? "" : f.date, from: blank(f.from) ? "" : f.from, status: f.status === "superseded" ? "superseded" : "current",
        notes: src + (f.sheetIndex?.length ? ` Sheets: ${f.sheetIndex.map((s) => s.join(" ")).join("; ")}.` : ""),
        attachments: [att], coAmount: "", coNumber: "", estimateId: "", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    } else {
      data = { ...cur.data, attachments: [...(cur.data.attachments || []), att], updatedAt: new Date().toISOString() };
      for (const k of ["discipline", "rev", "date", "from"]) if (blank(data[k]) && !blank(f[k])) data[k] = f[k];   // fill blanks only
      data.notes = [cur.data.notes, src].filter(Boolean).join(" | ");                                               // append, never replace
    }
    if (await write(docPath, data, cur.version, `${f.status} · ${basename(f.file)} (${(att.size / 1048576).toFixed(1)} MB)`)) done.files[h] = docPath;
  }
  // ---- 2. drawing pages → punch items ----
  const cut = join(dir, "pages"); mkdirSync(cut, { recursive: true });
  for (const x of m.punch || []) {
    if (!["high", "medium"].includes(x.confidence)) continue;
    const key = `${x.punchId}|${x.file}|${x.pages.join(",")}`;
    if (done.punch[key]) { report.push(`already attached to punch ${x.punchId}`); continue; }
    const path = `projects/${project}/punch/${x.punchId}`, cur = await getDoc(path);
    if (cur.version === -1) { report.push(`NEEDS INPUT punch ${x.punchId} (${x.punchTitle}): item not found`); continue; }
    const src = join(dir, x.file), sheets = (x.sheets || []).join(", ").replace(/[\\/:*?"<>|]/g, "-").slice(0, 80) || `p${x.pages.join("-")}`;
    const name = `Plans ${sheets}.pdf`, out = join(cut, `${x.punchId}-${x.pages.join("-")}.pdf`);
    const parts = x.pages.map((n) => { const o = `${out}.${n}.pdf`; execFileSync("pdfseparate", ["-f", String(n), "-l", String(n), src, o]); return o; });
    if (parts.length === 1) execFileSync("cp", [parts[0], out]); else execFileSync("pdfunite", [...parts, out]);
    if ((cur.data.attachments || []).some((a) => a.name === name)) { report.push(`already attached: ${name} → ${x.punchTitle}`); done.punch[key] = true; continue; }
    let att; try { att = await store(out, name); } catch (e) { report.push(`NEEDS INPUT punch ${x.punchId}: ${e.message}`); continue; }
    const data = { ...cur.data, attachments: [...(cur.data.attachments || []), att], updatedAt: new Date().toISOString() };
    if (await write(path, data, cur.version, `${name} → "${x.punchTitle}" (${x.why})`)) done.punch[key] = true;
  }
  if (mode === "apply") writeFileSync(join(dir, "applied.json"), JSON.stringify(done, null, 1));
  for (const n of m.needsInput || []) report.push(`NEEDS INPUT (${project}) ${n}`);
}
console.log(report.join("\n"));
console.log(`${mode === "plan" ? "WOULD UPLOAD" : "UPLOADED"} ${uploads} file(s), ${(bytes / 1048576).toFixed(1)} MB`);
