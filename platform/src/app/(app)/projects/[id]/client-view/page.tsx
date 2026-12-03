import Link from "next/link";
import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { isManager, statusesFor } from "@/lib/roles";
import { fmtDate, isClosed } from "@/lib/format";
import { supabaseServer } from "@/lib/supabase/server";
import ProjectHeader from "../ProjectHeader";
export const metadata = { title: "View as client" };

// Shows staff exactly what a client on this project sees: only items and files marked
// "Client" or "Client + Sub", only shared messages, and never costs. Mirrors private.can_see().
export default async function ClientView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getCtx();
  const data = await loadProject(id);
  const role = ctx.companies.find((c) => c.id === data.project.company_id)?.role ?? null;
  if (!isManager(role)) notFound();
  const visible = data.items.filter((i) => i.visibility === "client" || i.visibility === "everyone");
  const sb = await supabaseServer();
  const ids = visible.map((i) => i.id);
  const [{ data: comments }, { data: files }] = ids.length
    ? await Promise.all([
        sb.from("comments").select("item_id").in("item_id", ids).eq("shared", true),
        sb.from("files").select("item_id").in("item_id", ids).in("visibility", ["client", "everyone"]),
      ])
    : [{ data: [] }, { data: [] }];
  const count = (rows: { item_id: string | null }[] | null, iid: string) => (rows ?? []).filter((r) => r.item_id === iid).length;
  const hidden = data.items.length - visible.length;
  const done = visible.filter(isClosed).length;

  const groups = new Map<string, typeof visible>();
  for (const i of visible) { const k = i.location || "General"; groups.set(k, [...(groups.get(k) ?? []), i]); }

  return (
    <>
      <ProjectHeader project={data.project} tab="client" manager guestRole={null} />
      <div className="preview-bar">👁 Preview: this is what the client sees. <span className="spacer" /><Link className="btn sm" href={`/projects/${id}`}>Back to editing</Link></div>
      <div className="page stack" style={{ maxWidth: 820 }}>
        <div className="row wrap">
          <div className="card stat grow"><span className="faint">Shared with client</span><b>{visible.length}</b></div>
          <div className="card stat grow"><span className="faint">Complete</span><b>{visible.length ? Math.round((done / visible.length) * 100) : 0}%</b></div>
          <div className="card stat grow"><span className="faint">Hidden from client</span><b>{hidden}</b></div>
        </div>
        <p className="faint">Hidden: internal items, items shared only with subs, staff-only messages, internal files, and all costs.</p>
        {!visible.length && <div className="card empty"><h3>Nothing shared yet</h3><p>Open an item and set “Who can see it” to “Client can see”.</p></div>}
        {[...groups.entries()].map(([loc, xs]) => (
          <div key={loc} className="card loc-group">
            <div className="row" style={{ padding: "12px 14px" }}><h3 className="grow">{loc}</h3></div>
            {xs.map((i) => {
              const st = statusesFor(i.kind).find((s) => s.id === i.status);
              const c = count(comments, i.id), f = count(files, i.id);
              return (
                <div key={i.id} className={`lrow ${isClosed(i) ? "done" : ""}`} style={{ cursor: "default" }}>
                  <span className="chip"><span className="dot" style={{ background: st?.color }} />{st?.label}</span>
                  <div className="grow">{i.title}</div>
                  <span className="faint">{[i.due_date && `Due ${fmtDate(i.due_date)}`, c && `${c} message${c > 1 ? "s" : ""}`, f && `${f} file${f > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
