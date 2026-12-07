import Link from "next/link";
import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { isManager, GUEST_LABEL } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { SECTIONS, DOC_TYPES, docPickOnly, type ShareRow } from "@/lib/hub-share";
import { fmtDate } from "@/lib/format";
import ProjectHeader from "../ProjectHeader";
import ShareBuilder from "./ShareBuilder";
export const metadata = { title: "Share" };

// Share builder (0018; plan docs/adr/plan-hub-main.md §2): owner/admin/office choose who, which section, which
// items and which details of this Hub project its clients and subs see, preview it as them, and publish.
export default async function Share({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await getCtx();
  const data = await loadProject(id);
  const co = ctx.companies.find((c) => c.id === data.project.company_id);
  if (!isManager(co?.role)) notFound();
  const ref = data.project.hub_ref;
  if (!ref) return (
    <>
      <ProjectHeader project={data.project} tab="share" manager guestRole={null} />
      <div className="page"><div className="card empty"><h3>This project isn’t matched to a Project Hub project yet</h3>
        <p>Sharing works on Hub projects. Match it on <Link href="/projects/match" style={{ textDecoration: "underline" }}>Projects → Match</Link> first.</p></div></div>
    </>
  );
  const sb = await supabaseServer();
  const [{ data: rows }, ...recs] = await Promise.all([
    sb.from("view_shares").select("id, page, name, audience, people, fields, filters, pick, updated_at").eq("project_id", id).like("page", "hub-%").order("created_at"),
    ...SECTIONS.map((s) => sb.rpc("hub_read", { p_company: data.project.company_id, p_parent: `projects/${ref}/${s.coll}` })),
  ]);
  const records = Object.fromEntries(SECTIONS.map((s, i) => [s.page,
    ((recs[i].data ?? []) as { doc_id: string; data: Record<string, unknown> }[])
      .filter((d) => !(s.page === "hub-documents" && d.data.type === "co"))   // change orders are never shared
      .sort((a, b) => (s.page === "hub-photos" ? String(b.data.date ?? "").localeCompare(String(a.data.date ?? "")) : 0))
      .map((d) => ({
      id: d.doc_id,
      title: s.page === "hub-rfis" ? `${Number(d.data.number) > 0 ? `RFI-${String(d.data.number).padStart(3, "0")} · ` : ""}${String(d.data.subject ?? "")}`
        : s.page === "hub-photos" ? (d.data.date ? `${fmtDate(String(d.data.date))}${d.data.building ? ` · ${String(d.data.building)}` : ""} · ${Number(d.data.count) || 0} photos` : "")
        : s.page === "hub-documents" ? `${String(d.data.title ?? "")}${d.data.rev ? ` · Rev ${String(d.data.rev)}` : ""} (${DOC_TYPES.find((t) => t.id === d.data.type)?.label ?? "Other"}${docPickOnly(d.data) ? ", only if picked" : ""})`
        : String(d.data[s.title] ?? ""),
      status: s.page === "hub-photos" ? "" : String(d.data.status ?? ""),
    })).filter((r) => r.title)]));
  const guests = data.guests.map((g) => ({ id: g.user_id, name: g.name, role: GUEST_LABEL[g.role], kind: g.role, org: g.org_name }));
  return (
    <>
      <ProjectHeader project={data.project} tab="share" manager guestRole={null} />
      <div className="page stack" style={{ gap: 18, maxWidth: 900 }}>
        <ShareBuilder projectId={id} shares={(rows ?? []) as ShareRow[]} records={records} guests={guests} editId={sp.edit ?? null} />
      </div>
    </>
  );
}
