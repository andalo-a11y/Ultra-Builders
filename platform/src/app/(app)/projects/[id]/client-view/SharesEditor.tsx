"use client";
// Publish, change and unpublish views for this project's clients and subs (0014 view_shares).
// The database checks every rule again (who may publish, allowed fields and filters, people on the project).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteViewShare, saveViewShare, type ViewShareInput } from "@/app/actions";
import { defaultGuestFields, FILTER_KEYS, GUEST_FIELDS, type GuestPage } from "@/lib/guest";
import { GUEST_LABEL } from "@/lib/roles";
import type { GuestRole } from "@/lib/types";
import { useToast } from "@/components/Toast";

export interface ShareRow {
  id: string; page: GuestPage; name: string; audience: "clients" | "subs" | "people"; people: string[]; fields: string[];
  filters: { key: string; op: string; value?: string }[]; settings: ViewShareInput["settings"]; updated_at: string;
}
interface GuestPerson { user_id: string; name: string; role: GuestRole; org: string | null }

const AUDIENCE = { clients: "Client & architect", subs: "All subs (each sees only their own items)", people: "Chosen people" } as const;
const OPS: { id: string; label: string; needsValue: boolean }[] = [
  { id: "is", label: "is", needsValue: true }, { id: "is_not", label: "is not", needsValue: true },
  { id: "contains", label: "contains", needsValue: true }, { id: "empty", label: "is empty", needsValue: false },
  { id: "not_empty", label: "is not empty", needsValue: false }, { id: "before", label: "is before", needsValue: true },
  { id: "after", label: "is after", needsValue: true },
];
const label = (k: string) => GUEST_FIELDS.find((f) => f.key === k)?.label ?? k;

