// Slack and Microsoft Teams notices (spec-connectors §2 row 10): posting only, through a webhook URL the company pastes.
// Security: the URL must be a real Slack/Teams/Power Automate webhook host (no server-side request to anywhere else),
// text is escaped so a vendor name can't ping @channel or inject links/formatting, and messages are short.
export type ChatKind = "slack" | "teams";

/** Accept only provider webhook hosts over https. Returns the kind, or null. */
export function checkWebhookUrl(raw: string): ChatKind | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const h = u.hostname.toLowerCase();
  if (h === "hooks.slack.com" && /^\/(services|workflows|triggers)\/[A-Za-z0-9/_-]+$/.test(u.pathname)) return "slack";
  if (/\.webhook\.office\.com$/.test(h) || /^prod-\d+\.[a-z0-9]+\.logic\.azure\.com$/.test(h) || /\.environment\.api\.powerplatform\.com$/.test(h)) return "teams";
  return null;
}

/** Slack mrkdwn: escape &, <, >; break @channel/@here/@everyone so nobody gets paged by a vendor name. */
export function slackEscape(t: string): string {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/@(channel|here|everyone)\b/gi, "@​$1").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}
/** Teams text (markdown subset): escape the characters that make links/formatting, break @mentions. */
export function teamsEscape(t: string): string {
  return t.replace(/[\\`*_{}\[\]()#+!|<>]/g, (c) => "\\" + c).replace(/@/g, "@​").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}

export interface Notice { title: string; lines: string[]; link?: string | null } // link = our own app page only

export function buildChatPayload(kind: ChatKind, n: Notice, appOrigin: string): unknown {
  const lines = n.lines.slice(0, 15).map((l) => l.slice(0, 300));
  const link = n.link && n.link.startsWith(appOrigin + "/") ? n.link : null;
  if (kind === "slack") {
    const body = [`*${slackEscape(n.title.slice(0, 150))}*`, ...lines.map((l) => `• ${slackEscape(l)}`)].join("\n");
    return { text: slackEscape(n.title.slice(0, 150)), blocks: [{ type: "section", text: { type: "mrkdwn", text: body.slice(0, 2900) } },
      ...(link ? [{ type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: "Open" }, url: link }] }] : [])],
      unfurl_links: false, unfurl_media: false };
  }
  return { type: "message", attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", content: {
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4",
    body: [{ type: "TextBlock", text: teamsEscape(n.title.slice(0, 150)), weight: "Bolder", wrap: true },
      ...lines.map((l) => ({ type: "TextBlock", text: teamsEscape(l), wrap: true, spacing: "Small" }))],
    actions: link ? [{ type: "Action.OpenUrl", title: "Open", url: link }] : [] } }] };
}
