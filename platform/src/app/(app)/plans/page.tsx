import Link from "next/link";
import { redirect } from "next/navigation";
import { STAFF_REDIRECTS } from "@/lib/menu-def";
import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgProjects } from "@/lib/messages-server";
import ProjectPlans from "@/components/plans/ProjectPlans";
export async function generateMetadata() { return { title: (await getT())("plan.title") }; }

// Plans: pick a project (one project → that project's plans, here, without a redirect). Staff see the active company's projects, guests the projects
// they were invited to; each project page shows only the sheets the database lets this person see.
// ?ref=<hub project ref> (links from the Project Hub) opens that project. Staff are sent to the Hub's Plans & Documents.
export default async function PlansIndex({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { ref } = await searchParams;
  const t = await getT();
  const ctx = await getCtx();
  // staff: Plans & Documents in the Hub, for the picked project (?ref= picks that one). One menu, owner 2026-12-11.
  if (ctx.active) redirect(ref && /^[A-Za-z0-9_.~:@+-]{1,200}$/.test(ref) ? `/hub?project=${encodeURIComponent(ref)}#documents` : STAFF_REDIRECTS["/plans"]);
  const projects = await msgProjects(ctx);
  // one project to show (?ref= from the Hub, or only one): drawn here straight away; a redirect loaded the page twice
  const one = (ref ? projects.find((x) => x.hubRef === ref) : undefined) ?? (projects.length === 1 ? projects[0] : undefined);
  if (one) return <ProjectPlans p={one} />;
  return (
    <div className="pl-page">
      <h1>{t("plan.title")}</h1>
      {projects.length === 0 ? <p className="faint">{t("plan.noProjects")}</p> : (
        <ul className="pl-projects">
          {projects.map((p) => <li key={p.id}><Link href={`/plans/${p.id}`}><b>{p.name}</b>{!p.staff && <small>{p.companyName}</small>}</Link></li>)}
        </ul>
      )}
    </div>
  );
}
