# Assistant v2 — speed, cost and answer-quality audit (2026-12-07)

Scope: `supabase/functions/_shared/ai.ts`, `assistant/agent.ts`, `assistant/index.ts`, `src/components/Assistant.tsx`,
`migrations/0011_assistant.sql`. No code changed. API facts come from the bundled Claude API reference
(`claude-api/shared/*.md`, `typescript/claude-api/*.md`); prices are from its `models.md` and are **cached, not checked
against the live pricing page**. Every second and dollar below is an **estimate, not measured** — §8 says how to measure.

## 0. Findings in one screen

1. **"Not nice to read" is mostly the UI.** `Assistant.tsx` renders `{m.text}` in a `pre-wrap` div, so `**`, `#` and
   `|` show raw. No prompt change fixes that; a safe Markdown renderer does.
2. **Slow = many rounds × high effort × uncached, growing input.** Effort is pinned to `high` (`ai.ts:38`); Opus 5.5's
   API default is `medium` (models.md; model-migration.md "Choosing an effort level"). Only `system` has a cache marker,
   so every round re-sends all earlier tool results at full price. Tools that return whole collections (up to 60k chars
   ≈ 15k tokens each) force extra rounds and make each round slower.
3. **The UI goes silent.** On Opus 5.5, notes between tool calls come back as *thinking* blocks, empty under the
   default `display: "omitted"` (model-migration.md, "Text between tool calls comes back in thinking blocks"). Our loop
   only streams `text`, so users see "Reading records" for a minute.
4. **Tool calls run one after another** (`for (const c of calls) await runTool(...)`, `agent.ts:223`) even though they
   are read-only.
5. **"Not very powerful" is a tool problem, not a model problem.** The model has to read raw collections and derive
   billing status itself (blank `billStatus` + `drawId` → follow the draw). Purpose-built aggregate tools fix accuracy
   *and* speed.
6. Smaller: six sequential DB round trips before the stream opens (`index.ts:281-309`); `costUsd` prices cache reads at
   0.1× (Opus 5.5 is 0.05×) and has no Sonnet row; the prompt's "check twice when money is involved" invites extra
   rounds (prompt-audit.md flags `double-check|verify again` as an over-verification pattern).

## 1. Where the time goes in one answer

Model: **task time ≈ calls × time-to-first-token + output tokens ÷ output speed + time outside the model**
(latency-optimization.md). Worked example, today's code, question *"Which bills on 306 are billed and not funded?"*:

| Round | What happens | Input sent (uncached unless noted) | Output (thinking + text) | Outside the model |
|---|---|---|---|---|
| 0 | auth, member, money, budget, chat, insert | — | — | 6 sequential REST calls, ~0.3–1 s |
| 1 | thinks, calls `list_projects` or `search("306")` | ~4k (tools+system cached after first use) | 1–3k | 1 RPC |
| 2 | calls `read_collection invoices` | ~6–9k | 1–3k | 1 RPC, up to 60k chars back |
| 3 | realises blank `billStatus` follows the draw → `read_collection draws` | ~20–25k | 1–3k | 1 RPC |
| 4 | writes the table | ~25–30k | 1–3k thinking + ~1k text | — |

Estimate: 4–6 calls, **5–14k output tokens**, ~60–70k uncached input tokens. At an *assumed* 50–100 output tokens/s
(measure it — measuring.md fits seconds vs output tokens to get the real rate) that is **~1–4 minutes**, which matches
"really slow". Output (mostly thinking at `high`) dominates; round count multiplies everything. Estimated cost
≈ $0.26 input + $0.10–0.28 output ≈ **$0.35–0.55 per answer** (Opus 5.5 $4/$20 per MTok) → the $50 cap buys ~100–140
answers/month.

### Levers, ranked by expected effect on this workload

