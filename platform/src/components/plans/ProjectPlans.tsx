import { supabaseServer } from "@/lib/supabase/server";
import type { PlanSet } from "@/lib/plans";
import type { MsgProject } from "@/lib/messages";
import Plans from "@/components/plans/Plans";

const isPdf = (a: { contentType?: unknown; name?: unknown }) =>
  a.contentType === "application/pdf" || (typeof a.name === "string" && /\.pdf$/i.test(a.name));
const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
const DOC = /^[A-Za-z0-9_.~:@+-]{1,200}$/, FILE = /^[0-9a-f]{32}$/;

// One project's plans (0029), for /plans/<project> and for /plans itself when there is only one project to pick (or
// ?ref= names one): drawn straight away instead of redirecting, which loaded the whole page twice (speed step 1,
// 2026-12-09). Sheets come from plan_sheets (the database shows each person only what they may see). Our staff also get
// the project's Hub documents with a PDF attached, to prepare a plan set's sheets.
// from=hub (the Hub's Plans tab, 0044): back goes to the Hub; prepare=<file>&doc=<doc>: prepare that PDF straight away.
// back=documents|plans: the Hub tab "Back to <project>" returns to (owner 2026-12-10: Documents → "View & mark up");
// open=1 with prepare: once the sheets are ready, open the first one in the viewer instead of going back to the Hub.
export default async function ProjectPlans({ p, sheet, markup, from, prepare, doc, back, open }: { p: MsgProject; sheet?: string; markup?: string; from?: string; prepare?: string; doc?: string; back?: string; open?: string }) {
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
  const auto = p.staff && prepare && FILE.test(prepare) && doc && DOC.test(doc) ? { doc, file: prepare } : null;
  const hubTab = back === "documents" ? "documents" : "plans";
  return <Plans project={p} sets={sets} startSheet={uuid(sheet)} startMarkup={uuid(markup)} fromHub={from === "hub"} prepare={auto} hubTab={hubTab} openAfter={open === "1"} />;
}
