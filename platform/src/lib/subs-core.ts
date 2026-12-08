// Subcontractors & suppliers directory (owner request 2026-12-09): the rules for one business card, shared by the
// page's save route (src/app/api/hub/subs/route.ts) and the import script (scripts/subs-import.mjs, which loads this
// file directly with Node's type stripping, so: no imports here and only erasable TypeScript).
//
// Storage: hub_docs subs/<id> (website only, never synced to the Projects app). Business contact info only (C2):
// company name, trade, business phones / emails / addresses / website, the contact person printed on their paperwork,
// and the projects we used them on. Never C3: no tax IDs / W-9 numbers, SSNs, bank or routing numbers, insurance
// policy numbers (platform/CLAUDE.md, docs/SECURITY-PRIVACY-PLAYBOOK.md). A value that looks like one is refused.
// Every phone, email, address, website and contact carries where it came from (invoice, email, web page).
// EAS Framing is Ultra's own payroll crew (owner rule, CLAUDE.md): it is only ever listed under "Our crew".

export const SUBS_COLL = "subs";
export const SUB_GROUPS = ["sub", "supplier", "pro", "agency", "crew"] as const;
export type SubGroup = (typeof SUB_GROUPS)[number];
export type SubPhone = { label: string; number: string; source: string };
export type SubEmail = { address: string; source: string };
export type SubAddress = { label: string; text: string; source: string };
export type SubContact = { name: string; role: string; source: string };
export type Sub = {
  name: string; aliases: string[]; group: SubGroup; trade: string;
  phones: SubPhone[]; emails: SubEmail[]; addresses: SubAddress[];
  website: { url: string; source: string } | null;
  contacts: SubContact[]; projects: string[]; notes: string;
  rev: number; origin: "import" | "staff"; updatedAt: string; updatedBy: string;
};

export const LIMITS = { name: 200, text: 300, notes: 2000, phones: 6, emails: 6, addresses: 4, contacts: 8, projects: 60, aliases: 10 };
const ID_SEG = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
export const okSubId = (id: unknown): id is string => typeof id === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/.test(id);
export const isEas = (name: unknown) => /^\s*eas(\s|$|\b)/i.test(String(name ?? ""));

/** A short id from the company name ("Diaz Tile" → "diaz-tile"). */
export function subSlug(name: string) {
  const s = String(name).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  return s || "business";
}

