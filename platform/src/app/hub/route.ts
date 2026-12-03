import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { HUB_PAGE } from "@/hub/page";
import { hubShim } from "@/hub/shim";

export const dynamic = "force-dynamic";

// The one addition to the Hub's page: a "Home" pill back to the website, styled like the Hub's own
// buttons (bottom-left on computers, above the bottom bar on phones). Plain HTML, no script.
const HOME_BUTTON = `<style>
#ub-home{position:fixed;left:22px;bottom:calc(22px + env(safe-area-inset-bottom,0px));z-index:45;display:flex;align-items:center;gap:8px;height:42px;padding:0 16px 0 12px;border-radius:999px;
background:rgba(14,14,16,.88);border:1px solid rgba(255,255,255,.12);color:#fff;font:500 14px "IBM Plex Sans",system-ui,sans-serif;text-decoration:none;box-shadow:0 10px 24px -10px rgba(0,0,0,.6)}
#ub-home:hover{background:rgba(32,31,34,.95)}#ub-home svg{width:16px;height:16px}
@media (max-width:760px){#ub-home{left:12px;bottom:calc(72px + env(safe-area-inset-bottom,0px));height:40px;width:40px;padding:0;justify-content:center}#ub-home span{display:none}}
@media print{#ub-home{display:none}}
</style><a id="ub-home" href="/home" title="Back to the website's Home"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>Home</span></a>`;
// Same home-screen icon and app settings as the rest of the site.
const APP_HEAD = `<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#1b1a1d">`;

// The Project Hub: the Projects artifact's own page, unchanged, on top of this site's database.
export async function GET() {
  const ctx = await getCtx();
  if (!ctx.active) return NextResponse.redirect(new URL("/onboarding", process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"));
  const sb = await supabaseServer();
  const { error } = await sb.rpc("hub_last_sync", { p_company: ctx.active.id });
  if (error) return new NextResponse("The Project Hub isn't set up yet.", { status: 503 });
  const nonce = (await headers()).get("x-nonce") ?? "";
  const html = HUB_PAGE
    .replace("<script>", `<script nonce="${nonce}">${hubShim(ctx.name)}</script><script nonce="${nonce}">`)
    .replace("</body>", `${HOME_BUTTON}</body>`)
    .replace("</head>", `${APP_HEAD}</head>`);
  return new NextResponse(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
  });
}
