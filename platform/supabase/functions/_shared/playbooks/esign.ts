// E-sign status from email (spec-connectors §2 row 7): DocuSign, Dropbox Sign, Adobe Acrobat Sign notices → a status
// record. Never the signed PDF (signatures are C3 — platform/CLAUDE.md).
// Hardened 2026-12-07 after review: the status comes ONLY from the service's fixed subject prefix (the sender of an
// envelope chooses its title, so "Completed Punch List" inside a title proves nothing); exactly one From address,
// the services' own sending domains only, and the mail provider's SPF/DKIM/DMARC result must pass.
export type SignStatus = "sent" | "viewed" | "signed_by_one" | "completed" | "declined" | "voided" | "expired";
export interface SignEvent { service: "docusign" | "dropbox_sign" | "acrobat_sign"; status: SignStatus; document: string | null; signer: string | null }

const SERVICES: [SignEvent["service"], RegExp][] = [
  ["docusign", /^[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)*docusign\.(?:net|com)$/],
  ["dropbox_sign", /^[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)*(?:hellosign\.com|dropboxsign\.com)$/],
  ["acrobat_sign", /^[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)*(?:echosign\.com|adobesign\.com)$/],
];
// Fixed notice prefixes, anchored. Group 1 = document title (or signer for "X has signed").
const PREFIXES: [SignStatus, RegExp][] = [
  ["completed", /^(?:completed|complete):\s*(.+)$/i],
  ["completed", /^(?:you(?:'ve| have) )?signed and completed:?\s*(.+)$/i],
  ["completed", /^"?(.+?)"? (?:has been|was|is) (?:signed and filed|completed|fully executed)$/i],
  ["voided", /^voided:\s*(.+)$/i],
  ["declined", /^declined:\s*(.+)$/i],
  ["declined", /^"?(.+?)"? (?:was|has been) declined$/i],
  ["expired", /^expired:\s*(.+)$/i],
  ["sent", /^(?:please docusign|please sign|signature requested(?: on)?|you have been sent(?: a document)?|sign(?: request)?):\s*(.+)$/i],
  ["viewed", /^viewed:\s*(.+)$/i],
];
const HAS_SIGNED = /^(.{1,120}?) has signed:?\s*"?(.+?)"?$/i;

/** Pull exactly one address out of a From header; null for lists or junk. */
function oneAddress(from: string): string | null {
  const f = from.replace(/"[^"]*"/g, "").trim();
  if (/[,;]/.test(f)) return null;
  const m = /<([^<>]+)>\s*$/.exec(f);
  const a = (m ? m[1] : f).trim().toLowerCase();
  return /^[^\s@<>]+@[^\s@<>]+$/.test(a) ? a : null;
}

export function classifySignEmail(from: string, subject: string, auth: { pass: boolean }): SignEvent | null {
  if (!auth?.pass) return null; // spoofed From is common; trust only mail the provider authenticated
  const addr = oneAddress(from);
  const svc = addr ? SERVICES.find(([, re]) => re.test(addr))?.[0] : undefined;
  if (!svc) return null;
  const subj = subject.replace(/^(?:re|fw|fwd):\s*/i, "").trim().slice(0, 300);
  const hs = HAS_SIGNED.exec(subj);
  if (hs) return { service: svc, status: "signed_by_one", document: hs[2].trim().slice(0, 200), signer: hs[1].trim() };
  for (const [status, re] of PREFIXES) {
    const m = re.exec(subj);
    if (m) return { service: svc, status, document: m[1].trim().slice(0, 200), signer: null };
  }
  return null;
}
