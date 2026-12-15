// A small .xlsx writer (Office Open XML, zipped with jszip): what the estimate workbook needs and nothing more.
// Cells (numbers, text, booleans, formulas WITH cached values so phone previews and PDFs show numbers without a
// recalculation), styles (fonts, fills, borders, alignment, number formats), column widths, row heights, merges,
// frozen panes, autofilters, row outline groups, tab colours, print setup (area, titles, orientation, fit to width,
// margins, footer) and defined names. Excel recalculates on open (fullCalcOnLoad).
// Written by hand instead of a spreadsheet library: the libraries we tried pulled in packages with open security
// advisories (npm audit, 2026-12-09). Text is XML-escaped; text never starts with "=" (playbook §13.3).
import JSZip from "jszip";

export type Font = { name?: string; sz?: number; b?: boolean; i?: boolean; u?: boolean; color?: string };
export type Style = {
  font?: Font; fill?: string; border?: "all" | "bottom" | "top" | "topBottom" | "none"; borderColor?: string;
  h?: "left" | "center" | "right"; v?: "top" | "center" | "bottom"; wrap?: boolean; indent?: number; numFmt?: string;
};
type Cell = { v?: number | string | boolean | null; f?: string; s: number };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
  // characters XML 1.0 forbids
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");
export const colName = (c: number) => { let s = ""; for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
export const ref = (r: number, c: number) => colName(c) + r;
export const quoteSheet = (name: string) => `'${name.replace(/'/g, "''")}'`;
/** A text value that can never become a formula. */
export const safeText = (s: string) => s.replace(/^\s*=+/, "");
/** HYPERLINK formula (the playbook's links: brand-coloured, printable). */
export const hyperlink = (url: string, label: string) => `HYPERLINK("${url.replace(/"/g, '""')}","${label.replace(/"/g, '""')}")`;

export class Sheet {
  rows = new Map<number, Map<number, Cell>>();
  widths = new Map<number, number>();
  heights = new Map<number, number>();
  outline = new Map<number, number>();
  merges: string[] = [];
  freeze: { row: number; col: number } | null = null;
  autoFilter: string | null = null;
  tabColor: string | null = null;
  gridLines = false;
  print: { area?: string; titleRows?: [number, number]; landscape?: boolean; fitWidth?: boolean; fitPage?: boolean; margin?: number; scale?: number } = {};
  footer: string | null = null;
  header: string | null = null;
  dataBars: { sqref: string; color: string }[] = [];
  constructor(public book: Book, public name: string) {}
  private put(r: number, c: number, cell: Cell) { let row = this.rows.get(r); if (!row) this.rows.set(r, (row = new Map())); row.set(c, cell); }
  /** Plain value (text, number, boolean). */
  set(r: number, c: number, v: number | string | boolean | null | undefined, style: Style = {}) {
    const val = typeof v === "string" ? safeText(v) : typeof v === "number" && !Number.isFinite(v) ? null : v;
    this.put(r, c, { v: val ?? null, s: this.book.style(style) });
    return this;
  }
  /** Formula (without "=") with the value Excel would compute, so viewers that don't recalculate still show it. */
  formula(r: number, c: number, f: string, cached: number | string | boolean | null, style: Style = {}) {
    this.put(r, c, { f: f.replace(/^=/, ""), v: typeof cached === "number" && !Number.isFinite(cached) ? 0 : cached, s: this.book.style(style) });
    return this;
  }
  /** Style only (fills a band across empty cells). */
  fill(r: number, c1: number, c2: number, style: Style) { for (let c = c1; c <= c2; c++) if (!this.rows.get(r)?.has(c)) this.put(r, c, { s: this.book.style(style) }); return this; }
  merge(r1: number, c1: number, r2: number, c2: number) { if (r2 > r1 || c2 > c1) this.merges.push(`${ref(r1, c1)}:${ref(r2, c2)}`); return this; }
  width(c: number, w: number) { this.widths.set(c, w); return this; }
  height(r: number, h: number) { this.heights.set(r, h); return this; }
  get maxRow() { return Math.max(1, ...this.rows.keys()); }
  get maxCol() { let m = 1; for (const row of this.rows.values()) for (const c of row.keys()) m = Math.max(m, c); return m; }
  get(r: number, c: number) { return this.rows.get(r)?.get(c); }

  xml(): string {
    const out: string[] = [];
    out.push(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`);
    out.push(`<sheetPr>${this.tabColor ? `<tabColor rgb="FF${this.tabColor}"/>` : ""}<outlinePr summaryBelow="1"/>${this.print.fitWidth ? `<pageSetUpPr fitToPage="1"/>` : ""}</sheetPr>`);
    out.push(`<dimension ref="A1:${ref(this.maxRow, this.maxCol)}"/>`);
    const pane = this.freeze && (this.freeze.row > 0 || this.freeze.col > 0)
      ? `<pane${this.freeze.col ? ` xSplit="${this.freeze.col}"` : ""}${this.freeze.row ? ` ySplit="${this.freeze.row}"` : ""} topLeftCell="${ref(this.freeze.row + 1, this.freeze.col + 1)}" activePane="${this.freeze.row && this.freeze.col ? "bottomRight" : this.freeze.row ? "bottomLeft" : "topRight"}" state="frozen"/>` : "";
    out.push(`<sheetViews><sheetView workbookViewId="0"${this.gridLines ? "" : ` showGridLines="0"`}>${pane}</sheetView></sheetViews>`);
    out.push(`<sheetFormatPr defaultRowHeight="15"${this.outline.size ? ` outlineLevelRow="${Math.max(...this.outline.values())}"` : ""}/>`);
    if (this.widths.size) out.push(`<cols>${[...this.widths].sort((a, b) => a[0] - b[0]).map(([c, w]) => `<col min="${c}" max="${c}" width="${w}" customWidth="1"/>`).join("")}</cols>`);
    out.push("<sheetData>");
    const rowNums = new Set([...this.rows.keys(), ...this.heights.keys(), ...this.outline.keys()]);
    for (const r of [...rowNums].sort((a, b) => a - b)) {
      const row = this.rows.get(r), h = this.heights.get(r), lvl = this.outline.get(r);
      out.push(`<row r="${r}"${h ? ` ht="${h}" customHeight="1"` : ""}${lvl ? ` outlineLevel="${lvl}"` : ""}>`);
      if (row) for (const [c, cell] of [...row].sort((a, b) => a[0] - b[0])) out.push(this.cellXml(r, c, cell));
      out.push("</row>");
    }
    out.push("</sheetData>");
    if (this.autoFilter) out.push(`<autoFilter ref="${this.autoFilter}"/>`);
    if (this.merges.length) out.push(`<mergeCells count="${this.merges.length}">${this.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`);
    this.dataBars.forEach((d, i) => out.push(`<conditionalFormatting sqref="${d.sqref}"><cfRule type="dataBar" priority="${i + 1}"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF${d.color}"/></dataBar></cfRule></conditionalFormatting>`));
    const m = this.print.margin ?? 0.4;
    out.push(`<printOptions horizontalCentered="1"/><pageMargins left="${m}" right="${m}" top="0.5" bottom="0.6" header="0.25" footer="0.25"/>`);
    out.push(`<pageSetup paperSize="1" orientation="${this.print.landscape ? "landscape" : "portrait"}"${this.print.fitWidth ? ` fitToWidth="1" fitToHeight="${this.print.fitPage ? 1 : 0}"` : ""}${this.print.scale ? ` scale="${this.print.scale}"` : ""}/>`);
    if (this.footer || this.header) out.push(`<headerFooter>${this.header ? `<oddHeader>${esc(this.header)}</oddHeader>` : ""}${this.footer ? `<oddFooter>${esc(this.footer)}</oddFooter>` : ""}</headerFooter>`);
    out.push("</worksheet>");
    return out.join("");
  }
  private cellXml(r: number, c: number, cell: Cell) {
    const a = ref(r, c), s = cell.s ? ` s="${cell.s}"` : "";
    if (cell.f !== undefined) {
      const v = cell.v;
      if (typeof v === "string") return `<c r="${a}"${s} t="str"><f>${esc(cell.f)}</f><v>${esc(v)}</v></c>`;
      if (typeof v === "boolean") return `<c r="${a}"${s} t="b"><f>${esc(cell.f)}</f><v>${v ? 1 : 0}</v></c>`;
      return `<c r="${a}"${s}><f>${esc(cell.f)}</f>${v == null ? "" : `<v>${v}</v>`}</c>`;
    }
    const v = cell.v;
    if (v == null || v === "") return `<c r="${a}"${s}/>`;
    if (typeof v === "number") return `<c r="${a}"${s}><v>${v}</v></c>`;
    if (typeof v === "boolean") return `<c r="${a}"${s} t="b"><v>${v ? 1 : 0}</v></c>`;
    return `<c r="${a}"${s} t="s"><v>${this.book.sst(v)}</v></c>`;
  }
}

export class Book {
  sheets: Sheet[] = [];
  private strings = new Map<string, number>();
  private stringList: string[] = [];
  private fonts: string[] = ['<font><sz val="10"/><name val="Calibri"/><family val="2"/></font>'];
  private fills: string[] = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private borders: string[] = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
  private numFmts: string[] = [];
  private xfs: string[] = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  private xfIndex = new Map<string, number>();
  constructor(public baseFont = "Calibri", public baseSize = 10) {}
  addSheet(name: string) { const s = new Sheet(this, name.slice(0, 31)); this.sheets.push(s); return s; }
  sst(s: string) { let i = this.strings.get(s); if (i === undefined) { i = this.stringList.length; this.strings.set(s, i); this.stringList.push(s); } return i; }
  private idx(list: string[], xml: string) { const i = list.indexOf(xml); if (i >= 0) return i; list.push(xml); return list.length - 1; }
  style(st: Style): number {
    const key = JSON.stringify(st);
    const hit = this.xfIndex.get(key); if (hit !== undefined) return hit;
    if (key === "{}") { this.xfIndex.set(key, 0); return 0; }
    const f = st.font ?? {};
    const font = `<font>${f.b ? "<b/>" : ""}${f.i ? "<i/>" : ""}${f.u ? "<u/>" : ""}<sz val="${f.sz ?? this.baseSize}"/>${f.color ? `<color rgb="FF${f.color}"/>` : ""}<name val="${esc(f.name ?? this.baseFont)}"/><family val="${(f.name ?? this.baseFont) === "Georgia" ? 1 : 2}"/></font>`;
    const fontId = this.idx(this.fonts, font);
    const fillId = st.fill ? this.idx(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${st.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const bc = `<color rgb="FF${st.borderColor ?? "DCC3AE"}"/>`, side = (on: boolean, n: string) => (on ? `<${n} style="thin">${bc}</${n}>` : `<${n}/>`);
    const b = st.border ?? "none";
    const borderId = b === "none" ? 0 : this.idx(this.borders, `<border>${side(b === "all", "left")}${side(b === "all", "right")}${side(b === "all" || b === "top" || b === "topBottom", "top")}${side(b === "all" || b === "bottom" || b === "topBottom", "bottom")}<diagonal/></border>`);
    let numFmtId = 0;
    if (st.numFmt) {
      const builtIn: Record<string, number> = { "0": 1, "0.00": 2, "#,##0": 3, "#,##0.00": 4, "0%": 9, "0.00%": 10, "@": 49 };
      if (builtIn[st.numFmt] !== undefined) numFmtId = builtIn[st.numFmt];
      else { let i = this.numFmts.indexOf(st.numFmt); if (i < 0) { this.numFmts.push(st.numFmt); i = this.numFmts.length - 1; } numFmtId = 164 + i; }
    }
    const align = st.h || st.v || st.wrap || st.indent ? `<alignment${st.h ? ` horizontal="${st.h}"` : ""}${st.v ? ` vertical="${st.v}"` : ""}${st.wrap ? ` wrapText="1"` : ""}${st.indent ? ` indent="${st.indent}"` : ""}/>` : "";
    this.xfs.push(`<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"${numFmtId ? ' applyNumberFormat="1"' : ""}${fontId ? ' applyFont="1"' : ""}${fillId ? ' applyFill="1"' : ""}${borderId ? ' applyBorder="1"' : ""}${align ? ` applyAlignment="1">${align}</xf>` : "/>"}`);
    const id = this.xfs.length - 1;
    this.xfIndex.set(key, id);
    return id;
  }
  private stylesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      (this.numFmts.length ? `<numFmts count="${this.numFmts.length}">${this.numFmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join("")}</numFmts>` : "") +
      `<fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts><fills count="${this.fills.length}">${this.fills.join("")}</fills>` +
      `<borders count="${this.borders.length}">${this.borders.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
  async build(meta: { title?: string; creator?: string } = {}): Promise<Uint8Array> {
    const zip = new JSZip();
    const n = this.sheets.length;
    zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${this.sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`);
    zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`);
    const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    zip.file("docProps/core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(meta.title ?? "")}</dc:title><dc:creator>${esc(meta.creator ?? "")}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`);
    zip.file("docProps/app.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application></Properties>`);
    const names: string[] = [];
    this.sheets.forEach((s, i) => {
      if (s.print.area) names.push(`<definedName name="_xlnm.Print_Area" localSheetId="${i}">${esc(quoteSheet(s.name))}!${s.print.area}</definedName>`);
      if (s.print.titleRows) names.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(quoteSheet(s.name))}!$${s.print.titleRows[0]}:$${s.print.titleRows[1]}</definedName>`);
      if (s.autoFilter) names.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(quoteSheet(s.name))}!${s.autoFilter.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}</definedName>`);
    });
    zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr defaultThemeVersion="164011"/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="16000" tabRatio="900"/></bookViews><sheets>${this.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${names.length ? `<definedNames>${names.join("")}</definedNames>` : ""}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
    zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${this.sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`);
    this.sheets.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, s.xml()));
    zip.file("xl/styles.xml", this.stylesXml());
    zip.file("xl/sharedStrings.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${this.stringList.length}" uniqueCount="${this.stringList.length}">${this.stringList.map((t) => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join("")}</sst>`);
    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  }
}

/** The printed page header and footer of the reference workbook (playbook §13.4): firm name in orange at left,
 *  project · tab name at right; footer = payment terms | checks payable | office at left, "Page n of N" at right.
 *  (Like the reference, the footer can run past Excel's 255-character editing limit; Excel keeps and prints it.) */
export function headerCode(company: string, project: string) {
  const enc = (s: string) => s.replace(/&/g, "&&");
  return `&L&KD4470F&"Calibri,Bold"${enc(company.toUpperCase())}&R&8 ${enc(project)} · &A`;
}
export function footerCode(parts: string[]) {
  const enc = (s: string) => s.replace(/&/g, "&&");
  return `&L&6 ${enc(parts.join(" | "))}&R&8 Page &P of &N`;
}
