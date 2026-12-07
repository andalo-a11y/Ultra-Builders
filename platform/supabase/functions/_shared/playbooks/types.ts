// Provider-neutral inputs and outputs of the Unpaid bills playbook (spec-playbook-unpaid-bills.md).
// Adapters (Gmail, Microsoft Graph, forwarding address; QuickBooks Online, Xero) produce these shapes.
// Money is integer cents. Dates are ISO strings (YYYY-MM-DD or full timestamps).

export type FolderRole = "inbox" | "sent" | "junk" | "trash" | "recoverable" | "archive" | "other";

export type DocKind =
  | "invoice" | "pay_app" | "statement" | "bid" | "receipt" | "change_order" | "lien_waiver"
  | "sales_order" | "photo" | "other" | "unreadable";

/** One attachment (or email body) after classification + extraction. Produced by AI, validated by `validateFinding`. */
export interface DocFinding {
  id: string;                 // stable: sha256 of the file (+ page range for split packages)
  messageId: string;          // RFC 5322 Message-ID (dedupe across mailboxes/forwards)
  receivedAt: string;
  folder: FolderRole;
  fileName: string;
  kind: DocKind;
  vendor: string | null;
  ref: string | null;
  invoiceDate: string | null;
  amountCents: number | null; // pay apps: current payment due
  retainage?: boolean;
  projectHint?: string | null;
  payLink?: string | null;    // only from a real <a href> or a URL printed in the PDF; checked by links.ts; trusted site
  payLinkUnverified?: string | null; // safe-looking link to an unknown site: shown with a warning, never as Pay online
  unreadableReason?: string;
  forwardedToIntakeAt?: string | null; // this document was sent to the accounting intake address at…
  drawLabel?: string | null;  // "Draw 22" when the line came from a client draw package (before MATERIALS)
}

export type AcctBillStatus = "open" | "partial" | "paid" | "void";
export interface AcctBill {
  id: string; vendor: string; ref: string | null; txnDate: string; dueDate: string | null;
  totalCents: number; balanceCents: number; status: AcctBillStatus; createdAt: string; updatedAt: string; memo?: string | null;
}

export type AcctPaymentStatus = "applied" | "unapplied" | "voided";
export interface AcctPayment {
  id: string; vendor: string; ref: string | null; // check number, "Online", "To print", blank…
  date: string; amountCents: number; status: AcctPaymentStatus; memo: string | null; appliedBillIds: string[];
  method?: "check" | "card" | "ach" | "online" | "credit" | "other" | null; // how it went out; null = provider doesn't say
  bankAccount?: string | null;                     // paying bank account id (check numbers repeat across accounts)
}

/** A "payment confirmation / has been paid" email for a payment WE made. */
export interface Confirmation {
  id: string; vendor: string; invoiceRef: string | null; amountCents: number | null; date: string;
  messageId: string; folder: FolderRole;
}

/** A row on the company's unpaid list. */
export interface ListRow {
  id: string; vendor: string; ref: string | null; invoiced: string; due: string | null; amountCents: number;
  status: string; project: string; acctBillId?: string | null; payLink?: string | null; statementLine?: boolean;
  drawLabel?: string | null;               // the client draw this bill was billed on ("Draw 22")
}

/** A client draw seen in email (sent and maybe funded). Read only: the playbook never builds or sends a draw. */
export interface DrawSeen {
  project: string; label: string; sentAt: string;
  funded?: { date: string; messageId: string; words: string } | null; // "FUNDED", "has been funded", "wire"
  internalDraft?: boolean;                 // prepared but not sent to the owner: never changes statuses (E§5)
}

export interface Ignore { scope: "bill" | "vendor"; vendor: string; ref?: string | null; amountCents?: number | null; docId?: string | null }

/** "Keep and stop asking" on a Looks-paid card: suppressed until the evidence signature changes. */
export interface Suppression { cardKey: string; evidenceSig: string }

export interface CompanyRules {
  netDays: number;                       // Ultra 30
  dueFrom?: "received" | "invoice";      // count net days from the day the bill reached us (default) or the date printed on it
  ownCompanyNames: string[];             // the company itself is never a vendor
  payrollVendors: string[];              // Ultra: EAS Framing
  statementVendors: string[];            // Ultra: Builders First Source (+ remit-to Alpine Lumber), Ace Hardware
  excludedVendors: string[];             // always left off (overhead etc.)
  vendorAliases: Array<[string, string]>; // [alias name, canonical name]
  usesIntake: boolean;                   // forwards bills to the accounting intake address
  intakeGraceDays: number;               // 2
  toPrintGraceDays: number;              // 2
  paymentChecksFrom: string;             // Ultra 2026-11-17
  fundedStatus: string;                  // the status that means "billed and funded" (Ultra: paid)
  newDrawOnlyAfterPaid: boolean;         // company answer: earlier draws count as funded (admin 12/02)
}

export interface RunInput {
  today: string;                          // run date in the company's time zone (YYYY-MM-DD), from the system clock
  lastRunAt: string | null;               // end of the last successful run (reverse check window)
  rules: CompanyRules;
  docs: DocFinding[];
  bills: AcctBill[];
  payments: AcctPayment[];
  confirmations: Confirmation[];
  list: ListRow[];
  ignores: Ignore[];
  suppressions: Suppression[];
  draws?: DrawSeen[];
  // CONTRACT: `bills` and `payments` are the company's full stored mirror of accounting (open bills plus every bill and
  // payment of the last 400 days), not just what changed since the last run. A bill missing from `bills` is NOT
  // treated as deleted; only `deletedBills` (from the provider's change feed, last known copy) says that.
  deletedBills?: AcctBill[];
  dismissedChores?: { key: string; text: string }[]; // "Fixed / not a problem" on a chore: quiet until its text changes
}

export type CardKind = "new_bill" | "looks_paid" | "couldnt_read" | "draw_funded";
export interface Card {
  key: string; kind: CardKind; vendor: string; ref: string | null; amountCents: number | null;
  invoiced?: string | null; due?: string | null; projectHint?: string | null; payLink?: string | null;
  payLinkUnverified?: string | null;       // a link to a site that isn't a known payment service or the sender's own: shown with a warning
  why: string; evidence: string[]; evidenceSig?: string; sourceDocIds: string[]; acctBillId?: string | null; rowId?: string;
  rowIds?: string[];                       // draw_funded: exactly the rows to restatus
}

export type ChoreKind =
  | "enter_by_hand" | "amount_differs" | "bid_in_accounting" | "sales_order_in_accounting" | "no_invoice_found"
  | "to_print" | "no_check_number" | "unapplied_payment" | "reused_check_number" | "possible_double_payment"
  | "paid_no_payment" | "open_but_paid_online" | "duplicate_bill" | "possible_duplicate" | "future_date"
  | "zero_bill" | "vanished_bill" | "credit_memo";
export interface Chore { key: string; kind: ChoreKind; vendor: string; ref: string | null; amountCents: number | null; text: string }

export type DocOutcome =
  | "on_list" | "acct_open" | "acct_paid" | "paid_no_bill" | "paid_online" | "not_in_acct" | "waiting_on_intake"
  | "ignored" | "rule_skip" | "not_invoice" | "unreadable" | "duplicate_doc" | "credit" | "maybe_paid";

export interface RunOutput {
  cards: Card[];
  chores: Chore[];
  outcomes: Record<string, DocOutcome>;   // doc id → outcome (every doc accounted for)
  counts: { docs: number; invoices: number; matched: number; notInAcct: number; cards: number; chores: number };
  rejected: { id: string; why: string }[]; // records with unusable dates etc. — left out and reported, never guessed
}
