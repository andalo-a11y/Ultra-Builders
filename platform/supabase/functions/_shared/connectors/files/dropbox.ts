// Dropbox /2/files/list_folder(+/continue) entries → FileMeta. Read-only: this module never creates share links,
// moves or deletes (spec-connectors §2 row 3; Ultra rule "no Dropbox shared links").
import type { FileMeta } from "./types.ts";

type Obj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.length < 4096 ? v : null);

export function normalizeDropbox(e: Obj): FileMeta | null {
  const tag = str(e[".tag"]);
  const path = str(e.path_display) ?? str(e.path_lower);
  const name = str(e.name);
  if (!tag || !path || !name || !["file", "folder", "deleted"].includes(tag)) return null;
  if (hasTraversal(path)) return null;
  const media = (e.media_info as Obj | undefined)?.metadata as Obj | undefined;
  return {
    id: str(e.id) ?? `path:${path.toLowerCase()}`, name, path, kind: tag as FileMeta["kind"],
    sizeBytes: typeof e.size === "number" && Number.isFinite(e.size) && e.size >= 0 ? e.size : null,
    modifiedAt: str(e.server_modified), contentHash: str(e.content_hash), rev: str(e.rev),
    takenAt: str(media?.time_taken) ?? null,
  };
}

/** Paths come from the provider, but a crafted folder name must never let us address something outside the link. */
export function hasTraversal(path: string): boolean {
  return path.split("/").some((p) => p === ".." || p === ".") || /[\u0000-\u001f]/.test(path);
}

/** Merge a list_folder page into the known set. `reset` (cursor expired) means start over from a full list. */
export function applyPage(known: Map<string, FileMeta>, page: { entries: FileMeta[]; reset?: boolean }): Map<string, FileMeta> {
  const next = page.reset ? new Map<string, FileMeta>() : new Map(known);
  for (const e of page.entries) {
    if (e.kind === "deleted") {
      const lower = e.path.toLowerCase();
      for (const [k, v] of next) if (v.path.toLowerCase() === lower || v.path.toLowerCase().startsWith(lower + "/")) next.delete(k);
    } else next.set(e.id, e);
  }
  return next;
}
