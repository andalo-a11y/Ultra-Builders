// Pay-online links: only real https hrefs on pay-button text, never guessed, never tracking/unsubscribe links,
// and nothing that could send someone to a look-alike site (spec §8 "Pay-link safety").
// Hardened 2026-12-07 after review: linear anchor scan (no slow regex on huge emails), exact attribute names,
// every domain in the visible text checked, two-level country suffixes (co.uk), all HTML entities decoded,
// private host names rejected, and a trust level: only known payment services or the sender's own site get a
// "Pay online" button; anything else is shown with a warning (business-email-compromise protection).

const PAY_TEXT = /\b(view (and|&) pay|pay (now|online|invoice|your invoice|bill)|make a payment|pay here|pay securely|view the invoice online)\b/i;
const NOT_PAY = /\b(unsubscribe|view details|privacy|manage preferences|tracking)\b/i;
const MAX_HTML = 512 * 1024;

/** Sites that run payments for many vendors. A link here is trusted whoever sent the email. */
export const PAYMENT_SITES = new Set([
  "intuit.com", "quickbooks.com", "bill.com", "stripe.com", "squareup.com", "square.link", "paypal.com", "melio.com",
  "meliopayments.com", "billtrust.com", "paymentus.com", "invoicecloud.com", "authorize.net", "plastiq.com",
  "versapay.com", "freshbooks.com", "xero.com", "zoho.com", "invoice2go.com", "jobber.com", "servicetitan.com",
  "housecallpro.com", "buildertrend.net", "procore.com", "corpay.com", "avidxchange.com", "paystand.com",
]);

export type LinkTrust = "payment_service" | "sender_site" | "unverified";
export interface LinkCheck { ok: boolean; url: string | null; host: string | null; reasons: string[]; trust: LinkTrust }

const TWO_LEVEL = /^(co|com|org|net|gov|ac|edu|ltd|plc|nom|or|ne|go)\.[a-z]{2}$/;
/** Registrable domain (eTLD+1), close enough without a full public-suffix list. */
export function siteOf(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, "").replace(/^www\./, "").split(".");
  const last2 = parts.slice(-2).join(".");
  return TWO_LEVEL.test(last2) && parts.length >= 3 ? parts.slice(-3).join(".") : last2;
}

const PRIVATE_TLD = /\.(local|localhost|internal|lan|home|corp|intranet|test|example|invalid|arpa)$/;

/** Is this URL safe to show as a "Pay online" button? `senderDomain` = the From address's domain, if known. */
export function checkPayUrl(raw: string, visibleText = "", senderDomain: string | null = null): LinkCheck {
  const reasons: string[] = [];
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { ok: false, url: null, host: null, reasons: ["not a valid link"], trust: "unverified" }; }
  if (u.protocol !== "https:") reasons.push(`not https (${u.protocol.replace(":", "")})`);
  if (u.username || u.password) reasons.push("hides the real site behind a user name");
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) reasons.push("points at a bare IP address");
  if (host.split(".").some((p) => p.startsWith("xn--"))) reasons.push("look-alike characters in the site name");
  if (!host.includes(".") || PRIVATE_TLD.test(host) || !/\.[a-z]{2,}$/.test(host)) reasons.push("not a public site");
  // Visible text that names a different site than the link actually opens (classic phishing): check EVERY domain shown.
  const text = decode(visibleText);
  if (/&[a-z][a-z0-9]*;/i.test(text)) reasons.push("odd characters in the link text");
  for (const m of text.matchAll(/\b((?:[a-z0-9-]+\.)+[a-z]{2,})\b/gi)) {
    const shown = m[1].toLowerCase();
    if (/^\d+(\.\d+)*$/.test(shown)) continue;
    if (siteOf(shown) !== siteOf(host)) { reasons.push(`text says ${shown} but opens ${host}`); break; }
  }
  const site = siteOf(host);
  const trust: LinkTrust = PAYMENT_SITES.has(site) ? "payment_service"
    : senderDomain && siteOf(senderDomain) === site ? "sender_site" : "unverified";
  return { ok: reasons.length === 0, url: reasons.length ? null : u.toString(), host, reasons, trust };
}

/** Pull pay links out of email HTML: anchors whose text (or aria-label/title) reads like a pay button. Linear time. */
export function extractPayLinks(html: string, senderDomain: string | null = null): { url: string; text: string; check: LinkCheck }[] {
  const out: { url: string; text: string; check: LinkCheck }[] = [];
  const src = html.length > MAX_HTML ? html.slice(0, MAX_HTML) : html;
  const low = src.toLowerCase();
  let pos = 0, nextClose = -2;
  while (out.length < 50) {
    const start = low.indexOf("<a", pos);
    if (start < 0) break;
    const c = low.charCodeAt(start + 2);
    if (!(c === 32 || c === 9 || c === 10 || c === 13 || c === 62 || c === 47)) { pos = start + 2; continue; } // <abbr>, <area>
    const tagEnd = endOfTag(src, start + 2);
    if (tagEnd < 0) break;
    if (nextClose !== -1 && nextClose < tagEnd) nextClose = low.indexOf("</a", tagEnd);
    if (nextClose < 0) break; // no closing tag anywhere after this point: nothing more to read
    const attrs = parseAttrs(src.slice(start + 2, tagEnd));
    const inner = src.slice(tagEnd + 1, nextClose);
    pos = nextClose + 3;
    const href = attrs.get("href");
    if (!href) continue;
    const text = decode((inner.replace(/<[^>]*>/g, " ") + " " + (attrs.get("aria-label") ?? "") + " " + (attrs.get("title") ?? ""))
      .replace(/\s+/g, " ").trim());
    if (!PAY_TEXT.test(text) || NOT_PAY.test(text)) continue;
    out.push({ url: href, text, check: checkPayUrl(decode(href), text, senderDomain) });
  }
  return out;
}

/** The pay link to store: from the NEWEST email (links expire, spec R90); trusted links first. */
export function bestPayLink(emails: { receivedAt: string; html: string; from?: string | null }[]): { url: string; trust: LinkTrust } | null {
  const sorted = [...emails].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  for (const e of sorted) {
    const dom = e.from?.split("@")[1]?.replace(/>.*$/, "").trim() || null;
    const ok = extractPayLinks(e.html, dom).filter((l) => l.check.ok);
    const best = ok.find((l) => l.check.trust !== "unverified") ?? ok[0];
    if (best) return { url: best.check.url!, trust: best.check.trust };
  }
  return null;
}

/** Index of the '>' that ends a tag starting at i, skipping quoted attribute values. -1 if none. */
function endOfTag(s: string, i: number): number {
  let q = "";
  for (; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === q) q = ""; }
    else if (ch === '"' || ch === "'") q = ch;
    else if (ch === ">") return i;
  }
  return -1;
}

/** name → value for exact attribute names (so data-href never stands in for href). First occurrence wins. */
function parseAttrs(s: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const name = m[1].toLowerCase();
    if (!out.has(name)) out.set(name, m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", period: ".", sol: "/", colon: ":", commat: "@",
  hyphen: "-", dash: "-", lowbar: "_", num: "#", percnt: "%", quest: "?", equals: "=", plus: "+", comma: ",",
  semi: ";", excl: "!", ndash: "-", mdash: "-", shy: "", zwj: "", zwnj: "",
};
function decode(s: string): string {
  return s
    .replace(/&#x([0-9a-f]{1,6});?/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d{1,7});?/g, (_, d) => safeChar(Number(d)))
    .replace(/&([a-z][a-z0-9]*);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .replace(/[​-‏⁠﻿]/g, "");
}
const safeChar = (n: number) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "");
