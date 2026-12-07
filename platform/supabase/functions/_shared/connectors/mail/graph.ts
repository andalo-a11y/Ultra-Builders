// Microsoft Graph (Outlook / Microsoft 365, work and personal accounts) → MailMessageMeta, and the sweeps as KQL.
// Delegated scopes: Mail.Read (+ Mail.Read.Shared for shared mailboxes), offline_access, User.Read. No admin consent
// required by default; publisher verification needed in practice (research/04 §3.2–3.3). Use immutable ids.
import type { FolderRole, MailAttachmentMeta, MailMessageMeta, Sweep } from "./types.ts";
import { cleanText, senderAuthPassed } from "./common.ts";

interface GEmail { emailAddress?: { name?: string; address?: string } }
export interface GraphMessage {
  id: string; internetMessageId?: string; conversationId?: string; subject?: string; bodyPreview?: string;
  from?: GEmail; toRecipients?: GEmail[]; ccRecipients?: GEmail[]; receivedDateTime?: string; parentFolderId?: string;
  webLink?: string; attachments?: GraphAttachment[]; internetMessageHeaders?: { name: string; value: string }[];
}
export interface GraphAttachment { "@odata.type"?: string; id: string; name?: string; contentType?: string; size?: number; isInline?: boolean; sourceUrl?: string }

// Same cleaning as parseAddr: control characters (CR/LF header injection) out, and it must look like an address.
const addr = (e?: GEmail) => {
  const a = (e?.emailAddress?.address ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().toLowerCase().slice(0, 320);
  if (!/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/.test(a)) return null;
  return { name: cleanText(e?.emailAddress?.name, 200) || null, address: a };
};

/** Map folder ids to roles using the mailbox's well-known folders (fetched once per sync). */
export function graphFolder(parentFolderId: string | undefined, wellKnown: Record<string, string>): FolderRole {
  const byId: Record<string, FolderRole> = {};
  for (const [name, id] of Object.entries(wellKnown)) {
    byId[id] = name === "inbox" ? "inbox" : name === "sentitems" ? "sent" : name === "junkemail" ? "junk"
      : name === "deleteditems" ? "trash" : name === "recoverableitemsdeletions" ? "recoverable" : name === "archive" ? "archive" : "other";
  }
  return (parentFolderId && byId[parentFolderId]) || "other";
}

export function normalizeGraph(m: GraphMessage, wellKnown: Record<string, string>): MailMessageMeta {
  const attachments: MailAttachmentMeta[] = (m.attachments ?? []).slice(0, 200).map((a) => {
    const t = a["@odata.type"] ?? "#microsoft.graph.fileAttachment";
    const kind = t.endsWith("referenceAttachment") ? "link" : t.endsWith("itemAttachment") ? "item" : a.isInline ? "inline" : "file";
    return {
      providerAttachmentId: a.id, filename: cleanText(a.name, 255), mimeType: (a.contentType ?? "application/octet-stream").toLowerCase(),
      sizeBytes: a.size ?? 0, kind, ...(kind === "link" && a.sourceUrl ? { linkUrl: a.sourceUrl } : {}),
    } as MailAttachmentMeta;
  });
  return {
    provider: "graph", providerMessageId: m.id, internetMessageId: m.internetMessageId ?? null, threadKey: m.conversationId ?? null,
    folderRole: graphFolder(m.parentFolderId, wellKnown), from: addr(m.from),
    to: (m.toRecipients ?? []).map(addr).filter((a) => !!a).slice(0, 100) as MailMessageMeta["to"],
    cc: (m.ccRecipients ?? []).map(addr).filter((a) => !!a).slice(0, 100) as MailMessageMeta["cc"],
    subject: cleanText(m.subject, 300), snippet: cleanText(m.bodyPreview, 200),
    receivedAt: m.receivedDateTime ?? new Date(0).toISOString(), attachments,
    webLink: m.webLink && /^https:\/\/outlook\.(office|office365|live)\.com\//.test(m.webLink) ? m.webLink : null,
    senderAuth: senderAuthPassed((m.internetMessageHeaders ?? []).filter((x) => x.name.toLowerCase() === "authentication-results").map((x) => x.value), addr(m.from)?.address),
  };
}

/** KQL for /me/mailFolders/{folder}/messages?$search="…". Graph can't combine $search with $filter on date, so the
 *  date window is applied in code; exclusions (e.g. confirmation subjects for the invoices sweep) too. */
export function graphSearch(sweep: Sweep, intake?: string | null): { kql: string; folders: string[] } | null {
  const words = (ws: string[]) => ws.map((w) => (w.includes(" ") ? `\\"${w}\\"` : w)).join(" OR ");
  switch (sweep) {
    case "invoices": return { kql: words(["invoice", "payment request", "view and pay", "balance due", "amount due", "statement"]), folders: ["inbox", "sentitems"] };
    case "pay_apps": return { kql: words(["pay app", "pay application", "payment application", "application for payment", "payment app", "pay request", "progress billing", "requisition", "G702", "G703", "CAP702", "AIA", "draw request"]), folders: ["inbox", "sentitems"] };
    case "pdf_attachments": return { kql: "hasAttachments:true", folders: ["inbox"] };
    case "intake_forwards": return intake ? { kql: `to:${intake.replace(/[^\w@.+-]/g, "")}`, folders: ["sentitems", "inbox"] } : null;
    case "confirmations": return { kql: words(["payment confirmation", "has been paid", "you paid", "payment received", "payment receipt"]), folders: ["inbox", "junkemail", "deleteditems", "recoverableitemsdeletions"] };
  }
}

/** Code-side filter for the invoices sweep (Graph has no "-subject:" operator). */
export const isConfirmationSubject = (subject: string) => /payment confirmation|has been paid/i.test(subject);
