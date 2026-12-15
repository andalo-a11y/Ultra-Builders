# Runbook: turning on the assistant (chat + suggestions)

Plan: `docs/adr/plan-assistant-phase1.md` · Data: `DATA-MAP.md` §8i · Code: `supabase/migrations/0011_assistant.sql`,
`supabase/functions/assistant/`, `src/components/Assistant.tsx`, `src/components/AssistantCard.tsx`, `/assistant`
(0028; `/inbox` now opens it), `/settings/assistant`.

**Status:** built and tested on the rehearsal copy only. Not live. **Off by default**: the ✦ button and the Assistant page
appear only for the roles listed in `NEXT_PUBLIC_ASSISTANT_ROLES` at deploy time (step 4).

## What it can and can't do
- Reads the Project Hub **as the person asking** (same walls as the website: field staff without the money switch
  see no bills, draws or budgets). Reads PDF files in the Hub. Can search the public web.
- **Never changes anything itself.** A change comes back as a **card in the chat** (0028): **Approve**, **Edit**
  (change the suggested values, then approve) or **Reject**, right there; later **Undo** while nobody changed the
  record since. Only the person who asked sees and decides their own cards, with their own Hub rights (what they
  couldn't change by hand, they can't approve). Approved changes are written like any website edit, with history
  "Your Name (approved assistant suggestion)". If the record changed after the suggestion was made, it is marked
  *stale* instead of overwriting.
- Can draft new punch items, calendar events, schedule phases, RFIs and closeout items, and put a Hub file onto a
  record (as cards like any other change).
- **Assistant page** (menu → Assistant, `/assistant`): past chats on the left, the chat full size, and **What the
  assistant changed** (your own changes by day and project, with status, a link to the record and Undo).
- Bank/routing/account/card/SSN/tax-ID numbers are masked before anything is sent to the AI.
- Chats are private to each person and erased after 90 days without use (changeable in Settings).
- Monthly spending cap (default $50). At the cap it stops until next month or until you raise it.

## Turn it on (owner, about 15 minutes)
1. **Database.** Supabase → SQL Editor → paste all of `supabase/migrations/0011_assistant.sql` → Run.
   Expect "Success. No rows returned". Run it **once**. It is safe to run now even though 0012–0013 (and later)
   were run before it: none of them touch the assistant's tables or functions. If it says
   `relation "assistant_settings" already exists`, it was already run: stop, nothing to fix.
2. **AI key.** Create an API key in the Anthropic Console (console.anthropic.com → API Keys; set a monthly spend
   limit there too). Supabase → Edge Functions → Secrets → add `ANTHROPIC_API_KEY`. Never paste it anywhere else.
3. **Function.** Supabase → Edge Functions → Deploy a new function → name `assistant`; upload
   `supabase/functions/assistant/index.ts`, `agent.ts`, `lookups.ts`, `update.ts`, `mask.ts` and
   `supabase/functions/_shared/ai.ts`, `_shared/cache.ts` (keep the `_shared` folder name). Leave **Verify JWT ON**.
   (Or, from a computer with the Supabase CLI, inside the `platform` folder:
   `supabase functions deploy assistant --project-ref owxqtppmlwajfxphromd`, which bundles `_shared` itself and
   keeps Verify JWT on. If the dashboard won't take the `_shared` folder — `index.ts` and `agent.ts` import
   `../_shared/ai.ts` — use the one-file copy: `node scripts/assistant-onefile.mjs out.ts` folds agent.ts, lookups.ts,
   update.ts, mask.ts, `_shared/ai.ts` and `_shared/cache.ts` into a single `index.ts` to paste into the dashboard editor;
   re-run it after any change to those files. Before 2026-12-14 the one-file copy left out update.ts, so a pasted copy
   could not start; fixed.)
   Owner checklist with click-by-click steps: `docs/runbooks/assistant-turn-on-checklist.md`.
4. **Website.** Deploy with the assistant turned on for owner and admins:
   `NEXT_PUBLIC_ASSISTANT_ROLES=owner,admin bash scripts/deploy.sh`. A plain `bash scripts/deploy.sh` leaves it off.
5. **Settings.** `/settings/assistant`: set the cap and add standing instructions, e.g.
   "EAS Framing is on Ultra payroll: our crew, never a sub or a bill."
