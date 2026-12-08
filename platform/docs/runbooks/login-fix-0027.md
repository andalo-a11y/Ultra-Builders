# Sign-in fix (2026-12-08): reopened invitation links + Google for any account

Owner report: a field worker with a Gmail address opened his invitation link, signed in, and got
"invitation already accepted". The Google button didn't work for him either.

## What was wrong
1. **Invitation links were single-use, even for the person they were for.** The first time he accepted, it worked.
   Every later visit to the same link said "already used", and people keep using the link they were sent.
2. **The Google button only works for @ultrabuildersllc.com accounts.** The Google app is set to "Internal" (company
   accounts only), so Google turns Gmail accounts away.

## Fix, part 1: database update 0027 (1 minute)
Supabase → SQL Editor → New query → paste **all** of `platform/supabase/migrations/0027_invite_reopen.sql` → Run.
Expect "Success". After this, the person an invitation is for can open their link any number of times and is taken
in. Anyone else still gets "already used". Someone you removed is NOT let back in by an old link.
Also published with the website: the invitation errors now show in Spanish for Spanish users.

## Fix, part 2: Google for any account (5 minutes, Google Cloud)
1. Go to console.cloud.google.com, signed in as the Ultra Builders Google admin; pick the project that holds the
   "Ultra Builders" sign-in app.
2. **APIs & Services → OAuth consent screen** (may be called "Google Auth Platform → Audience").
3. User type **Internal → Make external**. Publishing status: **Publish app** ("In production").
   The app only asks for name + email, so Google doesn't need to review it.
4. Tell Claude "Google is external". Claude then turns on the website setting `NEXT_PUBLIC_GOOGLE_FOR_EVERYONE=1`
   and publishes. The sign-in page then says "Sign in with Google — works with any Google account, Gmail too".
Signing in with Google gives no access by itself: company accounts still join automatically only through the
verified ultrabuildersllc.com check; everyone else only through an invitation from you.

## Until then (works today)
He signs in at https://ultra-builders-app.netlify.app/login with **email + password** (or the emailed 6-digit code),
using the same Gmail address the invitation was sent to — not the Google button, and not the old invitation link.