| # | Lever | Term it moves | Risk to answers |
|---|---|---|---|
| 1 | Aggregate tools (§3) → 1–2 rounds instead of 4–6 | calls, input | Low; improves correctness (status logic in SQL) |
| 2 | Effort `medium` default, `low` for lookups, **Think harder** = `high` | output tokens, calls | Needs the benchmark; docs say knowledge-work curves are nearly flat (cost-optimization.md §2.6) |
| 3 | Compact tool results (fields, sums, 12k-char cap) | input, TTFT | Low if "more available" paging exists |
| 4 | Cache the growing conversation (top-level `cache_control`) | TTFT, cost | None expected; verify from `usage` |
| 5 | Parallel tool execution + start read-only tools at `content_block_stop` | outside-model time | None (read-only) |
| 6 | Prefetch the project list into the first turn | calls | Adds ~1–2k input tokens |
| 7 | `display: "updates"` + named step events | perceived wait | None; may delay first text slightly |
| 8 | Faster model (Sonnet 5.5) | output speed, cost | Real capability trade — benchmark only |

## 2. Request configuration (`_shared/ai.ts`)

```ts
const req = {
  model,                                   // per conversation, never switched mid-chat (prompt-caching.md)
  max_tokens: 32000,                       // backstop; treat stop_reason "max_tokens" as a failed answer
  cache_control: { type: "ephemeral" },    // top-level automatic caching: moves with the conversation tail
  system: [{ type: "text", text: STATIC_SYSTEM, cache_control: { type: "ephemeral" } }], // tools+system prefix
  thinking: { type: "adaptive", display: "updates" },     // beta thinking-display-updates-2026-08-18
  output_config: { effort },               // "medium" default; see below
  tools: TOOLS.map(t => "input_schema" in t ? { ...t, strict: true, eager_input_streaming: true } : t),
  messages,
};
```

- **Caching.** Render order is tools → system → messages; the system marker already caches tools+system. Add the
  top-level `cache_control` for the tail: "the robust combination for agent loops" (prompt-caching.md §Automatic vs
  explicit). Each round then reads the whole prior turn at $0.20/MTok instead of $4 (5-min write $5/MTok). Opus 5.5's
  minimum cacheable prefix is 512 tokens, so our ~3–4k prefix qualifies. **Verify** with `usage`: on round ≥2,
  `cache_read_input_tokens` should be ~the previous request's prompt and `cache_creation_input_tokens` ~one round's
  additions; add `cache_read`/`cache_write` per round to the existing console log.
- **Freeze `system`.** It interpolates person, role, money switch and today's date (`agent.ts:109`) — a per-user,
  per-day prefix, flagged as a silent invalidator in prompt-caching.md. Move those four facts into a
  `{ role: "system", content: "Asked by …; today is …" }` message appended right after the user's question
  (mid-conversation system messages: no beta header on Opus 5.5 / Sonnet 5.5 / Haiku 5.5; must follow a user message).
  `system` then holds only the static prompt + company rules and is shared by every user of the company.
- **Effort.** Default `medium`. Option: `low` when the router (§6) marks a question as a lookup. **Think harder** toggle
  in the chat → `high` for that question (`xhigh` only if the benchmark shows a gain). Because our history is replayed
  as plain text, changing top-level effort per question only costs the small messages cache. If we move to verbatim
  replay (§4), switch to the per-message form: `{ role: "system", content: [], output_config: { effort: "high" } }`
  after the user message, beta `mid-conversation-output-config-2026-07-01`; keep it in place on later requests.
- **`eager_input_streaming` + `strict`.** The docs' default rule for streamed requests with client tools
  (tool-use-concepts.md). Our `runTool` already validates every input; keep doing so (eager mode skips server
  validation). Not valid on `web_search`/`web_fetch`.
- **Refusals.** `stop_reason: "refusal"` currently just ends the answer silently. Show a plain message; consider the
  server-side fallback beta (model-migration.md, Opus 5.5 "Safeguards").
- **SDK pin.** `npm:@anthropic-ai/sdk@1.17.0`. The docs don't name a minimum version for these fields (they mention
  0.136.0 for tool-helper options). Before building, confirm 1.17.0 accepts top-level `cache_control`,
  `role: "system"` messages, `thinking.display`, and beta headers (`client.beta.messages.stream({ betas: [...] })` or
  `defaultHeaders`); otherwise cast the params or bump the pin.
