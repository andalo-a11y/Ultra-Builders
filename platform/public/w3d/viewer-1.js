// 3D walkthrough viewer (owner decisions 2026-12-09; plan docs/plans/walkthrough.md §2.4, Appendix A).
// Ported from the "Appel Residence Walkthrough" artifact's engine (our own code; the house data is NOT here: it comes from
// the page's <script type="application/json" id="wt-data">, read through the signed-in person's own database session).
// Changes from the artifact:
//   - three.js is served from our own site (/vendor/three-0.160.0, MIT), never a CDN (CSP);
//   - any number of levels; stairs work up and down between any two levels; level buttons are built from the data;
//   - the site comes from model.site: {preset:"appel", ...} draws the Appel hillside / terrace / ridgeline / groves from
//     the numbers in the data; anything else is a plain neutral site (flat lawn, light sky);
//   - words come from the page (English / Spanish); "Illustrative, not for dimensions" is always on screen;
//   - a lighter setting on phones (smaller shadow map, lower pixel ratio).
import * as THREE from '/vendor/three-0.160.0/three.module.min.js';
import {RoundedBoxGeometry} from '/vendor/three-0.160.0/RoundedBoxGeometry.js';
import {mergeGeometries} from '/vendor/three-0.160.0/BufferGeometryUtils.js';
{
const CFG = JSON.parse(document.getElementById('wt-data').textContent);
const D = CFG.model, W = CFG.words || {};
const w = (k, v) => String(W[k] || k).replace(/\{(\w+)\}/g, (_, n) => v && v[n] != null ? v[n] : '');
const SITE = D.site && typeof D.site === 'object' ? D.site : {};
const APPEL = SITE.preset === 'appel';
for (const L of D.levels) for (const k of ['walls', 'glass', 'solid', 'rail', 'floors', 'holes', 'labels', 'boxes', 'pieces', 'items']) if (!Array.isArray(L[k])) L[k] = [];
D.roofs = Array.isArray(D.roofs) ? D.roofs : []; D.stairs = Array.isArray(D.stairs) ? D.stairs : []; D.starts = D.starts && typeof D.starts === 'object' ? D.starts : {};
const cv = document.getElementById('c');
const isTouch = matchMedia('(pointer:coarse)').matches; if (isTouch) document.body.classList.add('touch');
const small = Math.min(screen.width, screen.height) < 700;
let R;
try { R = new THREE.WebGLRenderer({canvas: cv, antialias: true}); }
catch (e) { const l = document.getElementById('load'); if (l) l.textContent = w('noWebgl'); throw e; }
R.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
R.outputColorSpace = THREE.SRGBColorSpace;
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
const S = new THREE.Scene();
S.fog = new THREE.Fog(APPEL ? 0xdbe5ec : 0xe8edf0, 380, 1500);
const skyGeo = new THREE.SphereGeometry(1800, 32, 16), skyCol = [];
const SKY_LO = new THREE.Color(APPEL ? 0xe6edf1 : 0xeef2f4), SKY_HI = new THREE.Color(APPEL ? 0x6f9cc9 : 0x9dbad3);
for (let i = 0; i < skyGeo.attributes.position.count; i++) { const y = skyGeo.attributes.position.getY(i) / 1800, c = new THREE.Color().lerpColors(SKY_LO, SKY_HI, Math.max(0, Math.min(1, y * 2.2))); if (y < 0) c.set(APPEL ? 0xcfc9bc : 0xd9d6cf); skyCol.push(c.r, c.g, c.b); }
skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyCol, 3));
const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false})); S.add(sky);
{ const es = new THREE.Scene(); es.add(sky.clone()); S.environment = new THREE.PMREMGenerator(R).fromScene(es, 0.02).texture; }
const cam = new THREE.PerspectiveCamera(70, 1, 0.3, 2600);
const EYE = 5.4, RAD = 0.9;

S.add(new THREE.HemisphereLight(0xffffff, 0xd8cfc2, 0.9));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
sun.position.set(-70, 140, 90); sun.castShadow = true;
Object.assign(sun.shadow.camera, {left: -130, right: 130, top: 110, bottom: -110, near: 10, far: 450});
sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.3; S.add(sun);

const PAL = [0x7b5a43, 0xc9a27a, 0xefe9df, 0xa89e91, 0x3d3631, 0xf1efea, 0x56636f, 0x2a3238, 0xd8cdbd];
const FLOOR = {oak: 0xd6b48a, concrete: 0xc4c1bb, stone: 0xd2cbc0, deck: 0xb08b62};
const mat = (color, rough = 0.9, extra = {}) => new THREE.MeshStandardMaterial({color, roughness: rough, ...extra});
const V2 = p => new THREE.Vector2(p[0], p[1]);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ANISO = R.capabilities.getMaxAnisotropy();
function canvasTex(size, draw, ftPerTile, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); draw(x, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / ftPerTile, 1 / ftPerTile);
  t.anisotropy = ANISO; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
function noise(x, n, a, l0, l1, sz = 1) { for (let i = 0; i < n; i++) { x.fillStyle = hsl(30, 8, l0 + rnd() * (l1 - l0), a); x.fillRect(rnd() * x.canvas.width, rnd() * x.canvas.height, sz, sz); } }
function grain(x, X, Y, W, H, base, dark) {
  x.fillStyle = base; x.fillRect(X, Y, W, H);
  for (let i = 0; i < W * 0.6; i++) { // long fibres
    x.strokeStyle = dark.replace('A', (0.05 + rnd() * 0.12).toFixed(2)); x.lineWidth = 0.6 + rnd() * 1.2;
    const yy = Y + rnd() * H; x.beginPath(); x.moveTo(X, yy);
    for (let s = 0; s <= 8; s++) x.lineTo(X + W * s / 8, yy + Math.sin(s * 0.9 + rnd() * 2) * H * 0.04); x.stroke();
  }
}
const TX = {};
// wide-plank white oak: 7.5" planks, staggered ends; tile = 8 ft, planks run along x
TX.oak = canvasTex(1024, (x, S) => {
  const rows = 13, h = S / rows;
  for (let r = 0; r < rows; r++) { let u = -rnd() * S * 0.5;
    while (u < S) { const L = S * (0.35 + rnd() * 0.45), l = 72 + rnd() * 7;
      grain(x, u, r * h, L, h, hsl(34, 36, l), 'rgba(150,105,60,A)');
      x.fillStyle = 'rgba(110,80,50,.3)'; x.fillRect(u, r * h, 2, h); u += L; }
    x.fillStyle = 'rgba(110,80,50,.3)'; x.fillRect(0, r * h, S, 1.5); }
}, 8);
// board-formed concrete: 6" horizontal board marks, tie holes; tile = 8 ft
TX.conc = canvasTex(1024, (x, S) => {
  x.fillStyle = hsl(35, 5, 70); x.fillRect(0, 0, S, S); const rows = 16, h = S / rows;
  for (let r = 0; r < rows; r++) { x.fillStyle = hsl(35, 5, 64 + rnd() * 10, 0.55); x.fillRect(0, r * h, S, h);
    for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(60,55,50,${0.04 + rnd() * 0.06})`; x.beginPath(); const y = r * h + rnd() * h; x.moveTo(0, y); x.lineTo(S, y + (rnd() - 0.5) * 4); x.stroke(); }
    x.fillStyle = 'rgba(50,45,40,.28)'; x.fillRect(0, r * h, S, 2); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = 'rgba(40,38,35,.45)'; x.beginPath(); x.arc(S * (i + 0.5) / 4, S * (j + 0.5) / 4, 5, 0, 7); x.fill(); }
  noise(x, 26000, 0.18, 30, 90);
}, 8);
// smooth plaster: faint mottling; tile = 6 ft
TX.plaster = canvasTex(512, (x, S) => { x.fillStyle = '#f6f3ee'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '215,205,190'},.018)`; x.beginPath(); x.arc(rnd() * S, rnd() * S, 10 + rnd() * 40, 0, 7); x.fill(); }
  noise(x, 4000, 0.04, 70, 95); }, 6);
// terrace / entry pavers: 2' x 4' running bond, honed limestone; tile = 8 ft
TX.paver = canvasTex(1024, (x, S) => { const ph = S / 4, pw = S / 2;
  for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) { const X = c * pw + (r % 2 ? pw / 2 : 0), l = 76 + rnd() * 8;
    x.fillStyle = hsl(38, 12, l); x.fillRect(X, r * ph, pw, ph); x.strokeStyle = 'rgba(90,80,70,.55)'; x.lineWidth = 3; x.strokeRect(X + 1.5, r * ph + 1.5, pw - 3, ph - 3); }
  noise(x, 30000, 0.15, 40, 95); }, 8);
