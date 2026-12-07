import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
export const metadata = { title: "Project" };

// One project list (0016): opens the website side of a Hub project (punch & tasks, client & sub sharing, schedule
// notes). The first time, an owner, admin or office person sets it up; the database decides who may.
export default async function OpenHubProject({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ to?: string }> }) {
  const { ref } = await params;
  const to = (await searchParams).to === "share" ? "/share" : "";
  const ctx = await getCtx();
  if (!ctx.active) redirect("/projects");
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("project_for_hub", { p_company: ctx.active.id, p_ref: decodeURIComponent(ref) });
  // "Share with client & subs" opens Portals for this project (0024)
  if (!error && typeof data === "string") redirect(to ? `/portals?project=${data}` : `/projects/${data}`);
  const msg = error && /not on this project|hasn.t been set up/.test(error.message) ? error.message : "We couldn’t find that project.";
  return (
    <>
      <div className="top"><Link href="/projects" className="btn ghost sm" aria-label="All projects">←</Link><h1 style={{ fontSize: 18 }}>Project</h1></div>
      <div className="page"><div className="card empty"><h3>{msg}</h3><p><Link href="/projects" style={{ textDecoration: "underline" }}>Back to Projects</Link></p></div></div>
    </>
  );
}
