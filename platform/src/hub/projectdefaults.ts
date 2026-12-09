// What the Hub's own "Add a Project" (openAddProject in the generated page) writes for a new project: its budget
// categories and its list of project types. Read from the page itself, so a project made on /hub/estimate ("New
// project", owner 2026-12-09) gets exactly the same record as one made in the Hub. Server side only.
import { HUB_PAGE } from "@/hub/page";

function grab(re: RegExp): unknown {
  const m = HUB_PAGE.match(re);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}
const cats = grab(/const DEFAULT_CATEGORIES = (\[[\s\S]*?\])\.map\(\(\[id,name\]\) => \(\{id, name, budget:0\}\)\);/);
const types = grab(/const PROJECT_TYPES = (\[[^\]]*\]);/);

/** The Hub's default budget categories ({id, name, budget:0}), or null if the page changed shape. */
export const HUB_DEFAULT_CATEGORIES: { id: string; name: string; budget: number }[] | null =
  Array.isArray(cats) && cats.every((c) => Array.isArray(c) && typeof c[0] === "string" && typeof c[1] === "string")
    ? (cats as [string, string][]).map(([id, name]) => ({ id, name, budget: 0 })) : null;
/** The Hub's project types (stored in English; shown with the hub.m.pt.<index> words). */
export const HUB_PROJECT_TYPES: string[] = Array.isArray(types) && types.every((x) => typeof x === "string") ? (types as string[]) : [];
