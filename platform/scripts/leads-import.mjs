// One-time load of the Notion "Leads" database (and the leads found in email) into the website's Leads page (/hub/leads):
// hub_docs leads/<id> and lead_contacts/<id> (owner OK 2026-12-14, docs/plans/leads.md, DATA-MAP §8ar). Website only:
// never synced to the Projects app (scripts/hub-twoway.mjs leaves leads/ alone); owner / admin / office only (0055).
//
//   node scripts/leads-import.mjs [notion-export.json] [--email email-leads.json] [--apply]
//
// Dry run by default: it checks every row and prints what it would do (and, when SUPABASE_URL is set, what the website
// has now). --apply writes. The input files hold personal data and live outside git (docs/plans/leads-sources/private/).
//
// Notion stays the source of truth for the two-week trial, so this can run again:
// - each Notion row is keyed by its Lead ID (record n<Lead ID>; the Notion page id is kept when the export has one);
// - a record that is unchanged is skipped; a record staff have edited on the website (origin "staff") is never
//   overwritten, it is listed instead;
// - writes go through hub_sync_write with the record's current version (one changed in the meantime is refused).
// Rows of type "Architect / planner" and "Agent" become contacts, linked to the leads that name them (same email, or the
// firm's name in the lead's text). Possible duplicates (the same lot or street address on two leads) are flagged on both
// records for a person to merge; nothing is merged or deleted here. Every value goes through the page's checks
// (src/lib/leads-core.ts + the Subcontractors page's C3 check): anything that looks like a tax ID / SSN / bank or policy
// number stops the run, except a county parcel number (PIN), which is replaced by a pointer to the county record.
// Auth: the company's Project Hub sync key in the x-hub-sync-token header (added by the network proxy in the cloud
// environment; elsewhere HUB_SYNC_TOKEN). Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY. Exit 0 and "LEADS IMPORT OK".
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { cleanLead, cleanContact, okLeadId, LEAD_COLL, CONTACT_COLL } from "../src/lib/leads-core.ts";
import { c3Reason } from "../src/lib/subs-core.ts";

const PRIVATE = new URL("../docs/plans/leads-sources/private/", import.meta.url);
const DEFAULT_NOTION = new URL("notion-leads-raw-2026-12-08.json", PRIVATE);
const DEFAULT_EMAIL = new URL("email-leads-2026-12-08.json", PRIVATE);
const BY = "Import (Notion Leads, 2026-12-08)";

const STAGE = { new: "new", qualified: "qualified", contacted: "contacted", meeting: "meeting", "meeting set": "meeting", proposal: "proposal",
  "proposal sent": "proposal", won: "won", nurture: "nurture", lost: "lost", "not a fit": "notfit" };
const TYPE = { "owner building": "owner", remodel: "remodel", developer: "developer", "public / government": "public", partner: "partner" };
const CONTACT_TYPE = { "architect / planner": "architect", agent: "agent" };
const SOURCE = { "harc / p&z notice": "harc", "mountain village drb": "mvdrb", "county agenda": "county", "lot sale record": "lotsale",
  "listing agent": "listing", referral: "referral", "website form": "website", ads: "ads", "public bid / rfp": "bid", "email inquiry": "email", "blast reply": "blast" };
const key = (v) => String(v ?? "").trim().toLowerCase();
const yes = (v) => v === "__YES__" || v === true;
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : "");

