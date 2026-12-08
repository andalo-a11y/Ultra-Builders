// The Project Hub page variants and the code files the browser keeps (src/app/hub/route.ts, src/app/hub/a/[file]).
// Built once per server process from constants only: nothing here depends on who is asking.
import { HUB_PAGE } from "@/hub/page";
import { NAV_SCRIPT } from "@/hub/nav";
import { LAYOUT_SCRIPT } from "@/hub/layout";
import { SORTABLE_JS } from "@/hub/sortable";
import { BOARD_SCRIPT } from "@/hub/board";
import { ADD_PROJECT_SCRIPT } from "@/hub/addproject";
import { withRfis } from "@/hub/rfis";
import { ATTACH_SCRIPT, withAttachments } from "@/hub/attach";
import { withGuests } from "@/hub/guests";
import { SHARE_BUTTON_SCRIPT } from "@/hub/share";
import { PICKER_SCRIPT } from "@/hub/picker";
import { JOBCOST_SCRIPT, withJobCost } from "@/hub/jobcost";
import { HUB_I18N_SCRIPT } from "@/hub/i18n";
import { ASSISTANT_SCRIPT } from "@/hub/assistant";
import { NOTES_SCRIPT, withNotes } from "@/hub/notes";
import { asset, splitMain, withSpeed, type HubAsset } from "@/hub/speed";

// The Hub page with the Job Cost tab added (office roles only). null if the artifact changed the
// text the tab hooks into; the Hub then loads without the tab.
// The RFIs tab (all staff) goes in first; null if the artifact changed the text it hooks into (then no RFIs tab).
export const HUB_WITH_RFIS = withRfis(HUB_PAGE);
// "From clients & subs" + "Add photos" (0020) hook into text the RFIs tab adds; null = the page loads without them.
export const HUB_WITH_GUESTS = withGuests(HUB_WITH_RFIS);
// Readable notes, link chips, photo fallback and "Open ↗" on files (src/hub/notes.ts); its hooks are skipped if their text changed.
const HUB_BASE = withSpeed(withNotes(withAttachments(HUB_WITH_GUESTS ?? HUB_WITH_RFIS ?? HUB_PAGE)));
const JC = withJobCost(HUB_BASE);
const HUB_WITH_JOBCOST = JC === null ? null : withSpeed(JC);
// Portals (0024): clients, subs and architects open the same page without staff tools.
const HUB_GUEST = withSpeed(withNotes(withAttachments(HUB_WITH_RFIS ?? HUB_PAGE)));

// A page variant: `shell` holds MAIN_MARK where its code was and `main` is that code as a file; if the page couldn't be
// split (the artifact changed shape), `shell` is the whole page and `main` is null (the page then loads as before).
export interface HubVariant { shell: string; main: HubAsset | null }
const variant = (html: string, name: string): HubVariant => splitMain(html, name) ?? { shell: html, main: null };
export const PAGE_BASE = variant(HUB_BASE, "hub");
export const PAGE_JOBCOST = HUB_WITH_JOBCOST === null ? null : variant(HUB_WITH_JOBCOST, "hub-office");
export const PAGE_GUEST = variant(HUB_GUEST, "hub-guest");

// The extra scripts the website adds at the end of the page, as files.
export const JS = {
  i18n: asset("i18n", HUB_I18N_SCRIPT),
  jobcost: asset("jobcost", JOBCOST_SCRIPT),
  nav: asset("nav", NAV_SCRIPT),
  sortable: asset("sortable", SORTABLE_JS),
  layout: asset("layout", LAYOUT_SCRIPT),
  board: asset("board", BOARD_SCRIPT),
  addProject: asset("addproject", ADD_PROJECT_SCRIPT),
  picker: asset("picker", PICKER_SCRIPT),
  attach: asset("attach", ATTACH_SCRIPT),
  notes: asset("notes", NOTES_SCRIPT),
  share: asset("share", SHARE_BUTTON_SCRIPT),
  assistant: asset("assistant", ASSISTANT_SCRIPT),
};
// What Home asks the browser to fetch ahead (in idle time) so the first Hub visit already has its code
// (`office`: the page with the Job Cost tab, for everyone who sees money).
export const prefetchUrls = (office: boolean) =>
  [office && PAGE_JOBCOST ? PAGE_JOBCOST.main : PAGE_BASE.main, JS.i18n, office ? JS.jobcost : null, JS.nav, JS.sortable, JS.layout, JS.board, JS.addProject, JS.picker, JS.attach, JS.notes]
    .filter((a): a is HubAsset => !!a).map((a) => a.url);
