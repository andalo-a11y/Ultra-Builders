import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { hubSummary, localDate, localHour, TZ, type HubEvent } from "@/lib/hub-summary";
import { HubCard, HubLink } from "./HubCard";
export const metadata = { title: "Home" };

// Home: the company dashboard in the Project Hub's look. Today's due items, the next two weeks,
// punch lists by project, and every project as a photo card that opens it in the Hub.

const TYPE: Record<string, { label: string; pill: string; av: string }> = {
  deadline: { label: "Deadline", pill: "p-red", av: "red" },
  inspection: { label: "Inspection", pill: "p-amber", av: "amber" },
  work: { label: "Work", pill: "p-blue", av: "blue" },
  delivery: { label: "Delivery", pill: "p-blue", av: "blue" },
  meeting: { label: "Meeting", pill: "p-green", av: "green" },
  milestone: { label: "Milestone", pill: "p-green", av: "green" },
};
const typeOf = (t: string) => TYPE[t] ?? { label: t ? t[0].toUpperCase() + t.slice(1) : "Other", pill: "p-grey", av: "amber" };
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const dayLabel = (iso: string, today: string) => {
  if (iso === today) return "Today";
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
};
function breakdown(list: HubEvent[]) {
  const n = (t: string) => list.filter((e) => e.type === t).length;
  const parts = [
    n("deadline") && plural(n("deadline"), "due date"),
    n("inspection") && plural(n("inspection"), "inspection"),
    n("work") && plural(n("work"), "work day"),
  ].filter(Boolean) as string[];
  const rest = list.length - n("deadline") - n("inspection") - n("work");
  if (rest > 0) parts.push(plural(rest, "other"));
  return parts.join(" · ") || "Nothing scheduled";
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
  if (!ctx.active) redirect("/my-work");
  const sb = await supabaseServer();
  const s = await hubSummary(sb, ctx.active.id);
  const today = localDate();
  const hour = localHour();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = ctx.name.split(" ")[0];
  const dateLine = new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: TZ });
  const punchRows = s.projects.filter((p) => p.open > 0).sort((a, b) => b.open - a.open).slice(0, 6);

  if (!s.ready) {
    return (
      <>
        <div className="h-panel h-hello"><div style={{ flex: 1 }}><h1>{hello}, {first}</h1><p>{dateLine}</p></div></div>
        <div className="h-panel" style={{ textAlign: "center", padding: "40px 20px" }}>
          <h2 style={{ marginBottom: 6 }}>Your Project Hub is empty</h2>
          <p className="muted">Projects, schedules, punch lists and photos show up here once they’re in your Project Hub.</p>
          <p style={{ marginTop: 16 }}><a className="btn primary" href="/hub">Open Project Hub</a></p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="h-panel h-hello">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>{hello}, {first}</h1>
          <p>{dateLine} · {plural(s.projects.length, "project")} · {s.today.length ? `${plural(s.today.length, "thing")} due today` : "nothing due today"}</p>
        </div>
        <a className="btn primary" href="/hub">Open Project Hub ›</a>
      </div>

      <div className="h-kpis">
        <HubLink tab="calendar" className="h-panel h-kpi"><span className="h-ic t-red"><Svg k="alert" /></span><div><div className="lb">Due today</div><div className="big">{s.today.length}</div><div className="sub">{breakdown(s.today)}</div></div></HubLink>
        <HubLink tab="calendar" className="h-panel h-kpi"><span className="h-ic t-amber"><Svg k="cal" /></span><div><div className="lb">Next 14 days</div><div className="big">{s.next14.length}</div><div className="sub">{breakdown(s.next14)}</div></div></HubLink>
        <div className="h-panel h-kpi"><span className="h-ic t-blue"><Svg k="check" /></span><div><div className="lb">Open punch items</div><div className="big">{s.openPunch}</div><div className="sub">across {plural(s.punchProjects, "project")}</div></div></div>
        <div className="h-panel h-kpi"><span className="h-ic t-green"><Svg k="house" /></span><div><div className="lb">Projects</div><div className="big">{s.projects.length}</div><div className="sub">{s.towns.join(" · ")}</div></div></div>
      </div>

      <div className="h-grid2">
        <section className="h-panel">
          <div className="h-head"><h2>Coming up · 14 days</h2><span className="h-count">{s.next14.length}</span><HubLink tab="calendar" className="btn">Calendar ›</HubLink></div>
          {s.next14.length ? s.next14.slice(0, 6).map((e, i) => {
            const t = typeOf(e.type);
            return (
              <HubLink key={i} projectId={e.projectId} tab="calendar" className="h-row">
                <span className={`h-av ${t.av}`}>{Number(e.date.slice(8, 10))}</span>
                <span className="h-rt"><b>{e.title}</b><span>{e.projectName} · {dayLabel(e.date, today)}</span></span>
                <span className={`h-pill ${t.pill}`}>{t.label}</span>
              </HubLink>
            );
          }) : <p className="muted">Nothing on the calendar for the next two weeks.</p>}
          {s.next14.length > 6 && <p className="faint" style={{ marginTop: 4 }}>+ {s.next14.length - 6} more in the Calendar</p>}
        </section>

        <section className="h-panel">
          <div className="h-head"><h2>Punch lists</h2><span className="h-count">{s.openPunch} open</span></div>
          {punchRows.length ? (
            <>
              {punchRows.map((p) => {
                const tot = p.todo + p.doing + p.done || 1;
                return (
                  <HubLink key={p.id} projectId={p.id} tab="punch" className="h-bl">
                    <span className="nm" title={p.name}>{p.name}</span>
                    <span className="h-track" aria-label={`${p.todo} to do, ${p.doing} in progress, ${p.done} done`}>
                      <i style={{ width: `${(p.todo / tot) * 100}%`, background: "var(--red)" }} />
                      <i style={{ width: `${(p.doing / tot) * 100}%`, background: "var(--blue)" }} />
                      <i style={{ width: `${(p.done / tot) * 100}%`, background: "var(--green)" }} />
                    </span>
                    <span className="n">{p.open}</span>
                  </HubLink>
                );
              })}
              <div className="h-legend"><span><i style={{ background: "var(--red)" }} />To do</span><span><i style={{ background: "var(--blue)" }} />In progress</span><span><i style={{ background: "var(--green)" }} />Done</span></div>
            </>
          ) : <p className="muted">No open punch items. Nice.</p>}
        </section>
      </div>

      <section className="h-panel">
        <div className="h-head"><h2>Projects</h2><span className="h-count">{s.projects.length}</span></div>
        <div className="h-cards">
          {s.projects.map((p) => <HubCard key={p.id} id={p.id} name={p.name} town={p.town} cover={p.cover} dropbox={p.dropbox} open={p.open} />)}
        </div>
      </section>
    </>
  );
}
