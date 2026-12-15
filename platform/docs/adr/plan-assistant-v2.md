# Plan: assistant v2 — readable, faster, does things, cards, connectors (owner OK 2026-12-07)

Owner, 2026-12-07, after the first real answers: "It works … but it seems very raw … really slow … not very nice to
read. I want it to be able to interact with the website: add this into the schedule, upload these plans into this
section … push connector notifications or content boxes, exactly like you do here … all the connectors."

## Why it feels raw and slow today (facts from the code)
- **Raw:** the chat shows the model's text as plain characters (`src/components/Assistant.tsx`, `<div className="ai-text">{m.text}</div>`),
  so headings, bold, lists and tables come through as `**`, `#` and `|` marks. Sources are plain text.
- **Slow:** every question runs at the highest effort setting with up to 15 rounds of "read something → think again"
  (`_shared/ai.ts` `effort: "high"`, `agent.ts` `maxRounds 15`). Each round re-sends the whole conversation and
  the tool list, and a question like "billed and not funded on 306" reads whole collections record by record. Nothing
  is cached between rounds. The only progress shown is a one-line status.
- **Can't do much:** it can read the Hub and save a *suggestion* (any Hub change) that the owner approves on the
  Suggestions page. It can't take files in the chat, and approving means leaving the chat.

## Phases (each is its own build + tests + owner OK to deploy)

