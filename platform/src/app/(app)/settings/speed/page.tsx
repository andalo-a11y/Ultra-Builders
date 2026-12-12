import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import type { Key } from "@/lib/i18n";
export async function generateMetadata() { return { title: (await getT())("off.sp.title") }; }

// Owner/admin: how fast the Project Hub opens on the team's real phones and computers (0054, src/hub/speedtimer.ts,
// docs/runbooks/hub-speed.md "Step 3", DATA-MAP §8aq). Median and 90th percentile ("9 in 10 loads were faster than
// this") per day for phones and computers, and per connection type, over the last 7 or 30 days. Read through
// hub_speed_summary (owner/admin only; RLS on hub_speed). Nothing here names a person, a project or a device.
type Row = { day: string | null; form: "phone" | "desktop"; net: string | null; loads: number; devices: number;
  first_p50: number | null; first_p90: number | null; usable_p50: number | null; usable_p90: number | null; load_p50: number | null; kb_p50: number | null; from_copy: number };
const sec = (v: number | null) => (v == null ? "—" : (v / 1000).toFixed(1) + " s");

export default async function SpeedPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const ctx = await getCtx();
  if (!ctx.active || !isAdmin(ctx.active.role)) redirect("/home");
  const t = await getT();
  const days = (await searchParams).days === "30" ? 30 : 7;
  const sb = await supabaseServer();
  const [byDay, byNet] = await Promise.all([
    sb.rpc("hub_speed_summary", { p_company: ctx.active.id, p_days: days, p_by: "day" }),
    sb.rpc("hub_speed_summary", { p_company: ctx.active.id, p_days: days, p_by: "net" }),
  ]);
  const ready = !byDay.error && !byNet.error;
  const dayRows = (byDay.data ?? []) as Row[], netRows = (byNet.data ?? []) as Row[];
  const dayList = [...new Set(dayRows.map((r) => r.day!))];
  const cell = (r: Row | undefined) => (r ? <><b>{sec(r.usable_p50)}</b> <span className="faint">/ {sec(r.usable_p90)}</span></> : <span className="faint">—</span>);
  const formL = (f: string) => t(f === "phone" ? "off.sp.phone" : "off.sp.desktop");
  const netL = (n: string | null) => t(("off.sp.net." + (n ?? "unknown")) as Key);
  const fmtDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString(t.lang === "es" ? "es-US" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <div className="h-panel" style={{ maxWidth: 900 }}>
      <h1>{t("off.sp.title")}</h1>
      <p className="muted">{t("off.sp.p")}</p>
      <div className="row" style={{ gap: 8, margin: "12px 0 16px" }} role="group" aria-label={t("off.sp.period")}>
        {[7, 30].map((d) => <Link key={d} href={`/settings/speed?days=${d}`} className={`btn sm${d === days ? " primary" : ""}`} aria-current={d === days ? "page" : undefined}>{t("off.sp.last", { n: d })}</Link>)}
      </div>
      {!ready ? <p className="muted">{t("off.sp.notReady")}</p> : !dayRows.length ? <p className="muted">{t("off.sp.none")}</p> : (
        <>
          <h2>{t("off.sp.byDay")}</h2>
          <p className="faint">{t("off.sp.how")}</p>
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="t">
              <thead><tr><th>{t("off.sp.day")}</th><th>{t("off.sp.phone")}</th><th>{t("off.sp.desktop")}</th><th>{t("off.sp.loads")}</th></tr></thead>
              <tbody>
                {dayList.map((d) => {
                  const ph = dayRows.find((r) => r.day === d && r.form === "phone"), dk = dayRows.find((r) => r.day === d && r.form === "desktop");
                  return <tr key={d}><td>{fmtDay(d)}</td><td>{cell(ph)}</td><td>{cell(dk)}</td><td>{(ph?.loads ?? 0) + (dk?.loads ?? 0)}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
          <h2 style={{ marginTop: 20 }}>{t("off.sp.byNet")}</h2>
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="t">
              <thead><tr><th>{t("off.sp.device")}</th><th>{t("off.sp.connection")}</th><th>{t("off.sp.usable")}</th><th>{t("off.sp.first")}</th><th>{t("off.sp.data")}</th><th>{t("off.sp.loads")}</th><th>{t("off.sp.devices")}</th></tr></thead>
              <tbody>
                {netRows.map((r) => (
                  <tr key={r.form + (r.net ?? "")}>
                    <td>{formL(r.form)}</td><td>{netL(r.net)}</td><td>{cell(r)}</td>
                    <td>{sec(r.first_p50)} <span className="faint">/ {sec(r.first_p90)}</span></td>
                    <td>{r.kb_p50 == null ? "—" : `${r.kb_p50} KB`}</td><td>{r.loads}{r.from_copy ? <span className="faint"> · {t("off.sp.fromCopy", { n: r.from_copy })}</span> : null}</td><td>{r.devices}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="faint" style={{ marginTop: 16 }}>{t("off.sp.privacy")}</p>
    </div>
  );
}
