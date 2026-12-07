// Plans & documents from email (spec-playbooks-next.md §2). Pure logic: given what the AI read from a title block and
// the project's current documents, decide: new set, new revision (old one superseded), re-send (nothing), or ask.
// Writes are add-only and version-checked by the caller (same rules as scripts/hub-add-files.mjs).
import { daysBetween, isIsoDate } from "./text.ts";

export interface TitleBlock {
  fileSha256: string; fileName: string; sizeBytes: number; receivedAt: string; from: string;
  project: string | null;          // as printed
  address: string | null;
  architectJob: string | null;     // architect's job number
  discipline: string | null;       // Architectural, Structural, Mechanical, Electrical, Plumbing, Civil, Landscape, Interiors, Specs
  setName: string | null;          // "Permit Set", "Construction Documents", "Revision 3 response"
  rev: string | null;              // "C", "3", "REV1", "250603"
  date: string | null;             // YYYY-MM-DD
  sheets: string[];                // A1.0, A2.1 …
  kind: "full_set" | "partial" | "revision_letter" | "review_comments" | "spec_book" | "other";
  responseDue?: string | null;     // town review comments
}
export interface ProjectRef { id: string; name: string; aliases: string[]; addresses: string[]; architectJobs: string[] }
export interface DocRecord { id: string; projectId: string; title: string; discipline: string; rev: string; date: string; status: "current" | "superseded"; fileSha256?: string | null }

export type PlanDecision =
  | { action: "resend"; docId: string }
  | { action: "which_project"; candidates: string[]; why: string }
  | { action: "add"; projectId: string; title: string; discipline: string; rev: string; date: string; supersedes: string[]; why: string }
  | { action: "older_revision"; projectId: string; current: string; why: string }
  | { action: "ask_revision"; projectId: string; current: string; why: string }
  | { action: "link_only"; projectId: string | null; why: string };

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Whole-word phrase containment on normalized text ("Oak" never matches "Oakwood"). */
const hasWords = (hay: string, needle: string) => { const k = norm(needle); return k.length >= 3 && ` ${norm(hay)} `.includes(` ${k} `); };

// Exact words only (review 2026-12-07: "Specs" was read as Structural, "Lighting" as Landscape).
const DISC_WORDS: [string, string[]][] = [
  ["Specs", ["spec", "specs", "specification", "specifications", "project manual", "spec book"]],
  ["Architectural", ["a", "arch", "architectural", "architecture", "architect"]],
  ["Structural", ["s", "struct", "structural"]],
  ["Mechanical", ["m", "mech", "mechanical", "hvac"]],
  ["Electrical", ["e", "elec", "electrical", "lighting"]],
  ["Plumbing", ["p", "plumb", "plumbing"]],
  ["Civil", ["c", "civil", "site civil"]],
  ["Survey", ["survey", "v"]],
  ["Landscape", ["l", "land", "landscape", "landscaping"]],
  ["Interiors", ["i", "int", "interior", "interiors", "id"]],
  ["Fire protection", ["fp", "fire", "fire protection", "fire sprinkler", "sprinkler"]],
];
const SHEET_PREFIX: Record<string, string> = { A: "Architectural", S: "Structural", M: "Mechanical", E: "Electrical", P: "Plumbing", C: "Civil", L: "Landscape", I: "Interiors", V: "Survey", FP: "Fire protection" };

/** Discipline from the label or the sheet numbers. Unknown → "General" (a General set never supersedes anything). */
export function disciplineOf(tb: Pick<TitleBlock, "discipline" | "sheets"> & { kind?: TitleBlock["kind"] }): string {
  if (tb.kind === "spec_book") return "Specs";
  const label = norm(tb.discipline);
  if (label) for (const [d, words] of DISC_WORDS) if (words.includes(label)) return d;
  const prefixes = new Set(tb.sheets.map((s) => /^([A-Z]{1,2})-?\d/.exec(s.trim().toUpperCase())?.[1]).filter((x): x is string => !!x && !!SHEET_PREFIX[x]));
  if (prefixes.size === 1) return SHEET_PREFIX[[...prefixes][0]];
  return "General";
}

