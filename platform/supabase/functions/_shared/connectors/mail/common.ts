import type { Addr, MailAttachmentMeta } from "./types.ts";

/** "Name <a@b.c>" → Addr. Header text is untrusted: trimmed, length-capped, control characters removed. */
export function parseAddr(v: string | null | undefined): Addr | null {
  if (!v) return null;
  const clean = v.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 500).trim();
  const m = clean.match(/^\s*"?([^"<]*?)"?\s*<([^<>\s]+@[^<>\s]+)>\s*$/);
  if (m) return { name: m[1].trim() || null, address: m[2].toLowerCase() };
  const a = clean.match(/[^\s<>",;]+@[^\s<>",;]+/);
  return a ? { name: null, address: a[0].toLowerCase() } : null;
}

export function parseAddrList(v: string | null | undefined): Addr[] {
  if (!v) return [];
  // split on commas that are not inside quotes
  const parts = v.match(/("[^"]*"|[^,])+/g) ?? [];
  return parts.map((p) => parseAddr(p)).filter((a): a is Addr => !!a).slice(0, 100);
}

export const cleanText = (s: string | null | undefined, max: number) => (s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

/** Skip signature logos and tracking images: inline images, or small images named like image001.png (RUNBOOK RULE #1.1). */
export function worthOpening(a: MailAttachmentMeta): boolean {
  if (a.kind === "item") return true;            // attached email: open it
  if (a.kind === "link") return true;            // cloud link: try to fetch, else "couldn't read"
  const img = /^image\//.test(a.mimeType) || /\.(png|jpe?g|gif|bmp|heic)$/i.test(a.filename);
  if (a.kind === "inline" && img) return false;
  if (img && a.sizeBytes < 50_000 && /^image\d{3}\.(png|jpe?g|gif)$/i.test(a.filename)) return false;
  if (/\.(ics|vcf|p7s|asc|sig)$/i.test(a.filename)) return false;
  return true;
}

/** Was this message sent to the accounting intake address? (forwarded-to-intake rule) */
export function sentToIntake(to: Addr[], cc: Addr[], intake: string | null): boolean {
  if (!intake) return false;
  const i = intake.toLowerCase();
  return [...to, ...cc].some((a) => a.address === i);
}

/** Did the receiving mail provider authenticate the sender (DMARC pass, aligned with the From domain)?
 *  Only the TOPMOST Authentication-Results header counts: it is the one the receiving provider added. Headers lower
 *  down can be written by the sender. null = no header (unknown → treated as not passed by callers that need it). */
export function senderAuthPassed(authResults: string[], fromAddress: string | null | undefined): boolean | null {
  const top = authResults[0];
  if (!top) return null;
  const v = top.toLowerCase();
  if (!/\bdmarc=pass\b/.test(v)) return false;
  const hf = /\bheader\.from=([a-z0-9.-]+)/.exec(v)?.[1];
  const dom = (fromAddress ?? "").toLowerCase().split("@")[1];
  return !!dom && (!hf || hf === dom);
}
