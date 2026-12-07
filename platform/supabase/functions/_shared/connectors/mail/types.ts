// Provider-neutral mail shapes (research/playbooks/04 §7.3). Gmail, Microsoft Graph and the forwarding address all
// produce these; playbooks only ever see these. Bodies are read in memory and never stored by default.
import type { FolderRole } from "../../playbooks/types.ts";
export type { FolderRole };

export interface Addr { name: string | null; address: string }

export interface MailAttachmentMeta {
  providerAttachmentId: string; filename: string; mimeType: string; sizeBytes: number;
  kind: "file" | "inline" | "item" | "link"; linkUrl?: string;
}

export interface MailMessageMeta {
  provider: "gmail" | "graph" | "forward";
  providerMessageId: string;
  internetMessageId: string | null;   // dedupe across mailboxes and forwards
  threadKey: string | null;
  folderRole: FolderRole;
  from: Addr | null; to: Addr[]; cc: Addr[];
  subject: string; snippet: string;   // snippet ≤ 200 chars
  receivedAt: string;                 // ISO
  attachments: MailAttachmentMeta[];
  webLink: string | null;
  senderAuth?: boolean | null;        // DMARC pass aligned with From, from the provider's own header (common.senderAuthPassed)
}

/** What a playbook asks of any mail provider. Read-only (drafts come later, behind their own capability). */
export interface MailSource {
  provider: MailMessageMeta["provider"];
  search(sweep: Sweep, sinceIso: string, pageToken?: string): Promise<{ items: MailMessageMeta[]; next?: string }>;
  getBodyHtml(providerMessageId: string): Promise<string>;
  getAttachment(providerMessageId: string, att: MailAttachmentMeta): Promise<Uint8Array>;
}

/** Sweeps are meanings, translated per provider (spec-playbook-unpaid-bills §2). */
export type Sweep = "invoices" | "pay_apps" | "pdf_attachments" | "intake_forwards" | "confirmations";
