# Owner checklist: turning on the assistant

About 20 minutes. Do the steps in order. Full background: `docs/runbooks/assistant.md`.

Never paste the AI key into a chat, an email, a file or this checklist. It goes in exactly one place (step 2c).

---

## Step 1 — Add the assistant to the database (once)

1. Open this file and copy **all** of it (it's about 325 lines, so it isn't pasted here):
   `platform/supabase/migrations/0011_assistant.sql`
   (On GitHub: open the file → click **Copy raw file**, the two-squares icon at the top right of the file.)
2. Go to **supabase.com** → sign in → open the **Ultra Builders** project.
3. Left menu → **SQL Editor** → **New query**.
4. Paste → click **Run** (bottom right).
5. You should see **"Success. No rows returned"**.
   - If it says `relation "assistant_settings" already exists`: it was already done. Go on to step 2.
   - Any other red error: stop and send Claude the error text (it holds no private data).

It's fine that newer database changes (0012, 0013 and later) were run before this one.

**Check it:** in a new query, paste and run:

```sql
select
  (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name like 'assistant\_%') as tables,   -- expect 5
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'assistant\_%') as functions;     -- expect 12
```

You should see **tables 5** and **functions 12**.

---

## Step 2 — Create the AI key and set a spending limit (Anthropic)

**a. Create the key**
1. Go to **console.anthropic.com** (it may send you on to platform.claude.com, which is the same place) and sign in
   with the company account.
2. Left menu → **API Keys** → **Create Key**.
3. Name it `Ultra Builders app - assistant` → **Create**.
4. The key is shown **once**. Click **Copy**. Keep this tab open until 2c is done.

**b. Set a monthly spend limit (backup safety net)**
1. In the Console, go to **Settings → Limits**.
2. Under the monthly spend limit, click **Change limit** and enter an amount a little above the app's own cap,
   e.g. **$75** (the app's own cap starts at $50; step 4).
3. Save. If the Console stops accepting requests at this limit, the assistant just shows an error until next month.

**c. Save the key in Supabase**
1. supabase.com → the Ultra Builders project → left menu **Edge Functions** → **Secrets**
   (sometimes under **Edge Functions → Manage secrets**).
2. **Add new secret**:
   - Name: `ANTHROPIC_API_KEY` (exactly like this, all capitals)
   - Value: paste the key
3. **Save**. Close the Anthropic tab. Don't save the key anywhere else.

---

## Step 3 — Put the assistant's program on Supabase (the "Edge Function")

The function is called **`assistant`** (exactly). Pick **one** of the two ways.

### Way A — From the Supabase website (no developer tools)
1. supabase.com → the project → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name: `assistant`.
3. Add these files with the same contents as in the repo:
   - `index.ts` ← `platform/supabase/functions/assistant/index.ts`
   - `agent.ts` ← `platform/supabase/functions/assistant/agent.ts`
   - `mask.ts` ← `platform/supabase/functions/assistant/mask.ts`
   - `../_shared/ai.ts` ← `platform/supabase/functions/_shared/ai.ts`
4. Make sure **Verify JWT** (sometimes "Enforce JWT verification") is **ON**.
5. Click **Deploy function**.

If the editor won't accept the `_shared` file (the program needs it, because `index.ts` and `agent.ts` load
`../_shared/ai.ts`), **don't edit the code yourself**: ask Claude for a "one-folder copy of the assistant function"
and upload that instead, or use Way B.

### Way B — From a computer with the Supabase command-line tool
In a terminal, inside the `platform` folder of the repo:

```bash
supabase login
supabase functions deploy assistant --project-ref owxqtppmlwajfxphromd
```

This includes the `_shared` file automatically and keeps Verify JWT on.

**Check it:** Edge Functions → you should see **assistant** in the list with a recent "Deployed" time.

---

## Step 4 — Turn it on in the website (ask Claude)

Tell Claude:

> Please deploy the website with the assistant on for owner and admin:
> `NEXT_PUBLIC_ASSISTANT_ROLES=owner,admin bash scripts/deploy.sh`

(A plain `bash scripts/deploy.sh` leaves the assistant hidden. Changing a Netlify setting alone does nothing.)

Then, in the website, go to **Settings → Assistant** (`/settings/assistant`):
1. **Monthly cap**: starts at **$50**. Change it if you like. At the cap the assistant stops until next month or until
   you raise it. (A single answer that starts just under the cap can go slightly over it.)
2. **Standing instructions**: add, for example:
   `EAS Framing is on Ultra payroll: our crew, never a sub or a bill.`
3. **Save**.

---

## Step 5 — Check it worked

1. Sign in as yourself. You should see the **✦** button and **Assistant** in the menu.
   (Office and field staff should **not** see them yet.)
2. Click **✦** and ask: *"Which bills on 306 are billed and not funded?"* → it should answer and list its sources.
3. Ask it to mark one of those bills paid → it should say it made a **suggestion**, not a change.
   A card appears in the chat → **Approve** → the card says "Approved and saved"; the Hub shows the change, with
   history "Your Name (approved assistant suggestion)". **Undo** on the card puts it back.
4. **Settings → Assistant** shows a small amount spent this month.
5. Supabase → **Edge Functions → assistant → Logs**: lines show only numbers (no questions or names).

**If something's wrong**
- "The assistant isn't set up yet (the AI key is missing…)": step 2c — check the secret name is exactly `ANTHROPIC_API_KEY`.
- "Please sign in again" or nothing happens: step 3 — check the function is named `assistant` and Verify JWT is on.
- "This month's assistant budget … is used up": raise the cap in Settings → Assistant.
- "Something went wrong": open the function's Logs and send Claude the line that says `"ok": false` (it holds no
  private data). Check the Anthropic Console's spend limit and that the key is still active.

---

## Switching it off

- **Fastest:** Supabase → Edge Functions → Secrets → delete `ANTHROPIC_API_KEY`.
- **Or:** Settings → Assistant → set the monthly cap to **0**.
- **Or:** delete the key in the Anthropic Console (API Keys).

## Before opening it to office or field staff

- Confirm in Anthropic's commercial terms how long they keep what's sent and that it isn't used for training
  (DATA-MAP "Needs input").
- Have Claude run the prompt-injection and answer-quality checks (plan §8) with the real model.
