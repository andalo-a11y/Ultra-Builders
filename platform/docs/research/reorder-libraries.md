# Drag-to-reorder: why it feels glitchy, and what to use instead

Research note, 2026-12-06. Read-only review: no code changed, nothing installed.
Owner feedback: reordering "is very glitchy… looks really bad… doesn't work that well".
Owner requirement (added 2026-12-06): while you drag, a **dashed "skeleton" placeholder** shows exactly where the
item will land, and the other items **animate out of the way live, before you let go**. This has to work with a
mouse, a touchpad, touch, and the keyboard (pick up, arrow keys with a live preview, Enter/Space to drop, Escape to cancel).

Sources: npm registry (`registry.npmjs.org`, `api.npmjs.org` weekly downloads) and bundlephobia, fetched
2026-12-06; GitHub repo pages fetched 2026-12-06. The GitHub API was blocked in this session, so star and issue
counts come from the repo pages. Docs used: dndkit.com, motion.dev/docs/react-reorder, atlassian.design
(pragmatic-drag-and-drop), the SortableJS README, and the hello-pangea/dnd README.

---

## 1. Diagnosis: why the current reordering looks bad

### A. Up/down arrows with View Transitions: Fields panel and My settings → Menu
Files: `src/components/ViewBar.tsx`, `src/app/(app)/settings/me/MenuEditor.tsx`, `src/app/(app)/settings/me/PrefsForm.tsx`

1. **The whole page is snapshotted on every click.** `glide()` (`ViewBar.tsx:79-83`, `MenuEditor.tsx:10-14`) calls
   `document.startViewTransition`. That captures the entire document, not just the list. Only the rows get
   names (`ViewBar.tsx:190`, `MenuEditor.tsx:44`). Everything else becomes the `root` snapshot and cross-fades for
   `--dur-move` (`globals.css:730`), so text elsewhere on the page ghosts for a moment.
2. **Clicks during the 220 ms animation get swallowed, or close the panel.** While a View Transition runs, the
   `::view-transition` overlay covers the page and pointer hits go to `<html>`. A quick second ↑ therefore misses its
   button. In the Fields panel it is worse: `Pop` closes on any `mousedown` outside itself (`ViewBar.tsx:91`), and
   `<html>` counts as outside, so **clicking ↑ twice quickly closes the Fields panel**.
3. **Overlapping transitions jump.** A new `startViewTransition` skips the one still running, so the earlier move
   snaps to its end instead of finishing smoothly.
4. **Rows escape the scroll box and the rounded corners.** Named rows are painted in the top-layer overlay, so the
   `.vb-pop` scroll clip (`globals.css:763`, `max-height:70vh; overflow:auto`) and the `.menu-ed` rounded
   `overflow:hidden` (`globals.css:724`) don't apply during the animation. In a scrolled list, rows briefly draw
   outside the panel.
5. **Each arrow click in Menu does a server round-trip, a toast and a page refresh.** `PrefsForm.update`
   (`PrefsForm.tsx:20-25`) runs on every `move`: it calls `savePrefs`, shows a "Saved" toast and calls
   `router.refresh()`. The sidebar menu then re-renders and reorders **without** animation, at some random point
   during or after the glide, and the toast pops up on every click. Three clicks give three saves, three toasts and
   three refreshes.
6. **Keyboard focus is probably lost on "Move down".** React keeps the moved row's DOM node, but when an item
   moves *down* React's reconciler re-inserts **that** node (the one whose button has focus), and re-inserting a
   node drops its focus. Moving up usually keeps focus. Confirm with a keyboard on the rehearsal copy.
7. **There is no drag at all.** Only ↑/↓ (`ViewBar.tsx:194-195`, `MenuEditor.tsx:52-53`). Moving something 8 places
   takes 8 taps.

### B. Board in `ProjectView.tsx`: native HTML5 drag and drop
`src/components/ProjectView.tsx:178-205`

1. **The drop snaps back, waits, then jumps (likely).** `onDrop` calls `start(() => save(...))` (`:189`), and
   `start` comes from `useTransition` (`:34`). `save` updates local state before its `await` (`:130`), but in React 19
   an async transition only shows its updates once the whole action has finished. So after you drop, the card goes
   back to its old column for the length of the network call and then jumps across. Use `useOptimistic`, or update
   state outside the transition.
