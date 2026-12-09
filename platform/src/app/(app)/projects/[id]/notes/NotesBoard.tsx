"use client";
// Schedule notes from clients and subs (0013). Guests: add/change/delete their own. Staff: read all, mark status.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteGuestNote, markGuestNote, saveGuestNote, type GuestNoteKind } from "@/app/actions";
import { fmtDate } from "@/lib/format";
import { useToast } from "@/components/Toast";
import Translated from "@/components/Translated";

export interface GuestNote {
  id: string; author_id: string; author_role: "client" | "sub" | "architect"; author_org: string | null;
  kind: GuestNoteKind; title: string; details: string; starts_on: string | null; ends_on: string | null;
  status: "new" | "seen" | "scheduled" | "dismissed"; handled_at: string | null; created_at: string; updated_at: string;
}
type Status = GuestNote["status"];

const KINDS: Record<"client" | "sub", { id: GuestNoteKind; label: string; hint: string }[]> = {
  client: [
    { id: "visit", label: "I’ll be in town", hint: "e.g. In town for a walkthrough" },
    { id: "note", label: "Something to know", hint: "e.g. Gate code changed, dog will be home" },
  ],
  sub: [
    { id: "on_site", label: "We’ll be on site", hint: "e.g. Rough-in electrical" },
    { id: "note", label: "Something to know", hint: "e.g. Need panel access cleared" },
  ],
};
const KIND_LABEL: Record<GuestNoteKind, string> = { visit: "In town", on_site: "On site", note: "Note" };
const STATUS_LABEL: Record<Status, string> = { new: "Sent", seen: "Seen", scheduled: "On our schedule", dismissed: "Closed" };
const when = (n: Pick<GuestNote, "starts_on" | "ends_on">) =>
  n.starts_on ? (n.ends_on ? `${fmtDate(n.starts_on)} – ${fmtDate(n.ends_on)}` : fmtDate(n.starts_on)) : "";

export default function NotesBoard({ projectId, mode, notes, names, guestRole, builder }:
  { projectId: string; mode: "staff" | "guest"; notes: GuestNote[]; names: Record<string, string>; guestRole: "client" | "sub"; builder: string }) {
  return mode === "guest"
    ? <GuestSide projectId={projectId} notes={notes} role={guestRole} builder={builder} />
    : <StaffSide projectId={projectId} notes={notes} names={names} />;
}

function NoteForm({ projectId, role, note, onDone, builder }: { projectId: string; role: "client" | "sub"; note?: GuestNote; onDone: () => void; builder: string }) {
  const kinds = KINDS[role];
  const [kind, setKind] = useState<GuestNoteKind>(note?.kind ?? kinds[0].id);
  const [title, setTitle] = useState(note?.title ?? "");
  const [details, setDetails] = useState(note?.details ?? "");
  const [starts, setStarts] = useState(note?.starts_on ?? "");
  const [ends, setEnds] = useState(note?.ends_on ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { show } = useToast();
  const dated = kind !== "note";
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveGuestNote(projectId, note?.id ?? null, { kind, title, details, starts: starts || null, ends: dated ? ends || null : null });
      if (!r.ok) return setErr(r.error);
      show(note ? `Updated. ${builder} will see the change.` : `Sent to ${builder}.`);
      onDone(); router.refresh();
    });
  };
  return (
    <form onSubmit={submit} className="card pad stack" aria-label={note ? "Change note" : "Add a date or note"}>
      <div className="seg" role="group" aria-label="What is it?">
        {kinds.map((k) => <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>)}
      </div>
      <label className="field">Title<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120}
        placeholder={kinds.find((k) => k.id === kind)?.hint} autoFocus={!note} /></label>
      <div className="row wrap">
        <label className="field grow">{dated ? "Date" : "Date (optional)"}<input className="input" type="date" value={starts} required={dated} onChange={(e) => setStarts(e.target.value)} /></label>
        {dated && <label className="field grow">Until (optional)<input className="input" type="date" value={ends} min={starts || undefined} onChange={(e) => setEnds(e.target.value)} /></label>}
      </div>
      <label className="field">Anything else we should know? (optional)
        <textarea className="input" rows={3} value={details} maxLength={1000} onChange={(e) => setDetails(e.target.value)} /></label>
      {err && <div className="notice bad" role="alert">{err}</div>}
      <div className="row">
        <button className="btn primary" disabled={pending}>{pending ? "Sending…" : note ? "Save changes" : `Send to ${builder}`}</button>
        {note && <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>}
      </div>
      <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>Only the {builder} team on this project sees this. Other people on the project don’t.</p>
    </form>
  );
}

