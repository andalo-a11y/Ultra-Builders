import type { CompanyRole, GuestRole, Visibility, ItemKind } from "./types";
import type { Key } from "./i18n";

// These mirror the database rules. The database is the real guard; this only decides what to show.
export const ROLE_LABEL: Record<CompanyRole, string> = { owner: "Owner", admin: "Admin", office: "Office / PM", field: "Field" };
export const ROLE_HELP: Record<CompanyRole, string> = {
  owner: "Everything, including billing and ownership.",
  admin: "Everything except transferring ownership. Manages people and exports.",
  office: "All projects and money. Shares items with clients and subs.",
  field: "Only assigned projects. Can add and update items and the schedule. No money unless you tick \"Can handle money\" for them.",
};
export const GUEST_LABEL: Record<GuestRole, string> = { client: "Client", architect: "Architect / Designer", sub: "Subcontractor" };
export const GUEST_HELP: Record<GuestRole, string> = {
  client: "Sees only items and files you mark Client or Everyone on this project.",
  architect: "Same view as the client.",
  sub: "Sees only items marked Subs or Everyone that are assigned to their company.",
};
export const VIS_LABEL: Record<Visibility, string> = { internal: "Internal only", client: "Client can see", subs: "Assigned sub can see", everyone: "Client + assigned sub" };
export const VIS_SHORT: Record<Visibility, string> = { internal: "Internal", client: "Client", subs: "Sub", everyone: "Client + Sub" };

// plan-spanish step 2: the same labels in the person's language (keys off.role.* / off.guest.* in src/lib/i18n).
// The English maps above stay for code that has no language (exports, emails).
type Tr = (k: Key) => string;
export const roleL = (t: Tr, r: CompanyRole) => t(`off.role.${r}`);
export const roleHelpL = (t: Tr, r: CompanyRole) => t(`off.roleHelp.${r}`);
export const guestL = (t: Tr, r: GuestRole) => t(`off.guest.${r}`);
export const guestHelpL = (t: Tr, r: GuestRole) => t(`off.guestHelp.${r}`);

export const isManager =(r?: CompanyRole | null) => r === "owner" || r === "admin" || r === "office";
export const isAdmin = (r?: CompanyRole | null) => r === "owner" || r === "admin";

export const KIND_LABEL: Record<ItemKind, string> = { punch: "Punch item", task: "Task", change_order: "Change order", rfi: "RFI" };
export const STATUSES: Record<"default" | "change_order", { id: string; label: string; color: string }[]> = {
  default: [
    { id: "todo", label: "To Do", color: "#a0a6ad" },
    { id: "doing", label: "In Progress", color: "#6aa8ff" },
    { id: "done", label: "Done", color: "#5ee69a" },
  ],
  change_order: [
    { id: "draft", label: "Draft", color: "#a0a6ad" },
    { id: "sent", label: "Sent to Client", color: "#6aa8ff" },
    { id: "approved", label: "Approved", color: "#5ee69a" },
    { id: "rejected", label: "Rejected", color: "#ff8a80" },
    { id: "invoiced", label: "Invoiced", color: "#c7a6ff" },
  ],
};
export const statusesFor = (k: ItemKind) => (k === "change_order" ? STATUSES.change_order : STATUSES.default);
export const PRIORITY = { high: { label: "High", color: "#ff8a80" }, med: { label: "Medium", color: "#ffd166" }, low: { label: "Low", color: "#b59cff" } } as const;
