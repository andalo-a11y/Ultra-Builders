// hub-health.mjs on the rehearsal copy (owner 2026-12-08: a daily check finds broken files, bad links, Gmail-only
// documents and walls of text before people do). Made-up seeded data. Healthy → exit 0; then one problem at a time,
// each must be reported and give exit 3, and is removed again before the next.
//   . <work dir>/env.sh && node scripts/rehearsal/health-e2e.mjs
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { C1, PROJ, env, sql, lit, stored, script, suite, webWrite } from "./files-lib.mjs";

const { check, done } = suite("hub-health e2e");
const W = join(process.env.REHEARSAL_DIR, "health-e2e"); rmSync(W, { recursive: true, force: true }); mkdirSync(W, { recursive: true });
const P = `projects/${PROJ}`, GMAIL = "https://mail.google.com/mail/u/0/#all/e2eh-made-up";
const health = () => { rmSync(join(W, "health.json"), { force: true }); const r = script("hub-health.mjs", [W]); let j = {}; try { j = JSON.parse(readFileSync(join(W, "health.json"), "utf8")); } catch (e) {} return { ...r, j }; };
const rpc = async (name, body) => { const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json", "x-hub-sync-token": env.HUB_SYNC_TOKEN }, body: JSON.stringify(body) }); const t = await r.text(); if (!r.ok) throw new Error(`${name} ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const now = () => new Date().toISOString();

// the sync's list of records = every record on the copy now (as right after a sync run); leftovers of other suites removed
sql(`delete from public.hub_docs where company_id='${C1}' and (path like '%/e2eh_%' or path like 'review/sync-%')`);
async function syncState() {
  const paths = JSON.parse(sql(`select coalesce(json_agg(path), '[]') from public.hub_docs where company_id='${C1}' and path <> 'ops/hubsync'`));
  const cur = (await rpc("hub_sync_get", { p_paths: ["ops/hubsync"] }))[0];
  const seq = Number(sql(`select coalesce(max(seq), 0) from public.hub_changes where company_id='${C1}'`));
  await rpc("hub_sync_write", { p_path: "ops/hubsync", p_op: "set", p_data: { seq: seq + 1, h: Object.fromEntries(paths.map((p) => [p, "rehearsal"])), at: now() }, p_base: cur.version });
}
// 0. no sync state yet: must not say "healthy" about zero records
sql(`delete from public.hub_docs where company_id='${C1}' and path = 'ops/hubsync'`);
let r = health();
check("no sync state: not reported healthy (exit 2)", r.code === 2, r.code);
await syncState();

// 1. healthy
r = health();
const problems = (j) => ({ files: (j.files || []).length, links: (j.links || []).length, dupes: (j.dupes || []).length, newAttach: (j.newAttach || []).length, newNotes: (j.newNotes || []).length });
check("seeded copy is healthy: exit 0", r.code === 0, { code: r.code, problems: problems(r.j), files: r.j.files, links: r.j.links, newAttach: r.j.newAttach, newNotes: r.j.newNotes });
check("…and it really looked at the records and their files", r.j.records >= 15 && /\d+ records, (1[0-9]|[2-9]\d) files/.test(r.out), r.out.trim().split("\n").pop());

// 2. a stored file disappears from website storage → reported, exit 3
const id = createHash("md5").update("health-e2e-photo").digest("hex"), photo = readFileSync(new URL("./photo.png", import.meta.url));
await rpc("hub_sync_files", { p_files: [{ id, name: "e2eh-photo.png", contentType: "image/png", size: photo.length }] });
const up = await fetch(`${env.SUPABASE_URL}/storage/v1/object/hub-files/${C1}/${id}`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "x-hub-sync-token": env.HUB_SYNC_TOKEN, "content-type": "image/png", "x-upsert": "true" }, body: photo });
await rpc("hub_mark_stored", { p_ids: [id] });
webWrite("field@rehearsal.test", `${P}/punch/e2eh_photo`, "set", { title: "Cracked tile (made up)", status: "todo", attachments: [{ id, url: `/_blob/${id}`, name: "e2eh-photo.png", contentType: "image/png", size: photo.length }] });
await syncState();
r = health();
check("a record with its file in storage: still healthy", up.ok && stored(id) === 1 && r.code === 0, { upload: up.status, code: r.code, problems: problems(r.j) });
sql(`delete from storage.objects where bucket_id='hub-files' and name='${C1}/${id}'`);
r = health();
check("file deleted from storage: exit 3", r.code === 3, r.code);
check("…listed under files with its record", (r.j.files || []).some((f) => f.id === id && f.path === `${P}/punch/e2eh_photo`), r.j.files);
check("…and nothing else", (r.j.files || []).length === 1 && problems(r.j).links === 0, problems(r.j));
webWrite("owner@rehearsal.test", `${P}/punch/e2eh_photo`, "delete", null); sql(`delete from public.hub_files where company_id='${C1}' and id='${id}'`);

