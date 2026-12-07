// Draws & payments watch (spec-playbooks-next.md §3). Reads draws only: it never builds, changes or sends one.
//  - drawCheck: a sent draw's lines vs the bills received for that job since the previous draw.
//  - paymentCheck: after a draw is funded, is every sub bill in it actually paid?
import type { AcctBill, AcctPayment, CompanyRules, Confirmation } from "./types.ts";
import { canonicalVendor, daysBetween, refKey, vendorKey } from "./text.ts";
import { fmtCents } from "./money.ts";
import { isCheckPayment, matchPayments } from "./payments.ts";

export interface DrawLine { vendor: string; ref: string | null; amountCents: number; kind: "invoice" | "pay_app" | "bid" | "change_order" | "labor" | "other"; coSigned?: boolean | null; page?: number }
export interface DrawCover { hardCostCents: number; feeCents: number; feeNote?: string | null; retainageCents?: number; retainerCreditCents?: number; totalCents: number }
export interface Draw { project: string; label: string; sentAt: string; lines: DrawLine[]; cover?: DrawCover | null; fundedAt?: string | null; number?: number | null }

/** "Draw 23", "Draw #23 (revised)", "Draw 23 R2" → 23. Versions of one draw share a number and never count as "already billed". */
export function drawNumber(d: Pick<Draw, "label" | "number">): number | null {
  if (typeof d.number === "number") return d.number;
  const m = /\bdraw\s*#?\s*(\d{1,4})\b/i.exec(d.label);
  return m ? Number(m[1]) : null;
}
export interface ContractTerms { feePct: number | null; retainagePct: number | null; confirmedBy?: string | null }
export interface Received { vendor: string; ref: string | null; amountCents: number; receivedAt: string; source: string; kind: "invoice" | "pay_app" }

export type DrawIssueKind = "missing" | "duplicate" | "duplicate_other_job" | "wrong_amount" | "not_allowed" | "math";
export interface DrawIssue { kind: DrawIssueKind; vendor: string; ref: string | null; amountCents: number | null; text: string; facts: string[] }

const TOL = 100; // $1

