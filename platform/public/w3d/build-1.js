// 3D walkthrough builder (owner decisions 2026-12-09; plan docs/plans/walkthrough.md §2; DATA-MAP §8ac).
// Runs in the office's browser on /hub/walkthrough (owner / admin / office only; the database refuses anyone else).
//  1. The plan set (and optional spec book) comes from the project's Documents, or is uploaded there first (a normal
//     Hub document, type Plans / Spec, so it stays with the project).
//  2. pdf.js (served from our own site) reads the vector PDF here: dark filled shapes = walls, the text with positions,
//     the scale note. Scanned PDFs are refused ("vector CAD PDFs only").
//  3. A first draft is saved from the drawings alone, then Claude is asked about each floor plan sheet (one request per
//     sheet, through our /api/walkthrough → the walkthrough Edge Function, which stops at $10 per build) and, once, the
//     spec book's finish pages. Its answers name the levels and rooms, place the stairs, pick floor finishes and furniture.
//  4. Checks (room names inside the floor, rooms reachable on foot, stairs on both levels) become build notes, and the
//     draft is saved again. Nothing is shared with anyone until the office marks it Reviewed and shares it.
// Only what is needed goes to the AI: sheet pictures (JPEG, ≤1600 px), the sheet's text and a summary of the shapes, the
// spec book's finish pages (≤30,000 characters). No names, emails or other project records.
const P = JSON.parse(document.getElementById("wt-page").textContent), W = P.w;
const form = document.getElementById("wt-build"), pf = document.getElementById("pf"), logEl = document.getElementById("wt-log");
const w = (k, v) => String(W[k] || k).replace(/\{(\w+)\}/g, (_, n) => (v && v[n] != null ? v[n] : ""));
const today = () => new Date().toISOString().slice(0, 10);
const MAX_PAGES = 60, IMG_PX = 1600, MAX_SPEC = 30000;

// ---------------------------------------------------------------- the form
function log(msg, cls) { const p = document.createElement("div"); p.textContent = msg; if (cls) p.className = cls; logEl.appendChild(p); }
function opts(sel, kind) {
  const keep = sel.value; sel.textContent = "";
  const add = (v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); };
  const docs = P.docs.filter((d) => d.project === pf.value);
  add("", kind === "plans" ? (pf.value ? W["wt.b.fromDocs"] : W["wt.b.needProject"]) : W["wt.b.none"]);
  for (const d of docs) add(`doc:${d.doc}:${d.file}`, `${d.title} · ${d.name}`);
  add("upload", W["wt.b.upload"]);
  if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
  if (kind === "plans" && pf.value && !docs.length) log(W["wt.b.noDocs"]);
}
function refresh() { logEl.textContent = ""; opts(form.elements.plans, "plans"); opts(form.elements.spec, "spec"); }
for (const [s, f] of [["plans", "plansFile"], ["spec", "specFile"]]) {
  form.elements[s].addEventListener("change", () => { const inp = form.elements[f]; inp.hidden = form.elements[s].value !== "upload"; if (!inp.hidden) inp.click(); });
}
pf.addEventListener("change", refresh); addEventListener("wt-project", refresh); refresh();

// ---------------------------------------------------------------- server calls
async function api(body) {
  const r = await fetch("/api/walkthrough", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !(body.action === "ai" && j && j.stop)) throw new Error((j && j.error) || W["wt.err"]);
  return j;
}
async function postJson(url, body) {
  const r = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j && j.error) || W["wt.err"]);
  return j;
}
// A PDF uploaded from here becomes a normal document on the project (Plans or Spec), like the Hub's own Add a document.
async function uploadDoc(project, file, kind) {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) throw new Error(W["wt.b.onlyPdf"]);
  log(w("wt.b.uploading", { name: file.name }));
  const j = await postJson("/api/hub/upload", { name: file.name.slice(0, 200), type: "application/pdf", size: file.size, money: false });
  const r = await fetch(j.url, { method: "PUT", headers: { "content-type": "application/pdf", "x-upsert": "false" }, body: file });
  if (!r.ok) throw new Error(W["wt.err"]);
  await postJson("/api/hub/upload", { done: j.id });
  const doc = "doc_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const now = new Date().toISOString();
  await postJson("/api/hub/write", { path: `projects/${project}/documents/${doc}`, op: "set", data: {
    title: kind === "plans" ? W["wt.b.upTitle"] : W["wt.b.upSpecTitle"], type: kind === "plans" ? "plans" : "spec", discipline: "Architectural", date: today(),
    attachments: [{ id: j.id, url: `/_blob/${j.id}`, name: file.name, kind: "document", contentType: "application/pdf", size: file.size, added: today() }],
    createdAt: now, updatedAt: now } });
  return { doc, file: j.id, name: file.name };
}
async function source(selName, fileName, project, kind) {
  const v = form.elements[selName].value;
  if (v === "upload") { const f = form.elements[fileName].files[0]; if (!f) return null; return uploadDoc(project, f, kind); }
  const m = /^doc:([^:]+):([0-9a-f]{32})$/.exec(v);
  return m ? { doc: m[1], file: m[2], name: (P.docs.find((d) => d.file === m[2]) || {}).name || "plans.pdf" } : null;
}

