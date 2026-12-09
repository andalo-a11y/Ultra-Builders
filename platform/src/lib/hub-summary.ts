import type { SupabaseClient } from "@supabase/supabase-js";
import { hubReadMany } from "./hub-read";
import { blobLinks } from "./blob-links";

// Reads the Project Hub copy (through the hub_read database function, which applies the same
// staff / money rules as the Hub page) and boils it down for the home dashboard.

type Doc = { doc_id: string; data: Record<string, unknown> };
// mark: a milestone with an end date is listed twice, on its start day ("start") and its end day ("end"), never on the
// days between (owner 2026-12-09). The screens add "Start: " / "End: " (words cal.msStart / cal.msEnd).
export interface HubEvent { date: string; title: string; type: string; status: string; time: string; projectId: string; projectName: string; mark?: "start" | "end" }
export interface HubProjectCard { id: string; name: string; town: string; cover: string | null; dropbox: string | null; open: number; todo: number; doing: number; done: number }
export interface HubSummary {
  ready: boolean;
  projects: HubProjectCard[];
  today: HubEvent[];
  next14: HubEvent[];
  events: HubEvent[];   // every event except cancelled ones, for the month calendar
  openPunch: number;
  punchProjects: number;
  towns: string[];
}

// Today's date where the company works. (One time zone for now; becomes a company setting later.)
export const TZ = "America/Denver";
export const localDate = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
export const localHour = () => Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(new Date()));
const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const str = (v: unknown) => (typeof v === "string" ? v : "");
// "103 Granite Ridge Drive, Mountain Village, CO 81435 — Lot 93 …" → "Mountain Village"
export function townOf(address: string) {
  const m = address.match(/,\s*([^,—·]+?),\s*[A-Z]{2}\s+\d{5}/);
  return m ? m[1].trim() : "";
}
const DONE_EVENT = new Set(["done", "cancelled", "canceled", "complete", "completed", "failed"]);

export async function hubSummary(sb: SupabaseClient, companyId: string): Promise<HubSummary> {
  const read = async (parent: string): Promise<Doc[]> => {
    const { data, error } = await sb.rpc("hub_read", { p_company: companyId, p_parent: parent });
    if (error) return [];
    return (data ?? []) as Doc[];
  };
  const projects = (await read("projects")).filter((p) => str(p.data.name));
  const today = localDate();
  const end = addDays(today, 14);
  // every project's events, punch and photos in one database call (src/lib/hub-read.ts) instead of three per project
  const lists = projects.flatMap((p) => ["events", "punch", "photos"].map((c) => `projects/${p.doc_id}/${c}`));
  const got = await hubReadMany(sb, companyId, lists).catch(() => new Map<string, unknown[]>());
  const rows = (k: string) => (got.get(k) ?? []) as Doc[];
  const per = projects.map((p) => ({ p, events: rows(`projects/${p.doc_id}/events`), punch: rows(`projects/${p.doc_id}/punch`), photos: rows(`projects/${p.doc_id}/photos`) }));

  const cards: HubProjectCard[] = [];
  const upcoming: HubEvent[] = [];
  const all: HubEvent[] = [];
  const towns = new Set<string>();
  for (const { p, events, punch, photos } of per) {
    const name = str(p.data.name);
    const town = townOf(str(p.data.address));
    if (town) towns.add(town);
    let todo = 0, doing = 0, done = 0;
    for (const x of punch) { const s = str(x.data.status); if (s === "done") done++; else if (s === "doing") doing++; else todo++; }
    // cover: the newest photo album that has a preview stored
    const albums = photos.map((x) => x.data).sort((a, b) => str(b.date).localeCompare(str(a.date)));
    let cover: string | null = null;
    for (const a of albums) {
      const t = (Array.isArray(a.thumbs) ? a.thumbs : []) as Record<string, unknown>[];
      const f = t.map((x) => str(x.f)).find((u) => /^\/_blob\/[0-9a-f]{32}$/.test(u));
      if (f) { cover = f + "?s=t"; break; }   // the small preview (src/app/_blob), not the full photo
    }
    const dropbox = albums.map((a) => str(a.jobUrl)).find((u) => u.startsWith("https://www.dropbox.com/")) ?? null;
    cards.push({ id: p.doc_id, name, town, cover, dropbox, open: todo + doing, todo, doing, done });
    for (const e of events) {
      const date = str(e.data.date);
      const status = str(e.data.status);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || status === "cancelled" || status === "canceled") continue;
      const ev: HubEvent = { date, title: str(e.data.title) || "Untitled", type: str(e.data.type) || "other", status, time: str(e.data.time), projectId: p.doc_id, projectName: name };
      const endDate = str(e.data.endDate);
      const evs: HubEvent[] = ev.type === "milestone" && /^\d{4}-\d{2}-\d{2}$/.test(endDate) && endDate > date
        ? [{ ...ev, mark: "start" }, { ...ev, date: endDate, mark: "end" }] : [ev];
      for (const x of evs) {
        all.push(x);
        if (x.date >= today && x.date <= end && !DONE_EVENT.has(status)) upcoming.push(x);
      }
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date) || a.projectName.localeCompare(b.projectName));
  cards.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  // the covers' storage links in one call (speed step 1, src/lib/blob-links.ts; same rules as /_blob) instead of one
  // /_blob request per card; a cover without one keeps its /_blob preview address
  const coverId = (c: HubProjectCard) => /^\/_blob\/([0-9a-f]{32})\?s=t$/.exec(c.cover ?? "")?.[1];
  const links = await blobLinks(sb, companyId, cards.map(coverId).filter((x): x is string => !!x)).catch(() => ({} as Record<string, string>));
  for (const c of cards) { const id = coverId(c); if (id && links[id]) c.cover = links[id]; }
  return {
    ready: projects.length > 0,
    projects: cards,
    today: upcoming.filter((e) => e.date === today),
    next14: upcoming,
    events: all.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)),
    openPunch: cards.reduce((n, c) => n + c.open, 0),
    punchProjects: cards.filter((c) => c.open > 0).length,
    towns: [...towns].sort(),
  };
}

// Event colours and names, the same as the Project Hub's calendar.
export const CAL_T: Record<string, { l: string; c: string }> = {
  inspection: { l: "Inspection", c: "#ff7d7d" }, meeting: { l: "Meeting", c: "#6aa8ff" }, deadline: { l: "Deadline", c: "#ffc95c" },
  delivery: { l: "Delivery", c: "#4fc3e8" }, work: { l: "Site Work", c: "#9b8cff" }, milestone: { l: "Milestone", c: "#ff7db0" },
};
export const calType = (t: string) => CAL_T[t] ?? { l: t ? t[0].toUpperCase() + t.slice(1) : "Other", c: "#a0a6ad" };
