import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { calType, hubSummary, localDate, localHour, TZ, type HubEvent } from "@/lib/hub-summary";
import HomeCalendar from "./HomeCalendar";
import { HubCard, HubLink } from "./HubCard";
import OnClock from "./OnClock";
import { isAdmin, isManager } from "@/lib/roles";
import { ChooseBackgroundPrompt } from "@/components/LookSettings";
import { getT } from "@/lib/i18n/server";
import { fmtDate, labelOf, type T } from "@/lib/i18n";
import { prefetchUrls } from "@/hub/bundle";
import { assistantOn } from "@/lib/menu";
export async function generateMetadata() { return { title: (await getT())("nav.home") }; }

// Home: the company dashboard in the Project Hub's look. Today's due items, the next two weeks,
// punch lists by project, and every project as a photo card that opens it in the Hub.

const dayLabel = (t: T, iso: string, today: string) => {
  if (iso === today) return t("home.today");
  return fmtDate(t.lang, iso, { weekday: "short", month: "short", day: "numeric" });
};
function breakdown(t: T, list: HubEvent[]) {
  const n = (k: string) => list.filter((e) => e.type === k).length;
  const parts = [
    n("deadline") && t.n("home.b.due", n("deadline")),
    n("inspection") && t.n("home.b.insp", n("inspection")),
    n("work") && t.n("home.b.work", n("work")),
  ].filter(Boolean) as string[];
  const rest = list.length - n("deadline") - n("inspection") - n("work");
  if (rest > 0) parts.push(t.n("home.b.other", rest));
  return parts.join(" · ") || t("home.nothingScheduled");
}

