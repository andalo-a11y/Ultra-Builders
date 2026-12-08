// The two PDFs of the playbook §15, drawn with pdf-lib (no LibreOffice on the server):
//   * Line Item Detail: the Estimate tab, columns A:L (Line ID … Plan Ref), every live line grouped by CSI division with
//     division subtotals and the direct total, landscape Letter, table header repeated on every page.
//   * Client Summary: Cover, Dashboard, Summary, Benchmarks, REV2 Reconciliation (when there is a prior estimate),
//     Alternates & Risk, Exclusions. Cover and Dashboard portrait, the tables landscape.
// Every page: the firm band at top and the footer of §1 (payment terms | checks payable | office) with "Page n of N".
// Body text never under 7 pt (the playbook's PDF audit). Standard PDF fonts: Times stands in for Georgia, Helvetica
// for Calibri; characters those fonts can't draw are replaced (→ "->", ✓ "OK", ☎ "Tel").
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import {
  BRAND, CONF_FILL, CONFIDENCES, PACKAGES, SOURCE_FILL, SOURCE_MEANING, SOURCES, altWithMarkups, divName, divOf, footerText, isLive, pkgOf,
  type Line,
} from "./model";
import { benchmarkLabel, notesOf, readFacts } from "./facts";
import type { Bundle } from "./data";

const hex = (h: string): RGB => rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
const C = Object.fromEntries(Object.entries(BRAND).map(([k, v]) => [k, hex(v)])) as Record<keyof typeof BRAND, RGB>;
const LETTER: [number, number] = [612, 792], LAND: [number, number] = [792, 612];
const money = (d: number) => (d < 0 ? "(" : "") + "$" + Math.round(Math.abs(d)).toLocaleString("en-US") + (d < 0 ? ")" : "");
const money2 = (d: number) => "$" + d.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v: number) => (v * 100).toFixed(1) + "%";
const D = (c: number | null | undefined) => (Number(c) || 0) / 100;

type Fonts = { body: PDFFont; bold: PDFFont; serif: PDFFont; serifBold: PDFFont; ital: PDFFont };
const SWAP: Record<string, string> = { "→": "->", "←": "<-", "✓": "OK", "✗": "X", "☎": "Tel", "■": "*", "≈": "~", "−": "-", "′": "'", "″": '"', "≥": ">=", "≤": "<=", " ": " ", " ": " ", " ": " " };
function safe(font: PDFFont, s: string) {
  const set = (font as PDFFont & { __set?: Set<number> }).__set ?? ((font as PDFFont & { __set?: Set<number> }).__set = new Set(font.getCharacterSet()));
  let out = "";
  for (const ch of String(s ?? "").replace(/[\r\n\t]+/g, " ")) { if (set.has(ch.codePointAt(0)!)) out += ch; else out += SWAP[ch] ?? (ch.normalize("NFD").replace(/[̀-ͯ]/g, "").split("").every((c) => set.has(c.codePointAt(0)!)) ? ch.normalize("NFD").replace(/[̀-ͯ]/g, "") : "?"); }
  return out;
}
function wrap(font: PDFFont, text: string, size: number, width: number, maxLines = 50) {
  const words = safe(font, text).split(/\s+/).filter(Boolean), lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (font.widthOfTextAtSize(next, size) <= width) { cur = next; continue; }
    if (cur) lines.push(cur);
    if (font.widthOfTextAtSize(w, size) > width) {   // a long word: cut it
      let part = "";
      for (const ch of w) { if (font.widthOfTextAtSize(part + ch, size) > width) { lines.push(part); part = ch; } else part += ch; }
      cur = part;
    } else cur = w;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,3}$/, "..."); }
  return lines.length ? lines : [""];
}

