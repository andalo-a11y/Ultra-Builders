// Keep the website's server awake (owner 2026-12-16: the time clock "takes so long to load"). Netlify logs showed a
// freshly started server copy needs 6-7 s before it answers anything (the same page then takes 0.3 s), and the site
// is idle often enough that the first pages of a visit (the Hub, the clock, the Time page) each landed on a cold copy.
// Every 5 minutes this asks for the sign-in page three times at once, so a few copies stay started. It reads no data,
// needs no sign-in and sends nothing anywhere else.
// Codex audit F14 (2026-12-16): each request gives up after 8 s (a hung request can't pile up runs), and it runs only
// 6 am-9:59 pm Denver time (12:00-04:59 UTC covers both winter and summer time); overnight nobody is waiting.
export default async () => {
  const base = process.env.URL || "https://ultra-builders-app.netlify.app";
  const hit = () => fetch(base + "/login", { headers: { "user-agent": "ub-keep-warm" }, redirect: "manual", signal: AbortSignal.timeout(8000) })
    .then((r) => r.status).catch(() => 0);
  const codes = await Promise.all([hit(), hit(), hit()]);
  return new Response(JSON.stringify({ codes }), { headers: { "content-type": "application/json" } });
};

export const config = { schedule: "*/5 0-4,12-23 * * *" };
