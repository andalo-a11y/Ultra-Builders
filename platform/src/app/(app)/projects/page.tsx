import Link from "next/link";
import { shortAddress } from "@/lib/short-address";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { isManager } from "@/lib/roles";
import { isClosed } from "@/lib/format";
import type { Project } from "@/lib/types";
import { hubSummary } from "@/lib/hub-summary";
import { HubCard } from "../home/HubCard";
import { ProjectCardMenu } from "@/components/DeleteProject";
import ProjectsGrid from "./ProjectsGrid";
import { getT } from "@/lib/i18n/server";
export const metadata = { title: "Projects" };

const STATUS_LABEL: Record<string, string> = { lead: "Lead", active: "Active", closeout: "Closeout", closed: "Closed" };

export default async function Projects({ searchParams }: { searchParams: Promise<{ welcome?: string; show?: string }> }) {
  const sp = await searchParams;
  const ctx = await getCtx();
  const t = await getT();   // pass B 2026-12-09: the page's fixed words were English on Spanish screens
  const sb = await supabaseServer();
  const [{ data: projects }, { data: items }, { data: guestCounts }, { data: companyViews }, hub] = await Promise.all([
    sb.from("projects").select("*").order("name"),
    sb.from("items").select("project_id, status"),               // staff only (0014)
    ctx.guestOf.length ? sb.rpc("guest_item_counts") : Promise.resolve({ data: [] }),   // clients/subs: their shared items
    ctx.active ? sb.from("saved_views").select("id, name, settings").eq("company_id", ctx.active.id).eq("page", "projects").order("created_at")
      : Promise.resolve({ data: [] }),                            // company views for this list (0012; staff only)
    ctx.active ? hubSummary(sb, ctx.active.id) : Promise.resolve(null),   // the Hub's projects: THE project list (0016)
  ]);
  const counts = new Map<string, { open: number; total: number }>();
  for (const i of items ?? []) {
    const c = counts.get(i.project_id) ?? { open: 0, total: 0 };
    c.total++; if (!isClosed(i)) c.open++;
    counts.set(i.project_id, c);
  }
  for (const r of (guestCounts ?? []) as { project_id: string; open: number; total: number }[]) {
    if (!counts.has(r.project_id)) counts.set(r.project_id, { open: r.open, total: r.total });
  }
  const all = (projects ?? []) as Project[];
  const mineCo = ctx.active ? all.filter((p) => p.company_id === ctx.active!.id) : [];
  const guestProjects = all.filter((p) => ctx.guestOf.some((g) => g.project_id === p.id));
  const showClosed = sp.show === "closed";
  // One project list (owner OK 2026-12-07): the Hub's projects are the projects. Website projects not yet matched to
  // one are listed below them, never deleted; owners/admins match them on Projects → Match.
  const websiteOnly = mineCo.filter((p) => !p.hub_ref);
  const list = websiteOnly.filter((p) => (showClosed ? p.status === "closed" : p.status !== "closed"));
  const canCreate = isManager(ctx.active?.role);
  const hubProjects = hub?.projects ?? [];

  const canDelete = ["owner", "admin"].includes(ctx.active?.role ?? "");
  const Card = ({ p, sub }: { p: Project; sub?: string }) => {
    const c = counts.get(p.id) ?? { open: 0, total: 0 };
    const pct = c.total ? Math.round(((c.total - c.open) / c.total) * 100) : 0;
    return (
      <div style={{ position: "relative" }}>
      <Link href={`/projects/${p.id}`} className="card pcard">
        <div className="row" style={{ paddingRight: p.company_id === ctx.active?.id ? 36 : 0 }}><h3 className="grow">{p.name}</h3><span className="chip">{STATUS_LABEL[p.status] ? t(`projects.st.${p.status}`) : p.status}</span></div>
        <div className="faint">{sub ?? ([p.client_name, shortAddress(p.address)].filter(Boolean).join(" · ") || t("projects.noClient"))}</div>
        <div className="meter"><i style={{ width: `${pct}%` }} /></div>
        <div className="faint">{t("projects.openDone", { open: c.open, done: c.total - c.open })}</div>
      </Link>
      {p.company_id === ctx.active?.id && <ProjectCardMenu id={p.id} name={p.name} canDelete={canDelete} />}
      </div>
    );
  };

  return (
    <>
      <div className="top"><h1 style={{ fontSize: 18 }}>{t("projects.title")}</h1><div className="spacer" />
        {canDelete && websiteOnly.length > 0 && <Link className="btn sm ghost" href="/projects/match">{t("projects.match")}</Link>}
        {canCreate && <a className="btn sm primary" href="/hub#add-project">{t("projects.new")}</a>}
      </div>
      <div className="page stack" style={{ gap: 18 }}>
        {sp.welcome && <div className="notice ok">Your company is set up. Add your first project with <b>+ New project</b>, then invite your team from <Link href="/settings/company" style={{ textDecoration: "underline" }}>Team</Link>.</div>}
        {ctx.active && (hubProjects.length
          ? <section className="h-panel">
              <div className="h-head"><h2>{t("projects.all")}</h2><span className="h-count">{hubProjects.length}</span></div>
              <div className="h-cards">
                {hubProjects.map((p) => <HubCard key={p.id} id={p.id} name={p.name} town={p.town} cover={p.cover} dropbox={p.dropbox} open={p.open} />)}
              </div>
            </section>
          : <div className="card empty"><h3>{t("projects.none")}</h3>
              <p>{canCreate ? <>{t("projects.liveInHub")} <a href="/hub#add-project" style={{ textDecoration: "underline" }}>{t("projects.addFirst")}</a>.</> : t("projects.officeAdds")}</p></div>)}
        {ctx.active && websiteOnly.length > 0 && (
          <section className="h-panel stack" style={{ gap: 12 }}>
            <div className="section-title"><h2>{t("projects.unmatched")}</h2><div className="spacer" />
              <Link className="btn sm ghost" href={showClosed ? "/projects" : "/projects?show=closed"}>{showClosed ? t("projects.showOpen") : t("projects.showClosed")}</Link></div>
            <p className="faint" style={{ margin: 0 }}>These were made on the website before the Project Hub became the main place.{canDelete ? <> <Link href="/projects/match" style={{ textDecoration: "underline" }}>Match each one</Link> to its Hub project; nothing is deleted.</> : " The owner will match them to Hub projects."}</p>
            {list.length ? <ProjectsGrid projects={list.map((p) => ({ ...p, ...(counts.get(p.id) ?? { open: 0, total: 0 }) }))}
                stored={(ctx.prefs.views as Record<string, unknown> | undefined)?.projects} companyId={ctx.active.id}
                companyRows={companyViews ?? []} canManage={canCreate} canDelete={canDelete} />
              : <div className="card empty"><h3>{showClosed ? t("projects.noClosed") : t("projects.noOpen")}</h3></div>}
          </section>
        )}
        {guestProjects.length > 0 && (
          <>
            <div className="section-title"><h2>{t("projects.shared")}</h2></div>
            <div className="grid-cards">{guestProjects.map((p) => {
              const g = ctx.guestOf.find((x) => x.project_id === p.id)!;
              return <Card key={p.id} p={p} sub={t("projects.from", { company: g.company_name })} />;
            })}</div>
          </>
        )}
      </div>
    </>
  );
}
