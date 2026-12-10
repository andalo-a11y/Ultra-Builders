// The street address part of a project address (owner OK 2026-12-10, plan docs/plans/project-notes-cleanup.md).
// Until every project's `address` is the street address only, some still hold a long paragraph (owner, contract
// terms, permits). Website pages that show an address (Projects list, project header, Portals, the time clock job
// list) show only this part: everything before the first " · ", " — ", "; ", " (" or new line, at most 90 characters.
// Same rule as ubShortAddr in src/hub/factline.ts (scripts/facts.test.mjs keeps the two equal).
export function shortAddress(a: string | null | undefined): string {
  const x = String(a ?? "").split(/ · | — | - (?=owner\b)|; | \(|\n/i)[0].replace(/\s+/g, " ").trim();
  return x.length > 90 ? x.slice(0, 89).trim() + "…" : x;
}
