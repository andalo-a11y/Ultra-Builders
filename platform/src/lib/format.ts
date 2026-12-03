import type { Item } from "./types";

export const today = () => new Date().toISOString().slice(0, 10);
export const isOverdue = (i: Pick<Item, "due_date" | "status">) =>
  !!i.due_date && i.due_date < today() && !["done", "approved", "rejected", "invoiced"].includes(i.status);
export const isClosed = (i: Pick<Item, "status">) => ["done", "approved", "rejected", "invoiced"].includes(i.status);

export function fmtDate(d: string | null) {
  if (!d) return "";
  const dt = new Date(d + (d.length === 10 ? "T12:00:00" : ""));
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
