// C3 data (bank account and routing numbers, card numbers, IBANs, SSNs, tax IDs) is masked before ANY text is sent to
// the AI model (security playbook Phase 0.3; plan-assistant-phase1 §3). Invoice and check numbers stay readable: only
// numbers after banking/tax words, or in SSN/EIN/card/IBAN/routing shapes, are masked.
// Hardened 2026-12-07 after review: labels on the line above the number (PDF tables), "AccountNo:", RTN/DDA/transit/
// beneficiary, dotted groups, AMEX 4-6-5, any 13–19 digit run, IBANs and stand-alone routing numbers (ABA checksum).
const WORDS = "routing|rtn|aba|transit|account(?:\\s*(?:no|num|number|#))?|acct|a\\/c|dda|iban|swift|bic|beneficiary|ssn|social security|ein|tin|tax ?id|taxpayer|federal tax|fein|wire to|ach to|ach";
// up to 60 non-digit characters (newlines included) between the label and the number, but not across an invoice/PO label
const KEYWORD = new RegExp(`\\b(${WORDS})(?![a-z])((?:(?!\\b(?:invoice|inv|po|ref|order|job|check|ck)\\b)[^0-9]){0,60})([0-9][0-9 .\\-]{3,34}[0-9])`, "gi");
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
const EIN = /\b\d{2}-\d{7}\b/g;
const DIGIT_RUN = /\b\d(?:[ -]?\d){12,18}\b/g;            // 13–19 digits, optionally grouped
const IBAN = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g;
const NINE = /\b\d{9}\b/g;

const hide = (digits: string) => {
  const d = digits.replace(/[^0-9A-Za-z]/g, "");
  return d.length <= 4 ? "****" : "*".repeat(Math.min(d.length - 4, 30)) + d.slice(-4);
};

/** US routing number: valid prefix and ABA checksum. */
export function isRouting(d: string): boolean {
  if (!/^\d{9}$/.test(d)) return false;
  const p = Number(d.slice(0, 2));
  if (!((p >= 0 && p <= 12) || (p >= 21 && p <= 32) || (p >= 61 && p <= 72) || p === 80)) return false;
  const n = [...d].map(Number);
  return (3 * (n[0] + n[3] + n[6]) + 7 * (n[1] + n[4] + n[7]) + (n[2] + n[5] + n[8])) % 10 === 0;
}

export function maskC3(text: string): string {
  if (!text) return text;
  return text
    .slice(0, 2_000_000)
    .replace(KEYWORD, (m, _k, _mid, num) => m.slice(0, m.length - num.length) + hide(num))
    .replace(IBAN, (m) => (/\d{2}/.test(m.slice(2, 4)) && m.replace(/ /g, "").length >= 15 ? hide(m) : m))
    .replace(SSN, (m) => hide(m))
    .replace(EIN, (m) => hide(m))
    .replace(DIGIT_RUN, (m) => hide(m)) // any 13–19 digit run: cards (valid or mistyped), long account numbers
    .replace(NINE, (m) => (isRouting(m) ? hide(m) : m));
}
