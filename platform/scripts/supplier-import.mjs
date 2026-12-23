// Supplier materials (owner request 2026-12-09, docs/plans/supplier-materials.md): one invoice record per supplier
// invoice, on the project it belongs to, with its file, so each project shows ONE row per supplier ("Builders
// FirstSource · N invoices · $total") that opens to every invoice, and draws can list and back up each invoice.
//
//   node scripts/supplier-import.mjs [--dry-run] [--apply] options…      (dry run unless --apply is given)
//
//   --statement <statement.txt|.pdf>   newest Builders FirstSource statement (a PDF is read with `pdftotext -layout`)
//   --images <images.json> --imgdir <dir>   invoice pictures inside that statement (pdfimages -png -p; picture stem →
//                                      invoice #), repeatable as pairs: older statements give the older invoices' pictures
//   --qbo <bills.json>                 the other suppliers' unpaid QuickBooks bills, exported read-only:
//                                      [{billId, vendor, ref, date, due, total, open, memo, job}]
//   --qbo-as-of <YYYY-MM-DD>           required with --qbo: the day QuickBooks was read for that export (its "as of").
//                                      The run date is never used: an old export run late would outrank newer records (R6-05)
//   --files <files.json>               optional: {"<supplier>|<invoice #>": "<local file>"} for invoices whose file was
//                                      downloaded (Gmail or QuickBooks attachment); the others are listed as "no file"
//   --jobs <supplier-jobs.json>        the owner's job table (default scripts/supplier-jobs.json, kept out of git;
//                                      scripts/supplier-jobs.example.json shows the shape)
//   --paid-through <YYYY-MM-DD>        statement items due on or before this date were paid (A/P sheet: the office paid the
//                                      1–30 bucket 12/02); --paid-on <YYYY-MM-DD> the date to record
//   --projects <projects.json>         [{id, name}]: the Hub projects (checked to exist on --apply); without it --apply
//                                      reads them from the Hub (the sync list ops/hubsync plus changes since)
//   --invoices <invoices.json>         optional: invoices emailed after the statement [{supplier, no, date, due, job, total,
//                                      file}] (one picture or PDF per invoice); added as new unpaid invoices
//   --existing <existing.json>         optional read-only list of the suppliers' invoice records already in the Hub
//                                      [{path, vendor, no}]: the same invoice on the same project is not written again
//   --today <YYYY-MM-DD>               optional: the day the rolling 60 days count back from (default: today). Supplier
//                                      invoices dated more than 60 days back with nothing owed are flagged supplierIgnored
//   --only-flags                       with --apply: write only that flag (set or taken off); no other field, file or roll-up
//   --hub <hub.json>                   optional read-only Hub export {projects:[{id,name}], draws:[{project, status,
//                                      requestedDate}]}: marks the invoices dated after each project's last draw that
//                                      went out (the NEXT draw) and lists those without a file
//   --from-hub                         read projects, draws and existing invoice records live from the Hub (read-only)
//   --jobs hub / --save-jobs <file>    read the job table from the Hub (ops/supplierjobs) / put a local one there
//   --nightly                          the owner-approved nightly run (fail-closed): emailed invoices only, from the Hub's
//                                      job table, merge + skip-unplaced implied; unknown suppliers, placement/payment
//                                      fields in the input, a total that doesn't add up, or a missing --merge = nothing written
//   --merge                            with --apply: add this run's invoices to ops/supplierbills, keep the rest (nightly)
//   --skip-unplaced                    emailed invoices whose job is not in the table are listed ("NEEDS A JOB"), not written
//   (a supplier with "hold" in the job table: its emailed invoices are listed "WAITING ON OWNER", not written;
//    with "paidWhenBought": "<note>", its emailed invoices are recorded paid, $0 owed, with that note)
//   --report <file.md> --preview <file.json>   where the dry-run report / the records it would write go
//
// Reads only: the statement, the pictures, the QuickBooks export (QuickBooks and Gmail are never called from here).
// --apply writes through the sync RPCs (hub_sync_write, version-checked; files via hub_sync_files + storage +
// hub_mark_stored, like scripts/hub-attach.mjs): one record per invoice at projects/<id>/invoices/sup-…, and the
// Unpaid Bills roll-up ops/supplierbills. It never changes a record a person edited (no "set" over a newer version), never
// deletes, and refuses the production project unless SUPPLIER_IMPORT_OWNER_OK=yes (the owner OKs the dry-run report first).
// Budget line (owner decision 5, 2026-12-11; src/hub/budgetlink-core.ts): a NEW record, or one without a line, goes on the
// line of the supplier's ONE accepted proposal on that project (category, estimateId, lineAuto: true; not in the OWN
// hash, so a person can change it). Otherwise it stays in "Not on a line yet": suppliers are never asked about in Needs
// Your Call. The dry run shows the lines when --hub also has {projects: [{id, name, categories}], estimates: [{project, id,
// vendor, status, category}]}; --apply reads the proposals from the Hub itself.
// Env for --apply: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY; the sync key header comes from the proxy (or HUB_SYNC_TOKEN).
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { resolve, basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { BL_CORE_JS } from "../src/hub/budgetlink-core.ts";
const BL = new Function(BL_CORE_JS + "\nreturn BL;")();

export const OPS_PATH = "ops/supplierbills";
const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", pdf: "application/pdf" };
// the fields this import owns on a record; a record whose fields no longer match the hash of our last write was
// changed by a person, and the import leaves it alone
// the money fields of a record: only a newer statement / QuickBooks / paid document changes them (R5)
const MONEY = ["apOn", "apOff", "apAmount", "paidAmount", "paidDate"];
const OWN = ["vendor", "invoiceNo", "invoiceDate", "amount", "dueDate", "dueOverride", "supplierGroup", "rollup", "apOn", "apOff", "apAmount", "apDue", "paidAmount", "paidDate", "drawId", "billStatus"];
const canon = (x) => Array.isArray(x) ? `[${x.map(canon).join(",")}]` : x && typeof x === "object" ? `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canon(x[k])}`).join(",")}}` : JSON.stringify(x);
export const hashOf = (r) => createHash("sha256").update(JSON.stringify(OWN.map((k) => (r && r[k] !== undefined ? r[k] : null)))).digest("hex").slice(0, 16);
/** What a Hub invoice record says is still owed, by the Hub's OWN rule (owedOf in src/hub/page.ts, codex R2-07):
 *  paid in full first (an old apAmount next to a full payment is stale), then off the sheet, then the sheet amount,
 *  else amount − paid. The import never second-guesses a saved record. */
export function savedOwed(have, fallback) {
  if (!have) return fallback;
  const amt = Number(have.amount) || 0, paid = Number(have.paidAmount) || 0;
  if (amt > 0 && paid >= amt - 0.005) return 0;
  if (have.apOff) return 0;
  if (have.apOn && have.apAmount != null) return r2(Number(have.apAmount) || 0);
  return r2(Math.max(0, amt - paid));
}
/** The record id of an invoice. Short numbers keep the id they always had (sup-<supplier>-<number>); a number too
 *  long for the 40-character cut gets a hash of the WHOLE identity, so two long numbers never share a record (R2-01). */
// ---- the money authority model (codex R5, docs/runbooks/supplier-daily.md "Who decides what is owed") ----
// Each invoice (supplier + number) has ONE balance with the date of the document that set it ("seen"):
//  - the date that counts is the document's own date: a statement's as-of date, the QuickBooks read date, an emailed
//    invoice's invoice date. Never the day the import ran (R5-03).
//  - an ORIGINAL invoice (emailed, not marked paid) only ever creates a balance; for an invoice already known it changes
//    nothing, because a bill says nothing about payments made after it (R5-01).
//  - a statement / QuickBooks / paid record changes the balance only if it is NEWER than the one behind the balance;
//    older: "OLDER DOCUMENT"; same date, other balance: "SAME DATE, DIFFERENT BALANCE"; newer but higher than before
//    (a reversed payment or a mistake): "BALANCE WENT UP" — all held for a person, nothing written anywhere (R5-02).
//  - a newer document with the same balance moves the date forward (R5-03).
//  - a person's change in the Hub always wins (checked before this, by supplierHash).
export const seenOf = (x, o = {}) => x.source === "email" ? String(x.date || "") : x.source === "statement" ? String(o.asOf || o.statementDate || "") : String(o.qboDate || o.asOf || "");
/** prior: {owed, seen} known before this document, or null. Returns {act:"accept"|"keep"|"hold", msg?}. */
export function judge(prior, x, seen) {
  if (!prior) return { act: "accept" };
  const owed = Number(x.owed) || 0, was = Number(prior.owed) || 0, ps = String(prior.seen || "");
  if (x.source === "email" && !x.paid) return { act: "keep" };
  if (!seen) return { act: "hold", msg: `NO DATE: ${x.supplier} ${x.no} came in on a document with no date; ${money(was)} on record kept, a person decides` };
  if (ps && seen < ps) return { act: "hold", msg: `OLDER DOCUMENT: ${x.supplier} ${x.no} came in on a document from ${seen}, older than the ${ps} one behind what is owed; kept as it is (${money(was)})` };
  if (ps && seen === ps) return Math.abs(owed - was) < 0.005 ? { act: "keep" }
    : { act: "hold", msg: `SAME DATE, DIFFERENT BALANCE: ${x.supplier} ${x.no} shows ${money(owed)} on a ${seen} document, but ${money(was)} came from another ${ps} document; kept as it is, a person decides` };
  if (owed > was + 0.005) return { act: "hold", msg: `BALANCE WENT UP: ${x.supplier} ${x.no} shows ${money(owed)} on the ${seen} document, more than the ${money(was)} owed before${ps ? " (" + ps + ")" : ""}; kept as it is, a person decides (a reversed payment or a mistake)` };
  return { act: "accept" };
}
export function invoiceId(supplier, no) {
  const whole = String(no).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), base = `sup-${slug(supplier)}-${slug(no)}`;
  return whole.length > 40 ? `${base}-${createHash("sha256").update(`${supplier}|${refKey(no)}`).digest("hex").slice(0, 10)}` : base;
}
/** Same invoice? Supplier and number (ignoring punctuation and case). */
export const sameInvoice = (a, b) => a.supplier === b.supplier && !!refKey(a.no) && refKey(a.no) === refKey(b.no);
/** Two copies of the same invoice that agree (amount, where it goes, date when both have one) are one invoice;
 *  copies that disagree are never merged, and neither is written (R2-02). */
const agree = (a, b) => Math.abs(Number(a.amount) - Number(b.amount)) < 0.005 && (a.project || null) === (b.project || null)
  && (a.project ? true : (a.other || null) === (b.other || null)) && (!a.date || !b.date || a.date === b.date);
const PROD_REF = "owxqtppmlwajfxphromd";
const r2 = (n) => Math.round(n * 100) / 100;
const money = (n) => (n < 0 ? "(" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (n < 0 ? ")" : "");
const num = (s) => { const t = String(s).trim(), neg = /^\(.*\)$/.test(t) || t.startsWith("-"); const v = Number(t.replace(/[(),$\s-]/g, "")); return Number.isFinite(v) ? (neg ? -v : v) : NaN; };
const iso = (mdy) => { const m = /^(\d\d)\/(\d\d)\/(\d\d(?:\d\d)?)$/.exec(String(mdy || "").trim()); if (!m) return ""; const y = m[3].length === 2 ? "20" + m[3] : m[3]; return `${y}-${m[1]}-${m[2]}`; };
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

// ---- 1. the Builders FirstSource statement (pdftotext -layout) ----
const TXN = /^\s*(\d\d\/\d\d\/\d\d)\s+(Invoice|Credit Note|Payment|Debit Note|Finance Charge)\s{2,}(.*?)\s{2,}(?:(\d\d\/\d\d\/\d\d)\s+)?(\(?[\d,]+\.\d\d\)?)\s+(\(?[\d,]+\.\d\d\)?)\s*$/;
/** Page 1's per-job remaining balances, the statement total and aging, and every open item under its job. */
export function parseStatement(text) {
  const lines = String(text).split(/\r?\n/);
  const out = { asOf: "", pageTotals: [], total: NaN, aging: null, items: [], jobTotals: {} };
  const a = /open items as of (\d\d\/\d\d\/\d{4})/.exec(text); if (a) out.asOf = iso(a[1]);
  let i = lines.findIndex((l) => /^\s*Job\s{2,}.*Remaining Balance\s*$/.test(l));
  if (i >= 0) for (i++; i < lines.length; i++) {
    const l = lines[i];
    const t = /^\s*Statement Totals:\s+(\(?[\d,]+\.\d\d\)?)\s*$/.exec(l); if (t) { out.total = num(t[1]); break; }
    const m = /^\s*(\S.*?)\s{2,}(\(?[\d,]+\.\d\d\)?)\s*$/.exec(l); if (m) out.pageTotals.push({ job: m[1].trim(), amount: num(m[2]) });
  }
  const ag = lines.findIndex((l) => /^\s*Value of transactions\s/.test(l)), nn = lines.findIndex((l) => /^\s*No of transactions\s/.test(l));
  if (ag >= 0) {
    const v = lines[ag].replace(/^\s*Value of transactions\s+/, "").trim().split(/\s+/).map(num);
    const c = nn >= 0 ? lines[nn].replace(/^\s*No of transactions\s+/, "").trim().split(/\s+/).map(Number) : [];
    const k = ["current", "d1_30", "d31_60", "d61_90", "d91_120", "d121_150", "d151", "total"];
    out.aging = Object.fromEntries(k.map((x, j) => [x, { amount: v[j], n: c[j] }]));
  }
  let job = "";
  for (const l of lines) {
    if (/Customer Statement Images/.test(l)) continue;   // a picture page between statement pages
    const j = /^Job Reference:\s*(.+?)\s*$/.exec(l); if (j) { job = j[1]; continue; }
    const t = /^Total Owing for Job Reference:\s*(.+?)\s{2,}(\(?[\d,]+\.\d\d\)?)\s*$/.exec(l); if (t) { out.jobTotals[t[1].trim()] = num(t[2]); continue; }
    const m = TXN.exec(l); if (!m || !job) continue;
    const desc = m[3].trim(), inv = /INV#\s*(\w+)/.exec(desc), so = /SO#\s*(\w+)/.exec(desc);
    out.items.push({ job, date: iso(m[1]), type: m[2] === "Invoice" ? "invoice" : m[2] === "Credit Note" ? "credit" : slug(m[2]),
      no: inv ? inv[1] : (desc.split(/[\s,]+/)[0] || ""), so: so ? so[1] : "", due: iso(m[4] || ""), amount: num(m[5]), remaining: num(m[6]) });
  }
  return out;
}
const jobName = (s) => String(s).split(":")[0].trim();
/** An invoice total as printed: a number, or "1,234.50" / "$1,234.50" / "(10.00)" / "-10". Missing or unreadable → null
 *  (never 0: an empty total must not wipe out what is owed). */
export function parseTotal(v) {
  if (typeof v === "number") return Number.isFinite(v) ? r2(v) : null;
  const t = String(v ?? "").trim(); if (!t) return null;
  const m = /^(\()?\s*(-)?\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(\))?$/.exec(t);
  if (!m || (!!m[1] !== !!m[5])) return null;
  const n = Number(m[3].replace(/,/g, "") + (m[4] || "")); return r2(m[1] || m[2] ? -n : n);
}   // "SAMPLE CABIN-1: 200 Sample Rd" → "SAMPLE CABIN-1"

// ---- 2. placing an invoice: the owner's table ----
export function supplierOf(jobs, vendor) {
  for (const s of jobs.suppliers || []) if (new RegExp(s.match, "i").test(String(vendor || ""))) return s.name;
  return null;
}
export function place(rules, job, noJob) {
  const j = String(job || "").trim();
  if (!j) return { project: null, other: noJob || "Shop / no job", flag: null, unplaced: true };
  // every rule that matches must point to the same place; two rules with different places = ask, never pick the first
  const hits = (rules || []).filter((r) => new RegExp(r.match, "i").test(j));
  const dest = [...new Set(hits.map((r) => r.project ? `p:${r.project}` : `o:${r.other || ""}`))];
  if (dest.length > 1) return { project: null, other: noJob || "Shop / no job", flag: `Job "${j}" matches more than one rule (${dest.map((d) => d.slice(2)).join(" / ")})`, unplaced: true };
  if (hits.length) { const r = hits[0]; return { project: r.project || null, other: r.project ? null : (r.other || null), flag: hits.map((h) => h.flag).filter(Boolean)[0] || null, unplaced: false }; }
  return { project: null, other: noJob || "Shop / no job", flag: `Job "${j}" is not in the owner's table`, unplaced: true };
}

