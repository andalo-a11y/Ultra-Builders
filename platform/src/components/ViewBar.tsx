"use client";
// The view toolbar (views plan step 3): saved views as tabs, then Fields / Filter / Sort / Group panels.
// Works with any list: the page passes its fields (lib/views.ts) and the rows; this only decides what shows.
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { deleteCompanyView, saveCompanyView, saveViews } from "@/app/actions";
import { useToast } from "@/components/Toast";
import { cleanPage, companyRowId, companyViews, COMPANY_PREFIX, defaultView, isHidden, orderedFields, sameSettings, settingsOf, LIMITS,
  type CompanyViewRow, type Field, type FilterOp, type PageViews, type View } from "@/lib/views";

export interface CompanyViewsProps { companyId: string; rows: CompanyViewRow[]; canManage: boolean }

// Keeps a page's views. Personal ones save (debounced) to the person's own preferences. Company ones (saved_views)
// can be tweaked by anyone, but a tweak stays on that screen until a manager presses "Save for everyone".
export function useViews<T>(page: string, fields: Field<T>[], stored: unknown, company?: CompanyViewsProps) {
  const [pv, setPv] = useState<PageViews>(() => cleanPage(stored, fields));
  const [shared, setShared] = useState<View[]>(() => companyViews(company?.rows, fields));
  const [drafts, setDrafts] = useState<Record<string, View>>({});
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { show } = useToast();
  const update = (next: PageViews) => {
    setPv(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => { const r = await saveViews(page, next); if (!r.ok) show(r.error); }, 600);
  };
  const saved = shared.find((v) => v.id === pv.active);
  const isCompany = !!saved;
  const view = (saved && (drafts[saved.id] ?? saved)) ?? pv.views.find((v) => v.id === pv.active) ?? pv.views[0];
  const dirty = !!saved && !!drafts[saved.id] && !sameSettings(drafts[saved.id], saved);
  const setView = (v: View) => {
    if (isCompany) setDrafts({ ...drafts, [v.id]: v });
    else update({ ...pv, views: pv.views.map((x) => (x.id === v.id ? v : x)) });
  };
  const select = (id: string) => update({ ...pv, active: id });
  const dropDraft = (id: string) => { const d = { ...drafts }; delete d[id]; setDrafts(d); };
  const run = async <R,>(fn: () => Promise<{ ok: true; data: R } | { ok: false; error: string }>, done: (r: R) => void, msg?: string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return show(r.error);
    done(r.data);
    if (msg) show(msg);
  };
  const co = company && {
    canManage: company.canManage,
    // save this company view's changes (or a new name) for everyone
    save: () => company && saved && run(() => saveCompanyView(company.companyId, page, companyRowId(saved.id), saved.name, settingsOf(view)),
      () => { setShared(shared.map((x) => (x.id === saved.id ? { ...view, name: saved.name } : x))); dropDraft(saved.id); }, "Saved for everyone"),
    // rename only: keeps the saved settings (and any unsaved tweak stays a tweak)
    rename: (name: string) => company && saved && name !== saved.name && run(() => saveCompanyView(company.companyId, page, companyRowId(saved.id), name, settingsOf(saved)),
      () => { setShared(shared.map((x) => (x.id === saved.id ? { ...x, name } : x))); if (drafts[saved.id]) setDrafts({ ...drafts, [saved.id]: { ...drafts[saved.id], name } }); }),
    // share the current view with the company as a new company view
    publish: (name: string) => company && run(() => saveCompanyView(company.companyId, page, null, name, settingsOf(view)),
      (id) => { const nv = { ...view, id: COMPANY_PREFIX + id, name }; setShared([...shared, nv]); update({ ...pv, active: nv.id }); }, "Shared with the company"),
    remove: () => company && saved && run(() => deleteCompanyView(companyRowId(saved.id)),
      () => { setShared(shared.filter((x) => x.id !== saved.id)); dropDraft(saved.id); update({ ...pv, active: pv.views[0].id }); }, "Company view deleted"),
    discard: () => saved && dropDraft(saved.id),
  };
  // copy whatever is on screen into the person's own views
  const copyToMine = () => {
    if (pv.views.length >= LIMITS.views) return show("You have the most views allowed here. Delete one first.");
    const id = "v" + Date.now().toString(36);
    update({ active: id, views: [...pv.views, { ...view, id, name: view.name.slice(0, LIMITS.name) }] });
    if (saved) dropDraft(saved.id);
  };
  return { pv, view, setView, update, select, shared, isCompany, dirty, busy, co, copyToMine };
}

const OPS: Record<string, { id: FilterOp; label: string }[]> = {
  text: [{ id: "contains", label: "contains" }, { id: "is", label: "is" }, { id: "is_not", label: "is not" }, { id: "empty", label: "is empty" }, { id: "not_empty", label: "is not empty" }],
  choice: [{ id: "is", label: "is" }, { id: "is_not", label: "is not" }, { id: "empty", label: "is empty" }, { id: "not_empty", label: "is not empty" }],
  people: [{ id: "is", label: "includes" }, { id: "is_not", label: "doesn’t include" }, { id: "empty", label: "is empty" }, { id: "not_empty", label: "is not empty" }],
  date: [{ id: "before", label: "is before" }, { id: "after", label: "is after" }, { id: "is", label: "is on" }, { id: "empty", label: "is empty" }, { id: "not_empty", label: "is not empty" }],
  number: [{ id: "is", label: "=" }, { id: "before", label: "<" }, { id: "after", label: ">" }, { id: "empty", label: "is empty" }, { id: "not_empty", label: "is not empty" }],
};
const noValue = (op: FilterOp) => op === "empty" || op === "not_empty";

