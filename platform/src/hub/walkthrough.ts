// 3D walkthroughs (migration 0035; owner decisions 2026-12-09; plan docs/plans/walkthrough.md; DATA-MAP §8ac).
//  - /hub/walkthrough: one page with a project dropdown and a big switch "Upload plans / Build walkthrough" (owner, admin,
//    office only) | "Completed walkthroughs" (every staff member, as row-level security allows: field crew only for the
//    projects they're assigned to). Reviewed / Draft, Share with client, Archive / Restore and Delete draft for managers.
//  - /hub/walkthrough?id=<id>: the viewer (public/w3d/viewer-1.js, three.js served from our own site).
//  - Clients: their portal's own "Walkthrough" page lists what the office shared with them (Reviewed only), and opens the
//    same viewer. Sign-in only: no open link, no download, never the build notes.
// "Illustrative only, not for dimensions" is on every one of these pages and always on screen in the viewer (owner).
// Pages are built on the server from what the signed-in person's own database session returns. Words: wt.* in src/lib/i18n.
import { t, type Lang } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";
import { escHtml, jsonData, shell } from "@/hub/estimator";

const L = (lang: Lang, k: Key, v?: Record<string, string | number>) => escHtml(t(lang, k, v));
export const WT_CAP_USD = 10;   // the same number as private.walkthrough_build_cap() in 0035

export type WtRow = {
  id: string; project_ref: string | null; title: string; status: "draft" | "reviewed"; client_shared: boolean; look: string; source: string;
  archived_at: string | null; updated_at: string; ai_cost_usd: number; ai_calls: number; warnings: string[];
};
export type WtDoc = { project: string; doc: string; title: string; file: string; name: string };

// The same motion tokens as src/app/globals.css (Hub pages don't load that file): press 120 ms, ease-out.
const STYLE = `<style>
:root{--ease-out:cubic-bezier(0.23,1,0.32,1);--dur-press:120ms;--dur-pop:180ms}
.wt-disc{display:flex;gap:10px;align-items:flex-start;margin:12px 0;padding:12px 14px;border-radius:16px;background:rgba(255,201,92,.14);border:1px solid rgba(255,201,92,.55);color:#ffe2a6;font-weight:600}
.wt-disc svg{flex:none;width:20px;height:20px;margin-top:1px}
.wt-item{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}.wt-item .grow{flex:1;min-width:220px}
.wt-chip{display:inline-block;padding:1px 9px;border-radius:999px;font-size:11.5px;font-weight:600;margin-right:4px}
.wt-chip.draft{background:rgba(255,201,92,.2);color:#ffe2a6}.wt-chip.reviewed{background:rgba(94,230,154,.18);color:#bff5d6}
.wt-chip.shared{background:rgba(106,168,255,.2);color:#cfe1ff}.wt-chip.arch{background:rgba(255,255,255,.12);color:rgba(255,255,255,.75)}
.wt-acts{display:flex;flex-wrap:wrap;gap:6px}
.btn{transition:transform var(--dur-press) var(--ease-out),border-color var(--dur-press) var(--ease-out)}.btn:active{transform:scale(.97)}
#wt-log{white-space:pre-wrap;font-size:12.5px;color:var(--muted);margin:8px 0 0}
#wt-log .bad{color:var(--red)}#wt-log .ok{color:var(--green)}
.wt-src{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin:10px 0}
.wt-src label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)}
.wt-src select,.wt-src input{height:42px;width:100%}
@media (max-width:760px){.wt-acts .btn{min-height:40px}}
@media (prefers-reduced-motion:reduce){.btn{transition:none}.btn:active{transform:none}}
</style>`;
const WARN_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5M12 18h0"/></svg>`;
export const disclaimer = (lang: Lang) => `<div class="wt-disc" role="note" id="wt-disc">${WARN_ICON}<span>${L(lang, "wt.disclaimer")}</span></div>`;

/** A plain message page ("not set up yet", "not available"). */
export function wtMessagePage(lang: Lang, wall: string, kind: "notSetUp" | "noAccess") {
  const [h, p] = kind === "notSetUp" ? ["wt.notSetUp", "wt.notSetUpLead"] as const : ["wt.noAccessTitle", "wt.noAccess"] as const;
  return shell(lang, t(lang, "wt.meta"), wall, `${STYLE}<div class="wrap" style="max-width:560px;text-align:center"><h1>${L(lang, h)}</h1><p class="muted">${L(lang, p)}</p></div>`);
}

