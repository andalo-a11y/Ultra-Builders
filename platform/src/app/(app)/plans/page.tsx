import Link from "next/link";
import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgProjects } from "@/lib/messages-server";
import ProjectPlans from "@/components/plans/ProjectPlans";
export async function generateMetadata() { return { title: (await getT())("plan.title") }; }

// Plans: pick a project (one project → that project's plans, here, without a redirect). Staff see the active company's projects, guests the projects
// they were invited to; each project page shows only the sheets the database lets this person see.
// ?ref=<hub project ref> (links from the Project Hub) opens that project.
export default async function PlansIndex({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { ref } = await searchParams;
  const t = await getT();
  const ctx = await getCtx();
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
