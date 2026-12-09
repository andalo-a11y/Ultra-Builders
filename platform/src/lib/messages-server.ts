// Server side of Messages and Plans (0029): which projects the signed-in person can talk on. Reads with the
// person's own login only (RLS on projects decides what comes back); the database functions check every call again.
import type { Ctx } from "@/lib/context";
import type { MsgCompany, MsgProject } from "@/lib/messages";
import { supabaseServer } from "@/lib/supabase/server";
import { isManager } from "@/lib/roles";

export async function msgProjects(ctx: Ctx): Promise<MsgProject[]> {
  const sb = await supabaseServer();
  const { data } = await sb.from("projects").select("id, name, company_id, hub_ref, status").neq("status", "closed").order("name").limit(500);
  const names = new Map<string, string>();
  for (const c of ctx.companies) names.set(c.id, c.name);
  for (const g of ctx.guestOf) names.set(g.company_id, g.company_name);
  const staffOf = new Map(ctx.companies.map((c) => [c.id, c.role]));
  const guestOn = new Set(ctx.guestOf.map((g) => g.project_id));
  const out: MsgProject[] = [];
  for (const p of (data ?? []) as { id: string; name: string; company_id: string; hub_ref: string | null }[]) {
    const role = staffOf.get(p.company_id);
    // staff: the active company's projects; guests: only the projects they were invited to
    if (role ? p.company_id !== ctx.active?.id : !guestOn.has(p.id)) continue;
    out.push({ id: p.id, name: p.name, company: p.company_id, companyName: names.get(p.company_id) ?? "", hubRef: p.hub_ref ?? null,
               manager: isManager(role ?? null), staff: !!role });
  }
  return out;
}

// The companies whose chats this person reads (the badge and the list ask each one).
export const msgCompanies = (ps: MsgProject[]) => [...new Set(ps.map((p) => p.company))];

// Company chats (0040): the active company, for its staff (owner/admin/office/field). Guests never get one.
export function msgCompany(ctx: Ctx): MsgCompany | null {
  const a = ctx.active;
  return a ? { id: a.id, name: a.name, manager: isManager(a.role) } : null;
}
