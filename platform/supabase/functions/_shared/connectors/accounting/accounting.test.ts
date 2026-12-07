import { test } from "node:test";
import assert from "node:assert/strict";
import { qboBill, qboBillPayment, qboQuery } from "./qbo.ts";
import { xeroBill, xeroDate, xeroPayment } from "./xero.ts";
import { MoneyError } from "./types.ts";

test("QBO bill: open / partial / paid / deleted, exact cents", () => {
  const b = { Id: "17", DocNumber: "03491", TxnDate: "2026-11-30", TotalAmt: 1234.5, Balance: 1234.5, VendorRef: { value: "5", name: "Telluride Plumbing" }, MetaData: { CreateTime: "2026-12-01T10:00:00-07:00" } };
  assert.equal(qboBill(b).status, "open");
  assert.equal(qboBill(b).totalCents, 123450);
  assert.equal(qboBill({ ...b, Balance: 200 }).status, "partial");
  assert.equal(qboBill({ ...b, Balance: 0 }).status, "paid");
  assert.equal(qboBill({ ...b, status: "Deleted" }).status, "void");
  assert.throws(() => qboBill({ ...b, TotalAmt: 1.005 }), MoneyError);
});

test("QBO bill payment: check #, To print, unapplied, voided, linked bills", () => {
  const p = { Id: "9", DocNumber: "1656", TxnDate: "2026-12-04", TotalAmt: 1250, VendorRef: { value: "5", name: "Peak" }, PayType: "Check",
    Line: [{ Amount: 1250, LinkedTxn: [{ TxnId: "17", TxnType: "Bill" }] }] };
  const n = qboBillPayment(p);
  assert.deepEqual([n.ref, n.status, n.appliedBillIds], ["1656", "applied", ["qbo:17"]]);
  assert.equal(qboBillPayment({ ...p, DocNumber: undefined, CheckPayment: { PrintStatus: "NeedToPrint" } }).ref, "To print");
  assert.equal(qboBillPayment({ ...p, Line: [] }).status, "unapplied");
  assert.equal(qboBillPayment({ ...p, TotalAmt: 0 }).status, "voided");
});

test("QBO query only accepts generated dates", () => {
  assert.equal(qboQuery("Bill", "MetaData.LastUpdatedTime", "2026-11-07"), "select * from Bill where MetaData.LastUpdatedTime >= '2026-11-07' startposition 1 maxresults 1000");
  assert.throws(() => qboQuery("Bill", "TxnDate", "2026-01-01' or '1'='1"));
});

test("Xero: ACCPAY only, drafts excluded, dates parsed, payments linked", () => {
  assert.equal(xeroDate("/Date(1796428800000+0000)/"), "2026-12-05");
  const inv = { InvoiceID: "x1", Type: "ACCPAY", InvoiceNumber: "INV-9", Contact: { Name: "Peak" }, DateString: "2026-12-01T00:00:00", Total: 500, AmountDue: 0, Status: "PAID" };
  assert.equal(xeroBill(inv)!.status, "paid");
  assert.equal(xeroBill({ ...inv, Type: "ACCREC" }), null);
  assert.equal(xeroBill({ ...inv, Status: "DRAFT" }), null);
  const pay = xeroPayment({ PaymentID: "p1", Date: "/Date(1796428800000+0000)/", Amount: 500, Reference: "1700", Status: "AUTHORISED", Invoice: { InvoiceID: "x1", Type: "ACCPAY", Contact: { Name: "Peak" } } })!;
  assert.deepEqual([pay.status, pay.appliedBillIds, pay.date], ["applied", ["xero:x1"], "2026-12-05"]);
});
