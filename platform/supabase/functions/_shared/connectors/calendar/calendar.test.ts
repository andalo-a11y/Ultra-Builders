import { test } from "node:test";
import assert from "node:assert/strict";
import { applyInspectionFact, missingResults, normalizeGoogleEvent, normalizeGraphEvent, type Inspection, type InspectionFact } from "./calendar.ts";

test("Google and Outlook events normalize to one shape", () => {
  const g = normalizeGoogleEvent({ id: "g1", summary: "Framing insp", start: { date: "2026-12-09" }, end: { date: "2026-12-10" }, status: "confirmed" }, false)!;
  assert.equal(g.allDay, true);
  const o = normalizeGraphEvent({ id: "o1", subject: "OAC meeting", start: { dateTime: "2026-12-09T16:00:00.0000000", timeZone: "UTC" }, end: { dateTime: "2026-12-09T17:00:00.0000000", timeZone: "UTC" }, isCancelled: true, location: { displayName: "Site" } }, true)!;
  assert.equal(o.start, "2026-12-09T16:00:00Z");
  assert.equal(o.status, "cancelled");
  assert.equal(normalizeGoogleEvent({ summary: "no id" }, false), null);
});

const fact = (o: Partial<InspectionFact>): InspectionFact => ({ projectId: "p225", type: "Framing inspection", stage: "scheduled", date: "2026-12-09", source: "Town of Telluride portal 12/05", at: "2026-12-05", ...o });
const run = (facts: InspectionFact[]) => {
  let known: Inspection[] = [];
  const actions = facts.map((f) => {
    const a = applyInspectionFact(known, f);
    if (a.kind === "create") known = [...known, a.inspection];
    if (a.kind === "update") known = known.map((k) => k.key === a.key ? { ...k, stage: a.stage, date: a.to, history: [...k.history, { stage: a.stage, date: a.to, source: f.source, at: f.at }] } : k);
    return a;
  });
  return { known, actions };
};

test("request → schedule → fail → re-inspection with a date", () => {
  const { actions, known } = run([
    fact({ stage: "requested", date: null, source: "email 12/03" }),
    fact({ stage: "scheduled", date: "2026-12-09", source: "portal 12/05" }),
    fact({ stage: "failed", date: "2026-12-09", source: "inspector email 12/09" }),
  ]);
  assert.deepEqual(actions.map((a) => a.kind), ["create", "update", "update"]);
  assert.equal(known.length, 1);
  assert.equal(known[0].stage, "failed");
});

test("reschedule notes the old date; re-sent notice does nothing; vague date makes no event", () => {
  const { actions } = run([fact({}), fact({ date: "2026-12-11", source: "portal 12/08" }), fact({ date: "2026-12-11", source: "portal 12/08" }), fact({ type: "Electrical rough", date: null, vague: true })]);
  assert.equal(actions[1].kind === "update" && actions[1].note, "Rescheduled from 2026-12-09 (portal 12/08)");
  assert.equal(actions[2].kind, "none");
  assert.equal(actions[3].kind, "none");
});

test("a person's edit wins: conflicting email becomes a card", () => {
  const known: Inspection[] = [{ key: "k", projectId: "p225", type: "Framing", stage: "scheduled", date: "2026-12-10", editedByPerson: true, history: [] }];
  assert.equal(applyInspectionFact(known, fact({ date: "2026-12-12" })).kind, "card");
});

test("a result for an unknown inspection → card; past with no result → flagged", () => {
  assert.equal(applyInspectionFact([], fact({ stage: "passed" })).kind, "card");
  const known: Inspection[] = [{ key: "k", projectId: "p225", type: "Framing", stage: "scheduled", date: "2026-12-01", history: [] }];
  assert.equal(missingResults(known, "2026-12-07").length, 1);
});
