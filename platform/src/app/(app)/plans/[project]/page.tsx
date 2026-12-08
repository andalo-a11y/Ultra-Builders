import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { getT } from "@/lib/i18n/server";
import { msgProjects } from "@/lib/messages-server";
import { supabaseServer } from "@/lib/supabase/server";
import type { PlanSet } from "@/lib/plans";
import Plans from "@/components/plans/Plans";
export async function generateMetadata() { return { title: (await getT())("plan.title") }; }

const isPdf = (a: { contentType?: unknown; name?: unknown }) =>
  a.contentType === "application/pdf" || (typeof a.name === "string" && /\.pdf$/i.test(a.name));

// One project's plans (0029). Sheets come from plan_sheets (the database shows each person only what they may see).
// Our staff also get the project's Hub documents with a PDF attached, to prepare a plan set's sheets.
export default async function PlansPage({ params, searchParams }: { params: Promise<{ project: string }>; searchParams: Promise<{ sheet?: string; markup?: string }> }) {
  const { project } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(project)) notFound();
  const ctx = await getCtx();
  const p = (await msgProjects(ctx)).find((x) => x.id === project);
  if (!p) notFound();
  const sets: PlanSet[] = [];
  if (p.staff && p.hubRef) {
    const sb = await supabaseServer();
    const { data } = await sb.rpc("hub_read", { p_company: p.company, p_parent: `projects/${p.hubRef}/documents` });
    for (const r of (data ?? []) as { doc_id: string; data: Record<string, unknown> }[]) {
      const att = Array.isArray(r.data?.attachments) ? (r.data.attachments as Record<string, unknown>[]) : [];
      const pdfs = att.filter((a) => a && isPdf(a)).map((a) => {
        const id = typeof a.id === "string" && /^[0-9a-f]{32}$/.test(a.id) ? a.id : /^\/_blob\/([0-9a-f]{32})$/.exec(String(a.url ?? ""))?.[1];
        return id ? { id, name: String(a.name ?? "plans.pdf").slice(0, 120) } : null;
      }).filter((x): x is { id: string; name: string } => !!x);
      if (pdfs.length) sets.push({ doc: r.doc_id, title: String(r.data.title ?? r.doc_id).slice(0, 160), rev: String(r.data.rev ?? "").slice(0, 20), pdfs });
    }
  }
  const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
  return <Plans project={p} sets={sets} startSheet={uuid(sp.sheet)} startMarkup={uuid(sp.markup)} />;
}
