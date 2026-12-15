// The one menu on pages that aren't the Project Hub (plan docs/plans/navigation.md step 3c/3d; owner 2026-12-11: "it
// should just be the project hub"). The Hub's side menu moves the Hub page's own buttons into groups (src/hub/nav.ts);
// pages without those buttons — the website's React pages (src/app/(app)/layout.tsx) and the Hub's stand-alone pages
// (/hub/subs, /hub/bills, /hub/estimate, /hub/costbook, /hub/walkthrough) — draw the SAME entries here as links:
//  - the same person's menu (hubMenu: src/lib/menu-def.ts + their own hide / order), same groups, words and order;
//  - Hub tabs open /hub#<tab> (the Hub keeps the picked project), Today opens /hub?go=today, Tools open the Hub with
//    ?tool=<id> (src/hub/topbar.ts clicks it), ✦ Ask / My Settings / pages open directly;
//  - computers: menu with words or icons (same device setting as the Hub, NAV_KEY); iPad: icons, the big menu slides over;
//    phones: 4 sections + More (same four as the Hub, the field crew's own four), More opens the whole menu as a sheet;
//  - one clock (src/hub/clock.ts) and one ✦ Ask (src/hub/assistant.ts) in a top bar, the same scripts as the Hub.
// Built on the server as HTML (every word escaped, icons from fixed constants); the script only toggles classes.
// Motion: the globals.css tokens (copied values on the stand-alone pages, which don't load globals.css).
import { NAV_KEY } from "@/lib/nav";
import { MENU_ICONS, TAB_ICONS, type IconPart } from "@/lib/menu-icons";
import { byId } from "@/lib/menu-def";
import { DICT, t, type Lang } from "@/lib/i18n";
import type { HubMenuItem } from "@/hub/nav";
import { CLOCK_STYLE, clockScript, type ClockState } from "@/hub/clock";
import { ASSISTANT_SCRIPT, ASSISTANT_STYLE } from "@/hub/assistant";

