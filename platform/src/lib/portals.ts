// Portals (0024): the Hub screens a portal can switch on, the details each may show, and what is locked forever.
// The database has the same lists (private.portal_field_ok → 0022 hub_guest_field_ok / hub_locked_key,
// portal_kind_ok, hub_page_role_ok) and refuses anything else; these only draw the Portals page.
export type Screen =
  | "overview" | "calendar" | "schedule" | "punch" | "rfis" | "photos" | "updates" | "documents" | "closeout"
  | "changes" | "draws" | "invoices" | "estimates" | "budget" | "selections";
export type Kind = "client" | "sub" | "architect" | "other";
export type Mode = "all" | "open" | "mine" | "pick";
export type LockId = "crew" | "comments" | "markup" | "dropbox" | "loan" | "bank" | "proofs" | "ourCost" | "moneyNotes" | "source";

export interface ScreenDef {
  id: Screen;
  group: "project" | "job" | "money";
  fields: string[];        // in the order shown
  subFields?: string[];    // what a sub may get here (default: all)
  tagged?: boolean;        // items are linked to a sub's company / the client side (punch, RFIs, closeout, COs, bills)
  whole?: boolean;         // shared as a whole: no item choice
  open?: boolean;          // "Hide finished ones" makes sense here
  pick?: boolean;          // "Let me pick"
  noSubs?: boolean;        // subs never get this screen
  kinds?: Kind[];          // only these kinds can have it switched on (the others get it by themselves, or never)
  costPlus?: boolean;      // clients only on cost-plus projects
  coll?: string;           // the Hub collection (for picking / linking items)
  title?: string;          // the record's title key
  locked: LockId[];
}

export const SCREENS: ScreenDef[] = [
  { id: "overview", group: "project", fields: ["address", "progress", "comingup", "contact"], whole: true, locked: ["loan"] },
  { id: "calendar", group: "project", fields: ["time", "status", "location", "notes"], open: true, pick: true, coll: "events", title: "title", locked: ["crew", "source"] },
  { id: "schedule", group: "project", fields: ["status", "dates", "progress", "notes"], open: true, pick: true, coll: "phases", title: "name", locked: ["crew"] },
  { id: "punch", group: "job", fields: ["status", "location", "due", "priority", "description", "checklist", "photos"], tagged: true, open: true, coll: "punch", title: "title", locked: ["crew", "comments"] },
  { id: "rfis", group: "job", fields: ["status", "question", "reference", "dates", "answer", "impact", "photos"], tagged: true, open: true, coll: "rfis", title: "subject", locked: ["crew", "comments"] },
  { id: "photos", group: "job", fields: ["photos", "building"], pick: true, coll: "photos", title: "date", locked: ["dropbox"] },
  // client updates the office published (0042; src/hub/dailylog.ts): clients, architects, "other"; never subs.
  // Shown on the Portals page only once the database has 0042 (page.tsx asks daily_logs_ready).
  { id: "updates", group: "job", fields: [], whole: true, noSubs: true, locked: ["crew"] },
  { id: "documents", group: "job", fields: ["files", "date", "discipline", "rev", "status", "from", "notes"], pick: true, coll: "documents", title: "title", locked: ["dropbox", "comments"] },
  // Selections (0043): clients get it by themselves once something is shared, the installing sub once it installs an
  // approved item; architects / "other" only when switched on here (owner answer 6), approved items without prices.
  { id: "selections", group: "job", fields: [], whole: true, kinds: ["architect", "other"], locked: ["ourCost", "markup"] },
  { id: "closeout", group: "job", fields: ["type", "status", "due", "notes", "files"], tagged: true, open: true, coll: "closeout", title: "item", locked: ["crew"] },
  { id: "changes", group: "money", fields: ["description", "amount", "status", "signed"], tagged: true, open: true, coll: "changeOrders", title: "number", locked: ["markup", "ourCost", "moneyNotes"] },
  { id: "draws", group: "money", fields: ["amount", "sent", "paid", "lines"], noSubs: true, open: true, pick: true, coll: "draws", title: "number", locked: ["loan", "bank", "proofs", "markup"] },
  { id: "invoices", group: "money", fields: ["vendor", "date", "amount", "paid", "file"], subFields: ["amount", "paid"], tagged: true, open: true, costPlus: true, coll: "invoices", title: "invoiceNo", locked: ["bank", "proofs", "markup", "moneyNotes"] },
  { id: "estimates", group: "money", fields: ["total", "sections"], noSubs: true, whole: true, costPlus: true, locked: ["markup", "ourCost"] },
  { id: "budget", group: "money", fields: ["budget", "spent", "left"], noSubs: true, whole: true, costPlus: true, locked: ["markup", "ourCost"] },
];
export const SCREEN = Object.fromEntries(SCREENS.map((s) => [s.id, s])) as Record<Screen, ScreenDef>;
export const ALWAYS_LOCKED: LockId[] = ["markup", "crew", "comments", "loan", "bank", "proofs", "dropbox"];
// What a new portal starts with (same as private.portal_defaults in 0024).
export const DEFAULT_SCREENS: Record<Kind, Screen[]> = {
  sub: ["overview", "schedule", "punch", "rfis"],
  client: ["overview", "schedule", "photos"],
  architect: ["overview", "schedule", "rfis", "documents"],
  other: ["overview", "schedule"],
};
export const fieldsFor = (s: ScreenDef, kind: Kind) => (kind === "sub" && s.subFields ? s.subFields : s.fields);
export const TRADES = ["Electrical", "Plumbing", "HVAC", "Drywall", "Roofing", "Concrete", "Framing", "Painting", "Flooring", "Excavation"];
export const isPayrollCrew = (t: string | null | undefined) => /^easframing/.test((t ?? "").replace(/[^A-Za-z]/g, "").toLowerCase());
