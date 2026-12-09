import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { hubReadMany } from "@/lib/hub-read";
import { blobIdsIn, blobLinks } from "@/lib/blob-links";

export const dynamic = "force-dynamic";
const PARENT = /^[A-Za-z0-9_.~:@+-]{1,200}(\/[A-Za-z0-9_.~:@+-]{1,200}){0,14}$/;
const okParent = (p: string) => PARENT.test(p) && !/(^|\/)\.\.?(\/|$)/.test(p);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NO_STORE = { "cache-control": "private, no-store" };

// Collections of the Project Hub, filtered by the database for the signed-in person.
//   ?parent=a          → [{id, data, v?}, …]   (v: the record's version, 0034)
//   ?parents=a|b|c     → {a: [{id, data}, …], b: […], …}   (up to 40 at once: the Hub page asks for
//                        everything a project screen needs in one request instead of ~15)
//   POST {parents:[…], c} → the same as ?parents=, up to 200 lists. The Hub's first load asks for ~130 lists at once:
//                        one request and one database call (src/lib/hub-read.ts) instead of four requests making
//                        ~130 calls. On the live site each extra request at the same moment can start another server
//                        copy, which takes ~6 s the first time (speed report 2026-12-09).
//   POST {…, links: true, have: [8-hex prefixes]} → also "#links": {file id: storage link} for the pictures in those
//                        lists (one call for the whole screen instead of one /_blob request per picture; staff only,
//                        the same rules as /_blob). "#" can't start a list name, so it never clashes with one.
//   &c=<company>       the company the Hub page was built for (src/hub/shim.ts). The records are read for it straight
//                      away: hub_read itself returns nothing to anyone who isn't that company's staff, and money only
//                      to money people, so looking the person up first (one more database round trip) adds nothing.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const many = sp.get("parents");
  const list = many !== null ? many.split("|") : [sp.get("parent") ?? ""];
  if (!list.length || list.length > 40) return NextResponse.json({ error: "bad path" }, { status: 400 });
  return answer(list, many !== null, sp.get("c"));
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { parents?: unknown; c?: unknown; links?: unknown; have?: unknown } | null;
  const list = Array.isArray(body?.parents) ? (body.parents as unknown[]) : null;
  if (!list || !list.length || list.length > 200 || !list.every((p) => typeof p === "string")) return NextResponse.json({ error: "bad path" }, { status: 400 });
  const have = body?.links === true && Array.isArray(body.have) ? new Set(body.have.filter((h): h is string => typeof h === "string" && /^[0-9a-f]{8}$/.test(h)).slice(0, 5000)) : null;
  return answer(list as string[], true, typeof body?.c === "string" ? body.c : null, body?.links === true ? have ?? new Set() : null);
}

// links: also the storage links of every picture these lists show (src/lib/blob-links.ts), except those whose id starts
// with one of the 8-character prefixes the page says it still has a fresh link for; sent as "#links" ({id: link}).
const LINK_LISTS = 40;
async function answer(list: string[], many: boolean, given: string | null, links: Set<string> | null = null) {
  if (!list.every(okParent)) return NextResponse.json({ error: "bad path" }, { status: 400 });
  let cid: string;
  if (given && UUID.test(given)) cid = given;
  else {
    const ctx = await getCtx();
    if (!ctx.active) return NextResponse.json(many ? Object.fromEntries(list.map((p) => [p, []])) : [], { headers: NO_STORE });
    cid = ctx.active.id;
  }
  const sb = await supabaseServer();
  const rows = await hubReadMany(sb, cid, list).catch(() => null);
  if (!rows) return NextResponse.json({ error: "could not load" }, { status: 500 });
  // v: the record's version (0034; absent on a database without it), which the page sends back with its next save
  const out: Record<string, unknown> = Object.fromEntries([...rows].map(([p, r]) => [p, r.map((x) => typeof x.version === "number" ? { id: x.doc_id, data: x.data, v: x.version } : { id: x.doc_id, data: x.data })]));
  // Not for big reads (All Projects asks ~130 lists at once): signing every picture of every project took ~1.2 s and
  // added ~350 KB (measured on live-size made-up data), for pictures mostly not on screen; those use /_blob as before.
  if (many && links && list.length <= LINK_LISTS) {
    const ids = [...blobIdsIn([...rows.values()].flatMap((r) => r.map((x) => x.data)))].filter((id) => !links.has(id.slice(0, 8)));
    const got: Record<string, string> = ids.length ? await blobLinks(sb, cid, ids).catch(() => ({})) : {};
    // "" for an id with no link (not a picture, or not for this person): the page then uses /_blob and doesn't ask again for a while
    out["#links"] = Object.fromEntries(ids.map((id) => [id, got[id] ?? ""]));
  }
  return NextResponse.json(many ? out : out[list[0]], { headers: NO_STORE });
}
