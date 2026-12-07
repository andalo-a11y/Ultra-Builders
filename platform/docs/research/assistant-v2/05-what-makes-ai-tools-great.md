# 05 — What makes AI assistants genuinely good to use (Dec 2026)

Purpose: set the quality bar for the Ultra Builders platform assistant v2. The audience is small remodelers and custom-home builders: owner, office manager, superintendents, and in limited form clients and subs, often on phones.
Method: web research on 2026-12-07 covering vendor docs, engineering blogs, independent studies, reviews and forum threads. Tags: **[V]** vendor claim, **[I]** independent study or review, **[A]** anecdotal (forums, single reviewers). **[unverified]** means I saw only a search snippet or secondary summary, not the primary page.

---

## 0. Headline findings

1. **Being right about the user's own data matters more than eloquence.** Every product users trust (Claude, Glean, Fin, Harvey-class legal tools) grounds its answers in sources the user can check. Every product users drop names hallucination and confident wrong answers as the reason (M365 Copilot, AI search engines).
2. **Context beats a chat box.** Embedded assistants get used when they already know what the user is looking at and finish the job with one tap. A blank chat panel is ignored.
3. **Constant confirmations are a security bug, not a safety feature.** Anthropic reports that users approve 93–97% of prompts [V]. Allow reads and drafts freely, and save approval for actions that are irreversible or leave the company.
4. **Memory has to be visible, scoped and editable**, or it erodes trust.
5. **The best teams test continuously against real traffic** (Shopify, Intercom) and do arithmetic in code, never in the model.

---

## 1. What users praise and what they complain about

### Praised (with evidence)

| Quality | Evidence |
|---|---|
| **Grounding / checkable sources** | Glean reviewers praise "permissions-aware" answers pulled from where the data lives (G2 4.7/5) [I/A] https://g2.com/products/glean-technologies-glean/reviews. Stanford found legal RAG tools hallucinate less than general chatbots, but still 17–34% of the time [I] https://hai.stanford.edu/news/ai-trial-legal-models-hallucinate-1-out-6-queries |
| **Precision over volume** | Cursor Tab retrained to make 21% fewer suggestions with a 28% higher accept rate, rewarding acceptance and penalizing unaccepted suggestions [V] https://cursor.com/blog/tab-rl. **Fewer, better interruptions** win. |
| **Speed / low latency** | Inline features must feel instant. Secondary write-ups put the threshold for code completion at ~100 ms [unverified] https://www.zenml.io/llmops-database/online-reinforcement-learning-for-code-completion-at-scale |
| **Ability to act (with a good brief)** | Cowork reviewers say people who "learn to brief and verify get the hours back" and that chatbot-style use gives mediocre results [A] https://fast.io/resources/claude-cowork-review-2026/ ; https://www.lowcode.agency/blog/claude-cowork-review |
| **Resolution, not conversation** | Fin is sold on outcomes: a reported 67% (Mar 2026) to 76% average resolution rate, 85% for the top 10 teams [V] https://fin.ai/_md/benchmarks.md. The metric definition changed in July 2026, so the numbers are not comparable over time https://www.intercom.com/help/en/articles/15599377-update-to-fin-performance-metrics |
| **Transparent memory** | Claude memory is project-scoped and can be viewed, edited and deleted; incognito is available to all users [V] https://www.anthropic.com/news/memory |

### Complaints (with evidence)