// ---------------------------------------------------------------- reading the PDF
let pdfjs = null;
async function lib() {
  if (!pdfjs) { pdfjs = await import("/vendor/pdfjs-4.10.38/pdf.min.js"); pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs-4.10.38/pdf.worker.min.js"; }
  return pdfjs;
}
async function openPdf(file) {
  const r = await fetch(`/_blob/${file}`, { credentials: "same-origin" });
  if (!r.ok) throw new Error(W["wt.err"]);
  const L = await lib();
  return L.getDocument({ data: new Uint8Array(await r.arrayBuffer()), isEvalSupported: false }).promise;
}
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const app = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
// "1/4" = 1'-0"" → points per foot (72 points per inch); also 3/16, 1/8, 1/2
function scaleOf(texts) {
  for (const t of texts) {
    const m = /(\d+)\s*\/\s*(\d+)\s*(?:"|''|”|in\b)\s*=\s*1\s*(?:'|’|ft\b)/i.exec(t.s);
    if (m && +m[1] > 0 && +m[2] > 0) return { ppf: (72 * +m[1]) / +m[2], note: m[0] };
  }
  return null;
}
/** One page: dark filled shapes (in points from the sheet's top left) and its text. */
async function readPage(page) {
  const L = await lib(), OPS = L.OPS, vp = page.getViewport({ scale: 1 });
  const ops = await page.getOperatorList();
  const shapes = []; let ctm = vp.transform.slice(), stack = [], fill = [0, 0, 0], path = [], paths = 0;
  const flush = (doFill) => {
    if (doFill && 0.2126 * fill[0] + 0.7152 * fill[1] + 0.0722 * fill[2] < 90) for (const sp of path) if (sp.length >= 3) shapes.push(sp);
    path = [];
  };
  for (let k = 0; k < ops.fnArray.length; k++) {
    const fn = ops.fnArray[k], a = ops.argsArray[k];
    if (fn === OPS.save) stack.push(ctm.slice());
    else if (fn === OPS.restore) ctm = stack.pop() || ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, a);
    else if (fn === OPS.setFillRGBColor) fill = typeof a[0] === "string" ? [1, 3, 5].map((i) => parseInt(a[0].slice(i, i + 2), 16)) : [a[0], a[1], a[2]];
    else if (fn === OPS.constructPath) {
      paths++;
      const [sub, d] = a; let j = 0, cur = null;
      for (const op of sub) {
        if (op === OPS.rectangle) { const [x, y, ww, hh] = [d[j++], d[j++], d[j++], d[j++]]; path.push([[x, y], [x + ww, y], [x + ww, y + hh], [x, y + hh]].map(([px, py]) => app(ctm, px, py))); cur = null; }
        else if (op === OPS.moveTo) { cur = [app(ctm, d[j++], d[j++])]; path.push(cur); }
        else if (op === OPS.lineTo) { const p = app(ctm, d[j++], d[j++]); if (cur) cur.push(p); }
        else if (op === OPS.curveTo) { j += 4; const p = app(ctm, d[j++], d[j++]); if (cur) cur.push(p); }
        else if (op === OPS.curveTo2 || op === OPS.curveTo3) { j += 2; const p = app(ctm, d[j++], d[j++]); if (cur) cur.push(p); }
      }
    } else if (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.fillStroke || fn === OPS.eoFillStroke || fn === OPS.closeFillStroke || fn === OPS.closeEOFillStroke) flush(true);
    else if (fn === OPS.stroke || fn === OPS.closeStroke || fn === OPS.endPath) flush(false);
  }
  const tc = await page.getTextContent();
  const texts = [];
  for (const it of tc.items) {
    const s = (it.str || "").replace(/\s+/g, " ").trim(); if (!s) continue;
    const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
    texts.push({ s: s.slice(0, 120), x: x + (it.width || 0) / 2, y: y - (it.height || 0) / 2 });
  }
  const pageArea = vp.width * vp.height;
  return { page, vp, shapes: shapes.filter((p) => { const a = area(p); return a > 0.5 && a < pageArea * 0.3; }), texts, paths };
}
async function sheetImage(page) {
  const vp1 = page.getViewport({ scale: 1 }), sc = Math.min(3, IMG_PX / Math.max(vp1.width, vp1.height)), vp = page.getViewport({ scale: sc });
  const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return c.toDataURL("image/jpeg", 0.72).replace(/^data:image\/jpeg;base64,/, "");
}

// ---------------------------------------------------------------- building the model
const r2 = (v) => Math.round(v * 100) / 100;
function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const pip = (x, z, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
const segsOf = (walls) => walls.flatMap((p) => p.map((a, i) => [a, p[(i + 1) % p.length]]));
function segDist(x, z, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1; let t = ((x - a[0]) * dx + (z - a[1]) * dz) / l; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); }
const SIZES = { bed: [6, 7], sofa: [7, 3], chair: [2.8, 2.8], coffee: [4, 2.2], dining: [6, 3.5, 6], round: [4, 4, 4], rug: [8, 5], plant: [1.6, 1.6], toilet: [1.6, 2.4],
  tub: [5.5, 2.6], shower: [4, 4], vanity: [5, 1.8, [0]], car: [15, 6, 0] };
const FLOOR_KIND = { oak: "oak", carpet: "oak", tile: "stone", stone: "stone", concrete: "concrete", deck: "deck" };

/** A sheet's shapes and text in feet: the scale from the sheet, origin = the first plan sheet's wall corner. */
function inFeet(sh, ppf, origin) {
  const f = ([x, y]) => [r2(x / ppf - origin[0]), r2(y / ppf - origin[1])];
  const walls = sh.shapes.map((p) => p.map(f)).filter((p) => { const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) >= 1; });
  return { walls, texts: sh.texts.map((t, i) => [i, t.s, r2(t.x / ppf - origin[0]), r2(t.y / ppf - origin[1])]) };
}
function bbox(polys) { let b = [1e9, 1e9, -1e9, -1e9]; for (const p of polys) for (const [x, z] of p) { b = [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)]; } return b[0] > b[2] ? null : b; }