function GuestSide({ projectId, notes, role, builder }: { projectId: string; notes: GuestNote[]; role: "client" | "sub"; builder: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { show } = useToast();
  const remove = (n: GuestNote) => {
    if (!confirm(`Delete “${n.title}”?`)) return;
    start(async () => { const r = await deleteGuestNote(projectId, n.id); if (!r.ok) return show(r.error); show("Deleted"); router.refresh(); });
  };
  return (
    <>
      <section className="stack" style={{ gap: 8 }}>
        <h2>Let us know</h2>
        <p className="muted" style={{ margin: 0 }}>
          {role === "client" ? "Coming into town, or something we shouldn’t forget? Add it here and it goes straight to their team."
            : "Tell us when your crew will be on site, or anything we need to have ready."}
        </p>
        <NoteForm key={notes.length} projectId={projectId} role={role} builder={builder} onDone={() => {}} />
      </section>
      <section className="stack" style={{ gap: 8 }}>
        <h2>What you’ve sent</h2>
        {!notes.length && <p className="muted">Nothing yet.</p>}
        <ul className="gn-list">
          {notes.map((n) => editing === n.id
            ? <li key={n.id}><NoteForm projectId={projectId} role={role} builder={builder} note={n} onDone={() => setEditing(null)} /></li>
            : (
              <li key={n.id} className="card gn-item">
                <div className="gn-main">
                  <div className="gn-title"><span className="chip">{KIND_LABEL[n.kind]}</span> <b>{n.title}</b></div>
                  {when(n) && <div className="muted">{when(n)}</div>}
                  {n.details && <p className="gn-details">{n.details}</p>}
                </div>
                <div className="gn-side">
                  <span className={`gn-status s-${n.status}`}>{STATUS_LABEL[n.status]}</span>
                  {(n.status === "new" || n.status === "seen") && (
                    <div className="row">
                      <button type="button" className="btn sm ghost" onClick={() => setEditing(n.id)}>Change</button>
                      <button type="button" className="btn sm ghost" disabled={pending} onClick={() => remove(n)}>Delete</button>
                    </div>
                  )}
                </div>
              </li>
            ))}
        </ul>
      </section>
    </>
  );
}

function StaffSide({ projectId, notes, names }: { projectId: string; notes: GuestNote[]; names: Record<string, string> }) {
  const [showClosed, setShowClosed] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { show } = useToast();
  // the note moves to its new list at once; the server answer only puts it back if the change failed
  // (only while the server still shows the status it had at the click: any later change, e.g. a sub editing the
  // note, wins)
  const [moved, setMoved] = useState<Record<string, { from: Status; to: Status }>>({});
  const mark = (n: GuestNote, s: Status) => {
    setMoved((m) => ({ ...m, [n.id]: { from: n.status, to: s } }));
    start(async () => {
      const r = await markGuestNote(projectId, n.id, s);
      if (!r.ok) { setMoved((m) => { const c = { ...m }; delete c[n.id]; return c; }); return show(r.error); }
      router.refresh();
    });
  };
  // once the server shows the new status, forget the local move (so a later change back to "new" shows)
  useEffect(() => {
    const done = notes.filter((n) => moved[n.id] && moved[n.id].to === n.status).map((n) => n.id);
    if (done.length) setMoved((m) => { const c = { ...m }; for (const id of done) delete c[id]; return c; });
  }, [notes, moved]);
  const shown = notes.map((n) => (moved[n.id] && moved[n.id].from === n.status ? { ...n, status: moved[n.id].to } : n));
  const open = shown.filter((n) => n.status === "new" || n.status === "seen");
  const closed = shown.filter((n) => n.status === "scheduled" || n.status === "dismissed");
  const who = (n: GuestNote) => [names[n.author_id] ?? "Someone no longer on the project", n.author_role === "sub" ? n.author_org || "Subcontractor" : "Client"].join(" · ");
  const row = (n: GuestNote) => (
    <li key={n.id} className={`card gn-item${n.status === "new" ? " gn-new" : ""}`}>
      <div className="gn-main">
        <div className="gn-title"><span className="chip">{KIND_LABEL[n.kind]}</span> <Translated path={"gnote/" + n.id} field="title" text={n.title} as="span" className="gn-tt" />{n.status === "new" && <span className="gn-dot" aria-label="New" />}</div>
        <div className="muted">{[when(n), who(n)].filter(Boolean).join(" — ")}</div>
        {n.details && <Translated path={"gnote/" + n.id} field="details" text={n.details} as="p" className="gn-details" />}
      </div>
      <div className="gn-side row wrap">
        {n.status === "new" && <button type="button" className="btn sm" disabled={pending} onClick={() => mark(n, "seen")}>Mark seen</button>}
        {(n.status === "new" || n.status === "seen") && <>
          <button type="button" className="btn sm primary" disabled={pending} onClick={() => mark(n, "scheduled")}>Added to schedule</button>
          <button type="button" className="btn sm ghost" disabled={pending} onClick={() => mark(n, "dismissed")}>Close</button>
        </>}
        {(n.status === "scheduled" || n.status === "dismissed") && <>
          <span className={`gn-status s-${n.status}`}>{STATUS_LABEL[n.status]}</span>
          <button type="button" className="btn sm ghost" disabled={pending} onClick={() => mark(n, "seen")}>Reopen</button>
        </>}
      </div>
    </li>
  );
  return (
    <>
      <section className="stack" style={{ gap: 8 }}>
        <h2>From clients and subs</h2>
        <p className="muted" style={{ margin: 0 }}>
          Dates and notes the client and subs added. Only our team sees these (a client’s travel dates never reach the subs).
          Add anything that matters to the Project Hub schedule, then mark it “Added to schedule”.
        </p>
        {!open.length && <p className="muted">Nothing waiting.</p>}
        <ul className="gn-list">{open.map(row)}</ul>
      </section>
      {closed.length > 0 && (
        <section className="stack" style={{ gap: 8 }}>
          <button type="button" className="btn ghost sm" aria-expanded={showClosed} onClick={() => setShowClosed(!showClosed)} style={{ alignSelf: "flex-start" }}>
            {showClosed ? "Hide" : "Show"} handled ({closed.length})
          </button>
          {showClosed && <ul className="gn-list">{closed.map(row)}</ul>}
        </section>
      )}
    </>
  );
}
