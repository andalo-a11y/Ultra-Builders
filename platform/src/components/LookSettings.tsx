"use client";
// Company logo and background pickers (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §5–6).
// Pictures are re-saved in the browser before upload (drops hidden photo data such as location; no SVG, which can
// carry scripts). Files go to the company's own folder in the private "branding" bucket; the database checks who
// may add them (owner, admin) and the choice is saved with saveBranding.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveBranding, saveMyBackground } from "@/app/actions";
import { supabaseBrowser } from "@/lib/supabase/client";
import { backgroundCss, fileUrl, WALLPAPERS, type Branding } from "@/lib/branding";
import { useToast } from "./Toast";
import { useT } from "./I18n";
import { labelOf, type T } from "@/lib/i18n";
// wallpaper names in the person's language (off.wp.<id>); the saved choice stays the id
const wpL = (t: T, id: string, label: string) => labelOf(t.lang, "off.wp." + id.replace(/\W/g, "_"), label);

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode(); return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
async function toBlob(c: HTMLCanvasElement, type: string, q: number): Promise<{ blob: Blob; ext: string }> {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, q));
  if (!blob) throw new Error("Couldn’t read that picture.");
  return { blob, ext: blob.type === "image/webp" ? "webp" : blob.type === "image/jpeg" ? "jpg" : "png" };
}
// Logo: fitted whole (not cut off) into a 512 px square with a little margin; transparent corners stay transparent.
async function squareLogo(file: File) {
  const img = await loadImage(file), S = 512, pad = S * 0.06, k = Math.min((S - 2 * pad) / img.naturalWidth, (S - 2 * pad) / img.naturalHeight);
  const c = document.createElement("canvas"); c.width = c.height = S;
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  c.getContext("2d")!.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
  return toBlob(c, "image/webp", 0.92);
}
// Background: at most 2560 px wide, saved as a JPEG.
async function wallpaper(file: File) {
  const img = await loadImage(file), k = Math.min(1, 2560 / img.naturalWidth, 1600 / img.naturalHeight);
  const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext("2d")!; g.fillStyle = "#1b1a1d"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return toBlob(c, "image/jpeg", 0.85);
}
async function upload(companyId: string, kind: "logo" | "bg", blob: Blob, ext: string) {
  const path = `${companyId}/${kind}-${rand()}.${ext}`;
  const { error } = await supabaseBrowser().storage.from("branding").upload(path, blob, { contentType: blob.type, upsert: false });
  if (error) throw new Error(/row-level|policy|403|Unauthorized/i.test(error.message) ? "Only owners and admins can change the company’s look." : "Upload failed. Try again.");
  return path;
}
const removeFile = (path: string | null | undefined) => { if (path) void supabaseBrowser().storage.from("branding").remove([path]); };
// show a new background right away (the page then reloads its data)
const preview = (css: string) => document.documentElement.style.setProperty("--wall", css);

export function LogoPicker({ companyId, name, branding, canEdit }: { companyId: string; name: string; branding: Branding; canEdit: boolean }) {
  const toast = useToast(); const router = useRouter(); const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState(branding.logo ?? null);
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!TYPES.includes(f.type)) return toast.show(t("off.lk.type"));
    if (f.size > 2 * 1024 * 1024) return toast.show(t("off.lk.big", { mb: 2 }));
    setBusy(true);
    try {
      const { blob, ext } = await squareLogo(f);
      const path = await upload(companyId, "logo", blob, ext);
      const r = await saveBranding(companyId, { logo: path });
      if (!r.ok) { removeFile(path); throw new Error(r.error); }
      removeFile(logo); setLogo(path); toast.show(t("off.lk.logoSaved")); router.refresh();
    } catch (e) { toast.show((e as Error).message || t("off.lk.cant")); }
    setBusy(false); if (input.current) input.current.value = "";
  };
  const clear = async () => {
    setBusy(true); const r = await saveBranding(companyId, { logo: null }); setBusy(false);
    if (!r.ok) return toast.show(r.error);
    removeFile(logo); setLogo(null); toast.show(t("off.lk.logoRemoved")); router.refresh();
  };
  return (
    <div className="look-logo">
      <span className={`look-logo-mark${logo ? " has-logo" : ""}`} aria-hidden="true">{logo ? <img src={fileUrl(logo)} alt="" /> : letters}</span>
      <div className="stack" style={{ gap: 6 }}>
        <b>{t("off.lk.logo")}</b>
        <p className="faint" style={{ margin: 0 }}>{t("off.lk.logoP")}</p>
        {canEdit && <div className="row wrap" style={{ gap: 8 }}>
          <button type="button" className="btn sm primary" disabled={busy} onClick={() => input.current?.click()}>{busy ? t("off.saving") : logo ? t("off.lk.change") : t("off.lk.upload")}</button>
          {logo && <button type="button" className="btn sm ghost" disabled={busy} onClick={clear}>{t("off.tm.remove")}</button>}
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
        </div>}
      </div>
    </div>
  );
}