- **Confidently wrong answers.** The Tow Center found 8 AI search tools gave wrong answers to more than 60% of citation queries. ChatGPT hedged 15 times in 200 responses and never declined [I] https://www.cjr.org/tow_center/we-compared-eight-ai-search-engines-theyre-all-bad-at-citing-news.php. Paid tiers were more confidently wrong.
- **Hallucinations, poor memory and weak reasoning lead to abandonment.** Reports say Copilot's paid share among US enterprise users fell from 18.8% to 11.5% (Jul 2025 to Jan 2026, Recon Analytics via press) [unverified/A] https://www.channelnews.com.au/users-deliver-brutal-verdict-on-copilot-as-microsoft-admits-its-a-flop/. Gartner's 2025 survey: "large-scale adoption remains uncertain" (abstract) https://www.gartner.com/en/documents/6548002. Microsoft's own target is 3 days/week of use per licensed user, which shows that habitual use is the hard part https://learn.microsoft.com/microsoft-365/admin/adoption/ai-adoption-score
- **Slowness of autonomous agents.** In tests, ChatGPT agent was "not faster than a human" and took ~50 minutes for an Etsy lamp search; NN/g noted it started without asking clarifying questions [I/A] https://www.nngroup.com/articles/impressions-chatgpt-agent/ ; https://www.androidauthority.com/chatgpt-agent-review-3583538/
- **Sycophancy.** OpenAI's GPT-4o rollback postmortem says thumbs-up feedback and memory can push the model toward agreeable answers [V] https://openai.com/index/sycophancy-in-gpt-4o/. A builder needs an assistant that says "this CO is over budget", not "great idea!"
- **Memory regressions and lost project context.** ChatGPT forum threads (2026) report projects that "become difficult to continue without extensive reconstruction" [A] https://community.openai.com/t/regression-in-user-controlled-memory-and-instruction-adherence-after-the-june-2026-rollout/1391057
- **Permission fatigue.** Anthropic: users approve ~93% (research page) or 97% (later blog) of Claude Code prompts. Auto mode replaced most prompts with a classifier and became the default on Aug 14, 2026 [V] https://www.anthropic.com/engineering/claude-code-auto-mode ; https://claude.com/blog/auto-mode-default-in-claude-code
- **Inconsistency and slow answers in enterprise search.** Glean reviewers report slow answers, different responses to the same prompt, and a "tricky setup / unexpected data disclosure" review [A] https://www.gartner.com/reviews/market/enterprise-search-engines/vendor/glean
- **Security of agents that act.** A Cowork file-exfiltration vulnerability was disclosed three days after launch (PromptArmor, via reviews) [unverified] https://fast.io/resources/claude-cowork-review-2026/

---

## 2. Embedded assistants used daily vs ignored

Patterns from the strongest embedded products (Shopify Sidekick, Notion AI, Procore Helix/Assist, Fin, Cursor) contrasted with M365 Copilot's adoption problems:

1. **Page and record awareness.** NN/g: a good in-product bot states its capabilities, offers relevant starter prompts, and signals that it knows what the user is viewing [I] https://nngroup.com/articles/designing-ai-study-guide. Cursor works on the open file and Procore's RFI agent works from the RFI and project documents [V] https://www.businesswire.com/news/home/20251015796723/en/. On a job page, the assistant should already have the job, phase, open COs, budget versus actual, and today's log.
2. **One-tap actions with a preview, not prose.** The output should be a draft record (RFI, CO, daily log, client update) with a Confirm button. JobTread's AI daily-log summaries turn several logs into one shareable update [V] https://www.jobtread.com/product-updates/2025-12-18-ai-daily-log-summaries ; Buildertrend's "AI Client Updates" does the same for client communication [V, secondary] https://www.usecarly.com/blog/best-ai-automation-tools-buildertrend/
3. **Entry points in the work, not only a global chat.** Place inline "Summarize / Draft CO / Explain variance" buttons where the data lives, alongside a global assistant. Cursor's Tab (inline) is used more often than its chat panel. Notion places AI in blocks, pages and agents.
4. **Suggested prompts that are specific and personalized.** NN/g says they must be relevant to the task and the user's experience level [I]. Generic examples ("Ask me anything") get ignored.
5. **Remember company rules.** Notion's agent uses a user-designated instructions page, which reviewers call its main differentiator [A] https://www.eesel.ai/blog/notion-ai-review. Fin is configured with "guidance" and "procedures".
6. **Simple architecture that scales.** Shopify went from about 20 to more than 50 tools and saw quality degrade ("death by a thousand instructions"). They fixed it with *just-in-time instructions* returned inside tool results and stayed single-agent [V] https://shopify.engineering/building-production-ready-agentic-systems
7. **Open the data to outside AIs as well.** JobTread shipped an MCP "AI Connector" (Apr 2026) so contractors can use Claude or ChatGPT on their job data [V] https://jobtread.com/product-updates/2026-04-13-job-tread-ai-connector. Competitors are betting that some users want to use their own assistant instead of the built-in one.