2. **The column outline flickers.** `onDragLeave={() => setOverCol(null)}` (`:188`) also fires when the pointer moves
   over a *child* card, so `.col.drop` (`globals.css:165`) blinks on and off. It also re-renders the whole board on
   every enter and leave.
3. **The drag preview is the browser's ghost image.** It is a translucent, sometimes clipped screenshot drawn by the
   operating system, and the original stays in place at `opacity:.5` (`globals.css:172`). There is no placeholder and
   no indication of the slot. You can't choose a position within a column either: you only change the status.
4. **It barely works on phones.** HTML5 drag and drop needs a long-press on iOS and behaves inconsistently on
   Android. On screens under 860 px the board stacks into one column (`globals.css:178`), so a drag means
   long-press, then dragging through a long page with no app-controlled auto-scroll.
5. **There is no keyboard path.** Cards are `role="button"` and Enter opens them (`:193`). Nothing moves them.

### C. Hub page (`src/hub/page.ts`, generated vanilla JS)
Search the file for `drag to reorder boxes` and `drag cards between board columns`.

1. **The dragged box doesn't follow your finger.** It stays in the layout (only scaled and shadowed by
   `.box.dragging`) and *teleports* from slot to slot on `pointermove`. Nothing floats under the pointer.
2. **Swaps oscillate.** A swap fires whenever the pointer is over *any* part of another box (`elementFromPoint` →
   `t.before/after(box)`). The boxes have different heights, so after a swap the pointer often lands on the box that
   just moved and swaps it back. That is the "jitter". It needs a midpoint or hysteresis test.
3. **FLIP is measured mid-animation.** `flip()` reads `getBoundingClientRect()` while earlier transforms are still
   running, so interrupted moves jump. It runs on every crossing, and `.box.wide` (span 2) in a 3-column grid
   (`.boxes{grid-template-columns:repeat(3,…)}`) reflows whole rows at once.
4. **No placeholder.** Hard-coded `transform .28s cubic-bezier(.2,.8,.2,1)` instead of the `--dur-move` and
   `--ease-in-out` tokens, and no `prefers-reduced-motion` check.
5. **Auto-scroll moves the page but not the drop target.** The rAF loop scrolls, but the hit test only runs on
   `pointermove`, so a still finger at the edge scrolls without reordering.
6. **A "Layout saved" toast fires on any press-and-release of the grip,** even when nothing moved (`endDrag`).
7. **The keyboard can't do it.** The grip is a `<button aria-label="Drag to reorder">`, but its click is swallowed
   (capture `click` handler) and there is no `keydown`. The label promises something keyboard users can't do.
8. **The punch-list board is native HTML5 drag and drop** (`dragstart`/`dragover`/`drop`), with the same problems as
   section B.

**Bottom line:** the list code has no drag and fights View Transitions. The boards use native drag and drop, which
can't give a placeholder, live reflow, a good touch experience or keyboard support. The Hub engine is a reasonable
start but lacks the parts that make drag feel solid: a lifted preview, a placeholder, hysteresis, stable FLIP and
keyboard support.

---

## 2. Comparison (facts as of 2026-12-06)

"Owner fit" scores out of 5 how much of the owner requirement (dashed placeholder at the landing spot, live reflow
before release, mouse/touchpad/touch, keyboard pick-up/arrows/drop/cancel) works **out of the box**.

