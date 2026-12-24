// The Project Hub page variants and the code files the browser keeps (src/app/hub/route.ts, src/app/hub/a/[file]).
// Built once per server process from constants only: nothing here depends on who is asking.
import { HUB_PAGE } from "@/hub/page";
import { NAV_SCRIPT } from "@/hub/nav";
import { LAYOUT_SCRIPT } from "@/hub/layout";
import { SORTABLE_JS } from "@/hub/sortable";
import { BOARD_SCRIPT } from "@/hub/board";
import { ADD_PROJECT_SCRIPT } from "@/hub/addproject";
import { withRfis } from "@/hub/rfis";
import { withCoField } from "@/hub/cofield";
import { withDailyLog, withUpdates } from "@/hub/dailylog";
import { withSelections } from "@/hub/selections";
import { withPlans } from "@/hub/plans";
import { withInspections } from "@/hub/inspections";
import { withBinder } from "@/hub/closeout";
import { withFacts, withFactsHeader } from "@/hub/facts";
import { withStatus } from "@/hub/status";
import { withBudgetLink } from "@/hub/budgetlink";
import { withDocPhone } from "@/hub/docphone";
import { FIT_TABLES_SCRIPT, withFitTables } from "@/hub/fittables";
import { withPhotosCopy } from "@/hub/photoscopy";
import { ATTACH_SCRIPT, withAttachments } from "@/hub/attach";
import { withCalFix } from "@/hub/calfix";
import { withInvites } from "@/hub/invites";
import { withGuests } from "@/hub/guests";
import { SHARE_BUTTON_SCRIPT } from "@/hub/share";
import { PICKER_SCRIPT } from "@/hub/picker";
import { SELECTS_SCRIPT } from "@/hub/selects";
import { ALL_SCRIPT } from "@/hub/allprojects";
import { INVLIST_SCRIPT } from "@/hub/invoicelist";
import { JOBCOST_SCRIPT, withJobCost } from "@/hub/jobcost";
import { ESTIMATOR_TAB_SCRIPT, withEstimator } from "@/hub/estimator";
import { HUB_I18N_SCRIPT } from "@/hub/i18n";
import { ASSISTANT_SCRIPT } from "@/hub/assistant";
import { NOTES_SCRIPT, withNotes } from "@/hub/notes";
import { NEEDS_SCRIPT, withNeeds } from "@/hub/needs";
import { BILLS_LINK_SCRIPT, withBillsLink } from "@/hub/bills";
import { DRAWDRAFT_SCRIPT, withDrawDraft } from "@/hub/drawdraft";
import { TOPBAR_SCRIPT } from "@/hub/topbar";
import { TRANSLATE_SCRIPT } from "@/hub/translate";
import { GUARDS_SCRIPT } from "@/hub/guards";
import { KEEP_SCRIPT, withKeep } from "@/hub/keep";
import { asset, assetFile, splitMain, withSpeed, type HubAsset } from "@/hub/speed";

