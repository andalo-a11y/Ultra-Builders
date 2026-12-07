// Connector registry (spec-connectors §1, §4): playbooks ask for capabilities, never vendors; this picks the company's
// healthy connection for each capability and turns connection state into plain-words health for the Settings page.
export type Capability = "mail.read" | "mail.draft" | "accounting.read" | "files.read" | "files.write" | "files.watch"
  | "calendar.read" | "calendar.write" | "notes.read" | "sign.status" | "notify.post" | "sms.send" | "photos.read" | "records.read";
export type Provider = "gmail" | "outlook" | "forwarding" | "qbo" | "xero" | "dropbox" | "gdrive" | "onedrive" | "gcal" | "outlook_cal"
  | "notion" | "slack" | "teams" | "docusign" | "dropbox_sign" | "acrobat_sign" | "twilio" | "companycam" | "airtable" | "box";

export const PROVIDERS: Record<Provider, { label: string; caps: Capability[]; idleExpiryDays?: number; renewEveryDays?: number }> = {
  gmail: { label: "Gmail", caps: ["mail.read", "mail.draft", "sign.status"] },
  outlook: { label: "Outlook", caps: ["mail.read", "mail.draft", "sign.status"], idleExpiryDays: 90, renewEveryDays: 6 },
  forwarding: { label: "Forwarding address", caps: ["mail.read", "sign.status"] },
  qbo: { label: "QuickBooks", caps: ["accounting.read"] },
  xero: { label: "Xero", caps: ["accounting.read"], idleExpiryDays: 60 },
  dropbox: { label: "Dropbox", caps: ["files.read", "files.write", "files.watch", "photos.read"] },
  gdrive: { label: "Google Drive", caps: ["files.read", "files.write", "photos.read"] },
  onedrive: { label: "OneDrive / SharePoint", caps: ["files.read", "files.write", "files.watch", "photos.read"], idleExpiryDays: 90 },
  gcal: { label: "Google Calendar", caps: ["calendar.read", "calendar.write"] },
  outlook_cal: { label: "Outlook Calendar", caps: ["calendar.read", "calendar.write"], idleExpiryDays: 90, renewEveryDays: 2 },
  notion: { label: "Notion", caps: ["notes.read"] },
  slack: { label: "Slack", caps: ["notify.post"] },
  teams: { label: "Microsoft Teams", caps: ["notify.post"] },
  docusign: { label: "DocuSign", caps: ["sign.status"] },
  dropbox_sign: { label: "Dropbox Sign", caps: ["sign.status"] },
  acrobat_sign: { label: "Adobe Acrobat Sign", caps: ["sign.status"], idleExpiryDays: 60 },
  twilio: { label: "Text messages", caps: ["sms.send"] },
  companycam: { label: "CompanyCam", caps: ["photos.read"] },
  airtable: { label: "Airtable", caps: ["records.read"], idleExpiryDays: 60, renewEveryDays: 6 },
  box: { label: "Box", caps: ["files.read", "files.write"], idleExpiryDays: 60 },
};

export interface Connection {
  id: string; provider: Provider; grantedCaps: Capability[]; projectIds: string[]; isDefault: boolean;
  status: "ok" | "needs_reauth" | "revoked" | "error" | "paused";
  lastSuccessAt: string | null; lastErrorAt: string | null; lastError: string | null; lastUsedAt: string | null;
  subscriptionExpiresAt?: string | null; connectedAt: string;
}

/** The connection a playbook should use for a capability: healthy, granted, project-linked first, then the default. */
export function pickConnection(conns: Connection[], cap: Capability, projectId: string | null = null): Connection | null {
  const ok = conns.filter((c) => c.status === "ok" && c.grantedCaps.includes(cap) && PROVIDERS[c.provider]?.caps.includes(cap));
  return (projectId ? ok.find((c) => c.projectIds.includes(projectId)) : undefined)
    ?? ok.find((c) => c.isDefault) ?? (ok.length === 1 ? ok[0] : ok.sort((a, b) => a.connectedAt.localeCompare(b.connectedAt))[0]) ?? null;
}

/** What a playbook needs but the company hasn't connected → setup cards (never a failure). */
export function missingCaps(conns: Connection[], needs: Capability[]): { cap: Capability; offer: string[] }[] {
  return needs.filter((cap) => !pickConnection(conns, cap)).map((cap) => ({
    cap, offer: (Object.keys(PROVIDERS) as Provider[]).filter((p) => PROVIDERS[p].caps.includes(cap)).map((p) => PROVIDERS[p].label),
  }));
}

export type Dot = "green" | "amber" | "red";
export interface Health { dot: Dot; text: string; action: "reconnect" | "renew" | null; key: string }
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
const md = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Plain words for the Settings card and the morning brief. One key per problem so it's announced once. */
export function health(c: Connection, now: string, usedFor: string): Health {
  const label = PROVIDERS[c.provider]?.label ?? c.provider;
  if (c.status === "revoked" || c.status === "needs_reauth")
    return { dot: "red", text: `${label} needs you to sign in again${c.lastErrorAt ? ` (disconnected ${md(c.lastErrorAt)})` : ""}. Paused: ${usedFor}.`, action: "reconnect", key: `${c.id}:reauth:${c.lastErrorAt ?? ""}` };
  if (c.status === "error" && c.lastErrorAt && (!c.lastSuccessAt || c.lastErrorAt > c.lastSuccessAt) && days(c.lastSuccessAt ?? c.connectedAt, now) > 1)
    return { dot: "red", text: `${label} hasn't worked since ${md(c.lastSuccessAt ?? c.connectedAt)}. Might be missing things: ${usedFor}.`, action: "reconnect", key: `${c.id}:error:${(c.lastSuccessAt ?? "").slice(0, 10)}` };
  const idle = PROVIDERS[c.provider]?.idleExpiryDays;
  if (idle && c.lastUsedAt && days(c.lastUsedAt, now) > idle - 7)
    return { dot: "amber", text: `${label} will sign out soon if it isn't used. It will be refreshed automatically tonight.`, action: "renew", key: `${c.id}:idle` };
  if (c.subscriptionExpiresAt && days(now, c.subscriptionExpiresAt) < 1)
    return { dot: "amber", text: `${label} updates need renewing; this happens automatically.`, action: "renew", key: `${c.id}:sub` };
  if (c.status === "paused") return { dot: "amber", text: `${label} is paused.`, action: null, key: `${c.id}:paused` };
  return { dot: "green", text: `${label} · last checked ${c.lastSuccessAt ? md(c.lastSuccessAt) : "never"}`, action: null, key: `${c.id}:ok` };
}