| Library | License | Latest on npm (date) | GitHub stars / open issues | Weekly downloads | React 19 / Next 15 | Touch / phone | Keyboard + screen reader | Size (min+gz, bundlephobia) | CSP | Works without React | Smoothness (drop animation, placeholder, auto-scroll) | Owner fit |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **@dnd-kit/react** (+ `@dnd-kit/helpers`) | MIT | 0.5.3 (2026-10-31) | 17.9k / 110 (shared dnd-kit repo) | 3.4M | Yes, peer `^18 \|\| ^19`; needs `"use client"` | Yes: pointer and touch sensors with activation delay or distance | **Yes**: keyboard sensor (Space/Enter pick up, arrows, Space/Enter drop, Esc cancel), ARIA, live-region announcements | ~32 kB (full; tree-shakes) | Injects a `<style>` through `StyleInjector` (a nonce can be set). Our `style-src 'unsafe-inline'` (`src/lib/csp.ts:17`) allows it anyway. No eval | Yes, the same engine is `@dnd-kit/dom` 0.5.3 | Optimistic DOM sorting moves the real elements, so CSS grid and mixed sizes reflow naturally. Live reflow. Configurable drop animation (default 250 ms ease). Built-in auto-scroll | **5**: lists, grid and kanban (groups). Placeholder = style the source with `isDragging` |
| @dnd-kit/core 6 + sortable 10 (legacy) | MIT | 6.3.1 / 10.0.0 (2024-12) | same repo | 46M / 44M | Works (peer `>=16.8`) but no release in 2 years | Yes | Yes, announcements included | ~14 + 4 kB | Inline transforms only | No | Transform-based. Smooth for same-size rows, wobbly for mixed-size grid items. DragOverlay plus drop animation | 4: weaker on mixed-size grids |
| Atlassian **pragmatic-drag-and-drop** | Apache-2.0 | 4.0.0 (2026-09-24) | 12.8k / 96 | 3.8M | Yes (framework-agnostic, no peer) | Depends on the browser's native drag and drop (iOS long-press). The element adapter is built on native drag and drop | **No keyboard dragging by design.** Atlassian's guidance is to offer an action menu ("Move up/down/to…") | ~4.7 kB core | Fine | **Yes** | Uses a **drop-indicator line** and native drag previews. Items do **not** move out of the way live. Fast on huge lists | **1.5**: fails "see the final layout before dropping" |
| **SortableJS** | MIT | 1.15.7 (2026-02-11) | 31.2k / 487 | 6.2M | No official modern wrapper. `react-sortablejs` 6.1.4 is from 2022 and mutates the DOM behind React | Yes (`forceFallback`, `delayOnTouchOnly`) | **None** | ~18 kB, no dependencies, ready UMD file | Sets `el.style` (CSSOM, not covered by CSP). No eval | **Yes, its home ground** | `animation` (ms) and `easing` give FLIP, `ghostClass` is the in-list placeholder, a fallback clone follows the pointer, AutoScroll plugin, groups for kanban | 3.5: everything except keyboard |
| react-grid-layout | MIT | 2.4.0 (2026-12-01; v2 is a TypeScript rewrite) | 22.5k / 10 | 6.6M | "React 18+" | Via react-draggable; works, not great | None documented | ~30 kB | Inline styles | No | Built-in placeholder, live reflow, resize. **Fixed row-height grid**, a poor fit for our content-height boxes | 3: no keyboard; wrong shape |
| gridstack.js | MIT | 14.1.1 (2026-11-17) | 9.3k / 16 | 0.9M | React wrapper exists | Yes (native touch since v6) | Not documented | ~26 kB, no dependencies | Inline styles and CSS variables (v12+). `innerHTML` removed in v11 | **Yes** | Built-in placeholder, live reflow, resize, absolute grid cells. Same row-height problem | 3: no keyboard; wrong shape |
| Motion `Reorder` | MIT | motion 15.0.1 (2026-12-04) | 36.1k / 5 | 41.7M | Yes, peer `^18 \|\| ^19` | Yes | Docs mention keyboard reordering, but there is no documented pick-up, announcements or Esc-cancel flow | ~68 kB full (`LazyMotion` reduces this) | Inline styles | `motion` has a vanilla `animate`, but `Reorder` is React-only | Beautiful spring layout moves. **Single list only** (no dragging between lists or kanban). No placeholder: the item itself moves. `axis="xy"` for grids. Auto-scroll only top/bottom | 2.5: no kanban, no placeholder, weak keyboard |
| @hello-pangea/dnd (fork of rbd) | Apache-2.0 | 18.0.1 (2025-02-09) | 4.1k / 71 | 8.2M | Yes, peer `^18 \|\| ^19` | Yes | **Best-in-class** keyboard and screen reader | ~28 kB | Injects `<style>` tags (has a `nonce` prop and a CSP guide) | No | The classic "Trello" feel: live reflow, built-in placeholder space, auto-scroll. **No grid layouts** | 4 for lists and kanban; 0 for the section grid |
| react-beautiful-dnd | Apache-2.0 | 13.1.1 (2022), **deprecated on npm** | archived | — | Peer stops at React 18 | — | — | — | — | — | — | Excluded |
| @formkit/auto-animate | MIT | 0.11.0 (2026-11-23) | 14.0k / 1 | 2.8M | Yes (hook) | n/a | n/a | ~4 kB | Inline styles | **Yes** | **Not drag and drop.** A one-line FLIP for "list changed" (add, remove, ↑/↓) | 0 alone; useful companion |