// The Hub page with the Job Cost tab added (office roles only). null if the artifact changed the
// text the tab hooks into; the Hub then loads without the tab.
// The RFIs tab (all staff) goes in first; null if the artifact changed the text it hooks into (then no RFIs tab).
export const HUB_WITH_RFIS = withRfis(HUB_PAGE);
// "From clients & subs" + "Add photos" (0020) hook into text the RFIs tab adds; null = the page loads without them.
export const HUB_WITH_GUESTS = withGuests(HUB_WITH_RFIS);
// Readable notes, link chips, photo fallback and "Open ↗" on files (src/hub/notes.ts); its hooks are skipped if their text changed.
// The Unpaid Bills / Overdue tiles open the in-app Unpaid Bills page (/hub/bills, src/hub/bills.ts), not the sheet in Claude.
// "Changes" (signed change orders without prices, field + subs; src/hub/cofield.ts, 0041): unchanged page if its text moved.
// "Daily Log" (0042, src/hub/dailylog.ts): per project, Field group; unchanged page if its text moved.
// "Selections" (client selections, src/hub/selections.ts, 0043): unchanged page if its text moved; hidden until 0043 runs.
// "Project facts" (0047, src/hub/facts.ts): Overview card, Settings fields, short header; guests get the header part only.
// "Plans" (sheet pictures by plan set, staff + shared sets for guests; src/hub/plans.ts, 0044): unchanged page if its text moved.
// Needs Your Call buttons + suppliers out of Needs Attention (src/hub/needs.ts, owner 2026-12-10; staff pages only).
// "Inspections" (0046, src/hub/inspections.ts): staff only, Field group after Daily Log; unchanged page if its text moved.
// Project status (0052, src/hub/status.ts): header chip, Closed banner, Settings box, closed hidden from the lists; staff
// pages only (guests never see a status); unchanged page if its text moved.
// Budget ↔ estimates (src/hub/budgetlink.ts, 0053; owner 2026-12-11): Committed / Pending bids / Remaining, "Not on a line yet",
// the Set up budget picker and the vendor → line rule in the invoice form. Money records only reach money people.
// Tables fit laptops and iPads, else labelled cards (src/hub/fittables.ts, owner 2026-12-17; staff and guest pages).
// Calendar: after a save it shows the event's day; the event form fits a phone (src/hub/calfix.ts, owner 2026-12-17).
// Plans & Documents cards fit a phone (src/hub/docphone.ts, owner 2026-12-11; CSS only, staff and guest pages).
// Site Photos copied to our site by scripts/photos-copy.mjs (src/hub/photoscopy.ts, owner OK 2026-12-14): no "+N in
// Dropbox" tiles on copied days, the viewer's main button opens our full copy; staff pages only (guests never get `copy`).
const HUB_BASE = withInvites(withCalFix(withFitTables(withPhotosCopy(withDocPhone(withBudgetLink(withStatus(withFacts(withPlans(withSelections(withBinder(withInspections(withDailyLog(withCoField(withBillsLink(withNeeds(withNotes(withAttachments(HUB_WITH_GUESTS ?? HUB_WITH_RFIS ?? HUB_PAGE))))))))))))))))));
const HUB_WITH_JOBCOST = withJobCost(HUB_BASE);
// The Estimate tab (src/hub/estimator.ts; money people only), on top of the Job Cost tab; null = the Hub loads without it.
const HUB_WITH_ESTIMATOR = withEstimator(HUB_WITH_JOBCOST);
// "Prepare next draw" (money staff only): a draft for Nicole to check; the app never sends a draw.
const HUB_DD_BASE = withDrawDraft(HUB_BASE);
const HUB_DD_JOBCOST = withDrawDraft(HUB_WITH_JOBCOST);
const HUB_DD_ESTIMATOR = withDrawDraft(HUB_WITH_ESTIMATOR);
// Portals (0024): clients, subs and architects open the same page without staff tools.
// "Updates" (0042): published client updates for client / architect portals with the screen on.
// "Selections" (0043): what each portal gets is decided by the database.
const HUB_GUEST = withCalFix(withFitTables(withDocPhone(withFactsHeader(withPlans(withSelections(withUpdates(withCoField(withNotes(withAttachments(HUB_WITH_RFIS ?? HUB_PAGE))))))))));

// A page variant: `shell` holds MAIN_MARK where its code was and `main` is that code as a file; if the page couldn't be
// split (the artifact changed shape), `shell` is the whole page and `main` is null (the page then loads as before).
export interface HubVariant { shell: string; main: HubAsset | null }
// The speed hooks (src/hub/speed.ts) go on last, after every other tab and fix has found its own text.
const variant = (html: string, name: string): HubVariant => { const h = withKeep(withSpeed(html)); return splitMain(h, name) ?? { shell: h, main: null }; };
const maybe = (html: string | null, name: string) => (html === null ? null : variant(html, name));
export const PAGE_BASE = variant(HUB_BASE, "hub");
export const PAGE_JOBCOST = maybe(HUB_WITH_JOBCOST, "hub-office");
export const PAGE_ESTIMATOR = maybe(HUB_WITH_ESTIMATOR, "hub-est");
export const PAGE_DD_BASE = maybe(HUB_DD_BASE, "hub-dd");
export const PAGE_DD_JOBCOST = maybe(HUB_DD_JOBCOST, "hub-dd-office");
export const PAGE_DD_ESTIMATOR = maybe(HUB_DD_ESTIMATOR, "hub-dd-est");
export const PAGE_GUEST = variant(HUB_GUEST, "hub-guest");
// Which page a staff member gets (same choice as before the code moved into files): money people get "Prepare next
// draw" on top of Estimate / Job Cost when those hooks still match; field staff without money get the plain page.
export function staffPage(money: boolean, jobCost: boolean, estimator: boolean) {
  const dd = money ? (estimator ? PAGE_DD_ESTIMATOR : jobCost ? PAGE_DD_JOBCOST : PAGE_DD_BASE) : null;
  return { v: dd ?? (estimator ? PAGE_ESTIMATOR! : jobCost ? PAGE_JOBCOST! : PAGE_BASE), drawDraft: dd !== null };
}

