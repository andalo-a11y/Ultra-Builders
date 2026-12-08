import { NextResponse, type NextRequest } from "next/server";
import { ASSET_FILE, assetFile } from "@/hub/speed";
import "@/hub/bundle";   // registers every Hub code file

export const dynamic = "force-dynamic";

// The Project Hub's code as files named by their content (src/hub/speed.ts). Only code, never records or personal
// data. The browser keeps each one for a year (a new version gets a new name); "private" keeps them out of shared
// caches. Signed-in people only (the middleware sends anyone else to the sign-in page).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const a = ASSET_FILE.test(file) ? assetFile(file) : undefined;
  if (!a) return new NextResponse("Not found", { status: 404, headers: { "cache-control": "private, no-store" } });
  return new NextResponse(a.body, {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
