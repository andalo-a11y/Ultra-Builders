// The estimate workbook, in the format of the playbook §13 (the reference: the Appel workbook the owner uploaded).
// 20 tabs in order: Cover, Dashboard, Summary, Estimate, Cost Trace, Quantity Takeoff, Benchmarks, REV2 Reconciliation,
// Alternates & Risk, Assumptions & RFIs, Exclusions, PM Adjustments, Plan Index, Chart Data, DB Rates, DB Invoice Items,
// DB Labor, DB Vendors, DB Taxes, DB Sources. Every total is a formula (Estimate H = E × G, SUBTOTAL per division,
// Summary SUMIFS on the text Div Key, markups from the blue-on-yellow inputs K6:K10, Cover/Dashboard linked to Summary,
// alternates over Estimate lines × markups), each with its cached value. Excel-2007 functions only.
// Not reproduced (stated in docs/plans/estimator.md): native Excel charts and the cover's house rendering. The Dashboard
// and Chart Data carry the same figures as tables with in-cell data bars.
import { Book, colName, footerCode, headerCode, hyperlink, type Sheet, type Style } from "./xlsx";
import {
  BRAND, CONF_FILL, CONFIDENCES, DIVISIONS, PACKAGES, SOURCE_FILL, SOURCE_MEANING, SOURCES, altWithMarkups, divOf, divName, footerText,
  isLive, pkgOf, telHref, totals, type Confidence, type Line, type Note,
} from "./model";
import { benchmarkLabel, notesOf, NOTE_TYPE_LABEL, readFacts } from "./facts";
import type { Bundle } from "./data";

export const TABS = ["Cover", "Dashboard", "Summary", "Estimate", "Cost Trace", "Quantity Takeoff", "Benchmarks", "REV2 Reconciliation",
  "Alternates & Risk", "Assumptions & RFIs", "Exclusions", "PM Adjustments", "Plan Index", "Chart Data", "DB Rates", "DB Invoice Items",
  "DB Labor", "DB Vendors", "DB Taxes", "DB Sources"] as const;

const CUR = '$#,##0;($#,##0);"–"', CUR2 = "$#,##0.00", PCT = "0.0%", QTY = "#,##0.##", INT = "#,##0";
const B = BRAND;
const S = {
  band: { fill: B.espresso, font: { color: B.wheat, b: true, sz: 10 }, v: "center" } as Style,
  bandLink: { fill: B.espresso, font: { color: B.wheat, b: true, sz: 10, u: true }, v: "center" } as Style,
  bandRight: { fill: B.espresso, font: { color: B.tan, sz: 10, u: true }, h: "right", v: "center" } as Style,
  title: { font: { name: "Georgia", sz: 18, color: B.walnut, b: true }, v: "center" } as Style,
  subtitle: { font: { color: B.taupe, sz: 10, i: true }, v: "center", h: "right" } as Style,
  rule: { fill: B.orange } as Style,
  desc: { font: { color: B.taupe, sz: 9, i: true }, wrap: true, v: "top" } as Style,
  hdr: { fill: B.walnut, font: { color: B.paper, b: true, sz: 9.5 }, h: "center", v: "center", wrap: true, border: "all", borderColor: B.slate } as Style,
  hdrL: { fill: B.walnut, font: { color: B.paper, b: true, sz: 9.5 }, h: "left", v: "center", wrap: true, border: "all", borderColor: B.slate } as Style,
  dbHdr: { fill: B.espresso, font: { color: B.paper, b: true, sz: 9.5 }, h: "center", v: "center", wrap: true, border: "all", borderColor: B.slate } as Style,
  section: { font: { name: "Georgia", sz: 12, b: true, color: B.walnut } } as Style,
  divHdr: { fill: B.slate, font: { color: B.paper, b: true, sz: 10 }, v: "center" } as Style,
  sub: { fill: B.sandstone, font: { b: true, color: B.espresso }, border: "topBottom", v: "center" } as Style,
  subMoney: { fill: B.sandstone, font: { b: true, color: B.espresso }, numFmt: CUR, border: "topBottom", v: "center" } as Style,
  total: { fill: B.walnut, font: { b: true, color: B.paper, sz: 11 }, v: "center" } as Style,
  totalMoney: { fill: B.walnut, font: { b: true, color: B.paper, sz: 11, name: "Georgia" }, numFmt: CUR, v: "center" } as Style,
  input: { fill: "FFF2B3", font: { color: "1F4FB4", b: true }, border: "all", borderColor: B.ochre } as Style,
  link: { font: { color: B.ink, u: true } } as Style,
  note: { font: { color: B.taupe, sz: 9 }, wrap: true, v: "top" } as Style,
  footer: { fill: B.espresso, font: { color: B.wheat, sz: 8, b: true }, h: "center", v: "center", wrap: true } as Style,
};
const cell = (row: number, alt: boolean, extra: Style = {}): Style => ({ fill: alt ? B.bone2 : B.paper, border: "bottom", borderColor: "E7DFD0", v: "top", ...extra, font: { sz: 9.5, ...(extra.font ?? {}) } });
const usd = (d: number) => "$" + Math.round(d).toLocaleString("en-US");
const D = (cents: number | null | undefined) => (Number(cents) || 0) / 100;
const dkey = (d: string) => `Div ${d}`;

