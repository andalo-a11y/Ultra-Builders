// node scripts/hub-twoway.test.mjs — decision rules of the two-way sync
import assert from "node:assert/strict";
import { keepInvites, decide, fp, fileRefs, webOnly, feedRows, mergeReview, appliedRemoves, instead, isReviewPath, artFileColl } from "./hub-twoway.mjs";
const A = { data: { t: "a", n: 1 }, version: 3 }, B = { data: { n: 2, t: "b" }, version: 9 }, A2 = { data: { n: 1, t: "a" }, version: 7 };
assert.equal(fp({ x: 1, y: [1, { b: 2, a: 1 }] }), fp({ y: [1, { a: 1, b: 2 }], x: 1 }), "key order must not matter");
assert.equal(decide("p/1", A, A2, fp(A.data)).act, "same");
assert.equal(decide("p/1", A, B, fp(A.data)).act, "toArt", "website changed → artifact");
assert.equal(decide("p/1", B, A, fp(A.data)).act, "toWeb", "artifact changed → website");
assert.equal(decide("p/1", B, A2, fp({ other: 1 })).act, "ask", "both changed → ask");
assert.equal(decide("p/1", A, null, fp(A.data)).act, "ask", "website delete → ask, never auto-delete");
assert.equal(decide("p/1", null, A, fp(A.data)).act, "ask", "artifact delete → ask");
assert.equal(decide("p/1", null, B, undefined).act, "toArt", "new on website → artifact");
assert.equal(decide("p/1", B, null, undefined).act, "toWeb", "new in artifact → website");
assert.equal(decide("p/1", A, B, undefined).act, "ask", "never synced and different → ask");
assert.equal(decide("p/1", null, null, fp(A.data)).act, "gone", "deleted on both → forget");
assert.equal(decide("p/1", B, null, fp(A.data)).act, "ask", "artifact changed, website deleted → ask");
console.log("hub-twoway decision tests passed");

// files a record points to (owner 2026-12-08: photos/files copied with their record, never broken)
{
  const id1 = "a".repeat(32), id2 = "b".repeat(32), id3 = "c".repeat(32);
  const refs = fileRefs({ thumbs: [{ f: `/_blob/${id1}`, name: "x.jpg" }], attachments: [{ id: id2, name: "Plans.pdf", contentType: "application/pdf", size: 5 }],
    notes: `see /_blob/${id3}`, other: { id: "not-a-file", name: "n" } });
  assert.deepEqual([...refs.keys()].sort(), [id1, id2, id3]);
  assert.equal(refs.get(id2).name, "Plans.pdf");
  assert.equal(refs.get(id1).contentType, "image/jpeg");
  assert.equal(fileRefs(null).size, 0);
  console.log("ok fileRefs");
}

// the Subcontractors directory is website-only: staff edits there never reach the Projects app sync (owner 2026-12-09)
{
  assert.ok(webOnly("subs/diaz-tile"));
  assert.ok(!webOnly("projects/ar54/subs/x"), "only the top-level collection");
  assert.ok(!webOnly("projects/ar54") && !webOnly("review/x") && !webOnly("ops/state"));
  assert.ok(webOnly("ops/apbills"), "Unpaid Bills list stays on the website (ap-import.mjs)");
  assert.ok(webOnly("projects/ar54/guestphotos/g_1"), "guests' file inbox stays on the website");
  assert.ok(!webOnly("projects/ar54/photos/ph_20261208"));
  // Leads stay on the website (managers only, 0055; owner OK 2026-12-14)
  for (const p of ["leads/n12", "lead_contacts/n22", "lead_campaigns/x", "lead_optouts/x", "lead_inbox/x"]) assert.ok(webOnly(p), p);
  assert.ok(!webOnly("projects/ar54/leads/x") && !webOnly("leadsx/y"));
  console.log("ok webOnly");
}

