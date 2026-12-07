"use client";
// Share builder v2 (0022; plan docs/adr/plan-share-builder-v2.md): pick a person or group, switch sections on, choose
// which items and tick the details; the live preview is exactly what the database will give them. One Save.
// The database checks every choice again (hub_portal_save / hub_portal_preview); the lists here are only a mirror.
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { deletePortal, previewPortal, saveItemTags, savePortal, setCostPlus } from "@/app/actions";
import { useToast } from "@/components/Toast";
import HubSharedList from "@/components/HubSharedList";
import { ITEM_MODES, SECTIONS, SHARED_WITH, STATUS_LABEL, sectionOf, type GuestRow, type HubPage, type ItemMode, type Portal, type Section } from "@/lib/hub-share";

type Guest = { id: string; name: string; role: string; kind: string; org: string | null };
export type Rec = { id: string; title: string; status: string; sharedWith: string | null; subOrg: string | null; vendor: string | null };
type Sec = { on: boolean; mode: ItemMode; fields: string[]; pick: string[]; filters: Portal["sections"][number]["filters"] };
type Draft = { id: string | null; name: string; audience: Portal["audience"]; org: string | null; people: string[]; secs: Record<string, Sec> };
type Preview = { as: { role: string; org: string | null }; sections: { page: string; hidden: boolean; rows: GuestRow[] }[] };

const off = (): Sec => ({ on: false, mode: "all", fields: [], pick: [], filters: [] });
const toDraft = (p: Portal): Draft => ({ id: p.id, name: p.name, audience: p.audience, org: p.org, people: p.people,
  secs: Object.fromEntries(SECTIONS.map((s) => { const x = p.sections.find((y) => y.page === s.page);
    return [s.page, x ? { on: true, mode: x.mode, fields: x.fields, pick: x.pick, filters: x.filters } : off()]; })) });
const payload = (d: Draft) => SECTIONS.filter((s) => d.secs[s.page]?.on).map((s) => { const x = d.secs[s.page];
  return { page: s.page, mode: s.whole ? "all" : x.mode, fields: x.fields, pick: x.mode === "pick" ? x.pick : [], filters: x.mode === "custom" ? x.filters : [] }; });
const sig = (d: Draft | null) => (d ? JSON.stringify([d.name, d.audience, d.org, [...d.people].sort(), payload(d)]) : "");

