// Company logo and backgrounds (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §5–6; migration 0015).
// companies.branding = { logo?, bg?, bgFile?, chosen? } (checked by the database). People can pick their own
// background in My settings (prefs.background), like a phone wallpaper; "company" means use the company's.
export type Branding = { logo?: string | null; bg?: string; bgFile?: string | null; chosen?: boolean };

export type Wallpaper = { id: string; label: string; kind: "photo" | "plain" | "gradient"; css: string; thumb: string; credit?: string };

// Free-license photos live in public/wallpapers/ (credits in public/wallpapers/CREDITS.md); none are fetched from the
// stock sites at runtime. "classic" is the mountain-house photo the Hub has always used (the owner's own).
export const PHOTOS: { id: string; label: string; file: string; credit?: string }[] = [
  { id: "classic", label: "Mountain house", file: "/wallpapers/mountain-house.1b81aba849.jpg" },
];

const GRADIENTS: Record<string, { label: string; css: string }> = {
  "grad-dusk": { label: "Dusk", css: "radial-gradient(120% 90% at 15% 10%, #4a3a5c 0%, transparent 60%), radial-gradient(90% 80% at 90% 90%, #1d3b4a 0%, transparent 60%), #141317" },
  "grad-slate": { label: "Slate", css: "radial-gradient(110% 80% at 80% 0%, #33414d 0%, transparent 60%), linear-gradient(180deg, #1b1e22, #121315)" },
  "grad-ember": { label: "Ember", css: "radial-gradient(100% 80% at 10% 100%, #5a3220 0%, transparent 60%), radial-gradient(80% 70% at 90% 10%, #2f2a3d 0%, transparent 60%), #151315" },
};
const PLAIN = "#1b1a1d";

export const WALLPAPERS: Wallpaper[] = [
  { id: "plain", label: "Plain dark", kind: "plain", css: PLAIN, thumb: PLAIN },
  ...Object.entries(GRADIENTS).map(([id, g]) => ({ id, label: g.label, kind: "gradient" as const, css: g.css, thumb: g.css })),
  ...PHOTOS.map((p) => ({ id: "photo:" + p.id, label: p.label, kind: "photo" as const, css: `url("${p.file}") center / cover no-repeat, ${PLAIN}`, thumb: `url("${p.file}") center / cover no-repeat`, credit: p.credit })),
];

// Files in the private "branding" bucket are served through our own address, with the viewer's own login
// (app/api/branding). File names are random and never reused, so browsers may keep them.
export const fileUrl = (path: string) => "/api/branding/" + path.split("/").map(encodeURIComponent).join("/");

/** CSS background for a choice ("plain", "grad-…", "photo:…", "upload"). Unknown choices fall back to plain. */
export function backgroundCss(choice: string | undefined, b: Branding): string {
  if (choice === "upload" && b.bgFile) return `url("${fileUrl(b.bgFile)}") center / cover no-repeat, ${PLAIN}`;
  return WALLPAPERS.find((w) => w.id === choice)?.css ?? PLAIN;
}

/** What this person sees: their own pick if they made one, otherwise the company's. */
export function effectiveBackground(b: Branding, personal: string | undefined): string {
  const mine = personal && personal !== "company" && personal !== "upload" ? personal : undefined;
  return backgroundCss(mine ?? b.bg ?? "plain", b);
}

/** True when the background is a photo (cards then need their dark glass to stay readable). */
export const isPhoto = (css: string) => css.startsWith("url(");

/** Logo address, or null to show the letters. */
export const logoUrl = (b: Branding | null | undefined) => (b?.logo ? fileUrl(b.logo) : null);

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const MAX_BG_BYTES = 5 * 1024 * 1024;