function glide(update: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!d.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  d.startViewTransition(() => flushSync(update));
}

// a small panel under its button; closes on outside click or Escape
function Pop({ label, badge, children, name }: { label: string; badge?: string; children: React.ReactNode; name: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="vb-wrap" ref={ref}>
      <button type="button" className={`btn sm ${badge ? "vb-on" : ""}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        {label}{badge && <span className="vb-badge">{badge}</span>}
      </button>
      {open && <div className="vb-pop" role="dialog" aria-label={name}>{children}</div>}
    </div>
  );
}

export default function ViewBar<T>({ fields, pv, view, setView, update, select, shared, isCompany, dirty, busy, co, copyToMine }:
  { fields: Field<T>[] } & ReturnType<typeof useViews<T>>) {
  const [renaming, setRenaming] = useState(false);
  const ordered = orderedFields(fields, view);
  const hiddenCount = fields.filter((f) => isHidden(f, view)).length;
  const moveField = (from: number, to: number) => {
    if (to < 0 || to >= ordered.length) return;
    const keys = ordered.map((f) => f.key); const [k] = keys.splice(from, 1); keys.splice(to, 0, k);
    glide(() => setView({ ...view, order: keys }));
  };
  const toggleField = (key: string, on: boolean) =>
    setView({ ...view, hidden: on ? view.hidden.filter((k) => k !== key) : [...view.hidden, key] });
  const fieldOf = (key: string) => fields.find((f) => f.key === key)!;
  const filterable = fields;
  const groupable = fields.filter((f) => f.kind === "choice" || f.kind === "people" || f.kind === "text");
  const canRename = !isCompany || !!co?.canManage;

  const newView = (copy: boolean) => {
    if (pv.views.length >= LIMITS.views) return;
    const id = "v" + Date.now().toString(36);
    const base = copy ? { ...view } : defaultView(fields);
    update({ active: id, views: [...pv.views, { ...base, id, name: copy ? `${view.name} copy`.slice(0, LIMITS.name) : `View ${pv.views.length + 1}` }] });
    setRenaming(true);
  };
  const removeView = () => {
    const rest = pv.views.filter((v) => v.id !== view.id);
    update({ active: rest[0].id, views: rest });
  };
  const share = () => {
    const name = prompt("Name for everyone in the company to see:", view.name)?.trim().slice(0, LIMITS.name);
    if (name) co?.publish(name);
  };
  const removeShared = () => { if (confirm(`Delete “${view.name}” for everyone in the company?`)) co?.remove(); };
  const finishRename = (value: string) => {
    const name = value.trim().slice(0, LIMITS.name);
    setRenaming(false);
    if (!name) return;
    if (isCompany) co?.rename(name); else setView({ ...view, name });
  };
  const tab = (v: View, company: boolean) => v.id === view.id && renaming ? (
    <input key={v.id} className="input vb-rename" autoFocus defaultValue={v.name} maxLength={LIMITS.name} aria-label="View name"
      onBlur={(e) => finishRename(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLInputElement).blur(); }} />
  ) : (
    <button key={v.id} type="button" role="tab" aria-selected={v.id === view.id} className={`vb-tab${company ? " co" : ""}`}
      onClick={() => v.id === view.id ? canRename && setRenaming(true) : select(v.id)}
      title={v.id === view.id && canRename ? "Click to rename" : company ? "Company view" : undefined}>
      {company && <span className="vb-co" aria-hidden>●</span>}{v.name}{company && <span className="sr-only"> (company view)</span>}
    </button>
  );

  return (
    <div className="vb">
      <div className="vb-tabs" role="tablist" aria-label="Saved views">
        {pv.views.map((v) => tab(v, false))}
        {shared.length > 0 && <span className="vb-sep" role="presentation">Company</span>}
        {shared.map((v) => tab(v, true))}
        <Pop label="＋" name="New view">
          <button type="button" className="vb-item" onClick={() => newView(false)}>New view</button>
          {isCompany
            ? <button type="button" className="vb-item" onClick={copyToMine}>Copy “{view.name}” to my views</button>
            : <button type="button" className="vb-item" onClick={() => newView(true)}>Copy “{view.name}”</button>}
          {co?.canManage && <button type="button" className="vb-item" disabled={busy} onClick={share}>Share “{view.name}” with the company…</button>}
          {!isCompany && view.id !== "default" && <button type="button" className="vb-item danger" onClick={removeView}>Delete “{view.name}”</button>}
          {isCompany && co?.canManage && <button type="button" className="vb-item danger" disabled={busy} onClick={removeShared}>Delete “{view.name}” for everyone</button>}
        </Pop>
      </div>
      {isCompany && dirty && (
        <div className="vb-dirty" role="status">
          <span>{co?.canManage ? "Changed. Only you see this until you save it." : "Changed. Only you see this. Company views are saved by the office."}</span>
          <span className="spacer" />
          {co?.canManage && <button type="button" className="btn sm primary" disabled={busy} onClick={() => co.save()}>Save for everyone</button>}
          <button type="button" className="btn sm" onClick={copyToMine}>Copy to my views</button>
          <button type="button" className="btn sm ghost" onClick={() => co?.discard()}>Undo changes</button>
        </div>
      )}
      <div className="vb-tools">
        <Pop label="Fields" badge={hiddenCount ? `${hiddenCount} hidden` : undefined} name="Fields">
          <div className="vb-head"><b>Fields</b><span className="spacer" />
            <button type="button" className="btn sm ghost" onClick={() => setView({ ...view, hidden: [] })}>Show all</button>
            <button type="button" className="btn sm ghost" onClick={() => setView({ ...view, hidden: fields.filter((f) => !f.locked).map((f) => f.key) })}>Hide all</button>
          </div>
          <ul className="vb-fields">
            {ordered.map((f, i) => (
              <li key={f.key} style={{ viewTransitionName: "vf-" + f.key }}>
                <input type="checkbox" role="switch" className="ub-switch" checked={!isHidden(f, view)} disabled={f.locked}
                  aria-label={`Show ${f.label}`} onChange={(e) => toggleField(f.key, e.target.checked)} />
                <span className="grow">{f.label}</span>
                <button type="button" className="btn sm ghost icon" aria-label={`Move ${f.label} up`} disabled={i === 0} onClick={() => moveField(i, i - 1)}>↑</button>
                <button type="button" className="btn sm ghost icon" aria-label={`Move ${f.label} down`} disabled={i === ordered.length - 1} onClick={() => moveField(i, i + 1)}>↓</button>
              </li>
            ))}
          </ul>
        </Pop>
        <Pop label="Filter" badge={view.filters.length ? String(view.filters.length) : undefined} name="Filter">
          <div className="vb-head"><b>Show rows where…</b></div>
          {view.filters.map((flt, i) => {
            const f = fieldOf(flt.key); const ops = OPS[f.kind];
            const set = (patch: Partial<typeof flt>) => setView({ ...view, filters: view.filters.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
            return (
              <div key={i} className="vb-filter">
                <select className="input" aria-label="Field" value={flt.key} onChange={(e) => set({ key: e.target.value, op: OPS[fieldOf(e.target.value).kind][0].id, value: "" })}>
                  {filterable.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                </select>
                <select className="input" aria-label="Condition" value={flt.op} onChange={(e) => set({ op: e.target.value as FilterOp })}>
                  {ops.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
                {!noValue(flt.op) && (f.choices
                  ? <select className="input" aria-label="Value" value={flt.value ?? ""} onChange={(e) => set({ value: e.target.value })}>
                      <option value="">Choose…</option>{f.choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  : <input className="input" aria-label="Value" type={f.kind === "date" ? "date" : f.kind === "number" ? "number" : "text"}
                      value={flt.value ?? ""} maxLength={LIMITS.value} onChange={(e) => set({ value: e.target.value })} />)}
                <button type="button" className="btn sm ghost icon" aria-label="Remove filter" onClick={() => setView({ ...view, filters: view.filters.filter((_, j) => j !== i) })}>✕</button>
              </div>
            );
          })}
          {view.filters.length < LIMITS.filters && (
            <button type="button" className="btn sm" onClick={() => setView({ ...view, filters: [...view.filters, { key: filterable[0].key, op: OPS[filterable[0].kind][0].id, value: "" }] })}>＋ Add filter</button>
          )}
        </Pop>
        <Pop label="Sort" badge={view.sort ? fieldOf(view.sort.key)?.label : undefined} name="Sort">
          <div className="vb-head"><b>Sort by</b></div>
          <div className="vb-filter">
            <select className="input" aria-label="Sort by" value={view.sort?.key ?? ""} onChange={(e) => setView({ ...view, sort: e.target.value ? { key: e.target.value, dir: view.sort?.dir ?? "asc" } : null })}>
              <option value="">No sorting</option>{fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
            {view.sort && <div className="seg">
              <button type="button" aria-pressed={view.sort.dir === "asc"} onClick={() => setView({ ...view, sort: { ...view.sort!, dir: "asc" } })}>A → Z</button>
              <button type="button" aria-pressed={view.sort.dir === "desc"} onClick={() => setView({ ...view, sort: { ...view.sort!, dir: "desc" } })}>Z → A</button>
            </div>}
          </div>
        </Pop>
        <Pop label="Group" badge={view.group ? fieldOf(view.group)?.label : undefined} name="Group">
          <div className="vb-head"><b>Group rows by</b></div>
          <select className="input" aria-label="Group by" value={view.group ?? ""} onChange={(e) => setView({ ...view, group: e.target.value || null })}>
            <option value="">No grouping</option>{groupable.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </Pop>
      </div>
    </div>
  );
}
