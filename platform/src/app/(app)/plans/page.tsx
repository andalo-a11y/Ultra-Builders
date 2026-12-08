import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgProjects } from "@/lib/messages-server";
export async function generateMetadata() { return { title: (await getT())("plan.title") }; }

// Plans: pick a project (one project → straight to it). Staff see the active company's projects, guests the projects
// they were invited to; each project page shows only the sheets the database lets this person see.
// ?ref=<hub project ref> (links from the Project Hub) opens that project.
export default async function PlansIndex({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { ref } = await searchParams;
  const t = await getT();
  const ctx = await getCtx();
  const projects = await msgProjects(ctx);
  if (ref) { const p = projects.find((x) => x.hubRef === ref); if (p) redirect(`/plans/${p.id}`); }
  if (projects.length === 1) redirect(`/plans/${projects[0].id}`);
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