export default function SharesEditor({ projectId, page, shares, guests }: { projectId: string; page: GuestPage; shares: ShareRow[]; guests: GuestPerson[] }) {
  const [editing, setEditing] = useState<ShareRow | "new" | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { show } = useToast();
  const names = new Map(guests.map((g) => [g.user_id, g.name]));
  const unpublish = (s: ShareRow) => {
    if (!confirm(`Stop sharing “${s.name}”? They go back to the default view straight away.`)) return;
    start(async () => { const r = await deleteViewShare(projectId, s.id); if (!r.ok) return show(r.error); show("Unpublished"); router.refresh(); });
  };
  return (
    <section className="stack" style={{ gap: 10 }}>
      <div className="row"><h2 className="grow">Published views</h2>
        {!editing && <button type="button" className="btn primary sm" onClick={() => setEditing("new")}>＋ Share a view</button>}</div>
      {!shares.length && !editing && <p className="muted" style={{ margin: 0 }}>Nothing published. Clients see title, status, location, due date and notes; subs see title, status, location and due date.</p>}
      {editing === "new" && <ShareForm projectId={projectId} page={page} guests={guests} onDone={() => setEditing(null)} />}
      <ul className="gn-list">
        {shares.map((s) => editing !== "new" && editing?.id === s.id
          ? <li key={s.id}><ShareForm projectId={projectId} page={page} guests={guests} share={s} onDone={() => setEditing(null)} /></li>
          : (
            <li key={s.id} className="card gn-item">
              <div className="gn-main">
                <div className="gn-title"><b>{s.name}</b> <span className="chip">{s.audience === "people" ? s.people.map((p) => names.get(p) ?? "Someone removed").join(", ") : AUDIENCE[s.audience]}</span></div>
                <div className="muted">Shows: {["Title", ...s.fields.map(label)].join(", ")}</div>
                {s.filters.length > 0 && <div className="muted">Only: {s.filters.map((f) => `${label(f.key)} ${OPS.find((o) => o.id === f.op)?.label ?? f.op}${f.value ? ` “${f.value}”` : ""}`).join(" and ")}</div>}
              </div>
              <div className="gn-side row wrap">
                <a className="btn sm ghost" href={`?page=${page}&share=${s.id}`}>Preview</a>
                <button type="button" className="btn sm" onClick={() => setEditing(s)}>Change</button>
                <button type="button" className="btn sm ghost" disabled={pending} onClick={() => unpublish(s)}>Unpublish</button>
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
  const toggle = (xs: string[], x: string) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveViewShare(projectId, share?.id ?? null, { page, name, audience, people, fields, filters, settings: { sort, group } });
      if (!r.ok) return setErr(r.error);
      show(share ? "Changed. They see it straight away." : "Published. They see it straight away.");
      onDone(); router.push(`?page=${page}&share=${r.data}`); router.refresh();
    });
  };
  const shown = ["title", ...fields];
  return (
    <form onSubmit={submit} className="card pad stack" aria-label={share ? "Change shared view" : "Share a view"}>
      <label className="field">Name<input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} placeholder="e.g. Kitchen punch list" autoFocus /></label>
      <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0 }}>
        <legend className="k">Who sees it</legend>
        {(Object.keys(AUDIENCE) as ShareRow["audience"][]).map((a) => (
          <label key={a} className="row"><input type="radio" name="audience" checked={audience === a} onChange={() => setAudience(a)} /> {AUDIENCE[a]}</label>
        ))}
        {audience === "people" && (
          <div className="row wrap" style={{ paddingLeft: 24 }}>
            {!guests.length && <span className="faint">Nobody is invited to this project yet.</span>}
            {guests.map((g) => (
              <label key={g.user_id} className="chip" style={{ cursor: "pointer" }}>
                <input type="checkbox" checked={people.includes(g.user_id)} onChange={() => setPeople(toggle(people, g.user_id))} /> {g.name} · {GUEST_LABEL[g.role]}{g.org ? ` · ${g.org}` : ""}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0 }}>
        <legend className="k">Details they see (title always)</legend>
        <div className="row wrap">
          {GUEST_FIELDS.map((f) => (
            <label key={f.key} className="chip" style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={fields.includes(f.key)} onChange={() => setFields(toggle(fields, f.key))} /> {f.label}
            </label>
          ))}
        </div>
        {fields.includes("description") && <span className="faint">Check older items’ notes don’t hold internal remarks before sharing notes.</span>}
      </fieldset>
      <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0 }}>
        <legend className="k">Only show items where (optional)</legend>
        {filters.map((f, n) => {
          const op = OPS.find((o) => o.id === f.op);
          const set = (p: Partial<typeof f>) => setFilters(filters.map((x, m) => (m === n ? { ...x, ...p } : x)));
          return (
            <div key={n} className="row wrap">
              <select className="input" aria-label="Field" value={f.key} onChange={(e) => set({ key: e.target.value })}>
                {FILTER_KEYS.map((k) => <option key={k} value={k}>{label(k)}</option>)}
              </select>
              <select className="input" aria-label="Condition" value={f.op} onChange={(e) => set({ op: e.target.value })}>
                {OPS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              {op?.needsValue && <input className="input" aria-label="Value" value={f.value ?? ""} maxLength={200}
                type={f.key === "due" || f.key === "updated" ? "date" : "text"} placeholder={f.key === "status" ? "e.g. done" : ""}
                onChange={(e) => set({ value: e.target.value })} />}
              <button type="button" className="btn ghost sm" aria-label="Remove condition" onClick={() => setFilters(filters.filter((_, m) => m !== n))}>✕</button>
            </div>
          );
        })}
        {filters.length < 10 && <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setFilters([...filters, { key: "location", op: "is", value: "" }])}>＋ Add a condition</button>}
      </fieldset>
      <div className="row wrap">
        <label className="field">Sort by
          <select className="input" value={sort ? `${sort.key}:${sort.dir}` : ""} onChange={(e) => { const [k, d] = e.target.value.split(":"); setSort(k ? { key: k, dir: d === "desc" ? "desc" : "asc" } : null); }}>
            <option value="">Due date (default)</option>
            {shown.flatMap((k) => [<option key={k + "a"} value={`${k}:asc`}>{k === "title" ? "Title" : label(k)} ↑</option>, <option key={k + "d"} value={`${k}:desc`}>{k === "title" ? "Title" : label(k)} ↓</option>])}
          </select>
        </label>
        <label className="field">Group by
          <select className="input" value={group ?? ""} onChange={(e) => setGroup(e.target.value || null)}>
            <option value="">No grouping</option>
            {fields.filter((k) => k === "status" || k === "location" || k === "priority").map((k) => <option key={k} value={k}>{label(k)}</option>)}
          </select>
        </label>
      </div>
      {err && <div className="notice bad" role="alert">{err}</div>}
      <div className="row">
        <button className="btn primary" disabled={pending}>{pending ? "Saving…" : share ? "Save changes" : "Publish"}</button>
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