(`@formkit/drag-and-drop` 0.9.0 and `swapy`, which is **GPL-3.0** and can't be used, were glanced at and not
pursued.)

---

## 3. Recommendation

### React parts (Menu editor, Fields list, page sections/widgets, ProjectView board): **`@dnd-kit/react`**
- It is the only option that meets the full owner requirement out of the box for **all three shapes**: vertical
  lists, a mixed-size section grid (optimistic DOM sorting lets CSS grid do the layout, so `span 2` boxes just work)
  and kanban (sortable `group`s + `move()` from `@dnd-kit/helpers`).
- It supports keyboard pick-up, arrows, drop and cancel, and announces each step to screen readers. It handles touch
  and touchpad through activation constraints. MIT, actively released (0.5.3, 2026-10-31).
- **Risk:** the version is still 0.x, so the API may change. Pin the exact version, as `package.json` already does
  for every dependency. Fallback if 0.x causes trouble: `@dnd-kit/core` + `@dnd-kit/sortable` (stable, same
  concepts, weaker on mixed-size grids).
- Drop the `glide()` View Transition for list reorders. dnd-kit animates the drag, and `@formkit/auto-animate`
  (4 kB) or a small local FLIP animates ↑/↓ and show/hide without snapshotting the page. Keep View Transitions for
  page-to-detail morphs.
- `docs/design/MOTION.md` idea #5 says "Motion" for drag. Motion `Reorder` can't do kanban, a placeholder or a full
  keyboard flow, so that line should be updated to dnd-kit. I didn't edit the file; this is a suggestion.

### Vanilla Hub page: **SortableJS (inlined UMD) + a small keyboard layer we write**
- No dependencies, ~18 kB, ships a ready `Sortable.min.js`. It gives the in-list placeholder (`ghostClass`), a clone
  that follows the finger (`forceFallback`), FLIP reflow (`animation`/`easing`), auto-scroll, and `group` for the
  punch-list columns. That replaces both the hand-rolled box engine and the native punch-list drag and drop.
- CSP: `'strict-dynamic'` ignores `'self'`, so load it the way `route.ts` already adds `NAV_SCRIPT`: an inline
  `<script nonce="${nonce}">` (or `<script nonce src=…>`) injected in `src/app/hub/route.ts:74-75`. Don't edit the
  generated `page.ts`; put the code in `scripts/hub-page-fixes.mjs` or a route-injected script.
