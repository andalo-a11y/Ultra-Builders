// Which project is this email about? (spec-playbooks-next §4 step 3). Code, strongest first:
// permit # → lot → address alias → owner name → architect job # → sender history. A weak or tied match → "Which project?" card.
// Portals often print "0 NO STREET", so a permit number always beats an address.
export interface ProjectKeys { id: string; name: string; permits: string[]; lots: string[]; addresses: string[]; aliases: string[]; owners: string[]; architectJobs: string[]; senders: string[]; active: boolean }
export interface MailFacts { subject: string; body: string; from: string; permits: string[]; lots: string[]; addresses: string[] }
export interface ProjectMatch { projectId: string | null; strength: "strong" | "medium" | "weak" | "none"; how: string; candidates: string[] }

const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const permitKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const NO_STREET = /^0\s+no\s+street\b/i;

/** Whole-word phrase containment on normalized text (no "Willow" matching "Willowbrook"). */
function has(hay: string, needle: string): boolean {
  const k = n(needle);
  return k.length >= 3 && (` ${hay} `).includes(` ${k} `);
}

export function matchProject(m: MailFacts, projects: ProjectKeys[]): ProjectMatch {
  const text = n(`${m.subject} ${m.body}`);
  const pick = (how: string, strength: ProjectMatch["strength"], hits: ProjectKeys[]): ProjectMatch | null => {
    const ids = [...new Set(hits.map((p) => p.id))];
    if (ids.length === 1) return { projectId: ids[0], strength, how, candidates: ids };
    if (ids.length > 1) {
      const active = [...new Set(hits.filter((p) => p.active).map((p) => p.id))];
      if (active.length === 1 && strength === "strong") return { projectId: active[0], strength: "medium", how: `${how} (only active job)`, candidates: ids };
      return { projectId: null, strength: "weak", how: `${how} matches ${ids.length} jobs`, candidates: ids };
    }
    return null;
  };
  const permits = m.permits.map(permitKey).filter((p) => p.length >= 4);
  const r1 = pick("permit number", "strong", projects.filter((p) => p.permits.some((x) => permits.includes(permitKey(x)))));
  if (r1) return r1;
  const lots = m.lots.map(n);
  const r2 = pick("lot", "strong", projects.filter((p) => p.lots.some((x) => lots.includes(n(x)))));
  if (r2) return r2;
  const addrs = m.addresses.filter((a) => !NO_STREET.test(a)).map(n);
  const r3 = pick("address", "strong", projects.filter((p) => [...p.addresses, ...p.aliases].some((x) => addrs.includes(n(x)) || has(text, x))));
  if (r3) return r3;
  const r4 = pick("owner name", "medium", projects.filter((p) => p.owners.some((o) => has(text, o))));
  if (r4) return r4;
  const r5 = pick("architect job number", "medium", projects.filter((p) => p.architectJobs.some((j) => has(text, j))));
  if (r5) return r5;
  const from = m.from.toLowerCase();
  const r6 = pick("sender history", "weak", projects.filter((p) => p.active && p.senders.some((s) => s.toLowerCase() === from)));
  if (r6) return { ...r6, projectId: r6.candidates.length === 1 ? r6.projectId : null };
  return { projectId: null, strength: "none", how: "nothing matched", candidates: [] };
}
