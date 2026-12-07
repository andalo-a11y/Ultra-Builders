// Matching accounting payments to bills, and the payment-integrity checks (spec §3.1 matching cascade; R80–R88).
// The cascade mirrors Ultra's aphistory.py (research §8.1), with its known weak spots fixed:
//  - a memo token equal to the payment's own dollar amount is not treated as an invoice number,
//  - UNAPPLIED payments are flagged, not silently matched,
//  - matches made by amount only are marked so people double-check them against the bank statement.
import type { AcctBill, AcctPayment, ChoreKind, CompanyRules, Confirmation } from "./types.ts";
import { daysBetween, refKey } from "./text.ts";
import { fmtCents } from "./money.ts";

export interface Match { payment: AcctPayment; how: "linked" | "memo" | "amount" | "sum"; byAmountOnly: boolean }
export interface PaymentChore { kind: ChoreKind; vendor: string; ref: string | null; amountCents: number | null; text: string }

interface Opts { vk: (name: string) => string; today: string; rules?: Pick<CompanyRules, "paymentChecksFrom" | "toPrintGraceDays"> }

const isCheckNo = (ref: string | null) => !!ref && /^\d{3,6}$/.test(ref.trim());
const isOnline = (ref: string | null) => !!ref && /online/i.test(ref);
const isToPrint = (ref: string | null) => !!ref && /^to ?print$/i.test(ref.trim());

