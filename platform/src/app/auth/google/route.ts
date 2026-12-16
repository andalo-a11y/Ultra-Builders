import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next.mjs";

// "Sign in with Google" starts here instead of in the browser (speed, owner OK 2026-12-16): the server asks Supabase
// for Google's address (the one-time PKCE check is kept in a cookie by @supabase/ssr) and sends the browser on.
// Google comes back to /auth/callback, unchanged. Same options as before (company accounts only unless
// NEXT_PUBLIC_GOOGLE_FOR_EVERYONE=1).
const STAFF_DOMAIN = process.env.NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN || "ultrabuildersllc.com";   // = SocialButtons.tsx

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const next = safeNextPath(url.searchParams.get("next") ?? "/", "/", url.origin);
  const site = process.env.NEXT_PUBLIC_SITE_URL || url.origin;
  const everyone = process.env.NEXT_PUBLIC_GOOGLE_FOR_EVERYONE === "1";
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${site}/auth/callback?next=${encodeURIComponent(next)}`,
      queryParams: everyone ? { prompt: "select_account" } : { hd: STAFF_DOMAIN, prompt: "select_account" },
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) return NextResponse.redirect(new URL("/login?error=provider_setup", url.origin), { headers: { "cache-control": "no-store" } });
  return NextResponse.redirect(data.url, { headers: { "cache-control": "no-store" } });
}
