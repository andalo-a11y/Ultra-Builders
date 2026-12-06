// Clients and subs read project items only through the database function guest_items() (0014, DATA-MAP §8l),
// which returns id, title, type and only the fields a published view (or the default) allows.
// This turns those rows into the website's Item shape; fields they don't get stay empty.
import type { Item, Project } from "./types";

export type GuestPage = "items" | "change-orders";
export const GUEST_FIELDS = [
  { key: "status", label: "Status" },
  { key: "location", label: "Location" },
  { key: "due", label: "Due date" },
  { key: "description", label: "Notes (description)" },
  { key: "priority", label: "Priority" },
  { key: "checklist", label: "Checklist" },
  { key: "updated", label: "Last changed" },
] as const;
export type GuestField = (typeof GUEST_FIELDS)[number]["key"];
export const FILTER_KEYS: GuestField[] = ["status", "location", "due", "priority", "description", "updated"];
// owner decision 2026-12-06: description for clients/architects only
export const defaultGuestFields = (role: "client" | "architect" | "sub"): GuestField[] =>
  role === "sub" ? ["status", "location", "due"] : ["status", "location", "due", "description"];

export interface GuestResult { share: string | null; fields: string[]; items: Record<string, unknown>[] }
export interface GuestShare { id: string; page: GuestPage; name: string; fields: string[]; filters: unknown; settings: unknown }

const str = (x: unknown) => (typeof x === "string" ? x : null);
export function guestItems(r: GuestResult | null | undefined, project: Pick<Project, "id" | "company_id">): Item[] {
  return (r?.items ?? []).map((j, n) => ({
    id: String(j.id), company_id: project.company_id, project_id: project.id, kind: (str(j.kind) ?? "punch") as Item["kind"],
    title: String(j.title ?? ""), status: str(j.status) ?? "", location: str(j.location),
    priority: (str(j.priority) as Item["priority"]) ?? null, due_date: str(j.due_date), end_date: str(j.end_date),
    description: str(j.description), checklist: Array.isArray(j.checklist) ? (j.checklist as Item["checklist"]) : [],
    assignee_ids: [], assigned_org: null, ball_in_court: null, visibility: "client", position: n, source_url: null,
    created_by: null, created_at: "", updated_at: str(j.updated_at) ?? "", closed_at: str(j.closed_at),
  }));
}