export function drawCheck(draw: Draw, ctx: {
  previous: Draw[];            // earlier draws of THIS job (any version)
  otherJobs: Draw[];           // recent draws of other jobs (same invoice billed twice across jobs)
  received: Received[];        // bills for this job received since the previous draw (email + accounting + list)
  contract: ContractTerms | null;
  rules: Pick<CompanyRules, "payrollVendors" | "ownCompanyNames" | "statementVendors" | "vendorAliases">;
}): DrawIssue[] {
  const aliases = new Map(ctx.rules.vendorAliases.map(([a, c]) => [vendorKey(a), vendorKey(c)]));
  const vk = (v: string) => canonicalVendor(vendorKey(v), aliases);
  const same = (a: { vendor: string; ref: string | null; amountCents: number }, b: { vendor: string; ref: string | null; amountCents: number }) =>
    vk(a.vendor) === vk(b.vendor) && ((!!refKey(a.ref) && refKey(a.ref) === refKey(b.ref)) || (!refKey(a.ref) && !refKey(b.ref) && a.amountCents === b.amountCents));
  const payroll = new Set(ctx.rules.payrollVendors.map(vk));
  const own = new Set(ctx.rules.ownCompanyNames.map(vk));
  const statement = new Set(ctx.rules.statementVendors.map(vk));
  const out: DrawIssue[] = [];
  const label = (l: { vendor: string; ref: string | null; amountCents: number }) => `${l.vendor}${l.ref ? ` ${l.ref}` : ""} ${fmtCents(l.amountCents)}`;

  // Lines: listed twice, already billed, billed on another job, not allowed
  draw.lines.forEach((l, i) => {
    if (draw.lines.findIndex((m) => same(m, l)) !== i) out.push({ kind: "duplicate", vendor: l.vendor, ref: l.ref, amountCents: l.amountCents, text: `${label(l)} is listed twice on ${draw.label}.`, facts: [`${draw.label} page ${l.page ?? "?"}`] });
    const myNo = drawNumber(draw);
    const prev = ctx.previous.find((d) => d.label !== draw.label && !(myNo != null && drawNumber(d) === myNo) && d.lines.some((m) => same(m, l)));
    if (prev) out.push({ kind: "duplicate", vendor: l.vendor, ref: l.ref, amountCents: l.amountCents, text: `${label(l)} was already billed on ${prev.label}.`, facts: [`${prev.label} sent ${prev.sentAt.slice(0, 10)}`] });
    const other = ctx.otherJobs.find((d) => d.project !== draw.project && d.lines.some((m) => same(m, l)));
    if (other) out.push({ kind: "duplicate_other_job", vendor: l.vendor, ref: l.ref, amountCents: l.amountCents, text: `${label(l)} is also on ${other.project} ${other.label}. Which job is it?`, facts: [`${other.project} ${other.label}`] });
    if (l.kind === "bid") out.push({ kind: "not_allowed", vendor: l.vendor, ref: l.ref, amountCents: l.amountCents, text: `${label(l)} is a bid/quote, not an invoice.`, facts: [] });
    if (payroll.has(vk(l.vendor)) && l.kind !== "labor") out.push({ kind: "not_allowed", vendor: l.vendor, ref: l.ref, amountCents: l.amountCents, text: `${label(l)}: ${l.vendor} is your own payroll crew, not a sub bill. Check how it should appear on the draw.`, facts: [] });
    if (own.has(vk(l.vendor)) && l.kind !== "labor") out.push({ kind: "not_allowed", vendor: l.vendor, ref: l.ref, amountCents: l.amountCents, text: `${label(l)} is your own company billed as a sub cost.`, facts: [] });
    if (l.kind === "change_order" && l.coSigned === false) out.push({ kind: "not_allowed", vendor: l.vendor, ref: l.ref, amountCents: l.amountCents, text: `${label(l)} is a change order that isn't signed yet.`, facts: [] });
    const r = ctx.received.find((x) => vk(x.vendor) === vk(l.vendor) && refKey(x.ref) && refKey(x.ref) === refKey(l.ref));
    if (r && Math.abs(r.amountCents - l.amountCents) > TOL) out.push({ kind: "wrong_amount", vendor: l.vendor, ref: l.ref, amountCents: l.amountCents,
      text: `${l.vendor} ${l.ref ?? ""}: the draw says ${fmtCents(l.amountCents)}, the ${r.kind === "pay_app" ? "pay app's current payment due" : "invoice"} says ${fmtCents(r.amountCents)}.`, facts: [r.source] });
  });

  // Missing: received since the previous draw, not in this or any earlier draw (statement vendors are billed by statement)
  for (const r of ctx.received) {
    if (statement.has(vk(r.vendor)) || payroll.has(vk(r.vendor))) continue;
    const onSome = [draw, ...ctx.previous].some((d) => d.lines.some((m) => vk(m.vendor) === vk(r.vendor) &&
      ((refKey(m.ref) && refKey(m.ref) === refKey(r.ref)) || Math.abs(m.amountCents - r.amountCents) <= TOL && !refKey(m.ref))));
    if (!onSome && r.receivedAt.slice(0, 10) <= draw.sentAt.slice(0, 10)) out.push({ kind: "missing", vendor: r.vendor, ref: r.ref, amountCents: r.amountCents,
      text: `${label(r)} came in ${r.receivedAt.slice(0, 10)} and isn't on ${draw.label} or an earlier draw. Add it to the next draw?`, facts: [r.source] });
  }

  // Math on the cover
  const c = draw.cover;
  if (c) {
    const lineSum = draw.lines.reduce((a, l) => a + l.amountCents, 0);
    if (Math.abs(lineSum - c.hardCostCents) > TOL) out.push({ kind: "math", vendor: draw.project, ref: draw.label, amountCents: lineSum - c.hardCostCents,
      text: `The lines add up to ${fmtCents(lineSum)} but the cover says hard costs are ${fmtCents(c.hardCostCents)}.`, facts: [] });
    if (ctx.contract?.feePct != null && c.hardCostCents > 0) {
      const expected = Math.round(c.hardCostCents * ctx.contract.feePct / 100);
      const discounted = /discount/i.test(c.feeNote ?? "");
      if (Math.abs(expected - c.feeCents) > TOL && !discounted) out.push({ kind: "math", vendor: draw.project, ref: draw.label, amountCents: c.feeCents - expected,
        text: `Fee is ${fmtCents(c.feeCents)}; the contract's ${ctx.contract.feePct}% of ${fmtCents(c.hardCostCents)} is ${fmtCents(expected)}.`, facts: ["contract terms"] });
    }
    if (ctx.contract?.retainagePct != null && c.retainageCents != null) {
      const expected = Math.round((c.hardCostCents + c.feeCents) * ctx.contract.retainagePct / 100);
      if (Math.abs(expected - c.retainageCents) > TOL) out.push({ kind: "math", vendor: draw.project, ref: draw.label, amountCents: c.retainageCents - expected,
        text: `Retainage is ${fmtCents(c.retainageCents)}; ${ctx.contract.retainagePct}% would be ${fmtCents(expected)}.`, facts: ["contract terms"] });
    }
    const total = c.hardCostCents + c.feeCents - (c.retainageCents ?? 0) - (c.retainerCreditCents ?? 0);
    if (Math.abs(total - c.totalCents) > TOL) out.push({ kind: "math", vendor: draw.project, ref: draw.label, amountCents: c.totalCents - total,
      text: `Cover total is ${fmtCents(c.totalCents)}; hard costs + fee − retainage − retainer credit = ${fmtCents(total)}.`, facts: [] });
  }
  return out;
}

