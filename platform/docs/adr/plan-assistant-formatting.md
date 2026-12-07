# Plan: formatted assistant answers (phase A, item 1–2) — waiting for owner OK

Part of `plan-assistant-v2.md` phase A ("readable + faster"). Owner, 2026-12-07: "I want to see an example before
you run it, and really consider all the options for how to make it effective and nice looking."

**See the example first:** `docs/design/assistant-formatting-examples.html` (open in a browser; made-up data).
It shows the same three answers (unpaid bills, this week's schedule, a draft reply to the architect) in three styles,
light/dark, desktop panel and phone width, plus a "Replay streaming" button.

## Recommendation
**Style B ("Polished")**, rendered with **react-markdown 10 + remark-gfm 4 + remend** and our own small components
and CSS. The model keeps writing ordinary Markdown; the app draws it in the app's look:
- answer-first bold line; headings as small labels; lists without heavy bullets;
- tables in a bordered box: money right-aligned with tabular digits, a bold **Total** row, overdue days as a red/amber
  pill; at phone width (< 380 px panel) money tables turn into stacked rows (name + amount, then invoice · due · late);
- project and bill references as chips that open the Hub record; "Sources" chips under the answer;
- outside links show their **real domain** next to the text;
- drafts (anything ending with "DRAFT — review before sending") in a document box with **Copy** and the footer
  pinned; "Needs input" and flags (notice deadlines, LDs, pay-when-paid…) as a coloured callout at the top.

**Style C (cards)** is phase C, built from server data (tool results), never from model text. Style A (plain
Markdown in today's bubble) is the fallback if B slips.

## Options considered (facts checked 2026-12-07)
| Option | Security default | Streaming | Size (gzip, bundlephobia) | Fit | Verdict |
|---|---|---|---|---|---|
| Streamdown 2.8.1 | Raw HTML **on** (`rehype-raw`); links, images, protocols `*`; data images on — must be tightened ([docs](https://streamdown.ai/docs/security)) | Best built-in (remend, caret, memoised blocks) | ~165 KB | **Requires Tailwind** ([getting started](https://streamdown.ai/docs/getting-started)); we don't use it | No |
| **react-markdown 10.1 + remark-gfm 4.0.1 + remend 1.5.1** | HTML escaped; `defaultUrlTransform` allows only http(s)/mailto/irc/xmpp/relative ([readme](https://github.com/remarkjs/react-markdown)) | Good with remend (Streamdown's own healer) + our table hold | ~35 + 10 + 9 ≈ 55 KB (+3 KB rehype-sanitize) | Full control via `components` | **Pick** |
| markdown-to-jsx 9.11 | Raw HTML becomes elements unless `disableParsingRawHTML` ([readme](https://github.com/quantizor/markdown-to-jsx)) | `optimizeForStreaming` hides half-written marks | ~28 KB | Good | Close second |
| Custom renderer (~300 lines) | Only as good as our code | Whatever we build | ~3 KB | Good | Fallback; edge cases all ours |
| Typed blocks from the model | No free text to parse | Block appears only once its JSON closes | 0 | Good | For phase C, from tool results |

Earlier research (`docs/research/assistant-v2/01-chat-ux-patterns.md` §6) recommended Streamdown; the Tailwind
requirement and permissive defaults change that. The panel loads the renderer lazily (`next/dynamic`), so pages
without the panel pay nothing.

## Security (non-negotiable; untrusted email/web text can reach answers)
1. **No HTML ever runs.** `skipHtml` on; never add `rehype-raw`; `rehype-sanitize` (default GitHub schema, minus
   `img`) last in the plugin list. Raw HTML in an answer shows as text.
2. **Links:** our own `urlTransform` replaces the default and allows only `https:`, `mailto:` and our internal
   `hub:` scheme. Anything else (`http:`, `javascript:`, `data:`, relative paths) renders as plain text with
   "link removed". External links: `target="_blank" rel="noopener noreferrer nofollow"`, and the **hostname is
   always shown** next to the link text (punycode shown as-is, so look-alike domains are visible).
3. **No images from answers** (the `img` component renders "[image not shown]"). The CSP already limits `img-src`
   to our site and Supabase; this also stops tracking-pixel exfiltration of chat content.
4. **Hub chips only for records the server read this turn:** the model writes `[INV-4471](hub:projects/…/invoices/…)`;
   the client turns it into a chip only if that path is in the turn's `sources` (sent as a new `sources` SSE event
   from `ctx.sources` in `agent.ts`). Unknown `hub:` paths render as plain text. The chip links to our own route.
5. Copy puts plain text on the clipboard (never HTML).

## Streaming
- Batch `text` deltas into a ref and render once per animation frame (not per SSE chunk).
- Run `remend` on the buffer before each render while `busy` (closes `**`, half links, code fences).
- **Table hold:** a table block isn't shown until its header separator row (`|---|`) has arrived; then rows appear
  as each line completes (an incomplete last row is held back). A caret shows at the end while busy.
- Split the buffer into blocks at blank lines and memoise finished blocks; only the last block re-parses.
- Final render after `done` without remend (so a genuine lone `*` isn't swallowed).
- Motion: new blocks use `risein` with `--dur-pop`/`--ease-out`; nothing moves under Reduce Motion (MOTION.md).
- Screen readers: no `aria-live` on the streaming text; one polite live region says "Response ready" / "Draft copied".

## What changes, in which files
| File | Change |
|---|---|
| `package.json` | add `react-markdown`, `remark-gfm`, `remend`, `rehype-sanitize` (pinned versions) |
| `src/components/assistant/Answer.tsx` (new) | the renderer: plugins, `urlTransform`, `components` (table, a, img, code, h1–h3), table hold, draft box, Copy |
| `src/components/assistant/links.ts` (new) | pure functions: `safeUrl()`, `hostLabel()`, `hubPath()`; easy to unit-test |
| `src/components/Assistant.tsx` | use `<Answer text busy sources />` instead of `{m.text}`; rAF-batched deltas; handle `sources` event; smart auto-scroll |
| `src/app/globals.css` | `.ai-md` styles (table box, pills, chips, draft box, callout, stacked rows via container query) using existing tokens |
| `supabase/functions/assistant/index.ts` | emit `{type:"sources", items:[{path,label}]}` before `done`; store as today in `p_sources` |
| `supabase/functions/assistant/agent.ts` | system prompt: answer-first line, tables for 3+ rows with Total, `hub:` links for records, `## Needs input` / flags first, drafts end with the footer line |
| `DATA-MAP.md` | no new data stored; note that `sources` are sent to the browser (already stored in `assistant_messages`) |

## Tests to add
- **Unit (`node --test`, `links.test.ts`):** `safeUrl` keeps https/mailto/hub, drops `javascript:`, `JaVaScRiPt:`,
  `data:`, `vbscript:`, `http:`, `//evil.com`, encoded/whitespace tricks (`java\nscript:`, `&#106;avascript:`);
  `hostLabel` shows `xn--` punycode and look-alikes as-is; `hubPath` rejects paths not in `sources`.
- **Render tests** (react-dom/server `renderToStaticMarkup`): `<script>`, `<img onerror>`, `<iframe>`, `<a href=javascript:>`
  in model text appear only as text; `![x](https://…)` produces no `<img>`; GFM table renders `<table>` with
  right-aligned money and a Total row; half-finished table (no separator yet) renders no `<table>`; unclosed `**` while
  busy doesn't show `**`; draft footer present ⇒ Copy button; copied text equals plain text.
- **Rehearsal (`scripts/rehearsal/ui.cjs`):** stream the three example answers through the real panel; screenshots at
  1280 and 390 px, light and dark; check no horizontal page scroll and 44 px tap targets on chips/Copy.
- Before/after timing (phase A item 5) unaffected: rendering must add < 5 ms per frame on a mid-range phone.

## Out of scope here
Record/table cards from tool results, approval cards, charts (phase B/C); "Think harder" and caching (phase A item 4).
