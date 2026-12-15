import { NextResponse, type NextRequest } from "next/server";
import { dictFile } from "@/lib/i18n/file";

export const dynamic = "force-dynamic";

// The app's word list for one language as a file named by its content (src/lib/i18n/file.ts), loaded by the root
// layout before the page code (speed, 2026-12-15). Public fixed words only, never records or personal data. Kept a year
// by the browser and by Netlify's CDN (same rule as the Hub's code files, src/app/hub/a/[file]); the middleware skips
// /i18n/. A new version gets a new name.
const YEAR = "public, max-age=31536000, immutable";
export async function GET(_req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const body = dictFile(file);
  if (!body) return new NextResponse("Not found", { status: 404, headers: { "cache-control": "private, no-store", "netlify-cdn-cache-control": "no-store" } });
  return new NextResponse(body, {
    headers: {
      "content-type": "text/javascript; charset=utf-8", "cache-control": YEAR, "netlify-cdn-cache-control": `${YEAR}, durable`,
      "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin",
    },
  });
}
