# Assistant v2 — Actions with in-chat approval (research + recommended design)

Researched 2026-12-07. Sources are linked inline. **[unverified]** marks claims that come only from third-party write-ups, forum posts, vendor marketing or announcements I could not confirm in official docs. Vendor features change monthly, so re-check before quoting any of them to customers.

Where we start: `supabase/functions/assistant/agent.ts` has one generic write tool, `suggest_change` (op `merge` / `set` / `delete` on any Hub record). It files a row in the suggestions inbox (`0011_assistant.sql`), an owner/admin approves it on a separate page, and the write fails as `stale` if the record changed in the meantime. This keeps the useful parts (versions, stale check, history tagged "approved assistant suggestion") and replaces the generic tool and the separate page.

---

## 1. Patterns for proposing changes

**Approval is now standard for writes. Reads go through without it.**
- Microsoft 365 Copilot asks once before connecting to a plugin. After that, reads (GET) run without asking, and every other operation "prompt[s] the user, showing the data to be sent." Developers mark side-effecting operations with `x-openai-isConsequential: true`, or MCP `readOnlyHint`, and can set the confirmation text ([MS Learn](https://learn.microsoft.com/en-us/microsoft-365-copilot/extensibility/api-plugin-confirmation-prompts)).
- Copilot Studio is adding per-tool approval gates with **Approve / Approve for this session / Deny**, shown in the channel the agent runs in. The Message Center entry still says "in development" ([RM570434](https://mc.merill.net/message/RM570434), [Neowin](https://www.neowin.net/news/copilot-studio-to-add-the-ability-to-require-human-approval-for-ai-agent-actions/)) **[unverified GA]**.
- Workato, Amazon Bedrock Agents and Glean offer per-action "require user confirmation." The prompt shows the action and its parameter values, and the user approves or denies. Glean requires confirmation for write actions by default ([Workato](https://docs.workato.com/en/agentic/skills/user-confirmation.html), [Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/agents-userconfirmation.html), [Glean](https://docs.glean.com/administration/actions/managing-actions/run-without-user-confirmation)).
- In HubSpot Breeze, approval is on by default for user-started agents, with a "Review before running this tool" toggle for CRM writes. Agents that start automatically skip approval ([MIT AI Agent Index](https://aiagentindex.mit.edu/2025/breeze-agents), [HubSpot KB "Needs approval" status](https://knowledge.hubspot.com/ai/review-agent-output)) **[partly unverified: community/third-party]**.

**One card per change vs. a batched plan.**
- **Shopify Sidekick uses the batched model.** Drafts collect in one "store changes" card that lists each type of change, its count, and whether you have reviewed it. You must review each type before publishing. A draft set holds at most 50 changes and expires after 10 days. **Published changes can't be undone automatically.** Fields Sidekick filled in are highlighted in purple before you save ([Shopify Help](https://help.shopify.com/en/manual/shopify-admin/productivity-tools/sidekick/features), [best practices](https://help.shopify.com/en/manual/ai-powered-tools/best-practices)).
- Notion uses inline track-changes: agent edits show as a blue overlay you can show or hide. The MCP tools can propose edits without applying them. Notion says "you can always undo any changes made by your Notion Agent" ([Notion Agent help](https://www.notion.com/en-gb/help/notion-agent), [Notion MCP comments/suggested edits](https://developers.notion.com/guides/mcp/tools-comments)). Version history reportedly attributes changes to the agent ([third-party](https://matthiasfrank.de/en/notion-updates/ai-agent-now-reads-version-history/)) **[unverified]**.
- Intercom's guidance for Fin: "Confirm once, clearly, immediately before the action that can't be easily reversed." Steps that only read data need no confirmation ([Intercom](https://www.intercom.com/help/en/articles/13459811-how-to-write-instructions-in-fin-procedures)).

**What this means for us.** Use one card per change as the unit, because each card must be approvable, editable and undoable on its own. When the assistant proposes more than one change in a turn, group the cards under a **plan header** ("4 changes to Maple St schedule") with "Approve all", an unchecked box for each item to skip it, and each card expandable. Follow Shopify: cap a batch (we use 25), and expire pending cards (we use 7 days). Follow Intercom: ask once per change, not once per field.

**Showing the change.**
- Updates: show a field-level diff (old struck through → new), and only the fields that change.
- Creates: show the full record with the fields the assistant filled in highlighted (Shopify's purple-highlight idea).
- Schedule moves: show a mini timeline before and after, including the phases that shift downstream.

**Edit before approving.** "Edit" opens the app's normal typed form, pre-filled with the proposal, inside the card. Approving runs what the person sees. The assistant cannot rewrite the payload after the person has opened it.

**Undo.** Shopify cannot undo published changes, while Notion can always undo. Our writes go through history-recording database functions, so we can offer a real undo:
- An **Undo** button on the "Done" card for 15 minutes. It runs the inverse operation through the same function and logs it in history as an undo.
- After that, the change is reverted from the record's history like any other edit.

**Audit wording.** Store the approver (who acted), the proposer ("Assistant, in Nicole's chat"), and the trigger (the message, plus any file or email it read). In the Hub history this reads: *"Moved 'Framing' to Mar 3–14 — Nicole Ramos, approved an Assistant suggestion (chat 12/07, from 'Plans_RevC.pdf')."* Linear separates the human owner from the agent "delegate" ([Linear docs](https://linear.app/docs/assigning-issues)). Palo Alto's reading of OWASP calls for "full audit trails of tool invocation chains" ([PANW](https://www.paloaltonetworks.com/blog/?p=349925)).

## 2. How actions are defined: typed vs. generic

**Industry practice.**
- Most platforms define one action per business operation, each with typed parameters: Procore's legacy Agent Builder had actions like "Create a Project RFI" ([Procore](https://support.procore.com/products/online/user-guide/project-level/agent-builder/faq/what-actions-are-available-in-agent-builder)), as do Agentforce custom actions on Flow/Apex and Copilot API plugin operations.
- Anthropic's tool-design guidance favors fewer, well-named, namespaced tools built around tasks, not raw API endpoints. It allows several operations to sit behind one tool where they belong together ([Anthropic Engineering](https://anthropic.com/engineering/writing-tools-for-agents)).
- The MCP and ChatGPT Apps SDK ask for `readOnlyHint`, `destructiveHint` and `openWorldHint` to be declared on every tool, and the hosts use them to decide when to confirm ([Apps SDK](https://developers.openai.com/apps-sdk/plan/tools), [MCP blog](https://blog.modelcontextprotocol.io/posts/2026-03-16-tool-annotations/)). Developers report that ChatGPT's behavior across platforms is inconsistent ([forum](https://community.openai.com/t/android-chatgpt-blocks-apps-sdk-widget-app-destructive-tool-before-mcp-while-web-ios-show-confirmation-modal-and-work/1380943)) **[unverified]**.

**Tradeoffs.**

| | Typed action per object (e.g. `schedule.move_phase`) | Generic `write_record(path, op, fields)` |
|---|---|---|
| Validation | JSON schema plus the same checks as the UI form | Must re-derive rules per path; easy to miss one |
| Card rendering | One purpose-built card per action | Generic JSON diff, hard to read |
| Risk tiering | Per action (delete vs create) | Per op only |
| Injection blast radius | Limited to the declared fields | Any field of any record, including money and status |
| Model accuracy | Higher: clear names and enums | Lower: must know internal paths |
| Cost to add | One schema, one card and one mapping per action | Free |

**Recommendation.** Retire `suggest_change` for v2. Expose about 12 typed **propose_*** tools. Each maps 1:1 to an existing history-recording database write function. The model only *proposes*; it never holds a tool that writes directly. A tool call creates a `proposal` row on the server, and the client renders the card from that row, not from model text. Each action declares `{tier, money:boolean, undo:inverse_fn}` in a server-side registry.

## 3. Permission model

- **Act as the user, never as a service account.**
  - Procore: AI "strictly adhere[s] to your existing Procore permissions." The user running an agent needs permission in every tool it touches ([Procore](https://support.procore.com/products/online/user-guide/project-level/agent-builder/about-agent-builder)).
  - Notion: the agent "has the same permissions you do."
  - Agentforce: agents act as a "running user." Salesforce recommends keeping actions in the user's context and saving system context for narrow, reviewed cases ([Salesforce blog](https://www.salesforce.com/blog/best-practices-for-secure-agentforce-implementation/), [Trailhead](https://trailhead.salesforce.com/content/learn/modules/trusted-agentic-ai/explore-agentforce-guardrails-and-trust-patterns)) **[partly community sources]**.
  - OWASP LLM06: enforce authorization in downstream systems, not in the model, and grant minimal tools and permissions ([OWASP LLM06](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/)).
  - Claude Code: permission rules are enforced by the harness, not the model. Deny beats ask beats allow, and deny holds in every mode ([Claude Code permissions](https://code.claude.com/docs/en/permissions)).
- **What that means for us:**
  - The proposal is created and executed with the user's login token, so row-level security and our database functions decide.
  - The tool list itself is filtered by role. A user who cannot see money never receives the money tools, so the model cannot even propose those changes.
  - Permission is re-checked when the person clicks Approve.
- **Who approves.** The owner's rule is that every change is approved on a card. The approver is the chat user, if they could make that edit themselves in the UI. If they could not (for example a field user filing into a folder they can't write to), the card says "Send to owner for approval" and goes to the existing inbox. Approving never grants anyone more access than they already have.
- **Tiers:**
  - **T1 (normal card):** creates and edits of non-money records.
  - **T2 (extra confirmation):** a second step showing a red summary and requiring the item count to be typed or ticked. Applies to:
    - any delete or void;
    - schedule moves that push 5 or more downstream phases, or move a date past the contract completion date or a milestone;
    - any money record;
    - batches of more than 10;
    - anything proposed while untrusted content (a file or email) was in the assistant's context.
  - **T3 (never):** build, edit or send draws; send anything outside the company (email, RFI *send*, portal publish); change users, roles or company settings; delete documents; change waiver or lien status. "Approve for this session" (Copilot Studio style) is not offered for T2.

## 4. Prompt-injection defenses for content from files and email

The threat is well documented:
- **The "lethal trifecta":** private data + untrusted content + a way to communicate externally lets an attacker exfiltrate data ([Willison](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)).
- **Meta's "Agents Rule of Two":** within one session an agent should have at most two of: processing untrusted input, access to sensitive data, and changing state or communicating externally. If it has all three, a human must be in the loop ([Meta AI](https://ai.meta.com/blog/practical-ai-agent-security/), [Willison summary](https://simonwillison.net/2025/Nov/2/new-prompt-injection-papers/)) **[exact wording of the 3rd property not re-verified]**.
- **OWASP Agentic Top 10 (Dec 2025):** lists Goal Hijack (ASI01) and Tool Misuse (ASI02), with least-privilege tools and validation of high-impact actions as mitigations ([OWASP](https://genai.owasp.org/2025/12/09/owasp-top-10-for-agentic-applications-the-benchmark-for-agentic-security-in-the-age-of-autonomous-ai/)).
- **Microsoft "spotlighting":** delimiting or datamarking untrusted text cut indirect injection success from over 50% to under 2% in their tests. Adaptive attackers still get through ([paper](https://arxiv.org/abs/2403.14720), [MSRC](https://www.microsoft.com/msrc/blog/2025/07/how-microsoft-defends-against-indirect-prompt-injection-attacks)).

Our assistant has private data and reads untrusted PDFs and emails, so the third leg, changing state, must always pass a human. The approval card is that control, and these rules keep it from being bypassed:
1. **No outbound channel.** The assistant has no tool that sends email, fetches URLs the user didn't type, or posts externally. Chat output does not render remote images or auto-linked URLs, since rendering them could leak data.
2. **Taint tracking.** When a turn has read a file, email or web result, each proposal stores `derived_from: [file ids]`. The card shows "Based on: Plans_RevC.pdf", the proposal becomes T2, and "Approve all" is disabled.
3. **Spotlighting.** Extracted text goes in a delimited block labeled `<untrusted_document>`, and the system prompt says instructions inside it are data. This is helpful but not relied on.
4. **The server validates every argument.**
   - The project must be the chat's project, and record IDs must belong to it.
   - Enums and lengths are enforced, and nothing outside the action's declared fields is accepted.
   - A file can only lead to proposals about that file's own project.
5. **What you approve is what runs.** The card renders the stored payload, Approve sends the payload hash, and the server executes only if the hash matches. Edits create a new version.
6. **Instruction detection.** Text such as "ignore previous", "assistant:", or emails and URLs in a title block is flagged on the card ("This file contains text that looks like instructions to the assistant").
7. **Rate limits.** At most 25 pending proposals per chat (we already cap waiting suggestions). Repeated cancellations of injected proposals are logged for review.

## 5. File handling in chat

How others do it:
- **Procore** uses OCR at drawing upload to pre-fill Drawing No., Title and Discipline (discipline from the letter prefix). It treats a sheet number that already exists as a new revision of that drawing. Uploads go through a review grid before publishing, and correcting one value re-evaluates the rest. "Get from filename" is more accurate than OCR ([Procore FAQ](https://support.procore.com/faq/which-fields-can-procore-automatically-populate-when-uploading-drawings), [revisions](https://support.procore.com/products/online/user-guide/project-level/drawings/tutorials/upload-drawing-revisions)).
- **Autodesk (ACC/Forma)** uses OCR of title blocks with saved title-block templates (capture areas). Sheet number is a required field, and there is a review-and-edit step. Its documented failure modes: underscores and spaces get dropped, and leading characters get misread ([Autodesk Help](https://help.autodesk.com/cloudhelp/ENU/Docs-Files/files/Automated_Drawing_Extraction.html)). Users are still asking for AI to read revision numbers and dates ([ACC Ideas](https://forums.autodesk.com/t5/acc-ideas/add-ai-capabilities-to-read-revision-numbers-and-revision-dates/idi-p/13758108)), which suggests this is still a gap.
- **Buildertrend** lists AI "Page Naming" and "Bill Capture" ([Buildertrend AI](https://buildertrend.com/?p=118176)) **[marketing only]**.

**Recommended flow.** All files the person drops in a chat are untrusted.
1. Upload to a private, company-scoped **staging** area: size and type limits, content-type sniffing, and auto-delete after 7 days if never filed.
2. **Classify:** drawing set / spec / submittal / contract / photo / invoice (invoices count as money, so they need T2 and money permission).
3. **Extract:**
   - Read the PDF text layer first.
   - For drawings, read the title-block region of each sheet (usually bottom right) with the vision model.
   - Fill typed fields (title, discipline, sheet no., revision, issue date). For each field, keep a confidence level and where it came from (page and snippet).
   - Check the filename and the user's instruction ("Architectural Rev C") as a cross-check. **The user's words win over OCR when they conflict, and the card shows the conflict.**
4. **Propose:** one `propose_file_document` card per file, or per set with a table of its sheets. The card shows a thumbnail, the fields (low-confidence ones highlighted), the destination folder, and "Supersedes: Rev B (A-101…A-110)" when the sheet numbers match existing records.
5. **Approve:** move the file from staging to Documents, create the document record through the database function, and mark the previous revision as superseded (reversible during the undo window).

## 6. What construction products actually ship

- **Procore.**
  - Native agents (Deep Search, Submittals, RFI, Daily Log, Contract Review) launched May 21, 2026 using Datagrid, and are sold in "Digital Coworker" packages since July 2026 ([ENR](https://www.enr.com/articles/63042-procore-releases-new-ai-agents-after-datagrid-integration), [Procore](https://www.procore.com/whats-new/procore-ai-agents-are-now-available-in-digital-coworker-packages)).
  - Procore's promise: "review, adjust and approve every RFI draft, submittal review and daily log" ([Agent Library](https://www.procore.com/ai/agents)). The same marketing also describes "Actions" that update records, so how far the approval gate reaches is unclear **[unverified]**.
  - The legacy Agent Builder asked for confirmation before creating or sending and **could not modify or delete** items. A useful precedent: start with create-only ([Procore](https://support.procore.com/products/online/user-guide/project-level/agent-builder/about-agent-builder)).
  - Groundbreak 2026 announced an Agent Marketplace and Procore AI MCP for Claude ([Procore blog](https://www.procore.com/blog/groundbreak-2026-putting-the-future-of-construction-to-work)).
- **Autodesk (ACC → Forma).**
  - Autodesk Assistant is mainly retrieval across RFIs, issues and documents.
  - Writes are AI-filled *forms* the user submits: an RFI from a spoken prompt, and Quick Create Issues filled from similar issues ([Jan 2026 release](https://www.autodesk.com/blogs/construction/january-2026-autodesk-construction-cloud-releases-built-for-whats-next/), [AU 2026](https://www.autodesk.com/blogs/construction/autodesk-university-2026-forma-product-highlights-across-the-construction-lifecycle/)).
  - Bid, document-search and submittal agents are in beta.
- **Buildertrend.** AI Client Updates (June 2025) drafts a weekly homeowner summary from daily logs, schedule, change orders and invoices. The builder edits it and shares it with one click. Buildertrend claims "97% time savings" ([press](https://buildertrend.com/press-releases/buildertrend-launches-ai-tool-for-97-faster-client-updates/)) **[vendor claim]**. This is the draft → edit → approve pattern again.
- **JobTread.** The AI Connector (April 2026) is an MCP server: bring your own Claude or ChatGPT, with JobTread data read and written through it ([JobTread](https://jobtread.com/product-updates/2026-04-13-job-tread-ai-connector)). JobTread also has built-in AI for budgets, formulas and forms. Its own pages contradict each other on whether AI is "built in" **[unresolved]**.
- **What works.** Drafting from data that already exists in the system (logs, RFIs, client updates), and OCR pre-fill with a review grid.
- **Complaints** (thin, mostly G2):
  - AI that is announced but not yet available, and weak AI search ([G2 Procore](https://g2.com/products/procore/reviews)).
  - Cost: packages are priced per seat or project.
  - OCR misreads that need cleanup.
  - Buildertrend's own caveat: no daily log means nothing to summarize.

  I found no independent accuracy data. Procore's "81% on ConstructBench" figure is self-reported ([Procore](https://www.procore.com/ai/benchmarks)).

## 7. Recommended design

**v1 actions** (all `propose_*`, each mapped to an existing database function):

| Action | Tier | Notes |
|---|---|---|
| `schedule.add_phase` | T1 | Dates, dependency, crew/sub |
| `schedule.move_phase` | T1, or T2 if it cascades ≥5 phases or crosses completion/milestone | Card shows before/after timeline |
| `calendar.add_event` / `calendar.add_inspection` | T1 | Inspection type, date, inspector, linked phase |
| `calendar.update_event` | T1 | |
| `punch.add_items` (batch) | T1 | Location, trade, description, photo refs |
| `punch.update_item` (status/assignee) | T1 | Closing an item = T1 with a photo, T2 without |
| `rfi.create_draft` | T1 | **Draft only**; sending stays in the UI (T3) |
| `closeout.add_item` / `closeout.update_status` | T1 | Waiver/lien status changes are T3 |
| `documents.file_upload` | T1 (T2 for contracts/money docs) | Section 5 flow |
| `documents.update_metadata` | T1 | |
| `money.*` (e.g. log a bill or cost) | T2, only for users who can see money | Off until a second phase |
| Any delete | T2 | Not offered in v1 except "remove my just-created item" via Undo |

**Never available to the assistant:** draws (build, edit, send), sending externally, users and permissions, company settings, deleting documents. For EAS Framing, the owner rule applies: it is never proposed as a sub or a bill.

**Card anatomy:**
- **Header:** verb + object + project ("Add inspection — Maple St").
- **Body:** a typed summary (create) or a diff (update), with assistant-filled fields highlighted.
- **Source chips:** the chat message, plus any file or email it came from, each with a page link.
- **Warning strip:** T2 reasons, stale record, untrusted source, low-confidence fields.
- **Buttons:** **Approve** / **Edit** / **Cancel**.
- **After approval:** the card becomes **Done ✓ · Undo (15:00) · View in Hub**.
- **Failure states:**
  - "Couldn't apply: the record changed since this was proposed — Ask assistant to redo."
  - "You don't have permission — Send to owner."

**Flow:**
1. The user asks.
2. The assistant reads records and files.
3. The assistant calls `propose_*`.
4. The server validates the call and stores a proposal: payload, payload hash, record version, tier, derived_from, expiry.
5. The chat renders the cards, grouped under a plan header if there are several.
6. Approve (T2 adds a second step) runs the database function with the user's token. The function re-checks role-based access, the version and the hash, writes history with approver, proposer and source, and returns the inverse for Undo.
7. The assistant receives only the result ("approved / edited / cancelled / failed"). It never sees an approval token, so it cannot "approve itself."

**Safety rules (checklist):**
1. The model never holds a write path; only proposals.
2. Every proposal is executed as the approver, under row-level security, with the version re-checked.
3. Tools are filtered by role, with money tools hidden by permission.
4. Taint: anything derived from a file or email becomes T2 and cannot be bulk-approved.
5. No outbound channels, and no remote rendering in chat.
6. Hash-locked payloads.
7. Pending caps and 7-day expiry.
8. Undo window plus history-based revert.
9. A full audit chain: message → tool call → proposal → decision → history row, kept under the DATA-MAP retention rules.
10. The T3 list is enforced in the server registry, not in the prompt.

Open questions for Nicole:
- Is 15 minutes the right undo window?
- Should field roles' proposals route to the owner by default?
- Should "Approve all" be allowed for punch batches that come from photos? Those are file-derived, so the default above is no.