// ---- 3. the plan: every invoice, where it goes, what it still owes, its file ----
export function buildPlan(o) {
  const J = o.jobs, items = [], issues = [], recon = [];
  const pics = new Map();   // invoice # → [file, …] (pages in order)
  for (const { map, dir } of o.images || []) {
    for (const [stem, no] of Object.entries(map)) {
      if (stem.startsWith("_")) continue;
      const key = String(no).replace(/^CN/i, ""), f = join(dir, `${stem}.png`);
      if (!pics.has(key)) pics.set(key, []);
      if (!pics.get(key).includes(f)) pics.get(key).push(f);
    }
  }
  const files = o.files || {};
  if (o.statement) {
    const S = o.statement, supplier = "Builders FirstSource";
    for (const it of S.items) {
      const pl = place(J.statementJobs, jobName(it.job), J.noJob);
      const paid = !!(o.paidThrough && it.type === "invoice" && it.due && it.due <= o.paidThrough);
      const oldCredit = it.type === "credit" && !!o.paidThrough;   // credits sit in the old buckets: owner question
      const owed = paid ? 0 : oldCredit ? 0 : it.remaining;
      const flags = [];
      if (pl.flag) flags.push(pl.flag);
      if (oldCredit) flags.push(`Credit ${it.no} ${money(it.remaining)} (${it.date}) left out of what is owed: it is in the statement's 31–60 / 61–90 day buckets; please say if it should come off a job.`);
      const deliv = J.deliveries && J.deliveries[it.no];
      const f = pics.get(it.no) || (files[`${supplier}|${it.no}`] ? [files[`${supplier}|${it.no}`]] : []);
      items.push({ supplier, source: "statement", job: it.job, no: it.no, so: it.so, type: it.type, date: it.date, due: it.due, amount: it.amount,
        remaining: it.remaining, owed: r2(owed), paid, ...pl, flags, delivered: deliv || null, files: f });
    }
    // reconcile: lines per job = the job's total; page 1 per job; all = Statement Totals; unpaid = the Current bucket
    for (const pt of S.pageTotals) {
      const sum = r2(S.items.filter((x) => jobName(x.job) === jobName(pt.job)).reduce((s, x) => s + x.remaining, 0));
      recon.push({ what: `Statement page 1, ${jobName(pt.job)}`, expected: pt.amount, got: sum, ok: Math.abs(sum - pt.amount) < 0.005 });
    }
    const all = r2(S.items.reduce((s, x) => s + x.remaining, 0));
    recon.push({ what: "Statement Totals (page 1)", expected: S.total, got: all, ok: Math.abs(all - S.total) < 0.005 });
    if (o.paidThrough && S.aging) {
      const cur = r2(items.filter((x) => x.source === "statement" && !x.paid && x.type === "invoice").reduce((s, x) => s + x.remaining, 0));
      recon.push({ what: `Still owed = invoices due after ${o.paidThrough} (statement "Current" bucket)`, expected: S.aging.current.amount, got: cur, ok: Math.abs(cur - S.aging.current.amount) < 0.005 });
      const paidSum = r2(items.filter((x) => x.paid).reduce((s, x) => s + x.remaining, 0));
      const cr = r2(items.filter((x) => x.source === "statement" && x.type === "credit").reduce((s, x) => s + x.remaining, 0));
      const old = r2(S.aging.d31_60.amount + S.aging.d61_90.amount);
      recon.push({ what: "Old credits left out = statement \"31 - 60\" + \"61 - 90\" buckets", expected: old, got: cr, ok: Math.abs(cr - old) < 0.005 });
      recon.push({ what: `Paid ${o.paidOn || ""} = invoices due on or before ${o.paidThrough} (statement "1 - 30" bucket)`, expected: S.aging.d1_30.amount, got: paidSum, ok: Math.abs(paidSum - S.aging.d1_30.amount) < 0.005 });
    }
  }
  // invoices emailed after the newest statement (copies downloaded from the supplier's emails): not on the statement
  // yet, so they are new and unpaid; one already on the statement only lends it its file
  const after = [], disp = [];   // disp[i]: what became of emailed invoice i (accepted / rejected / duplicate / quarantined)
  // a rejected invoice keeps its identity (R4-02): if the same supplier + number is already owed, that obligation is
  // held exactly as it is; a rejected copy never settles, lowers or replaces anything
  const rejected = [];
  const reject = (i, msg, amt, who) => { issues.push(msg); disp[i] = { d: "rejected", amt }; if (who && refKey(who.no)) rejected.push({ supplier: who.supplier, no: who.no, why: msg.split(":")[0] }); };
  for (const [i, e] of (o.invoices || []).entries()) {
    const known = supplierOf(J, e.supplier), t0 = parseTotal(e.total);
    if (o.nightly && !known) { reject(i, `UNKNOWN SUPPLIER: "${e.supplier}" #${e.no ?? ""} is not in the job table; not added`, t0); continue; }
    const supplier = known || e.supplier, no = String(e.no ?? "").trim();
    if (!refKey(no)) { reject(i, `NO INVOICE NUMBER: ${supplier} (${e.date || "no date"}) has no readable invoice number; not added`, t0); continue; }
    const total = t0;
    if (total === null) { reject(i, `BAD TOTAL: ${supplier} ${no} total "${e.total ?? ""}" is missing or unreadable; not added (nothing already owed is changed)`, null, { supplier, no }); continue; }
    // nightly: where an invoice goes and whether it is paid come only from the job table (owner rules), never from the input
    if (o.nightly && (e.project !== undefined || e.other !== undefined || e.paid !== undefined || e.paidNote !== undefined || e.paidOn !== undefined)) {
      reject(i, `OVERRIDE REFUSED: ${supplier} ${no} came with project / other / paid fields; the nightly run takes those only from the job table; not added`, total, { supplier, no }); continue; }
    // where it goes: a place the nightly run read off the invoice (e.project / e.other, from the job table, never a guess),
    // else the supplier's one Other jobs place (sc.other: fuel), else the statement job rules on e.job
    const sc = (J.suppliers || []).find((s) => s.name === supplier) || {};
    const pl = e.project ? { project: String(e.project), other: null, flag: null, unplaced: false }
      : e.other ? { project: null, other: String(e.other), flag: null, unplaced: false }
      : sc.other ? { project: null, other: sc.other, flag: null, unplaced: false }
      : place(J.statementJobs, jobName(e.job), J.noJob);
    const amount = total, paid = e.paid === true || (!!sc.paidWhenBought && amount > 0);   // sc.paidWhenBought: the owner says this supplier is paid by card at the counter
    // the same invoice already in this run (a second email, or the statement): one invoice only if the copies agree;
    // copies that disagree (amount, place, date) are both held back for a person, and no file moves between them
    const on = items.find((x) => sameInvoice(x, { supplier, no }));
    if (on) {
      if (agree(on, { amount, project: pl.project, other: pl.other, date: e.date || "" })) {
        if (!on.files.length && e.file) on.files = [e.file];
        (on.inputs = on.inputs || []).push(i); disp[i] = { d: "duplicate", amt: amount }; continue;
      }
      if (!on.skip) issues.push(`CONFLICTING COPIES: ${supplier} ${on.no} (${money(on.amount)}, ${on.project || on.other || "?"}${on.date ? ", " + on.date : ""}) and ${no} (${money(amount)}, ${pl.project || pl.other || "?"}${e.date ? ", " + e.date : ""}) disagree; neither added, a person decides`);
      on.skip = on.skip || "conflicting copies of the same invoice"; (on.conflictInputs = on.conflictInputs || []).push(i); disp[i] = { d: "quarantined", amt: amount }; continue;
    }
    // a supplier on hold (owner question open): its emailed invoices are listed, not written
    if (sc.hold) { reject(i, `WAITING ON OWNER: ${supplier} ${no} (${e.date || "no date"}, ${money(amount)}) not added: ${sc.hold}`, amount, { supplier, no }); continue; }
    // nightly runs (--skip-unplaced): an invoice whose job is not in the table is not written anywhere, only listed
    if (o.skipUnplaced && pl.unplaced) { reject(i, `NEEDS A JOB: ${supplier} ${no} (${e.date || "no date"}, ${money(amount)}) job "${e.job || ""}" is not in the job table; not added`, amount, { supplier, no }); continue; }
    after.push(no);
    const flags = [pl.flag, paid && (e.paidNote || sc.paidWhenBought || "Paid when bought (owner)")].filter(Boolean);
    items.push({ supplier, source: "email", job: e.job || "", no, type: amount < 0 ? "credit" : "invoice", date: e.date || "", due: e.due || "", amount,
      remaining: amount, owed: paid ? 0 : amount, paid, paidOn: paid ? String(e.paidOn || "") : undefined, ...pl, flags, files: e.file ? [e.file] : [], inputs: [i] });
  }
  const qboTot = {};
  for (const b of o.qbo || []) {
    const supplier = supplierOf(J, b.vendor);
    if (!supplier || supplier === "Builders FirstSource") continue;   // Builders FirstSource: the statement, not QuickBooks (owner, 2026-12-09)
    const sc = (J.suppliers || []).find((s) => s.name === supplier) || {};
    // sc.other: every bill of this supplier goes to one Other jobs place (fuel is for all jobs)
    const pl = sc.other ? { project: null, other: sc.other, flag: null, unplaced: false } : place(J.qboJobs, b.job, J.noJob), no = String(b.ref || b.billId);
    const f = files[`${supplier}|${no}`] ? [files[`${supplier}|${no}`]] : [];
    qboTot[supplier] = r2((qboTot[supplier] || 0) + Number(b.open));
    // sc.paidThrough: the owner says bills dated on or before this were paid, though QuickBooks still shows them open
    const paid = !!(sc.paidThrough && Number(b.total) > 0 && b.date && b.date <= sc.paidThrough);
    const flags = pl.flag ? [pl.flag] : [];
    if (paid && sc.paidNote) flags.push(sc.paidNote);
    items.push({ supplier, source: "quickbooks", billId: String(b.billId), vendorInQbo: b.vendor, job: b.job || "", no, type: Number(b.total) < 0 ? "credit" : "invoice",
      date: b.date, due: b.due, amount: Number(b.total), remaining: Number(b.open), owed: paid ? 0 : r2(Number(b.open)), paid, paidOn: paid ? "" : undefined, ...pl,
      flags, memo: b.memo || "", files: f });
  }
  for (const [s, t] of Object.entries(qboTot)) {
    const q = items.filter((x) => x.supplier === s && x.source === "quickbooks");
    const got = r2(q.reduce((a, x) => a + x.remaining, 0)), paidQ = r2(q.filter((x) => x.paid).reduce((a, x) => a + x.remaining, 0));
    recon.push({ what: `QuickBooks open, ${s}`, expected: t, got, ok: Math.abs(got - t) < 0.005 });
    if (paidQ) recon.push({ what: `${s}: still owed = QuickBooks open − bills the owner says are paid (${money(paidQ)})`, expected: r2(t - paidQ),
      got: r2(q.reduce((a, x) => a + x.owed, 0)), ok: Math.abs(r2(t - paidQ) - r2(q.reduce((a, x) => a + x.owed, 0))) < 0.005 });
  }
  const last = lastSentDraws(o.hub), cut = ignoreBefore(o.today);
  for (const x of items) {
    x.id = invoiceId(x.supplier, x.no);
    x.where = x.project || x.other;
    if (!x.files.length) x.noFile = true;
    // "ignore anything past 60 days" (owner 2026-12-09): dated before today − 60 days with nothing owed → hidden and
    // never on a draw. Money still owed is never ignored (listed in the report for the owner instead).
    x.ignored = !!(x.date && x.date < cut && Math.abs(x.owed) < 0.005);
    x.oldOwed = !!(x.date && x.date < cut && Math.abs(x.owed) >= 0.005);
    if (o.hub && x.project) {
      const pid = last.idOf.get(x.project.toLowerCase());
      x.projectId = pid || null;
      x.lastDraw = pid ? (last.date.get(pid) || "") : "";
      // an invoice dated ON the draw day was not on that draw (owner 2026-12-09): it goes on the next one
      x.nextDraw = !!(pid && x.type === "invoice" && !x.ignored && (!x.lastDraw || (x.date && x.date >= x.lastDraw)));
      // dated before the last sent draw = already billed to the client (owner 2026-12-09): the first sent draw after
      // the invoice date covered it; funded → "Billed and Funded", submitted → "Billed and Not Funded". This keeps
      // these invoices off the next draw draft ("billing status says it was already billed").
      if (pid && x.type === "invoice" && !x.nextDraw && x.date) {
        const d = (last.sent.get(pid) || []).find((s) => s.date > x.date);
        if (d) { x.billStatus = d.status === "funded" ? "paid" : "open"; x.billedOn = d.date; }
      }
      const ex = pid && (o.existing || []).find((e) => e.path.split("/")[1] === pid && refKey(e.no) && refKey(e.no) === refKey(x.no) && supplierOf(J, e.vendor) === x.supplier);
      if (ex) { x.existingPath = ex.path; x.id = ex.path.split("/").pop();
        // same number already in the Hub with a different amount: a different or corrected invoice; never overwrite it
        if (typeof ex.amount === "number" && Math.abs(ex.amount - x.amount) >= 0.005 && !x.skip) {
          x.skip = `the Hub record ${ex.path} has a different amount`; issues.push(`AMOUNT DIFFERS: ${x.supplier} ${x.no} is ${money(x.amount)} here but ${money(ex.amount)} at ${ex.path}; not written, a person decides`); }
        // same number with a different known date (R3-03): aging, draws and the 60-day rule depend on it; a person decides
        else if (ex.date && x.date && ex.date !== x.date && !x.skip) {
          x.skip = `the Hub record ${ex.path} has a different date`; issues.push(`DATE DIFFERS: ${x.supplier} ${x.no} is dated ${x.date} here but ${ex.date} at ${ex.path}; not written, a person decides`); } }
      // the same invoice already on ANOTHER project: never a second copy; a person decides where it belongs
      const other = !ex && (o.existing || []).find((e) => e.path.split("/")[1] !== pid && refKey(e.no) === refKey(x.no) && supplierOf(J, e.vendor) === x.supplier);
      if (other) { x.skip = `already in the Hub on another project (${other.path})`; issues.push(`ON ANOTHER PROJECT: ${x.supplier} ${x.no} is already at ${other.path}; not added to ${x.project}`); }
    }
  }
  // a number twice for the same supplier = one record; say so
  const seen = new Map();
  const keyOf = (x) => `${x.supplier}|${refKey(x.no)}`, byId = new Map();
  for (const x of items) { const k = keyOf(x); if (seen.has(k)) {
    const first = seen.get(k);
    if (agree(first, x)) issues.push(`${x.supplier} ${x.no} appears twice (${first.job} and ${x.job}); only the first is used`);
    else if (!first.skip) { first.skip = "conflicting copies of the same invoice"; issues.push(`CONFLICTING COPIES: ${x.supplier} ${first.no} (${money(first.amount)}) and ${x.no} (${money(x.amount)}) disagree; neither added, a person decides`); }
  } else seen.set(k, x); }
  let uniq = items.filter((x, i) => items.findIndex((y) => keyOf(y) === keyOf(x)) === i);
  // two different invoice numbers that end up with the same record id (long numbers cut short): neither is written
  for (const x of uniq) byId.set(x.id, (byId.get(x.id) || 0) + 1);
  for (const x of uniq) if (byId.get(x.id) > 1) { x.skip = `record id ${x.id} is shared with another invoice number`; issues.push(`ID COLLISION: ${x.supplier} ${x.no} shares record id ${x.id} with another invoice; not added`); }
  // emailed invoices, reconciled on their own (R2-05): every invoice that came in ends in exactly one place:
  // accepted (to be written), rejected (an issue says why), duplicate (an agreeing copy) or quarantined (conflict, collision,
  // different amount in the Hub). Counts and money must both add up, or nothing is written.
  if ((o.invoices || []).length) {
    for (const x of items) if (x.source === "email" && x.inputs) disp[x.inputs[0]] = { d: x.skip || !uniq.includes(x) ? "quarantined" : "accepted", amt: x.amount };
    const n = (o.invoices || []).length, by = (d) => disp.filter((v) => v && v.d === d), cnt = { accepted: by("accepted").length, rejected: by("rejected").length, duplicate: by("duplicate").length, quarantined: by("quarantined").length };
    const sumIn = r2((o.invoices || []).reduce((a, e) => a + (parseTotal(e.total) ?? 0), 0)), sumOut = r2(disp.reduce((a, v) => a + (v && v.amt != null ? v.amt : 0), 0));
    const accItems = uniq.filter((x) => x.source === "email" && !x.skip), accSum = r2(accItems.reduce((a, x) => a + x.amount, 0)), accDisp = r2(by("accepted").reduce((a, v) => a + v.amt, 0));
    const placed = cnt.accepted + cnt.rejected + cnt.duplicate + cnt.quarantined;
    recon.push({ what: `Emailed invoices: ${n} in = ${cnt.accepted} added + ${cnt.rejected} not added + ${cnt.duplicate} duplicate copies + ${cnt.quarantined} held for a person (count)`, expected: n, got: placed, ok: placed === n && disp.filter(Boolean).length === n, count: true });
    recon.push({ what: "Emailed invoices: money in = money accounted for", expected: sumIn, got: sumOut, ok: Math.abs(sumIn - sumOut) < 0.005 });
    recon.push({ what: `Emailed invoices added (${accItems.length}) = the ones planned for writing`, expected: accDisp, got: accSum, ok: accItems.length === cnt.accepted && Math.abs(accSum - accDisp) < 0.005 });
  }
  if (o.nightly) uniq = uniq.filter((x) => !x.skip);
  return { items: uniq, recon, issues, rejected };
}

