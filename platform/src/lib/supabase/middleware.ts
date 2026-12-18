import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { claimsOptions } from "@/lib/supabase/jwks";

const PUBLIC = ["/login", "/auth", "/invite", "/setup", "/manifest.webmanifest", "/sw.js"];

export async function updateSession(request: NextRequest, extraHeaders: Record<string, string> = {}) {
  // Forward the request (including any refreshed session cookies) plus extra headers such as the CSP nonce.
  const next = () => {
    const h = new Headers(request.headers);
    for (const [k, v] of Object.entries(extraHeaders)) h.set(k, v);
    return NextResponse.next({ request: { headers: h } });
  };
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const url = request.nextUrl.clone();
    if (url.pathname.startsWith("/setup")) return next();
    url.pathname = "/setup";
    return NextResponse.redirect(url);
  }
  // If Supabase falls back to the site's front page with a sign-in code or error, forward it
  // to the callback so it still finishes. Only the front page: anywhere else could loop.
  const sp = request.nextUrl.searchParams;
  if (request.nextUrl.pathname === "/" && (sp.has("code") || sp.has("error_description"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url);
  }
  // Speed (owner 2026-12-15, "the login page just takes too long to get to"): no sign-in cookie at all means nobody is
  // signed in, so a page that needs a sign-in goes straight to /login without asking Supabase first
  const path0 = request.nextUrl.pathname;
  const hasAuthCookie = request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
  if (!hasAuthCookie) {
    if (PUBLIC.some((p) => path0.startsWith(p))) return next();
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", path0);
    return NextResponse.redirect(url);
  }
  let response = next();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = next();
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  // getClaims checks the signed login token here (keys fetched once and cached), instead of asking
  // the auth server on every request; it refreshes an expired session the same way getUser did.
  const { data: auth } = await supabase.auth.getClaims(undefined, claimsOptions());
  const user = auth?.claims?.sub ? auth.claims : null;
  const path = request.nextUrl.pathname;
  if (!user && !PUBLIC.some((p) => path.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }
  return response;
}