/** Compare two revision labels. Letters (A<B), numbers (2<10), "2A" vs "2", REV./R/Rev # prefixes. null = can't tell. */
export function compareRev(a: string, b: string): number | null {
  const clean = (v: string) => { const u = v.trim().toUpperCase(); const x = u.replace(/^(REVISION|REV|R)[\s.#:-]*/, ""); return x || u; };
  const x = clean(a), y = clean(b);
  if (x === y) return 0;
  const parse = (v: string) => /^(\d+)([A-Z]?)$/.exec(v) ?? /^([A-Z])$/.exec(v);
  const px = parse(x), py = parse(y);
  if (!px || !py) return null;
  const numX = /^\d/.test(x), numY = /^\d/.test(y);
  if (numX !== numY) return null;                       // "C" vs "3", "0" vs "A": different schemes → ask
  if (!numX) return x.charCodeAt(0) - y.charCodeAt(0);
  const d = Number(px[1]) - Number(py[1]);
  return d !== 0 ? d : (px[2] || "").localeCompare(py[2] || "");
}

export function matchProject(tb: TitleBlock, projects: ProjectRef[]): { project: ProjectRef | null; candidates: ProjectRef[]; how: string } {
  // strongest first: architect job # → full address (house number required) → whole-word name/alias
  const byJob = projects.filter((p) => tb.architectJob && p.architectJobs.some((j) => norm(j) === norm(tb.architectJob)));
  if (byJob.length === 1) return { project: byJob[0], candidates: byJob, how: "architect job number" };
  const addr = norm(tb.address);
  const byAddr = addr && /^\d/.test(addr) ? projects.filter((p) => p.addresses.some((a) => /^\d/.test(norm(a)) && (norm(a) === addr || hasWords(addr, a) || hasWords(a, addr)))) : [];
  if (byAddr.length === 1) return { project: byAddr[0], candidates: byAddr, how: "address" };
  const name = norm(tb.project);
  const byName = name ? projects.filter((p) => [p.name, ...p.aliases].some((n) => norm(n) === name || hasWords(name, n))) : [];
  if (byName.length === 1 && byAddr.length === 0) return { project: byName[0], candidates: byName, how: "project name" };
  const cands = [...new Set([...byJob, ...byAddr, ...byName])];
  return { project: null, candidates: cands, how: cands.length ? "more than one project matches" : "no project matches" };
}

export function decidePlan(tb: TitleBlock, projects: ProjectRef[], docs: DocRecord[], opts: { maxStoreBytes: number }): PlanDecision {
  const same = docs.find((d) => d.fileSha256 && d.fileSha256 === tb.fileSha256);
  if (same) return { action: "resend", docId: same.id };
  const m = matchProject(tb, projects);
  if (!m.project) return { action: "which_project", candidates: m.candidates.map((p) => p.id), why: `${tb.fileName}: ${m.how}.` };
  const p = m.project;
  if (tb.sizeBytes > opts.maxStoreBytes) return { action: "link_only", projectId: p.id, why: `${tb.fileName} is ${(tb.sizeBytes / 1048576).toFixed(0)} MB — over the upload limit; keep the email link.` };
  const discipline = disciplineOf(tb);
  const rev = tb.rev?.trim() ?? "";
  const date = tb.date && isIsoDate(tb.date) ? tb.date : null;
  const full = tb.kind === "full_set" || tb.kind === "spec_book";
  const currents = docs.filter((d) => d.projectId === p.id && d.status === "current" && d.discipline === discipline);
  const supersedes: string[] = [];
  for (const c of currents) {
    const cmp = rev && c.rev ? compareRev(rev, c.rev) : null;
    const byDate = date && c.date && isIsoDate(c.date) ? daysBetween(c.date, date) : null;
    if (cmp === 0) return { action: "ask_revision", projectId: p.id, current: c.id, why: `${tb.fileName} says rev ${rev}, the same as the current ${c.title}, but it's a different file. Replace it or keep both?` };
    if (cmp == null && rev && c.rev) return { action: "ask_revision", projectId: p.id, current: c.id, why: `Can't tell whether rev ${rev} is newer than the current rev ${c.rev} (${c.title}). Which is current?` };
    const newer = cmp != null ? cmp > 0 : byDate != null && Number.isFinite(byDate) && byDate !== 0 ? byDate > 0 : null;
    if (newer === null) { if (full && discipline !== "General") return { action: "ask_revision", projectId: p.id, current: c.id, why: `${tb.fileName} has no usable revision or date to compare with the current ${c.title}. Is it newer?` }; continue; }
    if (newer === false) return { action: "older_revision", projectId: p.id, current: c.id, why: `${tb.fileName} (rev ${rev || "?"}, ${date ?? "no date"}) is older than the current ${c.title} (rev ${c.rev || "?"}). It stays superseded.` };
    if (full && discipline !== "General") supersedes.push(c.id);
  }
  const title = [discipline, tb.setName, rev ? `Rev ${rev}` : null].filter(Boolean).join(" — ");
  return { action: "add", projectId: p.id, title, discipline, rev, date: date ?? "", supersedes,
    why: `Matched by ${m.how}.${supersedes.length ? ` Replaces ${supersedes.length} older set${supersedes.length > 1 ? "s" : ""} (marked superseded).` : ""}${!full ? " Partial set: older sheets stay current." : ""}` };
}