export type SiteMenu = { groups: [string, string, HubMenuItem[]][]; tools: string[]; hide: string[]; unread: number };
export interface SiteMenuOpts {
  menu: SiteMenu; lang: Lang; path: string; company: string;
  crew: boolean; clock: ClockState | null; assist: boolean;
  /** money switch on (Cost Book always); off: Cost Book only when the database lets them read it (book) */
  money: boolean; book: boolean;
  /** the company logo's address (lib/branding.ts logoUrl), shown on My Settings as in the Hub; null: the icon */
  logo?: string | null;
}

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const svg = (parts: IconPart[]) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
  parts.map(([tag, a]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${esc(v)}"`).join(" ")}/>`).join("")}</svg>`;
const ARROW = (d: string) => svg([["path", { d }]]);

const PHONE_MAIN = ["overview", "calendar", "photos", "punch"];
const CREW_MAIN = ["schedule", "punch", "time", "messages"];
const CREW_SHORT: Record<string, string> = { schedule: "hub.nav.sSchedule", punch: "hub.nav.sPunch", time: "hub.nav.sClock", messages: "hub.nav.sMessages" };
// Tools: where each opens from a page that isn't the Hub ([id, address, word key, icon, in "More Tools"])
const TOOLS: [string, string, string, string, boolean][] = [
  ["search", "/hub?tool=search", "hub.top.search", "search", false],
  ["assistant", "/assistant", "hub.tools.assistant", "spark", false],
  ["bell", "/hub?tool=bell", "hub.top.bell", "bell", false],
  ["log", "/hub?tool=log", "hub.top.log", "history", false],
  ["home", "/hub?tool=home", "hub.tools.allProjects", "projects", true],
  ["dates", "/hub?tool=dates", "hub.top.lookahead", "calendar", true],
  ["me", "/settings/me", "hub.top.mySettings", "me", true],
];

/** The page an entry opens from outside the Hub, or null when it has none here (Share needs the Hub's open project). */
function hrefOf(it: HubMenuItem, o: SiteMenuOpts): string | null {
  const [id, , kind, to] = it;
  if (kind === "today") return "/hub?go=today";
  if (kind === "share") return null;
  if (kind === "clock") return "/time";
  if (id === "costbook") return o.money || o.book ? "/hub/costbook" : null;
  if (kind === "tab") return it[5] ?? `/hub#${to}`;
  return to;
}
const onPath = (path: string, href: string) => !href.includes("#") && !href.includes("?") && href !== "/hub" && (path === href || path.startsWith(href + "/"));

/** The menu (aside + scrim) as HTML. */
export function siteMenuHtml(o: SiteMenuOpts): string {
  const L = (k: string) => esc(t(o.lang, k as never));
  const main = o.crew ? (o.clock ? CREW_MAIN : ["schedule", "punch", "messages", "photos"]) : PHONE_MAIN;
  const un = Math.max(0, Math.min(999, Math.floor(o.menu.unread || 0)));
  const entry = (it: HubMenuItem) => {
    const [id, label, kind, to] = it;
    const href = hrefOf(it, o); if (!href) return "";
    const tab = kind === "tab" ? to : "";
    const icon = svg((tab && TAB_ICONS[tab]) || it[4] || MENU_ICONS[byId(id)?.icon ?? ""] || []);
    const slot = main.indexOf(kind === "tab" ? to : id);
    const cls = `ubm-a${slot >= 0 ? " ubm-main" : ""}`;
    const n = id === "messages" && un ? `<span class="ubm-n" aria-hidden="true">${un > 99 ? "99+" : un}</span>` : "";
    const short = o.crew && CREW_SHORT[id] ? `<span class="ubm-s" aria-hidden="true">${L(CREW_SHORT[id])}</span>` : "";
    const lbl = `${icon}<span class="ubm-l">${esc(label)}</span>${short}${n}`;
    const aria = `aria-label="${esc(label)}${n ? ` (${un})` : ""}" title="${esc(label)}"${slot >= 0 ? ` data-slot="${slot + 1}"` : ""}`;
    // the crew's Time Clock opens the clock panel (src/hub/clock.ts) when time tracking is on
    if (kind === "clock") return `<button type="button" class="${cls}" id="ubm-clock" data-ub-clock data-ub-clock-dot ${aria}>${lbl}<span class="ubm-dot" aria-hidden="true"></span></button>`;
    return `<a class="${cls}" id="ubm-${esc(id)}" href="${esc(href)}"${tab ? ` data-tab="${esc(tab)}"` : ""} ${aria}${onPath(o.path, href) ? ' aria-current="page"' : ""}>${lbl}</a>`;
  };
  const groups = o.menu.groups.map(([g, head, items]) => {
    const list = items.map(entry).filter(Boolean).join("");
    return list ? `<div class="ubm-grp"${g ? ` data-grp="${esc(g)}"` : ""}>${head ? `<div class="ubm-h" role="presentation">${esc(head)}</div>` : ""}${list}</div>` : "";
  }).join("");
  const tool = ([id, href, key, icon]: (typeof TOOLS)[number]) =>
    `<a class="ubm-a ubm-tool" id="ubm-t-${id}" href="${href}"${id === "assistant" && o.assist ? " data-ubm-ask" : ""} aria-label="${L(key)}" title="${L(key)}"${onPath(o.path, href) ? ' aria-current="page"' : ""}>${id === "me" && o.logo ? `<img class="ubm-logo" src="${esc(o.logo)}" alt="">` : svg(MENU_ICONS[icon] ?? [])}<span class="ubm-l">${L(key)}</span></a>`;
  const mine = TOOLS.filter(([id]) => o.menu.tools.includes(id) && (id !== "assistant" || o.assist));
  const tools = mine.length ? `<div class="ubm-grp ubm-tools" data-grp="tools"><div class="ubm-h" role="presentation">${L("hub.nav.tools")}</div>${mine.filter((x) => !x[4]).map(tool).join("")}${
    mine.some((x) => x[4]) ? `<button type="button" class="ubm-a ubm-tool ubm-moretools" aria-expanded="false" aria-controls="ubm-mt" aria-label="${L("hub.tools.more")}" title="${L("hub.tools.more")}">${svg(MENU_ICONS.dots)}<span class="ubm-l">${L("hub.tools.more")}</span></button><div class="ubm-mt" id="ubm-mt" hidden>${mine.filter((x) => x[4]).map(tool).join("")}</div>` : ""}</div>` : "";
  const mini = mine.length ? `<button type="button" class="ubm-a ubm-mini" aria-label="${L("hub.nav.tools")}" title="${L("hub.nav.tools")}">${svg([["rect", { x: "4.5", y: "4.5", width: "6", height: "6", rx: "1.6" }], ["rect", { x: "13.5", y: "4.5", width: "6", height: "6", rx: "1.6" }], ["rect", { x: "4.5", y: "13.5", width: "6", height: "6", rx: "1.6" }], ["rect", { x: "13.5", y: "13.5", width: "6", height: "6", rx: "1.6" }]])}</button>` : "";
  return `<aside class="ubm" id="ubm" aria-label="${L("nav.mainMenu")}">`
    + `<div class="ubm-top"><b>${esc(o.company)}</b><button type="button" class="ubm-tog ubm-shrink" aria-label="${L("hub.nav.shrink")}" title="${L("hub.nav.shrink")}">${ARROW("M15 18l-6-6 6-6")}</button></div>`
    + `<button type="button" class="ubm-tog ubm-grow" aria-label="${L("hub.nav.grow")}" title="${L("hub.nav.grow")}">${ARROW("M9 18l6-6-6-6")}</button>${mini}`
    + `<nav class="ubm-list" aria-label="${L("nav.main")}">${groups}${tools}</nav>`
    + `<button type="button" class="ubm-more" aria-label="${L("hub.nav.moreSections")}" aria-expanded="false">${svg(MENU_ICONS.dots)}<span>${L("hub.nav.more")}</span>${un ? `<span class="ubm-n" aria-hidden="true">${un > 99 ? "99+" : un}</span>` : ""}</button>`
    + `</aside><div class="ubm-scrim" aria-hidden="true"></div>`;
}
/** The top bar the clock and ✦ Ask scripts fill. `flow`: its own row at the top of a stand-alone page; otherwise it sits
 *  inside the website's top bar (src/app/(app)/layout.tsx). */
export const siteBarHtml = (flow: boolean) => `<header class="topbar ubm-bar${flow ? " ubm-flow" : ""}"><div class="tb-c"></div><div class="tb-r"></div></header>`;

// The words the clock and ✦ Ask scripts read through window.UBL (the Hub page loads all of them; these pages only these).
function wordsHead(lang: Lang) {
  const W: Record<string, string> = {};
  for (const [k, v] of Object.entries(DICT[lang])) if (k.startsWith("hub.clock.") || k.startsWith("hub.ai.")) W[k] = v as string;
  return `(function(){var W=${JSON.stringify(W).replace(/</g, "\\u003c")},has=Object.prototype.hasOwnProperty;if(window.UBL)return;
window.UBL=function(k,v){var s=has.call(W,k)?W[k]:String(k);if(v)s=String(s).replace(/\\{(\\w+)\\}/g,function(m,x){return has.call(v,x)?String(v[x]):m;});return s;};})();`;
}

/** Big / small before the page paints (same rule and device setting as the Hub and the website). */
export const SITE_MENU_BOOT = `(function(){var s=null;try{s=localStorage.getItem(${JSON.stringify(NAV_KEY)})}catch(e){}var w=innerWidth,R=document.documentElement;R.classList.add("ubm-on");R.classList.toggle("ub-big",w>760&&w<1000?false:s?s==="big":w>=1000);})();`;

// shrink / grow, the iPad slide-over, the phone's More sheet, More Tools, ✦ Ask; classes only
const SCRIPT = `(function(){
var nav=document.getElementById("ubm");if(!nav||nav.getAttribute("data-on"))return;nav.setAttribute("data-on","1");
var R=document.documentElement,KEY=${JSON.stringify(NAV_KEY)},scrim=document.querySelector(".ubm-scrim");
var phone=function(){return innerWidth<=760;},pad=function(){return innerWidth>760&&innerWidth<1000;};
function setBig(v,save){R.classList.toggle("ub-big",v);if(save){try{localStorage.setItem(KEY,v?"big":"small");}catch(e){}}}
function sheet(v){nav.classList.toggle("ubm-open",v);R.classList.toggle("ubm-sheet",v);nav.querySelector(".ubm-more").setAttribute("aria-expanded",String(v));}
function close(){if(nav.classList.contains("ubm-open"))sheet(false);else if(pad())setBig(false,false);}
nav.querySelector(".ubm-shrink").addEventListener("click",function(){if(phone())sheet(false);else setBig(false,!pad());});
nav.querySelector(".ubm-grow").addEventListener("click",function(){setBig(true,!pad());});
var mini=nav.querySelector(".ubm-mini");if(mini)mini.addEventListener("click",function(){setBig(true,!pad());});
nav.querySelector(".ubm-more").addEventListener("click",function(){sheet(true);});
if(scrim)scrim.addEventListener("click",close);
var mt=nav.querySelector(".ubm-moretools"),mp=document.getElementById("ubm-mt");
if(mt&&mp)mt.addEventListener("click",function(){var v=mp.hidden;mp.hidden=!v;mt.setAttribute("aria-expanded",String(v));});
nav.addEventListener("click",function(e){
  var a=e.target.closest&&e.target.closest("[data-ubm-ask]");
  if(a){var ask=document.getElementById("ub-ask");if(ask){e.preventDefault();if(ask.getAttribute("aria-expanded")!=="true")ask.click();}}
  if(e.target.closest&&e.target.closest("a.ubm-a,[data-ub-clock],[data-ubm-ask]"))close();
});
// Escape folds More Tools first (as the Hub's More Tools pop-up closes on Escape), then the sheet / slide-over
addEventListener("keydown",function(e){if(e.key!=="Escape")return;if(mt&&mp&&!mp.hidden){mp.hidden=true;mt.setAttribute("aria-expanded","false");return;}close();});
addEventListener("resize",function(){if(!phone()&&nav.classList.contains("ubm-open"))sheet(false);});
// the selected entry in view when the menu is longer than the screen (e.g. Unpaid Bills, low in Money); the menu box only
var cur=phone()?null:nav.querySelector('.ubm-a[aria-current="page"]');
if(cur){var nr=nav.getBoundingClientRect(),cr=cur.getBoundingClientRect();if(cr.bottom>nr.bottom||cr.top<nr.top)nav.scrollTop+=cr.top-nr.top-nr.height/2+cr.height/2;}
})();`;

/** The scripts (menu, words, clock, ✦ Ask), without <script> tags: the caller adds its nonce. */
export function siteMenuScript(o: SiteMenuOpts) {
  // Ask first, then the clock: each goes in front, so the bar reads Clock · Ask as in the Hub
  return [SCRIPT, wordsHead(o.lang), o.assist ? ASSISTANT_SCRIPT : "", o.clock ? clockScript(o.clock) : ""].filter(Boolean).join("\n;");
}

// The look of the Hub's menu (src/hub/nav.ts + the Hub page's .side), for pages without the Hub's stylesheet.
export const SITE_MENU_CSS = `
.ubm{position:fixed;left:18px;top:18px;bottom:18px;z-index:40;width:64px;display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 8px;box-sizing:border-box;
  border-radius:24px;background:rgba(20,19,21,.95);border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 50px -20px rgba(0,0,0,.6);
  font:500 14px "IBM Plex Sans",system-ui,sans-serif;color:#fff;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:none}
.ubm::-webkit-scrollbar{display:none}
.ubm *{box-sizing:border-box}
.ubm-list{display:flex;flex-direction:column;align-items:center;gap:2px;width:100%}
.ubm-grp{display:flex;flex-direction:column;align-items:center;gap:2px;width:100%}
.ubm-grp+.ubm-grp{margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,.1)}
.ubm-h,.ubm-top,.ubm-more,.ubm-scrim,.ubm-s,.ubm-tools,.ubm .ubm-l{display:none}
.ubm-a{position:relative;display:grid;place-items:center;width:46px;height:42px;flex:none;padding:0;border:0;border-radius:999px;background:transparent;
  color:rgba(255,255,255,.72);text-decoration:none;font:inherit;cursor:pointer;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1)),color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1)),transform var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ubm-a svg{width:20px;height:20px;flex:none}
.ubm-logo{width:22px;height:22px;flex:none;border-radius:6px;object-fit:cover}
.ubm-a:active{transform:scale(.97)}
@media (hover:hover) and (pointer:fine){.ubm-a:hover{background:rgba(255,255,255,.08);color:#fff}}
.ubm-a[aria-current="page"]{background:#f4f1ec;color:#141316}
.ubm-a:focus-visible,.ubm-tog:focus-visible,.ubm-more:focus-visible{outline:2px solid #6aa8ff;outline-offset:2px}
.ubm-n{position:absolute;top:2px;right:2px;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:#6aa8ff;color:#0d1420;font:700 9.5px/16px "IBM Plex Sans",system-ui,sans-serif;text-align:center}
.ubm-dot{display:none;position:absolute;top:6px;right:8px;width:8px;height:8px;border-radius:50%;background:#5ee69a;box-shadow:0 0 0 2px rgba(20,19,21,.95)}
.ubm-a[data-on="true"] .ubm-dot{display:block}
.ubm-tog{display:grid;place-items:center;width:34px;height:34px;flex:none;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;cursor:pointer;padding:0}
.ubm-tog svg{width:18px;height:18px}
.ubm-grow{width:46px;border-radius:999px;margin-bottom:2px}
.ubm-mt[hidden]{display:none!important}
/* the top bar: the clock and ✦ Ask (src/hub/clock.ts, src/hub/assistant.ts look for header.topbar .tb-r) */
.ubm-bar{display:flex;align-items:center;justify-content:flex-end;gap:10px;font:500 14px "IBM Plex Sans",system-ui,sans-serif;color:#fff}
.ubm-bar .tb-c{flex:1;min-width:0}.ubm-bar .tb-r{display:flex;gap:10px;align-items:center}
.ubm-barslot{display:contents}.ubm-bar:not(.ubm-flow) .tb-c{display:none}
.ubm-bar.ubm-flow{padding:14px 18px 0;max-width:1590px;margin:0 auto}
.ubm-bar .tb-r:empty{display:none}
@media (min-width:761px){
  html.ub-big .ubm{width:236px;align-items:stretch;padding:12px 10px}
  html.ub-big .ubm-top{display:flex;align-items:center;gap:8px;padding:4px 4px 10px 10px;margin-bottom:4px;border-bottom:1px solid rgba(255,255,255,.1)}
  html.ub-big .ubm-top b{flex:1;min-width:0;font:600 15px "IBM Plex Sans",system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  html.ub-big .ubm-grow,html.ub-big .ubm .ubm-mini{display:none}
  html.ub-big .ubm-list,html.ub-big .ubm-grp{align-items:stretch}
  html.ub-big .ubm-grp+.ubm-grp{margin-top:0;padding-top:0;border-top:0}
  html.ub-big .ubm-h{display:block;padding:14px 12px 6px;font:600 10.5px "IBM Plex Sans",system-ui,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.62)}
  html.ub-big .ubm-tools{display:flex}
  html.ub-big .ubm-a{width:100%;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:flex-start;gap:12px;padding:0 12px}
  html.ub-big .ubm .ubm-l{display:block;flex:1;min-width:0;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  html.ub-big .ubm-n{position:static;margin-left:auto}
  html.ub-big .ubm-dot{position:static;margin-left:auto}
  html.ub-big .ubm-mt{display:flex;flex-direction:column;gap:2px;padding-left:10px}
}
/* iPad: icons; the big menu slides over the page */
@media (min-width:761px) and (max-width:999px){
  html.ub-big .ubm{z-index:60;box-shadow:0 30px 80px -20px rgba(0,0,0,.7)}
  html.ub-big .ubm-scrim{display:block;position:fixed;inset:0;z-index:55;background:rgba(0,0,0,.35)}
}
/* phones: 4 sections with words + More; More opens the whole menu as a sheet */
@media (max-width:760px){
  .ubm{top:auto;left:50%;right:auto;bottom:calc(10px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);width:calc(100vw - 20px);max-width:420px;
    flex-direction:row;justify-content:space-around;padding:6px;border-radius:22px;overflow:visible}
  .ubm:not(.ubm-open) .ubm-list{display:contents}
  .ubm:not(.ubm-open) .ubm-grp{display:contents}
  .ubm:not(.ubm-open) .ubm-a:not(.ubm-main),.ubm:not(.ubm-open) .ubm-h,.ubm:not(.ubm-open) .ubm-tog,.ubm:not(.ubm-open) .ubm-mini,.ubm:not(.ubm-open) .ubm-mt{display:none!important}
  .ubm:not(.ubm-open) .ubm-a.ubm-main,.ubm:not(.ubm-open) .ubm-more{order:var(--o,0);flex:1;width:auto;height:52px;border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:0 2px;min-width:0}
  .ubm:not(.ubm-open) .ubm-a.ubm-main .ubm-l{display:block;font:500 10.5px "IBM Plex Sans",system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
  .ubm:not(.ubm-open) .ubm-a.ubm-main:has(.ubm-s) .ubm-l{display:none}
  .ubm:not(.ubm-open) .ubm-a.ubm-main .ubm-s{display:block;font:500 10.5px "IBM Plex Sans",system-ui,sans-serif;white-space:nowrap}
  .ubm-a[data-slot="1"]{--o:1}.ubm-a[data-slot="2"]{--o:2}.ubm-a[data-slot="3"]{--o:3}.ubm-a[data-slot="4"]{--o:4}.ubm-more{--o:5}
  .ubm-more{position:relative;display:flex;border:0;background:transparent;color:rgba(255,255,255,.72);font:500 10.5px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer}
  .ubm-more svg{width:21px;height:21px}
  .ubm-n{top:4px;right:calc(50% - 20px)}
  .ubm.ubm-open{left:0;right:0;bottom:0;top:auto;transform:none;width:100%;max-width:none;max-height:82vh;overflow-y:auto;flex-direction:column;align-items:stretch;
    border-radius:24px 24px 0 0;padding:8px 14px calc(18px + env(safe-area-inset-bottom,0px));gap:2px;z-index:60;background:rgba(20,19,21,.97)}
  .ubm.ubm-open .ubm-top{display:flex;align-items:center;padding:10px 4px 6px 10px}
  .ubm.ubm-open .ubm-top b{flex:1;font:600 16px "IBM Plex Sans",system-ui,sans-serif}
  .ubm.ubm-open .ubm-shrink{border-radius:999px;border:0;background:rgba(255,255,255,.1);width:36px;height:36px}
  .ubm.ubm-open .ubm-grow,.ubm.ubm-open .ubm-mini,.ubm.ubm-open .ubm-more{display:none}
  .ubm.ubm-open .ubm-list,.ubm.ubm-open .ubm-grp{align-items:stretch}
  .ubm.ubm-open .ubm-grp+.ubm-grp{margin-top:0;padding-top:0;border-top:0}
  .ubm.ubm-open .ubm-tools{display:flex;order:-1}
  .ubm.ubm-open .ubm-list{display:flex}
  .ubm.ubm-open .ubm-h{display:block;padding:14px 12px 6px;font:600 11px "IBM Plex Sans",system-ui,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.62)}
  .ubm.ubm-open .ubm-a{width:100%;height:48px;display:flex;flex-direction:row;justify-content:flex-start;align-items:center;gap:14px;padding:0 12px;border-radius:14px}
  .ubm.ubm-open .ubm-l{display:block;flex:1;font:500 15px "IBM Plex Sans",system-ui,sans-serif;text-align:left}
  .ubm.ubm-open .ubm-n,.ubm.ubm-open .ubm-dot{position:static;margin-left:auto}
  .ubm.ubm-open .ubm-mt{display:flex;flex-direction:column;gap:2px;padding-left:10px}
  html.ubm-sheet .ubm-scrim{display:block;position:fixed;inset:0;z-index:55;background:rgba(0,0,0,.45)}
  html.ubm-sheet,html.ubm-sheet body{overflow:hidden}
  .ubm-bar.ubm-flow{padding:10px 12px 0}
}
@media (prefers-reduced-motion:reduce){.ubm-a,.ubm-tog{transition:none}.ubm-a:active{transform:none}}
@media print{.ubm,.ubm-scrim,.ubm-bar{display:none!important}}
`;

/** Everything the stand-alone pages need in <head> (they don't load globals.css): the menu, clock and ✦ Ask styles,
 *  the page pushed clear of the menu, and the motion tokens' values. */
export function siteMenuHead(o: SiteMenuOpts) {
  return `<style>:root{--ease-out:cubic-bezier(0.23,1,0.32,1);--dur-press:120ms}${SITE_MENU_CSS}
@media (min-width:761px){html.ubm-on body{padding-left:92px!important}html.ubm-on.ub-big body{padding-left:268px!important}}
@media (min-width:761px) and (max-width:999px){html.ubm-on.ub-big body{padding-left:92px!important}}
@media (max-width:760px){html.ubm-on body{padding-bottom:calc(96px + env(safe-area-inset-bottom,0px))!important}}
@media print{html.ubm-on body{padding:0!important}}</style>${o.clock ? CLOCK_STYLE : ""}${o.assist ? ASSISTANT_STYLE : ""}`;
}

/** A stand-alone page with the one menu: the "back to Hub" pill goes, the menu, top bar and scripts come in. */
export function withSiteMenu(html: string, o: SiteMenuOpts, nonce: string) {
  const n = nonce ? ` nonce="${esc(nonce)}"` : "";
  return html
    .replace(/<a id="ub-hub" [^>]*>[\s\S]*?<\/a>/, "")
    .replace("</head>", () => `<script${n}>${SITE_MENU_BOOT}</script>${siteMenuHead(o)}</head>`)
    .replace(/<body([^>]*)>/, (m) => `${m}${siteMenuHtml(o)}${siteBarHtml(true)}`)
    .replace(/<\/body>(?![\s\S]*<\/body>)/, () => `<script${n}>${siteMenuScript(o)}</script></body>`);
}