const chips = (lang: Lang, r: Pick<WtRow, "status" | "client_shared" | "archived_at" | "source">) =>
  `<span class="wt-chip ${r.status}">${L(lang, r.status === "reviewed" ? "wt.l.reviewed" : "wt.l.draft")}</span>` +
  (r.client_shared ? `<span class="wt-chip shared">${L(lang, "wt.l.shared")}</span>` : "") +
  (r.archived_at ? `<span class="wt-chip arch">${L(lang, "wt.l.archived")}</span>` : "") +
  (r.source === "import" ? `<span class="wt-chip arch">${L(lang, "wt.l.imported")}</span>` : "");

function rowHtml(lang: Lang, r: WtRow, pname: string, manager: boolean) {
  const acts: string[] = [`<a class="btn primary" href="/hub/walkthrough?id=${encodeURIComponent(r.id)}">${L(lang, "wt.l.open")}</a>`];
  if (manager) {
    if (!r.archived_at) {
      acts.push(r.status === "reviewed"
        ? `<button class="btn" type="button" data-act="status" data-v="draft">${L(lang, "wt.l.backDraft")}</button>`
        : `<button class="btn" type="button" data-act="status" data-v="reviewed">${L(lang, "wt.l.markReviewed")}</button>`);
      if (r.status === "reviewed") acts.push(r.client_shared
        ? `<button class="btn" type="button" data-act="share" data-v="0">${L(lang, "wt.l.unshare")}</button>`
        : `<button class="btn" type="button" data-act="share" data-v="1">${L(lang, "wt.l.share")}</button>`);
    }
    acts.push(r.archived_at
      ? `<button class="btn" type="button" data-act="archive" data-v="0">${L(lang, "wt.l.restore")}</button>`
      : `<button class="btn" type="button" data-act="archive" data-v="1">${L(lang, "wt.l.archive")}</button>`);
    if (r.status === "draft") acts.push(`<button class="btn danger" type="button" data-act="delete">${L(lang, "wt.l.delete")}</button>`);
  }
  const meta = [escHtml(pname), L(lang, "wt.l.updated", { d: String(r.updated_at).slice(0, 10) })];
  if (manager && r.ai_calls > 0) meta.push(L(lang, "wt.l.ai", { usd: Number(r.ai_cost_usd).toFixed(2), calls: r.ai_calls }));
  if (manager && r.warnings?.length) meta.push(L(lang, "wt.l.notes", { n: r.warnings.length }));
  return `<div class="panel wt-item" data-id="${escHtml(r.id)}" data-project="${escHtml(r.project_ref ?? "")}" data-arch="${r.archived_at ? 1 : 0}"${r.archived_at ? " hidden" : ""}>
<div class="grow"><b>${escHtml(r.title)}</b><div>${chips(lang, r)}</div><div class="faint">${meta.join(" · ")}</div></div><div class="wt-acts">${acts.join("")}</div></div>`;
}

