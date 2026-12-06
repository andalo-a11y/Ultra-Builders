# Plan: custom menus, saved views (Airtable-style), client views, and motion

Status: owner OK on the order (2026-12-06, "i like the order"). **Steps 1–4 built** on the branch (not deployed). 0012 and 0013 were run in production by the owner on 2026-12-06.

Owner request (2026-12-06): people can hide what they want in the menu; every page can hide/show fields and be
arranged the way they like; a view can be sent to a client so they see only what you chose; employees can strip a
page down to the few things they need. Plus high-end button/hover/press animations that don't feel AI-made.

## The one rule that matters
**Hiding something for yourself is a display choice. Hiding something from a client is a security decision.**
- Personal views only change what *your* screen shows. The data still reaches your browser; that's fine because
  you're already allowed to see it.
- Client and sub views must be enforced **by the database**: the server sends only the chosen fields, so a hidden
  field can't be found by opening the browser's developer tools. A field hidden "by CSS" is not hidden.

## 1. Custom menu (small; no new data)
- "Customize menu" at the bottom of the side menu and in My settings: a list of pages with a switch and drag
  handle each. Hide, show, reorder. "Reset to default".
- Home and My settings can't be hidden (so nobody locks themselves out). Pages you have no access to never show.
- Stored per person in the existing `user_preferences.prefs` (own-only already). Follows you across devices.
- Owner/admin can set the **company default menu** (e.g. field crew sees Home, Time, Hub only); each person can
  still adjust their own.

## 2. Saved views on every list page (Airtable-style)
A **View** = which fields are shown, their order and width, filters, sort, grouping, and row density.
- A "View" button on each list: fields panel with switches (search box, drag to reorder, "hide all/show all"),
  filter, sort, group. Changes save automatically to the current view.
- View tabs above the list: "My view", plus any saved views ("Unpaid bills", "This week's punch"). Duplicate,
  rename, delete.
- **Personal views**: yours only (stored in `user_preferences`, no schema change).
- **Shared company views** (owner/admin/office create them, staff can pick them): needs a new table
  `saved_views` (company, page, name, settings, created by). **New DATA-MAP row needed: owner OK first.**
- Order of pages: website pages first (Projects, punch/items, Time review, Team). The **Project Hub** is the
  artifact page we carry over as-is, so its tabs need their tables rebuilt to support views; we do the busiest
  Hub tabs (Bills/Invoices, Schedule, Punch) next, one at a time.

## 3. Client / sub views (the "send it to a client" part)
- From any shared view: **"Share with…"** → pick a client, architect or sub who already has a guest login on that
  project (the guest accounts we already have). They see exactly that view: those rows, those fields, read-only.
- Enforced in the database: a `view_shares` table plus one function that returns only the allowed fields of the
  allowed rows to that guest. Money fields (amounts, costs, markup, bill status) are **off by default** and show a
  warning before you turn one on.
- Preview button: "See it as the client sees it" before sharing.
- Every share shows who it's shared with, can be turned off in one click, and opens are logged.
- **Later, optional:** a link for people without a login (expiring, revocable, can't be guessed). Not in the first
  version; logins are safer.
- Needs: DATA-MAP rows for `saved_views` and `view_shares`, attack tests (guest asks for a hidden field, another
  project, another company, a revoked share, a money field), and the rehearsal crowd test before anyone uses it.

## 4. Motion and micro-interactions
Goal: it should feel built by a careful product team, not generated. Most "AI-made" feel comes from the same few
things: everything fading/sliding the same way, slow easing, bouncy springs everywhere, and animating on every
load. High-end apps do the opposite: fast, quiet, and only where it explains something.

Principles we'll follow (from well-known interaction-design writing, e.g. Apple's Human Interface Guidelines on
motion, Emil Kowalski's and Rauno Freiberg's essays on interaction details; we'll check the details against Muse's
file):
- **Press feedback is instant.** Buttons shrink very slightly while pressed and return when released; no delay on
  press. Hover changes are subtle (shade or lift), and only on devices that actually hover (not phones).
- **Fast and short.** Small things (buttons, toggles, tooltips) are quick; bigger things (panels, drawers) a bit
  longer. Nothing that blocks you from working.
- **Ease out, not linear.** Things arrive quickly and settle. Springs only where something is physically dragged
  (reordering menu items, swiping a drawer).
- **Motion explains where things go:** the chat panel slides from the button side, a drawer from the edge it
  lives on, a deleted row collapses, a new item appears where it lands. No random fade-ins.
- **Don't animate what people do 100 times a day** (typing, tab switching in lists, scrolling): it gets tiring.
- **Nothing animates on first page load** except to show where something new came from.
- **Respect "Reduce motion"** in phone/computer settings: movement off, simple fades only.
- Smooth on old phones: only animate transform and opacity.

How we build it: one shared set of motion settings (speeds and curves) in the stylesheet, so every button and panel
moves the same way and Muse's file can tune them in one place. Plain CSS first; a small animation library only for
drag-to-reorder and layout changes if needed. Each change gets a before/after screen recording from the rehearsal
copy for you to approve.

## Suggested order
1. Custom menu + company default menu (days, no schema change). **Built.**
2. Motion pass on buttons, toggles, menu, panels, drawers (in parallel; final values once Muse's file arrives). **Built** (docs/design/MOTION.md).
3. Personal views on website pages. **Built** for project items and change orders, and the **Projects** list
   (cards: filter, sort, group, which details show; page key `projects`, no schema change). Next: Time review, Team.
4. Shared company views (needs DATA-MAP OK). **Built** (`0012_saved_views.sql`, DATA-MAP §8j, owner OK "whatever is best").
   All staff can use them; owner/admin/office share, save and delete them. Anyone can tweak a company view on their own
   screen; the tweak is not saved for others until a manager presses "Save for everyone" (others can "Copy to my views").
5. Client/sub views (needs DATA-MAP OK; full attack tests and crowd test). **Built** (`0014_view_shares.sql`, §8l).
6. Views inside the Project Hub tabs, one tab at a time.

## Owner decisions needed
1. OK the order above?
2. ~~Can field crew hide Time?~~ **Decided 2026-12-06: Time always shows for field crew** (locked in their menu).
3. ~~Client views: logins or links?~~ **Decided 2026-12-06: each client/sub gets their own login** (no open share links). They sign in with an **emailed code** instead of a password (owner "yes" 2026-12-06; email sender Resend).
4. ~~Who can share a view with a client?~~ **Decided 2026-12-06: owner, admin and office (Nicole)** share views and add pages for clients/subs.
5. **Decided 2026-12-06 (built: `0013_guest_notes.sql`, DATA-MAP §8k):** clients and subs can add their own notes/dates to a project schedule ("in town Dec 18–20", "on site Tuesday"). Kept separate from our schedule, visible to our staff only; staff mark each one seen / added to the schedule / dismissed.
