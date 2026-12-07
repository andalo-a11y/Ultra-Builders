// Regression tests for the 2026-12-07 adversarial review. Run: npm run test:playbooks
import { test } from "node:test";
import assert from "node:assert/strict";
import { pushText, runUnpaidBills, dueDate } from "./unpaid-bills.ts";
import type { AcctBill, AcctPayment, CompanyRules, Confirmation, DocFinding, ListRow, RunInput } from "./types.ts";
import { toCents, fmtCents } from "./money.ts";
import { refKey, sameVendor, vendorAliasSuggestion, vendorKey } from "./text.ts";
import { bestPayLink, checkPayUrl, extractPayLinks } from "./links.ts";
import { fenceUntrusted, validateFinding } from "./untrusted.ts";
import { subsetSum } from "./payments.ts";

const TODAY = "2026-12-07";
const rules = (o: Partial<CompanyRules> = {}): CompanyRules => ({
  netDays: 30, ownCompanyNames: ["Ultra Builders, LLC"], payrollVendors: ["EAS Framing"],
  statementVendors: ["Builders First Source", "Alpine Lumber", "Ace Hardware"], excludedVendors: [],
  vendorAliases: [["Rocky Mountain Finishes", "Rocky Mountain Building Solutions"]], usesIntake: true,
  intakeGraceDays: 2, toPrintGraceDays: 2, paymentChecksFrom: "2026-11-17", fundedStatus: "paid", newDrawOnlyAfterPaid: true, ...o,
});
let n = 0;
const doc = (o: Partial<DocFinding>): DocFinding => ({
  id: `d${++n}`, messageId: `<m${n}@x>`, receivedAt: "2026-12-06T15:00:00Z", folder: "inbox", fileName: `inv${n}.pdf`,
  kind: "invoice", vendor: "Peak Plumbing LLC", ref: "1001", invoiceDate: "2026-12-01", amountCents: 125000, ...o,
});
const bill = (o: Partial<AcctBill>): AcctBill => ({
  id: `b${++n}`, vendor: "Peak Plumbing", ref: "1001", txnDate: "2026-12-01", dueDate: null, totalCents: 125000,
  balanceCents: 125000, status: "open", createdAt: "2026-12-05T10:00:00Z", updatedAt: "2026-12-05T10:00:00Z", ...o,
});
const pay = (o: Partial<AcctPayment>): AcctPayment => ({
  id: `p${++n}`, vendor: "Peak Plumbing", ref: "1656", date: "2026-12-04", amountCents: 125000, status: "applied",
  memo: null, appliedBillIds: [], ...o,
});
const conf = (o: Partial<Confirmation>): Confirmation => ({
  id: `c${++n}`, vendor: "Peak Plumbing", invoiceRef: "1001", amountCents: 125000, date: "2026-12-05",
  messageId: `<c${n}@x>`, folder: "inbox", ...o,
});
const row = (o: Partial<ListRow>): ListRow => ({
  id: `r${++n}`, vendor: "Peak Plumbing", ref: "1001", invoiced: "2026-12-01", due: "2026-12-31", amountCents: 125000,
  status: "open", project: "225 N Willow", ...o,
});
const run = (o: Partial<RunInput>) => runUnpaidBills({
  today: TODAY, lastRunAt: "2026-12-06T16:35:00Z", rules: rules(), docs: [], bills: [], payments: [], confirmations: [],
  list: [], ignores: [], suppressions: [], ...o,
});
import { maskC3 } from "../../assistant/mask.ts";
import { collect, windows } from "../connectors/mail/collect.ts";
import { normalizeGraph } from "../connectors/mail/graph.ts";
import { qboBillPayment } from "../connectors/accounting/qbo.ts";
import { xeroBill, xeroPayment } from "../connectors/accounting/xero.ts";
import type { MailMessageMeta, MailSource } from "../connectors/mail/types.ts";

// Regression tests for the adversarial review of 2026-12-07 (R1–R25 = the review's finding numbers).
const kinds = (o: ReturnType<typeof run>) => o.chores.map((c) => c.kind);

