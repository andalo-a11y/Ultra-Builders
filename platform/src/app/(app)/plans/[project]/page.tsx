import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgProjects } from "@/lib/messages-server";
import ProjectPlans from "@/components/plans/ProjectPlans";
export async function generateMetadata() { return { title: (await getT())("plan.title") }; }

// One project's plans (0029); the page itself is src/components/plans/ProjectPlans.tsx (also drawn by /plans).
export default async function PlansPage({ params, searchParams }: { params: Promise<{ project: string }>; searchParams: Promise<{ sheet?: string; markup?: string; from?: string; prepare?: string; doc?: string; back?: string; open?: string }> }) {
  const { project } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(project)) notFound();
  const ctx = await getCtx();
  const p = (await msgProjects(ctx)).find((x) => x.id === project);
  if (!p) notFound();
  return <ProjectPlans p={p} sheet={sp.sheet} markup={sp.markup} from={sp.from} prepare={sp.prepare} doc={sp.doc} back={sp.back} open={sp.open} />;
}
