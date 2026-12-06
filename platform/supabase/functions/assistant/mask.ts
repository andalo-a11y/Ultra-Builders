// C3 data (bank account and routing numbers, card numbers, SSNs, tax IDs) is masked before ANY text is sent to the
// AI model (security playbook Phase 0.3; plan-assistant-phase1 §3). Invoice and check numbers stay readable: only
// numbers next to banking/tax words, or in SSN/EIN/card shapes, are masked.
const KEYWORD = /\b(routing|aba|account|acct|a\/c|iban|swift|bic|ssn|social security|ein|tin|tax ?id|taxpayer|federal tax|fein|wire to|ach to)\b[^0-9\n]{0,30}([0-9][0-9 -]{3,30}[0-9])/gi;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
const EIN = /\b\d{2}-\d{7}\b/g;
const CARD = /\b(?:\d{4}[ -]?){3}\d{4}\b/g;

const hide = (digits: string) => {
  const d = digits.replace(/\D/g, "");
  return d.length <= 4 ? "****" : "*".repeat(Math.min(d.length - 4, 12)) + d.slice(-4);
};

export function maskC3(text: string): string {
  if (!text) return text;
  return text
    .slice(0, 2_000_000)
    .replace(KEYWORD, (m, _k, num) => m.replace(num, hide(num)))
    .replace(SSN, (m) => hide(m))
    .replace(EIN, (m) => hide(m))
    .replace(CARD, (m) => hide(m));
}