/** The Walkthroughs page for staff. */
export function wtListPage(o: { nonce: string; lang: Lang; wall: string; manager: boolean; projects: { ref: string; name: string }[]; rows: WtRow[];
  pick: string; view: "build" | "done"; docs: WtDoc[] }) {
  const { lang } = o;
  const pname = new Map(o.projects.map((p) => [p.ref, p.name]));
  const opt = (v: string, label: string, sel: boolean) => `<option value="${escHtml(v)}"${sel ? " selected" : ""}>${escHtml(label)}</option>`;
  const view = o.manager ? o.view : "done";
  const sw = (id: string, label: string, on: boolean) => `<button type="button" role="tab" class="bigsw-b" id="sw-${id}" aria-controls="p-${id}" aria-selected="${on}">${label}</button>`;
  const rows = o.rows.map((r) => rowHtml(lang, r, pname.get(r.project_ref ?? "") ?? r.project_ref ?? "", o.manager)).join("");
  const hasArch = o.rows.some((r) => r.archived_at);
  const build = o.manager ? `<section id="p-build" role="tabpanel" aria-labelledby="sw-build"${view === "build" ? "" : " hidden"}>
<h2>${L(lang, "wt.b.title")}</h2><p class="note">${L(lang, "wt.b.lead")}</p>
<form id="wt-build" class="panel" autocomplete="off">
<div class="wt-src">
<label>${L(lang, "wt.b.plans")}<select name="plans" data-native></select><input type="file" name="plansFile" accept="application/pdf" hidden></label>
<label>${L(lang, "wt.b.spec")}<select name="spec" data-native></select><input type="file" name="specFile" accept="application/pdf" hidden></label>
<label>${L(lang, "wt.b.name")}<input name="title" maxlength="160" required></label>
</div>
<p class="note">${L(lang, "wt.b.cap", { cap: WT_CAP_USD })}</p>
<div class="row"><button class="btn primary" type="submit" id="wt-go">${L(lang, "wt.b.go")}</button><a class="btn" id="wt-open" hidden>${L(lang, "wt.b.open")}</a></div>
<div id="wt-log" role="status" aria-live="polite"></div>
</form></section>` : "";
  const body = `<div class="wrap">
<div class="ehead"><h1>${L(lang, "wt.title")}</h1></div>
<p class="sub">${L(lang, o.manager ? "wt.lead" : "wt.leadView")}</p>
${disclaimer(lang)}
<div class="row noprint epick"><label>${L(lang, "wt.f.project")}<select id="pf">${opt("", t(lang, view === "build" ? "wt.f.pick" : "wt.f.allProjects"), !o.pick)}${o.projects.map((x) => opt(x.ref, x.name, x.ref === o.pick)).join("")}</select></label></div>
${o.manager ? `<div class="bigsw noprint" role="tablist" aria-label="${L(lang, "wt.title")}">${sw("build", L(lang, "wt.sw.build"), view === "build")}${sw("done", L(lang, "wt.sw.done"), view === "done")}</div>` : ""}
${build}
<section id="p-done" role="tabpanel"${o.manager ? ` aria-labelledby="sw-done"` : ""}${view === "done" ? "" : " hidden"}>
<div class="ehead"><h2>${L(lang, "wt.l.title")}</h2>${hasArch ? `<label class="note"><input type="checkbox" id="wt-arch"> ${L(lang, "wt.l.showArchived")}</label>` : ""}</div>
${o.manager ? `<p class="note">${L(lang, "wt.l.archNote")}</p>` : ""}
<div id="wt-list">${rows}<div class="panel muted wt-none" hidden>${L(lang, "wt.l.none")}</div></div>
</section></div>
<div id="toast" role="status" hidden></div>
<script type="application/json" id="wt-page">${jsonData({
    view, manager: o.manager, docs: o.manager ? o.docs : [], cap: WT_CAP_USD, lang,
    w: Object.fromEntries((["wt.saved", "wt.err", "wt.l.confirmDelete", "wt.l.confirmShare", "wt.f.pick", "wt.f.allProjects", "wt.b.fromDocs", "wt.b.upload", "wt.b.none",
      "wt.b.noDocs", "wt.b.needProject", "wt.b.needPlans", "wt.b.onlyPdf", "wt.b.upTitle", "wt.b.upSpecTitle", "wt.b.uploading", "wt.b.reading", "wt.b.spec.reading",
      "wt.b.saving", "wt.b.ai", "wt.b.done", "wt.b.spent", "wt.b.stopCap", "wt.b.aiOff", "wt.b.notVector", "wt.b.noPlans", "wt.b.failed"] as Key[]).map((k) => [k, t(lang, k)])),
  })}</script>`;
  const script = `<script nonce="${o.nonce}">(function(){
var P = JSON.parse(document.getElementById("wt-page").textContent), W = P.w;
var pf = document.getElementById("pf"), arch = document.getElementById("wt-arch");
function toast(m){ var t = document.getElementById("toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function(){ t.hidden = true; }, 2600); }
function post(body){ return fetch("/api/walkthrough", {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body: JSON.stringify(body)})
  .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok) throw new Error(j && j.error || W["wt.err"]); return j; }); }); }
function filter(){ var v = pf.value, a = arch && arch.checked, n = 0;
  document.querySelectorAll(".wt-item").forEach(function(el){ var on = (!v || el.getAttribute("data-project") === v) && (a || el.getAttribute("data-arch") !== "1"); el.hidden = !on; if (on) n++; });
  document.querySelector(".wt-none").hidden = n > 0; }
function url(){ var u = new URL(location.href); if (pf.value) u.searchParams.set("project", pf.value); else u.searchParams.delete("project");
  var b = document.getElementById("sw-build"); if (b) u.searchParams.set("view", b.getAttribute("aria-selected") === "true" ? "build" : "done");
  try { history.replaceState(null, "", u.pathname + u.search); } catch(e){} }
function show(v){ ["build","done"].forEach(function(k){ var b = document.getElementById("sw-" + k), p = document.getElementById("p-" + k); if (b) b.setAttribute("aria-selected", String(k === v)); if (p) p.hidden = k !== v; });
  var first = pf.options[0]; if (first) first.textContent = v === "build" ? W["wt.f.pick"] : W["wt.f.allProjects"];
  window.dispatchEvent(new CustomEvent("wt-project", {detail: pf.value})); url(); }
["build","done"].forEach(function(k){ var b = document.getElementById("sw-" + k); if (b) b.addEventListener("click", function(){ show(k); }); });
pf.addEventListener("change", function(){ filter(); url(); window.dispatchEvent(new CustomEvent("wt-project", {detail: pf.value})); });
if (arch) arch.addEventListener("change", filter);
document.getElementById("wt-list").addEventListener("click", function(e){
  var b = e.target.closest && e.target.closest("button[data-act]"); if (!b) return;
  var row = b.closest(".wt-item"), id = row.getAttribute("data-id"), act = b.getAttribute("data-act"), v = b.getAttribute("data-v");
  if (act === "delete" && !confirm(W["wt.l.confirmDelete"])) return;
  if (act === "share" && v === "1" && !confirm(W["wt.l.confirmShare"])) return;
  b.disabled = true;
  post({action: act, id: id, value: act === "status" ? v : v === "1"}).then(function(){ toast(W["wt.saved"]); setTimeout(function(){ location.reload(); }, 400); })
    .catch(function(x){ b.disabled = false; toast(x && x.message ? x.message : W["wt.err"]); });
});
filter();
})();</script>${o.manager ? `<script type="module" nonce="${o.nonce}" src="/w3d/build-1.js"></script>` : ""}`;
  return shell(lang, t(lang, "wt.meta"), o.wall, STYLE + body, script);
}