type Tile = { id: string; label: string; thumb: string };
function Tiles({ tiles, current, onPick, busy, label }: { tiles: Tile[]; current: string; onPick: (id: string) => void; busy: boolean; label: string }) {
  return (
    <div className="look-grid" role="radiogroup" aria-label={label}>
      {tiles.map((t) => (
        <button key={t.id} type="button" role="radio" aria-checked={current === t.id} disabled={busy} className="look-tile" onClick={() => onPick(t.id)}>
          <span className="look-thumb" style={{ background: t.thumb }} />
          <span className="look-name">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function CompanyBackground({ companyId, branding, canEdit }: { companyId: string; branding: Branding; canEdit: boolean }) {
  const toast = useToast(); const router = useRouter(); const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [b, setB] = useState<Branding>(branding);
  const [busy, setBusy] = useState(false);
  const current = b.bg ?? "plain";
  const tiles: Tile[] = [
    ...WALLPAPERS.map((w) => ({ id: w.id, label: wpL(t, w.id, w.label), thumb: w.thumb })),
    ...(b.bgFile ? [{ id: "upload", label: t("off.lk.yourPic"), thumb: `url("${fileUrl(b.bgFile)}") center / cover no-repeat` }] : []),
  ];
  const choose = async (id: string) => {
    if (!canEdit || id === current) return;
    const before = b; setB({ ...b, bg: id, chosen: true }); preview(backgroundCss(id, b));
    setBusy(true); const r = await saveBranding(companyId, { bg: id, chosen: true }); setBusy(false);
    if (!r.ok) { setB(before); preview(backgroundCss(before.bg, before)); return toast.show(r.error); }
    setB(r.data); toast.show(t("off.lk.bgSaved")); router.refresh();
  };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!TYPES.includes(f.type)) return toast.show(t("off.lk.type"));
    if (f.size > 15 * 1024 * 1024) return toast.show(t("off.lk.big", { mb: 15 }));
    setBusy(true);
    try {
      const { blob, ext } = await wallpaper(f);
      if (blob.size > 5 * 1024 * 1024) throw new Error(t("off.lk.detailed"));
      const path = await upload(companyId, "bg", blob, ext);
      const r = await saveBranding(companyId, { bgFile: path, bg: "upload", chosen: true });
      if (!r.ok) { removeFile(path); throw new Error(r.error); }
      removeFile(b.bgFile); setB(r.data); preview(backgroundCss("upload", r.data)); toast.show(t("off.lk.bgSaved")); router.refresh();
    } catch (e) { toast.show((e as Error).message || t("off.lk.cant")); }
    setBusy(false); if (input.current) input.current.value = "";
  };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <b>{t("off.me.bg")}</b>
      <p className="faint" style={{ margin: 0 }}>{t("off.lk.bgP")}</p>
      <Tiles tiles={tiles} current={current} onPick={choose} busy={busy || !canEdit} label={t("off.lk.companyBg")} />
      {canEdit && <div className="row wrap" style={{ gap: 8 }}>
        <button type="button" className="btn sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? t("off.saving") : t("off.lk.uploadOwn")}</button>
        <span className="faint">{t("off.lk.wide")}</span>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </div>}
    </div>
  );
}

export function MyBackground({ current, branding, companyName }: { current: string | undefined; branding: Branding; companyName: string }) {
  const toast = useToast(); const router = useRouter(); const t = useT();
  const [v, setV] = useState(current && current !== "upload" ? current : "company");
  const [busy, setBusy] = useState(false);
  const tiles: Tile[] = [
    { id: "company", label: t("off.lk.choiceOf", { company: companyName }), thumb: backgroundCss(branding.bg ?? "plain", branding) },
    ...WALLPAPERS.map((w) => ({ id: w.id, label: wpL(t, w.id, w.label), thumb: w.thumb })),
  ];
  const choose = async (id: string) => {
    if (id === v) return;
    const before = v; setV(id); preview(backgroundCss(id === "company" ? branding.bg ?? "plain" : id, branding));
    setBusy(true); const r = await saveMyBackground(id); setBusy(false);
    if (!r.ok) { setV(before); return toast.show(r.error); }
    toast.show(t("off.lk.bgSaved")); router.refresh();
  };
  return <Tiles tiles={tiles} current={v} onPick={choose} busy={busy} label={t("off.lk.yourBg")} />;
}

// Shown to owners and admins of a company that hasn't picked a background yet (new companies start plain).
export function ChooseBackgroundPrompt({ companyId }: { companyId: string }) {
  const router = useRouter(); const toast = useToast(); const t = useT();
  const [gone, setGone] = useState(false);
  if (gone) return null;
  const skip = async () => { setGone(true); const r = await saveBranding(companyId, { chosen: true }); if (!r.ok) { setGone(false); toast.show(r.error); } else router.refresh(); };
  return (
    <div className="card pad row wrap look-prompt" role="region" aria-label={t("home.bgH")}>
      <div style={{ flex: 1, minWidth: 220 }}><b>{t("home.bgH")}</b><p className="faint" style={{ margin: "2px 0 0" }}>{t("home.bgP")}</p></div>
      <a className="btn sm primary" href="/settings/company#look">{t("home.bgChoose")}</a>
      <button type="button" className="btn sm ghost" onClick={skip}>{t("home.bgSkip")}</button>
    </div>
  );
}