// garage concrete slab with saw-cut joints; tile = 12 ft
TX.slab = canvasTex(512, (x, S) => { x.fillStyle = hsl(30, 4, 72); x.fillRect(0, 0, S, S); noise(x, 20000, 0.2, 40, 95);
  for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(90,85,80,.04)`; x.beginPath(); x.arc(rnd() * S, rnd() * S, 8 + rnd() * 40, 0, 7); x.fill(); }
  x.fillStyle = 'rgba(60,55,50,.5)'; x.fillRect(0, 0, S, 2); x.fillRect(0, 0, 2, S); }, 12);
// ipe deck boards 5.5" with gaps; tile = 8 ft
TX.deck = canvasTex(1024, (x, S) => { const rows = 17, h = S / rows;
  for (let r = 0; r < rows; r++) { grain(x, 0, r * h, S, h - 3, hsl(24, 38, 34 + rnd() * 8), 'rgba(40,20,10,A)'); x.fillStyle = '#2a1d14'; x.fillRect(0, r * h + h - 3, S, 3); } }, 8);
// cedar soffit: 3.5" tongue-and-groove; tile = 8 ft
TX.cedar = canvasTex(1024, (x, S) => { const rows = 27, h = S / rows;
  for (let r = 0; r < rows; r++) { grain(x, 0, r * h, S, h, hsl(28, 46, 62 + rnd() * 9), 'rgba(120,70,35,A)'); x.fillStyle = 'rgba(60,30,15,.5)'; x.fillRect(0, r * h, S, 2); } }, 8);
// standing-seam metal roof, seams every 18"; tile = 9 ft
TX.roof = canvasTex(512, (x, S) => { x.fillStyle = '#56534f'; x.fillRect(0, 0, S, S); const n = 6;
  for (let i = 0; i < n; i++) { const X = i * S / n; x.fillStyle = 'rgba(255,255,255,.10)'; x.fillRect(X, 0, 4, S); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(X + 4, 0, 3, S); }
  noise(x, 5000, 0.08, 20, 60); }, 9);
// mountain meadow; tile = 20 ft
TX.grass = canvasTex(512, (x, S) => { x.fillStyle = hsl(70, 14, 56); x.fillRect(0, 0, S, S);
  for (let i = 0; i < 60000; i++) { x.fillStyle = hsl(55 + rnd() * 35, 10 + rnd() * 18, 38 + rnd() * 30, 0.45); x.fillRect(rnd() * S, rnd() * S, 1, 2 + rnd() * 3); } }, 20);
// furniture materials
TX.walnut = canvasTex(512, (x, S) => grain(x, 0, 0, S, S, hsl(24, 35, 30), 'rgba(20,10,5,A)'), 4);
TX.lightwood = canvasTex(512, (x, S) => grain(x, 0, 0, S, S, hsl(32, 40, 62), 'rgba(110,70,35,A)'), 4);
TX.linen = canvasTex(256, (x, S) => { x.fillStyle = '#eee8de'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 2) { x.fillStyle = `rgba(150,135,115,${0.05 + rnd() * 0.06})`; x.fillRect(i, 0, 1, S); x.fillRect(0, i, S, 1); } }, 1.5);
TX.wool = canvasTex(256, (x, S) => { x.fillStyle = hsl(32, 10, 60); x.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 3) { x.fillStyle = `rgba(60,50,40,${0.06 + rnd() * 0.08})`; x.fillRect(i, 0, 1.5, S); x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(0, i, S, 1.5); } noise(x, 3000, 0.15, 30, 80); }, 1.5);
TX.marble = canvasTex(1024, (x, S) => { x.fillStyle = '#f2f0ec'; x.fillRect(0, 0, S, S);
  for (let v = 0; v < 14; v++) { x.strokeStyle = `rgba(120,115,110,${0.08 + rnd() * 0.25})`; x.lineWidth = 0.6 + rnd() * 2.5; x.beginPath(); let px = rnd() * S, py = 0; x.moveTo(px, py);
    while (py < S) { px += (rnd() - 0.45) * 60; py += 20 + rnd() * 40; x.lineTo(px, py); } x.stroke(); } }, 6);
TX.rug = canvasTex(512, (x, S) => { x.fillStyle = hsl(34, 18, 80); x.fillRect(0, 0, S, S);
  x.strokeStyle = hsl(20, 30, 45, 0.5); x.lineWidth = 10; x.strokeRect(30, 30, S - 60, S - 60); x.lineWidth = 3; x.strokeRect(60, 60, S - 120, S - 120);
  noise(x, 25000, 0.12, 40, 95); }, 15);
// rift-sawn white oak, vertical grain for millwork fronts; tile = 3 ft
TX.rift = canvasTex(512, (x, S) => { x.fillStyle = hsl(36, 34, 77); x.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) { const xx = rnd() * S; x.fillStyle = `rgba(120,85,50,${0.04 + rnd() * 0.1})`; x.fillRect(xx, 0, 0.6 + rnd() * 1.6, S); }
  for (let i = 0; i < 40; i++) { const xx = rnd() * S; x.fillStyle = `rgba(255,245,225,${0.05 + rnd() * 0.08})`; x.fillRect(xx, 0, 2 + rnd() * 4, S); } }, 3);
// bath wall tile: 2' x 4' porcelain, stacked; tile = 8 ft
TX.tile = canvasTex(1024, (x, S) => { x.fillStyle = hsl(36, 10, 84); x.fillRect(0, 0, S, S); noise(x, 30000, 0.1, 60, 98, 2);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) { x.fillStyle = `rgba(255,255,255,${rnd() * 0.06})`; x.fillRect(c * S / 2, r * S / 4, S / 2, S / 4); }
  x.fillStyle = 'rgba(110,100,90,.55)'; for (let i = 0; i <= 4; i++) x.fillRect(0, i * S / 4 - 1, S, 2); for (let i = 0; i <= 2; i++) x.fillRect(i * S / 2 - 1, 0, 2, S); }, 8);
// shower floor: 1' x 2' honed slate, running bond; tile = 4 ft
TX.slate = canvasTex(512, (x, S) => { const h = S / 4, w = S / 2;
  for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) { x.fillStyle = hsl(30, 5, 40 + rnd() * 8); x.fillRect(c * w + (r % 2) * w / 2, r * h, w, h); }
  noise(x, 12000, 0.15, 20, 70, 2); x.fillStyle = 'rgba(30,28,25,.6)';
  for (let r = 0; r < 4; r++) { x.fillRect(0, r * h, S, 2); for (let c = -1; c < 3; c++) x.fillRect(c * w + (r % 2) * w / 2, r * h, 2, h); } }, 4);
const tmat = (map, rough, extra = {}) => new THREE.MeshStandardMaterial({map, roughness: rough, ...extra});

// geometry builders -------------------------------------------------------
function Geo() { return {p: [], c: [], u: []}; }
function tri(g, a, b, c, col) {
  g.p.push(...a, ...b, ...c); if (col) for (let i = 0; i < 3; i++) g.c.push(col.r, col.g, col.b);
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1;
  if (Math.abs(ny) / nl > 0.7) { for (const p of [a, b, c]) g.u.push(p[0], p[2]); return; }
  const tx = -nz / nl, tz = nx / nl, tl = Math.hypot(tx, tz) || 1;   // horizontal tangent along the wall
  for (const p of [a, b, c]) g.u.push((p[0] * tx + p[2] * tz) / tl, p[1]);
}
function prism(g, poly, y0, y1, col, faces = {top: true, bottom: false, sides: true}) {
  const pts = poly.map(V2), n = pts.length, hs = (faces.holes || []).map(h => h.map(V2)), all = pts.concat(...hs);
  const t = THREE.ShapeUtils.triangulateShape(pts, hs);
  if (faces.top) for (const k of t) tri(g, [all[k[0]].x, y1, all[k[0]].y], [all[k[2]].x, y1, all[k[2]].y], [all[k[1]].x, y1, all[k[1]].y], col);
  if (faces.bottom) for (const k of t) tri(g, [all[k[0]].x, y0, all[k[0]].y], [all[k[1]].x, y0, all[k[1]].y], [all[k[2]].x, y0, all[k[2]].y], col);
  if (faces.holes) for (const h of hs) for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; tri(g, [a.x, y0, a.y], [b.x, y0, b.y], [b.x, y1, b.y], col); tri(g, [a.x, y0, a.y], [b.x, y1, b.y], [a.x, y1, a.y], col); }
  if (faces.sides) for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    tri(g, [a.x, y0, a.y], [b.x, y0, b.y], [b.x, y1, b.y], col); tri(g, [a.x, y0, a.y], [b.x, y1, b.y], [a.x, y1, a.y], col);
  }
}
function boxPoly(x, z, w, d, rot) {
  const c = Math.cos(rot), s = Math.sin(rot), h = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  return h.map(([u, v]) => [x + u * c - v * s, z + u * s + v * c]);
}
function mesh(g, material, shadow = true) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
  if (g.c.length) geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3));
  if (g.u.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material); m.castShadow = m.receiveShadow = shadow; return m;
}
function pip(x, z, P2) { let c = false; for (let i = 0, j = P2.length - 1; i < P2.length; j = i++) { const [x1, z1] = P2[i], [x2, z2] = P2[j]; if ((z1 > z) !== (z2 > z) && x < (x2 - x1) * (z - z1) / (z2 - z1) + x1) c = !c; } return c; }
const segRot = (a, b) => -Math.atan2(b[1] - a[1], b[0] - a[0]);


// site --------------------------------------------------------------------
// Lowest floor and the house's footprint (for a neutral site sized to the house).
const lowY = Math.min(...D.levels.map(L => +L.y || 0));
let hb = [1e9, 1e9, -1e9, -1e9];
for (const L of D.levels) for (const src of [L.floors.map(f => f[0]), L.walls]) for (const poly of src) for (const p of poly || []) { hb[0] = Math.min(hb[0], p[0]); hb[1] = Math.min(hb[1], p[1]); hb[2] = Math.max(hb[2], p[0]); hb[3] = Math.max(hb[3], p[1]); }
if (hb[0] > hb[2]) hb = [-20, -20, 20, 20];
const GROUND = APPEL ? +SITE.ground : (typeof SITE.ground === 'number' ? SITE.ground : lowY - 0.6);
TX.grass.repeat.set(110, 110); const gnd = new THREE.Mesh(new THREE.CircleGeometry(1100, 64).rotateX(-Math.PI / 2), tmat(TX.grass, 1));
gnd.position.set((hb[0] + hb[2]) / 2, GROUND, (hb[1] + hb[3]) / 2); gnd.receiveShadow = true; S.add(gnd);
const terrace = new THREE.Group(); S.add(terrace);
let terraceTop = null, terr = [], cx = 0, cz = 0, cr = 0;
if (APPEL) {
  // hillside the house is cut into (a fixed line on the site, from the data)
  const g = Geo(); prism(g, [[-700, -700], [700, -700], [700, +SITE.cut], [-700, +SITE.cut]], GROUND, +SITE.hill, null, {top: true, sides: true});
  const gm = tmat(TX.grass.clone(), 1); gm.map.repeat.set(1 / 20, 1 / 20); gm.map.needsUpdate = true; S.add(mesh(g, gm));
  if (Array.isArray(D.circle)) {
    [cx, cz, cr] = D.circle;
    for (let i = 0; i < 120; i++) { const a = i / 120 * Math.PI * 2; terr.push([cx + cr * Math.cos(a), Math.max(cz + cr * Math.sin(a), +SITE.clip)]); }
    terraceTop = (() => { const g = Geo(); prism(g, terr, -1.45, -0.25, null, {top: true, bottom: true, sides: true}); const m = mesh(g, tmat(TX.paver, 0.85, {side: THREE.DoubleSide})); terrace.add(m); return m; })();
  }
}
if (!APPEL) { // keep the sun's shadow box on the house wherever the plan's origin is
  const hx = (hb[0] + hb[2]) / 2, hz = (hb[1] + hb[3]) / 2, ext = Math.max(60, (hb[2] - hb[0]) * 0.8, (hb[3] - hb[1]) * 0.8);
  sun.target.position.set(hx, lowY, hz); sun.position.set(hx - 70, lowY + 140, hz + 90); S.add(sun.target);
  Object.assign(sun.shadow.camera, {left: -ext, right: ext, top: ext, bottom: -ext}); sun.shadow.camera.updateProjectionMatrix();
}
// levels ------------------------------------------------------------------
const glassM = new THREE.MeshPhysicalMaterial({color: 0xd5e6ee, transparent: true, opacity: 0.28, roughness: 0.02, metalness: 0.1, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false});
const frameM = mat(0x3f3832, 0.55), wallM = tmat(TX.plaster, 0.9, {side: THREE.DoubleSide}), concM = tmat(TX.conc, 0.95, {bumpMap: TX.conc, bumpScale: 0.6});
const FURN = [tmat(TX.walnut, 0.5), tmat(TX.lightwood, 0.55), tmat(TX.linen, 0.95), tmat(TX.wool, 1), mat(0x2f2a26, 0.45, {metalness: 0.3}), tmat(TX.marble, 0.2),
  mat(0x4f5d6b, 0.25, {metalness: 0.6}), mat(0x1d2328, 0.05, {metalness: 0.2}), tmat(TX.rug, 1),
  mat(0xf8f7f4, 0.12), new THREE.MeshPhysicalMaterial({color: 0xdfeef2, transparent: true, opacity: 0.25, roughness: 0.02, envMapIntensity: 1.5, depthWrite: false}),
  mat(0x5aa7bf, 0.04, {transparent: true, opacity: 0.85}), mat(0xcfd9de, 0.08, {metalness: 0.55, envMapIntensity: 1.4})];
// furniture & site kit: parts are merged per material, per level ---------------
const XM = {
  foliage: mat(0x5d7a45, 0.9), pot: mat(0x8a7f74, 0.9), shade: new THREE.MeshStandardMaterial({color: 0xfff1d8, emissive: 0xffd9a0, emissiveIntensity: 0.9, roughness: 0.8}),
  chrome: mat(0xd9dde0, 0.15, {metalness: 1}), tire: mat(0x1c1c1c, 0.85), head: new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0xeef4ff, emissiveIntensity: 0.6}),
  tail: new THREE.MeshStandardMaterial({color: 0x8a1010, emissive: 0x600000, emissiveIntensity: 0.6}), black: mat(0x151515, 0.5),
  paint: [mat(0xe9e9e6, 0.22, {metalness: 0.35}), mat(0x6b737b, 0.22, {metalness: 0.55}), mat(0x456b5a, 0.22, {metalness: 0.45})],
  pillow: mat(0xfbfaf7, 0.95), cedarDoor: tmat(TX.cedar, 0.7),
  tileW: tmat(TX.tile, 0.3), tileF: tmat(TX.slate, 0.7), porc: mat(0xfbfaf8, 0.1, {envMapIntensity: 1.2}), steel: mat(0xb9bec2, 0.28, {metalness: 0.55, envMapIntensity: 1.6}),
  glass: new THREE.MeshPhysicalMaterial({color: 0xe8f4f4, transparent: true, opacity: 0.07, roughness: 0.02, metalness: 0.0, envMapIntensity: 1.2, depthWrite: false, side: THREE.DoubleSide}),
  glassEdge: mat(0xbfe0dc, 0.1, {transparent: true, opacity: 0.55}), water: mat(0x9ccbd6, 0.03, {transparent: true, opacity: 0.6}),
  mirror: mat(0xe9f0f3, 0.02, {metalness: 0.85, envMapIntensity: 1.0}), glow: new THREE.MeshStandardMaterial({color: 0xfff4e0, emissive: 0xffe2b5, emissiveIntensity: 1.1}),
  shadow: mat(0x2b2724, 0.9), oak: tmat(TX.rift, 0.5),
  cloth: [mat(0xe7e1d6, 1), mat(0x7d8a96, 1), mat(0x34383d, 1), mat(0xb59b7d, 1), mat(0x8e5d4b, 1), mat(0x556b5d, 1)], throw: mat(0x8c6a52, 1), brass: mat(0xb8955a, 0.3, {metalness: 0.9}),
};
const MATS = [...FURN, XM.foliage, XM.pot, XM.shade, XM.chrome, XM.tire, XM.head, XM.tail, XM.black, ...XM.paint, XM.pillow, XM.throw, XM.brass, XM.cedarDoor, XM.tileW, XM.tileF, XM.porc, XM.steel, XM.glass, XM.glassEdge, XM.water, XM.mirror, XM.glow, XM.shadow, XM.oak, ...XM.cloth];
const MI = m => MATS.indexOf(m);
function Bucket() { return MATS.map(() => []); }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
function put(bk, geo, m, base, x, y, z, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _m.compose(_p, _q, _s);
  const g = geo.clone().applyMatrix4(_m).applyMatrix4(base);
  if (g.index) { const n = g.toNonIndexed(); g.dispose(); bk[MI(m)].push(n); } else bk[MI(m)].push(g);
}
const uvScale = (g, k) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k); return g; };
// box with its bottom at y (local), rounded if r > 0
function bx(bk, m, base, w, h, d, x, y, z, r = 0, ry = 0) {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d);
  uvScale(g, Math.max(w, h, d) / 4); put(bk, g, m, base, x, y + h / 2, z, ry);
}
function bxf(bk, m, base, w, h, d, x, y, z, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d), P = g.attributes.position, N = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < P.count; i++) { const px = P.getX(i) + x, py = P.getY(i) + y + h / 2, pz = P.getZ(i) + z, nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i));
    if (ny > 0.5) uv.setXY(i, px, pz); else if (nx > 0.5) uv.setXY(i, pz, py); else uv.setXY(i, px, py); }
  put(bk, g, m, base, x, y + h / 2, z, ry);
}
function lathe(bk, m, base, prof, sx, sz, x, y, z, seg = 40) {
  const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), seg); g.scale(sx, 1, sz); put(bk, g, m, base, x, y, z);
}
function cyl(bk, m, base, r0, r1, h, x, y, z, seg = 20) { put(bk, new THREE.CylinderGeometry(r0, r1, h, seg), m, base, x, y + h / 2, z); }
const F = {walnut: FURN[0], oak: FURN[1], linen: FURN[2], wool: FURN[3], dark: FURN[4], marble: FURN[5], tint: FURN[7], rug: FURN[8]};
function legs(bk, base, w, d, h, m = F.dark, t = 0.13, inset = 0.25) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(bk, m, base, t, h, t, sx * (w / 2 - inset), 0, sz * (d / 2 - inset));
}
function chairD(bk, base) {                       // dining chair, faces +z
  bx(bk, F.wool, base, 1.55, 0.28, 1.5, 0, 1.45, 0.05, 0.1); legs(bk, base, 1.45, 1.4, 1.45, F.walnut, 0.12, 0.12);
  bx(bk, F.walnut, base, 1.5, 1.45, 0.14, 0, 1.73, -0.68, 0.05);
}
const KIT = {
  bed(bk, base, w, d) {                           // headboard at -z
    bx(bk, F.walnut, base, w + 0.2, 0.95, d, 0, 0.0, 0, 0.08);
    bx(bk, F.linen, base, w - 0.15, 0.85, d - 0.35, 0, 0.9, 0.1, 0.25);
    bx(bk, XM.throw, base, w + 0.05, 0.16, d * 0.28, 0, 1.68, d * 0.33, 0.06);
    bx(bk, F.wool, base, w + 0.4, 3.6, 0.35, 0, 0, -d / 2 - 0.05, 0.12);
    const n = w > 4.2 ? 2 : 1;
    for (let i = 0; i < n; i++) { const x = n === 1 ? 0 : (i ? 1 : -1) * w / 4; bx(bk, XM.pillow, base, n === 1 ? w * 0.7 : w / 2 - 0.35, 0.55, 1.1, x, 1.65, -d / 2 + 0.9, 0.22); }
    for (const s of [-1, 1]) { const x = s * (w / 2 + 1.25); bx(bk, F.walnut, base, 1.7, 1.9, 1.5, x, 0, -d / 2 + 0.9, 0.06);
      cyl(bk, XM.brass, base, 0.06, 0.06, 1.0, x, 1.9, -d / 2 + 0.9); cyl(bk, XM.shade, base, 0.35, 0.45, 0.6, x, 2.8, -d / 2 + 0.9); }
  },
  sofa(bk, base, w, d) {                          // back at -z
    d = Math.max(d, 3.0); bx(bk, F.dark, base, w - 0.3, 0.3, d - 0.3, 0, 0, 0);
    bx(bk, F.wool, base, w, 0.85, d, 0, 0.3, 0, 0.15);
    const n = Math.max(1, Math.round((w - 1.2) / 2.8)), cw = (w - 1.2) / n;
    for (let i = 0; i < n; i++) { const x = -w / 2 + 0.6 + cw * (i + 0.5);
      bx(bk, F.wool, base, cw - 0.06, 0.5, d - 1.0, x, 1.15, 0.35, 0.22); bx(bk, F.wool, base, cw - 0.08, 1.45, 0.75, x, 1.15, -d / 2 + 0.55, 0.3); }
    for (const s of [-1, 1]) bx(bk, F.wool, base, 0.6, 1.25, d, s * (w / 2 - 0.3), 0.3, 0, 0.2);
    for (const s of [-1, 1]) bx(bk, XM.pillow, base, 1.3, 1.2, 0.4, s * (w / 2 - 1.3), 1.65, -d / 2 + 1.05, 0.18, s * 0.25);
  },
  chair(bk, base, w, d) {                         // lounge chair, back at -z
    w = Math.min(Math.max(w, 2.4), 3.2); d = Math.min(Math.max(d, 2.4), 3.2);
    legs(bk, base, w - 0.2, d - 0.2, 0.5, F.walnut, 0.14, 0.15);
    bx(bk, F.linen, base, w, 0.75, d, 0, 0.5, 0, 0.2); bx(bk, F.linen, base, w - 0.7, 0.4, d - 0.8, 0, 1.25, 0.3, 0.18);
    bx(bk, F.linen, base, w, 1.4, 0.55, 0, 1.0, -d / 2 + 0.28, 0.22);
    for (const s of [-1, 1]) bx(bk, F.linen, base, 0.4, 0.75, d, s * (w / 2 - 0.2), 1.0, 0, 0.15);
  },
  coffee(bk, base, w, d) { w = Math.min(w, 6); d = Math.min(d, 3.6); bx(bk, F.walnut, base, w - 0.6, 1.0, d - 0.6, 0, 0, 0, 0.05); bx(bk, F.marble, base, w, 0.2, d, 0, 1.0, 0, 0.05); },
  side(bk, base, w) { const r = Math.max(0.8, Math.min(w, 2.2)) / 2; cyl(bk, F.walnut, base, r * 0.35, r * 0.45, 1.6, 0, 0, 0); cyl(bk, F.walnut, base, r, r, 0.12, 0, 1.6, 0, 24); },
  rug(bk, base, w, d) { bx(bk, F.rug, base, w, 0.05, d, 0, 0.02, 0); },
  dining(bk, base, L, W, per) {
    bx(bk, F.oak, base, L, 0.2, W, 0, 2.3, 0, 0.04);
    for (const s of [-1, 1]) { bx(bk, F.dark, base, 0.25, 2.3, W - 0.8, s * (L / 2 - 1.1), 0, 0); }
    bx(bk, F.dark, base, L - 2.2, 0.2, 0.25, 0, 1.6, 0);
    for (let i = 0; i < per; i++) { const u = -L / 2 + L * (i + 0.5) / per;
      for (const s of [-1, 1]) { const b = base.clone().multiply(new THREE.Matrix4().makeTranslation(u, 0, s * (W / 2 + 0.75))).multiply(new THREE.Matrix4().makeRotationY(s > 0 ? Math.PI : 0)); chairD(bk, b); } }
    for (const s of [-1, 1]) { const b = base.clone().multiply(new THREE.Matrix4().makeTranslation(s * (L / 2 + 0.8), 0, 0)).multiply(new THREE.Matrix4().makeRotationY(s > 0 ? -Math.PI / 2 : Math.PI / 2)); chairD(bk, b); }
  },
  round(bk, base, dia, _d, n) {
    cyl(bk, F.oak, base, dia / 2, dia / 2, 0.18, 0, 2.32, 0, 40); cyl(bk, F.dark, base, 0.25, 0.25, 2.3, 0, 0, 0); cyl(bk, F.dark, base, 1.0, 1.0, 0.1, 0, 0, 0, 30);
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + Math.PI / 4; const b = base.clone().multiply(new THREE.Matrix4().makeTranslation(Math.sin(a) * (dia / 2 + 0.7), 0, Math.cos(a) * (dia / 2 + 0.7))).multiply(new THREE.Matrix4().makeRotationY(a + Math.PI)); chairD(bk, b); }
  },
  pendants(bk, base, L, _d, n) {
    for (let i = 0; i < n; i++) { const u = -L / 2 + L * (i + 0.5) / n;
      cyl(bk, XM.black, base, 0.02, 0.02, 3.0, u, 8.4, 0, 6); cyl(bk, XM.brass, base, 0.55, 0.12, 0.7, u, 7.7, 0); cyl(bk, XM.shade, base, 0.45, 0.45, 0.04, u, 7.66, 0); }
  },
  plant(bk, base, w) {
    cyl(bk, XM.pot, base, 0.75, 0.6, 1.5, 0, 0, 0); cyl(bk, F.walnut, base, 0.08, 0.1, 2.4, 0, 1.4, 0, 8);
    for (let i = 0; i < 6; i++) { const a = i * 2.1, r = 0.4 + (i % 3) * 0.25; const g = new THREE.IcosahedronGeometry(0.8 + (i % 2) * 0.3, 1); put(bk, g, XM.foliage, base, Math.cos(a) * r, 3.6 + (i % 3) * 0.7, Math.sin(a) * r); }
  },
  gdoor(bk, base, w) {                            // custom wood-clad overhead door in a bronze frame
    bx(bk, FURN[4], base, w + 0.6, 0.35, 0.5, 0, 8.0, 0); for (const s of [-1, 1]) bx(bk, FURN[4], base, 0.3, 8.0, 0.5, s * (w / 2 + 0.15), 0, 0);
    bx(bk, XM.cedarDoor, base, w, 8.0, 0.25, 0, 0, 0);
    for (let i = 1; i < 4; i++) bx(bk, XM.black, base, w, 0.05, 0.28, 0, i * 2, 0);
  },
  car(bk, base, L, W, ci) {                        // local x = length; nose at +x
    const prof = [[-8, 1.0], [8, 1.0], [8.05, 2.9], [7.6, 3.4], [3.2, 3.75], [1.2, 5.4], [-5.8, 5.6], [-7.7, 5.1], [-8.1, 3.2]];
    const sh = new THREE.Shape(prof.map(([x, y]) => new THREE.Vector2(x * L / 16, y)));
    const body = new THREE.ExtrudeGeometry(sh, {depth: W - 0.5, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 3, curveSegments: 4});
    put(bk, body, XM.paint[ci % 3], base, 0, 0, -(W - 0.5) / 2);
    const gl = [[3.0, 3.8], [1.15, 5.28], [-5.6, 5.45], [-7.45, 5.0], [-7.6, 3.8]];
    const gs = new THREE.Shape(gl.map(([x, y]) => new THREE.Vector2(x * L / 16, y)));
    put(bk, new THREE.ExtrudeGeometry(gs, {depth: W + 0.16, bevelEnabled: false}), F.tint, base, 0.06, 0.02, -(W + 0.16) / 2);
    for (const sz of [-1, 1]) bx(bk, XM.paint[ci % 3], base, 0.5, 0.35, 0.5, 2.6 * L / 16, 3.75, sz * (W / 2 + 0.2), 0.1);   // mirrors
    for (const sz of [-1, 1]) bx(bk, XM.black, base, L * 0.92, 0.5, 0.06, 0, 1.0, sz * (W / 2 + 0.02));                     // rocker trim
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * 5.2 * L / 16, z = sz * (W / 2 - 0.35);
      put(bk, new THREE.CylinderGeometry(1.25, 1.25, 0.85, 28), XM.tire, base, x, 1.25, z, 0, Math.PI / 2);
      put(bk, new THREE.CylinderGeometry(0.8, 0.8, 0.88, 20), XM.chrome, base, x, 1.25, z, 0, Math.PI / 2);
    }
    for (const sz of [-1, 1]) { bx(bk, XM.head, base, 0.15, 0.35, 1.2, 8.08 * L / 16, 2.55, sz * (W / 2 - 0.9)); bx(bk, XM.tail, base, 0.15, 0.3, 1.3, -8.15 * L / 16, 3.0, sz * (W / 2 - 0.85)); }
    bx(bk, XM.black, base, 0.2, 0.6, W - 2.6, 8.1 * L / 16, 1.8, 0);       // grille
    bx(bk, F.dark, base, L * 0.62, 0.12, 0.25, -0.6, 5.62, -(W / 2 - 0.9)); bx(bk, F.dark, base, L * 0.62, 0.12, 0.25, -0.6, 5.62, W / 2 - 0.9);   // roof rails
  },

  // ---- as-built millwork: rift white-oak closet systems, local -z on the wall ----
  cab(bk, base, w, d, kind) {
    const bxo = (bk, base, w, h, d, x, y, z, r = 0) => bxf(bk, XM.oak, base, w, h, d, x, y, z);
    const H = kind === 'tall' ? 7.5 : 8.0, kick = 0.33, zf = d / 2;
    bx(bk, XM.shadow, base, w - 0.1, kick, d - 0.25, 0, 0, -0.12);                         // recessed toe kick
    bxo(bk, base, w, H - kick, 0.08, 0, kick, -d / 2 + 0.04);                       // back panel
    for (const s of [-1, 1]) bxo(bk, base, 0.08, H - kick, d, s * (w / 2 - 0.04), kick, 0);  // end panels
    bxo(bk, base, w, 0.08, d, 0, H - 0.08, 0); bxo(bk, base, w, 0.08, d, 0, kick, 0);
    const bays = Math.max(1, Math.round(w / 2.2)), bw = (w - 0.16) / bays;
    for (let i = 0; i < bays; i++) {
      const cx = -w / 2 + 0.08 + bw * (i + 0.5);
      if (i > 0) bxo(bk, base, 0.06, H - kick - 0.08, d - 0.1, cx - bw / 2, kick, -0.05);   // bay divider
      // pattern: closed doors at the ends, open hanging + shelving in between (what a real closet shows)
      const open = kind === 'ward' && bays >= 3 && i > 0 && i < bays - 1, shelves = open && i % 2 === 0;
      if (!open) {
        bx(bk, XM.shadow, base, bw - 0.02, H - kick - 0.12, 0.02, cx, kick + 0.04, zf - 0.07);       // reveal shadow
        bxo(bk, base, bw - 0.05, H - kick - 0.14, 0.07, cx, kick + 0.05, zf - 0.03, 0.01);
        const px = cx + (i % 2 ? -1 : 1) * (bw / 2 - 0.22);
        bx(bk, XM.brass, base, 0.05, 1.6, 0.05, px, 3.4, zf + 0.06); for (const yy of [3.5, 4.9]) bx(bk, XM.brass, base, 0.04, 0.04, 0.08, px, yy, zf + 0.01);
        if (kind === 'ward') bx(bk, XM.shadow, base, bw - 0.05, 0.02, 0.075, cx, 2.6, zf - 0.03);   // drawer / door split
      } else if (shelves) {
        for (let k = 0; k < 6; k++) { const yy = kick + 0.6 + k * 1.15; bxo(bk, base, bw - 0.08, 0.07, d - 0.15, cx, yy, -0.04);
          if (k < 5) for (let j = 0; j < 2; j++) { const cm = XM.cloth[(i * 3 + k * 2 + j) % 6]; bx(bk, cm, base, bw * 0.38, 0.35 + ((k + j) % 3) * 0.1, d * 0.6, cx + (j ? 1 : -1) * bw * 0.22, yy + 0.07, -0.05, 0.05); } }
        bx(bk, XM.glow, base, bw - 0.1, 0.03, 0.06, cx, H - 0.14, zf - 0.2);
      } else {
        for (const [ry, len] of [[6.7, 2.6], [3.6, 2.4]]) {                                        // double hang
          put(bk, new THREE.CylinderGeometry(0.035, 0.035, bw - 0.1, 10), XM.steel, base, cx, ry, -0.05, 0, 0, Math.PI / 2);
          const n = Math.max(3, Math.floor(bw / 0.28));
          for (let j = 0; j < n; j++) { const gx = cx - bw / 2 + 0.2 + j * (bw - 0.4) / (n - 1), cm = XM.cloth[(i + j * 5 + (ry > 5 ? 1 : 3)) % 6];
            bx(bk, cm, base, 0.12, len - (j % 3) * 0.25, d * 0.78, gx, ry - 0.1 - (len - (j % 3) * 0.25), -0.05, 0.05, ((j % 2) - 0.5) * 0.08); }
          if (ry > 5) bxo(bk, base, bw - 0.08, 0.07, d - 0.15, cx, 7.0, -0.04);
        }
        bx(bk, XM.glow, base, bw - 0.1, 0.03, 0.06, cx, H - 0.14, zf - 0.2);
      }
    }
  },
  // ---- curbless walk-in shower: tiled back wall, slate floor, linear drain, frameless glass ----
  shower(bk, base, w, d, gl = [true, true]) {
    const zb = -d / 2, H = 7.6;
    bxf(bk, XM.tileF, base, w, 0.06, d, 0, 0, 0);
    bx(bk, XM.steel, base, w - 0.5, 0.02, 0.14, 0, 0.06, zb + 0.35);                          // linear drain
    bxf(bk, XM.tileW, base, w, H, 0.06, 0, 0, zb + 0.03);                                       // back wall tile
    for (const s of [-1, 1]) if (!gl[s < 0 ? 0 : 1]) bxf(bk, XM.tileW, base, 0.06, H, d, s * (w / 2 - 0.03), 0, 0);
    // recessed niche + valve + rain head + hand shower on the back wall
    bx(bk, XM.shadow, base, 1.8, 1.0, 0.02, -w / 4, 4.0, zb + 0.07); bx(bk, F.marble, base, 1.8, 0.05, 0.12, -w / 4, 4.0, zb + 0.1);
    bx(bk, XM.glow, base, 1.7, 0.02, 0.05, -w / 4, 4.95, zb + 0.09);
    put(bk, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 28), XM.steel, base, w / 4, 3.8, zb + 0.08, 0, Math.PI / 2);
    bx(bk, XM.steel, base, 0.08, 0.08, 0.35, w / 4, 3.76, zb + 0.25);
    bx(bk, XM.steel, base, 0.06, 0.06, 1.4, 0, 7.15, zb + 0.75); cyl(bk, XM.steel, base, 0.55, 0.55, 0.05, 0, 7.05, zb + 1.45, 36);
    bx(bk, XM.steel, base, 0.05, 2.6, 0.05, w / 2 - 0.5, 3.2, zb + 0.1); bx(bk, XM.steel, base, 0.14, 0.7, 0.14, w / 2 - 0.5, 5.0, zb + 0.18, 0.05);
    if (w >= 4.5) bx(bk, F.marble, base, 1.6, 0.2, 1.3, -w / 2 + 0.85, 1.4, zb + 0.7);         // floating stone bench
    // glass: fixed panel + hinged door on the open front, return panels on open sides
    const G = (W, x, z, ry) => { bx(bk, XM.glass, base, W, 6.9, 0.04, x, 0.08, z, 0, ry); bx(bk, XM.glassEdge, base, W, 0.04, 0.045, x, 6.98, z, 0, ry); };
    const fx = w - 2.2; G(fx, -w / 2 + fx / 2, d / 2, 0); G(2.15, w / 2 - 1.1, d / 2 + 0.06, 0);
    bx(bk, XM.steel, base, 0.06, 1.6, 0.06, w / 2 - 2.0, 3.2, d / 2 + 0.16); for (const yy of [0.9, 6.0]) bx(bk, XM.steel, base, 0.12, 0.3, 0.1, w / 2 - 0.05, yy, d / 2 + 0.06);
    for (const s of [-1, 1]) if (gl[s < 0 ? 0 : 1]) { const b2 = base.clone().multiply(new THREE.Matrix4().makeTranslation(s * w / 2, 0, 0)); bx(bk, XM.glass, b2, 0.04, 6.9, d, 0, 0.08, 0); bx(bk, XM.glassEdge, b2, 0.045, 0.04, d, 0, 6.98, 0); }
  },
  // ---- freestanding soaking tub with floor-mount filler ----
  tub(bk, base, w, d) {
    const prof = [[0, 0.08], [0.78, 0.08], [0.88, 0.2], [0.95, 0.7], [1.0, 1.75], [0.96, 1.85], [0.9, 1.8], [0.86, 1.2], [0.74, 0.45], [0, 0.4]];
    lathe(bk, XM.porc, base, prof, w / 2, d / 2, 0, 0, 0.15, 48);
    lathe(bk, XM.water, base, [[0, 1.45], [0.87, 1.45]], w / 2, d / 2, 0, 0, 0.15, 48);
    bxf(bk, XM.tileW, base, w + 1.5, 7.6, 0.06, 0, 0, -d / 2 - 0.4);                           // tiled feature wall behind
    const fx = w / 2 + 0.45; cyl(bk, XM.steel, base, 0.07, 0.07, 3.1, fx, 0, 0.15, 14); cyl(bk, XM.steel, base, 0.22, 0.22, 0.05, fx, 0, 0.15, 20);
    put(bk, new THREE.TorusGeometry(0.35, 0.05, 8, 18, Math.PI), XM.steel, base, fx - 0.35, 3.1, 0.15);
    bx(bk, XM.steel, base, 0.08, 0.08, 0.08, fx - 0.7, 2.95, 0.15);
    bx(bk, XM.oak, base, 1.4, 0.08, 0.9, -w / 2 - 1.0, 1.4, 0.0); cyl(bk, XM.oak, base, 0.3, 0.35, 1.4, -w / 2 - 1.0, 0, 0.0, 16);   // teak stool
    bx(bk, XM.cloth[0], base, 0.9, 0.2, 0.6, -w / 2 - 1.0, 1.48, 0.0, 0.06);
  },
  // ---- wall-hung toilet with in-wall carrier and flush plate ----
  toilet(bk, base) {
    bx(bk, XM.porc, base, 1.2, 0.95, 1.1, 0, 0.95, -0.45, 0.25);
    lathe(bk, XM.porc, base, [[0, 0.95], [0.55, 0.95], [0.62, 1.3], [0.6, 1.36], [0, 1.36]], 1, 1.45, 0, 0, 0.15, 30);
    bx(bk, XM.porc, base, 1.25, 0.08, 1.85, 0, 1.36, -0.1, 0.04);
    bx(bk, XM.steel, base, 0.75, 0.5, 0.04, 0, 3.4, -1.0 + 0.02); bx(bk, XM.shadow, base, 0.02, 0.4, 0.05, 0, 3.45, -1.0 + 0.03);
    bx(bk, XM.steel, base, 0.06, 0.06, 0.5, 1.0, 2.3, -0.75);
    cyl(bk, XM.cloth[0], base, 0.22, 0.22, 0.4, 1.0, 2.25, -0.55, 18);
  },
  // ---- floating walnut vanity, honed stone top, vessel basins, wall faucets, lit mirrors ----
  vanity(bk, base, L, d, sinks = [0]) {
    const zb = -d / 2, top = 2.85;
    bx(bk, F.walnut, base, L, 1.55, d - 0.1, 0, top - 1.55 - 0.15, -0.05, 0.02);
    for (let i = 1; i < Math.round(L / 1.8); i++) bx(bk, XM.shadow, base, 0.02, 1.4, 0.02, -L / 2 + i * L / Math.round(L / 1.8), top - 1.62, d / 2 - 0.08);
    bx(bk, XM.shadow, base, L - 0.1, 0.02, 0.02, 0, top - 0.85, d / 2 - 0.08);
    bx(bk, XM.glow, base, L - 0.4, 0.03, d - 0.6, 0, top - 1.72, -0.05);                      // toe-light under
    bx(bk, F.marble, base, L + 0.05, 0.15, d, 0, top - 0.15, 0, 0.02);
    for (const u of sinks) {
      lathe(bk, XM.porc, base, [[0, 0], [0.4, 0], [0.6, 0.12], [0.68, 0.48], [0.64, 0.5], [0.58, 0.18], [0, 0.12]], 1, 0.82, u, top, 0.05, 32);
      bx(bk, XM.steel, base, 0.08, 0.08, 0.75, u, top + 0.95, zb + 0.4); cyl(bk, XM.steel, base, 0.07, 0.07, 0.06, u + 0.3, top + 1.0, zb + 0.05, 12);
      bx(bk, XM.mirror, base, 2.0, 2.9, 0.06, u, top + 1.35, zb + 0.05, 0.25);
      bx(bk, XM.glow, base, 2.1, 0.05, 0.03, u, top + 1.3, zb + 0.03);
      for (const s of [-1, 1]) { bx(bk, XM.brass, base, 0.12, 0.12, 0.25, u + s * 1.3, top + 2.8, zb + 0.12); cyl(bk, XM.brass, base, 0.1, 0.1, 0.08, u + s * 1.3, top + 2.4, zb + 0.28, 14); cyl(bk, XM.glow, base, 0.09, 0.09, 0.9, u + s * 1.3, top + 2.48, zb + 0.28, 14); cyl(bk, XM.brass, base, 0.1, 0.1, 0.08, u + s * 1.3, top + 3.38, zb + 0.28, 14); }
    }
  },
};
function buildItems(items, parent) {
  const bk = Bucket();
  for (const [typ, x, z, rot, w, d, ex] of items) {
    if (!KIT[typ]) continue;
    const base = new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(-rot));
    KIT[typ](bk, base, w, d, ex);
  }
  bk.forEach((arr, i) => {
    if (!arr.length) return;
    const g = mergeGeometries(arr.map(a => { for (const k of Object.keys(a.attributes)) if (!['position', 'normal', 'uv'].includes(k)) a.deleteAttribute(k); if (!a.attributes.uv) a.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(a.attributes.position.count * 2), 2)); return a; }), false);
    const m = new THREE.Mesh(g, MATS[i]); m.castShadow = MATS[i] !== XM.shade && MATS[i] !== F.tint; m.receiveShadow = true; parent.add(m);
  });
}
const LV = [];
for (const L of D.levels) {
  L.y = +L.y || 0; L.h = +L.h || 9; const grp = new THREE.Group(); grp.position.y = L.y; S.add(grp);
  const segs = [], floorMeshes = [];
  // floor slabs, 1 ft thick
  const FM = {oak: tmat(TX.oak, 0.55), concrete: tmat(TX.slab, 0.8), stone: tmat(TX.paver, 0.7), deck: tmat(TX.deck, 0.7)}, ceilG = Geo();
  for (const [poly, kind] of L.floors) { const holes = (L.holes || []).filter(h => pip(h[0][0], h[0][1], poly) && pip(h[2][0], h[2][1], poly)); const g = Geo(); prism(g, poly, -1, 0, null, {top: true, holes}); const fmsh = mesh(g, FM[kind] || FM.oak); grp.add(fmsh); floorMeshes.push(fmsh); prism(ceilG, poly, -1, 0, null, {top: false, bottom: true, sides: true, holes}); }
  grp.add(mesh(ceilG, tmat(TX.plaster, 0.9, {side: THREE.DoubleSide})));
  // interior walls (plan poche)
  const wg = Geo();
  for (const w of L.walls) { prism(wg, w, 0, L.h, null); for (let i = 0; i < w.length; i++) segs.push([...w[i], ...w[(i + 1) % w.length]]); }
  grp.add(mesh(wg, wallM));
  // concrete walls
  const cg = Geo();
  for (const [a, b] of L.solid) { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); prism(cg, boxPoly((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, len + 1.2, 1.2, -segRot(a, b)), 0, L.h, null, {top: true, sides: true}); segs.push([...a, ...b]); }
  if (cg.p.length) grp.add(mesh(cg, concM));
  // glass walls and glass railings with bronze frames
  const frames = [];
  const addGlass = (a, b, h, step) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), ang = segRot(a, b);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(len, h), glassM); g.position.set((a[0] + b[0]) / 2, h / 2, (a[1] + b[1]) / 2); g.rotation.y = ang; grp.add(g);
    segs.push([...a, ...b]);
    const n = Math.max(1, Math.round(len / step));
    for (let i = 0; i <= n; i++) frames.push([a[0] + dx * i / n, a[1] + dz * i / n, ang, 0.25, h, 0.35, h / 2]);
    for (const y of (step > 6 ? [h - 0.1] : [0.15, h - 0.2])) frames.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ang, len, 0.3, 0.4, y]);
  };
  for (const [a, b] of L.glass) addGlass(a, b, L.h, 5);
  for (const [a, b] of L.rail) addGlass(a, b, 3.5, 8);
  const fm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), frameM, frames.length), o3 = new THREE.Object3D();
  frames.forEach((f, i) => { o3.position.set(f[0], f[6], f[1]); o3.rotation.set(0, f[2], 0); o3.scale.set(f[3], f[4], f[5]); o3.updateMatrix(); fm.setMatrixAt(i, o3.matrix); });
  fm.castShadow = true; grp.add(fm);
  // furniture: modeled pieces + solids from the plan's furniture outlines
  const UG = FURN.map(() => Geo());
  for (const [x, z, y0, w, d, h, rot, ci] of L.boxes) prism(UG[ci] || UG[0], boxPoly(x, z, w, d, rot), y0, y0 + h, null, {top: true, bottom: y0 > 0.05, sides: true});
  for (const [poly, h, ci] of L.pieces) {
    if (ci === 2) { const c = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length], [0, 0]); prism(UG[0], poly.map(p => [c[0] + (p[0] - c[0]) * 1.03, c[1] + (p[1] - c[1]) * 1.03]), 0, 1.0, null); prism(UG[2], poly, 1.0, h, null); }
    else prism(UG[ci] || UG[0], poly, 0, h, null);
  }
  UG.forEach((g, i) => { if (g.p.length) grp.add(mesh(g, FURN[i])); });
  buildItems(L.items || [], grp);
  // labels
  const sprites = [];
  for (const [name, x, z] of L.labels) {
    const c = document.createElement('canvas'), ctx = c.getContext('2d'), fs = 44;
    ctx.font = `600 ${fs}px Inter, system-ui, sans-serif`; const w = Math.ceil(ctx.measureText(name).width) + 40;
    c.width = w; c.height = 76; ctx.font = `600 ${fs}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,253,249,0.93)'; ctx.beginPath(); ctx.roundRect(0, 0, w, 76, 38); ctx.fill();
    ctx.fillStyle = '#2b2622'; ctx.textBaseline = 'middle'; ctx.fillText(name, 20, 40);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({map: t, transparent: true}));
    s.userData.w = w / 76; s.position.set(x, 7.6, z); s.renderOrder = 10; grp.add(s); sprites.push(s);
  }
  LV.push({...L, grp, segs, sprites, floorMeshes});
}
// roofs: thin dark slab; soffit in cedar (Appel look) or plain plaster (neutral look)
const roofs = new THREE.Group(); S.add(roofs);
for (const r of D.roofs) {
  if (!Array.isArray(r.poly) || r.poly.length < 3) continue;
  const top = Geo(), bot = Geo(), t = +r.t || 1;
  prism(top, r.poly, r.y, r.y + t, null, {top: true, sides: true}); prism(bot, r.poly, r.y, r.y, null, {top: false, bottom: true, sides: false});
  roofs.add(mesh(top, tmat(TX.roof, 0.5, {metalness: 0.15, side: THREE.DoubleSide})), mesh(bot, APPEL ? tmat(TX.cedar, 0.75, {side: THREE.DoubleSide}) : tmat(TX.plaster, 0.9, {side: THREE.DoubleSide})));
}
// stairs: oak treads on a stepped stringer, from level `frm` (at end a) to level `to` (at end b), up or down
const STAIRS = D.stairs.filter(st => LV[st.frm] && LV[st.to] && st.frm !== st.to && Array.isArray(st.a) && Array.isArray(st.b));
for (const st of STAIRS) {
  const g = Geo(), rise = LV[st.to].y - LV[st.frm].y, n = Math.max(2, Math.round(Math.abs(rise) / 0.62)), w = +st.w || 3;
  const [ax, az] = st.a, [bx, bz] = st.b, len = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bz - az, bx - ax);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, y = (i + 1) * rise / n; // tread tops step from frm's floor to to's floor, up or down
    prism(g, boxPoly(ax + (bx - ax) * t, az + (bz - az) * t, len / n + 0.08, w, rot), y - 0.95, y, null, {top: true, bottom: true, sides: true});
  }
  const m = mesh(g, FURN[1]); LV[st.frm].grp.add(m); LV[st.frm].floorMeshes.push(m); LV[st.to].floorMeshes.push(m);
}
if (APPEL) {
  // distant ridgeline
  const N = 180, g = Geo(), h = a => 90 + 70 * Math.sin(a * 3 + 1) + 40 * Math.sin(a * 7.3) + 22 * Math.sin(a * 17.1 + 2) + 10 * Math.sin(a * 41);
  const lo = new THREE.Color(0.62, 0.66, 0.70), mid = new THREE.Color(0.70, 0.74, 0.78), snow = new THREE.Color(0.96, 0.97, 0.98), base = GROUND - 0.6;
  for (let i = 0; i < N; i++) {
    const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2, r = 1000, p = (a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
    const t0 = h(a0) + 50, t1 = h(a1) + 50, c0 = t0 > 185 ? snow : mid, c1 = t1 > 185 ? snow : mid;
    g.p.push(...p(a0, base), ...p(a1, base), ...p(a1, t1), ...p(a0, base), ...p(a1, t1), ...p(a0, t0));
    for (const c of [lo, lo, c1, lo, c1, c0]) g.c.push(c.r, c.g, c.b);
  }
  S.add(mesh(g, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide, fog: false}), false));
}
if (APPEL && Array.isArray(D.circle)) {
  // site planting: spruce and aspen groves, boulders, glass rail on the terrace (numbers from model.site)
  const KO = Array.isArray(SITE.keepOut) ? SITE.keepOut : [0, 0, 0, 0], CUT = +SITE.cut, HILL = +SITE.hill, CLIP = +SITE.clip;
  let sd = 11; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const spruceG = mergeGeometries([0, 1, 2, 3].map(i => new THREE.ConeGeometry(4.2 - i * 0.85, 7 - i * 0.6, 9).translate(0, 5 + i * 4.2, 0).toNonIndexed()));
  const trunkG = new THREE.CylinderGeometry(0.35, 0.5, 6, 6).translate(0, 3, 0);
  const aspenTrunk = new THREE.CylinderGeometry(0.28, 0.4, 24, 6).translate(0, 12, 0);
  const aspenLeaf = new THREE.IcosahedronGeometry(1, 1);
  const N1 = 90, N2 = 70, N3 = 45;
  const sp = new THREE.InstancedMesh(spruceG, mat(0x2f4a35, 0.95), N1), st = new THREE.InstancedMesh(trunkG, mat(0x4a3628, 1), N1);
  const at = new THREE.InstancedMesh(aspenTrunk, mat(0xe8e4da, 0.8), N2), al = new THREE.InstancedMesh(aspenLeaf, mat(0x9fb058, 0.9), N2 * 3);
  const bo = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), mat(0x9a948a, 1), N3);
  const o = new THREE.Object3D(); let k = 0;
  const spot = (rmin, rmax) => { for (let tries = 0; ; tries++) { const a = r() * Math.PI * 2, d = cr + rmin + r() * (rmax - rmin), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (tries < 200 && z > KO[2] && z < KO[3] && x > KO[0] && x < KO[1]) continue; return [x, z, z < CUT ? HILL : GROUND]; } };
  for (let i = 0; i < N1; i++) { const [x, z, y] = spot(25, 320), s = 0.8 + r() * 0.9; o.position.set(x, y, z); o.rotation.set(0, r() * 6, 0); o.scale.set(s, s * (0.9 + r() * 0.5), s); o.updateMatrix(); sp.setMatrixAt(i, o.matrix); st.setMatrixAt(i, o.matrix); }
  for (let i = 0; i < N2; i++) { const [x, z, y] = spot(15, 200), s = 0.7 + r() * 0.6; o.position.set(x, y, z); o.rotation.set(0, 0, (r() - 0.5) * 0.08); o.scale.set(s, s, s); o.updateMatrix(); at.setMatrixAt(i, o.matrix);
    for (let j = 0; j < 3; j++) { o.position.set(x + (r() - 0.5) * 4 * s, y + (17 + j * 4 + r() * 2) * s, z + (r() - 0.5) * 4 * s); o.rotation.set(0, 0, 0); o.scale.set(3.2 * s, 4.2 * s, 3.2 * s); o.updateMatrix(); al.setMatrixAt(k++, o.matrix); } }
  for (let i = 0; i < N3; i++) { const [x, z, y] = spot(4, 120), s = 1.5 + r() * 3.5; o.position.set(x, y + s * 0.3, z); o.rotation.set(r() * 3, r() * 3, r() * 3); o.scale.set(s * 1.3, s * 0.8, s); o.updateMatrix(); bo.setMatrixAt(i, o.matrix); }
  for (const m of [sp, st, at, al, bo]) { m.castShadow = true; m.receiveShadow = true; S.add(m); }
  // glass guardrail along the terrace edge (not along the clipped hillside side)
  const fr = [];
  for (let i = 0; i < terr.length; i++) {
    const a = terr[i], b = terr[(i + 1) % terr.length];
    if (a[1] <= CLIP + 0.1 && b[1] <= CLIP + 0.1) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = segRot(a, b);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(len, 3.4), glassM); g.position.set((a[0] + b[0]) / 2, -0.25 + 1.7, (a[1] + b[1]) / 2); g.rotation.y = ang; terrace.add(g);
    fr.push([a[0], a[1], ang]);
  }
  const fm2 = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 3.6, 0.2), frameM, fr.length);
  fr.forEach(([x, z, ang], i) => { o.position.set(x, 1.55, z); o.rotation.set(0, ang, 0); o.scale.set(1, 1, 1); o.updateMatrix(); fm2.setMatrixAt(i, o.matrix); });
  terrace.add(fm2);
}

