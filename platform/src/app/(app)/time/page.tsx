import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import TimeClock from "./TimeClock";
import { loadClock } from "./load";
import { getT } from "@/lib/i18n/server";
export async function generateMetadata() { return { title: (await getT())("tp.title") }; }

// Time: big-button clock in English or Spanish; lunch, switching jobs, what was done at each job;
// next-morning fix for a forgotten clock-out; a crew screen for foremen. Location only at taps.
// The same clock opens inside the Project Hub (src/app/clock/embed, src/hub/clock.ts).
export default async function TimePage() {
  const ctx = await getCtx();
  if (!ctx.active) redirect("/my-work");
  const sb = await supabaseServer();
  const t = await getT();
  const c = await loadClock(sb, { userId: ctx.userId, active: ctx.active }, t.lang);
  if (!c) {
    return <div className="h-panel h-hello"><div><h1>{t("tp.title")}</h1><p>{t("tp.notReady")}</p></div></div>;
  }
  return (
    <>
      <div className="h-panel h-hello tz-head">
        <div style={{ flex: 1 }}><h1>{t("tp.title")}</h1><p>{ctx.name}</p></div>
        {c.manager && (
          <div className="t-links">
            <Link className="btn sm" href="/time/review">{t("tp.review")}</Link>
            <Link className="btn sm" href="/time/report">{t("tp.client")}</Link>
            <Link className="btn sm" href="/time/sites">{t("tp.pins")}</Link>
            <Link className="btn sm" href="/time/reminders">{t("tp.reminders")}</Link>
          </div>
        )}
      </div>
      <TimeClock agreed={c.agreed} entries={c.entries} names={c.names} crew={c.crew} projects={c.projects} inAt={c.inAt} unsure={c.unsure} crewAccess={c.crewAccess} />
    </>
  );
}
