// node scripts/hub-twoway.test.mjs — decision rules of the two-way sync
import assert from "node:assert/strict";
import { decide, fp, fileRefs, webOnly } from "./hub-twoway.mjs";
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
  assert.ok(!webOnly("projects/ar54") && !webOnly("ops/apbills") && !webOnly("review/x"));
  console.log("ok webOnly");
}