// state & UI ----------------------------------------------------------------
// Levels in height order for the buttons and PageUp/PageDown; the start level is model.startLevel, else the level nearest y=0.
const ORDER = LV.map((L, i) => i).sort((a, b) => LV[a].y - LV[b].y);
let START = LV.findIndex(L => L.name === D.startLevel);
if (START < 0) START = ORDER.reduce((best, i) => Math.abs(LV[i].y) < Math.abs(LV[best].y) ? i : best, ORDER[0]);
const startAt = i => {
  const s = D.starts[LV[i].name]; if (Array.isArray(s)) return s;
  const f = LV[i].floors[0]; if (!f) return [(hb[0] + hb[2]) / 2, (hb[1] + hb[3]) / 2];
  const p = f[0]; return [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];
};
const WHOLE = -1;
let mode = 'walk', cur = START, show = START, yaw = 0, pitch = 0, yawT = 0, pitchT = 0;
const P = new THREE.Vector3(startAt(START)[0], 0, startAt(START)[1]);
const span = Math.max(40, hb[2] - hb[0], hb[3] - hb[1]);
const vel = new THREE.Vector2(), orb = {th: 0.5, ph: 0.85, r: span * 1.6, tx: P.x, tz: P.z, thT: 0.5, phT: 0.85, rT: span * 1.6};
const RMIN = Math.max(25, span * 0.4), RMAX = Math.max(200, span * 5);
let target = null, stall = 0, onSt = null;
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (/Key[WASD]|Arrow/.test(e.code)) target = null; });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
// spatial hash of wall segments per level, for smooth sliding collision
for (const L of LV) {
  L.grid = new Map();
  L.segs.forEach((s, i) => { const x0 = Math.floor(Math.min(s[0], s[2]) / 8), x1 = Math.floor(Math.max(s[0], s[2]) / 8), z0 = Math.floor(Math.min(s[1], s[3]) / 8), z1 = Math.floor(Math.max(s[1], s[3]) / 8);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const k = gx + ',' + gz; if (!L.grid.has(k)) L.grid.set(k, []); L.grid.get(k).push(i); } });
}
function near(x, z) { const L = LV[cur], gx = Math.floor(x / 8), gz = Math.floor(z / 8), out = new Set();
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of L.grid.get((gx + a) + ',' + (gz + b)) || []) out.add(i); return [...out].map(i => L.segs[i]); }
function collide(x, z) {
  const ss = near(x, z);
  for (let it = 0; it < 3; it++) for (const [ax, az, bx2, bz] of ss) {
    const dx = bx2 - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / L2; t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx, pz = az + t * dz, ex = x - px, ez = z - pz, d = Math.hypot(ex, ez);
    if (d < RAD && d > 1e-6) { x = px + ex / d * RAD; z = pz + ez / d * RAD; }
  }
  return [x, z];
}
function moveBy(dx, dz) {   // sub-stepped so you never tunnel through thin walls
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.35));
  for (let i = 0; i < n; i++) { const [x, z] = collide(P.x + dx / n, P.z + dz / n); P.x = x; P.z = z; }
}
const joy = document.getElementById('joy'), knob = joy.firstElementChild;
let jv = {x: 0, y: 0}, jid = null;
joy.addEventListener('pointerdown', e => { e.stopPropagation(); jid = e.pointerId; joy.setPointerCapture(jid); target = null; moveJoy(e); });
joy.addEventListener('pointermove', e => { if (e.pointerId === jid) moveJoy(e); });
const endJoy = e => { if (e.pointerId === jid) { jid = null; jv = {x: 0, y: 0}; knob.style.transform = ''; } };
joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
function moveJoy(e) {
  const r = joy.getBoundingClientRect(), half = r.width / 2, reach = half * 0.8; let x = (e.clientX - r.left - half) / reach, y = (e.clientY - r.top - half) / reach;
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } if (m < 0.12) { x = 0; y = 0; }
  jv = {x, y}; knob.style.transform = `translate(${x * half * 0.58}px,${y * half * 0.58}px)`;
}
// look by dragging (mouse or finger), tap/click the floor to walk there
const ptrs = new Map(); let downAt = null;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY}); downAt = {x: e.clientX, y: e.clientY, t: performance.now()}; });
cv.addEventListener('pointermove', e => {
  const prev = ptrs.get(e.pointerId); if (!prev) return;
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y);
    prev.x = e.clientX; prev.y = e.clientY; const [c, d] = [...ptrs.values()], d1 = Math.hypot(c.x - d.x, c.y - d.y);
    if (mode === 'doll') orb.rT = Math.max(RMIN, Math.min(RMAX, orb.rT * d0 / (d1 || 1)));
    downAt = null; return;
  }
  const k = (isTouch ? 0.0055 : 0.0042) * (70 / cam.fov);
  if (mode === 'walk') { yawT += dx * k; pitchT = Math.max(-1.2, Math.min(1.2, pitchT + dy * k)); }
  else { orb.thT -= dx * 0.006; orb.phT = Math.max(0.15, Math.min(1.45, orb.phT - dy * 0.006)); }
  prev.x = e.clientX; prev.y = e.clientY;
});
const ray = new THREE.Raycaster(), marker = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.8, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0xb5562b, transparent: true, opacity: 0.9, depthTest: false}));
marker.renderOrder = 20; marker.visible = false; S.add(marker);
cv.addEventListener('pointerup', e => {
  ptrs.delete(e.pointerId);
  if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 7 || performance.now() - downAt.t > 450) return;
  const r = cv.getBoundingClientRect(), ndc = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, cam);
  if (mode === 'doll') {
    const lv = show === WHOLE ? START : show, hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -LV[lv].y), hit)) { cur = lv; onSt = null; P.x = hit.x; P.z = hit.z; moveBy(0, 0); setMode('walk'); }
    return;
  }
  const hits = ray.intersectObjects(LV[cur].floorMeshes.concat(terraceTop ? [terraceTop] : []), false).filter(h => h.distance < 120);
  if (hits.length && hits[0].face && hits[0].face.normal.y > 0.5) { target = new THREE.Vector2(hits[0].point.x, hits[0].point.z); stall = 0; marker.position.set(target.x, hits[0].point.y + 0.05, target.y); marker.visible = true; }
});
cv.addEventListener('pointercancel', e => ptrs.delete(e.pointerId));
cv.addEventListener('wheel', e => { e.preventDefault(); if (mode === 'doll') orb.rT = Math.max(RMIN, Math.min(RMAX, orb.rT * (1 + e.deltaY * 0.001))); else cam.fov = Math.max(45, Math.min(85, cam.fov + e.deltaY * 0.03)), cam.updateProjectionMatrix(); }, {passive: false});