test("R1 an old unapplied payment of the same amount does not swallow a new invoice; a weak match asks", () => {
  const old = run({ docs: [doc({ ref: "2002", amountCents: 50000 })], payments: [pay({ ref: "1234", amountCents: 50000, status: "unapplied", date: "2026-08-01" })] });
  assert.equal(Object.values(old.outcomes)[0], "not_in_acct");
  const near = run({ docs: [doc({ ref: "2002", amountCents: 50000 })], payments: [pay({ ref: "1234", amountCents: 50000, status: "unapplied", date: "2026-12-03" })] });
  assert.equal(Object.values(near.outcomes)[0], "maybe_paid");
  assert.match(near.cards[0].why, /Maybe paid by check #1234/);
  // one payment can't "pay" two invoices
  const two = run({ docs: [doc({ ref: "A101", amountCents: 50000 }), doc({ ref: "A102", amountCents: 50000 })], payments: [pay({ ref: "1234", amountCents: 50000, memo: "A101 A102", date: "2026-12-03" })] });
  assert.equal(Object.values(two.outcomes).filter((o) => o === "paid_no_bill").length, 1);
});

test("R2 two different emails with the same 'Invoice.pdf' size are both read", async () => {
  const msg = (id: string): MailMessageMeta => ({ provider: "gmail", providerMessageId: id, internetMessageId: `<${id}@x>`, threadId: id, folder: "inbox",
    from: { name: null, address: "billing@qb.example" }, to: [], cc: [], subject: "Invoice", receivedAt: "2026-12-06T10:00:00Z", webLink: null,
    attachments: [{ providerAttachmentId: "a", filename: "Invoice.pdf", mimeType: "application/pdf", sizeBytes: 48213, kind: "file" }] } as unknown as MailMessageMeta);
  const src = { provider: "gmail", search: async (s: string) => ({ items: s === "invoices" ? [msg("m1"), msg("m2")] : [], next: undefined }) } as unknown as MailSource;
  const out = await collect([src], windows("2026-12-07", "2026-12-06T16:35:00Z", false, "2026-08-01"), { intake: null, skipSenders: [] });
  assert.equal(out.toRead.length, 2);
});

test("R3 two no-number invoices from one vendor for the same amount are two bills", () => {
  const o = run({ docs: [doc({ ref: null }), doc({ ref: null, receivedAt: "2026-12-05T10:00:00Z" })] });
  assert.equal(o.cards.filter((c) => c.kind === "new_bill").length, 2);
});

test("R4 pay-link scan stays fast on huge or broken HTML", () => {
  const t = Date.now();
  extractPayLinks("<a>".repeat(200_000));
  extractPayLinks(`<a href="https://x.com">`.repeat(20_000) + "</a>");
  assert.ok(Date.now() - t < 500, `took ${Date.now() - t} ms`);
});

test("R5 bank, routing, card and IBAN numbers are masked; invoice numbers are not", () => {
  const cases: [string, string][] = [
    ["Routing Number:\n102000021\nAccount Number:\n1234567890", "1234567890"], ["ACH: RTN 102000021", "102000021"],
    ["Bank Account Number for ACH payments please: 123456789012", "123456789012"], ["AccountNo:987654321", "987654321"],
    ["AMEX 3782 822463 10005", "822463"], ["IBAN: GB29 NWBK 6016 1331 9268 19", "6016"], ["Acct. 1234.5678.9012", "5678"],
    ["ABA# 102000021 DDA# 555123456", "555123456"], ["4111 1111 1111 1111 111", "1111 1111 111"], ["remit 102000021", "102000021"],
  ];
  for (const [s, secret] of cases) assert.ok(!maskC3(s).includes(secret), `${JSON.stringify(s)} → ${maskC3(s)}`);
  assert.equal(maskC3("Invoice #10023 total $1,250.00, PO 4471, check 1656"), "Invoice #10023 total $1,250.00, PO 4471, check 1656");
  assert.equal(maskC3("Account: Ultra Builders\nInvoice 10023"), "Account: Ultra Builders\nInvoice 10023");
});

test("R6 card, ACH, '#1657' and Xero payments don't raise 'no check number'", () => {
  const card = qboBillPayment({ Id: "9", TxnDate: "2026-12-01", TotalAmt: 500, VendorRef: { value: "1", name: "Peak Plumbing" }, PayType: "CreditCard", Line: [{ Amount: 500, LinkedTxn: [{ TxnId: "5", TxnType: "Bill" }] }] });
  assert.equal(card.method, "card");
  const o = run({ payments: [card, pay({ ref: "ACH", date: "2026-12-01" }), pay({ ref: "#1657", method: "check", date: "2026-12-01" }), pay({ ref: null, method: null, date: "2026-12-01" })] });
  assert.ok(!kinds(o).includes("no_check_number"));
});

test("R7 a confirmation for last month's same-amount invoice is not a double payment", () => {
  const b = bill({ ref: "DEC", totalCents: 18500, balanceCents: 0, status: "paid", updatedAt: "2026-12-05T00:00:00Z" });
  const o = run({ bills: [b], payments: [pay({ ref: "1700", method: "check", amountCents: 18500, appliedBillIds: [b.id], date: "2026-12-04" })],
    confirmations: [conf({ invoiceRef: "NOV", amountCents: 18500, date: "2026-11-05" })] });
  assert.ok(!kinds(o).includes("possible_double_payment"));
  const real = run({ bills: [b], payments: [pay({ ref: "1700", method: "check", amountCents: 18500, appliedBillIds: [b.id], date: "2026-12-04" })],
    confirmations: [conf({ invoiceRef: "DEC", amountCents: 18500, date: "2026-12-03" })] });
  assert.ok(kinds(real).includes("possible_double_payment"));
});

test("R8 'Keep and stop asking' holds after the confirmation email ages out of the window", () => {
  const b = bill({ status: "paid", balanceCents: 0 }); const r = row({ acctBillId: b.id });
  const p = pay({ appliedBillIds: [b.id] });
  const day1 = run({ list: [r], bills: [b], payments: [p], confirmations: [conf({})] });
  const card = day1.cards.find((c) => c.kind === "looks_paid")!;
  const day2 = run({ list: [r], bills: [b], payments: [p], suppressions: [{ cardKey: card.key, evidenceSig: card.evidenceSig! }] });
  assert.equal(day2.cards.length, 0);
});

test("R9 a short pay-app number with a different amount is not this row's confirmation", () => {
  const o = run({ list: [row({ vendor: "San Juan Concrete", ref: "Pay App 3", amountCents: 4000000 })], confirmations: [conf({ vendor: "San Juan Concrete", invoiceRef: "3", amountCents: 950000 })] });
  assert.equal(o.cards.length, 0);
});

test("R10 a list row whose bill is simply missing from this run's data is not called deleted", () => {
  assert.equal(run({ list: [row({ acctBillId: "qbo:OLD" })] }).cards.length, 0);
});

test("R11 ignores cover chores; recurring same-amount bills don't make duplicate chores; dismissed chores stay quiet", () => {
  const o = run({ ignores: [{ scope: "vendor", vendor: "Peak Plumbing" }], bills: [bill({ ref: "1" }), bill({ ref: "2" })] });
  assert.equal(o.chores.length, 0);
  const rent = [bill({ ref: "OCT", totalCents: 18500, balanceCents: 18500, txnDate: "2026-10-01" }), bill({ ref: "NOV", totalCents: 18500, balanceCents: 18500, txnDate: "2026-11-01" }), bill({ ref: "DEC", totalCents: 18500, balanceCents: 18500, txnDate: "2026-12-01" })];
  assert.ok(!kinds(run({ bills: rent })).includes("possible_duplicate"));
  const close = [bill({ ref: "A", txnDate: "2026-12-01" }), bill({ ref: "B", txnDate: "2026-12-03" }), bill({ ref: "C", txnDate: "2026-12-04" })];
  const dup = run({ bills: close });
  assert.equal(kinds(dup).filter((k) => k === "possible_duplicate").length, 1);
  const ch = dup.chores.find((c) => c.kind === "possible_duplicate")!;
  assert.ok(!kinds(run({ bills: close, dismissedChores: [{ key: ch.key, text: ch.text }] })).includes("possible_duplicate"));
});

test("R12 a credit is never a new bill", () => {
  const v = validateFinding({ kind: "invoice", vendor: "Peak", amount: "(500.00)", ref: "CM-9" }, { id: "x", messageId: "m", receivedAt: "2026-12-06", folder: "inbox", fileName: "f" });
  assert.ok(v.ok && v.finding.amountCents === -50000);
  const o = run({ docs: [doc({ ref: "CM-9", amountCents: -50000 })] });
  assert.equal(o.cards.length, 0);
  assert.deepEqual(kinds(o), ["credit_memo"]);
});

test("R13 accounting times with offsets compare as instants", () => {
  const b = bill({ ref: "77", createdAt: "2026-12-06T10:00:00-08:00", updatedAt: "2026-12-06T10:00:00-08:00" }); // 18:00Z, after 16:35Z
  assert.ok(kinds(run({ bills: [b] })).includes("no_invoice_found"));
  const x = xeroBill({ InvoiceID: "i", Type: "ACCPAY", Total: 1, AmountDue: 1, Status: "AUTHORISED", DateString: "2026-12-01T00:00:00", UpdatedDateUTC: "/Date(1796500000000+0000)/" })!;
  assert.match(x.updatedAt, /T\d\d:\d\d/);
});

test("R14 bad dates never crash a run; they are reported", () => {
  const o = run({ bills: [bill({ txnDate: "garbage" }), bill({ txnDate: undefined as unknown as string }), bill({ ref: "ok" })] });
  assert.equal(o.rejected.length, 2);
  const x = xeroBill({ InvoiceID: "i", Type: "ACCPAY", Total: 1, AmountDue: 1, Status: "AUTHORISED", DateString: "/Date(-100000)/" })!;
  assert.equal(x.txnDate, "");
  assert.equal(run({ bills: [x] }).rejected.length, 1);
});

test("R15 link-text spoofing: every domain checked, co.uk handled, entities decoded", () => {
  assert.equal(checkPayUrl("https://evil.example.com/p", "Pay now (invoice 10.25) at www.paypal.com").ok, false);
  assert.equal(checkPayUrl("https://evil.co.uk/p", "pay.barclays.co.uk").ok, false);
  assert.equal(checkPayUrl("https://evil.com/p", "Pay at paypal&period;com").ok, false);
  assert.equal(checkPayUrl("https://pay.barclays.co.uk/p", "pay.barclays.co.uk").ok, true);
});

test("R16 a re-send that differs by 50 cents is the same bill", () => {
  const o = run({ docs: [doc({ amountCents: 125000 }), doc({ amountCents: 125050, receivedAt: "2026-12-05T00:00:00Z" })] });
  assert.equal(o.cards.length, 1); assert.equal(o.cards[0].sourceDocIds.length, 2);
  assert.equal(kinds(o).filter((k) => k === "enter_by_hand").length, 1);
});

test("R17 ignoring a no-number bill works (by document, or exact amount)", () => {
  const d = doc({ ref: null });
  assert.equal(run({ docs: [d], ignores: [{ scope: "bill", vendor: "Peak Plumbing", ref: null, amountCents: 125000 }] }).cards.length, 0);
  assert.equal(run({ docs: [d], ignores: [{ scope: "bill", vendor: "Peak Plumbing", ref: null, docId: d.id }] }).cards.length, 0);
  assert.equal(run({ docs: [doc({ ref: null })], ignores: [{ scope: "bill", vendor: "Peak Plumbing", ref: null, docId: "other" }] }).cards.length, 1);
});

test("R18 the same check number on two bank accounts or two years apart is not 'reused'", () => {
  const a = pay({ vendor: "A Co", ref: "1001", method: "check", bankAccount: "chk1", date: "2026-12-01" });
  const b = pay({ vendor: "B Co", ref: "1001", method: "check", bankAccount: "chk2", date: "2026-12-02" });
  assert.ok(!kinds(run({ payments: [a, b] })).includes("reused_check_number"));
  const old = pay({ vendor: "B Co", ref: "1001", method: "check", bankAccount: "chk1", date: "2024-06-01" });
  assert.ok(!kinds(run({ payments: [a, old] })).includes("reused_check_number"));
  assert.ok(kinds(run({ payments: [a, { ...b, bankAccount: "chk1" }] })).includes("reused_check_number"));
});

test("R19 Xero: a payment without an ACCPAY invoice is not a vendor payment", () => {
  assert.equal(xeroPayment({ PaymentID: "p", Amount: 10, Status: "AUTHORISED", Date: "2026-12-01", Invoice: { InvoiceID: "i", Contact: { Name: "Homeowner Smith" } } }), null);
  assert.equal(xeroPayment({ PaymentID: "p", Amount: 10, Status: "AUTHORISED", Date: "2026-12-01", Invoice: { InvoiceID: "i", Type: "ACCREC" } }), null);
});

test("R20 Outlook addresses with CR/LF are refused", () => {
  const m = normalizeGraph({ id: "1", from: { emailAddress: { address: "a@b.com\r\nBcc: z@evil.com" } }, toRecipients: [{ emailAddress: { address: "ok@b.com" } }] } as never, {});
  assert.equal(m.from, null);
  assert.equal(m.to[0].address, "ok@b.com");
});

test("R21 private hosts and data-href are not pay links", () => {
  assert.equal(checkPayUrl("https://localhost./pay").ok, false);
  assert.equal(checkPayUrl("https://intranet.local/pay").ok, false);
  const l = extractPayLinks(`<a data-href="https://evil.com/x" href="https://connect.intuit.com/pay/1">Pay now</a>`);
  assert.equal(l[0].url, "https://connect.intuit.com/pay/1");
  assert.equal(extractPayLinks(`<a title="a>b" href="https://connect.intuit.com/p">Pay now</a>`)[0].url, "https://connect.intuit.com/p");
});

test("R22 only payment services or the sender's own site get a Pay button; others are 'unverified'", () => {
  assert.equal(checkPayUrl("https://connect.intuit.com/p").trust, "payment_service");
  assert.equal(checkPayUrl("https://pay.peakplumbing.com/p", "", "billing@peakplumbing.com".split("@")[1]).trust, "sender_site");
  assert.equal(checkPayUrl("https://random-pay.example.net/p").trust, "unverified");
  const v = validateFinding({ kind: "invoice", vendor: "Peak", amount: "1.00", payLink: "https://random-pay.example.net/p" }, { id: "x", messageId: "m", receivedAt: "2026-12-06", folder: "inbox", fileName: "f" });
  assert.ok(v.ok && v.finding.payLink === null && v.finding.payLinkUnverified === "https://random-pay.example.net/p");
});

test("R23 money: one sign marker only; no unsafe integers", () => {
  assert.equal(toCents("-$-12"), null); assert.equal(toCents("(-12)"), null); assert.equal(toCents(1e20), null);
  assert.equal(toCents("$-12"), -1200); assert.equal(toCents("(12.00)"), -1200);
});

test("R24 impossible dates are refused; drawLabel is in the extraction schema", async () => {
  const v = validateFinding({ kind: "invoice", invoiceDate: "2026-02-30" }, { id: "x", messageId: "m", receivedAt: "2026-12-06", folder: "inbox", fileName: "f" });
  assert.equal(v.ok, false);
  const { RECORD_TOOL } = await import("./extract.ts");
  assert.ok("drawLabel" in RECORD_TOOL.input_schema.properties);
});

test("R25 the payroll crew never shows up in payment chores (EAS Framing is on Ultra payroll)", () => {
  const o = run({ payments: [pay({ vendor: "EAS Framing", ref: "1001", method: "check", date: "2026-12-01" }), pay({ vendor: "Peak Plumbing", ref: "1001", method: "check", date: "2026-12-02" }),
    pay({ vendor: "EAS Framing", ref: "", method: "check", date: "2026-12-01", status: "unapplied" })] });
  assert.ok(o.chores.every((c) => !/EAS/.test(c.vendor + c.text)), JSON.stringify(o.chores));
});