export type PayBucket = "paid" | "on_hold" | "unpaid" | "paid_twice" | "waiting" | "payroll";
export interface PayLine { vendor: string; ref: string | null; amountCents: number; bucket: PayBucket; evidence: string }

/** After funding: every sub bill on the draw is paid, on hold, or flagged (spec-playbooks-next §3). */
export function paymentCheck(draw: Draw, ctx: {
  today: string; bills: AcctBill[]; payments: AcctPayment[]; confirmations: Confirmation[];
  holds: { vendor: string; ref: string | null }[]; unpaidAfterDays: number;
  paidNotInDraw?: { vendor: string; ref: string | null; amountCents: number; paidOn: string }[];
  rules?: Pick<CompanyRules, "payrollVendors" | "vendorAliases">;
}): { lines: PayLine[]; paidButNotInDraw: { vendor: string; ref: string | null; amountCents: number; paidOn: string }[] } {
  if (!draw.fundedAt) return { lines: [], paidButNotInDraw: [] };
  const aliases = new Map((ctx.rules?.vendorAliases ?? []).map(([a, c]) => [vendorKey(a), vendorKey(c)]));
  const vk = (v: string) => canonicalVendor(vendorKey(v), aliases);
  const payroll = new Set((ctx.rules?.payrollVendors ?? []).map(vk));
  const pm = matchPayments(ctx.bills, ctx.payments, ctx.confirmations, { vk, today: ctx.today });
  const lines: PayLine[] = [];
  for (const l of draw.lines.filter((x) => x.kind === "invoice" || x.kind === "pay_app")) {
    if (payroll.has(vk(l.vendor))) {
      // Owner rule: the payroll crew is our own crew — paid through payroll, never an unpaid sub bill, no waiver needed.
      lines.push({ vendor: l.vendor, ref: l.ref, amountCents: l.amountCents, bucket: "payroll", evidence: "our crew (payroll)" });
      continue;
    }
    const byRef = ctx.bills.find((b) => b.status !== "void" && vk(b.vendor) === vk(l.vendor) && refKey(b.ref) && refKey(b.ref) === refKey(l.ref));
    // No invoice number on the line: fall back to the one bill of that vendor with the exact amount (labelled).
    const byAmt = !byRef && !refKey(l.ref) ? ctx.bills.filter((b) => b.status !== "void" && vk(b.vendor) === vk(l.vendor) && b.totalCents === l.amountCents) : [];
    const bill = byRef ?? (byAmt.length === 1 ? byAmt[0] : undefined);
    const conf = ctx.confirmations.find((c) => vk(c.vendor) === vk(l.vendor) && refKey(c.invoiceRef) && refKey(c.invoiceRef) === refKey(l.ref));
    const pays = bill ? pm.paymentsForBill(bill.id) : [];
    const held = ctx.holds.some((h) => vk(h.vendor) === vk(l.vendor) && refKey(h.ref) === refKey(l.ref));
    const ev = [...pays.map((p) => (p.ref && /^\d{3,6}$/.test(p.ref) ? `check #${p.ref} ${p.date}` : `${p.ref ?? "payment"} ${p.date}`)), ...(conf ? [`online, confirmation ${conf.date}`] : [])];
    let bucket: PayBucket;
    // An "Online" payment in the books and its confirmation email are the SAME payment; a check plus a confirmation,
    // or payments adding up to more than the bill, are not.
    const checks = pays.filter((p) => isCheckPayment(p));
    const payTotal = pays.reduce((a, p) => a + p.amountCents, 0);
    const twice = (conf && checks.length > 0) || (pays.length > 1 && bill != null && payTotal > bill.totalCents + TOL);
    if (twice) bucket = "paid_twice";
    else if (pays.length || conf || (bill && bill.status === "paid")) bucket = "paid";
    else if (held) bucket = "on_hold";
    else bucket = daysBetween(draw.fundedAt, ctx.today) > ctx.unpaidAfterDays ? "unpaid" : "waiting";
    lines.push({ vendor: l.vendor, ref: l.ref, amountCents: l.amountCents, bucket,
      evidence: (byRef || !bill ? "" : "matched by amount (no invoice number); ") +
        (ev.join("; ") || (bill?.status === "paid" ? "marked paid in QuickBooks, no payment found" : held ? "on hold" : `funded ${draw.fundedAt.slice(0, 10)}, not paid`)) });
  }
  return { lines, paidButNotInDraw: ctx.paidNotInDraw ?? [] };
}