export default function ShareBuilder({ projectId, portals, records, guests, subOrgs, costPlus, canCostPlus, openId }: {
  projectId: string; portals: Portal[]; records: Record<string, Rec[]>; guests: Guest[]; subOrgs: string[];
  costPlus: boolean; canCostPlus: boolean; openId: string | null;
}) {
  const router = useRouter(); const toast = useToast();
  const first = portals.find((p) => p.id === openId) ?? portals[0] ?? null;
  const [d, setD] = useState<Draft | null>(first ? toDraft(first) : null);
  const [saved, setSaved] = useState(() => sig(first ? toDraft(first) : null));
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(!first);
  const [armed, setArmed] = useState(false);
  const [prev, setPrev] = useState<Preview | null>(null);
  const [prevErr, setPrevErr] = useState<string | null>(null);
  const dirty = !!d && sig(d) !== saved;
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3500); return () => clearTimeout(t); }, [armed]);

  // who: is this page for the client side or for subs, and which company?
  const peopleOf = (x: Draft) => guests.filter((g) => x.people.includes(g.id));
  const side = (x: Draft) => (x.audience === "subs" || x.audience === "org" || (x.audience === "people" && peopleOf(x).length > 0 && peopleOf(x).every((g) => g.kind === "sub")) ? "sub" : "client");
  const subName = (x: Draft) => (x.audience === "org" ? x.org : x.audience === "people" && side(x) === "sub" ? peopleOf(x)[0]?.org ?? null : null);
  const who = (x: Draft) => x.audience === "people" ? peopleOf(x).map((g) => g.name).join(", ") || "Chosen people" : x.name;

  // options for a new page: groups, each sub company, each person — the ones without a page yet
  const options = useMemo(() => {
    const has = (a: string, k: string | null) => portals.some((p) => p.audience === a && (a === "org" ? p.org === k : a === "people" ? p.people.length === 1 && p.people[0] === k : true));
    return [
      ...(!has("clients", null) ? [{ k: "clients", label: "Everyone on the client side", audience: "clients" as const, org: null, people: [] as string[] }] : []),
      ...guests.filter((g) => g.kind !== "sub" && !has("people", g.id)).map((g) => ({ k: `p:${g.id}`, label: `${g.name} (${g.role})`, audience: "people" as const, org: null, people: [g.id] })),
      ...subOrgs.filter((o) => !has("org", o)).map((o) => ({ k: `o:${o}`, label: `${o} (sub)`, audience: "org" as const, org: o, people: [] as string[] })),
      ...(!has("subs", null) && subOrgs.length ? [{ k: "subs", label: "All subs on this project", audience: "subs" as const, org: null, people: [] as string[] }] : []),
    ];
  }, [portals, guests, subOrgs]);

  const pickPortal = (p: Portal | null) => {
    if (dirty && !confirm("You have changes that aren’t saved. Leave them?")) return;
    const x = p ? toDraft(p) : null; setD(x); setSaved(sig(x)); setAdding(false); setPrev(null); setArmed(false);
  };
  const startNew = (k: string) => {
    const o = options.find((x) => x.k === k); if (!o) return;
    if (dirty && !confirm("You have changes that aren’t saved. Leave them?")) return;
    const name = (o.audience === "people" ? guests.find((g) => g.id === o.people[0])?.name ?? "Guest" : o.audience === "org" ? o.org! : o.label).slice(0, 40);
    const x: Draft = { id: null, name, audience: o.audience, org: o.org, people: o.people, secs: Object.fromEntries(SECTIONS.map((s) => [s.page, off()])) };
    // sensible starting sections per audience (plan table); money always starts off
    const start: HubPage[] = side(x) === "sub" ? ["hub-phases", "hub-punch", "hub-rfis", "hub-documents"]
      : guests.find((g) => g.id === o.people[0])?.kind === "architect" ? ["hub-rfis", "hub-documents", "hub-phases"] : ["hub-phases", "hub-punch", "hub-documents"];
    for (const p of start) x.secs[p] = { on: true, mode: p === "hub-punch" && side(x) === "client" ? "open" : p === "hub-documents" ? "open" : "all", fields: defaults(sectionOf(p)!, x), pick: [], filters: [] };
    setD(x); setSaved(""); setAdding(false); setPrev(null);
  };

  const allowedFields = (s: Section, x: Draft) => s.fields.filter((f) => s.page !== "hub-invoices" || (side(x) === "sub" ? f.sub : f.client));
  const defaults = (s: Section, x: Draft) => allowedFields(s, x).filter((f) => (side(x) === "sub" ? f.sub : f.client)).map((f) => f.key);
  const why = (s: Section, x: Draft): string | null => {
    if (s.noSubs && side(x) === "sub") return "Subs never see draws, estimates or the budget.";
    if (s.costPlus && side(x) === "client" && !costPlus) return "Needs “Client reimburses costs (cost-plus)” switched on for this project. On fixed-price jobs our costs are never shared.";
    return null;
  };
  const setSec = (p: string, v: Partial<Sec>) => setD((x) => (x ? { ...x, secs: { ...x.secs, [p]: { ...x.secs[p], ...v } } } : x));

  // live preview: what the database would give them right now
  const seq = useRef(0);
  const prevKey = d ? JSON.stringify([d.audience, d.org, d.people, payload(d).filter((p) => !why(sectionOf(p.page)!, d))]) : "";
  useEffect(() => {
    if (!d) return;
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const secs = payload(d).filter((p) => !why(sectionOf(p.page)!, d) && !(p.mode === "pick" && !p.pick.length));
      const r = await previewPortal(projectId, { audience: d.audience, org: d.org, people: d.people, sections: secs });
      if (n !== seq.current) return;
      if (r.ok) { setPrev(r.data as Preview); setPrevErr(null); } else setPrevErr(r.error);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prevKey, projectId]);

  const save = async () => {
    if (!d) return;
    const bad = SECTIONS.find((s) => d.secs[s.page].on && d.secs[s.page].mode === "pick" && !d.secs[s.page].pick.length);
    if (bad) return toast.show(`${bad.label}: tick the items to share, or choose “All items”.`);
    setBusy(true);
    const r = await savePortal(projectId, d.id, { name: d.name, audience: d.audience, org: d.org, people: d.people, sections: payload(d).filter((p) => !why(sectionOf(p.page)!, d)) });
    setBusy(false);
    if (!r.ok) return toast.show(r.error);
    setSaved(sig(d)); setD({ ...d, id: r.data });
    toast.show("Saved. They see this now.");
    router.replace(`/projects/${projectId}/share?p=${r.data}`); router.refresh();
  };
  const remove = async () => {
    if (!d?.id) { setD(null); setSaved(""); setAdding(true); return; }
    if (!armed) return setArmed(true);
    setBusy(true); const r = await deletePortal(projectId, d.id); setBusy(false); setArmed(false);
    if (!r.ok) return toast.show(r.error);
    toast.show("Removed. They no longer see any of it."); setD(null); setSaved(""); router.replace(`/projects/${projectId}/share`); router.refresh();
  };
  const copyLink = async () => {
    const url = `${location.origin}/login?next=${encodeURIComponent(`/projects/${projectId}`)}`;
    try { await navigator.clipboard.writeText(url); toast.show("Link copied. They sign in with a code we email them; the link alone shows nothing."); }
    catch { toast.show(url); }
  };
  const toggleCostPlus = async (on: boolean) => {
    setBusy(true); const r = await setCostPlus(projectId, on); setBusy(false);
    if (!r.ok) return toast.show(r.error);
    toast.show(on ? "Cost-plus on: invoices, estimates and budget can be shared with this client." : "Cost-plus off: invoices, estimates and budget are hidden from clients now.");
    router.refresh();
  };

  // the plain summary sentence
  const summary = d ? (() => {
    const parts = SECTIONS.filter((s) => d.secs[s.page].on && !why(s, d)).map((s) => {
      const x = d.secs[s.page]; const sub = subName(d);
      const mode = s.whole ? "" : x.mode === "pick" ? `${x.pick.length} picked` : x.mode === "custom" ? "custom, from the old screen" : x.mode === "all" ? (sub && s.company ? `all of ${sub}’s` : "") : ITEM_MODES.find((m) => m.id === x.mode)!.label(s, sub).toLowerCase();
      const det = allowedFields(s, d).filter((f) => x.fields.includes(f.key)).map((f) => f.label.toLowerCase());
      const inner = [mode, det.length ? det.join(", ") : "names only"].filter(Boolean).join("; ");
      return `${s.label}${s.money ? " (money)" : ""} (${inner})`;
    });
    return parts.length ? `${who(d)} will see: ${parts.join(", ")}. Nothing else.` : `${who(d)} will see nothing yet. Switch on a section below.`;
  })() : "";

  const sectionCard = (s: Section) => {
    if (!d) return null;
    const x = d.secs[s.page]; const block = why(s, d); const sub = subName(d);
    const recs = (records[s.page] ?? []).filter((r) => side(d) !== "sub" || !s.company || (sub ? r.subOrg?.toLowerCase() === sub.toLowerCase() : !!r.subOrg));
    const modes = ITEM_MODES.filter((m) => (m.id !== "open" || !!s.openWord) && (m.id !== "mine" || !!s.tagged));
    return (
      <section key={s.page} className={`card sb2-sec${x.on && !block ? " on" : ""}${block ? " blocked" : ""}`} aria-label={s.label}>
        <label className="row sb2-sec-head">
          <span className="grow"><b>{s.label}</b> {s.money && <span className="chip sb2-money">Money</span>}<span className="faint sb2-desc">{s.desc}</span></span>
          <input type="checkbox" role="switch" className="ub-switch" aria-label={`Share ${s.label}`} checked={x.on && !block} disabled={!!block}
            onChange={(e) => setSec(s.page, e.target.checked ? { on: true, fields: x.fields.length ? x.fields : defaults(s, d), mode: x.mode } : { on: false })} />
        </label>
        {block && <p className="faint sb2-why">🔒 {block}</p>}
        {x.on && !block && <div className="stack sb2-body" style={{ gap: 12 }}>
          {s.money && <div className="notice sb2-note">Money section. Markup, fee and our own costs are never shown.{d.audience === "clients" ? " Architects in this group don’t get money: give an architect their own page to share money with them." : ""}</div>}
          {!s.whole && <div className="stack" style={{ gap: 6 }}>
            <div className="faint sb2-label">Which items?</div>
            <div className="row wrap" style={{ gap: 6 }} role="radiogroup" aria-label={`${s.label}: which items`}>
              {modes.map((m) => <label key={m.id} className={`chip-choice${x.mode === m.id ? " on" : ""}`}>
                <input type="radio" name={`mode-${s.page}`} checked={x.mode === m.id} onChange={() => setSec(s.page, { mode: m.id })} /> {m.label(s, sub)}</label>)}
              {x.mode === "custom" && <span className="chip-choice on">Custom (from the old screen)</span>}
            </div>
            {s.tagged && !s.money && side(d) === "client" && x.mode !== "pick" && <p className="faint" style={{ margin: 0 }}>Only items marked for the client side go out (see “Who each item is for” below). Everything already in the list starts Internal.</p>}
            {s.company && side(d) === "sub" && <p className="faint" style={{ margin: 0 }}>Always only {sub ?? "each sub’s own company"}’s items, never another sub’s.</p>}
            {x.mode === "pick" && (recs.length ? <div className="stack share-pick" style={{ gap: 4 }}>
              {recs.map((r) => <label key={r.id} className="row" style={{ gap: 8 }}><input type="checkbox" checked={x.pick.includes(r.id)}
                onChange={(e) => setSec(s.page, { pick: e.target.checked ? [...x.pick, r.id] : x.pick.filter((y) => y !== r.id) })} />
                <span className="grow">{r.title}</span>{r.status && <span className="faint">{STATUS_LABEL[r.status] ?? r.status}</span>}</label>)}
            </div> : <p className="faint" style={{ margin: 0 }}>Nothing in {s.label} to pick{side(d) === "sub" && s.company ? ` for ${sub ?? "subs"} yet. Link items to their company below` : " yet"}.</p>)}
          </div>}
          <div className="stack" style={{ gap: 6 }}>
            <div className="faint sb2-label">Show</div>
            <div className="sb2-fields">
              {!s.whole && <label className="row sb2-ck"><input type="checkbox" checked disabled /> Name (always)</label>}
              {allowedFields(s, d).map((f) => <label key={f.key} className="row sb2-ck"><input type="checkbox" checked={x.fields.includes(f.key)}
                onChange={(e) => setSec(s.page, { fields: e.target.checked ? [...x.fields, f.key] : x.fields.filter((y) => y !== f.key) })} />{f.label}</label>)}
            </div>
            {s.locked.map((l) => <div key={l.label} className="sb2-locked" title={l.why}><span aria-hidden>🔒</span> <b>{l.label}</b> <span className="faint">{l.why}</span></div>)}
          </div>
        </div>}
      </section>
    );
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row wrap" style={{ gap: 10, alignItems: "flex-end" }}>
        <div className="grow"><h2 style={{ margin: 0 }}>Share this project</h2>
          <p className="faint" style={{ margin: "2px 0 0" }}>Pick a person or group, switch on what they can see, tick the details. Nothing is public: they sign in with a code we email them.</p></div>
      </div>

      <section className="card pad stack" style={{ gap: 10 }}>
        <div className="faint sb2-label">Share with</div>
        <div className="row wrap" style={{ gap: 8 }} role="tablist" aria-label="Share with">
          {portals.map((p) => <button key={p.id} type="button" role="tab" aria-selected={d?.id === p.id} className={`chip-choice${d?.id === p.id ? " on" : ""}`} onClick={() => pickPortal(p)}>
            {p.name} <span className="sb2-kind">{p.audience === "org" ? "Sub" : p.audience === "subs" ? "All subs" : p.audience === "clients" ? "Client side" : guests.find((g) => g.id === p.people[0])?.role ?? "People"}</span></button>)}
          {d && !d.id && <span className="chip-choice on">{d.name} <span className="sb2-kind">New</span></span>}
          <button type="button" className="chip-choice" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>+ Person or company</button>
        </div>
        {adding && (options.length ? <div className="row wrap" style={{ gap: 8 }}>
          <select className="input" style={{ maxWidth: 360 }} aria-label="New page for" defaultValue="" onChange={(e) => e.target.value && startNew(e.target.value)}>
            <option value="">Choose a person, company or group…</option>
            {options.map((o) => <option key={o.k} value={o.k}>{o.label}</option>)}
          </select>
          {!guests.length && <span className="faint">Nobody is invited yet. <Link href={`/projects/${projectId}/people`} style={{ textDecoration: "underline" }}>Invite the client or a sub</Link>.</span>}
        </div> : <p className="faint" style={{ margin: 0 }}>Everyone on this project already has a page. <Link href={`/projects/${projectId}/people`} style={{ textDecoration: "underline" }}>Invite someone</Link> to add more.</p>)}
        <div className="row wrap sb2-costplus" style={{ gap: 10 }}>
          <label className="row" style={{ gap: 10 }}>
            <input type="checkbox" role="switch" className="ub-switch" checked={costPlus} disabled={!canCostPlus || busy} onChange={(e) => toggleCostPlus(e.target.checked)} aria-label="Client reimburses costs (cost-plus)" />
            <span><b>Client reimburses costs (cost-plus)</b> <span className="faint">{costPlus ? "On: invoices, estimates and budget may be shared with the client." : "Off: invoices, estimates and budget can’t be shared (fixed price)."}{canCostPlus ? "" : " Only the owner or an admin can change this."}</span></span>
          </label>
        </div>
      </section>

      {!d ? <div className="card empty"><h3>Choose who to share with</h3><p>Press <b>+ Person or company</b> to make a page for the owners, the architect or a sub.</p></div> : <>
        <section className="card pad stack sb2-summary" style={{ gap: 10 }}>
          <p style={{ margin: 0 }} aria-live="polite">{summary}</p>
          <div className="row wrap" style={{ gap: 8 }}>
            <button type="button" className="btn primary" disabled={busy || !dirty} onClick={save}>Save</button>
            {dirty ? <span className="sb2-unsaved">● Not saved yet</span> : <span className="faint">Saved</span>}
            <button type="button" className="btn" onClick={copyLink}>Copy their sign-in link</button>
            <a className="btn ghost sb2-jump" href="#sb2-preview">See what they see ↓</a>
            <span className="spacer" />
            <button type="button" className={`btn sm ${armed ? "danger" : "ghost"}`} disabled={busy} onClick={remove}>{d.id ? (armed ? "Press again to remove" : "Remove this page") : "Discard"}</button>
          </div>
        </section>

        <div className="sb2-grid">
          <div className="stack" style={{ gap: 10 }}>
            <div className="faint sb2-group">The job</div>
            {SECTIONS.filter((s) => !s.money).map(sectionCard)}
            <div className="faint sb2-group">Money — off unless you switch it on</div>
            {SECTIONS.filter((s) => s.money).map(sectionCard)}
          </div>
          <aside id="sb2-preview" className="sb2-preview" aria-label="What they see">
            <div className="card pad stack" style={{ gap: 12 }}>
              <div className="row"><b className="grow">What they see</b><span className="faint">Updates as you tick</span></div>
              <p className="faint" style={{ margin: 0 }}>This is their project page, exactly as it will look after you press Save{prev?.as?.org ? ` (shown as ${prev.as.org})` : ""}.</p>
              {prevErr && <div className="notice bad">{prevErr}</div>}
              {prev && prev.sections.filter((x) => !x.hidden).length === 0 && <div className="faint">Nothing yet.</div>}
              {prev?.sections.filter((x) => !x.hidden).map((x) => <div key={x.page} className="stack sb2-prev-sec" style={{ gap: 8 }}>
                <h3 style={{ margin: 0 }}>{sectionOf(x.page)?.label}</h3>
                <HubSharedList page={x.page as HubPage} projectId={projectId} rows={x.rows} empty={`Nothing in ${sectionOf(x.page)?.label} for them yet`} />
              </div>)}
            </div>
          </aside>
        </div>

        <div className="sb2-bar"><button type="button" className="btn primary" disabled={busy || !dirty} onClick={save}>Save</button>
          {dirty && <span className="sb2-unsaved">● Not saved yet</span>}<button type="button" className="btn sm" onClick={copyLink}>Copy sign-in link</button></div>
      </>}
      <ItemTags projectId={projectId} records={records} subOrgs={subOrgs} />
    </div>
  );
}

