import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPage, hasTraversal, normalizeDropbox } from "./dropbox.ts";
import { parsePhotoPath, photoDays, planPhotos, spread } from "./photos.ts";
import type { FileMeta } from "./types.ts";

const ROOT = "/Jobsite Photos";
const f = (path: string, o: Partial<FileMeta> = {}): FileMeta => ({ id: "id:" + path, name: path.split("/").pop()!, path, kind: "file", sizeBytes: 1000, modifiedAt: "2026-12-01T00:00:00Z", contentHash: null, rev: "r1", ...o });

test("Dropbox entries normalize; junk and traversal paths are dropped", () => {
  const m = normalizeDropbox({ ".tag": "file", id: "id:a", name: "IMG_1.jpg", path_display: "/Jobsite Photos/225 N Willow/December 2026/12 - 01 - 26/IMG_1.jpg", size: 2048, rev: "015", media_info: { metadata: { time_taken: "2026-12-01T15:00:00Z" } } });
  assert.equal(m?.takenAt, "2026-12-01T15:00:00Z");
  assert.equal(normalizeDropbox({ ".tag": "file", name: "x", path_display: "/a/../b/x" }), null);
  assert.equal(normalizeDropbox({ ".tag": "weird", name: "x", path_display: "/x" }), null);
  assert.equal(normalizeDropbox({ ".tag": "file", name: "x", path_display: "/x", size: -5 })?.sizeBytes, null);
  assert.ok(hasTraversal("/a/./b"));
});

test("cursor pages: deleted folders remove their children; reset starts over", () => {
  let known = applyPage(new Map(), { entries: [f("/R/A/x.jpg"), f("/R/B/y.jpg")] });
  known = applyPage(known, { entries: [{ ...f("/R/A"), kind: "deleted" }] });
  assert.deepEqual([...known.values()].map((v) => v.path), ["/R/B/y.jpg"]);
  known = applyPage(known, { entries: [f("/R/C/z.jpg")], reset: true });
  assert.deepEqual([...known.values()].map((v) => v.path), ["/R/C/z.jpg"]);
});

test("photo folder pattern with and without a building folder; bad dates rejected", () => {
  assert.deepEqual(parsePhotoPath(`${ROOT}/225 N Willow/December 2026/12 - 01 - 26/a.jpg`, ROOT),
    { job: "225 N Willow", building: null, date: "2026-12-01", folder: `${ROOT}/225 N Willow/December 2026/12 - 01 - 26` });
  assert.equal(parsePhotoPath(`${ROOT}/Elk Meadows/Bldg 2/November 2026/11-30-2026/a.jpg`, ROOT)?.building, "Bldg 2");
  assert.equal(parsePhotoPath(`${ROOT}/Job/February 2026/02 - 30 - 26/a.jpg`, ROOT), null);
  assert.equal(parsePhotoPath(`${ROOT}/Job/Random/a.jpg`, ROOT), null);
  assert.equal(parsePhotoPath(`/Other/Job/December 2026/12 - 01 - 26/a.jpg`, ROOT), null);
});

test("spread picks first, last and evenly between", () => {
  assert.deepEqual(spread([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 6), [1, 3, 5, 7, 9, 11]);
  assert.deepEqual(spread([1, 2], 6), [1, 2]);
});

test("plan: new/changed days get ≤6 thumbnails; unchanged, old and videos skipped; unknown recent job → New job?", () => {
  const day = (job: string, d: string, n: number, ext = "jpg") => Array.from({ length: n }, (_, i) => f(`${ROOT}/${job}/December 2026/${d}/IMG_${String(i).padStart(2, "0")}.${ext}`));
  const files = [...day("225 N Willow", "12 - 01 - 26", 20), ...day("225 N Willow", "12 - 01 - 26", 3, "mov"), ...day("306 N Willow", "12 - 02 - 26", 4),
    ...Array.from({ length: 2 }, (_, i) => f(`${ROOT}/225 N Willow/August 2026/08 - 01 - 26/IMG_${i}.jpg`)), ...day("Lot 9 Elk Run", "12 - 03 - 26", 2)];
  const days = photoDays(files, ROOT);
  const unchanged = days.find((d) => d.job === "306 N Willow")!;
  const plan = planPhotos(days, { today: "2026-12-07", knownSignatures: new Map([[unchanged.folder.toLowerCase(), unchanged.signature]]),
    jobAliases: new Map([["225 n willow", "p225"], ["306 n willow", "p306"]]) });
  assert.equal(plan.thumbnails.length, 1);
  assert.equal(plan.thumbnails[0].pick.length, 6);
  assert.ok(plan.thumbnails[0].pick.every((p) => p.name.endsWith(".jpg")));
  assert.equal(plan.skippedOld, 1);
  assert.deepEqual(plan.newJobs, ["Lot 9 Elk Run"]);
});

import { normalizeDriveFile, normalizeDriveItem } from "./drive.ts";
test("Google Drive and OneDrive items normalize; a '/' in a name can't fake a folder level", () => {
  const g = normalizeDriveFile({ id: "1", name: "IMG_1.jpg", mimeType: "image/jpeg", size: "2048", imageMediaMetadata: { time: "2026:12:01 09:15:00" } }, "/Jobsite Photos/225 N Willow/December 2026/12 - 01 - 26")!;
  assert.equal(g.sizeBytes, 2048); assert.equal(g.takenAt, "2026-12-01T09:15:00");
  assert.equal(normalizeDriveFile({ id: "2", name: "12 - 01 - 26/x.jpg" }, "/R/Job/December 2026")!.path, "/R/Job/December 2026/12 - 01 - 26∕x.jpg");
  const o = normalizeDriveItem({ id: "A", name: "a.jpg", size: 10, file: { hashes: { sha256Hash: "AB" } }, parentReference: { path: "/drive/root:/Jobs/225%20N%20Willow" } })!;
  assert.equal(o.path, "/Jobs/225 N Willow/a.jpg");
  assert.equal(normalizeDriveItem({ id: "B", name: "x", parentReference: { path: "/drive/root:/Jobs/../secret" } }), null);
  assert.equal(normalizeDriveItem({ id: "C", deleted: { state: "deleted" } })!.kind, "deleted");
});
