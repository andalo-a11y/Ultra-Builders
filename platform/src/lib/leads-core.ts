// Leads (owner OK 2026-12-14, docs/plans/leads.md; DATA-MAP §8ar): the rules for one lead and one lead contact, shared
// by the page's save route (src/app/api/hub/leads/route.ts) and the one-time Notion import (scripts/leads-import.mjs,
// which loads this file directly with Node's type stripping, so: no imports here and only erasable TypeScript).
//
// Storage: hub_docs leads/<id> and lead_contacts/<id> (website only, never synced to the Projects app; owner / admin /
// office only, 0055). A lead is one project or opportunity (a lot, an address, a remodel) with the people on it;
// architects, planners, agents and lenders are contacts linked to many leads. Every person, phone and email carries
// where it came from. Never C3 (tax IDs, SSNs, bank or card numbers, insurance policy numbers, signatures): the caller
// passes the Subcontractors page's check (src/lib/subs-core.ts c3Reason) and any value it flags is refused; the
// database refuses C3 shapes again (0055). No budgets or prices: "budget fits" is a yes / no only.
// From public records, only a firm's business route; people who wrote to us may keep what they gave us (plan §3).

export const LEAD_COLL = "leads";
export const CONTACT_COLL = "lead_contacts";
/** Notion's nine stages, one to one (plan §4). */
export const STAGES = ["new", "qualified", "contacted", "meeting", "proposal", "won", "nurture", "lost", "notfit"] as const;
export type Stage = (typeof STAGES)[number];
/** Board columns (plan §4); Won / Lost / Not a fit sit under "Closed". */
export const OPEN_STAGES: Stage[] = ["new", "qualified", "contacted", "meeting", "proposal", "nurture"];
export const CLOSED_STAGES: Stage[] = ["won", "lost", "notfit"];
/** Moving a lead here asks "Are you sure?" on the page. */
export const CONFIRM_STAGES: Stage[] = ["won", "lost", "notfit"];
export const TYPES = ["owner", "remodel", "developer", "architect", "agent", "public", "partner"] as const;
export type LeadType = (typeof TYPES)[number];
/** How we heard (plan §3). "" = not known. */
export const SOURCES = ["harc", "mvdrb", "county", "lotsale", "listing", "referral", "website", "ads", "bid", "email", "blast"] as const;
export type LeadSource = (typeof SOURCES)[number] | "";
export const CONTACT_KINDS = ["architect", "planner", "agent", "lender", "owner", "other"] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];
export const LINE_KINDS = ["note", "stage", "added", "email", "meeting", "call"] as const;
export type LineKind = (typeof LINE_KINDS)[number];

export type Person = { name: string; role: string; firm: string; email: string; phone: string; source: string; contactId: string };
export type Evidence = { url: string; label: string };
export type Line = { date: string; kind: LineKind; text: string; by: string };
export type NotionRef = { leadId: number; pageId: string; added: string } | null;
export type Who = { name: string; origin: "import" | "staff"; now: string };
export type Lead = {
  title: string; stage: Stage; type: LeadType; town: string; lot: string; source: LeadSource; referredBy: string;
  contactRoute: string; people: Person[]; architectId: string; contactIds: string[];
  ownsLot: boolean; budgetFits: boolean; startsSoon: boolean; hasArchitect: boolean;
  nextStep: string; nextDate: string; owner: string; evidence: Evidence[]; timeline: Line[]; dupes: string[];
  notion: NotionRef; closedAt: string; origin: "import" | "staff"; updatedAt: string; updatedBy: string;
};
export type ContactEmail = { address: string; source: string };
export type ContactPhone = { label: string; number: string; source: string };
export type LeadContact = {
  name: string; kind: ContactKind; firm: string; emails: ContactEmail[]; phones: ContactPhone[]; website: string;
  notes: string; nextStep: string; nextDate: string; owner: string; timeline: Line[]; notion: NotionRef;
  origin: "import" | "staff"; updatedAt: string; updatedBy: string;
};
/** The Subcontractors page's C3 check (src/lib/subs-core.ts c3Reason), passed in by the caller. */
export type C3Check = (v: string, isSource?: boolean) => string | null;

export const LIMITS = { title: 200, text: 300, long: 600, notes: 2000, line: 1000, people: 12, contacts: 12, evidence: 8, timeline: 400, emails: 6, phones: 6, dupes: 6 };
/** Record ids: the page makes "l-<time>-<random>" / "c-…"; the Notion import uses "n<Lead ID>"; email leads "e-…". */
export const okLeadId = (id: unknown): id is string => typeof id === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/.test(id);
export const isStage = (s: unknown): s is Stage => (STAGES as readonly string[]).includes(String(s));
export const isClosed = (s: unknown) => (CLOSED_STAGES as readonly string[]).includes(String(s));
/** 3 + 3 + 2 + 2 = 10 points (the Notion formula): owns the lot, budget fits, starts within 18 months, has an architect. */
export const score = (l: Pick<Lead, "ownsLot" | "budgetFits" | "startsSoon" | "hasArchitect">) =>
  (l.ownsLot ? 3 : 0) + (l.budgetFits ? 3 : 0) + (l.startsSoon ? 2 : 0) + (l.hasArchitect ? 2 : 0);