/** Build the workbook. withDb: include the six cost-database tabs (the full book, as the reference does). */
export async function buildWorkbook(b: Bundle, opts: { withDb: boolean; today?: string }) {
  const t = b.takeoff, F = readFacts(t.facts), brand = b.settings.brand;
  const company = brand.company || b.company;
  const projectName = F.name || b.project.name || t.name;
  const book = new Book("Calibri", 10);
  const sheets = Object.fromEntries(TABS.map((n) => [n, book.addSheet(n)])) as Record<(typeof TABS)[number], Sheet>;
  const footer = footerCode(footerText(brand)), header = headerCode(company, projectName);
  for (const s of book.sheets) { s.footer = footer; s.header = header; s.tabColor = s.name.startsWith("DB ") ? B.walnut : B.orange; }

  const live = b.lines.filter(isLive).sort((x, y) => divOf(x.csi).localeCompare(divOf(y.csi)) || x.sort - y.sort || x.line_id.localeCompare(y.line_id));
  const removed = b.lines.filter((l) => !isLive(l));
  const tt = totals(t, b.lines);
  const taxRate = Number(t.tax_rate), cont = Number(t.contingency_pct) / 100, fee = Number(t.fee_pct) / 100;
  const livable = Number(t.livable_sf) || 0, gross = Number(t.gross_sf) || 0;
  const ext = (l: Line) => (Number(l.qty) || 0) * D(l.rate_cents);      // what Excel's E × G gives
  const direct = live.reduce((s, l) => s + ext(l), 0);
  const material = live.filter((l) => l.basis === "material").reduce((s, l) => s + ext(l), 0);
  const tax = material * taxRate, hard = direct + tax, contAmt = hard * cont, feeAmt = hard * fee, total = hard + contAmt + feeAmt;
  const per = (v: number, sf: number) => (sf ? v / sf : 0);
  const divs = [...new Set(live.map((l) => divOf(l.csi)))].sort();

  // shared band on top of every tab: firm link · call link, title + subtitle, orange rule, one-line description
  const call = brand.phone ? { f: hyperlink(telHref(brand.phone), `Call ${brand.phone}`), v: `Call ${brand.phone}` } : null;
  const web = brand.website ? brand.website.replace(/^https:\/\//, "").replace(/\/$/, "") : "";
  function band(s: Sheet, last: number, title: string, subtitle: string, desc?: string, firm = company.toUpperCase()) {
    s.height(1, 22).height(2, 30).height(3, 4);
    s.fill(1, 1, last, S.band);
    const firmText = web ? `${firm}  ·  ${web}` : firm;
    if (brand.website) s.formula(1, 1, hyperlink(brand.website, firmText), firmText, S.bandLink); else s.set(1, 1, firmText, S.band);
    if (call) s.formula(1, last, call.f, call.v, S.bandRight);
    s.set(2, 1, title, S.title);
    s.set(2, Math.max(2, last - 3), subtitle, S.subtitle).merge(2, Math.max(2, last - 3), 2, last);
    s.fill(3, 1, last, S.rule);
    if (desc) { s.set(4, 1, desc, S.desc).merge(4, 1, 4, last); s.height(4, 30); }
  }
  const finish = (s: Sheet, lastCol: number, lastRow: number, o: { landscape?: boolean; margin?: number; titles?: [number, number]; area?: boolean } = {}) => {
    s.print = { landscape: o.landscape ?? true, fitWidth: true, margin: o.margin ?? 0.4, titleRows: o.titles, area: o.area === false ? undefined : `$A$1:$${colName(lastCol)}$${lastRow}` };
  };

  // ======================= Estimate =======================
  const E = sheets.Estimate;
  const rowOf = new Map<string, number>(), divTotalRow = new Map<string, number>();
  {
    const widths = [8, 8.6, 13, 42, 9, 7, 12, 14, 8.5, 11.5, 7, 12, 8, 8, 7];
    widths.forEach((w, i) => E.width(i + 1, w));
    band(E, 15, "DETAILED ESTIMATE", `${projectName} · ${live.length} priced lines`,
      "Every line below is quantity × unit cost. Color in “Cost Source” shows where the price came from (legend on Cover). Click “Trace →” to see the takeoff math and the cost-database record behind any line. Use the [+]/[−] buttons at left to collapse to division subtotals.");
    E.height(4, 32);
    ["Line ID", "CSI Code", "Category", "Description of Work", "Qty", "Unit", "Unit Cost", "Extended", "Basis", "Cost Source", "Conf.", "Plan Ref", "Trace", "Div Key", "REV2 §"]
      .forEach((h, i) => E.set(5, i + 1, h, S.hdr));
    E.height(5, 28);
    // side box (the reference has native charts here; this build carries the same figures as a small table)
    E.width(16, 3).width(17, 26).width(18, 16);
    E.formula(4, 17, hyperlink("#'Dashboard'!A1", "Open the Dashboard →"), "Open the Dashboard →", { font: { color: B.ink, u: true, b: true } });
    E.set(5, 17, "AT A GLANCE", S.hdrL).set(5, 18, "", S.hdr);
    let r = 6, traceRow = 6;
    for (const d of divs) {
      E.set(r, 1, `DIVISION ${d}`, S.divHdr).merge(r, 1, r, 2).set(r, 3, divName(d).toUpperCase(), S.divHdr).merge(r, 3, r, 4).fill(r, 5, 15, S.divHdr);
      r++;
      const first = r;
      live.filter((l) => divOf(l.csi) === d).forEach((l, i) => {
        const alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x);
        rowOf.set(l.line_id, r);
        E.set(r, 1, l.line_id, st({ font: { b: true, color: B.walnut } })).set(r, 2, l.csi, st()).set(r, 3, l.category ?? "", st({ wrap: true }))
          .set(r, 4, l.description, st({ wrap: true })).set(r, 5, l.qty, st({ numFmt: QTY })).set(r, 6, l.unit ?? "", st({ h: "center" }))
          .set(r, 7, l.rate_cents == null ? null : D(l.rate_cents), st({ numFmt: CUR2 })).formula(r, 8, `E${r}*G${r}`, ext(l), st({ numFmt: CUR, font: { b: true } }))
          .set(r, 9, l.basis, st({ h: "center" }))
          .set(r, 10, l.cost_source, { ...st({ h: "center", font: { b: true, sz: 8.5 } }), fill: SOURCE_FILL[l.cost_source] })
          .set(r, 11, l.confidence, { ...st({ h: "center" }), fill: CONF_FILL[l.confidence] })
          .set(r, 12, l.plan_ref ?? "—", st({ wrap: true }))
          .formula(r, 13, hyperlink(`#'Cost Trace'!A${traceRow}`, "Trace →"), "Trace →", st({ font: { color: B.ink, u: true, sz: 9 } }))
          .set(r, 14, dkey(d), st({ font: { color: B.pewter, sz: 8.5 } })).set(r, 15, l.ref_section ?? null, st({ font: { color: B.pewter, sz: 8.5 }, h: "center" }));
        E.outline.set(r, 1);
        r++; traceRow++;
      });
      const last = r - 1, divSum = live.filter((l) => divOf(l.csi) === d).reduce((s, l) => s + ext(l), 0);
      E.set(r, 1, `Subtotal — Division ${d} · ${divName(d)}`, S.sub).merge(r, 1, r, 7)
        .formula(r, 8, `SUBTOTAL(9,H${first}:H${last})`, divSum, S.subMoney)
        .formula(r, 9, `COUNT(H${first}:H${last})&" lines"`, `${last - first + 1} lines`, S.sub).fill(r, 10, 15, S.sub);
      divTotalRow.set(d, r);
      r += 2;
    }
    E.set(r, 1, "TOTAL DIRECT CONSTRUCTION COST (before tax, contingency & fee)", S.total).merge(r, 1, r, 7)
      .formula(r, 8, `SUBTOTAL(9,H6:H${r - 1})`, direct, S.totalMoney).fill(r, 9, 15, S.total);
    E.height(r, 22);
    const totalRow = r;
    r += 2;
    if (brand.phone) { E.formula(r, 1, hyperlink(telHref(brand.phone), `Questions about any line? Call the office ${brand.phone}`), `Questions about any line? Call the office ${brand.phone}`, S.link); r++; }
    if (brand.email) { E.formula(r, 1, hyperlink(`mailto:${brand.email}?subject=${encodeURIComponent(projectName + " Estimate question")}`, `or email ${brand.email}`), `or email ${brand.email}`, S.link); r++; }
    if (brand.website) { E.formula(r, 1, hyperlink(brand.website, web), web, S.link); r++; }
    E.freeze = { row: 5, col: 0 };
    E.autoFilter = `A5:O${totalRow - 2}`;
    finish(E, 12, r - 1, { titles: [5, 5] });
    (E as Sheet & { totalRow?: number }).totalRow = totalRow;
  }
  const estTotalRow = (E as Sheet & { totalRow?: number }).totalRow!;

  // ======================= Summary =======================
  const Sm = sheets.Summary;
  const sumRow = new Map<string, number>();
  {
    [6, 34, 8, 15, 10, 12, 12, 15, 2, 24, 10].forEach((w, i) => Sm.width(i + 1, w));
    band(Sm, 11, "ESTIMATE SUMMARY", [projectName, F.address || b.project.address].filter(Boolean).join(" · "));
    Sm.set(5, 1, "DIVISION SUMMARY", S.section).set(5, 10, "RATES (inputs)", S.section);
    ["Div", "Description", "Lines", "Total", "% of Direct", "$ / Livable SF", "$ / Gross SF", "Material (taxable)"].forEach((h, i) => Sm.set(6, i + 1, h, S.hdr));
    // the inputs (blue on yellow), K6:K10
    const inputs: [string, number, string][] = [["Materials sales/use tax", taxRate, "0.00%"], ["Contingency", cont, PCT], ["Contractor's fee", fee, PCT], ["Livable SF", livable, INT], ["Gross SF in scope", gross, INT]];
    inputs.forEach(([label, v, fmt], i) => { Sm.set(6 + i, 10, label, { font: { b: true, color: B.walnut } }).set(6 + i, 11, v, { ...S.input, numFmt: fmt }); });
    const first = 7;
    divs.forEach((d, i) => {
      const r = first + i, alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x);
      const ls = live.filter((l) => divOf(l.csi) === d), tot = ls.reduce((s, l) => s + ext(l), 0), mat = ls.filter((l) => l.basis === "material").reduce((s, l) => s + ext(l), 0);
      sumRow.set(d, r);
      Sm.set(r, 1, d, st({ h: "center" }))
        .formula(r, 2, hyperlink(`#'Estimate'!D${divTotalRow.get(d)}`, divName(d)), divName(d), st({ font: { color: B.ink, u: true } }))
        .formula(r, 3, `COUNTIFS(Estimate!$N:$N,"${dkey(d)}")`, ls.length, st({ numFmt: INT }))
        .formula(r, 4, `SUMIFS(Estimate!$H:$H,Estimate!$N:$N,"${dkey(d)}")`, tot, st({ numFmt: CUR, font: { b: true } }))
        .formula(r, 5, `IF($D$${first + divs.length}=0,0,D${r}/$D$${first + divs.length})`, direct ? tot / direct : 0, st({ numFmt: PCT }))
        .formula(r, 6, `IF($K$9=0,0,D${r}/$K$9)`, per(tot, livable), st({ numFmt: CUR2 }))
        .formula(r, 7, `IF($K$10=0,0,D${r}/$K$10)`, per(tot, gross), st({ numFmt: CUR2 }))
        .formula(r, 8, `SUMIFS(Estimate!$H:$H,Estimate!$N:$N,"${dkey(d)}",Estimate!$I:$I,"material")`, mat, st({ numFmt: CUR }));
    });
    const dr = first + divs.length, lastDiv = dr - 1;
    Sm.set(dr, 1, "", S.sub).set(dr, 2, "DIRECT CONSTRUCTION COST", S.sub)
      .formula(dr, 3, `SUM(C${first}:C${lastDiv})`, live.length, { ...S.sub, numFmt: INT }).formula(dr, 4, `SUM(D${first}:D${lastDiv})`, direct, S.subMoney)
      .formula(dr, 5, `SUM(E${first}:E${lastDiv})`, direct ? 1 : 0, { ...S.sub, numFmt: PCT })
      .formula(dr, 6, `IF($K$9=0,0,D${dr}/$K$9)`, per(direct, livable), { ...S.sub, numFmt: CUR2 }).formula(dr, 7, `IF($K$10=0,0,D${dr}/$K$10)`, per(direct, gross), { ...S.sub, numFmt: CUR2 })
      .formula(dr, 8, `SUM(H${first}:H${lastDiv})`, material, S.subMoney);
    Sm.set(dr + 1, 2, "Check: equals Estimate tab total", S.note).formula(dr + 1, 4, `IF(ABS(D${dr}-Estimate!H${estTotalRow})<1,"✓ ties","✗ CHECK")`, "✓ ties", { font: { b: true, color: B.sage } });
    let r = dr + 3;
    Sm.set(r, 1, "MARKUPS & TOTAL", S.section); r++;
    const m0 = r;
    const mk: [string, string | null, string, number, string | null, Style][] = [
      ["Direct construction cost", null, `D${dr}`, direct, null, {}],
      ["Materials sales / use tax", "$K$6", `H${dr}*$K$6`, tax, "Basis: taxable material × tax rate", {}],
      ["TOTAL HARD COST", null, `D${m0}+D${m0 + 1}`, hard, null, { fill: B.sandstone, font: { b: true } }],
      ["Contingency", "$K$7", `D${m0 + 2}*$K$7`, contAmt, "Basis: hard cost × contingency %", {}],
      ["Contractor's fee", "$K$8", `D${m0 + 2}*$K$8`, feeAmt, "Basis: hard cost × fee %", {}],
      ["TOTAL PROJECT ESTIMATE", null, `D${m0 + 2}+D${m0 + 3}+D${m0 + 4}`, total, null, { fill: B.walnut, font: { b: true, color: B.paper, sz: 11 } }],
    ];
    mk.forEach(([label, rate, f, v, basis, st], i) => {
      const rr = m0 + i, big = i === 5;
      Sm.set(rr, 2, label, { ...st, font: { b: !!st.font?.b, color: st.font?.color } });
      if (rate) Sm.formula(rr, 3, rate, rate === "$K$6" ? taxRate : rate === "$K$7" ? cont : fee, { ...st, numFmt: rate === "$K$6" ? "0.00%" : PCT });
      else Sm.fill(rr, 3, 3, st);
      Sm.formula(rr, 4, f, v, { ...st, numFmt: CUR, font: { b: true, color: big ? B.paper : B.saddle, name: big ? "Georgia" : undefined, sz: big ? 12 : 10 } })
        .fill(rr, 5, 5, st)
        .formula(rr, 6, `IF($K$9=0,0,D${rr}/$K$9)`, per(v, livable), { ...st, numFmt: CUR2 }).formula(rr, 7, `IF($K$10=0,0,D${rr}/$K$10)`, per(v, gross), { ...st, numFmt: CUR2 });
      if (basis) Sm.set(rr, 8, basis, S.note); else Sm.fill(rr, 8, 8, st);
    });
    sumRow.set("direct", m0); sumRow.set("tax", m0 + 1); sumRow.set("hard", m0 + 2); sumRow.set("cont", m0 + 3); sumRow.set("fee", m0 + 4); sumRow.set("total", m0 + 5);
    r = m0 + 7;
    Sm.set(r, 2, "Total cost per livable SF", { font: { b: true } }).formula(r, 4, `IF($K$9=0,0,D${m0 + 5}/$K$9)`, per(total, livable), { numFmt: CUR2, font: { b: true, color: B.saddle } }); sumRow.set("perLivable", r); r++;
    Sm.set(r, 2, "Total cost per gross SF", { font: { b: true } }).formula(r, 4, `IF($K$10=0,0,D${m0 + 5}/$K$10)`, per(total, gross), { numFmt: CUR2, font: { b: true, color: B.saddle } }); sumRow.set("perGross", r); r += 2;
    Sm.set(r, 1, "WHERE THE COST COMES FROM", S.section); r++;
    ["Cost source", "Lines", "Total", "% of Direct"].forEach((h, i) => Sm.set(r, i + 2, h, S.hdr)); r++;
    const src0 = r;
    SOURCES.forEach((s, i) => {
      const rr = src0 + i;
      Sm.set(rr, 2, s, { fill: SOURCE_FILL[s], font: { b: true }, border: "bottom" })
        .formula(rr, 3, `COUNTIFS(Estimate!$J:$J,"${s}")`, tt.bySource[s].lines, { numFmt: INT })
        .formula(rr, 4, `SUMIFS(Estimate!$H:$H,Estimate!$J:$J,"${s}")`, live.filter((l) => l.cost_source === s).reduce((a, l) => a + ext(l), 0), { numFmt: CUR })
        .formula(rr, 5, `IF($D$${dr}=0,0,D${rr}/$D$${dr})`, direct ? live.filter((l) => l.cost_source === s).reduce((a, l) => a + ext(l), 0) / direct : 0, { numFmt: PCT })
        .set(rr, 6, SOURCE_MEANING[s], S.note).merge(rr, 6, rr, 8);
      sumRow.set("src:" + s, rr);
    });
    r = src0 + SOURCES.length;
    Sm.set(r, 2, "Total", S.sub).formula(r, 3, `SUM(C${src0}:C${r - 1})`, live.length, { ...S.sub, numFmt: INT }).formula(r, 4, `SUM(D${src0}:D${r - 1})`, direct, S.subMoney); r += 2;
    Sm.set(r, 1, "BY CONFIDENCE", S.section); r++;
    CONFIDENCES.forEach((c) => {
      const v = live.filter((l) => l.confidence === c).reduce((a, l) => a + ext(l), 0);
      Sm.set(r, 2, c.toUpperCase(), { fill: CONF_FILL[c], font: { b: true } }).formula(r, 3, `COUNTIFS(Estimate!$K:$K,"${c}")`, tt.byConf[c].lines, { numFmt: INT })
        .formula(r, 4, `SUMIFS(Estimate!$H:$H,Estimate!$K:$K,"${c}")`, v, { numFmt: CUR }).formula(r, 5, `IF($D$${dr}=0,0,D${r}/$D$${dr})`, direct ? v / direct : 0, { numFmt: PCT });
      sumRow.set("conf:" + c, r); r++;
    });
    r++;
    const notes = [...F.summaryNotes, `Fee and contingency are both applied to total hard cost (not compounded). Change the rates in K6:K10 and every total recalculates. Supervision and project management are carried in Division 01; the contractor's fee is on top of supervision.`];
    Sm.set(r, 1, "NOTES", S.section); r++;
    for (const n of notes) { Sm.set(r, 1, "• " + n, S.note).merge(r, 1, r, 8); Sm.height(r, Math.min(90, 14 * Math.ceil(n.length / 120))); r++; }
    r++;
    r = contacts(Sm, r, 2, 4, 8);
    Sm.freeze = { row: 6, col: 0 };
    finish(Sm, 8, r - 1, { titles: [6, 6] });
  }
  const sref = (k: string) => `Summary!D${sumRow.get(k)}`;
  // Estimate side box figures, live from the Summary
  ([["Direct construction cost", "direct", direct], ["Materials tax", "tax", tax], ["Total hard cost", "hard", hard], ["Contingency", "cont", contAmt],
    ["Contractor's fee", "fee", feeAmt], ["TOTAL PROJECT ESTIMATE", "total", total]] as [string, string, number][]).forEach(([label, k, v], i) => {
    const big = k === "total", st: Style = big ? S.total : cell(6 + i, i % 2 === 1);
    E.set(6 + i, 17, label, { ...st, font: { b: true, color: big ? B.paper : B.walnut } }).formula(6 + i, 18, sref(k), v, big ? S.totalMoney : { ...st, numFmt: CUR });
  });
  E.set(12, 17, "Per livable SF", cell(12, true)).formula(12, 18, `Summary!D${sumRow.get("perLivable")}`, per(total, livable), cell(12, true, { numFmt: CUR2 }));

  // contact block (Summary, Cover)
  function contacts(s: Sheet, r: number, cLabel: number, cVal: number, cLast: number) {
    s.set(r, cLabel - 1 || 1, "CONTACT", S.section); r++;
    for (const m of brand.team ?? []) {
      s.set(r, cLabel, m.name, { font: { b: true } });
      if (m.phone) s.formula(r, cVal, hyperlink(telHref(m.phone), m.phone), m.phone, S.link);
      r++;
    }
    const rows: [string, string | undefined, string | undefined][] = [
      ["Email", brand.email, brand.email ? `mailto:${brand.email}` : undefined], ["Website", web || undefined, brand.website],
      ["Office", brand.office, brand.map], ["Checks payable to", brand.mail_to, undefined], ["Payment terms", brand.payment_terms, undefined],
    ];
    for (const [k, v, href] of rows) {
      if (!v) continue;
      s.set(r, cLabel, k, { font: { b: true } });
      if (href) s.formula(r, cVal, hyperlink(href, v), v, S.link); else s.set(r, cVal, v, { wrap: true });
      s.merge(r, cVal, r, cLast); r++;
    }
    return r;
  }

  // ======================= Cost Trace =======================
  {
    const C = sheets["Cost Trace"];
    const heads = ["Line ID", "Div", "Description of Work", "Qty", "Unit", "Unit Cost", "Extended", "Cost Source", "How the quantity & price were built (takeoff / math)",
      "Source as carried by the estimator (vendor | project | item | price | date | escalation)", "Match Level", "Matched Vendor(s)", "Cost DB record — item", "DB Unit", "DB Low", "DB Median", "DB High", "DB Latest", "DB Last Date", "DB # Inv.", "DB Projects", "DB Row",
      "2nd DB record", "3rd DB record", "Estimator note", "Pkg"];
    [8, 5, 36, 8, 6, 11, 12, 11, 40, 40, 9, 18, 26, 7, 10, 10, 10, 10, 10, 7, 22, 7, 24, 24, 30, 6].forEach((w, i) => C.width(i + 1, w));
    band(C, 26, "COST TRACE", "The math and the database record behind every line",
      "For each line: how the quantity and price were built, the source as carried, and the cost-database record it matches (low / median / high / latest). Line IDs link back to the Estimate.");
    heads.forEach((h, i) => C.set(5, i + 1, h, S.hdr)); C.height(5, 30);
    live.forEach((l, i) => {
      const r = 6 + i, alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x), tr = l.trace as Record<string, unknown>;
      const tv = (k: string) => { const v = tr[k]; return typeof v === "number" || typeof v === "string" ? v : null; };
      C.formula(r, 1, hyperlink(`#'Estimate'!A${rowOf.get(l.line_id)}`, l.line_id), l.line_id, st({ font: { color: B.ink, u: true, b: true } }))
        .set(r, 2, divOf(l.csi), st()).set(r, 3, l.description, st({ wrap: true }))
        .formula(r, 4, `Estimate!E${rowOf.get(l.line_id)}`, l.qty, st({ numFmt: QTY })).formula(r, 5, `Estimate!F${rowOf.get(l.line_id)}`, l.unit ?? "", st())
        .formula(r, 6, `Estimate!G${rowOf.get(l.line_id)}`, D(l.rate_cents), st({ numFmt: CUR2 })).formula(r, 7, `Estimate!H${rowOf.get(l.line_id)}`, ext(l), st({ numFmt: CUR }))
        .set(r, 8, l.cost_source, { ...st({ font: { b: true, sz: 8.5 } }), fill: SOURCE_FILL[l.cost_source] })
        .set(r, 9, l.takeoff_math ?? "", st({ wrap: true })).set(r, 10, l.source_note ?? "", st({ wrap: true }))
        .set(r, 11, tv("match") ?? "—", st()).set(r, 12, tv("vendor") ?? "", st({ wrap: true })).set(r, 13, tv("db_item") ?? "", st({ wrap: true }))
        .set(r, 14, tv("db_unit") ?? "", st()).set(r, 15, tv("lo"), st({ numFmt: CUR2 })).set(r, 16, tv("md"), st({ numFmt: CUR2 })).set(r, 17, tv("hi"), st({ numFmt: CUR2 }))
        .set(r, 18, tv("latest"), st({ numFmt: CUR2 })).set(r, 19, tv("last") ?? "", st()).set(r, 20, tv("n"), st({ numFmt: INT })).set(r, 21, tv("projects") ?? "", st({ wrap: true }))
        .set(r, 22, tv("db_row"), st()).set(r, 23, tv("r2") ?? "", st({ wrap: true })).set(r, 24, tv("r3") ?? "", st({ wrap: true }))
        .set(r, 25, l.note ?? "", st({ wrap: true })).set(r, 26, pkgOf(l.line_id), st());
    });
    C.freeze = { row: 5, col: 1 }; C.autoFilter = `A5:Z${5 + live.length}`;
    finish(C, 26, 5 + live.length, { titles: [5, 5], area: false });
  }

  // ======================= Quantity Takeoff =======================
  {
    const Q = sheets["Quantity Takeoff"];
    [8, 5, 14, 40, 9, 6, 60, 18, 6].forEach((w, i) => Q.width(i + 1, w));
    band(Q, 9, "QUANTITY TAKEOFF", "How each quantity was measured", "Quantities come from the drawings, with the math and the sheets they were taken from.");
    ["Line ID", "Div", "Category", "Item", "Qty", "Unit", "Takeoff method / measurement", "Plan sheet(s)", "Conf."].forEach((h, i) => Q.set(5, i + 1, h, S.hdr));
    let r = 6;
    for (const d of divs) {
      Q.set(r, 1, `DIVISION ${d} — ${divName(d).toUpperCase()}`, S.divHdr).merge(r, 1, r, 9); r++;
      live.filter((l) => divOf(l.csi) === d).forEach((l, i) => {
        const alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x), er = rowOf.get(l.line_id);
        Q.formula(r, 1, hyperlink(`#'Estimate'!A${er}`, l.line_id), l.line_id, st({ font: { b: true, color: B.ink, u: true } })).set(r, 2, divOf(l.csi), st())
          .set(r, 3, l.category ?? "", st({ wrap: true })).set(r, 4, l.description, st({ wrap: true }))
          .formula(r, 5, `Estimate!E${er}`, l.qty, st({ numFmt: QTY })).set(r, 6, l.unit ?? "", st())
          .set(r, 7, l.takeoff_math ?? "", st({ wrap: true })).set(r, 8, l.plan_ref ?? "", st({ wrap: true }))
          .set(r, 9, l.confidence, { ...st({ h: "center" }), fill: CONF_FILL[l.confidence] });
        r++;
      });
    }
    Q.freeze = { row: 5, col: 0 }; Q.autoFilter = `A5:I${r - 1}`;
    finish(Q, 9, r - 1, { titles: [5, 5], area: false });
  }

  // ======================= Benchmarks =======================
  {
    const Bm = sheets.Benchmarks, comps = F.benchmarks.slice(0, 4), mode = b.settings.benchmark_names;
    [6, 30, 15, 12, 16, 16, 16, 16].forEach((w, i) => Bm.width(i + 1, w));
    band(Bm, 8, "PROJECT BENCHMARKS", "Ultra Builders comparable projects from the cost database",
      F.benchmarkNote || "Comparable-project columns are the totals invoiced to date in the cost database for each division. They are a cross-check, not a price for this house.");
    const shortName = F.name?.split(" ")[0] || "This";
    [`Div`, "Description", `${shortName} (this estimate)`, `${shortName} $/livable SF`].forEach((h, i) => Bm.set(5, i + 1, h, S.hdr));
    comps.forEach((c, i) => {
      const label = benchmarkLabel(c, i, mode);
      const link = mode === "address" ? (c.link || brand.project_pages?.[c.project] || null) : null;
      if (link) Bm.formula(5, 5 + i, hyperlink(link, label), label, { ...S.hdr, font: { color: B.paper, b: true, u: true, sz: 9.5 } }); else Bm.set(5, 5 + i, label, S.hdr);
    });
    for (let i = comps.length; i < 4; i++) Bm.fill(5, 5 + i, 5 + i, S.hdr);
    Bm.height(5, 42);
    divs.forEach((d, i) => {
      const r = 6 + i, alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x), tot = live.filter((l) => divOf(l.csi) === d).reduce((s, l) => s + ext(l), 0);
      Bm.set(r, 1, d, st({ h: "center" })).set(r, 2, divName(d), st())
        .formula(r, 3, `SUMIFS(Estimate!$H:$H,Estimate!$N:$N,"${dkey(d)}")`, tot, st({ numFmt: CUR, font: { b: true } }))
        .formula(r, 4, `IF(Summary!$K$9=0,0,C${r}/Summary!$K$9)`, per(tot, livable), st({ numFmt: CUR2 }));
      comps.forEach((c, j) => Bm.set(r, 5 + j, c.byDiv[d] ?? null, st({ numFmt: CUR })));
      for (let j = comps.length; j < 4; j++) Bm.fill(r, 5 + j, 5 + j, st());
    });
    let r = 6 + divs.length;
    Bm.set(r, 2, "Total direct", S.sub).formula(r, 3, `SUM(C6:C${r - 1})`, direct, S.subMoney).formula(r, 4, `IF(Summary!$K$9=0,0,C${r}/Summary!$K$9)`, per(direct, livable), { ...S.sub, numFmt: CUR2 });
    comps.forEach((c, j) => Bm.formula(r, 5 + j, `SUM(${colName(5 + j)}6:${colName(5 + j)}${r - 1})`, Object.values(c.byDiv).reduce((a, v) => a + v, 0), S.subMoney));
    Bm.fill(r, 1, 1, S.sub);
    r += 2;
    if (Object.keys(F.packageChecks).length) {
      Bm.set(r, 1, "PACKAGE BENCHMARK CHECKS", S.section); r++;
      ["Pkg", "Trade package", "Benchmark check"].forEach((h, i) => Bm.set(r, i + 1, h, S.hdrL)); Bm.merge(r, 3, r, 8); r++;
      for (const [p, txt] of Object.entries(F.packageChecks).sort()) {
        Bm.set(r, 1, p, { font: { b: true } }).set(r, 2, PACKAGES[p] ?? p).set(r, 3, txt, S.note).merge(r, 3, r, 8);
        Bm.height(r, Math.min(120, 13 * Math.ceil(txt.length / 95))); r++;
      }
    }
    finish(Bm, 8, r - 1);
  }

  // ======================= REV2 Reconciliation =======================
  const rev2 = notesOf(b.notes, "rev2");
  {
    const R = sheets["REV2 Reconciliation"];
    [5, 38, 14, 14, 14, 10, 60].forEach((w, i) => R.width(i + 1, w));
    band(R, 7, `RECONCILIATION — THIS ESTIMATE vs. ${(F.priorLabel || "PRIOR ESTIMATE").toUpperCase()}`, F.priorNote || (rev2.length ? "Section by section" : "No prior estimate for this project"));
    if (!rev2.length) { R.set(5, 1, "There is no prior estimate to reconcile for this project.", S.note).merge(5, 1, 5, 7); finish(R, 7, 5); }
    else {
      ["§", `Section (${F.priorLabel || "prior"} structure)`, F.priorLabel || "Prior", "This Estimate", "Variance $", "Variance %", "What changed / why"].forEach((h, i) => R.set(5, i + 1, h, S.hdr));
      rev2.forEach((n, i) => {
        const r = 6 + i, alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x), sec = Number(n.label) || i + 1;
        const mine = live.filter((l) => l.ref_section === sec).reduce((s, l) => s + ext(l), 0), prior = D(n.low_cents);
        R.set(r, 1, sec, st({ h: "center" })).set(r, 2, n.body, st({ wrap: true })).set(r, 3, prior, st({ numFmt: CUR }))
          .formula(r, 4, `SUMIFS(Estimate!$H:$H,Estimate!$O:$O,${sec})`, mine, st({ numFmt: CUR, font: { b: true } }))
          .formula(r, 5, `D${r}-C${r}`, mine - prior, st({ numFmt: CUR })).formula(r, 6, `IF(C${r}=0,0,E${r}/C${r})`, prior ? (mine - prior) / prior : 0, st({ numFmt: PCT }))
          .set(r, 7, n.detail ?? "", st({ wrap: true, font: { sz: 9 } }));
      });
      const r = 6 + rev2.length, priorTot = rev2.reduce((s, n) => s + D(n.low_cents), 0), mineTot = live.filter((l) => l.ref_section != null).reduce((s, l) => s + ext(l), 0);
      const pl = F.priorLabel || "prior", pf = F.priorFeePct, pc = F.priorContingencyPct, pct = (x: number) => `${+x.toFixed(2)}%`;
      const var$ = (rr: number, a: number | null, m: number, st: Style) => R.formula(rr, 5, `D${rr}-C${rr}`, a == null ? m : m - a, { ...st, numFmt: CUR })
        .formula(rr, 6, `IF(C${rr}=0,0,E${rr}/C${rr})`, a ? (m - a) / a : 0, { ...st, numFmt: PCT });
      // hard cost: the sections plus this estimate's materials tax (the prior estimate's sections already carried theirs)
      const mineHard = mineTot + tax;
      R.set(r, 2, "TOTAL HARD COST", S.sub).formula(r, 3, `SUM(C6:C${r - 1})`, priorTot, S.subMoney).formula(r, 4, `SUM(D6:D${r - 1})+${sref("tax")}`, mineHard, S.subMoney).fill(r, 1, 1, S.sub);
      var$(r, priorTot, mineHard, S.sub);
      R.set(r, 7, `This estimate hard cost includes ${(taxRate * 100).toFixed(2)}% materials tax.`, { ...S.sub, font: { sz: 9 } });
      const priorFee = pf == null ? null : priorTot * pf / 100, priorCont = pc == null ? null : priorTot * pc / 100;
      R.set(r + 1, 2, "Contractor's fee", {});
      if (priorFee != null) R.formula(r + 1, 3, `C${r}*${pf! / 100}`, priorFee, { numFmt: CUR }); else R.set(r + 1, 3, null, {});
      R.formula(r + 1, 4, sref("fee"), feeAmt, { numFmt: CUR, font: { b: true } });
      var$(r + 1, priorFee, feeAmt, {});
      R.set(r + 1, 7, pf == null ? `${pl} fee rate not recorded · this estimate at ${pct(fee * 100)}.` : `${pl} at ${pct(pf)} · this estimate at ${pct(fee * 100)}.`, { font: { sz: 9 } });
      R.set(r + 2, 2, "Contingency", {});
      if (priorCont != null) R.formula(r + 2, 3, `C${r}*${pc! / 100}`, priorCont, { numFmt: CUR }); else R.set(r + 2, 3, null, {});
      R.formula(r + 2, 4, sref("cont"), contAmt, { numFmt: CUR, font: { b: true } });
      var$(r + 2, priorCont, contAmt, {});
      const priorTotal = priorTot + (priorFee ?? 0) + (priorCont ?? 0);
      R.set(r + 3, 2, "TOTAL PROJECT ESTIMATE", S.total).formula(r + 3, 3, `C${r}+C${r + 1}+C${r + 2}`, priorTotal, S.totalMoney)
        .formula(r + 3, 4, sref("total"), total, S.totalMoney).fill(r + 3, 1, 1, S.total).fill(r + 3, 7, 7, S.total);
      var$(r + 3, priorTotal, total, S.total);
      const ties = Math.abs(mineHard - hard) < 1;
      R.set(r + 5, 2, "Check: sections sum to direct cost + tax", S.note).formula(r + 5, 4, `IF(ABS(D${r}-${sref("hard")})<1,"✓ ties to Summary","Lines without a ${pl} § are not in this table")`, ties ? "✓ ties to Summary" : `Lines without a ${pl} § are not in this table`, { font: { b: true, color: B.sage } });
      R.freeze = { row: 5, col: 0 };
      finish(R, 7, r + 5, { titles: [5, 5] });
    }
  }

  // ======================= Alternates & Risk =======================
  {
    const A = sheets["Alternates & Risk"];
    [7, 50, 14, 14, 22, 16, 50].forEach((w, i) => A.width(i + 1, w));
    band(A, 7, "ALTERNATES & RISK REGISTER", "Priced deducts and owner-decision items");
    A.set(5, 1, "DEDUCT / ADD ALTERNATES (with tax, contingency and fee applied from the Summary rates)", S.section).merge(5, 1, 5, 7);
    ["Alt", "Description", "Direct cost", "Incl. markups", "Lines", "", "Notes"].forEach((h, i) => A.set(6, i + 1, h, S.hdr));
    let r = 7;
    for (const n of notesOf(b.notes, "alternate")) {
      const ex = n.extra as { lines?: [string, number][]; sign?: number };
      const parts = (Array.isArray(ex.lines) ? ex.lines : []).filter((x) => Array.isArray(x) && rowOf.has(String(x[0])));
      const sign = ex.sign === 1 ? 1 : -1;
      let directV: number, f: string | null = null;
      if (parts.length) {
        directV = sign * parts.reduce((s, [id, fr]) => { const l = live.find((x) => x.line_id === id)!; return s + ext(l) * Number(fr || 1); }, 0);
        f = `${sign < 0 ? "-" : ""}(${parts.map(([id, fr]) => `Estimate!H${rowOf.get(String(id))}${Number(fr) !== 1 ? "*" + Number(fr) : ""}`).join("+")})`;
      } else directV = D(n.low_cents);
      const alt = (r - 7) % 2 === 1, st = (x: Style = {}) => cell(r, alt, x);
      A.set(r, 1, n.label ?? "", st({ font: { b: true } })).set(r, 2, n.body, st({ wrap: true }));
      if (f) A.formula(r, 3, f, directV, st({ numFmt: CUR })); else A.set(r, 3, directV, { ...st({ numFmt: CUR }), ...S.input });
      A.formula(r, 4, `C${r}*(1+Summary!$K$6*0.85)*(1+Summary!$K$7+Summary!$K$8)`, altWithMarkups(directV * 100, t) / 100, st({ numFmt: CUR, font: { b: true } }))
        .set(r, 5, n.line_ids.join(", "), st({ wrap: true, font: { sz: 8.5 } })).fill(r, 6, 6, st()).set(r, 7, n.detail ?? "", st({ wrap: true, font: { sz: 9 } }));
      r++;
    }
    A.set(r, 2, "Markup factor uses tax on ~85% material share, then contingency + fee on hard cost, matching the Summary.", S.note).merge(r, 2, r, 7); r += 2;
    A.set(r, 1, "RISK REGISTER (not in the total unless noted)", S.section).merge(r, 1, r, 7); r++;
    ["#", "Risk / owner decision", "Low (direct)", "High (direct)", "Carried?", "Owner", "Comment"].forEach((h, i) => A.set(r, i + 1, h, S.hdr)); r++;
    const market = live.filter((l) => l.cost_source === "MARKET").reduce((s, l) => s + ext(l), 0);
    notesOf(b.notes, "risk").forEach((n, i) => {
      const ex = n.extra as { carried?: string; owner?: string; market_pm15?: boolean }, alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x);
      A.set(r, 1, n.label ?? i + 1, st({ h: "center" })).set(r, 2, n.body, st({ wrap: true }));
      if (ex.market_pm15) {
        A.formula(r, 3, `-SUMIFS(Estimate!$H:$H,Estimate!$J:$J,"MARKET")*0.15`, -market * 0.15, st({ numFmt: CUR })).formula(r, 4, `SUMIFS(Estimate!$H:$H,Estimate!$J:$J,"MARKET")*0.15`, market * 0.15, st({ numFmt: CUR }));
      } else A.set(r, 3, n.low_cents == null ? null : D(n.low_cents), st({ numFmt: CUR })).set(r, 4, n.high_cents == null ? null : D(n.high_cents), st({ numFmt: CUR }));
      A.set(r, 5, String(ex.carried ?? ""), st({ wrap: true })).set(r, 6, String(ex.owner ?? ""), st({ wrap: true })).set(r, 7, n.detail ?? "", st({ wrap: true, font: { sz: 9 } }));
      r++;
    });
    finish(A, 7, r - 1);
  }

  // ======================= Assumptions & RFIs, Exclusions =======================
  {
    const As = sheets["Assumptions & RFIs"];
    [6, 24, 12, 100, 3, 26, 12, 12].forEach((w, i) => As.width(i + 1, w));
    band(As, 4, "ASSUMPTIONS & RFIs", "PM notes, every package's assumptions, and open questions");
    ["Pkg", "Trade package", "Type", "Item"].forEach((h, i) => As.set(5, i + 1, h, S.hdrL));
    let r = 6;
    const rows = b.notes.filter((n) => n.kind === "pm_note" || n.kind === "assumption" || n.kind === "rfi")
      .sort((x, y) => (x.kind === "pm_note" ? -1 : 0) - (y.kind === "pm_note" ? -1 : 0) || String(x.pkg).localeCompare(String(y.pkg)) || x.sort - y.sort);
    rows.forEach((n, i) => {
      const alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x), type = String((n.extra as { type?: string }).type ?? NOTE_TYPE_LABEL[n.kind]);
      As.set(r, 1, n.pkg ?? "", st({ font: { b: true } })).set(r, 2, n.kind === "pm_note" ? "Senior PM review" : n.pkg ? PACKAGES[n.pkg] ?? (n.pkg === "ALL" ? "All packages" : n.pkg) : "", st())
        .set(r, 3, type, st({ font: { b: true, color: type === "RFI" || type === "GAP" ? B.saddle : B.slate } })).set(r, 4, n.body, st({ wrap: true }));
      As.height(r, Math.max(15, 13 * Math.ceil(n.body.length / 130))); r++;
    });
    // side table: assumptions and open questions per trade package (live COUNTIFS)
    const typeOf = (n: Note) => String((n.extra as { type?: string }).type ?? NOTE_TYPE_LABEL[n.kind]);
    const firstA = rows.find((n) => n.kind === "assumption"), firstR = rows.find((n) => n.kind === "rfi");
    const aLabel = firstA ? typeOf(firstA) : "ASSUMPTION", rLabel = firstR ? typeOf(firstR) : "RFI / GAP";
    ["Package", "Assumptions", "RFIs / gaps"].forEach((h, i) => As.set(5, 6 + i, h, S.hdr));
    Object.keys(PACKAGES).filter((k) => k !== "PM").forEach((k, i) => {
      const rr = 6 + i, alt = i % 2 === 1;
      As.set(rr, 6, `${k} ${PACKAGES[k]}`, cell(rr, alt))
        .formula(rr, 7, `COUNTIFS($A:$A,"${k}",$C:$C,"${aLabel}")`, rows.filter((n) => n.pkg === k && typeOf(n) === aLabel).length, cell(rr, alt, { numFmt: INT, h: "center" }))
        .formula(rr, 8, `COUNTIFS($A:$A,"${k}",$C:$C,"${rLabel}")`, rows.filter((n) => n.pkg === k && typeOf(n) === rLabel).length, cell(rr, alt, { numFmt: INT, h: "center" }));
    });
    As.freeze = { row: 5, col: 0 }; As.autoFilter = `A5:D${Math.max(6, r - 1)}`;
    finish(As, 8, Math.max(6, r - 1), { titles: [5, 5] });

    const X = sheets.Exclusions;
    [6, 24, 100].forEach((w, i) => X.width(i + 1, w));
    band(X, 3, "EXCLUSIONS", "What this estimate deliberately does not include");
    ["Pkg", "Trade package", "Excluded item"].forEach((h, i) => X.set(5, i + 1, h, S.hdrL));
    r = 6;
    const ex = [...F.generalExclusions.map((x, i) => ({ pkg: "ALL", body: x, sort: i })), ...notesOf(b.notes, "exclusion").map((n) => ({ pkg: n.pkg ?? "ALL", body: n.body, sort: n.sort + 1000 }))];
    ex.forEach((n, i) => {
      const alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x);
      X.set(r, 1, n.pkg, st({ font: { b: true } })).set(r, 2, n.pkg === "ALL" ? "General" : PACKAGES[n.pkg] ?? n.pkg, st()).set(r, 3, n.body, st({ wrap: true }));
      X.height(r, Math.max(15, 13 * Math.ceil(n.body.length / 130))); r++;
    });
    X.freeze = { row: 5, col: 0 };
    finish(X, 3, Math.max(6, r - 1), { titles: [5, 5] });
  }

  // ======================= PM Adjustments =======================
  {
    const P = sheets["PM Adjustments"];
    [9, 10, 6, 46, 14, 50, 7, 3, 3, 30, 14].forEach((w, i) => P.width(i + 1, w));
    band(P, 7, "PM ADJUSTMENTS", "Senior PM review: lines removed and added", "Removed lines stay out of every total; the reason is recorded here. PM-added lines are in the Estimate with IDs PM-001…");
    P.set(5, 1, "REMOVED LINES", S.section);
    ["Line ID", "Action", "Div", "Item as originally priced", "Original $", "Reason", "Pkg"].forEach((h, i) => P.set(6, i + 1, h, S.hdr));
    let r = 7;
    removed.forEach((l, i) => {
      const alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x);
      P.set(r, 1, l.line_id, st({ font: { b: true } })).set(r, 2, "REMOVED", st({ font: { b: true, color: B.saddle } })).set(r, 3, divOf(l.csi), st())
        .set(r, 4, l.description, st({ wrap: true })).set(r, 5, ext(l), st({ numFmt: CUR })).set(r, 6, l.removed_reason ?? "", st({ wrap: true, font: { sz: 9 } })).set(r, 7, pkgOf(l.line_id), st());
      r++;
    });
    const remTotal = removed.reduce((s, l) => s + ext(l), 0), remRow = r;
    if (removed.length) { P.set(r, 4, "Total removed", S.sub).formula(r, 5, `SUM(E7:E${r - 1})`, remTotal, S.subMoney); r++; }
    r++;
    const added = live.filter((l) => pkgOf(l.line_id) === "PM");
    P.set(r, 1, "PM-ADDED LINES", S.section); r++;
    ["Line ID", "Div", "Item", "", "Extended", "Cost Source / basis", ""].forEach((h, i) => P.set(r, i + 1, h, S.hdr)); r++;
    const a0 = r;
    added.forEach((l, i) => {
      const alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x);
      P.formula(r, 1, hyperlink(`#'Estimate'!A${rowOf.get(l.line_id)}`, l.line_id), l.line_id, st({ font: { color: B.ink, u: true, b: true } }))
        .set(r, 2, divOf(l.csi), st()).set(r, 3, l.description, st({ wrap: true })).merge(r, 3, r, 4)
        .formula(r, 5, `Estimate!H${rowOf.get(l.line_id)}`, ext(l), st({ numFmt: CUR }))
        .set(r, 6, `${l.cost_source} · ${l.basis}${l.source_note ? " — " + l.source_note : ""}`, { ...st({ wrap: true, font: { sz: 9 } }), fill: SOURCE_FILL[l.cost_source] }).fill(r, 7, 7, st());
      r++;
    });
    const addTotal = added.reduce((s, l) => s + ext(l), 0), addRow = r;
    if (added.length) { P.set(r, 3, "Total added", S.sub).formula(r, 5, `SUM(E${a0}:E${r - 1})`, addTotal, S.subMoney); r++; }
    // side box: the review's impact on the total
    P.set(5, 10, "PM review impact", S.section);
    P.set(6, 10, "Removed (duplicates / superseded)", { font: { b: true } });
    if (removed.length) P.formula(6, 11, `E${remRow}`, remTotal, { numFmt: CUR, font: { b: true, color: B.saddle } }); else P.set(6, 11, 0, { numFmt: CUR });
    P.set(7, 10, "Added / repriced by PM", { font: { b: true } });
    if (added.length) P.formula(7, 11, `E${addRow}`, addTotal, { numFmt: CUR, font: { b: true, color: B.sage } }); else P.set(7, 11, 0, { numFmt: CUR });
    finish(P, 11, r - 1);
  }

  // ======================= Plan Index =======================
  {
    const Pi = sheets["Plan Index"];
    [9, 12, 48, 30, 3, 26, 9].forEach((w, i) => Pi.width(i + 1, w));
    const sheetsN = notesOf(b.notes, "plan_sheet");
    band(Pi, 4, "PLAN INDEX", `${F.planSet || t.plan_set_label || "Plan set"}${sheetsN.length ? ` · ${sheetsN.length} entries` : ""}`, F.planIndexNote ?? undefined);
    ["PDF Page", "Sheet", "Title", "Scope"].forEach((h, i) => Pi.set(5, i + 1, h, S.hdrL));
    sheetsN.forEach((n, i) => {
      const r = 6 + i, alt = i % 2 === 1, st = (x: Style = {}) => cell(r, alt, x), ex = n.extra as { sheet?: string; scope?: string };
      const scope = String(ex.scope ?? n.detail ?? "");
      Pi.set(r, 1, n.label ?? "", st({ h: "center" })).set(r, 2, String(ex.sheet ?? ""), st({ font: { b: true } })).set(r, 3, n.body, st({ wrap: true }))
        .set(r, 4, scope, st({ wrap: true, font: { b: /EXCL/i.test(scope), color: /EXCL/i.test(scope) ? B.saddle : undefined } }));
    });
    // side table: sheets per scope (live COUNTIF)
    const scopeOf = (n: Note) => String((n.extra as { scope?: string }).scope ?? n.detail ?? "");
    const scopes = [...new Set(sheetsN.map(scopeOf).filter(Boolean))];
    if (scopes.length) {
      ["Scope", "Sheets"].forEach((h, i) => Pi.set(5, 6 + i, h, S.hdr));
      scopes.forEach((sc, i) => Pi.set(6 + i, 6, sc, cell(6 + i, i % 2 === 1, { font: { b: /EXCL/i.test(sc) } }))
        .formula(6 + i, 7, `COUNTIF($D:$D,"${sc.replace(/"/g, '""')}")`, sheetsN.filter((n) => scopeOf(n) === sc).length, cell(6 + i, i % 2 === 1, { numFmt: INT, h: "center" })));
    }
    Pi.freeze = { row: 5, col: 0 };
    finish(Pi, 7, 5 + Math.max(1, sheetsN.length), { titles: [5, 5], landscape: false });
  }

  // ======================= Chart Data =======================
  const chart = new Map<string, [number, number]>();
  {
    const Cd = sheets["Chart Data"];
    [34, 16, 12].forEach((w, i) => Cd.width(i + 1, w));
    band(Cd, 3, "CHART DATA", "Feeds the Dashboard and Summary figures — do not edit", "Every value is a live formula into the Summary and Estimate tabs. Never printed for the client.", company.toUpperCase());
    let r = 6;
    const table = (key: string, title: string, rows: [string, string, number][]) => {
      Cd.set(r, 1, title, S.hdrL).set(r, 2, "Value", S.hdr); r++;
      const r0 = r;
      for (const [label, f, v] of rows) { Cd.set(r, 1, label).formula(r, 2, f, v, { numFmt: CUR }); r++; }
      chart.set(key, [r0, r - 1]); r++;
    };
    table("money", "Where the money goes", [["Direct construction", sref("direct"), direct], ["Materials tax", sref("tax"), tax], ["Contingency", sref("cont"), contAmt], ["Contractor's fee", sref("fee"), feeAmt]]);
    table("div", "Direct cost by division", divs.map((d) => [`${d} ${divName(d)}`, `Summary!D${sumRow.get(d)}`, live.filter((l) => divOf(l.csi) === d).reduce((s, l) => s + ext(l), 0)]));
    table("src", "Where the prices come from", SOURCES.map((s) => [s, `Summary!D${sumRow.get("src:" + s)}`, live.filter((l) => l.cost_source === s).reduce((a, l) => a + ext(l), 0)]));
    table("conf", "Confidence", CONFIDENCES.map((c) => [c.toUpperCase(), `Summary!D${sumRow.get("conf:" + c)}`, live.filter((l) => l.confidence === c).reduce((a, l) => a + ext(l), 0)]));
    const pkgs = [...new Set(live.map((l) => pkgOf(l.line_id)))].sort((a, x) => (a === "PM" ? 1 : x === "PM" ? -1 : a.localeCompare(x)));
    table("pkg", "Cost by package", pkgs.map((p) => [`${p} ${PACKAGES[p] ?? ""}`.trim(), `SUMIFS(Estimate!$H:$H,Estimate!$A:$A,"${p}-*")`, live.filter((l) => pkgOf(l.line_id) === p).reduce((a, l) => a + ext(l), 0)]));
    const top = [...live].sort((x, y) => ext(y) - ext(x)).slice(0, 15);
    table("top", "Top 15 line items", top.map((l) => [`${l.line_id} ${l.description}`.slice(0, 90), `Estimate!H${rowOf.get(l.line_id)}`, ext(l)]));
    table("psf", "$ / livable SF by division", divs.map((d) => [`${d} ${divName(d)}`, `Summary!F${sumRow.get(d)}`, per(live.filter((l) => divOf(l.csi) === d).reduce((s, l) => s + ext(l), 0), livable)]));
    finish(Cd, 3, r, { area: false });
  }

  // ======================= Dashboard =======================
  {
    const Db = sheets.Dashboard;
    Db.width(1, 2.5); for (let c = 2; c <= 13; c++) Db.width(c, 9.6); Db.width(14, 2.5);
    band(Db, 14, "PROJECT DASHBOARD", `${projectName} · the estimate at a glance`);
    Db.set(4, 2, "Every figure is live: it reads the Summary, Estimate and Chart Data tabs, so it updates when the rates on the Summary change.", S.desc).merge(4, 2, 4, 13);
    for (let rr = 5; rr <= 9; rr++) Db.fill(rr, 1, 14, { fill: B.bone });
    const kpi = (c: number, label: string, f: string, v: number, fmt: string, sub: string) => {
      Db.fill(6, c, c + 2, { fill: B.orange }).height(6, 4);
      Db.set(7, c, label, { fill: B.paper, font: { b: true, sz: 8.5, color: B.taupe } }).merge(7, c, 7, c + 2);
      Db.formula(8, c, f, v, { fill: B.paper, numFmt: fmt, font: { name: "Georgia", sz: 16, b: true, color: B.saddle } }).merge(8, c, 8, c + 2);
      Db.set(9, c, sub, { fill: B.paper, font: { sz: 8, color: B.pewter } }).merge(9, c, 9, c + 2);
    };
    kpi(2, "TOTAL PROJECT ESTIMATE", sref("total"), total, CUR, `Hard cost + ${Math.round(cont * 1000) / 10}% contingency + ${Math.round(fee * 1000) / 10}% fee`);
    kpi(5, "COST PER LIVABLE SF", sref("perLivable"), per(total, livable), CUR, livable ? `${livable.toLocaleString("en-US")} SF livable` : "Livable SF needed");
    kpi(8, "TOTAL HARD COST", sref("hard"), hard, CUR, "Direct + materials tax");
    kpi(11, "CONTINGENCY + FEE", `${sref("cont")}+${sref("fee")}`, contAmt + feeAmt, CUR, "Both on hard cost");
    Db.height(8, 30);
    let r = 11;
    const block = (key: string, title: string, fmt = CUR) => {
      const [a, z] = chart.get(key)!;
      Db.set(r, 2, title, S.section).merge(r, 2, r, 13); r++;
      const r0 = r;
      for (let i = a; i <= z; i++) {
        const label = String(sheets["Chart Data"].get(i, 1)?.v ?? ""), v = Number(sheets["Chart Data"].get(i, 2)?.v ?? 0);
        Db.set(r, 2, label, { font: { sz: 9 } }).merge(r, 2, r, 7).formula(r, 8, `'Chart Data'!B${i}`, v, { numFmt: fmt, font: { sz: 9, b: true } }).merge(r, 8, r, 9)
          .formula(r, 10, `'Chart Data'!B${i}`, v, { numFmt: fmt, font: { sz: 8, color: B.paper } }).merge(r, 10, r, 13);
        r++;
      }
      Db.dataBars.push({ sqref: `J${r0}:J${r - 1}`, color: key === "money" ? B.orange : B.walnut });
      r++;
    };
    block("money", "Where the money goes"); block("div", "Direct cost by division"); block("top", "Top 15 line items");
    block("src", "Where the prices come from"); block("pkg", "Cost by package"); block("conf", "Confidence"); block("psf", "$ / livable SF by division", CUR2);
    finish(Db, 14, r, { landscape: false, margin: 0.3 });
  }

  // ======================= Cover =======================
  {
    const Cv = sheets.Cover;
    Cv.width(1, 2.5); for (let c = 2; c <= 13; c++) Cv.width(c, 9.6); Cv.width(14, 2.5);
    for (let rr = 1; rr <= 90; rr++) Cv.fill(rr, 1, 14, { fill: rr <= 8 ? B.paper : B.bone });
    Cv.set(2, 2, company.toUpperCase(), { fill: B.paper, font: { name: "Georgia", b: true, sz: 14, color: B.orange } }).merge(2, 2, 2, 4);
    Cv.set(2, 5, "PRELIMINARY BID ESTIMATE", { fill: B.paper, font: { b: true, sz: 9, color: B.orange } }).merge(2, 5, 2, 13);
    Cv.set(3, 5, "Construction Estimate", { fill: B.paper, font: { name: "Georgia", sz: 26, color: B.walnut } }).merge(3, 5, 4, 13); Cv.height(3, 24); Cv.height(4, 18);
    const issued = F.issued || (opts.today ?? new Date().toISOString().slice(0, 10));
    Cv.set(5, 5, [F.planSet || t.plan_set_label, `Issued ${issued}`].filter(Boolean).join("  ·  "), { fill: B.paper, font: { sz: 10, color: B.slate } }).merge(5, 5, 5, 13);
    const contactLine = [web, brand.office].filter(Boolean).join("  ·  ");
    if (contactLine) { if (brand.website) Cv.formula(6, 5, hyperlink(brand.website, contactLine), contactLine, { fill: B.paper, font: { sz: 9, color: B.ink, u: true } }); else Cv.set(6, 5, contactLine, { fill: B.paper, font: { sz: 9, color: B.ink } }); Cv.merge(6, 5, 6, 13); }
    Cv.fill(8, 1, 14, { fill: B.orange }); Cv.height(8, 4);
    // project band
    for (let rr = 10; rr <= 13; rr++) Cv.fill(rr, 2, 13, { fill: B.walnut });
    Cv.set(10, 3, projectName.toUpperCase(), { fill: B.walnut, font: { name: "Georgia", sz: 22, color: B.paper } }).merge(10, 3, 11, 12); Cv.height(10, 22); Cv.height(11, 14);
    Cv.set(12, 3, F.address || b.project.address || "", { fill: B.walnut, font: { color: B.wheat, sz: 10 } }).merge(12, 3, 12, 12);
    Cv.set(13, 3, F.tagline || "", { fill: B.walnut, font: { color: B.tan, sz: 9.5, i: true }, wrap: true }).merge(13, 3, 13, 12); Cv.height(13, 30);
    // KPI cards
    const card = (c: number, label: string, f: string, v: number, sub: string) => {
      Cv.fill(15, c, c + 3, { fill: B.orange }); Cv.height(15, 4);
      Cv.set(16, c, label, { fill: B.paper, font: { b: true, sz: 8.5, color: B.taupe } }).merge(16, c, 16, c + 3);
      Cv.formula(17, c, f, v, { fill: B.paper, numFmt: CUR, font: { name: "Georgia", sz: 18, b: true, color: B.saddle } }).merge(17, c, 17, c + 3);
      Cv.set(18, c, sub, { fill: B.paper, font: { sz: 8, color: B.pewter } }).merge(18, c, 18, c + 3);
    };
    card(2, "TOTAL PROJECT ESTIMATE", sref("total"), total, `Hard cost + ${Math.round(cont * 1000) / 10}% contingency + ${Math.round(fee * 1000) / 10}% fee`);
    card(6, "COST PER LIVABLE SF", sref("perLivable"), per(total, livable), F.livableDetail?.split("(")[0].trim() || (livable ? `${livable.toLocaleString("en-US")} SF livable` : "Livable SF needed"));
    card(10, "COST PER GROSS SF", sref("perGross"), per(total, gross), F.grossCardSub || (gross ? `${gross.toLocaleString("en-US")} SF gross` : "Gross SF needed"));
    Cv.height(17, 30);
    // The Project | How the Total Builds Up
    let r = 20;
    Cv.set(r, 2, "The Project", S.section).merge(r, 2, r, 6).set(r, 9, "How the Total Builds Up", S.section).merge(r, 9, r, 13); r++;
    const facts: [string, string | null][] = [["Owner", F.owner], ["Architect", F.architect], ["Plan set", F.planSet || t.plan_set_label], ["Livable area", F.livableDetail || (livable ? `${livable.toLocaleString("en-US")} SF` : null)],
      ["Gross in scope", F.grossDetail || (gross ? `${gross.toLocaleString("en-US")} SF` : null)], ["Pricing basis", t.pricing_basis], ["Excluded", F.excluded]];
    const build: [string, string, number][] = [["Direct construction", "direct", direct], [`Materials tax ${(taxRate * 100).toFixed(2).replace(/0$/, "")}%`, "tax", tax], ["Total hard cost", "hard", hard],
      [`Contingency ${Math.round(cont * 1000) / 10}%`, "cont", contAmt], [`Contractor's fee ${Math.round(fee * 1000) / 10}%`, "fee", feeAmt], ["TOTAL ESTIMATE", "total", total]];
    const b0 = r;
    for (let i = 0; i < Math.max(facts.length, build.length); i++) {
      const rr = r + i;
      if (facts[i]) Cv.set(rr, 2, facts[i][0], { fill: B.bone, font: { b: true, sz: 9, color: B.taupe } }).merge(rr, 2, rr, 3).set(rr, 4, facts[i][1] ?? "—", { fill: B.bone, font: { sz: 9.5 }, wrap: true }).merge(rr, 4, rr, 7);
      if (build[i]) {
        const [label, key, v] = build[i], big = key === "total";
        Cv.set(rr, 9, label, { fill: B.bone, font: { b: big, sz: 9.5 } }).merge(rr, 9, rr, 10)
          .formula(rr, 11, `IF(${sref("total")}=0,0,${sref(key)}/${sref("total")})`, total ? v / total : 0, { fill: B.bone, numFmt: PCT, font: { sz: 8, color: B.taupe } })
          .formula(rr, 12, sref(key), v, { fill: B.bone, numFmt: CUR, font: { b: true, color: big ? B.saddle : B.espresso, name: big ? "Georgia" : undefined } }).merge(rr, 12, rr, 13);
      }
      Cv.height(rr, 16);
    }
    Cv.dataBars.push({ sqref: `K${b0}:K${b0 + build.length - 1}`, color: B.orange });
    r += Math.max(facts.length, build.length) + 1;
    // Inside This Workbook
    Cv.set(r, 2, "Inside This Workbook", S.section).merge(r, 2, r, 13); r++;
    Cv.set(r, 2, "Click any tab name to jump to it.", { fill: B.bone, font: { sz: 8.5, i: true, color: B.taupe } }).merge(r, 2, r, 13); r++;
    const desc: Record<string, string> = {
      Dashboard: "The whole estimate at a glance", Summary: "Division roll-up, markups, $/SF", Estimate: "Every priced line, color-coded by cost source",
      "Cost Trace": "Takeoff math + the database record behind each line", "Quantity Takeoff": "How each quantity was measured, with sheet refs",
      Benchmarks: "This home vs. Ultra Builders comparable homes", "REV2 Reconciliation": "Section-by-section vs. the earlier estimate",
      "Alternates & Risk": "Deduct alternates and priced risk ranges", "Assumptions & RFIs": "Assumptions, open questions, design gaps",
      Exclusions: "What is deliberately not included", "PM Adjustments": "Senior PM review: lines removed and added", "Plan Index": "Plan sheets and their scope",
      "DB Rates": `Cost database: ${b.rates.length.toLocaleString("en-US")} unit rates (used rows marked)`, "DB Invoice Items": `Cost database: ${b.observations.length.toLocaleString("en-US")} invoice & quote lines`,
      "DB Labor": `Cost database: ${b.settings.labor_rates.length} labor rates`, "DB Vendors": "Cost database: vendors", "DB Taxes": `Cost database: ${b.settings.tax_rates.length} observed tax rates`,
      "DB Sources": `Cost database: ${b.settings.sources.length} source documents`,
    };
    const tiles = TABS.filter((n) => n !== "Cover" && n !== "Chart Data" && (opts.withDb || !n.startsWith("DB ")));
    for (let i = 0; i < tiles.length; i += 2) {
      for (let j = 0; j < 2 && i + j < tiles.length; j++) {
        const n = tiles[i + j], c = 2 + j * 6, edge = n.startsWith("DB ") ? B.walnut : B.orange;
        Cv.formula(r, c, hyperlink(`#'${n}'!A1`, n), n, { fill: B.paper, font: { b: true, color: B.ink, u: true, sz: 9.5 }, border: "all", borderColor: edge }).merge(r, c, r, c + 1)
          .set(r, c + 2, desc[n] ?? "", { fill: B.paper, font: { sz: 8.5, color: B.taupe }, wrap: true }).merge(r, c + 2, r, c + 5);
      }
      Cv.height(r, 22); r++;
    }
    Cv.set(r, 2, "■", { fill: B.bone, font: { color: B.orange } }).set(r, 3, "Estimate & analysis tabs", { fill: B.bone, font: { sz: 8.5 } }).merge(r, 3, r, 5)
      .set(r, 6, "■", { fill: B.bone, font: { color: B.walnut } }).set(r, 7, "Ultra Builders cost database tabs", { fill: B.bone, font: { sz: 8.5 } }).merge(r, 7, r, 10); r += 2;
    // Reading the Colors
    Cv.set(r, 2, "Reading the Colors", S.section).merge(r, 2, r, 13); r++;
    Cv.set(r, 2, "Every estimate line is shaded by where its price came from:", { fill: B.bone, font: { sz: 9 } }).merge(r, 2, r, 13); r++;
    for (const s of SOURCES) { Cv.set(r, 2, s, { fill: SOURCE_FILL[s], font: { b: true, sz: 9 }, border: "all" }).merge(r, 2, r, 3).set(r, 4, SOURCE_MEANING[s], { fill: B.bone, font: { sz: 9 }, wrap: true }).merge(r, 4, r, 13); Cv.height(r, 18); r++; }
    r++;
    const confs: [Confidence, string][] = [["high", "HIGH confidence — measured & matched"], ["med", "MEDIUM — scaled / escalated"], ["low", "LOW — allowance, design incomplete"]];
    confs.forEach(([c, label], i) => Cv.set(r, 2 + i * 4, label, { fill: CONF_FILL[c], font: { b: true, sz: 8.5 }, border: "all", h: "center", wrap: true }).merge(r, 2 + i * 4, r, 4 + i * 4));
    Cv.height(r, 24); r += 2;
    Cv.set(r, 2, `${Math.round(cont * 1000) / 10}%`, { ...S.input, h: "center" }).set(r, 4, "Blue text on a yellow cell = an input you can change (rates on the Summary tab). Everything else is formula-driven.", { fill: B.bone, font: { sz: 9 }, wrap: true }).merge(r, 4, r, 13); Cv.height(r, 24); r += 2;
    // Contact
    Cv.set(r, 2, `Contact ${company.replace(/,? LLC$/i, "")}`, S.section).merge(r, 2, r, 13); r++;
    Cv.set(r, 2, "Tap a name to call, or a link to email, map or visit the website.", { fill: B.bone, font: { sz: 8.5, i: true, color: B.taupe } }).merge(r, 2, r, 13); r++;
    const team = brand.team ?? [];
    for (let i = 0; i < team.length; i += 2) {
      for (let j = 0; j < 2 && i + j < team.length; j++) {
        const m = team[i + j], c = 2 + j * 6;
        if (m.phone) { Cv.formula(r, c, hyperlink(telHref(m.phone), m.name), m.name, { fill: B.bone, font: { b: true, color: B.ink, u: true } }).merge(r, c, r, c + 2); Cv.formula(r, c + 3, hyperlink(telHref(m.phone), `☎  ${m.phone}`), `☎  ${m.phone}`, { fill: B.bone, font: { color: B.ink, u: true } }).merge(r, c + 3, r, c + 5); }
        else Cv.set(r, c, m.name, { fill: B.bone, font: { b: true } }).merge(r, c, r, c + 2);
      }
      r++;
    }
    const pairs: [string, string | undefined, string | undefined][] = [
      ["Office", brand.phone, brand.phone ? telHref(brand.phone) : undefined], ["Email", brand.email, brand.email ? `mailto:${brand.email}?subject=${encodeURIComponent(projectName + " Estimate")}` : undefined],
      ["Office address", brand.office, brand.map], ["Mail checks to", brand.mail_to, undefined], ["Website", web || undefined, brand.website],
      ["Request a consultation", web ? `${web}/contact` : undefined, brand.website ? `${brand.website.replace(/\/$/, "")}/contact#inquire` : undefined],
      ["Our projects", web ? `${web}/projects` : undefined, brand.website ? `${brand.website.replace(/\/$/, "")}/projects` : undefined],
      ["Services", web ? `${web}/services` : undefined, brand.website ? `${brand.website.replace(/\/$/, "")}/services` : undefined],
    ].filter((p) => p[1]) as [string, string, string | undefined][];
    for (let i = 0; i < pairs.length; i += 2) {
      for (let j = 0; j < 2 && i + j < pairs.length; j++) {
        const [k, v0, href] = pairs[i + j], v = v0 ?? "", c = 2 + j * 6;
        Cv.set(r, c, k, { fill: B.bone, font: { b: true, sz: 9, color: B.taupe } }).merge(r, c, r, c + 1);
        if (href) Cv.formula(r, c + 2, hyperlink(href, v), v, { fill: B.bone, font: { sz: 9, color: B.ink, u: true }, wrap: true }).merge(r, c + 2, r, c + 5);
        else Cv.set(r, c + 2, v, { fill: B.bone, font: { sz: 9 }, wrap: true }).merge(r, c + 2, r, c + 5);
      }
      Cv.height(r, 26); r++;
    }
    r += 2;
    const bandText = brand.footer_band || company.toUpperCase();
    for (let rr = r; rr <= r + 1; rr++) Cv.fill(rr, 1, 14, { fill: B.espresso });
    if (brand.website) Cv.formula(r, 2, hyperlink(brand.website, bandText), bandText, S.footer); else Cv.set(r, 2, bandText, S.footer);
    Cv.merge(r, 2, r, 13); r++;
    Cv.set(r, 2, footerText(brand).join(" | "), { ...S.footer, font: { color: B.tan, sz: 7 } }).merge(r, 2, r, 13); Cv.height(r, 30);
    finish(Cv, 14, r, { landscape: false, margin: 0.25 });
  }

  // ======================= DB tabs =======================
  if (opts.withDb) dbTabs(sheets, b, live, band, finish);
  else for (const n of TABS.filter((x) => x.startsWith("DB "))) { const s = sheets[n]; band(s, 6, n.toUpperCase(), "Left out of this copy"); s.set(5, 1, "The cost database tabs were left out of this copy of the workbook.", S.note).merge(5, 1, 5, 6); }

  const bytes = await book.build({ title: `${projectName} — Estimate`, creator: company });
  const fileBase = `${projectName.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "")}_Estimate_${company.replace(/[^A-Za-z0-9]+/g, "")}`;
  return { bytes, fileName: `${fileBase}.xlsx`, fileBase, totals: { direct, tax, hard, contingency: contAmt, fee: feeAmt, total } };
}

