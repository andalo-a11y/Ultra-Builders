import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Saves a sign-in made on the sign-in page (src/lib/auth-lite.ts) as this website's sign-in cookies
// (speed, owner OK 2026-12-16, docs/plans/signin-speed.md). Nothing is trusted from the browser:
//  - only posts from this website (Origin and Sec-Fetch-Site), JSON only, small bodies;
//  - setSession asks Supabase whether the access token is real and current (a forged, altered or expired token is
//    refused; an expired one is only renewed with a real refresh token), then writes the usual cookies.
// Nothing new is stored (the cookies are the ones supabase-js already wrote; DATA-MAP unchanged).
const no = (status: number) => new NextResponse(null, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (!origin || origin !== req.nextUrl.origin || (site && site !== "same-origin")) return no(403);
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return no(415);
  const text = await req.text();
  if (text.length > 16384) return no(413);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return no(400); }
  const { access_token, refresh_token } = (body ?? {}) as Record<string, unknown>;
  if (typeof access_token !== "string" || typeof refresh_token !== "string" || !access_token || !refresh_token
    || access_token.length > 8192 || refresh_token.length > 1024) return no(400);
  const sb = await supabaseServer();
  // A token that isn't a real JWT makes setSession throw; treat it like any other refused token.
  const res = await sb.auth.setSession({ access_token, refresh_token }).catch(() => null);
  if (!res || res.error || !res.data.user) return no(401);
  return no(204);
}
export const GET = () => no(405);
