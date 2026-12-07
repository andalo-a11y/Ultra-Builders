// Provider-neutral accounting source (research/playbooks/04 §7.2). Read-only in v1: no code path writes to the books.
import type { AcctBill, AcctPayment } from "../../playbooks/types.ts";
export type { AcctBill, AcctPayment };

export interface AccountingSource {
  provider: "qbo" | "xero" | "qbd";
  /** Bills of any status changed since `since` (ISO), all pages. */
  billsChangedSince(since: string): Promise<AcctBill[]>;
  /** Bill payments dated on/after `from` (YYYY-MM-DD), all pages. */
  billPaymentsFrom(from: string): Promise<AcctPayment[]>;
  /** Ids of bills deleted since `since` (QBO CDC "Deleted"; Xero status DELETED). */
  deletedBillIdsSince(since: string): Promise<string[]>;
}

/** Money from provider JSON numbers/strings; anything not exact to the cent is an error (never rounded silently). */
export class MoneyError extends Error {}