export const IGNORE_DAYS = 60;
/** The first date that is NOT ignored: today (YYYY-MM-DD, default the machine's today) minus 60 days. */
export function ignoreBefore(today) {
  const t = today ? new Date(String(today).slice(0, 10) + "T12:00:00Z") : new Date();
  if (!today) t.setUTCHours(12, 0, 0, 0);
  t.setUTCDate(t.getUTCDate() - IGNORE_DAYS);
  return t.toISOString().slice(0, 10);
}
export const IGNORE_REASON = "Supplier invoice over 60 days old with nothing owed: hidden and never on a draw (owner, 2026-12-09)";
const refKey = (s) => String(s || "").toLowerCase().replace(/[^0-9a-z]/g, "");
const addDays = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** Each Hub project's last draw that went out (status submitted, sent or funded; its requested date), from a
 *  read-only Hub export {projects:[{id,name}], draws:[{project, status, requestedDate}]}. */
export function lastSentDraws(hub) {
  const idOf = new Map(), date = new Map(), sent = new Map();
  for (const p of (hub && hub.projects) || []) idOf.set(String(p.name).toLowerCase(), p.id);
  for (const d of (hub && hub.draws) || []) {
    if (!/^(submitted|sent|funded)$/i.test(String(d.status || ""))) continue;
    const t = String(d.requestedDate || d.sentDate || d.submittedDate || "").slice(0, 10);
    if (!t) continue;
    if (t > (date.get(d.project) || "")) date.set(d.project, t);
    if (!sent.has(d.project)) sent.set(d.project, []);
    sent.get(d.project).push({ date: t, status: String(d.status).toLowerCase() });
  }
  for (const xs of sent.values()) xs.sort((a, b) => a.date.localeCompare(b.date));
  return { idOf, date, sent };
}

/** One row per place (project or Other jobs bucket) per supplier: what is still owed there and how many invoices. */
export function rollups(items) {
  const m = new Map();
  for (const x of items) {
    const k = `${x.where}|${x.supplier}`;
    if (!m.has(k)) m.set(k, { where: x.where, project: x.project, other: x.other, supplier: x.supplier, owed: 0, n: 0, nOpen: 0, noFile: 0, items: [] });
    const g = m.get(k); g.items.push(x); g.n++; g.owed = r2(g.owed + x.owed);
    if (x.owed !== 0) g.nOpen++;
    if (x.noFile && x.owed !== 0) g.noFile++;
  }
  return [...m.values()].sort((a, b) => a.supplier.localeCompare(b.supplier) || b.owed - a.owed);
}

/** Nightly (--merge) runs add to the Unpaid Bills roll-up instead of replacing it: each row (supplier × project or
 *  Other jobs place) keeps the invoices it had, an invoice in this run replaces the one with the same id (or leaves
 *  the row when it is no longer owed), and owed / count are worked out again. Rows nothing is owed on are dropped. */
