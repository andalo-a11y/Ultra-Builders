import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { supabaseServer } from "@/lib/supabase/server";
import { sectionOf, type GuestRow, type HubPage } from "@/lib/hub-share";
import HubSharedList, { MyUploads, type MyUpload } from "@/components/HubSharedList";
import GuestUpload from "@/components/GuestUpload";
import ProjectHeader from "../../ProjectHeader";
import AskRfi from "./AskRfi";
export const metadata = { title: "Shared with you" };

// A Hub section shared with this client or sub (0018). The database returns only the published items and details.
export default async function Shared({ params, searchParams }: { params: Promise<{ id: string; section: string }>; searchParams: Promise<{ share?: string }> }) {
  const { id, section } = await params;
  const sp = await searchParams;
  const sec = sectionOf(section);
  if (!sec) notFound();
  const ctx = await getCtx();
  const data = await loadProject(id);
  const guest = ctx.guestOf.find((g) => g.project_id === id) ?? null;
  if (!guest || ctx.companies.some((c) => c.id === data.project.company_id)) notFound();
  const sb = await supabaseServer();
  const [{ data: res, error }, { data: secs }] = await Promise.all([
    sb.rpc("guest_hub", { p_project: id, p_page: sec.page, p_share: sp.share && /^[0-9a-f-]{36}$/.test(sp.share) ? sp.share : null }),
    sb.rpc("guest_hub_sections", { p_project: id }),
  ]);
  if (error || !res) notFound();
  const r = res as { share: string; name: string; rows: GuestRow[]; canSubmit: boolean; canUpload?: boolean; mine?: MyUpload[] };
  const mine = Array.isArray(r.mine) ? r.mine : [];
  const shares = ((secs ?? []) as { page: string; shares: { id: string; name: string }[] }[]).find((x) => x.page === sec.page)?.shares ?? [];
  return (
    <>
      <ProjectHeader project={data.project} tab={sec.page} manager={false} guestRole={guest.role} />
      <div className="page stack" style={{ gap: 14, maxWidth: sec.page === "hub-photos" ? 1100 : 820 }}>
        {shares.length > 1 && <div className="tabs" aria-label="Shared views">{shares.map((s) => <a key={s.id} href={`?share=${s.id}`} aria-current={s.id === r.share ? "page" : undefined}>{s.name}</a>)}</div>}
        {r.canSubmit && <AskRfi projectId={id} company={guest.company_name} />}
        {r.canUpload && sec.page === "hub-photos" && (
          <section className="card pad stack" style={{ gap: 10 }}>
            <b>Add your site photos</b>
            <GuestUpload projectId={id} page="hub-photos" label="Add photos" photosOnly />
            <MyUploads list={mine.filter((m) => !m.item)} projectId={id} label="Photos you sent" />
          </section>)}
        <HubSharedList page={sec.page as HubPage} projectId={id} rows={r.rows} canUpload={!!r.canUpload} mine={mine} empty={sec.page === "hub-rfis" ? "No questions here yet" : `Nothing in ${sec.label} yet`} />
      </div>
    </>
  );
}
