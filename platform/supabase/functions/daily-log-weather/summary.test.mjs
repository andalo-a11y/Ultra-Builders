// Offline checks for the daily-log weather job (no network, no keys):
//   node --no-warnings --experimental-strip-types supabase/functions/daily-log-weather/summary.test.mjs
import { denverDayStart, nwsHeaders, roundPin, summarize } from "./summary.ts";
import { lookup } from "./index.ts";
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };

// day bounds follow Denver's clock, daylight saving included
ok(denverDayStart("2026-12-09").toISOString() === "2026-12-09T07:00:00.000Z", "winter day starts 07:00 UTC");
ok(denverDayStart("2026-07-04").toISOString() === "2026-07-04T06:00:00.000Z", "summer day starts 06:00 UTC");

// User-Agent: the app and the generic contact; nothing without one
ok(nwsHeaders("") === null && nwsHeaders(undefined) === null && nwsHeaders("  ") === null, "no contact, no request");
ok(nwsHeaders("a\nb") === null && nwsHeaders("x(y)") === null, "contact can't break the header");
ok(nwsHeaders("office@example.com")["User-Agent"] === "(UltraBuildersApp, office@example.com)", "User-Agent format");
ok(roundPin(39.739236) === 39.74 && roundPin(-104.990251) === -104.99, "pin rounded to 2 decimals");

// the summary
const start = new Date("2026-12-09T07:00:00Z"), end = new Date("2026-12-10T07:00:00Z");
const o = (t, c, cond, wind, rain) => ({ properties: { timestamp: t, temperature: { value: c }, textDescription: cond, windSpeed: { value: wind }, precipitationLastHour: { value: rain } } });
const feats = [
  o("2026-12-09T08:00:00Z", -5, "Clear", 5, null),          // 1 am Denver: counts less for the conditions
  o("2026-12-09T09:00:00Z", -6, "Clear", 5, null),
  o("2026-12-09T16:00:00Z", 2, "Light Snow", 20, 2.54),     // 9 am
  o("2026-12-09T19:00:00Z", 4, "Light Snow", 32.18688, 2.54),
  o("2026-12-10T08:00:00Z", 30, "Hot", 99, 50),              // next day: ignored
  { properties: { timestamp: "nope" } },
];
const s = summarize(feats, start, end, { id: "kden", name: "Denver International Airport" });
ok(s.cond === "Light Snow", "conditions seen most during work hours: " + s.cond);
ok(s.hi === 39.2 && s.lo === 21.2, "°F high / low: " + s.hi + "/" + s.lo);
ok(s.precip === 0.2, "precipitation in inches: " + s.precip);
ok(s.wind === 20, "highest wind in mph: " + s.wind);
ok(s.station === "KDEN" && s.stationName === "Denver International Airport" && s.obs === 4, "station and count");
ok(summarize([], start, end) === null && summarize([{ properties: { timestamp: "2026-12-09T16:00:00Z" } }], start, end) === null, "nothing usable → null");
ok(!("station" in summarize(feats, start, end, { id: "bad id!" })), "odd station ids dropped");

// lookup: only api.weather.gov, the rounded pin, our headers; a bad answer is a miss, not a crash
const calls = [];
const fake = async (url, init) => {
  calls.push({ url, ua: init.headers["User-Agent"] });
  if (url.includes("/points/")) return new Response(JSON.stringify({ properties: { observationStations: "https://api.weather.gov/gridpoints/BOU/62,60/stations" } }));
  if (url.endsWith("/stations")) return new Response(JSON.stringify({ features: [{ properties: { stationIdentifier: "KBKF", name: "Aurora" } }] }));
  if (url.includes("/observations")) return new Response(JSON.stringify({ features: feats }));
  return new Response("no", { status: 404 });
};
const h = nwsHeaders("office@example.com"), cache = new Map();
const r = await lookup({ company_id: "c", project_ref: "p", day: "2026-12-09", lat: 39.739236, lng: -104.990251 }, h, cache, fake);
ok(r && r.station === "KBKF" && r.cond === "Light Snow", "lookup summary");
ok(calls[0].url === "https://api.weather.gov/points/39.74,-104.99", "rounded pin sent: " + calls[0].url);
ok(calls.every((c) => c.url.startsWith("https://api.weather.gov/") && c.ua === "(UltraBuildersApp, office@example.com)"), "only NWS, always our User-Agent");
ok(calls[2].url.includes("start=2026-12-09T07:00:00.000Z") && calls[2].url.includes("end=2026-12-10T07:00:00.000Z"), "the Denver day asked for");
await lookup({ company_id: "c", project_ref: "q", day: "2026-12-09", lat: 39.7401, lng: -104.9899 }, h, cache, fake);
ok(calls.filter((c) => c.url.includes("/points/")).length === 1, "points cached per rounded pin");
const evil = async (url) => url.includes("/points/") ? new Response(JSON.stringify({ properties: { observationStations: "https://evil.example/stations" } })) : new Response("{}");
ok(await lookup({ company_id: "c", project_ref: "p", day: "2026-12-09", lat: 1, lng: 2 }, h, new Map(), evil) === null, "never follows a link off api.weather.gov");
const down = async () => new Response("err", { status: 503 });
ok(await lookup({ company_id: "c", project_ref: "p", day: "2026-12-09", lat: 1, lng: 2 }, h, new Map(), down) === null, "NWS down → a miss");

console.log(fails ? `${fails} FAILED` : "ALL DAILY-LOG WEATHER CHECKS PASSED");
process.exit(fails ? 1 : 0);
