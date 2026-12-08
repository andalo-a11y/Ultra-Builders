"use client";
// A list people can reorder (owner 2026-12-06: reordering was "very glitchy"; wants a dashed outline where the item
// will land and the others moving out of the way before letting go). Research: docs/research/reorder-libraries.md.
// - Drag the ⋮⋮ handle (mouse, touchpad, finger): the row lifts and follows, a dashed outline stays where it will
//   land, the other rows slide out of the way (--dur-move / --ease-in-out). One change per drop.
// - Keyboard (from @dnd-kit's keyboard sensor): focus the handle, Space or Enter picks up, arrows move, Space or
//   Enter drops, Escape cancels. The ↑/↓ buttons stay as the simple path; they animate the same way.
// - No View Transitions: they snapshot the whole page, swallow quick clicks and could close the Fields panel.
import { DragDropProvider, DragOverlay } from "@dnd-kit/react";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/components/I18n";

const MOVE_MS = 220, EASE = "cubic-bezier(0.77, 0, 0.175, 1)";   // = --dur-move / --ease-in-out in globals.css
const reduce = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export type RowTools = { up: ReactNode; down: ReactNode; handle: ReactNode };

function Row({ id, index, label, className, children, upDown }: {
  id: string; index: number; label: string; className?: string; upDown: { first: boolean; last: boolean; move: (d: -1 | 1) => void };
  children: (tools: RowTools) => ReactNode;
}) {
  const t = useT();
  const { ref, handleRef, isDragSource } = useSortable({ id, index, transition: reduce() ? null : { duration: MOVE_MS, easing: EASE } });
  const tools: RowTools = {
    handle: <button type="button" ref={handleRef} className="dnd-handle" aria-label={t("off.sl.handle", { label })} title={t("off.sl.drag")}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>
    </button>,
    up: <button type="button" className="btn sm ghost icon" aria-label={t("off.sl.up", { label })} disabled={upDown.first} onClick={() => upDown.move(-1)}>↑</button>,
    down: <button type="button" className="btn sm ghost icon" aria-label={t("off.sl.down", { label })} disabled={upDown.last} onClick={() => upDown.move(1)}>↓</button>,
  };
  return <li ref={ref} data-id={id} className={`${className ?? ""} dnd-item${isDragSource ? " dnd-ph" : ""}`}>{children(tools)}</li>;
}

export default function SortableList<T>({ items, idOf, labelOf, onReorder, row, className, rowClassName, overlay }: {
  items: T[]; idOf: (x: T) => string; labelOf: (x: T) => string;
  onReorder: (ids: string[]) => void;
  row: (x: T, tools: RowTools, i: number) => ReactNode;
  className?: string; rowClassName?: (x: T) => string | undefined;
  overlay?: (x: T) => ReactNode;          // what the lifted copy shows (default: the label)
}) {
  const ids = items.map(idOf);
  const [body, setBody] = useState<HTMLElement | null>(null);
  useEffect(() => setBody(document.body), []);
  const listRef = useRef<HTMLUListElement>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);

  // ↑/↓: measure now, let React reorder, then slide each row from its old place (FLIP), with the move tokens
  const shift = (i: number, d: -1 | 1) => {
    const j = i + d; if (j < 0 || j >= ids.length) return;
    if (!reduce() && listRef.current) before.current = new Map([...listRef.current.children].map((el) => [(el as HTMLElement).dataset.id!, el.getBoundingClientRect()]));
    const next = ids.slice(); const [x] = next.splice(i, 1); next.splice(j, 0, x);
    onReorder(next);
  };
  useLayoutEffect(() => {
    const prev = before.current; before.current = null;
    if (!prev || !listRef.current) return;
    for (const el of listRef.current.children) {
      const a = prev.get((el as HTMLElement).dataset.id!), b = el.getBoundingClientRect();
      if (a && a.top !== b.top) el.animate([{ transform: `translateY(${a.top - b.top}px)` }, { transform: "none" }], { duration: MOVE_MS, easing: EASE });
    }
  });

  return (
    <DragDropProvider onDragEnd={(e) => {
      // read the move from the dragged row itself (start and final place), not from the drop target: dropping at
      // the very top or bottom has no row under it to compare with
      const src = e.operation.source;
      if (e.canceled || !src || !isSortable(src)) return;
      const from = src.initialIndex, to = src.index;
      if (from === to || from < 0 || to < 0) return;
      const next = ids.slice(); const [x] = next.splice(from, 1); next.splice(to, 0, x);
      onReorder(next);
    }}>
      <ul ref={listRef} className={className}>
        {items.map((x, i) => (
          <Row key={idOf(x)} id={idOf(x)} index={i} label={labelOf(x)} className={rowClassName?.(x)}
            upDown={{ first: i === 0, last: i === items.length - 1, move: (d) => shift(i, d) }}>
            {(tools) => row(x, tools, i)}
          </Row>
        ))}
      </ul>
      {/* drawn on the page itself: cards with a blur effect would otherwise shift a floating copy away from the pointer */}
      {body && createPortal(
      <DragOverlay className="dnd-lifted" dropAnimation={reduce() ? null : { duration: 180, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }}>
          {(source) => {
            const x = items.find((it) => idOf(it) === String(source.id));
            return x ? <div className="dnd-lifted-row">{overlay ? overlay(x) : labelOf(x)}</div> : null;
          }}
        </DragOverlay>, body)}
    </DragDropProvider>
  );
}
