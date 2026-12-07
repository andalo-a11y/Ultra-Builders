import Link from "next/link";
import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { GUEST_LABEL, isManager, PRIORITY, statusesFor } from "@/lib/roles";
import { fmtDate, isClosed } from "@/lib/format";
import { guestItems, GUEST_FIELDS, type GuestPage, type GuestResult } from "@/lib/guest";
import { supabaseServer } from "@/lib/supabase/server";
import ProjectHeader from "../ProjectHeader";
import SharesEditor, { type ShareRow } from "./SharesEditor";
export const metadata = { title: "Client & sub views" };

// Owner/admin/office publish views of this project's items to its clients and subs (0014 view_shares, DATA-MAP §8l)
// and preview exactly what each person gets. The preview comes from the same database function guests use, so it
// can't drift from what they really see.
export default async function ClientViews({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ page?: string; share?: string; as?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await getCtx();
  const data = await loadProject(id);
  const co = ctx.companies.find((c) => c.id === data.project.company_id);
  if (!isManager(co?.role)) notFound();
  const sb = await supabaseServer();
  const page: GuestPage = sp.page === "change-orders" ? "change-orders" : "items";
  const { data: rows } = await sb.from("view_shares")
    .select("id, page, name, audience, people, fields, filters, settings, updated_at").eq("project_id", id).in("page", ["items", "change-orders"]).order("created_at");
  const shares = (rows ?? []) as ShareRow[];
  const share = shares.find((s) => s.id === sp.share && s.page === page) ?? null;
  const as = data.guests.find((g) => g.user_id === sp.as) ?? null;
  const { data: prev, error } = await sb.rpc("view_share_preview", { p_project: id, p_page: page, p_share: share?.id ?? null, p_as: as?.user_id ?? null });
  const result = prev as GuestResult | null;
  const items = guestItems(result, data.project);
  const fields = result?.fields ?? [];
  const onPage = data.items.filter((i) => (page === "change-orders") === (i.kind === "change_order")).length;
  const guests = data.guests.map((g) => ({ user_id: g.user_id, name: g.name, role: g.role, org: g.org_name }));
  const who = as ? `${as.name} (${GUEST_LABEL[as.role]}${as.org_name ? `, ${as.org_name}` : ""})`
    : share?.audience === "subs" ? "all subs (each sub sees only items assigned to their company)" : share?.audience === "people" ? "the people it’s shared with" : "the client and architect";
  const link = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ page, share: share?.id, as: as?.user_id, ...p }).filter(([, v]) => v) as [string, string][]);
    return `?${q.toString()}`;
  };

  return (
    <>
      <ProjectHeader project={data.project} tab="client" manager guestRole={null} />
      <div className="page stack" style={{ maxWidth: 980, gap: 18 }}>
        <div className="seg" role="group" aria-label="Which list">
          <Link className="btn sm" aria-pressed={page === "items"} href={`?page=items`}>Punch &amp; tasks</Link>
          <Link className="btn sm" aria-pressed={page === "change-orders"} href={`?page=change-orders`}>Change orders</Link>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Clients and subs only ever see items you’ve set to share with them (“Who can see it” on each item). A view here can
          narrow that list and choose which details they see. Who on our crew is assigned is never shown to them; they see “{co!.name}”.
        </p>

        <SharesEditor projectId={id} page={page} shares={shares.filter((s) => s.page === page)} guests={guests} />

        <section className="stack" style={{ gap: 10 }}>
          <h2>Preview</h2>
          <form key={`${page}-${share?.id ?? ""}-${as?.user_id ?? ""}`} className="row wrap" method="get">
            <input type="hidden" name="page" value={page} />
            <label className="field">View
              <select className="input" name="share" defaultValue={share?.id ?? ""}>
                <option value="">Default (nothing published)</option>
                {shares.filter((s) => s.page === page).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="field">As
              <select className="input" name="as" defaultValue={as?.user_id ?? ""}>
                <option value="">Everyone it’s for</option>
                {data.guests.map((g) => <option key={g.user_id} value={g.user_id}>{g.name} · {GUEST_LABEL[g.role]}{g.org_name ? ` · ${g.org_name}` : ""}</option>)}
              </select>
            </label>
            <button className="btn sm" style={{ alignSelf: "flex-end" }}>Show</button>
          </form>
          <div className="preview-bar" style={{ borderRadius: 10 }}>👁 This is exactly what {who} gets{share ? ` in “${share.name}”` : " by default"}.</div>
          {error && <div className="notice bad" role="alert">That person can’t open this view (it isn’t published to them).</div>}
          {!error && (
            <>
              <div className="row wrap">
                <div className="card stat grow"><span className="faint">They see</span><b>{items.length}</b></div>
                <div className="card stat grow"><span className="faint">Hidden from them</span><b>{Math.max(0, onPage - items.length)}</b></div>
                <div className="card stat grow"><span className="faint">Details shown</span><b style={{ fontSize: 15 }}>{["Title", ...GUEST_FIELDS.filter((f) => fields.includes(f.key)).map((f) => f.label)].join(", ")}</b></div>
              </div>
              {!items.length && <div className="card empty"><h3>Nothing to show</h3><p>No shared items match. Open an item and set “Who can see it”.</p></div>}
              {items.length > 0 && (
                <div className="card list-card">
                  {items.map((i) => {
                    const st = statusesFor(i.kind).find((s) => s.id === i.status);
                    return (
                      <div key={i.id} className={`lrow ${fields.includes("status") && isClosed(i) ? "done" : ""}`} style={{ cursor: "default", flexWrap: "wrap" }}>
                        {fields.includes("status") && <span className="chip"><span className="dot" style={{ background: st?.color }} />{st?.label}</span>}
                        <div className="grow"><b>{i.title}</b>{fields.includes("description") && i.description && <div className="faint" style={{ whiteSpace: "pre-wrap" }}>{i.description.slice(0, 300)}</div>}</div>
                        <span className="faint">{[
                          fields.includes("location") && i.location && `📍 ${i.location}`,
                          fields.includes("due") && i.due_date && `Due ${fmtDate(i.due_date)}`,
                          fields.includes("priority") && i.priority && PRIORITY[i.priority].label,
                          fields.includes("checklist") && i.checklist.length > 0 && `☑ ${i.checklist.filter((c) => c.done).length}/${i.checklist.length}`,
                          fields.includes("updated") && i.updated_at && `Changed ${fmtDate(i.updated_at.slice(0, 10))}`,
                        ].filter(Boolean).join(" · ")}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="faint" style={{ margin: 0 }}>Always hidden from clients and subs: internal items, items shared only with other people, staff-only messages, internal files, all costs, and who on our crew is assigned. <Link href={link({ as: undefined })}>Reset “as”</Link></p>
            </>
          )}
        </section>
      </div>
    </>
  );
}
