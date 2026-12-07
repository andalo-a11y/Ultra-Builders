// Unpaid bills reports (spec-playbook-unpaid-bills §6 "Every-bill report", spec-playbooks-next §5 tie-out).
// Pure: numbers come only from list rows and accounting records, summed in cents. Nothing estimated.
import type { AcctBill, AcctPayment, CompanyRules, ListRow } from "./types.ts";
import { canonicalVendor, daysBetween, refKey, vendorKey } from "./text.ts";
import { fmtCents } from "./money.ts";

export interface Group { name: string; totalCents: number; overdueCents: number; rows: (ListRow & { daysLate: number | null })[] }

/** Unpaid list grouped by subcontractor and by project, oldest due first. Aging basis is today (company may change). */
export function unpaidReport(list: ListRow[], today: string, openStatuses = ["open", "unpaid", "billed"]): { bySub: Group[]; byProject: Group[]; totalCents: number; overdueCents: number } {
  const open = list.filter((r) => openStatuses.includes(r.status.toLowerCase()));
  const late = (r: ListRow) => (r.due ? Math.max(0, daysBetween(r.due, today)) || 0 : null);
  const group = (key: (r: ListRow) => string): Group[] => {
    const m = new Map<string, Group>();
    for (const r of open) {
      const k = key(r) || "(none)";
      const g = m.get(k) ?? { name: k, totalCents: 0, overdueCents: 0, rows: [] };
      const d = late(r);
      g.rows.push({ ...r, daysLate: d });
      g.totalCents += r.amountCents;
      if (d && d > 0) g.overdueCents += r.amountCents;
      m.set(k, g);
    }
    for (const g of m.values()) g.rows.sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.vendor.localeCompare(b.vendor));
    return [...m.values()].sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name));
  };
  const bySub = group((r) => r.vendor), byProject = group((r) => r.project);
  return { bySub, byProject, totalCents: open.reduce((a, r) => a + r.amountCents, 0), overdueCents: bySub.reduce((a, g) => a + g.overdueCents, 0) };
}

export interface EveryBillLine { vendor: string; ref: string | null; date: string; amount: string; status: string; paidBy: string }

/** "Every bill + check #" printout: each bill with how it was paid (check #, online date) or "open". */
export function everyBill(bills: AcctBill[], paymentsFor: (billId: string) => AcctPayment[], from: string): EveryBillLine[] {
  return bills.filter((b) => b.status !== "void" && b.txnDate >= from)
    .sort((a, b) => a.vendor.localeCompare(b.vendor) || a.txnDate.localeCompare(b.txnDate))
    .map((b) => {
      const ps = paymentsFor(b.id);
      const paidBy = ps.map((p) => (p.method === "check" || /^\d{3,6}$/.test((p.ref ?? "").replace(/^#/, "")) ? `check #${(p.ref ?? "?").replace(/^#/, "")}` : p.ref ?? p.method ?? "payment") + ` ${p.date.slice(0, 10)}`).join("; ");
      return { vendor: b.vendor, ref: b.ref, date: b.txnDate.slice(0, 10), amount: fmtCents(b.totalCents),
        status: b.status, paidBy: paidBy || (b.status === "paid" ? "marked paid — no payment found" : "open") };
    });
}

export interface TieOut { ok: boolean; appCents: number; acctCents: number; diffCents: number; onlyInApp: ListRow[]; onlyInAcct: AcctBill[]; amountDiffs: { row: ListRow; bill: AcctBill }[] }

/** Weekly check: the app's open bills vs accounting's open bills, to the cent, leaving out statement vendors,
 *  rule vendors and rows marked owner-direct (not in accounting by design). */
export function tieOut(list: ListRow[], bills: AcctBill[], rules: Pick<CompanyRules, "statementVendors" | "payrollVendors" | "ownCompanyNames" | "excludedVendors" | "vendorAliases">, opts: { ownerDirect?: (r: ListRow) => boolean; openStatuses?: string[] } = {}): TieOut {
  const aliases = new Map(rules.vendorAliases.map(([a, c]) => [vendorKey(a), vendorKey(c)]));
  const vk = (v: string) => canonicalVendor(vendorKey(v), aliases);
  const skip = new Set([...rules.statementVendors, ...rules.payrollVendors, ...rules.ownCompanyNames, ...rules.excludedVendors].map(vk));
  const openSt = opts.openStatuses ?? ["open", "unpaid", "billed"];
  const rows = list.filter((r) => openSt.includes(r.status.toLowerCase()) && !r.statementLine && !skip.has(vk(r.vendor)) && !(opts.ownerDirect?.(r)));
  const open = bills.filter((b) => (b.status === "open" || b.status === "partial") && b.balanceCents > 0 && !skip.has(vk(b.vendor)));
  const used = new Set<string>();
  const onlyInApp: ListRow[] = [], amountDiffs: TieOut["amountDiffs"] = [];
  for (const r of rows) {
    const b = open.find((x) => !used.has(x.id) && (x.id === r.acctBillId || (vk(x.vendor) === vk(r.vendor) && !!refKey(r.ref) && refKey(x.ref) === refKey(r.ref))));
    if (!b) { onlyInApp.push(r); continue; }
    used.add(b.id);
    if (b.balanceCents !== r.amountCents) amountDiffs.push({ row: r, bill: b });
  }
  const onlyInAcct = open.filter((b) => !used.has(b.id));
  const appCents = rows.reduce((a, r) => a + r.amountCents, 0), acctCents = open.reduce((a, b) => a + b.balanceCents, 0);
  return { ok: appCents === acctCents && !onlyInApp.length && !onlyInAcct.length && !amountDiffs.length, appCents, acctCents, diffCents: appCents - acctCents, onlyInApp, onlyInAcct, amountDiffs };
}
