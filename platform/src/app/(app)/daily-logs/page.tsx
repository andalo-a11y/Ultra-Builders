import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import OpenLog from "./OpenLog";
import "./daily-logs.css";

export async function generateMetadata() { return { title: (await getT())("dlx.title") }; }

type Row = { project: string; name: string | null; date: string; state: string; people?: number; issue?: boolean; costs?: boolean; by?: string; photos?: number };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const denverToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(new Date());
const shift = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// Daily logs, every job (0042; plan docs/plans/daily-logs.md; DATA-MAP §8ag). Owner / admin / office: one row per job
// per day for the chosen days; "Missing" = crew clocked in on that job but nobody wrote the log. A row opens that
// day's log in the Project Hub (Daily Log tab). The database decides who may see this list (daily_log_list with no
// project = owner / admin / office only); before 0042 runs the page says the feature isn't on yet.
export default async function DailyLogs({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; missing?: string }> }) {
  const sp = await searchParams;
  const ctx = await getCtx();
  if (!ctx.active || !isManager(ctx.active.role)) notFound();
  const t = await getT();
  const today = denverToday();
  const to = sp.to && DAY.test(sp.to) && sp.to <= today ? sp.to : today;
  const from = sp.from && DAY.test(sp.from) && sp.from <= to && sp.from >= shift(to, -93) ? sp.from : shift(to, -13);
  const onlyMissing = sp.missing === "1";
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("daily_log_list", { p_company: ctx.active.id, p_ref: null, p_from: from, p_to: to });
  const off = !!error && (error.code === "PGRST202" || error.code === "42883");
  const rows = ((Array.isArray(data) ? data : []) as Row[]).filter((r) => !onlyMissing || r.state === "missing");
  const days = [...new Set(rows.map((r) => r.date))];
  const missing = rows.filter((r) => r.state === "missing").length;
  const fmt = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString(t.lang === "es" ? "es-US" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const href = (f: string, tt: string, m: boolean) => `/daily-logs?from=${f}&to=${tt}${m ? "&missing=1" : ""}`;
  return (
    <div className="dlx">
      <div className="page-head sbox">
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1>{t("dlx.title")}</h1>
          <p className="muted">{t("dlx.intro")}</p>
        </div>
        <form className="row" method="get" action="/daily-logs" style={{ flexWrap: "wrap" }}>
          <label className="muted">{t("dlx.from")} <input className="input" type="date" name="from" defaultValue={from} max={today} /></label>
          <label className="muted">{t("dlx.to")} <input className="input" type="date" name="to" defaultValue={to} max={today} /></label>
          {onlyMissing && <input type="hidden" name="missing" value="1" />}
          <button className="btn" type="submit">{t("dlx.show")}</button>
        </form>
      </div>
      {off ? (
        <section className="sbox card pad"><div className="empty"><h3>{t("dlx.offH")}</h3><p>{t("dlx.offP")}</p></div></section>
      ) : error ? (
        <section className="sbox card pad"><div className="empty"><h3>{t("dlx.errH")}</h3></div></section>
      ) : (
        <>
          <div className="row sbox" style={{ marginBottom: 12, flexWrap: "wrap" }}>
            <a className={`btn sm${onlyMissing ? "" : " primary"}`} href={href(from, to, false)}>{t("dlx.all")}</a>
            <a className={`btn sm${onlyMissing ? " primary" : ""}`} href={href(from, to, true)}>{t("dlx.onlyMissing", { n: missing })}</a>
          </div>
          {!days.length && <section className="sbox card pad"><div className="empty"><h3>{t("dlx.none")}</h3></div></section>}
          {days.map((d) => (
            <section key={d} className="sbox" style={{ marginTop: 12 }}>
              <div className="section-title"><h2>{fmt(d)}</h2></div>
              <div className="card list-card">
                {rows.filter((r) => r.date === d).map((r) => (
                  <OpenLog key={r.project + d} project={r.project} date={d}>
                    <b className="dlx-name">{r.name || r.project}</b>
                    <span className={`dlx-chip ${r.state}`}>{t((r.state === "signed_off" ? "dlx.st.signed" : r.state === "draft" ? "dlx.st.draft" : r.state === "submitted" ? "dlx.st.submitted" : "dlx.st.missing"))}</span>
                    <span className="muted">{t("dlx.people", { n: r.people ?? 0 })}{r.photos ? ` · ${t("dlx.photos", { n: r.photos })}` : ""}{r.by ? ` · ${r.by}` : ""}</span>
                    {r.issue && <span className="dlx-chip missing">{r.costs ? t("dlx.costs") : t("dlx.delay")}</span>}
                  </OpenLog>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
