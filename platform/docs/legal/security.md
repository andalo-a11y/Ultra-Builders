# Security at SpecAbove

> **DRAFT — not legal advice — have a Colorado attorney review before publishing.**
> Every claim here must match `platform/DATA-MAP.md` and the tests in `supabase/tests/`. Do not add claims
> (certifications, pen tests, encryption details, uptime) until they are true and documented.

**Last updated:** [DATE]

SpecAbove holds construction companies' project, photo, money and time records, and each company's data must stay
invisible to every other company. Here is how we protect it.

## How we protect your data

- **Each company is walled off in the database.** Every table has row-level security turned on when it is created,
  and every rule ships with automated attack tests that try to break it: signed-out access, another company's user,
  a lower role doing a higher role's job, forged creators, oversized or unknown fields. A change is not done until
  those tests fail first and then pass.
- **People see only what they should.** Roles (owner, admin, office, field) and guests (clients, architects, subs) see
  only what their company shares with them. Money records are limited to managers and people given the money
  permission. Clients never see which crew member is assigned.
- **Private files.** Photos and documents sit in private storage and open only through links that expire. Uploads are
  limited by file type and size. Photos are re-saved on your device before upload, which removes GPS location and
  camera data.
- **Sign-in.** Passwords are at least 10 characters and stored only as one-way hashes. Clients and subs sign in with a
  one-time code that expires after 10 minutes. Invitation links are stored only in hashed form. Bot protection on
  sign-in *(when turned on)*.
- **Secure connections.** HTTPS everywhere with HSTS, and a strict Content-Security-Policy in the browser.
- **AI with guardrails.** The assistant can see only what the person asking can see, cannot change records on its
  own (an owner or admin approves its suggestions), and bank, card, SSN and tax ID numbers are masked before any text
  goes to the AI provider. Our AI provider does not train on customer content.
- **Minimal location.** Location is recorded only at clock-in, clock-out and switch-job taps, never in between, and
  erased after 1 year.
- **Change history.** Changes are recorded automatically by the database and can't be edited or deleted through the
  app.
- **Logs without content.** Our logs record counts (for example, reminders sent, AI tokens used), not names,
  questions or answers.
- **Trusted providers.** Our database and storage run on Supabase in the US West region. See the
  [subprocessor list](subprocessors.md).

## Report a vulnerability

If you think you have found a security problem, email **[SECURITY EMAIL]** with steps to reproduce. Please:
- give us reasonable time to fix it before telling anyone else;
- don't access, change or delete data that isn't yours (use your own test account);
- don't run denial-of-service, spam or social-engineering tests, or automated scanners that put load on the service.

If you follow these rules in good faith, we will not pursue legal action against you for your research, we will
acknowledge your report within [3 business days], and we will keep you updated. [Attorney: confirm safe-harbour
wording.] We do not currently offer paid bounties.

Also publish this contact at `https://[DOMAIN]/.well-known/security.txt` ([RFC 9116](https://www.rfc-editor.org/rfc/rfc9116)).

## If something goes wrong

If a security incident affects your company's data, we will notify your company's owner promptly (our DPA commits to
within [72] hours of confirming it) and help you meet your own notice duties.

DRAFT — review before sending
