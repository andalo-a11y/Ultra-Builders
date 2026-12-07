"use client";
// Board of items by status (owner 2026-12-07: moving cards should show a dashed outline where the card will land and
// move the other cards out of the way before letting go; research: docs/research/reorder-libraries.md).
// Moving a card only changes its status; each column keeps the view's own order. So the outline goes exactly where
// the card will end up in that column, and nothing is saved until the drop.
// - Mouse / touchpad: press on a card and move (a plain click still opens it). Phone: press and hold, then drag.
//   (@dnd-kit's pointer sensor: touch waits 250 ms, so a quick swipe still scrolls; it also swallows the click after a drag.)
// - Keyboard: focus a card, Space picks it up, ← → (or ↑ ↓) choose the column, Space or Enter drops, Escape cancels.
// - Cards slide to their new places with the move tokens (--dur-move / --ease-in-out).
import { DragDropProvider, DragOverlay, useDraggable, useDroppable } from "@dnd-kit/react";
import { PointerSensor } from "@dnd-kit/dom";
import { pointerIntersection } from "@dnd-kit/collision";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const MOVE_MS = 220, EASE = "cubic-bezier(0.77, 0, 0.175, 1)";   // = --dur-move / --ease-in-out in globals.css
const reduce = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

type Status = { id: string; label: string; color: string };
type Drag = { id: string; over: string; h: number; kb?: boolean };

function Column({ s, canEdit, active, count, children }: { s: Status; canEdit: boolean; active: boolean; count: number; children: ReactNode }) {
  const { ref } = useDroppable({ id: "col:" + s.id, disabled: !canEdit, collisionDetector: pointerIntersection });
  return (
    <div ref={ref} data-col={s.id} className={`col${active ? " drop" : ""}`}>
      <div className="col-head"><span className="dot" style={{ background: s.color }} />{s.label}<span className="faint">{count}</span></div>
      {children}
    </div>
  );
}

function Card({ id, canEdit, className, hidden, picked, onOpen, onKey, label, children }: {
  id: string; canEdit: boolean; className: string; hidden: boolean; picked: boolean; label: string;
  onOpen: () => void; onKey: (e: React.KeyboardEvent) => void; children: ReactNode;
}) {
  const { ref } = useDraggable({ id, disabled: !canEdit });
  // read-only boards don't hand the card to the drag library (it would mark it aria-disabled, so it read as unusable)
  return (
    <div ref={canEdit ? ref : undefined} data-card={id} className={`icard ${className}${hidden ? " dnd-src" : ""}${picked ? " kb-picked" : ""}`}
      onClick={onOpen} role="button" tabIndex={0} onKeyDown={onKey}
      aria-label={canEdit ? `${label}. Press Enter to open, or Space to move it to another column.` : undefined}>
      {children}
    </div>
  );
}

