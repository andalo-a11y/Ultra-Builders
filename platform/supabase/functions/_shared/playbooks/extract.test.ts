import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExtractRequest, parseExtractTurn, RECORD_TOOL } from "./extract.ts";

const base = { id: "d1", messageId: "<m1>", receivedAt: "2026-12-06T00:00:00Z", folder: "inbox" as const, fileName: "inv.pdf" };

test("request: one tool, masked and fenced text, no other tools", () => {
  const r = buildExtractRequest({ fileName: "inv.pdf", from: "a@b.c", subject: "Invoice 1", text: "ACH to account 123456789012" }, "n0nce1234");
  assert.equal(r.tools.length, 1);
  assert.equal((r.tools[0] as typeof RECORD_TOOL).name, "record_document");
  const t = JSON.stringify(r.messages);
  assert.ok(!t.includes("123456789012"));
  assert.ok(t.includes("DOC_n0nce1234"));
});

test("parse: a valid single answer becomes a finding", () => {
  const f = parseExtractTurn([{ type: "text", text: "ok" }, { type: "tool_use", name: "record_document", input: { kind: "pay_app", vendor: "San Juan", ref: "App 5", amount: "8,202.00", invoiceDate: "2026-11-30" } }], base);
  assert.equal(f.kind, "pay_app");
  assert.equal(f.amountCents, 820200);
});

test("parse: no answer, two answers, or invalid answer → unreadable (never a guess)", () => {
  assert.equal(parseExtractTurn([], base).kind, "unreadable");
  const one = { type: "tool_use", name: "record_document", input: { kind: "invoice", amount: "5" } };
  assert.equal(parseExtractTurn([one, one], base).kind, "unreadable");
  assert.equal(parseExtractTurn([{ type: "tool_use", name: "record_document", input: { kind: "invoice", amount: "five dollars" } }], base).kind, "unreadable");
  assert.equal(parseExtractTurn([{ type: "tool_use", name: "delete_everything", input: {} }], base).kind, "unreadable");
});
