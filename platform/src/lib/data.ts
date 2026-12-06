import { notFound } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import type { CompanyRole, Guest, Item, Profile, Project } from "./types";
import { getCtx } from "./context";
import { guestItems, type GuestResult, type GuestShare } from "./guest";

export interface Person { id: string; name: string; email: string | null; role: CompanyRole | null }

export const nameOf = (p: Pick<Profile, "full_name" | "email"> | null | undefined) =>
  p?.full_name || (p?.email ?? "").split("@")[0] || "Unknown";

// Everything the project screen needs. Every query runs as the signed-in user, so the
// database only returns rows this person is allowed to see.
export async function loadProject(id: string) {
  const sb = await supabaseServer();
  const { data: project } = await sb.from("projects").select("*").eq("id", id).maybeSingle();
  if (!project) notFound();
  // Clients and subs don't read the items table (0014): they get only the fields shared with them.
  const ctx = await getCtx();
  const asGuest = !ctx.companies.some((c) => c.id === project.company_id) && ctx.guestOf.some((g) => g.project_id === id);
  const itemsQ = asGuest
    ? Promise.all([
        sb.rpc("guest_items", { p_project: id, p_page: "items" }),
        sb.rpc("guest_items", { p_project: id, p_page: "change-orders" }),
        sb.rpc("guest_views", { p_project: id }),
      ]).then(([a, b, v]) => {
        const items = guestItems(a.data as GuestResult, project).concat(guestItems(b.data as GuestResult, project));
        const pages = { items: a.data as GuestResult | null, "change-orders": b.data as GuestResult | null };
        return { data: items, guestView: { pages, shares: (v.data ?? []) as GuestShare[] } };
      })
    : sb.from("items").select("*").eq("project_id", id).order("position").order("created_at").then((r) => ({ data: r.data, guestView: null }));
  const [{ data: items, guestView }, { data: members }, { data: assigns }, { data: guests }] = await Promise.all([
    itemsQ,
    sb.from("company_members").select("user_id, role").eq("company_id", project.company_id),
    sb.from("project_assignments").select("user_id").eq("project_id", id),
    sb.from("project_guests").select("*").eq("project_id", id),
  ]);
  const ids = [...new Set([...(members ?? []).map((m) => m.user_id), ...(guests ?? []).map((g) => g.user_id)])];
  const { data: profiles } = ids.length ? await sb.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p as Profile]));
  const staff: Person[] = (members ?? []).map((m) => ({
    id: m.user_id, name: nameOf(byId.get(m.user_id)), email: byId.get(m.user_id)?.email ?? null, role: m.role as CompanyRole,
  })).sort((a, b) => a.name.localeCompare(b.name));
  const guestPeople = ((guests ?? []) as Guest[]).map((g) => ({ ...g, name: nameOf(byId.get(g.user_id)), email: byId.get(g.user_id)?.email ?? null }));
  return {
    project: project as Project,
    items: (items ?? []) as Item[],
    staff,
    assigned: new Set((assigns ?? []).map((a) => a.user_id)),
    guests: guestPeople,
    // for clients/subs: which fields and published views they got (null for staff)
    guestView,
  };
}

export { today, isOverdue, isClosed, fmtDate } from "./format";
