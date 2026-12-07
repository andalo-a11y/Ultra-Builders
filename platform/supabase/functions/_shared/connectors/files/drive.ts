// Google Drive (drive.file + Picker) and OneDrive/SharePoint (Graph driveItem) → FileMeta. Read-only metadata.
// Paths are rebuilt from parent chains the worker resolves; names with "/" or control characters are cleaned so a
// crafted file name can't fake a folder level (photo day folders are parsed from paths).
import type { FileMeta } from "./types.ts";
import { hasTraversal } from "./dropbox.ts";

type Obj = Record<string, unknown>;
const s = (v: unknown, max = 1000) => (typeof v === "string" && v.length <= max ? v : null);
export const safeName = (n: string) => n.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[\/\\]/g, "∕").trim().slice(0, 255);

export function normalizeDriveFile(f: Obj, parentPath: string): FileMeta | null {
  const id = s(f?.id, 200), name = s(f?.name, 1000);
  if (!id || !name || hasTraversal(parentPath)) return null;
  const folder = f.mimeType === "application/vnd.google-apps.folder";
  const size = typeof f.size === "string" && /^\d{1,15}$/.test(f.size) ? Number(f.size) : null; // Drive sends size as a string
  const img = f.imageMediaMetadata as Obj | undefined;
  const taken = s(img?.time, 40); // "2026:12:01 09:15:00" (EXIF style)
  return {
    id: `gdrive:${id}`, name: safeName(name), path: `${parentPath.replace(/\/+$/, "")}/${safeName(name)}`,
    kind: f.trashed === true ? "deleted" : folder ? "folder" : "file", sizeBytes: size,
    modifiedAt: s(f.modifiedTime, 40), contentHash: s(f.sha256Checksum, 128) ?? s(f.md5Checksum, 64), rev: s(f.version, 40),
    takenAt: taken && /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(taken) ? taken.replace(/^(\d{4}):(\d{2}):(\d{2}) /, "$1-$2-$3T") : null,
  };
}

/** Graph driveItem (also from /delta). parentReference.path is "/drive/root:/Jobs/225 N Willow". */
export function normalizeDriveItem(it: Obj): FileMeta | null {
  const id = s(it?.id, 200);
  const pr = it?.parentReference as Obj | undefined;
  if (!id) return null;
  if (it.deleted) return { id: `msgraph:${id}`, name: s(it.name) ?? "", path: "", kind: "deleted", sizeBytes: null, modifiedAt: null, contentHash: null, rev: null };
  const name = s(it.name, 1000);
  const rawParent = s(pr?.path, 4000);
  if (!name || rawParent == null) return null;
  const parent = decodeURIComponent(rawParent.replace(/^\/drives?\/[^/]*\/?root:?|^\/drive\/root:/, "")) || "";
  if (hasTraversal(parent)) return null;
  const photo = it.photo as Obj | undefined;
  const hashes = (it.file as Obj | undefined)?.hashes as Obj | undefined;
  return {
    id: `msgraph:${id}`, name: safeName(name), path: `${parent}/${safeName(name)}`.replace(/^\/?/, "/"),
    kind: it.folder ? "folder" : "file", sizeBytes: typeof it.size === "number" && it.size >= 0 ? it.size : null,
    modifiedAt: s(it.lastModifiedDateTime, 40), contentHash: s(hashes?.sha256Hash, 128) ?? s(hashes?.quickXorHash, 64), rev: s(it.eTag, 200),
    takenAt: s(photo?.takenDateTime, 40),
  };
}
