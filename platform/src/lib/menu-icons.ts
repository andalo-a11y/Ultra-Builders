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

// The Hub page's own tab icons (src/hub/page.ts), for pages that draw the menu without the Hub's buttons
// (src/hub/sitemenu.ts: website pages and the Hub's stand-alone pages). Same strokes, same 24 × 24 grid.
const parts = (svg: string): IconPart[] => [...svg.matchAll(/<(\w+)((?:\s+[\w-]+="[^"]*")*)\s*\/>/g)]
  .map((m) => [m[1], Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]))] as IconPart);
const HUB: Record<string, string> = {
  home: '<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v8.5h11V10"/><path d="M10 18.5v-4.5h4v4.5"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M8 3.5v4M16 3.5v4M4 10h16"/><path d="M8 14h2M12 14h2M8 17h2M12 17h2"/>',
  schedule: '<path d="M4 6.5h9M7 12h11M5 17.5h7"/><circle cx="16" cy="6.5" r="1.6"/><circle cx="20" cy="12" r="1.6"/><circle cx="15" cy="17.5" r="1.6"/>',
  inbox: '<path d="M21 12h-5.5l-2 3h-3l-2-3H3"/><path d="M5.5 5.5 3 12v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6l-2.5-6.5a2 2 0 0 0-1.9-1.5H7.4a2 2 0 0 0-1.9 1.5z"/>',
  plans: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M8 13.5h8"/>',
  rfi: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4"/><path d="M12 16.8v.2"/>',
  photo: '<path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2h5L16 6.5h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>',
  punch: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8 12 2.5 2.5L16 9"/>',
  check: '<path d="M6 21V4"/><path d="M6 4.5h11l-2 3.5 2 3.5H6"/>',
  doc: '<path d="M7 3.5h10v17l-2.5-1.6L12 20.5l-2.5-1.6L7 20.5z"/><path d="M9.5 8h5M9.5 11.5h5M9.5 15h3"/>',
  chart: '<path d="M5 19.5V11M10 19.5V6M15 19.5v-6M20 19.5V9"/><path d="M3.5 19.5h18"/>',
  pen: '<path d="M7 7.5h11l-3-3M17 16.5H6l3 3"/>',
  bank: '<path d="M4 9.5 12 5l8 4.5"/><path d="M5.5 10v7M9.5 10v7M14.5 10v7M18.5 10v7"/><path d="M4 19.5h16"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/>',
  bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5h-14z"/><path d="M10 20.5h4"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5v3.5h3.5"/><path d="M12 8v4.3l3 1.7"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  dots: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>',
};
for (const [k, v] of Object.entries(HUB)) if (!MENU_ICONS[k]) MENU_ICONS[k] = parts(v);
/** The icon a Hub tab has on the Hub page itself, when it differs from its menu icon name. */
export const TAB_ICONS: Record<string, IconPart[]> = {
  overview: parts(HUB.home), documents: parts(HUB.plans), estimates: parts('<rect x="5.5" y="4.5" width="13" height="16" rx="2.5"/><path d="M9 4.5V3h6v1.5"/><path d="m9 12 2 2 4-4.5"/>'),
  changes: parts(HUB.pen), draws: parts(HUB.bank), closeout: parts(HUB.check),
};

