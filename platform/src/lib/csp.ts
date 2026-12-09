// Content-Security-Policy with a fresh nonce per request. Only scripts Next.js marks with the nonce
// may run, so injected <script> tags can't execute. Images and API calls are limited to this site
// and the Supabase project. Fonts come from this site only (self-hosted since speed step 1, 2026-12-09).
// The only pages that may be framed, and only by this website: the assistant panel and the time clock inside the
// Project Hub (src/app/assistant/embed, src/app/clock/embed). Everything else: frame-ancestors 'none'
// (next.config.ts adds X-Frame-Options to match).
export const FRAMEABLE_PATHS = ["/assistant/embed", "/clock/embed"];
export function buildCsp(nonce: string, path = "") {
  const supa = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
  const ws = supa.replace(/^http/, "ws");
  // Rehearsal only: the assistant function served from this machine (NEXT_PUBLIC_ASSISTANT_URL); unset in production.
  const ai = process.env.NEXT_PUBLIC_ASSISTANT_URL ? new URL(process.env.NEXT_PUBLIC_ASSISTANT_URL).origin : "";
  const dev = process.env.NODE_ENV !== "production";
  const https = (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://");
  // Cloudflare Turnstile on the sign-in page, only when its key is set (docs/runbooks/bot-protection.md).
  // Its script is added by our own (nonce'd) code, so 'strict-dynamic' already allows it; it runs in a frame.
  const cf = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? " https://challenges.cloudflare.com" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${supa}`,
    `connect-src 'self' ${supa} ${ws}${ai ? " " + ai : ""}${cf}`,
    `frame-src 'self'${cf}`,
    "font-src 'self'",   // fonts are self-hosted (speed step 1, scripts/fonts-selfhost.mjs)
    `media-src 'self' blob: ${supa}`,
    "worker-src 'self'",   // the service worker that shows clock-out reminders (public/sw.js)
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    FRAMEABLE_PATHS.includes(path) ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
    https ? "upgrade-insecure-requests" : "",
  ].filter(Boolean).join("; ");
}
