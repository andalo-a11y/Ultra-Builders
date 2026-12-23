"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { shortAddress } from "@/lib/short-address";
import { useT } from "@/components/I18n";
import { useToast } from "@/components/Toast";
import { fmtDate, money, type Key } from "@/lib/i18n";
import {
  ALWAYS_LOCKED, DEFAULT_SCREENS, SCREEN, SCREENS, TRADES, fieldsFor, isPayrollCrew,
  type Kind, type LockId, type Mode, type Screen, type ScreenDef,
} from "@/lib/portals";
import {
  createPortal, deletePortal, linkItems, portalItems, portalLink, previewPortal, saveContact, saveScreens, setOfficePhone, setPortalProjects,
  type ItemOut, type PreviewOut, type ScreenIn,
} from "./actions";

// Portals (design docs/design/portals.html, owner decisions 2026-12-07). One portal per client, sub or architect,
// across their projects. Switch Hub screens on, choose items and details; the right side is their Hub, live.
// The database (0024) checks every choice again and decides what a guest can read; nothing here is trusted.

export interface ContactRow { id: string; name: string; org: string | null; kind: Kind; trade: string | null; email: string; phone: string | null }
export interface PortalRow { id: string; contact: string; inviteAt: string | null; projects: string[]; screens: ScreenIn[]; signedIn: number }
export interface ProjectRow { id: string; name: string; address: string | null; ref: string; costPlus: boolean }
interface Props {
  company: string; officePhone: string; contacts: ContactRow[]; portals: PortalRow[]; projects: ProjectRow[];
  onlyProject: string | null; openPortal: string | null;
  journalOn?: boolean;   // the database has 0059 (the Journal): turning it on turns Site Photos off
  updatesOn?: boolean;   // the database has 0042 (client updates): offer the Updates screen
}
type Cfg = Partial<Record<Screen, { mode: Mode; fields: string[]; pick: string[] }>>;
type T = ReturnType<typeof useT>;

