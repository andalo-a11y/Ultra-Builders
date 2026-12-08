// node scripts/subs-import.test.mjs — rules of the Subcontractors directory (src/lib/subs-core.ts) and its import
// (scripts/subs-import.mjs). Made-up businesses, plus a check of the real data file's shape.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildRecords, plan, same } from "./subs-import.mjs";
import { c3Reason, cleanSub, cleanUrl, isEas, subMissing, subSlug } from "../src/lib/subs-core.ts";

const who = { name: "Test", origin: "staff", now: "2026-12-09T00:00:00Z", rev: 1 };
const ok = (d) => cleanSub(d, who);

// a normal card: unknown keys dropped, text trimmed, website forced to https
{
  const { sub, errors } = ok({ name: "  Acme Tile  ", trade: "Tile", group: "sub", evil: "x", phones: [{ label: "Office", number: "(970) 555-0100", source: "inv 1" }],
    emails: [{ address: "office@acme.example", source: "inv 1" }], addresses: [{ label: "Business", text: "1 Main St, Montrose, CO 81401", source: "inv 1" }],
    website: { url: "http://acme.example/contact", source: "web" }, projects: ["225-n-willow", "../x", "225-n-willow"] });
  assert.deepEqual(errors, []);
  assert.equal(sub.name, "Acme Tile");
  assert.equal(sub.evil, undefined);
  assert.equal(sub.website.url, "https://acme.example/contact");
  assert.deepEqual(sub.projects, ["225-n-willow"]);
  assert.deepEqual(subMissing(sub), []);
  console.log("ok clean card");
}
// refusals
{
  const bad = (d) => ok({ name: "Acme", ...d }).errors;
  assert.ok(bad({ name: "" }).length || ok({ name: "" }).errors.length, "name required");
  assert.ok(bad({ notes: "EIN 84-1234567" }).length, "tax ID refused");
  assert.ok(bad({ notes: "SSN 123-45-6789" }).length, "SSN refused");
  assert.ok(bad({ notes: "Routing 102000021 acct 12345678" }).length, "bank info refused");
  assert.ok(bad({ notes: "GL policy number CPP1234" }).length, "insurance policy refused");
  assert.ok(bad({ notes: "W-9 on file" }).length, "W-9 details are not stored here");
  assert.ok(bad({ phones: [{ number: "call me" }] }).length, "bad phone");
  assert.ok(bad({ emails: [{ address: "nope" }] }).length, "bad email");
  assert.ok(bad({ website: { url: "javascript:alert(1)" } }).length, "script link refused");
  assert.ok(bad({ website: { url: "data:text/html,x" } }).length, "data link refused");
  assert.equal(cleanUrl("https://x.example/\"><script>"), null);
  assert.ok(bad({ name: "EAS Framing Construction LLC", group: "sub" }).length, "EAS only under Our crew");
  assert.deepEqual(ok({ name: "EAS Framing Construction LLC", group: "crew" }).errors, []);
  assert.ok(isEas("EAS Framing") && !isEas("Easton Supply"));
  // a long invoice number in a source is fine; the same digits as a value are not
  assert.equal(c3Reason("Invoice 161692087, 9/18/26", true), null);
  assert.ok(c3Reason("161692087"));
  // zip+4 and phone numbers are not mistaken for tax IDs
  assert.deepEqual(ok({ name: "Z", addresses: [{ text: "65878 Lincoln Rd, Montrose, CO 81401-8336" }], phones: [{ number: "+1 (970) 417-8693" }] }).errors, []);
  console.log("ok refusals");
}
assert.equal(subSlug("Baja's Drywall & Paint, LLC"), "baja-s-drywall-and-paint-llc");
assert.equal(subSlug("!!!"), "business");

// the real data file: valid, unique ids, EAS only under Our crew, nobody else in Our crew, no C3
{
  const file = JSON.parse(readFileSync(new URL("./data/subs.json", import.meta.url), "utf8"));
  const { records, errors } = buildRecords(file, "2026-12-09T00:00:00Z");
  assert.deepEqual(errors, []);
  assert.ok(records.length >= 90, "every sub and supplier is listed");
  const crew = records.filter((r) => r.data.group === "crew");
  assert.deepEqual(crew.map((r) => r.path), ["subs/eas-framing"]);
  assert.ok(!records.some((r) => r.data.group !== "crew" && isEas(r.data.name)));
  // every contact detail names its source
  for (const r of records) {
    for (const x of [...r.data.phones, ...r.data.emails, ...r.data.addresses, ...r.data.contacts]) assert.ok(x.source, `${r.path}: a value without a source`);
    if (r.data.website) assert.ok(r.data.website.source, `${r.path}: website without a source`);
  }
  // companies the rules keep apart stay apart (04-projects-app/RULES.md)
  const names = new Set(records.map((r) => r.data.name));
  // Pro Services LLC and Pro Services CO, LLC are one company (owner 12/09): one card, LLC as an alias
  assert.ok(!names.has("Pro Services LLC") && records.find((r) => r.data.name === "Pro Services CO, LLC")?.data.aliases.includes("Pro Services LLC"), "Pro Services merged");
  for (const n of ["Service Professionals LLC", "Pro Services CO, LLC", "Rocky Mountain Rebar", "Rocky Mountain Building Solutions", "West Co Electric, Inc", "San Juan Electric", "Telluride Custom Millworks",
    "Telluride Engineering", "Telluride Plumbing", "Telluride Rocks Works", "Montrose Millwork"]) assert.ok(names.has(n), `${n} has its own card`);
  // re-running the import is a no-op; staff edits are never overwritten
  const again = buildRecords(file, "2026-12-10T00:00:00Z").records;
  const cur = new Map(records.map((r) => [r.path, { data: r.data, version: 3 }]));
  const p1 = plan(again, cur);
  assert.equal(p1.same.length, records.length); assert.equal(p1.create.length + p1.update.length, 0);
  const edited = new Map(cur); edited.set("subs/diaz-tile", { data: { ...cur.get("subs/diaz-tile").data, origin: "staff", notes: "staff note" }, version: 4 });
  edited.delete("subs/cumulus");
  const changed = new Map(edited); changed.set("subs/snipps", { data: { ...cur.get("subs/snipps").data, trade: "old", rev: 2 }, version: 5 });
  const p2 = plan(again, changed);
  assert.deepEqual(p2.kept.map((k) => k.path), ["subs/diaz-tile"]);
  assert.deepEqual(p2.create.map((k) => k.path), ["subs/cumulus"]);
  assert.deepEqual(p2.update.map((k) => k.path), ["subs/snipps"]);
  assert.equal(p2.update[0].data.rev, 3, "rev goes up on an update");
  assert.equal(p2.update[0].cur.version, 5, "written against the version read");
  assert.ok(same(records[0].data, again[0].data));
  console.log("ok data file and import plan");
}
// a bad file is refused as a whole
assert.ok(buildRecords({ subs: [{ id: "a", name: "A" }, { id: "a", name: "B" }] }).errors.length, "duplicate id");
assert.ok(buildRecords({ subs: [{ id: "Bad Id", name: "A" }] }).errors.length, "bad id");
assert.ok(buildRecords({ subs: [{ id: "eas", name: "EAS Framing", group: "supplier" }] }).errors.length, "EAS as a supplier");
assert.ok(buildRecords({}).errors.length);
console.log("subs-import tests passed");
