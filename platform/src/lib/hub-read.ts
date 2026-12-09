import type { SupabaseClient } from "@supabase/supabase-js";

// Many Project Hub lists in one database call (hub_read_many, migration 0038): the same rows and money rules as
// hub_read, with access checked once per call instead of per record (speed report 2026-12-09: ~130 hub_read calls per
// Hub load cost 325-408 ms of database time; one hub_read_many call 5-7 ms for the same 1,685 records).
// Until 0038 is run on a database, it falls back to one hub_read per list (as before) and stops trying for 5 minutes.
export type HubRow = { doc_id: string; data: unknown; version?: number | null };
let missingUntil = 0;

export async function hubReadMany(sb: SupabaseClient, cid: string, parents: string[]): Promise<Map<string, HubRow[]>> {
  const list = [...new Set(parents)];
  const out = new Map<string, HubRow[]>(list.map((p) => [p, []]));
  if (!list.length) return out;
  if (Date.now() > missingUntil) {
    const { data, error } = await sb.rpc("hub_read_many", { p_company: cid, p_parents: list });
    if (!error) {
      // one JSON value {parent: [{id, data}]} (a set of rows would be cut at PostgREST's 1,000-row limit)
      for (const [p, rows] of Object.entries((data ?? {}) as Record<string, { id: string; data: unknown; v?: number | null }[]>)) {
        if (out.has(p) && Array.isArray(rows)) out.set(p, rows.map((r) => ({ doc_id: r.id, data: r.data, version: r.v })));
      }
      return out;
    }
    // function not there yet (PostgREST PGRST202 / Postgres 42883): use the old way; anything else is a real error
    if (error.code !== "PGRST202" && error.code !== "42883") throw error;
    missingUntil = Date.now() + 5 * 60_000;
  }
  await Promise.all(list.map(async (p) => {
    const { data, error } = await sb.rpc("hub_read", { p_company: cid, p_parent: p });
    if (error) throw error;
    out.set(p, (data ?? []) as HubRow[]);
  }));
  return out;
}
