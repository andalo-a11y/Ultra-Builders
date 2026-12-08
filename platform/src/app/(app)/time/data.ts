import type { SupabaseClient } from "@supabase/supabase-js";

// Hub projects for the job picker (same list the Hub shows; hub_read applies the staff rules).
export async function hubProjects(sb: SupabaseClient, companyId: string) {
  const { data } = await sb.rpc("hub_read", { p_company: companyId, p_parent: "projects" });
  return ((data ?? []) as { doc_id: string; data: Record<string, unknown> }[])
    .map((p) => ({ id: p.doc_id, name: typeof p.data.name === "string" ? p.data.name : "", address: typeof p.data.address === "string" ? p.data.address : "" }))
    .filter((p) => p.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}
// "08:00:00" → "8:00 AM" / "8:00 a. m." (a wall-clock time of day, no time zone involved)
export function fmtClock(hhmm: string, lang: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(2000, 0, 1, h || 0, m || 0)).toLocaleTimeString(lang === "es" ? "es-US" : "en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
}
// names of everyone on the team (profiles are visible to people who share a company)
export async function teamNames(sb: SupabaseClient, companyId: string) {
  const { data: mem } = await sb.from("company_members").select("user_id, role").eq("company_id", companyId);
  const ids = (mem ?? []).map((m) => m.user_id as string);
  const { data: prof } = ids.length ? await sb.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const names = new Map<string, string>();
  for (const p of prof ?? []) names.set(p.id as string, (p.full_name as string) || ((p.email as string) ?? "").split("@")[0] || "Someone");
  return { members: (mem ?? []).map((m) => ({ id: m.user_id as string, role: m.role as string, name: names.get(m.user_id as string) ?? "Former member" })).sort((a, b) => a.name.localeCompare(b.name)), names };
}