export function mergeRollup(existing, add, meta = {}) {
  const key = (r) => `${r.supplier}|${r.projectId || ""}|${r.project || ""}`;
  const rows = new Map(), ex = existing && Array.isArray(existing.rows) ? existing.rows : [];
  for (const r of ex) rows.set(key(r), { ...r, items: Array.isArray(r.items) ? r.items.slice() : [] });
  // one invoice = one record: matched by its record path when it has one, else by its id
  // ... and by supplier + number ignoring punctuation (Y-1 = Y1), so an Other jobs invoice imported twice is one (R2-03)
  const inv = (sup, it) => (sup && refKey(it.no) ? `inv:${sup}|${refKey(it.no)}` : null);
  const touched = new Set(), mark = (sup, it) => { if (it.id) touched.add(`id:${it.id}`); if (it.path) touched.add(`path:${it.path}`); const k = inv(sup, it); if (k) touched.add(k); };
  const hit = (sup, it) => (it.id && touched.has(`id:${it.id}`)) || (it.path && touched.has(`path:${it.path}`)) || touched.has(inv(sup, it));
  for (const r of add.rows || []) for (const it of r.allItems || r.items || []) mark(r.supplier, it);
  for (const r of rows.values()) r.items = r.items.filter((it) => !hit(r.supplier, it));   // an invoice lives in one row only
  const added = new Set();
  for (const r of add.rows || []) {
    const k = key(r); if (!rows.has(k)) rows.set(k, { supplier: r.supplier, project: r.project, projectId: r.projectId, other: r.other, owed: 0, n: 0, items: [] });
    const g = rows.get(k);
    for (const it of r.items || []) { const ik = inv(r.supplier, it) || (it.path ? `path:${it.path}` : `id:${it.id}`); if (it.owed !== 0 && !added.has(ik)) { added.add(ik); g.items.push(it); } }
  }
  const out = [];
  for (const r of rows.values()) {
    const { allItems, ...row } = r;
    row.items.sort((p, q) => String(q.date).localeCompare(String(p.date)) || String(p.no).localeCompare(String(q.no), undefined, { numeric: true }));
    row.owed = r2(row.items.reduce((a, it) => a + Number(it.owed || 0), 0)); row.n = row.items.length;
    if (row.owed !== 0 || row.n) out.push(row);
  }
  out.sort((a, b) => a.supplier.localeCompare(b.supplier) || b.owed - a.owed);
  return { asOf: (existing && existing.asOf) || meta.asOf || "", suppliers: [...new Set([...((existing && existing.suppliers) || []), ...out.map((r) => r.supplier)])],
    rows: out, source: { ...((existing && existing.source) || {}), ...(meta.email ? { email: meta.email } : {}) }, importedAt: meta.importedAt || new Date().toISOString() };
}

/** One Unpaid Bills entry's identity: supplier + number ignoring punctuation (Y-1 = Y1), else its record path / id. */
export const entryKey = (supplier, it) => (refKey(it.no) ? `inv:${supplier}|${refKey(it.no)}` : it.path ? `path:${it.path}` : `id:${it.id}`);
/** Every raw entry of the list, grouped by identity (R4-03): nothing is collapsed, so two entries that normalize to the
 *  same identity (A-1 $10 and A1 $20) are both seen, both kept and reported, never silently merged into one. */
const flatRows = (doc) => {
  const m = new Map();
  for (const r of (doc && Array.isArray(doc.rows) ? doc.rows : [])) for (const it of (Array.isArray(r.items) ? r.items : [])) {
    const k = entryKey(r.supplier, it);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push({ row: { supplier: r.supplier, project: r.project, projectId: r.projectId || null, other: !!r.other }, it });
  }
  return m;
};
/** The raw list before any grouping: how many entries and how much is owed (what the written list is reconciled against). */
const rawOf = (doc) => {
  let n = 0, owed = 0;
  for (const r of (doc && Array.isArray(doc.rows) ? doc.rows : [])) for (const it of (Array.isArray(r.items) ? r.items : [])) { n++; owed += Number(it.owed) || 0; }
  return { n, owed: r2(owed) };
};
const sameEntry = (a, b) => !!a && !!b && canon(a.row) === canon(b.row) && canon(a.it) === canon(b.it);

/** THE write rule for the Unpaid Bills list (codex R3-01, R3-02, R4-01…R4-04), for nightly merges and monthly runs alike.
 *  - cur: the list as it is NOW (read again before every write attempt); snap: the list this run read when it started;
 *  - decisions: what THIS run decided, per identity: {kind:"set", row, it} (owed: write it) or {kind:"settle", it}
 *    (the same invoice came in and says nothing is owed). Absence never produces a decision. An entry with no decision
 *    is kept exactly as it is in cur, including entries owing 0.
 *  - a decision is applied only if the entry is unchanged since snap (a person's change wins: CHANGED WHILE IMPORTING),
 *    the identity is on the list at most once (else DUPLICATE ON UNPAID BILLS: every copy kept, a person decides), and
 *    the incoming document is not older than what put the entry there (else OLDER DOCUMENT: kept).
 *  - the result is reconciled against the RAW list (entries and money before any grouping): raw − settled + added, and
 *    raw owed − settled owed + (new − old) of every replaced entry. No change at all → unchanged: true, nothing written. */
export function finalRollup(cur, snap, decisions, meta = {}) {
  const now = flatRows(cur), before = flatRows(snap), raw = rawOf(cur), issues = [], out = [];
  let settledN = 0, settledOwed = 0, added = 0, addedOwed = 0, delta = 0, changed = 0;
  // what came off the list is remembered (doc.settled, by invoice), so a later copy of the original invoice can't put it
  // back (R5-01); the Unpaid Bills page reads rows only
  const paidMemo = { ...((cur && cur.settled) || {}) };
  const memoOf = (supplier, d, it) => ({ supplier, no: it.no, amount: it.amount, seen: (d.it && d.it.seen) || "", why: d.why || "paid" });
  const keep = (es) => { for (const e of es) out.push(e); };
  for (const [k, es] of now) {
    const d = decisions.get(k);
    if (!d || d.kind === "none") { keep(es); continue; }   // "none": an original invoice already known changes nothing (R5-01)
    if (es.length > 1) {
      issues.push(`DUPLICATE ON UNPAID BILLS: ${es[0].row.supplier} ${es.map((e) => `${e.it.no} (${money(Number(e.it.owed) || 0)})`).join(" and ")} read as the same invoice; every copy kept, nothing changed, a person decides`);
      keep(es); continue;
    }
    const e = es[0], b = before.get(k);
    if (!b || b.length !== 1 || !sameEntry(e, b[0])) {
      issues.push(`CHANGED WHILE IMPORTING: ${e.row.supplier} ${e.it.no} on Unpaid Bills was changed by someone else while the import ran (now ${money(Number(e.it.owed) || 0)}, ${e.row.project}); their version kept, a person decides`);
      keep(es); continue;
    }
    if (d.kind === "set" && sameEntry(e, { row: d.row, it: { ...d.it, seen: e.it.seen } })) {   // identical: no change, unless it confirms it on a newer date (R5-03)
      if (d.it.seen && String(d.it.seen) > String(e.it.seen || "")) { out.push({ row: d.row, it: d.it }); changed++; } else keep(es);
      continue;
    }
    if (e.it.seen && d.it && d.it.seen && String(d.it.seen) < String(e.it.seen)) {
      issues.push(`OLDER DOCUMENT: ${e.row.supplier} ${e.it.no} came in on a document from ${d.it.seen}, older than the ${e.it.seen} one behind Unpaid Bills; kept as it is (${money(Number(e.it.owed) || 0)})`);
      keep(es); continue;
    }
    if (d.kind === "settle") { settledN++; settledOwed += Number(e.it.owed) || 0; changed++; paidMemo[k] = memoOf(e.row.supplier, d, e.it); continue; }
    out.push({ row: d.row, it: d.it }); delta += (Number(d.it.owed) || 0) - (Number(e.it.owed) || 0); changed++;
  }
  for (const [k, d] of decisions) {
    if (d.kind === "settle" && !now.has(k)) {   // paid, and not on the list: remember it (once per newer document)
      const m = paidMemo[k], was = snap && snap.settled ? snap.settled[k] : undefined;
      if (m && canon(m) !== canon(was)) continue;   // someone else settled it while this ran: their note stays
      if (!m || String((d.it && d.it.seen) || "") > String(m.seen || "")) { paidMemo[k] = memoOf(d.supplier || (m && m.supplier) || "", d, d.it); changed++; }
      continue;
    }
    if (d.kind !== "set" || now.has(k)) continue;
    // R7-02: the paid memory is only cleared when the invoice really goes back on the list. What someone else settled while
    // this run worked (the list or the memory changed since snap) is theirs and stays, whatever else this run writes.
    const m = paidMemo[k], was = snap && snap.settled ? snap.settled[k] : undefined;
    if (before.has(k)) { issues.push(`CHANGED WHILE IMPORTING: ${d.row.supplier} ${d.it.no} was taken off Unpaid Bills by someone else while the import ran; not put back, a person decides`); continue; }
    if (m && canon(m) !== canon(was)) { issues.push(`CHANGED WHILE IMPORTING: ${d.row.supplier} ${d.it.no} was marked ${m.why || "paid"} by someone else while the import ran; not put back, a person decides`); continue; }
    // settled before this run: only a person's change on the project record can put it back. A newer date is not enough: a
    // record this importer wrote just before someone settled the invoice also looks newer, on the next run
    if (m && !d.byPerson) { issues.push(`SETTLED BEFORE: ${d.row.supplier} ${d.it.no} came off Unpaid Bills (${m.why || "paid"}${m.seen ? ", " + m.seen : ""}) but shows ${money(Number(d.it.owed) || 0)} owed as of ${d.it.seen || "no date"}; not put back, a person decides`); continue; }
    if (m) { issues.push(`PUT BACK: ${d.row.supplier} ${d.it.no} was off Unpaid Bills (${m.why || "paid"}${m.seen ? ", " + m.seen : ""}); a person changed its project record, which shows ${money(Number(d.it.owed) || 0)} owed`); delete paidMemo[k]; }
    out.push({ row: d.row, it: d.it }); added++; addedOwed += Number(d.it.owed) || 0; changed++;
  }
  if (!changed) return { doc: cur, issues, bad: [], total: raw.owed, settled: 0, unchanged: true };
  // rows: one per supplier × place (entries owing 0 that were already there stay: nothing disappears without a decision)
  const rows = new Map();
  for (const { row, it } of out) {
    const rk = `${row.supplier}|${row.projectId || ""}|${row.project || ""}`;
    if (!rows.has(rk)) rows.set(rk, { ...row, owed: 0, n: 0, items: [] });
    rows.get(rk).items.push(it);
  }
  const list = [...rows.values()].map((r) => {
    r.items.sort((p, q) => String(q.date).localeCompare(String(p.date)) || String(p.no).localeCompare(String(q.no), undefined, { numeric: true }));
    r.owed = r2(r.items.reduce((a, it) => a + Number(it.owed || 0), 0)); r.n = r.items.length; return r;
  }).sort((a, b) => a.supplier.localeCompare(b.supplier) || b.owed - a.owed);
  // reconcile against the raw list read just now
  const total = r2(list.reduce((a, r) => a + r.owed, 0)), n = list.reduce((a, r) => a + r.items.length, 0);
  const expectN = raw.n - settledN + added, expectOwed = r2(raw.owed - settledOwed + addedOwed + delta);
  const bad = [];
  if (n !== expectN) bad.push(`${n} entries ≠ ${raw.n} on the list − ${settledN} settled + ${added} added`);
  if (Math.abs(total - expectOwed) >= 0.005) bad.push(`total ${money(total)} ≠ ${money(raw.owed)} on the list − ${money(settledOwed)} settled + ${money(addedOwed)} added + ${money(delta)} changed`);
  const doc = { asOf: meta.asOf != null ? meta.asOf : (cur && cur.asOf) || "", suppliers: [...new Set([...((cur && cur.suppliers) || []), ...(meta.suppliers || []), ...list.map((r) => r.supplier)])],
    rows: list, source: { ...((cur && cur.source) || {}), ...(meta.source || {}) }, importedAt: meta.importedAt || new Date().toISOString(),
    ...(Object.keys(paidMemo).length ? { settled: paidMemo } : {}) };
  return { doc, issues, bad, total, settled: settledN, unchanged: false };
}

// ---- 4. records ----
/** The invoice record for one supplier invoice (money collection; its file is added by the upload step). */
export function recordOf(x, o = {}) {
  const r = {
    id: x.id, vendor: x.supplier, invoiceNo: x.no, invoiceDate: x.date || "", amount: r2(x.amount), dueDate: x.due || "", dueOverride: !!x.due,
    supplierGroup: x.supplier, rollup: true,
    description: x.source === "statement" ? `${x.type === "credit" ? "Credit note" : "Invoice"} on the ${o.statementDate || ""} statement · job ${jobName(x.job)}`.replace("the  statement", "the statement")
      : x.source === "email" ? `Invoice emailed after the ${o.statementDate || ""} statement · job ${jobName(x.job)}`.replace("the  statement", "the statement")
      : `QuickBooks bill${x.job ? " · job " + x.job : ""}`,
    supplierSource: x.source === "statement" ? { kind: "statement", statement: o.statementDate || "", job: jobName(x.job), so: x.so || "" }
      : x.source === "email" ? { kind: "email", job: jobName(x.job) }
      : { kind: "quickbooks", billId: x.billId, vendor: x.vendorInQbo },
    apOn: true, apAmount: r2(x.owed), apDue: x.due || "",
  };
  if (x.paid) { r.paidAmount = r2(x.amount); r.paidDate = x.paidOn !== undefined ? x.paidOn : (o.paidOn || ""); r.apAmount = 0; }
  if (x.type === "credit" && x.owed === 0) { delete r.apOn; delete r.apAmount; delete r.apDue; r.apOff = true; }   // left out: owner question
  const fl = x.billStatus ? [...x.flags, `Billed to the client on the draw sent ${x.billedOn} (dated before it).`] : x.flags;
  if (x.billStatus) r.billStatus = x.billStatus;
  if (x.ignored) { r.supplierIgnored = true; r.supplierIgnoredReason = IGNORE_REASON; r.supplierIgnoredOn = o.today || new Date().toISOString().slice(0, 10); }
  if (fl.length) r.notes = fl.join(" ");
  if (x.delivered) r.supplierSource.deliveredTo = x.delivered;
  if (x.line) Object.assign(r, x.line);   // budget line (only on a record without one: see apply)
  return r;
}

