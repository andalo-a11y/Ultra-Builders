// Plans & documents from email (spec-playbooks-next.md §2). Pure logic: given what the AI read from a title block and
// the project's current documents, decide: new set, new revision (old one superseded), re-send (nothing), or ask.
// Writes are add-only and version-checked by the caller (same rules as scripts/hub-add-files.mjs).
import { daysBetween } from "./text.ts";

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
  | { action: "link_only"; projectId: string | null; why: string };

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const DISCIPLINES: [RegExp, string][] = [
  [/^a(rch)?|architect/i, "Architectural"], [/^s(truct)?|structural/i, "Structural"], [/^m(ech)?|mechanical/i, "Mechanical"],
  [/^e(lec)?|electrical/i, "Electrical"], [/^p(lumb)?|plumbing/i, "Plumbing"], [/^c(ivil)?|civil/i, "Civil"],
  [/^l(and)?|landscape/i, "Landscape"], [/^i(nt)?|interior/i, "Interiors"], [/spec/i, "Specs"],
];
export function disciplineOf(tb: Pick<TitleBlock, "discipline" | "sheets">): string {
  if (tb.discipline) for (const [re, d] of DISCIPLINES) if (re.test(tb.discipline.trim())) return d;
  const first = tb.sheets.find((s) => /^[A-Z]{1,2}\d/.test(s));
  if (first) for (const [re, d] of DISCIPLINES) if (re.test(first[0])) return d;
  return "General";
}

/** Compare two revision labels. Letters (A<B), numbers (2<10), date-like (250317<250603), "REV1"<"REV2". null = can't tell. */
export function compareRev(a: string, b: string): number | null {
  const x = a.trim().toUpperCase().replace(/^REV(ISION)?\s*/, ""), y = b.trim().toUpperCase().replace(/^REV(ISION)?\s*/, "");
  if (x === y) return 0;
  if (/^\d+$/.test(x) && /^\d+$/.test(y)) return Number(x) - Number(y);
  if (/^[A-Z]$/.test(x) && /^[A-Z]$/.test(y)) return x.charCodeAt(0) - y.charCodeAt(0);
  return null;
}

export function matchProject(tb: TitleBlock, projects: ProjectRef[]): { project: ProjectRef | null; candidates: ProjectRef[]; how: string } {
  // strongest first: architect job # → address → name/alias
  const byJob = projects.filter((p) => tb.architectJob && p.architectJobs.some((j) => norm(j) === norm(tb.architectJob)));
  if (byJob.length === 1) return { project: byJob[0], candidates: byJob, how: "architect job number" };
  const addr = norm(tb.address);
  const byAddr = addr ? projects.filter((p) => p.addresses.some((a) => norm(a) && (addr.includes(norm(a)) || norm(a).includes(addr)))) : [];
  if (byAddr.length === 1) return { project: byAddr[0], candidates: byAddr, how: "address" };
  const name = norm(tb.project);
  const byName = name ? projects.filter((p) => [p.name, ...p.aliases].some((n) => norm(n) && (name.includes(norm(n)) || norm(n) === name))) : [];
  if (byName.length === 1) return { project: byName[0], candidates: byName, how: "project name" };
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
  const currents = docs.filter((d) => d.projectId === p.id && d.status === "current" && d.discipline === discipline);
  const supersedes: string[] = [];
  for (const c of currents) {
    const cmp = rev && c.rev ? compareRev(rev, c.rev) : null;
    const byDate = tb.date && c.date ? daysBetween(c.date, tb.date) : null;
    const newer = cmp != null ? cmp > 0 : byDate != null ? byDate > 0 : null;
    if (newer === false && (cmp ?? byDate) !== 0) return { action: "older_revision", projectId: p.id, current: c.id, why: `${tb.fileName} (rev ${rev || "?"}, ${tb.date ?? "no date"}) is older than the current ${c.title} (rev ${c.rev || "?"}).` };
    if (newer === true && (tb.kind === "full_set" || tb.kind === "spec_book")) supersedes.push(c.id);
  }
  const title = [discipline, tb.setName, rev ? `Rev ${rev}` : null].filter(Boolean).join(" — ");
  return { action: "add", projectId: p.id, title, discipline, rev, date: tb.date ?? "", supersedes,
    why: `Matched by ${m.how}.${supersedes.length ? ` Replaces ${supersedes.length} older set${supersedes.length > 1 ? "s" : ""} (marked superseded).` : ""}${tb.kind === "partial" || tb.kind === "revision_letter" ? " Partial set: older sheets stay current." : ""}` };
}
