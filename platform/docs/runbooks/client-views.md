# Runbook: views shared with clients and subs (0014)

Owner decisions 2026-12-06 ("yes to all four, include description for clients"):
1. The per-item **"Who can see it"** switch stays the gate. A published view only narrows the list and picks details.
2. Default when nothing is published: **title, status, location, due date**, plus **notes (description) for clients
   and architects**. Subs get no notes unless a view shares them.
3. Clients and subs never see which of our crew is assigned. They see the company name ("Handled by …").
4. DATA-MAP §8l approved.

## Going live (do both together, database first)
The new site reads items for clients/subs through a new database function, and the database change stops guests
reading the items table directly. Each half alone leaves clients and subs with an empty item list, so:

1. Supabase → SQL Editor: run `supabase/migrations/0014_view_shares.sql` once.
2. Straight after, deploy the site (`bash scripts/deploy.sh`).
3. Check: open a project as a client (or use **👁 Client & sub views → Preview**). Staff pages are unchanged.

Undo (only if something is badly wrong): redeploy the previous site version, then in the SQL Editor run
```sql
drop policy "project staff see items" on public.items;
create policy "see items you are allowed to see" on public.items for select to authenticated
  using (private.can_see(company_id, project_id, visibility, assigned_org));
```
(That brings back the old behavior, where guests receive whole item rows.)

## Using it (owner, admin, office)
Project → **👁 Client & sub views**:
- **＋ Share a view**: name it, choose who sees it (client & architect / all subs / chosen people), tick the details
  they see, optionally add conditions ("Location is Kitchen", "Status is not done"), sort and grouping. **Publish**.
- **Preview**: pick a view and a person to see exactly what they get (it uses the same database function they do).
- **Change** applies at once. **Unpublish** sends them back to the default.
- Before sharing **notes**, check older items' notes don't contain internal remarks.

## Tests
- Database: `bash scripts/test-db.sh` (`supabase/tests/view_shares.sql`, and `walls.sql` updated).
- Whole site: `scripts/rehearsal/shares.cjs` (part of the nightly run).