type Band = (s: Sheet, last: number, title: string, subtitle: string, desc?: string, firm?: string) => void;
type Finish = (s: Sheet, lastCol: number, lastRow: number, o?: { landscape?: boolean; margin?: number; titles?: [number, number]; area?: boolean }) => void;
const DOC_TYPE: Record<string, string> = { legacy: "Legacy (REV 2)", quote: "Quote / Bid / SOV", invoice: "Invoice", credit: "Credit", budget: "UB Budget Estimate", manual: "Typed in by office", pay_app: "Pay app", labor_sheet: "Labor sheet" };

function dbTabs(sheets: Record<string, Sheet>, b: Bundle, live: Line[], band: Band, finish: Finish) {
  const used = new Map<string, string[]>();   // rate item id → line ids that used it
  const obsItem = new Map(b.observations.map((o) => [o.id, o.item_id]));
  const byName = new Map(b.rates.map((r) => [r.name.toLowerCase(), r.item_id]));
  for (const l of live) {
    const ids = new Set<string>();
    for (const o of (l as Line & { observation_ids?: string[] }).observation_ids ?? []) { const it = obsItem.get(o); if (it) ids.add(it); }
    const dbItem = (l.trace as { db_item?: unknown }).db_item;
    if (typeof dbItem === "string") { const it = byName.get(dbItem.toLowerCase()); if (it) ids.add(it); }
    for (const it of ids) used.set(it, [...(used.get(it) ?? []), l.line_id]);
  }
  const USED = "FCE3D4";
  const hdrDb: Style = { fill: BRAND.espresso, font: { color: BRAND.paper, b: true, sz: 9 }, h: "center", v: "center", wrap: true, border: "all", borderColor: BRAND.slate };
  const row = (alt: boolean, hit: boolean, x: Style = {}): Style => ({ fill: hit ? USED : alt ? BRAND.bone2 : BRAND.paper, border: "bottom", borderColor: "E7DFD0", ...x, font: { sz: 9, ...(x.font ?? {}) } });

  // DB Rates
  const R = sheets["DB Rates"];
  [7, 5, 22, 18, 44, 7, 10, 10, 10, 10, 11, 7, 30, 40, 16, 24, 2, 2, 26, 8, 9].forEach((w, i) => R.width(i + 1, w));
  band(R, 16, "UNIT RATES (aggregated)", `${b.rates.length.toLocaleString("en-US")} rates · accepted prices only`, `Orange rows = used in this estimate (${used.size} rates). Median is the number to estimate from.`, `${(b.settings.brand.company || b.company).toUpperCase()} | COST DATABASE`);
  ["Rate #", "Div", "Division", "Category", "Item (normalized)", "Unit", "Low", "Median", "High", "Latest", "Last Date", "# Inv.", "Vendor(s)", "Project(s)", "Quality Flag", "USED IN THIS ESTIMATE (line IDs)"].forEach((h, i) => R.set(5, i + 1, h, hdrDb));
  b.rates.forEach((x, i) => {
    const r = 6 + i, hit = used.has(x.item_id), st = (s: Style = {}) => row(i % 2 === 1, hit, s);
    const flag = x.quote_only ? "Quote only" : x.n === 1 ? "Single observation" : Number(x.lo) > 0 && Number(x.hi) / Number(x.lo) > 3 ? "Wide spread" : "";
    R.set(r, 1, i + 1, st()).set(r, 2, x.div ?? "", st()).set(r, 3, x.div ? divName(x.div) : "", st()).set(r, 4, x.category ?? "", st()).set(r, 5, x.name, st())
      .set(r, 6, x.unit, st()).set(r, 7, Number(x.lo), st({ numFmt: CUR2 })).set(r, 8, Number(x.median), st({ numFmt: CUR2, font: { b: true } })).set(r, 9, Number(x.hi), st({ numFmt: CUR2 }))
      .set(r, 10, Number(x.latest), st({ numFmt: CUR2 })).set(r, 11, x.last_on === "2000-01-01" ? "undated" : x.last_on, st()).set(r, 12, x.n, st())
      .set(r, 13, (x.vendor_names ?? []).join("; "), st()).set(r, 14, (x.projects ?? []).join("; "), st()).set(r, 15, flag, st()).set(r, 16, (used.get(x.item_id) ?? []).join(", "), st({ font: { b: hit } }));
  });
  ["Div", "Rates", "Used here"].forEach((h, i) => R.set(5, 19 + i, h, hdrDb));
  Object.keys(DIVISIONS).forEach((d, i) => {
    R.set(6 + i, 19, `${d} ${divName(d)}`, { font: { sz: 9 } }).formula(6 + i, 20, `COUNTIF($B:$B,"${d}")`, b.rates.filter((x) => x.div === d).length, { font: { sz: 9 } })
      .formula(6 + i, 21, `COUNTIFS($B:$B,"${d}",$P:$P,"?*")`, b.rates.filter((x) => x.div === d && used.has(x.item_id)).length, { font: { sz: 9 } });
  });
  R.freeze = { row: 5, col: 0 }; R.autoFilter = `A5:P${5 + Math.max(1, b.rates.length)}`; finish(R, 16, 5 + b.rates.length, { area: false, titles: [5, 5] });

  // DB Invoice Items
  const I = sheets["DB Invoice Items"];
  const rateOf = new Map(b.rates.map((x) => [x.item_id, x]));
  [7, 14, 26, 24, 10, 28, 5, 18, 44, 8, 8, 10, 11, 7, 30, 12].forEach((w, i) => I.width(i + 1, w));
  const projects = new Set(b.observations.map((o) => o.project_label).filter(Boolean)), vendors = new Set(b.observations.map((o) => o.vendor).filter(Boolean));
  band(I, 16, "INVOICE & QUOTE LINE ITEMS (raw)", `${b.observations.length.toLocaleString("en-US")} lines · ${projects.size} projects · ${vendors.size} vendors`,
    "Orange rows = lines behind a rate used in this estimate. A pricing reference, not a spend ledger: quotes and bids sit next to the invoices billed against them.", `${(b.settings.brand.company || b.company).toUpperCase()} | COST DATABASE`);
  ["Row #", "Type", "Source document", "Project", "Date", "Vendor", "Div", "Category", "Item", "Qty", "Unit", "Unit $", "Extended $", "Tax", "Note", "Basis of a rate used here"].forEach((h, i) => I.set(5, i + 1, h, hdrDb));
  b.observations.forEach((o, i) => {
    const r = 6 + i, rt = o.item_id ? rateOf.get(o.item_id) : undefined, hit = !!(o.item_id && used.has(o.item_id)), st = (s: Style = {}) => row(i % 2 === 1, hit, s);
    I.set(r, 1, i + 1, st()).set(r, 2, DOC_TYPE[o.source_kind] ?? o.source_kind, st()).set(r, 3, o.source_ref, st()).set(r, 4, o.project_label ?? "", st())
      .set(r, 5, o.observed_on === "2000-01-01" ? "" : o.observed_on, st()).set(r, 6, o.vendor ?? "", st()).set(r, 7, rt?.div ?? "", st()).set(r, 8, rt?.category ?? "", st())
      .set(r, 9, o.description, st()).set(r, 10, o.qty == null ? null : Number(o.qty), st({ numFmt: QTY })).set(r, 11, o.unit_raw || o.unit || "", st())
      .set(r, 12, o.unit_cost == null ? null : Number(o.unit_cost), st({ numFmt: CUR2 })).set(r, 13, o.line_total == null ? null : Number(o.line_total), st({ numFmt: CUR2 }))
      .set(r, 14, o.tax_rate == null ? null : Number(o.tax_rate), st({ numFmt: "0.00%" })).set(r, 15, o.match_note ?? "", st()).set(r, 16, hit ? (used.get(o.item_id!) ?? []).slice(0, 4).join(", ") : "", st());
  });
  I.freeze = { row: 5, col: 0 }; I.autoFilter = `A5:P${5 + Math.max(1, b.observations.length)}`; finish(I, 16, 5 + b.observations.length, { area: false, titles: [5, 5] });

  // DB Labor (artifact shape: d, r, c, v, n, h, lo, md, hi, p[], eq) and the owner's own rates (role / rate)
  const L = sheets["DB Labor"];
  [30, 5, 20, 26, 7, 8, 10, 11, 10, 40, 10].forEach((w, i) => L.width(i + 1, w));
  band(L, 11, "LABOR RATES", `${b.settings.labor_rates.length} rates`, "Hourly rates as billed on sub invoices, timesheets and labor support sheets, plus the company's own crew rates. By role only, never a worker's name.", `${(b.settings.brand.company || b.company).toUpperCase()} | COST DATABASE`);
  ["Vendor", "Div", "Category", "Role", "# Inv.", "Hours", "Low $/hr", "Median $/hr", "High $/hr", "Project(s)", "Includes equipment"].forEach((h, i) => L.set(4 + 1, i + 1, h, hdrDb));
  b.settings.labor_rates.forEach((x, i) => {
    const r = 6 + i, st = (s: Style = {}) => row(i % 2 === 1, false, s), o = x as Record<string, unknown>;
    const n = (k: string) => (typeof o[k] === "number" ? (o[k] as number) : null), s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
    L.set(r, 1, s("v") || s("vendor"), st()).set(r, 2, s("d") || s("div"), st()).set(r, 3, s("c") || s("category"), st()).set(r, 4, s("r") || s("role"), st())
      .set(r, 5, n("n"), st()).set(r, 6, n("h"), st({ numFmt: QTY })).set(r, 7, n("lo"), st({ numFmt: CUR2 })).set(r, 8, n("md"), st({ numFmt: CUR2, font: { b: true } })).set(r, 9, n("hi"), st({ numFmt: CUR2 }))
      .set(r, 10, Array.isArray(o.p) ? (o.p as unknown[]).filter((z) => typeof z === "string").join("; ") : s("note"), st()).set(r, 11, o.eq === true ? "Yes" : "", st());
  });
  L.freeze = { row: 5, col: 0 }; finish(L, 11, 5 + b.settings.labor_rates.length, { area: false, titles: [5, 5] });

  // DB Vendors: from the accepted price lines
  const V = sheets["DB Vendors"];
  [34, 9, 9, 14, 11, 11, 44, 60].forEach((w, i) => V.width(i + 1, w));
  const vmap = new Map<string, { divs: Map<string, number>; n: number; amt: number; f: string; l: string; cats: Set<string>; projects: Set<string> }>();
  const billed = new Set(["invoice", "pay_app", "labor_sheet", "credit"]);
  for (const o of b.observations) {
    if (!o.vendor) continue;
    const rt = o.item_id ? rateOf.get(o.item_id) : undefined;
    const v = vmap.get(o.vendor) ?? { divs: new Map(), n: 0, amt: 0, f: "9999", l: "0000", cats: new Set<string>(), projects: new Set<string>() };
    v.n++; if (billed.has(o.source_kind) && o.line_total != null) v.amt += Number(o.line_total);
    if (o.observed_on !== "2000-01-01") { if (o.observed_on < v.f) v.f = o.observed_on; if (o.observed_on > v.l) v.l = o.observed_on; }
    if (rt?.div) v.divs.set(rt.div, (v.divs.get(rt.div) ?? 0) + 1);
    if (rt?.category) v.cats.add(rt.category); if (o.project_label) v.projects.add(o.project_label);
    vmap.set(o.vendor, v);
  }
  const vrows = [...vmap].sort((a, x) => x[1].n - a[1].n);
  band(V, 8, "VENDORS", `${vrows.length} vendors`, "Billed = invoice, pay-app, labor-sheet and credit lines (quotes and bids excluded).", `${(b.settings.brand.company || b.company).toUpperCase()} | COST DATABASE`);
  ["Vendor", "Primary Div", "# Lines", "Total Spend", "First", "Last", "Categories", "Projects"].forEach((h, i) => V.set(5, i + 1, h, hdrDb));
  vrows.forEach(([name, v], i) => {
    const r = 6 + i, st = (s: Style = {}) => row(i % 2 === 1, false, s), prim = [...v.divs].sort((a, x) => x[1] - a[1])[0]?.[0] ?? "";
    V.set(r, 1, name, st({ font: { b: true } })).set(r, 2, prim, st()).set(r, 3, v.n, st({ numFmt: INT })).set(r, 4, v.amt, st({ numFmt: CUR }))
      .set(r, 5, v.f === "9999" ? "" : v.f, st()).set(r, 6, v.l === "0000" ? "" : v.l, st()).set(r, 7, [...v.cats].slice(0, 12).join("; "), st()).set(r, 8, [...v.projects].slice(0, 12).join("; "), st());
  });
  V.freeze = { row: 5, col: 0 }; finish(V, 8, 5 + vrows.length, { area: false, titles: [5, 5] });

  // DB Taxes (v, t, n, p[])
  const T = sheets["DB Taxes"];
  [40, 10, 8, 70].forEach((w, i) => T.width(i + 1, w));
  band(T, 4, "OBSERVED SALES-TAX RATES", `${b.settings.tax_rates.length} vendor/project rates`, "Rates vendors actually charged. Use the rate observed on a project in the same jurisdiction (playbook §8.4).", `${(b.settings.brand.company || b.company).toUpperCase()} | COST DATABASE`);
  ["Vendor", "Tax rate", "# Inv.", "Project(s)"].forEach((h, i) => T.set(5, i + 1, h, hdrDb));
  b.settings.tax_rates.forEach((x, i) => {
    const r = 6 + i, st = (s: Style = {}) => row(i % 2 === 1, false, s), o = x as Record<string, unknown>;
    T.set(r, 1, typeof o.v === "string" ? o.v : "", st()).set(r, 2, typeof o.t === "number" ? o.t : null, st({ numFmt: "0.00%" })).set(r, 3, typeof o.n === "number" ? o.n : null, st())
      .set(r, 4, Array.isArray(o.p) ? (o.p as unknown[]).filter((z) => typeof z === "string").join("; ") : "", st());
  });
  T.freeze = { row: 5, col: 0 }; finish(T, 4, 5 + b.settings.tax_rates.length, { area: false, titles: [5, 5] });

  // DB Sources (f, p, dr, dt, k, dup, v, u[])
  const So = sheets["DB Sources"];
  [44, 28, 20, 11, 8, 10, 9, 50].forEach((w, i) => So.width(i + 1, w));
  band(So, 8, "SOURCE DOCUMENTS", `${b.settings.sources.length} documents`, "Each supporting-invoice package and what came out of it.", `${(b.settings.brand.company || b.company).toUpperCase()} | COST DATABASE`);
  ["File", "Project", "Draw / Ref", "Date", "# Lines", "Duplicates", "# Vendors", "Unreadable pages / notes"].forEach((h, i) => So.set(5, i + 1, h, hdrDb));
  b.settings.sources.forEach((x, i) => {
    const r = 6 + i, st = (s: Style = {}) => row(i % 2 === 1, false, s), o = x as Record<string, unknown>;
    const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : ""), n = (k: string) => (typeof o[k] === "number" ? (o[k] as number) : null);
    So.set(r, 1, s("f"), st()).set(r, 2, s("p"), st()).set(r, 3, s("dr"), st()).set(r, 4, s("dt"), st()).set(r, 5, n("k"), st()).set(r, 6, n("dup"), st()).set(r, 7, n("v"), st())
      .set(r, 8, Array.isArray(o.u) ? (o.u as unknown[]).filter((z) => typeof z === "string").join("; ") : "", st());
  });
  So.freeze = { row: 5, col: 0 }; finish(So, 8, 5 + b.settings.sources.length, { area: false, titles: [5, 5] });
}
