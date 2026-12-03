import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { HUB_PAGE } from "@/hub/page";
import { HUB_SHIM } from "@/hub/shim";

export const dynamic = "force-dynamic";

// The Project Hub: the Projects artifact's own page, unchanged, reading this site's copy.
export async function GET() {
  const ctx = await getCtx();
  if (!ctx.active) return NextResponse.redirect(new URL("/onboarding", process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"));
  const sb = await supabaseServer();
  const { error } = await sb.rpc("hub_last_sync", { p_company: ctx.active.id });
  if (error) return new NextResponse("The Project Hub isn't set up yet.", { status: 503 });
  const nonce = (await headers()).get("x-nonce") ?? "";
  const html = HUB_PAGE.replace("<script>", `<script nonce="${nonce}">${HUB_SHIM}</script><script nonce="${nonce}">`);
  return new NextResponse(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
  });
}
