import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { isManager, ROLE_LABEL } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import ProjectHeader from "../ProjectHeader";
import { Guests, Staff } from "./PeopleManager";
export const metadata = { title: "People" };

export default async function People({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getCtx();
  const data = await loadProject(id);
  const role = ctx.companies.find((c) => c.id === data.project.company_id)?.role ?? null;
  const manager = isManager(role);
  const sb = await supabaseServer();
  // the invited name (0040); before that column exists, read the invites without it
  const q = (cols: string) => sb.from("invitations").select(cols).eq("project_id", id).is("accepted_at", null);
  let invites: unknown[] | null = [];
  if (manager) {
    const r = await q("id, email, guest_role, org_name, expires_at, full_name");
    invites = r.error?.code === "42703" ? (await q("id, email, guest_role, org_name, expires_at")).data : r.data;
  }
  return (
    <>
      <ProjectHeader project={data.project} tab="people" manager={manager} guestRole={null} />
      <div className="page stack" style={{ gap: 22, maxWidth: 900 }}>
        <section>
          <div className="section-title"><h2>Your team on this project</h2></div>
          <p className="muted" style={{ marginBottom: 10 }}>Owners, admins and office staff see every project. Field staff see only the projects ticked here.</p>
          <Staff projectId={id} manager={manager}
            staff={data.staff.map((p) => ({ id: p.id, name: p.name, email: p.email, role: p.role!, roleLabel: ROLE_LABEL[p.role!], assigned: data.assigned.has(p.id) }))} />
        </section>
        <section>
          <div className="section-title"><h2>Outside people</h2></div>
          <p className="muted" style={{ marginBottom: 10 }}>Clients, architects and subs see only what you share with them on this project — never costs, staff notes or other projects.</p>
          <Guests projectId={id} manager={manager}
            guests={data.guests.map((g) => ({ user_id: g.user_id, name: g.name, email: g.email, role: g.role, org_name: g.org_name }))}
            invites={(invites ?? []) as { id: string; email: string; guest_role: "client" | "architect" | "sub"; org_name: string | null; expires_at: string; full_name?: string | null }[]} />
        </section>
      </div>
    </>
  );
}
