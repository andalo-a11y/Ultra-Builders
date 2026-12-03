"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CompanyRole, Item, Project } from "@/lib/types";
import type { Person } from "@/lib/data";
import { isManager, KIND_LABEL, PRIORITY, statusesFor, VIS_SHORT } from "@/lib/roles";
import { fmtDate, isClosed, isOverdue } from "@/lib/format";
import { createItem, updateItem } from "@/app/actions";
import ItemDrawer from "./ItemDrawer";
import { useToast } from "./Toast";

type View = "board" | "list" | "location";
type Track = "work" | "change_order";

export default function ProjectView(props: {
  project: Project; initialItems: Item[]; staff: Person[]; subOrgs: string[]; me: string;
  role: CompanyRole | null; canEdit: boolean; openItem: string | null; defaultView: View;
}) {
  const { project, staff, me, role, canEdit } = props;
  const [items, setItems] = useState(props.initialItems);
  const [view, setView] = useState<View>(props.defaultView);
  const [track, setTrack] = useState<Track>("work");
  const [q, setQ] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);
  const [hideDone, setHideDone] = useState(false);
  const [draft, setDraft] = useState("");
  const [, start] = useTransition();
  const router = useRouter();
  const search = useSearchParams();
  const openId = search.get("item");
  const toast = useToast();
  const manager = isManager(role);

  useEffect(() => setItems(props.initialItems), [props.initialItems]);
  useEffect(() => {
    try { const v = localStorage.getItem(`ub:view:${project.id}`) as View | null; if (v) setView(v); } catch {}
  }, [project.id]);
  const pickView = (v: View) => { setView(v); try { localStorage.setItem(`ub:view:${project.id}`, v); } catch {} };

  const people = useMemo(() => new Map(staff.map((p) => [p.id, p])), [staff]);
  const shown = items.filter((i) => {
    if (track === "change_order" ? i.kind !== "change_order" : i.kind === "change_order") return false;
    if (onlyMine && !i.assignee_ids.includes(me)) return false;
    if (hideDone && isClosed(i)) return false;
    if (q) {
      const hay = `${i.title} ${i.location ?? ""} ${i.description ?? ""} ${i.assigned_org ?? ""}`.toLowerCase();
      if (!q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  const statuses = statusesFor(track === "change_order" ? "change_order" : "punch");
  const open = (id: string | null) => {
    const sp = new URLSearchParams(search.toString());
    if (id) sp.set("item", id); else sp.delete("item");
    router.replace(`?${sp.toString()}`, { scroll: false });
  };

  function patchLocal(id: string, patch: Partial<Item>) {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }
  async function save(id: string, patch: Partial<Item>, undoable = false) {
    const before = items.find((x) => x.id === id);
    patchLocal(id, patch);
    const r = await updateItem(id, patch);
    if (!r.ok) { if (before) patchLocal(id, before); toast.show(r.error); return; }
    patchLocal(id, r.data);
    if (undoable && before) {
      const revert = Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof Item]])) as Partial<Item>;
      toast.show("Updated", () => save(id, revert));
    }
  }

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    // "Kitchen: fix outlet cover" → location Kitchen, title "fix outlet cover"
    const m = text.match(/^([^:—]{1,40})\s*[:—]\s*(.+)$/);
    const init: Partial<Item> = m ? { location: m[1].trim(), title: m[2].trim() } : { title: text };
    if (track === "change_order") Object.assign(init, { kind: "change_order", status: "draft" });
    setDraft("");
    const r = await createItem(project.id, init);
    if (!r.ok) { toast.show(r.error); setDraft(text); return; }
    setItems((xs) => [...xs, r.data]);
    toast.show("Added", undefined, () => open(r.data.id), "Open");
  }

  const nextStatus = (i: Item) => {
    const ids = statusesFor(i.kind).map((s) => s.id);
    return ids[(ids.indexOf(i.status) + 1) % (i.kind === "change_order" ? ids.length : 3)];
  };

  const Assignees = ({ i }: { i: Item }) => (
    <>
      {i.assignee_ids.slice(0, 3).map((id) => <span key={id} className="av" title={people.get(id)?.name}>{initials(people.get(id)?.name ?? "?")}</span>)}
      {i.assigned_org && <span className="chip" title="Assigned subcontractor">{i.assigned_org}</span>}
    </>
  );
  const Meta = ({ i }: { i: Item }) => (
    <div className="meta">
      {i.location && <span>📍 {i.location}</span>}
      {i.due_date && <span className={isOverdue(i) ? "overdue" : ""}>📅 {fmtDate(i.due_date)}</span>}
      {i.priority && <span><span className="dot" style={{ background: PRIORITY[i.priority].color }} /> {PRIORITY[i.priority].label}</span>}
      {i.checklist.length > 0 && <span>☑ {i.checklist.filter((c) => c.done).length}/{i.checklist.length}</span>}
      {manager && i.visibility !== "internal" && <span className="vis-pill">{VIS_SHORT[i.visibility]}</span>}
      {i.kind !== "punch" && i.kind !== "change_order" && <span className="chip">{KIND_LABEL[i.kind]}</span>}
      <span className="spacer" /><Assignees i={i} />
    </div>
  );

  // ----- board with drag and drop -----
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<string | null>(null);
  const board = (
    <div className="board" style={{ ["--cols" as string]: statuses.length }}>
      {statuses.map((s) => {
        const col = shown.filter((i) => i.status === s.id);
        return (
          <div key={s.id} className={`col ${overCol === s.id ? "drop" : ""}`}
            onDragOver={(e) => { if (canEdit && dragId) { e.preventDefault(); setOverCol(s.id); } }}
            onDragLeave={() => setOverCol(null)}
            onDrop={(e) => { e.preventDefault(); setOverCol(null); if (dragId) start(() => save(dragId, { status: s.id }, true)); setDragId(null); }}>
            <div className="col-head"><span className="dot" style={{ background: s.color }} />{s.label}<span className="faint">{col.length}</span></div>
            {col.map((i) => (
              <div key={i.id} className={`icard ${isClosed(i) ? "done" : ""} ${dragId === i.id ? "dragging" : ""}`}
                draggable={canEdit} onDragStart={() => setDragId(i.id)} onDragEnd={() => setDragId(null)}
                onClick={() => open(i.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && open(i.id)}>
                <div className="title">{i.title}</div>
                <Meta i={i} />
              </div>
            ))}
            {!col.length && <div className="faint" style={{ padding: "8px 6px" }}>{canEdit ? "Drag items here" : "Nothing here"}</div>}
          </div>
        );
      })}
    </div>
  );

  // ----- list -----
  const list = (
    <div className="card" style={{ overflowX: "auto" }}>
      <table className="t">
        <thead><tr><th>Status</th><th>Item</th><th className="hide-sm">Location</th><th className="hide-sm">Assigned</th><th>Due</th></tr></thead>
        <tbody>
          {[...shown].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999")).map((i) => {
            const st = statusesFor(i.kind).find((s) => s.id === i.status);
            return (
              <tr key={i.id} onClick={() => open(i.id)} style={{ cursor: "pointer" }}>
                <td><span className="chip"><span className="dot" style={{ background: st?.color }} />{st?.label}</span></td>
                <td style={{ fontWeight: 600 }}>{i.title}</td>
                <td className="hide-sm muted">{i.location}</td>
                <td className="hide-sm"><div className="row" style={{ gap: 4 }}><Assignees i={i} /></div></td>
                <td className={isOverdue(i) ? "overdue" : "muted"}>{fmtDate(i.due_date)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!shown.length && <div className="empty">No items match.</div>}
    </div>
  );

  // ----- by location: the walk-through view -----
  const groups = new Map<string, Item[]>();
  for (const i of shown) { const k = i.location || "No location"; groups.set(k, [...(groups.get(k) ?? []), i]); }
  const byLocation = (
    <div>
      {[...groups.entries()].sort(([a], [b]) => (a === "No location" ? 1 : b === "No location" ? -1 : a.localeCompare(b))).map(([loc, xs]) => {
        const done = xs.filter(isClosed).length;
        return (
          <div key={loc} className="card loc-group">
            <div className="row" style={{ padding: "12px 14px" }}>
              <h3 className="grow">📍 {loc}</h3><span className="faint">{done}/{xs.length} done</span>
              <div className="meter" style={{ width: 90 }}><i style={{ width: `${(done / xs.length) * 100}%` }} /></div>
            </div>
            {xs.map((i) => (
              <div key={i.id} className={`lrow ${isClosed(i) ? "done" : ""}`} onClick={() => open(i.id)}>
                <button className={`cyc ${i.status}`} disabled={!canEdit} aria-label="Change status" title="Tap to move to the next status"
                  onClick={(e) => { e.stopPropagation(); start(() => save(i.id, { status: nextStatus(i) }, true)); }}>{isClosed(i) ? "✓" : ""}</button>
                <div className="grow">{i.title}</div>
                <Meta i={i} />
              </div>
            ))}
          </div>
        );
      })}
      {!shown.length && <div className="card empty">No items match.</div>}
    </div>
  );

  const total = items.filter((i) => (track === "change_order") === (i.kind === "change_order"));
  return (
    <>
      <div className="toolbar">
        <div className="seg" role="group" aria-label="Item type">
          <button aria-pressed={track === "work"} onClick={() => setTrack("work")}>Punch &amp; tasks</button>
          <button aria-pressed={track === "change_order"} onClick={() => setTrack("change_order")}>Change orders</button>
        </div>
        <input className="input" style={{ maxWidth: 260 }} placeholder="Search items…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search items" />
        <button className="btn sm" aria-pressed={onlyMine} onClick={() => setOnlyMine(!onlyMine)} style={onlyMine ? { borderColor: "var(--accent)", color: "var(--accent)" } : undefined}>Mine</button>
        <button className="btn sm" aria-pressed={hideDone} onClick={() => setHideDone(!hideDone)} style={hideDone ? { borderColor: "var(--accent)", color: "var(--accent)" } : undefined}>Hide done</button>
        <span className="spacer" />
        <div className="seg" role="group" aria-label="View">
          <button aria-pressed={view === "board"} onClick={() => pickView("board")}>Board</button>
          <button aria-pressed={view === "location"} onClick={() => pickView("location")}>By location</button>
          <button aria-pressed={view === "list"} onClick={() => pickView("list")}>List</button>
        </div>
      </div>

      {canEdit && (
        <form className="quick-add" onSubmit={quickAdd}>
          <input className="input" maxLength={500} value={draft} onChange={(e) => setDraft(e.target.value)}
            placeholder={track === "change_order" ? "New change order — e.g. “Add heated floor in master bath”" : "Add an item — try “Kitchen: replace outlet cover”"} />
          <button className="btn primary">Add</button>
        </form>
      )}

      {!total.length ? (
        <div className="card empty">
          <h3>{track === "change_order" ? "No change orders yet" : "No items yet"}</h3>
          <p>{canEdit
            ? track === "change_order" ? "Type a change above. It starts as a Draft — only your team can see it until you share it." : "Type one above and press Enter. Start with a room name and a colon to file it by location."
            : "Nothing has been shared with you on this project yet."}</p>
        </div>
      ) : view === "board" ? board : view === "list" ? list : byLocation}

      {openId && (
        <ItemDrawer
          key={openId}
          item={items.find((i) => i.id === openId) ?? null}
          staff={staff} subOrgs={props.subOrgs} role={role} canEdit={canEdit}
          onClose={() => open(null)}
          onSaved={(it) => patchLocal(it.id, it)}
          onDeleted={(id) => { setItems((xs) => xs.filter((x) => x.id !== id)); open(null); }}
        />
      )}
    </>
  );
}

function initials(s: string) {
  return s.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}
