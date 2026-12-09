import type { SupabaseClient } from "@supabase/supabase-js";
import { checkUpload } from "./file-sniff.mjs";

// The server-side check of an upload's contents (0034, docs/plans/hub-hardening.md). Uploads go straight from the
// browser to storage, so before an upload counts (the "done" step of /api/hub/upload and /api/guest/upload) the
// website reads its first 4 KB back AS THE SIGNED-IN PERSON (a one-minute storage link made with their session; never
// the service-role key) and compares them with the type and name it was registered with (src/lib/file-sniff.mjs).
//   {ok: true}                       the bytes match
//   {ok: false, reason, status: 400} they don't (reason is a plain sentence for the page)
//   {ok: false, missing: true}       the person can't read it / it isn't there (the caller decides)
//   {ok: false, status: 500}         storage didn't answer: refuse, try again later (never let it through unchecked)
export type HeadCheck = { ok: true } | { ok: false; reason?: string; status?: number; missing?: boolean };
const HEAD = 4096;

export async function checkStoredHead(sb: SupabaseClient, object: string, type: string, name: string): Promise<HeadCheck> {
  const { data, error } = await sb.storage.from("hub-files").createSignedUrl(object, 60);
  if (error || !data) return /not.?found|does not exist|404|400/i.test(`${error?.message} ${(error as { status?: number } | null)?.status ?? ""}`) ? { ok: false, missing: true } : { ok: false, status: 500 };
  // No Range header: local storage answers a range longer than a small file with a wrong length and then hangs
  // (found by the 2026-12-09 rehearsal). Instead read the first 4 KB of the normal reply and abort the rest.
  const head = await readHead(data.signedUrl);
  if (head === "missing") return { ok: false, missing: true };
  if (head === null) return { ok: false, status: 500 };
  const c = checkUpload(head, type, name);
  return c.ok ? { ok: true } : { ok: false, reason: c.reason, status: 400 };
}

// Read at most HEAD bytes of the object, then abort the download; "missing" = not there, null = storage failed.
async function readHead(url: string): Promise<Uint8Array | "missing" | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20_000);
  const parts: Uint8Array[] = [];
  let got = 0;
  try {
    const r = await fetch(url, { cache: "no-store", signal: stop.signal });
    if (r.status === 404 || r.status === 400) return "missing";
    if (!r.ok || !r.body) return null;
    const reader = r.body.getReader();
    try {
      while (got < HEAD) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        parts.push(value); got += value.length;
      }
    } catch (e) {
      if (!got) { console.error("upload check read", (e as Error).message); return null; }
    }
  } catch (e) {
    console.error("upload check fetch", (e as Error).message);
    return null;
  } finally {
    clearTimeout(timer);
    stop.abort(); // the rest of a large file is never downloaded
  }
  const head = new Uint8Array(Math.min(got, HEAD));
  let at = 0;
  for (const p of parts) { if (at >= head.length) break; const n = Math.min(p.length, head.length - at); head.set(p.subarray(0, n), at); at += n; }
  return head;
}