// feed: records other scripts wrote through the sync door reach the run; the sync's own writes don't echo (2026-12-08)
{
  const D = { vendor: "Prospect Steel", invoiceNo: "11320", amount: 4000 }, D2 = { ...D, attachments: [{ id: "a".repeat(32), name: "x.pdf" }] };
  const h = { "projects/p/invoices/tracked": fp(D), "projects/p/photos/ph_1": fp({ count: 1 }) };
  const row = (path, source, op, after, seq = 1) => ({ seq, path, source, op, after });
  const got = feedRows([
    row("projects/p/invoices/new", "sync", "set", D),               // records fix / backfill: untracked → in
    row("projects/p/invoices/tracked", "sync", "set", D),           // the sync's own write, matches the commit → out (no echo)
    row("projects/p/invoices/tracked", "sync", "set", D2),          // hub-attach added a file to a tracked record → in
    row("projects/p/photos/ph_1", "sync", "set", { count: 1 }),     // own write → out
    row("projects/p/invoices/gone", "sync", "delete", null),        // deletes through the sync door → out (full run asks)
    row("projects/p/punch/x", "web", "set", { t: 1 }),              // a person → in
    row("projects/p/punch/y", "web", "delete", null),               // a person deleted → in
    row("ops/apbills", "sync", "set", { bills: [] }),               // web-only → out
    row("subs/diaz-tile", "web", "set", { name: "Diaz" }),          // web-only → out
    row("projects/p/guestphotos/g_1", "web", "set", { n: 1 }),      // web-only → out
    row("ops/hubsync", "sync", "set", { seq: 1 }),                  // the sync's state → out
    row("bad", "web", "set", {}),                                   // not a record path → out
  ], h).map((r) => `${r.path}:${r.op}`);
  assert.deepEqual(got, ["projects/p/invoices/new:set", "projects/p/invoices/tracked:set", "projects/p/punch/x:set", "projects/p/punch/y:delete"]);
  assert.equal(feedRows([row("projects/p/invoices/tracked", "sync", "set", D2)], h)[0].after, D2);
  console.log("ok feedRows");
}

// review items: merged, never asked (owner 2026-12-10, Needs Your Call buttons)
{
  assert.ok(isReviewPath("review/sync-abc") && isReviewPath("projects/ar54/review/issue-1"));
  assert.ok(!isReviewPath("projects/ar54/invoices/x") && !isReviewPath("projects/ar54/review/a/b") && !isReviewPath(null));
  const art = { status: "open", title: "Bruin invoice", facts: ["run 2"], history: ["12-09 raised"] };
  const web = { status: "done", title: "Bruin invoice", facts: ["run 1"], resolution: "done", resolvedAt: "2026-12-10T15:00:00Z",
    resolvedByName: "Nicole", dismissKey: "invoice|bruin waste|48943|210.00", history: ["12-09 raised", "12-10 done by Nicole"] };
  const m = mergeReview(art, web);
  assert.equal(m.status, "done", "a website Done beats the artifact's open copy");
  assert.equal(m.resolvedByName, "Nicole");
  assert.deepEqual(m.facts, ["run 2"], "the run's facts are kept");
  assert.deepEqual(m.history, ["12-09 raised", "12-10 done by Nicole"], "history from both sides, each line once");
  const ap = mergeReview({ status: "applied", appliedAt: "2026-12-10T18:00:00Z" }, { status: "accepted", answeredAt: "2026-12-10T16:00:00Z", answerNote: "ok" });
  assert.equal(ap.status, "applied", "the artifact's newer 'applied' beats the website 'accepted'");
  assert.equal(ap.answerNote, "ok", "a field only one side has is kept");
  const ro = mergeReview({ status: "ignored", resolvedAt: "2026-12-09T10:00:00Z" }, { status: "open", reopenedAt: "2026-12-10T09:00:00Z", reopenedByName: "Nick" });
  assert.equal(ro.status, "open", "a website Reopen beats an older Ignore");
  const cl = mergeReview({ status: "open", title: "re-raised" }, { status: "ignored", resolvedAt: "2026-12-10T09:00:00Z" });
  assert.equal(cl.status, "ignored", "a closed item is never set back to open by the run");
  const p = "projects/ar54/review/issue-1", A1 = { data: art, version: 2 }, W1 = { data: web, version: 5 };
  assert.equal(decide(p, A1, W1, fp({ other: 1 })).act, "ask");
  const x = instead(p, A1, W1, new Set());
  assert.equal(x.act, "merge", "review items are merged instead of asked");
  assert.equal(x.data.status, "done");
  console.log("ok review merge");
}

// a delete in the artifact that comes from Nick's own Yes on a removal item is mirrored without asking
{
  const items = [
    ["projects/122-adams-way/review/dup-est", { status: "applied", proposed: { remove: "estimates/e1" } }],
    ["review/cleanup-ar54", { status: "applied", proposed: { op: "delete", path: "projects/ar54/documents/d9" } }],
    ["projects/ar54/review/dup-inv", { status: "applied", proposed: { remove: ["invoices/inv_dup", 7, null] } }],
    ["projects/ar54/review/open-rm", { status: "open", proposed: { remove: "invoices/inv_open" } }],
    ["projects/ar54/review/acc-rm", { status: "accepted", proposed: { remove: "invoices/inv_acc" } }],
  ];
  const rm = appliedRemoves(items);
  assert.deepEqual([...rm].sort(), ["projects/122-adams-way/estimates/e1", "projects/ar54/documents/d9", "projects/ar54/invoices/inv_dup"]);
  const W = { data: { vendor: "Prospect Steel", amount: 100 }, version: 4 };
  assert.equal(instead("projects/ar54/invoices/inv_dup", null, W, rm).act, "mirrorDelete");
  assert.equal(instead("projects/ar54/invoices/inv_open", null, W, rm).act, "ask", "an unanswered removal still asks");
  assert.equal(instead("projects/ar54/invoices/inv_dup", W, null, rm).act, "ask", "a website-side delete still asks");
  console.log("ok applied removals");
}

