// Pay-online links: only real https hrefs on pay-button text, never guessed, never tracking/unsubscribe links,
// and nothing that could send someone to a look-alike site (spec §8 "Pay-link safety").

const PAY_TEXT = /\b(view (and|&) pay|pay (now|online|invoice|your invoice|bill)|make a payment|pay here|pay securely|view the invoice online)\b/i;
const NOT_PAY = /\b(unsubscribe|view details|privacy|manage preferences|tracking)\b/i;

export interface LinkCheck { ok: boolean; url: string | null; host: string | null; reasons: string[] }

/** Is this URL safe to show as a "Pay online" button? */
export function checkPayUrl(raw: string, visibleText = ""): LinkCheck {
  const reasons: string[] = [];
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { ok: false, url: null, host: null, reasons: ["not a valid link"] }; }
  if (u.protocol !== "https:") reasons.push(`not https (${u.protocol.replace(":", "")})`);
  if (u.username || u.password) reasons.push("hides the real site behind a user name");
  const host = u.hostname.toLowerCase();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) reasons.push("points at a bare IP address");
  if (host.split(".").some((p) => p.startsWith("xn--"))) reasons.push("look-alike characters in the site name");
  if (!host.includes(".")) reasons.push("not a public site");
  // Visible text that names a different site than the link actually opens (classic phishing).
  const shown = visibleText.match(/\b([a-z0-9-]+(\.[a-z0-9-]+)+)\b/i)?.[1]?.toLowerCase();
  if (shown && /\.[a-z]{2,}$/.test(shown) && !sameSite(shown, host)) reasons.push(`text says ${shown} but opens ${host}`);
  return { ok: reasons.length === 0, url: reasons.length ? null : u.toString(), host, reasons };
}

function sameSite(a: string, b: string): boolean {
  const base = (h: string) => h.replace(/^www\./, "").split(".").slice(-2).join(".");
  return base(a) === base(b);
}

/** Pull pay links out of email HTML: anchors whose text (or aria-label/title) reads like a pay button. */
export function extractPayLinks(html: string): { url: string; text: string; check: LinkCheck }[] {
  const out: { url: string; text: string; check: LinkCheck }[] = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < 50) {
    const attrs = m[1];
    const href = attr(attrs, "href");
    if (!href) continue;
    const text = decode((m[2].replace(/<[^>]+>/g, " ") + " " + (attr(attrs, "aria-label") ?? "") + " " + (attr(attrs, "title") ?? ""))
      .replace(/\s+/g, " ").trim());
    if (!PAY_TEXT.test(text) || NOT_PAY.test(text)) continue;
    out.push({ url: href, text, check: checkPayUrl(decode(href), text) });
  }
  return out;
}

/** The pay link to store: the first safe one from the NEWEST email (links expire, spec R90). */
export function bestPayLink(emails: { receivedAt: string; html: string }[]): string | null {
  const sorted = [...emails].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  for (const e of sorted) {
    const ok = extractPayLinks(e.html).find((l) => l.check.ok);
    if (ok) return ok.check.url;
  }
  return null;
}

function attr(attrs: string, name: string): string | null {
  const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[2] ?? m[3] ?? m[4] ?? null) : null;
}

function decode(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}
