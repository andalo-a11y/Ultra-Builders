"use client";
// The share builder's screen (0018): existing shares with Edit / Unpublish, and the step-by-step form —
// 1 who, 2 what, 3 which items, 4 which details, 5 preview as them, then publish. The database checks everything.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { deleteHubShare, previewHubShare, saveHubShare } from "@/app/actions";
import { useToast } from "@/components/Toast";
import HubSharedList from "@/components/HubSharedList";
import { AUDIENCE_LABEL, SECTIONS, SHARE_OPS, STATUS_LABEL, sectionOf, type GuestRow, type HubPage, type ShareRow } from "@/lib/hub-share";

type Guest = { id: string; name: string; role: string; kind: string; org: string | null };
type Rec = { id: string; title: string; status: string };
type Filter = { key: string; op: string; value: string };
type Draft = { id: string | null; name: string; audience: string; people: string[]; page: HubPage; mode: "all" | "cond" | "pick"; filters: Filter[]; pick: string[]; fields: string[] };

const defaults = (page: HubPage, audience: string) => (sectionOf(page)?.fields ?? []).filter((f) => (audience === "subs" ? f.sub : f.client)).map((f) => f.key);
const fresh = (): Draft => ({ id: null, name: "", audience: "clients", people: [], page: "hub-punch", mode: "all", filters: [], pick: [], fields: defaults("hub-punch", "clients") });
const fromRow = (s: ShareRow): Draft => ({ id: s.id, name: s.name, audience: s.audience, people: s.people ?? [], page: s.page as HubPage,
  mode: s.pick?.length ? "pick" : s.filters?.length ? "cond" : "all", filters: (s.filters ?? []).map((f) => ({ key: f.key, op: f.op, value: f.value ?? "" })), pick: s.pick ?? [], fields: s.fields ?? [] });

