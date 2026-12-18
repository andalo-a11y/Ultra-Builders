// Unit tests for the closeout binder rules (src/hub/closeout-core.ts): model numbers, suggestions from invoices
// (products and team, once each, dismissed ones stay gone, EAS Framing never), tidy (only known fields, files only
// from the site's store), the printed model (confirmed rows only, binder order, warranty files first). Made-up data only.
//   node --no-warnings scripts/closeout.test.mjs
import assert from "node:assert/strict";
import vm from "node:vm";
import { BINDER_CORE_JS } from "../src/hub/closeout-core.ts";
const ctx = {}; vm.createContext(ctx); vm.runInContext(BINDER_CORE_JS + ";this.CB = CB;", ctx);
const CB = ctx.CB, J = (x) => JSON.parse(JSON.stringify(x));
let failed = 0;
const t = (n, f) => { try { f(); } catch (e) { failed++; console.log(`FAIL ${n}: ${e.message.split("\n")[0]}`); } };

t("model numbers", () => {
  assert.deepEqual(J(CB.models("Thermador fridge T30IB100SP, range PRI30LBHU; microwave MU30WSU")), ["T30IB100SP", "PRI30LBHU", "MU30WSU"]);
  assert.deepEqual(J(CB.models("Brizo 65332LF-PNLHP + HL5339-PN")), ["65332LF-PNLHP", "HL5339-PN"]);
  assert.deepEqual(J(CB.models("Invoice INV-10234 PO 5512 framing labor 2026")), [], "invoice / PO numbers and plain numbers are not models");
});
const invs = [
  { id: "i1", vendor: "Rehearsal Appliance", invoiceNo: "77", category: "Appliances", description: "Fridge T30IB100SP and range PRI30LBHU" },
  { id: "i2", vendor: "Rehearsal Appliance", invoiceNo: "78", description: "Delivery fee" },
  { id: "i3", vendor: "EAS Framing", invoiceNo: "5", description: "Framing labor XJ500A" },
  { id: "i4", vendor: "Rehearsal Plumbing LLC", invoiceNo: "9", description: "Brizo faucet 63043LF-PN" },
  { id: "i5", vendor: "Rehearsal Drywall", invoiceNo: "1", category: "Drywall", description: "Hang and tape" },
];
t("product suggestions", () => {
  const s = J(CB.productSuggestions(invs, []));
  assert.deepEqual(s.map((x) => x.sourceKey), ["inv:i1", "inv:i4"], "only invoices naming a product; EAS Framing never");
  assert.equal(s[0].group, "Appliances"); assert.equal(s[0].model, "T30IB100SP, PRI30LBHU"); assert.equal(s[0].supplier, "Rehearsal Appliance");
  assert.equal(s[1].group, "Plumbing fixtures"); assert.equal(s[0].status, "suggested");
  assert.equal(s[0].source.no, "77");
  const after = J(CB.productSuggestions(invs, [{ kind: "product", status: "confirmed", sourceKey: "inv:i1" }, { kind: "product", status: "dismissed", sourceKey: "inv:i4" }]));
  assert.deepEqual(after, [], "confirmed or dismissed: not suggested again");
});
t("team suggestions", () => {
  const s = J(CB.teamSuggestions(invs, []));
  assert.deepEqual(s.map((x) => x.company), ["Rehearsal Appliance", "Rehearsal Plumbing LLC", "Rehearsal Drywall"], "one per company, EAS Framing never");
  assert.equal(s[0].scope, "Appliances; Delivery fee");
  const known = J(CB.teamSuggestions(invs, [{ kind: "team", status: "confirmed", company: "Rehearsal Plumbing, Inc." }, { kind: "team", status: "dismissed", sourceKey: "vendor:rehearsal drywall" }]));
  assert.deepEqual(known.map((x) => x.company), ["Rehearsal Appliance"], "a company already on the team (other spelling) or dismissed is not suggested");
});
t("contacts", () => {
  const c = J(CB.parseContacts("Pat Lee | PM | 970-555-0100 | pat@example.com\n\nOffice | | 970-555-0101"));
  assert.equal(c.length, 2); assert.equal(c[1].phone, "970-555-0101"); assert.equal(c[1].email, "");
  assert.equal(CB.contactsText(c), "Pat Lee | PM | 970-555-0100 | pat@example.com\nOffice |  | 970-555-0101");
});
t("tidy", () => {
  assert.equal(CB.tidy({ kind: "x" }), null);
  const r = J(CB.tidy({ kind: "warranty", item: " Marvin warranty ", inBinder: 1, evil: "<script>", files: [{ url: "/_blob/" + "a".repeat(32), name: "w.pdf" }, { url: "https://evil.example/x.pdf" }] }));
  assert.equal(r.item, "Marvin warranty"); assert.equal(r.inBinder, true); assert.equal(r.evil, undefined); assert.equal(r.files.length, 1, "only files from the site's store");
  assert.equal(r.status, "confirmed");
});
t("printed model", () => {
  const f = (n) => ({ url: "/_blob/" + n.repeat(32), name: n + ".pdf" });
  const rows = [
    { kind: "team", status: "confirmed", group: "Suppliers", company: "S" },
    { kind: "team", status: "confirmed", group: "Owner & owner's reps", company: "O" },
    { kind: "team", status: "suggested", group: "Suppliers", company: "Not yet" },
    { kind: "finish", status: "confirmed", room: "Living", surface: "Walls", order: 2 },
    { kind: "finish", status: "confirmed", room: "Kitchen", surface: "Floor", order: 1 },
    { kind: "product", status: "confirmed", group: "Plumbing fixtures", item: "Faucet", files: [f("b")] },
    { kind: "product", status: "dismissed", group: "Appliances", item: "Gone" },
    { kind: "warranty", status: "confirmed", item: "Contract warranty", files: [f("a")] },
  ];
  const m = J(CB.model(rows));
  assert.deepEqual(m.team.map((g) => g.name), ["Owner & owner's reps", "Suppliers"], "binder order");
  assert.equal(m.team[1].rows.length, 1, "suggested rows are not printed");
  assert.deepEqual(m.finishes.map((g) => g.name), ["Kitchen", "Living"]);
  assert.deepEqual(m.products.map((g) => g.name), ["Plumbing fixtures"], "dismissed rows are not printed");
  assert.deepEqual(m.files.map((x) => x.file.name), ["a.pdf", "b.pdf"], "warranty files first, then product files");
  assert.equal(CB.gap(""), "To be confirmed"); assert.equal(CB.gap("Flat"), "Flat");
});
t("review fixes (not Codex reviewer, 2026-12-17)", () => {
  // no money copied into binder text: the note is left out, amounts and check numbers are cut
  const inv = [{ id: "i9", vendor: "Example Appliance", invoiceNo: "9", category: "Appliances", description: "Range RX30ZZ900 $4,850.00 paid ck 1123", notes: "Balance $4,850 due" }];
  const ps = J(CB.productSuggestions(inv, []));
  assert.equal(ps.length, 1); assert.ok(!/\$|4,850|1123|balance/i.test(JSON.stringify(ps)), JSON.stringify(ps));
  assert.ok(ps[0].model.includes("RX30ZZ900"));
  const ts = J(CB.teamSuggestions(inv, []));
  assert.ok(!/\$|4,850|1123/.test(JSON.stringify(ts)), JSON.stringify(ts));
  // EAS Framing in any spelling is our own crew
  for (const v of ["EAS Framing", "E.A.S. Framing", "EAS-Framing LLC", "eas framing inc"])
    assert.equal(CB.teamSuggestions([{ id: "x", vendor: v, category: "Framing" }], []).length, 0, v);
  assert.equal(CB.teamSuggestions([{ id: "x", vendor: "Easton Framing", category: "Framing" }], []).length, 1);
  // control characters pdf-lib can't print are stripped on save
  assert.equal(CB.tidy({ kind: "finish", room: "Kitchen\u0085", surface: "Walls\u007f", item: "x" }).room, "Kitchen");
  // source: only the known fields; createdAt only an ISO time
  const t = CB.tidy({ kind: "product", item: "x", source: { kind: "invoice", id: "i9", amount: 4850, deep: { a: 1 } }, createdAt: "<b>" });
  assert.deepEqual(J(Object.keys(t.source).sort()), ["date", "id", "kind", "no", "vendor"]); assert.ok(!("createdAt" in t));
  // a file pointing anywhere but the site's own store is never printed
  const m = CB.model([{ id: "w", kind: "warranty", status: "confirmed", item: "x", files: [{ url: "javascript:alert(1)", name: "bad" }, { url: "/_blob/" + "a".repeat(32), name: "ok" }] }]);
  assert.deepEqual(J(m.files.map((x) => x.file.name)), ["ok"]);
});
if (failed) { console.log(`closeout tests: ${failed} failed`); process.exit(1); }
console.log("closeout tests passed");
