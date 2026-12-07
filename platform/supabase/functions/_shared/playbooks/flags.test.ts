import { test } from "node:test";
import assert from "node:assert/strict";
import { projectFlags, type ProjectState } from "./flags.ts";

const P = (o: Partial<ProjectState>): ProjectState => ({ id: "p225", name: "225 N Willow", inspections: [], phases: [], deadlines: [], changeOrders: [], closeoutDue: null, closedOut: false, estimates: [], paidSubsWithoutWaiver: [], draws: [], ...o });

test("notice deadlines and money flags come first; each flag keyed once", () => {
  const f = projectFlags(P({
    deadlines: [{ key: "d1", title: "Respond to plan review", date: "2026-12-10", source: "Town email 12/03", done: false }],
    changeOrders: [{ key: "co7", title: "Add egress window", status: "sent", workStarted: true, noticeDue: "2026-12-09", noticeSent: false }],
    inspections: [{ key: "i1", type: "Framing", date: "2026-12-01", stage: "scheduled" }],
    draws: [{ key: "dr22", label: "Draw 22", submitted: "2026-10-20", funded: false }],
    phases: [{ key: "ph", name: "Drywall", start: "2026-12-20", openConstraints: ["Insulation inspection", "Window delivery"] }],
    estimates: [{ key: "e1", title: "Deck", expires: "2026-11-30", status: "open" }],
    paidSubsWithoutWaiver: [{ key: "w1", vendor: "Peak Plumbing", paidOn: "2026-12-01" }],
  }), "2026-12-07", { trackLienWaivers: false });
  assert.deepEqual(f.map((x) => x.kind), ["co_notice", "work_without_co", "draw_not_funded", "deadline", "inspection_no_result", "constraint", "estimate_expired"]);
  assert.match(f[0].text, /^Notice deadline: .* due 2026-12-09 \(in 2 days\)/);
  assert.equal(new Set(f.map((x) => x.key)).size, f.length);
});

test("late notice says LATE; lien waivers only when tracking is on; done/far things stay quiet", () => {
  const f = projectFlags(P({ changeOrders: [{ key: "c", title: "X", status: "draft", workStarted: false, noticeDue: "2026-12-01", noticeSent: false }],
    paidSubsWithoutWaiver: [{ key: "w", vendor: "Peak", paidOn: "2026-12-01" }],
    deadlines: [{ key: "d", title: "Far", date: "2027-02-01", source: "s", done: false }, { key: "d2", title: "Done", date: "2026-12-01", source: "s", done: true }] }), "2026-12-07", { trackLienWaivers: true });
  assert.deepEqual(f.map((x) => x.kind), ["co_notice", "lien_waiver"]);
  assert.match(f[0].text, /^NOTICE LATE/);
  assert.deepEqual(projectFlags(P({ inspections: [{ key: "i", type: "x", date: "bad", stage: "scheduled" }] }), "2026-12-07", { trackLienWaivers: false }), []);
});
