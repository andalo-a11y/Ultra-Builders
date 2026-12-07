// Money is handled as whole cents (integers). Never floats for arithmetic, never a made-up value:
// anything that can't be read exactly returns null and the caller must treat it as "Needs input".

/** Parse "$1,234.50", "1234.5", "-$12", "(12.00)" or a number into cents. Returns null if not an exact amount. */
export function toCents(v: unknown): number | null {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return null;
    const c = Math.round(v * 100);
    if (!Number.isSafeInteger(c)) return null;
    return Math.abs(c / 100 - v) < 1e-9 ? c : null; // more than 2 decimals → not exact
  }
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (!s) return null;
  // Exactly one way of saying "negative": (12.00), -$12 or $-12. Two markers ("-$-12", "(-12)") is not an amount.
  let neg = false, marks = 0;
  if (/^\(.*\)$/.test(s)) { neg = true; marks++; s = s.slice(1, -1).trim(); }
  if (s.startsWith("-")) { neg = true; marks++; s = s.slice(1).trim(); }
  s = s.replace(/^(USD|US\$|\$)\s*/i, "");
  if (s.startsWith("-")) { neg = true; marks++; s = s.slice(1).trim(); }
  if (marks > 1) return null;
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.replace(/,/g, "").split(".");
  const cents = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return neg ? -cents : cents;
}

export function fmtCents(c: number): string {
  const neg = c < 0;
  const a = Math.abs(c);
  const s = `$${Math.floor(a / 100).toLocaleString("en-US")}.${String(a % 100).padStart(2, "0")}`;
  return neg ? `-${s}` : s;
}

export function sumCents(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}