export default function ShareBuilder({ projectId, shares, records, guests, editId }: {
  projectId: string; shares: ShareRow[]; records: Record<string, Rec[]>; guests: Guest[]; editId: string | null;
}) {
  const router = useRouter(); const toast = useToast();
  const [d, setD] = useState<Draft | null>(() => { const s = shares.find((x) => x.id === editId); return s ? fromRow(s) : null; });
  const [busy, setBusy] = useState(false);
  const [prev, setPrev] = useState<GuestRow[] | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const sec = d ? sectionOf(d.page)! : null;
  const recs = d ? records[d.page] ?? [] : [];
  const set = (p: Partial<Draft>) => { setD((x) => (x ? { ...x, ...p } : x)); setPrev(null); };
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(null), 3500); return () => clearTimeout(t); }, [armed]);

  const who = (s: { audience: string; people: string[] }) => s.audience === "people"
    ? guests.filter((g) => s.people.includes(g.id)).map((g) => g.name).join(", ") || "Chosen people" : AUDIENCE_LABEL[s.audience];
  const payload = (x: Draft) => ({ page: x.page, fields: x.fields, filters: x.mode === "cond" ? x.filters.filter((f) => f.key) : [], pick: x.mode === "pick" ? x.pick : [] });

  const preview = async () => {
    if (!d) return; setBusy(true); const r = await previewHubShare(projectId, payload(d)); setBusy(false);
    if (!r.ok) return toast.show(r.error);
    setPrev(r.data.rows as GuestRow[]);
  };
  const publish = async () => {
    if (!d) return;
    if (d.audience === "people" && !d.people.length) return toast.show("Choose at least one person.");
    if (d.mode === "pick" && !d.pick.length) return toast.show("Tick the items to share, or choose “Everything”.");
    setBusy(true);
    const r = await saveHubShare(projectId, d.id, { ...payload(d), name: d.name, audience: d.audience, people: d.audience === "people" ? d.people : [] });
    setBusy(false);
    if (!r.ok) return toast.show(r.error);
    toast.show(d.id ? "Share updated" : "Published. They can see it now."); setD(null); setPrev(null); router.refresh();
  };
  const unpublish = async (id: string) => {
    if (armed !== id) return setArmed(id);
    setBusy(true); const r = await deleteHubShare(projectId, id); setBusy(false); setArmed(null);
    if (!r.ok) return toast.show(r.error);
    toast.show("Unpublished. They no longer see it."); if (d?.id === id) setD(null); router.refresh();
  };
  const itemsText = (s: ShareRow) => s.pick?.length ? `${s.pick.length} hand-picked` : s.filters?.length
    ? s.filters.map((f) => `${sectionOf(s.page)?.conds.find((c) => c.key === f.key)?.label ?? f.key} ${SHARE_OPS.find((o) => o.id === f.op)?.label ?? f.op} ${f.value ? STATUS_LABEL[f.value] ?? f.value : ""}`).join(", ")
    : "Everything";
  const fieldText = (s: ShareRow) => (sectionOf(s.page)?.fields ?? []).filter((f) => s.fields.includes(f.key)).map((f) => f.label).join(", ") || "Titles only";
  const pickable = useMemo(() => recs.filter((r) => d?.page !== "hub-rfis" || ["sent", "answered", "closed"].includes(r.status)), [recs, d?.page]);

  return (
    <>
      <div className="row wrap" style={{ gap: 10 }}>
        <div className="grow"><h2 style={{ margin: 0 }}>Share with clients &amp; subs</h2>
          <p className="faint" style={{ margin: "2px 0 0" }}>Choose exactly what they see of this project. Money is never shared, and neither are our crew’s names. Changes apply right away.</p></div>
        {!d && <button type="button" className="btn primary" onClick={() => { setD(fresh()); setPrev(null); }}>+ New share</button>}
      </div>

      {!d && (shares.length ? <div className="stack" style={{ gap: 10 }}>
        {shares.map((s) => (
          <div key={s.id} className="card pad row wrap share-card" style={{ gap: 10, alignItems: "center" }}>
            <div className="grow" style={{ minWidth: 220 }}>
              <b>{s.name}</b> <span className="chip">{sectionOf(s.page)?.label}</span>
              <div className="faint">For {who(s)} · {itemsText(s)} · {fieldText(s)}</div>
            </div>
            <button type="button" className="btn sm" onClick={() => { setD(fromRow(s)); setPrev(null); }}>Edit</button>
            <button type="button" className={`btn sm ${armed === s.id ? "danger" : "ghost"}`} disabled={busy} onClick={() => unpublish(s.id)}>{armed === s.id ? "Press again to unpublish" : "Unpublish"}</button>
          </div>))}
      </div> : <div className="card empty"><h3>Nothing shared yet</h3><p>Press <b>+ New share</b> to choose what the owners, architect or a sub can see.</p></div>)}

      {d && sec && (
        <div className="stack share-steps" style={{ gap: 14 }}>
          <section className="card pad stack" style={{ gap: 8 }}>
            <h3 style={{ margin: 0 }}>1. Who sees it</h3>
            <div className="row wrap" style={{ gap: 8 }} role="radiogroup" aria-label="Who sees it">
              {Object.entries(AUDIENCE_LABEL).map(([k, l]) => <label key={k} className={`chip-choice${d.audience === k ? " on" : ""}`}>
                <input type="radio" name="aud" checked={d.audience === k} onChange={() => set({ audience: k, fields: d.id ? d.fields : defaults(d.page, k) })} /> {l}</label>)}
            </div>
            {d.audience === "people" && (guests.length ? <div className="stack" style={{ gap: 4 }}>{guests.map((g) => (
              <label key={g.id} className="row" style={{ gap: 8 }}><input type="checkbox" checked={d.people.includes(g.id)}
                onChange={(e) => set({ people: e.target.checked ? [...d.people, g.id] : d.people.filter((x) => x !== g.id) })} />
                {g.name} <span className="faint">{g.role}{g.org ? `, ${g.org}` : ""}</span></label>))}</div>
              : null)}
            {!guests.length && <p className="faint" style={{ margin: 0 }}>Nobody is invited to this project yet. <Link href={`/projects/${projectId}/people`} style={{ textDecoration: "underline" }}>Invite the client or a sub</Link>; they sign in with a code we email them.</p>}
          </section>

          <section className="card pad stack" style={{ gap: 8 }}>
            <h3 style={{ margin: 0 }}>2. What to share</h3>
            <div className="row wrap" style={{ gap: 8 }} role="radiogroup" aria-label="What to share">
              {SECTIONS.map((s) => <label key={s.page} className={`chip-choice${d.page === s.page ? " on" : ""}`}>
                <input type="radio" name="sec" checked={d.page === s.page} onChange={() => set({ page: s.page, mode: "all", filters: [], pick: [], fields: defaults(s.page, d.audience) })} /> {s.label}</label>)}
            </div>
            <p className="faint" style={{ margin: 0 }}>Money (bills, draws, budget, job cost, change orders) is never on this list.{d.page === "hub-photos" ? " Photos open on our site; Dropbox links are never shared." : ""}</p>
          </section>

          <section className="card pad stack" style={{ gap: 8 }}>
            <h3 style={{ margin: 0 }}>3. Which items</h3>
            <div className="row wrap" style={{ gap: 8 }} role="radiogroup" aria-label="Which items">
              {([["all", "Everything"], ["cond", "Only items matching…"], ["pick", "Pick items"]] as const).map(([k, l]) => <label key={k} className={`chip-choice${d.mode === k ? " on" : ""}`}>
                <input type="radio" name="mode" checked={d.mode === k} onChange={() => set({ mode: k, filters: k === "cond" && !d.filters.length ? [{ key: sec.conds[0].key, op: "is", value: "" }] : d.filters })} /> {l}</label>)}
            </div>
            {d.page === "hub-documents" && <p className="faint" style={{ margin: 0 }}>Change orders are never shared. Contracts and loan or legal papers go out only if you pick them.</p>}
            {d.page === "hub-rfis" && <p className="faint" style={{ margin: 0 }}>Drafts and questions still waiting for the office are never shared. Clients and subs always see the questions they asked.</p>}
            {d.mode === "cond" && <div className="stack" style={{ gap: 6 }}>
              {d.filters.map((f, i) => { const c = sec.conds.find((x) => x.key === f.key) ?? sec.conds[0]; const upd = (p: Partial<Filter>) => set({ filters: d.filters.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                return <div key={i} className="row wrap" style={{ gap: 6 }}>
                  <select className="input" aria-label="Field" value={f.key} onChange={(e) => upd({ key: e.target.value, value: "" })}>{sec.conds.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
                  <select className="input" aria-label="Condition" value={f.op} onChange={(e) => upd({ op: e.target.value })}>{SHARE_OPS.filter((o) => (c.date ? !["contains"].includes(o.id) : !["before", "after"].includes(o.id))).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
                  {!["empty", "not_empty"].includes(f.op) && (c.choices
                    ? <select className="input" aria-label="Value" value={f.value} onChange={(e) => upd({ value: e.target.value })}><option value="">Choose…</option>{c.choices.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
                    : <input className="input" aria-label="Value" type={c.date ? "date" : "text"} value={f.value} maxLength={200} onChange={(e) => upd({ value: e.target.value })} />)}
                  <button type="button" className="btn sm ghost" aria-label="Remove condition" onClick={() => set({ filters: d.filters.filter((_, j) => j !== i) })}>✕</button>
                </div>; })}
              {d.filters.length < 5 && <button type="button" className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => set({ filters: [...d.filters, { key: sec.conds[0].key, op: "is", value: "" }] })}>+ And…</button>}
            </div>}
            {d.mode === "pick" && (pickable.length ? <div className="stack share-pick" style={{ gap: 4 }}>
              {pickable.map((r) => <label key={r.id} className="row" style={{ gap: 8 }}><input type="checkbox" checked={d.pick.includes(r.id)}
                onChange={(e) => set({ pick: e.target.checked ? [...d.pick, r.id] : d.pick.filter((x) => x !== r.id) })} />{r.title} {r.status && <span className="faint">{STATUS_LABEL[r.status] ?? r.status}</span>}</label>)}
            </div> : <p className="faint" style={{ margin: 0 }}>Nothing in {sec.label} to pick yet.</p>)}
          </section>

          <section className="card pad stack" style={{ gap: 8 }}>
            <h3 style={{ margin: 0 }}>4. Which details</h3>
            <p className="faint" style={{ margin: 0 }}>The name of each item always shows. Tick what else they see.</p>
            <div className="row wrap" style={{ gap: 12 }}>{sec.fields.map((f) => <label key={f.key} className="row" style={{ gap: 6 }}><input type="checkbox" checked={d.fields.includes(f.key)}
              onChange={(e) => set({ fields: e.target.checked ? [...d.fields, f.key] : d.fields.filter((x) => x !== f.key) })} />{f.label}</label>)}</div>
          </section>

          <section className="card pad stack" style={{ gap: 10 }}>
            <h3 style={{ margin: 0 }}>5. Preview and publish</h3>
            <div className="row wrap" style={{ gap: 8 }}>
              <button type="button" className="btn" disabled={busy} onClick={preview}>{prev ? "Refresh preview" : "Preview as them"}</button>
              {prev && <span className="faint">{prev.length} {prev.length === 1 ? "item" : "items"}, exactly as they will see them</span>}
            </div>
            {prev && <div className="share-preview"><HubSharedList page={d.page} projectId={projectId} rows={prev} empty="They would see nothing in this section yet" /></div>}
            <label className="field"><span>Name of this share</span>
              <input className="input" value={d.name} maxLength={40} placeholder={`e.g. ${sec.label} for the owners`} onChange={(e) => set({ name: e.target.value })} /></label>
            <div className="row wrap" style={{ gap: 8 }}>
              <button type="button" className="btn primary" disabled={busy} onClick={publish}>{d.id ? "Save changes" : "Publish"}</button>
              <button type="button" className="btn ghost" disabled={busy} onClick={() => { setD(null); setPrev(null); }}>Cancel</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
