"use client";
import { useEffect, useRef, useState } from "react";
import type { Activity, ChecklistStep, Comment, CompanyRole, Item, Visibility } from "@/lib/types";
import type { Person } from "@/lib/data";
import { isManager, KIND_LABEL, PRIORITY, statusesFor, VIS_LABEL } from "@/lib/roles";
import NoteText from "./NoteText";
import { addComment, deleteItem, recordFile, setItemCost, updateItem } from "@/app/actions";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useToast } from "./Toast";
import { prepareUpload } from "@/lib/upload";

interface FileRow { id: string; name: string; storage_path: string; content_type: string | null; visibility: Visibility; url?: string }

const VIS_HELP: Record<Visibility, string> = {
  internal: "Only your company’s staff can see this item.",
  client: "The client and architect on this project can see this item and its shared comments. Costs are never shown.",
  subs: "Only the subcontractor this item is assigned to can see it.",
  everyone: "The client and the assigned subcontractor can both see it.",
};

export default function ItemDrawer({ item, staff, subOrgs, role, canEdit, onClose, onSaved, onDeleted, guest }: {
  item: Item | null; staff: Person[]; subOrgs: string[]; role: CompanyRole | null; canEdit: boolean;
  // clients/subs: only the fields shared with them; our crew shows as the company name (owner decision 2026-12-06)
  guest?: { builder: string; fields: string[] };
  onClose: () => void; onSaved: (i: Item) => void; onDeleted: (id: string) => void;
}) {
  const toast = useToast();
  const manager = isManager(role);
  const sb = useRef(supabaseBrowser()).current;
  const [it, setIt] = useState(item);
  const [comments, setComments] = useState<Comment[]>([]);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [cost, setCost] = useState<{ amount: string; cost_code: string }>({ amount: "", cost_code: "" });
  const [body, setBody] = useState("");
  const [shared, setShared] = useState(!role); // guests always post shared
  const [step, setStep] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [more, setMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const names = new Map(staff.map((p) => [p.id, p.name]));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Details load straight from the database as this user, so the company-wall rules apply here too.
  useEffect(() => {
    if (!item) return;
    (async () => {
      const [c, f, a, k] = await Promise.all([
        sb.from("comments").select("*").eq("item_id", item.id).order("created_at"),
        sb.from("files").select("*").eq("item_id", item.id).order("created_at"),
        manager ? sb.from("activity_log").select("*").eq("entity_id", item.id).order("at", { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
        manager ? sb.from("item_costs").select("amount, cost_code").eq("item_id", item.id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      setComments((c.data ?? []) as Comment[]);
      const rows = (f.data ?? []) as FileRow[];
      if (rows.length) {
        const { data: signed } = await sb.storage.from("project-files").createSignedUrls(rows.map((r) => r.storage_path), 3600);
        rows.forEach((r, n) => { r.url = signed?.[n]?.signedUrl ?? undefined; });
      }
      setFiles(rows);
      setActivity((a.data ?? []) as Activity[]);
      const kd = k.data as { amount: number | null; cost_code: string | null } | null;
      if (kd) setCost({ amount: kd.amount?.toString() ?? "", cost_code: kd.cost_code ?? "" });
    })();
  }, [item, manager, sb]);

  if (!it) {
    return (
      <>
        <div className="scrim" onClick={onClose} />
        <aside className="drawer"><div className="drawer-top"><span className="grow" /><button className="btn ghost sm" onClick={onClose}>Close</button></div>
          <div className="empty"><h3>Item not found</h3><p>It may have been deleted, or it isn’t shared with you.</p></div></aside>
      </>
    );
  }

  async function save(patch: Partial<Item>) {
    const before = it!;
    setIt({ ...before, ...patch });
    const r = await updateItem(before.id, patch);
    if (!r.ok) { setIt(before); toast.show(r.error); return; }
    setIt(r.data); onSaved(r.data);
  }
  const ro = !canEdit;
  const has = (k: string) => !guest || guest.fields.includes(k);
  const statuses = statusesFor(it.kind);
  const checklist = it.checklist ?? [];
  const setChecklist = (c: ChecklistStep[]) => save({ checklist: c });

  async function upload(fs: FileList | null) {
    if (!fs?.length || !it) return;
    setUploading(true);
    for (const file of Array.from(fs)) {
      const prep = await prepareUpload(file); // strips photo GPS/camera data; rejects unsafe types
      if (!prep.ok) { toast.show(prep.error); continue; }
      const id = crypto.randomUUID();
      const safe = prep.name.replace(/[^\w.\-]+/g, "_").slice(-120) || "file";
      const path = `${it.company_id}/${it.project_id}/${id}/${safe}`;
      const up = await sb.storage.from("project-files").upload(path, prep.blob, { contentType: prep.type });
      if (up.error) { toast.show("Upload failed. Check your connection and try again."); continue; }
      const r = await recordFile({ id, project_id: it.project_id, item_id: it.id, storage_path: path, name: prep.name.slice(0, 255), content_type: prep.type, size_bytes: prep.blob.size, visibility: "internal" });
      if (!r.ok) { toast.show(r.error); continue; }
      const { data: s } = await sb.storage.from("project-files").createSignedUrl(path, 3600);
      setFiles((xs) => [...xs, { id, name: prep.name, storage_path: path, content_type: prep.type, visibility: "internal", url: s?.signedUrl }]);
    }
    setUploading(false);
  }

  async function shareFile(f: FileRow, v: Visibility) {
    const { error } = await sb.from("files").update({ visibility: v }).eq("id", f.id);
    if (error) return toast.show("Only owners, admins and office staff can share files.");
    setFiles((xs) => xs.map((x) => (x.id === f.id ? { ...x, visibility: v } : x)));
  }

  async function post(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    const r = await addComment(it!.id, body, shared || !role);
    if (!r.ok) return toast.show(r.error);
    setBody("");
    const { data } = await sb.from("comments").select("*").eq("item_id", it!.id).order("created_at");
    setComments((data ?? []) as Comment[]);
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={it.title}>
        <div className="drawer-top">
          <span className="chip">{KIND_LABEL[it.kind]}</span>
          {manager && <span className={`vis-pill ${it.visibility === "internal" ? "internal" : ""}`}>{VIS_LABEL[it.visibility]}</span>}
          <span className="grow" />
          <button className="btn ghost sm" onClick={() => { navigator.clipboard?.writeText(window.location.href); toast.show("Link copied"); }}>Copy link</button>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="drawer-body">
          <textarea className="title-edit" rows={1} maxLength={500} defaultValue={it.title} readOnly={ro} aria-label="Title"
            onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== it.title) save({ title: v }); }} />

          <div className="props">
            {has("status") && <>
            <div className="k">Status</div>
            <div className="v">
              <div className="seg" role="group" aria-label="Status">
                {statuses.map((s) => (
                  <button key={s.id} disabled={ro} aria-pressed={it.status === s.id} onClick={() => save({ status: s.id })}>
                    <span className="dot" style={{ background: s.color, marginRight: 6 }} />{s.label}
                  </button>
                ))}
              </div>
            </div>
            </>}

            <div className="k">{guest ? "Handled by" : "Assigned to"}</div>
            {guest ? <div className="v">{guest.builder}</div> : <div className="v">
              {staff.filter((p) => !ro || it.assignee_ids.includes(p.id)).map((p) => {
                const on = it.assignee_ids.includes(p.id);
                return (
                  <button key={p.id} className="chip" disabled={ro} style={on ? { background: "var(--accent-soft)", borderColor: "var(--accent)", color: "var(--ink)" } : { cursor: "pointer" }}
                    onClick={() => save({ assignee_ids: on ? it.assignee_ids.filter((x) => x !== p.id) : [...it.assignee_ids, p.id] })}>
                    {on ? "✓ " : "+ "}{p.name}
                  </button>
                );
              })}
              {ro && !it.assignee_ids.length && <span className="faint">Nobody yet</span>}
            </div>}

            {has("location") && <>
            <div className="k">Location</div>
            <div className="v"><input className="input" defaultValue={it.location ?? ""} readOnly={ro} placeholder="e.g. Kitchen, Unit 2, Exterior" maxLength={120}
              onBlur={(e) => e.target.value.trim() !== (it.location ?? "") && save({ location: e.target.value.trim() || null })} /></div>
            </>}

            {has("due") && <>
            <div className="k">Due</div>
            <div className="v"><input type="date" className="input" defaultValue={it.due_date ?? ""} readOnly={ro}
              onChange={(e) => save({ due_date: e.target.value || null })} /></div>
            </>}

            {has("priority") && <>
            <div className="k">Priority</div>
            <div className="v">
              <div className="seg" role="group" aria-label="Priority">
                {(["high", "med", "low"] as const).map((p) => (
                  <button key={p} disabled={ro} aria-pressed={it.priority === p} onClick={() => save({ priority: it.priority === p ? null : p })}>{PRIORITY[p].label}</button>
                ))}
              </div>
            </div>
            </>}

            {manager && (<>
              <div className="k">Who can see it</div>
              <div className="v" style={{ flexDirection: "column", alignItems: "stretch" }}>
                <select className="input" value={it.visibility} onChange={(e) => save({ visibility: e.target.value as Visibility })}>
                  {(Object.keys(VIS_LABEL) as Visibility[]).map((v) => <option key={v} value={v}>{VIS_LABEL[v]}</option>)}
                </select>
                <span className="faint">{VIS_HELP[it.visibility]}</span>
              </div>
            </>)}
          </div>

          {!guest && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setMore(!more)}>{more ? "− Fewer details" : "+ More details"}</button>}
          {more && !guest && (
            <div className="props">
              <div className="k">Subcontractor</div>
              <div className="v" style={{ flexDirection: "column", alignItems: "stretch" }}>
                <input className="input" list="sub-orgs" defaultValue={it.assigned_org ?? ""} readOnly={ro} placeholder="Sub company name" maxLength={120}
                  onBlur={(e) => e.target.value.trim() !== (it.assigned_org ?? "") && save({ assigned_org: e.target.value.trim() || null })} />
                <datalist id="sub-orgs">{subOrgs.map((o) => <option key={o} value={o} />)}</datalist>
                <span className="faint">Must match the company name on the sub’s invite for them to see it.</span>
              </div>
              <div className="k">Waiting on</div>
              <div className="v">
                <select className="input" value={it.ball_in_court ?? ""} disabled={ro} onChange={(e) => save({ ball_in_court: e.target.value || null })}>
                  <option value="">Nobody</option>
                  {staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="k">End date</div>
              <div className="v"><input type="date" className="input" defaultValue={it.end_date ?? ""} readOnly={ro} onChange={(e) => save({ end_date: e.target.value || null })} /></div>
              <div className="k">Type</div>
              <div className="v">
                <select className="input" value={it.kind} disabled={ro || it.kind === "change_order"}
                  onChange={(e) => save({ kind: e.target.value as Item["kind"] })}>
                  {(["punch", "task", "rfi"] as const).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                  {it.kind === "change_order" && <option value="change_order">{KIND_LABEL.change_order}</option>}
                </select>
              </div>
            </div>
          )}

          {has("description") && <section>
            <div className="sec-h">Notes</div>
            {ro && it.description ? <NoteText text={it.description} /> :
            <textarea className="input" defaultValue={it.description ?? ""} readOnly={ro} placeholder={ro ? "" : "Details, measurements, what “done” looks like…"} maxLength={20000}
              onBlur={(e) => e.target.value !== (it.description ?? "") && save({ description: e.target.value || null })} />}
          </section>}

          {has("checklist") && <section>
            <div className="sec-h">Checklist {checklist.length > 0 && `· ${checklist.filter((c) => c.done).length}/${checklist.length}`}</div>
            {checklist.map((c, n) => (
              <label key={n} className={`ck ${c.done ? "done" : ""}`}>
                <input type="checkbox" checked={c.done} disabled={ro} onChange={() => setChecklist(checklist.map((x, m) => (m === n ? { ...x, done: !x.done } : x)))} />
                <span className="grow">{c.t}</span>
                {!ro && <button className="btn ghost sm" aria-label="Remove step" onClick={(e) => { e.preventDefault(); setChecklist(checklist.filter((_, m) => m !== n)); }}>✕</button>}
              </label>
            ))}
            {!ro && (
              <form className="row" onSubmit={(e) => { e.preventDefault(); if (step.trim() && checklist.length < 200) { setChecklist([...checklist, { t: step.trim(), done: false }]); setStep(""); } }}>
                <input className="input" value={step} onChange={(e) => setStep(e.target.value)} placeholder="Add a step" maxLength={500} />
                <button className="btn sm">Add</button>
              </form>
            )}
          </section>}

          <section>
            <div className="sec-h">Photos &amp; files</div>
            <div className="files">
              {files.map((f) => (
                <div key={f.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <a href={f.url} target="_blank" rel="noreferrer">
                    {f.content_type?.startsWith("image/") && f.url ? <img src={f.url} alt={f.name} /> : <span>📄 {f.name}</span>}
                  </a>
                  {manager && (
                    <select className="input" style={{ height: 28, fontSize: 12, padding: "2px 6px" }} value={f.visibility} onChange={(e) => shareFile(f, e.target.value as Visibility)} aria-label={`Who can see ${f.name}`}>
                      {(Object.keys(VIS_LABEL) as Visibility[]).map((v) => <option key={v} value={v}>{VIS_LABEL[v]}</option>)}
                    </select>
                  )}
                </div>
              ))}
              {!ro && (
                <label className="up">
                  <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" capture="environment" hidden onChange={(e) => upload(e.target.files)} />
                  {uploading ? "Uploading…" : "📷 Add photo or file"}
                </label>
              )}
            </div>
            {!files.length && ro && <p className="faint">No files shared.</p>}
          </section>

          {manager && (
            <section>
              <div className="sec-h">Cost (staff with money access only)</div>
              <div className="row wrap">
                <input className="input" style={{ maxWidth: 160 }} inputMode="decimal" placeholder="Amount $" value={cost.amount}
                  onChange={(e) => setCost({ ...cost, amount: e.target.value })} />
                <input className="input" style={{ maxWidth: 160 }} placeholder="Cost code" maxLength={40} value={cost.cost_code}
                  onChange={(e) => setCost({ ...cost, cost_code: e.target.value })} />
                <button className="btn sm" onClick={async () => {
                  const n = cost.amount.trim() === "" ? null : Number(cost.amount.replace(/[$,]/g, ""));
                  if (n !== null && !Number.isFinite(n)) return toast.show("Enter a number for the amount.");
                  const r = await setItemCost(it.id, n, cost.cost_code);
                  toast.show(r.ok ? "Cost saved" : r.error);
                }}>Save cost</button>
              </div>
              <p className="faint" style={{ marginTop: 6 }}>Field staff, clients and subs never see this.</p>
            </section>
          )}

          <section>
            <div className="sec-h">Conversation</div>
            <div className="feed">
              {comments.map((c) => (
                <div key={c.id} className="msg">
                  <span className="av">{(names.get(c.author_id) ?? "?").slice(0, 1).toUpperCase()}</span>
                  <div className={`bubble ${c.shared ? "" : "staff"}`}>
                    <div className="faint">{names.get(c.author_id) ?? "Guest"} · {new Date(c.created_at).toLocaleString()} {!c.shared && "· staff only"}</div>
                    <div style={{ whiteSpace: "pre-wrap" }}>{c.body}</div>
                  </div>
                </div>
              ))}
              {!comments.length && <p className="faint">No messages yet.</p>}
            </div>
            <form className="stack" style={{ marginTop: 10, gap: 8 }} onSubmit={post}>
              <textarea className="input" style={{ minHeight: 60 }} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a message…" maxLength={5000} />
              <div className="row">
                {role && it.visibility !== "internal" && (
                  <label className="row faint" style={{ gap: 6 }}>
                    <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> Visible to outside people on this item
                  </label>
                )}
                <span className="spacer" />
                <button className="btn primary sm">Send</button>
              </div>
            </form>
          </section>

          {manager && activity.length > 0 && (
            <section>
              <div className="sec-h">History</div>
              {activity.map((a) => (
                <div key={a.id} className="faint" style={{ padding: "3px 0" }}>
                  {new Date(a.at).toLocaleString()} — {names.get(a.actor_id ?? "") ?? "System"} {describe(a)}
                </div>
              ))}
            </section>
          )}

          {manager && (
            <div className="row" style={{ borderTop: "1px solid var(--line)", paddingTop: 16 }}>
              <span className="faint grow">Created {new Date(it.created_at).toLocaleDateString()}</span>
              <button className="btn danger sm" onClick={async () => {
                if (!confirmDelete) { setConfirmDelete(true); setTimeout(() => setConfirmDelete(false), 4000); return; }
                const r = await deleteItem(it.id);
                if (!r.ok) return toast.show(r.error);
                toast.show("Item deleted");
                onDeleted(it.id);
              }}>{confirmDelete ? "Click again to delete" : "Delete item"}</button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function describe(a: Activity) {
  if (a.action === "insert") return "created this";
  if (a.action === "delete") return "deleted this";
  const b = a.before ?? {}, n = a.after ?? {};
  const changed = Object.keys(n).filter((k) => !["updated_at", "closed_at"].includes(k) && JSON.stringify(b[k]) !== JSON.stringify(n[k]));
  if (!changed.length) return "updated this";
  return "changed " + changed.map((k) => (k === "status" ? `status to ${String(n[k])}` : k.replace(/_/g, " "))).join(", ");
}
