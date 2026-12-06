"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CompanyRole, Item, Project } from "@/lib/types";
import type { Person } from "@/lib/data";
import { isManager, KIND_LABEL, PRIORITY, statusesFor, VIS_SHORT } from "@/lib/roles";
import { fmtDate, isClosed, isOverdue } from "@/lib/format";
import { createItem, updateItem } from "@/app/actions";
import ItemDrawer from "./ItemDrawer";
import ViewBar, { useViews } from "./ViewBar";
import { applyView, blankView, cleanView, isHidden, visibleFields, type Field, type View as SavedView } from "@/lib/views";
import { guestItems, type GuestPage, type GuestResult, type GuestShare } from "@/lib/guest";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useToast } from "./Toast";

type View = "board" | "list" | "location";
type Track = "work" | "change_order";

export default function ProjectView(props: {
  project: Project; initialItems: Item[]; staff: Person[]; subOrgs: string[]; me: string;
  role: CompanyRole | null; canEdit: boolean; openItem: string | null; defaultView: View; savedViews?: Record<string, unknown>;
  companyViews?: { page: string; id: string; name: string; settings: unknown }[];
  // clients/subs (0014): the fields and views shared with them; staff: undefined
  guest?: { builder: string; pages: Record<GuestPage, GuestResult | null>; shares: GuestShare[] };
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
  const g = props.guest;
  // guests: which published view is open on each page, and the fields it allows
  const [gPages, setGPages] = useState(() => ({
    items: { share: g?.pages.items?.share ?? null, fields: g?.pages.items?.fields ?? [] },
    "change-orders": { share: g?.pages["change-orders"]?.share ?? null, fields: g?.pages["change-orders"]?.fields ?? [] },
  }));

  useEffect(() => setItems(props.initialItems), [props.initialItems]);
  useEffect(() => {
    try { const v = localStorage.getItem(`ub:view:${project.id}`) as View | null; if (v) setView(v); } catch {}
  }, [project.id]);
  const pickView = (v: View) => { setView(v); try { localStorage.setItem(`ub:view:${project.id}`, v); } catch {} };

  const people = useMemo(() => new Map(staff.map((p) => [p.id, p])), [staff]);

  // ----- fields people can show, hide, filter, sort and group by (lib/views.ts) -----
  const fieldsFor = (t: Track): Field<Item>[] => {
    const sts = statusesFor(t === "change_order" ? "change_order" : "punch");
    return [
      { key: "title", label: "Item", kind: "text", locked: true, value: (i) => i.title },
      { key: "status", label: "Status", kind: "choice", choices: sts, value: (i) => i.status },
      { key: "location", label: "Location", kind: "text", value: (i) => i.location },
      { key: "assigned", label: "Assigned to", kind: "people", value: (i) => i.assignee_ids.map((id) => people.get(id)?.name ?? "").filter(Boolean).join(", ") || null },
      { key: "sub", label: "Subcontractor", kind: "text", value: (i) => i.assigned_org },
      { key: "due", label: "Due", kind: "date", value: (i) => i.due_date },
      { key: "priority", label: "Priority", kind: "choice", choices: (["high", "med", "low"] as const).map((k) => ({ id: k, label: PRIORITY[k].label })), value: (i) => i.priority },
      { key: "checklist", label: "Checklist", kind: "number", value: (i) => i.checklist.length ? Math.round((i.checklist.filter((c) => c.done).length / i.checklist.length) * 100) : null },
      { key: "type", label: "Type", kind: "choice", choices: Object.entries(KIND_LABEL).map(([id, label]) => ({ id, label })), value: (i) => i.kind },
      ...(manager ? [{ key: "sharing", label: "Shared with", kind: "choice" as const,
        choices: Object.entries(VIS_SHORT).map(([id, label]) => ({ id, label })), value: (i: Item) => i.visibility }] : []),
      { key: "updated", label: "Last changed", kind: "date", hiddenByDefault: true, value: (i) => i.updated_at.slice(0, 10) },
    ];
  };
  // guests only get the fields shared with them (title and type always); never crew or sub company
  const forGuest = (fs: Field<Item>[], allowed: string[]) => fs.filter((f) => f.key === "title" || f.key === "type" || allowed.includes(f.key));
  const workFields = useMemo(() => g ? forGuest(fieldsFor("work"), gPages.items.fields) : fieldsFor("work"), [people, manager, gPages]); // eslint-disable-line react-hooks/exhaustive-deps
  const coFields = useMemo(() => g ? forGuest(fieldsFor("change_order"), gPages["change-orders"].fields) : fieldsFor("change_order"), [people, manager, gPages]); // eslint-disable-line react-hooks/exhaustive-deps
  // company views: staff see them, owner/admin/office save them (0012); guests get none
  const cvRows = useMemo(() => {
    const by = (pg: string) => (props.companyViews ?? []).filter((r) => r.page === pg);
    return { items: by("items"), co: by("change-orders") };
  }, [props.companyViews]);
  const company = (rows: typeof cvRows.items) => role ? { companyId: project.company_id, rows, canManage: manager } : undefined;
  const workViews = useViews("items", workFields, props.savedViews?.items, company(cvRows.items));
  const coViews = useViews("change-orders", coFields, props.savedViews?.["change-orders"], company(cvRows.co));
  const fields = track === "change_order" ? coFields : workFields;
  const gPage: GuestPage = track === "change_order" ? "change-orders" : "items";
  const gShares = (g?.shares ?? []).filter((s) => s.page === gPage);
  const gOpen = gShares.find((s) => s.id === gPages[gPage].share);
  const guestView: SavedView = gOpen ? cleanView(gOpen.settings, fields, "g-" + gOpen.id, gOpen.name) : blankView("Shared with you", "g");
  const vs = g ? { ...(track === "change_order" ? coViews : workViews), view: guestView } : track === "change_order" ? coViews : workViews;
  const gHasStatus = !g || gPages[gPage].fields.includes("status");
  const [gBusy, setGBusy] = useState(false);
  async function pickShare(id: string) {
    if (!g || id === gPages[gPage].share) return;
    setGBusy(true);
    const { data, error } = await supabaseBrowser().rpc("guest_items", { p_project: project.id, p_page: gPage, p_share: id });
    setGBusy(false);
    if (error || !data) return toast.show("Couldn’t open that view. Try again.");
    const r = data as GuestResult;
    const keep = (i: Item) => (gPage === "change-orders" ? i.kind !== "change_order" : i.kind === "change_order");
    setItems((xs) => [...xs.filter(keep), ...guestItems(r, project)]);
    setGPages((p) => ({ ...p, [gPage]: { share: r.share, fields: r.fields } }));
  }
  const off = (key: string) => { const f = fields.find((x) => x.key === key); return !!f && isHidden(f, vs.view); };

  const quick = items.filter((i) => {
    if (track === "change_order" ? i.kind !== "change_order" : i.kind === "change_order") return false;
    if (onlyMine && !i.assignee_ids.includes(me)) return false;
    if (hideDone && isClosed(i)) return false;
    if (q) {
      const hay = `${i.title} ${i.location ?? ""} ${i.description ?? ""} ${i.assigned_org ?? ""}`.toLowerCase();
      if (!q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  const viewGroups = applyView(quick, fields, vs.view.sort ? vs.view : { ...vs.view, sort: { key: "due", dir: "asc" } });      // the saved view's filters, sort and grouping
  const shown = viewGroups.flatMap((g) => g.rows);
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
      {!off("location") && i.location && <span>📍 {i.location}</span>}
      {!off("due") && i.due_date && <span className={isOverdue(i) ? "overdue" : ""}>📅 {fmtDate(i.due_date)}</span>}
      {!off("priority") && i.priority && <span><span className="dot" style={{ background: PRIORITY[i.priority].color }} /> {PRIORITY[i.priority].label}</span>}
      {!off("checklist") && i.checklist.length > 0 && <span>☑ {i.checklist.filter((c) => c.done).length}/{i.checklist.length}</span>}
      {manager && !off("sharing") && i.visibility !== "internal" && <span className="vis-pill">{VIS_SHORT[i.visibility]}</span>}
      {!off("type") && i.kind !== "punch" && i.kind !== "change_order" && <span className="chip">{KIND_LABEL[i.kind]}</span>}
      <span className="spacer" />{!off("assigned") && <Assignees i={i} />}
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

  // ----- list: the view's fields as columns, grouped if the view says so -----
  const cols = visibleFields(fields, vs.view);
  const cell = (i: Item, key: string) => {
    const st = statusesFor(i.kind).find((x) => x.id === i.status);
    switch (key) {
      case "title": return <td key={key} style={{ fontWeight: 600 }}>{i.title}</td>;
      case "status": return <td key={key}><span className="chip"><span className="dot" style={{ background: st?.color }} />{st?.label}</span></td>;
      case "location": return <td key={key} className="muted">{i.location}</td>;
      case "assigned": return <td key={key}><div className="row" style={{ gap: 4 }}>{i.assignee_ids.slice(0, 3).map((id) => <span key={id} className="av" title={people.get(id)?.name}>{initials(people.get(id)?.name ?? "?")}</span>)}</div></td>;
      case "sub": return <td key={key} className="muted">{i.assigned_org}</td>;
      case "due": return <td key={key} className={isOverdue(i) ? "overdue" : "muted"}>{fmtDate(i.due_date)}</td>;
      case "priority": return <td key={key}>{i.priority && <><span className="dot" style={{ background: PRIORITY[i.priority].color }} /> {PRIORITY[i.priority].label}</>}</td>;
      case "checklist": return <td key={key} className="muted">{i.checklist.length ? `${i.checklist.filter((c) => c.done).length}/${i.checklist.length}` : ""}</td>;
      case "type": return <td key={key} className="muted">{KIND_LABEL[i.kind]}</td>;
      case "sharing": return <td key={key}>{i.visibility !== "internal" && <span className="vis-pill">{VIS_SHORT[i.visibility]}</span>}</td>;
      case "updated": return <td key={key} className="muted">{fmtDate(i.updated_at.slice(0, 10))}</td>;
      default: return <td key={key} />;
    }
  };
  const row = (i: Item) => <tr key={i.id} onClick={() => open(i.id)} style={{ cursor: "pointer" }}>{cols.map((c) => cell(i, c.key))}</tr>;
  const list = (
    <div className="card" style={{ overflowX: "auto" }}>
      <table className="t">
        <thead><tr>{cols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
        <tbody>
          {viewGroups.map((g) => (
            g.label ? [<tr key={"g" + g.key} className="vb-grp"><td colSpan={cols.length}>{g.label} <span className="faint">{g.rows.length}</span></td></tr>, ...g.rows.map(row)]
                    : g.rows.map(row)
          ))}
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
        {!g && <button className="btn sm" aria-pressed={onlyMine} onClick={() => setOnlyMine(!onlyMine)} style={onlyMine ? { borderColor: "var(--accent)", color: "var(--accent)" } : undefined}>Mine</button>}
        <button className="btn sm" aria-pressed={hideDone} onClick={() => setHideDone(!hideDone)} style={hideDone ? { borderColor: "var(--accent)", color: "var(--accent)" } : undefined}>Hide done</button>
        <span className="spacer" />
        <div className="seg" role="group" aria-label="View">
          {gHasStatus && <button aria-pressed={view === "board"} onClick={() => pickView("board")}>Board</button>}
          <button aria-pressed={view === "location"} onClick={() => pickView("location")}>By location</button>
          <button aria-pressed={view === "list"} onClick={() => pickView("list")}>List</button>
        </div>
      </div>

      {g ? gShares.length > 0 && (
        <div className="vb"><div className="vb-tabs" role="tablist" aria-label="Views shared with you">
          {gShares.map((s) => (
            <button key={s.id} type="button" role="tab" className="vb-tab" aria-selected={s.id === gPages[gPage].share} disabled={gBusy} onClick={() => pickShare(s.id)}>{s.name}</button>
          ))}
        </div></div>
      ) : <ViewBar fields={fields} {...vs} />}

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
      ) : view === "board" && gHasStatus ? board : view === "list" ? list : byLocation}

      {openId && (
        <ItemDrawer
          key={openId}
          item={items.find((i) => i.id === openId) ?? null}
          staff={staff} subOrgs={props.subOrgs} role={role} canEdit={canEdit}
          guest={g ? { builder: g.builder, fields: gPages[(items.find((i) => i.id === openId)?.kind === "change_order" ? "change-orders" : "items") as GuestPage].fields } : undefined}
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