/** The budget line of a supplier invoice: {category, estimateId, lineAuto} when the supplier has exactly ONE accepted
 *  proposal on that project (on a line), else null. EAS Framing never; never a question (suppliers stay unassigned). */
export function lineOf(x, estimates, categories) {
  const r = BL.forBill({ invoice: { vendor: x.supplier, supplierGroup: x.supplier, invoiceNo: x.no, amount: x.amount }, estimates, categories });
  return r.set || null;
}
/** Dry run: x.line for each invoice on a Hub project, from a read-only Hub export ({projects, estimates}). */
export function budgetLines(items, hub) {
  if (!hub || !Array.isArray(hub.estimates)) return 0;
  let n = 0;
  for (const x of items) {
    const p = (hub.projects || []).find((q) => x.project && String(q.name).trim().toLowerCase() === String(x.project).trim().toLowerCase());
    if (!p) continue;
    x.line = lineOf(x, hub.estimates.filter((e) => e.project === p.id), Array.isArray(p.categories) ? p.categories : []);
    if (x.line) { x.lineName = ((p.categories || []).find((c) => c.id === x.line.category) || {}).name || x.line.category; n++; }
  }
  return n;
}

// ---- 5. the dry-run report ----
export function report(plan, o = {}) {
  const R = rollups(plan.items), L = [];
  const sup = [...new Set(plan.items.map((x) => x.supplier))];
  L.push(`# Supplier materials — dry run`, "", `Made ${o.now || new Date().toISOString()} by scripts/supplier-import.mjs. **Nothing was written.**`, "");
  if (o.sources) L.push("Sources: " + o.sources, "");
  if (o.answers) L.push(o.answers, "");
  L.push("## Totals per supplier (still owed)", "", "| Supplier | Still owed | Open invoices | Invoices (all) | Open without a file |", "|---|---:|---:|---:|---:|");
  for (const s of sup) {
    const g = R.filter((r) => r.supplier === s);
    L.push(`| ${s} | ${money(r2(g.reduce((a, r) => a + r.owed, 0)))} | ${g.reduce((a, r) => a + r.nOpen, 0)} | ${g.reduce((a, r) => a + r.n, 0)} | ${g.reduce((a, r) => a + r.noFile, 0)} |`);
  }
  L.push(`| **All** | **${money(r2(R.reduce((a, r) => a + r.owed, 0)))}** | ${R.reduce((a, r) => a + r.nOpen, 0)} | ${R.reduce((a, r) => a + r.n, 0)} | ${R.reduce((a, r) => a + r.noFile, 0)} |`, "");
  L.push("## Per job and supplier", "", "One row per job per supplier, as the Invoices lists and Unpaid Bills will show it.", "",
    "| Job | Hub project | Supplier | Still owed | Open invoices | Invoices (all) |", "|---|---|---|---:|---:|---:|");
  const byWhere = [...R].sort((a, b) => (a.project ? 0 : 1) - (b.project ? 0 : 1) || String(a.where).localeCompare(String(b.where), undefined, { numeric: true }) || a.supplier.localeCompare(b.supplier));
  for (const r of byWhere) {
    const id = r.project && o.projects ? (o.projects.find((p) => p.name === r.project) || {}).id : null;
    L.push(`| ${r.where} | ${r.project ? (id ? `yes (${id})` : "yes") : "no — Other jobs"} | ${r.supplier} | ${money(r.owed)} | ${r.nOpen} | ${r.n} |`);
  }
  if (plan.items.some((x) => x.ignored || x.oldOwed)) {
    const ig = plan.items.filter((x) => x.ignored), oo = plan.items.filter((x) => x.oldOwed);
    L.push("", `## Older than 60 days (before ${o.ignoreBefore || "the cutoff"}): ${ig.length} ignored, ${oo.length} still owed`, "",
      "Owner 2026-12-09: \"ignore anything past 60 days\". Ignored = nothing owed: flagged `supplierIgnored`, hidden from the Invoices lists and never on a draw (nothing deleted). Only invoices on a Hub project are records in the Hub; the others are counted here for completeness.", "",
      "| Job | Hub project | Supplier | Ignored invoices | Their amount |", "|---|---|---|---:|---:|");
    const g = new Map();
    for (const x of ig) { const k = `${x.where}|${x.supplier}`; if (!g.has(k)) g.set(k, { x, n: 0, a: 0 }); const e = g.get(k); e.n++; e.a = r2(e.a + x.amount); }
    for (const { x, n, a } of [...g.values()].sort((a, b) => (a.x.project ? 0 : 1) - (b.x.project ? 0 : 1) || String(a.x.where).localeCompare(String(b.x.where), undefined, { numeric: true }) || a.x.supplier.localeCompare(b.x.supplier)))
      L.push(`| ${x.where} | ${x.project ? "yes (record flagged)" : "no — Other jobs"} | ${x.supplier} | ${n} | ${money(a)} |`);
    const bySup = new Map(); for (const x of ig) bySup.set(x.supplier, (bySup.get(x.supplier) || 0) + 1);
    L.push("", "Per supplier: " + [...bySup].map(([k, v]) => `${k} ${v}`).join(" · ") + ` · records flagged in the Hub: ${ig.filter((x) => x.project).length}`);
    L.push("", `### Older than 60 days but STILL OWED (${oo.length}, ${money(r2(oo.reduce((a, x) => a + x.owed, 0)))}): kept, shown and counted — owner to decide`, "");
    if (!oo.length) L.push("None.");
    for (const x of oo) L.push(`- ${x.supplier} #${x.no} · ${x.date} · amount ${money(x.amount)} · still owed ${money(x.owed)} · ${x.where}`);
  }
  L.push("", "## Reconciliation", "", "| Check | Expected | From the invoices | OK |", "|---|---:|---:|---|");
  for (const c of plan.recon) L.push(`| ${c.what} | ${c.count ? c.expected : money(c.expected)} | ${c.count ? c.got : money(c.got)} | ${c.ok ? "yes" : "**NO**"} |`);
  if (plan.items.some((x) => x.nextDraw !== undefined)) {
    // the invoices that go on each project's NEXT draw need their file (owner 2026-12-09); older ones were already drawn
    const nd = plan.items.filter((x) => x.nextDraw), have = nd.filter((x) => !x.noFile), miss = nd.filter((x) => x.noFile);
    L.push("", `## Next-draw invoices: ${nd.length}, file found for ${have.length}, missing ${miss.length}`, "",
      "Supplier invoices on a Hub project dated on or after the day of that project's last draw that went out (submitted or funded; an invoice dated on the draw day was not on it). Older invoices were already drawn and need no file.", "",
      "| Hub project | Last draw sent | Supplier | Next-draw invoices | With a file | Amount |", "|---|---|---|---:|---:|---:|");
    const g = new Map();
    for (const x of nd) { const k = `${x.project}|${x.supplier}`; if (!g.has(k)) g.set(k, { x, n: 0, f: 0, a: 0 }); const e = g.get(k); e.n++; if (!x.noFile) e.f++; e.a = r2(e.a + x.amount); }
    for (const { x, n, f, a } of [...g.values()].sort((a, b) => a.x.project.localeCompare(b.x.project, undefined, { numeric: true }) || a.x.supplier.localeCompare(b.x.supplier)))
      L.push(`| ${x.project} | ${x.lastDraw || "none yet"} | ${x.supplier} | ${n} | ${f} | ${money(a)} |`);
    L.push("", `### Next-draw invoices with no file found (${miss.length})`, "");
    if (!miss.length) L.push("None.");
    for (const x of miss) L.push(`- ${x.supplier} #${x.no} · ${x.date} · ${money(x.amount)} · ${x.project}${x.source === "quickbooks" ? " (QuickBooks bill " + x.billId + ")" : ""}`);
    // invoices dated in the week up to each project's last draw: on the draw day = next draw, before it = already drawn
    const near = plan.items.filter((x) => x.project && x.lastDraw && x.type === "invoice" && x.date && x.date <= x.lastDraw && x.date >= addDays(x.lastDraw, -7));
    if (near.length) {
      L.push("", "### Invoices dated in the week up to the last draw", "", "| Hub project | Last draw sent | Invoice | Date | Amount | Goes on |", "|---|---|---|---|---:|---|");
      for (const x of near.sort((a, b) => a.project.localeCompare(b.project, undefined, { numeric: true }) || b.date.localeCompare(a.date)))
        L.push(`| ${x.project} | ${x.lastDraw} | ${x.supplier} #${x.no} | ${x.date} | ${money(x.amount)} | ${x.nextDraw ? "next draw (dated on the draw day)" : "already drawn"} |`);
    }
    const reuse = plan.items.filter((x) => x.existingPath);
    if (reuse.length) { L.push("", `### Already in the Hub, not written again (${reuse.length})`, "");
      for (const x of reuse) L.push(`- ${x.supplier} #${x.no} · ${x.date} · ${money(x.amount)} · ${x.project}: existing record ${x.existingPath}`); }
    const billed = plan.items.filter((x) => x.billStatus);
    if (billed.length) L.push("", `Already billed to the client (dated before the project's last sent draw): ${billed.length} invoices, ${money(r2(billed.reduce((a, x) => a + x.amount, 0)))}; they get billing status "${billed.some((x) => x.billStatus === "open") ? "Billed and Funded / Billed and Not Funded" : "Billed and Funded"}" from the draw that covered them, so the next draw draft leaves them off.`);
    const unk = [...new Set(plan.items.filter((x) => x.project && x.projectId === null).map((x) => x.project))];
    if (unk.length) L.push("", "Hub project not found for: " + unk.join(", "));
  }
  const nf = plan.items.filter((x) => x.noFile && x.owed !== 0);
  L.push("", `## Open invoices with no file (${nf.length})`, "");
  if (plan.items.some((x) => x.nextDraw !== undefined)) L.push("Only invoices that go on a project's next draw need their file (owner 2026-12-09); " + (nf.some((x) => x.nextDraw) ? "some below do: see the next-draw list above." : "none of these does (they are on Other jobs or were already drawn)."), "");
  else if (o.noFileNote) L.push(o.noFileNote, "");
  const nfBy = new Map(); for (const x of nf) { const k = x.supplier; if (!nfBy.has(k)) nfBy.set(k, []); nfBy.get(k).push(x); }
  for (const [s, xs] of nfBy) L.push(`- **${s}** (${xs.length}): ` + xs.map((x) => `${x.no}${x.date ? " " + x.date : ""} ${money(x.owed)}`).join(" · "));
  const nfPaid = plan.items.filter((x) => x.noFile && x.owed === 0);
  if (nfPaid.length) L.push("", `Paid or credit items with no picture either (${nfPaid.length}): ` + nfPaid.map((x) => x.no).join(", "));
  const un = plan.items.filter((x) => !x.project);
  L.push("", `## Not placed on a Hub project (${un.length}, ${money(r2(un.reduce((a, x) => a + x.owed, 0)))} still owed)`, "");
  const unBy = new Map(); for (const x of un) { if (!unBy.has(x.where)) unBy.set(x.where, []); unBy.get(x.where).push(x); }
  for (const [w, xs] of unBy) L.push(`- **${w}**: ${xs.length} invoice(s), ${money(r2(xs.reduce((a, x) => a + x.owed, 0)))} owed — ` + xs.map((x) => `${x.supplier} ${x.no}${x.job ? ` (job "${jobName(x.job)}")` : ""}`).slice(0, 40).join(", ") + (xs.length > 40 ? ", …" : ""));
  const fl = [...new Set(plan.items.flatMap((x) => x.flags))].filter((f) => !/^Credit \S+ /.test(f));
  const cr = plan.items.filter((x) => x.type === "credit" && x.source === "statement");
  if (cr.length) { L.push("", `## Old statement credits left out of what is owed (${cr.length}, ${money(r2(cr.reduce((a, x) => a + x.remaining, 0)))})`, "",
    o.creditsNote || "They sit in the statement's 31–60 and 61–90 day buckets. Owner: should any come off a job's balance?", "", "| Credit | Date | Amount | Job | Would go to |", "|---|---|---:|---|---|");
    for (const x of cr) L.push(`| ${x.no} | ${x.date} | ${money(x.remaining)} | ${jobName(x.job)} | ${x.where} |`); }
  L.push("", `## Flags for the owner (${fl.length})`, "");
  for (const f of fl) L.push(`- ${f}`);
  const dl = plan.items.filter((x) => x.delivered);
  if (dl.length) { L.push("", "### Where the MISCELLANEOUS invoices were delivered", "", "| Invoice | Date | Amount | Still owed | Delivered to |", "|---|---|---:|---:|---|");
    for (const x of dl) L.push(`| ${x.no} | ${x.date} | ${money(x.amount)} | ${money(x.owed)} | ${x.delivered} |`); }
  if (plan.items.some((x) => x.line !== undefined)) {
    const on = plan.items.filter((x) => x.line), off = plan.items.filter((x) => x.project && x.line === null);
    L.push("", `## Budget lines (${on.length} set automatically, ${off.length} left in "Not on a line yet")`, "",
      "Set only where the supplier has exactly ONE accepted proposal on that project (owner 2026-12-11); a record a person already put on a line keeps it. Suppliers are never asked about in Needs Your Call.", "");
    for (const x of on) L.push(`- ${x.supplier} #${x.no} · ${x.project} → ${x.lineName || x.line.category} (auto)`);
  }
  if (plan.issues.length) { L.push("", "## Other issues", ""); for (const i of plan.issues) L.push(`- ${i}`); }
  if (o.extra) L.push("", o.extra);
  return L.join("\n") + "\n";
}

