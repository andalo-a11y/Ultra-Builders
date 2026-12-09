// Supabase Edge Function: daily-log-weather (migration 0042; plan docs/plans/daily-logs.md; DATA-MAP §7 and §8ag;
// runbook docs/runbooks/daily-log-weather.md).
//
// POST (pg_cron, once each evening; header x-cron-secret): for "yesterday" (a retry of anything that failed) and then
// "today" (Denver), asks the database which jobs had a log or crew on the clock and have a job-site pin but no weather
// yet (public.daily_log_weather_todo: company id, Hub project id, day, pin ROUNDED TO 2 DECIMALS), looks each up at the
// US National Weather Service (api.weather.gov: nearest observation station, that day's observations) and stores a
// short summary (public.daily_log_weather_put). A miss is retried the next evening once, then "Weather not available".
// What NWS receives: the rounded pin, the station and the day asked about, and our User-Agent (the app name and the
// owner's GENERIC company contact, NWS_CONTACT). Never names, addresses, people or photos.
//
// Runs inside Supabase. It reads, from Supabase's own settings (never from code):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (provided by Supabase automatically)
//   NWS_CONTACT            the company's general contact for the NWS User-Agent (e.g. office@ the company domain);
//                          not set → the job makes no request at all
//   DAILY_LOG_CRON_SECRET  a random value the schedule sends in x-cron-secret; anyone else gets 401
// Deploy with "Verify JWT" OFF (the schedule has no login) — the secret header is the check.
import { denverDayStart, denverToday, nwsHeaders, roundPin, shiftDay, summarize, type Obs, type Summary } from "./summary.ts";

type Job = { company_id: string; project_ref: string; day: string; lat: number; lng: number };
const NWS = "https://api.weather.gov";

// One NWS lookup. Points and stations are cached per rounded pin for the run (several jobs share a town).
export async function lookup(job: Job, headers: Record<string, string>, cache: Map<string, Promise<{ id: string; name: string } | null>>, f: typeof fetch = fetch): Promise<Summary | null> {
  const lat = roundPin(Number(job.lat)), lng = roundPin(Number(job.lng));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const key = `${lat},${lng}`;
  if (!cache.has(key)) cache.set(key, (async () => {
    const p = await f(`${NWS}/points/${lat},${lng}`, { headers, signal: AbortSignal.timeout(15_000) });
    if (!p.ok) return null;
    const stUrl = ((await p.json()) as { properties?: { observationStations?: string } }).properties?.observationStations;
    if (!stUrl || !stUrl.startsWith(NWS + "/")) return null;
    const s = await f(stUrl, { headers, signal: AbortSignal.timeout(15_000) });
    if (!s.ok) return null;
    const first = ((await s.json()) as { features?: { properties?: { stationIdentifier?: string; name?: string } }[] }).features?.[0]?.properties;
    return first?.stationIdentifier && /^[A-Za-z0-9]{1,12}$/.test(first.stationIdentifier) ? { id: first.stationIdentifier, name: first.name ?? "" } : null;
  })().catch(() => null));
  const st = await cache.get(key)!;
  if (!st) return null;
  const start = denverDayStart(job.day), end = denverDayStart(shiftDay(job.day, 1));
  const o = await f(`${NWS}/stations/${encodeURIComponent(st.id)}/observations?start=${start.toISOString()}&end=${end.toISOString()}`, { headers, signal: AbortSignal.timeout(20_000) });
  if (!o.ok) return null;
  const feats = ((await o.json()) as { features?: Obs[] }).features ?? [];
  return summarize(Array.isArray(feats) ? feats : [], start, end, st);
}

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void } | undefined;
if (typeof Deno !== "undefined") {
  const env = (k: string) => Deno!.env.get(k) ?? "";
  Deno.serve(async (req) => {
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const secret = env("DAILY_LOG_CRON_SECRET");
    if (!secret || req.headers.get("x-cron-secret") !== secret) return Response.json({ error: "not allowed" }, { status: 401 });
    const headers = nwsHeaders(env("NWS_CONTACT"));
    if (!headers) return Response.json({ error: "NWS_CONTACT not set: no weather requests made" }, { status: 500 });
    const url = env("SUPABASE_URL"), key = env("SUPABASE_SERVICE_ROLE_KEY");
    const h: Record<string, string> = { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) };
    const rpc = async (fn: string, args: unknown) => {
      const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args) });
      if (!r.ok) throw new Error(`${fn} ${r.status}`);
      return r.json();
    };
    const today = denverToday();
    const cache = new Map<string, Promise<{ id: string; name: string } | null>>();
    let ok = 0, miss = 0, jobs = 0;
    for (const day of [shiftDay(today, -1), today]) {
      const todo = (await rpc("daily_log_weather_todo", { p_day: day })) as Job[];
      jobs += todo.length;
      // a few at a time: NWS is free and asks callers to be gentle
      for (let i = 0; i < todo.length; i += 4) {
        await Promise.all(todo.slice(i, i + 4).map(async (j) => {
          let s: Summary | null = null;
          try { s = await lookup(j, headers, cache); } catch { s = null; }
          try { await rpc("daily_log_weather_put", { p_company: j.company_id, p_ref: j.project_ref, p_day: j.day, p_summary: s }); if (s) ok++; else miss++; } catch { miss++; }
        }));
      }
    }
    // counts only: no jobs, pins or companies in the logs
    console.log(JSON.stringify({ jobs, ok, miss }));
    return Response.json({ jobs, ok, miss });
  });
}
