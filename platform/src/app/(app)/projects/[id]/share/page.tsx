import Link from "next/link";
import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { isAdmin, isManager, GUEST_LABEL } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { SECTIONS, DOC_TYPES, docPickOnly, type HubPage, type Portal, type PortalSection } from "@/lib/hub-share";
import { fmtDate } from "@/lib/format";
import ProjectHeader from "../ProjectHeader";
import ShareBuilder, { type Rec } from "./ShareBuilder";
export const metadata = { title: "Share" };

// Share builder v2 (0022; plan docs/adr/plan-share-builder-v2.md): one page per person or group, every Hub section with
// an on/off switch, item choice, every detail as a checkbox, locked rows, a live preview and one Save. Owner, admin and
// office only. The database checks every choice again; nothing here decides what a guest gets.
export default async function Share({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string }> }) {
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
  const colls = SECTIONS.filter((s) => !s.whole);
  const [{ data: portals }, { data: shares }, { data: tags }, ...recs] = await Promise.all([
    sb.from("hub_portals").select("id, name, audience, org, people").eq("project_id", id).order("created_at"),
    sb.from("view_shares").select("id, portal_id, page, fields, filters, pick, item_mode").eq("project_id", id).not("portal_id", "is", null),
    sb.from("hub_item_tags").select("page, doc_id, shared_with, sub_org").eq("project_id", id),
    ...colls.map((s) => sb.rpc("hub_read", { p_company: data.project.company_id, p_parent: `projects/${ref}/${s.coll}` })),
  ]);
  const tagOf = new Map(((tags ?? []) as { page: string; doc_id: string; shared_with: string; sub_org: string | null }[]).map((t) => [`${t.page}/${t.doc_id}`, t]));
  const money0 = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "")); return Number.isFinite(n) ? n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : ""; };
  const records: Record<string, Rec[]> = Object.fromEntries(colls.map((s, i) => [s.page,
    ((recs[i].data ?? []) as { doc_id: string; data: Record<string, unknown> }[])
      .filter((d) => !(s.page === "hub-documents" && d.data.type === "co"))   // change orders are never shared as documents
      .filter((d) => s.page !== "hub-draws" || ["submitted", "funded"].includes(String(d.data.status)))   // drafts never
      .sort((a, b) => (s.page === "hub-photos" ? String(b.data.date ?? "").localeCompare(String(a.data.date ?? "")) : 0))
      .map((d) => {
        const t = tagOf.get(`${s.page}/${d.doc_id}`);
        const x = d.data;
        const title = s.page === "hub-rfis" ? `${Number(x.number) > 0 ? `RFI-${String(x.number).padStart(3, "0")} · ` : ""}${String(x.subject ?? "")}`
          : s.page === "hub-photos" ? (x.date ? `${fmtDate(String(x.date))}${x.building ? ` · ${String(x.building)}` : ""} · ${Number(x.count) || 0} photos` : "")
          : s.page === "hub-documents" ? `${String(x.title ?? "")}${x.rev ? ` · Rev ${String(x.rev)}` : ""} (${DOC_TYPES.find((t) => t.id === x.type)?.label ?? "Other"}${docPickOnly(x) ? ", only if picked" : ""})`
          : s.page === "hub-changeorders" ? `CO ${String(x.number ?? "")} · ${String(x.description ?? "")}${x.amount ? ` · ${money0(x.amount)}` : ""}`
          : s.page === "hub-draws" ? `Draw ${String(x.number ?? "")}${x.requestedAmount ? ` · ${money0(x.requestedAmount)}` : ""}`
          : s.page === "hub-invoices" ? `${String(x.vendor ?? "")}${x.invoiceNo ? ` #${String(x.invoiceNo)}` : ""}${x.amount ? ` · ${money0(x.amount)}` : ""}`
          : String(x[s.title] ?? "");
        return { id: d.doc_id, title, status: s.page === "hub-photos" ? "" : s.page === "hub-closeout" ? (x.done ? "done" : "open") : String(x.status ?? ""),
          sharedWith: t?.shared_with ?? (s.tagged ? "internal" : null), subOrg: t?.sub_org ?? null, vendor: s.page === "hub-invoices" ? String(x.vendor ?? "") : null };
      }).filter((r) => r.title.trim())]));
  const guests = data.guests.map((g) => ({ id: g.user_id, name: g.name, role: GUEST_LABEL[g.role], kind: g.role, org: g.org_name }));
  const subOrgs = [...new Set(data.guests.filter((g) => g.role === "sub" && g.org_name?.trim()).map((g) => g.org_name!.trim()))].sort();
  const list: Portal[] = ((portals ?? []) as { id: string; name: string; audience: Portal["audience"]; org: string | null; people: string[] }[]).map((p) => ({
    ...p,
    sections: ((shares ?? []) as { portal_id: string; page: HubPage; fields: string[]; filters: PortalSection["filters"]; pick: string[]; item_mode: PortalSection["mode"] | null }[])
      .filter((x) => x.portal_id === p.id)
      .map((x) => ({ page: x.page, mode: x.item_mode ?? (x.pick?.length ? "pick" : x.filters?.length ? "custom" : "all"), fields: x.fields ?? [], pick: x.pick ?? [], filters: x.filters ?? [] })),
  }));
  return (
    <>
      <ProjectHeader project={data.project} tab="share" manager guestRole={null} />
      <div className="page" style={{ maxWidth: 1280 }}>
        <ShareBuilder projectId={id} portals={list} records={records} guests={guests} subOrgs={subOrgs}
          costPlus={!!data.project.cost_plus} canCostPlus={isAdmin(co?.role)} openId={sp.p ?? null} />
      </div>
    </>
  );
}
