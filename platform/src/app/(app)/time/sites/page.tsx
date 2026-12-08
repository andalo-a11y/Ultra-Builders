import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { hubProjects } from "../data";
import Sites from "./Sites";
import { getT } from "@/lib/i18n/server";
export async function generateMetadata() { return { title: (await getT())("off.si.title") }; }

// Where each job is, so clock-ins can be checked against it.
export default async function SitesPage() {
  const ctx = await getCtx();
  if (!ctx.active || !isManager(ctx.active.role)) redirect("/time");
  const sb = await supabaseServer();
  const [projects, { data: sites }] = await Promise.all([
    hubProjects(sb, ctx.active.id),
    sb.from("job_sites").select("project_ref, lat, lng, radius_m, set_at").eq("company_id", ctx.active.id),
  ]);
  const pins = Object.fromEntries((sites ?? []).map((s) => [s.project_ref as string, { lat: s.lat as number, lng: s.lng as number, radius: s.radius_m as number, at: s.set_at as string }]));
  return <Sites projects={projects} pins={pins} />;
}