// 3. an attachment whose link is javascript: → bad link, exit 3
webWrite("owner@rehearsal.test", `${P}/closeout/e2eh_js`, "set", { title: "Warranty (made up)", type: "warranty", attachments: [{ id: "x", name: "warranty.pdf", url: "javascript:alert(1)" }] });
await syncState();
r = health();
check("javascript: attachment link: exit 3", r.code === 3, r.code);
check("…listed under bad links", (r.j.links || []).some((l) => l.path === `${P}/closeout/e2eh_js` && /^javascript:/.test(l.url)), r.j.links);
webWrite("owner@rehearsal.test", `${P}/closeout/e2eh_js`, "delete", null);
webWrite("owner@rehearsal.test", `${P}/closeout/e2eh_http`, "set", { title: "Manual (made up)", type: "manual", attachments: [{ id: "y", name: "manual.pdf", url: "http://example.com/manual.pdf" }] });
await syncState();
r = health();
check("plain http: attachment link: exit 3, listed", r.code === 3 && (r.j.links || []).some((l) => l.path === `${P}/closeout/e2eh_http`), r.j.links);
webWrite("owner@rehearsal.test", `${P}/closeout/e2eh_http`, "delete", null);

// 4. a document created now whose only copy is a Gmail link → newAttach, exit 3. Made by a person on the website AFTER the
//    last sync run (not yet on the sync's list): the daily check must still see it.
await syncState();
webWrite("office@rehearsal.test", `${P}/documents/e2eh_gmail`, "set", { title: "Revised truss drawings (made up)", type: "shop", status: "current", source: GMAIL, createdAt: now() });
r = health();
check("new Gmail-only document (made after the last sync): exit 3", r.code === 3, r.code);
check("…listed under newAttach", (r.j.newAttach || []).some((a) => a.path === `${P}/documents/e2eh_gmail`), r.j.newAttach);
webWrite("owner@rehearsal.test", `${P}/documents/e2eh_gmail`, "delete", null);
// an old one (not made in the last 36 h) is backlog only, not a failure
webWrite("office@rehearsal.test", `${P}/documents/e2eh_oldgmail`, "set", { title: "Old truss drawings (made up)", type: "shop", status: "current", source: GMAIL, createdAt: "2026-10-01T12:00:00Z" });
await syncState();
r = health();
check("an old Gmail-only document is backlog (attach), not a failure", r.code === 0 && (r.j.attach || []).some((a) => a.path === `${P}/documents/e2eh_oldgmail`), { code: r.code, attach: r.j.attach });
webWrite("owner@rehearsal.test", `${P}/documents/e2eh_oldgmail`, "delete", null);

// 5. a long note written now → newNotes, exit 3
const wall = Array.from({ length: 14 }, (_, i) => `LINE ${i + 1} OF A LONG NOTE ABOUT THE MADE-UP DRYWALL DELIVERY AND WHO SAID WHAT ON THE PHONE`).join("\n");
webWrite("field@rehearsal.test", `${P}/punch/e2eh_wall`, "set", { title: "Drywall delivery (made up)", status: "todo", notes: wall, createdAt: now() });
await syncState();
r = health();
check("long note written now: exit 3", r.code === 3, r.code);
check("…listed under newNotes", (r.j.newNotes || []).some((n) => n.path === `${P}/punch/e2eh_wall`), r.j.newNotes);
webWrite("owner@rehearsal.test", `${P}/punch/e2eh_wall`, "delete", null);

// 6. all problems gone → healthy again
await syncState();
r = health();
check("all fixed: healthy again (exit 0)", r.code === 0, { code: r.code, problems: problems(r.j) });
done();