### A. Readable and faster (no new data, no schema change)
1. **Formatted answers:** headings, bold, lists, tables, links (rendered safely: no HTML from the model ever runs).
2. **Sources as chips** that open the record in the Hub ("Invoice #1042 · 306 N Willow ↗").
3. **Live steps** while it works ("Reading invoices on 306…", "Checking draws…"), collapsible like Claude's.
4. **Speed:** cache the instructions + tool list between rounds (prompt caching: faster and ~90% cheaper on that
   part); "medium" effort by default with a **Think harder** switch for big questions; purpose-built lookups for the
   common questions (bills by status, money by project, what's due this week) so one call replaces many reads;
   tighter answers (lead with the answer, then the table).
5. Measure before/after on 10 real questions (time to first words, total time, cost). Costs a few dollars.

**As built 2026-12-14** (owner, 2026-12-14: "I want to make it faster" → yes to items 1–5; NOT approved: a cheaper or
faster model for some questions, so the model stays `claude-opus-5-5`). Rehearsal only, not deployed; runbook
`docs/runbooks/assistant.md` "Speed update".
- 1 (formatted answers) was built before this; 2 (sources as chips) is not part of this change (still open).
- 3 **Live steps:** the function sends a `step` event per tool call (tool, checked collection, project name, a few search
  words) and `step_done` (ok / not); the chat lists them above the answer while it works and folds them to "Steps (n)"
  when done (`Assistant.tsx` Steps; words `ai.step.*`, `ai.col.*` in English and Spanish; motion tokens `--dur-pop` /
  `--ease-out`, no height animation, Reduce Motion honored). Web search / fetch show as steps too.
- 4 **Speed:** effort `medium` by default, **Think harder** switch (per question) sends `high`
  (`index.ts` `think` → `runAgent` → `ai.turn`); the translator, Daily Logs draft and walkthrough keep their own
  settings. Prompt caching: besides the system prompt, the last tool definition and the last block of the latest
  message are marked each round (`_shared/cache.ts`; 3 of the API's 4 marks, on copies only); only the assistant chat
  asks for it (`cacheConversation`). Usage still adds fresh + cache-read + cache-write tokens into `assistant_usage_add`
  `p_in`, and the cost prices each kind at its rate (Claude Opus 5.5 cache reads $0.20 / M, writes 1.25 × input).
  Fast lookups (`assistant/lookups.ts`): `unpaid_bills` (project / vendor), `billed_not_funded`, `money_summary`
  (budget lines vs bills, owed, billing status, draws, change orders), `week_schedule` (phases, events, inspections,
  Monday–Sunday). They read through the existing `hub_read` and `hub_read_many` (0038) as the person; the money ones
  refuse before reading when the person has no money switch; outputs are field whitelists; the Hub's own rules
  (owedOf, billStatus following the draw, EAS Framing as our crew). No new SQL function, permission or stored data.
  The prompt now says to use the lookups first, ask for several things per round, and lead with the answer, then the
  table.
- 5 **Measure:** `scripts/assistant-timing.mjs` (10 fixed questions; time to first words, total, rounds, tokens, cost;
  JSON + Markdown). The function's `done` event now carries counts only (`stats`: rounds, effort, tokens, cost) for it.
  Not yet run against the real model (costs money; the owner runs it before and after deploying).
- **Round 2 (owner 2026-12-15: "make the speed extremely fast", same model):** the reads asked for in one round now run
  at the same time (suggestion cards still one at a time, after the reads, in the order asked; results go back in the
  model's order); a lookup on one project is ONE database call (hub_read_many reads the project list and its lists
  together); the function asks who-is-asking, money switch, budget and the chat's history/cards all at once after the
  sign-in check (one wait instead of up to eight in a row), and saves the question while the model already starts.
  Not done (would cost money or change the model): cache pre-warming when the panel opens, a faster model, fast mode.

### B. Does things in the website (actions)
The assistant fills in the change and shows it as a **card in the chat** with **Approve / Edit / Cancel**; approving
saves it with history "Name (approved assistant)". Same permission rules as the person asking (field staff can't touch
money; nobody can do through the assistant what they couldn't do by hand).
- Schedule: add/move/update phases; calendar events and inspections.
- Punch items, RFIs (drafts), closeout items.
- **Files in the chat:** drop plans, photos, PDFs, videos into the chat → "Put these in Documents as Architectural,
  Rev C" → card → Approve. Reads PDF plan sets to fill in title, discipline, revision, date.
- Money records (invoices, draws, change orders) only for people with the money switch, and **draws stay with Nicole**
  (standing rule: the assistant may only record an already-sent draw as "submitted" with its source).

### C. Cards ("content boxes" like this chat)
Answers can include: record cards (a bill, a phase, a punch item with photo), tables you can sort, small charts
(spent vs budget), file previews, "Open in Hub" buttons, and the approval cards from B.

### D. Connectors (per company, so it works when we sell it)
Each company connects its own accounts in **Settings → Connections** (sign in with Google/Intuit/Dropbox; we never see
passwords). Keys are stored encrypted on the server only; each connector gets DATA-MAP rows and attack tests first.
- **Gmail:** read job email; draft replies (never sends without a person clicking Send); "Plans arrived from the
  architect → add to Documents?" (this also finishes task #14, plan sets from email).
- **QuickBooks:** read bills, invoices, job costs (writes later, by approval only).
- **Dropbox / Google Drive:** find and attach files; photos copy job (photo plan step 2).
- **Google Calendar:** inspections and meetings both ways.
- Later: Notion, Slack/text messages.

### E. Proactive notices
The assistant checks on a schedule and posts cards to a **notifications inbox** (and optionally phone push/email):
new plans or RFI answers by email, unpaid draws/bills past N days, inspections tomorrow, a morning brief. Each card has
one-tap actions (Add to Documents, Open, Dismiss).

## Owner decisions (2026-12-07)
- **Approvals:** every change is a card approved in the chat (Approve / Edit / Cancel).
- **First connector:** Gmail.
- **Phase A:** start now.

### The questions as asked
1. **Approve every change, or let some go straight in?** Recommended: every change is a card you approve in the chat
   (one tap). Later we can let low-risk adds (a punch item, a calendar note) go straight in, per role.
2. **Which connector first?** Recommended: **Gmail** (plans and RFI answers arrive by email; drafts only).
3. **Who gets it next?** Today owner/admin only. Office staff after phase B is tested.
4. **Monthly cap** stays $50 until we measure phase A.

## Security / data notes
- Connector tokens: new encrypted store (Supabase Vault), server-side only; never in the browser or this repo.
- Email content is C2 and can contain C3 (bank details in invoices): it is masked before the model sees it
  (`mask.ts`), not stored by us beyond the chat, and DATA-MAP rows come first.
- Before selling to other companies: Anthropic commercial terms (retention / no training), Google/Intuit app reviews
  (Gmail "restricted scope" review takes weeks — start early).

## Built-in playbooks (owner, 2026-12-07)
The daily jobs Claude runs for Ultra today (unpaid bills, evening project update, plan sets, draw checks) become
built-in playbooks that start when a company connects its tools; company differences are asked as question cards.
See `plan-playbooks.md`.

## Build order (after OK)
A (about a day) → B schedule + punch + files-to-Documents → C cards → D Gmail + QuickBooks → playbooks (Unpaid bills
first, side by side with today's routine) → E notices → more connectors.