/** A new id for the page: "l-" or "c-" + time + random (no names in ids). */
export function newId(prefix: "l" | "c", rnd = Math.random) {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(rnd() * 36 ** 6).toString(36).padStart(6, "0")}`;
}

const str = (v: unknown, max: number) => (v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const PHONE = /^\+?[0-9().\-\s]{7,24}(\s*(x|ext\.?)\s*\d{1,6})?$/i;
const EMAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,24}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const okDate = (v: unknown) => typeof v === "string" && DATE.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
/** https only (an address typed without a scheme gets https://); null if it isn't a plain web address. */
export function cleanUrl(v: unknown): string | null {
  let u = str(v, 400);
  if (!u) return null;
  if (/^http:\/\//i.test(u)) u = "https://" + u.slice(7);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u.replace(/^\/+/, "");
  if (!/^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,24}(:\d{1,5})?([/?#][^\s"'<>\\`]*)?$/i.test(u)) return null;
  return u;
}
const ids = (v: unknown, max: number) => [...new Set(arr(v).map((x) => str(x, 80)).filter(okLeadId))].slice(0, max);
const notionRef = (v: unknown): NotionRef => {
  const o = obj(v), n = Number(o.leadId);
  if (!Number.isInteger(n) || n <= 0) return null;
  return { leadId: n, pageId: /^[0-9a-f-]{32,36}$/i.test(String(o.pageId ?? "")) ? String(o.pageId) : "", added: str(o.added, 40) };
};

function checker(c3: C3Check, errors: string[]) {
  return (where: string, v: unknown, max = LIMITS.text) => {
    const s = str(v, max);
    const why = s ? c3(s, /source$/.test(where)) : null;
    if (why) errors.push(`${where}: ${why}`);
    return s;
  };
}
function cleanLines(v: unknown, text: ReturnType<typeof checker>, errors: string[]): Line[] {
  return arr(v).slice(-LIMITS.timeline).map((x, i) => {
    const o = obj(x);
    const date = okDate(o.date) ? String(o.date) : "";
    if (o.date != null && o.date !== "" && !date) errors.push(`timeline[${i}].date: use YYYY-MM-DD`);
    const kind = (LINE_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as LineKind) : "note";
    return { date, kind, text: text(`timeline[${i}].text`, o.text, LIMITS.line), by: text(`timeline[${i}].by`, o.by, 120) };
  }).filter((l) => l.text);
}

/**
 * Checks and cleans one lead. Unknown keys are dropped; text is trimmed and capped. Returns the errors that stop a save
 * (no title, a C3-looking value, a bad phone / email / date / link, an unknown stage).
 */