/** The client's own "Walkthrough" page in their portal: only what the office shared with them. */
export function wtPortalListPage(o: { lang: Lang; wall: string; company: string; rows: { id: string; title: string; project: string }[] }) {
  const { lang } = o;
  const rows = o.rows.map((r) => `<div class="panel wt-item"><div class="grow"><b>${escHtml(r.title)}</b><div class="faint">${escHtml(r.project)}</div></div>
<div class="wt-acts"><a class="btn primary" href="/hub/walkthrough?guest=${encodeURIComponent(o.company)}&id=${encodeURIComponent(r.id)}">${L(lang, "wt.l.open")}</a></div></div>`).join("");
  return shell(lang, t(lang, "wt.portalNav"), o.wall, `${STYLE}<div class="wrap" style="max-width:900px"><h1>${L(lang, "wt.portalNav")}</h1>
<p class="sub">${L(lang, "wt.portal.lead")}</p>${disclaimer(lang)}${rows || `<div class="panel muted">${L(lang, "wt.portal.none")}</div>`}</div>`);
}

// ---------------------------------------------------------------- the viewer
const VIEW_KEYS = ["walk", "doll", "whole", "help", "go", "loading", "noWebgl", "mapTap", "inRoom", "outside", "wholeOrbit", "levelOrbit"] as const;
const VSTYLE = `<style>
:root{color-scheme:dark;--ease-out:cubic-bezier(0.23,1,0.32,1);--dur-press:120ms;--dur-pop:180ms;--font:"Poppins",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:#1c1a19;color:#fff;font:13px/1.4 var(--font);-webkit-font-smoothing:antialiased;overscroll-behavior:none}
#c{position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;display:block;touch-action:none;outline:none}
.hud{position:fixed;z-index:5;background:rgba(18,17,19,.95);border:1px solid rgba(255,255,255,.16);border-radius:16px;box-shadow:0 10px 28px -14px rgba(0,0,0,.6)}
#top{left:max(10px,env(safe-area-inset-left,0px));right:max(10px,env(safe-area-inset-right,0px));top:max(10px,env(safe-area-inset-top,0px));display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 10px}
#top .t{flex:1;min-width:140px;display:flex;flex-direction:column}#top .t b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#top .t span{color:rgba(255,255,255,.65);font-size:12px}
#wt-disc{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:12px;background:#ffc95c;color:#1c1a19;font-weight:700;font-size:12.5px;letter-spacing:.01em}
#wt-disc svg{width:16px;height:16px;flex:none}
.b{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(14,14,16,.95);color:#fff;font:600 13px var(--font);cursor:pointer;text-decoration:none;
transition:transform var(--dur-press) var(--ease-out),background-color var(--dur-press) var(--ease-out)}.b:active{transform:scale(.97)}
.b.on{background:#f4f1ec;color:#141316;border-color:#f4f1ec}.b:focus-visible{outline:2px solid #6aa8ff;outline-offset:2px}
.seg{display:inline-flex;gap:4px;padding:3px;border-radius:999px;background:rgba(255,255,255,.06)}.seg .b{border:0;min-height:34px}
#lvbar{right:max(10px,env(safe-area-inset-right,0px));top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:6px;padding:6px}
#lvbar button{min-height:38px;min-width:76px;padding:0 12px;border-radius:12px;border:0;background:transparent;color:#fff;font:600 13px var(--font);cursor:pointer;transition:background-color var(--dur-press) var(--ease-out)}
#lvbar button.on{background:#f4f1ec;color:#141316}#lvbar button:focus-visible{outline:2px solid #6aa8ff}
#map{position:fixed;z-index:5;right:max(10px,env(safe-area-inset-right,0px));bottom:max(10px,env(safe-area-inset-bottom,0px));width:220px;height:170px;border-radius:16px;background:rgba(250,248,244,.95);border:1px solid rgba(0,0,0,.2);touch-action:none;cursor:pointer}
#room{left:50%;transform:translateX(-50%);bottom:max(14px,env(safe-area-inset-bottom,0px));padding:7px 14px;border-radius:999px;font-weight:600;white-space:nowrap;max-width:calc(100vw - 280px);overflow:hidden;text-overflow:ellipsis}
#joy{position:fixed;z-index:5;left:max(18px,env(safe-area-inset-left,0px));bottom:max(18px,env(safe-area-inset-bottom,0px));width:120px;height:120px;border-radius:50%;background:rgba(18,17,19,.55);border:1px solid rgba(255,255,255,.25);touch-action:none;display:none}
#joy>div{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:rgba(244,241,236,.92)}
body.touch #joy{display:block}
#help{position:fixed;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.45)}
#help .box{max-width:460px;width:100%;padding:20px;border-radius:22px;background:rgba(18,17,19,.97);border:1px solid rgba(255,255,255,.16)}
#help h2{margin:0 0 8px;font-size:18px}#help p{margin:0 0 10px;color:rgba(255,255,255,.8)}
#help .warn{color:#ffe2a6;font-weight:600}
#load{position:fixed;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;background:#1c1a19;color:rgba(255,255,255,.8);font-weight:600;padding:20px;text-align:center}
#draft{padding:3px 10px;border-radius:999px;background:rgba(255,201,92,.2);color:#ffe2a6;font-weight:600;font-size:12px}
[hidden]{display:none!important}
@media (max-width:760px){#top .t{min-width:0;flex-basis:calc(100% - 110px)}#wt-disc{order:5;flex-basis:100%;justify-content:center}#map{width:150px;height:118px}
  #room{bottom:calc(max(14px,env(safe-area-inset-bottom,0px)) + 128px);max-width:calc(100vw - 24px)}#lvbar button{min-width:62px}}
@media (prefers-reduced-motion:reduce){.b,#lvbar button{transition:none}.b:active{transform:none}}
</style>`;
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap">`;

