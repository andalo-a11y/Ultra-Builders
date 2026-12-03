# Ultra Builders platform

The real, multi-company version of the Ultra Builders projects app. It has logins, company accounts, roles, client and sub sharing, and a privacy wall between companies.

- **Website:** Next.js 15 (App Router, React 19, TypeScript). It is in `src/`.
- **Database, logins and file storage:** Supabase (Postgres). It is in `supabase/`.
- **Hosting:** Netlify. `netlify.toml` is already set up.

## How privacy works (the short version)

- **The database enforces every rule** through row-level security policies. The website only decides what to show. Even a bug in the website, or someone calling the API directly, can't read another company's data.
- **Every record carries its company.**
  - The company is copied from the parent record automatically, so it can't be faked.
  - Every table has policies, and a test fails if one is ever added without them.
- **Company roles:**
  - **Owner and Admin** have full access and manage people and exports.
  - **Office / PM** sees all projects and money, and can share items outward.
  - **Field** sees assigned projects only, and never sees money.
- **Guests are invited per project.** There are three kinds:
  - **Client and Architect** see only items and files marked *Client* or *Client + Sub*, plus messages marked visible.
  - **Sub** sees only items marked *Sub* or *Client + Sub* that are **assigned to their company**.
- **Money lives in its own table** (`item_costs`), which only Owner, Admin and Office can read.
- **The change history (`activity_log`) is written by the database itself.** Nobody can edit or delete it, admins included.
- **Logins use email + password** (at least 10 characters). Anyone can create an account, but **a new account sees nothing**. People only see a company or project after accepting an invite link from you. Invite links work once, only for the email they were made for, and expire in 14 days. Send them only to that person.
- **The website uses only the public "anon" key plus the signed-in person's session.** The service key is never used.

## Test the walls locally (no Docker needed)

```bash
bash scripts/test-db.sh      # needs PostgreSQL 14+ installed locally
```

This command:
1. starts a throwaway database;
2. applies `supabase/migrations/*.sql`;
3. runs `supabase/tests/walls.sql`.

