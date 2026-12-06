import Link from "next/link";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { isManager } from "@/lib/roles";
import { isClosed } from "@/lib/format";
import type { Project } from "@/lib/types";
import NewProject from "./NewProject";
import { ProjectCardMenu } from "@/components/DeleteProject";
import ProjectsGrid from "./ProjectsGrid";
export const metadata = { title: "Projects" };

const STATUS_LABEL: Record<string, string> = { lead: "Lead", active: "Active", closeout: "Closeout", closed: "Closed" };

export default async function Projects({ searchParams }: { searchParams: Promise<{ welcome?: string; show?: string }> }) {
  const sp = await searchParams;
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const [{ data: projects }, { data: items }, { data: guestCounts }, { data: companyViews }] = await Promise.all([
    sb.from("projects").select("*").order("name"),
    sb.from("items").select("project_id, status"),               // staff only (0014)
    ctx.guestOf.length ? sb.rpc("guest_item_counts") : Promise.resolve({ data: [] }),   // clients/subs: their shared items
    ctx.active ? sb.from("saved_views").select("id, name, settings").eq("company_id", ctx.active.id).eq("page", "projects").order("created_at")
      : Promise.resolve({ data: [] }),                            // company views for this list (0012; staff only)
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
  const list = mineCo.filter((p) => (showClosed ? p.status === "closed" : p.status !== "closed"));
  const canCreate = isManager(ctx.active?.role);

  const canDelete = ["owner", "admin"].includes(ctx.active?.role ?? "");
  const Card = ({ p, sub }: { p: Project; sub?: string }) => {
    const c = counts.get(p.id) ?? { open: 0, total: 0 };
    const pct = c.total ? Math.round(((c.total - c.open) / c.total) * 100) : 0;
    return (
      <div style={{ position: "relative" }}>
      <Link href={`/projects/${p.id}`} className="card pcard">
        <div className="row" style={{ paddingRight: p.company_id === ctx.active?.id ? 36 : 0 }}><h3 className="grow">{p.name}</h3><span className="chip">{STATUS_LABEL[p.status]}</span></div>
        <div className="faint">{sub ?? ([p.client_name, p.address].filter(Boolean).join(" · ") || "No client or address yet")}</div>
        <div className="meter"><i style={{ width: `${pct}%` }} /></div>
        <div className="faint">{c.open} open · {c.total - c.open} done</div>
      </Link>
      {p.company_id === ctx.active?.id && <ProjectCardMenu id={p.id} name={p.name} canDelete={canDelete} />}
      </div>
    );
  };

  return (
    <>
      <div className="top"><h1 style={{ fontSize: 18 }}>Projects</h1><div className="spacer" />
        {ctx.active && <Link className="btn sm ghost" href={showClosed ? "/projects" : "/projects?show=closed"}>{showClosed ? "Show open" : "Show closed"}</Link>}
      </div>
      <div className="page stack" style={{ gap: 18 }}>
        {sp.welcome && <div className="notice ok">Your company is set up. Create a project, then invite your team from <Link href="/settings/company" style={{ textDecoration: "underline" }}>Team</Link>.</div>}
        {canCreate && !showClosed && <NewProject />}
        {ctx.active && (list.length ? <ProjectsGrid projects={list.map((p) => ({ ...p, ...(counts.get(p.id) ?? { open: 0, total: 0 }) }))}
            stored={(ctx.prefs.views as Record<string, unknown> | undefined)?.projects} companyId={ctx.active.id}
            companyRows={companyViews ?? []} canManage={canCreate} canDelete={canDelete} />
          : !canCreate ? <div className="card empty"><h3>No projects yet</h3><p>You’ll see projects here once the office assigns you to one.</p></div>
          : showClosed ? <div className="card empty"><h3>No closed projects</h3></div> : null)}
        {guestProjects.length > 0 && (
          <>
            <div className="section-title"><h2>Shared with you</h2></div>
            <div className="grid-cards">{guestProjects.map((p) => {
              const g = ctx.guestOf.find((x) => x.project_id === p.id)!;
              return <Card key={p.id} p={p} sub={`From ${g.company_name}`} />;
            })}</div>
          </>
        )}
      </div>
    </>
  );
}