/** Rooms reachable on foot from a start, on a 1 ft grid (the viewer's walking radius is 0.9 ft). */
function reach(level, from) {
  const b = bbox(level.floors.map((f) => f[0])); if (!b) return () => true;
  const segs = segsOf(level.walls), nx = Math.ceil(b[2] - b[0]) + 1, nz = Math.ceil(b[3] - b[1]) + 1;
  if (nx * nz > 250000) return () => true;
  const free = new Uint8Array(nx * nz), seen = new Uint8Array(nx * nz), floor = level.floors[0][0];
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) { const x = b[0] + i, z = b[1] + k; if (pip(x, z, floor) && !segs.some(([a, c]) => segDist(x, z, a, c) < 0.85)) free[i * nz + k] = 1; }
  const cell = (x, z) => { const i = Math.round(x - b[0]), k = Math.round(z - b[1]); return i >= 0 && k >= 0 && i < nx && k < nz ? i * nz + k : -1; };
  const near = (x, z) => { for (let r = 0; r <= 3; r++) for (let di = -r; di <= r; di++) for (let dk = -r; dk <= r; dk++) { const c = cell(x + di, z + dk); if (c >= 0 && free[c]) return c; } return -1; };
  const s = near(from[0], from[1]); if (s < 0) return () => false;
  const q = [s]; seen[s] = 1;
  while (q.length) { const c = q.pop(), i = Math.floor(c / nz), k = c % nz; for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, kk = k + dk; if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue; const n = ii * nz + kk; if (free[n] && !seen[n]) { seen[n] = 1; q.push(n); } } }
  return (x, z) => { const c = near(x, z); return c >= 0 && !!seen[c]; };
}

