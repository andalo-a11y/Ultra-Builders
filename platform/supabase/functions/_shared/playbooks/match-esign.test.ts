import { test } from "node:test";
import assert from "node:assert/strict";
import { matchProject, type ProjectKeys } from "./match-project.ts";
import { classifySignEmail } from "./esign.ts";

const P = (o: Partial<ProjectKeys> & { id: string }): ProjectKeys => ({ name: o.id, permits: [], lots: [], addresses: [], aliases: [], owners: [], architectJobs: [], senders: [], active: true, ...o });
const projects = [
  P({ id: "p225", permits: ["BLD-2025-0412"], addresses: ["225 N Willow St"], aliases: ["225 N Willow", "Willow"], owners: ["Ann Hartley"] }),
  P({ id: "p306", addresses: ["306 N Willow St"], lots: ["Lot 7"], owners: ["Jane Peacock"] }),
  P({ id: "p308", addresses: ["308 N Willow St"], lots: ["Lot 8"], senders: ["pm@arch.test"] }),
  P({ id: "p110", addresses: ["110 Lawson Overlook"], aliases: ["110 Cabin", "Lawson ADU"], senders: ["pm@arch.test"] }),
  P({ id: "old", addresses: ["1 Old Rd"], permits: ["BLD-2019-0001"], active: false }),
];
const mail = (o: Partial<Parameters<typeof matchProject>[0]>) => ({ subject: "", body: "", from: "x@y.test", permits: [], lots: [], addresses: [], ...o });

test("permit number beats a '0 NO STREET' portal address", () => {
  const r = matchProject(mail({ subject: "Inspection scheduled", permits: ["BLD 2025-0412"], addresses: ["0 NO STREET"] }), projects);
  assert.equal(r.projectId, "p225"); assert.equal(r.strength, "strong");
});

test("adjacent lots stay apart; ADU alias matches; no partial-word matches", () => {
  assert.equal(matchProject(mail({ lots: ["lot 8"] }), projects).projectId, "p308");
  assert.equal(matchProject(mail({ body: "Framing at the Lawson ADU is ready" }), projects).projectId, "p110");
  assert.equal(matchProject(mail({ body: "Willowbrook subdivision meeting" }), projects).projectId, null);
});

test("sender history alone with two active jobs → ask; owner name → medium", () => {
  const r = matchProject(mail({ from: "PM@arch.test" }), projects);
  assert.equal(r.projectId, null); assert.equal(r.candidates.length, 2);
  assert.equal(matchProject(mail({ body: "Jane Peacock asked about tile" }), projects).strength, "medium");
});

test("review 2026-12-07: one-word aliases, bare lots, ranges, surnames and closed twins never auto-match", () => {
  const w = matchProject(mail({ body: "Statement from Willow Creek Lumber" }), projects);
  assert.equal(w.projectId, null); assert.equal(w.strength, "weak");
  assert.equal(matchProject(mail({ lots: ["8"] }), projects).strength, "medium");
  assert.equal(matchProject(mail({ lots: ["Lot 8"] }), projects).projectId, "p308");
  assert.equal(matchProject(mail({ body: "Delivery to 306-308 N Willow St" }), projects).projectId, null);
  assert.equal(matchProject(mail({ body: "Peacock Electric invoice" }), projects).projectId, null);
  const twins = [P({ id: "new", addresses: ["9 Elk Rd"] }), P({ id: "old", addresses: ["9 Elk Rd"], active: false })];
  assert.equal(matchProject(mail({ addresses: ["9 Elk Rd"] }), twins).projectId, null);
  assert.equal(matchProject(mail({ from: "PM <pm@arch.test>" }), [projects[2]]).projectId, null);
  assert.deepEqual(matchProject(mail({ from: "PM <pm@arch.test>" }), [projects[2]]).candidates, ["p308"]);
});

test("e-sign: real service domains only; status and document read from the subject", () => {
  const ok = { pass: true };
  assert.deepEqual(classifySignEmail("DocuSign <dse_na3@docusign.net>", "Completed: Lien Waiver - Pro Services LLC", ok),
    { service: "docusign", status: "completed", document: "Lien Waiver - Pro Services LLC", signer: null });
  assert.equal(classifySignEmail("Dropbox Sign <noreply@mail.hellosign.com>", "Bob Smith has signed \"Subcontract 225\"", ok)?.status, "signed_by_one");
  assert.equal(classifySignEmail("DocuSign <dse@docusign.net.evil.test>", "Completed: Contract", ok), null);
  assert.equal(classifySignEmail("Adobe Sign <adobesign@adobesign.com>", "Contract 306 was declined", ok)?.status, "declined");
  assert.equal(classifySignEmail("DocuSign <dse@docusign.net>", "Your weekly newsletter", ok), null);
  // review 2026-12-07: titles can't fake a status; lists, employee domains and unauthenticated mail are refused
  assert.equal(classifySignEmail("DocuSign <dse@docusign.net>", "Please DocuSign: Completed Punch List Sign-off", ok)?.status, "sent");
  assert.equal(classifySignEmail("DocuSign <dse@docusign.net>", "Please DocuSign: Credit for voided checks", ok)?.status, "sent");
  assert.equal(classifySignEmail("attacker@evil.com, x@docusign.net", "Completed: X", ok), null);
  assert.equal(classifySignEmail("someone@adobe.com", "Completed: X", ok), null);
  assert.equal(classifySignEmail("DocuSign <dse@docusign.net>", "Completed: X", { pass: false }), null);
});