// level buttons, built from the data (highest level first, then "Whole")
const bW = document.getElementById('bWalk'), bD = document.getElementById('bDoll'), bar = document.getElementById('lvbar');
for (const i of [...ORDER].reverse().concat([WHOLE])) {
  const b = document.createElement('button'); b.type = 'button'; b.dataset.lv = String(i);
  b.textContent = i === WHOLE ? w('whole') : LV[i].name; bar.appendChild(b);
}
const lvBtns = [...bar.querySelectorAll('[data-lv]')];
function apply() {
  bW.classList.toggle('on', mode === 'walk'); bD.classList.toggle('on', mode === 'doll');
  bW.setAttribute('aria-pressed', String(mode === 'walk')); bD.setAttribute('aria-pressed', String(mode === 'doll'));
  joy.style.visibility = mode === 'walk' ? '' : 'hidden';
  const sel = mode === 'walk' ? cur : show;
  lvBtns.forEach(b => { const on = +b.dataset.lv === sel; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  const all = mode === 'walk' || show === WHOLE;
  LV.forEach(L => { L.grp.visible = all || L.y <= LV[show].y + 0.01; L.sprites.forEach(s => s.visible = false); });
  roofs.visible = all; terrace.visible = all || LV[show].y >= -1;
}
function setMode(m) { mode = m; target = null; marker.visible = false; if (m === 'doll') { show = cur; orb.tx = P.x; orb.tz = P.z; } apply(); }
function goLevel(i) {
  if (mode === 'doll') { show = i; apply(); return; }
  if (i === WHOLE) i = START;
  const keep = LV[i].floors.some(([poly]) => pip(P.x, P.z, poly));
  cur = i; onSt = null; target = null; marker.visible = false; if (!keep) { const s = startAt(i); P.x = s[0]; P.z = s[1]; }
  moveBy(0, 0); apply();
}
lvBtns.forEach(b => b.onclick = () => goLevel(+b.dataset.lv));
const stepLevel = d => { const base = mode === 'walk' ? cur : (show === WHOLE ? START : show), k = ORDER.indexOf(base) + d; if (k >= 0 && k < ORDER.length) goLevel(ORDER[k]); };
addEventListener('keydown', e => { if (e.code === 'PageUp' || e.code === 'KeyE') stepLevel(1); if (e.code === 'PageDown' || e.code === 'KeyQ') stepLevel(-1); });
bW.onclick = () => setMode('walk'); bD.onclick = () => setMode('doll');
const help = document.getElementById('help');
document.getElementById('bHelp').onclick = () => { help.hidden = false; };
document.getElementById('go').onclick = () => { help.hidden = true; cur = START; onSt = null; const s = startAt(START); P.set(s[0], 0, s[1]); yaw = yawT = 0; pitch = pitchT = 0; setMode('walk'); };

// minimap -------------------------------------------------------------------
const mc = document.getElementById('map'), mx = mc.getContext('2d');
let bb = [1e9, 1e9, -1e9, -1e9];
for (const L of D.levels) for (const [poly] of L.floors) for (const p of poly) { bb[0] = Math.min(bb[0], p[0]); bb[1] = Math.min(bb[1], p[1]); bb[2] = Math.max(bb[2], p[0]); bb[3] = Math.max(bb[3], p[1]); }
if (bb[0] > bb[2]) bb = hb.slice();
const mapXf = () => {
  const w2 = mc.clientWidth, h = mc.clientHeight, pad = 10, sc = Math.min((w2 - 2 * pad) / Math.max(1, bb[2] - bb[0]), (h - 2 * pad) / Math.max(1, bb[3] - bb[1]));
  return {w: w2, h, sc, ox: pad + ((w2 - 2 * pad) - (bb[2] - bb[0]) * sc) / 2 - bb[0] * sc, oy: pad + ((h - 2 * pad) - (bb[3] - bb[1]) * sc) / 2 - bb[1] * sc};
};
function drawMap() {
  const {w: mw, h, sc, ox, oy} = mapXf(), dpr = Math.min(devicePixelRatio, 2);
  if (!mw || !h) return;
  if (mc.width !== Math.round(mw * dpr)) { mc.width = Math.round(mw * dpr); mc.height = Math.round(h * dpr); }
  mx.setTransform(dpr, 0, 0, dpr, 0, 0); mx.clearRect(0, 0, mw, h);
  const T = (x, z) => [ox + x * sc, oy + z * sc], L = LV[mode === 'walk' ? cur : (show === WHOLE ? START : show)];
  const poly = (pts, fill) => { mx.beginPath(); pts.forEach((p, i) => mx[i ? 'lineTo' : 'moveTo'](...T(p[0], p[1]))); mx.closePath(); mx.fillStyle = fill; mx.fill(); };
  for (const [p, k] of L.floors) poly(p, k === 'oak' ? '#ead6b8' : k === 'deck' ? '#dcc6a8' : '#e0dbd3');
  for (const wl of L.walls) poly(wl, '#5c5249');
  const line = (lst, c, wd) => { mx.strokeStyle = c; mx.lineWidth = wd; for (const [a, b] of lst) { mx.beginPath(); mx.moveTo(...T(...a)); mx.lineTo(...T(...b)); mx.stroke(); } };
  line(L.solid, '#8c857b', 2.5); line(L.glass, '#6aa3b8', 2); line(L.rail, '#6aa3b8', 1);
  mx.fillStyle = '#6d6259'; mx.font = '600 11px Inter, system-ui, sans-serif'; mx.fillText(w('mapTap', {level: L.name}), 8, h - 8);
  if (mode === 'walk') {
    if (target) { const [tx, tz] = T(target.x, target.y); mx.strokeStyle = '#b5562b'; mx.lineWidth = 1.5; mx.beginPath(); mx.arc(tx, tz, 4, 0, 7); mx.stroke(); }
    const [px, pz] = T(P.x, P.z);
    mx.fillStyle = 'rgba(181,86,43,.25)'; mx.beginPath(); mx.moveTo(px, pz); mx.arc(px, pz, 20, -Math.PI / 2 - yaw - 0.6, -Math.PI / 2 - yaw + 0.6); mx.closePath(); mx.fill();
    mx.fillStyle = '#b5562b'; mx.beginPath(); mx.arc(px, pz, 4.5, 0, 7); mx.fill(); mx.strokeStyle = '#fff'; mx.lineWidth = 1.5; mx.stroke();
  }
}
mc.addEventListener('pointerdown', e => {
  e.stopPropagation();
  const {sc, ox, oy} = mapXf(), r = mc.getBoundingClientRect();
  if (mode === 'doll') cur = show === WHOLE ? START : show;
  onSt = null; P.x = (e.clientX - r.left - ox) / sc; P.z = (e.clientY - r.top - oy) / sc; moveBy(0, 0); setMode('walk');
});

const roomEl = document.getElementById('room');
function nearestRoom() {
  let best = null, bd = 1e9;
  for (const [n, x, z] of LV[cur].labels) { const d = Math.hypot(P.x - x, P.z - z); if (d < bd) { bd = d; best = n; } }
  return w('inRoom', {level: LV[cur].name, room: bd < 26 ? best : w('outside')});
}
// stairs: you step onto a stair at your own level's end, ride it, and arrive at the other level at the far end
function stairAt(st) {
  const [ax, az] = st.a, [bx2, bz] = st.b, dx = bx2 - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
  return {t: ((P.x - ax) * dx + (P.z - az) * dz) / L2, perp: Math.abs((P.x - ax) * dz - (P.z - az) * dx) / Math.sqrt(L2)};
}
const onStairY = (st, t) => LV[st.frm].y + Math.max(0, Math.min(1, t)) * (LV[st.to].y - LV[st.frm].y);
function stairEye() {
  if (onSt) {
    const {t, perp} = stairAt(onSt);
    if (perp > (+onSt.w || 3) / 2 + 0.6 || t < -0.05 || t > 1.05) onSt = null;
    else {
      if (cur === onSt.frm && t > 0.96) { cur = onSt.to; apply(); } else if (cur === onSt.to && t < 0.04) { cur = onSt.frm; apply(); }
      return onStairY(onSt, t);
    }
  }
  // stacked flights can start at the same spot (a switchback): then the one going up wins, as in the original artifact
  let best = null, bt = 0, by = -1e9;
  for (const st of STAIRS) {
    if (st.frm !== cur && st.to !== cur) continue;
    const {t, perp} = stairAt(st), u = st.frm === cur ? t : 1 - t, oy = LV[st.frm === cur ? st.to : st.frm].y;
    if (perp <= (+st.w || 3) / 2 + 0.3 && u >= 0 && u < 0.2 && oy > by) { best = st; bt = t; by = oy; }
  }
  if (best) { onSt = best; return onStairY(best, bt); }
  return LV[cur].y;
}
function resize() { const w2 = innerWidth, h = innerHeight; R.setSize(w2, h, false); cam.aspect = w2 / h; cam.fov = w2 < h ? 78 : 70; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize(); apply();
const clock = new THREE.Clock(); let lastRoom = '', camY = LV[START].y + EYE;
const ld = document.getElementById('load'); if (ld) ld.remove();
document.body.dataset.ready = '1';
R.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (mode === 'walk') {
    let f = 0, s = 0;
    if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyD) s += 1; if (keys.KeyA) s -= 1;
    if (keys.ArrowLeft) yawT += 1.6 * dt; if (keys.ArrowRight) yawT -= 1.6 * dt;
    f -= jv.y; s += jv.x;
    const run = keys.ShiftLeft || keys.ShiftRight ? 2 : 1, spd = 6.5 * run;
    let vx = (-Math.sin(yaw) * f + Math.cos(yaw) * s) * spd, vz = (-Math.cos(yaw) * f - Math.sin(yaw) * s) * spd;
    if (target && !f && !s) {
      const dx = target.x - P.x, dz = target.y - P.z, d = Math.hypot(dx, dz);
      if (d < 0.6 || stall > 0.6) { target = null; marker.visible = false; }
      else { const v = Math.min(spd, d * 2.5); vx = dx / d * v; vz = dz / d * v;
        const want = Math.atan2(-dx, -dz); let dy = want - yawT; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (d > 3) yawT += dy * Math.min(1, dt * 2.5); }
    }
    const a = 1 - Math.exp(-dt * 9); vel.x += (vx - vel.x) * a; vel.y += (vz - vel.y) * a;
    if (vel.lengthSq() > 1e-4) { const ox = P.x, oz = P.z; moveBy(vel.x * dt, vel.y * dt); const moved = Math.hypot(P.x - ox, P.z - oz); stall = target && moved < vel.length() * dt * 0.25 ? stall + dt : 0; }
    marker.material.opacity = 0.6 + 0.3 * Math.sin(performance.now() / 160);
    const eyeY = stairEye();
    const sm = 1 - Math.exp(-dt * 14);
    yaw += (yawT - yaw) * sm; pitch += (pitchT - pitch) * sm;
    camY += (eyeY + EYE - camY) * Math.min(1, dt * 10);
    const bob = Math.sin(performance.now() / 170) * 0.04 * Math.min(1, vel.length() / 6);
    cam.position.set(P.x, camY + bob, P.z); cam.rotation.set(pitch, yaw, 0, 'YXZ');
    for (const s2 of LV[cur].sprites) { const d = Math.hypot(s2.position.x - P.x, s2.position.z - P.z); const k = Math.min(1.0, Math.max(0.55, d * 0.05));
      s2.scale.set(s2.userData.w * k, k, 1); s2.position.y = 7.4; s2.visible = d < 22 && d > 2.5; s2.material.opacity = Math.max(0, Math.min(1, (22 - d) / 8)); }
  } else {
    const sm = 1 - Math.exp(-dt * 8); orb.th += (orb.thT - orb.th) * sm; orb.ph += (orb.phT - orb.ph) * sm; orb.r += (orb.rT - orb.r) * sm;
    const lvY = show === WHOLE ? LV[START].y : LV[show].y, t = new THREE.Vector3(orb.tx, lvY, orb.tz);
    cam.position.set(t.x + orb.r * Math.sin(orb.ph) * Math.sin(orb.th), lvY + orb.r * Math.cos(orb.ph), t.z + orb.r * Math.sin(orb.ph) * Math.cos(orb.th));
    cam.lookAt(t);
    if (show !== WHOLE) for (const s2 of LV[show].sprites) { const k = orb.r * 0.022; s2.scale.set(s2.userData.w * k, k, 1); s2.position.y = LV[show].h + 2; s2.visible = true; s2.material.opacity = 1; }
  }
  const rm = mode === 'walk' ? nearestRoom() : (show === WHOLE ? w('wholeOrbit') : w('levelOrbit', {level: LV[show].name}));
  if (rm !== lastRoom) { roomEl.textContent = rm; lastRoom = rm; }
  drawMap(); R.render(S, cam);
});
}
