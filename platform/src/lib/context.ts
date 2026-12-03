import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import type { Company, CompanyRole, Guest, Prefs } from "./types";

export const ACTIVE_COMPANY_COOKIE = "ub_company";

export interface Ctx {
  userId: string;
  email: string;
  name: string;
  companies: (Company & { role: CompanyRole })[];
  guestOf: (Guest & { company_name: string; project_name: string })[];
  active: (Company & { role: CompanyRole }) | null;
  prefs: Prefs;
}

// Loads who is signed in, which companies they belong to, and which one is active.
export const getCtx = cache(async (): Promise<Ctx> => {
  const sb = await supabaseServer();
  // Signed login token, checked locally (no auth-server round trip). The database checks it again.
  const { data: auth } = await sb.auth.getClaims();
  const claims = auth?.claims;
  if (!claims?.sub) redirect("/login");
  const user = { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" };
  const [{ data: mem }, { data: guests }, { data: prof }, { data: pref }] = await Promise.all([
    sb.from("company_members").select("role, companies(id, name)").eq("user_id", user.id),
    sb.from("project_guests").select("*, companies(name), projects(name)").eq("user_id", user.id),
    sb.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    sb.from("user_preferences").select("prefs").eq("user_id", user.id).maybeSingle(),
  ]);
  type MemRow = { role: CompanyRole; companies: Company | null };
  const companies = ((mem ?? []) as unknown as MemRow[])
    .filter((m) => m.companies)
    .map((m) => ({ ...(m.companies as Company), role: m.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
  type GuestRow = Guest & { companies: { name: string } | null; projects: { name: string } | null };
  const guestOf = ((guests ?? []) as unknown as GuestRow[]).map((g) => ({
    project_id: g.project_id, user_id: g.user_id, company_id: g.company_id, role: g.role, org_name: g.org_name,
    company_name: g.companies?.name ?? "", project_name: g.projects?.name ?? "",
  }));
  const wanted = (await cookies()).get(ACTIVE_COMPANY_COOKIE)?.value;
  const active = companies.find((c) => c.id === wanted) ?? companies[0] ?? null;
  return {
    userId: user.id,
    email: user.email ?? "",
    name: prof?.full_name || (user.email ?? "").split("@")[0],
    companies,
    guestOf,
    active,
    prefs: (pref?.prefs as Prefs) ?? {},
  };
});

export function initials(s: string) {
  return s.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}
