"use client";
// Publish, change and unpublish views for this project's clients and subs (0014 view_shares).
// The database checks every rule again (who may publish, allowed fields and filters, people on the project).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteViewShare, saveViewShare, type ViewShareInput } from "@/app/actions";
import { defaultGuestFields, FILTER_KEYS, GUEST_FIELDS, type GuestPage } from "@/lib/guest";
import { guestL } from "@/lib/roles";
import { useT } from "@/components/I18n";
import { labelOf, type T } from "@/lib/i18n";
import type { GuestRole } from "@/lib/types";
import { useToast } from "@/components/Toast";

export interface ShareRow {
  id: string; page: GuestPage; name: string; audience: "clients" | "subs" | "people"; people: string[]; fields: string[];
  filters: { key: string; op: string; value?: string }[]; settings: ViewShareInput["settings"]; updated_at: string;
}
interface GuestPerson { user_id: string; name: string; role: GuestRole; org: string | null }

// words: off.cv.aud.* / off.cv.op.* / off.gf.* (stored values stay the ids)
const AUDIENCE = ["clients", "subs", "people"] as const;
const audL = (t: T, a: ShareRow["audience"]) => t(`off.cv.aud.${a}`);
const OPS: { id: string; needsValue: boolean }[] = [
  { id: "is", needsValue: true }, { id: "is_not", needsValue: true },
  { id: "contains", needsValue: true }, { id: "empty", needsValue: false },
  { id: "not_empty", needsValue: false }, { id: "before", needsValue: true },
  { id: "after", needsValue: true },
];
const opL = (t: T, id: string) => labelOf(t.lang, "off.cv.op." + id, id);
const fieldL = (t: T, k: string) => labelOf(t.lang, "off.gf." + k, GUEST_FIELDS.find((f) => f.key === k)?.label ?? k);

export default function SharesEditor({ projectId, page, shares, guests }: { projectId: string; page: GuestPage; shares: ShareRow[]; guests: GuestPerson[] }) {
  const [editing, setEditing] = useState<ShareRow | "new" | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { show } = useToast();
  const t = useT();
  const label = (k: string) => fieldL(t, k);
  const names = new Map(guests.map((g) => [g.user_id, g.name]));
  const unpublish = (s: ShareRow) => {
    if (!confirm(t("off.cv.stopConfirm", { name: s.name }))) return;
    start(async () => { const r = await deleteViewShare(projectId, s.id); if (!r.ok) return show(r.error); show(t("off.cv.tUnpublished")); router.refresh(); });
  };
  return (
    <section className="stack" style={{ gap: 10 }}>
      <div className="row"><h2 className="grow">{t("off.cv.published")}</h2>
        {!editing && <button type="button" className="btn primary sm" onClick={() => setEditing("new")}>＋ {t("off.cv.shareView")}</button>}</div>
      {!shares.length && !editing && <p className="muted" style={{ margin: 0 }}>{t("off.cv.nothingPub")}</p>}
      {editing === "new" && <ShareForm projectId={projectId} page={page} guests={guests} onDone={() => setEditing(null)} />}
      <ul className="gn-list">
        {shares.map((s) => editing !== "new" && editing?.id === s.id
          ? <li key={s.id}><ShareForm projectId={projectId} page={page} guests={guests} share={s} onDone={() => setEditing(null)} /></li>
          : (
            <li key={s.id} className="card gn-item">
              <div className="gn-main">
                <div className="gn-title"><b>{s.name}</b> <span className="chip">{s.audience === "people" ? s.people.map((p) => names.get(p) ?? t("off.cv.removed")).join(", ") : audL(t, s.audience)}</span></div>
                <div className="muted">{t("off.cv.shows")} {[t("off.gf.title"), ...s.fields.map(label)].join(", ")}</div>
                {s.filters.length > 0 && <div className="muted">{t("off.cv.only")} {s.filters.map((f) => `${label(f.key)} ${opL(t, f.op)}${f.value ? ` “${f.value}”` : ""}`).join(" " + t("off.cv.and") + " ")}</div>}
              </div>
              <div className="gn-side row wrap">
                <a className="btn sm ghost" href={`?page=${page}&share=${s.id}`}>{t("off.cv.preview")}</a>
                <button type="button" className="btn sm" onClick={() => setEditing(s)}>{t("off.cv.change")}</button>
                <button type="button" className="btn sm ghost" disabled={pending} onClick={() => unpublish(s)}>{t("off.cv.unpublish")}</button>
              </div>
            </li>
          ))}
      </ul>
    </section>
  );
}

