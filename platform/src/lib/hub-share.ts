// Share builder for Hub projects (0018–0020, v2 in 0022; plan docs/adr/plan-share-builder-v2.md). What each shareable
// section is, the details that may be shared and what is locked forever. The database has the same lists
// (private.hub_guest_field_ok / hub_locked_key / hub_role_field_ok / hub_page_role_ok) and refuses anything else;
// these are only for the screens.
export type HubPage =
  | "hub-phases" | "hub-punch" | "hub-rfis" | "hub-photos" | "hub-documents" | "hub-closeout"
  | "hub-changeorders" | "hub-draws" | "hub-invoices" | "hub-estimates" | "hub-budget";
export type ShareField = { key: string; label: string; client: boolean; sub: boolean };
export type Cond = { key: string; label: string; choices?: { id: string; label: string }[]; date?: boolean };
export type Locked = { label: string; why: string };
export type ItemMode = "all" | "open" | "mine" | "pick" | "custom";
export type Section = {
  page: HubPage; label: string; desc: string; coll: string; title: string; money: boolean;
  fields: ShareField[]; conds: Cond[]; locked: Locked[];
  openWord?: string;       // "Hide finished ones", worded per section; absent = no such choice
  tagged?: boolean;        // items carry "Shared with" / company (punch, RFIs, closeout, change orders, invoices)
  company?: boolean;       // a sub only ever gets its own company's items here
  whole?: boolean;         // shared as a whole (estimates, budget): no item choice
  costPlus?: boolean;      // clients only when the project is cost-plus
  noSubs?: boolean;        // never for subs
};

export const DOC_TYPES = [
  { id: "plans", label: "Plans & Drawings" }, { id: "co", label: "Change Orders" }, { id: "report", label: "Reports & Studies" },
  { id: "permit", label: "Permits & Approvals" }, { id: "contract", label: "Contracts & Agreements" }, { id: "spec", label: "Specifications & Schedules" },
  { id: "submittal", label: "Submittals & Shop Drawings" }, { id: "photo", label: "Photos" }, { id: "other", label: "Other" },
];
// Documents that go out only when hand-picked (the database has the same rule); change orders never.
export const docPickOnly = (d: { type?: unknown; discipline?: unknown }) => d.type === "contract" || d.discipline === "Loan / Legal";

const CREW: Locked = { label: "Our crew’s names", why: "Never shared. They see “Ultra Builders” instead." };
const COMMENTS: Locked = { label: "Internal comments & change history", why: "Never shared. Staff-only notes." };
const MARKUP: Locked = { label: "Markup / fee %", why: "Never shared, on any section." };
const DROPBOX: Locked = { label: "Dropbox links", why: "Never shared. Files open on our site only." };
const NOTES: Locked = { label: "Internal notes", why: "Never shared on money sections." };