6. **Later, to open it to more people:** redeploy with `NEXT_PUBLIC_ASSISTANT_ROLES=owner,admin,office`
   (then `,field`). Do this only after the test month. (The site is built by `scripts/deploy.sh`, so a Netlify
   setting alone doesn't change it.)

## Speed update (built 2026-12-14, owner OK "I want to make it faster", items 1–5) — what the owner must do
Built and tested on the rehearsal copy only; **not deployed**. No database change, no new secret, no new stored data.
- **What changes:** "medium" thinking by default with a **Think harder** switch above the message box (one question at a
  time); the tool list and the conversation are cached between rounds (cheaper and faster from the second round); four
  fast lookups (unpaid bills, billed and not funded, money summary, this week's schedule) so the common questions take
  1–2 rounds; live steps in the chat ("Reading invoices on 306 N Willow…", folded when the answer is done). The model
  stays `claude-opus-5-5`. Round 2 (2026-12-15): reads in one round run at the same time, one-project lookups are one
  database call, and the function's setup reads happen at once (fewer waits before the first words). Field staff without the money switch get no money from the lookups (refused before anything
  is read, and the database leaves money out anyway).
- **1. Measure first (optional, costs a few dollars):** with the function still on the old version, run
  `scripts/assistant-timing.mjs` (instructions at the top of the file: the function's address, your login token from
  the website, the company id; `--label before`). It asks 10 fixed questions and writes a table.
- **2. Deploy the function:** exactly as in step 3 above (CLI `supabase functions deploy assistant --project-ref
  owxqtppmlwajfxphromd`, or upload the seven files, or paste the one-file copy from `node scripts/assistant-onefile.mjs
  out.ts`). Verify JWT stays ON. Nothing else in Supabase changes.
- **3. Deploy the website:** `NEXT_PUBLIC_ASSISTANT_ROLES=owner,admin bash scripts/deploy.sh` (as step 4) so the chat
  shows Think harder and the live steps. The order of 2 and 3 doesn't matter: an old page ignores the new step events,
  and the new page works with the old function (it just shows no steps).
- **4. Measure again** with `--label after` and compare the two tables (time to first words, total, rounds, cost).
- **Check:** ask "Which bills on 306 are billed and not funded?" — the steps show "Checking billed and not funded on
  306 …", the answer starts with the total, then the table. Supabase → Edge Functions → assistant → Logs show
  `rounds`, `effort`, `cached` and `cacheWrite` counts (no text).

## Check it works
- Ask "Which bills on 306 are billed and not funded?" → it answers with sources.
- Ask it to mark one bill paid → a card appears in the chat; press **Approve** → the card says "Approved and saved",
  the Hub shows the change and its history line, and it is listed under Assistant → What the assistant changed.
- Supabase → Edge Functions → assistant → Logs: lines show counts only (no questions or names).

## Switch it off
- Fast: Supabase → Edge Functions → Secrets → delete `ANTHROPIC_API_KEY` (the panel says it isn't set up).
- Or set the monthly cap to 0 in `/settings/assistant`.

## Changing AI provider
Only `supabase/functions/_shared/ai.ts` talks to the provider. Add a second provider there, run the rehearsal
assistant tests and the nightly set against it, then switch. Chats, suggestions, settings and history are in our
own database and don't change.

## Tests
- `bash scripts/test-db.sh` (includes `supabase/tests/assistant.sql`: access walls, approvals, retention).
- `node --experimental-strip-types supabase/functions/assistant/agent.test.mjs` (loop, masking, guards; 2026-12-14: medium
  effort by default and high with Think harder, cache marks on the last tool and the latest message only (never more
  than 4), each fast lookup's numbers and its money gating for a login without the money switch, step events).
- `node --experimental-strip-types supabase/functions/assistant/update.test.mjs` (Daily Logs "Draft it for me": `mode:"client_update"`, plain JSON `{title, body}`, no tools, no chat saved, counted in the monthly budget; masking, injection guard, no_logs / not_allowed / off). Needs migration 0042 and a redeploy of the `assistant` function.
- `scripts/assistant-timing.mjs`: the 10-question timing run (costs money against the real function; the assistant
  rehearsal suite runs 3 of the questions against the fake model to keep it working).
- Rehearsal: `scripts/rehearsal/assistant-page.cjs` (page, cards, edit/undo, per-person walls by API) and
  `scripts/rehearsal/assistant.cjs` (runs nightly; uses the real function code with a scripted
  stand-in model, so no key and no cost).
- **Not yet done:** a run with the real model (needs the key). Before turning it on for anyone but you, run the
  prompt-injection and answer-quality checks in the plan §8 with the real model.
