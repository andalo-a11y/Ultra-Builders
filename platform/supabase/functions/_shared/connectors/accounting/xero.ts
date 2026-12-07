// Xero → AcctBill / AcctPayment. Bills are Invoices with Type "ACCPAY". Granular scopes (accounting.invoices.read,
// accounting.payments.read). Xero's terms forbid using API data to train AI models (research/04 §6): we don't.
import type { AcctBill, AcctPayment } from "./types.ts";
import { MoneyError } from "./types.ts";
import { toCents } from "../../playbooks/money.ts";

export interface XeroInvoice {
  InvoiceID: string; Type: string; InvoiceNumber?: string; Reference?: string; Contact?: { Name?: string };
  Date?: string; DateString?: string; DueDateString?: string; Total: number; AmountDue: number; Status: string;
  UpdatedDateUTC?: string;
}
export interface XeroPayment {
  PaymentID: string; Date?: string; Amount: number; Reference?: string; Status: string; IsReconciled?: boolean;
  Invoice?: { InvoiceID: string; Type?: string; Contact?: { Name?: string } };
}

/** "/Date(1796500000000+0000)/" or an ISO string → full ISO timestamp, or "" if unusable (the engine rejects ""). */
export function xeroTime(v?: string): string {
  if (!v) return "";
  const m = v.match(/^\/Date\((-?\d+)/);
  const t = m ? Number(m[1]) : Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) || !v.includes("T") ? v : v + "Z");
  if (!Number.isFinite(t) || t < Date.UTC(1990, 0, 1) || t > Date.UTC(2100, 0, 1)) return "";
  return new Date(t).toISOString();
}
/** Same, as YYYY-MM-DD ("" if unusable). */
export function xeroDate(v?: string): string { return xeroTime(v).slice(0, 10); }
const cents = (v: number, what: string) => { const c = toCents(v); if (c == null) throw new MoneyError(`${what}: ${v}`); return c; };

export function xeroBill(i: XeroInvoice): AcctBill | null {
  if (i.Type !== "ACCPAY") return null;
  if (i.Status === "DRAFT" || i.Status === "SUBMITTED") return null; // not approved yet: like QuickBooks' "For review"
  const total = cents(i.Total, `bill ${i.InvoiceID}`), due = cents(i.AmountDue, `bill ${i.InvoiceID} due`);
  const status: AcctBill["status"] = i.Status === "VOIDED" || i.Status === "DELETED" ? "void" : due <= 0 ? "paid" : due < total ? "partial" : "open";
  const updated = xeroTime(i.UpdatedDateUTC); // full timestamp: a date alone sorts before every time that day
  return {
    id: `xero:${i.InvoiceID}`, vendor: i.Contact?.Name ?? "Unknown vendor", ref: i.InvoiceNumber || i.Reference || null,
    txnDate: xeroDate(i.DateString ?? i.Date), dueDate: i.DueDateString ? xeroDate(i.DueDateString) : null,
    totalCents: total, balanceCents: due, status, createdAt: updated, updatedAt: updated, memo: null,
  };
}

export function xeroPayment(p: XeroPayment): AcctPayment | null {
  // Only payments on bills (ACCPAY). A missing type could be a customer receipt — never count it as paying a vendor.
  if (!p.Invoice || p.Invoice.Type !== "ACCPAY") return null;
  return {
    id: `xero:${p.PaymentID}`, vendor: p.Invoice?.Contact?.Name ?? "Unknown vendor", ref: p.Reference ?? null,
    date: xeroDate(p.Date), amountCents: cents(p.Amount, `payment ${p.PaymentID}`),
    status: p.Status === "DELETED" ? "voided" : "applied",
    memo: p.Reference ?? null, appliedBillIds: [`xero:${p.Invoice.InvoiceID}`], method: null, // Xero doesn't say check vs card
  };
}
