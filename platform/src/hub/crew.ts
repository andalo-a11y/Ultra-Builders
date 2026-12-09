// Field crew home (owner 2026-12-09: "when they enter on the iPhone or a computer or an iPad, they need to be able to
// see the clock in time button and the message board very easily … the main things they're going to use is the
// schedule, the punch list stuff, messaging, the time clock for sure, and then after that, site photos").
// Our own crew only: Hub staff with role "field" (foremen are field staff with the foreman switch). Never office, owner
// or admin, never Portals guests (route.ts adds this to the staff Hub for role "field" only).
//  - Two big buttons at the top of the landing screen (overview / Company View), on every screen size:
//    Clock In / Clock Out with the job and the time so far (the existing clock panel, src/hub/clock.ts, through
//    data-ub-clock; no new clock flow) and Messages with the unread number (/messages).
//  - The side menu and the phone bar in the order they use things: src/hub/nav.ts (window.__ubCrew, set inline).
// Built on the server for the signed-in person; every value escaped. The clock part follows the clock panel live
// (clock.ts updates [data-ub-clock-*]). Words: hub.crew.* (src/lib/i18n). Motion: the globals.css press tokens
// (--dur-press 120ms, --ease-out), copied here because the Hub page has no tokens of its own (docs/design/MOTION.md).
import { t, tn, type Lang } from "@/lib/i18n";

