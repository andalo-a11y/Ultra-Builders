import Link from "next/link";
import { notFound } from "next/navigation";
import NoteText from "@/components/NoteText";
import { getCtx } from "@/lib/context";
import { loadProject } from "@/lib/data";
import { guestL, isManager, statusesFor } from "@/lib/roles";
import { getT } from "@/lib/i18n/server";
import { fmtDate as fmtDateL, labelOf } from "@/lib/i18n";
import { isClosed } from "@/lib/format";
import { guestItems, GUEST_FIELDS, type GuestPage, type GuestResult } from "@/lib/guest";
import { supabaseServer } from "@/lib/supabase/server";
import ProjectHeader from "../ProjectHeader";
import SharesEditor, { type ShareRow } from "./SharesEditor";
export async function generateMetadata() { return { title: (await getT())("off.cv.title") }; }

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
  const t = await getT();
  const fmtDate = (d: string) => fmtDateL(t.lang, d);
  const fl = (k: string) => labelOf(t.lang, "off.gf." + k, k);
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
  const who = as ? `${as.name} (${guestL(t, as.role)}${as.org_name ? `, ${as.org_name}` : ""})`
    : share?.audience === "subs" ? t("off.cv.whoSubs") : share?.audience === "people" ? t("off.cv.whoPeople") : t("off.cv.whoClient");
  const link = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ page, share: share?.id, as: as?.user_id, ...p }).filter(([, v]) => v) as [string, string][]);
    return `?${q.toString()}`;
  };

  return (
    <>
      <ProjectHeader project={data.project} tab="client" manager guestRole={null} />
      <div className="page stack" style={{ maxWidth: 980, gap: 18 }}>
        <div className="seg" role="group" aria-label={t("off.cv.which")}>
          <Link className="btn sm" aria-pressed={page === "items"} href={`?page=items`}>{t("off.cv.punch")}</Link>
          <Link className="btn sm" aria-pressed={page === "change-orders"} href={`?page=change-orders`}>{t("off.cv.cos")}</Link>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          {t("off.cv.intro", { company: co!.name })}
        </p>

        <SharesEditor projectId={id} page={page} shares={shares.filter((s) => s.page === page)} guests={guests} />

        <section className="stack" style={{ gap: 10 }}>
          <h2>{t("off.cv.preview")}</h2>
          <form key={`${page}-${share?.id ?? ""}-${as?.user_id ?? ""}`} className="row wrap" method="get">
            <input type="hidden" name="page" value={page} />
            <label className="field">{t("off.cv.view")}
              <select className="input" name="share" defaultValue={share?.id ?? ""}>
                <option value="">{t("off.cv.default")}</option>
                {shares.filter((s) => s.page === page).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="field">{t("off.cv.as")}
              <select className="input" name="as" defaultValue={as?.user_id ?? ""}>
                <option value="">{t("off.cv.everyone")}</option>
                {data.guests.map((g) => <option key={g.user_id} value={g.user_id}>{g.name} · {guestL(t, g.role)}{g.org_name ? ` · ${g.org_name}` : ""}</option>)}
              </select>
            </label>
            <button className="btn sm" style={{ alignSelf: "flex-end" }}>{t("off.cv.show")}</button>
          </form>
          <div className="preview-bar" style={{ borderRadius: 10 }}>👁 {share ? t("off.cv.exactIn", { who, name: share.name }) : t("off.cv.exactDefault", { who })}</div>
          {error && <div className="notice bad" role="alert">{t("off.cv.cant")}</div>}
          {!error && (
            <>
              <div className="row wrap">
                <div className="card stat grow"><span className="faint">{t("off.cv.theySee")}</span><b>{items.length}</b></div>
                <div className="card stat grow"><span className="faint">{t("off.cv.hidden")}</span><b>{Math.max(0, onPage - items.length)}</b></div>
                <div className="card stat grow"><span className="faint">{t("off.cv.details")}</span><b style={{ fontSize: 15 }}>{[t("off.gf.title"), ...GUEST_FIELDS.filter((f) => fields.includes(f.key)).map((f) => fl(f.key))].join(", ")}</b></div>
              </div>
              {!items.length && <div className="card empty"><h3>{t("off.cv.nothing")}</h3><p>{t("off.cv.nothingP")}</p></div>}
              {items.length > 0 && (
                <div className="card list-card">
                  {items.map((i) => {
                    const st = statusesFor(i.kind).find((s) => s.id === i.status);
                    return (
                      <div key={i.id} className={`lrow ${fields.includes("status") && isClosed(i) ? "done" : ""}`} style={{ cursor: "default", flexWrap: "wrap" }}>
                        {fields.includes("status") && <span className="chip"><span className="dot" style={{ background: st?.color }} />{st && labelOf(t.lang, "status." + st.id, st.label)}</span>}
                        <div className="grow"><b>{i.title}</b>{fields.includes("description") && i.description && <NoteText className="faint" text={i.description} max={300} />}</div>
                        <span className="faint">{[
                          fields.includes("location") && i.location && `📍 ${i.location}`,
                          fields.includes("due") && i.due_date && t("off.cv.due", { date: fmtDate(i.due_date) }),
                          fields.includes("priority") && i.priority && labelOf(t.lang, "pri." + i.priority, i.priority),
                          fields.includes("checklist") && i.checklist.length > 0 && `☑ ${i.checklist.filter((c) => c.done).length}/${i.checklist.length}`,
                          fields.includes("updated") && i.updated_at && t("off.cv.changed", { date: fmtDate(i.updated_at.slice(0, 10)) }),
                        ].filter(Boolean).join(" · ")}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="faint" style={{ margin: 0 }}>{t("off.cv.always")} <Link href={link({ as: undefined })}>{t("off.cv.resetAs")}</Link></p>
            </>
          )}
        </section>
      </div>
    </>
  );
}