export const SECTIONS: Section[] = [
  {
    page: "hub-phases", label: "Schedule", desc: "Phases with dates and progress", coll: "phases", title: "name", money: false,
    openWord: "Hide finished phases",
    fields: [
      { key: "status", label: "Status", client: true, sub: true },
      { key: "dates", label: "Start & finish", client: true, sub: true },
      { key: "progress", label: "% done", client: true, sub: true },
      { key: "notes", label: "Notes", client: false, sub: false },
    ],
    conds: [
      { key: "status", label: "Status", choices: [{ id: "not_started", label: "Not started" }, { id: "in_progress", label: "In progress" }, { id: "done", label: "Done" }] },
      { key: "start", label: "Start", date: true }, { key: "finish", label: "Finish", date: true },
    ],
    locked: [{ label: "Who’s on it", why: "Never shared. Our crew’s names stay private." }],
  },
  {
    page: "hub-punch", label: "Punch list", desc: "Things to fix or finish", coll: "punch", title: "title", money: false,
    openWord: "Hide finished ones", tagged: true, company: true,
    fields: [
      { key: "status", label: "Status", client: true, sub: true },
      { key: "location", label: "Location", client: true, sub: true },
      { key: "due", label: "Due date", client: true, sub: true },
      { key: "priority", label: "Priority", client: false, sub: true },
      { key: "description", label: "Notes", client: true, sub: true },
      { key: "checklist", label: "Checklist", client: false, sub: true },
      { key: "photos", label: "Photos & files", client: true, sub: true },
    ],
    conds: [
      { key: "status", label: "Status", choices: [{ id: "todo", label: "To Do" }, { id: "doing", label: "In Progress" }, { id: "done", label: "Done" }] },
      { key: "location", label: "Location" },
      { key: "priority", label: "Priority", choices: [{ id: "high", label: "High" }, { id: "med", label: "Medium" }, { id: "low", label: "Low" }] },
      { key: "due", label: "Due date", date: true },
    ],
    locked: [{ label: "Assigned crew member", why: "Never shared. They see “Ultra Builders”." }, COMMENTS],
  },
  {
    page: "hub-rfis", label: "Questions (RFIs)", desc: "Questions to the architect and their answers", coll: "rfis", title: "subject", money: false,
    openWord: "Hide closed ones", tagged: true, company: true,
    fields: [
      { key: "status", label: "Status", client: true, sub: true },
      { key: "question", label: "Question", client: true, sub: true },
      { key: "reference", label: "Drawing / spec reference", client: true, sub: true },
      { key: "dates", label: "Dates (sent, needed by, answered)", client: true, sub: true },
      { key: "answer", label: "Answer", client: true, sub: true },
      { key: "impact", label: "Changes cost / schedule?", client: false, sub: false },
      { key: "photos", label: "Photos & files", client: true, sub: true },
    ],
    conds: [{ key: "status", label: "Status", choices: [{ id: "sent", label: "Sent" }, { id: "answered", label: "Answered" }, { id: "closed", label: "Closed" }] }],
    locked: [{ label: "Drafts not yet sent", why: "Only questions we’ve sent go out (plus the ones they asked)." }, CREW, COMMENTS],
  },
  {
    page: "hub-photos", label: "Site photos", desc: "Site visit days and their photos", coll: "photos", title: "date", money: false,
    fields: [
      { key: "photos", label: "Photos", client: true, sub: true },
      { key: "building", label: "Building", client: true, sub: true },
    ],
    conds: [{ key: "date", label: "Date", date: true }, { key: "building", label: "Building" }],
    locked: [DROPBOX],
  },
  {
    page: "hub-documents", label: "Plans & documents", desc: "Plan sets, permits, specs and reports", coll: "documents", title: "title", money: false,
    openWord: "Only current sets",
    fields: [
      { key: "files", label: "Files", client: true, sub: true },
      { key: "date", label: "Date", client: true, sub: true },
      { key: "discipline", label: "Discipline", client: true, sub: true },
      { key: "rev", label: "Rev / set", client: true, sub: true },
      { key: "status", label: "Status", client: true, sub: true },
      { key: "from", label: "From", client: false, sub: true },
      { key: "notes", label: "Notes", client: false, sub: false },
    ],
    conds: [
      { key: "type", label: "Type", choices: DOC_TYPES.filter((t) => t.id !== "co") },
      { key: "discipline", label: "Discipline", choices: ["Architectural", "Structural", "Civil / Site", "Mechanical / Plumbing", "Electrical", "Energy / HERS", "Interiors", "Survey", "Landscape", "General"].map((x) => ({ id: x, label: x })) },
      { key: "status", label: "Status", choices: [{ id: "current", label: "Current" }, { id: "review", label: "For review" }, { id: "approved", label: "Approved" }, { id: "superseded", label: "Superseded" }] },
      { key: "date", label: "Date", date: true },
    ],
    locked: [{ label: "Change orders filed as documents", why: "Never shared here; use the Change orders section." },
      { label: "Contracts and loan / legal papers", why: "Only when you pick them one by one." }, DROPBOX],
  },
  {
    page: "hub-closeout", label: "Closeout", desc: "Warranties, manuals and the last items before final payment", coll: "closeout", title: "item", money: false,
    openWord: "Hide finished ones", tagged: true, company: true,
    fields: [
      { key: "status", label: "Done / open", client: true, sub: true },
      { key: "type", label: "Type", client: true, sub: true },
      { key: "due", label: "Due date", client: true, sub: true },
      { key: "notes", label: "Notes", client: false, sub: true },
      { key: "files", label: "Files", client: true, sub: true },
    ],
    conds: [{ key: "type", label: "Type" }, { key: "due", label: "Due", date: true }],
    locked: [{ label: "Who’s responsible on our crew", why: "Never shared. Our crew’s names stay private." }, COMMENTS],
  },
  // ---- money: off unless switched on ----
  {
    page: "hub-changeorders", label: "Change orders", desc: "What’s changing, the amount and where it stands", coll: "changeOrders", title: "number", money: true,
    openWord: "Hide signed and rejected ones", tagged: true, company: true,
    fields: [
      { key: "description", label: "What’s changing", client: true, sub: true },
      { key: "amount", label: "Amount", client: true, sub: true },
      { key: "status", label: "Status (pending / approved / rejected)", client: true, sub: true },
      { key: "signed", label: "Date signed", client: true, sub: false },
    ],
    conds: [], locked: [MARKUP, { label: "Our cost breakdown", why: "Never shared." }, { label: "Changes we only noted", why: "Only ones already sent or signed go out." }, NOTES],
  },
  {
    page: "hub-draws", label: "Draws", desc: "Draws already sent (never drafts)", coll: "draws", title: "number", money: true,
    openWord: "Only unpaid ones", noSubs: true,
    fields: [
      { key: "amount", label: "Amount", client: true, sub: false },
      { key: "sent", label: "Date sent", client: true, sub: false },
      { key: "paid", label: "Paid / unpaid", client: true, sub: false },
      { key: "lines", label: "Line items (per budget category)", client: true, sub: false },
    ],
    conds: [], locked: [{ label: "Draft draws", why: "Only draws already sent go out." }, { label: "Loan number", why: "Never shared." }, MARKUP, NOTES],
  },
  {
    page: "hub-invoices", label: "Invoices & bills", desc: "Clients: invoices they reimburse. Subs: their own bills", coll: "invoices", title: "invoiceNo", money: true,
    openWord: "Only unpaid ones", tagged: true, company: true, costPlus: true,
    fields: [
      { key: "vendor", label: "Vendor", client: true, sub: false },
      { key: "date", label: "Invoice date", client: true, sub: false },
      { key: "amount", label: "Amount", client: true, sub: true },
      { key: "file", label: "Invoice PDF", client: true, sub: false },
      { key: "paid", label: "Paid / unpaid and date paid (subs)", client: false, sub: true },
    ],
    conds: [], locked: [{ label: "Payment method & check numbers", why: "Never shared." },
      { label: "Payment proof images & bank details", why: "Never shared." }, NOTES],
  },
  {
    page: "hub-estimates", label: "Estimates", desc: "Total and the main sections (not every line)", coll: "estimates", title: "vendor", money: true,
    whole: true, noSubs: true, costPlus: true,
    fields: [
      { key: "sections", label: "Main sections (subtotals)", client: true, sub: false },
      { key: "total", label: "Total", client: true, sub: false },
    ],
    conds: [], locked: [{ label: "Every line and vendor quote", why: "Only category subtotals go out." }, MARKUP],
  },
  {
    page: "hub-budget", label: "Budget vs spent", desc: "Job cost by category", coll: "budget", title: "name", money: true,
    whole: true, noSubs: true, costPlus: true,
    fields: [
      { key: "budget", label: "Budget", client: true, sub: false },
      { key: "spent", label: "Spent to date", client: true, sub: false },
      { key: "left", label: "Left", client: true, sub: false },
    ],
    conds: [], locked: [MARKUP, { label: "Crew pay rates", why: "Never shared." }],
  },
];
export const sectionOf = (page: string) => SECTIONS.find((s) => s.page === page) ?? null;
export const SHARE_OPS = [
  { id: "is", label: "is" }, { id: "is_not", label: "is not" }, { id: "contains", label: "contains" },
  { id: "before", label: "is before" }, { id: "after", label: "is after" }, { id: "empty", label: "is empty" }, { id: "not_empty", label: "is not empty" },
];
export const AUDIENCE_LABEL: Record<string, string> = { clients: "Everyone on the client side", subs: "All subs on this project", org: "One sub company", people: "Chosen people" };
export const STATUS_LABEL: Record<string, string> = {
  todo: "To Do", doing: "In Progress", done: "Done", not_started: "Not started", in_progress: "In progress",
  draft: "Draft", submitted: "Sent to the office", sent: "Waiting for an answer", answered: "Answered", closed: "Closed",
  current: "Current", review: "For review", approved: "Approved", superseded: "Superseded", void: "Void",
  open: "Open", pending: "Pending", rejected: "Rejected", paid: "Paid", unpaid: "Unpaid", partial: "Partly paid",
};
export const ITEM_MODES: { id: ItemMode; label: (s: Section, sub: string | null) => string }[] = [
  { id: "all", label: (s, sub) => (sub && s.company ? `All of ${sub}’s` : "All items") },
  { id: "open", label: (s) => s.openWord ?? "Hide finished ones" },
  { id: "mine", label: (s, sub) => (sub ? `Only ${sub}’s items` : "Only items marked for them") },
  { id: "pick", label: () => "Let me pick" },
];
export const SHARED_WITH: Record<string, string> = { internal: "Internal", client: "Client side", subs: "Their sub", everyone: "Client side + their sub" };
export const money = (v: unknown) => (typeof v === "number" ? v.toLocaleString("en-US", { style: "currency", currency: "USD" }) : "");

export type ShareRow = { id: string; page: string; name: string; audience: string; people: string[]; fields: string[]; filters: { key: string; op: string; value?: string }[]; pick: string[]; updated_at: string };
export type PortalSection = { page: HubPage; mode: ItemMode; fields: string[]; pick: string[]; filters: { key: string; op: string; value?: string }[] };
export type Portal = { id: string | null; name: string; audience: "clients" | "subs" | "org" | "people"; org: string | null; people: string[]; sections: PortalSection[] };
export type GuestRow = Record<string, unknown> & { id: string; title: string };
