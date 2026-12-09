import type { SupabaseClient } from "@supabase/supabase-js";
import { INLINE_TYPE } from "@/lib/file-types";

// Storage links for a whole screen of Hub pictures in one go (speed step 1, owner OK 2026-12-09), instead of one
// /_blob/<id>?s=t request per picture. Same rules as /_blob (src/app/_blob/[id]): the database decides which files this
// person may open (public.hub_file_links, 0038: hub_files' own read rule, so money files only for money people) and which
// object to send (the trusted preview, else the photo), then storage signs them all in one call, checking its own read
// rule again. Links last 1 hour, like /_blob's. Only pictures, PDFs and videos (files that open in the page); anything
// else, and anything not answered here, keeps going through /_blob. Staff only: guests and portals get {} and keep /_blob.
// Until 0038 is run the function is missing and this answers {} (the page then works as before).
export const BLOB_ID = /^\/_blob\/([0-9a-f]{32})$/;
export const LINK_SECONDS = 3600;

export async function blobLinks(sb: SupabaseClient, company: string, ids: Iterable<string>, thumb = true): Promise<Record<string, string>> {
  const list = [...new Set(ids)].filter((x) => /^[0-9a-f]{32}$/.test(x)).slice(0, 1000);
  if (!list.length) return {};
  const { data, error } = await sb.rpc("hub_file_links", { p_company: company, p_ids: list, p_thumb: thumb });
  if (error || !Array.isArray(data)) return {};
  const rows = (data as { id: string; type: string; object: string }[]).filter((r) => INLINE_TYPE.test(String(r.type)) && /^[0-9a-f]{32}$/.test(String(r.object)));
  if (!rows.length) return {};
  const { data: signed, error: e2 } = await sb.storage.from("hub-files").createSignedUrls(rows.map((r) => `${company}/${r.object}`), LINK_SECONDS);
  if (e2 || !signed) return {};
  const byPath = new Map(signed.filter((s) => s.path && s.signedUrl && !s.error).map((s) => [s.path as string, s.signedUrl as string]));
  const out: Record<string, string> = {};
  for (const r of rows) { const u = byPath.get(`${company}/${r.object}`); if (u) out[r.id] = u; }
  return out;
}

// Every /_blob/<id> named anywhere in these records (photo albums, punch photos, attachments…), at most `max`.
export function blobIdsIn(values: Iterable<unknown>, max = 1000): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown, depth: number): void => {
    if (out.size >= max || depth > 8 || v === null) return;
    if (typeof v === "string") { const m = BLOB_ID.exec(v); if (m) out.add(m[1]); return; }
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    if (typeof v === "object") for (const x of Object.values(v as Record<string, unknown>)) walk(x, depth + 1);
  };
  for (const v of values) walk(v, 0);
  return out;
}