// "Who each item is for": staff mark items Internal / client side / a sub's company. Linking a company shares the item
// with that company only. Invoices can be matched by an exact vendor name, but only when staff tick and apply it.
function ItemTags({ projectId, records, subOrgs }: { projectId: string; records: Record<string, Rec[]>; subOrgs: string[] }) {
  const router = useRouter(); const toast = useToast();
  const tagged = SECTIONS.filter((s) => s.tagged);
  const [page, setPage] = useState<HubPage>(tagged[0].page);
  const [ticked, setTicked] = useState<string[]>([]);
  const [sw, setSw] = useState("client");
  const [org, setOrg] = useState("");
  const [busy, setBusy] = useState(false);
  const recs = records[page] ?? [];
  const apply = async () => {
    if (!ticked.length) return toast.show("Tick the items first.");
    setBusy(true); const r = await saveItemTags(projectId, page, ticked, sw, org || null); setBusy(false);
    if (!r.ok) return toast.show(r.error);
    toast.show(`${r.data} ${r.data === 1 ? "item" : "items"} updated`); setTicked([]); router.refresh();
  };
  return (
    <section className="card pad stack" style={{ gap: 10 }} aria-label="Who each item is for">
      <div><b>Who each item is for</b><p className="faint" style={{ margin: "2px 0 0" }}>Items start Internal. Mark them for the client side, or link them to a sub’s company: that sub then sees only its own items.</p></div>
      <div className="row wrap" style={{ gap: 6 }} role="radiogroup" aria-label="Section">
        {tagged.map((s) => <label key={s.page} className={`chip-choice${page === s.page ? " on" : ""}`}><input type="radio" name="tag-page" checked={page === s.page}
          onChange={() => { setPage(s.page); setTicked([]); }} /> {s.label}</label>)}
      </div>
      {recs.length ? <div className="stack share-pick" style={{ gap: 4 }}>
        {recs.map((r) => <label key={r.id} className="row" style={{ gap: 8 }}><input type="checkbox" checked={ticked.includes(r.id)}
          onChange={(e) => setTicked(e.target.checked ? [...ticked, r.id] : ticked.filter((x) => x !== r.id))} />
          <span className="grow">{r.title}</span>
          <span className="chip">{SHARED_WITH[r.sharedWith ?? "internal"]}{r.subOrg ? ` · ${r.subOrg}` : ""}</span></label>)}
      </div> : <p className="faint" style={{ margin: 0 }}>Nothing in {sectionOf(page)?.label} yet.</p>}
      <div className="row wrap" style={{ gap: 8 }}>
        <select className="input" style={{ maxWidth: 220 }} aria-label="Shared with" value={sw} onChange={(e) => setSw(e.target.value)}>
          <option value="internal">Internal (nobody outside)</option><option value="client">Client side</option><option value="everyone">Client side + their sub</option>
          {org && <option value="subs">Only their sub</option>}
        </select>
        <select className="input" style={{ maxWidth: 220 }} aria-label="Sub company" value={org} onChange={(e) => { setOrg(e.target.value); if (!e.target.value && sw === "subs") setSw("internal"); }}>
          <option value="">No sub company</option>{subOrgs.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        {page === "hub-invoices" && org && <button type="button" className="btn sm" onClick={() => setTicked(recs.filter((r) => (r.vendor ?? "").trim().toLowerCase() === org.toLowerCase()).map((r) => r.id))}>Tick bills whose vendor is exactly “{org}”</button>}
        <button type="button" className="btn primary sm" disabled={busy || !ticked.length} onClick={apply}>Apply to {ticked.length || "ticked"} {ticked.length === 1 ? "item" : "items"}</button>
      </div>
    </section>
  );
}
