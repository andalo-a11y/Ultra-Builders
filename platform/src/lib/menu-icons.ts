// Icons of the one menu (src/lib/menu-def.ts), as [tag, attributes] parts on a 24 × 24 stroke grid. The Hub's menu
// builds them with createElementNS (no raw HTML in the browser); the website draws the same parts with React.
// Hub tabs keep the page's own icons; these are for the entries the menu adds (pages, Today, Share, reserved slots).
export type IconPart = [string, Record<string, string>];
const p = (d: string): IconPart => ["path", { d }];
export const MENU_ICONS: Record<string, IconPart[]> = {
  today: [["rect", { x: "3.5", y: "5", width: "17", height: "15.5", rx: "3" }], p("M3.5 10h17M8 3v4M16 3v4"), ["circle", { cx: "12", cy: "15", r: "1.6" }]],
  chat: [p("M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.4A8.4 8.4 0 1 1 21 11.5z")],
  time: [["circle", { cx: "12", cy: "13", r: "7.5" }], p("M12 9.5V13l2.5 1.6"), p("M9.5 3h5")],
  bills: [p("M6 3h12v18l-3-2-3 2-3-2-3 2z"), p("M9 8h6M9 12h6M9 16h3")],
  projects: [["rect", { x: "3.5", y: "3.5", width: "7", height: "7", rx: "1.6" }], ["rect", { x: "13.5", y: "3.5", width: "7", height: "7", rx: "1.6" }], ["rect", { x: "3.5", y: "13.5", width: "7", height: "7", rx: "1.6" }], ["rect", { x: "13.5", y: "13.5", width: "7", height: "7", rx: "1.6" }]],
  subs: [["rect", { x: "4", y: "3", width: "16", height: "18", rx: "2.5" }], ["circle", { cx: "12", cy: "10", r: "2.6" }], p("M7.8 17c.7-2.2 2.3-3.4 4.2-3.4s3.5 1.2 4.2 3.4")],
  book: [p("M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"), p("M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"), p("M9 7.5h6")],
  portals: [["rect", { x: "7", y: "3", width: "14", height: "14", rx: "3" }], p("M3 7v10a4 4 0 0 0 4 4h10"), ["circle", { cx: "14", cy: "8.5", r: "2" }], p("M10.5 14a3.5 3.5 0 0 1 7 0")],
  team: [["circle", { cx: "9", cy: "8", r: "3.5" }], p("M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"), ["circle", { cx: "17.5", cy: "9", r: "2.5" }], p("M17 14.5c2.3.2 4 1.8 4.5 4.5")],
  share: [["circle", { cx: "18", cy: "5.5", r: "2.5" }], ["circle", { cx: "6", cy: "12", r: "2.5" }], ["circle", { cx: "18", cy: "18.5", r: "2.5" }], p("M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1")],
  changes: [p("M4 8h13l-3-3M20 16H7l3 3")],
  log: [p("M7 3h8l4 4v14H7z"), p("M15 3v4h4M10 12h6M10 16h6")],
  selections: [["rect", { x: "3.5", y: "3.5", width: "7", height: "7", rx: "1.6" }], p("M14 7h6.5M14 17h6.5"), ["circle", { cx: "7", cy: "17", r: "3.5" }]],
  leads: [p("M3 17l6-6 4 4 8-8"), p("M15 7h6v6")],
  spark: [p("M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z")],
};
