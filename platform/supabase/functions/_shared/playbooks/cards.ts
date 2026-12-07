// The shared card queue rules for every playbook (spec-playbooks-next "Cards that don't wear people out").
// - A card exists only when a person must decide; information goes to the daily summary.
// - Grouped per subject (one "Draw check: 225 N Willow Draw 23 — 3 to look at"), capped per run, snoozable,
//   deduped by key across runs (an answered or ignored key never comes back unless its evidence changes).
export interface Button { label: string; effect: string }
export interface QCard {
  kind: string; group: string; rank: number;                 // rank: higher = more important (dollars at risk, deadline)
  title: string; facts: string[]; assumptions: string[]; opinion: string | null;
  question: string; buttons: Button[]; sources: string[];
  dedupeKey: string; evidenceSig: string;
}
export interface PastCard { dedupeKey: string; evidenceSig: string; status: "open" | "answered" | "ignored" | "snoozed"; snoozedUntil?: string | null }
export interface Queue { show: QGroup[]; hidden: number; summaryLines: string[]; suppressed: number }
export interface QGroup { group: string; title: string; rank: number; cards: QCard[] }

export function validCard(c: QCard): string | null {
  if (!c.buttons.length) return "a card needs at least one decision button (information goes in the summary)";
  if (c.buttons.every((b) => /^(noted|ok|got it)$/i.test(b.label))) return "\"Noted\"-only cards are not allowed";
  if (!c.sources.length) return "every card needs a source";
  if (!c.dedupeKey.trim()) return "every card needs a dedupe key";
  return null;
}

export function buildQueue(cards: QCard[], past: PastCard[], opts: { today: string; cap?: number; info?: string[] }): Queue {
  const cap = opts.cap ?? 5;
  const prev = new Map(past.map((p) => [p.dedupeKey, p]));
  const summaryLines = [...(opts.info ?? [])];
  let suppressed = 0;
  const live: QCard[] = [];
  // same key twice in one run: keep the higher-ranked one
  const best = new Map<string, QCard>();
  for (const c of cards) { const b = best.get(c.dedupeKey); if (b) suppressed++; if (!b || c.rank > b.rank) best.set(c.dedupeKey, c); }
  for (const c of cards) {
    if (best.get(c.dedupeKey) !== c) continue;
    const bad = validCard(c);
    if (bad) { summaryLines.push(c.title); continue; }
    const p = prev.get(c.dedupeKey);
    if (p) {
      const changed = p.evidenceSig !== c.evidenceSig;
      if (p.status === "open" && !changed) { suppressed++; continue; }               // already waiting
      if ((p.status === "answered" || p.status === "ignored") && !changed) { suppressed++; continue; }
      if (p.status === "snoozed" && (!p.snoozedUntil || p.snoozedUntil > opts.today) && !changed) { suppressed++; continue; } // no end date = until the evidence changes
    }
    live.push(c);
  }
  const groups = new Map<string, QGroup>();
  for (const c of live) {
    const g = groups.get(c.group) ?? { group: c.group, title: "", rank: 0, cards: [] };
    g.cards.push(c); g.rank = Math.max(g.rank, c.rank);
    groups.set(c.group, g);
  }
  for (const g of groups.values()) {
    g.cards.sort((a, b) => b.rank - a.rank);
    g.title = g.cards.length === 1 ? g.cards[0].title : `${g.group} — ${g.cards.length} to look at`;
  }
  const ordered = [...groups.values()].sort((a, b) => b.rank - a.rank || a.group.localeCompare(b.group));
  return { show: ordered.slice(0, cap), hidden: Math.max(0, ordered.length - cap), summaryLines, suppressed };
}
