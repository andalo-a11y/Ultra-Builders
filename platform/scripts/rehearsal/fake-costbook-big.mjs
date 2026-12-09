// A MADE-UP cost book the size of the real one (about 16,000 priced lines over 9,000 items, 160 vendors, 50 projects),
// in the Master Cost Book page's format (<script id="data">), for the rehearsal's speed and layout checks. Every name,
// vendor, project and price here is invented (seeded random, same output every run). Never real company data.
//   node scripts/rehearsal/fake-costbook-big.mjs <out.html> [lines]
import { writeFileSync } from "node:fs";

export function bigBook(lines = 16000) {
  let s = 20261209;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const DIVS = { "01": "General Requirements", "03": "Concrete", "06": "Wood & Composites", "07": "Thermal & Moisture", "08": "Openings", "09": "Finishes", "22": "Plumbing", "26": "Electrical" };
  const CATS = { "01": ["General Conditions", "Cleaning"], "03": ["Concrete", "Rebar"], "06": ["Lumber", "Fasteners", "Sheathing"], "07": ["Insulation", "Roofing"], "08": ["Windows/Doors"], "09": ["Paint", "Drywall", "Tile"], "22": ["Plumbing"], "26": ["Electrical"] };
  const UNITS = ["EA", "LF", "SF", "BOX", "GAL", "HR", "MBF", "BAG", "PC", "LS"];
  const vendors = Array.from({ length: 160 }, (_, i) => `Made-up Supply ${String(i + 1).padStart(3, "0")}`);
  const projects = Array.from({ length: 50 }, (_, i) => `${100 + i * 7} Pretend Lane`);
  const DOCS = ["Invoice", "Invoice", "Invoice", "Invoice", "Quote / Bid / SOV", "Credit", "Pay App"];
  const items = Array.from({ length: 9000 }, (_, i) => { const d = pick(Object.keys(DIVS)); return { d, c: pick(CATS[d]), i: `Made-up item ${String(i + 1).padStart(4, "0")} ${pick(["2x6", "1/2in", "white", "16ft", "box/50", "premium"])}`, u: pick(UNITS), base: Math.round((1 + rnd() * 400) * 100) / 100 }; });
  const rows = [];
  for (let k = 0; k < lines; k++) {
    const it = k < items.length ? items[k] : items[Math.floor(Math.pow(rnd(), 2) * 900)];   // a few items bought often
    const y = 2019 + Math.floor(rnd() * 8), m = 1 + Math.floor(rnd() * 12), dd = 1 + Math.floor(rnd() * 28);
    const up = Math.round(it.base * (1 + (y - 2019) * 0.05) * (0.9 + rnd() * 0.2) * 100) / 100;     // prices rise ~5 %/yr
    const q = 1 + Math.floor(rnd() * 40);
    rows.push(["N", pick(DOCS), pick(projects), `${y}-${String(m).padStart(2, "0")}-${String(dd).padStart(2, "0")}`, pick(vendors), it.d, it.c, it.i, q, it.u, up, Math.round(up * q * 100) / 100, 0.029, k % 50 === 0 ? "Made-up note" : null]);
  }
  const labor = Array.from({ length: 40 }, (_, i) => ({ v: pick(vendors), d: "06", c: "Labor", r: `Made-up role ${i + 1}`, n: 2, h: 40, lo: 50, md: 60, hi: 70, p: [pick(projects)], eq: i % 5 === 0 }));
  const sources = Array.from({ length: 300 }, (_, i) => ({ f: `made-up-draw-${i + 1}.pdf`, p: pick(projects), dr: `Draw ${1 + (i % 9)}`, dt: `2025-${String(1 + (i % 12)).padStart(2, "0")}-15`, k: 50, dup: i % 4, v: 3, u: i % 37 === 0 ? ["page 3 (scanned, no prices)"] : [] }));
  const taxes = vendors.slice(0, 20).map((v, i) => ({ v, t: [0.029, 0.0315, 0.0397, 0.0947][i % 4], n: 10 + i, p: [pick(projects)] }));
  return { meta: { rows: rows.length, legacy: 0, new: rows.length, vendors: 160, projects: 50, pdfs: 300, first: "2019-01-01", last: "2026-12-28", rates: 9000, labor: 40, dups: 450, built: "2026-12-09" },
    divs: DIVS, items: rows, rates: [], labor, vendors: [], sources, taxes };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2]; if (!out) { console.error("usage: node scripts/rehearsal/fake-costbook-big.mjs <out.html> [lines]"); process.exit(1); }
  writeFileSync(out, `<!doctype html><title>Made-up cost book</title><script type="application/json" id="data">${JSON.stringify(bigBook(Number(process.argv[3]) || 16000))}</script>`);
  console.log(`wrote ${out}`);
}