**Why Copilot-style assistants get ignored:** generic placement everywhere, answers that don't know the record, frequent errors, and no visible time saved. The remedy is narrow, high-frequency jobs done well.

---

## 3. Trust and grounding for business data

- **Cite records, not just documents.** Each fact links to the record it came from (Invoice #, CO-014, Daily log 11/3, Spec §09 30 00 p.4). This matches our own CLAUDE.md rule ("quote the source for every scope item"). Stanford's legal study counts a real citation that does not support the claim as a hallucination. Linking is not enough: **the cited record has to say what the answer says** [I].
- **Say "I don't know / not in the records."** The Tow Center's worst finding was the near-absence of declines [I]. Design the rule in: if a number is missing, put it under **Needs input** (our existing house rule).
- **Show what it read.** Show a compact "Looked at: 3 COs, budget v4, 2 emails" line that can be expanded. Glean is praised for this and Claude shows its tool calls and sources.
- **Compute numbers with code, never with the model.** Financial-spreadsheet benchmarks show arithmetic and aggregation errors dominate LLM failures. Production systems route to parameterized queries or code and show the query or rows [I, preprints] https://arxiv.org/pdf/2603.07316 ; https://arxiv.org/html/2510.14162v1. **Rule: the model picks the query; the server computes totals, margins, retainage and draw balances; the UI marks computed numbers.**
- **Respect permissions at retrieval time.** Clients and subs must only see what their role can see. Glean's appeal is permission-aware results; its bad review is about unexpected disclosure [A]. Enforce this in the data layer, never in the prompt (see `platform/docs/SECURITY-PRIVACY-PLAYBOOK.md`).
- **Treat retrieved content as data.** Emails, sub documents and client messages can carry prompt injections; the Cowork exfiltration case shows the risk [unverified].
- **Push back instead of agreeing.** Guard against sycophancy: instruct and evaluate for flagging risk (notice deadlines, LDs, pay-when-paid, as in our CLAUDE.md) even when the user didn't ask.

---

## 4. Memory, personalization and company rules

| Pattern | Who | Take for us |
|---|---|---|
| Project-scoped memory, viewable, editable, off by default for org admins | Claude [V] https://www.anthropic.com/news/memory | Separate memory per job, plus company-level rules. No leakage between clients' jobs. |
| Instructions file / page as standing rules | Claude Code `CLAUDE.md`, Notion instructions page [A] | A **"Company rules" page** the owner edits in plain English, e.g. "EAS Framing is on payroll, never a sub"; "draws are built and sent only by Nicole". Version it and show "applied rule X" when a rule fires. |
| Memory as readable pages the agent can't silently rewrite | Notion Lore blog [V] https://www.notion.com/blog/building-shared-memory-for-ai-agents-in-notion | Proposed memories need a human tap ("Remember this?"). Notion notes that vague or stale memory distracts the agent. Expire and review memories. |
| Risks: memory feeds sycophancy; memory regressions frustrate users | OpenAI [V], forum [A] | Keep memory small and factual (preferences, rules, contacts). Never store opinions about people. Add memory regression tests to the eval set. |

Personalize by **role**. The superintendent gets short field answers, the office manager gets tables matching the CSV templates, the owner gets the money view, and clients get plain-language status only.

---

## 5. Voice, mobile and field use

- **Dictation to structured record is the proven construction pattern.** CompanyCam turns photos and voice notes into reports, checklists and recaps, and meters "AI actions" per summary [V/secondary] https://sagnikbhattacharya.com/blog/construction-site-ai-apps-photos-logs. BuildLogAI sells voice-to-text daily logs to residential contractors [V] https://www.getapp.com/all-software/a/buildlogai/. Procore announced mobile Assist [V].
- **Live camera assistants impress but still make things up.** Gemini Live can identify a tool in a toolbox, but a reviewer found it "can also blatantly lie, and quite confidently" [I/A] https://digitaltrends.com/cool-tech/i-tried-the-world-understanding-avatar-of-gemini-live-it-was-shocking ; https://blog.google/products/gemini/gemini-live-updates-august-2025/. For us, **photos should become drafts that a person confirms**, not autonomous facts (e.g. "possible water damage at north wall — confirm?").
- **Field realities [inference, unverified by user research here]:** gloves, glare, noise and bad signal. The phone UI needs a big push-to-talk button, an offline queue that syncs later, short answers first with detail on tap, a photo-plus-voice-note "capture" flow that files to the right job, and spoken confirmation of what was saved ("Logged 4 framers, rain delay 2 h, Job: Smith Remodel").
- **Photo to action:** a photo of a delivery ticket becomes a material received entry; a photo of a damaged item becomes a draft CO, back-charge or punch item. Each shows a preview card with the job, cost code and amount marked "needs input" when not read with confidence.

---

## 6. Evaluation: how good teams test continuously

- **Start with error analysis, not metrics.** Read real traces, label failures, and build a failure taxonomy. Hamel Husain and Shreya Shankar report that 60–80% of their project time goes to error analysis and evals, and that a 100% pass rate means the tests are too easy [I] https://hamel.dev/blog/posts/evals-faq/ ; https://www.simonwillison.net/2025/Jul/3/faqs-about-ai-evals
- **Ground-truth sets from production, not static goldens.** Shopify samples real merchant conversations, has experts label them (safety, goal fulfillment, grounding, sentiment), and keeps growing the set. Their LLM-judge agreement with humans rose from 0.02 to 0.61 against a human-human ceiling of 0.69. They test the judge by randomly swapping in a human grader and checking whether observers notice [V/secondary, unverified exact metric] https://shopify.engineering/building-production-ready-agentic-systems ; https://www.zenml.io/llmops-database/building-and-evaluating-sidekick-a-production-agent-for-e-commerce-merchants
- **Code graders first, LLM judges second, humans to calibrate.** Anthropic's guide covers task-based evals with grading logic, run on every change to avoid "reactive debugging" [V] https://anthropic.com/engineering/demystifying-evals-for-ai-agents. Evaluate tools as well as prompts [V] https://anthropic.com/engineering/writing-tools-for-agents
- **Outcome metrics in production.** Track resolution or acceptance rate (Fin, Cursor), thumbs, edits made to drafts before saving, and abandonment. A caution from Fin's community: "resolved" can hide users who come back through another channel [A] https://community.intercom.com/ai-insights-115/does-anyone-track-whether-customers-come-back-on-a-different-channel-after-fin-marks-a-conversation-resolved-15290
- **Suggested eval set for us (v1, ~150 cases):** (a) number questions with exact answers computed from seeded test data (code-graded); (b) "not in records" questions where the correct answer is to decline; (c) role and permission leakage (client asks about another job or about subs' costs, which must fail closed); (d) company rules (EAS Framing never shown as a sub; a draw is never sent by the assistant); (e) risk-flag detection on contract excerpts (notice, LDs, pay-when-paid, no-damage-for-delay, waiver); (f) voice-transcript-to-daily-log extraction; (g) prompt injection in an inbound email. Run them on every prompt, model or tool change and block release on regressions.
- **Costs.** Agentic tasks use far more tokens than chat; reviewers note Cowork tasks "consume far more usage" [A]. CompanyCam meters AI actions, which shows vendors price per action [V/secondary]. Practical levers: prompt caching (Shopify credits its static core prompt with JIT instructions for better caching [secondary]), small and fast models for classification and extraction, the large model only for drafting and reasoning, and a nightly eval run instead of a per-commit full suite. **No specific dollar figures were verified for this doc. Model pricing goes under "Needs input"** and should be read from current provider docs.

---

## 7. Feature bar: what ours needs to feel as good as Claude

### Must-have now (v2 launch)
1. **Record-grounded answers with tappable citations** to the job, CO, invoice, log or spec page. *Why:* grounding is the top praised quality and hallucination is the top reason users abandon assistants (Copilot, Tow Center).
2. **Numbers computed by server code, never by the model**, and marked as computed. *Why:* arithmetic is the dominant LLM failure on financial tables. One wrong draw balance destroys trust with an owner.
3. **"Not in the records" / Needs input behavior** instead of guessing. *Why:* the Tow Center found confident errors without hedging. This is already a house rule.
4. **Context awareness:** the assistant opens knowing the current job, record and user role. *Why:* NN/g, and it is the main difference between assistants used daily and those ignored.
5. **Role and permission enforcement in the data layer** (owner, office, super, client, sub). *Why:* Glean's worst reviews are about disclosure; clients and subs are in our user base.
6. **Draft-then-confirm actions** (daily log, RFI, CO draft, client update, email draft) as preview cards with one-tap confirm. Allow reads and drafts freely; require confirmation only to send, post, delete or move money. *Why:* acting is the value, and Claude Code's 93–97% approval data shows blanket prompts are noise.
7. **Company rules page** (owner-editable, versioned, injected every turn, "rule applied" shown). *Why:* Notion and CLAUDE.md show standing rules are the differentiator. We already have real rules (EAS payroll, draw authority).
8. **Mobile voice capture:** push-to-talk on any screen to produce a structured draft, with a short spoken or text confirmation. *Why:* supers are on phones and voice-to-log is the proven construction use case (CompanyCam, BuildLogAI).
9. **Risk flags first** (notice deadlines, LDs, pay-when-paid, no-damage-for-delay, waivers) and pushback against sycophancy. *Why:* flags are a house rule and a lesson from the GPT-4o sycophancy rollback.
10. **Eval suite v1 plus release gate** (section 6 list). *Why:* the gate is the only way to stop regressions as prompts and models change (Shopify, Anthropic).
11. **Short-first, role-shaped formatting**, with tables in the CSV template column order. *Why:* users complain about verbose answers, and paste-ready output is our workflow.

### Next (v2.x)
12. **Photo to draft action** (delivery ticket, damage, punch item), with low-confidence fields marked. *Why:* this is high-value on the job site, but vision is still confidently wrong at times, so a person must confirm.
13. **"What I looked at" panel** and transparency for each answer. *Why:* it builds trust and helps debugging.
14. **Job-scoped memory with "Remember this?" consent**, plus a view and edit screen. *Why:* Claude's model of memory, while avoiding ChatGPT's memory complaints.
15. **Contextual suggested prompts per page and role** (e.g. on a CO: "Draft cover letter to owner", "Check notice deadline"). *Why:* NN/g; this is how users discover features.
16. **Offline capture queue** and sync. *Why:* signal at job sites (inference).
17. **Production feedback loop:** sample real conversations weekly, label them, grow the ground-truth set, and calibrate an LLM judge. *Why:* Shopify's flywheel.
18. **Just-in-time tool instructions** and single-agent architecture as tools grow. *Why:* Shopify's "death by a thousand instructions."

### Later
19. **Proactive nudges** (e.g. "CO-012 notice window closes Friday", "budget line 06 at 92%"), few and high-precision, measured by acceptance. *Why:* Cursor shows fewer, better suggestions win, and noisy proactivity gets muted.
20. **Background or multi-step agents** (month-end closeout packet, lien-waiver audit) with progress and resumability. *Why:* Cowork-style work is valuable but slow and costly, so add it once the basics are trusted.
21. **MCP / external AI connector** so owners can use Claude or ChatGPT on their platform data. *Why:* JobTread shipped this. It must meet the same permission model.
22. **Client- and sub-facing assistant** (status Q&A, document requests) with strict scope. *Why:* this is Fin-style deflection, but the exposure risk is highest, so ship it last.
23. **Live camera / real-time voice conversation.** *Why:* impressive demos, but accuracy in the field is unproven (Gemini Live reviews).

---

### Needs input
- Model and provider pricing and per-action cost targets. They were not verified here, so pull them from current provider docs.
- Field usability assumptions (offline, gloves, noise) should be validated with 3–5 superintendents.
- Several statistics come from secondary write-ups. Confirm against the primary pages before quoting them externally: the Copilot share decline, Shopify's kappa values, and the ~100 ms latency threshold.
