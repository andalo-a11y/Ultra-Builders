// Site photos from a files connector (spec-playbooks-next §4 step 6; research 02 §3.14).
// Folder pattern (learned once per company): <Job>/[<Building>/]<Month YYYY>/<MM - DD - YY>/
// For new or changed days: up to 6 thumbnails spread evenly. Days older than 60 days get no new thumbnails.
// Never creates share links. Videos are not thumbnailed (location data in video files is not stripped).
import type { FileMeta } from "./types.ts";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const IMAGE = /\.(jpe?g|png|heic|heif|webp)$/i;

export interface PhotoDay { job: string; building: string | null; date: string; folder: string; photos: FileMeta[]; signature: string }

/** Parse "<root>/<Job>/[<Building>/]<Month YYYY>/<MM - DD - YY>/<file>". Returns null for anything else. */
export function parsePhotoPath(path: string, root: string): { job: string; building: string | null; date: string; folder: string } | null {
  const r = root.replace(/\/+$/, "");
  // compare case-insensitively, but cut using the ORIGINAL root length (lower-casing can change length: "İ")
  if (path.length <= r.length || path.slice(0, r.length).toLowerCase() !== r.toLowerCase() || path[r.length] !== "/") return null;
  const parts = path.slice(r.length + 1).split("/");
  if (parts.some((p) => !p.trim() || /^\.+$/.test(p.trim()))) return null;
  if (parts.length !== 4 && parts.length !== 5) return null;
  const hasBuilding = parts.length === 5;
  const [job, building, monthDir, dayDir] = hasBuilding ? [parts[0], parts[1], parts[2], parts[3]] : [parts[0], null, parts[1], parts[2]];
  const mm = /^([A-Za-z]+)\s+(\d{4})$/.exec(monthDir.trim());
  const dd = /^(\d{1,2})\s*-\s*(\d{1,2})\s*-\s*(\d{2}|\d{4})$/.exec(dayDir.trim());
  if (!mm || !dd || !job) return null;
  const mIdx = MONTHS.indexOf(mm[1].toLowerCase());
  let m = Number(dd[1]), d = Number(dd[2]);
  const y = dd[3].length === 2 ? 2000 + Number(dd[3]) : Number(dd[3]);
  if (mIdx < 0) return null;
  // The day folder must agree with its month folder. A swapped "DD - MM" folder is accepted when the swap agrees;
  // anything else is not guessed (returns null → the planner reports it).
  if (y !== Number(mm[2])) return null;
  if (m !== mIdx + 1) { if (d === mIdx + 1) [m, d] = [d, m]; else return null; }
  if (d < 1 || d > 31) return null;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const check = new Date(iso + "T00:00:00Z");
  if (Number.isNaN(check.getTime()) || check.getUTCDate() !== d) return null;
  return { job: job.trim(), building: building?.trim() || null, date: iso, folder: path.slice(0, path.lastIndexOf("/")) };
}

/** k items spread evenly across n (first and last included). */
export function spread<T>(items: T[], k = 6): T[] {
  if (items.length <= k) return items.slice();
  if (k <= 1) return items.slice(0, Math.max(0, k));
  const out: T[] = [];
  for (let i = 0; i < k; i++) out.push(items[Math.round((i * (items.length - 1)) / (k - 1))]);
  return out;
}

export function photoDays(files: FileMeta[], root: string): PhotoDay[] {
  const byFolder = new Map<string, PhotoDay>();
  for (const f of files) {
    if (f.kind !== "file" || !IMAGE.test(f.name)) continue;
    const p = parsePhotoPath(f.path, root);
    if (!p) continue;
    const key = p.folder.toLowerCase();
    const day = byFolder.get(key) ?? { ...p, photos: [], signature: "" };
    day.photos.push(f);
    byFolder.set(key, day);
  }
  for (const d of byFolder.values()) {
    d.photos.sort((a, b) => (a.takenAt ?? a.name).localeCompare(b.takenAt ?? b.name) || a.name.localeCompare(b.name));
    d.signature = d.photos.map((p) => `${p.id}@${p.rev ?? p.contentHash ?? ""}`).join("|");
  }
  return [...byFolder.values()].sort((a, b) => a.date.localeCompare(b.date) || a.folder.localeCompare(b.folder));
}

export interface PhotoPlan { thumbnails: { job: string; building: string | null; date: string; folder: string; pick: FileMeta[]; signature: string }[]; newJobs: string[]; skippedOld: number }

export function planPhotos(days: PhotoDay[], ctx: {
  today: string; knownSignatures: Map<string, string>;    // folder(lower) → signature already thumbnailed
  jobAliases: Map<string, string>;                        // normalized folder job name → project id
  maxAgeDays?: number; perDay?: number; newJobWithinDays?: number;
}): PhotoPlan {
  const maxAge = ctx.maxAgeDays ?? 60, per = ctx.perDay ?? 6, recent = ctx.newJobWithinDays ?? 21;
  const age = (d: string) => Math.round((Date.parse(ctx.today) - Date.parse(d)) / 86400000);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const out: PhotoPlan = { thumbnails: [], newJobs: [], skippedOld: 0 };
  const unknown = new Set<string>();
  for (const d of days) {
    const known = ctx.jobAliases.has(norm(d.job));
    if (!known) { if (age(d.date) <= recent && age(d.date) >= 0) unknown.add(d.job); continue; }
    if (ctx.knownSignatures.get(d.folder.toLowerCase()) === d.signature) continue;
    if (age(d.date) > maxAge) { out.skippedOld++; continue; }
    out.thumbnails.push({ job: d.job, building: d.building, date: d.date, folder: d.folder, pick: spread(d.photos, per), signature: d.signature });
  }
  out.newJobs = [...unknown].sort();
  return out;
}
