import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import type { Company, CompanyRole, Guest, Prefs } from "./types";
import type { Branding } from "./branding";
import { claimsOptions } from "@/lib/supabase/jwks";

export const ACTIVE_COMPANY_COOKIE = "ub_company";
// what companies looked like before logos and backgrounds existed (0015 gives existing companies the same)
const BEFORE_0015: Branding = { bg: "photo:classic", chosen: true };

export interface Ctx {
  userId: string;
  email: string;
  name: string;
  companies: (Company & { role: CompanyRole })[];
  guestOf: (Guest & { company_name: string; project_name: string; company_branding: Branding })[];
  active: (Company & { role: CompanyRole }) | null;
  prefs: Prefs;
}

// Loads who is signed in, which companies they belong to, and which one is active.
export const getCtx = cache(async (): Promise<Ctx> => {
  const sb = await supabaseServer();
  // Signed login token, checked locally (no auth-server round trip). The database checks it again.
  const { data: auth } = await sb.auth.getClaims(undefined, claimsOptions());
  const claims = auth?.claims;
  if (!claims?.sub) redirect("/login");
  const user = { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" };
  const [first, second, { data: prof }, { data: pref }] = await Promise.all([
    sb.from("company_members").select("role, companies(id, name, branding)").eq("user_id", user.id),
    sb.from("project_guests").select("*, companies(name, branding), projects(name)").eq("user_id", user.id),
    sb.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    sb.from("user_preferences").select("prefs").eq("user_id", user.id).maybeSingle(),
  ]);
  // the database doesn't have migration 0015 (logo and background) yet: load without it, the site looks as before
  let mem: unknown[] | null = first.data, guests: unknown[] | null = second.data;
  if (first.error?.code === "42703" || second.error?.code === "42703") {
    [{ data: mem }, { data: guests }] = await Promise.all([
      sb.from("company_members").select("role, companies(id, name)").eq("user_id", user.id),
      sb.from("project_guests").select("*, companies(name), projects(name)").eq("user_id", user.id),
    ]);
  }
  type MemRow = { role: CompanyRole; companies: Company | null };
  const companies = ((mem ?? []) as unknown as MemRow[])
    .filter((m) => m.companies)
    .map((m) => ({ ...(m.companies as Company), branding: (m.companies as Company).branding ?? BEFORE_0015, role: m.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
  type GuestRow = Guest & { companies: { name: string; branding?: Branding } | null; projects: { name: string } | null };
  const guestOf = ((guests ?? []) as unknown as GuestRow[]).map((g) => ({
    project_id: g.project_id, user_id: g.user_id, company_id: g.company_id, role: g.role, org_name: g.org_name, portal_id: g.portal_id ?? null,
    company_name: g.companies?.name ?? "", project_name: g.projects?.name ?? "", company_branding: g.companies?.branding ?? BEFORE_0015,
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
