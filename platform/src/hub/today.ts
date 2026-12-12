// "Today" on the Project Hub's overview (owner 2026-12-09: staff land in the Hub instead of Home, so what Home had that
// the Hub didn't comes along): my clock, who is on the clock (owner / admin / office), my to-dos, open notes from
// clients and subs (the "Old Home page" link went with the one menu, plan docs/plans/navigation.md step 2). Built on the server for the signed-in person (route.ts, staff
// only), every value escaped; shown above the overview and Company View only. The clock part follows the clock
// panel live (src/hub/clock.ts updates [data-ub-clock-*]); the rest is as of page load.
import { t, tn, type Lang } from "@/lib/i18n";
import { isOverdue } from "@/lib/format";
import type { MyWork } from "@/lib/my-work";

export type TodayData = {
  clock: { on: boolean; project: string; ref?: string; since: string } | null;   // null: time tracking not set up
  crew: { name: string; project: string }[] | null;               // managers only
  work: { open: number; overdue: number };
  /** My Work (the old /my-work page's sections, src/lib/my-work.ts) and the open projects' names; null: couldn't read */
  myWork: MyWork | null;
  projectNames: Record<string, string>;
  notes: { title: string; project: string; projectId: string; isNew: boolean }[];
  notesNew: number;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const ID = /^[0-9a-f-]{36}$/;

export const TODAY_STYLE = `<style>
#ub-today{display:none;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin:0 0 16px}
main:has(> #v-overview:not([hidden])) > #ub-today,main:has(> #v-company:not([hidden])) > #ub-today{display:grid}
#ub-today .ubt{background:rgba(22,21,23,.95);border-radius:22px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;min-width:0;
  box-shadow:0 10px 28px -14px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08);color:#fff;font:14px/1.4 "IBM Plex Sans",system-ui,sans-serif}
#ub-today h3{margin:0;font:600 11px "IBM Plex Sans",system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.68);display:flex;gap:8px;align-items:center}
#ub-today h3 .n{letter-spacing:0;text-transform:none;font-weight:600;padding:1px 8px;border-radius:999px;background:rgba(255,255,255,.1);color:rgba(255,255,255,.86)}
#ub-today .ubt-main{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
#ub-today .ubt-main>span{flex:1;min-width:0}
#ub-today .ubt-main>.ubt-dot{flex:none}
#ub-today .ubt-dot{flex:none;width:10px;height:10px;border-radius:50%;background:#5ee69a;box-shadow:0 0 0 4px rgba(94,230,154,.18)}
#ub-today a,#ub-today button.ubt-go{color:inherit;text-decoration:none}
#ub-today .ubt-go{display:inline-flex;align-items:center;height:34px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);
  color:#fff;font:600 13px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer;white-space:nowrap;flex:none}
#ub-today .ubt-go.primary{background:#f4f1ec;color:#141316;border-color:#f4f1ec}
@media (hover:hover) and (pointer:fine){#ub-today .ubt-go:hover{background:rgba(255,255,255,.16)}#ub-today .ubt-go.primary:hover{background:#fff}#ub-today a.ubt-row:hover{background:rgba(255,255,255,.1)}}
#ub-today .ubt-row{display:flex;gap:8px;align-items:baseline;padding:5px 8px;margin:0 -8px;border-radius:10px;min-width:0}
#ub-today .ubt-row b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
#ub-today .ubt-row span{color:rgba(255,255,255,.68);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
#ub-today .ubt-row em{font-style:normal;font-size:11px;font-weight:600;color:#6aa8ff;flex:none}
#ub-today .ubt-big{font:700 24px/1.1 Archivo,"IBM Plex Sans",sans-serif}
#ub-today .ubt-bad{color:#ff7d7d}
#ub-today .ubt-muted{color:rgba(255,255,255,.68)}
#ub-today .ubt-foot{margin-top:auto;font-size:13px;color:rgba(255,255,255,.75)}
#ub-today [hidden]{display:none!important}
/* My Work: the person's own items, full width under the boxes (one menu, owner 2026-12-11: was the /my-work page) */
#ub-today .ubt-work{grid-column:1/-1}
#ub-today .ubt-work h4{margin:6px 0 2px;font:600 12.5px "IBM Plex Sans",system-ui,sans-serif;color:rgba(255,255,255,.8);display:flex;gap:8px;align-items:center}
#ub-today .ubt-work h4 .n{font-weight:600;padding:0 7px;border-radius:999px;background:rgba(255,255,255,.1);font-size:11.5px}
#ub-today .ubt-work h4.bad{color:#ff9d9d}
#ub-today .ubt-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:4px 22px}
#ub-today .ubt-row i{font-style:normal;font-size:12px;color:rgba(255,255,255,.68);flex:none}
#ub-today .ubt-row i.ubt-bad{color:#ff9d9d}
@media (max-width:760px){#ub-today{grid-template-columns:1fr;gap:10px;margin-bottom:12px}#ub-today .ubt{padding:12px 14px;border-radius:18px}}
@media (pointer:coarse){#ub-today .ubt-go{height:44px}}
@media print{#ub-today{display:none!important}}
</style>`;

export function todayHtml(d: TodayData, lang: Lang) {
  const tiles: string[] = [];
  if (d.clock) {
    const on = `<div class="ubt-main" data-ub-clock-state="on"${d.clock.on ? "" : " hidden"}><span class="ubt-dot" aria-hidden="true"></span><span>${esc(t(lang, "onclock.at"))} <b data-ub-clock-project>${esc(d.clock.project)}</b> · <span data-ub-clock-since></span></span><button type="button" class="ubt-go" data-ub-clock>${esc(t(lang, "onclock.out"))}</button></div>`;
    const off = `<div class="ubt-main" data-ub-clock-state="off"${d.clock.on ? " hidden" : ""}><span>${esc(t(lang, "onclock.notIn"))}</span><button type="button" class="ubt-go primary" data-ub-clock>${esc(t(lang, "onclock.in"))}</button></div>`;
    const crew = d.crew
      ? `<div class="ubt-foot"><a href="/time/review">${esc(t(lang, "onclock.now"))}: <b>${d.crew.length}</b>${d.crew.length ? " · " + esc(d.crew.slice(0, 3).map((c) => c.name).join(", ")) + (d.crew.length > 3 ? " …" : "") : ""} ›</a></div>`
      : "";
    tiles.push(`<section class="ubt"><h3>${esc(t(lang, "hub.today.clock"))}</h3>${on}${off}${crew}</section>`);
  }
  const w = d.work;
  if (d.myWork) tiles.push(myWorkHtml(d, lang));
  else tiles.push(`<section class="ubt"><h3>${esc(t(lang, "hub.today.myWork"))}</h3><div class="ubt-main"><span>${w.open
    ? `<span class="ubt-big">${w.open}</span> <span class="ubt-muted">${esc(t(lang, "hub.today.open"))}</span>${w.overdue ? ` · <b class="ubt-bad">${esc(tn(lang, "hub.today.overdue", w.overdue))}</b>` : ""}`
    : `<span class="ubt-muted">${esc(t(lang, "hub.today.nothing"))}</span>`}</span></div></section>`);
  if (d.notes.length) {
    const rows = d.notes.slice(0, 3).map((n) => `<a class="ubt-row" href="/projects/${ID.test(n.projectId) ? n.projectId : ""}/notes"><b>${esc(n.title)}</b><span>${esc(n.project)}</span>${n.isNew ? `<em>${esc(t(lang, "home.new"))}</em>` : ""}</a>`).join("");
    tiles.push(`<section class="ubt"><h3>${esc(t(lang, "home.guestH"))}<span class="n">${esc(d.notesNew ? t(lang, "home.nNew", { n: d.notesNew }) : t(lang, "home.nOpen", { n: d.notes.length }))}</span></h3>${rows}</section>`);
  }
  return `<div id="ub-today" aria-label="${esc(t(lang, "hub.today.title"))}" role="region">${tiles.join("")}</div>`;
}

// My Work: the sections of the old /my-work page (Overdue, Assigned to me, Waiting on my answer, Recently changed), each
// item opening on its project page. Same items, same rules (src/lib/my-work.ts); 25 per section, as the page had.
const SECTION: Record<string, Parameters<typeof t>[1]> = { overdue: "work.overdue", mine: "work.mine", waiting: "work.waiting", recent: "work.recent" };
function myWorkHtml(d: TodayData, lang: Lang) {
  const m = d.myWork!;
  const day = (s: string) => { const x = new Date(s + "T12:00:00Z"); return isNaN(+x) ? s : x.toLocaleDateString(lang === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" }); };
  const row = (i: MyWork["sections"][number]["items"][number]) => {
    const href = ID.test(i.project_id) && ID.test(i.id) ? `/projects/${i.project_id}?item=${i.id}` : "";
    const late = isOverdue(i);
    const inner = `<b>${esc(i.title || "")}</b><span>${esc(d.projectNames[i.project_id] ?? "")}</span>${i.due_date ? `<i${late ? ' class="ubt-bad"' : ""}>${esc(day(i.due_date))}</i>` : ""}`;
    return href ? `<a class="ubt-row" href="${href}">${inner}</a>` : `<div class="ubt-row">${inner}</div>`;
  };
  const empty: Record<string, string> = { mine: t(lang, "work.mineEmpty"), recent: t(lang, "work.recentEmpty") };
  const body = m.empty ? `<p class="ubt-muted" style="margin:0">${esc(t(lang, "work.emptyP"))}</p>`
    : `<div class="ubt-cols">${m.sections.map((sec) => `<div class="ubt-sec" data-work="${sec.key}"><h4${sec.key === "overdue" ? ' class="bad"' : ""}>${esc(t(lang, SECTION[sec.key]))}<span class="n">${sec.items.length}</span></h4>${
      sec.items.length ? sec.items.slice(0, 25).map(row).join("") : `<p class="ubt-muted" style="margin:2px 0 6px;font-size:13px">${esc(empty[sec.key] ?? "")}</p>`}${
      sec.key === "mine" && m.nextDue.length ? `<p class="ubt-muted" style="margin:4px 0 0;font-size:12.5px">${esc(t(lang, "work.nextDue"))} ${esc(m.nextDue.join(", "))}</p>` : ""}</div>`).join("")}</div>`;
  return `<section class="ubt ubt-work" id="ub-mywork"><h3>${esc(t(lang, "work.title"))}<span class="n">${esc(tn(lang, "work.openItems", m.open))}</span></h3>${body}
<div class="ubt-foot"><a href="/settings/me#home">${esc(t(lang, "work.customize"))} ›</a></div></section>`;
}

/** Puts the Today boxes at the top of the Hub's main area (above the overview / Company View). Unchanged if the
 *  page's text changed (no box rather than a guess). */
export function withToday(html: string, block: string) {
  const at = "<main>\n    <section id=\"v-overview\"";
  if (html.split(at).length !== 2) return html;
  return html.replace(at, () => `<main>\n    ${block}<section id="v-overview"`);
}
