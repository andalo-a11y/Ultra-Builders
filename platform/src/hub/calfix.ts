// Calendar fixes (owner report 2026-12-17, Nick on a phone).
// 1. "Add event" with today highlighted, date set to the 22nd → the event "didn't show up". It was saved with the date
//    from the form, but the calendar stayed on the highlighted day: on a phone the month shows only dots and the day panel
//    lists just the selected day, so it read "Nothing on this day". After a save the calendar now moves to the event's
//    day (and month), so the new event is what you see. Same for an edit that moves an event to another day.
// 2. Fields overlapping in the event form on a phone: Safari draws date / time boxes with its own minimum width, wider
//    than half the screen, so Date ran into Time and Ends into Status. On phones (≤640 px, where the form has two
//    columns) date and time boxes can't be wider than their column, and in the event form Date, Time and Ends each take
//    the full row.
// Test: scripts/rehearsal/calendar.cjs ("phone: an event added for another day shows on that day", "phone: form fields
// don't overlap"). Motion (docs/design/MOTION.md): nothing moves.

const STYLE = `<style>
@media (max-width:640px){
  body .fgrid input[type=date],body .fgrid input[type=time]{-webkit-appearance:none;appearance:none;display:block;width:100%;min-width:0;max-width:100%;min-height:40px}
  body .fgrid input[type=date]::-webkit-date-and-time-value,body .fgrid input[type=time]::-webkit-date-and-time-value{text-align:left}
  body .fgrid label.field:has(#ev-date),body .fgrid label.field:has(#ev-time),body .fgrid label.field:has(#ev-end){grid-column:1/-1}
  body .fgrid label.field{min-width:0}
}
</style>`;
const CSS_FIND = '<section id="v-calendar"';
const SAVE_FIND = 'closeModal(); toast(isNew ? "Event added" : "Event saved"); }';
const SAVE_REPLACE = 'if (out && /^\\d{4}-\\d{2}-\\d{2}$/.test(String(out.date || ""))) { calSel = out.date; calMonth = out.date.slice(0, 7); try { renderCalendar(); } catch (e) {} } ' + SAVE_FIND;   // redraw now: the save's own update has already drawn the old day

export const CALFIX_FIXES = [
  { name: "cal-style", find: CSS_FIND, replace: STYLE + CSS_FIND },
  { name: "cal-jump-after-save", find: SAVE_FIND, replace: SAVE_REPLACE },
];

// all or none: each find text must be on the page exactly once
export function withCalFix(html: string): string {
  if (CALFIX_FIXES.some((f) => html.split(f.find).length - 1 !== 1)) return html;
  return CALFIX_FIXES.reduce((h, f) => h.replace(f.find, () => f.replace), html);
}