// A document with pages that know how to start themselves (band) and are finished with footers at the end.
class Doc {
  pages: { page: PDFPage; land: boolean }[] = [];
  page!: PDFPage; y = 0; w = 0; h = 0; m = 29;
  constructor(public pdf: PDFDocument, public f: Fonts, public company: string, public project: string, public footer: string[], public web: string | null, public phone: string | null) {}
  newPage(size: [number, number], title: string) {
    this.page = this.pdf.addPage(size); [this.w, this.h] = size;
    this.pages.push({ page: this.page, land: size[0] > size[1] });
    const p = this.page, f = this.f;
    p.drawRectangle({ x: 0, y: 0, width: this.w, height: this.h, color: C.bone });
    p.drawRectangle({ x: 0, y: this.h - 26, width: this.w, height: 26, color: C.espresso });
    p.drawText(safe(f.bold, this.company.toUpperCase() + (this.web ? "  ·  " + this.web : "")), { x: this.m, y: this.h - 17, size: 8.5, font: f.bold, color: C.wheat });
    if (this.phone) { const t = safe(f.body, `Call ${this.phone}`); p.drawText(t, { x: this.w - this.m - f.body.widthOfTextAtSize(t, 8.5), y: this.h - 17, size: 8.5, font: f.body, color: C.tan }); }
    p.drawText(safe(f.serifBold, title), { x: this.m, y: this.h - 50, size: 15, font: f.serifBold, color: C.walnut });
    const sub = safe(f.ital, this.project);
    p.drawText(sub, { x: this.w - this.m - f.ital.widthOfTextAtSize(sub, 9), y: this.h - 48, size: 9, font: f.ital, color: C.taupe });
    p.drawRectangle({ x: this.m, y: this.h - 58, width: this.w - 2 * this.m, height: 2, color: C.orange });
    this.y = this.h - 70;
  }
  /** Space left above the footer; start a new page of the same kind when the next block doesn't fit. */
  ensure(h: number, title: string, onNew?: () => void) {
    if (this.y - h < 48) { this.newPage(this.pages[this.pages.length - 1].land ? LAND : LETTER, title); onNew?.(); return true; }
    return false;
  }
  text(s: string, x: number, y: number, size: number, font: PDFFont, color: RGB = C.espresso) { this.page.drawText(safe(font, s), { x, y, size, font, color }); }
  right(s: string, xr: number, y: number, size: number, font: PDFFont, color: RGB = C.espresso) { const t = safe(font, s); this.page.drawText(t, { x: xr - font.widthOfTextAtSize(t, size), y, size, font, color }); }
  center(s: string, xc: number, y: number, size: number, font: PDFFont, color: RGB = C.espresso) { const t = safe(font, s); this.page.drawText(t, { x: xc - font.widthOfTextAtSize(t, size) / 2, y, size, font, color }); }
  rect(x: number, y: number, w: number, h: number, color: RGB, border?: RGB) { this.page.drawRectangle({ x, y, width: w, height: h, color, borderColor: border, borderWidth: border ? 0.5 : 0 }); }
  para(s: string, x: number, width: number, size: number, font: PDFFont, color: RGB = C.espresso, lh = 1.3) {
    for (const ln of wrap(font, s, size, width)) { this.text(ln, x, this.y, size, font, color); this.y -= size * lh; }
  }
  section(s: string) { this.y -= 6; this.text(s, this.m, this.y, 11.5, this.f.serifBold, C.walnut); this.y -= 14; }
  finish() {
    const n = this.pages.length, f = this.f;
    this.pages.forEach(({ page }, i) => {
      const [w] = [page.getWidth()];
      const foot = this.footer.join(" | ");
      const lines = wrap(f.body, foot, 6.5, w - 2 * this.m - 70, 3);
      lines.forEach((ln, j) => page.drawText(ln, { x: this.m, y: 26 - j * 8, size: 6.5, font: f.body, color: C.taupe }));
      const pg = `Page ${i + 1} of ${n}`;
      page.drawText(pg, { x: w - this.m - f.body.widthOfTextAtSize(pg, 7.5), y: 26, size: 7.5, font: f.body, color: C.taupe });
    });
  }
}

type Col = { title: string; w: number; align?: "l" | "r" | "c"; size?: number };
type Row = { cells: string[]; kind?: "row" | "div" | "sub" | "total"; fills?: (string | null)[]; bold?: boolean[] };
/** A table across pages: header repeated, rows wrap their text, division / subtotal / total rows styled like the workbook. */
function table(d: Doc, title: string, cols: Col[], rows: Row[], opts: { size?: number; x?: number; width?: number } = {}) {
  const size = opts.size ?? 7.5, x0 = opts.x ?? d.m, width = opts.width ?? d.w - 2 * d.m;
  const scale = width / cols.reduce((s, c) => s + c.w, 0), ws = cols.map((c) => c.w * scale), f = d.f;
  const head = () => {
    const lines = cols.map((c, i) => wrap(f.bold, c.title, size, ws[i] - 4, 3));
    const h = Math.max(...lines.map((l) => l.length)) * (size + 1.5) + 6;
    d.rect(x0, d.y - h, width, h, C.walnut);
    let x = x0;
    cols.forEach((c, i) => { lines[i].forEach((ln, j) => d.center(ln, x + ws[i] / 2, d.y - 9 - j * (size + 1.5), size, f.bold, C.paper)); x += ws[i]; });
    d.y -= h;
  };
  head();
  rows.forEach((r, ri) => {
    const kind = r.kind ?? "row";
    const font = kind === "row" ? f.body : f.bold;
    const lines = r.cells.map((c, i) => (kind === "div" || kind === "total" || kind === "sub") && i === 0 ? [safe(font, c)] : wrap(r.bold?.[i] ? f.bold : font, c, size, ws[i] - 4, 8));
    const h = kind === "div" || kind === "total" ? size + 8 : Math.max(...lines.map((l) => l.length)) * (size + 1.6) + 4;
    d.ensure(h + 2, title, head);
    const bg = kind === "div" ? C.slate : kind === "sub" ? C.sandstone : kind === "total" ? C.walnut : ri % 2 ? C.bone2 : C.paper;
    d.rect(x0, d.y - h, width, h, bg);
    const color = kind === "div" || kind === "total" ? C.paper : C.espresso;
    let x = x0;
    r.cells.forEach((c, i) => {
      const fill = r.fills?.[i];
      if (fill) d.rect(x, d.y - h, ws[i], h, hex(fill));
      if ((kind === "div" || kind === "total" || kind === "sub") && i === 0) { d.text(c, x + 2, d.y - size - 2.5, size + (kind === "total" ? 0.5 : 0), f.bold, color); x += ws[i]; return; }
      const al = cols[i].align ?? "l", fnt = r.bold?.[i] ? f.bold : font;
      lines[i].forEach((ln, j) => {
        const yy = d.y - size - 1.5 - j * (size + 1.6);
        if (al === "r") d.right(ln, x + ws[i] - 2, yy, size, fnt, color); else if (al === "c") d.center(ln, x + ws[i] / 2, yy, size, fnt, color); else d.text(ln, x + 2, yy, size, fnt, color);
      });
      x += ws[i];
    });
    if (kind === "row") d.rect(x0, d.y - h, width, 0.4, hex("E7DFD0"));
    d.y -= h;
  });
}