// ---- C3 guard: words and number shapes that mean a value is not business contact info ----
const C3_WORDS = /\b(ssn|social\s*security|ein|fein|tin|itin|tax\s*(id|payer)|taxpayer|w-?9|routing|aba|swift|iban|acct|account\s*(no|num|number|#)|bank\s*account|policy\s*(no|num|number|#)|certificate\s*(no|num|number|#)|driver'?s?\s*licen[cs]e)\b/i;
const C3_SHAPES = [/\b\d{3}-\d{2}-\d{4}\b/, /\b\d{2}-\d{7}\b/, /\d{9,}/];
/** Why this text can't be stored (C3-looking), or null. Phone numbers are checked separately (they have 10+ digits). */
// Sources may name a long invoice or message number ("inv 161692087"), so there only the words and the SSN / EIN shapes count.
export function c3Reason(v: string, isSource = false): string | null {
  if (C3_WORDS.test(v)) return "looks like tax, bank or insurance information";
  if ((isSource ? C3_SHAPES.slice(0, 2) : C3_SHAPES).some((r) => r.test(v))) return "has a number shaped like a tax ID, SSN or bank account";
  return null;
}

const str = (v: unknown, max: number) => (v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const PHONE = /^\+?[0-9().\-\s]{7,24}(\s*(x|ext\.?)\s*\d{1,6})?$/i;
const EMAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,24}$/;
/** https only (an address typed without a scheme gets https://); null if it isn't a plain web address. */
export function cleanUrl(v: unknown): string | null {
  let u = str(v, 300);
  if (!u) return null;
  if (/^http:\/\//i.test(u)) u = "https://" + u.slice(7);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u.replace(/^\/+/, "");
  if (!/^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,24}(:\d{1,5})?([/?#][^\s"'<>\\`]*)?$/i.test(u)) return null;
  return u;
}

/**
 * Checks and cleans one card. Unknown keys are dropped; text is trimmed and capped. Returns the errors that stop a save
 * (no name, a C3-looking value, a bad phone / email / website, EAS outside "Our crew").
 */
export function cleanSub(input: unknown, who: { name: string; origin: "import" | "staff"; now: string; rev: number }): { sub: Sub; errors: string[] } {
  const d = obj(input), errors: string[] = [];
  const name = str(d.name, LIMITS.name);
  if (!name) errors.push("name: required");
  const group = (SUB_GROUPS as readonly string[]).includes(String(d.group)) ? (d.group as SubGroup) : "sub";
  const text = (where: string, v: unknown, max = LIMITS.text) => {
    const s = str(v, max);
    const why = s ? c3Reason(s, /source$/.test(where)) : null;
    if (why) errors.push(`${where}: ${why}`);
    return s;
  };
  const sub: Sub = {
    name: text("name", name, LIMITS.name),
    aliases: arr(d.aliases).slice(0, LIMITS.aliases).map((a, i) => text(`aliases[${i}]`, a, LIMITS.name)).filter(Boolean),
    group,
    trade: text("trade", d.trade, 80),
    phones: arr(d.phones).slice(0, LIMITS.phones).map((p, i) => {
      const o = obj(p), number = str(o.number, 40);
      if (number && (!PHONE.test(number) || (number.replace(/\D/g, "").length < 7))) errors.push(`phones[${i}]: "${number}" is not a phone number`);
      return { label: text(`phones[${i}].label`, o.label, 40), number, source: text(`phones[${i}].source`, o.source) };
    }).filter((p) => p.number),
    emails: arr(d.emails).slice(0, LIMITS.emails).map((e, i) => {
      const o = obj(e), address = str(o.address, 200);
      if (address && !EMAIL.test(address)) errors.push(`emails[${i}]: "${address}" is not an email address`);
      return { address, source: text(`emails[${i}].source`, o.source) };
    }).filter((e) => e.address),
    addresses: arr(d.addresses).slice(0, LIMITS.addresses).map((a, i) => {
      const o = obj(a);
      return { label: text(`addresses[${i}].label`, o.label, 40), text: text(`addresses[${i}].text`, o.text), source: text(`addresses[${i}].source`, o.source) };
    }).filter((a) => a.text),
    website: null,
    contacts: arr(d.contacts).slice(0, LIMITS.contacts).map((c, i) => {
      const o = obj(c);
      return { name: text(`contacts[${i}].name`, o.name, 120), role: text(`contacts[${i}].role`, o.role, 80), source: text(`contacts[${i}].source`, o.source) };
    }).filter((c) => c.name),
    projects: [...new Set(arr(d.projects).map((p) => str(p, 200)).filter((p) => ID_SEG.test(p) && p !== "." && p !== ".."))].slice(0, LIMITS.projects),
    notes: text("notes", d.notes, LIMITS.notes),
    rev: who.rev, origin: who.origin, updatedAt: who.now, updatedBy: str(who.name, 120),
  };
  const w = obj(d.website);
  if (w.url != null && String(w.url).trim()) {
    const url = cleanUrl(w.url);
    if (!url) errors.push("website: must be a plain https web address");
    else sub.website = { url, source: text("website.source", w.source) };
  }
  if (isEas(sub.name) && sub.group !== "crew") errors.push("EAS Framing is our payroll crew: it can only be listed under Our crew");
  return { sub, errors };
}

/** What still has to be found for a card (shown as "Needs input"). */
export function subMissing(s: Pick<Sub, "phones" | "emails" | "addresses" | "website" | "trade">) {
  const m: string[] = [];
  if (!s.trade) m.push("trade");
  if (!s.phones.length) m.push("phone");
  if (!s.emails.length) m.push("email");
  if (!s.addresses.length) m.push("address");
  if (!s.website) m.push("website");
  return m;
}
