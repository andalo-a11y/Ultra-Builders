import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import ProjectHeader from "./ProjectHeader";
import ProjectView from "@/components/ProjectView";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { project } = await loadProject(id);
  return { title: project.name };
}

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ item?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await getCtx();
  const data = await loadProject(id);
  const myRole = ctx.companies.find((c) => c.id === data.project.company_id)?.role ?? null;
  const guest = ctx.guestOf.find((g) => g.project_id === id) ?? null;
  const isStaff = !!myRole && (myRole !== "field" || data.assigned.has(ctx.userId));
  // company views for this page's lists (0012; RLS: company staff only)
  const { data: companyViews } = myRole
    ? await (await supabaseServer()).from("saved_views").select("id, page, name, settings")
        .eq("company_id", data.project.company_id).in("page", ["items", "change-orders"]).order("created_at")
    : { data: null };
  return (
    <>
      <ProjectHeader project={data.project} tab="items" manager={isManager(myRole)} guestRole={guest?.role ?? null} />
      <div className="page" style={{ maxWidth: "none" }}>
        <ProjectView
          project={data.project}
          initialItems={data.items}
          staff={data.staff}
          subOrgs={[...new Set(data.guests.filter((g) => g.role === "sub" && g.org_name).map((g) => g.org_name!))]}
          me={ctx.userId}
          role={myRole}
          canEdit={isStaff}
          openItem={sp.item ?? null}
          defaultView={ctx.prefs.defaultView ?? "board"}
          savedViews={ctx.prefs.views as Record<string, unknown> | undefined}
          companyViews={companyViews ?? []}
          guest={data.guestView ? { builder: guest?.company_name || "the builder", ...data.guestView } : undefined}
        />
      </div>
    </>
  );
}
