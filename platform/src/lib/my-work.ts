// "My Work": only what needs this person's attention (the rules the old /my-work page had, now the My Work section of
// the Hub's Today: src/hub/today.ts, src/app/hub/route.ts). Read as the signed-in person: the database decides which
// items they see; this only sorts them into sections.
import { isClosed, isOverdue, today } from "@/lib/format";
import type { Item } from "@/lib/types";

export type WorkItem = Pick<Item, "id" | "title" | "project_id" | "status" | "due_date" | "assignee_ids" | "ball_in_court" | "updated_at">;
export type WorkSection = { key: "overdue" | "mine" | "waiting" | "recent"; items: WorkItem[] };
export type MyWork = { sections: WorkSection[]; open: number; projects: number; empty: boolean; nextDue: string[] };
export const WORK_COLS = "id, title, project_id, status, due_date, assignee_ids, ball_in_court, updated_at";

/** items: newest change first (as read); show: the person's own choices (My Settings → Home, prefs.home). */
export function myWork(items: WorkItem[], me: string, role: string | null | undefined, projects: number,
  show: { overdue?: boolean; mine?: boolean; waiting?: boolean; recent?: boolean } = {}): MyWork {
  const on = { overdue: true, mine: true, waiting: true, recent: true, ...show };
  const open = items.filter((i) => !isClosed(i));
  const mine = open.filter((i) => (i.assignee_ids ?? []).includes(me));
  // overdue: your own, plus everyone's for owner / admin / office (field crew: only their own)
  const overdue = open.filter((i) => isOverdue(i) && ((i.assignee_ids ?? []).includes(me) || role !== "field"));
  const waiting = open.filter((i) => i.ball_in_court === me && !(i.assignee_ids ?? []).includes(me));
  const sections: WorkSection[] = [];
  if (on.overdue && overdue.length) sections.push({ key: "overdue", items: overdue });
  if (on.mine) sections.push({ key: "mine", items: mine });
  if (on.waiting && waiting.length) sections.push({ key: "waiting", items: waiting });
  if (on.recent) sections.push({ key: "recent", items: items.slice(0, 8) });
  const t0 = today();
  return { sections, open: open.length, projects, empty: !items.length, nextDue: mine.filter((i) => i.due_date && i.due_date >= t0).slice(0, 5).map((i) => i.title) };
}
