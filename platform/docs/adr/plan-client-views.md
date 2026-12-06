# Plan: sharing a chosen view with clients and subs (views plan step 5)

Status: **approved 2026-12-06** ("yes to all four, include description for clients"). Database done (0014); website in progress.
Owner decisions already made (2026-12-06): every client/sub has their own login (emailed code); owner, admin and
office (Nicole) can share; nothing is shared by open link.

Owner request: "send it to a client that way, so whatever you want them to see, they see, instead of them seeing
everything. Or even employees."

## What happens today (fact, from the code)
- Each item has a **"Shared with"** switch: Internal / Client / Subs / Everyone. The database enforces it
  (`private.can_see`, 0001). Subs see only items assigned to their own company.
- **But a guest who can see an item gets the whole row** from the database: description, priority, checklist,
  who on our crew is assigned (`assignee_ids`), "ball in court", who created it, the source link. The website only
  shows some of it; anyone with their login and the browser's developer tools can read the rest.
- "👁 View as client" shows staff what a client sees, but it's a preview, not a setting.

## What we'd build
**A "client view" is a saved view that staff publish to the guests of one project.** It says which fields they
see, plus optional filters, sort and grouping (same toolbar as today). The database enforces it:

1. **Rows:** the per-item "Shared with" switch stays the hard gate. A view can only **narrow** (e.g. "only
   Kitchen", "hide Done") — it can never show an item that is still Internal. One rule to remember.
2. **Fields:** guests stop reading the items table directly. They read through one database function that returns
   **only the fields the view allows** (and always the title). Fields never in a guest view: assigned crew
   members, ball in court, created by, source link, position.
3. **Who sees it:** each view is published to **all clients** (and architect/designer) on the project, or **all
   subs** on the project (each sub still only sees items assigned to their company), or **chosen people** on the
   project.
4. **Default when nothing is published** (so nothing breaks the day this ships): clients and subs see only
   title, status, location, due date, plus photos/files and messages already marked for them. Today's extra
   fields stop reaching them.
5. **Who publishes:** owner, admin, office. In the view toolbar: "Share with client/subs…", choose who, preview
   exactly what they'll see ("View as" that person), publish. Unpublish any time; changes apply instantly.
6. **Comments and files** keep their own sharing switches (unchanged).
7. Change orders: same mechanism, separate views (a client view of change orders can show status and dates; there
   are no money fields on website items today, so none can leak).

Later (separate steps, not in this one): employee views ("or even employees") using the same table with audience
"field crew"; Project Hub tabs (schedule, photos, selections) for clients — the Hub is staff-only today.

## Data (proposed DATA-MAP rows, §8l) — needs owner OK before any code
| Data | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|
| Published view: project, page (items / change orders), name, settings (fields, filters, sort, group), audience (clients / subs / chosen people on the project), who published, when | `view_shares` (new) | C1 (a filter value can name a place or person) | Staff of the company; guests only the views published to them, and only through the function (they never read the settings of other audiences) | Owner/admin/office (`view_share_save` / `view_share_delete`); max 20 per project page | Until unpublished; with the project/company |
| No new personal data. Guests receive **less** than today (field filtering) | `items` via `guest_items()` | — | — | — | — |

## Security work in the same change
- Items policy: guests no longer select from `items` directly; staff unchanged. Guest pages, comments and files
  switch to the function. Attack tests: guest reads a hidden field directly, reads another audience's view, reads
  an Internal item through a view that would match it, a sub reads another sub's items, another company, signed
  out, oversized/odd settings.
- Rehearsal: client and sub browser checks (sees only the published fields; can't fetch hidden ones from the
  browser), plus the 50-user crowd test with guests.

## Owner decisions needed
1. OK the approach: per-item switch stays the gate, a view only narrows rows and picks fields?
2. OK the default for clients/subs when nothing is published: **title, status, location, due date** (+ photos,
   files, messages already marked for them)? Today they can also get description, priority, checklist and crew
   names. Should **description** be in the default? (Recommended: yes for clients — it's usually the useful part —
   but you'd want to check old items don't have internal notes in their descriptions.)
3. Should clients ever see **which of our crew** is assigned? (Recommended: no; show "Ultra Builders" instead.)
4. OK the DATA-MAP row above.

## Estimate
Database + tests first, then the website and rehearsal: about the size of company views plus schedule notes
together. Deploy only after the full test run, as usual.