The tests sign in as each kind of person (owner, office, field, client, two different subs, a new hire, and a rival company's owner) and check that each one sees exactly what they should. A passing run ends with `ALL WALL TESTS PASSED`.

`supabase/tests/hardening.sql` then runs the attack tests from the security playbook: spoofed authors, fields the API must not write, oversized or malformed input, other companies' files and folders, and unsafe file types. It also checks that normal use still works. A passing run ends with `ALL HARDENING TESTS PASSED`. If any fail, it lists every hole it found, not just the first.

## Go live (about 30 minutes, one time)

1. **Create a Supabase project** at supabase.com (the free tier is fine to start). Choose the US region closest to you.
2. **Run the database setup.** In Supabase, open **SQL Editor → New query**, paste the whole of `supabase/migrations/0001_foundation.sql`, then click **Run**.
3. **Set up sign-in.** Open **Authentication → Sign In / Providers → Email** (the labels may differ slightly):
   - **Email provider:** On.
   - **Confirm email:** **Off.** This means no email service is needed. Accounts can't see anything until they accept your invite, so this is safe.
   - **Minimum password length:** `10`.
   - Save.
4. **Set the site address.** Open **Authentication → URL Configuration** and set **Site URL** to your website address once you have it, for example `https://ultra-builders-app.netlify.app`.
5. **Forgotten passwords:** with no email service, people can't reset their own password. The owner sets a temporary one: in Supabase open **SQL Editor → New query**, run the line below with the person's email and a temporary password, then text them the temporary password. They change it under **Me → Change password**.
   ```sql
   update auth.users set encrypted_password = extensions.crypt('TEMPORARY-PASSWORD-HERE', extensions.gen_salt('bf'))
   where email = 'person@example.com';
   ```
   *(Later option: connect an email sender such as Resend to turn on "forgot password" emails.)*
5b. **Optional: "Continue with Google".** Set up Google in **Supabase → Authentication → Sign In / Providers**, then add the site setting `NEXT_PUBLIC_AUTH_PROVIDERS` = `google`. The button stays hidden until you do.
   - **Google (free, about 15 minutes):**
     1. In Google Cloud Console, create a project.
     2. Set up the **OAuth consent screen** as External. The app name is "Ultra Builders", with the email and profile scopes only. Then **publish** it.
     3. Create an **OAuth client ID** of type *Web application*. Under **Authorized redirect URIs**, add the **Callback URL** shown on Supabase's Google provider page (`https://<project>.supabase.co/auth/v1/callback`).
     4. Paste the Client ID and Client Secret into Supabase's Google provider and save.
     5. Google Auth Platform → **Audience** → **Make internal**. Only @ultrabuildersllc.com Workspace accounts can then use the button (no publishing or Google review needed). Subs and clients use email + password. Set `NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN` if the domain ever changes.
   - **Check before inviting people:**
     1. Create a password account with a test email.
     2. Sign in with Google using that same email.
     3. Confirm the old password **no longer** opens the account, or that Supabase keeps them as two separate accounts. This makes sure someone can't pre-register a coworker's email with a password and keep access after the coworker signs in with Google.

6. **Create the site on Netlify.** Click **Add new site → Import from Git**, pick this repository, and confirm the base directory is `platform`.
7. **Add the site settings.** Open **Site configuration → Environment variables** and add these three:

   | Variable | Where to find it |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → `anon` `public` key |
   | `NEXT_PUBLIC_SITE_URL` | Your website address, for example `https://app.ultrabuildersllc.com` |

8. **Deploy.** Then open the site, sign in with your email, and create your company. You are now its Owner.
9. **Invite your team.** Open **Team → Invite an employee**. This makes a one-time link that only works for that email address. Send it yourself by text or email.

## Project Hub (the Projects artifact inside the site)
1. Supabase → SQL Editor: run `supabase/migrations/0003_project_hub.sql`.
2. On the site, **Team → Project Hub nightly copy → Make the key**, then save it in the cloud environment as a network secret for the Supabase host, header `x-hub-sync-token` (Claude opens the secure form).
3. Copy the data: export the artifact's database and files (ArtifactData / Artifact read with `out_dir`), then
   `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… node scripts/hub-sync.mjs <export dir> <files dir>`.
4. When the artifact's page changes: `node scripts/hub-page.mjs <saved index.html> <version>` and redeploy.

## Run it on your computer

```bash
cd platform
cp .env.example .env.local     # fill in the three values above
npm install
npm run dev                    # http://localhost:3000
```

## What's built (phase 1: foundation)

- **Sign-in:** email + password, plus an optional "Continue with Google" button. Everyone joins by invite link. People change their own password under **Me**.
- **Company setup:** create a company and switch between companies.
- **Team management:**
  - invite employees with a role, change roles, remove people;
  - a plain-English table of what each role can do.
- **Projects:**
  - create projects; field staff see only projects they're assigned to;
  - invite clients, architects and subs per project.
- **One item model** for punch items, tasks, RFIs and change orders:
  - **Three views:** Board (drag between columns), By location (the walk-through view, with a tap to change status) and List.
  - **Quick add:** typing `Kitchen: replace outlet cover` files the item under Kitchen.
  - **Item details:** status, assignees, location, due date, priority and who can see it. Less-used fields sit behind **More details**.
  - **Item extras:**
    - notes and a checklist;
    - photos and files, each with its own sharing setting;
    - cost and cost code (managers only);
    - a conversation, with staff-only or shared messages;
    - change history.
  - **Undo instead of "Are you sure?"** when a status changes.
- **View as client:** shows exactly what the client sees, and counts what is hidden.
- **My Work home page:** shows only what needs you (overdue, assigned to you, waiting on your answer, recently changed).
- **Personal settings:**
  - light, dark or match-device appearance;
  - compact or comfortable spacing;
  - which view projects open in;
  - which sections show on My Work.
- **Data export:** owners and admins download all company data as JSON in one click.

## Next phases (see `reports/Construction software competitive analysis.md`)

2. **Field capture loop:** daily logs, quick photo capture and offline use.
3. **Money chain:** estimate → change order → invoice, with QuickBooks sync. Draws stay with Nicole's process.
4. **Client portal polish:** email updates, and approving change orders with a signature.
5. **Sub links:** subs update their items from a link without making an account.
6. **Plans and time clock.**
7. **Product layer:** billing, self-serve sign-up, a marketing site and an onboarding checklist.