function memoTokens(p: AcctPayment): Set<string> {
  const dollars = String(Math.floor(Math.abs(p.amountCents) / 100));
  const toks = (p.memo ?? "").split(/[\s,;/]+|(?<=#)/).map((t) => refKey(t)).filter((t) => t.length >= 2 && t !== dollars);
  return new Set(toks);
}

export function matchPayments(bills: AcctBill[], payments: AcctPayment[], confirmations: Confirmation[], opts: Opts) {
  const { vk, today } = opts;
  const live = payments.filter((p) => p.status !== "voided" && p.amountCents > 0);
  const byBill = new Map<string, Match[]>();
  const used = new Map<string, number>(); // payment id → cents already assigned
  const add = (b: AcctBill, p: AcctPayment, how: Match["how"]) => {
    byBill.set(b.id, [...(byBill.get(b.id) ?? []), { payment: p, how, byAmountOnly: how === "amount" || how === "sum" }]);
    used.set(p.id, (used.get(p.id) ?? 0) + b.totalCents);
  };
  const unused = (p: AcctPayment) => (used.get(p.id) ?? 0) === 0;
  const sameV = (a: string, b: string) => vk(a) === vk(b) && !!vk(a);
  const paidish = bills.filter((b) => b.status === "paid" || b.status === "partial");

  // (0) links from the accounting system
  for (const p of live) for (const id of p.appliedBillIds) {
    const b = bills.find((x) => x.id === id);
    if (b) add(b, p, "linked");
  }
  // (1) invoice number in the payment memo
  for (const b of paidish) {
    if (byBill.has(b.id)) continue;
    const rk = refKey(b.ref);
    if (rk.length < 2) continue;
    const p = live.find((p) => sameV(p.vendor, b.vendor) && memoTokens(p).has(rk) &&
      (rk.length >= 3 || (daysBetween(b.txnDate, p.date) >= -180 && daysBetween(b.txnDate, p.date) <= 400)));
    if (p) add(b, p, "memo");
  }
  // (2) exact amount, payment not used yet, sensible dates
  for (const b of paidish) {
    if (byBill.has(b.id)) continue;
    const p = live.find((p) => unused(p) && sameV(p.vendor, b.vendor) && p.amountCents === b.totalCents &&
      daysBetween(b.txnDate, p.date) >= -30 && daysBetween(b.txnDate, p.date) <= 400);
    if (p) add(b, p, "amount");
  }
  // (3) one payment for several bills: 2–8 unmatched paid bills of the vendor summing exactly to an unused payment
  for (const p of live) {
    if (!unused(p)) continue;
    const pool = paidish.filter((b) => !byBill.has(b.id) && sameV(b.vendor, p.vendor) && Math.abs(daysBetween(b.txnDate, p.date)) <= 240)
      .sort((a, b) => Math.abs(daysBetween(a.txnDate, p.date)) - Math.abs(daysBetween(b.txnDate, p.date))).slice(0, 18);
    const combo = subsetSum(pool.map((b) => b.totalCents), p.amountCents, 2, 8);
    if (combo) for (const i of combo) add(pool[i], p, "sum");
  }

  const confFor = (b: AcctBill) => confirmations.find((c) => sameV(c.vendor, b.vendor) &&
    ((refKey(c.invoiceRef) && refKey(c.invoiceRef) === refKey(b.ref)) || (c.amountCents != null && c.amountCents === b.totalCents)));

  return {
    paymentsForBill(id: string): AcctPayment[] { return (byBill.get(id) ?? []).map((m) => m.payment); },
    matchesForBill(id: string): Match[] { return byBill.get(id) ?? []; },
    /** A payment that paid an invoice with no bill behind it (checks written straight from Bill Payments, E21). */
    paymentForUnbilled(vendor: string | null, ref: string | null, cents: number | null, _date: string | null): AcctPayment | undefined {
      if (!vendor) return undefined;
      const rk = refKey(ref);
      return live.find((p) => sameV(p.vendor, vendor) && ((rk.length >= 2 && memoTokens(p).has(rk)) || (unused(p) && cents != null && p.amountCents === cents)));
    },
    chores(): PaymentChore[] {
      const from = opts.rules?.paymentChecksFrom ?? "0000-00-00";
      const grace = opts.rules?.toPrintGraceDays ?? 2;
      const out: PaymentChore[] = [];
      const recent = live.filter((p) => p.date.slice(0, 10) >= from);
      for (const p of recent) {
        const amt = fmtCents(p.amountCents);
        if (p.status === "unapplied") {
          out.push({ kind: "unapplied_payment", vendor: p.vendor, ref: p.ref, amountCents: p.amountCents,
            text: `${p.vendor} payment ${p.ref ?? ""} ${amt} on ${p.date.slice(0, 10)} isn't applied to any bill. Apply it in QuickBooks.` });
        }
        if (isToPrint(p.ref)) {
          if (daysBetween(p.date, today) >= grace) out.push({ kind: "to_print", vendor: p.vendor, ref: p.ref, amountCents: p.amountCents,
            text: `${p.vendor} check for ${amt} (${p.date.slice(0, 10)}) still says "To print". Print and mail it.` });
        } else if (!isCheckNo(p.ref) && !isOnline(p.ref)) {
          out.push({ kind: "no_check_number", vendor: p.vendor, ref: p.ref, amountCents: p.amountCents,
            text: `${p.vendor} payment ${amt} on ${p.date.slice(0, 10)} has no check number${p.ref ? ` ("${p.ref}")` : ""}. Confirm it went out.` });
        }
      }
      // reused check numbers: same number on different vendors or dates
      const byNo = new Map<string, AcctPayment[]>();
      for (const p of live) if (isCheckNo(p.ref)) byNo.set(p.ref!.trim(), [...(byNo.get(p.ref!.trim()) ?? []), p]);
      for (const [no, ps] of byNo) {
        const distinct = new Set(ps.map((p) => `${vk(p.vendor)}|${p.date.slice(0, 10)}`));
        if (distinct.size > 1 && ps.some((p) => p.date.slice(0, 10) >= from)) out.push({ kind: "reused_check_number", vendor: ps.map((p) => p.vendor).join(" / "), ref: no, amountCents: null,
          text: `Check #${no} is used on ${ps.length} different payments (${ps.map((p) => `${p.vendor} ${fmtCents(p.amountCents)}`).join(", ")}). Check the bank statement.` });
      }
      for (const b of bills) {
        if (b.status === "void") continue;
        const ms = byBill.get(b.id) ?? [];
        const conf = confFor(b);
        const recentBill = b.updatedAt.slice(0, 10) >= from;
        // check (or To print) + online confirmation for the same invoice → possible double payment (E22, E23)
        const checkish = ms.filter((m) => isCheckNo(m.payment.ref) || isToPrint(m.payment.ref));
        if (conf && checkish.length && recentBill) out.push({ kind: "possible_double_payment", vendor: b.vendor, ref: b.ref, amountCents: b.totalCents,
          text: `${b.vendor} ${b.ref ?? ""} ${fmtCents(b.totalCents)} was paid online (confirmation ${conf.date.slice(0, 10)}) and also has check ${checkish[0].payment.ref}. Possible double payment — don't print or mail that check until you check.` });
        const paidTotal = [...new Set(ms.map((m) => m.payment))].reduce((a, p) => a + Math.min(p.amountCents, b.totalCents), 0);
        if (ms.length > 1 && paidTotal > b.totalCents + 100 && recentBill) out.push({ kind: "possible_double_payment", vendor: b.vendor, ref: b.ref, amountCents: b.totalCents,
          text: `${b.vendor} ${b.ref ?? ""} ${fmtCents(b.totalCents)} has ${ms.length} payments adding up to more than the bill. Possible double payment.` });
        if (b.status === "paid" && b.totalCents > 0 && recentBill && ms.length === 0 && !conf) out.push({ kind: "paid_no_payment", vendor: b.vendor, ref: b.ref, amountCents: b.totalCents,
          text: `${b.vendor} ${b.ref ?? ""} ${fmtCents(b.totalCents)} is marked paid in QuickBooks, but no check or online payment was found.` });
      }
      return out;
    },
  };
}

/** Indices of k (min..max) numbers summing exactly to target, or null. Small pools only (≤ 18). */
export function subsetSum(xs: number[], target: number, min: number, max: number): number[] | null {
  const n = Math.min(xs.length, 18);
  let best: number[] | null = null;
  const pick: number[] = [];
  const go = (i: number, sum: number) => {
    if (best) return;
    if (sum === target && pick.length >= min) { best = [...pick]; return; }
    if (i >= n || pick.length >= max || sum > target) return;
    pick.push(i); go(i + 1, sum + xs[i]); pick.pop();
    go(i + 1, sum);
  };
  go(0, 0);
  return best;
}
