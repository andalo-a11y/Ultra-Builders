"use client";
// Plans viewer and markup (migration 0029; plan docs/plans/messaging-and-plan-markup.md §6–§8), phone first.
// Sheets: swipe left/right, pinch or wheel to zoom, double-tap to fit. Markup: cloud, circle, arrow, pen, box, text,
// highlight in 6 colours and 3 widths, with undo/redo. A saved markup can become an RFI ("Ask as RFI": the Hub's RFIs
// tab, Submitted for review when a client, sub or architect asks) or be sent into a chat ("Send as message").
// Owner 2026-12-10 ("I need it to be within the project"): opened from the Hub (Documents → "View & mark up", or a set
// on the Plans tab) it stays in the same browser tab with "← Back to <project>" to the Hub tab it came from; "Mark up"
// is a big button under the sheet, a one-time hint says what to do, and a saved markup shows "Ask as RFI" and
// "Send as message" right away.
// All reads and writes are database functions called with the person's own login; text is rendered by React only.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useT } from "@/components/I18n";
import type { Key } from "@/lib/i18n";
import { convHref, errKey, looksLikeC3, rpc, type MsgProject, type Person } from "@/lib/messages";
import {
  COLORS, TOOLS, UNITS, WIDTHS, drawShape, guessSheetNo, hubUpload, openPdf, pictureOf, saveSnapshot, sheetLabel, snapshot,
  type Markup, type PlanSet, type Shape, type Sheet, type ToolId,
} from "@/lib/plans";

// fromHub: opened from the Hub's Plans tab (0044, src/hub/plans.ts): "back" returns there. prepare: right after "Upload
// plans" there, that PDF's sheets are prepared and saved without a review step (sheet numbers read from the page; anyone
// on staff can correct them later with "Prepare again").
type HubTab = "plans" | "documents";
type Props = { project: MsgProject; sets: PlanSet[]; startSheet: string | null; startMarkup: string | null; fromHub?: boolean; prepare?: { doc: string; file: string } | null;
  hubTab?: HubTab; openAfter?: boolean };
const HUB_BACK = "/hub#plans";
const hubBack = (tab: HubTab) => `/hub#${tab}`;
// the viewer's own address keeps where "back" goes, so a reload or a copied link still returns to the same Hub tab
const hubQuery = (fromHub: boolean, tab: HubTab) => (fromHub ? `&from=hub${tab === "plans" ? "" : `&back=${tab}`}` : "");

