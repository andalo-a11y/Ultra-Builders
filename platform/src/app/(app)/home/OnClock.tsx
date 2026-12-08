import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getT } from "@/lib/i18n/server";
import { fmtTimeOf, labelOf } from "@/lib/i18n";
import { TZ } from "@/lib/hub-summary";

// Home: managers see who is on the clock right now; everyone else sees their own clock.
export default async function OnClock({ sb, companyId, userId, manager }: { sb: SupabaseClient; companyId: string; userId: string; manager: boolean }) {
  let q = sb.from("time_entries").select("user_id, project_ref, project_name, clock_in, in_flag").eq("company_id", companyId).is("clock_out", null).order("clock_in");
  if (!manager) q = q.eq("user_id", userId);
  const { data, error } = await q.limit(200);
  if (error) return null;   // time tracking not set up yet (0006 not run)
  const t = await getT();
  const fmtTime = (iso: string) => fmtTimeOf(t.lang, iso, { hour: "numeric", minute: "2-digit", timeZone: TZ });
  const on = data ?? [];
  if (!manager) {
    const me = on[0];
    return (
      <Link href="/time" className="h-panel t-home">
        {me ? <><span className="t-dot" /><span>{t("onclock.at")} <b>{me.project_name}</b> {t("onclock.since", { time: fmtTime(me.clock_in) })}</span><span className="btn sm">{t("onclock.out")}</span></>
            : <><span>{t("onclock.notIn")}</span><span className="btn sm primary">{t("onclock.in")}</span></>}
      </Link>
    );
  }
  const ids = [...new Set(on.map((e) => e.user_id as string))];
  const { data: prof } = ids.length ? await sb.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const name = (id: string) => { const p = (prof ?? []).find((x) => x.id === id); return (p?.full_name as string) || ((p?.email as string) ?? "").split("@")[0] || t("onclock.someone"); };
  return (
    <section className="h-panel" style={{ marginBottom: 16 }}>
      <div className="h-head"><h2>{t("onclock.now")}</h2><span className="h-count">{on.length}</span><Link href="/time/review" className="btn">{t("onclock.time")}</Link></div>
      {on.length ? on.map((e, i) => (
        <div key={i} className="h-row">
          <span className="h-rt"><b>{name(e.user_id as string)}</b><span>{e.project_name as string}{e.project_ref === "_other" && <span className="tz-tag">{t("time.other.tag")}</span>} · {t("onclock.since", { time: fmtTime(e.clock_in as string) })}</span></span>
          {e.in_flag !== "ok" && e.project_ref !== "_other" && <span className="h-pill p-amber">{labelOf(t.lang, "flag." + (e.in_flag === "off_site" || e.in_flag === "no_pin" ? e.in_flag : "no_location"), "")}</span>}
        </div>
      )) : <p className="muted">{t("onclock.nobody")}</p>}
    </section>
  );
}
