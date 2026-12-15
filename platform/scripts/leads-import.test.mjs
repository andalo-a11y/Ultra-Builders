// node --no-warnings scripts/leads-import.test.mjs — rules of a lead (src/lib/leads-core.ts) and the one-time Notion
// import (scripts/leads-import.mjs). Made-up rows only: the real export holds personal data and lives outside git.
import assert from "node:assert/strict";
import { buildRecords, plan, same, notesToLines, placeKeys, dropParcelNumbers } from "./leads-import.mjs";
import { cleanLead, cleanContact, score, withStage, okLeadId, newId, cleanUrl } from "../src/lib/leads-core.ts";
import { c3Reason } from "../src/lib/subs-core.ts";

const who = { name: "Test", origin: "staff", now: "2026-12-14T00:00:00Z" };
const lead = (d) => cleanLead(d, who, c3Reason);

// a normal lead: unknown keys dropped, text trimmed, https evidence, architect added to the contact list
{
  const { lead: l, errors } = lead({ title: "  Lot 1 Example  ", stage: "meeting", type: "owner", evil: "x", architectId: "c-abc",
    people: [{ name: "Pat Example", role: "Owner", email: "pat@example.test", phone: "(970) 555-0100", source: "Wrote to us" }],
    evidence: [{ url: "http://records.example.test/x", label: "record" }], ownsLot: true, budgetFits: true, startsSoon: false, hasArchitect: true });
  assert.deepEqual(errors, []);
  assert.equal(l.title, "Lot 1 Example");
  assert.equal(l.evil, undefined);
  assert.equal(l.evidence[0].url, "https://records.example.test/x");
  assert.deepEqual(l.contactIds, ["c-abc"]);
  assert.equal(score(l), 8);
  assert.equal(l.origin, "staff");
  console.log("ok clean lead");
}
// refusals: C3 anywhere, bad phone / email / date / link / stage, no title
{
  const bad = (d) => lead({ title: "Lot 2", ...d }).errors;
  assert.ok(lead({ title: "" }).errors.length, "title required");
  assert.ok(bad({ lot: "SSN 123-45-6789" }).length, "SSN refused");
  assert.ok(bad({ timeline: [{ date: "2026-12-01", text: "EIN 84-1234567" }] }).length, "tax ID in a note refused");
  assert.ok(bad({ contactRoute: "Routing 102000021 acct 12345678" }).length, "bank info refused");
  assert.ok(bad({ nextStep: "GL policy number CPP1234" }).length, "insurance policy refused");
  assert.ok(bad({ people: [{ name: "X", phone: "call me" }] }).length, "bad phone");
  assert.ok(bad({ people: [{ name: "X", email: "nope" }] }).length, "bad email");
  assert.ok(bad({ nextDate: "12/20/2026" }).length, "bad date");
  assert.ok(bad({ stage: "maybe" }).length, "unknown stage");
  assert.ok(bad({ evidence: [{ url: "javascript:alert(1)" }] }).length, "script link refused");
  assert.equal(cleanUrl("data:text/html,x"), null);
  assert.ok(cleanContact({ name: "Firm", website: "javascript:alert(1)" }, who, c3Reason).errors.length);
  assert.ok(okLeadId("n12") && okLeadId(newId("l")) && !okLeadId("../x") && !okLeadId("A"));
  console.log("ok refusals");
}
// stage moves: a dated line, closedAt set on close and cleared on reopen
{
  const { lead: l } = lead({ title: "Lot 3" });
  const won = withStage(l, "won", "Pat", "2026-12-14");
  assert.equal(won.closedAt, "2026-12-14");
  assert.equal(won.timeline.at(-1).text, "new → won");
  assert.equal(withStage(won, "won", "Pat", "2026-12-15"), won);
  assert.equal(withStage(won, "nurture", "Pat", "2026-12-15").closedAt, "");
  console.log("ok stages");
}
// notes → dated lines; place keys; parcel numbers
{
  const lines = notesToLines("First note.\n2026-11-05: second\n2026-11-12: third", "2026-10-26");
  assert.deepEqual(lines.map((l) => [l.date, l.text]), [["2026-10-26", "First note."], ["2026-11-05", "second"], ["2026-11-12", "third"]]);
  assert.deepEqual([...placeKeys("Lot 640-A, 306 Adams Ranch Rd")], ["lot 640a", "306 adams"]);
  assert.deepEqual([...placeKeys("421 E Columbia Ave")], ["421 columbia"]);
  assert.deepEqual([...placeKeys("15 employee apartments, 2,500 sq ft")], []);
  const p = dropParcelNumbers("aka 1 Highway 9 (former PIN 123456789012)");
  assert.ok(p.changed && !/\d{9}/.test(p.text));
  assert.equal(dropParcelNumbers("Lot 9").changed, false);
  console.log("ok helpers");
}
// a made-up export: contacts, links, duplicates both ways, email leads, parcel number dropped
const row = (id, o) => ({ "Lead ID": id, Name: `Row ${id}`, Stage: "New", Type: "Owner building", Source: "Referral", Town: "Telluride", Owner: "Pat",
  "Project or lot": null, Email: null, Phone: null, "Contact route": null, "Next step": null, "date:Next date:start": null,
  "Owns lot": "__YES__", "Budget fits": "__NO__", "Has architect": "__NO__", "Starts within 18 months": "__NO__", Evidence: null, Notes: null,
  createdTime: "2026-10-26 16:31:11Z", ...o });
