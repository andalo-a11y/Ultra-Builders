import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Turn a sign-in failure into a fixed short code. The login page shows a fixed message per
// code, so nothing from the URL is ever printed on the page.
function reasonCode(text: string): string {
  if (/exchange external code/i.test(text)) return "provider_setup";
  if (/database error/i.test(text)) return "account";
  if (/email/i.test(text) && /provider|external/i.test(text)) return "no_email";
  if (/access_denied|denied|cancel/i.test(text)) return "denied";
  if (/signup|sign up|not allowed/i.test(text)) return "signups_off";
  if (/code verifier|code_verifier|flow state|pkce|both auth code/i.test(text)) return "browser";
  if (/expired|invalid/i.test(text)) return "expired";
  return "other";
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/home";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/home";
  const fail = (raw: string) => {
    console.error("auth callback failed:", raw.slice(0, 300));
    return NextResponse.redirect(new URL(`/login?error=${reasonCode(raw)}`, url.origin));
  };
  const providerError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (providerError) return fail(providerError);
  if (!code) return fail("no code");
  const sb = await supabaseServer();
  const { error } = await sb.auth.exchangeCodeForSession(code);
  if (error) {
    // Browsers sometimes load this link twice; the second try fails because the code was
    // already used. If the first one signed the person in, just carry on.
    const { data: { user } } = await sb.auth.getUser();
    if (user) return NextResponse.redirect(new URL(next, url.origin));
    return fail(`${error.code ?? ""} ${error.message}`);
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