// supplier records changed on both sides: the website version stays, logged, never asked (RULES §10)
{
  for (const vendor of ["Builders FirstSource", "Montrose Millwork", "Timberline Ace Hardware", "Viking Rentals-Telluride", "England Fence", "Bruin Waste Management", "Fuel Express"]) {
    const a = { data: { vendor, amount: 10 }, version: 1 }, w = { data: { vendor, amount: 12 }, version: 2 };
    assert.equal(instead("projects/ar54/invoices/s1", a, w, new Set()).act, "keepWeb", vendor);
    assert.deepEqual(instead("projects/ar54/invoices/s1", null, w, new Set()), { act: "ask", noAsk: "supplier" }, vendor + " delete");
  }
  const sub = instead("projects/ar54/invoices/p1", { data: { vendor: "Prospect Steel", amount: 1 }, version: 1 }, { data: { vendor: "Prospect Steel", amount: 2 }, version: 2 }, new Set());
  assert.deepEqual(sub, { act: "ask" }, "a subcontractor still asks");
  console.log("ok supplier no-ask");
}

// project facts (0047): the new keys live on the project record, which syncs whole, both ways
{
  const base = { name: "P", address: "1 Main St" };
  assert.equal(webOnly("projects/p"), false);
  for (const k of ["facts", "factsMoney", "notesArchive"]) assert.notEqual(fp({ ...base, [k]: { x: 1 } }), fp(base), k + " must count as a change");
  assert.notEqual(fp({ ...base, facts: { owner: { name: "A" } } }), fp({ ...base, facts: { owner: { name: "B" } } }), "nested facts must count");
  console.log("ok project facts sync");
}

// project status (0052): a status set on the website reaches the Projects app (and back) like any project field;
// the artifact's own whole-record saves keep it (its Settings save spreads the record it read)
{
  const base = { name: "40 Mt. Wilson Bathroom Remodel", address: "40 Mount Wilson Way" };
  const closed = { ...base, status: "closed" };
  assert.equal(webOnly("projects/40-mt-wilson-bathroom"), false, "project records are copied both ways");
  assert.notEqual(fp(closed), fp(base), "status must count as a change");
  assert.equal(decide("projects/x", { data: base }, { data: closed }, fp(base)).act, "toArt", "closed on the website → Projects app");
  assert.equal(decide("projects/x", { data: { ...closed, status: "active" } }, { data: closed }, fp(closed)).act, "toWeb", "reopened in the Projects app → website");
  assert.equal(decide("projects/x", { data: { ...closed } }, { data: { ...closed } }, fp(closed)).act, "same", "an artifact save that keeps the status is no conflict");
  console.log("ok project status sync");
}
// budget lines for bills copied from the Projects app (owner decision 5, 2026-12-11)
{
  const { lineFor } = await import("./hub-twoway.mjs");
  const recs = { "projects/p1": { categories: [{ id: "elec", name: "Electrical" }, { id: "plumb", name: "Plumbing" }] } };
  const get = (p) => recs[p];
  const est = [{ id: "e1", vendor: "Made-Up Sparks LLC", status: "accepted", category: "elec" },
    { id: "e2", vendor: "Made-Up Drip", status: "accepted", category: "plumb" }, { id: "e3", vendor: "Made-Up Drip", status: "accepted", category: "elec" },
    { id: "e4", vendor: "EAS Framing", status: "accepted", category: "elec" },
    { id: "e5", vendor: "Builders FirstSource", status: "accepted", category: "elec" }, { id: "e6", vendor: "Builders FirstSource", status: "accepted", category: "plumb" }];
  const one = lineFor("projects/p1/invoices/i1", { vendor: "Made-Up Sparks", amount: 10 }, get, est, "2026-12-11T00:00:00Z");
  assert.deepEqual([one.data.category, one.data.estimateId, one.data.lineAuto, one.ask], ["elec", "e1", true, undefined], "one accepted proposal → auto line");
  const amb = lineFor("projects/p1/invoices/i2", { vendor: "Made-Up Drip", amount: 10 }, get, est, "2026-12-11T00:00:00Z");
  assert.equal(amb.data.category, undefined); assert.equal(amb.askPath, "projects/p1/review/bl_i2"); assert.equal(amb.ask.kind, "assign");
  recs["projects/p1/review/bl_i2"] = { status: "open" };
  assert.equal(lineFor("projects/p1/invoices/i2", { vendor: "Made-Up Drip" }, get, est).ask, undefined, "asked once");
  const eas = lineFor("projects/p1/invoices/i3", { vendor: "EAS Framing" }, get, est);
  assert.equal(eas.data.category, undefined); assert.equal(eas.ask, undefined, "EAS Framing: our crew, never matched");
  const sup = lineFor("projects/p1/invoices/i4", { vendor: "Builders FirstSource" }, get, est);
  assert.equal(sup.ask, undefined, "suppliers are never asked about");
  const kept = { vendor: "Made-Up Sparks", category: "plumb" };
  assert.equal(lineFor("projects/p1/invoices/i5", kept, get, est).data, kept, "a bill on a line is left alone");
  assert.equal(lineFor("projects/p1/estimates/x", { vendor: "Made-Up Sparks" }, get, est).data.category, undefined, "only invoices");
  console.log("ok budget lines for copied bills");
}