export type CrewData = { clock: { on: boolean; project: string; since: string } | null; unread: number };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// icons as [tag, attributes]: the menu builds them with createElementNS (no raw HTML in the browser)
export type IconPart = [string, Record<string, string>];
export const CLOCK_ICON: IconPart[] = [["circle", { cx: "12", cy: "13", r: "7.5" }], ["path", { d: "M12 9.5V13l2.5 1.6" }], ["path", { d: "M9.5 3h5" }]];
export const CHAT_ICON: IconPart[] = [["path", { d: "M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.4A8.4 8.4 0 1 1 21 11.5z" }]];
const parts = (p: IconPart[]) => p.map(([tag, a]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
const CLOCK_ICON_D = parts(CLOCK_ICON), CHAT_ICON_D = parts(CHAT_ICON);

export const CREW_STYLE = `<style>
#ub-crew{--dur-press:120ms;--ease-out:cubic-bezier(0.23,1,0.32,1);display:none;grid-template-columns:1fr 1fr;gap:14px;margin:0 0 16px}
main:has(> #v-overview:not([hidden])) > #ub-crew,main:has(> #v-company:not([hidden])) > #ub-crew{display:grid}
#ub-crew [hidden]{display:none!important}
#ub-crew .ubc{position:relative;display:flex;align-items:center;gap:14px;min-height:76px;padding:12px 18px;border-radius:22px;min-width:0;cursor:pointer;text-align:left;
  border:1px solid rgba(255,255,255,.16);background:rgba(20,19,21,.95);color:#fff;font:15px/1.3 "IBM Plex Sans",system-ui,sans-serif;text-decoration:none;
  box-shadow:0 10px 28px -14px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08);
  transition:background-color .15s ease,border-color .15s ease,color .15s ease,transform var(--dur-press) var(--ease-out)}
#ub-crew .ubc:active{transform:scale(.97)}
#ub-crew .ubc:focus-visible{outline:2px solid #6aa8ff;outline-offset:2px}
#ub-crew .ubc-ic{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;flex:none;background:rgba(255,255,255,.1)}
#ub-crew .ubc-ic svg{width:26px;height:26px}
#ub-crew .ubc-t{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
#ub-crew .ubc-t b{font:700 20px/1.15 Archivo,"IBM Plex Sans",sans-serif;letter-spacing:.005em}
#ub-crew .ubc-t small{font-size:13.5px;color:rgba(255,255,255,.72);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#ub-crew .ubc-t>span{display:flex;flex-direction:column;gap:2px;min-width:0}
/* off the clock: the light button (the one thing to press); on the clock: green ring and dot */
#ub-crew .ubc-clock[data-on="false"]{background:#f4f1ec;border-color:#f4f1ec;color:#141316}
#ub-crew .ubc-clock[data-on="false"] .ubc-ic{background:rgba(0,0,0,.08)}
#ub-crew .ubc-clock[data-on="false"] small{color:rgba(20,19,22,.68)}
#ub-crew .ubc-clock[data-on="true"]{border-color:rgba(94,230,154,.6)}
#ub-crew .ubc-clock[data-on="true"] .ubc-ic{background:rgba(94,230,154,.16);color:#5ee69a}
#ub-crew .ubc-dot{display:none;flex:none;width:10px;height:10px;border-radius:50%;background:#5ee69a;box-shadow:0 0 0 4px rgba(94,230,154,.18)}
#ub-crew .ubc-clock[data-on="true"] .ubc-dot{display:block}
#ub-crew .ubc-n{flex:none;min-width:30px;height:30px;padding:0 9px;border-radius:999px;background:#6aa8ff;color:#0d1420;font:700 15px/30px "IBM Plex Sans",system-ui,sans-serif;text-align:center}
@media (hover:hover) and (pointer:fine){#ub-crew .ubc:hover{background:rgba(40,38,42,.95)}#ub-crew .ubc-clock[data-on="false"]:hover{background:#fff}}
@media (max-width:600px){#ub-crew{grid-template-columns:1fr;gap:10px;margin-bottom:12px}#ub-crew .ubc{min-height:68px;padding:10px 14px;border-radius:18px}
  #ub-crew .ubc-ic{width:42px;height:42px}#ub-crew .ubc-t b{font-size:19px}}
@media (prefers-reduced-motion:reduce){#ub-crew .ubc:active{transform:none}}
@media print{#ub-crew{display:none!important}}
/* the menu entries nav.ts adds for the crew (Messages, Time Clock): links and buttons that look like the tabs */
.ub-nav a.side-btn{text-decoration:none}
.ub-nav .side-btn.ub-x{font:inherit}
.ub-nav .side-btn .ub-cdot{display:none;position:absolute;top:6px;right:8px;width:8px;height:8px;border-radius:50%;background:#5ee69a;box-shadow:0 0 0 2px rgba(20,19,21,.95)}
.ub-nav .side-btn[data-on="true"] .ub-cdot{display:block}
.ub-nav .ub-short{display:none}
@media (min-width:761px){body.ub-big .ub-nav .side-btn .ub-cdot{position:static;margin-left:auto;flex:none}}
@media (max-width:760px){
  /* phone bar: Schedule · Punch List · Clock · Messages · More, with short words */
  body.ub-crew .side.ub-nav:not(.ub-open)>[data-ub-slot="1"]{order:1}body.ub-crew .side.ub-nav:not(.ub-open)>[data-ub-slot="2"]{order:2}
  body.ub-crew .side.ub-nav:not(.ub-open)>[data-ub-slot="3"]{order:3}body.ub-crew .side.ub-nav:not(.ub-open)>[data-ub-slot="4"]{order:4}
  body.ub-crew .side.ub-nav:not(.ub-open)>.ub-more{order:5}
  body.ub-crew .side.ub-nav:not(.ub-open) .side-btn.ub-main .side-lbl{display:none}
  body.ub-crew .side.ub-nav:not(.ub-open) .side-btn.ub-main .ub-short{display:block;font:500 10.5px "IBM Plex Sans",system-ui,sans-serif;white-space:nowrap;pointer-events:none}
  body.ub-crew .side.ub-nav:not(.ub-open) .side-btn .ub-cdot{top:5px;right:calc(50% - 17px)}
  /* the More sheet: Site Photos first, then the tools and the rest */
  body.ub-crew .side.ub-nav.ub-open>.ub-top{order:-3}
  body.ub-crew .side.ub-nav.ub-open>.side-btn[data-tab="photos"]{order:-2}
  body.ub-crew .side.ub-nav.ub-open .side-btn .ub-cdot{position:static;margin-left:auto}
}
</style>`;

/** The two big buttons for the field crew's landing screen. No clock (time tracking not set up) → Messages only. */
export function crewHtml(d: CrewData, lang: Lang) {
  const parts: string[] = [];
  if (d.clock) {
    const c = d.clock;
    parts.push(`<button type="button" class="ubc ubc-clock" id="ub-crew-clock" data-ub-clock data-ub-clock-dot data-on="${c.on ? "true" : "false"}">`
      + `<span class="ubc-ic">${svg(CLOCK_ICON_D)}</span><span class="ubc-t">`
      + `<span data-ub-clock-state="off"${c.on ? " hidden" : ""}><b>${esc(t(lang, "hub.crew.in"))}</b><small>${esc(t(lang, "hub.crew.notIn"))}</small></span>`
      + `<span data-ub-clock-state="on"${c.on ? "" : " hidden"}><b>${esc(t(lang, "hub.crew.out"))}</b><small><span data-ub-clock-since></span> · ${esc(t(lang, "hub.crew.onAt", { project: "\u0000" })).replace("\u0000", `<span data-ub-clock-project>${esc(c.project)}</span>`)}</small></span>`
      + `</span><span class="ubc-dot" aria-hidden="true"></span></button>`);
  }
  const n = Math.max(0, Math.floor(d.unread || 0));
  const shown = n > 99 ? "99+" : String(n);
  parts.push(`<a class="ubc ubc-msg" id="ub-crew-msg" href="/messages"><span class="ubc-ic">${svg(CHAT_ICON_D)}</span><span class="ubc-t"><b>${esc(t(lang, "hub.crew.msg"))}</b>`
    + `<small>${esc(n ? tn(lang, "hub.crew.unread", n) : t(lang, "hub.crew.noUnread"))}</small></span>${n ? `<span class="ubc-n" aria-hidden="true">${shown}</span>` : ""}</a>`);
  return `<div id="ub-crew" role="region" aria-label="${esc(t(lang, "hub.crew.title"))}">${parts.join("")}</div>`;
}

/** Puts the crew buttons first in the Hub's main area (above Today and the overview). Unchanged if the page's text
 *  changed (no buttons rather than a guess); the menu entries still come from nav.ts. */
export function withCrew(html: string, block: string) {
  const at = "<main>\n    ";
  if (html.split(at).length !== 2) return html;
  return html.replace(at, () => `${at}${block}`);
}