const I = {
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></>,
  cal: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  check: <><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></>,
  house: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />,
};
const Svg = ({ k }: { k: keyof typeof I }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{I[k]}</svg>;

export default async function Home() {
  const ctx = await getCtx();
  // clients and subs see items only inside each project (0014): their start page is the project list
  // portal guests (0024) open the Project Hub itself
  if (!ctx.active) redirect(!ctx.companies.length && ctx.guestOf.length ? (ctx.guestOf.some((g) => g.portal_id) ? "/hub" : "/projects") : "/my-work");
  const sb = await supabaseServer();
  const t = await getT();
  const [s, { data: synced }] = await Promise.all([hubSummary(sb, ctx.active.id), sb.rpc("hub_last_sync", { p_company: ctx.active.id })]);
  const syncedLine = synced ? t("home.synced", { when: new Date(synced as string).toLocaleString(t.lang === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ }) }) : "";
  const today = localDate();
  const hour = localHour();
  const hello = t(hour < 12 ? "hello.morning" : hour < 17 ? "hello.afternoon" : "hello.evening");
  const first = ctx.name.split(" ")[0];
  const dateLine = fmtDate(t.lang, new Date(), { weekday: "long", month: "short", day: "numeric", timeZone: TZ });
  const punchRows = s.projects.filter((p) => p.open > 0).sort((a, b) => b.open - a.open).slice(0, 8);

  if (!s.ready) {
    return (
      <>
        <div className="h-panel h-hello"><div style={{ flex: 1 }}><h1>{hello}, {first}</h1><p>{dateLine}</p></div></div>
        {ctx.active.branding?.chosen !== true && isAdmin(ctx.active.role) && <ChooseBackgroundPrompt companyId={ctx.active.id} />}
        <div className="h-panel" style={{ textAlign: "center", padding: "40px 20px" }}>
          <h2 style={{ marginBottom: 6 }}>{t("home.emptyH")}</h2>
          <p className="muted">{t("home.emptyP")}</p>
          <p style={{ marginTop: 16 }}><a className="btn primary" href="/hub">{t("home.openHubPlain")}</a></p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="h-panel h-hello">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>{hello}, {first}</h1>
          <p>{dateLine} · {t.n("home.projects", s.projects.length)} · {s.today.length ? t.n("home.dueToday", s.today.length) : t("home.nothingDue")}</p>
          {syncedLine && <p className="faint" style={{ marginTop: 2 }}>{syncedLine}</p>}
        </div>
        <a className="btn primary" href="/hub">{t("home.openHub")}</a>
      </div>
      {ctx.active.branding?.chosen !== true && isAdmin(ctx.active.role) && <ChooseBackgroundPrompt companyId={ctx.active.id} />}

      {/* the Project Hub's code files (src/hub/speed.ts), fetched while the browser is idle so the first Hub visit has them */}
      {prefetchUrls(ctx.active.role !== "field", isManager(ctx.active.role), assistantOn(ctx.active.role)).map((u) => <link key={u} rel="prefetch" href={u} as="script" />)}
      <OnClock sb={sb} companyId={ctx.active.id} userId={ctx.userId} manager={isManager(ctx.active.role)} />

      <GuestNotesCard sb={sb} companyId={ctx.active.id} today={today} />

      <div className="h-kpis">
        <HubLink tab="calendar" className="h-panel h-kpi"><span className="h-ic t-red"><Svg k="alert" /></span><div><div className="lb">{t("home.kDueToday")}</div><div className="big">{s.today.length}</div><div className="sub">{breakdown(t, s.today)}</div></div></HubLink>
        <HubLink tab="calendar" className="h-panel h-kpi"><span className="h-ic t-amber"><Svg k="cal" /></span><div><div className="lb">{t("home.kNext14")}</div><div className="big">{s.next14.length}</div><div className="sub">{breakdown(t, s.next14)}</div></div></HubLink>
        <div className="h-panel h-kpi"><span className="h-ic t-blue"><Svg k="check" /></span><div><div className="lb">{t("home.kOpenPunch")}</div><div className="big">{s.openPunch}</div><div className="sub">{t("home.across", { what: t.n("home.projects", s.punchProjects) })}</div></div></div>
        <div className="h-panel h-kpi"><span className="h-ic t-green"><Svg k="house" /></span><div><div className="lb">{t("home.kProjects")}</div><div className="big">{s.projects.length}</div><div className="sub">{s.towns.join(" · ")}</div></div></div>
      </div>

      <div className="h-grid2">
        <HomeCalendar events={s.events} today={today} />
        <section className="h-panel">
          <div className="h-head"><h2>{t("home.comingUp")}</h2><span className="h-count">{s.next14.length}</span><HubLink tab="calendar" className="btn">{t("home.calendarLink")}</HubLink></div>
          {s.next14.length ? s.next14.slice(0, 7).map((e, i) => {
            const ct = calType(e.type);
            return (
              <HubLink key={i} projectId={e.projectId} tab="calendar" className="h-row">
                <span className="h-av tone" style={{ ["--c" as string]: ct.c }}>{Number(e.date.slice(8, 10))}</span>
                <span className="h-rt"><b>{e.mark ? t(e.mark === "start" ? "cal.msStart" : "cal.msEnd", { t: e.title }) : e.title}</b><span>{e.projectName} · {dayLabel(t, e.date, today)}</span></span>
                <span className="h-pill tone" style={{ ["--c" as string]: ct.c }}>{labelOf(t.lang, "cal.t." + e.type, ct.l)}</span>
              </HubLink>
            );
          }) : <p className="muted">{t("home.nothingNext")}</p>}
          {s.next14.length > 7 && <p className="faint" style={{ marginTop: 4 }}>{t("home.moreInCal", { n: s.next14.length - 7 })}</p>}
        </section>

      </div>

        <section className="h-panel" style={{ marginBottom: 16 }}>
          <div className="h-head"><h2>{t("home.punchLists")}</h2><span className="h-count">{t("home.nOpen", { n: s.openPunch })}</span></div>
          {punchRows.length ? (
            <>
              <div className="h-bars2">{punchRows.map((p) => {
                const tot = p.todo + p.doing + p.done || 1;
                return (
                  <HubLink key={p.id} projectId={p.id} tab="punch" className="h-bl">
                    <span className="nm" title={p.name}>{p.name}</span>
                    <span className="h-track" aria-label={t("home.punchAria", { todo: p.todo, doing: p.doing, done: p.done })}>
                      <i style={{ width: `${(p.todo / tot) * 100}%`, background: "var(--red)" }} />
                      <i style={{ width: `${(p.doing / tot) * 100}%`, background: "var(--blue)" }} />
                      <i style={{ width: `${(p.done / tot) * 100}%`, background: "var(--green)" }} />
                    </span>
                    <span className="n">{p.open}</span>
                  </HubLink>
                );
              })}</div>
              <div className="h-legend"><span><i style={{ background: "var(--red)" }} />{t("home.toDo")}</span><span><i style={{ background: "var(--blue)" }} />{t("home.inProgress")}</span><span><i style={{ background: "var(--green)" }} />{t("home.done")}</span></div>
            </>
          ) : <p className="muted">{t("home.noPunch")}</p>}
        </section>

      <section className="h-panel">
        <div className="h-head"><h2>{t("home.projectsH")}</h2><span className="h-count">{s.projects.length}</span></div>
        <div className="h-cards">
          {s.projects.map((p) => <HubCard key={p.id} id={p.id} name={p.name} town={p.town} cover={p.cover} dropbox={p.dropbox} open={p.open} />)}
        </div>
      </section>
    </>
  );
}

// Open dates and notes from clients and subs (0013 guest_notes). The database only returns projects you work on.
async function GuestNotesCard({ sb, companyId, today }: { sb: Awaited<ReturnType<typeof supabaseServer>>; companyId: string; today: string }) {
  const { data } = await sb.from("guest_notes").select("id, project_id, kind, title, starts_on, ends_on, status, projects(name)")
    .eq("company_id", companyId).in("status", ["new", "seen"])
    .order("starts_on", { ascending: true, nullsFirst: false }).order("created_at").limit(30);
  const rows = (data ?? []) as unknown as { id: string; project_id: string; kind: string; title: string; starts_on: string | null; ends_on: string | null; status: string; projects: { name: string } | null }[];
  if (!rows.length) return null;
  const t = await getT();
  const fresh = rows.filter((r) => r.status === "new").length;
  const label = (k: string) => labelOf(t.lang, "home.g." + k, k);
  return (
    <section className="h-panel">
      <div className="h-head"><h2>{t("home.guestH")}</h2><span className="h-count">{fresh ? t("home.nNew", { n: fresh }) : t("home.nOpen", { n: rows.length })}</span></div>
      {rows.slice(0, 6).map((r) => (
        <a key={r.id} href={`/projects/${r.project_id}/notes`} className="h-row">
          <span className="h-av">{r.starts_on ? Number(r.starts_on.slice(8, 10)) : "✎"}</span>
          <span className="h-rt"><b>{r.title}</b><span>{[r.projects?.name, label(r.kind), r.starts_on ? dayLabel(t, r.starts_on, today) + (r.ends_on ? ` – ${dayLabel(t, r.ends_on, today)}` : "") : ""].filter(Boolean).join(" · ")}</span></span>
          {r.status === "new" && <span className="h-pill">{t("home.new")}</span>}
        </a>
      ))}
      {rows.length > 6 && <p className="faint" style={{ marginTop: 4 }}>{t("home.guestMore", { n: rows.length - 6 })}</p>}
    </section>
  );
}