async function fonts(pdf: PDFDocument): Promise<Fonts> {
  return {
    body: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold), serif: await pdf.embedFont(StandardFonts.TimesRoman),
    serifBold: await pdf.embedFont(StandardFonts.TimesRomanBold), ital: await pdf.embedFont(StandardFonts.HelveticaOblique),
  };
}
function ctx(b: Bundle) {
  const t = b.takeoff, F = readFacts(t.facts), brand = b.settings.brand, company = brand.company || b.company;
  const projectName = F.name || b.project.name || t.name;
  const live = b.lines.filter(isLive).sort((x, y) => divOf(x.csi).localeCompare(divOf(y.csi)) || x.sort - y.sort || x.line_id.localeCompare(y.line_id));
  const ext = (l: Line) => (Number(l.qty) || 0) * D(l.rate_cents);
  const direct = live.reduce((s, l) => s + ext(l), 0), material = live.filter((l) => l.basis === "material").reduce((s, l) => s + ext(l), 0);
  const tax = material * Number(t.tax_rate), hard = direct + tax, cont = hard * Number(t.contingency_pct) / 100, fee = hard * Number(t.fee_pct) / 100, total = hard + cont + fee;
  const livable = Number(t.livable_sf) || 0, gross = Number(t.gross_sf) || 0;
  const divs = [...new Set(live.map((l) => divOf(l.csi)))].sort();
  const web = brand.website ? brand.website.replace(/^https:\/\//, "").replace(/\/$/, "") : null;
  return { t, F, brand, company, projectName, live, ext, direct, material, tax, hard, cont, fee, total, livable, gross, divs, web };
}

/** Line Item Detail PDF. */
export async function lineItemPdf(b: Bundle) {
  const x = ctx(b), pdf = await PDFDocument.create(), f = await fonts(pdf);
  pdf.setTitle(`${x.projectName} — Line Item Detail`); pdf.setAuthor(x.company); pdf.setCreator(x.company); pdf.setProducer(x.company);
  const d = new Doc(pdf, f, x.company, `${x.projectName} · ${x.live.length} priced lines`, footerText(x.brand), x.web, x.brand.phone ?? null);
  d.newPage(LAND, "DETAILED ESTIMATE");
  d.para("Every line below is quantity × unit cost. The colour in Cost Source shows where the price came from: DB INVOICE (an actual invoice or vendor quote), DB LEGACY (the legacy unit-cost book), BENCHMARK (a comparable project, scaled), MARKET (a specified product at current market price), ALLOWANCE (not fully designed).", d.m, d.w - 2 * d.m, 7.5, f.ital, C.taupe);
  d.y -= 4;
  const cols: Col[] = [{ title: "Line ID", w: 8 }, { title: "CSI Code", w: 8.6 }, { title: "Category", w: 13 }, { title: "Description of Work", w: 42 }, { title: "Qty", w: 9, align: "r" },
    { title: "Unit", w: 7, align: "c" }, { title: "Unit Cost", w: 12, align: "r" }, { title: "Extended", w: 14, align: "r" }, { title: "Basis", w: 8.5, align: "c" },
    { title: "Cost Source", w: 11.5, align: "c" }, { title: "Conf.", w: 7, align: "c" }, { title: "Plan Ref", w: 12 }];
  const rows: Row[] = [];
  for (const dv of x.divs) {
    const ls = x.live.filter((l) => divOf(l.csi) === dv);
    rows.push({ kind: "div", cells: [`DIVISION ${dv}  ·  ${divName(dv).toUpperCase()}`, ...Array(11).fill("")] });
    for (const l of ls) rows.push({
      cells: [l.line_id, l.csi, l.category ?? "", l.description, l.qty == null ? "" : Number(l.qty).toLocaleString("en-US", { maximumFractionDigits: 2 }), l.unit ?? "", money2(D(l.rate_cents)),
        money(x.ext(l)), l.basis, l.cost_source, l.confidence, l.plan_ref ?? "—"],
      fills: [null, null, null, null, null, null, null, null, null, SOURCE_FILL[l.cost_source], CONF_FILL[l.confidence], null],
      bold: [true, false, false, false, false, false, false, true],
    });
    const sub = ls.reduce((s, l) => s + x.ext(l), 0);
    rows.push({ kind: "sub", cells: [`Subtotal — Division ${dv} · ${divName(dv)}   (${ls.length} lines)`, "", "", "", "", "", "", money(sub), "", "", "", ""] });
  }
  rows.push({ kind: "total", cells: [`TOTAL DIRECT CONSTRUCTION COST (before tax, contingency & fee):  ${money(x.direct)}`, ...Array(11).fill("")] });
  table(d, "DETAILED ESTIMATE", cols, rows, { size: 7.5 });
  d.y -= 10;
  if (x.brand.phone) { d.ensure(12, "DETAILED ESTIMATE"); d.text(`Questions about any line? Call the office ${x.brand.phone}${x.brand.email ? ` or email ${x.brand.email}` : ""}`, d.m, d.y, 8, f.body, C.ink); }
  d.finish();
  return pdf.save();
}

/** Client Summary PDF. */
export async function clientSummaryPdf(b: Bundle) {
  const x = ctx(b), pdf = await PDFDocument.create(), f = await fonts(pdf);
  pdf.setTitle(`${x.projectName} — Client Summary`); pdf.setAuthor(x.company); pdf.setCreator(x.company); pdf.setProducer(x.company);
  const d = new Doc(pdf, f, x.company, x.projectName, footerText(x.brand), x.web, x.brand.phone ?? null);
  const t = x.t, F = x.F, contPct = Number(t.contingency_pct), feePct = Number(t.fee_pct);
  const per = (v: number, sf: number) => (sf ? v / sf : 0);
  const fmtPct = (n: number) => `${Math.round(n * 10) / 10}%`;

  // ---------- Cover ----------
  d.newPage(LETTER, "Construction Estimate");
  {
    const p = d.page, w = d.w, m = d.m;
    p.drawRectangle({ x: 0, y: 70, width: w, height: d.h - 96, color: C.bone });
    let y = d.h - 70;
    d.text("PRELIMINARY BID ESTIMATE", m, y, 9, f.bold, C.orange); y -= 14;
    d.text([F.planSet || t.plan_set_label, F.issued ? `Issued ${F.issued}` : null].filter(Boolean).join("  ·  "), m, y, 9.5, f.body, C.slate); y -= 12;
    const line = [x.web, x.brand.office].filter(Boolean).join("  ·  "); if (line) { d.text(line, m, y, 8.5, f.body, C.ink); y -= 12; }
    y -= 6;
    d.rect(m, y - 92, w - 2 * m, 92, C.walnut);
    const nameLines = wrap(f.serif, x.projectName.toUpperCase(), 22, w - 2 * m - 30, 2);
    nameLines.forEach((ln, i) => d.text(ln, m + 15, y - 30 - i * 24, 22, f.serif, C.paper));
    const ny = y - 30 - (nameLines.length - 1) * 24;
    d.text(F.address || b.project.address || "", m + 15, ny - 18, 9.5, f.body, C.wheat);
    wrap(f.ital, F.tagline || "", 8.5, w - 2 * m - 30, 2).forEach((ln, i) => d.text(ln, m + 15, ny - 32 - i * 10.5, 8.5, f.ital, C.tan));
    y -= 104;
    const cw = (w - 2 * m - 16) / 3;
    const cards: [string, string, string][] = [
      ["TOTAL PROJECT ESTIMATE", money(x.total), `Hard cost + ${fmtPct(contPct)} contingency + ${fmtPct(feePct)} fee`],
      ["COST PER LIVABLE SF", x.livable ? money(per(x.total, x.livable)) : "—", F.livableDetail?.split("(")[0].trim() || (x.livable ? `${x.livable.toLocaleString("en-US")} SF livable` : "Livable SF needed")],
      ["COST PER GROSS SF", x.gross ? money(per(x.total, x.gross)) : "—", F.grossCardSub || (x.gross ? `${x.gross.toLocaleString("en-US")} SF gross` : "Gross SF needed")],
    ];
    cards.forEach(([k, v, s], i) => {
      const cx = m + i * (cw + 8);
      d.rect(cx, y - 66, cw, 66, C.paper, C.tan); d.rect(cx, y - 3, cw, 3, C.orange);
      d.text(k, cx + 8, y - 16, 7.5, f.bold, C.taupe); d.text(v, cx + 8, y - 40, 19, f.serifBold, C.saddle);
      wrap(f.body, s, 7, cw - 16, 2).forEach((ln, j) => d.text(ln, cx + 8, y - 52 - j * 8.5, 7, f.body, C.pewter));
    });
    y -= 82;
    // The Project | How the Total Builds Up
    const half = (w - 2 * m - 16) / 2;
    d.text("The Project", m, y, 12, f.serifBold, C.walnut); d.text("How the Total Builds Up", m + half + 16, y, 12, f.serifBold, C.walnut); y -= 16;
    const facts: [string, string | null][] = [["Owner", F.owner], ["Architect", F.architect], ["Plan set", F.planSet || t.plan_set_label], ["Livable area", F.livableDetail || (x.livable ? `${x.livable.toLocaleString("en-US")} SF` : null)],
      ["Gross in scope", F.grossDetail || (x.gross ? `${x.gross.toLocaleString("en-US")} SF` : null)], ["Pricing basis", t.pricing_basis], ["Excluded", F.excluded]];
    let fy = y;
    for (const [k, v] of facts) {
      d.text(k, m, fy, 8, f.bold, C.taupe);
      const ls = wrap(f.body, v ?? "—", 8.5, half - 78, 3); ls.forEach((ln, j) => d.text(ln, m + 78, fy - j * 10, 8.5, f.body)); fy -= Math.max(14, ls.length * 10 + 4);
    }
    const build: [string, number, boolean][] = [["Direct construction", x.direct, false], [`Materials tax ${(Number(t.tax_rate) * 100).toFixed(2)}%`, x.tax, false], ["Total hard cost", x.hard, false],
      [`Contingency ${fmtPct(contPct)}`, x.cont, false], [`Contractor's fee ${fmtPct(feePct)}`, x.fee, false], ["TOTAL ESTIMATE", x.total, true]];
    let by = y; const bx = m + half + 16;
    for (const [k, v, big] of build) {
      d.text(k, bx, by, 8.5, big ? f.bold : f.body);
      const share = x.total ? v / x.total : 0; d.rect(bx + 110, by - 1, Math.max(0.5, (half - 190) * share), 8, C.orange);
      d.right(money(v), bx + half, by, big ? 10 : 8.5, big ? f.serifBold : f.bold, big ? C.saddle : C.espresso); by -= 15;
    }
    y = Math.min(fy, by) - 8;
    // colours
    d.text("Reading the Colors", m, y, 12, f.serifBold, C.walnut); y -= 14;
    for (const s of SOURCES) { d.rect(m, y - 3, 70, 11, hex(SOURCE_FILL[s])); d.text(s, m + 4, y, 7.5, f.bold); wrap(f.body, SOURCE_MEANING[s], 7.5, w - 2 * m - 80, 1).forEach((ln) => d.text(ln, m + 78, y, 7.5, f.body)); y -= 13; }
    const cl: [string, string][] = [["high", "HIGH — measured & matched"], ["med", "MEDIUM — scaled / escalated"], ["low", "LOW — allowance, design incomplete"]];
    cl.forEach(([c, label], i) => { const cx = m + i * ((w - 2 * m) / 3); d.rect(cx, y - 3, (w - 2 * m) / 3 - 6, 11, hex(CONF_FILL[c as "high"])); d.text(label, cx + 4, y, 7.5, f.bold); });
    y -= 22;
    // contact
    d.text(`Contact ${x.company.replace(/,? LLC$/i, "")}`, m, y, 12, f.serifBold, C.walnut); y -= 14;
    const team = x.brand.team ?? [];
    for (let i = 0; i < team.length; i += 2) {
      for (let j = 0; j < 2 && i + j < team.length; j++) { const tm = team[i + j], cx = m + j * half; d.text(tm.name, cx, y, 8.5, f.bold); if (tm.phone) d.text(tm.phone, cx + 100, y, 8.5, f.body, C.ink); }
      y -= 12;
    }
    const pairs = [["Office", x.brand.phone], ["Email", x.brand.email], ["Office address", x.brand.office], ["Mail checks to", x.brand.mail_to], ["Website", x.web]].filter((p) => p[1]) as [string, string][];
    for (let i = 0; i < pairs.length; i += 2) {
      for (let j = 0; j < 2 && i + j < pairs.length; j++) { const [k, v] = pairs[i + j], cx = m + j * half; d.text(k, cx, y, 7.5, f.bold, C.taupe); wrap(f.body, v, 8, half - 92, 1).forEach((ln) => d.text(ln, cx + 82, y, 8, f.body, C.ink)); }
      y -= 12;
    }
    // espresso footer band
    p.drawRectangle({ x: 0, y: 40, width: w, height: 26, color: C.espresso });
    d.center(x.brand.footer_band || x.company.toUpperCase(), w / 2, 50, 8, f.bold, C.wheat);
  }

  // ---------- Dashboard ----------
  d.newPage(LETTER, "PROJECT DASHBOARD");
  {
    const m = d.m, w = d.w;
    const tiles: [string, string, string][] = [["TOTAL PROJECT ESTIMATE", money(x.total), `Hard cost + ${fmtPct(contPct)} + ${fmtPct(feePct)}`], ["COST PER LIVABLE SF", x.livable ? money(per(x.total, x.livable)) : "—", x.livable ? `${x.livable.toLocaleString("en-US")} SF` : "Livable SF needed"],
      ["TOTAL HARD COST", money(x.hard), "Direct + materials tax"], ["CONTINGENCY + FEE", money(x.cont + x.fee), "Both on hard cost"]];
    const tw = (w - 2 * m - 18) / 4;
    tiles.forEach(([k, v, s], i) => { const cx = m + i * (tw + 6); d.rect(cx, d.y - 52, tw, 52, C.paper, C.tan); d.rect(cx, d.y - 3, tw, 3, C.orange); d.text(k, cx + 6, d.y - 14, 6.8, f.bold, C.taupe); d.text(v, cx + 6, d.y - 33, 14, f.serifBold, C.saddle); d.text(s, cx + 6, d.y - 45, 7, f.body, C.pewter); });
    d.y -= 66;
    const bars = (title: string, items: [string, number, string?][], color: RGB, fmt = money) => {
      const h = 11, need = 18 + items.length * h + 8;
      d.ensure(need, "PROJECT DASHBOARD");
      d.section(title);
      const max = Math.max(1, ...items.map((i) => Math.abs(i[1]))), lw = 170, bw = w - 2 * m - lw - 70;
      for (const [label, v, fill] of items) {
        d.text(wrap(f.body, label, 7.5, lw - 6, 1)[0], m, d.y, 7.5, f.body);
        d.rect(m + lw, d.y - 1.5, Math.max(0.5, bw * Math.abs(v) / max), 8, fill ? hex(fill) : color);
        d.right(fmt(v), w - m, d.y, 7.5, f.bold); d.y -= h;
      }
      d.y -= 4;
    };
    bars("Where the money goes", [["Direct construction", x.direct], ["Materials tax", x.tax], ["Contingency", x.cont], ["Contractor's fee", x.fee]], C.orange);
    bars("Direct cost by division", x.divs.map((dv) => [`${dv} ${divName(dv)}`, x.live.filter((l) => divOf(l.csi) === dv).reduce((s, l) => s + x.ext(l), 0)]), C.walnut);
    bars("Where the prices come from", SOURCES.map((s) => [s, x.live.filter((l) => l.cost_source === s).reduce((a, l) => a + x.ext(l), 0), SOURCE_FILL[s] === "DCE6D2" ? "8FAE7E" : undefined] as [string, number, string?]), C.slate);
    const pkgs = [...new Set(x.live.map((l) => pkgOf(l.line_id)))].sort((a, z) => (a === "PM" ? 1 : z === "PM" ? -1 : a.localeCompare(z)));
    bars("Cost by package", pkgs.map((p) => [`${p} ${PACKAGES[p] ?? ""}`, x.live.filter((l) => pkgOf(l.line_id) === p).reduce((a, l) => a + x.ext(l), 0)]), C.walnut);
    bars("Confidence", CONFIDENCES.map((c) => [c.toUpperCase(), x.live.filter((l) => l.confidence === c).reduce((a, l) => a + x.ext(l), 0)]), C.ochre);
    bars("Top 15 line items", [...x.live].sort((a, z) => x.ext(z) - x.ext(a)).slice(0, 15).map((l) => [`${l.line_id} ${l.description}`, x.ext(l)]), C.orange);
  }

  // ---------- Summary ----------
  d.newPage(LAND, "ESTIMATE SUMMARY");
  {
    const rows: Row[] = x.divs.map((dv) => {
      const ls = x.live.filter((l) => divOf(l.csi) === dv), tot = ls.reduce((s, l) => s + x.ext(l), 0), mat = ls.filter((l) => l.basis === "material").reduce((s, l) => s + x.ext(l), 0);
      return { cells: [dv, divName(dv), String(ls.length), money(tot), pct(x.direct ? tot / x.direct : 0), x.livable ? money2(tot / x.livable) : "—", x.gross ? money2(tot / x.gross) : "—", money(mat)], bold: [false, false, false, true] };
    });
    rows.push({ kind: "row", cells: ["", "DIRECT CONSTRUCTION COST", String(x.live.length), money(x.direct), "100.0%", x.livable ? money2(x.direct / x.livable) : "—", x.gross ? money2(x.direct / x.gross) : "—", money(x.material)], bold: Array(8).fill(true), fills: Array(8).fill(BRAND.sandstone) });
    table(d, "ESTIMATE SUMMARY", [{ title: "Div", w: 6, align: "c" }, { title: "Description", w: 34 }, { title: "Lines", w: 8, align: "r" }, { title: "Total", w: 15, align: "r" }, { title: "% of Direct", w: 10, align: "r" },
      { title: "$ / Livable SF", w: 12, align: "r" }, { title: "$ / Gross SF", w: 12, align: "r" }, { title: "Material (taxable)", w: 15, align: "r" }], rows, { size: 8 });
    d.y -= 8; d.ensure(120, "ESTIMATE SUMMARY"); d.section("MARKUPS & TOTAL");
    const mk: [string, string, number, boolean][] = [["Direct construction cost", "", x.direct, false], ["Materials sales / use tax", `${(Number(t.tax_rate) * 100).toFixed(2)}%`, x.tax, false], ["TOTAL HARD COST", "", x.hard, true],
      ["Contingency (× hard cost)", fmtPct(contPct), x.cont, false], ["Contractor's fee (× hard cost)", fmtPct(feePct), x.fee, false], ["TOTAL PROJECT ESTIMATE", "", x.total, true]];
    table(d, "ESTIMATE SUMMARY", [{ title: "", w: 40 }, { title: "Rate", w: 10, align: "r" }, { title: "Amount", w: 16, align: "r" }, { title: "$ / Livable SF", w: 14, align: "r" }, { title: "$ / Gross SF", w: 14, align: "r" }],
      mk.map(([k, r, v, big]) => ({ cells: [k, r, money(v), x.livable ? money2(v / x.livable) : "—", x.gross ? money2(v / x.gross) : "—"], bold: [big, false, true, big, big], fills: big ? Array(5).fill(BRAND.sandstone) : undefined })), { size: 8.5, width: (d.w - 2 * d.m) * 0.7 });
    d.y -= 8; d.ensure(100, "ESTIMATE SUMMARY"); d.section("WHERE THE COST COMES FROM");
    table(d, "ESTIMATE SUMMARY", [{ title: "Cost source", w: 14 }, { title: "Lines", w: 7, align: "r" }, { title: "Total", w: 13, align: "r" }, { title: "% of Direct", w: 9, align: "r" }, { title: "What it means", w: 57 }],
      SOURCES.map((s) => { const ls = x.live.filter((l) => l.cost_source === s), v = ls.reduce((a, l) => a + x.ext(l), 0); return { cells: [s, String(ls.length), money(v), pct(x.direct ? v / x.direct : 0), SOURCE_MEANING[s]], fills: [SOURCE_FILL[s], null, null, null, null], bold: [true] }; }), { size: 8 });
    d.y -= 8; d.ensure(70, "ESTIMATE SUMMARY"); d.section("BY CONFIDENCE");
    table(d, "ESTIMATE SUMMARY", [{ title: "Confidence", w: 14 }, { title: "Lines", w: 7, align: "r" }, { title: "Total", w: 13, align: "r" }, { title: "% of Direct", w: 9, align: "r" }],
      CONFIDENCES.map((c) => { const ls = x.live.filter((l) => l.confidence === c), v = ls.reduce((a, l) => a + x.ext(l), 0); return { cells: [c.toUpperCase(), String(ls.length), money(v), pct(x.direct ? v / x.direct : 0)], fills: [CONF_FILL[c], null, null, null], bold: [true] }; }), { size: 8, width: (d.w - 2 * d.m) * 0.45 });
    const notes = [...F.summaryNotes, "Fee and contingency are both applied to total hard cost (not compounded). Supervision and project management are carried in Division 01; the contractor's fee is on top of supervision."];
    d.y -= 8; d.ensure(40, "ESTIMATE SUMMARY"); d.section("NOTES");
    for (const n of notes) { d.ensure(24, "ESTIMATE SUMMARY"); d.para("• " + n, d.m, d.w - 2 * d.m, 8, f.body); d.y -= 2; }
  }

  // ---------- Benchmarks ----------
  d.newPage(LAND, "PROJECT BENCHMARKS");
  {
    const comps = F.benchmarks.slice(0, 4), mode = b.settings.benchmark_names;
    d.para(F.benchmarkNote || "Comparable-project columns are the totals invoiced to date in the cost database for each division. They are a cross-check, not a price for this house.", d.m, d.w - 2 * d.m, 8, f.ital, C.taupe);
    d.y -= 4;
    const cols: Col[] = [{ title: "Div", w: 5, align: "c" }, { title: "Description", w: 28 }, { title: "This estimate", w: 14, align: "r" }, { title: "$/livable SF", w: 11, align: "r" },
      ...comps.map((c, i) => ({ title: benchmarkLabel(c, i, mode), w: 14, align: "r" as const }))];
    const rows: Row[] = x.divs.map((dv) => { const tot = x.live.filter((l) => divOf(l.csi) === dv).reduce((s, l) => s + x.ext(l), 0); return { cells: [dv, divName(dv), money(tot), x.livable ? money2(tot / x.livable) : "—", ...comps.map((c) => (c.byDiv[dv] == null ? "" : money(c.byDiv[dv])))], bold: [false, false, true] }; });
    rows.push({ cells: ["", "Total direct", money(x.direct), x.livable ? money2(x.direct / x.livable) : "—", ...comps.map((c) => money(Object.values(c.byDiv).reduce((a, v) => a + v, 0)))], bold: Array(8).fill(true), fills: Array(4 + comps.length).fill(BRAND.sandstone) });
    table(d, "PROJECT BENCHMARKS", cols, rows, { size: 8 });
    const checks = Object.entries(F.packageChecks).sort();
    if (checks.length) { d.y -= 8; d.ensure(60, "PROJECT BENCHMARKS"); d.section("PACKAGE BENCHMARK CHECKS");
      table(d, "PROJECT BENCHMARKS", [{ title: "Pkg", w: 5 }, { title: "Trade package", w: 18 }, { title: "Benchmark check", w: 77 }], checks.map(([p, txt]) => ({ cells: [p, PACKAGES[p] ?? p, txt], bold: [true] })), { size: 7.5 }); }
  }

  // ---------- REV2 Reconciliation (only with a prior estimate) ----------
  const rev2 = notesOf(b.notes, "rev2");
  if (rev2.length) {
    d.newPage(LAND, `RECONCILIATION — THIS ESTIMATE vs. ${(F.priorLabel || "PRIOR ESTIMATE").toUpperCase()}`);
    if (F.priorNote) { d.para(F.priorNote, d.m, d.w - 2 * d.m, 8, f.ital, C.taupe); d.y -= 4; }
    let pt = 0, mt = 0;
    const rows: Row[] = rev2.map((n, i) => {
      const sec = Number(n.label) || i + 1, mine = x.live.filter((l) => l.ref_section === sec).reduce((s, l) => s + x.ext(l), 0), prior = D(n.low_cents);
      pt += prior; mt += mine;
      return { cells: [String(sec), n.body, money(prior), money(mine), money(mine - prior), prior ? pct((mine - prior) / prior) : "—", n.detail ?? ""], bold: [false, false, false, true] };
    });
    rows.push({ cells: ["", "Total", money(pt), money(mt), money(mt - pt), pt ? pct((mt - pt) / pt) : "—", ""], bold: Array(7).fill(true), fills: Array(7).fill(BRAND.sandstone) });
    table(d, "RECONCILIATION", [{ title: "§", w: 4, align: "c" }, { title: `Section (${F.priorLabel || "prior"} structure)`, w: 26 }, { title: F.priorLabel || "Prior", w: 11, align: "r" }, { title: "This Estimate", w: 11, align: "r" },
      { title: "Variance $", w: 11, align: "r" }, { title: "Variance %", w: 8, align: "r" }, { title: "What changed / why", w: 40 }], rows, { size: 7.5 });
  }

  // ---------- Alternates & Risk ----------
  d.newPage(LAND, "ALTERNATES & RISK REGISTER");
  {
    d.section("DEDUCT / ADD ALTERNATES (with tax, contingency and fee applied)");
    const alts = notesOf(b.notes, "alternate").map((n) => {
      const ex = n.extra as { lines?: [string, number][]; sign?: number }, sign = ex.sign === 1 ? 1 : -1;
      const parts = (Array.isArray(ex.lines) ? ex.lines : []).filter((p) => x.live.some((l) => l.line_id === p[0]));
      const directV = parts.length ? sign * parts.reduce((s, [id, fr]) => s + x.ext(x.live.find((l) => l.line_id === id)!) * Number(fr || 1), 0) : D(n.low_cents);
      return { cells: [n.label ?? "", n.body, money(directV), money(altWithMarkups(directV * 100, t) / 100), n.line_ids.join(", "), n.detail ?? ""], bold: [true, false, false, true] } as Row;
    });
    if (alts.length) table(d, "ALTERNATES & RISK REGISTER", [{ title: "Alt", w: 5 }, { title: "Description", w: 34 }, { title: "Direct cost", w: 11, align: "r" }, { title: "Incl. markups", w: 11, align: "r" }, { title: "Lines", w: 13 }, { title: "Notes", w: 26 }], alts, { size: 7.5 });
    else d.para("No alternates for this estimate.", d.m, 400, 8, f.ital, C.taupe);
    d.y -= 4; d.para("Markup factor uses tax on ~85% material share, then contingency + fee on hard cost, matching the Summary.", d.m, d.w - 2 * d.m, 7.5, f.ital, C.taupe);
    d.y -= 6; d.ensure(60, "ALTERNATES & RISK REGISTER"); d.section("RISK REGISTER (not in the total unless noted)");
    const market = x.live.filter((l) => l.cost_source === "MARKET").reduce((s, l) => s + x.ext(l), 0);
    const risks = notesOf(b.notes, "risk").map((n, i) => {
      const ex = n.extra as { carried?: string; owner?: string; market_pm15?: boolean };
      const lo = ex.market_pm15 ? -market * 0.15 : n.low_cents == null ? null : D(n.low_cents), hi = ex.market_pm15 ? market * 0.15 : n.high_cents == null ? null : D(n.high_cents);
      return { cells: [String(n.label ?? i + 1), n.body, lo == null ? "" : money(lo), hi == null ? "" : money(hi), String(ex.carried ?? ""), String(ex.owner ?? ""), n.detail ?? ""] } as Row;
    });
    if (risks.length) table(d, "ALTERNATES & RISK REGISTER", [{ title: "#", w: 4, align: "c" }, { title: "Risk / owner decision", w: 30 }, { title: "Low (direct)", w: 10, align: "r" }, { title: "High (direct)", w: 10, align: "r" }, { title: "Carried?", w: 11 }, { title: "Owner", w: 10 }, { title: "Comment", w: 30 }], risks, { size: 7.5 });
    else d.para("No risks recorded.", d.m, 400, 8, f.ital, C.taupe);
  }

  // ---------- Exclusions ----------
  d.newPage(LAND, "EXCLUSIONS");
  {
    const ex = [...F.generalExclusions.map((s) => ({ pkg: "ALL", body: s })), ...notesOf(b.notes, "exclusion").map((n) => ({ pkg: n.pkg ?? "ALL", body: n.body }))];
    if (ex.length) table(d, "EXCLUSIONS", [{ title: "Pkg", w: 6 }, { title: "Trade package", w: 20 }, { title: "Excluded item", w: 74 }], ex.map((n) => ({ cells: [n.pkg, n.pkg === "ALL" ? "General" : PACKAGES[n.pkg] ?? n.pkg, n.body], bold: [true] })), { size: 8 });
    else d.para("No exclusions recorded.", d.m, 400, 8, f.ital, C.taupe);
  }
  d.finish();
  return pdf.save();
}
