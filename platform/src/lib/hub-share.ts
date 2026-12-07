// Share builder for Hub projects (0018; plan docs/adr/plan-hub-main.md §2). What each shareable section is, and the
// details that may be shared. The database has the same lists (private.hub_guest_field_ok / hub_filter_key_ok) and
// refuses anything else; these are only for the screens. Crew names, history and comments are never on these lists.
export type HubPage = "hub-punch" | "hub-phases" | "hub-rfis";
export type ShareField = { key: string; label: string; client: boolean; sub: boolean };
export type Cond = { key: string; label: string; choices?: { id: string; label: string }[]; date?: boolean };

export const SECTIONS: { page: HubPage; label: string; coll: string; title: string; fields: ShareField[]; conds: Cond[] }[] = [
  {
    page: "hub-punch", label: "Punch list", coll: "punch", title: "title",
    fields: [
      { key: "status", label: "Status", client: true, sub: true },
      { key: "location", label: "Location", client: true, sub: true },
      { key: "due", label: "Due date", client: true, sub: true },
      { key: "priority", label: "Priority", client: false, sub: true },
      { key: "description", label: "Notes", client: true, sub: true },
      { key: "checklist", label: "Checklist", client: false, sub: true },
    ],
    conds: [
      { key: "status", label: "Status", choices: [{ id: "todo", label: "To Do" }, { id: "doing", label: "In Progress" }, { id: "done", label: "Done" }] },
      { key: "location", label: "Location" },
      { key: "priority", label: "Priority", choices: [{ id: "high", label: "High" }, { id: "med", label: "Medium" }, { id: "low", label: "Low" }] },
      { key: "due", label: "Due date", date: true },
    ],
  },
  {
    page: "hub-phases", label: "Schedule", coll: "phases", title: "name",
    fields: [
      { key: "status", label: "Status", client: true, sub: true },
      { key: "dates", label: "Start and finish", client: true, sub: true },
      { key: "progress", label: "% done", client: true, sub: true },
      { key: "notes", label: "Notes", client: false, sub: false },
    ],
    conds: [
      { key: "status", label: "Status", choices: [{ id: "not_started", label: "Not started" }, { id: "in_progress", label: "In progress" }, { id: "done", label: "Done" }] },
      { key: "start", label: "Start", date: true },
      { key: "finish", label: "Finish", date: true },
    ],
  },
  {
    page: "hub-rfis", label: "RFIs", coll: "rfis", title: "subject",
    fields: [
      { key: "status", label: "Status", client: true, sub: true },
      { key: "question", label: "Question", client: true, sub: true },
      { key: "reference", label: "Drawing / spec reference", client: true, sub: true },
      { key: "dates", label: "Dates (sent, needed by, answered)", client: true, sub: true },
      { key: "answer", label: "Answer", client: true, sub: true },
      { key: "impact", label: "Changes cost / schedule?", client: false, sub: false },
    ],
    conds: [{ key: "status", label: "Status", choices: [{ id: "sent", label: "Sent" }, { id: "answered", label: "Answered" }, { id: "closed", label: "Closed" }] }],
  },
];
export const sectionOf = (page: string) => SECTIONS.find((s) => s.page === page) ?? null;
export const SHARE_OPS = [
  { id: "is", label: "is" }, { id: "is_not", label: "is not" }, { id: "contains", label: "contains" },
  { id: "before", label: "is before" }, { id: "after", label: "is after" }, { id: "empty", label: "is empty" }, { id: "not_empty", label: "is not empty" },
];
export const AUDIENCE_LABEL: Record<string, string> = { clients: "Client & architect", subs: "All subs on this project", people: "Chosen people" };
export const STATUS_LABEL: Record<string, string> = {
  todo: "To Do", doing: "In Progress", done: "Done", not_started: "Not started", in_progress: "In progress",
  draft: "Draft", submitted: "Sent to the office", sent: "Waiting for an answer", answered: "Answered", closed: "Closed",
};
export type ShareRow = { id: string; page: string; name: string; audience: string; people: string[]; fields: string[]; filters: { key: string; op: string; value?: string }[]; pick: string[]; updated_at: string };
export type GuestRow = Record<string, unknown> & { id: string; title: string };
