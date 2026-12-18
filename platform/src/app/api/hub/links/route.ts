import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE } from "@/lib/hub-api";
import { blobLinks } from "@/lib/blob-links";

export const dynamic = "force-dynamic";

// Storage links for the pictures a Hub screen is about to show, in one request (owner 2026-12-17: "pictures from
// projects [not] consistently showing up"). Before this, a screen drawn before its lists' "#links" arrived (first load,
// All Projects, the browser's kept copy) asked /_blob once per picture: a Photos tab sent ~200 requests at the same
// moment and the host queued them until they timed out (live logs 2026-12-17: 200 × 504 after 30 s on /_blob).
// Same rules as /_blob and /api/hub/read's "#links" (src/lib/blob-links.ts: the database decides which files this
// person may open, storage checks its own read rule again). Staff only; guests keep /_blob.
//   POST {ids: [32-hex, …] (≤ 1000)} → {links: {id: storage link | ""}}   ("" = no link: the page uses /_blob)
export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids : null;
  if (!ids || !ids.length || ids.length > 1000 || !ids.every((x) => typeof x === "string" && /^[0-9a-f]{32}$/.test(x))) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  const got = await blobLinks(c.sb, c.cid, ids as string[]).catch(() => ({} as Record<string, string>));
  return NextResponse.json({ links: Object.fromEntries((ids as string[]).map((id) => [id, got[id] ?? ""])) }, { headers: NO_STORE });
}