// a budget line someone typed ("+ Add" in the Budget line type-ahead, owner 2026-12-11): it lives in the project
// record's `categories` with a new id ("u-garage-doors") and travels with the project both ways, untouched; bills
// copied from the Projects app find it; the company's list of names (ops/budget-line-names) stays on the website
{
  const { lineFor } = await import("./hub-twoway.mjs");
  const line = { id: "u-garage-doors", name: "Garage Doors", code: "", group: "", note: "", budget: 0 };
  const before = { name: "Made-Up Project", categories: [{ id: "elec", name: "Electrical", budget: 1000 }] };
  const after = { ...before, categories: [...before.categories, line] };
  assert.notEqual(fp(after), fp(before), "a new line counts as a change");
  const d = decide("projects/p1", { data: before }, { data: after }, fp(before));
  assert.equal(d.act, "toArt", "added on the website → copied to the Projects app");
  assert.equal(d.fp, fp(after));
  const copied = JSON.parse(JSON.stringify(after));   // what db_write sends: the whole record
  assert.deepEqual(copied.categories.at(-1), line, "the new line arrives whole: same id, name and $0 budget");
  assert.equal(decide("projects/p1", { data: copied }, { data: after }, fp(after)).act, "same", "the artifact keeps it: in step");
  const later = { ...copied, categories: copied.categories.map((c) => (c.id === "u-garage-doors" ? { ...c, budget: 18500 } : c)) };
  assert.equal(decide("projects/p1", { data: later }, { data: after }, fp(after)).act, "toWeb", "a budget typed on it in the Projects app comes back on the same id");
  const recs = { "projects/p1": after };
  const est = [{ id: "e9", vendor: "Made-Up Overhead Doors", status: "accepted", category: "u-garage-doors" }];
  const bill = lineFor("projects/p1/invoices/i9", { vendor: "Made-Up Overhead Doors", amount: 4200 }, (p) => recs[p], est, "2026-12-11T00:00:00Z");
  assert.equal(bill.data.category, "u-garage-doors", "a copied bill goes on the typed line (one accepted proposal on it)");
  assert.equal(webOnly("ops/budget-line-names"), true, "the company's name list is website only");
  assert.equal(webOnly("projects/p1"), false);
  console.log("ok typed budget lines sync");
}

{ // an event edited in the Projects app keeps the people invited on the website (its form has no Invite people box)
  const web = { title: "Walk", attendees: [{ kind: "sub", ref: "s1", name: "S" }] }, art = { title: "Walk 2" };
  assert.deepEqual(keepInvites("projects/p1/events/e1", art, web), { title: "Walk 2", attendees: web.attendees });
  assert.equal(keepInvites("projects/p1/events/e1", { title: "x", attendees: [] }, web).attendees.length, 0, "the app's own list wins");
  assert.equal(keepInvites("projects/p1/punch/e1", art, web), art, "events only");
  assert.equal(keepInvites("projects/p1/events/e1", art, null), art, "new from the app");
  console.log("ok invites kept");
}

// export file names → collection paths, incl. the company-wide calendar projects/__company/events (2026-12-17)
{
  assert.equal(artFileColl("review"), "review");
  assert.equal(artFileColl("projects__225-n-willow__invoices"), "projects/225-n-willow/invoices");
  assert.equal(artFileColl("projects____company__events"), "projects/__company/events");
  assert.equal(artFileColl("projects____company__review"), "projects/__company/review");
  console.log("ok artFileColl");
}