// ---- 6. --apply: write through the sync RPCs ----
const FLAG = ["supplierIgnored", "supplierIgnoredReason", "supplierIgnoredOn"];
/** Put the 60-day flag of `want` on `data` (reversible; the first date it was set is kept). */
function flagInto(data, want, have) {
  if (want.supplierIgnored) { if (have && have.supplierIgnored === true && have.supplierIgnoredOn) data.supplierIgnoredOn = have.supplierIgnoredOn; }
  else for (const k of FLAG) delete data[k];
}
export async function apply(plan, o) {
  const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!URL_ || !KEY) throw new Error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY");
  if (URL_.includes(PROD_REF) && process.env.SUPPLIER_IMPORT_OWNER_OK !== "yes")
    throw new Error("this is the production project: the owner must OK the dry-run report first (then SUPPLIER_IMPORT_OWNER_OK=yes)");
  // fail closed for EVERY mode (R4-04): a total that doesn't add up stops the run before any file is uploaded or any
  // record or list is written (monthly, QuickBooks, nightly, flags only)
  const badRecon = (plan.recon || []).filter((c) => !c.ok);
  if (badRecon.length) throw new Error(`a total doesn't add up (${badRecon.map((c) => c.what).join("; ")}); nothing written`);
  if (o.nightly) {   // the owner-approved nightly run only (docs/runbooks/supplier-daily.md)
    if (!o.merge) throw new Error("nightly: --merge is required; nothing written");
    if (plan.items.some((x) => x.source !== "email")) throw new Error("nightly: only emailed invoices are allowed; nothing written");
  }
  const TOKEN = process.env.HUB_SYNC_TOKEN || "proxy-injected";
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": TOKEN };
  const rpc = async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} failed (${r.status}): ${t.slice(0, 300)}`); return t ? JSON.parse(t) : null;
  };
  const cid = await rpc("hub_sync_whoami", {}); if (!cid) throw new Error("the sync key was not accepted");
  // the Hub's projects: the sync's list plus anything changed since
  const state = (await rpc("hub_sync_get", { p_paths: ["ops/hubsync"] }))[0];
  const paths = new Set(o.projects ? o.projects.map((p) => `projects/${p.id}`) : Object.keys(state && state.data && state.data.h || {}).filter((p) => /^projects\/[^/]+$/.test(p)));
  if (!o.projects) for (let seq = Number(state && state.data && state.data.seq) || 0; ;) {
    const rows = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 }); if (!rows.length) break;
    for (const c of rows) if (/^projects\/[^/]+$/.test(c.path) && c.op !== "delete") paths.add(c.path);
    seq = rows[rows.length - 1].seq;
  }
  const projects = [];
  const ps = [...paths];
  for (let i = 0; i < ps.length; i += 400) for (const r of await rpc("hub_sync_get", { p_paths: ps.slice(i, i + 400) })) if (r.version !== -1 && r.data) projects.push({ id: r.path.split("/")[1], name: String(r.data.name || ""), categories: Array.isArray(r.data.categories) ? r.data.categories : [] });
  // a project name shared by two Hub projects is ambiguous: refuse it rather than pick one
  const pid = (name) => { const hs = projects.filter((p) => p.name.trim().toLowerCase() === String(name).trim().toLowerCase()); return hs.length === 1 ? hs[0].id : null; };
  const dupName = (name) => projects.filter((p) => p.name.trim().toLowerCase() === String(name).trim().toLowerCase()).length > 1;
  // budget lines: every Estimates & Proposals record the sync knows of (its list plus changes since), per project
  const estPaths = new Set(Object.keys(state && state.data && state.data.h || {}).filter((p) => /^projects\/[^/]+\/estimates\/[^/]+$/.test(p)));
  for (let seq = Number(state && state.data && state.data.seq) || 0; ;) {
    const rows = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 }); if (!rows.length) break;
    for (const c of rows) if (/^projects\/[^/]+\/estimates\/[^/]+$/.test(c.path)) { if (c.op === "delete") estPaths.delete(c.path); else estPaths.add(c.path); }
    seq = rows[rows.length - 1].seq;
  }
  const estCache = new Map();
  const estimatesOf = async (id) => {
    if (estCache.has(id)) return estCache.get(id);
    const mine = [...estPaths].filter((p) => p.split("/")[1] === id), out = [];
    for (let i = 0; i < mine.length; i += 400) for (const r of await rpc("hub_sync_get", { p_paths: mine.slice(i, i + 400) })) if (r.version !== -1 && r.data) out.push({ ...r.data, id: r.path.split("/")[3] });
    estCache.set(id, out); return out;
  };
  let lined = 0;
  let wrote = 0, same = 0, kept = 0, uploaded = 0, flagged = 0, unflagged = 0; const missing = new Set(), rows = [], held = [];
  const hold = (x, msg) => { x.excluded = true; x.outcome = "held"; held.push(msg); console.log(`issue: ${msg}`); };
  // the Unpaid Bills list as it is now: an invoice already on it (from an earlier night) is the same record only if
  // supplier, number (ignoring punctuation), amount and place all agree (R2-01, R2-03); otherwise it is held for a person
  const [ops0] = o.onlyFlags ? [null] : await rpc("hub_sync_get", { p_paths: [OPS_PATH] });
  const onList = [];
  for (const r of (ops0 && ops0.version !== -1 && ops0.data && Array.isArray(ops0.data.rows) ? ops0.data.rows : []))
    for (const it of r.items || []) onList.push({ ...it, supplier: r.supplier, dest: r.projectId ? `p:${r.projectId}` : `o:${r.project}` });
  for (const x of plan.items) {
    if (x.skip) { x.excluded = true; x.outcome = "held"; continue; }
    const id = x.project ? pid(x.project) : null;
    if (x.project && !id) { missing.add(dupName(x.project) ? `${x.project} (two Hub projects have this name)` : x.project); x.excluded = true; x.outcome = "no project"; continue; }   // never on Unpaid Bills either
    x.projectId = id;
    const dest = id ? `p:${id}` : `o:${x.other}`;
    const prev = onList.filter((it) => sameInvoice(it, x));
    // dates (R3-03): a known date that differs is held; a missing date is filled from what is known, never blanked
    const dPrev = prev.find((it) => it.date && x.date && it.date !== x.date);
    if (dPrev) { hold(x, `DATE DIFFERS: ${x.supplier} ${x.no} is dated ${x.date} here but ${dPrev.date} on Unpaid Bills; not written, a person decides`); continue; }
    if (!x.date) { const k = prev.find((it) => it.date); if (k) x.date = k.date; }
    if (prev.some((it) => it.dest !== dest || Math.abs(Number(it.amount) - x.amount) >= 0.005)) {
      const it = prev.find((v) => v.dest !== dest || Math.abs(Number(v.amount) - x.amount) >= 0.005);
      hold(x, `ALREADY ON UNPAID BILLS DIFFERENTLY: ${x.supplier} ${x.no} (${money(x.amount)}, ${x.project || x.other}) vs ${it.no} (${money(Number(it.amount))}, ${it.dest.slice(2)}); not written, a person decides`); continue;
    }
    if (prev.length && !id) x.id = prev[0].id;   // Other jobs: the same invoice keeps its id, so a rerun replaces it (Y-1 = Y1)
    // money authority (R5): what is known before this document — the list entry, else the paid memory, else (below) the record
    x.seen = seenOf(x, o);
    const memo = ops0 && ops0.version !== -1 && ops0.data && ops0.data.settled ? ops0.data.settled[entryKey(x.supplier, x)] : null;
    const prior0 = prev.length === 1 ? { owed: Number(prev[0].owed) || 0, seen: prev[0].seen || "" } : !prev.length && memo ? { owed: 0, seen: memo.seen || "" } : null;
    const owedIn = x.owed, seenIn = x.seen;
    // judged again from scratch on every attempt (R6-03): nothing from an earlier verdict is carried into the next one
    const verdict = (prior) => {
      x.keep = false; x.owed = owedIn; x.seen = seenIn;
      if (o.onlyFlags) return true;
      const j = judge(prior, x, x.seen);
      if (j.act === "hold") { hold(x, j.msg); return false; }
      if (j.act === "keep") { x.keep = true; x.owed = r2(Number(prior.owed) || 0); x.seen = prior.seen || ""; }
      return true;
    };
    // an invoice with a project record is judged inside the write loop, against the record AND the list (R6-03)
    if (prior0 && !id && !verdict(prior0)) continue;
    if (!id) { x.outcome = "list only"; continue; }
    const path = x.existingPath && x.existingPath.split("/")[1] === id ? x.existingPath : `projects/${id}/invoices/${x.id}`;
    delete x.line;
    if (!o.onlyFlags) x.line = lineOf(x, await estimatesOf(id), (projects.find((p) => p.id === id) || {}).categories || []);
    // Read, check and write the record; if someone else saved it in between (version conflict, R3-02), read it again and
    // check everything again before writing — up to 3 times. A record a person has changed is left to them.
    const upl = [];   // files uploaded for this invoice (once), added to whatever the record holds at write time
    let fin = null;
    for (let attempt = 1; ; attempt++) {
      const [cur] = await rpc("hub_sync_get", { p_paths: [path] });
      const have = cur && cur.version !== -1 ? cur.data : null;
      // a saved record at this path must be THIS invoice (same supplier and number) before anything is changed (R2-01)
      if (have && !(refKey(have.invoiceNo) === refKey(x.no) && (have.vendor === x.supplier || have.supplierGroup === x.supplier))) {
        hold(x, `RECORD BELONGS TO ANOTHER INVOICE: ${path} is ${have.vendor || have.supplierGroup || "?"} ${have.invoiceNo || "?"}, not ${x.supplier} ${x.no}; nothing changed`); fin = "held"; break; }
      if (have && typeof have.amount === "number" && Math.abs(have.amount - x.amount) >= 0.005) {
        hold(x, `AMOUNT DIFFERS: ${x.supplier} ${x.no} is ${money(x.amount)} here but ${money(have.amount)} at ${path}; nothing changed`); fin = "held"; break; }
      // dates (R3-03): a different known date is held; a missing one on either side is not a conflict
      if (have && have.invoiceDate && x.date && have.invoiceDate !== x.date) {
        hold(x, `DATE DIFFERS: ${x.supplier} ${x.no} is dated ${x.date} here but ${have.invoiceDate} at ${path}; nothing changed`); fin = "held"; break; }
      if (have && have.invoiceDate && !x.date) x.date = have.invoiceDate;
      const want = recordOf(x, o);
      if (x.keep && !have) { want.apAmount = r2(x.owed); if (!x.owed) { delete want.apOn; delete want.apAmount; delete want.apDue; want.apOff = true; } }
      // a record a person (or an earlier run) already put on a line keeps it: the line is only filled in, never changed
      if (have && have.category) { delete want.category; delete want.estimateId; delete want.lineAuto; }
      // a person changed our fields in the Hub since our last write (paid it, moved it, edited it): leave it alone
      // R6-04: the person's saved balance is the authority; Unpaid Bills is synced to it (not "nothing changes")
      if (have && have.supplierHash !== hashOf(have)) { kept++; x.path = path; x.att = have.attachments || []; x.keep = false; x.rollSync = true; x.byPerson = true;
        x.owed = savedOwed(have, owedIn); x.seen = have.supplierSeen || ""; x.outcome = "kept"; fin = "kept"; break; }
      // R6-03: what is known = the NEWER of the Unpaid Bills entry (or paid memory) and the saved record (an earlier run can
      // have written the record and stopped before the list). Same date, different balance: the evidence disagrees, held.
      // Checked on every attempt, so a retry after someone else's write is judged against what is saved now.
      const rp = have ? { owed: savedOwed(have, 0), seen: String(have.supplierSeen || "") } : null;
      if (rp && prior0 && rp.seen && rp.seen === String(prior0.seen || "") && Math.abs(rp.owed - (Number(prior0.owed) || 0)) >= 0.005) {
        hold(x, `RECORD AND UNPAID BILLS DISAGREE: ${x.supplier} ${x.no} is ${money(rp.owed)} at ${path} but ${money(Number(prior0.owed) || 0)} on Unpaid Bills, both as of ${rp.seen}; nothing changed, a person decides`); fin = "held"; break; }
      const recAuth = !!rp && (!prior0 || (rp.seen && rp.seen > String(prior0.seen || "")));
      const pr = recAuth ? rp : prior0;
      // the list must follow the record: it differs from it, or it has no entry while the record still owes something
      x.rollSync = !!(recAuth && (prior0 ? (Math.abs(rp.owed - (Number(prior0.owed) || 0)) >= 0.005 || rp.seen !== String(prior0.seen || "")) : rp.owed !== 0));
      if (pr && !verdict(pr)) {
        if (x.rollSync && x.excluded && !(memo && !prev.length && rp.owed)) {   // the incoming document is held, but the list is brought back in line with the newer record
          x.excluded = false; x.keep = false; x.owed = rp.owed; x.seen = rp.seen; x.path = path; x.att = have.attachments || []; x.outcome = "synced"; fin = "synced";
          const m = `REPAIRED: Unpaid Bills for ${x.supplier} ${x.no} set back to the project record (${money(rp.owed)} as of ${rp.seen}); an earlier run stopped before the list was saved`;
          held.push(m); console.log(`issue: ${m}`); break; }
        fin = "held"; break; }
      if (x.keep && have) {   // nothing about the money changes: only a new file is added
        want.supplierSeen = have.supplierSeen;
        for (const k of MONEY) { if (have[k] === undefined) delete want[k]; else want[k] = have[k]; }
      } else if (x.seen) want.supplierSeen = x.seen;
      if (o.onlyFlags) {   // only the 60-day flag: no other field, no file, no roll-up
        if (!have) { if (want.supplierIgnored) missing.add(`${path} (not in the Hub; flag not written)`); x.outcome = "flags"; fin = "none"; break; }
        const data = { ...have }; for (const k of FLAG) if (want[k] !== undefined) data[k] = want[k];
        flagInto(data, want, have);
        if (canon(have) === canon(data)) { same++; x.outcome = "flags"; fin = "flags"; break; }
        try { await rpc("hub_sync_write", { p_path: path, p_op: "set", p_data: data, p_base: Number(cur.version) }); }
        catch (e) { if (attempt < 3 && /version|conflict|409/i.test(e.message)) continue; throw e; }
        wrote++; if (data.supplierIgnored) flagged++; else unflagged++; x.outcome = "flags"; fin = "flags"; break;
      }
      const atts = Array.isArray(have && have.attachments) ? have.attachments.slice() : [];
      if (attempt === 1) for (const f of x.files) {
        if (!existsSync(f)) continue;
        const buf = readFileSync(f), sha = createHash("sha256").update(buf).digest("hex");
        if (atts.some((a) => a && a.sha === sha)) continue;
        const ext = String(f).split(".").pop().toLowerCase(), ct = TYPES[ext];
        if (!ct) { console.log(`skip ${f}: not a png, jpg or pdf`); continue; }
        const fid = randomBytes(16).toString("hex"), name = `${x.supplier} ${x.no}${x.files.length > 1 ? " p" + (x.files.indexOf(f) + 1) : ""}.${ext}`.replace(/[^\w .#-]/g, "");
        await rpc("hub_sync_files", { p_files: [{ id: fid, name, contentType: ct, size: buf.length }] });
        const up = await fetch(`${URL_}/storage/v1/object/hub-files/${cid}/${fid}`, { method: "POST", headers: { apikey: KEY, "x-hub-sync-token": TOKEN, "content-type": ct, "x-upsert": "false" }, body: buf });
        if (!up.ok) throw new Error(`upload failed for ${name}: ${up.status}`);
        await rpc("hub_mark_stored", { p_ids: [fid] });
        upl.push({ id: fid, name, contentType: ct, size: buf.length, kind: "invoice", url: `/_blob/${fid}`, sha, source: x.source === "statement" ? "supplier statement" : "supplier invoice", added: new Date().toISOString(), by: "Claude (supplier import)" });
        uploaded++;
      }
      for (const u of upl) if (!atts.some((a) => a && a.sha === u.sha)) atts.push(u);
      const data = { ...(have || {}), ...want, attachments: atts };
      flagInto(data, want, have);
      data.supplierHash = hashOf(data);
      if (have && canon(have) === canon(data)) { same++; }
      else {
        try { await rpc("hub_sync_write", { p_path: path, p_op: "set", p_data: data, p_base: have ? Number(cur.version) : -1 }); }
        catch (e) { if (attempt < 3 && /version|conflict|409/i.test(e.message)) continue; throw new Error(`${e.message} (${path}; run the same command again)`); }
        wrote++;
      }
      if (!have || canon(have) !== canon(data)) { if (want.category && !(have && have.category)) lined++; }
      x.path = path; x.att = atts; x.outcome = "written"; fin = "written"; break;
    }
    if (fin === "none") continue;
  }
  // every planned invoice has exactly one outcome, or the list is not touched (R2-05: no silent omissions)
  const lost = plan.items.filter((x) => !x.outcome);
  if (lost.length) throw new Error(`${lost.length} invoice(s) ended with no outcome (${lost.map((x) => x.supplier + " " + x.no).join(", ")}); ${OPS_PATH} not written`);
  if (o.onlyFlags) {
    console.log(`apply (flags only): ${wrote} record(s) written (${flagged} flagged as over 60 days, ${unflagged} flag(s) taken off), ${same} unchanged, ${kept} left alone (edited in the Hub); no files, ${OPS_PATH} not written`);
    if (missing.size) console.log(`not written: ${[...missing].join(", ")}`);
    return;
  }
  // the Unpaid Bills list (R3-01, R3-02): this run's decisions per invoice, applied by finalRollup to the list as it is
  // at the moment of writing (read again on every attempt), never to the copy read at the start.
  // THE settlement rule (R4 decision model, docs/runbooks/supplier-daily.md "How a bill comes off"):
  //  - an entry is written ("set") only from a valid incoming record of the SAME invoice (supplier + number);
  //  - it comes off ("settle") only when that same record says nothing is owed: paid (statement paid-through, QuickBooks
  //    paid-through, the owner's paid-when-bought rule, a paid emailed invoice) or 0 left to pay on the statement / bill;
  //  - an invoice missing from a statement, a run, or an import is NEVER settled: absence is not evidence (R4-01, R4-02);
  //  - a rejected copy, two inputs for one identity, or an identity listed twice already: no decision, held for a person.
  const decisions = new Map(), dupIn = new Set(), seen = o.merge ? (o.today || new Date().toISOString().slice(0, 10)) : (o.asOf || o.statementDate || o.qboDate || "");
  for (const g of rollups(plan.items.filter((x) => !x.excluded))) {
    const row = { supplier: g.supplier, project: g.project || g.other, projectId: g.project ? pid(g.project) : null, other: !g.project };
    for (const x of g.items) {
      const a = (x.att || []).find((f) => f && f.kind === "invoice");
      const s1 = x.seen !== undefined ? x.seen : seen;
      const it = { id: x.id, path: x.path || null, no: x.no, date: x.date, due: x.due, amount: r2(x.amount), owed: x.owed, file: a ? a.url : null, fileType: a ? a.contentType : null, ...(s1 ? { seen: s1 } : {}) };
      const k = entryKey(g.supplier, it);
      if (decisions.has(k) || dupIn.has(k)) { dupIn.add(k); continue; }
      // an original invoice already known: the balance stays as it is, unless the list has to follow a newer saved record (R6-03/04)
      if (x.keep && !x.rollSync) { decisions.set(k, { kind: "none" }); continue; }
      decisions.set(k, x.owed !== 0 ? { kind: "set", row, it, ...(x.byPerson ? { byPerson: true } : {}) } : { kind: "settle", it, supplier: g.supplier, why: x.byPerson ? "changed in the Hub by a person" : x.paid ? "paid" : "nothing left to pay" });
    }
  }
  for (const k of dupIn) {
    decisions.delete(k);
    const m = `TWO INPUTS, ONE INVOICE: ${k.slice(4).replace("|", " ")} came in twice in this run under numbers that read the same; nothing changed on Unpaid Bills, a person decides`;
    held.push(m); console.log(`issue: ${m}`);
  }
  for (const r of plan.rejected || []) {
    const k = entryKey(r.supplier, { no: r.no });
    if (decisions.has(k)) decisions.delete(k);
    if (flatRows(ops0 && ops0.version !== -1 ? ops0.data : null).has(k)) {
      const m = `HELD: ${r.supplier} ${r.no} is on Unpaid Bills and a copy came in that was not added (${r.why}); it stays exactly as it is, a person decides`;
      held.push(m); console.log(`issue: ${m}`);
    }
  }
  // monthly: what a supplier's statement no longer lists stays owed (absence is not proof of payment); listed for a person
  if (!o.merge) {
    const covered = new Set(plan.items.map((x) => x.supplier)), inRun = new Set(plan.items.map((x) => entryKey(x.supplier, x)));
    const gone = [...flatRows(ops0 && ops0.version !== -1 ? ops0.data : null)].filter(([k, es]) => covered.has(es[0].row.supplier) && !inRun.has(k));
    if (gone.length) {
      const m = `NOT ON THE STATEMENT: ${gone.length} invoice(s) on Unpaid Bills are not on this statement (${gone.slice(0, 8).map(([, es]) => `${es[0].row.supplier} ${es[0].it.no}`).join(", ")}${gone.length > 8 ? ", …" : ""}); they stay owed until a document shows them paid`;
      held.push(m); console.log(`issue: ${m}`);
    }
  }
  const snap = ops0 && ops0.version !== -1 ? ops0.data : null;
  const meta = o.merge ? { source: { email: o.today || new Date().toISOString().slice(0, 10) } }
    : { asOf: o.asOf || "", suppliers: [...new Set(plan.items.map((x) => x.supplier))], source: { statement: o.statementDate || "", qbo: o.qboDate || "" } };
  // the records are written first and are safe to write again, so a run that stops here is fixed by running it again.
  // A version conflict (someone else saved the list meanwhile): read again, decide again, reconcile again — up to 3 times.
  let fr = null;
  for (let attempt = 1; ; attempt++) {
    const [cur] = await rpc("hub_sync_get", { p_paths: [OPS_PATH] });
    fr = finalRollup(cur && cur.version !== -1 ? cur.data : null, snap, decisions, meta);
    if (fr.bad.length) throw new Error(`${OPS_PATH} does not reconcile (${fr.bad.join("; ")}); invoice records were written, the list was not`);
    if (fr.unchanged) break;   // nothing to change (an empty import, or everything held): the list is not written at all
    try { await rpc("hub_sync_write", { p_path: OPS_PATH, p_op: "set", p_data: fr.doc, p_base: cur && cur.version !== -1 ? Number(cur.version) : -1 }); break; }
    catch (e) { if (attempt >= 3 || !/version|conflict|409/i.test(e.message)) throw new Error(`${e.message} (invoice records were written; run the same command again to finish ${OPS_PATH})`); await new Promise((r) => setTimeout(r, 1500 * attempt)); }
  }
  for (const m of fr.issues) { held.push(m); console.log(`issue: ${m}`); }
  console.log(`apply: ${wrote} record(s) written, ${same} unchanged, ${kept} left alone (edited in the Hub), ${uploaded} file(s) uploaded, ${lined} put on a budget line (one accepted proposal); ${OPS_PATH} ${fr.unchanged ? "unchanged" : o.merge ? "merged (new invoices added, the rest kept)" : "written"} (${money(fr.total)} owed, ${fr.settled} settled)`);
  if (missing.size) console.log(`no Hub project named: ${[...missing].join(", ")}`);
}

// ---- the job table in the Hub (ops/supplierjobs): a nightly session starts from a fresh clone with no local copy ----
export const JOBS_PATH = "ops/supplierjobs";
async function syncRpc() {
  const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!URL_ || !KEY) throw new Error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY");
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  return { URL_, rpc: async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} failed (${r.status}): ${t.slice(0, 300)}`); return t ? JSON.parse(t) : null; } };
}
/** --from-hub: the read-only Hub inputs a nightly run needs, read live: projects, draws (for the next-draw / billed
 *  marks) and every invoice record already there (so an invoice already on a project is never written twice). */
