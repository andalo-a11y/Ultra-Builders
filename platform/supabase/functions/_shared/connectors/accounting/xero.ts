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

/** "/Date(1796500000000+0000)/" or an ISO string → YYYY-MM-DD */
export function xeroDate(v?: string): string {
  if (!v) return "1970-01-01";
  const m = v.match(/\/Date\((\d+)/);
  return m ? new Date(Number(m[1])).toISOString().slice(0, 10) : v.slice(0, 10);
}
const cents = (v: number, what: string) => { const c = toCents(v); if (c == null) throw new MoneyError(`${what}: ${v}`); return c; };

export function xeroBill(i: XeroInvoice): AcctBill | null {
  if (i.Type !== "ACCPAY") return null;
  if (i.Status === "DRAFT" || i.Status === "SUBMITTED") return null; // not approved yet: like QuickBooks' "For review"
  const total = cents(i.Total, `bill ${i.InvoiceID}`), due = cents(i.AmountDue, `bill ${i.InvoiceID} due`);
  const status: AcctBill["status"] = i.Status === "VOIDED" || i.Status === "DELETED" ? "void" : due <= 0 ? "paid" : due < total ? "partial" : "open";
  const updated = xeroDate(i.UpdatedDateUTC);
  return {
    id: `xero:${i.InvoiceID}`, vendor: i.Contact?.Name ?? "Unknown vendor", ref: i.InvoiceNumber || i.Reference || null,
    txnDate: xeroDate(i.DateString ?? i.Date), dueDate: i.DueDateString ? xeroDate(i.DueDateString) : null,
    totalCents: total, balanceCents: due, status, createdAt: updated, updatedAt: updated, memo: null,
  };
}

export function xeroPayment(p: XeroPayment): AcctPayment | null {
  if (p.Invoice?.Type && p.Invoice.Type !== "ACCPAY") return null;
  return {
    id: `xero:${p.PaymentID}`, vendor: p.Invoice?.Contact?.Name ?? "Unknown vendor", ref: p.Reference ?? null,
    date: xeroDate(p.Date), amountCents: cents(p.Amount, `payment ${p.PaymentID}`),
    status: p.Status === "DELETED" ? "voided" : p.Invoice ? "applied" : "unapplied",
    memo: p.Reference ?? null, appliedBillIds: p.Invoice ? [`xero:${p.Invoice.InvoiceID}`] : [],
  };
}