/** A county parcel number is public, but has the shape of a C3 number: keep a pointer, not the digits. */
export function dropParcelNumbers(s) {
  const t = String(s ?? "");
  const out = t.replace(/\b(former\s+)?(PIN|parcel(\s+(no\.?|number|#))?)\s*:?\s*#?\s*\d[\d-]{8,}\d\b/gi, (_m, former) => `${former || ""}parcel number on the county record`);
  return { text: out, changed: out !== t };
}

/** Notes → timeline lines: text before the first "YYYY-MM-DD:" is dated when the row was made; each dated paragraph is its own line. */
export function notesToLines(notes, created) {
  const t = String(notes ?? "").trim();
  if (!t) return [];
  return t.split(/\n(?=\d{4}-\d{2}-\d{2}:)/).map((seg) => {
    const m = /^(\d{4}-\d{2}-\d{2}):\s*([\s\S]*)$/.exec(seg.trim());
    return m ? { date: m[1], kind: "note", text: m[2].trim(), by: "Notion" } : { date: created, kind: "note", text: seg.trim(), by: "Notion" };
  }).filter((l) => l.text);
}

/** Lot / street keys used to spot the same place entered twice: "lot 640a", "306 adams", "421 columbia". */
export function placeKeys(s) {
  const t = key(s).replace(/[-–]/g, "");
  const out = new Set();
  for (const m of t.matchAll(/\blot\s+([0-9]+[a-z]?[0-9]*[a-z]?)\b/g)) out.add(`lot ${m[1]}`);
  for (const m of t.matchAll(/\b(\d{2,5})\s+(?:(?:n|s|e|w|north|south|east|west)\.?\s+)?([a-z]{3,})\b/g)) {
    if (!/^(sq|sf|acres?|units?|condos?|lots?|employee|multifamily|feet|ft)$/.test(m[2])) out.add(`${m[1]} ${m[2]}`);
  }
  return out;
}

/** Notion export + email leads → the records to write, the reasons to stop, and what a person should look at. */
export function buildRecords(notion, email, now = new Date().toISOString()) {
  const errors = [], notes = [], leads = [], contacts = [];
  const rows = notion && Array.isArray(notion.results) ? notion.results : null;
  if (!rows) return { leads, contacts, errors: ["the Notion file has no results list"], notes, dupes: [] };
  if (notion.has_more) errors.push("the Notion export is not complete (has_more is true)");
  const who = { name: BY, origin: "import", now };
  const seen = new Set();
  const fix = (where, v) => { const r = dropParcelNumbers(v); if (r.changed) notes.push(`${where}: a parcel number was replaced by "parcel number on the county record"`); return r.text; };

  // 1. contacts (architects, planners, agents)
  const contactRows = rows.filter((r) => CONTACT_TYPE[key(r.Type)]);
  for (const r of contactRows) {
    const id = `n${r["Lead ID"]}`, where = `Notion #${r["Lead ID"]}`;
    if (!okLeadId(id) || seen.has(id)) { errors.push(`${where}: bad or repeated Lead ID`); continue; }
    seen.add(id);
    const created = day(r.createdTime), src = `Notion Lead #${r["Lead ID"]}`;
    const kind = CONTACT_TYPE[key(r.Type)] === "agent" ? "agent" : /plann/i.test(r.Name || "") ? "planner" : "architect";
    const about = [r["Project or lot"] && fix(`${where} project`, r["Project or lot"]), r["Contact route"] && `Contact route: ${r["Contact route"]}`].filter(Boolean).join("\n");
    const { contact, errors: e } = cleanContact({
      name: r.Name, kind, firm: r.Name, notes: about,
      emails: r.Email ? [{ address: r.Email, source: src }] : [], phones: r.Phone ? [{ label: "Office", number: r.Phone, source: src }] : [],
      website: "", nextStep: r["Next step"], nextDate: day(r["date:Next date:start"]), owner: r.Owner || "",
      timeline: [{ date: created, kind: "added", text: `Imported from Notion (Lead #${r["Lead ID"]})`, by: BY }, ...notesToLines(fix(`${where} notes`, r.Notes), created)],
      notion: { leadId: r["Lead ID"], pageId: r.id || r.pageId || "", added: r.createdTime || "" },
    }, who, c3Reason);
    for (const x of e) errors.push(`${where}: ${x}`);
    contacts.push({ path: `${CONTACT_COLL}/${id}`, id, data: contact, evidence: r.Evidence || "" });
  }

  // 2. leads
  const firmName = (n) => key(n).split(":")[0].trim();
  const matchContacts = (r) => {
    const em = key(r.Email), text = key([r.Name, r["Project or lot"], r["Contact route"], r.Notes].join(" \n "));
    return contacts.filter((c) => (em && c.data.emails.some((x) => key(x.address) === em)) || (firmName(c.data.name).length >= 4 && text.includes(firmName(c.data.name))));
  };
  for (const r of rows.filter((x) => !CONTACT_TYPE[key(x.Type)])) {
    const id = `n${r["Lead ID"]}`, where = `Notion #${r["Lead ID"]}`;
    if (!okLeadId(id) || seen.has(id)) { errors.push(`${where}: bad or repeated Lead ID`); continue; }
    seen.add(id);
    const stage = STAGE[key(r.Stage)], type = TYPE[key(r.Type)], source = r.Source == null ? "" : SOURCE[key(r.Source)];
    if (!stage) errors.push(`${where}: unknown stage "${r.Stage}"`);
    if (!type) errors.push(`${where}: unknown type "${r.Type}"`);
    if (source === undefined) errors.push(`${where}: unknown source "${r.Source}"`);
    const created = day(r.createdTime), src = `Notion Lead #${r["Lead ID"]}`;
    const linked = matchContacts(r);
    const byEmail = linked.find((c) => r.Email && c.data.emails.some((x) => key(x.address) === key(r.Email)));
    const people = r.Email || r.Phone ? [{ name: byEmail ? byEmail.data.name : "", role: byEmail ? byEmail.data.kind : "", firm: "", email: r.Email || "", phone: r.Phone || "", source: src, contactId: byEmail ? byEmail.id : "" }] : [];
    const arch = linked.find((c) => c.data.kind === "architect" || c.data.kind === "planner");
    const ev = String(r.Evidence || "").trim();
    const { lead, errors: e } = cleanLead({
      title: r.Name, stage, type, source, town: r.Town || "", lot: fix(`${where} project`, r["Project or lot"]),
      contactRoute: r["Contact route"] || "", people, architectId: arch ? arch.id : "", contactIds: linked.map((c) => c.id),
      ownsLot: yes(r["Owns lot"]), budgetFits: yes(r["Budget fits"]), startsSoon: yes(r["Starts within 18 months"]), hasArchitect: yes(r["Has architect"]),
      nextStep: r["Next step"] || "", nextDate: day(r["date:Next date:start"]), owner: r.Owner || "",
      evidence: ev ? [{ url: ev, label: "Notion evidence" }] : [],
      timeline: [{ date: created, kind: "added", text: `Imported from Notion (Lead #${r["Lead ID"]})`, by: BY }, ...notesToLines(fix(`${where} notes`, r.Notes), created)],
      notion: { leadId: r["Lead ID"], pageId: r.id || r.pageId || "", added: r.createdTime || "" },
    }, who, c3Reason);
    for (const x of e) errors.push(`${where}: ${x}`);
    leads.push({ path: `${LEAD_COLL}/${id}`, id, data: lead, keys: placeKeys(`${r.Name} ${r["Project or lot"] || ""}`) });
  }

  // 3. leads from email (never in Notion)
  const elist = email && Array.isArray(email.leads) ? email.leads : [];
  for (const [i, raw] of elist.entries()) {
    const id = raw && raw.id, where = `email lead ${i + 1} (${id})`;
    if (!okLeadId(id) || !/^e/.test(id) || seen.has(id)) { errors.push(`${where}: bad or repeated id`); continue; }
    seen.add(id);
    const first = (raw.timeline || []).map((l) => l.date).filter(Boolean).sort()[0] || day(now);
    const { lead, errors: e } = cleanLead({ ...raw, notion: null,
      timeline: [{ date: first, kind: "added", text: "Imported from email (lead inventory 2026-12-08)", by: BY }, ...(raw.timeline || []).map((l) => ({ by: "Email", ...l }))] }, who, c3Reason);
    for (const x of e) errors.push(`${where}: ${x}`);
    leads.push({ path: `${LEAD_COLL}/${id}`, id, data: lead, keys: placeKeys(`${raw.title} ${raw.lot || ""}`) });
  }
  for (const [i, n] of (email && Array.isArray(email.contactNotes) ? email.contactNotes : []).entries()) {
    const c = contacts.find((x) => x.id === n.contact);
    if (!c) { errors.push(`email contact note ${i + 1}: no contact ${n.contact}`); continue; }
    const { contact, errors: e } = cleanContact({ ...c.data, timeline: [...c.data.timeline, { by: "Email", ...n }] }, who, c3Reason);
    for (const x of e) errors.push(`email contact note ${i + 1}: ${x}`);
    c.data = contact;
  }

  // 4. possible duplicates: two leads naming the same lot or street address
  const dupes = [];
  for (let a = 0; a < leads.length; a++) for (let b = a + 1; b < leads.length; b++) {
    const shared = [...leads[a].keys].filter((k) => leads[b].keys.has(k));
    if (shared.length) dupes.push({ a: leads[a].id, b: leads[b].id, why: shared.join(", ") });
  }
  for (const d of dupes) for (const [x, y] of [[d.a, d.b], [d.b, d.a]]) {
    const l = leads.find((r) => r.id === x).data;
    if (!l.dupes.includes(y)) l.dupes = [...l.dupes, y];
  }
  return { leads: leads.map(({ keys, ...r }) => r), contacts: contacts.map(({ evidence, ...r }) => r), errors, notes, dupes };
}

// same fingerprint rule as subs-import.mjs (key order doesn't matter); the stamp fields are left out so a re-run is a no-op
export function canon(x) {
  if (Array.isArray(x)) return `[${x.map(canon).join(",")}]`;
  if (x && typeof x === "object") return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canon(x[k])}`).join(",")}}`;
  return JSON.stringify(x);
}
const body = (d) => ({ ...d, updatedAt: 0, updatedBy: 0 });
export const same = (a, b) => !!a && !!b && canon(body(a)) === canon(body(b));

/** What to do with each record, given what the website has now ({path → {data, version}}). Staff edits are never overwritten. */
export function plan(records, current) {
  const out = { create: [], update: [], same: [], kept: [] };
  for (const r of records) {
    const cur = current.get(r.path);
    if (!cur || cur.data == null) out.create.push(r);
    else if (cur.data.origin === "staff") out.kept.push({ ...r, cur });
    else if (same(cur.data, r.data)) out.same.push(r);
    else out.update.push({ ...r, cur });
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2), apply = args.includes("--apply");
  const ei = args.indexOf("--email");
  const emailFile = ei >= 0 ? args[ei + 1] : DEFAULT_EMAIL;
  const [src] = args.filter((a, i) => !a.startsWith("--") && i !== ei + 1);
  const notion = JSON.parse(readFileSync(src || DEFAULT_NOTION, "utf8"));
  let email = null;
  try { email = JSON.parse(readFileSync(emailFile, "utf8")); } catch (e) { if (ei >= 0) throw e; console.log("no email-leads file: Notion rows only"); }
  const { leads, contacts, errors, notes, dupes } = buildRecords(notion, email);
  if (errors.length) { for (const e of errors) console.error(`error: ${e}`); console.error("nothing written"); process.exit(1); }
  const linked = leads.filter((l) => l.data.contactIds.length).length;
  console.log(`file: ${leads.length} leads (${leads.filter((l) => l.id.startsWith("e")).length} from email) · ${contacts.length} contacts · ${linked} leads linked to a contact`);
  for (const n of notes) console.log(`changed: ${n}`);
  for (const d of dupes) console.log(`possible duplicate, for a person to merge: ${d.a} and ${d.b} (${d.why})`);
  const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!URL_ || !KEY) {
    if (apply) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); }
    console.log("dry run: nothing written (no website set, so nothing compared)"); process.exit(0);
  }
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  const rpc = async (name, b) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(b) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} failed (${r.status}): ${t.slice(0, 300)}`); return t ? JSON.parse(t) : null;
  };
  if (!(await rpc("hub_sync_whoami", {}))) throw new Error("the sync key was not accepted (check the x-hub-sync-token credential)");
  const records = [...contacts, ...leads], current = new Map();
  for (let i = 0; i < records.length; i += 100) {
    const got = await rpc("hub_sync_get", { p_paths: records.slice(i, i + 100).map((r) => r.path) });
    for (const g of got || []) current.set(g.path, { data: g.data, version: Number(g.version) });
  }
  const p = plan(records, current);
  for (const k of p.kept) console.log(`kept (edited on the website, not overwritten): ${k.path}`);
  if (!apply) {
    console.log(`dry run: would create ${p.create.length} · update ${p.update.length} · unchanged ${p.same.length} · kept ${p.kept.length}; nothing written (add --apply)`);
    process.exit(0);
  }
  let failed = 0;
  for (const r of [...p.create, ...p.update]) {
    try { await rpc("hub_sync_write", { p_path: r.path, p_op: "set", p_data: r.data, p_base: r.cur ? r.cur.version : -1 }); }
    catch (e) { failed++; console.error(`not written ${r.path}: ${e.message}`); }
  }
  console.log(`created ${p.create.length} · updated ${p.update.length} · unchanged ${p.same.length} · kept ${p.kept.length} · failed ${failed}`);
  if (failed) process.exit(1);
  console.log("LEADS IMPORT OK");
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((e) => { console.error(e.message); process.exit(1); });