// The extra scripts the website adds at the end of the page, as files.
export const JS = {
  // long lists keep the place, presses survive redraws, one press finishes a punch item (src/hub/keep.ts, owner 2026-12-23)
  keep: asset("keep", KEEP_SCRIPT),
  i18n: asset("i18n", HUB_I18N_SCRIPT),
  jobcost: asset("jobcost", JOBCOST_SCRIPT),
  estimator: asset("estimator", ESTIMATOR_TAB_SCRIPT),
  bills: asset("bills", BILLS_LINK_SCRIPT),
  drawDraft: asset("drawdraft", DRAWDRAFT_SCRIPT),
  topbar: asset("topbar", TOPBAR_SCRIPT),
  nav: asset("nav", NAV_SCRIPT),
  sortable: asset("sortable", SORTABLE_JS),
  layout: asset("layout", LAYOUT_SCRIPT),
  board: asset("board", BOARD_SCRIPT),
  addProject: asset("addproject", ADD_PROJECT_SCRIPT),
  picker: asset("picker", PICKER_SCRIPT),
  // every plain dropdown in the project-picker style (src/hub/selects.ts, 2026-12-09)
  selects: asset("selects", SELECTS_SCRIPT),
  // All Projects: every side-menu section for all projects at once, no "Pick a Project" (src/hub/allprojects.ts, 2026-12-09)
  // Invoices in the Unpaid Bills layout, All Projects and a project's tab (src/hub/invoicelist.ts, 2026-12-09); before `all`
  invlist: asset("invlist", INVLIST_SCRIPT),
  all: asset("allprojects", ALL_SCRIPT),
  attach: asset("attach", ATTACH_SCRIPT),
  notes: asset("notes", NOTES_SCRIPT),
  // Needs Your Call buttons: Done / Update… / Ignore / Snooze / Ignore everything from…, Resolved list, Undo (src/hub/needs.ts, 2026-12-10)
  needs: asset("needs", NEEDS_SCRIPT),
  share: asset("share", SHARE_BUTTON_SCRIPT),
  assistant: asset("assistant", ASSISTANT_SCRIPT),
  // translation of typed text (src/hub/translate.ts, 0033; staff pages)
  translate: asset("translate", TRANSLATE_SCRIPT),
  // form guards: money boxes over $50,000,000 or not a number stop the save (src/hub/guards.ts, pass B 2026-12-09)
  guards: asset("guards", GUARDS_SCRIPT),
  // tables fit their box on laptops and iPads, else labelled cards (src/hub/fittables.ts, owner 2026-12-17)
  fit: asset("fittables", FIT_TABLES_SCRIPT),
};
// ---- the whole page's code in ONE file (speed step 1, owner OK 2026-12-09) ----
// The page used to load ~22 code files (/hub/a/<name>.<hash>.js). On the live site requests arriving at the same moment
// can each start another copy of the server (~6 s the first time), so 22 files meant many slow starts. Now each page
// variant's code is one file, named by its content, with the parts in the order the separate files ran. Code only: no
// records, no names, no company (those come with the page itself). Public, kept a year by the browser and Netlify's CDN,
// so after a deploy each variant reaches the server at most a few times (src/app/hub/a/[file]).
// Per-request scripts that used to sit between two files (names, words, the clock) stay inline in the page as
// window.__ubSlots.<slot> functions; the file calls each slot exactly where that inline script used to run. Each part
// runs in its own try/catch, so one failing part doesn't stop the rest (as with separate files). Every part is a
// self-contained function call (checked by scripts/hub-code.cjs), so wrapping changes no variable's scope.
const RUN = "window.__ubSlot=function(k){var f=window.__ubSlots&&window.__ubSlots[k];if(f){try{f()}catch(e){setTimeout(function(){throw e})}}};\n";
type Piece = HubAsset | `@${string}` | null | false | undefined;
function joined(name: string, pieces: Piece[]): HubAsset {
  const body = pieces.filter((p): p is HubAsset | `@${string}` => !!p)
    .map((p) => (typeof p === "string" ? `window.__ubSlot(${JSON.stringify(p.slice(1))});\n` : `try{\n${p.body}\n}catch(e){setTimeout(function(){throw e})}\n`)).join("");
  return asset(name, "/* Ultra Builders Project Hub: page code only, no records */\n" + RUN + body);
}
// The staff page variants whose code can be in a bundle, by position (the position is part of the bundle's name).
const MAINS: (HubVariant | null)[] = [PAGE_BASE, PAGE_JOBCOST, PAGE_ESTIMATOR, PAGE_DD_BASE, PAGE_DD_JOBCOST, PAGE_DD_ESTIMATOR];
const NO_MAIN: HubVariant = { shell: "", main: null };
export interface BundleFlags { jobCost: boolean; estimator: boolean; drawDraft: boolean; share: boolean; assistant: boolean }
const built = new Map<string, HubAsset>();
// The staff page's code: the page itself (when it could be split off), then every file and slot in the old order.
export function staffBundle(v: HubVariant, f: BundleFlags): HubAsset {
  const i = v.main ? MAINS.indexOf(v) : -1;
  const key = `all-${i >= 0 ? i : "x"}${f.jobCost ? "j" : ""}${f.estimator ? "e" : ""}${f.drawDraft ? "d" : ""}${f.share ? "s" : ""}${f.assistant ? "a" : ""}`;
  let a = built.get(key);
  if (!a) {
    a = joined(key, [i >= 0 && v.main, JS.keep, JS.bills, JS.i18n, f.jobCost && JS.jobcost, f.estimator && JS.estimator, f.drawDraft && JS.drawDraft, "@book",
      JS.nav, "@nav", JS.sortable, JS.layout, JS.board, JS.addProject, "@clock", JS.picker, JS.selects, JS.invlist, JS.all, JS.attach, JS.notes, JS.needs,
      JS.translate, JS.guards, "@people", f.share && JS.share, JS.topbar, f.assistant && JS.assistant, JS.fit]);
    built.set(key, a);
  }
  return a;
}
// The portal page's code (clients, subs, architects; portalHub in src/app/hub/route.ts).
export function guestBundle(): HubAsset {
  const key = PAGE_GUEST.main ? "all-g" : "all-gx";
  let a = built.get(key);
  if (!a) { a = joined(key, [PAGE_GUEST.main, JS.keep, JS.i18n, JS.nav, JS.picker, JS.selects, JS.attach, JS.notes, "@people", "@portal", JS.fit]); built.set(key, a); }
  return a;
}
// A bundle asked for by name on a server copy that hasn't built it yet: build it from the name (same code everywhere, so
// the same content and hash), then look the file up as usual. Unknown names and old hashes stay 404.
const BUNDLE_NAME = /^all-(?:(gx?)|([0-5x])(j?)(e?)(d?)(s?)(a?))\.[0-9a-f]{16}\.js$/;
export function hubCodeFile(file: string): HubAsset | undefined {
  const known = assetFile(file);
  if (known) return known;
  const m = BUNDLE_NAME.exec(file);
  if (!m) return undefined;
  if (m[1]) guestBundle();
  else {
    const v = m[2] === "x" ? NO_MAIN : MAINS[Number(m[2])];
    if (v) staffBundle(v, { jobCost: !!m[3], estimator: !!m[4], drawDraft: !!m[5], share: !!m[6], assistant: !!m[7] });
  }
  return assetFile(file);
}
// Every bundle a page can ask for (the security scan reads them all through scripts/hub-code.cjs).
export function allBundles(): HubAsset[] {
  const out = [guestBundle()];
  for (const v of [...MAINS, NO_MAIN]) if (v) for (let n = 0; n < 32; n++)
    out.push(staffBundle(v, { jobCost: !!(n & 1), estimator: !!(n & 2), drawDraft: !!(n & 4), share: !!(n & 8), assistant: !!(n & 16) }));
  return out;
}
// What Home asks the browser to fetch ahead (in idle time) so the first Hub visit already has its code: the one file the
// Hub will ask this person for (`office`: owner/admin/office; field staff get the page without the money switch).
export function prefetchUrls(office: boolean, manager: boolean, assistant: boolean) {
  const jobCost = office && PAGE_JOBCOST !== null, estimator = jobCost && PAGE_ESTIMATOR !== null;
  const { v, drawDraft } = staffPage(office, jobCost, estimator);
  return [staffBundle(v, { jobCost, estimator, drawDraft, share: manager, assistant }).url];
}
