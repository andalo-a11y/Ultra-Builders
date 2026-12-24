import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { ToastProvider } from "@/components/Toast";
import { getT } from "@/lib/i18n/server";
import { loadClock } from "@/app/(app)/time/load";
import ClockFrame from "./ClockFrame";

// The time clock alone, for the Project Hub (owner 2026-12-09; src/hub/clock.ts shows it in a frame because the Hub
// isn't React). The same TimeClock and the same database functions as the Time page; it starts on the project open in
// the Hub (?project=<hub project id>, only used if it is one of this company's Hub projects).
// Staff only: clients, subs and architects (no active company) get "not found", and the Hub never shows them the
// button. Framed only by this website (frame-ancestors 'self' + X-Frame-Options SAMEORIGIN, src/lib/csp.ts,
// next.config.ts). Signed-out people are sent to sign in by the middleware.
export const metadata = { title: "Time clock", robots: { index: false } };

export default async function ClockEmbed({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const ctx = await getCtx();
  if (!ctx.active) notFound();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const t = await getT();
  const c = await loadClock(sb, { userId: ctx.userId, active: ctx.active }, t.lang);
  const want = typeof sp.project === "string" && sp.project.length <= 200 ? sp.project : null;
  return (
    <div className="clock-embed-root">
      <ToastProvider>
        {c
          ? <ClockFrame agreed={c.agreed} entries={c.entries} names={c.names} crew={c.crew} projects={c.projects} inAt={c.inAt} unsure={c.unsure} crewAccess={c.crewAccess}
              preferProject={want && c.projects.some((p) => p.id === want) ? want : null} />
          : <div className="h-panel h-hello"><div><h1>{t("tp.title")}</h1><p>{t("tp.notReady")}</p></div></div>}
      </ToastProvider>
    </div>
  );
}
