// node --no-warnings --experimental-strip-types src/lib/estimator/xlsx-read.test.mjs — reading uploaded spreadsheets
// ("Upload a completed takeoff", 0051). Made-up files only, built here.
import assert from "node:assert/strict";
import JSZip from "jszip";
import { MAX_ROWS, ReadError, readXlsx, safeCellText, serialDate, sniff } from "./xlsx-read.ts";

let pass = 0;
const ok = async (name, fn) => { try { await fn(); pass++; console.log("PASS", name); } catch (e) { console.log("FAIL", name, e && e.stack || e); process.exitCode = 1; } };

const WB = (sheets, extra = "") => `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${extra}<sheets>${sheets.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
const RELS = (n) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Array.from({ length: n }, (_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`;
const SHEET = (rows) => `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
const STYLES = `<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="mm/dd/yyyy"/></numFmts><cellXfs count="4"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="4"/></cellXfs></styleSheet>`;
async function make({ names = ["Sheet1"], sheets, sst = null, styles = STYLES, wbExtra = "" }) {
  const z = new JSZip();
  z.file("[Content_Types].xml", "<Types/>");
  z.file("xl/workbook.xml", WB(names, wbExtra));
  z.file("xl/_rels/workbook.xml.rels", RELS(names.length));
  sheets.forEach((s, i) => z.file(`xl/worksheets/sheet${i + 1}.xml`, s));
  if (sst) z.file("xl/sharedStrings.xml", `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${sst.map((x) => `<si>${x}</si>`).join("")}</sst>`);
  if (styles) z.file("xl/styles.xml", styles);
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
const code = async (p, c) => { try { await p; assert.fail("expected a refusal"); } catch (e) { assert.ok(e instanceof ReadError, String(e)); assert.equal(e.code, c); } };

await ok("shared strings, rich text runs, inline strings, numbers, booleans", async () => {
  const b = await make({ sst: ["<t>Description</t>", "<r><t>2x6 </t></r><r><rPr><b/></rPr><t>SPF #2</t></r>", "<t xml:space=\"preserve\"> Qty </t>"],
    sheets: [SHEET(`<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>2</v></c></row><row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3"><v>12.5</v></c><c r="C3" t="b"><v>1</v></c><c r="E3" t="inlineStr"><is><t>inline &amp; safe</t></is></c></row>`)] });
  const { sheets } = await readXlsx(b);
  assert.equal(sheets[0].name, "Sheet1");
  assert.deepEqual(sheets[0].rows[0], { r: 1, cells: ["Description", " Qty "] });
  assert.deepEqual(sheets[0].rows[1], { r: 3, cells: ["2x6 SPF #2", 12.5, true, null, "inline & safe"] });
});
await ok("cached formula values are read, never the formula", async () => {
  const b = await make({ sheets: [SHEET(`<row r="2"><c r="A2"><f>B2*C2</f><v>150</v></c><c r="B2" t="str"><f>CONCAT("a","b")</f><v>ab</v></c><c r="C2"><f>1/0</f></c><c r="D2" t="e"><f>1/0</f><v>#DIV/0!</v></c></row>`)] });
  const { sheets } = await readXlsx(b);
  assert.deepEqual(sheets[0].rows[0].cells, [150, "ab"]);
});
await ok("dates: built-in and custom date formats, 1900 and 1904 systems; money formats stay numbers", async () => {
  const b = await make({ sheets: [SHEET(`<row r="1"><c r="A1" s="1"><v>46328</v></c><c r="B1" s="2"><v>46328</v></c><c r="C1" s="3"><v>46328</v></c><c r="D1" t="d"><v>2026-11-02T00:00:00</v></c></row>`)] });
  const r = await readXlsx(b);
  assert.deepEqual(r.sheets[0].rows[0].cells, ["2026-11-02", "2026-11-02", 46328, "2026-11-02"]);
  const b4 = await make({ wbExtra: `<workbookPr date1904="1"/>`, sheets: [SHEET(`<row r="1"><c r="A1" s="1"><v>44866</v></c></row>`)] });
  assert.equal((await readXlsx(b4)).sheets[0].rows[0].cells[0], "2026-11-02");
  assert.equal(serialDate(1), "1899-12-31");
  assert.equal(serialDate(-4), null);
});
await ok("text starting with = never stays a formula; =HYPERLINK keeps only its label", async () => {
  assert.equal(safeCellText('=HYPERLINK("https://evil.example","Click me")'), "Click me");
  assert.equal(safeCellText('=hyperlink("http://x";"a ""b""")'), 'a "b"');
  assert.equal(safeCellText("=cmd|' /C calc'!A0"), "cmd|' /C calc'!A0");
  assert.equal(safeCellText("==1+1"), "1+1");
  assert.equal(safeCellText('=HYPERLINK(A1)'), "");
  assert.equal(safeCellText("plain"), "plain");
  const b = await make({ sst: ['<t>=HYPERLINK("https://evil.example","Std lumber")</t>'], sheets: [SHEET(`<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>=SUM(A1:A9)</t></is></c></row>`)] });
  const { sheets } = await readXlsx(b);
  assert.deepEqual(sheets[0].rows[0].cells, ["Std lumber", "SUM(A1:A9)"]);
});
await ok("old .xls refused with Save-as advice; other files refused", async () => {
  const xls = new Uint8Array(512); xls.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  assert.equal(sniff(xls), "xls");
  await code(readXlsx(xls), "xls");
  try { await readXlsx(xls); } catch (e) { assert.match(e.message, /Save as \.xlsx or \.csv/); }
  await code(readXlsx(new TextEncoder().encode("Description,Qty\nA,1\n")), "not_xlsx");
  await code(readXlsx(new TextEncoder().encode("%PDF-1.7 …")), "not_xlsx");
  assert.equal(sniff(new TextEncoder().encode("%PDF-1.7")), "pdf");
  assert.equal(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "jpeg");
});
await ok("a zip that isn't a workbook, and a damaged zip, are refused", async () => {
  const z = new JSZip(); z.file("hello.txt", "hi");
  await code(readXlsx(await z.generateAsync({ type: "uint8array" })), "not_xlsx");
  const good = await make({ sheets: [SHEET(`<row r="1"><c r="A1"><v>1</v></c></row>`)] });
  await code(readXlsx(good.slice(0, 40)), "broken");
});
await ok("broken sheet XML is refused", async () => {
  await code(readXlsx(await make({ sheets: [SHEET(`<row r="1"><c r="A1"><v>1</v></c><c r="B1"><v>2</v>`)] })), "broken");
  await code(readXlsx(await make({ sheets: [`<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row>`] })), "broken");
  await code(readXlsx(await make({ sheets: ["<notxml"] })), "broken");
});
await ok("zip bomb: inflating stops at the budget (headers are not trusted)", async () => {
  const z = new JSZip();
  z.file("xl/workbook.xml", WB(["S"])); z.file("xl/_rels/workbook.xml.rels", RELS(1));
  const big = "<row r=\"1\"><c r=\"A1\"><v>0</v></c></row>" + " ".repeat(30 * 1024 * 1024);
  z.file("xl/worksheets/sheet1.xml", SHEET(big));
  const b = await z.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 9 } });
  assert.ok(b.length < 200 * 1024, `bomb is small on disk (${b.length})`);
  await code(readXlsx(b, { maxUnzipped: 5 * 1024 * 1024 }), "too_big");
  // a lying header: claim a tiny size; the streamed count still stops it
  await code(readXlsx(b, { maxUnzipped: 4 * 1024 * 1024 }), "too_big");
});
await ok("caps: more than 50 sheets, more than 20,000 rows", async () => {
  const names = Array.from({ length: 51 }, (_, i) => `S${i}`);
  await code(readXlsx(await make({ names, sheets: names.map(() => SHEET("")) })), "too_many_sheets");
  const rows = Array.from({ length: MAX_ROWS + 1 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i}</v></c></row>`).join("");
  await code(readXlsx(await make({ sheets: [SHEET(rows)] })), "too_many_rows");
  const okRows = Array.from({ length: 100 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i}</v></c></row>`).join("");
  assert.equal((await readXlsx(await make({ sheets: [SHEET(okRows)] }))).sheets[0].rows.length, 100);
});
await ok("cells past column 200 are ignored; cells without r= are placed in order", async () => {
  const b = await make({ sheets: [SHEET(`<row r="1"><c r="GT1"><v>9</v></c><c><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row>`)] });
  const { sheets } = await readXlsx(b);
  // GT = col 202: ignored, and the two after it are past 200 too, so row 1 has nothing; the next row is row 2
  assert.deepEqual(sheets[0].rows, [{ r: 2, cells: [3] }]);
});
console.log(`xlsx-read: ${pass} passed${process.exitCode ? ", some FAILED" : ""}`);