async function readHub() {
  const { rpc } = await syncRpc();
  const st = (await rpc("hub_sync_get", { p_paths: ["ops/hubsync"] }))[0];
  const paths = new Set(Object.keys((st && st.data && st.data.h) || {}));
  for (let seq = Number(st && st.data && st.data.seq) || 0; ;) {
    const rows = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 }); if (!rows.length) break;
    for (const c of rows) { if (c.op === "delete") paths.delete(c.path); else paths.add(c.path); }
    seq = rows[rows.length - 1].seq;
  }
  const want = [...paths].filter((p) => /^projects\/[^/]+(\/(invoices|draws)\/[^/]+)?$/.test(p)), docs = [];
  for (let i = 0; i < want.length; i += 400) for (const r of await rpc("hub_sync_get", { p_paths: want.slice(i, i + 400) })) if (r.version !== -1 && r.data) docs.push(r);
  const hub = { projects: [], draws: [] }, existing = [];
  for (const r of docs) {
    const [, id, kind] = r.path.split("/");
    if (!kind) hub.projects.push({ id, name: String(r.data.name || ""), categories: Array.isArray(r.data.categories) ? r.data.categories : [] });
    else if (kind === "draws") hub.draws.push({ ...r.data, project: id });
    else existing.push({ path: r.path, vendor: String(r.data.vendor || r.data.supplierGroup || ""), no: String(r.data.invoiceNo || ""), ...(typeof r.data.amount === "number" ? { amount: r.data.amount } : {}), date: String(r.data.invoiceDate || "") });
  }
  console.log(`Hub read: ${hub.projects.length} projects, ${hub.draws.length} draws, ${existing.length} invoice records`);
  return { hub, existing };
}

