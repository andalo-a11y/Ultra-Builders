// Gmail API (users.messages) → MailMessageMeta, and the Unpaid bills sweeps as Gmail queries.
// Scopes: gmail.readonly (restricted scope — Google verification + CASA, research/04 §4). Spam is not readable via API.
import type { FolderRole, MailAttachmentMeta, MailMessageMeta, Sweep } from "./types.ts";
import { cleanText, parseAddr, parseAddrList, senderAuthPassed } from "./common.ts";

interface GPart { partId?: string; mimeType?: string; filename?: string; headers?: { name: string; value: string }[];
  body?: { attachmentId?: string; size?: number; data?: string }; parts?: GPart[] }
export interface GmailMessage { id: string; threadId?: string; labelIds?: string[]; snippet?: string; internalDate?: string; payload?: GPart }

export function gmailFolder(labels: string[] = []): FolderRole {
  if (labels.includes("TRASH")) return "trash";
  if (labels.includes("SPAM")) return "junk";
  if (labels.includes("SENT")) return "sent";
  if (labels.includes("INBOX")) return "inbox";
  if (labels.includes("DRAFT")) return "other";
  return "archive";
}

export function normalizeGmail(m: GmailMessage): MailMessageMeta {
  const headers = m.payload?.headers ?? [];
  const h = (name: string) => headers.find((x) => x.name.toLowerCase() === name.toLowerCase())?.value ?? null;
  const attachments: MailAttachmentMeta[] = [];
  const walk = (p: GPart | undefined, depth = 0) => {
    if (!p || depth > 20 || attachments.length >= 200) return;
    if (p.filename && p.body?.attachmentId) {
      const disp = (p.headers ?? []).find((x) => x.name.toLowerCase() === "content-disposition")?.value ?? "";
      const cid = (p.headers ?? []).some((x) => x.name.toLowerCase() === "content-id");
      attachments.push({
        providerAttachmentId: p.body.attachmentId, filename: cleanText(p.filename, 255), mimeType: (p.mimeType ?? "application/octet-stream").toLowerCase(),
        sizeBytes: p.body.size ?? 0, kind: /inline/i.test(disp) || (cid && !/attachment/i.test(disp)) ? "inline" : p.mimeType === "message/rfc822" ? "item" : "file",
      });
    }
    for (const c of p.parts ?? []) walk(c, depth + 1);
  };
  walk(m.payload);
  const ms = Number(m.internalDate);
  return {
    provider: "gmail", providerMessageId: m.id, internetMessageId: h("Message-ID")?.trim() ?? null, threadKey: m.threadId ?? null,
    folderRole: gmailFolder(m.labelIds), from: parseAddr(h("From")), to: parseAddrList(h("To")), cc: parseAddrList(h("Cc")),
    subject: cleanText(h("Subject"), 300), snippet: cleanText(m.snippet, 200),
    receivedAt: Number.isFinite(ms) ? new Date(ms).toISOString() : new Date(0).toISOString(),
    attachments, webLink: m.threadId ? `https://mail.google.com/mail/#all/${encodeURIComponent(m.threadId)}` : null,
    senderAuth: senderAuthPassed(headers.filter((x) => x.name.toLowerCase() === "authentication-results").map((x) => x.value), parseAddr(h("From"))?.address),
  };
}

const gDate = (iso: string) => iso.slice(0, 10).replace(/-/g, "/");
const quote = (s: string) => `"${s.replace(/["\\]/g, "")}"`;

/** The RUNBOOK queries, verbatim where possible (spec §2). `intake` is the company's accounting intake address. */
export function gmailQuery(sweep: Sweep, sinceIso: string, intake?: string | null): string | null {
  const after = `after:${gDate(sinceIso)}`;
  switch (sweep) {
    case "invoices": return `(invoice OR "payment request" OR "view and pay" OR "balance due" OR "amount due" OR statement) -subject:"payment confirmation" -subject:"has been paid" ${after}`;
    case "pay_apps": return `(("pay app" OR "pay application" OR "payment application" OR "application for payment" OR "payment app" OR "pay request" OR "progress billing" OR requisition OR G702 OR G703 OR CAP702 OR AIA OR "draw request") OR filename:pay OR filename:app OR filename:application OR filename:G702 OR filename:G703 OR filename:draw OR filename:requisition) ${after}`;
    case "pdf_attachments": return `has:attachment filename:pdf -from:me ${after}`;
    case "intake_forwards": return intake ? `to:${quote(intake)} has:attachment ${after}` : null;
    case "confirmations": return `in:anywhere ("payment confirmation" OR "has been paid" OR "you paid" OR "payment received" OR "payment receipt") ${after}`;
  }
}