function ShareForm({ projectId, page, guests, share, onDone }: { projectId: string; page: GuestPage; guests: GuestPerson[]; share?: ShareRow; onDone: () => void }) {
  const [name, setName] = useState(share?.name ?? "");
  const [audience, setAudience] = useState<ShareRow["audience"]>(share?.audience ?? "clients");
  const [people, setPeople] = useState<string[]>(share?.people ?? []);
  const [fields, setFields] = useState<string[]>(share?.fields ?? defaultGuestFields("client"));
  const [filters, setFilters] = useState(share?.filters ?? []);
  const [sort, setSort] = useState(share?.settings?.sort ?? null);
  const [group, setGroup] = useState(share?.settings?.group ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { show } = useToast();
  const t = useT();
  const label = (k: string) => fieldL(t, k);
  const toggle = (xs: string[], x: string) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveViewShare(projectId, share?.id ?? null, { page, name, audience, people, fields, filters, settings: { sort, group } });
      if (!r.ok) return setErr(r.error);
      show(share ? t("off.cv.tChanged") : t("off.cv.tPublished"));
      onDone(); router.push(`?page=${page}&share=${r.data}`); router.refresh();
    });
  };
  const shown = ["title", ...fields];
  return (
    <form onSubmit={submit} className="card pad stack" aria-label={share ? t("off.cv.changeView") : t("off.cv.shareView")}>
      <label className="field">{t("off.tm.name")}<input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} placeholder={t("off.cv.namePh")} autoFocus /></label>
      <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0 }}>
        <legend className="k">{t("off.cv.whoSees")}</legend>
        {AUDIENCE.map((a) => (
          <label key={a} className="row"><input type="radio" name="audience" checked={audience === a} onChange={() => setAudience(a)} /> {audL(t, a)}</label>
        ))}
        {audience === "people" && (
          <div className="row wrap" style={{ paddingLeft: 24 }}>
            {!guests.length && <span className="faint">{t("off.cv.nobody")}</span>}
            {guests.map((g) => (
              <label key={g.user_id} className="chip" style={{ cursor: "pointer" }}>
                <input type="checkbox" checked={people.includes(g.user_id)} onChange={() => setPeople(toggle(people, g.user_id))} /> {g.name} · {guestL(t, g.role)}{g.org ? ` · ${g.org}` : ""}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0 }}>
        <legend className="k">{t("off.cv.detailsSee")}</legend>
        <div className="row wrap">
          {GUEST_FIELDS.map((f) => (
            <label key={f.key} className="chip" style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={fields.includes(f.key)} onChange={() => setFields(toggle(fields, f.key))} /> {label(f.key)}
            </label>
          ))}
        </div>
        {fields.includes("description") && <span className="faint">{t("off.cv.checkNotes")}</span>}
      </fieldset>
      <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0 }}>
        <legend className="k">{t("off.cv.onlyWhere")}</legend>
        {filters.map((f, n) => {
          const op = OPS.find((o) => o.id === f.op);
          const set = (p: Partial<typeof f>) => setFilters(filters.map((x, m) => (m === n ? { ...x, ...p } : x)));
          return (
            <div key={n} className="row wrap">
              <select className="input" aria-label={t("off.cv.field")} value={f.key} onChange={(e) => set({ key: e.target.value })}>
                {FILTER_KEYS.map((k) => <option key={k} value={k}>{label(k)}</option>)}
              </select>
              <select className="input" aria-label={t("off.cv.cond")} value={f.op} onChange={(e) => set({ op: e.target.value })}>
                {OPS.map((o) => <option key={o.id} value={o.id}>{opL(t, o.id)}</option>)}
              </select>
              {op?.needsValue && <input className="input" aria-label={t("off.cv.value")} value={f.value ?? ""} maxLength={200}
                type={f.key === "due" || f.key === "updated" ? "date" : "text"} placeholder={f.key === "status" ? t("off.cv.valuePh") : ""}
                onChange={(e) => set({ value: e.target.value })} />}
              <button type="button" className="btn ghost sm" aria-label={t("off.cv.removeCond")} onClick={() => setFilters(filters.filter((_, m) => m !== n))}>✕</button>
            </div>
          );
        })}
        {filters.length < 10 && <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setFilters([...filters, { key: "location", op: "is", value: "" }])}>＋ {t("off.cv.addCond")}</button>}
      </fieldset>
      <div className="row wrap">
        <label className="field">{t("off.cv.sortBy")}
          <select className="input" value={sort ? `${sort.key}:${sort.dir}` : ""} onChange={(e) => { const [k, d] = e.target.value.split(":"); setSort(k ? { key: k, dir: d === "desc" ? "desc" : "asc" } : null); }}>
            <option value="">{t("off.cv.sortDefault")}</option>
            {shown.flatMap((k) => [<option key={k + "a"} value={`${k}:asc`}>{label(k)} ↑</option>, <option key={k + "d"} value={`${k}:desc`}>{label(k)} ↓</option>])}
          </select>
        </label>
        <label className="field">{t("off.cv.groupBy")}
          <select className="input" value={group ?? ""} onChange={(e) => setGroup(e.target.value || null)}>
            <option value="">{t("off.cv.noGroup")}</option>
            {fields.filter((k) => k === "status" || k === "location" || k === "priority").map((k) => <option key={k} value={k}>{label(k)}</option>)}
          </select>
        </label>
      </div>
      {err && <div className="notice bad" role="alert">{err}</div>}
      <div className="row">
        <button className="btn primary" disabled={pending}>{pending ? t("off.saving") : share ? t("off.cv.saveChanges") : t("off.cv.publish")}</button>
        <button type="button" className="btn ghost" onClick={onDone}>{t("off.cv.cancel")}</button>
      </div>
    </form>
  );
}
