# Runbook: security to-dos from the 2026-12-06 audit (owner, about 20 minutes)

Do these in order. Each step is a dashboard setting; none of them changes data.

## 1. Turn off GraphQL (2 minutes) — done 2026-12-06 (owner found it already off)
The site never uses Supabase's GraphQL endpoint. Turning it off removes one more way in.
- Supabase → **Database → Extensions** → search `pg_graphql` → switch **off** → confirm.
- Check: open the live site, sign in, open a project. Everything works as before.
- Undo: switch it back on.

## 2. Run the security check on the live database (2 minutes)
- Supabase → **SQL Editor** → New query → paste **all** of `supabase/tests/security.sql` → **Run**.
- It only reads settings; it changes nothing.
- Good result: one row, `ALL SECURITY AUDIT CHECKS PASSED`.
- Any `SECURITY: …` error: send Claude the message (it names the table, view or function).

## 3. Bot check on sign-in (Cloudflare Turnstile, 15 minutes)
Stops bots creating accounts, guessing passwords and flooding people with sign-in codes. Most people never see
anything; now and then someone gets a one-click "I'm human" box. Cloudflare sees the visitor's IP address and
browser signals on the sign-in page only (DATA-MAP §7). No emails, names or passwords go to Cloudflare.

**Order matters.** If Supabase starts requiring the check before the site sends it, nobody can sign in.
So: (a) keys, (b) deploy the site with the public key, (c) only then switch it on in Supabase.

a. **Keys:** sign in at dash.cloudflare.com (a free account is enough) → **Turnstile** → **Add widget**:
   - Name: `Ultra Builders sign-in`
   - Hostname: `ultra-builders-app.netlify.app` (add the custom domain too when there is one)
   - Widget mode: **Managed** → Create.
   - You get a **Site key** (public, fine to paste in chat) and a **Secret key** (never paste it in chat or in code).
b. **Site:** give Claude the **Site key**. Claude deploys with
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY=<site key> bash scripts/deploy.sh` (and makes it the default in `scripts/deploy.sh`).
   The sign-in page then gets a pass from Cloudflare and sends it along. Nothing is enforced yet.
c. **Supabase:** **Authentication → Attack Protection** (older dashboards: Auth → Settings → Bot and Abuse
   Protection) → **Enable CAPTCHA protection** → provider **Cloudflare Turnstile** → paste the **Secret key** → Save.
d. **Check (private window):** sign in with a password; then "Email me a sign-in code" and use the code. Both work.
   Google sign-in is not affected (Google does its own checks).

Undo: Supabase → Attack Protection → switch CAPTCHA protection off. That works at once; the site can keep the key.

What the check covers: creating an account, password sign-in, and emailing a sign-in code. Entering the code, invite
links and Google sign-in don't need it.

## Tests
- `REHEARSAL_CAPTCHA=1 bash scripts/rehearsal/setup.sh …` builds the local rehearsal with Cloudflare's public test
  keys (every check passes); then `node scripts/rehearsal/captcha.cjs`: the API refuses sign-in and codes without a
  pass, the page gets one, a wrong password then the right one works (a fresh pass each try), and code sign-in works.
- The normal nightly run has the check off, so its 50 fake users sign in without it.
