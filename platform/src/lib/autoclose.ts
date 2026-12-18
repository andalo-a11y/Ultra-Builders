// When the database closes a shift left open (private.time_sweep + private.cutoff_of, migrations 0008/0009): 6 pm
// America/Denver on the day the shift started, or 12 h after the start when it started at or after 6 pm, and never
// more than 12 h. Kept in step with that SQL; standalone (no imports) so it can be tested with plain node.
const TZ = "America/Denver";
const fmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const parts = (ms: number) => Object.fromEntries(fmt.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
// minutes Denver is ahead of UTC at that moment (-420 winter, -360 summer)
const offsetMin = (ms: number) => { const p = parts(ms); return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 60000; };
/** 6 pm Denver on the Denver calendar day of `ms`. */
export function sixPmOf(ms: number): number {
  const p = parts(ms), guess = Date.UTC(+p.year, +p.month - 1, +p.day, 18, 0);
  let r = guess - offsetMin(guess) * 60000; r = guess - offsetMin(r) * 60000; return r;
}
export function autoCloseAt(clockIn: string): number {
  const t = Date.parse(clockIn), cut = sixPmOf(t), twelve = t + 12 * 3600_000;
  return Math.min(cut > t ? cut : twelve, twelve);
}
/** Due, or within 2 minutes of it (a web server clock a little behind the database's): the sweep may close it now. */
export const autoCloseDue = (clockIn: string, now = Date.now()) => now >= autoCloseAt(clockIn) - 120_000;

/**
 * Whether the clock may show a shift's status as settled (codex R3-04). The sweep is the only thing that closes a shift
 * left open past its auto-close time; if it failed (after one retry), a shift that is due may still read as open
 * although the database would close it, so its status is shown as unconfirmed with Try again, never as plain "clocked
 * in". Shifts not yet due are unaffected by a failed sweep. The crew list is unconfirmed when it could not be read
 * (or read again after the sweep), or when the sweep failed and a crew shift is due.
 */
export function clockUnsure(r: { sweepFailed: boolean; mineOpen: string[]; crewOpen: string[]; crewReadFailed: boolean; now?: number }): { me: boolean; crew: boolean } {
  const now = r.now ?? Date.now(), due = (c: string) => autoCloseDue(c, now);
  return { me: r.sweepFailed && r.mineOpen.some(due), crew: r.crewReadFailed || (r.sweepFailed && r.crewOpen.some(due)) };
}
