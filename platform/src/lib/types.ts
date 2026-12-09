export type CompanyRole = "owner" | "admin" | "office" | "field";
export type GuestRole = "client" | "architect" | "sub";
export type Visibility = "internal" | "client" | "subs" | "everyone";
export type ItemKind = "punch" | "task" | "change_order" | "rfi";
export type ProjectStatus = "lead" | "active" | "closeout" | "closed";

export interface Company { id: string; name: string; branding?: import("./branding").Branding; }
export interface Membership { company_id: string; user_id: string; role: CompanyRole; title: string | null; }
export interface Project {
  id: string; company_id: string; name: string; address: string | null; client_name: string | null;
  status: ProjectStatus; start_date: string | null; end_date: string | null; created_at: string;
  hub_ref?: string | null;   // the Hub project this is the website side of (0016); missing before 0016
  cost_plus?: boolean;       // client reimburses costs (0022): invoices, estimates, budget may be shared with clients
}
export interface ChecklistStep { t: string; done: boolean }
export interface Item {
  id: string; company_id: string; project_id: string; kind: ItemKind; title: string; status: string;
  location: string | null; priority: "high" | "med" | "low" | null; due_date: string | null; end_date: string | null;
  description: string | null; checklist: ChecklistStep[]; assignee_ids: string[]; assigned_org: string | null;
  ball_in_court: string | null; visibility: Visibility; position: number; source_url: string | null;
  created_by: string | null; created_at: string; updated_at: string; closed_at: string | null;
}
export interface Profile { id: string; full_name: string | null; email: string | null }
export interface Guest { project_id: string; user_id: string; company_id: string; role: GuestRole; org_name: string | null; portal_id?: string | null }
export interface Comment { id: string; item_id: string; author_id: string; body: string; shared: boolean; created_at: string }
export interface Activity { id: number; entity: string; entity_id: string | null; action: string; actor_id: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null; at: string }

export interface Prefs {
  home?: { overdue?: boolean; mine?: boolean; waiting?: boolean; recent?: boolean };
  defaultView?: "board" | "list" | "location";
  density?: "comfortable" | "compact";
  digest?: "daily" | "instant" | "off";
  theme?: "system" | "light" | "dark";
  // the person's own menu: pages hidden and their order (by page address). Display only; access is unchanged.
  menu?: { hidden?: string[]; order?: string[] };
  // saved views per page (lib/views.ts), e.g. views.items. Display only.
  views?: Record<string, unknown>;
  // the person's own background (lib/branding.ts); missing or "company" = the company's choice. Display only.
  background?: string;
  // Messages (0029): lock-screen previews ("off" = the push says only "1 new message"; owner answer 2026-12-09 #5) and
  // when the person was shown "Your company can review project messages" (owner answer 2026-12-09 #2).
  msgPreview?: "on" | "off";
  translate?: "on" | "off";   // translation of others' text (0033); default on
  msgNotice?: string;
}
