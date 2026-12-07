import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetLeft, canStart, finishRun, runWindow } from "./run.ts";

test("double fire: a live run blocks the second; a stale lock is taken over", () => {
  const lock = { runId: "r1", startedAt: "2026-12-07T16:30:00Z", expiresAt: "2026-12-07T17:30:00Z" };
  assert.equal(canStart(lock, "2026-12-07T16:31:00Z").ok, false);
  assert.equal(canStart(lock, "2026-12-07T17:31:00Z").ok, true);
});

test("window: from the last success minus overlap; first run and long gaps capped; catch-up noted", () => {
  const o = { overlapHours: 1, firstRunDays: 45, maxDays: 60 };
  assert.equal(runWindow("2026-12-06T18:17:00Z", "2026-12-07T18:17:00Z", o).from, "2026-12-06T17:17:00.000Z");
  assert.equal(runWindow(null, "2026-12-07T00:00:00Z", o).from, "2026-10-23T00:00:00.000Z");
  const w = runWindow("2026-08-01T00:00:00Z", "2026-12-07T00:00:00Z", o);
  assert.equal(w.from, "2026-10-08T00:00:00.000Z"); assert.equal(w.catchUp, true);
});

test("finish: window advances only when every required step succeeded with no gaps", () => {
  const s = (o: Partial<Parameters<typeof finishRun>[0][number]>) => ({ step: "mail", capability: "mail.read", ok: true, gaps: [], itemsRead: 10, costCents: 300, required: true, ...o });
  assert.deepEqual([finishRun([s({}), s({ step: "acct" })]).status, finishRun([s({}), s({ step: "acct" })]).advanceWindow], ["ok", true]);
  const gap = finishRun([s({ gaps: ["Spam can't be read"] })]);
  assert.equal(gap.status, "partial"); assert.equal(gap.advanceWindow, false);
  const opt = finishRun([s({}), s({ step: "photos", required: false, ok: false })]);
  assert.equal(opt.status, "partial"); assert.equal(opt.advanceWindow, true);
  const fail = finishRun([s({ step: "accounting", ok: false })]);
  assert.equal(fail.status, "failed"); assert.match(fail.summary, /Nothing was lost/);
  assert.equal(budgetLeft(9000, 10000, 1500), false);
});
