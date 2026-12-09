# Plan: automatic Spanish ↔ English translation of typed text

Owner request (2026-12-09): "if one of our field workers types something in Spanish, is there a way to translate that onto my end if I choose English?" — owner said yes to a plan. **Status: approved by the owner 2026-12-09** (all four decisions: yes; automatic; areas as listed; clients/subs later), DATA-MAP §8aa approved. **Built 2026-12-09** (not deployed): migration `0033_translations.sql`, Edge Function `supabase/functions/translate`, `/api/translate`, `src/components/Translated.tsx`, Hub `src/hub/translate.ts`; switches in Settings → Assistant (company) and My settings (person); tests `supabase/tests/translations.sql`, `scripts/rehearsal/translation.cjs`.

## What people see
- Each person already picks English or Spanish for the app. With translation on, text **someone else typed** in the other
  language is shown in the reader's language, with a small grey line under it: *"Translated from Spanish · Show original"*.
  Tapping it swaps to the original and back.
- The original is never changed and is what gets saved, exported, printed and put in draws or reports.
  The translation is for reading only.
- Your own text is never translated for you.
- If a translation can't be made (offline, service down, budget reached), the original shows with no error.

## Where it applies (first version)
1. Messages (chats and project threads).
2. Punch list item titles and notes.
3. Time clock "what I did" notes (office timesheet views).
4. Schedule notes from clients & subs, RFIs (question and answer), photo captions.

Not translated: names, addresses, invoice/bill data, numbers, files and PDFs (only typed text).

## How it works
- **Which text gets sent.** The page first checks the text locally (a simple word check in the browser, nothing
  sent anywhere) to guess its language. Only text that looks like the *other* language goes to translation, so most
  English text for English readers never leaves the app.
- **Who translates.** A new Supabase Edge Function `translate`, run **as the signed-in person** (their session, the anon
  key: never the service-role key). It only accepts text from records the person can already read (it re-reads the
  record through RLS by id; it never takes free text from the browser), masks C3 numbers with the assistant's existing
  `mask.ts`, and asks the AI provider already used by the assistant (Anthropic API, a small fast model) for a plain
  translation. Construction words (drywall, trim, punch, RFI, …) are kept as the crew uses them.
- **Each text is translated once.** Results are kept in a new table `text_translations` (company, record path, field,
  a hash of the original text, target language, translated text, when). If the original is edited, the hash changes and
  it is translated again. Everyone in the company who may read the record reuses the same translation.
- **Cost.** Counts against the company's existing assistant monthly budget (`assistant_budget`). Short notes cost a
  fraction of a cent each.
- **Switches.** A company switch (owner/admin, default off until approved) and a per-person switch in My Settings
  ("Translate what others write", default on once the company switch is on).

## Security & privacy
- New table: RLS on; read = company members who can read the source record (same check the record uses); write = the
  `translate` function only (security-definer RPC, no direct table writes). Attack tests in
  `supabase/tests/translations.sql`: other company, guest without access to the record, forged path, direct insert.
- Retention: a translation is deleted when its record is deleted, and any cached translation older than **1 year** is
  deleted (it can be recreated). Not kept longer than the original.
- Third party: Anthropic API receives the text being translated (C3 masked) and the target language. No names,
  record ids or company name are sent. Provider terms (retention/training) are the same open item as the assistant
  (DATA-MAP "Needs input").

## Crew Spanish, unsure words, corrections (owner question 2026-12-09)
- The translator is told the writers are Mexican/Latin American construction crews: slang, Spanglish ("la troca",
  "rufear", "el drywall", "ahorita"), no accents and misspellings are normal and translated for meaning, not word by word.
- **Unsure words are flagged, never guessed silently.** If part of a note could mean two things, the translation marks it
  ("unsure: 'la tabla' may mean board or drywall sheet") so the reader can ask.
- **Corrections teach it.** Anyone who reads a translation can tap "Fix translation" and type the right meaning; office
  roles save it to a company word list (e.g. "tablaroca = drywall") that every later translation uses.
- **The assistant** already answers in the language it's asked in, and when a question isn't clear it asks back in that
  language before acting. Its instructions get the same crew-Spanish note.

## Later (not in this version)
- Clients and subs in the portal (their messages and notes), once the owner wants it.
- Voice notes → text → translation.

## Owner decisions needed
1. OK to send typed text (C3 masked) to the AI provider for translation, and to keep translations up to 1 year?
2. Automatic (recommended), or only when you tap "Translate"?
3. The areas above OK? Anything to add or drop?
4. Should clients/subs get it too (later), or staff only?
