# Sign-in page speed plan (2026-12-16, awaiting owner OK)

## Where the time goes today
Measured on the current build (sizes after compression, which is what a phone downloads):

| Part of the sign-in page download | Size |
|---|---|
| React and Next.js (every page needs this) | 85 KB |
| **Supabase sign-in toolkit (supabase-js)** | **52 KB** |
| Bot check (Cloudflare Turnstile, built but switched off) | 4 KB |
| Sign-in form, words, other | 7 KB |
| **Total** | **148 KB** (616 KB before compression) |

The Supabase toolkit is a third of the page, and it is the full library: database, file storage, live updates,
sign-in. The sign-in page only uses four sign-in calls (email code, check code, password, Google button). After
sign-in, people land on the Project Hub, which doesn't use this toolkit at all. So everyone pays for it on the first
visit and on every visit after a new release.

## The change
Replace the toolkit on the sign-in page with a small file (about 2–3 KB) that makes the same four calls directly.

1. **Email code, check code, password, new account.** The browser still talks straight to Supabase's sign-in
   service. The calls are the same, just without the library. Keeping the browser as the caller matters: Supabase
   limits sign-in attempts per internet address. If our server made the calls for everyone, all of us would share
   one address, and one busy morning could lock the crew out.
2. **Handing the session to the site.** After a successful sign-in, the browser posts the session to a new
   website address (`/auth/session`). The server checks it with Supabase before saving it as the usual sign-in
   cookie. Anything forged or expired is refused. The same rules as today apply: it accepts posts only from our
   own site, and nothing new is stored.
3. **Google button.** It goes through our server (`/auth/google`), which starts the Google sign-in and sends
   people on to Google. The return trip uses the existing `/auth/callback`, unchanged.
4. **The bot check** loads only when it's switched on (it's off today). This saves 4 KB.

What stays the same: the look of the page, the words (English and Spanish), invitations, "sign in with a code
instead", the bot check option, where people land after sign-in, and signing out. No database change, no new
personal data, so no DATA-MAP change.

## Expected result
- Sign-in page download: **148 KB down to about 92 KB (−38%)**; 616 KB down to about 375 KB before compression.
- On a phone with weak signal at a job site, that's roughly a second less before the page can be used. That's an
  estimate; I'll measure the real number on the live site after release.
- The phone also has less code to start up, so tapping into the email box responds sooner.

## Risks and how they're covered
- **Sign-in is the front door. If it breaks, nobody gets in.** Before release, every way in gets tested on the test
  copy:
  - email code, wrong code and expired code;
  - password and wrong password;
  - new account by invitation;
  - Google start;
  - an invited client or sub;
  - Spanish;
  - bot check on and off;
  - sign out and back in.
  The existing sign-in suites (landing, guests, shares, language-first, devices and attacks) all have to pass.
- **A new address that accepts sessions.** It gets attack tests: forged, expired or altered sessions, posts from
  another website, someone else's session, and repeated posts. All must be refused.
- **Rollback:** if anything goes wrong after release, the previous version can be put back in a minute (Netlify
  keeps every release).

## Effort
About half a day to build and test, then one release.
