# Plan: the whole app in English and Spanish (owner request 2026-12-07, task #39)

Status: **APPROVED by owner 2026-12-07** (incl. the guest language row). Step 1 built 2026-12-07 (rehearsal `scripts/rehearsal/spanish.cjs`); Step 2 built 2026-12-08 (office & money screens: Hub Overview + money tabs, Needs Your Call, Team, My settings, time review / client hours / job pins, client & sub views; rehearsal `scripts/rehearsal/spanish-office.cjs`; what stays English is listed in the glossary). Words for crew review in `docs/i18n/GLOSSARY.md`.

## Today
- Each person already has a saved language (`profiles.lang`, `en`/`es`; DATA-MAP §8f, approved). It is set from the
  Time clock screen.
- In Spanish today: the Time clock (incl. the location notice) and the assistant's buttons/messages.
- Everything else (menus, Home, Projects, Project Hub tabs, share screens, client/sub views, sign-in, emails, push
  reminders) is English only.

## What changes
1. **One language switch for the person**: in the account menu (EN / ES), saved to the existing `profiles.lang`.
   No new personal data, no schema change for staff.
2. **Every screen's fixed words get translated**: menus, buttons, tab names, column headings, statuses, error and
   success messages, empty states, dates and money formats (`7 dic 2026`, `$1,234.50` stays US dollars).
   - Website pages (`src/`): a shared word list (`src/lib/i18n/en.ts`, `es.ts`); a check fails the build if a word is
     missing in either language.
   - Project Hub page (`src/hub/page.ts`, generated): same word list, applied through the existing PAGE_FIXES step.
3. **What people type is not translated**: notes, punch item titles, RFI questions, invoice vendors stay exactly
   as written. (Optional later: a "Translate" button on a note, using the assistant; off unless approved.)
4. **The assistant answers in the person's language** (already wired; extend to all replies).
5. **Clients and subs**: their shared views, sign-in code emails and RFI forms in English or Spanish.
   - Staff pick the guest's language in the share builder (default English). This is **one new field** on the
     share/guest row (language only, C1) → DATA-MAP row below for OK.
6. **Emails and phone reminders** go out in the person's language.
7. **Legal pages** (terms, privacy, location notice): Spanish versions are drafted, but marked "English version
   controls" until a lawyer reviews them.

## Wording
Construction Spanish, as crews say it in Colorado: e.g. *orden de cambio* (change order), *lista de pendientes*
(punch list), *solicitud de información (RFI)*, *cronograma* (schedule), *factura* (invoice), *estimación de pago*
(draw). A word list goes to a Spanish-speaking crew member for a quick check before go-live (**Needs input: who?**).

## Order (field first: the crew uses it most)
1. Field screens: Home / My work, Time clock (done), punch list, schedule, photos, RFIs, sign-in.
2. Office and money screens: invoices, change orders, draws, estimates, budget, closeout, settings, share builder.
3. Client/sub views, emails, push reminders, legal pages.

## Testing
- Nightly rehearsal opens every screen in Spanish as each fake person and fails on any English left over, any
  missing word, or text that overflows a button (Spanish runs ~25% longer), on phone and desktop sizes.
- Screenshots of each screen in Spanish sent to the owner before each step goes live.

## Proposed DATA-MAP row (needs OK)
| What | Field | Class | Who sees | Who changes | Kept |
|---|---|---|---|---|---|
| Guest's language for a shared view (en / es) | share/guest row `lang` | C1 | Staff who manage the share; the guest's own view | Owner/office in the share builder | While the share exists |