function assemble(levels, warn) {
  // heights: stated elevations first; otherwise basements below 0 and the rest stacked up in sheet order
  let up = 0, down = 0;
  for (const L of levels) L.h = L.ceiling || 9;
  for (const L of levels) if (L.elev == null && /lower|basement|cellar|garden|sótano|sotano/i.test(L.name)) { down -= L.h + 1; L.y = down; }
  for (const L of levels) { if (L.elev != null) L.y = L.elev; else if (L.y == null) { L.y = up; up += L.h + 1; } }
  const model = { levels: [], roofs: [], stairs: [], starts: {}, site: { preset: "neutral" } };
  for (const L of levels) {
    const pts = L.walls.flat(), fl = hull(pts);
    const kinds = L.rooms.map((r) => FLOOR_KIND[r.floor]).filter(Boolean);
    const kind = kinds.sort((a, b) => kinds.filter((k) => k === b).length - kinds.filter((k) => k === a).length)[0] || "oak";
    const lv = { name: L.name, y: r2(L.y), h: L.h, walls: L.walls, glass: [], solid: [], rail: [], floors: fl.length >= 3 ? [[fl, kind]] : [], holes: [], labels: [], boxes: [], pieces: [], items: [] };
    for (const r of L.rooms) {
      if (lv.floors.length && !pip(r.x, r.z, lv.floors[0][0])) { warn(`${L.name}: "${r.name}" is outside the floor, left out`); continue; }
      lv.labels.push([r.name.slice(0, 80), r.x, r.z]);
    }
    const segs = segsOf(L.walls);
    for (const f of L.furniture) {
      const sz = SIZES[f.type]; if (!sz) continue;
      const room = L.rooms.find((r) => r.i === f.room_i); if (!room) continue;
      const rad = Math.max(sz[0], sz[1]) / 2;
      const spot = [[0, 0], [0, 3], [0, -3], [3, 0], [-3, 0]].map(([dx, dz]) => [room.x + dx, room.z + dz]).find(([x, z]) => !segs.some(([a, b]) => segDist(x, z, a, b) < rad));
      if (!spot) { warn(`${L.name}: no room for the ${f.type} in "${room.name}", left out`); continue; }
      lv.items.push([f.type, r2(spot[0]), r2(spot[1]), 0, sz[0], sz[1], ...(sz.length > 2 ? [sz[2]] : [])]);
    }
    model.levels.push(lv);
  }
  const idx = (name) => model.levels.findIndex((l) => l.name.toLowerCase() === String(name || "").toLowerCase());
  const order = model.levels.map((l, i) => i).sort((a, b) => model.levels[a].y - model.levels[b].y);
  levels.forEach((L, i) => {
    for (const s of L.stairs) {
      let to = idx(s.to_level);
      if (to < 0 || to === i) { const k = order.indexOf(i) + (s.dir === "down" ? -1 : 1); to = order[k] ?? -1; }
      if (to < 0) { warn(`${L.name}: a stair goes to a level that isn't in the plans, left out`); continue; }
      const fl = model.levels[i].floors[0], ft = model.levels[to].floors[0];
      if (fl && !pip(s.a[0], s.a[1], fl[0])) { warn(`${L.name}: a stair starts outside the floor, left out`); continue; }
      if (model.stairs.some((x) => (x.frm === to && x.to === i) || (x.frm === i && x.to === to))) continue;
      model.stairs.push({ frm: i, to, a: s.a.map(r2), b: s.b.map(r2), w: s.w });
      // an opening in the upper floor over the stair
      const hi = model.levels[to].y > model.levels[i].y ? to : i, dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * (s.w / 2 + 0.3), nz = (dx / len) * (s.w / 2 + 0.3);
      if (ft || fl) model.levels[hi].holes.push([[s.a[0] + nx, s.a[1] + nz], [s.b[0] + nx, s.b[1] + nz], [s.b[0] - nx, s.b[1] - nz], [s.a[0] - nx, s.a[1] - nz]].map((p) => p.map(r2)));
    }
  });
  // where each level starts: the room label from which the most rooms can be reached on foot
  for (const lv of model.levels) {
    if (!lv.floors.length) continue;
    let best = null, bestN = -1, bestR = null;
    for (const l of lv.labels.slice(0, 12)) { const can = reach(lv, [l[1], l[2]]), n = lv.labels.filter((m) => can(m[1], m[2])).length; if (n > bestN) { best = l; bestN = n; bestR = can; } }
    if (best) {
      model.starts[lv.name] = [best[1], best[2]];
      for (const m of lv.labels) if (!bestR(m[1], m[2])) warn(`${lv.name}: "${m[0]}" can't be reached on foot from "${best[0]}" (check the door openings)`);
    }
  }
  // a plain flat roof over the top level's floor
  const top = model.levels[order[order.length - 1]];
  if (top && top.floors.length) model.roofs.push({ poly: top.floors[0][0], y: r2(top.y + top.h + 0.2), t: 1 });
  return model;
}

