# Runbook: sign-in by emailed code, and schedule notes from clients and subs

Owner decisions 2026-12-06: every client and sub has their own login. They sign in with a 6-digit code emailed to
them instead of a password. Staff keep passwords; anyone can also use a code if they forget theirs.
Clients and subs can add dates and notes for us on each project ("Dates & notes for us"). Only our staff see them.

Status 2026-12-06: steps 1–3 done (Resend domain verified, Supabase SMTP, templates, 6-digit codes, 10-minute expiry; test code delivered). Goes live for people with the next site deploy.

Nothing below is live until the owner does these steps. Until then, the "Email me a code" button shows an error
because Supabase has no email sender.

## 1. Run the database changes (Supabase → SQL Editor) — done by the owner 2026-12-06
Run in this order, each once:
1. `supabase/migrations/0012_saved_views.sql` (company views)
2. `supabase/migrations/0013_guest_notes.sql` (schedule notes from clients and subs)

## 2. Email sender (Resend)
1. Create a Resend account (resend.com) with the company's admin email.
2. **Domains → Add domain**: use a sending subdomain, e.g. `mail.ultrabuildersllc.com`. Add the DNS records Resend
   shows at your domain registrar and wait until Resend says **Verified**.
3. **API Keys → Create**, permission "Sending access", limited to that domain. Copy it once (don't paste it into chat
   or a file).
4. Resend → Settings: set the shortest email log retention offered.

## 3. Supabase Auth settings (Supabase dashboard)
1. **Authentication → Emails → SMTP Settings**: turn on custom SMTP.
   Host `smtp.resend.com`, port `465`, username `resend`, password = the Resend API key,
   sender email `no-reply@mail.ultrabuildersllc.com`, sender name `Ultra Builders`.
2. **Authentication → Emails → Templates**: in **Magic Link** *and* **Confirm signup**, set the subject to
   `Your sign-in code` and paste the whole of `supabase/templates/sign-in-code.html` as the body.
   (It shows only the code: no link, nothing about the project.)
3. **Authentication → Providers → Email**: Email OTP expiration `600` seconds (10 minutes); OTP length `6`.
4. **Authentication → Rate Limits**: leave the email limit at Supabase's default unless real people hit it.

## 4. Check it
1. In a private browser window open the site's sign-in page → **Email me a sign-in code** → your own email.
2. The email should arrive within a minute with subject "Your sign-in code" and only a 6-digit code.
3. Type it in: you're signed in. Typing the same code again later must fail.

## Switch off
Supabase → Authentication → Emails → SMTP: turn custom SMTP off. Password sign-in keeps working; the code button
shows an error until it's back.

## Tests
- Database: `bash scripts/test-db.sh` (includes `supabase/tests/guest_notes.sql`).
- Whole site, with a local test inbox instead of Resend: `scripts/rehearsal/guests.cjs` (part of the nightly run).