/** --jobs hub: read the table from the Hub, then run as usual. --save-jobs <file>: put a local table into the Hub. */
async function jobsHub(A) {
  const { URL_, rpc } = await syncRpc();
  const [cur] = await rpc("hub_sync_get", { p_paths: [JOBS_PATH] });
  if (A.saveJobs) {
    const t = JSON.parse(readFileSync(A.saveJobs, "utf8"));
    if (!Array.isArray(t.suppliers) || !Array.isArray(t.statementJobs)) throw new Error("not a job table (needs suppliers and statementJobs)");
    if (URL_.includes(PROD_REF) && process.env.SUPPLIER_IMPORT_OWNER_OK !== "yes") throw new Error("production: needs SUPPLIER_IMPORT_OWNER_OK=yes");
    await rpc("hub_sync_write", { p_path: JOBS_PATH, p_op: "set", p_data: { ...t, updatedAt: new Date().toISOString() }, p_base: cur && cur.version !== -1 ? Number(cur.version) : -1 });
    console.log(`${JOBS_PATH} saved (${t.suppliers.length} suppliers, ${t.statementJobs.length} statement jobs)`); return;
  }
  if (!cur || cur.version === -1 || !cur.data) throw new Error(`no job table in the Hub at ${JOBS_PATH} (save one with --save-jobs)`);
  const argv = process.argv.slice(2), i = argv.indexOf("--jobs");   // already checked by main (checkArgs)
  argv.splice(i, 2);
  const B = args(argv); B.jobsJson = cur.data; return mainWith(B);
}

// ---- main ----
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z")) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d;
/** Today in Denver, from this machine's clock. Nothing on the command line changes it; tests pass their own day in. */
export const trustedToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
/** R6-05: a QuickBooks export's authority date is the day it was read, given explicitly; never the day the import runs
 *  (a week-old export processed today would otherwise outrank a newer statement). Not a real date, or later than the
 *  real today (R7-03: never a caller's --today): refused before anything is read or written. */
export function qboAsOf(A, today = trustedToday()) {
  const d = String(A.qboAsOf || "");
  if (!isDay(d)) throw new Error("--qbo needs --qbo-as-of <YYYY-MM-DD>: the day QuickBooks was read for this export (the run date is not used)");
  if (d > today) throw new Error(`--qbo-as-of ${d} is later than today (${today}); check the export date`);
  return d;
}
function args(argv) {
  const o = { images: [], dry: !argv.includes("--apply"), onlyFlags: argv.includes("--only-flags"), merge: argv.includes("--merge"), skipUnplaced: argv.includes("--skip-unplaced"), fromHub: argv.includes("--from-hub"), nightly: argv.includes("--nightly") };
  if (o.nightly) { o.merge = true; o.skipUnplaced = true; }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if (a === "--images") { o.images.push({ map: v }); i++; }
    else if (a === "--imgdir") { o.images[o.images.length - 1].dir = v; i++; }
    else if (/^--(statement|qbo|qbo-as-of|files|jobs|paid-through|paid-on|projects|report|preview|hub|invoices|existing|today|save-jobs)$/.test(a)) { o[a.slice(2).replace(/-(\w)/g, (m, c) => c.toUpperCase())] = v; i++; }
  }
  return o;
}
/** Every flag is checked BEFORE anything runs (R2-06): unknown flags are refused; --save-jobs (owner maintenance) runs
 *  alone; --nightly takes an explicit allowlist and nothing else. R7-03: the dates too, against the real day (a second
 *  argument only tests use), so a bad one stops the run before a file is read or the Hub is asked anything, with
 *  --jobs hub as well. Returns an error message, or "" when fine. */
const VAL = ["--statement", "--qbo", "--qbo-as-of", "--files", "--jobs", "--paid-through", "--paid-on", "--projects", "--report", "--preview", "--hub", "--invoices", "--existing", "--today", "--save-jobs", "--images", "--imgdir"];
const BOOL = ["--apply", "--only-flags", "--merge", "--skip-unplaced", "--from-hub", "--nightly"];
const NIGHTLY_OK = ["--nightly", "--apply", "--jobs", "--from-hub", "--invoices", "--today", "--report"];
export function checkArgs(argv, today = trustedToday()) {
  const seen = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (VAL.includes(a)) { if (argv[i + 1] === undefined || String(argv[i + 1]).startsWith("--")) return `${a} needs a value`; seen.push(a); i++; }
    else if (BOOL.includes(a)) seen.push(a);
    else return `unknown argument ${a}`;
  }
  // a repeated flag would be checked on one value and run on the other
  const twice = seen.find((f, i) => seen.indexOf(f) !== i && f !== "--images" && f !== "--imgdir");
  if (twice) return `${twice} is given twice`;
  const val = (f) => argv[argv.indexOf(f) + 1];
  if (seen.includes("--save-jobs") && seen.length > 1) return "--save-jobs (owner maintenance of the job table) runs on its own, with no other arguments";
  if (seen.includes("--nightly")) {
    const extra = seen.filter((f) => !NIGHTLY_OK.includes(f));
    if (extra.length) return `--nightly does not take ${extra.join(", ")} (allowed: ${NIGHTLY_OK.join(" ")})`;
    if (val("--jobs") !== "hub" || !seen.includes("--from-hub") || !seen.includes("--invoices")) return "--nightly needs --jobs hub --from-hub --invoices <file>";
  }
  if (seen.includes("--qbo")) { try { qboAsOf({ qboAsOf: seen.includes("--qbo-as-of") ? val("--qbo-as-of") : "" }, today); } catch (e) { return e.message; } }
  else if (seen.includes("--qbo-as-of")) return "--qbo-as-of goes with --qbo <file>";
  if (seen.includes("--today")) {
    const d = val("--today");
    if (!isDay(d)) return "--today needs a real date, YYYY-MM-DD";
    // a dry run may look at another day; a real import may not (yesterday is allowed: a nightly run that crosses midnight)
    if (seen.includes("--apply") && d !== today && d !== addDays(today, -1)) return `--today ${d} is not today (${today}); --apply uses the real date`;
  }
  return "";
}
async function main() {
  const bad = checkArgs(process.argv.slice(2)); if (bad) throw new Error(bad);
  const A = args(process.argv.slice(2));
  if (A.jobs === "hub" || A.saveJobs) return jobsHub(A);
  return mainWith(A);
}
async function mainWith(A) {
  const qboDate = A.qbo ? qboAsOf(A) : "";   // before any file or Hub read (R7-03)
  const jobsFile = A.jobs || resolve(dirname(new URL(import.meta.url).pathname), "supplier-jobs.json");
  if (!A.jobsJson && !existsSync(jobsFile)) { console.error(`no job table at ${jobsFile} (see scripts/supplier-jobs.example.json)`); process.exit(1); }
  const jobs = A.jobsJson || JSON.parse(readFileSync(jobsFile, "utf8"));
  let statement = null, statementDate = "";
  if (A.statement) {
    const txt = /\.pdf$/i.test(A.statement) ? execFileSync("pdftotext", ["-layout", A.statement, "-"], { encoding: "utf8", maxBuffer: 64 << 20 }) : readFileSync(A.statement, "utf8");
    statement = parseStatement(txt);
    const g = /(\d\d\/\d\d\/\d{4})\s+\d\d:\d\d:\d\d[AP]M\s+Page 1 of/.exec(txt); statementDate = g ? iso(g[1]) : statement.asOf;
  }
  const images = A.images.map((x) => ({ map: JSON.parse(readFileSync(x.map, "utf8")), dir: resolve(x.dir || dirname(x.map)) }));
  const qbo = A.qbo ? JSON.parse(readFileSync(A.qbo, "utf8")) : [];
  const files = A.files ? JSON.parse(readFileSync(A.files, "utf8")) : {};
  const live = A.fromHub ? await readHub() : null;
  const hub = live ? live.hub : A.hub ? JSON.parse(readFileSync(A.hub, "utf8")) : null;   // read-only Hub export: projects + draws
  const invoices = A.invoices ? JSON.parse(readFileSync(A.invoices, "utf8")) : [];
  const existing = live ? live.existing : A.existing ? JSON.parse(readFileSync(A.existing, "utf8")) : [];   // read-only: invoice records already in the Hub [{path, vendor, no}]
  if (A.nightly && (A.statement || A.qbo || A.paidThrough || A.images.length || A.onlyFlags || !A.fromHub || !A.invoices || !A.jobsJson))
    throw new Error("--nightly takes only --jobs hub --from-hub --invoices <file> (and --today/--report); the monthly statement import is a separate, owner-approved run");
  const plan = buildPlan({ jobs, statement, images, qbo, files, invoices, existing, skipUnplaced: A.skipUnplaced, nightly: A.nightly, paidThrough: A.paidThrough, paidOn: A.paidOn, hub, today: A.today });
  const o = { statementDate, paidOn: A.paidOn, today: A.today, merge: A.merge, nightly: A.nightly, ignoreBefore: ignoreBefore(A.today), onlyFlags: !!A.onlyFlags, asOf: statement ? statement.asOf : "", qboDate   /* the export's own as-of date, given by the person who exported it (R6-05) */, projects: A.projects ? JSON.parse(readFileSync(A.projects, "utf8")) : null,
    creditsNote: jobs.creditsNote, answers: jobs._answers, noFileNote: "Builders FirstSource files are the invoice pictures inside the statements (all open ones found). For QuickBooks bills the file is the bill's attachment in QuickBooks (record keeps the bill id) and, for Ace Hardware, the store's e-mail \"Invoice <number>\" (the QuickBooks memo \"Fwd: Invoice …\" names it). They are not downloaded yet: download them read-only into a folder and list them with --files before --apply, or the records are made without a file and draws say \"No file\".",
    sources: [statement && `Builders FirstSource statement ${statementDate} (open items as of ${statement.asOf})`, qbo.length && `QuickBooks export (${qbo.length} unpaid bills)`, A.paidThrough && `items due on or before ${A.paidThrough} counted as paid ${A.paidOn || ""}`, invoices.length && `${invoices.length} emailed invoice copies`, hub && `Hub draws read-only (${(hub.draws || []).length} draws)`].filter(Boolean).join("; ") };
  const nLines = budgetLines(plan.items, hub); if (hub && hub.estimates) console.log(`budget lines: ${nLines} invoice(s) would go on a line automatically`);
  for (const i of plan.issues) console.log(`issue: ${i}`);
  for (const c of plan.recon) console.log(`${c.ok ? "ok  " : "DIFF"} ${c.what}: expected ${c.count ? c.expected : money(c.expected)}, invoices ${c.count ? c.got : money(c.got)}`);
  if (A.preview) writeFileSync(A.preview, JSON.stringify(plan.items.map((x) => ({ where: x.where, record: recordOf(x, o), files: x.files.map((f) => basename(f)) })), null, 1));
  if (A.report) { writeFileSync(A.report, report(plan, o)); console.log(`report: ${A.report}`); }
  for (const g of rollups(plan.items)) if (g.owed) console.log(`${g.supplier.padEnd(24)} ${String(g.where).padEnd(40)} ${money(g.owed).padStart(12)}  ${g.nOpen} invoice(s)`);
  if (A.dry) { console.log("dry run: nothing written"); return; }
  await apply(plan, o);
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((e) => { console.error(e.message); process.exit(1); });
