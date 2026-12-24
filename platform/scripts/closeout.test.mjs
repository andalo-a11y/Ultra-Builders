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
  assert.equal(s[0].scope, "Appliances; Delivery", "the word fee is cut (money word, Codex R6-01)");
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
t("R6-01: no prices in binder rows, suggestions or the printed model (Codex R6-01)", () => {
  // Codex's reproduction: a price with a currency code and no dollar sign
  const codex = J(CB.productSuggestions([{ id: "c1", vendor: "Ex Appliance", invoiceNo: "1", category: "Appliances", description: "Oven AB123 at USD 1200.00 each" }], []));
  assert.equal(codex.length, 1);
  assert.ok(!/1200|USD|each/i.test(codex[0].item + " " + codex[0].description), JSON.stringify(codex[0]));
  assert.ok(codex[0].model.includes("AB123") && /Oven/.test(codex[0].item), "manufacturer/model words are kept");
  const leaks = [
    "Oven AB123 at USD 1200.00 each", "Range XY900 1.234,56 EUR", "€1.234,56 Wolf cooktop CT30", "Cooktop CT36 £899",
    "Labor 45/hr x 12", "Install @ 65 per hour", "Tile 12.50/sf", "Unit price 89.99", "Sconce SC200 12 each 34.00",
    "Fridge T30IB 2,400.00", "Faucet 63043LF 1250", "Paid by check no. 4411", "Balance due 3,000 net 30", "Toilet CST744 C$ 410",
    "Precio 1.200,00 pesos", "Pago de 500", "Hood HX54 1200 dollars", "Total 7,754", "deposit 50% on order", "Range 4,850.00",
    "Fee 20% T&M", "Markup 15 percent", "Hourly rate 85", "Washer WM3900 cost 1,099",
  ];
  for (const d of leaks) {
    const out = CB.scrubInv(d);
    assert.ok(!/\d{2,}[.,]\d{2}|\$|€|£|USD|EUR|1200|1250|1,099|4411|7,754|4,850|\b45\b|\b65\b|\b85\b|\b500\b|\b410\b|\b899\b|20%|15 percent|50%/i.test(out), `${d} -> ${out}`);
  }
  // product facts that look like numbers are kept
  for (const [d, keep] of [["Toilet CST744 1.28 gpf", "1.28 gpf"], ["Heat pump 2.50 ton", "2.50 ton"], ["Shower valve 2.00 gpm", "2.00 gpm"], ["Model 65332LF-PNLHP", "65332LF-PNLHP"], ["Door 36 in x 80 in", "36 in"], ["Andersen 400 Series casement", "400 Series"]])
    assert.ok(CB.scrubInv(d).includes(keep), `${d} -> ${CB.scrubInv(d)}`);
  // a confirmed suggestion, an import or a typed row: tidy cuts money from every text field and contact name/title
  const row = CB.tidy({ kind: "product", status: "confirmed", item: "Oven AB123 USD 1200.00", description: "at 1,200.00 each", model: "AB123", supplier: "Ex $5", serial: "S1" });
  assert.ok(!/1200|1,200|USD|\$/.test(JSON.stringify(row)), JSON.stringify(row)); assert.equal(row.model, "AB123");
  const team = CB.tidy({ kind: "team", company: "Ex Co", scope: "Framing 45/hr", contacts: [{ name: "Pat", title: "PM rate 90/hr", phone: "970.555.1234", email: "p@e.x" }] });
  assert.ok(!/45|90/.test(team.scope + team.contacts[0].title), JSON.stringify(team)); assert.equal(team.contacts[0].phone, "970.555.1234", "phones are not cut");
  // rows stored before this fix print clean: model() tidies again
  const m = J(CB.model([{ id: "old", kind: "product", status: "confirmed", group: "Appliances", item: "Oven AB123 at USD 1200.00 each", description: "Range RX $4,850.00 paid" }]));
  const printed = JSON.stringify(m);
  assert.ok(!/1200|4,850|USD|\$|paid/i.test(printed), printed);
  assert.equal(CB.hasMoney("USD 1200.00"), true); assert.equal(CB.hasMoney("Oven AB123"), false);
});
t("R7-01: no price in any wording reaches a suggestion or the printed binder (Codex R7-01)", () => {
  // each price wording, in a product line whose model number must survive
  const prices = ["for 95 pesos", "95 pesos", "95pesos", "MXN 95", "MXN95", "95 MXN", "MX$ 95", "$95", "95 dollars", "95 dólares", "a 95 dolares", "por 95 pesos cada uno", "USD95", "95USD", "USD1200",
    "95 bucks", "95 cents", "95 centavos", "for 95", "at 95", "@95", "95", "1200", "1,200", "1.200", "for 1200", "95 each", "95 ea", "95/ea", "95 c/u", "ninety-five dollars", "for one hundred twenty pesos",
    "noventa y cinco pesos", "mil doscientos pesos", "5 mil pesos", "2k dollars", "precio 95", "costo 95", "cuesta 95", "valor 95", "monto 95", "anticipo 95", "depósito 95", "IVA 16", "pagado 95", "saldo 95",
    "price 95", "cost 95", "worth 95", "owed 95", "MSRP 95", "budget 95", "allowance 95", "95 in total", "95 in cash", "95 w/ tax", "95 M.N.", "€95", "95 euros", "£95", "NET30", "CK1123", "check 95", "95 plus shipping", "abc 95 xyz"];
  const amount = /95|1200|1,200|1\.200|\b16\b|\b30\b|NET30|1123|peso|d[oó]lar|dollar|MXN|USD|euro|centavo|\bcents?\b|bucks|[$€£]|ninety|noventa|hundred|doscientos|\bmil\b|\b[25]\b/i;
  for (const name of ["Oven", "Horno"]) for (const pr of prices) for (const d of [`${name} AB123 ${pr}`, `${pr} ${name} AB123`, `${name} ${pr} AB123`, `${name} AB123, ${pr}, delivery`]) {
    const s = J(CB.productSuggestions([{ id: "q", vendor: "Example Appliance", invoiceNo: "7", category: "Appliances", description: d }], []))[0];
    assert.ok(s, `${d}: still suggested`);
    assert.ok(!amount.test([s.item, s.description, s.model, s.supplier].join(" | ")), `suggestion: ${d} -> ${JSON.stringify([s.item, s.description, s.model])}`);
    // Codex's path: the suggestion confirmed, then the model the screen and the PDF print
    const row = J(CB.model([{ ...J(CB.tidy({ ...s, status: "confirmed" })), id: "r" }])).products[0].rows[0];
    assert.ok(!amount.test([row.item, row.description, row.model, row.location, row.supplier].join(" | ")), `binder: ${d} -> ${JSON.stringify(row)}`);
    // a row confirmed BEFORE this rule, holding the invoice's own text
    const old = J(CB.model([{ id: "o", kind: "product", status: "confirmed", group: "Appliances", item: d, description: "Appliances · " + d, model: "AB123, USD1200", source: { kind: "invoice", id: "q" } }])).products[0].rows[0];
    assert.ok(!amount.test([old.item, old.description, old.model].join(" | ")), `old row: ${d} -> ${JSON.stringify([old.item, old.description, old.model])}`);
    const scope = J(CB.teamSuggestions([{ id: "q", vendor: "Example Appliance", category: d }], []))[0].scope;
    assert.ok(!amount.test(scope), `scope: ${d} -> ${scope}`);
  }
  const first = J(CB.productSuggestions([{ id: "q", vendor: "Ex", category: "Appliances", description: "Oven AB123 for 95 pesos" }], []))[0];
  assert.deepEqual([first.item, first.model], ["Oven AB123", "AB123"], "Codex's reproduction");
  assert.ok(!/smith|gate code|discount/i.test(JSON.stringify(J(CB.productSuggestions([{ id: "q", vendor: "Ex", description: "Oven AB123 for Smith gate code 4411 friend discount" }], []))[0])), "other invoice wording is not copied either");
});
t("R7-01: real model numbers, sizes and names are kept", () => {
  for (const m of ["T30IB100SP", "PRI30LBHU", "65332LF-PNLHP", "63043LF-PN", "CST744SL", "K-2210-0", "MU30WSU", "WM3900HWA", "MXZ-3C24NA", "USC24X"])
    assert.ok(J(CB.productSuggestions([{ id: "q", vendor: "Ex", category: "Appliances", description: `Oven ${m} for 95 pesos` }], []))[0].model.includes(m), m);
  for (const [d, keep] of [["Marvin window 36 in x 80 in", "36 in"], ["Toilet CST744SL 1.28 gpf", "1.28 gpf"], ["Andersen 400 Series casement", "400 Series"], ["Daikin heat pump 2.5 ton", "2.5 ton"]]) {
    const s = J(CB.productSuggestions([{ id: "q", vendor: "Ex", category: "Appliances", description: d }], []))[0];
    assert.ok(s.item.includes(keep), `${d} -> ${s.item}`);
    assert.ok(J(CB.model([{ ...s, id: "r", status: "confirmed" }])).products[0].rows[0].item.includes(keep), `printed: ${d}`);
  }
  const r = CB.tidy({ kind: "product", item: "Sink", model: "2210", serial: "884412095", supplier: "Price Plumbing" });
  assert.deepEqual([r.model, r.serial, r.supplier], ["2210", "884412095", "Price Plumbing"], "an all-digit model or serial a person types, and a company called Price");
  assert.equal(CB.tidy({ kind: "team", company: "Rate & Sons 45/hr", contacts: [{ name: "Pat Price", title: "PM" }] }).contacts[0].name, "Pat Price");
  assert.ok(!/45/.test(CB.tidy({ kind: "team", company: "Rate & Sons 45/hr" }).company));
});
t("R7-01: a price stuck to a word, joined to a model, or written without a currency", () => {
  const bad = /1200|95|1k|1\.2k|ninety|noventa|\bmil\b|hundred|peso/i;
  for (const w of [..."AMT1200 BAL1200 BALANCE1200 SUBTOTAL1200 DUE1200 DEPOSIT1200 RATE1200 PAY1200 TAX1200 CASH1200 FOR1200 AT1200 ONLY1200 INVOICE1200 1200PLUSTAX SALDO1200 IMPORTE1200 MONTO1200 VALOR1200 IVA1200 MN1200 1200MN CHF1200 1200CHF JPY1200 AB123/1200 AB123#1200 AB123=1200 1200-USD 1k 1.2k 1200TOTAL 1200PAID 1200NET 1200.- 1200. \u20b195 \uff0495".split(" "),
    "AB123 for ninety five", "AB123 ninety-five", "AB123 en noventa y cinco", "AB123 a mil doscientos", "twelve hundred", "1200 in, paid", "AB123 for 1200"]) {
    const d = "Oven " + w, src = { kind: "invoice", id: "q" };
    const s = J(CB.productSuggestions([{ id: "q", vendor: "Ex", category: "Appliances", description: d }], []))[0];
    assert.ok(!s || !bad.test([s.item, s.description, s.model].join(" | ")), `suggestion: ${d} -> ${JSON.stringify(s)}`);
    const o = J(CB.model([{ id: "o", kind: "product", status: "confirmed", item: d, description: d, model: w, supplier: "Ferguson for 1200", source: src }])).products[0].rows[0];
    assert.ok(!bad.test([o.item, o.description, o.model, o.supplier].join(" | ")), `old row: ${d} -> ${JSON.stringify(o)}`);
    const team = J(CB.model([{ id: "t", kind: "team", status: "confirmed", company: "Ex", scope: d, sourceKey: "vendor:ex" }])).team[0].rows[0];
    assert.ok(!bad.test(team.scope), `old team row: ${d} -> ${team.scope}`);
  }
  const who = J(CB.teamSuggestions([{ id: "1", vendor: "Ferguson $95" }, { id: "2", vendor: "Acme USD1200" }], []));
  assert.deepEqual(who.map((r) => [r.company, r.source.vendor]), [["Ferguson", "Ferguson"], ["Acme", "Acme"]]);
  const f = J(CB.tidy({ kind: "warranty", item: "Oven", files: [{ url: "/_blob/" + "a".repeat(32), name: "Invoice $1200.pdf" }, { url: "/_blob/" + "b".repeat(32), name: "Manual 65332LF 2026.12.20.pdf" }] })).files.map((x) => x.name);
  assert.deepEqual(f, ["Invoice.pdf", "Manual 65332LF 2026.12.20.pdf"], "file names are printed too");
});
t("R7-01: ordinary words people type are kept when there is no amount", () => {
  for (const d of ["Euro-style cabinets, white", "Quartz, Euro edge", "Total Home smart panel", "Credit card reader lock", "Cost-saving LED driver", "Wire 12/2", "wire 14 gauge", "Two door fridge"]) assert.equal(CB.scrub(d), d);
  for (const d of ["Euro Tile", "Dollar General", "Price Plumbing", "84 Lumber", "3 Day Blinds"]) assert.equal(CB.tidy({ kind: "team", company: d }).company, d);
  for (const d of ["Two door fridge T30IB100SP", "LED 3000K 2700K", "Range 36 in x 80 in", "One-piece toilet, three hole faucet"]) assert.equal(CB.scrubInv(d), d);
});
if (failed) { console.log(`closeout tests: ${failed} failed`); process.exit(1); }
console.log("closeout tests passed");
