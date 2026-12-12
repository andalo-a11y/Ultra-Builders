import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hubCtx, NO_STORE } from "@/lib/hub-api";

export const dynamic = "force-dynamic";

// A clock tap made in the Project Hub with no signal, sent when signal returns (0054, owner OK 2026-12-12; plan
// docs/plans/offline-and-local-copy.md decision 1, DATA-MAP §8ap). Body: {action: "in" | "out" | "switch", at (ISO, the
// time the person tapped), project?, place?, lat?, lng?, acc?, lunch?}. It is recorded by time_clock_offline as the
// signed-in person, in their active company: the database checks everything (own shift only, at most 12 hours old,
// not in the future, not before the last clock-out, unapproved entries, location notice, lunch question).
// Answer: {id, state} or {error, state} (state = what the clock should show now: {on, project, ref, since}).
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = b?.action, at = typeof b?.at === "string" ? b.at : "";
  if (!b || (action !== "in" && action !== "out" && action !== "switch") || at.length > 40 || isNaN(Date.parse(at))) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  // Phone clock set wrong (owner 2026-12-12: "whatever keeps it working and secure"): the phone also sends its own clock
  // at the moment of sending (`now`). The difference from the server's clock is how far off the phone is; the tapped
  // time is moved by that much, so setting the phone's clock back doesn't change the recorded time. A phone more than
  // a day off is refused (the person is asked to fix the phone's time or tell the office).
  const now = typeof b.now === "string" && b.now.length <= 40 && !isNaN(Date.parse(b.now)) ? Date.parse(b.now) : null;
  const skew = now === null ? 0 : Date.now() - now;
  if (Math.abs(skew) > 24 * 3600e3) {
    return NextResponse.json({ error: "Your phone's clock is wrong, so this tap wasn't recorded. Set the phone to the automatic time, then tell the office the time you tapped." }, { status: 400, headers: NO_STORE });
  }
  const tapped = Date.parse(at) + (Math.abs(skew) > 120e3 ? skew : 0);
  const project = action === "out" ? null : typeof b.project === "string" && REF.test(b.project) ? b.project : undefined;
  if (project === undefined) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  const lat = num(b.lat, -90, 90), lng = num(b.lng, -180, 180), acc = num(b.acc, 0, 100000);
  const loc = lat !== null && lng !== null ? { p_lat: lat, p_lng: lng, p_acc: acc } : {};
  const lunch = action === "out" && typeof b.lunch === "string" && ["30", "45", "60", "none"].includes(b.lunch) ? { p_lunch: b.lunch } : {};
  const place = project === "_other" && typeof b.place === "string" ? { p_place: b.place.slice(0, 200) } : {};
  const { data, error } = await c.sb.rpc("time_clock_offline", {
    p_company: c.cid, p_action: action, p_at: new Date(tapped).toISOString(), ...(project ? { p_project: project } : {}), ...place, ...loc, ...lunch,
  });
  const state = await clockState(c.sb, c.cid, c.ctx.userId);
  if (error) {
    // the database's own words are written for the person ("That tap is more than 12 hours old…"); anything else is generic
    const known = ["22023", "23505", "42501"].includes(error.code ?? "") && !/permission denied|row-level/i.test(error.message);
    if (error.code === "PGRST202") return NextResponse.json({ error: "The website isn’t ready for clock taps made offline yet.", state }, { status: 400, headers: NO_STORE });
    if (!known) console.error("time_clock_offline", error.code, error.message);
    return NextResponse.json({ error: known ? (error.message === "Not allowed" ? "You don’t have permission to do that." : error.message) : "Couldn’t record that. Please try again.", state },
      { status: known ? 400 : 500, headers: NO_STORE });
  }
  return NextResponse.json({ id: data, state }, { headers: NO_STORE });
}

async function clockState(sb: SupabaseClient, cid: string, uid: string) {
  const { data } = await sb.from("time_entries").select("project_name, project_ref, clock_in").eq("company_id", cid).eq("user_id", uid).is("clock_out", null).maybeSingle();
  const r = data as { project_name: string; project_ref: string; clock_in: string } | null;
  return { on: !!r, project: r?.project_name ?? "", ref: r?.project_ref ?? "", since: r?.clock_in ?? "" };
}