const notion = { has_more: false, results: [
  row(1, { Name: "Example Architects", Type: "Architect / planner", Email: "studio@arch.example.test", Phone: "970-555-0101" }),
  row(2, { Name: "Example Planning", Type: "Architect / planner" }),
  row(3, { Name: "Example Realty", Type: "Agent", Email: "agent@realty.example.test" }),
  row(4, { Name: "Owner A: Lot 77B", "Project or lot": "Lot 77-B, 12 Example Rd", Email: "studio@arch.example.test", Stage: "Contacted", "Has architect": "__YES__",
    Notes: "Seen at DRB.\n2026-11-05: approved", Evidence: "https://records.example.test/a", "date:Next date:start": "2026-12-20" }),
  row(5, { Name: "Owner A again", "Project or lot": "12 Example Road", Type: "Developer", Source: "Mountain Village DRB", "Contact route": "Example Planning (applicant)" }),
  row(6, { Name: "Parcel", Type: "Public / government", Source: null, "Project or lot": "aka 5 Example Hwy (former PIN 123456789012)" }),
] };
const email = { leads: [{ id: "e1", title: "Example remodel", stage: "meeting", type: "remodel", source: "referral",
  people: [{ name: "Sam Example", email: "sam@example.test", source: "Wrote to us" }], timeline: [{ date: "2026-12-06", kind: "email", text: "Asked for a quote" }] }],
  contactNotes: [{ contact: "n2", date: "2026-12-07", kind: "email", text: "Offered consulting" }] };
const now = "2026-12-14T00:00:00Z";
{
  const r = buildRecords(notion, email, now);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.contacts.map((c) => [c.path, c.data.kind]), [["lead_contacts/n1", "architect"], ["lead_contacts/n2", "planner"], ["lead_contacts/n3", "agent"]]);
  assert.deepEqual(r.leads.map((l) => l.path), ["leads/n4", "leads/n5", "leads/n6", "leads/e1"]);
  const [a, b, c, e] = r.leads.map((l) => l.data);
  assert.equal(a.stage, "contacted");
  assert.equal(a.architectId, "n1");
  assert.equal(a.people[0].contactId, "n1");
  assert.equal(a.nextDate, "2026-12-20");
  assert.equal(score(a), 5);
  assert.deepEqual(a.timeline.map((l) => [l.date, l.kind]), [["2026-10-26", "added"], ["2026-10-26", "note"], ["2026-11-05", "note"]]);
  assert.deepEqual(a.notion, { leadId: 4, pageId: "", added: "2026-10-26 16:31:11Z" });
  assert.equal(a.origin, "import");
  assert.equal(b.architectId, "n2", "a planner named in the contact route is linked");
  assert.equal(b.source, "mvdrb");
  assert.deepEqual(a.dupes, ["n5"]);
  assert.deepEqual(b.dupes, ["n4"]);
  assert.deepEqual(r.dupes.map((d) => [d.a, d.b]), [["n4", "n5"]]);
  assert.ok(!/\d{9}/.test(c.lot) && r.notes.length === 1, "the parcel number is replaced and reported");
  assert.equal(e.type, "remodel");
  assert.equal(e.notion, null);
  assert.equal(e.timeline[0].kind, "added");
  assert.equal(r.contacts[1].data.timeline.at(-1).text, "Offered consulting");
  console.log("ok build");
}
// refusals stop the whole run: C3, unknown stage, repeated id, incomplete export
{
  const bad = (rows, more = false) => buildRecords({ has_more: more, results: rows }, null, now).errors;
  assert.ok(bad([row(9, { Notes: "SSN 123-45-6789" })]).length);
  assert.ok(bad([row(9, { Stage: "Maybe" })]).length);
  assert.ok(bad([row(9, {}), row(9, {})]).length);
  assert.ok(bad([row(9, {})], true).length);
  assert.ok(buildRecords(notion, { leads: [{ id: "n4", title: "x" }] }, now).errors.length, "an email lead can't take a Notion id");
  console.log("ok build refusals");
}
// re-runs: unchanged is a no-op, staff edits are kept, other changes update with the version
{
  const r1 = buildRecords(notion, email, now), r2 = buildRecords(notion, email, "2026-12-15T00:00:00Z");
  assert.ok(r1.leads.every((l, i) => same(l.data, r2.leads[i].data)), "a re-run on another day is the same");
  const records = [...r1.contacts, ...r1.leads];
  const current = new Map([
    ["leads/n4", { data: r1.leads[0].data, version: 3 }],
    ["leads/n5", { data: { ...r1.leads[1].data, origin: "staff", stage: "meeting" }, version: 5 }],
    ["leads/n6", { data: { ...r1.leads[2].data, nextStep: "old" }, version: 2 }],
  ]);
  const p = plan(records, current);
  assert.deepEqual(p.same.map((x) => x.path), ["leads/n4"]);
  assert.deepEqual(p.kept.map((x) => x.path), ["leads/n5"]);
  assert.deepEqual(p.update.map((x) => [x.path, x.cur.version]), [["leads/n6", 2]]);
  assert.equal(p.create.length, records.length - 3);
  console.log("ok plan");
}
console.log("LEADS IMPORT TESTS OK");
