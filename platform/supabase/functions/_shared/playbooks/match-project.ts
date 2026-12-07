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

const lotKey = (s: string) => n(s).replace(/\b(lot|lots|parcel|unit)\b/g, " ").replace(/\s+/g, " ").trim();
/** "306-308 Main St", "306 & 308 Main" → several addresses: never pick one. */
const ADDRESS_RANGE = /\b\d{1,6}\s*(?:-|–|&|and|\/)\s*\d{1,6}\s+[a-z]/i;

export function matchProject(m: MailFacts, projects: ProjectKeys[]): ProjectMatch {
  const text = n(`${m.subject} ${m.body}`);
  // Ties are always a question — even "only one is active" is a guess between real candidates (review 2026-12-07).
  const pick = (how: string, strength: ProjectMatch["strength"], hits: ProjectKeys[]): ProjectMatch | null => {
    const ids = [...new Set(hits.map((p) => p.id))];
    if (ids.length === 1) return strength === "weak" ? { projectId: null, strength, how, candidates: ids } : { projectId: ids[0], strength, how, candidates: ids };
    if (ids.length > 1) return { projectId: null, strength: "weak", how: `${how} matches ${ids.length} jobs`, candidates: ids };
    return null;
  };
  const permits = m.permits.map(permitKey).filter((p) => p.length >= 4);
  const r1 = pick("permit number", "strong", projects.filter((p) => p.permits.some((x) => permits.includes(permitKey(x)))));
  if (r1) return r1;
  // Lots: "Lot 12" = "12"; a bare lot number (no subdivision) is only medium — lot numbers repeat across subdivisions.
  const lots = m.lots.map(lotKey).filter(Boolean);
  const lotHits = projects.filter((p) => p.lots.some((x) => lots.includes(lotKey(x))));
  const r2 = pick("lot", lotHits.every((p) => p.lots.some((x) => lots.includes(lotKey(x)) && /[a-z]/.test(lotKey(x)))) ? "strong" : "medium", lotHits);
  if (r2) return r2;
  if (ADDRESS_RANGE.test(`${m.subject} ${m.body} ${m.addresses.join(" ")}`)) {
    const hits = projects.filter((p) => p.addresses.some((x) => has(text, x) || m.addresses.some((a) => n(a) === n(x))));
    if (hits.length) return { projectId: null, strength: "weak", how: "the email names several addresses", candidates: [...new Set(hits.map((p) => p.id))] };
  }
  // Addresses need a house number; a one-word alias ("Willow") is only a weak hint.
  const addrs = m.addresses.filter((a) => !NO_STREET.test(a)).map(n);
  const full = (x: string) => /^\d/.test(n(x)) || n(x).split(" ").length >= 2;
  const r3 = pick("address", "strong", projects.filter((p) => [...p.addresses, ...p.aliases].some((x) => full(x) && (addrs.includes(n(x)) || has(text, x)))));
  if (r3) return r3;
  const r4 = pick("owner name", "medium", projects.filter((p) => p.owners.some((o) => n(o).split(" ").length >= 2 && has(text, o))));
  if (r4) return r4;
  const r5 = pick("architect job number", "medium", projects.filter((p) => p.architectJobs.some((j) => has(text, j))));
  if (r5) return r5;
  const from = (/<([^<>]+)>\s*$/.exec(m.from)?.[1] ?? m.from).trim().toLowerCase();
  const r6 = pick("sender history", "weak", projects.filter((p) => p.active && p.senders.some((s) => s.toLowerCase() === from)));
  if (r6) return r6; // weak: candidates only, never a projectId
  const r7 = pick("short name", "weak", projects.filter((p) => p.aliases.some((x) => !full(x) && has(text, x))));
  if (r7) return r7;
  return { projectId: null, strength: "none", how: "nothing matched", candidates: [] };
}