- It has no keyboard support, so add ~40 lines on the existing `.grip` button (sketch in §4).
- Alternative for identical behaviour to the React side: bundle `@dnd-kit/dom` into an IIFE (needs an esbuild step
  the repo doesn't have yet). Revisit once dnd-kit reaches 1.0.
- Not recommended: pragmatic-drag-and-drop (indicator line, no live reflow, native drag and drop on touch) and
  react-grid-layout/gridstack (fixed row heights, resize handles we don't need, no keyboard). Reconsider those only
  if the owner later wants **resizable** dashboard widgets.

---

## 4. Sketch: the placeholder and live reflow with the recommended libraries

API names are from dndkit.com "Latest" docs (2026-12). Check them against the pinned version.

**Shared CSS (`globals.css`, tokens only):**
```css
.dnd-handle { touch-action: none; cursor: grab; }            /* finger drags the item, not the page */
.dnd-ph {                                                    /* the "skeleton": exactly where it will land */
  border: 2px dashed var(--accent); background: var(--accent-soft);
  border-radius: inherit; box-shadow: none;
}
.dnd-ph > * { visibility: hidden; }                          /* keep its size, hide its content */
.dnd-lifted { cursor: grabbing; box-shadow: var(--shadow); scale: 1.02;
  transition: scale var(--dur-press) var(--ease-out); }
.dnd-item:focus-visible { outline: 2px solid var(--accent); }
```
JavaScript animation options take numbers and strings, not `var()`, so read the tokens once:
```ts
const tok = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const ms = (n: string) => (reduce() ? 0 : parseFloat(tok(n)));        // "--dur-move" -> 220
```

**React (`@dnd-kit/react`), e.g. the Menu editor or page sections:**
```tsx
"use client";
import { DragDropProvider, DragOverlay } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { move } from "@dnd-kit/helpers";

function Row({ id, index, label }: { id: string; index: number; label: string }) {
  const { ref, handleRef, isDragging } = useSortable({
    id, index,
    transition: { duration: ms("--dur-move"), easing: tok("--ease-in-out") },   // others glide out of the way live
  });
  return (
    <li ref={ref} className={`dnd-item${isDragging ? " dnd-ph" : ""}`}>        {/* source = dashed placeholder */}
      <button ref={handleRef} className="dnd-handle" aria-label={`Reorder ${label}`}>⋮⋮</button>
      {label} {/* keep the show/hide switch and ↑/↓ buttons here */}
    </li>
  );
}

<DragDropProvider
  onDragEnd={(e) => { if (e.canceled) return;                       // Esc / cancel = nothing changes
    const next = move(items, e); setItems(next); saveOnce(next); }}> {/* one save per drop, not per step */}
  <ul>{items.map((it, i) => <Row key={it.id} id={it.id} index={i} label={it.label} />)}</ul>
  <DragOverlay dropAnimation={{ duration: ms("--dur-pop"), easing: tok("--ease-out") }}>
    {(source) => <li className="dnd-item dnd-lifted">{labelOf(source.id)}</li>}
  </DragOverlay>
</DragDropProvider>
```
- Grid: the same code on a CSS grid container. Kanban: give each column `group: status` and use
  `setItems(xs => move(xs, e))` on a `Record<status, Item[]>`, and save the status in `onDragEnd` with
  `useOptimistic` rather than `startTransition` (see §1-B-1).
- Keyboard: focus the handle, then Space/Enter picks up, arrows move with a live preview, Space/Enter drops, Esc
  cancels. All of this comes from the default keyboard sensor. Customise the announcements to plain English
  ("Picked up Budget. Position 3 of 9.").
- Touch: on the handle start at once (`touch-action:none`). For whole-card dragging on the board use a 200 ms
  press delay so scrolling still works.

**Hub (SortableJS, vanilla):**
```js
Sortable.create(wrap, {
  handle: ".grip", draggable: ".box", forceFallback: true, fallbackOnBody: true,   // same look on mouse and touch
  animation: ms("--dur-move"), easing: tok("--ease-in-out"),
  ghostClass: "dnd-ph", dragClass: "dnd-lifted", scroll: true, bubbleScroll: true,
  onEnd: (e) => { if (e.oldIndex !== e.newIndex) { saveOrder(pid, keysOf(wrap)); toast("Layout saved"); } },
});
// punch columns: Sortable.create(colBody, { group: "punch", ..., onAdd: e => pSet(id, { status: col }) })
```
Keyboard layer on `.grip`: Enter/Space sets `aria-pressed="true"` and adds `.dnd-ph` (picked up). Arrow keys move
the box one place in DOM order (Left/Up = earlier, Right/Down = later) using the existing `flip()`, rewritten to
use the tokens and to measure before any transforms. Enter/Space drops and saves. Esc puts it back at its original
index. Each step is announced in an `aria-live="polite"` region.

---

## 5. UX patterns to adopt everywhere
1. **Drag handle (⋮⋮) only**, with `touch-action:none`, at least a 40 px touch target, and `cursor:grab`. The rest of
   the card still opens it and scrolls normally.
2. **An "Edit layout" mode with Done** for page sections and the Hub boxes: handles, switches and ↑/↓ appear only
   then, the page doesn't move by accident, and there is **one save and one toast on Done** (with Undo). That
   replaces a save plus refresh per step.
3. **Keep the show/hide switches** on the same row as the handle.
4. **Keep the ↑/↓ buttons** (or a "Move to top / bottom" menu) as the guaranteed accessible path. Keep focus on the
   moved row.
5. **Dashed placeholder plus live reflow** during a drag. Lifted item: a slight scale and shadow. Drop:
   `--dur-pop`/`--ease-out`. Reflow: `--dur-move`/`--ease-in-out`. No bounce. Reduced Motion: instant moves,
   colours only.
6. **Reset to default** in every editor (Menu already has it, `MenuEditor.tsx:38`). Add it to Fields and the Hub
   layout.
7. **Auto-scroll near the edges** and a press delay on whole-card drags, so phones can still scroll.
8. **Optimistic and quiet:** show the new order at once, save in the background, roll back with a message only on
   failure.