/** The full-screen viewer. The model comes in a JSON block; nothing here can download it as a file. */
export function wtViewerPage(o: { nonce: string; lang: Lang; title: string; project: string; model: unknown; back: string; draft: boolean }) {
  const { lang } = o;
  const words = Object.fromEntries(VIEW_KEYS.map((k) => [k, t(lang, `wt.v.${k}` as Key)]));
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<title>${escHtml(o.title)} · ${L(lang, "wt.meta")}</title><meta name="theme-color" content="#1b1a1d">${FONTS}${VSTYLE}</head><body>
<canvas id="c" tabindex="0" aria-label="${escHtml(o.title)}"></canvas>
<div id="top" class="hud"><a class="b" href="${escHtml(o.back)}" title="${L(lang, "wt.backTip")}" aria-label="${L(lang, "wt.backTip")}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></a>
<div class="t"><b>${escHtml(o.title)}</b><span>${escHtml(o.project)}</span></div>
${o.draft ? `<span id="draft">${L(lang, "wt.v.draft")}</span>` : ""}
<div id="wt-disc" role="note">${WARN_ICON}<span>${L(lang, "wt.disclaimer")}</span></div>
<div class="seg" role="group"><button class="b on" id="bWalk" type="button" aria-pressed="true">${L(lang, "wt.v.walk")}</button><button class="b" id="bDoll" type="button" aria-pressed="false">${L(lang, "wt.v.doll")}</button></div>
<button class="b" id="bHelp" type="button">${L(lang, "wt.v.help")}</button></div>
<div id="lvbar" class="hud" role="group"></div>
<canvas id="map" aria-hidden="true"></canvas>
<div id="room" class="hud" aria-live="polite"></div>
<div id="joy" aria-hidden="true"><div></div></div>
<div id="help" hidden><div class="box" role="dialog" aria-modal="true" aria-labelledby="help-h"><h2 id="help-h">${L(lang, "wt.v.helpTitle")}</h2>
<p>${L(lang, "wt.v.helpTouch")}</p><p>${L(lang, "wt.v.helpDesk")}</p><p>${L(lang, "wt.v.helpStairs")}</p><p class="warn">${L(lang, "wt.disclaimer")}</p>
<button class="b on" id="go" type="button">${L(lang, "wt.v.go")}</button></div></div>
<div id="load">${L(lang, "wt.v.loading")}</div>
<script type="application/json" id="wt-data">${jsonData({ model: o.model, words })}</script>
<script nonce="${o.nonce}">document.addEventListener("contextmenu",function(e){if(e.target&&e.target.id==="c")e.preventDefault();});</script>
<script type="module" nonce="${o.nonce}" src="/w3d/viewer-1.js"></script>
</body></html>`;
}

// ---------------------------------------------------------------- links into the feature
/** "3D walkthroughs" in the Hub's side menu (staff), next to the company links. Fixed words only. */
export function wtNavScript(lang: Lang) {
  const W = { label: t(lang, "wt.nav"), pill: t(lang, "wt.pill"), pillN: t(lang, "wt.pillN") };
  return `(function(){var W=${jsonData(W)};
var nav=document.querySelector("nav.side.ub-nav");
if(nav&&!nav.querySelector(".ub-wt-link")){var a=document.createElement("a");a.className="side-btn ub-wt-link";a.href="/hub/walkthrough";a.setAttribute("aria-label",W.label);
var NS="http://www.w3.org/2000/svg",sv=document.createElementNS(NS,"svg");[["viewBox","0 0 24 24"],["fill","none"],["stroke","currentColor"],["stroke-width","1.8"],["stroke-linecap","round"],["stroke-linejoin","round"],["aria-hidden","true"]].forEach(function(x){sv.setAttribute(x[0],x[1]);});
["M12 3 3 8v8l9 5 9-5V8z","M3 8l9 5 9-5","M12 13v8"].forEach(function(d){var p=document.createElementNS(NS,"path");p.setAttribute("d",d);sv.appendChild(p);});a.appendChild(sv);
var l=document.createElement("span");l.className="side-lbl";l.textContent=W.label;a.appendChild(l);
var anchor=nav.querySelector(".ub-subs-link")||nav.querySelector(".ub-site");if(anchor&&anchor.classList.contains("ub-subs-link"))nav.insertBefore(a,anchor.nextSibling);else nav.insertBefore(a,anchor);}
// each project shows its walkthroughs: a pill at the top of its Documents and Overview
var cache={},seq=0;
function pill(sec,pid,list){var old=sec.querySelector(".ub-wt-pill");if(old)old.remove();if(!list||!list.length)return;
var a=document.createElement("a");a.className="ub-wt-pill";a.href=list.length===1?"/hub/walkthrough?id="+encodeURIComponent(list[0].id):"/hub/walkthrough?view=done&project="+encodeURIComponent(pid);
a.textContent=list.length===1?W.pill+" · "+list[0].title:W.pillN.replace("{n}",list.length);sec.insertBefore(a,sec.firstChild);}
function run(){var api=window.__hubAPI,pid=api&&api.pid;if(!pid||pid===api.COMPANY||String(pid).indexOf("__")===0)return;
var secs=["v-documents","v-overview"].map(function(i){return document.getElementById(i);}).filter(function(s){return s&&!s.hidden;});if(!secs.length)return;
var go=function(list){secs.forEach(function(s){if(s.getAttribute("data-wt")!==pid+":"+(list?list.length:0)){s.setAttribute("data-wt",pid+":"+(list?list.length:0));pill(s,pid,list);}});};
if(cache[pid])return go(cache[pid]);var my=++seq;cache[pid]=[];
fetch("/api/walkthrough?project="+encodeURIComponent(pid),{credentials:"same-origin",cache:"no-store"}).then(function(r){return r.ok?r.json():null;}).then(function(j){cache[pid]=(j&&j.list)||[];if(my===seq)go(cache[pid]);}).catch(function(){});}
var t=null;new MutationObserver(function(){clearTimeout(t);t=setTimeout(run,150);}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});
addEventListener("hashchange",run);setTimeout(run,600);})();`;
}
export const WT_NAV_STYLE = `<style>
.ub-nav a.ub-wt-link{text-decoration:none}
@media (max-width:760px){body .side.ub-nav:not(.ub-open) .ub-wt-link{display:none!important}}
a.ub-wt-pill{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;margin:0 0 10px;border-radius:999px;background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.18);color:#fff;
font:500 13.5px "IBM Plex Sans",system-ui,sans-serif;text-decoration:none;transition:background-color 120ms cubic-bezier(0.23,1,0.32,1)}
a.ub-wt-pill:hover{background:rgba(40,39,42,.95)}a.ub-wt-pill::before{content:"";width:8px;height:8px;border-radius:50%;background:#ffc95c}
@media print{a.ub-wt-pill{display:none!important}}
</style>`;
/** "Walkthrough" in a client's portal side menu, only when the office shared at least one with them. */
export function wtPortalNavScript(lang: Lang, company: string) {
  const W = { label: t(lang, "wt.portalNav"), href: `/hub/walkthrough?guest=${encodeURIComponent(company)}` };
  return `(function(){var W=${jsonData(W)};function add(){var nav=document.querySelector("nav.side");if(!nav||nav.querySelector(".ub-wt-link"))return!!nav;
var a=document.createElement("a");a.className="side-btn ub-wt-link";a.href=W.href;a.setAttribute("aria-label",W.label);
var NS="http://www.w3.org/2000/svg",sv=document.createElementNS(NS,"svg");[["viewBox","0 0 24 24"],["fill","none"],["stroke","currentColor"],["stroke-width","1.8"],["stroke-linecap","round"],["stroke-linejoin","round"],["aria-hidden","true"]].forEach(function(x){sv.setAttribute(x[0],x[1]);});
["M12 3 3 8v8l9 5 9-5V8z","M3 8l9 5 9-5","M12 13v8"].forEach(function(d){var p=document.createElementNS(NS,"path");p.setAttribute("d",d);sv.appendChild(p);});a.appendChild(sv);
var l=document.createElement("span");l.className="side-lbl";l.textContent=W.label;a.appendChild(l);var me=nav.querySelector(".ubg-me");nav.insertBefore(a,me||null);return true;}
if(!add()){var n=0,h=setInterval(function(){if(add()||++n>40)clearInterval(h);},250);}})();`;
}
