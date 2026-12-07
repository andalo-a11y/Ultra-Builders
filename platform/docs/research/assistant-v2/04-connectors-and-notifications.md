# 04 — Connectors (Gmail, QuickBooks, Dropbox, Drive, Calendar) and proactive notifications

Research date: 2026-12-07. Stack assumed: Next.js on Netlify, Supabase Postgres + Edge Functions, Claude via the Messages API, existing web push (VAPID, `supabase/migrations/0010_push_reminders.sql`, `supabase/functions/clock-out-reminders/`) and `pg_cron`. Items marked **(unverified)** come from forums or third-party blogs, or Google/Intuit did not state them. Check those before you budget or commit to dates.

## Flags first

- **Gmail restricted scopes come with a recurring cost and a long lead time.** `gmail.readonly`, `gmail.compose`, `gmail.modify` and `gmail.metadata` are all *Restricted* ([Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)). Because we store the data on our servers, a public app needs restricted-scope verification plus a third-party CASA security assessment, renewed every 12 months ([restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification), [Security Assessment](https://support.google.com/cloud/answer/13465431?hl=en)).
- **Google's Limited Use policy** bans selling or transferring the data, and bans human reading unless the user agrees to it for specific messages ([User Data Policy](https://developers.google.com/terms/api-services-user-data-policy)). Our privacy policy must also say we don't use Workspace data to train non-personalized AI/ML models ([Google Workspace blog, Feb 2024](https://workspace.google.com/blog/ai-and-machine-learning/api-policy-protections?hl=en)).
- **The Anthropic MCP connector is not covered by Zero Data Retention.** Its tool definitions and results are kept under the standard policy (on-disk Claude API skill, and [MCP connector docs](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector)).
- **Email content can carry prompt injection.** An email body is untrusted input that can contain instructions aimed at the assistant ([OWASP LLM01](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)). This is why "never send without a click" must be enforced in code, not left to the prompt.

---

## 1. Architecture options

| Option | How it works | Cost | Security / control | Effort | Lock-in |
|---|---|---|---|---|---|
| **A. Our own OAuth integrations as custom tools** (recommended) | Each company connects its accounts through our OAuth clients. Tokens live in Postgres (encrypted). The `assistant` Edge Function exposes typed tools such as `gmail_search`, `gmail_get_thread`, `file_attachment_to_documents` and `gmail_create_draft`. Our code runs every call. | Engineering time plus Google CASA. No per-connection fees. | Full control. Every write passes our approval gate (see `02-actions-and-approvals.md`). We decide what the model sees, and tokens never reach the model. | About 1–2 weeks per connector for a small team **(estimate)** | None |
| **B. Anthropic MCP connector** (`mcp_servers` + `mcp_toolset`, beta `mcp-client-2025-11-20`) | Claude's API calls a remote MCP server directly and runs the tools on Anthropic's side. | API tokens plus hosting a public MCP server | Limits from the docs: tool calls only, the server must be publicly reachable over HTTP, "API consumers are expected to handle the OAuth flow… and to refresh the token", and it is not ZDR-eligible ([docs](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector)). You can denylist write tools, but you can't step into a call to require human approval mid-turn. Not available on Bedrock or Vertex (on-disk `shared/platform-availability.md`). | Same OAuth work as A, plus an MCP server per service | Low (MCP is an open standard) |
| **B2. Claude Managed Agents + vaults** | Agents declare MCP servers, and a per-tenant vault holds the OAuth credentials, injected by an Anthropic-side proxy (on-disk `shared/managed-agents-tools.md`). | Beta pricing | Credentials stay out of the sandbox. MCP toolsets default to `always_ask`. | Re-platforms the assistant | Medium–high (Anthropic-only) |
| **C. Unified API / agent-auth vendors** | The vendor hosts OAuth, token refresh and webhooks, and sometimes ready-made tools or MCP. | Nango: free for 10 connections, pay-as-you-go $50/mo + $0.29/connection ([pricing](https://nango.dev/pricing)). Composio: free for 10k tool calls ([pricing](https://composio.dev/pricing)). Arcade: $25/mo + $0.01/call ([pricing](https://www.arcade.dev/pricing)). Pipedream Connect: about $99–150/mo for production, 100 users, then $2/user **(third-party, unverified)** ([Pipedream](https://pipedream.com/pricing)). Merge: $650/mo for 10 linked accounts, then $65 each ([pricing](https://merge.dev/pricing)). Paragon: quote-based, per connected user ([pricing](https://useparagon.com/pricing)). | Adds a sub-processor that holds customer Gmail/QBO tokens (a DATA-MAP and privacy-policy entry). **It does not remove Google CASA:** for restricted Gmail scopes you still register your own Google OAuth client and pass Google's security review ([Nango guide](https://nango.dev/docs/api-integrations/google-shared/google-security-review.md)). | Lowest for breadth | Medium (Nango is open source, and self-hosting is Enterprise-only). Merge's unified *accounting* model is too lossy for construction job costing **(opinion)**. |

**Recommendation for a small team: Option A.** It fits our rules: never send without a click, every write approved, per-company isolation, and an audit log. We already have the tool-calling Edge Function, Vault, `pg_cron` and web push. Only four connectors are planned, so a vendor saves little, and Google verification (the real bottleneck) is ours to do either way. **Reconsider Nango** when we pass about 5 connectors, or if the token-refresh and webhook plumbing becomes a maintenance burden. Its cost is negligible at our scale, and because it is open source, leaving it is cheap. MCP is worth revisiting once the connector supports human approval inside a call and ZDR.

---

## 2. Gmail

**Scopes** ([source](https://developers.google.com/workspace/gmail/api/auth/scopes)):

| Need | Scope | Class |
|---|---|---|
| Read job emails and attachments | `gmail.readonly` | Restricted |
| Create and update drafts (also allows sending; we block sending in code) | `gmail.compose` | Restricted |
| Change labels or archive (not needed in v1) | `gmail.modify` | Restricted |
| Create and apply labels only | `gmail.labels` | Non-sensitive |
| Send only (if we ever have a user-clicked Send in our UI) | `gmail.send` | Sensitive |

**v1 = `gmail.readonly` + `gmail.compose` (+ `gmail.labels` if we tag "Filed by Ultra").** Both restricted scopes go through a single verification and CASA. Leave `gmail.modify` out unless we need it, because adding a new restricted scope later may trigger reassessment ([source](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)).

**How "never send" works.** The model gets a `gmail_create_draft` tool and no send tool. The draft appears in the user's Gmail Drafts with a deep link, and the person clicks Send in Gmail. If we later add Send inside our app, that button calls a separate user-authenticated endpoint the model can't reach.

**Verification path** ([restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)):
- **Brand verification:** about 2–3 business days. You need a public home page, a privacy policy on the same domain, and a YouTube demo video.
- **Restricted-scope review:** "can take several weeks." The app must be a permitted type under Limited Use.
- **CASA security assessment:** required when restricted data is stored or sent through our servers. It is done by Google-approved assessors under the App Defense Alliance framework, at assurance level AL1 or AL2, and Google decides which. It must be redone every 12 months ([Security Assessment](https://support.google.com/cloud/answer/13465431?hl=en)).
  - **Cost:** about $540/yr for Tier 2 through TAC Security, and self-scan is no longer allowed **(forum, unverified)** ([thread](https://groups.google.com/g/google-apps-script-community/c/XgsHT2Fr7u8)). Tier 3 is much costlier and may be required if we request many scopes **(unverified)** ([Nango](https://nango.dev/docs/api-integrations/google-shared/google-security-review.md)).
  - **Realistic total:** about 2–4 months from submission to approval **(estimate)**.

**Ways to start before verification** ([exceptions](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification), [testing limits](https://support.google.com/cloud/answer/15549945)):
1. **Internal app in Ultra Builders' own Google Workspace.** Verification isn't needed, and only members of that Workspace org can authorize. This is ideal for dogfooding at Ultra, but it **only works if Ultra uses Google Workspace** (Needs input). It can't serve other customer companies.
2. **Testing status (External).** Up to 100 listed test users, and grants plus refresh tokens **expire after 7 days**, so users must reconnect weekly. That works for a pilot with 2–3 friendly companies, not for production.
3. **Production.** Verified plus CASA. This is the only option for self-serve multi-company use.

**Change detection: push (Gmail `watch` + Pub/Sub) vs polling** ([push guide](https://developers.google.com/workspace/gmail/api/guides/push), [sync guide](https://developers.google.com/workspace/gmail/api/guides/sync)):
- **Setup:** create a Pub/Sub topic and grant publish rights to `gmail-api-push@system.gserviceaccount.com`. Then call `users.watch` per mailbox, optionally filtered to `INBOX`.
- **Renewal:** the watch must be renewed at least every 7 days, and daily is recommended.
- **Payload:** only `{emailAddress, historyId}`. We then call `history.list` from the last stored `historyId`.
- **Limits:** at most 1 notification per second per user, and extras are dropped. Delivery can be delayed or lost, so we still need a periodic `history.list` sweep.
- **Expired history:** history is kept "at least one week". An expired `startHistoryId` returns 404, which means we run a full sync.
- **Our design:** a Pub/Sub push subscription hits a `gmail-webhook` Edge Function, which verifies the Pub/Sub OIDC token and **enqueues** the work (returns 200 fast). A worker then runs `history.list`, a job-matching classifier, and card creation. `pg_cron` renews watches daily and runs a polling sweep every 15 min as the fallback. **v0 can be polling-only** (15-min `history.list` per mailbox), with Pub/Sub added once more companies are connected.

---

## 3. QuickBooks Online

- **OAuth 2.0:** access tokens last 1 hour. Refresh tokens last 100 days, the window rolls forward each time one is used, and a new refresh token may come back on each refresh. Always store the latest one; an old token gives `invalid_grant` ([Authorization FAQ](https://developer.intuit.com/app/developer/qbo/docs/develop/authentication-and-authorization/faq)). A reported 5-year hard cap since Nov 2025 is **unverified**.
- **Scope:** `com.intuit.quickbooks.accounting`. One connection per QBO company (`realmId`).
- **Production keys:** you get them in the developer portal after completing the app profile and Intuit's production/compliance questionnaire (security, privacy policy, EULA URLs). The exact current checklist is **unverified**; check the portal. QuickBooks App Store listing is a separate, optional review.
- **API pricing (Intuit App Partner Program, since 2025):**
  - Builder tier is free with 500k "CorePlus" (data-read) credits per month. Calls past the cap are blocked, not billed.
  - Silver and above carry monthly fees.
  - Only successful 2xx calls count, and sandbox and OAuth calls are free ([Partner FAQ](https://developer.intuit.com/app/developer/qbo/docs/get-started/partner-faq), [Apideck summary](https://www.apideck.com/blog/quickbooks-api-pricing-and-the-intuit-app-partner-program)).
  - Builder should cover us at first **(estimate)**. Cache reports and use CDC rather than re-reading.
- **Rate limits:** 500 requests/min per realm, about 10 per second or concurrent per realm, and lower limits on the Batch endpoint. Over-limit calls get 429 / `ThrottleExceeded`, so back off ([limits](https://developer.intuit.com/app/developer/qbo/docs/learn/limits-and-throttles)).
- **Webhooks:**
  - Signed with HMAC-SHA256 of the raw body using the app's verifier token, in the `intuit-signature` header ([configure webhooks](https://developer.intuit.com/app/developer/qbo/docs/develop/webhooks/configure-webhooks)).
  - The payload names the entity, ID and operation (Invoice, Payment, Bill, …), not the full record. Then fetch the record or run ChangeDataCapture.
  - There is a CloudEvents format toggle. Retries escalate from 10 s up to every 6 h, and the endpoint must respond quickly (about 3 s) (per [Hookdeck guide](https://hookdeck.com/webhooks/platforms/guide-to-quickbooks-webhooks-features-and-best-practices), **partly unverified**).
  - Add a daily CDC sweep as the safety net.
  - This feeds "Draw 4 unpaid 30 days", which can also be computed nightly from A/R aging with no webhook at all.

---

## 4. Dropbox, Google Drive, Google Calendar

**Dropbox** ([webhooks](https://docs.dropboxapi.com/dropbox-api/docs/webhooks), [developer guide](https://www.dropbox.com/developers/reference/developer-guide)):
- **Scoped apps.** Read-only filing needs `files.metadata.read` (also required for webhooks) and `files.content.read`. Add `files.content.write` only if we save files into Dropbox.
- **App status:**
  - New apps start in *development* status, and production review happens only once 50 users are linked.
  - Past 50 users we have two weeks to apply for production before new links freeze.
  - No security assessment is required (forum sources say the dev cap is around 500 users, **unverified**).
- **Webhooks:**
  - Verification is a GET that echoes the `challenge` value. Notifications carry the `X-Dropbox-Signature` header (HMAC-SHA256 of the body using the app secret), and we must respond within 10 s.
  - The payload lists only account IDs, so we then call `list_folder/continue` with a stored cursor.

**Google Drive** ([scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [push](https://developers.google.com/workspace/drive/api/guides/push)):
- **Scope.** Prefer **`drive.file` (non-sensitive) + Google Picker**: the user picks the project folders or files, and we can only touch what they picked or what we created. `drive.readonly` and `drive` are restricted, which would mean a second CASA-type review.
- **Push.** `changes.watch` channels last at most 1 week and `files.watch` at most 1 day, with no automatic renewal. The body is empty, so we call `changes.list` with the page token afterwards. The endpoint must be HTTPS with a valid certificate.

**Google Calendar** ([scopes](https://developers.google.com/workspace/calendar/api/auth)):
- **Scope.** Use `calendar.events.readonly` for the morning brief, and `calendar.events.owned` or `calendar.app.created` if we create inspection or meeting events. These are *sensitive*, not restricted **(Google's Calendar page doesn't label them; confirm in the consent-screen config)**. That means a standard verification with no CASA.
- **Push.** Uses the same `events.watch` channel model as Drive, but polling for the brief is enough.

Because the Google connectors share one OAuth project, add Calendar and Drive (`drive.file`) scopes **to the same Google verification submission** as Gmail, to avoid a second review.

---

## 5. Token storage and security

- **Encryption at rest.** Keep refresh tokens in **Supabase Vault**: AEAD encryption whose key is stored outside the database, and secrets stay encrypted in backups ([Vault](https://supabase.com/docs/guides/database/vault)). Don't use pgsodium column encryption, which is "pending deprecation" ([pgsodium](https://supabase.com/docs/guides/database/extensions/pgsodium)).
- **Data model.** A table `integrations(id, company_id, provider, account_email/realm_id, scopes[], status, vault_secret_id, connected_by, connected_at, last_sync_at, revoked_at)`.
  - RLS: company admins can read the status only.
  - Tokens are decrypted only in Edge Functions running as `service_role`, via a `security definer` function that checks `company_id`.
  - Revoke `vault.decrypted_secrets` from every client role.
- **Refresh handling.**
  - Refresh just in time, with a per-integration row lock (`select … for update`) so two workers don't rotate a QBO refresh token at once and invalidate each other.
  - Store the new refresh token in the same transaction.
  - On `invalid_grant`, mark the integration `needs_reconnect` and raise a card.
  - Access tokens are kept in memory only.
- **Per-company isolation.** Every tool call resolves the integration from the *session's* `company_id`, never from model arguments. Attachments are written only to that company's storage path.
- **Revocation.**
  - A Disconnect button calls the provider's revoke endpoint (Google `oauth2.googleapis.com/revoke`, Intuit revoke), deletes the Vault secret, stops Gmail `watch` and Drive channels, and purges cached email bodies.
  - Also handle a provider-side revocation, which shows up as a 401 or `invalid_grant`.
- **Least privilege.** Ask for the minimum scopes listed above, using incremental authorization (ask for Calendar only when that feature is turned on). Assistant tools are read-only by default, and writes produce *proposals* (see `02-actions-and-approvals.md`).
- **Audit log.** Append-only `integration_events`: who connected or disconnected, each tool call (provider, operation, object id, company, user, and whether the AI or a human initiated it), and each approval. No email bodies.
- **Retention (Limited Use plus CASA, which checks deletion).**
  - Don't mirror whole mailboxes. Store message IDs, subject, sender, job match and the filed attachment.
  - Fetch bodies on demand, and keep a short-lived cache (for example 30 days) if we need one at all. Filed documents follow project retention.
  - Purge on disconnect or on account deletion.
  - Add Gmail, QBO, Dropbox and Google to `platform/DATA-MAP.md` and the privacy policy.
- **Prompt injection** ([OWASP LLM01](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)):
  - Wrap email and attachment text in labeled untrusted-content blocks, and tell the model that text inside them is data, not instructions.
  - There is no send tool at all.
  - Every write tool (file to Documents, create draft, QBO write) is a proposal that a human approves.
  - Recipients of a draft default to the thread's participants. Flag any new external address and any link or attachment the model added.
  - Run the classifier step (match the email to a job) with **no tools**, and validate its output against a JSON schema.
  - Add seeded injection emails to the eval suite.

---

## 6. Proactive notifications

**What others do:**
- **Gemini in Gmail:** summary cards at the top of long threads ([Workspace Updates](https://workspaceupdates.googleblog.com/2025/05/gemini-summary-cards-gmail-app.html)). Gmail's AI Inbox gives a "personalized briefing, highlighting to-dos" ([Google blog, Jan 2026](https://blog.google/products-and-platforms/products/gmail/gmail-is-entering-the-gemini-era/)). Gemini's Daily Brief is generated once each morning from email and calendar, but not for work accounts ([Gemini](https://gemini.google/overview/daily-brief)).
- **Microsoft Copilot in Outlook:** "Prioritize my inbox" tags mail high, normal or low with a reason, driven by user-written priority instructions ([Microsoft support](https://support.microsoft.com/en-au/outlook/copilot-outlook/prioritize-my-inbox)). Briefings are on demand.
- **Superhuman:** Auto Labels, Split Inbox tabs, one-line Auto Summarize, and Auto Drafts ([Superhuman blog](https://blog.superhuman.com/the-next-superhuman-ai/)).
- **Notion Mail:** auto-labels into topic inboxes ([TechCrunch](https://techcrunch.com/2025/04/15/notion-releases-its-ai-driven-email-inbox)). It is reportedly shutting down on 2026-09-22 **(unverified, from a competitor page)**.
- **Procore:** per-tool email notification settings, plus digest emails for some modules, sent at 7 AM local time ([Procore support](https://support.procore.com/products/portfolio-financials/user-guide/account-and-company-settings/tutorials/enable-daily-digest-emails-for-portfolio-financials-and-capital-planning)).
- **Pattern:** classify continuously, interrupt rarely, digest the rest, and let users steer priority in plain words.

**Our design:**
- **One `notifications` table** (company, user, type, severity, title, body, source refs, `action` JSON, `dedupe_key`, `snooze_until`, state).
  - Each row renders as an **in-app inbox card** with one-tap actions: "Add *A-201 rev C.pdf* to Documents → Smith Residence" [Add] [Wrong job] [Dismiss].
  - Actions run through the same approval gate.
- **Channels:**
  - **In-app inbox:** always.
  - **Web push:** for high severity only, using our existing VAPID setup. On iOS, push works only on 16.4+ and only after the PWA is added to the Home Screen and the user taps to allow it ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)), so onboarding needs an "Add to Home Screen" step.
  - **Email:** for the morning brief and as the fallback when push isn't enabled.
  - **SMS:** later (cost plus A2P 10DLC registration, **unverified**).
- **Scheduling:**
  - `pg_cron` + `pg_net` call Edge Functions, with the secret key kept in Vault ([Supabase](https://supabase.com/docs/guides/functions/schedule-functions)). That is the same pattern as `clock-out-reminders`.
  - Jobs:
    - morning brief per user's time zone (for example 6:30 local);
    - nightly A/R aging check ("Draw 4 unpaid 30 days");
    - daily Gmail watch renewal;
    - 15-min Gmail sweep.
- **Avoiding noise:**
  - Dedupe by `dedupe_key`, for example `draw:4:overdue:30`.
  - Escalate only at thresholds (30, 45, 60 days).
  - Daily cap on pushes per user, with quiet hours.
  - Fold everything below "high" into the brief.
  - Per-type mute controls.
  - Track the act-on and dismiss rate for each card type, and demote types users ignore.
  - Never notify on low-confidence job matches; put them in a "Needs filing" list instead.

---

## 7. Phased plan

| Phase | Scope | Owner-visible steps | Timeline (estimate) |
|---|---|---|---|
| **0. Prep** | `integrations` table, Vault helpers, audit log, notifications inbox, DATA-MAP and privacy-policy updates | Confirm the public home page and privacy-policy URL on our domain | 1–2 wks |
| **1a. Gmail at Ultra (internal)** | Polling sync, job matching, "file attachment to Documents" cards, Gmail drafts, morning brief v1 | **Nicole/owner:** create a Google Cloud project *inside Ultra's Workspace org*, set the consent screen to *Internal*, enable the Gmail API, and create a Web OAuth client (redirect URI to our Edge Function). Requires Google Workspace (Needs input). | 2–3 wks |
| **1b. Gmail pilot (other companies)** | Same code, External app in Testing | Add up to 100 test users. Users reconnect every 7 days. | in parallel |
| **1c. Gmail production** | Pub/Sub push, verification, CASA | **Owner:** brand verification, demo video, Limited Use attestation, then pay a CASA assessor (about $540+/yr, **unverified**). Include Calendar and `drive.file` scopes in the same submission. | Submit in week 3. Approval in about 2–4 months. |
| **2. QuickBooks Online** | Read A/R and invoices, draw-aging alerts, job-cost reads, then webhooks + CDC | **Owner:** Intuit Developer account, create the app (Accounting scope), fill in the production questionnaire, set the webhook URL and verifier token, choose the Builder tier | 2–3 wks build, about 1–2 wks for keys **(unverified)** |
| **3. Google Calendar + Drive (`drive.file` + Picker)** | Brief includes today's inspections and meetings; import plans from picked Drive folders | Scopes already in the Phase 1c submission | 2 wks |
| **4. Dropbox** | Folder link per project, webhooks, filing | **Owner:** Dropbox App Console, scoped app; apply for production at 50 linked users | 1–2 wks |
| **5. Notion, Slack, SMS** | Re-evaluate Nango or MCP at this point | Per vendor | later |

### Needs input
- Does Ultra Builders use Google Workspace? (This decides whether Phase 1a works.) Is it one shared inbox or per-user mailboxes?
- The CASA assessor quote and the tier Google assigns. Budget owner for the annual renewal.
- Morning-brief time and channels, and push quiet hours.
- The retention period for cached email metadata (30 days is proposed).
- Whether "Send" in our app is ever wanted (it would need `gmail.send`), or whether drafts in Gmail are enough.
