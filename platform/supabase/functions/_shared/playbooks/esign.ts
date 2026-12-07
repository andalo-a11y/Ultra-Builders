// E-sign status from email (spec-connectors §2 row 7): DocuSign, Dropbox Sign, Adobe Acrobat Sign completion/decline
// notices → a status record. Never the signed PDF (signatures are C3 — platform/CLAUDE.md). Sender domain must be the
// real service; a look-alike From with the right subject is ignored.
export type SignStatus = "sent" | "viewed" | "signed_by_one" | "completed" | "declined" | "voided" | "expired";
export interface SignEvent { service: "docusign" | "dropbox_sign" | "acrobat_sign"; status: SignStatus; document: string | null; signer: string | null }

const SERVICES: [SignEvent["service"], RegExp][] = [
  ["docusign", /@(?:[a-z0-9-]+\.)*docusign\.(?:net|com)$/i],
  ["dropbox_sign", /@(?:[a-z0-9-]+\.)*(?:hellosign\.com|dropboxsign\.com|dropbox\.com)$/i],
  ["acrobat_sign", /@(?:[a-z0-9-]+\.)*(?:echosign\.com|adobesign\.com|adobe\.com)$/i],
];
const RULES: [SignStatus, RegExp][] = [
  ["completed", /\b(completed|all parties have signed|has been (?:signed|completed) by all|is signed and filed|fully executed)\b/i],
  ["declined", /\bdeclined\b/i],
  ["voided", /\b(voided|cancell?ed)\b/i],
  ["expired", /\bexpired\b/i],
  ["signed_by_one", /\b(has signed|signed by)\b/i],
  ["viewed", /\b(viewed|opened)\b/i],
  ["sent", /\b(please (?:review|docusign|sign)|sent you a document|signature requested|you have been sent)\b/i],
];

export function classifySignEmail(from: string, subject: string): SignEvent | null {
  const addr = (/<([^>]+)>/.exec(from)?.[1] ?? from).trim();
  const svc = SERVICES.find(([, re]) => re.test(addr))?.[0];
  if (!svc) return null;
  const status = RULES.find(([, re]) => re.test(subject))?.[0];
  if (!status) return null;
  const doc = /(?:Completed|Declined|Voided|Signed|Please (?:DocuSign|sign|review)|You have been sent)\s*:?\s*(.+)$/i.exec(subject)?.[1]?.trim()
    ?? /"([^"]{3,200})"/.exec(subject)?.[1] ?? null;
  const signer = /^(.+?)\s+has signed/i.exec(subject)?.[1]?.trim() ?? null;
  return { service: svc, status, document: doc ? doc.slice(0, 200) : null, signer };
}
