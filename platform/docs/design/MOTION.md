# Motion guide (how things move in the app)

Owner request 2026-12-06: animations that feel like a high-end product team made them, not AI.
Sources: David Feldman's "10 rules" reel and kit (owner's file, 2026-11-24); Emil Kowalski's published
`animate` rules (github.com/emilkowalski/skills); NN/g on animation duration; Material Design 3 motion
tokens; Apple HIG Motion. Where they disagree, this file says which we follow and why.

**All timings and curves live in one place:** the `--ease-*`, `--dur-*` and `--stagger` tokens at the top of
`src/app/globals.css`. Never write a one-off duration or curve; extend the tokens. When Muse's file arrives,
we tune the tokens, and the whole app follows.

## The gate: should it move at all?
| How often someone sees it | What we do |
|---|---|
| Many times a minute, or opened from the keyboard (search ⌘K, typing, tab switches) | **No animation.** Instant is faster |
| Tens of times a day (hovers, list rows, menu clicks) | Barely there: quick color change, tiny press |
| Now and then (drawers, the assistant panel, menus, toasts) | Normal motion, under 300 ms |
| Rare (first clock-in of the day, a job closed, a draw funded) | This is where a little delight is allowed |

Every animation must have a reason: **feedback** (it heard you), **where it came from / went**, **what
changed**, or **avoiding a jump**. "It looks cool" isn't a reason on everyday screens. Money and data people
are reading never move for style (no counting-up numbers on totals).

## The rules we follow
1. **Press feedback:** buttons squeeze to 97% while pressed, 120 ms. No delay.
2. **Menus, popovers, tooltips:** 150–250 ms (we use 180). Grow from **95–96%, never from 0**, out of the
   button that opened them (transform-origin at the trigger). Dialogs centered on screen are the exception.
3. **Exits shorter than entrances** (about two thirds: 180 in / 120 out).
4. **Curves:** strong ease-out for things arriving or leaving; ease-in-out for things already on screen that
   move (reordering, layout); plain ease for color. **No bounce or elastic on everyday UI.**
5. **Stagger** groups that arrive together by 40 ms per item, capped (after 6 items the rest arrive together),
   only the first time a page shows, never on every refresh.
6. **Follow-through:** a panel lands first, its contents settle ~60 ms after.
7. **Squash & stretch** only on things that physically travel: the switch knob stretches while pressed,
   drag handles (later). Felt, not seen (under 20% on a small knob).
8. **Drawers and side panels:** 280 ms with the drawer curve, entering from the side they live on, leaving the
   same way.
9. **Hover motion only with a mouse** (`hover: hover` and `pointer: fine`): phones fire fake hovers on tap.
10. **Only transform and opacity move.** Never animate width, height, top or left (slow on old phones).
11. **Interruptible:** things people can trigger twice in a second (switches, toasts) use transitions, which
    reverse smoothly, not keyframes that restart.
12. **Reduce Motion** (phone/computer setting): nothing slides, grows or staggers; colors still change.

### Where the two sources disagree
- **Exits "ease-in" (reel) vs "never ease-in" (Kowalski):** we follow Kowalski. Ease-in starts slow, exactly
  when the person is watching; a short ease-out exit feels faster.
- **Anticipation and arcs (reel rules 6 and 8):** real principles, but they add time and distance. We keep
  them for the **rare** tier only: e.g. a finished punch item flying to "Done", a photo flying into its folder.
  Not on menus, drawers or buttons.
- **Stagger on lists (reel rule 1):** yes on first view of a page (Home cards), no on lists people filter or
  scroll all day.

## Applied so far (2026-12-06)
- Tokens added; buttons squeeze on press; switch with stretch-on-press knob; card menus and calendar pop-ups
  grow from their trigger; calendar day lift is mouse-only and lost its bounce; toasts rise from 96%;
  item drawer and assistant panel slide in on the drawer curve with contents following; Home cards stagger;
  search palette (⌘K) no longer animates; menu and field reordering: drag with a dashed outline and live reflow (SortableList); Reduce Motion honored.
- 2026-12-07: assistant moved to the top bar (✦ Ask, ⌘J). Computer: side panel slides in with `--dur-panel` /
  out with the new `--dur-panel-out` (200 ms) on the drawer curve; it pushes the page at ≥1600 px and overlays below
  the top bar on narrower screens. Phone: bottom sheet, drag down or tap outside to close. Reduce Motion: fade only.
- 2026-12-09: every dropdown is the project-picker style (`src/components/Select.tsx`; Hub page: `src/hub/selects.ts`).
  The list grows from its button with `--dur-pop` on `--ease-out` and leaves with `--dur-out`; phone (≤640 px) is a
  bottom sheet over a scrim. Dark box at 95 %. Search box when there are more than 8 choices. Reduce Motion: no movement.

## Next ideas (ranked for us)
1. **Hold to clock out** (phone): press and hold 1 s, a ring fills, a light haptic on Android; stops
   accidental clock-outs and feels premium. Rare-tier delight that also fixes a real problem.
2. **Page-to-detail morph** with the browser's View Transitions: a Home project card expands into the project
   page. No library needed in modern browsers; older ones just switch pages.
3. **Optimistic saves everywhere** (show the change instantly, roll back with a message if refused): the biggest
   "feels fast" win, bigger than any animation. Most Hub writes already do this.
4. **Toast stack** that collapses and expands on hover (Sonner-style), swipe down to dismiss on phones.
5. **Drag to reorder**: started 2026-12-06 after research (`docs/research/reorder-libraries.md`). While dragging, a
   dashed outline shows where it lands and the others slide out of the way (`--dur-move` / `--ease-in-out`); the
   lifted item follows the finger; keyboard: Enter, arrows, Enter or Escape. Hub boxes use SortableJS (done, with
   Customize layout → Hide/Show/Reset); website lists (My settings → Menu, the Fields panel) use dnd-kit
   (`@dnd-kit/react`) through `src/components/SortableList.tsx` (done; View Transitions dropped there). Punch-list boards done 2026-12-07: Hub board `src/hub/board.ts`
   (own small engine; replaces the browser's drag and drop), website board `src/components/ItemBoard.tsx` (dnd-kit
   pointer sensor + own keyboard). A card only changes column, so the outline goes to its sorted place in that
   column; phones press and hold (250 ms), a quick swipe still scrolls; keyboard: Space, arrows, Space or Escape.
6. **Skeletons that match the real layout**, with a softer shimmer.
7. **Success moments** for rare events (draw funded, job closed): a short check animation, nothing more.

## Tools (only what we need)
- CSS transitions and keyframes first (no download, runs smoothly even while the page loads).
- The browser's View Transitions for moves between states and pages (free, built in).
- Motion (motion.dev, MIT) only for drag and spring gestures, loaded on those screens only.
- Not planned: Tailwind/shadcn/Magic UI (we don't use Tailwind), GSAP (not needed), Lottie/Rive unless a
  designer delivers an animated asset.

## How changes get approved
Each change gets a short screen recording from the rehearsal copy (`scripts/rehearsal/ui.cjs`) for the owner.
Feel-check: watch it at normal speed and at 3× slower; try it on a real phone.
