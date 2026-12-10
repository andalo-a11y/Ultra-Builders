// Pure parts of the daily-log weather job (no network, no keys): day bounds in Denver, the NWS request headers, and
// the day's summary from NWS station observations. Checked by summary.test.mjs.

// The instant a Denver calendar day starts (handles daylight saving: tries -6 h and -7 h).
export function denverDayStart(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  for (const off of [7, 6]) {
    const t = new Date(Date.UTC(y, m - 1, d, off, 0, 0));
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", hour: "2-digit", hourCycle: "h23", day: "2-digit" }).formatToParts(t);
    const hh = parts.find((p) => p.type === "hour")?.value, dd = parts.find((p) => p.type === "day")?.value;
    if (hh === "00" && Number(dd) === d) return t;
  }
  return new Date(Date.UTC(y, m - 1, d, 7, 0, 0));
}
export const denverToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(now);
export const shiftDay = (day: string, n: number) => { const x = new Date(day + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// NWS asks every caller to identify itself in the User-Agent with a way to reach them. Owner answer 3 (2026-12-09):
// the app name and a GENERIC company contact (NWS_CONTACT, set by the owner), never a person's own email.
// No contact set → no request at all.
export function nwsHeaders(contact: string | undefined): Record<string, string> | null {
  const c = (contact ?? "").trim();
  if (!c || c.length > 120 || /[\r\n()]/.test(c)) return null;
  return { "User-Agent": `(UltraBuildersApp, ${c})`, Accept: "application/geo+json" };
}

// The pin goes out rounded to 2 decimals (~1 km); the database already rounds, this keeps it so whatever comes in.
export const roundPin = (v: number) => Math.round(v * 100) / 100;

type Q = { value?: number | null } | null | undefined;
export type Obs = { properties?: { timestamp?: string; textDescription?: string | null; temperature?: Q; windSpeed?: Q; windGust?: Q; precipitationLastHour?: Q } };
export type Summary = { cond?: string; hi?: number; lo?: number; precip?: number; wind?: number; station?: string; stationName?: string; obs: number };
const num = (q: Q) => (q && typeof q.value === "number" && Number.isFinite(q.value) ? q.value : null);
const r1 = (v: number) => Math.round(v * 10) / 10;

// One summary for the day from the station's observations between start and end: °F high / low, precipitation in
// inches (sum of the hourly amounts), highest wind in mph, and the conditions seen most during work hours (7–17 Denver).
// null when there is nothing usable (the job then retries once, then shows "Weather not available").
export function summarize(features: Obs[], start: Date, end: Date, station?: { id?: string; name?: string }): Summary | null {
  const rows = features.map((f) => f.properties ?? {}).filter((p) => {
    const t = p.timestamp ? Date.parse(p.timestamp) : NaN;
    return Number.isFinite(t) && t >= start.getTime() && t < end.getTime();
  });
  const temps = rows.map((p) => num(p.temperature)).filter((v): v is number => v !== null).map((c) => c * 9 / 5 + 32);
  const winds = rows.map((p) => num(p.windSpeed)).filter((v): v is number => v !== null).map((k) => k / 1.609344);
  const rain = rows.map((p) => num(p.precipitationLastHour)).filter((v): v is number => v !== null);
  const counts = new Map<string, number>();
  for (const p of rows) {
    const d = (p.textDescription ?? "").trim(); if (!d || d.length > 80) continue;
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", hour: "2-digit", hourCycle: "h23" }).format(new Date(p.timestamp!)));
    counts.set(d, (counts.get(d) ?? 0) + (h >= 7 && h < 17 ? 3 : 1));
  }
  const cond = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!temps.length && !cond) return null;
  const s: Summary = { obs: rows.length };
  if (cond) s.cond = cond;
  if (temps.length) { s.hi = r1(Math.max(...temps)); s.lo = r1(Math.min(...temps)); }
  if (rain.length) s.precip = Math.round(rain.reduce((a, b) => a + b, 0) / 25.4 * 100) / 100;
  if (winds.length) s.wind = r1(Math.max(...winds));
  const id = (station?.id ?? "").toUpperCase();
  if (/^[A-Z0-9]{1,12}$/.test(id)) s.station = id;
  const nm = (station?.name ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 120);
  if (nm) s.stationName = nm;
  return s;
}
