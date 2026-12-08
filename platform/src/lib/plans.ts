"use client";
// Plans viewer and markup (migration 0029, plan docs/plans/messaging-and-plan-markup.md §6–§8): the browser side.
// A plan set is a PDF attached to a Hub document. Our staff "prepare" it once: pdf.js draws each page in the browser,
// and a picture of each page (a 400 px thumbnail and a ~2400 px preview) goes into hub-files with their own login;
// plan_sheets_save indexes them. Everyone who can see the sheet then opens those pictures; at high zoom the viewer
// draws the visible part again from the PDF itself, so the lines stay sharp.
// Markups are lists of shapes whose points are fractions (0–1) of the page, so they fit any picture size.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

export type Sheet = {
  id: string; doc: string; file: string; page: number; sheetNo: string | null; title: string | null;
  width: number; height: number; rotation: number; thumb: string | null; preview: string | null;
};
export type ShapeKind = "pen" | "line" | "arrow" | "rect" | "ellipse" | "cloud" | "text" | "highlight";
export type Shape = { t: ShapeKind; p: [number, number][]; c?: string; w?: number; s?: string };
export type Markup = { id: string; by: string; mine: boolean; shapes: Shape[]; note: string; scope: "mine" | "team" | "published"; snapshot: string | null; rfi: string | null; at: string };
export type PlanSet = { doc: string; title: string; rev: string; pdfs: { id: string; name: string }[] };

// The tools people see, and what the database stores for each (private.markup_shapes_ok: circle is "ellipse",
// box is "rect").
export const TOOLS = [
  { id: "cloud", shape: "cloud" }, { id: "circle", shape: "ellipse" }, { id: "arrow", shape: "arrow" }, { id: "pen", shape: "pen" },
  { id: "box", shape: "rect" }, { id: "text", shape: "text" }, { id: "highlight", shape: "highlight" },
] as const;
export type ToolId = (typeof TOOLS)[number]["id"];
export const COLORS = ["#e5484d", "#f59f00", "#2f9e44", "#1c7ed6", "#7048e8", "#111111"] as const;
export const WIDTHS = [2, 4, 8] as const;

// The drawing space: 1000 units wide, as tall as the page is (R = height / width).
export const UNITS = 1000;
const X = (x: number) => x * UNITS;
const Y = (y: number, r: number) => y * UNITS * r;
const f = (n: number) => Math.round(n * 10) / 10;

export type Drawn = { d: string; stroke: string; width: number; opacity: number; fill?: string; text?: { x: number; y: number; size: number; s: string } };

// One shape → an SVG path (also used for the snapshot through Path2D, so screen and picture match).
export function drawShape(sh: Shape, r: number): Drawn {
  const c = sh.c ?? COLORS[0], w = sh.w ?? 4, pts = sh.p.map(([x, y]) => [X(x), Y(y, r)] as const);
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const line = (q: readonly (readonly [number, number])[]) => q.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("");
  switch (sh.t) {
    case "pen": return { d: line(pts), stroke: c, width: w, opacity: 1 };
    case "highlight": return { d: line(pts), stroke: c, width: w * 6, opacity: 0.35 };
    case "line": return { d: line([a, b]), stroke: c, width: w, opacity: 1 };
    case "arrow": {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.max(14, w * 5);
      const h1 = [b[0] - L * Math.cos(ang - 0.45), b[1] - L * Math.sin(ang - 0.45)], h2 = [b[0] - L * Math.cos(ang + 0.45), b[1] - L * Math.sin(ang + 0.45)];
      return { d: `${line([a, b])}M${f(h1[0])} ${f(h1[1])}L${f(b[0])} ${f(b[1])}L${f(h2[0])} ${f(h2[1])}`, stroke: c, width: w, opacity: 1 };
    }
    case "rect": {
      const [x0, y0, x1, y1] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      return { d: `M${f(x0)} ${f(y0)}H${f(x1)}V${f(y1)}H${f(x0)}Z`, stroke: c, width: w, opacity: 1 };
    }
    case "ellipse": {
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, rx = Math.max(1, Math.abs(b[0] - a[0]) / 2), ry = Math.max(1, Math.abs(b[1] - a[1]) / 2);
      return { d: `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`, stroke: c, width: w, opacity: 1 };
    }
    case "cloud": {
      // scallops along the box, clockwise, each bulging outward
      const [x0, y0, x1, y1] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      const step = Math.min(40, Math.max(10, Math.min(x1 - x0, y1 - y0) / 4));
      const corners: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
      let d = `M${f(x0)} ${f(y0)}`;
      for (let i = 0; i < 4; i++) {
        const [p, q] = [corners[i], corners[i + 1]], len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(len / step));
        for (let k = 1; k <= n; k++) {
          const x = p[0] + ((q[0] - p[0]) * k) / n, y = p[1] + ((q[1] - p[1]) * k) / n, rr = len / n / 2;
          d += `A${f(rr)} ${f(rr)} 0 0 1 ${f(x)} ${f(y)}`;
        }
      }
      return { d: d + "Z", stroke: c, width: w, opacity: 1 };
    }
    case "text": {
      const size = 16 + w * 4;
      return { d: "", stroke: c, width: 0, opacity: 1, text: { x: a[0], y: a[1], size, s: sh.s ?? "" } };
    }
  }
}

