import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE } from "@/lib/hub-api";

export const dynamic = "force-dynamic";

// One Hub page load's timing from the person's own device (0054; src/hub/speedtimer.ts says exactly what is sent;
// DATA-MAP §8aq). Stored by hub_speed_add as the signed-in staff member, in their active company: no user id, URL,
// project or name is stored with it; at most 200 a person a day; kept 60 days. Owner/admin see the summary
// (/settings/speed). Anything malformed is ignored (204): the page never waits on this.
const ms = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 120000 ? Math.round(v) : null);
export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b.device !== "string" || !/^[A-Za-z0-9_-]{16,40}$/.test(b.device)
    || (b.view !== "today" && b.view !== "project") || (b.form !== "phone" && b.form !== "desktop")) {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }
  const net = typeof b.net === "string" && /^(slow-2g|2g|3g|4g)$/.test(b.net) ? b.net : "unknown";
  const kb = typeof b.kb === "number" && Number.isFinite(b.kb) && b.kb >= 0 ? Math.min(200000, Math.round(b.kb)) : null;
  const { error } = await c.sb.rpc("hub_speed_add", {
    p_company: c.cid, p_device: b.device, p_view: b.view, p_form: b.form, p_net: net,
    p_first: ms(b.first), p_usable: ms(b.usable), p_load: ms(b.load), p_kb: kb, p_copy: b.copy === true,
  });
  if (error && error.code !== "PGRST202") console.error("hub_speed_add", error.code, error.message);   // PGRST202: 0054 not run yet
  return new NextResponse(null, { status: 204, headers: NO_STORE });
}
