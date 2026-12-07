import { test } from "node:test";
import assert from "node:assert/strict";
import { buildQueue, type QCard } from "./cards.ts";
import { composeBrief } from "./brief.ts";

const C = (o: Partial<QCard>): QCard => ({ kind: "draw_line", group: "Draw check: 225 N Willow Draw 23", rank: 100, title: "t", facts: [], assumptions: [], opinion: null,
  question: "q", buttons: [{ label: "Add to next draw", effect: "x" }], sources: ["Draw 23 p.4"], dedupeKey: "k", evidenceSig: "e", ...o });

test("cards: grouped, capped, deduped; answered/open keys stay quiet unless evidence changes; Noted-only goes to summary", () => {
  const cards = [C({ dedupeKey: "a", rank: 5 }), C({ dedupeKey: "b", rank: 9 }), C({ dedupeKey: "b" }), C({ dedupeKey: "c", group: "Looks paid", rank: 50 }),
    C({ dedupeKey: "d", group: "FYI", title: "Draw 22 looks complete", buttons: [{ label: "Noted", effect: "" }] }),
    ...Array.from({ length: 6 }, (_, i) => C({ dedupeKey: "g" + i, group: "G" + i, rank: i })),
    C({ dedupeKey: "old", group: "Old", evidenceSig: "same" }), C({ dedupeKey: "chg", group: "Chg", evidenceSig: "new", rank: 1000 })];
  const q = buildQueue(cards, [{ dedupeKey: "old", evidenceSig: "same", status: "ignored" }, { dedupeKey: "chg", evidenceSig: "was", status: "answered" }], { today: "2026-12-07" });
  assert.equal(q.show.length, 5);
  assert.equal(q.show[0].group, "Chg");
  const draw = q.show.find((g) => g.group.startsWith("Draw check"))!;
  assert.equal(draw.title, "Draw check: 225 N Willow Draw 23 — 2 to look at");
  assert.deepEqual(q.summaryLines, ["Draw 22 looks complete"]);
  assert.ok(q.hidden >= 1);
  assert.equal(q.suppressed, 2);
});

test("brief: quiet day says nothing; busy day leads with what needs a person, push < 200 chars", () => {
  const empty = composeBrief({ today: "2026-12-07", events: [], deadlines: [], bills: [], cards: [], broken: [] });
  assert.equal(empty.quiet, true); assert.equal(empty.push, "");
  const b = composeBrief({ today: "2026-12-07",
    events: [{ date: "2026-12-08", time: "9:00", title: "Framing inspection", project: "225 N Willow", kind: "inspection" }],
    deadlines: [{ date: "2026-12-10", title: "Respond to plan review", project: "545 W Columbia", source: "Town email 12/03" }],
    bills: [{ dueDate: "2026-12-05", vendor: "Pro Services LLC", amountCents: 125000, payOnline: true }, { dueDate: "2026-12-30", vendor: "Later", amountCents: 1, payOnline: false }],
    cards: [{ title: "Looks paid: Ace 4411", createdAt: "2026-12-04" }], broken: [{ tool: "Dropbox", since: "Dec 3", effect: "Plan imports are paused." }] });
  assert.equal(b.sections[0].title, "Needs reconnecting");
  assert.ok(b.push.startsWith("Dropbox needs reconnecting · 1 waiting on you"));
  assert.ok(b.push.includes("1 bill late"));
  assert.ok(b.push.length < 200);
  assert.ok(b.sections.find((s) => s.title === "Bills due this week")!.lines.includes("Payable online: $1,250.00"));
});

test("review 2026-12-07: highest rank wins a duplicate key; empty keys refused; open-ended snooze holds; meeting-only day has a push", () => {
  const q = buildQueue([C({ dedupeKey: "x", rank: 1, title: "small" }), C({ dedupeKey: "x", rank: 99, title: "big" }), C({ dedupeKey: " ", title: "nokey" })],
    [{ dedupeKey: "s", evidenceSig: "e", status: "snoozed", snoozedUntil: null }], { today: "2026-12-07" });
  assert.equal(q.show[0].cards[0].title, "big");
  assert.ok(q.summaryLines.includes("nokey"));
  assert.equal(buildQueue([C({ dedupeKey: "s" })], [{ dedupeKey: "s", evidenceSig: "e", status: "snoozed" }], { today: "2026-12-07" }).show.length, 0);
  const b = composeBrief({ today: "2026-12-07", events: [{ date: "2026-12-07", title: "OAC", project: "225", kind: "meeting" }], deadlines: [], bills: [], cards: [], broken: [] });
  assert.equal(b.quiet, false); assert.equal(b.push, "1 on the calendar today");
});