export default function ItemBoard<T extends { id: string; status: string; title: string }>({ statuses, items, canEdit, onMove, onOpen, card, cardClass, empty }: {
  statuses: Status[];
  items: T[];                       // already filtered and in the view's order
  canEdit: boolean;
  onMove: (id: string, status: string) => void;   // must update the item right away (optimistic), then save
  onOpen: (id: string) => void;
  card: (x: T) => ReactNode;        // what's inside a card
  cardClass?: (x: T) => string;
  empty: string;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [say, setSay] = useState("");
  const [body, setBody] = useState<HTMLElement | null>(null);
  useEffect(() => setBody(document.body), []);
  const boardRef = useRef<HTMLDivElement>(null);
  const rects = useRef(new Map<string, { x: number; y: number }>());
  const animate = useRef(false);
  const statusOf = (id: string) => items.find((x) => x.id === id)?.status ?? "";
  const labelOf = (s: string) => statuses.find((x) => x.id === s)?.label ?? s;

  // FLIP: remember where every card was (relative to the board, so page scrolling doesn't count) and, after a change
  // of column or a drop, slide each one from there to its new place
  useLayoutEffect(() => {
    const root = boardRef.current; if (!root) return;
    const o = root.getBoundingClientRect(), next = new Map<string, { x: number; y: number }>();
    root.querySelectorAll<HTMLElement>("[data-card]").forEach((el) => {
      if (el.classList.contains("dnd-src")) return;
      const r = el.getBoundingClientRect(), p = { x: r.left - o.left + root.scrollLeft, y: r.top - o.top };
      const a = rects.current.get(el.dataset.card!);
      if (a && animate.current && !reduce() && (Math.abs(a.x - p.x) > 1 || Math.abs(a.y - p.y) > 1))
        el.animate([{ transform: `translate(${a.x - p.x}px, ${a.y - p.y}px)` }, { transform: "none" }], { duration: MOVE_MS, easing: EASE });
      next.set(el.dataset.card!, p);
    });
    rects.current = next; animate.current = false;
    if (drag?.kb) root.querySelector<HTMLElement>(`[data-card="${CSS.escape(drag.id)}"]`)?.focus({ preventScroll: false });
  });

  const overTo = (s: string) => setDrag((d) => (d && d.over !== s ? ((animate.current = true), { ...d, over: s }) : d));
  const finish = (d: Drag, cancel: boolean) => {
    animate.current = true;
    if (!cancel && d.over !== statusOf(d.id)) { onMove(d.id, d.over); setSay(`Moved to ${labelOf(d.over)}.`); }
    else if (d.kb) setSay("Move cancelled.");
    setDrag(null);
  };

  const keyFor = (x: T) => (e: React.KeyboardEvent) => {
    if (!drag && e.key === "Enter") { e.preventDefault(); onOpen(x.id); return; }
    if (!canEdit) return;
    if (!drag && e.key === " ") {
      e.preventDefault();
      const h = (e.currentTarget as HTMLElement).offsetHeight;
      setDrag({ id: x.id, over: x.status, h, kb: true });
      setSay(`Picked up ${x.title}, in ${labelOf(x.status)}. Use the arrow keys to choose a column, then Space to drop, or Escape to cancel.`);
      return;
    }
    if (!drag?.kb || drag.id !== x.id) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); finish(drag, false); return; }
    if (e.key === "Escape") { e.preventDefault(); finish(drag, true); return; }
    const dir = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    const j = statuses.findIndex((s) => s.id === drag.over) + dir;
    if (j < 0 || j >= statuses.length) return;
    overTo(statuses[j].id); setSay(statuses[j].label + ".");
  };

  const order = new Map(items.map((x, i) => [x.id, i]));
  const dragged = drag ? items.find((x) => x.id === drag.id) : undefined;
  const ph = drag ? <div key="__ph" className="icard-ph" style={{ height: drag.h }} aria-hidden="true" /> : null;

  return (
    <DragDropProvider sensors={[PointerSensor]}
      onDragStart={(e) => {
        const id = String(e.operation.source?.id ?? ""), el = boardRef.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
        setDrag({ id, over: statusOf(id), h: el?.offsetHeight ?? 60 });
        setSay(`Picked up ${items.find((x) => x.id === id)?.title ?? "card"}.`);
      }}
      onDragOver={(e) => { const t = e.operation.target?.id; if (typeof t === "string" && t.startsWith("col:")) overTo(t.slice(4)); }}
      onDragEnd={(e) => {
        if (!drag) return;
        // let the card slide from where the lifted copy was let go to its place in the column
        const lifted = document.querySelector<HTMLElement>(".dnd-lifted"), root = boardRef.current;
        if (lifted && root && !e.canceled) { const r = lifted.getBoundingClientRect(), o = root.getBoundingClientRect(); rects.current.set(drag.id, { x: r.left - o.left + root.scrollLeft, y: r.top - o.top }); }
        finish(drag, e.canceled);
      }}>
      <div ref={boardRef} className="board" style={{ ["--cols" as string]: statuses.length }}>
        {statuses.map((s) => {
          const col = items.filter((i) => i.status === s.id);
          const rest = drag ? col.filter((i) => i.id !== drag.id) : col;
          // where the dragged card would land in this column: after every card that comes before it in the view's order
          const at = drag && dragged && drag.over === s.id ? rest.filter((i) => (order.get(i.id) ?? 0) < (order.get(drag.id) ?? 0)).length : -1;
          const cardEl = (i: T, picked = false) => (
            <Card key={i.id} id={i.id} canEdit={canEdit} label={i.title} className={cardClass?.(i) ?? ""} picked={picked}
              hidden={!!drag && !drag.kb && drag.id === i.id} onOpen={() => onOpen(i.id)} onKey={keyFor(i)}>{card(i)}</Card>
          );
          const nodes: ReactNode[] = rest.map((i) => cardEl(i));
          if (at >= 0 && dragged) nodes.splice(at, 0, drag!.kb ? cardEl(dragged, true) : ph);
          // during a mouse drag the card itself stays mounted (hidden) in its own column, for the drag library
          if (drag && !drag.kb && dragged && dragged.status === s.id) nodes.push(cardEl(dragged));
          const shownCount = rest.length + (at >= 0 ? 1 : 0);
          return (
            <Column key={s.id} s={s} canEdit={canEdit} active={!!drag && drag.over === s.id} count={drag ? shownCount : col.length}>
              {nodes}
              {!shownCount && <div className="faint" style={{ padding: "8px 6px" }}>{empty}</div>}
            </Column>
          );
        })}
      </div>
      <div className="sr-only" aria-live="polite">{say}</div>
      {body && createPortal(
        <DragOverlay className="dnd-lifted" dropAnimation={null}>
          {(source) => {
            const x = items.find((it) => it.id === String(source.id));
            return x ? <div className={`icard icard-lifted ${cardClass?.(x) ?? ""}`}>{card(x)}</div> : null;
          }}
        </DragOverlay>, body)}
    </DragDropProvider>
  );
}
