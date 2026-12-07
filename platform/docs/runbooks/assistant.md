# Runbook: turning on the assistant (chat + suggestions)

Plan: `docs/adr/plan-assistant-phase1.md` · Data: `DATA-MAP.md` §8i · Code: `supabase/migrations/0011_assistant.sql`,
`supabase/functions/assistant/`, `src/components/Assistant.tsx`, `/inbox`, `/settings/assistant`.

**Status:** built and tested on the rehearsal copy only. Not live. **Off by default**: the ✦ button and Suggestions
appear only for the roles listed in `NEXT_PUBLIC_ASSISTANT_ROLES` at deploy time (step 4).

## What it can and can't do
- Reads the Project Hub **as the person asking** (same walls as the website: field staff without the money switch
  see no bills, draws or budgets). Reads PDF files in the Hub. Can search the public web.
- **Never changes anything itself.** Changes become suggestions in **Suggestions** (`/inbox`); only the owner or an
  admin can approve. Approved changes are written like any website edit, with history "Your Name (approved assistant
  suggestion)". If the record changed after the suggestion was made, it is marked *stale* instead of overwriting.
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
   `supabase/functions/assistant/index.ts`, `agent.ts`, `mask.ts` and `supabase/functions/_shared/ai.ts`
   (keep the `_shared` folder name). Leave **Verify JWT ON**.
   (Or, from a computer with the Supabase CLI, inside the `platform` folder:
   `supabase functions deploy assistant --project-ref owxqtppmlwajfxphromd`, which bundles `_shared` itself and
   keeps Verify JWT on. If the dashboard won't take the `_shared` folder — `index.ts` and `agent.ts` import
   `../_shared/ai.ts` — ask Claude for a one-folder copy.)
   Owner checklist with click-by-click steps: `docs/runbooks/assistant-turn-on-checklist.md`.
4. **Website.** Deploy with the assistant turned on for owner and admins:
   `NEXT_PUBLIC_ASSISTANT_ROLES=owner,admin bash scripts/deploy.sh`. A plain `bash scripts/deploy.sh` leaves it off.
5. **Settings.** `/settings/assistant`: set the cap and add standing instructions, e.g.
   "EAS Framing is on Ultra payroll: our crew, never a sub or a bill."
6. **Later, to open it to more people:** redeploy with `NEXT_PUBLIC_ASSISTANT_ROLES=owner,admin,office`
   (then `,field`). Do this only after the test month. (The site is built by `scripts/deploy.sh`, so a Netlify
   setting alone doesn't change it.)

## Check it works
- Ask "Which bills on 306 are billed and not funded?" → it answers with sources.
- Ask it to mark one bill paid → a suggestion appears; approve it in Suggestions → the Hub shows the change and
  its history line.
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
- `node --experimental-strip-types supabase/functions/assistant/agent.test.mjs` (loop, masking, guards).
- Rehearsal: `scripts/rehearsal/assistant.cjs` (runs nightly; uses the real function code with a scripted
  stand-in model, so no key and no cost).
- **Not yet done:** a run with the real model (needs the key). Before turning it on for anyone but you, run the
  prompt-injection and answer-quality checks in the plan §8 with the real model.