// ---------- pdf.js, loaded only when a plan set is prepared or someone zooms in close ----------
type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfjsP: Promise<PdfJs> | null = null;
export function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjsP) {
    pdfjsP = import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
      // the worker comes from this site (CSP worker-src 'self'), bundled with the page
      if (!m.GlobalWorkerOptions.workerPort) {
        m.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
      }
      return m;
    });
  }
  return pdfjsP;
}
const docs = new Map<string, Promise<PDFDocumentProxy>>();
// A plan set's PDF, opened through /_blob with the person's own rights (guests: ?p=<project>).
export function openPdf(file: string, project: string): Promise<PDFDocumentProxy> {
  let d = docs.get(file);
  if (!d) {
    d = (async () => {
      const res = await fetch(`/_blob/${file}?p=${encodeURIComponent(project)}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error("pdf");
      const data = new Uint8Array(await res.arrayBuffer());
      const pdfjs = await loadPdfJs();
      return pdfjs.getDocument({ data, isEvalSupported: false, enableXfa: false }).promise;
    })();
    d.catch(() => docs.delete(file));
    docs.set(file, d);
  }
  return d;
}

// "A-101", "S2.1", "E-3.04A": a likely sheet number among the words in the lower right of the page (title block).
const SHEET_NO = /^[A-Z]{1,3}[-.]?\d{1,3}(?:\.\d{1,3})?[A-Z]?$/;
export async function guessSheetNo(page: import("pdfjs-dist/legacy/build/pdf.mjs").PDFPageProxy): Promise<string | null> {
  try {
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    let best: { s: string; h: number } | null = null;
    for (const it of tc.items) {
      if (!("str" in it)) continue;
      const s = it.str.trim();
      if (!SHEET_NO.test(s)) continue;
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      if (x < vp.width * 0.6 || y < vp.height * 0.6) continue;
      const h = Math.hypot(it.transform[2], it.transform[3]);
      if (!best || h > best.h) best = { s, h };
    }
    return best?.s ?? null;
  } catch { return null; }
}

const toBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));
// WebP where the browser makes it (Safari returns PNG for an unknown type): fall back to JPEG.
export async function pictureOf(c: HTMLCanvasElement, q = 0.82): Promise<{ blob: Blob; type: string } | null> {
  const w = await toBlob(c, "image/webp", q);
  if (w && w.type === "image/webp") return { blob: w, type: "image/webp" };
  const j = await toBlob(c, "image/jpeg", q);
  return j ? { blob: j, type: "image/jpeg" } : null;
}

// Staff upload of a sheet picture through the Hub's upload route (money:false so field staff and guests may see it).
export async function hubUpload(blob: Blob, name: string, type: string): Promise<string | null> {
  const r = await fetch("/api/hub/upload", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, type, size: blob.size, money: false }) });
  if (!r.ok) return null;
  const j = (await r.json()) as { id?: string; url?: string };
  if (!j.id || !j.url) return null;
  const put = await fetch(j.url, { method: "PUT", headers: { "content-type": type, "x-upsert": "false" }, body: blob });
  if (!put.ok) return null;
  const done = await fetch("/api/hub/upload", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ done: j.id }) });
  return done.ok ? j.id : null;
}

// The marked-up picture: the part of the sheet around the drawing, with the drawing on it (max 1600 px).
export async function snapshot(sheet: Sheet, project: string, shapes: Shape[]): Promise<{ blob: Blob; type: string } | null> {
  if (!sheet.preview) return null;
  const r = sheet.height / sheet.width;
  const res = await fetch(`/_blob/${sheet.preview}?p=${encodeURIComponent(project)}`, { credentials: "same-origin" }).catch(() => null);
  if (!res?.ok) return null;
  const bmp = await createImageBitmap(await res.blob());
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of shapes) for (const [x, y] of s.p) {
    x0 = Math.min(x0, X(x)); x1 = Math.max(x1, X(x)); y0 = Math.min(y0, Y(y, r)); y1 = Math.max(y1, Y(y, r));
    if (s.t === "text") { x1 = Math.max(x1, X(x) + (s.s ?? "").length * (16 + (s.w ?? 4) * 4) * 0.6); y0 = Math.min(y0, Y(y, r) - 40); }
  }
  const pad = 80, minW = 400, minH = 300;
  if (x1 - x0 < minW) { const m = (x0 + x1) / 2; x0 = m - minW / 2; x1 = m + minW / 2; }
  if (y1 - y0 < minH) { const m = (y0 + y1) / 2; y0 = m - minH / 2; y1 = m + minH / 2; }
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(UNITS, x1 + pad); y1 = Math.min(UNITS * r, y1 + pad);
  const k = bmp.width / UNITS;                   // picture px per drawing unit
  const out = Math.min(1, 1600 / Math.max((x1 - x0) * k, (y1 - y0) * k)) * k;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round((x1 - x0) * out)); c.height = Math.max(1, Math.round((y1 - y0) * out));
  const g = c.getContext("2d"); if (!g) return null;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, 0, 0, c.width, c.height); bmp.close();
  g.setTransform(out, 0, 0, out, -x0 * out, -y0 * out);
  g.lineCap = "round"; g.lineJoin = "round";
  for (const s of shapes) {
    const d = drawShape(s, r);
    g.globalAlpha = d.opacity;
    if (d.text) { g.fillStyle = d.stroke; g.font = `600 ${d.text.size}px system-ui, sans-serif`; g.fillText(d.text.s, d.text.x, d.text.y); continue; }
    g.strokeStyle = d.stroke; g.lineWidth = d.width; g.lineCap = s.t === "highlight" ? "butt" : "round"; g.stroke(new Path2D(d.d));
  }
  g.globalAlpha = 1;
  return pictureOf(c, 0.85);
}

// Store the marked-up picture: register (plan_markup_snapshot), upload with the person's own login (hub-files
// storage rule: the file they registered), confirm (plan_markup_snapshot_done).
export async function saveSnapshot(sb: SupabaseClient, markup: string, pic: { blob: Blob; type: string }): Promise<boolean> {
  const { data, error } = await sb.rpc("plan_markup_snapshot", { p_markup: markup, p_type: pic.type, p_size: pic.blob.size });
  const reg = data as { company?: string; id?: string } | null;
  if (error || !reg?.company || !reg.id) return false;
  const up = await sb.storage.from("hub-files").upload(`${reg.company}/${reg.id}`, pic.blob, { contentType: pic.type, upsert: false });
  if (up.error) return false;
  const done = await sb.rpc("plan_markup_snapshot_done", { p_markup: markup, p_file: reg.id });
  return !done.error;
}

export const sheetLabel = (s: Pick<Sheet, "sheetNo" | "page">) => s.sheetNo ?? `p. ${s.page}`;