// ---------- icons (24px stroke, as in the Hub) ----------
const P: Record<string, string> = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4M7.5 14h2M11 14h2M14.5 14h2M7.5 17.5h2M11 17.5h2"/>',
  phases: '<path d="M4 6h9M4 12h16M4 18h6"/><circle cx="16.5" cy="6" r="1.6"/><circle cx="14" cy="18" r="1.6"/>',
  punch: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 12.2l2.8 2.8L16.2 9"/>',
  rfi: '<path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4.1A8 8 0 1 1 20 11.5z"/><path d="M10 9.3a2.1 2.1 0 1 1 2.9 1.9c-.6.3-.9.8-.9 1.4v.3"/><path d="M12 15.6h.01"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
  swap: '<path d="M7 4L3 8l4 4"/><path d="M3 8h14"/><path d="M17 20l4-4-4-4"/><path d="M21 16H7"/>',
  bank: '<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9.7 10v8M14.3 10v8M19 10v8M3 21h18"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  clip: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V3h6v1"/><path d="M9 13l2 2 4-4"/>',
  chart: '<path d="M5 20V11M10 20V5M15 20v-6M20 20V9"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  news: '<path d="M4 5.5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  portal: '<rect x="3" y="7" width="13" height="13" rx="2.5"/><path d="M8 7V5.5A2.5 2.5 0 0 1 10.5 3h8A2.5 2.5 0 0 1 21 5.5v8a2.5 2.5 0 0 1-2.5 2.5H16"/><circle cx="9.5" cy="12" r="2"/><path d="M6 17.5c.7-1.6 2-2.4 3.5-2.4s2.8.8 3.5 2.4"/>',
  more: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
};
function I({ n }: { n: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[n] ?? "" }} />;
}
const ICON: Record<Screen, string> = {
  overview: "home", calendar: "cal", schedule: "phases", punch: "punch", rfis: "rfi", photos: "camera", updates: "news", documents: "folder", closeout: "flag",
  changes: "swap", draws: "bank", invoices: "receipt", estimates: "clip", budget: "chart", selections: "clip",
};
const TAG_PAGE: Partial<Record<Screen, string>> = { punch: "hub-punch", rfis: "hub-rfis", closeout: "hub-closeout", changes: "hub-changeorders", invoices: "hub-invoices" };
const avCls = (k: Kind) => (k === "architect" ? "arch" : k);
const initials = (s: string) => s.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter((w) => !/^(the|and|llc|inc)$/i.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const who = (c: ContactRow) => (c.org?.trim() ? c.org.trim() : c.name);

// ---------- words ----------
const k = (s: string) => s as Key;
const screenName = (t: T, s: Screen) => t(k(`portals.s.${s}`));
const fieldName = (t: T, s: Screen, f: string) => t(k(`portals.f.${s === "overview" && f === "progress" ? "pctDone" : f}`));
function kindLine(t: T, c: ContactRow) {
  const kind = t(k(`portals.kind.${c.kind}`));
  return c.kind === "sub" && c.trade ? `${kind} · ${c.trade}` : kind;
}
function modeLabel(t: T, def: ScreenDef, m: Mode, c: ContactRow) {
  if (m === "pick") return t("portals.mode.pick");
  if (m === "open") return t("portals.mode.open");
  if (def.tagged) return c.kind === "sub" ? t("portals.mode.theirs", { co: who(c) }) : t("portals.mode.marked");
  return t(k(`portals.mode.all.${def.id}`));
}
function modesOf(def: ScreenDef): Mode[] {
  if (def.whole) return [];
  return ["all", ...(def.open ? (["open"] as Mode[]) : []), ...(def.pick && !def.tagged ? (["pick"] as Mode[]) : [])];
}
function avail(def: ScreenDef, c: ContactRow, cps: boolean): { ok: true } | { ok: false; why: string; long: string } {
  if (def.noSubs && c.kind === "sub") return { ok: false, why: "portals.neverSubs", long: "portals.neverSubsLong" };
  if (def.kinds && !def.kinds.includes(c.kind)) return { ok: false, why: "portals.selAuto", long: "portals.selAutoLong" };
  if (def.costPlus && c.kind !== "sub" && !cps) return { ok: false, why: "portals.costPlusOnly", long: "portals.costPlusLong" };
  return { ok: true };
}
const STATUS = ["open", "in-progress", "doing", "done", "submitted", "approved", "rejected", "funded", "answered", "sent", "draft", "closed", "pending", "scheduled", "complete", "not-started"];
const stLabel = (t: T, s: unknown) => { const v = String(s ?? ""); return STATUS.includes(v) ? t(k(`portals.st.${v}`)) : v; };
const stCls = (s: unknown) => { const v = String(s ?? ""); return /^(done|approved|funded|answered|complete|closed)$/.test(v) ? "ok" : /^(open|submitted|pending|sent)$/.test(v) ? "wait" : /^(in-progress|doing|scheduled)$/.test(v) ? "blue" : ""; };

function cfgOf(p: PortalRow): Cfg {
  const o: Cfg = {};
  for (const s of p.screens) o[s.screen] = { mode: s.mode, fields: [...s.fields], pick: [...(s.pick ?? [])] };
  return o;
}

export default function PortalsClient(props: Props) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { company, contacts, projects } = props;
  const LIST = props.updatesOn ? SCREENS : SCREENS.filter((s) => s.id !== "updates");
  const portals = useMemo(() => (props.onlyProject ? props.portals.filter((p) => p.projects.includes(props.onlyProject!)) : props.portals), [props.portals, props.onlyProject]);
  const [curId, setCurId] = useState<string | null>(props.openPortal ?? portals[0]?.id ?? null);
  const [dialog, setDialog] = useState<null | { mode: "create" } | { mode: "edit"; contact: ContactRow }>(null);
  const [cfgs, setCfgs] = useState<Record<string, Cfg>>({});
  const [open, setOpen] = useState<Screen | null>(null);
  const [saved, setSaved] = useState<"saved" | "saving" | "bad">("saved");
  const [pv, setPv] = useState<"desk" | "phone">("desk");
  const [pvProject, setPvProject] = useState<string | null>(null);
  const [pvPage, setPvPage] = useState<Screen | null>(null);
  const [pvData, setPvData] = useState<PreviewOut | null>(null);
  const [phone, setPhone] = useState(props.officePhone);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { if (window.matchMedia("(max-width: 760px)").matches) setPv("phone"); }, []);
  // keep a valid current portal as the list changes (created, deleted, filtered)
  useEffect(() => { if (!curId || !portals.some((p) => p.id === curId)) setCurId(portals[0]?.id ?? null); }, [portals, curId]);
  const cur = portals.find((p) => p.id === curId) ?? null;
  const contact = cur ? contacts.find((c) => c.id === cur.contact) ?? null : null;
  const cfg: Cfg = cur ? (cfgs[cur.id] ?? cfgOf(cur)) : {};
  const myProjects = useMemo(() => (cur ? projects.filter((p) => cur.projects.includes(p.id)) : []), [cur, projects]);
  const anyCostPlus = myProjects.some((p) => p.costPlus);
  const project = myProjects.find((p) => p.id === pvProject) ?? myProjects[0] ?? null;

  const loadPreview = useCallback(async (portal: string, proj: string) => {
    const r = await previewPortal(portal, proj);
    if (r.ok) setPvData(r.data);
  }, []);
  useEffect(() => { setPvData(null); if (cur && project) void loadPreview(cur.id, project.id); }, [cur?.id, project?.id, loadPreview]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- saving their menu ----------
  const persist = useCallback((portal: string, next: Cfg) => {
    setSaved("saving");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const list: ScreenIn[] = SCREENS.filter((s) => next[s.id]).map((s) => ({ screen: s.id, mode: next[s.id]!.mode, fields: next[s.id]!.fields, pick: next[s.id]!.pick }));
      const r = await saveScreens(portal, list);
      if (!r.ok) { setSaved("bad"); toast.show(r.error); return; }
      setSaved("saved");
      if (project) void loadPreview(portal, project.id);
    }, 350);
  }, [project, loadPreview, toast]);
  const update = (fn: (c: Cfg) => Cfg) => {
    if (!cur) return;
    const next = fn({ ...cfg });
    setCfgs((m) => ({ ...m, [cur.id]: next }));
    persist(cur.id, next);
  };
  const toggle = (def: ScreenDef) => {
    if (!contact) return;
    const on = !!cfg[def.id];
    // owner 2026-12-23: a client who gets the Journal sees approved photos only (Site Photos can be turned back on)
    const offPhotos = !on && def.id === "updates" && !!props.journalOn && !!cfg.photos;
    update((c) => {
      if (on) delete c[def.id];
      else c[def.id] = { mode: "all", fields: [...fieldsFor(def, contact.kind)], pick: [] };
      if (offPhotos) delete c.photos;
      return c;
    });
    if (offPhotos) toast.show(t("portals.photosOff"));
    if (!on) { setOpen(def.id); setPvPage(def.id); } else if (open === def.id) setOpen(null);
  };

  // ---------- projects on a portal ----------
  const [addOpen, setAddOpen] = useState(false);
  const setProjects = async (ids: string[]) => {
    if (!cur) return;
    const r = await setPortalProjects(cur.id, ids);
    if (!r.ok) { toast.show(r.error); return; }
    setAddOpen(false);
    router.refresh();
  };

  // ---------- link, open as them, delete ----------
  const copyLink = async () => {
    if (!cur || !contact) return;
    const r = await portalLink(cur.id);
    if (!r.ok) { toast.show(r.error); return; }
    try { await navigator.clipboard.writeText(r.data); toast.show(t("portals.linkCopied", { email: contact.email })); }
    catch { window.prompt(t("portals.linkCopyHere"), r.data); }
  };
  const openAs = () => {
    if (!cur || !project) return;
    window.open(`/hub?as=${encodeURIComponent(cur.id)}&project=${encodeURIComponent(project.ref)}`, "_blank", "noopener");
  };
  const [armDelete, setArmDelete] = useState(false);
  useEffect(() => { setArmDelete(false); setOpen(null); setPvPage(null); setPvProject(null); }, [curId]);
  const doDelete = async () => {
    if (!cur) return;
    if (!armDelete) { setArmDelete(true); return; }
    const r = await deletePortal(cur.id);
    if (!r.ok) { toast.show(r.error); return; }
    toast.show(t("portals.deleted", { name: contact ? who(contact) : "" }));
    setCurId(null);
    router.refresh();
  };
  const savePhone = async () => {
    if (phone.trim() === props.officePhone.trim()) return;
    const r = await setOfficePhone(phone.trim());
    toast.show(r.ok ? t("portals.phoneSaved") : r.error);
    if (r.ok) router.refresh();
  };

  const created = (portal: string) => { setDialog(null); setCurId(portal); router.refresh(); };
  const projOnly = props.onlyProject ? projects.find((p) => p.id === props.onlyProject) : null;

  const head = (
    <div className="card phead">
      <div className="picon"><I n="portal" /></div>
      <div><h1>{t("portals.title")}</h1><div className="sub">{t("portals.sub")}</div></div>
      <span className="spacer" />
      {projOnly && <span className="pchip filter">{t("portals.onlyOn", { project: projOnly.name })} · <a href="/portals">{t("portals.showAll")}</a></span>}
      {portals.length > 0 && !projOnly && <span className="faint hide-sm">{t.n("portals.count", portals.length)}</span>}
    </div>
  );

  return (
    <div className="ptl">
      {head}
      {!cur || !contact ? (
        <Empty t={t} company={company} onCreate={() => setDialog({ mode: "create" })} />
      ) : (
        <>
          <div className="ptabs" role="tablist" aria-label={t("portals.title")}>
            {portals.map((p) => {
              const c = contacts.find((x) => x.id === p.contact);
              if (!c) return null;
              return (
                <button key={p.id} className="ptab" type="button" role="tab" aria-selected={p.id === cur.id} onClick={() => setCurId(p.id)}>
                  <span className={`pav ${avCls(c.kind)}`}>{initials(who(c))}</span>
                  <div><b>{who(c)}</b><span>{c.kind === "sub" && c.trade ? c.trade : t(k(`portals.kind.${c.kind}`))}</span></div>
                </button>
              );
            })}
            <button className="ptab new" type="button" onClick={() => setDialog({ mode: "create" })}><I n="plus" />{t("portals.newPortal")}</button>
          </div>

          <div className="card who">
            <span className={`pav ${avCls(contact.kind)}`}>{initials(who(contact))}</span>
            <div className="t">
              <h2>{who(contact)}<button type="button" onClick={() => setDialog({ mode: "edit", contact })}>{t("portals.edit")}</button></h2>
              <div className="meta">{kindLine(t, contact)}{contact.org?.trim() ? ` · ${contact.name}` : ""} · {contact.email}{cur.signedIn ? ` · ${t("portals.signedIn")}` : ""}</div>
              <div className="projs">
                {myProjects.map((p) => (
                  <span key={p.id} className="pchip x"><span className="dot" />{p.name}{p.costPlus ? ` · ${t("portals.costPlus")}` : ""}
                    {myProjects.length > 1 && <button type="button" aria-label={t("portals.removeProject", { project: p.name })} onClick={() => setProjects(cur.projects.filter((x) => x !== p.id))}>✕</button>}
                  </span>
                ))}
                <button type="button" className="pchip add" aria-expanded={addOpen} onClick={() => setAddOpen((v) => !v)}>{t("portals.addProject")}</button>
                {addOpen && (
                  <div className="addmenu" role="menu">
                    {projects.filter((p) => !cur.projects.includes(p.id)).map((p) => (
                      <button key={p.id} type="button" role="menuitem" onClick={() => setProjects([...cur.projects, p.id])}>{p.name}<span>{shortAddress(p.address)}{p.costPlus ? ` · ${t("portals.costPlus")}` : ""}</span></button>
                    ))}
                    {projects.every((p) => cur.projects.includes(p.id)) && <div className="none">{t("portals.noMoreProjects")}</div>}
                  </div>
                )}
              </div>
            </div>
            <div className="acts">
              <button className="btn" type="button" onClick={openAs}><I n="eye" />{t("portals.openAs")}</button>
              <button className="btn primary" type="button" onClick={copyLink}><I n="link" />{t("portals.copyLink")}</button>
              <a className="btn jump" href="#pv">{t("portals.jump")}</a>
              <div className={`savedline ${saved === "saving" ? "busy" : saved === "bad" ? "bad" : ""}`} aria-live="polite">
                <i />{saved === "saving" ? t("portals.saving") : saved === "bad" ? t("portals.notSaved") : t("portals.saved")}
                <button type="button" className={`del ${armDelete ? "arm" : ""}`} onClick={doDelete}>{armDelete ? t("portals.deleteSure") : t("portals.delete")}</button>
              </div>
            </div>
          </div>

          <div className="egrid">
            <div>
              <div className="colhead"><h3>{t("portals.theirMenu")}</h3><span>{t("portals.screensOn", { n: LIST.filter((s) => cfg[s.id] && avail(s, contact, anyCostPlus).ok).length, m: LIST.length })}</span></div>
              <div className="card pmenu">
                {LIST.map((def, i) => {
                  const grp = LIST[i - 1]?.group !== def.group;
                  const av = avail(def, contact, anyCostPlus);
                  const c = cfg[def.id];
                  const on = !!c && av.ok;
                  const isOpen = on && open === def.id;
                  const money_ = def.group === "money";
                  const flds = fieldsFor(def, contact.kind);
                  const desc = !av.ok ? t(k(av.long), { project: myProjects[0]?.name ?? "" })
                    : !on ? t("portals.hiddenFrom", { name: who(contact) })
                    : `${def.whole ? "" : modeLabel(t, def, c!.mode, contact) + " · "}${t("portals.details", { n: c!.fields.filter((f) => flds.includes(f)).length, m: flds.length })}`;
                  return (
                    <div key={def.id}>
                      {grp && (
                        <div className={`mh ${money_ ? "money" : ""}`}>
                          {t(k(`portals.grp.${def.group}`))}<span className="rule" />{money_ && <span className="why">{t("portals.moneyOff")}</span>}
                        </div>
                      )}
                      <div className={`mi ${on ? "on" : ""} ${isOpen ? "open" : ""} ${money_ ? "money" : ""} ${!av.ok ? "dis" : ""}`} data-s={def.id}>
                        <div className="mrow" role={on ? "button" : undefined} tabIndex={on ? 0 : undefined} aria-expanded={on ? isOpen : undefined}
                          onClick={(e) => { if ((e.target as HTMLElement).closest(".sw") || !av.ok) return; if (!on) { toggle(def); return; } setOpen(isOpen ? null : def.id); setPvPage(def.id); }}
                          onKeyDown={(e) => { if (on && (e.key === "Enter" || e.key === " ") && !(e.target as HTMLElement).closest(".sw")) { e.preventDefault(); setOpen(isOpen ? null : def.id); setPvPage(def.id); } }}>
                          <span className="ic"><I n={ICON[def.id]} /></span>
                          <div className="t"><b>{screenName(t, def.id)}</b><span>{desc}</span></div>
                          {!av.ok ? <span className="lockchip"><I n="lock" /><span>{t(k(av.why))}</span></span> : (
                            <>
                              <span className="chev"><I n="down" /></span>
                              <button className="sw" type="button" role="switch" aria-checked={on} aria-label={t("portals.showScreen", { screen: screenName(t, def.id) })} onClick={() => toggle(def)} />
                            </>
                          )}
                        </div>
                        {isOpen && c && (
                          <ScreenBody t={t} def={def} c={c} contact={contact} portal={cur.id} projects={myProjects} company={company}
                            onMode={(m) => update((x) => ({ ...x, [def.id]: { ...x[def.id]!, mode: m } }))}
                            onField={(f, v) => update((x) => { const cur_ = x[def.id]!; const fs = v ? [...cur_.fields, f] : cur_.fields.filter((y) => y !== f); return { ...x, [def.id]: { ...cur_, fields: flds.filter((y) => fs.includes(y)) } }; })}
                            onPick={(id, v) => update((x) => { const cur_ = x[def.id]!; return { ...x, [def.id]: { ...cur_, pick: v ? [...new Set([...cur_.pick, id])] : cur_.pick.filter((y) => y !== id) } }; })}
                            onLinked={() => { if (project) void loadPreview(cur.id, project.id); }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pv-col" id="pv">
              <div className="colhead"><h3>{t("portals.whatTheySee")}</h3><span>{t("portals.live")}</span></div>
              <div className="card pvcard">
                <div className="pvbar">
                  <div className="t"><b>{who(contact)} · {pv === "desk" ? t("portals.onComputer") : t("portals.onPhone")}</b>
                    <span>{t.n("portals.inMenu", (pvData?.menu ?? []).length)}{myProjects.length > 1 && project ? ` · ${project.name}` : ""}</span></div>
                  <div className="seg" role="group" aria-label={t("portals.previewSize")}>
                    <button type="button" aria-pressed={pv === "desk"} onClick={() => setPv("desk")}>{t("portals.computer")}</button>
                    <button type="button" aria-pressed={pv === "phone"} onClick={() => setPv("phone")}>{t("portals.iphone")}</button>
                  </div>
                </div>
                {myProjects.length > 1 && (
                  <div className="iproj">{myProjects.map((p) => <button key={p.id} type="button" className="pill" role="radio" aria-checked={p.id === project?.id} onClick={() => setPvProject(p.id)}>{p.name}</button>)}</div>
                )}
                <Stage mode={pv}>
                  <MiniHub t={t} mode={pv} company={company} contact={contact} project={project} projects={myProjects} phone={phone} data={pvData} page={pvPage} setPage={setPvPage} />
                </Stage>
                <div className="pvacts">
                  <button className="btn primary" type="button" onClick={openAs}><I n="eye" />{t("portals.openAs")}</button>
                  <button className="btn" type="button" onClick={copyLink}><I n="link" />{t("portals.copyLink")}</button>
                </div>
                <p className="pvnote">{t("portals.pvNote")}</p>
              </div>
              <div className="card sumcard">
                <h4>{t("portals.plainWords")}</h4>
                <Summary t={t} cfg={cfg} contact={contact} projects={myProjects} cps={anyCostPlus} />
                <div className="never">{ALWAYS_LOCKED.map((l) => <span key={l}><I n="lock" />{t(k(`portals.never.${l}`))}</span>)}</div>
                <div className="office">
                  <span>{t("portals.officePhone", { company })}</span>
                  <input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={savePhone} aria-label={t("portals.officePhoneAria")} placeholder="(555) 010-0100" />
                </div>
              </div>
            </div>
          </div>
        </>
      )}
      {dialog && (
        <Dialog t={t} mode={dialog.mode} edit={dialog.mode === "edit" ? dialog.contact : null} contacts={contacts} portals={props.portals} projects={projects}
          onlyProject={props.onlyProject} company={company}
          onClose={() => setDialog(null)} onCreated={created}
          onOpen={(id) => { setDialog(null); setCurId(id); }}
          onSaved={() => { setDialog(null); router.refresh(); }} />
      )}
    </div>
  );
}

// ---------- empty state ----------
function Empty({ t, company, onCreate }: { t: T; company: string; onCreate: () => void }) {
  const win = (cls: string, bars: string[], cols: number, av: string, avc: string, label: string) => (
    <div className={`win ${cls}`}>
      <div className="ws">{bars.map((b, i) => <i key={i} className={b} />)}</div>
      <div className="wc"><div className="hd" /><div className="row">{Array.from({ length: cols }, (_, i) => <i key={i} />)}</div></div>
      <div className="tagp"><span className={`pav ${avc}`}>{av}</span>{label}</div>
    </div>
  );
  return (
    <div className="card pempty">
      <div className="ill" aria-hidden="true">
        {win("ghost l", ["on", "", "", ""], 2, "SE", "sub", t("portals.kind.sub"))}
        {win("ghost r", ["on", "", "", "money"], 3, "AR", "arch", t("portals.kind.architect"))}
        {win("c", ["on", "", "", "", "money", "money"], 3, "CL", "client", t("portals.kind.client"))}
      </div>
      <h2>{t("portals.emptyTitle")}</h2>
      <p className="lead">{t("portals.emptyLead")}</p>
      <button className="btn primary lg" type="button" onClick={onCreate}><I n="plus" />{t("portals.create")}</button>
      <div className="steps">
        <div className="step"><div className="n">1</div><b>{t("portals.step1")}</b><span>{t("portals.step1s")}</span></div>
        <div className="step"><div className="n">2</div><b>{t("portals.step2")}</b><span>{t("portals.step2s")}</span></div>
        <div className="step"><div className="n">3</div><b>{t("portals.step3")}</b><span>{t("portals.step3s")}</span></div>
      </div>
      <div className="safe"><I n="lock" />{t("portals.safe", { company })}</div>
    </div>
  );
}

// ---------- one open screen: which items, which details, what is never shared ----------
function ScreenBody({ t, def, c, contact, portal, projects, company, onMode, onField, onPick, onLinked }: {
  t: T; def: ScreenDef; c: { mode: Mode; fields: string[]; pick: string[] }; contact: ContactRow; portal: string; projects: ProjectRow[]; company: string;
  onMode: (m: Mode) => void; onField: (f: string, v: boolean) => void; onPick: (id: string, v: boolean) => void; onLinked: () => void;
}) {
  const modes = modesOf(def);
  const flds = fieldsFor(def, contact.kind);
  const side = contact.kind === "sub" ? "sub" : "client";
  const showList = def.coll && (def.tagged || c.mode === "pick");
  return (
    <div className="mbody">
      {def.group === "money" && (
        <div className="moneynote"><I n="warn" /><span>{t(k(`portals.note.${def.id}.${side}`), { co: who(contact) })} {t("portals.note.never")}</span></div>
      )}
      {modes.length > 0 && (
        <>
          <div className="q">{t("portals.whichItems")}</div>
          <div className="pills" role="radiogroup" aria-label={t("portals.whichItems")}>
            {modes.map((m) => <button key={m} className="pill" type="button" role="radio" aria-checked={c.mode === m} onClick={() => onMode(m)}>{modeLabel(t, def, m, contact)}</button>)}
          </div>
        </>
      )}
      {showList && <Items t={t} def={def} contact={contact} portal={portal} projects={projects} pick={c.pick} onPick={onPick} onLinked={onLinked} />}
      <div className="q">{t("portals.show")}</div>
      <div className="fields">
        <label className="fld always"><input type="checkbox" checked disabled readOnly />{t(k(`portals.always.${def.id}`))}</label>
        {flds.map((f) => (
          <label key={f} className="fld"><input type="checkbox" checked={c.fields.includes(f)} onChange={(e) => onField(f, e.target.checked)} />{fieldName(t, def.id, f)}</label>
        ))}
      </div>
      <div className="q">{t("portals.neverShared")}</div>
      {def.locked.map((l: LockId) => (
        <div key={l} className="locked"><I n="lock" /><span><b>{t(k(`portals.lock.${l}`))}</b> — {t(k(`portals.lock.${l}.why`), { company })}</span></div>
      ))}
    </div>
  );
}

// Items of a screen: on tagged screens, link items to this person or company; otherwise "Let me pick".
function Items({ t, def, contact, portal, projects, pick, onPick, onLinked }: {
  t: T; def: ScreenDef; contact: ContactRow; portal: string; projects: ProjectRow[]; pick: string[]; onPick: (id: string, v: boolean) => void; onLinked: () => void;
}) {
  const toast = useToast();
  const [proj, setProj] = useState(projects[0]?.id ?? "");
  const [items, setItems] = useState<ItemOut[] | null>(null);
  useEffect(() => {
    let live = true;
    setItems(null);
    if (!proj || !def.coll) return;
    void portalItems(portal, proj, def.coll, def.title ?? "title", TAG_PAGE[def.id] ?? null, contact.org, contact.kind).then((r) => {
      if (!live) return;
      if (r.ok) setItems(r.data); else { setItems([]); toast.show(r.error); }
    });
    return () => { live = false; };
  }, [proj, def, portal, contact.org, contact.kind, toast]);
  const link = async (it: ItemOut, on: boolean) => {
    setItems((xs) => xs?.map((x) => (x.id === it.id ? { ...x, linked: on } : x)) ?? null);
    const r = await linkItems(portal, proj, def.id, [it.id], on);
    if (!r.ok) { toast.show(r.error); setItems((xs) => xs?.map((x) => (x.id === it.id ? { ...x, linked: !on } : x)) ?? null); return; }
    onLinked();
  };
  return (
    <>
      <div className="q">{def.tagged ? t(contact.kind === "sub" ? "portals.linkSub" : "portals.linkClient", { co: who(contact) }) : t("portals.pickThese")}
        <span>{def.tagged ? t("portals.linkHint") : ""}</span></div>
      {projects.length > 1 && (
        <div className="iproj">{projects.map((p) => <button key={p.id} type="button" className="pill" role="radio" aria-checked={p.id === proj} onClick={() => setProj(p.id)}>{p.name}</button>)}</div>
      )}
      <div className="ilist">
        {items === null ? <div className="none">{t("portals.loading")}</div>
          : items.length === 0 ? <div className="none">{t("portals.noItems")}</div>
          : items.map((it) => {
            const checked = def.tagged ? it.linked : pick.includes(it.id);
            return (
              <label key={it.id}>
                <input type="checkbox" checked={checked} onChange={(e) => (def.tagged ? link(it, e.target.checked) : onPick(it.id, e.target.checked))} />
                <span>{it.title || "—"}</span>{it.status && <small>{stLabel(t, it.status)}</small>}
              </label>
            );
          })}
      </div>
    </>
  );
}

/** "Only Sam's items" -> "only Sam's items": lowercase the first letter only, keep names as written. */
function lowerFirst(x: string) { return x ? x.charAt(0).toLocaleLowerCase() + x.slice(1) : x; }

function Summary({ t, cfg, contact, projects, cps }: { t: T; cfg: Cfg; contact: ContactRow; projects: ProjectRow[]; cps: boolean }) {
  const on = SCREENS.filter((s) => cfg[s.id] && avail(s, contact, cps).ok);
  return (
    <p>
      {t("portals.sumWill", { name: who(contact) })}{" "}
      {on.length === 0 ? t("portals.sumNothing") : on.map((s, i) => (
        <span key={s.id}>{i > 0 ? ", " : ""}<b className={s.group === "money" ? "m" : ""}>{screenName(t, s.id)}</b>
          {s.whole ? "" : ` (${lowerFirst(modeLabel(t, s, cfg[s.id]!.mode, contact))})`}</span>
      ))}{" "}
      {t("portals.sumOn", { projects: projects.map((p) => p.name).join(" · ") })}
    </p>
  );
}

// ---------- the live preview: their Hub, scaled into the card ----------
function Stage({ mode, children }: { mode: "desk" | "phone"; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [k_, setK] = useState(0.4);
  const W = mode === "desk" ? 1000 : 390, H = mode === "desk" ? 700 : 844;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setK(el.clientWidth / W);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [W]);
  return (
    <div ref={ref} className={`stage ${mode === "phone" ? "phone" : ""}`} style={{ height: Math.round(H * k_) }}>
      <div className={`hub ${mode}`} style={{ width: W, height: H, transform: `scale(${k_})` }}>{children}</div>
    </div>
  );
}

type Row = Record<string, unknown> & { id: string };
function MiniHub({ t, mode, company, contact, project, projects, phone, data, page, setPage }: {
  t: T; mode: "desk" | "phone"; company: string; contact: ContactRow; project: ProjectRow | null; projects: ProjectRow[]; phone: string;
  data: PreviewOut | null; page: Screen | null; setPage: (s: Screen) => void;
}) {
  const menu = (data?.menu ?? []).map((m) => m.screen).filter((s) => SCREEN[s]);
  const cur: Screen | null = page && menu.includes(page) ? page : menu[0] ?? null;
  const rows = (s: Screen) => ((data?.rows?.[s] ?? []) as Row[]);
  const ov = data?.menu.find((m) => m.screen === "overview");
  const showContact = !!ov?.fields.includes("contact");
  const top = (
    <div className="htop">
      {mode === "desk" && <span className="sp" />}
      <span className="hpill"><I n="folder" /><span>{project?.name ?? "—"}</span>{projects.length > 1 && <I n="down" />}</span>
      {mode === "desk" && <span className="sp" />}
      <span className="hround"><I n="bell" /></span>
      <span className={`pav hme ${avCls(contact.kind)}`}>{initials(who(contact))}</span>
    </div>
  );
  const proj = (
    <div className="hcard hproj">
      <div>
        <h2>{project?.name}</h2>
        {ov?.fields.includes("address") && project?.address && <div className="addr">{shortAddress(project.address)}</div>}
        <span className="shared"><span className="gmk">{initials(company)}</span>{t("portals.pv.sharedBy", { company })}</span>
      </div>
      {showContact && (
        <div className="kv"><div><i>{t("portals.pv.contact")}</i>{t("portals.pv.office", { company })}</div>{phone && <div><i>{t("portals.pv.phone")}</i>{phone}</div>}</div>
      )}
    </div>
  );
  const body = !data ? <div className="hcard hempty">{t("portals.loading")}</div>
    : !cur ? <div className="hcard hpage"><div><h3>{t("portals.pv.nothingTitle")}</h3><div className="s">{t("portals.pv.nothing", { company })}</div></div></div>
    : <Page t={t} s={cur} rows={rows(cur)} all={rows} menu={menu} fields={data.menu.find((m) => m.screen === cur)?.fields ?? []} kind={contact.kind} />;
  if (mode === "desk") {
    return (
      <>
        <aside className="hside">
          <div className="top"><span className="gmk">{initials(company)}</span><b>{company}</b></div>
          {menu.map((s, i) => (
            <div key={s}>
              {SCREENS.find((x) => x.id === s)!.group !== SCREEN[menu[i - 1] ?? s]?.group || i === 0 ? <div className="h">{t(k(`portals.grp.${SCREEN[s].group}`))}</div> : null}
              <a aria-current={s === cur ? "page" : undefined} onClick={() => setPage(s)}><I n={ICON[s]} /><span>{screenName(t, s)}</span>{s !== "overview" && rows(s).length > 0 && <span className="n">{rows(s).length}</span>}</a>
            </div>
          ))}
          <div className="me"><span className={`pav ${avCls(contact.kind)}`}>{initials(who(contact))}</span><div><b>{who(contact)}</b><small>{t("portals.pv.settings")}</small></div></div>
        </aside>
        <div className="hmain">{top}{proj}{body}</div>
      </>
    );
  }
  const bar = menu.length > 5 ? menu.slice(0, 4) : menu;
  return (
    <>
      <div className="hstatus"><span>9:41</span><span><i /></span></div>
      <div className="hmain">{top}{proj}{body}</div>
      <nav className="hbar">
        {bar.map((s) => <a key={s} aria-current={s === cur ? "page" : undefined} onClick={() => setPage(s)}><I n={ICON[s]} />{t(k(`portals.short.${s}`))}</a>)}
        {menu.length > 5 && <a><I n="more" />{t("portals.pv.more")}</a>}
      </nav>
    </>
  );
}

function Page({ t, s, rows, all, menu, fields, kind }: { t: T; s: Screen; rows: Row[]; all: (s: Screen) => Row[]; menu: Screen[]; fields: string[]; kind: Kind }) {
  const lang = t.lang;
  const d = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? fmtDate(lang, v.slice(0, 10), { month: "short", day: "numeric" }) : "");
  const head = (sub: string, pct?: number) => (
    <div className="hcard hpage"><div style={{ flex: 1 }}><h3>{screenName(t, s)}</h3><div className="s">{sub}</div>{pct !== undefined && <div className="prog"><i style={{ width: `${pct}%` }} /></div>}</div></div>
  );
  const empty = <div className="hcard hempty">{t("portals.pv.none")}</div>;
  if (s === "overview") {
    const ph = all("schedule");
    const pct = ph.length ? Math.round(ph.reduce((a, p) => a + (Number(p.pct) || (p.status === "done" ? 100 : 0)), 0) / ph.length) : null;
    const tiles: [string, string, string | number, string][] = [];
    if (fields.includes("progress") && pct !== null) tiles.push(["phases", "#6aa8ff", `${pct}%`, t("portals.pv.done")]);
    if (menu.includes("punch")) tiles.push(["punch", "#5ee69a", all("punch").filter((r) => r.status !== "done").length, t("portals.pv.openPunch")]);
    if (menu.includes("rfis")) tiles.push(["rfi", "#ffc95c", all("rfis").filter((r) => !/answered|closed/.test(String(r.status ?? ""))).length, t("portals.pv.openRfis")]);
    if (menu.includes("photos") && tiles.length < 3) tiles.push(["camera", "#9b8cff", all("photos").length, t("portals.pv.photoDays")]);
    return (
      <>
        {head(t("portals.pv.welcome"), fields.includes("progress") && pct !== null ? pct : undefined)}
        {tiles.length > 0 && (
          <div className="ov">{tiles.slice(0, 3).map(([ic, col, big, lbl]) => (
            <div key={lbl} className="hcard kpi"><span className="ki" style={{ background: `${col}22`, color: col, boxShadow: `inset 0 0 0 1px ${col}55` }}><I n={ic} /></span><div><b>{big}</b><span>{lbl}</span></div></div>
          ))}</div>
        )}
      </>
    );
  }
  if (s === "schedule") {
    return (<>{head(t("portals.pv.phases"))}
      {rows.length === 0 ? empty : <div className="hcard hlist">{rows.slice(0, 8).map((r) => {
        const pct = Number(r.pct) || (r.status === "done" ? 100 : 0);
        return <div key={r.id} className="phase"><div><b>{String(r.name ?? "")}</b><span>{[d(r.start), d(r.finish)].filter(Boolean).join(" – ")}</span></div>
          <div className="trk"><i className={pct >= 100 ? "done" : ""} style={{ width: `${Math.max(pct, 3)}%` }} /></div><div className="pc">{fields.includes("progress") ? `${pct}%` : ""}</div></div>;
      })}</div>}</>);
  }
  if (s === "punch") {
    const cols: [string, string, (r: Row) => boolean][] = [
      ["open", "#ffc95c", (r) => !/done|in-progress|doing/.test(String(r.status ?? ""))],
      ["in-progress", "#6aa8ff", (r) => /in-progress|doing/.test(String(r.status ?? ""))],
      ["done", "#5ee69a", (r) => r.status === "done"],
    ];
    return (<>{head(kind === "sub" ? t("portals.pv.punchSub") : t("portals.pv.punch"))}
      {rows.length === 0 ? empty : <div className="board">{cols.map(([st, col, f]) => {
        const xs = rows.filter(f);
        return <div key={st} className="hcol"><div className="ch"><i style={{ background: col }} />{stLabel(t, st)} <span>{xs.length}</span></div>
          {xs.slice(0, 4).map((r) => <div key={r.id} className={`picard ${st === "done" ? "done" : ""}`}><div className="tt">{String(r.title ?? "")}</div>
            <div className="mt">{typeof r.location === "string" && r.location ? <span className="tg">{r.location}</span> : null}{r.due ? <span>{d(r.due)}</span> : null}</div></div>)}
        </div>;
      })}</div>}</>);
  }
  if (s === "photos") {
    return (<>{head(t("portals.pv.photos"))}
      {rows.length === 0 ? empty : <div className="hcard photos">{rows.slice(0, 8).map((r) => {
        const th = Array.isArray(r.thumbs) ? (r.thumbs as { f: string }[])[0]?.f : null;
        return <i key={r.id} style={th ? { backgroundImage: `url(${th})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined} />;
      })}</div>}</>);
  }
  if (s === "estimates" || s === "budget") {
    return (<>{head(t(s === "estimates" ? "portals.pv.estSub" : "portals.pv.budSub"))}
      {rows.length === 0 ? empty : <div className="hcard hlist">{rows.slice(0, 8).map((r) => (
        <div key={r.id} className="hrow"><span className="ri"><I n={ICON[s]} /></span><div className="t"><b>{String(r.title ?? "")}</b>
          {s === "budget" && r.spent != null && <span>{t("portals.pv.spent", { amt: money(Number(r.spent)) })}</span>}</div>
          <span className="amt">{money(Number(s === "budget" ? r.budget ?? r.left ?? 0 : r.amount ?? 0))}</span></div>
      ))}</div>}</>);
  }
  const title = (r: Row) => {
    switch (s) {
      case "rfis": return `${r.number != null ? `RFI ${r.number} · ` : ""}${r.subject ?? ""}`;
      case "closeout": return String(r.item ?? "");
      case "changes": return `CO ${r.number ?? ""}${r.description ? ` · ${r.description}` : ""}`;
      case "draws": return t("portals.pv.draw", { n: String(r.number ?? "") });
      case "invoices": return `${r.vendor ? `${r.vendor} · ` : ""}${r.invoiceNo ?? ""}`;
      default: return String(r.title ?? r.name ?? "");
    }
  };
  const sub = (r: Row) => [d(r.date ?? r.sentOn ?? r.requestedDate ?? r.invoiceDate ?? r.due ?? r.signedOn), typeof r.location === "string" ? r.location : "", typeof r.rev === "string" ? (/^\d/.test(r.rev) ? `Rev ${r.rev}` : r.rev) : ""].filter(Boolean).join(" · ");
  const amt = (r: Row) => { const v = r.amount ?? r.requestedAmount; return typeof v === "number" ? money(v) : ""; };
  const st = (r: Row) => (s === "closeout" ? (r.done === undefined ? "" : r.done ? "done" : "open") : r.status);
  return (<>{head(t("portals.pv.items"))}
    {rows.length === 0 ? empty : <div className="hcard hlist">{rows.slice(0, 8).map((r) => (
      <div key={r.id} className="hrow"><span className="ri"><I n={ICON[s]} /></span><div className="t"><b>{title(r)}</b>{sub(r) && <span>{sub(r)}</span>}</div>
        {amt(r) && <span className="amt">{amt(r)}</span>}{st(r) ? <span className={`stt ${stCls(st(r))}`}>{stLabel(t, st(r))}</span> : null}</div>
    ))}</div>}</>);
}

// ---------- create a portal / edit a contact ----------
function Dialog({ t, mode, edit, contacts, portals, projects, onlyProject, company, onClose, onCreated, onOpen, onSaved }: {
  t: T; mode: "create" | "edit"; edit: ContactRow | null; contacts: ContactRow[]; portals: PortalRow[]; projects: ProjectRow[]; onlyProject: string | null; company: string;
  onClose: () => void; onCreated: (portal: string) => void; onOpen: (portal: string) => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | Kind>("all");
  const [more, setMore] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState(mode === "edit" || contacts.length === 0);
  const [f, setF] = useState({ name: edit?.name ?? "", org: edit?.org ?? "", email: edit?.email ?? "", phone: edit?.phone ?? "", kind: (edit?.kind ?? "sub") as Kind, trade: edit?.trade ?? "" });
  const [projs, setProjs] = useState<string[]>(onlyProject ? [onlyProject] : projects.length === 1 ? [projects[0]!.id] : []);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const portalOf = (c: string) => portals.find((p) => p.contact === c)?.id ?? null;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const list = contacts.filter((c) => (filter === "all" || c.kind === filter) && (!q.trim() || `${c.name} ${c.org ?? ""} ${c.email} ${c.trade ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())));
  const shown = more || q ? list : list.slice(0, 5);
  const selC = contacts.find((c) => c.id === sel) ?? null;
  const kindNow: Kind = adding ? f.kind : selC?.kind ?? "sub";
  const nameNow = adding ? (f.org.trim() || f.name.trim() || t("portals.them")) : selC ? who(selC) : t("portals.them");
  // no name typed or picked yet: "only their own items", never "only them's items" (design audit 2026-12-09)
  const named = adding ? !!(f.org.trim() || f.name.trim()) : !!selC;
  const crew = isPayrollCrew(f.name) || isPayrollCrew(f.org);

  const submit = async () => {
    setErr("");
    if (adding) {
      if (crew) { setErr(t("portals.eCrew")); return; }
      if (!f.name.trim()) { setErr(t("portals.eName")); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) { setErr(t("portals.eEmail")); return; }
      if (f.kind === "sub" && !f.org.trim()) { setErr(t("portals.eOrg")); return; }
    } else if (!sel) { setErr(t("portals.ePick")); return; }
    if (mode === "create" && projs.length === 0) { setErr(t("portals.eProjects")); return; }
    setBusy(true);
    let cid = sel;
    if (adding) {
      const r = await saveContact({ id: edit?.id ?? null, name: f.name.trim(), org: f.org.trim(), kind: f.kind, trade: f.kind === "sub" ? f.trade.trim() : "", email: f.email.trim(), phone: f.phone.trim() });
      if (!r.ok) { setBusy(false); setErr(r.error); return; }
      cid = r.data;
    }
    if (mode === "edit") { setBusy(false); toast.show(t("portals.contactSaved")); onSaved(); return; }
    const r = await createPortal(cid!, projs);
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    toast.show(t("portals.createdToast", { name: nameNow }));
    onCreated(r.data);
  };

  const starts = DEFAULT_SCREENS[kindNow].map((s) => screenName(t, s));
  return (
    <>
      <div className="pscrim" onClick={onClose} />
      <div className="dlg ptl" role="dialog" aria-modal="true" aria-labelledby="pdlg-t">
        <div className="dlg-h">
          <div><h2 id="pdlg-t">{mode === "edit" ? t("portals.editTitle") : t("portals.create")}</h2><p>{mode === "edit" ? t("portals.editSub") : t("portals.createSub")}</p></div>
          <button type="button" className="dlg-x" aria-label={t("portals.close")} onClick={onClose}><I n="x" /></button>
        </div>
        <div className="dlg-b">
          {mode === "create" && contacts.length > 0 && (
            <>
              <div className="psearch"><I n="search" /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("portals.searchPh")} aria-label={t("portals.searchAria")} autoFocus /></div>
              <div className="filt">
                {(["all", "client", "sub", "architect"] as const).map((x) => (
                  <button key={x} type="button" className="pchip" aria-pressed={filter === x} onClick={() => setFilter(x)}>{t(k(`portals.filter.${x}`))}</button>
                ))}
              </div>
              <div className="clist" role="radiogroup" aria-label={t("portals.searchAria")}>
                {shown.length === 0 && <div className="crow empty">{t("portals.noMatch")}</div>}
                {shown.map((c) => {
                  const has = portalOf(c.id);
                  return (
                    <button key={c.id} type="button" role="radio" aria-checked={sel === c.id} className={`crow ${sel === c.id ? "sel" : ""}`}
                      onClick={() => { if (has) { onOpen(has); return; } setSel(c.id); setAdding(false); }}>
                      <span className={`radio ${sel === c.id ? "on" : ""}`} />
                      <span className={`pav ${avCls(c.kind)}`}>{initials(who(c))}</span>
                      <div className="t"><b>{who(c)}</b><span>{c.org?.trim() ? `${c.name} · ` : ""}{c.kind === "sub" && c.trade ? c.trade : c.email}</span></div>
                      <span className={`tchip ${avCls(c.kind)}`}>{kindLine(t, c)}</span>
                      {has && <span className="has">{t("portals.hasPortal")}</span>}
                    </button>
                  );
                })}
                {!more && !q && list.length > 5 && <button type="button" className="crow more" onClick={() => setMore(true)}><span className="faint">{t("portals.showMore", { n: list.length - 5 })}</span></button>}
              </div>
            </>
          )}
          <div className={`addnew ${adding ? "on" : ""}`}>
            {mode === "create" && (
              <button type="button" className="addnew-h" aria-expanded={adding} onClick={() => { setAdding((v) => !v); setSel(null); }}>
                <span className="plus"><I n="plus" /></span>{t("portals.addNew")}<span style={{ marginLeft: "auto" }} className="faint">{t("portals.notInList")}</span>
              </button>
            )}
            {adding && (
              <div className="addnew-b" style={mode === "edit" ? { paddingTop: 14 } : undefined}>
                <label className="fl">{t("portals.fName")}<input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="off" /></label>
                <label className="fl">{t("portals.fCompany")}<input className="input" value={f.org} onChange={(e) => setF({ ...f, org: e.target.value })} autoComplete="off" /></label>
                <label className="fl"><span>{t("portals.fEmail")} <span className="hint">· {t("portals.fEmailHint")}</span></span><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" /></label>
                <div className="fl full">{t("portals.fType")}
                  <div className="pills" role="radiogroup" aria-label={t("portals.fType")}>
                    {(["client", "sub", "architect", "other"] as Kind[]).map((x) => (
                      <button key={x} type="button" className="pill" role="radio" aria-checked={f.kind === x} disabled={mode === "edit" && !!portalOf(edit!.id) && x !== edit!.kind}
                        onClick={() => setF({ ...f, kind: x })}>{t(k(`portals.kind.${x}`))}</button>
                    ))}
                  </div>
                </div>
                {f.kind === "sub" && (
                  <div className="fl full">{t("portals.fTrade")}
                    <div className="pills" role="radiogroup" aria-label={t("portals.fTrade")}>
                      {TRADES.filter((x) => x !== "Framing").map((x) => (
                        <button key={x} type="button" className="pill" role="radio" aria-checked={f.trade === x} onClick={() => setF({ ...f, trade: x })}>{t(k(`portals.trade.${x}`))}</button>
                      ))}
                      <input className="input" style={{ width: 150, height: 34, borderRadius: 999 }} placeholder={t("portals.tradeOther")} aria-label={t("portals.tradeOther")}
                        value={TRADES.includes(f.trade) ? "" : f.trade} onChange={(e) => setF({ ...f, trade: e.target.value })} />
                    </div>
                  </div>
                )}
                <label className="fl">{t("portals.fPhone")} <input className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="off" /></label>
                {crew && <div className="ferr" role="alert">{t("portals.eCrew")}</div>}
              </div>
            )}
          </div>
          {mode === "create" && (
            <>
              <div className="dlg-sect">
                <div className="q">{t("portals.whichProjects")} <span>{t("portals.onlyThese")}</span></div>
                <div className="pills">
                  {projects.map((p) => {
                    const on = projs.includes(p.id);
                    return (
                      <button key={p.id} type="button" className="pill" role="checkbox" aria-checked={on} onClick={() => setProjs(on ? projs.filter((x) => x !== p.id) : [...projs, p.id])}>
                        <span className="ck">{on ? "✓" : ""}</span>{p.name}
                      </button>
                    );
                  })}
                  {projects.length === 0 && <span className="faint">{t("portals.noHubProjects")}</span>}
                </div>
              </div>
              <div className="starts"><I n="spark" /><div>{t(k(`portals.starts.${kindNow}${kindNow === "sub" && !named ? "Anon" : ""}`), { list: starts.join(", "), co: nameNow })}</div></div>
            </>
          )}
          {err && <div className="ferr" role="alert" style={{ marginTop: 10 }}>{err}</div>}
        </div>
        <div className="dlg-f">
          <span className="faint">{mode === "create" ? t("portals.nothingSent") : t("portals.editNote", { company })}</span>
          <span className="spacer" />
          <button className="btn" type="button" onClick={onClose}>{t("portals.cancel")}</button>
          <button className="btn primary" type="button" disabled={busy || (adding && crew)} onClick={submit}>{mode === "edit" ? t("portals.save") : t("portals.createBtn")}</button>
        </div>
      </div>
    </>
  );
}