export function cleanLead(input: unknown, who: Who, c3: C3Check): { lead: Lead; errors: string[] } {
  const d = obj(input), errors: string[] = [];
  const text = checker(c3, errors);
  const title = text("title", d.title, LIMITS.title);
  if (!title) errors.push("title: required");
  if (d.stage != null && !isStage(d.stage)) errors.push("stage: unknown");
  const nextDate = d.nextDate == null || d.nextDate === "" ? "" : okDate(d.nextDate) ? String(d.nextDate) : (errors.push("nextDate: use YYYY-MM-DD"), "");
  const closedAt = okDate(d.closedAt) ? String(d.closedAt) : "";
  const lead: Lead = {
    title,
    stage: isStage(d.stage) ? d.stage : "new",
    type: (TYPES as readonly string[]).includes(String(d.type)) ? (d.type as LeadType) : "owner",
    town: text("town", d.town, 80),
    lot: text("lot", d.lot, LIMITS.long),
    source: (SOURCES as readonly string[]).includes(String(d.source)) ? (d.source as LeadSource) : "",
    referredBy: text("referredBy", d.referredBy, 200),
    contactRoute: text("contactRoute", d.contactRoute, LIMITS.long),
    people: arr(d.people).slice(0, LIMITS.people).map((p, i) => {
      const o = obj(p), email = str(o.email, 200), phone = str(o.phone, 40);
      if (email && !EMAIL.test(email)) errors.push(`people[${i}].email: "${email}" is not an email address`);
      if (phone && (!PHONE.test(phone) || phone.replace(/\D/g, "").length < 7)) errors.push(`people[${i}].phone: "${phone}" is not a phone number`);
      return { name: text(`people[${i}].name`, o.name, 160), role: text(`people[${i}].role`, o.role, 80), firm: text(`people[${i}].firm`, o.firm, 160),
        email, phone, source: text(`people[${i}].source`, o.source), contactId: okLeadId(o.contactId) ? String(o.contactId) : "" };
    }).filter((p) => p.name || p.email || p.phone),
    architectId: okLeadId(d.architectId) ? String(d.architectId) : "",
    contactIds: ids(d.contactIds, LIMITS.contacts),
    ownsLot: d.ownsLot === true, budgetFits: d.budgetFits === true, startsSoon: d.startsSoon === true, hasArchitect: d.hasArchitect === true,
    nextStep: text("nextStep", d.nextStep, LIMITS.long),
    nextDate,
    owner: text("owner", d.owner, 60),
    evidence: arr(d.evidence).slice(0, LIMITS.evidence).map((e, i) => {
      const o = obj(e), url = cleanUrl(o.url);
      if (o.url != null && String(o.url).trim() && !url) errors.push(`evidence[${i}]: must be a plain https web address`);
      return { url: url ?? "", label: text(`evidence[${i}].label`, o.label, 120) };
    }).filter((e) => e.url),
    timeline: cleanLines(d.timeline, text, errors),
    dupes: ids(d.dupes, LIMITS.dupes),
    notion: notionRef(d.notion),
    closedAt,
    origin: who.origin, updatedAt: who.now, updatedBy: str(who.name, 120),
  };
  if (lead.architectId && !lead.contactIds.includes(lead.architectId)) lead.contactIds = [lead.architectId, ...lead.contactIds].slice(0, LIMITS.contacts);
  return { lead, errors };
}

/** Checks and cleans one contact (architect, planner, agent, lender…). */
export function cleanContact(input: unknown, who: Who, c3: C3Check): { contact: LeadContact; errors: string[] } {
  const d = obj(input), errors: string[] = [];
  const text = checker(c3, errors);
  const name = text("name", d.name, LIMITS.title);
  if (!name) errors.push("name: required");
  const nextDate = d.nextDate == null || d.nextDate === "" ? "" : okDate(d.nextDate) ? String(d.nextDate) : (errors.push("nextDate: use YYYY-MM-DD"), "");
  let website = "";
  if (d.website != null && String(d.website).trim()) { const u = cleanUrl(d.website); if (!u) errors.push("website: must be a plain https web address"); else website = u; }
  const contact: LeadContact = {
    name,
    kind: (CONTACT_KINDS as readonly string[]).includes(String(d.kind)) ? (d.kind as ContactKind) : "other",
    firm: text("firm", d.firm, 200),
    emails: arr(d.emails).slice(0, LIMITS.emails).map((e, i) => {
      const o = obj(e), address = str(o.address, 200);
      if (address && !EMAIL.test(address)) errors.push(`emails[${i}]: "${address}" is not an email address`);
      return { address, source: text(`emails[${i}].source`, o.source) };
    }).filter((e) => e.address),
    phones: arr(d.phones).slice(0, LIMITS.phones).map((p, i) => {
      const o = obj(p), number = str(o.number, 40);
      if (number && (!PHONE.test(number) || number.replace(/\D/g, "").length < 7)) errors.push(`phones[${i}]: "${number}" is not a phone number`);
      return { label: text(`phones[${i}].label`, o.label, 40), number, source: text(`phones[${i}].source`, o.source) };
    }).filter((p) => p.number),
    website,
    notes: text("notes", d.notes, LIMITS.notes),
    nextStep: text("nextStep", d.nextStep, LIMITS.long),
    nextDate,
    owner: text("owner", d.owner, 60),
    timeline: cleanLines(d.timeline, text, errors),
    notion: notionRef(d.notion),
    origin: who.origin, updatedAt: who.now, updatedBy: str(who.name, 120),
  };
  return { contact, errors };
}

/** Today's date (YYYY-MM-DD) in Denver, where the company works. */
export const denverToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/**
 * Moves a lead to a stage: one dated timeline line ("New → Meeting"), closedAt set when it closes (Won / Lost / Not a
 * fit; the 2-year rule in DATA-MAP §8ar counts from it) and cleared when it opens again. Returns the same lead when the
 * stage doesn't change.
 */
export function withStage(l: Lead, stage: Stage, by: string, today: string): Lead {
  if (l.stage === stage) return l;
  const line: Line = { date: today, kind: "stage", text: `${l.stage} → ${stage}`, by };
  return { ...l, stage, closedAt: isClosed(stage) ? today : "", timeline: [...l.timeline, line].slice(-LIMITS.timeline) };
}