export default function Plans({ project, sets, startSheet, startMarkup, fromHub = false, prepare = null, hubTab = "plans", openAfter = false }: Props) {
  const t = useT();
  const [sb] = useState(supabaseBrowser);
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [focusMarkup, setFocusMarkup] = useState<string | null>(startMarkup);
  const [msg, setMsg] = useState<Key | null>(null);
  // drawn at /plans (only one project, or ?ref=): show this project's own address, without loading the page again
  useEffect(() => { if (location.pathname === "/plans") history.replaceState(null, "", `/plans/${project.id}${location.hash}`); }, [project.id]);
  const load = useCallback(async () => {
    const r = await rpc<Sheet[]>(sb, "plan_sheets", { p_project: project.id, p_doc: null });
    setSheets(r.data ?? []);
    return r.data ?? [];
  }, [sb, project.id]);
  // first load; then open the sheet or markup the link asked for
  useEffect(() => {
    (async () => {
      const list = await load();
      let target = startSheet;
      if (startMarkup) {
        const w = await rpc<{ sheet: string }>(sb, "plan_markup_where", { p_markup: startMarkup });
        if (w.data?.sheet) target = w.data.sheet; else setMsg("plan.err.markupGone");
      }
      if (target) { const i = list.findIndex((s) => s.id === target); if (i >= 0) setOpen(i); else setMsg("plan.err.sheetGone"); }
    })();
  }, [load, sb, startSheet, startMarkup]);

  const groups = useMemo(() => {
    const m = new Map<string, Sheet[]>();
    for (const s of sheets ?? []) { const k = s.doc; if (!m.has(k)) m.set(k, []); m.get(k)!.push(s); }
    return [...m.entries()];
  }, [sheets]);
  const setTitle = (doc: string) => sets.find((s) => s.doc === doc)?.title ?? doc;

  return (
    <div className="pl-page">
      {/* One menu (owner 2026-12-11): no back pill; the menu's Plans & Documents goes back. The title sits on the dark
          panel, not on the wallpaper, and wraps (2 lines at most) instead of pushing the buttons off a phone (owner 2026-12-12). */}
      <div className="pl-head h-panel">
        <h1>{project.name}</h1>
        {!fromHub && project.hubRef && (
          <a href={HUB_BACK} className="btn sm" onClick={() => { try { localStorage.setItem("ubp-project", project.hubRef!); } catch { /* private mode: the Hub opens its default project */ } }}>{t("plan.inHub")}</a>
        )}
        <Link href={`/messages/new?project=${project.id}`} className="btn sm">{t("nav.messages")}</Link>
      </div>
      {msg && <p className="mg-error" role="alert">{t(msg)}</p>}
      {project.staff && sets.length > 0 && sheets !== null && <Prepare project={project} sets={sets} sheets={sheets} onDone={load} auto={prepare} fromHub={fromHub} hubTab={hubTab} openAfter={openAfter} />}
      {sheets === null ? <p className="faint h-panel">{t("msg.loading")}</p> : sheets.length === 0 ? (
        <p className="faint h-panel">{project.staff ? (project.hubRef ? t("plan.noSheetsStaff") : t("plan.noHub")) : t("plan.noSheets")}</p>
      ) : groups.map(([doc, list]) => (
        <section key={doc} className="pl-set h-panel">
          <h2>{setTitle(doc)}</h2>
          <ul className="pl-grid">
            {list.map((s) => {
              const i = sheets.indexOf(s);
              return (
                <li key={s.id}>
                  <button type="button" className="pl-thumb" data-sheet={s.id} onClick={() => { setFocusMarkup(null); setOpen(i); }}>
                    {s.thumb ? <img src={`/_blob/${s.thumb}?p=${project.id}`} alt="" loading="lazy" style={{ aspectRatio: `${s.width} / ${s.height}` }} /> : <span className="pl-nothumb" />}
                    <b>{sheetLabel(s)}</b>{s.title && <small>{s.title}</small>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {open !== null && sheets && sheets[open] && (
        <Viewer key={project.id} project={project} sheets={sheets} index={open} setIndex={setOpen} focus={focusMarkup} query={hubQuery(fromHub, hubTab)}
          backLabel={fromHub && startSheet ? t("plan.backTo", { name: project.name }) : null}
          onClose={() => { if (fromHub && startSheet) { location.assign(hubBack(hubTab)); return; } setOpen(null); setFocusMarkup(null); }} />
      )}
    </div>
  );
}

// ======================================================================= preparing a plan set (our staff)
type Prepped = { page: number; sheetNo: string; title: string; width: number; height: number; rotation: number; thumb: string; preview: string };
function Prepare({ project, sets, sheets, onDone, auto = null, fromHub = false, hubTab = "plans", openAfter = false }: { project: MsgProject; sets: PlanSet[]; sheets: Sheet[]; onDone: () => Promise<Sheet[]>; auto?: { doc: string; file: string } | null; fromHub?: boolean; hubTab?: HubTab; openAfter?: boolean }) {
  const t = useT();
  const [sb] = useState(supabaseBrowser);
  const [busy, setBusy] = useState<{ doc: string; file: string; n: number; of: number } | null>(null);
  const [review, setReview] = useState<{ doc: string; file: string; pages: Prepped[] } | null>(null);
  const [err, setErr] = useState<Key | null>(null);
  const [doneAuto, setDoneAuto] = useState<"back" | "open" | false>(false);
  const done = new Set(sheets.map((s) => s.file));

  async function run(doc: string, file: string, direct = false) {
    setErr(null);
    try {
      const pdf = await openPdf(file, project.id);
      const of = Math.min(pdf.numPages, 2000), out: Prepped[] = [];
      for (let n = 1; n <= of; n++) {
        setBusy({ doc, file, n, of });
        const page = await pdf.getPage(n);
        const vp1 = page.getViewport({ scale: 1 });
        const k = 2400 / Math.max(vp1.width, vp1.height);
        const vp = page.getViewport({ scale: k });
        const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const g = c.getContext("2d"); if (!g) throw new Error("canvas");
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: g, viewport: vp }).promise;
        const th = document.createElement("canvas"), tk = 400 / Math.max(c.width, c.height);
        th.width = Math.round(c.width * tk); th.height = Math.round(c.height * tk);
        th.getContext("2d")?.drawImage(c, 0, 0, th.width, th.height);
        const [big, small] = [await pictureOf(c, 0.8), await pictureOf(th, 0.75)];
        if (!big || !small) throw new Error("picture");
        const ext = big.type === "image/webp" ? "webp" : "jpg";
        const preview = await hubUpload(big.blob, `sheet-${n}.${ext}`, big.type);
        const thumb = await hubUpload(small.blob, `sheet-${n}-thumb.${ext}`, small.type);
        if (!preview || !thumb) throw new Error("upload");
        const old = sheets.find((s) => s.file === file && s.page === n);
        out.push({ page: n, sheetNo: old?.sheetNo ?? (await guessSheetNo(page)) ?? "", title: old?.title ?? "", width: vp1.width, height: vp1.height,
                   rotation: page.rotate || 0, thumb, preview });
        page.cleanup();
      }
      if (direct) await save({ doc, file, pages: out }); else setReview({ doc, file, pages: out });
    } catch { setErr("plan.err.prepare"); } finally { setBusy(null); }
  }
  // "Upload plans" in the Hub: prepare that PDF straight away (once), save, then go back to the Hub's Plans tab.
  // "View & mark up" on a set that isn't prepared yet (openAfter): the same, then open its first sheet here. A set that
  // is already prepared opens straight away (another tab or person may have prepared it meanwhile).
  const autoRan = useRef(false);
  useEffect(() => {
    if (!auto || autoRan.current) return;
    autoRan.current = true;
    if (openAfter && fromHub) {
      const first = sheets.filter((s) => s.doc === auto.doc && s.file === auto.file).sort((a, b) => a.page - b.page)[0];
      if (first) { location.replace(`/plans/${project.id}?sheet=${first.id}${hubQuery(true, hubTab)}`); return; }
    }
    if (!sets.some((s) => s.doc === auto.doc && s.pdfs.some((f) => f.id === auto.file))) { setErr("plan.err.prepare"); return; }
    void run(auto.doc, auto.file, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  async function save(given?: { doc: string; file: string; pages: Prepped[] }) {
    const rv = given ?? review;
    if (!rv) return;
    if (rv.pages.some((p) => looksLikeC3(p.title) || looksLikeC3(p.sheetNo))) { setErr("msg.err.c3"); return; }
    const r = await rpc<number>(sb, "plan_sheets_save", { p_project: project.id, p_doc: rv.doc, p_file: rv.file,
      p_sheets: rv.pages.map((p) => ({ ...p, sheetNo: p.sheetNo.trim().slice(0, 40), title: p.title.trim().slice(0, 200) })) });
    if (r.error) { setErr(errKey(r.error)); return; }
    setReview(null);
    const fresh = await onDone();
    if (given && fromHub && openAfter) {
      // replace: the browser's Back from the sheet goes to the Hub, not to this preparing page
      const first = fresh.filter((s) => s.doc === rv.doc && s.file === rv.file).sort((a, b) => a.page - b.page)[0];
      setDoneAuto("open");
      setTimeout(() => location.replace(first ? `/plans/${project.id}?sheet=${first.id}${hubQuery(true, hubTab)}` : hubBack(hubTab)), 400);
    } else if (given && fromHub) { setDoneAuto("back"); setTimeout(() => location.assign(HUB_BACK), 700); }
  }
  const edit = (i: number, k: "sheetNo" | "title", v: string) => setReview((r) => r && { ...r, pages: r.pages.map((p, j) => (j === i ? { ...p, [k]: v } : p)) });

  return (
    <section className="h-panel pl-prep">
      <h2>{t("plan.prepare.title")}</h2>
      <p className="faint">{t("plan.prepare.help")}</p>
      <ul className="pl-sets">
        {sets.flatMap((s) => s.pdfs.map((f) => (
          <li key={f.id}>
            <span className="grow"><b>{s.title}</b>{s.rev && <small> · {/^\d/.test(s.rev) ? t("plan.rev", { rev: s.rev }) : s.rev}</small>}<small className="faint"> · {f.name}</small></span>
            {busy?.file === f.id ? <span className="faint" role="status">{t("plan.prepare.page", { n: busy.n, of: busy.of })}</span>
              : <button type="button" className="btn sm" disabled={!!busy || !!review} onClick={() => run(s.doc, f.id)}>{done.has(f.id) ? t("plan.prepare.again") : t("plan.prepare.go")}</button>}
          </li>
        )))}
      </ul>
      {review && (
        <div className="pl-review">
          <p>{t("plan.prepare.review", { n: review.pages.length })}</p>
          <div className="pl-review-list">
            {review.pages.map((p, i) => (
              <div key={p.page} className="pl-review-row">
                <img src={`/_blob/${p.thumb}`} alt="" />
                <label><span>{t("plan.sheetNo")}</span><input className="input" value={p.sheetNo} maxLength={40} onChange={(e) => edit(i, "sheetNo", e.target.value)} /></label>
                <label><span>{t("plan.sheetTitle")}</span><input className="input" value={p.title} maxLength={200} onChange={(e) => edit(i, "title", e.target.value)} /></label>
              </div>
            ))}
          </div>
          <div className="row"><button type="button" className="btn primary" onClick={() => save()}>{t("plan.prepare.save")}</button><button type="button" className="btn ghost" onClick={() => setReview(null)}>{t("msg.cancel")}</button></div>
        </div>
      )}
      {busy && auto?.file === busy.file && (
        <div className="pl-autoprep" role="status">
          <p>{t("plan.prepare.auto", { n: busy.n, of: busy.of })}</p>
          <div className="pl-bar"><i style={{ width: `${Math.round((busy.n / Math.max(1, busy.of)) * 100)}%` }} /></div>
        </div>
      )}
      {doneAuto && <p className="pl-autoprep" role="status">{t(doneAuto === "open" ? "plan.prepare.autoOpen" : "plan.prepare.autoDone")}</p>}
      {err && <p className="mg-error" role="alert">{t(err)}</p>}
    </section>
  );
}

// ======================================================================= the viewer
type View = { s: number; x: number; y: number };
const MAX_ZOOM = 12;
const SCOPES = ["mine", "team", "published"] as const;

const HINT_KEY = "ubp-pl-hint";   // the one-time "Draw on the sheet, Save, then …" hint (this device only)
function Viewer({ project, sheets, index, setIndex, focus, onClose, query = "", backLabel = null }: {
  project: MsgProject; sheets: Sheet[]; index: number; setIndex: (i: number) => void; focus: string | null; onClose: () => void;
  query?: string; backLabel?: string | null;
}) {
  const t = useT();
  const router = useRouter();
  const [sb] = useState(supabaseBrowser);
  const sheet = sheets[index];
  const ratio = sheet.height / sheet.width;
  const stageRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0, pw: 0, ph: 0 });
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  const [markups, setMarkups] = useState<Markup[]>([]);
  const [showMarks, setShowMarks] = useState(true);
  const [selected, setSelected] = useState<string | null>(focus);
  const [panel, setPanel] = useState(!!focus);
  // drawing
  const [drawing, setDrawing] = useState<{ id: string | null; shapes: Shape[]; redo: Shape[]; note: string; scope: Markup["scope"] } | null>(null);
  const [tool, setTool] = useState<ToolId>("cloud");
  const [color, setColor] = useState<string>(COLORS[0]);
  const [width, setWidth] = useState<number>(WIDTHS[1]);
  const [live, setLive] = useState<Shape | null>(null);
  const [textAt, setTextAt] = useState<{ p: [number, number]; s: string } | null>(null);
  const [dialog, setDialog] = useState<null | { kind: "save" } | { kind: "rfi"; id: string } | { kind: "send"; id: string }>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Key | null>(null);
  // the markup just saved: shown under the sheet with "Ask as RFI" and "Send as message" (owner 2026-12-10)
  const [saved, setSaved] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  useEffect(() => { try { setHint(localStorage.getItem(HINT_KEY) !== "1"); } catch { setHint(true); } }, []);
  const hintDone = () => { setHint(false); try { localStorage.setItem(HINT_KEY, "1"); } catch { /* private mode: shown again next time */ } };

  // fit the page in the stage
  const fit = useCallback(() => {
    const el = stageRef.current; if (!el) return;
    const w = el.clientWidth, h = el.clientHeight, k = Math.min(w / sheet.width, h / sheet.height);
    const pw = sheet.width * k, ph = sheet.height * k;
    setBox({ w, h, pw, ph }); setView({ s: 1, x: (w - pw) / 2, y: (h - ph) / 2 });
  }, [sheet.width, sheet.height]);
  useEffect(() => { fit(); const ro = new ResizeObserver(fit); if (stageRef.current) ro.observe(stageRef.current); return () => ro.disconnect(); }, [fit]);

  const loadMarks = useCallback(async () => {
    const r = await rpc<Markup[]>(sb, "plan_markups", { p_project: project.id, p_sheet: sheet.id });
    setMarkups(r.data ?? []);
  }, [sb, project.id, sheet.id]);
  useEffect(() => { setMarkups([]); loadMarks(); }, [loadMarks]);
  // keep the address in step (a link to this sheet can be copied or sent)
  useEffect(() => { history.replaceState(null, "", `/plans/${project.id}?sheet=${sheet.id}${query}`); }, [project.id, sheet.id, query]);
  useEffect(() => { setSaved(null); }, [sheet.id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (drawing || dialog || (e.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && index < sheets.length - 1) setIndex(index + 1);
      if (e.key === "ArrowLeft" && index > 0) setIndex(index - 1);
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [drawing, dialog, index, sheets.length, setIndex, onClose]);

  // ---------- gestures ----------
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gest = useRef<{ kind: "pan" | "pinch" | "draw" | "swipe"; v0: View; x0: number; y0: number; d0: number; m0: { x: number; y: number }; t0: number } | null>(null);
  const lastTap = useRef(0);
  const local = (e: { clientX: number; clientY: number }) => { const r = stageRef.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const frac = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = pageRef.current!.getBoundingClientRect();
    const cl = (v: number) => Math.min(1, Math.max(0, Math.round(v * 10000) / 10000));
    return [cl((e.clientX - r.left) / r.width), cl((e.clientY - r.top) / r.height)];
  };
  const zoomAt = (v: View, s: number, at: { x: number; y: number }): View => {
    const ns = Math.min(MAX_ZOOM, Math.max(1, s));
    const cx = (at.x - v.x) / v.s, cy = (at.y - v.y) / v.s;
    return ns === 1 ? { s: 1, x: (box.w - box.pw) / 2, y: (box.h - box.ph) / 2 } : { s: ns, x: at.x - cx * ns, y: at.y - cy * ns };
  };
  const shapeOf = (kind: ToolId): Shape["t"] => TOOLS.find((x) => x.id === kind)!.shape;

  function down(e: RPointerEvent<HTMLDivElement>) {
    if (dialog || textAt) return;
    // a press on a button inside the stage (the ‹ › page arrows) is the button's: capturing the pointer here sent its
    // click to the stage instead, so the arrows did nothing (owner 2026-12-17)
    if ((e.target as HTMLElement | null)?.closest?.("button, a, input, textarea, select")) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, local(e));
    const pts = [...ptrs.current.values()];
    if (pts.length === 2) {
      setLive(null);
      const [a, b] = pts;
      gest.current = { kind: "pinch", v0: view, x0: 0, y0: 0, d0: Math.hypot(a.x - b.x, a.y - b.y), m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, t0: Date.now() };
      return;
    }
    if (pts.length > 2) return;
    const p = pts[0];
    if (drawing) {
      const at = frac(e);
      if (tool === "text") { setTextAt({ p: at, s: "" }); ptrs.current.clear(); return; }
      gest.current = { kind: "draw", v0: view, x0: p.x, y0: p.y, d0: 0, m0: p, t0: Date.now() };
      setLive({ t: shapeOf(tool), p: [at, at], c: color, w: width });
      return;
    }
    const now = Date.now();
    if (now - lastTap.current < 300) { setView(view.s > 1.05 ? zoomAt(view, 1, p) : zoomAt(view, 2.5, p)); lastTap.current = 0; return; }
    lastTap.current = now;
    gest.current = { kind: view.s > 1.02 ? "pan" : "swipe", v0: view, x0: p.x, y0: p.y, d0: 0, m0: p, t0: now };
  }
  function move(e: RPointerEvent<HTMLDivElement>) {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, local(e));
    const g = gest.current; if (!g) return;
    const pts = [...ptrs.current.values()];
    if (g.kind === "pinch" && pts.length >= 2) {
      const [a, b] = pts, d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const z = zoomAt(g.v0, (g.v0.s * d) / Math.max(1, g.d0), g.m0);
      setView(z.s === 1 ? z : { ...z, x: z.x + (m.x - g.m0.x), y: z.y + (m.y - g.m0.y) });
    } else if (g.kind === "pan") {
      setView({ ...g.v0, x: g.v0.x + pts[0].x - g.x0, y: g.v0.y + pts[0].y - g.y0 });
    } else if (g.kind === "draw" && live) {
      const at = frac(e);
      if (live.t === "pen" || live.t === "highlight") {
        const last = live.p[live.p.length - 1];
        if (Math.hypot(at[0] - last[0], (at[1] - last[1]) * ratio) > 0.002 && live.p.length < 2000) setLive({ ...live, p: [...live.p, at] });
      } else setLive({ ...live, p: [live.p[0], at] });
    }
  }
  function up(e: RPointerEvent<HTMLDivElement>) {
    const pt = ptrs.current.get(e.pointerId);
    ptrs.current.delete(e.pointerId);
    const g = gest.current;
    if (!g) return;
    if (g.kind === "pinch") { if (ptrs.current.size === 0) gest.current = null; return; }
    gest.current = null;
    if (g.kind === "draw" && live && drawing) {
      const [a, b] = [live.p[0], live.p[live.p.length - 1]];
      const tiny = Math.hypot(a[0] - b[0], (a[1] - b[1]) * ratio) < 0.004 && live.p.length < 3;
      if (!tiny) setDrawing({ ...drawing, shapes: [...drawing.shapes, live].slice(0, 200), redo: [] });
      setLive(null);
    } else if (g.kind === "swipe" && pt) {
      const dx = pt.x - g.x0, dy = pt.y - g.y0;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - g.t0 < 800) {
        if (dx < 0 && index < sheets.length - 1) setIndex(index + 1);
        if (dx > 0 && index > 0) setIndex(index - 1);
      }
    }
  }
  useEffect(() => {
    const el = stageRef.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect(), at = { x: e.clientX - r.left, y: e.clientY - r.top };
      setView((v) => zoomAt(v, v.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), at));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  // ---------- sharp lines at high zoom: draw the visible part again from the PDF ----------
  const hiRef = useRef<HTMLCanvasElement>(null);
  const [hi, setHi] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useEffect(() => { setHi(null); }, [sheet.id]);
  useEffect(() => {
    if (!box.pw || view.s < 2.2) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    const timer = setTimeout(async () => {
      try {
        const dpr = Math.min(3, devicePixelRatio || 1);
        const vx0 = Math.max(0, -view.x / view.s), vy0 = Math.max(0, -view.y / view.s);
        const vx1 = Math.min(box.pw, (box.w - view.x) / view.s), vy1 = Math.min(box.ph, (box.h - view.y) / view.s);
        if (vx1 <= vx0 || vy1 <= vy0) return;
        const k = view.s * dpr;                                     // canvas px per page px
        const cw = Math.min(4096, Math.ceil((vx1 - vx0) * k)), ch = Math.min(4096, Math.ceil((vy1 - vy0) * k));
        const pdf = await openPdf(sheet.file, project.id);
        if (cancelled) return;
        const page = await pdf.getPage(sheet.page);
        const vp = page.getViewport({ scale: (box.pw / sheet.width) * k, rotation: sheet.rotation });
        const c = hiRef.current; if (!c || cancelled) return;
        const off = document.createElement("canvas"); off.width = cw; off.height = ch;
        const g = off.getContext("2d"); if (!g) return;
        g.fillStyle = "#fff"; g.fillRect(0, 0, cw, ch);
        const r = page.render({ canvasContext: g, viewport: vp, transform: [1, 0, 0, 1, -vx0 * k, -vy0 * k] });
        task = r; await r.promise;
        if (cancelled) return;
        c.width = cw; c.height = ch; c.getContext("2d")?.drawImage(off, 0, 0);
        setHi({ x: vx0, y: vy0, w: cw / k, h: ch / k });
      } catch { /* the picture stays; no sharper copy */ }
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); task?.cancel(); };
  }, [view, box, sheet, project.id]);

  // ---------- markup actions ----------
  const mine = markups.filter((m) => m.mine);
  const startDraw = (m?: Markup) => { setDrawing(m ? { id: m.id, shapes: m.shapes, redo: [], note: m.note, scope: m.scope } : { id: null, shapes: [], redo: [], note: "", scope: "mine" }); setPanel(false); setSaved(null); setMsg(null); };
  const undo = () => drawing && drawing.shapes.length && setDrawing({ ...drawing, shapes: drawing.shapes.slice(0, -1), redo: [...drawing.redo, drawing.shapes[drawing.shapes.length - 1]] });
  const redo = () => drawing && drawing.redo.length && setDrawing({ ...drawing, shapes: [...drawing.shapes, drawing.redo[drawing.redo.length - 1]], redo: drawing.redo.slice(0, -1) });
  function addText() {
    if (!textAt || !drawing) return;
    const s = textAt.s.trim().slice(0, 500);
    if (s) {
      if (looksLikeC3(s)) { setMsg("msg.err.c3"); return; }
      setDrawing({ ...drawing, shapes: [...drawing.shapes, { t: "text", p: [textAt.p], c: color, w: width, s }], redo: [] });
    }
    setTextAt(null);
  }
  async function saveDrawing(): Promise<string | null> {
    if (!drawing || !drawing.shapes.length) return null;
    if (looksLikeC3(drawing.note)) { setMsg("msg.err.c3"); return null; }
    setBusy(true); setMsg(null);
    try {
      const r = await rpc<string>(sb, "plan_markup_save", { p_project: project.id, p_id: drawing.id, p_sheet: sheet.id, p_shapes: drawing.shapes, p_note: drawing.note, p_scope: drawing.scope });
      if (r.error || !r.data) { setMsg(errKey(r.error)); return null; }
      const pic = await snapshot(sheet, project.id, drawing.shapes);
      if (!pic || !(await saveSnapshot(sb, r.data, pic))) setMsg("plan.err.snapshot");
      setDrawing(null); setDialog(null); setSelected(r.data); setPanel(false); setSaved(r.data); hintDone();
      await loadMarks();
      return r.data;
    } finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!confirm(t("plan.deleteConfirm"))) return;
    const r = await rpc(sb, "plan_markup_delete", { p_markup: id });
    if (r.error) setMsg(errKey(r.error)); else { setSelected(null); loadMarks(); }
  }

  const visible = showMarks ? markups.filter((m) => !drawing || m.id !== drawing.id) : [];
  const current = markups.find((m) => m.id === selected) ?? null;
  const justSaved = saved ? markups.find((m) => m.id === saved) ?? null : null;
  const H = UNITS * ratio;
  const pageStyle = { width: box.pw, height: box.ph, transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` };

  return (
    <div className="pl-viewer" role="dialog" aria-modal="true" aria-label={`${sheetLabel(sheet)} ${sheet.title ?? ""}`}>
      <div className="pl-bar">
        {backLabel
          ? <button type="button" className="btn sm ghost pl-back" data-act="back" onClick={onClose} aria-label={backLabel} title={backLabel}>← <span>{backLabel}</span></button>
          : <button type="button" className="btn sm ghost" onClick={onClose} aria-label={t("msg.back")}>←</button>}
        <div className="pl-bar-title grow"><b>{sheetLabel(sheet)}</b>{sheet.title && <span> · {sheet.title}</span>}<small className="faint"> {index + 1}/{sheets.length}</small></div>
        {!drawing && <>
          <button type="button" className={`btn sm ${showMarks ? "" : "ghost"}`} aria-pressed={showMarks} onClick={() => setShowMarks(!showMarks)}>{t("plan.layer")}{markups.length ? ` (${markups.length})` : ""}</button>
          <button type="button" className="btn sm" onClick={() => setPanel(!panel)} aria-expanded={panel} aria-label={t("plan.markups")}>{t("plan.list")}</button>
        </>}
      </div>
      <div ref={stageRef} className={`pl-stage${drawing ? " drawing" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div ref={pageRef} className="pl-sheet" style={pageStyle}>
          {sheet.preview ? <img src={`/_blob/${sheet.preview}?p=${project.id}`} alt={sheetLabel(sheet)} draggable={false} /> : null}
          <canvas ref={hiRef} className="pl-hi" style={hi ? { left: hi.x, top: hi.y, width: hi.w, height: hi.h } : { display: "none" }} />
          <svg className="pl-ink" viewBox={`0 0 ${UNITS} ${H}`} preserveAspectRatio="none" aria-hidden>
            {visible.map((m) => <Ink key={m.id} shapes={m.shapes} r={ratio} dim={!!selected && selected !== m.id} />)}
            {drawing && <Ink shapes={live ? [...drawing.shapes, live] : drawing.shapes} r={ratio} />}
          </svg>
        </div>
        {index > 0 && !drawing && <button type="button" className="pl-nav prev" aria-label={t("plan.prev")} onClick={() => setIndex(index - 1)}>‹</button>}
        {index < sheets.length - 1 && !drawing && <button type="button" className="pl-nav next" aria-label={t("plan.next")} onClick={() => setIndex(index + 1)}>›</button>}
      </div>

      {drawing && (
        <div className="pl-tools" role="toolbar" aria-label={t("plan.tools")}>
          <div className="pl-tool-row">
            {TOOLS.map((x) => <button key={x.id} type="button" data-tool={x.id} className={`pl-tool${tool === x.id ? " on" : ""}`} aria-pressed={tool === x.id} onClick={() => setTool(x.id)}>{t(`plan.tool.${x.id}` as Key)}</button>)}
          </div>
          <div className="pl-tool-row">
            {COLORS.map((c) => <button key={c} type="button" className={`pl-swatch${color === c ? " on" : ""}`} style={{ background: c }} aria-label={c} aria-pressed={color === c} onClick={() => setColor(c)} />)}
            <span className="pl-sep" />
            {WIDTHS.map((w) => <button key={w} type="button" className={`pl-width${width === w ? " on" : ""}`} aria-pressed={width === w} aria-label={t("plan.width", { n: w })} onClick={() => setWidth(w)}><i style={{ height: w }} /></button>)}
            <span className="pl-sep pl-break" />
            <button type="button" className="btn sm ghost" disabled={!drawing.shapes.length} onClick={undo}>{t("plan.undo")}</button>
            <button type="button" className="btn sm ghost" disabled={!drawing.redo.length} onClick={redo}>{t("plan.redo")}</button>
            <span className="grow" />
            <button type="button" className="btn sm ghost" onClick={() => { setDrawing(null); setLive(null); }}>{t("msg.cancel")}</button>
            <button type="button" className="btn sm primary" data-act="done" disabled={!drawing.shapes.length} onClick={() => setDialog({ kind: "save" })}>{t("plan.save")}</button>
          </div>
        </div>
      )}

      {/* not drawing: the big "Mark up" button under the sheet (with the one-time hint), or the markup just saved */}
      {!drawing && !panel && (justSaved ? (
        <div className="pl-tools pl-saved" role="region" aria-label={t("plan.saved")} data-markup-saved={justSaved.id}>
          <div className="pl-saved-head">
            <b className="grow">✓ {t("plan.saved")}</b>
            <button type="button" className="btn sm ghost" onClick={() => { setSaved(null); setMsg(null); }} aria-label={t("plan.closeSaved")}>×</button>
          </div>
          {justSaved.note ? <p className="pl-note">{justSaved.note}</p> : null}
          {msg ? <p className="pl-saved-msg" role="status">{t(msg)}</p> : !justSaved.rfi && <p className="faint pl-saved-help">{t("plan.savedHelp")}</p>}
          <div className="pl-saved-acts">
            {(justSaved.mine || project.staff) && !justSaved.rfi && <button type="button" className="btn primary pl-big" data-act="rfi" onClick={() => { setSelected(justSaved.id); setDialog({ kind: "rfi", id: justSaved.id }); }}>{t("plan.askRfi")}</button>}
            {justSaved.rfi && project.staff && project.hubRef && <a className="btn pl-big" href="/hub#rfis">{t("plan.openRfi")}</a>}
            <button type="button" className={`btn pl-big${justSaved.rfi ? " primary" : ""}`} data-act="send" onClick={() => { setSelected(justSaved.id); setDialog({ kind: "send", id: justSaved.id }); }}>{t("plan.sendTo")}</button>
            <button type="button" className="btn ghost pl-big" onClick={() => startDraw()}><Pencil /> {t("plan.markMore")}</button>
          </div>
        </div>
      ) : (
        <div className="pl-tools pl-start">
          {hint && <div className="pl-hint" role="note"><span className="grow">{t("plan.hint")}</span><button type="button" className="btn sm ghost" onClick={hintDone}>{t("plan.hintClose")}</button></div>}
          <button type="button" className="btn primary pl-big pl-markup" data-act="markup" onClick={() => startDraw()}><Pencil /> {t("plan.markUp")}</button>
        </div>
      ))}

      {textAt && (
        <div className="mg-modal-scrim"><form className="mg-modal" onSubmit={(e) => { e.preventDefault(); addText(); }}>
          <label className="mg-field"><span>{t("plan.tool.text")}</span><input className="input" autoFocus maxLength={500} value={textAt.s} onChange={(e) => setTextAt({ ...textAt, s: e.target.value })} /></label>
          <div className="row"><button type="submit" className="btn primary">{t("plan.add")}</button><button type="button" className="btn ghost" onClick={() => setTextAt(null)}>{t("msg.cancel")}</button></div>
        </form></div>
      )}

      {dialog?.kind === "save" && drawing && (
        <div className="mg-modal-scrim"><form className="mg-modal" onSubmit={(e) => { e.preventDefault(); saveDrawing(); }}>
          <h2>{t("plan.saveTitle")}</h2>
          <label className="mg-field"><span>{t("plan.note")}</span><textarea className="input" rows={3} maxLength={2000} value={drawing.note} onChange={(e) => setDrawing({ ...drawing, note: e.target.value })} placeholder={t("plan.notePh")} /></label>
          <fieldset className="pl-scope"><legend>{t("plan.scope")}</legend>
            {SCOPES.filter((s) => s !== "published" || project.staff).map((s) => (
              <label key={s}><input type="radio" name="scope" checked={drawing.scope === s} onChange={() => setDrawing({ ...drawing, scope: s })} /> {t(`plan.scope.${s}` as Key)}</label>
            ))}
          </fieldset>
          <div className="row"><button type="submit" className="btn primary" data-act="save" disabled={busy}>{busy ? t("plan.saving") : t("plan.save")}</button><button type="button" className="btn ghost" onClick={() => setDialog(null)}>{t("plan.keepDrawing")}</button></div>
          {msg && <p className="mg-error" role="alert">{t(msg)}</p>}
        </form></div>
      )}

      {panel && !drawing && (
        <aside className="pl-panel" aria-label={t("plan.markups")}>
          <div className="row"><h2 className="grow">{t("plan.markups")}</h2><button type="button" className="btn sm primary" onClick={() => startDraw()}><Pencil /> {t("plan.markUp")}</button><button type="button" className="btn sm ghost" onClick={() => setPanel(false)} aria-label={t("msg.close")}>×</button></div>
          {markups.length === 0 ? <p className="faint">{t("plan.noMarkups")}</p> : (
            <ul className="pl-mlist">
              {markups.map((m) => (
                <li key={m.id} data-markup={m.id} className={selected === m.id ? "on" : ""}>
                  <button type="button" className="pl-mrow" onClick={() => setSelected(selected === m.id ? null : m.id)}>
                    <b>{m.mine ? t("plan.you") : m.by}</b>
                    <small>{t(`plan.scope.${m.scope}` as Key)}{m.rfi ? ` · ${t("plan.onRfi")}` : ""}</small>
                    {m.note && <span className="pl-note">{m.note}</span>}
                  </button>
                  {selected === m.id && (
                    <div className="pl-mact">
                      {m.mine && !m.rfi && <button type="button" className="btn sm ghost" onClick={() => startDraw(m)}>{t("plan.edit")}</button>}
                      {(m.mine || project.staff) && !m.rfi && <button type="button" className="btn sm" data-act="rfi" onClick={() => setDialog({ kind: "rfi", id: m.id })}>{t("plan.askRfi")}</button>}
                      {m.rfi && project.staff && project.hubRef && <a className="btn sm ghost" href="/hub#rfis">{t("plan.openRfi")}</a>}
                      <button type="button" className="btn sm" data-act="send" onClick={() => setDialog({ kind: "send", id: m.id })}>{t("plan.sendTo")}</button>
                      {m.mine && !m.rfi && <button type="button" className="btn sm ghost danger" onClick={() => remove(m.id)}>{t("msg.delete")}</button>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {mine.length === 0 && <p className="faint">{t("plan.howTo")}</p>}
          {msg && <p className="mg-error" role="alert">{t(msg)}</p>}
        </aside>
      )}

      {dialog?.kind === "rfi" && current && <AskRfi project={project} markup={current} sheet={sheet} onClose={() => setDialog(null)} onDone={(staffDraft) => { setDialog(null); loadMarks(); setMsg(staffDraft ? "plan.rfiDraft" : "plan.rfiSent"); if (!saved) setPanel(true); }} />}
      {dialog?.kind === "send" && current && <SendTo project={project} markup={current} onClose={() => setDialog(null)} onSent={(conv) => router.push(convHref(conv))} />}
    </div>
  );
}

function Ink({ shapes, r, dim = false }: { shapes: Shape[]; r: number; dim?: boolean }) {
  return (
    <g opacity={dim ? 0.35 : 1}>
      {shapes.map((s, i) => {
        const d = drawShape(s, r);
        if (d.text) return <text key={i} x={d.text.x} y={d.text.y} fill={d.stroke} fontSize={d.text.size} fontWeight={600}>{d.text.s}</text>;
        return <path key={i} d={d.d} stroke={d.stroke} strokeWidth={d.width} strokeOpacity={d.opacity} fill="none"
          strokeLinecap={s.t === "highlight" ? "butt" : "round"} strokeLinejoin="round" />;
      })}
    </g>
  );
}

// the pencil on "Mark up" (owner 2026-12-10: the markup tools must be obvious)
function Pencil() {
  return (
    <svg className="pl-pencil" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="M13.5 6.5l4 4" />
    </svg>
  );
}

// "Ask as RFI": the RFI goes into the Hub's RFIs tab (§8): Submitted for the office to review when a client, sub or
// architect asks; a Draft when our staff do. Answers come back in Messages ("RFI: <subject>").
function AskRfi({ project, markup, sheet, onClose, onDone }: { project: MsgProject; markup: Markup; sheet: Sheet; onClose: () => void; onDone: (staffDraft: boolean) => void }) {
  const t = useT();
  const [sb] = useState(supabaseBrowser);
  const [subject, setSubject] = useState(markup.note.split("\n")[0].slice(0, 200));
  const [question, setQuestion] = useState(markup.note);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Key | null>(null);
  async function go() {
    if (looksLikeC3(subject) || looksLikeC3(question)) { setMsg("msg.err.c3"); return; }
    setBusy(true); setMsg(null);
    try {
      if (!markup.snapshot) {   // the picture didn't make it the first time: try again now
        const pic = await snapshot(sheet, project.id, markup.shapes);
        if (!pic || !(await saveSnapshot(sb, markup.id, pic))) { setMsg("plan.err.snapshot"); return; }
      }
      const r = await rpc<string>(sb, "plan_markup_to_rfi", { p_markup: markup.id, p_subject: subject, p_question: question });
      if (r.error) { setMsg(errKey(r.error)); return; }
      onDone(project.staff);
    } finally { setBusy(false); }
  }
  return (
    <div className="mg-modal-scrim"><form className="mg-modal" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <h2>{t("plan.askRfi")}</h2>
      <p className="faint">{project.staff ? t("plan.rfiHelpStaff") : t("plan.rfiHelpGuest")}</p>
      <label className="mg-field"><span>{t("plan.subject")}</span><input className="input" required maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
      <label className="mg-field"><span>{t("plan.question")}</span><textarea className="input" required rows={4} maxLength={4000} value={question} onChange={(e) => setQuestion(e.target.value)} /></label>
      <div className="row"><button type="submit" className="btn primary" data-act="rfi-go" disabled={busy}>{busy ? t("plan.saving") : t("plan.askRfi")}</button><button type="button" className="btn ghost" onClick={onClose}>{t("msg.cancel")}</button></div>
      {msg && <p className="mg-error" role="alert">{t(msg)}</p>}
    </form></div>
  );
}

// "Send to…": the markup into a chat (one person → their 1:1; several → a group). msg_people lists only the people
// this person may message on the project (walls: sub-to-sub only when the office turned it on).
function SendTo({ project, markup, onClose, onSent }: { project: MsgProject; markup: Markup; onClose: () => void; onSent: (conv: string) => void }) {
  const t = useT();
  const [sb] = useState(supabaseBrowser);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Key | null>(null);
  useEffect(() => { rpc<Person[]>(sb, "msg_people", { p_project: project.id }).then((r) => { setPeople(r.data ?? []); if (r.error) setMsg(errKey(r.error)); }); }, [sb, project.id]);
  async function go() {
    if (looksLikeC3(text)) { setMsg("msg.err.c3"); return; }
    setBusy(true); setMsg(null);
    const r = await rpc<string>(sb, "plan_markup_send", { p_markup: markup.id, p_people: [...pick], p_text: text || null });
    setBusy(false);
    if (r.error || !r.data) setMsg(errKey(r.error)); else onSent(r.data);
  }
  const toggle = (id: string) => setPick((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="mg-modal-scrim"><form className="mg-modal" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <h2>{t("plan.sendTo")}</h2>
      {people === null ? <p className="faint">{t("msg.loading")}</p> : people.length === 0 ? <p className="faint">{t("msg.noPeople")}</p> : (
        <ul className="mg-people">{people.map((p) => (
          <li key={p.id}><label><input type="checkbox" checked={pick.has(p.id)} onChange={() => toggle(p.id)} /> <span>{p.name}</span> <small className="faint">{t(`msg.kind.${p.kind}` as Key)}</small></label></li>
        ))}</ul>
      )}
      <label className="mg-field"><span>{t("plan.sendText")}</span><input className="input" maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={markup.note || t("plan.sendTextPh")} /></label>
      <div className="row"><button type="submit" className="btn primary" data-act="send-go" disabled={busy || pick.size === 0}>{t("msg.send")}</button><button type="button" className="btn ghost" onClick={onClose}>{t("msg.cancel")}</button></div>
      {msg && <p className="mg-error" role="alert">{t(msg)}</p>}
    </form></div>
  );
}
