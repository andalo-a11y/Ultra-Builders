import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { supabaseServer } from "@/lib/supabase/server";
import { fmtDate } from "@/lib/format";
import GuestUpload from "@/components/GuestUpload";
import SharedPhotos from "@/components/SharedPhotos";
import type { MyUpload } from "@/components/HubSharedList";
import ProjectHeader from "../ProjectHeader";
export const metadata = { title: "Send files to us" };

// "Send files to the office" (owner decision 2026-12-07, 0020): a client or sub sends photos, invoices, drawings… with
// an optional note. They land in the Hub's "From clients & subs" list; only the sender and our staff see them.
export default async function Send({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getCtx();
  const data = await loadProject(id);
  const guest = ctx.guestOf.find((g) => g.project_id === id) ?? null;
  if (!guest || !data.project.hub_ref || ctx.companies.some((c) => c.id === data.project.company_id)) notFound();
  if (guest.role !== "client" && guest.role !== "sub") notFound();
  const { data: sent } = await (await supabaseServer()).rpc("guest_office_uploads", { p_project: id });
  const list = (Array.isArray(sent) ? sent : []) as MyUpload[];
  const builder = guest.company_name || "the builder";
  return (
    <>
      <ProjectHeader project={data.project} tab="send" manager={false} guestRole={guest.role} />
      <div className="page stack" style={{ gap: 14, maxWidth: 820 }}>
        <section className="card pad stack" style={{ gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Send files to {builder}</h2>
          <p className="faint" style={{ margin: 0 }}>Photos, invoices, drawings, warranties or anything else for this project. Add a short note so we know what it is.</p>
          <GuestUpload projectId={id} page="office" withNote label="Choose files" />
        </section>
        <section className="stack" style={{ gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>What you’ve sent</h2>
          {list.length === 0 ? <div className="card empty"><h3>Nothing sent yet</h3></div> : [...list].reverse().map((u) => (
            <article key={u.file.id} className="card pad stack" style={{ gap: 6 }}>
              <div className="row" style={{ gap: 8 }}><b className="grow" style={{ overflowWrap: "anywhere" }}>{u.file.name || "File"}</b>{u.at && <span className="faint">{fmtDate(u.at.slice(0, 10))}</span>}</div>
              {u.note && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{u.note}</p>}
              <SharedPhotos files={[u.file]} projectId={id} label={u.file.name || "File"} />
            </article>))}
        </section>
      </div>
    </>
  );
}
