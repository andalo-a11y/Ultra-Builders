# Assistant v2: how the best AI assistants present answers (research)

Researched 2026-12-07 for the redesign of `src/components/Assistant.tsx`. Each claim has a source link.
**[unverified]** marks things I could not confirm in an official doc, such as UI details seen in product
screenshots or reported by third parties.

**Today's panel, from the code:** the edge function (`supabase/functions/assistant/`) streams `chat`, `status`,
`text`, `proposal` and `error` events as SSE. The client appends `text` deltas to a string and renders it as
`{m.text}` in a div, so `**`, `#` and `|` show up literally. `status` replaces a single line. Proposals render as
"Suggestion waiting for approval" plus a link to `/inbox`. Sources have no event type of their own. The panel
is provider-agnostic (`AiProvider` in `agent.ts`), so the patterns below assume our own SSE protocol, with the
Vercel AI SDK protocol as a reference design. We don't have to adopt it.

---

## 1. Answer layout

**Put the answer first.** NN/g says to "give only the essential answer first". Background and edge cases go
behind follow-up prompts. Short paragraphs (2 to 3 sentences), no greetings or filler, and if the bot can't
help, say so in the first sentence ([NN/g, Less chat, more answer](https://nngroup.com/articles/less-chat-more-answer)).
NN/g also notes that GenAI output "often end[s] up being unnecessarily long", and that formatting for
scanning beats adding summaries ([NN/g, GenAI writing for the web](https://www.nngroup.com/articles/genai-write-for-the-web/)).
Users repeatedly ask bots to shorten answers ("accordion editing"), so default to short and let users expand
([NN/g, accordion editing](https://www.nngroup.com/articles/accordion-editing-apple-picking/)).

**Formatting is what makes long answers bearable.** In NN/g testing, a government bot's wordy, unformatted
replies filled the viewport and frustrated people. Williams Sonoma's replies were just as long, but users
didn't mind because they were well formatted (lists, bold, headers, white space)
([NN/g via search summary](https://www.nngroup.com/articles/genai-write-for-the-web/); the second example is from
NN/g's chat-interfaces article, **[unverified: exact article not opened]**).

**Buildable rules for our system prompt and renderer:**

| Element | Rule |
|---|---|
| First line | A one-sentence direct answer, with the key number or status in **bold** (e.g., "**$48,200 billed of $310,000 (16%)** on Smith Remodel.") |
| Body | At most 3 short sections. Use `###` headings only when the answer has 2 or more distinct parts. Use bullets for lists of 3 or more. |
| Tables | Use for 3+ rows × 2+ comparable fields (draws, cost codes, punch items). Right-align money columns and put a total row last. |
| Money and numbers | Format in the client with `Intl.NumberFormat(locale, {style:'currency',currency:'USD'})` so EN/ES users both get correct output. Use tabular numerals (`font-variant-numeric: tabular-nums`). Never animate totals (our MOTION.md already forbids counting-up totals). |
| Dates | Absolute ("Dec 12"), plus relative time for deadlines ("in 5 days"). |
| Needs-input / flags | Put CLAUDE.md flags (notice deadlines, LDs, pay-when-paid) at the **top** as a callout block, not buried in prose. |
| Follow-ups | 2 to 3 tappable chips after the answer. NN/g recommends follow-up prompts for progressive disclosure ([NN/g](https://nngroup.com/articles/less-chat-more-answer)), Perplexity suggests related questions after each answer ([third-party guide, getguru](https://www.getguru.com/reference/what-is-perplexity-ai-and-how-to-use-it)), and Gemini's Workspace side panel shows context-based suggested prompts ([Google Help](https://support.google.com/mail/answer/14355636)). |

---

## 2. Progress while working

**Principles.** Linear's Agent Interaction Guidelines: "provide instant feedback" ("Silence leads to
uncertainty"), and "be transparent about internal state", so users can see at a glance whether the agent
is thinking, waiting, executing or done, and can inspect tool calls
([Linear AIG](https://linear.app/developers/aig)). Linear models a run as a session with states (waiting
for input, working, completed, errored) made of activities. Thought and action activities can be
*ephemeral*, meaning they are replaced by the next one ([Linear AIG changelog](https://linear.app/changelog/2025-07-30-agent-interaction-guidelines-and-sdk),
[Linear agent interaction docs](https://linear.app/developers/agent-interaction)).

**What the leaders show:**
- **ChatGPT deep research:** "a sidebar appears with a summary of the steps taken and sources used". The final
  report keeps an activity history and a sources section, and users can interrupt mid-run
  ([OpenAI](https://openai.com/index/introducing-deep-research/), [OpenAI Help](https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt)).
- **Perplexity:** has Sources and Steps tabs on each answer ([third-party, getguru](https://www.getguru.com/reference/what-is-perplexity-ai-and-how-to-use-it)) **[unverified in Perplexity docs]**.
- **Claude Code:** keeps a live to-do list. Items go pending → in_progress → completed (TodoWrite, or
  TaskCreate/TaskUpdate) ([Claude Agent SDK, todo tracking](https://code.claude.com/docs/en/agent-sdk/todo-tracking)).
  Claude.ai shows tool calls as collapsible step rows with a final "done" state **[unverified: no official doc
  describes this UI]**.
- **Thinking display:** Claude's API returns *summarized* thinking, never raw chain of thought, and on newer
  models only if `display: "summarized"` is requested. Otherwise thinking blocks come back empty
  ([Claude docs, extended thinking](https://platform.claude.com/docs/en/build-with-claude/extended-thinking)).
  ChatGPT shows a "Thought for N s" label **[unverified]**.
- **Vercel AI Elements** packages this as components. *Reasoning* auto-opens while streaming and closes when
  done. *Chain of Thought* is a collapsible step list with per-step `status: complete | active | pending`,
  search-result badges and images ([AI Elements, Chain of Thought](https://elements.ai-sdk.dev/components/chain-of-thought),
  [Reasoning](https://elements.ai-sdk.dev/components/reasoning), [Vercel blog](https://vercel.com/blog/introducing-ai-elements)).

**Buildable pattern: the "Activity" block**
1. Within about 100 ms of send, show the user's bubble plus an assistant shell with a shimmer label
   ("Reading the Hub…"). The server sends a `step` event *before* the first model call. That's the
   time-to-first-feedback trick: acknowledge before you have tokens (Linear's "instant feedback" principle).
2. Replace the single `status` line with `step` events `{id, label, status: active|done|error, detail?, sources?}`.
   Render them as a vertical list: spinner → check. Labels are plain verbs with objects: "Looked up 3 draws on
   Smith Remodel", "Searched the web: OSHA trench rule".
3. While working, the list is open and the newest step is live. When the first answer token arrives, collapse
   it to a single summary row: "✓ 4 steps · 6 s". Tap to expand (this mirrors AI Elements Reasoning's
   auto-close).
4. Stream the answer under the collapsed activity row so the screen doesn't jump. Keep the Stop button
   visible the whole time (ChatGPT lets you interrupt; Linear: "respect requests to disengage").
5. Optional "thinking" text goes only inside the collapsed block, never in the answer.

---

## 3. Citations and sources

| Product | Pattern | Source |
|---|---|---|
| Perplexity | Numbered inline citations to original sources | [Perplexity Help](https://www.perplexity.ai/help-center/en/articles/10352895-how-does-perplexity-work) |
| Claude (web search) | Direct, clickable citations. API requires citations be "clearly visible and clickable"; each carries `url`, `title`, `cited_text` (≤150 chars) | [Anthropic blog](https://claude.com/blog/web-search), [Claude docs, web search](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) |
| Claude (own data) | `search_result` blocks (`source`, `title`, `content[]`) let the model cite *your* records; citations come back as `search_result_location` with `source` + block indices + `cited_text` | [Claude docs, search results](https://platform.claude.com/docs/en/build-with-claude/search-results) |
| Claude (documents) | `page_location` (PDF pages), `char_location`, `content_block_location` | [Claude docs, citations](https://platform.claude.com/docs/en/build-with-claude/citations) |
| M365 Copilot | Clickable citations back to the source record; Microsoft says the default citation UI beats a custom card for "show me the source" | [Microsoft Learn, plugin citations](https://learn.microsoft.com/en-us/microsoft-365-copilot/extensibility/plugin-citations) |
| ChatGPT deep research | "Sources used" section at the end | [OpenAI Help](https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt) |
| Intercom Fin | Inline sources in email answers (Aug 2025) | [Intercom](https://www.intercom.com/help/en/articles/7120684-fin-ai-agent-explained) **[detail from search snippet]** |

**Recommendation (hybrid):**
- **Inline marker:** a small superscript chip `[1]` after the sentence. Tap or hover shows a popover with
  title, record type icon, quoted `cited_text` and an **Open** button.
- **Source chips under the answer:** "Sources (3)". A horizontal row of chips (icon + short title: "Draw #4 ·
  Smith", "Contract §8.2 p.14", "osha.gov") that expands into a list.
- **Link to the record, not a URL.** Hub records cite as internal routes (`/projects/…/draws/4`). Documents
  cite as file + page (which also satisfies our CLAUDE.md rule of "document name + page/section"). Web cites
  external links with `rel="noopener noreferrer"` and a visible domain.
- **Mechanism:** have the Hub tools return results shaped like Claude `search_result` blocks, with `source` set
  to our internal record URI, so citations map 1:1 to records. Emit them as `source` SSE events, and have
  text deltas carry `citations: [sourceId]`. Never let the model write the URLs itself. Only render ids that
  the server registered for that turn.

---

## 4. Rich content cards and generative UI

**Two architectures:**
1. **Tool results rendered as components (recommended).** Vercel AI SDK: "generative UI is the process of
   connecting the results of a tool call to a React component". Each tool part is typed `tool-${name}` with
   states `input-streaming → input-available → output-available | output-error`
   ([AI SDK, generative UI](https://ai-sdk.dev/docs/ai-sdk-ui/generative-user-interfaces)). The data is
   server-produced and typed, so cards can't be hallucinated.
2. **Model emits structured blocks** (e.g., a fenced ```` ```card ```` JSON block, or a "render" tool). This is
   more flexible but needs schema validation, and partial JSON can't be rendered until it closes. Use it only
   for layout-ish blocks like callouts and comparison tables. The AI SDK's older RSC `createStreamableUI`
   streamed server components ([AI SDK, rendering UI](https://ai-sdk.dev/docs/advanced/rendering-ui-with-language-models)),
   but the current docs center on typed tool parts.

**Card rules from the platforms:**
- **OpenAI Apps SDK inline cards:** "up to two actions maximum, with one primary CTA and one optional
  secondary". "No nested scrolling". "No deep navigation or multiple views within a card". WCAG AA contrast and
  alt text are required. Carousels are for scanning a few similar options. Fullscreen is for rich tasks, with
  the composer still available ([OpenAI Apps SDK UI guidelines](https://developers.openai.com/apps-sdk/concepts/ui-guidelines)).
- **M365 Copilot:** Adaptive Cards render as native UI that adapts to host, theme and screen size, and must be
  responsive across surfaces ([Microsoft agent card design](https://learn.microsoft.com/en-au/agents/design-guidelines/adaptive-cards-for-agent-design)).
  **Confirmation before consequential actions:** Copilot shows the data it will send and asks the user to Allow
  or Decline. "Always allow" is controlled per operation (`x-openai-isConsequential`, MCP `readOnlyHint`),
  and the confirmation text is customizable ([Microsoft Learn, confirmation prompts](https://learn.microsoft.com/en-us/microsoft-365-copilot/extensibility/api-plugin-confirmation-prompts)).
- **Artifacts and canvas:** larger self-contained outputs (Claude: "typically over 15 lines") open in a dedicated
  window beside the chat, with versions ([Claude Help, artifacts](https://support.claude.com/en/articles/9487310-what-are-artifacts-and-how-do-i-use-them)).
  ChatGPT canvas does the same, with inline suggestions you "approve, edit yourself, or decline"
  ([OpenAI, canvas](https://openai.com/index/introducing-canvas/)).
- **Approvals in code agents:** Cursor shows a floating review bar to accept or reject changes per file, plus
  per-line accept/reject ([Cursor docs via search snippet](https://cursor.com/docs); the UI varies by version,
  per [forum](https://forum.cursor.com/t/bring-back-per-change-apply-inline-diff-review-you-re-throwing-away-your-best-ux-advantage/160856)).
  Claude Code has permission modes (default asks, `acceptEdits`, `plan`) ([Claude Code docs](https://code.claude.com/docs/en/permission-modes)).
- **Approval in the stream:** AI SDK `needsApproval` pauses a tool. The part arrives in state
  `approval-requested` with `approval.id` and optional `requestReason`, and the UI shows Approve/Deny that call
  `addToolApprovalResponse({id, approved})` ([AI SDK, tool approvals](https://ai-sdk.dev/docs/agents/tool-approvals)).
  A denied tool moves to `output-denied` ([per search summary of same doc](https://ai-sdk.dev/docs/agents/tool-approvals) **[state name not seen on fetched page]**).
- **Undo:** Notion says you can always undo changes made by Notion Agent, and offers a Plan mode to preview
  before changes ([Notion Help, translated](https://www.notion.com/en-gb/help/notion-agent),
  [plan review](https://www.notion.com/es/help/review-and-approve-plans-before-notion-ai-runs)).

**Card catalogue for Ultra Builders** (each is a typed SSE event with an id and a component):

| Card | Content | Actions (≤2 + overflow) |
|---|---|---|
| Record card | Icon, title ("Draw #4, Smith Remodel"), status pill, 2 to 4 key fields, money right-aligned | Open · (overflow: copy link) |
| Table card | Server-built rows (cost codes, open bills, punch list); max 8 rows inline, "Show all (23)" opens a sheet | Open in Hub |
| Chart card | Budget vs actual and draw timeline; a static, accessible chart with a data-table toggle | Open report |
| File card | Filename, type icon, page count, thumbnail; page-anchored when cited | Open · Download |
| **Proposal / approval card** | What will change (before → after diff of fields), who/what it affects, source of the request, requester | **Approve** (primary) · **Edit** · overflow **Reject**; for non-approvers: "Waiting for owner" + Open in inbox |
| Result / undo card | "Added Draw #5 (submitted)". Shows the changed fields | **Undo** (time-boxed), Open |
| Callout | Flags: notice deadline, LDs, pay-when-paid, "Needs input" list | none |

The approval card replaces "link to a separate page". It renders the same `proposal` record inline, uses the
same server endpoint as `/inbox`, and keeps `/inbox` as the queue. Role checks stay on the server. The
`canApprove` UI check is only cosmetic. Owner rules (e.g., draws: only add "submitted" with source; never
change amounts) should be shown on the card as the reason the action is limited.

---

## 5. Mobile, side panel and accessibility

- **Side-panel conventions:** Gemini in Workspace opens from an icon at top right, works beside the document,
  summarizes the open context and suggests context-aware prompts ([Google Help](https://support.google.com/a/users/answer/15146419)).
  Copy that: a context chip at the top of the composer ("On: Smith Remodel") plus 3 context starters in the empty state.
- **Mobile:** full-height sheet, composer pinned above the keyboard (`100dvh`, `env(safe-area-inset-bottom)`),
  44 px tap targets, cards single-column and full-width. OpenAI's cards may grow to the mobile display height
  but must not scroll internally ([OpenAI UI guidelines](https://developers.openai.com/apps-sdk/concepts/ui-guidelines)).
  Wide tables scroll horizontally inside their own wrapper with a sticky first column, or collapse to
  stacked "label: value" rows below 480 px.
- **Auto-scroll:** follow the stream only while the user is at the bottom. If they scroll up, stop following
  and show a "↓ New" pill. (Common practice **[unverified source]**.) Today's code scrolls on every update.
- **Screen readers:** don't put `aria-live` on the streaming message. Use one dedicated polite live region that
  announces "Working…" and then the finished reply or "Response ready". Keep focus on the input after send.
  Wrap each message in an `<article>` with a visually hidden heading ("Assistant said:"), and respect
  `prefers-reduced-motion` ([Smashing Magazine, 2026](https://smashingmagazine.com/2026/11/making-immersive-llm-chat-experiences-more-accessible/),
  [MDN live regions](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions)). A
  March 2026 audit reported claude.ai made no announcement when a response finished
  ([dev.to audit](https://dev.to/wiscer/screen-reader-experience-analysis-on-claudeai-433a)), so even the leaders miss this.
- **Contrast:** WCAG AA on the dark theme, including muted step text and citation chips ([OpenAI UI guidelines](https://developers.openai.com/apps-sdk/concepts/ui-guidelines)).
- **Disclosure:** label the assistant as AI (Linear AIG "disclose it's an agent"; Intercom notes this can be a
  legal requirement in some regions: [Intercom](https://www.intercom.com/help/en/articles/7120684-fin-ai-agent-explained)).

---

## 6. Rendering technology

**Recommended: [Streamdown](https://streamdown.ai/docs)** (Vercel, open source). It's a drop-in replacement
for `react-markdown` built for AI streaming, with GFM tables, code highlighting and optional math/Mermaid
([Vercel changelog](https://vercel.com/changelog/introducing-streamdown)). It auto-completes unterminated
Markdown (unclosed `**`, code fences, links) so partial text renders cleanly. That engine is also published
standalone as **remend**, a pre-processor for any renderer ([Vercel changelog, remend](https://vercel.com/changelog/new-npm-package-for-automatic-recovery-of-broken-streaming-markdown)).
v1.6 added internal memoization and LRU caching, so you don't need your own memo wrappers
([Vercel changelog 1.6](https://vercel.com/changelog/streamdown-1-6-is-now-available-to-run-faster-and-ship-less-code)).
The `isAnimating` prop (for us, `busy`) drives the streaming caret and disables copy buttons mid-stream
([Streamdown carets](https://streamdown.ai/docs/carets)).

**Security (must configure, since defaults are permissive):** Streamdown uses `rehype-sanitize` plus
`rehype-harden`, but by default it allows all link and image prefixes and data images. The docs warn that
prompt injection can make a model emit an image URL that **exfiltrates conversation data**. Set
`allowedImagePrefixes` to our own origin (or none), `allowDataImages: false`, restrict `allowedProtocols` to
`https`/`mailto`, set `defaultOrigin`, and never add `rehype-raw`. If you pass `rehypePlugins` yourself, you
**replace** the defaults, so always include `defaultRehypePlugins.sanitize`
([Streamdown security](https://streamdown.ai/docs/security)).

**Alternative: `react-markdown` + `remark-gfm`.** It's safe by default (it escapes or ignores HTML; don't add
`rehype-raw` for model output; keep `defaultUrlTransform`; add `rehype-sanitize` *last* if you use plugins)
([react-markdown readme](https://www.npmjs.com/package/react-markdown)). Run `remend` on the buffer before each
render to avoid broken partial markup. TanStack also documents an AI-streaming markdown guide
([TanStack Markdown](https://tanstack.com/markdown/latest/docs/guides/ai-streaming)) **[not evaluated]**.

**Avoiding flicker and jank:**
1. Split the message into blocks (paragraphs, tables, code) and memoize completed blocks. Only the last block
   re-parses on each delta (Streamdown does this internally per its 1.6 notes).
2. Batch deltas: append to a ref and flush to state once per animation frame, not per SSE chunk.
3. Hold tables until the header separator row (`|---|`) has arrived, then render rows as they complete. Remend
   handles the inline marks.
4. Render cards from typed events, never from half-parsed model JSON.
5. Reserve space: fixed-height skeletons for cards (`tool input-available`) so text below doesn't jump.

**Optional component kit:** Vercel **AI Elements** (shadcn-based: Message, Response, Reasoning, Chain of
Thought, Tool, Confirmation, Inline Citation, Sources, Suggestion) ([Vercel blog](https://vercel.com/blog/introducing-ai-elements),
[shadcn listing](https://ui.shadcn.com/docs/ai-elements)). It's built for the AI SDK and Tailwind/shadcn. Our app uses
its own CSS and SSE, so treat it as a reference design to copy patterns from rather than a dependency
**[fit not verified]**.

---

## 7. The 15 highest-impact changes, ranked

1. **Render Markdown with Streamdown, using hardened settings.** This fixes the "raw" complaint at once (bold, lists and tables instead of literal `** # |`).
2. **Answer-first system-prompt contract** (one-line bolded answer, ≤3 short sections, tables for 3+ comparable rows). NN/g: concise, scannable, inverted pyramid.
3. **Inline approval card (Approve / Edit / Reject) instead of a link to `/inbox`.** It removes a page hop for the most important action and matches the Copilot and AI SDK approval patterns.
4. **Live step list replacing the single status line, auto-collapsed to "✓ N steps · Xs".** Users see progress without clutter (Linear transparency, ChatGPT research sidebar).
5. **Instant acknowledgement (<100 ms shell + first `step` before the model call).** This is the cheapest perceived-speed win: "silence leads to uncertainty".
6. **Typed `source` events + inline `[n]` markers + source chips linking to Hub records and file pages.** This builds trust and enforces our "quote the source" rule.
7. **Record cards for Hub entities (draws, bills, COs, files) rendered from tool results.** Dense facts become scannable, and the server guarantees the numbers aren't hallucinated.
8. **Locale-aware money and number formatting with tabular numerals in the client.** Bilingual users read money correctly, and the columns align.
9. **Flag callout pinned at the top** (notice deadlines, LDs, pay-when-paid, Needs input). This is a CLAUDE.md requirement, and the most costly misses are deadlines.
10. **Follow-up suggestion chips (2 to 3) + context starters in the empty state.** Progressive disclosure, and phone users don't have to type.
11. **Smart auto-scroll (follow only at bottom, "↓ New" pill) + rAF-batched deltas.** Stops the panel from fighting the reader and stops the jitter.
12. **Mobile sheet layout:** dvh, safe-area, 44 px targets, no inner-scrolling cards, tables that stack. Many users are supers on phones.
13. **Accessibility pass:** one polite live region ("Response ready"), `<article>` + hidden heading per message, focus stays in the input, reduced motion. It fixes a gap even claude.ai has.
14. **Result card with Undo after an approved change** (time-boxed). Makes approving feel safe (Notion's "always undo").
15. **Message actions: Copy (as clean text/Markdown), Retry, and "Open as document" for long outputs.** Artifact/canvas-style handoff for long drafts like CO letters, which should still end with "DRAFT — review before sending".

---

### Open questions / not verified
- Exact claude.ai tool-step and file-card UI behavior, and ChatGPT's "Thought for N s" label: I found no
  official docs. They're described from general knowledge and marked **[unverified]**.
- AI SDK `output-denied` state name: it came from search summaries, not the fetched page.
- Streamdown `allowedLinkPrefixes` behavior: the docs say blocked links are rewritten to `defaultOrigin`,
  but their example shows "[blocked]". Test this in our version.
- Perplexity Steps tab and Intercom Fin in-widget citations: confirmed only by third-party sources or snippets.