// ---------------------------------------------------------------- the build
let busy = false;
form.addEventListener("submit", async (e) => {
  e.preventDefault(); if (busy) return;
  logEl.textContent = ""; document.getElementById("wt-open").hidden = true;
  const project = pf.value;
  if (!project) { log(W["wt.b.needProject"], "bad"); return; }
  const btn = document.getElementById("wt-go"); busy = true; btn.disabled = true;
  const warnings = [], warn = (m) => { if (warnings.length < 100) warnings.push(String(m).slice(0, 300)); };
  try {
    const plans = await source("plans", "plansFile", project, "plans");
    if (!plans) { log(W["wt.b.needPlans"], "bad"); return; }
    const spec = await source("spec", "specFile", project, "spec");
    const title = (form.elements.title.value || "").trim() || "3D walkthrough";
    const pdf = await openPdf(plans.file);
    const n = Math.min(pdf.numPages, MAX_PAGES), pages = [];
    for (let i = 1; i <= n; i++) { log(w("wt.b.reading", { n: i, m: n })); pages.push(await readPage(await pdf.getPage(i))); }
    if (!pages.some((p) => p.shapes.length || p.paths > 20)) { log(W["wt.b.notVector"], "bad"); return; }
    const cands = pages.filter((p) => p.shapes.length >= 4);
    if (!cands.length) { log(W["wt.b.noPlans"], "bad"); return; }
    // scale and origin: the first plan sheet's
    const sc = scaleOf(cands[0].texts) || scaleOf(pages.flatMap((p) => p.texts));
    const ppf = sc ? sc.ppf : 18;
    if (!sc) warn("No scale note found on the plans; 1/4\" = 1'-0\" assumed");
    const b0 = bbox(cands[0].shapes) || [0, 0, 0, 0], origin = [b0[0] / ppf, b0[1] / ppf];
    const sheets = cands.map((p) => ({ p, ...inFeet(p, (scaleOf(p.texts) || { ppf }).ppf, origin) }));
    let levels = sheets.map((s, i) => ({ page: s.p.page.pageNumber, name: `Level ${i + 1}`, elev: null, ceiling: null, walls: s.walls, rooms: [], stairs: [], furniture: [], floorPlan: true }));
    const meta = { built: today(), scale: sc ? sc.note : null, pages: n, sheets: [], finishes: [], notes: [], ai: null };
    log(W["wt.b.saving"]);
    const save = (id) => api({ action: "save", id, project, title, doc: plans.doc, file: plans.file, spec_doc: spec ? spec.doc : null, spec_file: spec ? spec.file : null,
      sheets: levels.map((l) => `p${l.page}: ${l.name}`.slice(0, 40)).slice(0, 60), model: assemble(levels.map((l) => ({ ...l })), () => {}), meta, warnings: [] });
    const { id } = await save(null);
    let spend = null, stopped = null;
    const ask = async (body) => { let j; try { j = await api({ action: "ai", id, ...body }); } catch { j = { ok: false, stop: "failed" }; } if (j.spend) spend = j.spend; if (j.model) meta.ai = { model: j.model }; if (!j.ok) stopped = j.stop || "failed"; else if (j.spend && j.spend.stop) stopped = "cap"; return j.ok ? j.answer : null; };
    // the spec book's finish / fixture pages, once
    if (spec) {
      log(W["wt.b.spec.reading"]);
      const sp = await openPdf(spec.file); let txt = "";
      for (let i = 1; i <= Math.min(sp.numPages, 400) && txt.length < MAX_SPEC; i++) {
        const t = (await (await sp.getPage(i)).getTextContent()).items.map((x) => x.str).join(" ").replace(/\s+/g, " ");
        if (/finish|floor|tile|carpet|wood|fixture|plumbing|appliance|acabado|piso/i.test(t)) txt += `\n[page ${i}] ` + t;
      }
      if (txt.trim()) { const a = await ask({ kind: "spec", spec: txt.slice(0, MAX_SPEC) }); if (a) { meta.finishes = a.finishes; meta.notes.push(...a.notes); } }
    }
    // each plan sheet, one request at a time (the cap is checked before every one)
    for (let i = 0; i < sheets.length && !stopped; i++) {
      log(w("wt.b.ai", { n: i + 1, m: sheets.length }));
      const s = sheets[i], b = bbox(s.walls);
      const a = await ask({ kind: "sheet", page: s.p.page.pageNumber, of: n, image: await sheetImage(s.p.page),
        texts: s.texts.slice(0, 600), walls: { count: s.walls.length, bbox: b, scale: sc ? sc.note : null }, levels: levels.filter((l) => l.named).map((l) => l.name) });
      if (!a) continue;
      const L = levels[i];
      meta.sheets.push({ page: L.page, floor_plan: a.floor_plan, level: a.level });
      meta.notes.push(...a.notes);
      if (!a.floor_plan) { L.floorPlan = false; continue; }
      if (a.level) { L.name = a.level; L.named = true; }
      L.elev = a.elevation_ft; L.ceiling = a.ceiling_ft;
      const pos = new Map(s.texts.map((t) => [t[0], t]));
      const fin = new Map((meta.finishes || []).map((f) => [f.room.toLowerCase(), f]));
      L.rooms = a.rooms.filter((r) => pos.has(r.i)).map((r) => ({ i: r.i, name: r.name, x: pos.get(r.i)[2], z: pos.get(r.i)[3], floor: r.floor || (fin.get(r.name.toLowerCase()) || {}).floor || null }));
      L.stairs = a.stairs; L.furniture = a.furniture;
      for (const r of L.rooms) for (const fx of (fin.get(r.name.toLowerCase()) || {}).fixtures || []) if (!L.furniture.some((f) => f.room_i === r.i && f.type === fx)) L.furniture.push({ type: fx, room_i: r.i });
    }
    // the AI's calls: sheets that aren't floor plans go; the same level twice keeps the first sheet
    const seen = new Set();
    levels = levels.filter((l) => { if (!l.floorPlan) return false; const k = l.name.toLowerCase(); if (seen.has(k)) { warn(`Page ${l.page} is ${l.name} again; the first sheet was used`); return false; } seen.add(k); return true; }).slice(0, 12);
    if (!levels.length) { log(W["wt.b.noPlans"], "bad"); return; }
    if (stopped === "off" || stopped === "budget") { warn("Built from the drawings alone: AI off or over this month's budget"); log(W["wt.b.aiOff"]); }
    if (stopped === "cap") { warn(`Stopped at the $${P.cap} AI limit for one build`); log(w("wt.b.stopCap", { cap: P.cap }), "bad"); }
    if (stopped === "failed") warn("The AI could not be reached for part of the build");
    const model = assemble(levels, warn);
    meta.ai = Object.assign(meta.ai || {}, spend || {});
    meta.notes = meta.notes.slice(0, 40);
    log(W["wt.b.saving"]);
    await api({ action: "save", id, project, title, doc: plans.doc, file: plans.file, spec_doc: spec ? spec.doc : null, spec_file: spec ? spec.file : null,
      sheets: levels.map((l) => `p${l.page}: ${l.name}`.slice(0, 40)), model, meta, warnings });
    if (spend) log(w("wt.b.spent", { usd: Number(spend.spent).toFixed(2), calls: spend.calls, tin: spend.in, tout: spend.out }));
    log(W["wt.b.done"], "ok");
    const open = document.getElementById("wt-open"); open.href = `/hub/walkthrough?id=${encodeURIComponent(id)}`; open.hidden = false;
  } catch (x) {
    log(w("wt.b.failed", { msg: (x && x.message) || W["wt.err"] }), "bad");
  } finally { busy = false; btn.disabled = false; }
});
