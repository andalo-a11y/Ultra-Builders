import { notFound } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import type { CompanyRole, Guest, Item, Profile, Project } from "./types";

export interface Person { id: string; name: string; email: string | null; role: CompanyRole | null }

export const nameOf = (p: Pick<Profile, "full_name" | "email"> | null | undefined) =>
  p?.full_name || (p?.email ?? "").split("@")[0] || "Unknown";

// Everything the project screen needs. Every query runs as the signed-in user, so the
// database only returns rows this person is allowed to see.
export async function loadProject(id: string) {
  const sb = await supabaseServer();
  const { data: project } = await sb.from("projects").select("*").eq("id", id).maybeSingle();
  if (!project) notFound();
  const [{ data: items }, { data: members }, { data: assigns }, { data: guests }] = await Promise.all([
    sb.from("items").select("*").eq("project_id", id).order("position").order("created_at"),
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
  };
}

export { today, isOverdue, isClosed, fmtDate } from "./format";
