import { NextResponse, type NextRequest } from "next/server";
import { ASSET_FILE } from "@/hub/speed";
import { hubCodeFile } from "@/hub/bundle";   // also registers every Hub code file

export const dynamic = "force-dynamic";

// The Project Hub's code as files named by their content (src/hub/speed.ts, src/hub/bundle.ts). Only code, never
// records, names or personal data (those come with the page, which stays sign-in only). Since speed step 1 (owner OK
// 2026-12-09) the page loads ONE such file, and the files are public: kept a year by the browser AND by Netlify's CDN
// ("durable": one shared copy for every edge), so after a deploy each file reaches the server only a few times instead of
// on every first visit. The middleware skips /hub/a/ (no sign-in check, no session refresh); the security scan checks
// every file for secrets (scripts/security-scan.mjs, scripts/hub-code.cjs). A new version gets a new name.
const YEAR = "public, max-age=31536000, immutable";
export async function GET(_req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const a = ASSET_FILE.test(file) ? hubCodeFile(file) : undefined;
  if (!a) return new NextResponse("Not found", { status: 404, headers: { "cache-control": "private, no-store", "netlify-cdn-cache-control": "no-store" } });
  return new NextResponse(a.body, {
    headers: {
      "content-type": "text/javascript; charset=utf-8", "cache-control": YEAR, "netlify-cdn-cache-control": `${YEAR}, durable`,
      "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin",
    },
  });
}