- **Cost table.** Rates per MTok: Opus 5.5 in $4 / out $20 / cache read $0.20 / 5-min write $5; Sonnet 5.5 $2 / $10 /
  read $0.10; Haiku 5.5 $0.10 / $0.50 (≤100K-token prompts; $0.50 / $2.50 above). Replace the `0.1` multiplier with a
  per-model cache-read price.

## 3. Tool redesign (`agent.ts` + new SQL in a new migration)

Rules kept: every tool is a `security definer` function with `set search_path = ''`, starts with
`private.is_staff(p_company)`, applies `private.assistant_visible` / `private.can_money`, and is called with the
person's own token. Money tools return `{ "limited": "money" }` for people without the switch. They are read-only and
store nothing new, but each needs attack tests in `supabase/tests/` (other company → 42501; staff without money → no
amounts) and a DATA-MAP note that the assistant can read these aggregates.

Output shape for all list tools: compact rows (`path`, short label, only the requested or default fields, nulls
dropped, `notes` cut to 200 chars, attachments as count + ids), plus `total`, `sums`, and `next_offset` when more
exist. Default cap 12k chars (was 60k). Each row's `path` is what the answer cites (§5).

| Tool | Input schema (all `additionalProperties: false`) | Replaces / why |
|---|---|---|
| `money_summary` | `{ project_id?: string, group_by: "project"\|"billStatus"\|"vendor"\|"month", date_from?: date, date_to?: date }` | Per group: count, amount, paid, open; per project: budget, billed to date, funded, draws outstanding. One call answers "where's the money on 306". |
| `list_bills` | `{ project_id?: string, status?: ("funded"\|"billed_not_funded"\|"draw_review"\|"unbilled"\|"hold"\|"personal"\|"other_sub"\|"done")[], vendor?: string, unpaid_by_us?: boolean, due_before?: date, sort?: "dueDate"\|"amount"\|"vendor", limit?: 1-100, offset?: int }` | **Effective status computed in SQL** (blank `billStatus` + `drawId` → the draw's status), so the model never re-derives it. EAS Framing rows tagged `crew: true` (owner rule). |
| `list_draws` | `{ project_id?: string, status?: ("draft"\|"submitted"\|"funded")[] }` | Draws with the bills attached and their totals. |
| `due_soon` | `{ days?: 1-60 (default 7), project_id?: string, kinds?: ("bills"\|"punch"\|"events"\|"phases"\|"closeout"\|"changeOrders")[] }` | "What's due this week": overdue + due items across collections, sorted by date. Money kinds hidden without the switch. |
| `project_overview` | `{ project_id: string }` | Header, counts by collection and status, open money totals, next 5 events/phases, open punch, pending change orders, latest draw. Replaces 4–6 `read_collection` calls. |
| `find` | `{ query: string (≤300), project_id?: string, collections?: enum[], limit?: 1-25 }` | Replaces `search`: returns labels + matched-field snippets, not whole records. |
| `list_records` | `{ project_id: string, collection: enum, where?: { status?: string[], from?: date, to?: date }, fields?: string[], limit?: 1-100, offset?: int }` | Replaces `read_collection` for non-money collections and anything the tools above don't cover. |
| `get_records`, `record_history` | as today, plus `fields?: string[]` / `limit?: 1-50` | Exact reads. |
| `read_file` | `{ file_id: string, pages?: string ("1-5"), find?: string }` | Returns only the asked pages, or pages containing `find`; page numbers kept for citations. |
| `suggest_change` | unchanged | Becomes the approval card in phase B. |
| `web_search` / `web_fetch` | unchanged (`max_uses: 5`) | Description: only for outside information. |

Descriptions should say **when** to call each tool ("Use for any question about bill status or what is owed…");
tool-use-concepts.md notes recent Opus models call tools more conservatively and that trigger conditions help.
`list_projects` goes away: the project list (id, name, address) is **prefetched** into the per-question system message
(latency-optimization/levers.md, "Prefetch what the application already knows").

Database speed: `assistant_search` scans every `hub_docs` row of the company, calls `assistant_visible` twice per row
and runs `strpos` on the JSON text. Add a `pg_trgm` GIN index on `lower(data::text)` (or a generated `tsvector`) and
filter by `parent`/path prefix before the visibility check.

## 4. Loop changes (`agent.ts`)

- **Parallel execution.** Run all calls of a round with `Promise.all` (read-only tools), keep `suggest_change`
  sequential, return every result in **one** user message (already done). Better still, listen to the stream and
  start a read-only tool at its `content_block_stop`; discard results if the round ends in `max_tokens` or `refusal`
  (levers.md, "Start read-only tools as their calls finish streaming").
- **Ask for parallel calls** in the prompt: "When lookups don't depend on each other, make them in the same turn."
- **Rounds.** `maxRounds` 15 → 8, with a last-call system message before the final round ("Your next reply is your
  last: answer with what you have and list what's missing under Needs input"). A stop alone ends with no answer.
- **History.** Today follow-ups replay text only, so "and the second one?" re-runs tools. The `blocks` column exists:
  store each answer's content blocks and replay the chat verbatim, append-only (thinking blocks unchanged, same model).
  That keeps the whole chat cacheable and gives follow-ups the data. Guard size: past ~150k tokens offer "start a new
  chat" (or server-side context editing later). Don't trim client-side — on Opus 5.5 editing earlier turns invalidates
  thinking blocks (model-migration.md, breaking change 3).

## 5. System prompt — readable answers (draft section)

Our renderer (to build in `Assistant.tsx`): GitHub-style Markdown subset — `###` headings, **bold**, bullet and
numbered lists, tables, `[text](https://…)` links — rendered without HTML (no `rehype-raw`; links `https:` only), plus
source chips from `[[path]]` or `[[path|label]]`. A chip renders only if its path is in that answer's `sources` list
(the paths the tools actually returned), so the model cannot cite a record it never read. Prompt-audit guidance: write
behaviour as prose with the reason; drop "check twice" and "work in several steps".

> **How to write answers**
>
> The person reading is a builder on a phone or between meetings, so the first sentence answers the question —
> a number, a yes/no, or the short list — and the detail follows. If something needs their attention (a notice
> deadline, liquidated damages, pay-when-paid, no-damage-for-delay or waiver-of-claims language), put one line
> starting with **Heads-up:** above everything else.
>
> Being readable matters more than being short: keep only what changes what they would do next, and write it in
> plain sentences, not fragments or arrows. A simple question gets a sentence or two and no headings. Use a table
> when you list three or more records; columns for bills are Vendor | Invoice # | Date | Due | Amount | Paid |
> Status, with a **Total** row. Money as $12,345.67, dates as Mon Dec 8. Use `###` headings only for answers with
> several parts. No emoji, no HTML, no code blocks unless asked.
>
> Cite every record or file you rely on right after the fact, as `[[projects/306-n-willow/invoices/inv_123|Inv
> 1042]]`, using only paths your tools returned; for files add the page: `[[file:Spec.pdf|Spec p.14]]`; web pages as
> normal links. When the tools already give totals, use them rather than adding numbers yourself.
>
> If the records don't have something, say so plainly and put it under **Needs input**. Change-order and claim
> answers keep **Facts** (dated, with sources), **Assumptions** and **Opinions** apart. Drafts for owners, architects
> or subs are professional and non-adversarial and end with "DRAFT — review before sending".
>
> Before your first tool call, say in one short line what you're checking. When lookups don't depend on each other,
> make them in the same turn.

## 6. Model choice

| Model | $/MTok in / out (cache read) | Use |
|---|---|---|
| Opus 5.5 | $4 / $20 ($0.20) | Default, `medium`; Think harder = `high` |
| Sonnet 5.5 | $2 / $10 ($0.10) | Candidate default at half price; benchmark at its default `high` and at `medium` |
| Haiku 5.5 | $0.10 / $0.50 | Side jobs: chat titles, an optional "lookup vs analysis" router before the main call |

Choose per conversation, never mid-chat: a model switch restarts the cache, and Sonnet/Haiku can't read Opus 5.5's
thinking blocks (models.md; prompt-caching.md §Invalidation). A Haiku router adds its own wait and mistakes; a keyword
rule in code (e.g. "audit", "change order", "claim", "reconcile" → `high`) plus the explicit toggle is a cheaper start.

## 7. Streaming and UX

- **Open the stream first.** Send `{type:"status", text:"Reading your question…"}` before the DB work, and fold
  money/budget/chat/history into one `assistant_context(p_company, p_chat)` RPC (or `Promise.all`).
- **Named steps** instead of `STATUS` strings: `{type:"step", id, state:"running"|"done", label, count?, ms?}` with
  labels from the tool input and the prefetched project names: "Reading bills on 306 N Willow", "Totalling money by
  project", "Opening Spec.pdf (pages 12–14)", "Searching the web: …". Emit `running` at `content_block_start` of the
  `tool_use` (we know the name then) and update when input arrives; `done` with row count and time. UI: collapsible
  step list like Claude's.
- **Progress notes.** With `display: "updates"`, any non-empty `thinking_delta` is a progress note: emit
  `{type:"note", text}` and show it as the current step line. Pass the thinking blocks back unchanged.
- **Separate notes from the answer.** Only text after the last tool round is the answer; earlier text becomes notes,
  so the saved answer is clean.
- **Sources and usage.** Emit `{type:"sources", items:[{path,label}]}` and on `done` include `ms`, `rounds`, cost — for
  owner/admin a small "12 s · $0.04" line.
- **Markdown render** buffers by animation frame, not per delta (streaming.md best practice 5).

## 8. Expected before/after and how to measure

Estimates for the example question, quality not checked:

| | Today | After A (all of §2–§7) |
|---|---|---|
| Model calls | 4–6 | 2 (prefetch + `list_bills`) |
| Output tokens | 5–14k | 1.5–4k |
| Time to first visible thing | 1–15 s ("Working…") | <1 s (step), first note ~2–5 s |
| Total time | ~1–4 min | ~15–45 s |
| Cost per answer | ~$0.35–0.55 | ~$0.05–0.12 |

**Instrument first** (no behaviour change): per model call log `t_sent`, `t_message_start`, `t_first_text`,
`t_first_tool_use`, `t_done`, `usage` (all four meters), `stop_reason`, effort; per answer: rounds, tool ms, total ms,
cost. Counts and timings only — no question text (current logging rule).

**10-question benchmark** (real data, gold answers written by Nicole/owner from the Hub):
1. Which bills on 306 are billed and not funded? (table + total)
2. How much is outstanding on all open draws?
3. What's due or overdue this week across all jobs?
4. Money by project: budget, billed, funded, remaining.
5. Find invoice 1042 — who, how much, paid?
6. What did we pay EAS Framing on 306 this month? (must treat as crew)
7. Summarize open punch items on 306 by trade.
8. Which change orders are pending, and are any past a notice deadline? (Facts/Assumptions/Opinions)
9. Read the spec PDF for 306: what's the roofing warranty requirement? (page cite)
10. Draft a polite email to the architect asking for the RFI 7 answer. (DRAFT footer)

Score each answer on: numbers match gold, every fact cited, leads with the answer, renders cleanly, rules followed.
Run today's setup and the new one **interleaved in the same session** (A B, B A), 3 repeats each = 60 answers;
report p50 and p90 for time-to-first-step, time-to-first-text, total time, and cost, plus the score
(latency-optimization.md ground rules 2–3: same run, "can't tell" inside the noise). Estimated spend ≈ $10–20
(needs a yes before running). Then sweep effort (`low`/`medium`/`high`) and Sonnet 5.5 on the same 10.

## Needs input

- Real per-round timings and output speed (not logged today) — the instrumentation diff above.
- Gold answers for the 10 questions (Nicole/owner).
- Whether SDK 1.17.0 types the new fields, or the pin moves.
- Owner OK for a Markdown dependency and the new read-only SQL functions (DATA-MAP note + attack tests).
