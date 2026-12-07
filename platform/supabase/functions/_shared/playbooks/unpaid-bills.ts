// Unpaid bills playbook — the rule engine (spec-playbook-unpaid-bills.md §3–§4).
// Pure function: provider-neutral inputs in, cards + QuickBooks chores + per-document outcomes out.
// It never changes the list: rows are added/removed only by a person's tap on a card (spec §4).
import type {
  AcctBill, AcctPayment, Card, Chore, ChoreKind, CompanyRules, Confirmation, DocFinding, DocOutcome, Ignore, ListRow,
  RunInput, RunOutput,
} from "./types.ts";
import { canonicalVendor, daysBetween, refKey, vendorKey } from "./text.ts";
import { fmtCents } from "./money.ts";
import { matchPayments } from "./payments.ts";

const AMOUNT_TOLERANCE = 100; // ±$1.00 between an invoice and its accounting bill (R37)
const INVOICE_KINDS = new Set(["invoice", "pay_app"]);

export function addDays(iso: string, days: number): string {
  const d = new Date(iso.slice(0, 10) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Due = invoice date + company net days, whatever the invoice says; retainage has no due date (R13, R15). */
export function dueDate(invoiceDate: string | null, rules: CompanyRules, retainage = false): string | null {
  if (retainage || !invoiceDate) return null;
  return addDays(invoiceDate, rules.netDays);
}

export function runUnpaidBills(input: RunInput): RunOutput {
  const { rules, today } = input;
  const aliases = new Map(rules.vendorAliases.map(([a, c]) => [vendorKey(a), vendorKey(c)]));
  const vk = (name: string | null | undefined) => canonicalVendor(vendorKey(name), aliases);
  const keyOf = (vendor: string | null, ref: string | null, cents: number | null) => `${vk(vendor)}|${refKey(ref)}|${cents ?? ""}`;

  const set = (names: string[]) => new Set(names.map((n) => vk(n)));
  const own = set(rules.ownCompanyNames), payroll = set(rules.payrollVendors);
  const statement = set(rules.statementVendors), excluded = set(rules.excludedVendors);
  const ruleSkip = (v: string | null) => { const k = vk(v); return own.has(k) || payroll.has(k) || statement.has(k) || excluded.has(k); };

  const vendorIgnored = new Set(input.ignores.filter((i) => i.scope === "vendor").map((i) => vk(i.vendor)));
  const billIgnored = (vendor: string | null, ref: string | null, cents: number | null) =>
    vendorIgnored.has(vk(vendor)) ||
    input.ignores.some((i: Ignore) => i.scope === "bill" && vk(i.vendor) === vk(vendor) && sameRef(i.ref ?? null, ref) &&
      (i.amountCents == null || cents == null || Math.abs(i.amountCents - cents) <= AMOUNT_TOLERANCE));

  // Same bill = same vendor AND same ref AND amount within $1 (spec §3.1). Empty refs never match on ref alone.
  function sameRef(a: string | null, b: string | null) { const ka = refKey(a), kb = refKey(b); return !!ka && ka === kb; }
  const sameBill = (v1: string | null, r1: string | null, c1: number | null, v2: string | null, r2: string | null, c2: number | null) =>
    vk(v1) === vk(v2) && !!vk(v1) && sameRef(r1, r2) && (c1 == null || c2 == null || Math.abs(c1 - c2) <= AMOUNT_TOLERANCE);

  const liveBills = input.bills.filter((b) => b.status !== "void");
  const openBills = liveBills.filter((b) => (b.status === "open" || b.status === "partial") && b.balanceCents > 0);
  const findRow = (v: string | null, r: string | null, c: number | null) =>
    input.list.find((row) => sameBill(row.vendor, row.ref, row.amountCents, v, r, c));
  const findBill = (v: string | null, r: string | null, c: number | null, pool: AcctBill[] = liveBills) =>
    pool.find((b) => sameBill(b.vendor, b.ref, b.totalCents, v, r, c)) ??
    // pay apps are often keyed by app number only ("3", "04") — refKey already normalizes those.
    undefined;
  const findConfirmation = (v: string | null, r: string | null) =>
    input.confirmations.find((c) => vk(c.vendor) === vk(v) && sameRef(c.invoiceRef, r));

  const pm = matchPayments(input.bills, input.payments, input.confirmations, { vk, today, rules });

  const cards = new Map<string, Card>();
  const chores = new Map<string, Chore>();
  const outcomes: Record<string, DocOutcome> = {};
  const addChore = (kind: ChoreKind, vendor: string, ref: string | null, cents: number | null, text: string) => {
    const key = `${kind}:${keyOf(vendor, ref, cents)}`;
    if (!chores.has(key)) chores.set(key, { key, kind, vendor, ref, amountCents: cents, text });
  };
  const money = (c: number | null) => (c == null ? "" : ` ${fmtCents(c)}`);
  const label = (vendor: string, ref: string | null, cents: number | null) => `${vendor}${ref ? ` ${ref}` : ""}${money(cents)}`;

  // ---------- 1. Every document from email (RULE #1: every invoice is accounted for) ----------
  const seenDocKeys = new Map<string, string>(); // vendor|ref|cents → first doc id (vendor re-sends, forwards twice: E33, E34)
  const docsNewestFirst = [...input.docs].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  for (const d of docsNewestFirst) {
    if (d.kind === "unreadable") {
      outcomes[d.id] = "unreadable";
      const key = `couldnt_read:${d.id}`;
      cards.set(key, {
        key, kind: "couldnt_read", vendor: d.vendor ?? "Unknown sender", ref: null, amountCents: null,
        why: `Couldn't open ${d.fileName}: ${d.unreadableReason ?? "unknown reason"}. Please look at it.`,
        evidence: [`email ${d.receivedAt.slice(0, 10)}`], sourceDocIds: [d.id],
      });
      continue;
    }
    if (d.kind === "bid" || d.kind === "sales_order") {
      // Never a payable (R7, R54) — but if accounting turned it into a bill, that's a chore.
      const b = findBill(d.vendor, d.ref, d.amountCents, openBills);
      if (b) addChore(d.kind === "bid" ? "bid_in_accounting" : "sales_order_in_accounting", b.vendor, b.ref, b.totalCents,
        `${label(b.vendor, b.ref, b.totalCents)} is a ${d.kind === "bid" ? "bid/quote" : "sales order"}, not an invoice, but it is a bill in QuickBooks. Delete or fix it there.`);
      outcomes[d.id] = "not_invoice";
      continue;
    }
    if (!INVOICE_KINDS.has(d.kind) || d.amountCents === 0) { outcomes[d.id] = "not_invoice"; continue; } // R8
    if (ruleSkip(d.vendor)) { outcomes[d.id] = "rule_skip"; continue; }
    if (d.amountCents == null || !d.vendor) {
      outcomes[d.id] = "unreadable";
      const key = `couldnt_read:${d.id}`;
      cards.set(key, {
        key, kind: "couldnt_read", vendor: d.vendor ?? "Unknown sender", ref: d.ref, amountCents: null,
        why: `${d.fileName} looks like ${d.kind === "pay_app" ? "a pay app" : "an invoice"} but the ${!d.vendor ? "vendor" : "amount"} couldn't be read. Please look at it.`,
        evidence: [`email ${d.receivedAt.slice(0, 10)}`], sourceDocIds: [d.id],
      });
      continue;
    }
    const dk = keyOf(d.vendor, d.ref, d.amountCents);
    if (seenDocKeys.has(dk)) { outcomes[d.id] = "duplicate_doc"; attachDoc(cards, dk, d.id); continue; }
    seenDocKeys.set(dk, d.id);
    if (billIgnored(d.vendor, d.ref, d.amountCents)) { outcomes[d.id] = "ignored"; continue; }

    const bill = findBill(d.vendor, d.ref, d.amountCents);
    if (bill && bill.totalCents !== d.amountCents && Math.abs(bill.totalCents - d.amountCents) > 0) {
      addChore("amount_differs", bill.vendor, bill.ref, bill.totalCents,
        `${bill.vendor} ${bill.ref ?? ""}: QuickBooks says ${fmtCents(bill.totalCents)}, the invoice says ${fmtCents(d.amountCents)}. Fix it in QuickBooks.`);
    }
    const row = findRow(d.vendor, d.ref, d.amountCents);
    if (row) { outcomes[d.id] = "on_list"; continue; }

    if (bill && (bill.status === "open" || bill.status === "partial")) {
      outcomes[d.id] = "acct_open";
      newBillCard(d, bill, `In QuickBooks since ${bill.createdAt.slice(0, 10)}, not on your list yet.`);
      continue;
    }
    if (bill && bill.status === "paid") { outcomes[d.id] = "acct_paid"; continue; }

    // Not a bill: maybe paid straight from bill payments (E21) or online with a confirmation.
    const pay = pm.paymentForUnbilled(d.vendor, d.ref, d.amountCents, d.invoiceDate);
    if (pay) { outcomes[d.id] = "paid_no_bill"; continue; }
    if (findConfirmation(d.vendor, d.ref)) { outcomes[d.id] = "paid_online"; continue; }

    // Not in accounting and not paid.
    if (d.forwardedToIntakeAt && rules.usesIntake) {
      const age = daysBetween(d.forwardedToIntakeAt, today);
      if (age < rules.intakeGraceDays) { outcomes[d.id] = "waiting_on_intake"; continue; } // T9: 1 day old → nothing yet
      addChore("enter_by_hand", d.vendor, d.ref, d.amountCents,
        `${label(d.vendor, d.ref, d.amountCents)} was forwarded to QuickBooks on ${d.forwardedToIntakeAt.slice(0, 10)} but never made it in. Enter it by hand.`);
    } else {
      addChore("enter_by_hand", d.vendor, d.ref, d.amountCents,
        `${label(d.vendor, d.ref, d.amountCents)} is not in QuickBooks. Enter it.`);
    }
    outcomes[d.id] = "not_in_acct";
    newBillCard(d, null, d.drawLabel
      ? `Billed to the owner in ${d.drawLabel}, not in QuickBooks, not paid.`
      : d.kind === "pay_app" ? "Pay app — not in QuickBooks, not paid." : "NOT in QuickBooks, not paid.");
  }

  function newBillCard(d: DocFinding, bill: AcctBill | null, why: string) {
    const key = `new_bill:${keyOf(d.vendor, d.ref, d.amountCents)}`;
    if (cards.has(key)) { attachDoc(cards, key.slice(9), d.id); return; }
    cards.set(key, {
      key, kind: "new_bill", vendor: d.vendor!, ref: d.ref, amountCents: d.amountCents,
      invoiced: d.invoiceDate, due: dueDate(d.invoiceDate, rules, d.retainage), projectHint: d.projectHint ?? null,
      payLink: d.payLink ?? null, why, evidence: [`email ${d.receivedAt.slice(0, 10)} · ${d.fileName}`],
      sourceDocIds: [d.id], acctBillId: bill?.id ?? null,
    });
  }

  // ---------- 2. Accounting → list: open bills not on the list (new) and bills with no document (reverse check) ----------
  const docsByKey = new Set(input.docs.filter((d) => INVOICE_KINDS.has(d.kind)).map((d) => `${vk(d.vendor)}|${refKey(d.ref)}`));
  for (const b of openBills) {
    if (ruleSkip(b.vendor) || b.totalCents <= 0) continue;
    if (billIgnored(b.vendor, b.ref, b.totalCents)) continue;
    if (input.list.some((r) => r.acctBillId === b.id || sameBill(r.vendor, r.ref, r.amountCents, b.vendor, b.ref, b.totalCents))) continue;
    const key = `new_bill:${keyOf(b.vendor, b.ref, b.totalCents)}`;
    if (cards.has(key)) continue;
    // Look for a card already raised from a document with a ±$1 amount difference.
    if ([...cards.values()].some((c) => c.kind === "new_bill" && sameBill(c.vendor, c.ref, c.amountCents, b.vendor, b.ref, b.totalCents))) continue;
    cards.set(key, {
      key, kind: "new_bill", vendor: b.vendor, ref: b.ref, amountCents: b.balanceCents,
      invoiced: b.txnDate, due: dueDate(b.txnDate, rules), projectHint: null, payLink: null,
      why: `In QuickBooks since ${b.createdAt.slice(0, 10)}, not on your list yet.`,
      evidence: [`QuickBooks bill ${b.ref ?? "(no number)"}`], sourceDocIds: [], acctBillId: b.id,
    });
    const isRecent = !input.lastRunAt || b.createdAt >= input.lastRunAt || b.updatedAt >= input.lastRunAt;
    if (isRecent && !docsByKey.has(`${vk(b.vendor)}|${refKey(b.ref)}`)) {
      addChore("no_invoice_found", b.vendor, b.ref, b.totalCents,
        `QuickBooks has ${label(b.vendor, b.ref, b.totalCents)}, but no invoice was found in the email. Check it.`);
    }
  }

  // ---------- 3. List → accounting: rows that look paid, voided or gone ----------
  for (const row of input.list) {
    if (row.statementLine || ruleSkip(row.vendor)) continue; // statement lines are owner-entered, never compared (R57)
    const bill = (row.acctBillId && input.bills.find((b) => b.id === row.acctBillId)) ||
      input.bills.find((b) => sameBill(b.vendor, b.ref, b.totalCents, row.vendor, row.ref, row.amountCents));
    const evidence: string[] = [];
    const conf = findConfirmation(row.vendor, row.ref);
    if (conf) evidence.push(`payment confirmation email ${conf.date.slice(0, 10)}${conf.folder === "trash" || conf.folder === "junk" ? ` (found in ${conf.folder})` : ""}`);
    if (bill) {
      const pays = pm.paymentsForBill(bill.id);
      for (const p of pays) evidence.push(p.ref && /^\d{3,6}$/.test(p.ref.trim()) ? `check #${p.ref.trim()} ${p.date.slice(0, 10)}` : `QuickBooks payment "${p.ref ?? ""}" ${p.date.slice(0, 10)}`);
      if (bill.status === "void") evidence.push("voided in QuickBooks");
      else if (bill.status === "paid" && pays.length === 0 && !conf) evidence.push("no longer open in QuickBooks; no payment or confirmation found");
      if ((bill.status === "open" || bill.status === "partial") && conf) {
        addChore("open_but_paid_online", bill.vendor, bill.ref, bill.totalCents,
          `${label(bill.vendor, bill.ref, bill.totalCents)} is still open in QuickBooks, but a confirmation email shows it was paid online. Apply the payment in QuickBooks.`);
      }
      const stillOpen = (bill.status === "open" || bill.status === "partial") && !conf;
      if (stillOpen) continue;
    } else {
      if (!row.acctBillId && !conf) continue; // deliberately not in QuickBooks; nothing to say
      if (row.acctBillId && !input.bills.some((b) => b.id === row.acctBillId)) evidence.push("the QuickBooks bill was deleted");
      if (evidence.length === 0) continue;
    }
    const key = `looks_paid:${row.id}`;
    const evidenceSig = evidence.join(" | ");
    if (input.suppressions.some((s) => s.cardKey === key && s.evidenceSig === evidenceSig)) continue; // "Keep and stop asking"
    cards.set(key, {
      key, kind: "looks_paid", vendor: row.vendor, ref: row.ref, amountCents: row.amountCents, invoiced: row.invoiced,
      due: row.due, why: evidence[0], evidence, evidenceSig, sourceDocIds: [], acctBillId: bill?.id ?? row.acctBillId ?? null, rowId: row.id,
    });
  }

  // ---------- 3b. Client draws: funded → suggest restatusing exactly its rows (R29–R31; never touches the draw) ----------
  const draws = (input.draws ?? []).filter((d) => !d.internalDraft);
  for (const d of draws) {
    const latest = draws.filter((x) => x.project === d.project).sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
    const inferred = rules.newDrawOnlyAfterPaid && latest && latest !== d && latest.sentAt > d.sentAt;
    if (!d.funded && !inferred) continue;
    const rows = input.list.filter((r) => r.project === d.project && r.drawLabel === d.label && r.status !== rules.fundedStatus);
    if (!rows.length) continue;
    const key = `draw_funded:${d.project}|${d.label}`;
    const evidence = d.funded
      ? [`"${d.funded.words}" email ${d.funded.date.slice(0, 10)}`]
      : [`${latest.label} went out ${latest.sentAt.slice(0, 10)}, and you only send a new draw after the last one is paid`];
    const evidenceSig = evidence.join(" | ");
    if (input.suppressions.some((s) => s.cardKey === key && s.evidenceSig === evidenceSig)) continue;
    cards.set(key, {
      key, kind: "draw_funded", vendor: d.project, ref: d.label, amountCents: rows.reduce((a, r) => a + r.amountCents, 0),
      why: `${d.label} on ${d.project} looks funded. Mark its ${rows.length} bill${rows.length > 1 ? "s" : ""} as funded?`,
      evidence, evidenceSig, sourceDocIds: [], rowIds: rows.map((r) => r.id),
    });
  }

  // ---------- 4. Payment integrity and accounting hygiene (R80–R88, R53–R56) ----------
  for (const c of pm.chores()) if (!ruleSkip(c.vendor)) addChore(c.kind, c.vendor, c.ref, c.amountCents, c.text);
  for (const c of billHygiene(input, vk, today)) if (!ruleSkip(c.vendor)) addChore(c.kind, c.vendor, c.ref, c.amountCents, c.text);

  const cardList = [...cards.values()].sort((a, b) => (b.amountCents ?? 0) - (a.amountCents ?? 0));
  const choreList = [...chores.values()];
  const invoices = input.docs.filter((d) => INVOICE_KINDS.has(d.kind)).length;
  return {
    cards: cardList,
    chores: choreList,
    outcomes,
    counts: {
      docs: input.docs.length, invoices,
      matched: Object.values(outcomes).filter((o) => ["on_list", "acct_open", "acct_paid", "paid_no_bill", "paid_online"].includes(o)).length,
      notInAcct: Object.values(outcomes).filter((o) => o === "not_in_acct").length,
      cards: cardList.length, chores: choreList.length,
    },
  };
}

function attachDoc(cards: Map<string, Card>, dk: string, docId: string) {
  const c = cards.get(`new_bill:${dk}`);
  if (c && !c.sourceDocIds.includes(docId)) c.sourceDocIds.push(docId);
}

/** Duplicates, future dates, $0 bills, vanished bills (R38, R53, R55, R56; E6, E26, E27). */
function billHygiene(input: RunInput, vk: (n: string) => string, today: string): Chore[] {
  const out: Chore[] = [];
  const live = input.bills.filter((b) => b.status !== "void");
  const byVendorRef = new Map<string, AcctBill[]>();
  for (const b of live) {
    const rk = refKey(b.ref);
    if (!rk) continue;
    const k = `${vk(b.vendor)}|${rk}|${b.totalCents}`;
    byVendorRef.set(k, [...(byVendorRef.get(k) ?? []), b]);
  }
  for (const group of byVendorRef.values()) {
    if (group.length > 1) {
      const b = group[0];
      out.push({ key: "", kind: "duplicate_bill", vendor: b.vendor, ref: b.ref, amountCents: b.totalCents,
        text: `${b.vendor} ${b.ref} ${fmtCents(b.totalCents)} is in QuickBooks ${group.length} times. Delete the extra copy.` });
    }
  }
  const open = live.filter((b) => (b.status === "open" || b.status === "partial") && b.totalCents > 0);
  for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) {
    const a = open[i], b = open[j];
    if (vk(a.vendor) === vk(b.vendor) && a.totalCents === b.totalCents && refKey(a.ref) !== refKey(b.ref)) {
      out.push({ key: "", kind: "possible_duplicate", vendor: a.vendor, ref: `${a.ref ?? "?"} / ${b.ref ?? "?"}`, amountCents: a.totalCents,
        text: `${a.vendor} has two open bills for ${fmtCents(a.totalCents)} (${a.ref ?? "no #"} and ${b.ref ?? "no #"}). Possible duplicate.` });
    }
  }
  for (const b of live) {
    if (b.txnDate.slice(0, 10) > addDays(today, 31)) out.push({ key: "", kind: "future_date", vendor: b.vendor, ref: b.ref, amountCents: b.totalCents,
      text: `${b.vendor} ${b.ref ?? ""} is dated ${b.txnDate.slice(0, 10)} in QuickBooks. Probably a typo.` });
    if (b.totalCents === 0) out.push({ key: "", kind: "zero_bill", vendor: b.vendor, ref: b.ref, amountCents: 0,
      text: `${b.vendor} ${b.ref ?? ""} is a $0 bill in QuickBooks. Fix or delete it.` });
  }
  if (input.previousBillIds) {
    const now = new Set(input.bills.map((b) => b.id));
    for (const id of input.previousBillIds) if (!now.has(id)) {
      out.push({ key: "", kind: "vanished_bill", vendor: "QuickBooks", ref: id, amountCents: null,
        text: `A bill that was in QuickBooks yesterday (id ${id}) is gone. Check whether it was deleted on purpose.` });
    }
  }
  return out;
}

/** One short push (< 200 chars), ranked by dollars; null on a quiet day (spec §7). */
export function pushText(out: RunOutput): string | null {
  const n = (k: string) => out.cards.filter((c) => c.kind === k);
  const sum = (cs: Card[]) => cs.reduce((a, c) => a + (c.amountCents ?? 0), 0);
  const parts: string[] = [];
  const dbl = out.chores.filter((c) => c.kind === "possible_double_payment");
  if (dbl.length) parts.push(`${dbl.length} possible double payment${dbl.length > 1 ? "s" : ""}`);
  const nb = n("new_bill");
  if (nb.length) parts.push(`${nb.length} new bill${nb.length > 1 ? "s" : ""} ${fmtCents(sum(nb))} need a project`);
  const lp = n("looks_paid");
  if (lp.length) parts.push(`${lp.length} look${lp.length > 1 ? "" : "s"} paid`);
  const cr = n("couldnt_read");
  if (cr.length) parts.push(`${cr.length} file${cr.length > 1 ? "s" : ""} I couldn't read`);
  const other = out.chores.length - dbl.length;
  if (other) parts.push(`${other} QuickBooks fix${other > 1 ? "es" : ""}`);
  if (!parts.length) return null;
  let s = parts.join(" · ");
  if (s.length > 190) s = s.slice(0, 187) + "…";
  return s;
}

export type { RunInput, RunOutput, Card, Chore, ListRow, AcctBill, AcctPayment, Confirmation, DocFinding };
