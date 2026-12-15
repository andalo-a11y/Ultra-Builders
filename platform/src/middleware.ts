import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { buildCsp } from "@/lib/csp";

export async function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce, request.nextUrl.pathname);
  // Next.js reads the nonce from the request's CSP header and adds it to its own scripts.
  // x-path: the page asked for, so the app shell can send a first-time visitor to "Choose your language" and back.
  const path = request.nextUrl.pathname + request.nextUrl.search;
  const response = await updateSession(request, { "x-nonce": nonce, "content-security-policy": csp, "x-path": path });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

// fonts/: the self-hosted fonts. i18n/: the word-list files (public fixed words, src/app/i18n/[file]). hub/a/: the Project Hub's code files, public code only (speed step 1, owner OK 2026-12-09; src/app/hub/a/[file]).
export const config = {
  matcher: ["/((?!_next/static|_next/image|hub/a/|i18n/|fonts/|favicon.ico|icon.svg|.*\\.(?:png|jpg|svg|webp)$).*)"],
};
