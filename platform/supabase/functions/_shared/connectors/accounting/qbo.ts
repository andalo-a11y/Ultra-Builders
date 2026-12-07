// QuickBooks Online → AcctBill / AcctPayment. Scope: com.intuit.quickbooks.accounting (read used only).
// Lessons from Ultra's runs are handled here, not in prompts: payments link to bills through Line[].LinkedTxn; a check
// waiting to print has PrintStatus "NeedToPrint"; a payment with no linked bill is UNAPPLIED; voided payments are $0.
import type { AcctBill, AcctPayment } from "./types.ts";
import { MoneyError } from "./types.ts";
import { toCents } from "../../playbooks/money.ts";

export interface QboRef { value: string; name?: string }
export interface QboBill {
  Id: string; DocNumber?: string; TxnDate: string; DueDate?: string; TotalAmt: number; Balance: number;
  VendorRef: QboRef; PrivateNote?: string; MetaData?: { CreateTime?: string; LastUpdatedTime?: string }; status?: string;
}
export interface QboBillPayment {
  Id: string; DocNumber?: string; TxnDate: string; TotalAmt: number; VendorRef: QboRef; PrivateNote?: string; PayType?: string;
  CheckPayment?: { PrintStatus?: "NeedToPrint" | "PrintComplete" | "NotSet"; BankAccountRef?: QboRef };
  CreditCardPayment?: { CCAccountRef?: QboRef }; Line?: { Amount: number; LinkedTxn?: { TxnId: string; TxnType: string }[] }[];
  MetaData?: { CreateTime?: string; LastUpdatedTime?: string }; status?: string;
}

const cents = (v: number, what: string) => { const c = toCents(v); if (c == null) throw new MoneyError(`${what}: ${v} is not an exact amount`); return c; };

export function qboBill(b: QboBill): AcctBill {
  const total = cents(b.TotalAmt, `bill ${b.Id} total`), balance = cents(b.Balance, `bill ${b.Id} balance`);
  const status: AcctBill["status"] = b.status === "Deleted" || b.status === "Voided" ? "void"
    : balance <= 0 ? "paid" : balance < total ? "partial" : "open";
  return {
    id: `qbo:${b.Id}`, vendor: b.VendorRef?.name ?? `vendor ${b.VendorRef?.value}`, ref: b.DocNumber ?? null,
    txnDate: b.TxnDate, dueDate: b.DueDate ?? null, totalCents: total, balanceCents: balance, status,
    createdAt: b.MetaData?.CreateTime ?? b.TxnDate, updatedAt: b.MetaData?.LastUpdatedTime ?? b.MetaData?.CreateTime ?? b.TxnDate,
    memo: b.PrivateNote ?? null,
  };
}

export function qboBillPayment(p: QboBillPayment): AcctPayment {
  const amount = cents(p.TotalAmt, `payment ${p.Id}`);
  const linked = (p.Line ?? []).flatMap((l) => (l.LinkedTxn ?? []).filter((t) => t.TxnType === "Bill").map((t) => `qbo:${t.TxnId}`));
  const toPrint = p.CheckPayment?.PrintStatus === "NeedToPrint" && !p.DocNumber;
  return {
    id: `qbo:${p.Id}`, vendor: p.VendorRef?.name ?? `vendor ${p.VendorRef?.value}`,
    ref: toPrint ? "To print" : p.DocNumber ?? (p.PayType === "CreditCard" ? "Card" : null),
    date: p.TxnDate, amountCents: amount,
    status: p.status === "Voided" || p.status === "Deleted" || amount === 0 ? "voided" : linked.length ? "applied" : "unapplied",
    memo: p.PrivateNote ?? null, appliedBillIds: linked,
    method: p.PayType === "Check" ? "check" : p.PayType === "CreditCard" ? "card" : null,
    bankAccount: p.CheckPayment?.BankAccountRef?.value ?? null,
  };
}

/** Query text for the QBO query endpoint. Values are dates we generate, never user text (no injection surface). */
export function qboQuery(entity: "Bill" | "BillPayment", field: "MetaData.LastUpdatedTime" | "TxnDate", from: string, start = 1): string {
  if (!/^\d{4}-\d{2}-\d{2}(T[\d:.+-]+Z?)?$/.test(from)) throw new Error("bad date");
  return `select * from ${entity} where ${field} >= '${from}' startposition ${start} maxresults 1000`;
}
