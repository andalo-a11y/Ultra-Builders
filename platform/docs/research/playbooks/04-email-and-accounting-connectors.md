# Playbook 04: Email and accounting connectors (multi-company)

Research date: 2026-12-07. Status: research only. Nothing here has been built or committed.

**Where this fits.** This playbook extends `docs/research/assistant-v2/04-connectors-and-notifications.md` ("v2-04"). That doc already covers four things, which are not repeated here:
- Gmail scopes, verification and CASA, and Pub/Sub watch vs polling.
- QBO OAuth, the App Partner Program tiers, rate limits and webhooks.
- The Vault token model.
- Prompt-injection controls.

This doc adds four things:
- **Microsoft 365 / Outlook**, for both work/school and personal accounts.
- The **long tail**: IMAP providers and unified-API vendors.
- **Other accounting systems**: QuickBooks Desktop, Xero, Sage, and construction ERPs.
- A **connector architecture** with normalized shapes, plus the owner onboarding UX and a phased plan for starting reviews now.

The target product is a multi-company SaaS: Next.js, Supabase Postgres and Deno Edge Functions. Its customers are small US residential builders and remodelers. Automations read inbound mail and attachments (invoices, pay apps, plan sets, payment confirmations), including Trash and Junk, and read bills, payments, vendors and projects from accounting. **Email writes are drafts only.**

Conventions:
- **(unverified)** means the source is a third party or forum, or the vendor didn't state it on a primary page. Confirm it before you budget or promise a date.
- **(estimate)** means our own engineering judgment.

---

## Flags first

- **Microsoft: no admin consent is needed for what we ask, until a tenant policy says otherwise.**
  - Delegated `Mail.Read`, `Mail.ReadWrite`, `Mail.Read.Shared`, `MailboxSettings.Read`, `offline_access` and `User.Read` are all listed "AdminConsentRequired: No" ([permissions reference](https://learn.microsoft.com/en-us/graph/permissions-reference)).
  - But a tenant can restrict user consent to *verified publishers + low-impact permissions* (`microsoft-user-default-low`) or turn it off ([configure user consent](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/configure-user-consent)).
  - With risk-based step-up, users "can't consent to most newly registered multitenant apps that aren't publisher verified" ([publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)).
  - **Publisher verification is therefore effectively mandatory.** It is free, but it needs a Microsoft AI Cloud Partner Program account and a DNS-verified domain.
- **Gmail cost and timeline still apply** (see v2-04). Reading Gmail over IMAP doesn't avoid this: Gmail's IMAP/SMTP XOAUTH2 uses the full `https://mail.google.com/` scope, which is also restricted ([Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), [XOAUTH2](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol)). Unified-API vendors don't remove it either if we use our own Google project. Nylas's only bypass is its sales-gated *shared* GCP app ([Nylas guide](https://developer.nylas.com/docs/provider-guides/google/google-verification-security-assessment-guide/), [shared app](https://developer.nylas.com/docs/provider-guides/google/shared-gcp-app/)).
- **Xero bans AI training on API data.** Xero's Developer Platform terms say "API Data cannot be used to train, fine tune, adapt, or enhance any AI Models". They apply to apps registered after 4 Dec 2025 now, and to older apps from 2 Mar 2026 ([Xero terms](https://developer.xero.com/xero-developer-platform-terms-conditions)). Live retrieval for a user's own automations is not training, but we must never fine-tune on it or pool it across companies.
- **Xero is no longer free past 5 connections.** Core is AUD $35/mo for up to 50 connections; Plus is AUD $245/mo for up to 1,000 ([Xero pricing](https://developer.xero.com/pricing)).
- **Deadlines that hit integrations:**
  - **Intuit:** webhook payloads moved to CloudEvents. The deadline was 15 May 2026 ([Intuit blog](https://blogs.intuit.com/?p=35371)) and was reportedly extended to 31 Jul 2026 **(unverified)** ([Apideck](https://www.apideck.com/blog/ai-built-accounting-integrations-maintenance)). Intuit refresh tokens now also have a **5-year hard cap** ([Authorization FAQ](https://developer.intuit.com/app/developer/qbo/docs/develop/authentication-and-authorization/faq)).
  - **Xero:** broad scopes are being replaced by granular ones. Apps created on or after 2 Mar 2026 must use granular scopes **(dates partly unverified)** ([Xero FAQ](https://developer.xero.com/faq/granular-scopes), [Apideck](https://www.apideck.com/blog/xero-scopes)).
  - **Microsoft:** Exchange Online EWS is being disabled in phases from 1 Oct 2026, with full retirement on 1 Apr 2027 ([Exchange Team](https://techcommunity.microsoft.com/blog/exchange/exchange-online-ews-your-time-is-almost-up/4492361)). Build on Graph only.
- **Personal Outlook.com accounts can't use app passwords for IMAP.** Basic auth has been off since Sept 2024 ([Microsoft support](https://support.microsoft.com/office/c5d65390-9676-4763-b41f-d7986499a90d)). Personal accounts must go through Graph OAuth, which is supported for `Mail.Read` (see §3).
- **Supabase Edge Functions can't host IMAP IDLE.** Wall clock is 150 s on Free and 400 s on Pro, CPU is 2 s, and memory is 256 MB ([limits](https://supabase.com/docs/guides/functions/limits)). The IMAP adapter must either poll on a schedule or run on a small long-lived worker outside Supabase.

---

## 1. Who uses what (market estimates; high uncertainty)

| System | Estimated share among small US builders/remodelers | Confidence | Source |
|---|---|---|---|
| QuickBooks (Online + Desktop) | About 80%+ of builders. A compilation claims "82.9% of U.S. builders use QuickBooks" | Low: secondary compilation, no primary survey found | [9cv9 roundup](https://blog.9cv9.com/top-112-home-builder-software-statistics-data-trends-in-2026/) |
| QuickBooks, all US SMB | Estimates range from about 62% to 80%+ of accounting software | Low: aggregators disagree | [ACE Cloud](https://www.acecloudhosting.com/blog/quickbooks-market-share/), [ElectroIQ](https://electroiq.com/stats/quickbooks-statistics/) |
| QuickBooks Desktop (vs Online) | Shrinking. New US sales of Pro Plus and Premier Plus ended 30 Sep 2024; only Enterprise is still sold to new customers | Intuit primary source for the policy; share unknown | [Intuit](https://quickbooks.intuit.com/learn-support/en-us/help-article/new-subscriptions/us-quickbooks-desktop-sold-july-2024/L5lkQNq7L_US_en_US) |
| Xero | Single digits in the US (about 9% of "accounting software" in one aggregator) | Low | [ACE Cloud](https://www.acecloudhosting.com/blog/quickbooks-market-share/) |
| Sage 50 / Sage Accounting | About 10% in one aggregator (all industries) | Low | same |
| Sage 100 Contractor / Sage 300 CRE, Foundation, etc. | Mid-size commercial contractors more than small residential | Qualitative | [Sage construction partners](https://www.sage.com/en-us/partners/independent-software-vendors/construction-developer-partners/) |

**Market signal:**
- Buildertrend integrates natively with QBO, QuickBooks Desktop and Xero ([Buildertrend marketplace](https://www.buildertrend.com/marketplace), [Xero page](https://buildertrend.com/integration/xero/)).
- JobTread integrates natively with QBO only; its Xero integration runs through partners ([JobTread Xero](https://www.jobtread.com/integrations/xero)).
- **So QBO first, Xero second, QuickBooks Desktop third** matches what the two main competitors chose.

**Email mix:** no reliable public split for small builders. **Needs input:** survey the first 20 customers. Our guess is roughly a three-way split between Google Workspace/Gmail, Microsoft 365 (often bought through GoDaddy), and personal or ISP accounts (Yahoo, iCloud, Comcast, Outlook.com) **(estimate)**.

---

## 2. Email provider comparison

| | **Gmail / Google Workspace** | **Microsoft 365 (work/school) via Graph** | **Outlook.com / Hotmail (personal) via Graph** | **Yahoo / AOL** | **iCloud** | **GoDaddy / other hosted IMAP** |
|---|---|---|---|---|---|---|
| Auth | OAuth (Google) | OAuth (Entra ID, multitenant app) | OAuth (same app, audience includes personal accounts) | IMAP + OAuth2 **only after Yahoo approves a commercial access request**, or IMAP + app password ([Yahoo developer access](https://senders.yahooinc.com/developer/developer-access), [Nylas Yahoo guide](https://developer.nylas.com/docs/provider-guides/yahoo-authentication/)) | IMAP + app-specific password (needs 2FA; max 25 per account; revoked when the Apple password changes) ([Apple](https://support.apple.com/en-us/102654)) | IMAP + mailbox password. Many GoDaddy mailboxes are really Microsoft 365, so route those to Graph. |
| Read scope | `gmail.readonly` (restricted) | `Mail.Read` (delegated, no admin consent required) | `Mail.Read` (supported for personal accounts) | `mail-r` (OAuth) | full mailbox | full mailbox |
| Draft scope | `gmail.compose` (restricted) | `Mail.ReadWrite` (no admin consent required) | `Mail.ReadWrite` (supported for personal accounts) | `mail-w`, or IMAP `APPEND` to Drafts | IMAP `APPEND` to Drafts | IMAP `APPEND` to Drafts |
| Review | Brand verification + restricted-scope review + annual CASA (v2-04) | Publisher verification (free, minutes once prerequisites are met). Microsoft 365 Certification is optional. | same app | Yahoo commercial agreement (timeline unknown) | none | none |
| Timeline to production | about 2–4 months **(estimate, v2-04)** | about 1–3 weeks, mostly Partner Center account verification **(estimate)** | same | weeks to months **(unverified)** | days (build only) | days (build only) |
| Hard cost | CASA lab fee: $540–$6,000/yr depending on lab and tier **(unverified)** ([Switchlabs](https://www.switchlabs.dev/post/casa-tier-2-tier-3-security-review-providers-pricing-and-the-cheapest-option)) | $0 for verification. M365 Certification: paid audit through Claranet (quote) ([MS](https://learn.microsoft.com/en-us/microsoft-365-app-certification/overview)) | $0 | unknown | $0 | $0 |
| Rate limits | 6,000 quota units/min per user; 1.2M/min per project. `messages.get` with format `full` or `raw` costs 60 units; `history.list` costs 2 ([quota](https://developers.google.com/workspace/gmail/api/reference/quota)) | Per app per mailbox: 10,000 requests per 10 min, 4 concurrent, 150 MB upload per 5 min ([throttling](https://learn.microsoft.com/en-us/graph/throttling-limits)) | same | provider-defined, undocumented | undocumented | undocumented |
| Push vs poll | Pub/Sub `watch` (renew within 7 days) + `history.list` | Webhook subscription (max 10,080 min ≈ 7 days; under 1 day with resource data) + per-folder delta ([overview](https://learn.microsoft.com/en-us/graph/change-notifications-overview)) | same (personal accounts are supported for message subscriptions) | Poll; IDLE needs a long-lived connection | Poll / IDLE | Poll / IDLE |
| Trash / Junk | `includeSpamTrash=true` on list; `history.list` covers all labels ([messages.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list)) | `/me/messages` includes Deleted Items; well-known folders `deleteditems`, `junkemail`, `recoverableitemsdeletions` ([mailFolder](https://learn.microsoft.com/en-us/graph/api/resources/mailfolder?view=graph-rest-1.0)) | same, except `recoverableitems*` folders are Exchange Online only **(unverified for personal accounts)** | `SELECT "Bulk Mail"` / `"Trash"` (names vary) | `"Junk"` / `"Deleted Messages"` | Varies; use SPECIAL-USE flags (RFC 6154) |
| Gotchas | Testing mode: 100 users, 7-day tokens. The IMAP route still needs a restricted scope. | Tenant consent policies. GoDaddy-managed tenants may lack a usable Global Admin ([MS Q&A](https://learn.microsoft.com/en-us/answers/questions/5430966/administration-limitations-for-m365-subscriptions)). Shared-mailbox webhooks need application permissions. | App passwords no longer work for IMAP ([MS](https://support.microsoft.com/office/c5d65390-9676-4763-b41f-d7986499a90d)) | App passwords break silently when the user changes settings | Apple password change revokes access | We hold a reusable password, so it is the highest-risk credential |

---

## 3. Microsoft 365 / Outlook via Microsoft Graph (deep dive)

### 3.1 App registration
- **One app registration** in *our* Entra tenant, set to multitenant **plus personal Microsoft accounts**. That lets one OAuth client serve both work/school and personal mailboxes.
  - Register it with a work account in a tenant that has our **DNS-verified domain**. Apps registered with a personal Microsoft account can't be publisher verified ([publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)).
- **Confidential web client:**
  - Use a client secret or, better, a certificate, kept in Supabase secrets.
  - The redirect URI points at an Edge Function such as `/functions/v1/oauth-callback/microsoft`.
  - **Do not register it as `spa`.** SPA refresh tokens die after 24 h; other refresh tokens last 90 days and rotate on every use ([refresh tokens](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens)).
- **Publisher verification:**
  - Needs a verified Microsoft AI Cloud Partner Program account (partner global account) tied to the tenant, and a publisher domain that is not `*.onmicrosoft.com`.
  - The person doing it needs MFA plus the Application Admin role (Entra) and the Partner Admin role (Partner Center).
  - "Microsoft doesn't charge developers for publisher verification" ([overview](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)).
- **Microsoft 365 App Compliance:**
  - Publisher Attestation is a self-assessment, "most… in one hour or less", renewed annually.
  - Microsoft 365 Certification is a yearly third-party audit through Claranet. It is "especially recommended for apps that… interact with Microsoft Graph", and "in some cases… may be required" by a tenant ([program overview](https://learn.microsoft.com/en-us/microsoft-365-app-certification/overview)).
  - **Recommendation:** do Attestation at launch, which costs only time and earns a badge in consent and admin pages. Defer Certification until a customer's IT asks for it.

### 3.2 Permissions (delegated only, least privilege)

| Need | Permission | Admin consent required? | Personal accounts? |
|---|---|---|---|
| Sign-in, identify mailbox | `openid`, `email`, `User.Read` | No | Yes |
| Refresh tokens | `offline_access` | No | Yes |
| Read mail and attachments, all folders including Deleted Items and Junk | `Mail.Read` | No | Yes |
| Create and update **drafts** (also allows delete/move; we restrict this in code) | `Mail.ReadWrite` | No | Yes |
| Shared mailboxes the user can open (for example `invoices@`) | `Mail.Read.Shared` (+ `Mail.ReadWrite.Shared` for drafts there) | No | n/a |
| Time zone for the morning brief (optional) | `MailboxSettings.Read` | No | Yes |
| **Never request** | `Mail.Send`, any application `Mail.*` | (application permissions are always admin-only) | |

All admin-consent values above come from the Graph permissions reference ([permissions](https://learn.microsoft.com/en-us/graph/permissions-reference)).

**Incremental consent:**
- At connect, ask for read only (`User.Read offline_access Mail.Read`).
- Ask for `Mail.ReadWrite` the first time the owner turns on "AI drafts replies".
- That keeps the first consent screen small. There is no Graph scope for drafts only, so `Mail.ReadWrite` is the minimum for drafts.

### 3.3 When the customer's Microsoft admin must approve
Four cases:
1. **The tenant disabled user consent, or set it to "verified publishers + low-impact permissions".** Mail permissions are usually not classified as low impact, so the user sees "Need admin approval" ([configure user consent](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/configure-user-consent)).
2. **Risk-based step-up** flagged the request, most commonly because we aren't publisher verified ([publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)).
3. **The tenant requires user assignment** for enterprise apps ([configure user consent](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/configure-user-consent)).
4. **We ever need app-only access**, for example webhooks on a shared mailbox. Application permissions always need admin consent.

**Admin consent link:**
- Send `https://login.microsoftonline.com/{tenant-id}/adminconsent?client_id={our-app-id}`.
- Use the tenant ID or domain, never `common` ([admin consent](https://learn.microsoft.com/en-us/entra/identity-platform/v2-admin-consent), [grant admin consent](https://learn.microsoft.com/entra/identity/enterprise-apps/grant-admin-consent)).
- Who can grant it: Cloud Application Administrator or Application Administrator for delegated Graph permissions, or Global Admin.

**GoDaddy-resold Microsoft 365:**
- GoDaddy-managed ("federated") tenants often give the customer limited admin rights. Full control may require "defederation" ([MS Q&A](https://learn.microsoft.com/en-us/answers/questions/5430966/administration-limitations-for-m365-subscriptions)).
- Whether default user consent works in GoDaddy tenants is **(unverified)**. Test with a real GoDaddy M365 mailbox in Phase 1.

### 3.4 Tokens
- **Access tokens:** about 60–90 min **(typical, not stated on the refresh-token page)**. Keep them in memory only.
- **Refresh tokens:**
  - Rotate on every use; delete the old one ([refresh tokens](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens)).
  - The 90-day lifetime is a sliding window as long as we refresh, so daily sync keeps them alive.
  - For confidential clients they survive a user password change, but are revoked by an admin reset in the Entra or M365 admin center, by a user or admin "revoke sessions", and by Conditional Access.
- **Handling:** use the same row-lock-and-rotate pattern as QBO (v2-04 §5). Treat `invalid_grant` / `AADSTS700082` / `AADSTS50173` as `needs_reconnect`.

### 3.5 Change notifications vs delta query
- **Subscriptions:**
  - Resource `me/mailFolders('inbox')/messages` or `me/messages`, `changeType=created,updated`.
  - Max lifetime is 10,080 minutes (under 7 days), or 1,440 minutes when the notification includes resource data.
  - Typical latency is under 1 min, worst case 3 min ([overview](https://learn.microsoft.com/en-us/graph/change-notifications-overview)).
  - At most 1,000 active subscriptions per mailbox across all apps.
  - Duplicate `changeType`+`resource` returns 409 ([create subscription](https://learn.microsoft.com/en-us/graph/api/subscription-post-subscriptions?view=graph-rest-1.0)).
  - The endpoint must pass validation-token handshakes. Subscribe to lifecycle notifications (`reauthorizationRequired`, `missed`, `subscriptionRemoved`) ([lifecycle](https://learn.microsoft.com/en-us/graph/change-notifications-lifecycle-events)).
  - **Shared mailboxes:** delegated `Mail.Read.Shared` cannot create subscriptions; only application `Mail.Read` can ([create subscription](https://learn.microsoft.com/en-us/graph/api/subscription-post-subscriptions?view=graph-rest-1.0), [shared folders](https://learn.microsoft.com/en-us/graph/outlook-share-messages-folders)). Poll shared mailboxes with delta instead.
- **Delta query:**
  - Delta works **per folder**: track Inbox, Junk, Deleted Items, and any user rules folders separately.
  - Supports `$select` and `$top`, and only `receivedDateTime ge/gt` as a filter. A filtered delta returns at most 5,000 messages, and there is no `$search` ([delta messages](https://learn.microsoft.com/en-us/graph/delta-query-messages)).
  - `changeType=created` returns only new items.
- **Our design (same shape as Gmail in v2-04):**
  - The webhook only enqueues. A worker runs folder delta from the stored `deltaLink`.
  - `pg_cron` renews subscriptions daily, well inside the 7-day max.
  - A 15-min delta sweep is the safety net and the only mechanism for shared mailboxes.
  - **v0 = delta polling only.**

### 3.6 Deleted items, junk and "really deleted"
- `/me/messages` covers the whole mailbox "including the Deleted Items and Clutter folders" ([list messages](https://learn.microsoft.com/en-us/graph/api/user-list-messages?view=graph-rest-1.0)). Junk is reached as `mailFolders('junkemail')`.
- Items purged from Deleted Items move to `recoverableitemsdeletions`. That folder is hidden in Outlook but readable by well-known name ([mailFolder](https://learn.microsoft.com/en-us/graph/api/resources/mailfolder?view=graph-rest-1.0)), which gives us a last-chance "did a pay app get deleted?" check. Exchange Online keeps it for a limited retention period that the admin sets **(unverified for defaults)**.

### 3.7 Attachments
- Small files: `GET /me/messages/{id}/attachments` returns `fileAttachment.contentBytes` (base64).
- Large files: stream `GET …/attachments/{id}/$value` to Supabase Storage. Don't base64 big plan sets in a 256 MB Edge Function.
- `itemAttachment` (an attached email) returns MIME via `$value`.
- `referenceAttachment` (OneDrive/SharePoint link) returns **405** on `$value` ([get attachment](https://learn.microsoft.com/en-us/graph/api/attachment-get?view=graph-rest-1.0)). Plan sets often arrive this way, so show "Shared link: open in OneDrive" and treat downloading it as a later feature, because it needs `Files.Read.All`, which requires admin consent for work accounts.
- Size: Graph supports attachments up to 150 MB, but the Exchange Online default message limit is 35 MB unless the admin raises it ([large attachments](https://learn.microsoft.com/en-us/graph/outlook-large-attachments)).
- **Edge Function budget:** we have 400 s wall clock on Pro, so stream to Storage rather than buffering. If a single file is over about 100 MB, hand off to the worker described in §5 **(estimate)**.

### 3.8 Drafts only
- `POST /me/messages` with `isDraft` (or `createReply`) creates a draft in Drafts. We never call `/send`.
- The model gets `mail_create_draft` only. A code-level allowlist of Graph paths per adapter rejects `/send`, `/move`, `DELETE` and similar.

---

## 4. Gmail: additions to v2-04
- **Trash and Spam:** pass `includeSpamTrash=true` on `messages.list` ([messages.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list)). `history.list` already sees label changes into TRASH and SPAM. Gmail auto-purges Trash after 30 days **(Google help; unverified in this pass)**.
- **Quota:**
  - `messages.get` costs 60 units with `format=full|raw` and 20 units with `metadata`.
  - **Classify on `metadata` first**, using headers and attachment filenames, and fetch the full message only for candidates ([quota](https://developers.google.com/workspace/gmail/api/reference/quota)).
- **Basic auth is gone for Workspace.** Since 1 May 2025, Workspace accounts don't accept password sign-in for IMAP/SMTP from third-party apps; app passwords remain a fallback ([Google](https://knowledge.workspace.google.com/admin/sync/transition-from-less-secure-apps-to-oauth)). We will **not** offer Gmail-over-app-password. The OAuth API is the supported path, and app passwords would put us outside Google's policy for a commercial product **(our judgment)**.

---

## 5. The IMAP long tail (Yahoo, iCloud, Comcast, GoDaddy Workspace Email, etc.)

**Options:**
- **(a) Build an IMAP adapter (recommended, behind a feature flag):**
  - Connect over TLS on 993 with an app password.
  - Discover folders using SPECIAL-USE flags (RFC 6154, `\Junk`, `\Trash`, `\Drafts`).
  - Store `UIDVALIDITY` + last `UID` per folder and poll every 10–15 minutes.
  - Write drafts with `APPEND` to `\Drafts`.
- **(b) Use a unified email API** (table below).
- **(c) Forwarding address:** we give each company a unique inbound address (`acme-7f3@in.ourapp.com`) and the owner forwards or auto-forwards supplier mail to it.
  - No credentials held, no OAuth review, works with *any* provider.
  - Downside: only forwarded mail is seen (no Trash or Junk) and drafts are impossible.
  - **This is the best zero-review fallback for the long tail and for pilots (estimate).**

**Risks of app passwords:**
- We hold a long-lived credential that often grants **full mailbox, send and delete**, with no scope limits.
- It is reusable outside our app if leaked.
- It breaks without warning when the user changes their password (Apple revokes all app-specific passwords on password change) ([Apple](https://support.apple.com/en-us/102654)).
- It is very sensitive data under our Security Playbook: Vault only, decrypt in the worker only, never log.

**Where it runs:**
- Edge Functions' 150/400 s wall clock rules out IDLE ([limits](https://supabase.com/docs/guides/functions/limits)).
- Polling from Edge Functions on `pg_cron` works for small mailboxes. Whether Deno raw TLS sockets are allowed to port 993 from Supabase Edge is **(unverified; test in Phase 0)**. Ports 25 and 587 are blocked.
- If it isn't allowed, run a tiny worker on a long-lived host. That is a new sub-processor, so it goes in DATA-MAP.

**Unified API vendors (2026 list prices):**

| Vendor | Price | Providers | Security / data | Fit |
|---|---|---|---|---|
| **Nylas** | Free (5 accounts); Essentials $15/mo with 10 included, then $2.25 each; Pro $49/mo with 25 included, then $2.00 each ([pricing](https://www.nylas.com/pricing/)) | Google, Microsoft, IMAP, Yahoo, iCloud | Caches IMAP messages up to 90 days; HIPAA BAA on paid plans ([pricing](https://www.nylas.com/pricing/)); SOC 2 not stated on the pricing page | Strongest coverage. Gmail restricted scopes still need **our** CASA unless we get Nylas's shared app (sales-gated) |
| **Aurinko** | Unified API $1–$2 per account/mo, by data transfer ([pricing](https://www.aurinko.io/pricing/)) | Google, Microsoft, IMAP, Exchange | Certifications page not checked **(unverified)** | Cheapest; smaller vendor |
| **Unipile** | $55/mo minimum (10 accounts), then $5.50 → $3.50 per account by volume ([pricing](https://www.unipile.com/pricing-api/)) | Gmail, Outlook, IMAP (+ LinkedIn, WhatsApp) | SOC 2 Type II effective 19 Oct 2025 (vendor claim) ([pricing](https://www.unipile.com/pricing-api/)) | Messaging-centric; pricier per account |
| **Nango** | Free (10 connections); $50/mo + $0.29 per connection ([pricing](https://nango.dev/pricing)) | OAuth + sync framework for 500+ APIs (we write the sync code) | SOC 2 Type 2; self-host on Enterprise ([pricing](https://nango.dev/pricing)) | Token and refresh plumbing only, no normalized mail model. Useful later for accounting long tail |

**Verdict:**
- Build Gmail and Graph ourselves. They cover most customers, Graph has no paid review, and Gmail's CASA can't be avoided either way.
- For IMAP:
  - **Pilot with forwarding address (c) first.**
  - If more than about 15% of paying customers need full IMAP, buy Nylas or Aurinko for **IMAP accounts only**.
  - Cost at that point would be about $2 per mailbox per month, versus maintaining IMAP edge cases ourselves **(estimate)**.
- Any vendor becomes a sub-processor holding mailbox credentials. It needs a DATA-MAP entry, a DPA, a SOC 2 report on file, and a privacy-policy update.

---

## 6. Accounting systems

| | **QuickBooks Online** | **QuickBooks Desktop** | **Xero** | **Sage Accounting (US)** | **Sage 100 Contractor / 300 CRE** |
|---|---|---|---|---|---|
| Access | OAuth 2, scope `com.intuit.quickbooks.accounting` (v2-04) | No cloud API. Uses QB Web Connector (SOAP polling from the customer's Windows PC), either self-built or via a hosted service such as **Conductor**: $49 per company file per month; "passes each request straight to QuickBooks Desktop… without keeping a copy" ([Conductor](https://conductor.is/pricing)) | OAuth 2 with `offline_access`. **Granular scopes** (for example `accounting.invoices.read`, `accounting.payments.read`, `accounting.contacts.read`) for new apps ([FAQ](https://developer.xero.com/faq/granular-scopes)) | OAuth 2; US is on older API versions (V3/V3.1 listed as UK/IE only) ([Sage overview](https://developer.sage.com/accounting/guides/concepts/overview)) | On-prem; licensed partner API ([Sage community](https://communityhub.sage.com/us/sage_construction_and_real_estate/f/sage-100-contractor-general-discussion/195916/does-sage-100-contractor-have-api)), or unified construction APIs such as Agave **(pricing unverified)** ([Agave listing](https://www.autodesk.com/integrations/partner/sage-100-contractor-connector-by-agave)) |
| Review | App assessment questionnaire before production keys, about 1 h ([Intuit blog](https://blogs.intuit.com/?p=33093)). App Store listing optional. | Conductor/partner onboarding | App Store certification only if listed. Paid tier past 5 connections. | Developer registration **(unverified)** | Sage Development Partner Program |
| Cost | Builder tier free (500k read credits/mo); Projects API needs Silver+ ([Projects](https://developer.intuit.com/app/developer/qbo/docs/workflows/manage-projects/develop-project)) | $49 per file per month (Conductor) | Starter free (5 connections, 1,000 calls/day/org); Core AUD $35/mo (50); Plus AUD $245/mo (1,000); egress AUD $2.40/GB over the allowance ([pricing](https://developer.xero.com/pricing)) | unknown | partner fees |
| Rate limits | 500 req/min per realm, 10 concurrent (v2-04) | Bound by the PC being on | 60/min, 5 concurrent, 5,000/day per org on paid tiers (1,000 on Starter); 10,000/min app-wide ([limits FAQ](https://developer.xero.com/faq/limits)) | Conflicting: 2,500 to 5,000/day per company **(unverified)** ([Sage ZA](https://marketplace.sage.co.za/request-limits/)) | n/a |
| Tokens | Access 1 h; refresh 100-day sliding, rotates, **5-year hard cap** ([FAQ](https://developer.intuit.com/app/developer/qbo/docs/develop/authentication-and-authorization/faq)) | n/a (Web Connector password) | Access 30 min; refresh expires after 60 days unused; rotation behavior disputed, so always persist the new token **(partly unverified)** ([Nango](https://nango.dev/blog/xero-oauth-refresh-token-invalid-grant)) | unknown | n/a |
| Push | Webhooks (CloudEvents format now), thin payload, plus **CDC**: last 30 days, max 1,000 objects per response ([CDC](https://developer.intuit.com/app/developer/qbo/docs/learn/explore-the-quickbooks-online-api/change-data-capture)) | Poll only | Webhooks for Contacts and Invoices (thin, `x-xero-signature` HMAC) **(third-party description)** ([Hookdeck](https://hookdeck.com/webhooks/platforms/guide-to-xero-webhooks-features-and-best-practices)). Poll bills and payments with `If-Modified-Since`. | Poll | Poll |
| "Projects" | Projects = sub-customers (`Job=true`, `IsProject=true`) readable via Customer (**forum-sourced**). Full Projects GraphQL API is premium ([Intuit](https://developer.intuit.com/app/developer/qbo/docs/workflows/manage-projects/develop-project)). | Customer:Job | Tracking categories / Projects app (separate API) | n/a | Native jobs |
| Gotchas | CDC window is 30 days, so do a full resync if we are down longer. CloudEvents delivery issues were reported in May 2026 **(unverified)**. | Customer's PC must be on; new US sales are Enterprise only | AI-training ban; egress billing; granular-scope migration | Thin US developer ecosystem | Mid-size commercial more than our segment |

**Recommendation:**
- **QBO now.** It was already the Phase 2 plan in v2-04.
- **Xero next**, behind demand: start on Starter (free, 5 connections) and move to Core at the 6th customer.
- **QuickBooks Desktop via Conductor** only when a paying customer asks. Pass the $49/mo on or price it in.
- **Sage and construction ERPs:** not now. Revisit through a unified accounting API (for example Agave or Apideck) if more than 3 prospects ask **(estimate)**.

**Reads we need** (QBO entities; Xero equivalents in parentheses):
- `Vendor` (Contacts with `IsSupplier`)
- `Bill` (Invoices `Type=ACCPAY`)
- `BillPayment` (Payments / BatchPayments)
- `Purchase` (BankTransactions SPEND)
- `Invoice` + `Payment` (ACCREC Invoices + Payments)
- `Customer`/projects (Contacts + Tracking categories)
- `Attachable` (Attachments)

v1 is read-only. No accounting writes until the approvals layer is in place (see `assistant-v2/02-actions-and-approvals.md`).

---

## 7. Recommended connector architecture

### 7.1 Shape
```
supabase/functions/
  _shared/connectors/
    mail/       MailSource interface + gmail.ts, graph.ts, imap.ts (or vendor.ts)
    accounting/ AccountingSource interface + qbo.ts, xero.ts (+ qbd-conductor.ts later)
    oauth.ts    provider configs, PKCE/state, token exchange, rotate-with-row-lock
    vault.ts    get/put secret by integration id (service_role only)
  oauth-start/     → builds provider auth URL (state = signed {company_id, user_id, provider, nonce})
  oauth-callback/  → exchanges code, stores refresh token in Vault, creates integrations row
  mail-webhook/    → Gmail Pub/Sub + Graph notifications: verify, enqueue, 2xx fast
  acct-webhook/    → Intuit + Xero: HMAC verify, enqueue
  sync-worker/     → drains queue (pg_cron every minute), calls adapters, normalizes, classifies
```

### 7.2 Interfaces (TypeScript, provider-neutral)
```ts
type Cursor = string; // opaque: Gmail historyId | Graph deltaLink per folder (JSON) | IMAP {uidvalidity,uid} per folder

interface MailSource {
  provider: 'gmail' | 'graph' | 'imap' | 'vendor';
  listFolders(): Promise<MailFolder[]>;                 // normalized roles below
  initialSync(opts: { since: Date; roles: FolderRole[] }): AsyncIterable<MailMessageMeta>;
  changesSince(cursor: Cursor): Promise<{ items: MailChange[]; next: Cursor }>;
  getMessage(id: string, part: 'meta' | 'full'): Promise<MailMessage>;
  getAttachment(msgId: string, attId: string): Promise<ReadableStream<Uint8Array>>;
  createDraft(d: DraftInput): Promise<{ draftId: string; webLink?: string }>; // the ONLY write
  subscribe?(webhookUrl: string): Promise<{ id: string; expiresAt: Date }>;  // Gmail watch / Graph subscription
  renew?(subId: string): Promise<{ expiresAt: Date }>;
}

interface AccountingSource {
  provider: 'qbo' | 'xero' | 'qbd';
  companyInfo(): Promise<{ externalId: string; name: string; currency: string }>;
  list<K extends AcctKind>(kind: K, opts: { modifiedSince?: Date; cursor?: string }): Promise<Page<AcctRecord<K>>>;
  changesSince(since: Date, kinds: AcctKind[]): Promise<AcctChange[]>;  // QBO CDC | Xero If-Modified-Since
  get<K extends AcctKind>(kind: K, id: string): Promise<AcctRecord<K>>;
  getAttachment?(id: string): Promise<ReadableStream<Uint8Array>>;
}
type AcctKind = 'vendor' | 'customer' | 'project' | 'bill' | 'bill_payment' | 'expense' | 'invoice' | 'payment' | 'account';
```

### 7.3 Normalized shapes (stored in Postgres; bodies **not** stored by default)
```ts
type FolderRole = 'inbox' | 'junk' | 'trash' | 'sent' | 'drafts' | 'archive' | 'recoverable' | 'other';

interface MailMessageMeta {
  integrationId: string; companyId: string;
  providerMessageId: string;          // Gmail id | Graph id (immutable id via Prefer: IdType="ImmutableId") | IMAP folder+uid
  internetMessageId: string | null;   // RFC 5322 Message-ID → dedupe across providers/forwarding
  threadKey: string | null;           // Gmail threadId | Graph conversationId | References/In-Reply-To hash
  folderRole: FolderRole;
  from: Addr; to: Addr[]; cc: Addr[];
  subject: string; snippet: string;   // snippet ≤ 200 chars
  receivedAt: string; hasAttachments: boolean;
  attachments: MailAttachmentMeta[];
  webLink: string | null;             // open in Gmail/Outlook
  labels: string[];                   // provider labels/categories (raw)
}
interface MailAttachmentMeta {
  providerAttachmentId: string; filename: string; mimeType: string; sizeBytes: number;
  kind: 'file' | 'inline' | 'item' | 'link';  // Graph itemAttachment/referenceAttachment map to item/link
  linkUrl?: string;                           // for 'link'
  sha256?: string; storagePath?: string;      // set once filed to Supabase Storage
}
interface MailChange { type: 'upsert' | 'delete' | 'moved'; meta?: MailMessageMeta; providerMessageId: string; }

interface DraftInput { threadKey?: string; inReplyToProviderId?: string; to: Addr[]; cc?: Addr[];
  subject: string; bodyHtml: string; attachments?: { storagePath: string; filename: string }[]; }

// Accounting
interface Money { amount: string /* decimal string, never float */; currency: string }
interface AcctRef { kind: AcctKind; externalId: string; name?: string }
interface Bill { externalId: string; vendor: AcctRef; docNumber: string | null; txnDate: string; dueDate: string | null;
  total: Money; balance: Money; status: 'open' | 'partial' | 'paid' | 'void';
  lines: { description: string | null; amount: Money; account?: AcctRef; project?: AcctRef; costCode?: string }[];
  attachments: AcctRef[]; updatedAt: string; raw: unknown /* provider JSON, kept 30 days for debugging */ }
interface PaymentOut { externalId: string; vendor: AcctRef; date: string; amount: Money; method: 'check'|'ach'|'card'|'cash'|'other';
  checkNumber: string | null; appliedTo: { bill: AcctRef; amount: Money }[]; updatedAt: string }
interface PaymentIn { externalId: string; customer: AcctRef; project?: AcctRef; date: string; amount: Money;
  appliedTo: { invoice: AcctRef; amount: Money }[]; depositAccount?: AcctRef; updatedAt: string }
interface Vendor { externalId: string; name: string; email: string | null; is1099: boolean | null; active: boolean; updatedAt: string }
interface Project { externalId: string; name: string; parentCustomer: AcctRef | null; status: 'active'|'closed'|null; updatedAt: string }
```

**Rules:**
- **Dedupe mail on `internetMessageId`.** The same invoice often arrives twice: once in Gmail and once forwarded to the inbound address.
- **Use Graph immutable IDs**, because Graph IDs change when a message moves to Junk or Trash ([immutable IDs](https://learn.microsoft.com/en-us/graph/outlook-immutable-id)).
- **Money is a decimal string.**
- **Matching to our projects** happens in our layer (`external_links(company_id, provider, kind, external_id, project_id)`), never in the adapter.
- **Per-company owner rule:** EAS Framing is payroll. The classifier must map EAS Framing bills to "crew/payroll", not "sub", per the CLAUDE.md standing rule. Implement this as a per-company vendor override table, not a hard-code.

### 7.4 Tables (additions to v2-04 `integrations`)
- **`integrations`:** add `kind` ('mail'|'accounting'), `external_account_id` (email / tenant+oid / realmId / Xero tenantId), `consent_scopes text[]`, `needs_admin_consent bool`, `health` ('ok'|'needs_reconnect'|'throttled'|'error').
- **`sync_cursors(integration_id, folder_role, cursor, updated_at)`.**
- **`provider_subscriptions(integration_id, provider_sub_id, expires_at)`**, renewed by `pg_cron`.
- **`mail_messages`** (meta only), **`mail_attachments`**, and **`acct_records(company_id, provider, kind, external_id, data jsonb, updated_at)`**.
  - All carry RLS by `company_id`.
  - Writes only via `service_role` in the worker.

---

## 8. Onboarding UX for a non-technical owner

**Screen: "Connect your email"**
- Show three big buttons: **Google**, **Microsoft / Outlook**, **Other email**.
- Auto-suggest one from the domain of the owner's sign-in email by MX lookup. For example, MX `*.mail.protection.outlook.com` means Microsoft, `aspmx.l.google.com` means Google, and GoDaddy `secureserver.net` means IMAP or GoDaddy-M365.

**Microsoft path:**
1. **Connect** → Microsoft sign-in → consent screen. It shows our **blue verified badge** and "Read your mail" only.
2. **Success** → "We'll look at new email from now on. Want us to check the last 90 days too?" [Yes] [Just new mail].
3. **"Need admin approval" (AADSTS65001/90094)** → we catch the error and show: "Your company's Microsoft account requires an administrator to approve apps."
   - [I'm the admin → Approve for my company]. This opens the `/adminconsent` URL with their tenant ID.
   - [Send to my IT person]. This pre-fills an email with the link and a 3-sentence explanation of exactly what we can read and that we can't send.
   - If GoDaddy-managed, add: "If you bought Microsoft 365 through GoDaddy, sign in with the GoDaddy admin account."
4. **Shared mailbox** (`invoices@`): after connect → "Do you also get bills at a shared address?" → type it → we probe `GET /users/{shared}/mailFolders/inbox` → success shows "Checked every 15 minutes".

**Google path:** same flow. While unverified, show a "Testing" warning and expect weekly reconnects (v2-04).

**Other email path:**
- Default: **"Forward bills to `yourco-7f3@in.<ourdomain>`"**, with a provider-specific screenshot guide for setting up auto-forward rules.
- Advanced: "Connect with an app password" → provider picker with deep links to Apple, Yahoo and others' app-password pages, then a test connection.

**Connect accounting:**
- **[QuickBooks Online]**: Intuit sign-in → pick company. Then "Match your QuickBooks projects to your jobs": auto-match by name with one-tap confirm.
- **[Xero]**: same flow.
- **[QuickBooks Desktop]**: "Talk to us" (Conductor setup on their PC).

**Ongoing:**
- A **health chip** on Settings → Connections. It turns red with a [Reconnect] button on `needs_reconnect`, and raises a notification card (see the v2-04 notification design).
- **Data controls:** "Disconnect and delete synced data" is one button.

---

## 9. Security (deltas from v2-04 §5)

**Tokens and secrets:**
- All refresh tokens, IMAP app passwords and webhook verifier secrets go in **Supabase Vault** ([Vault](https://supabase.com/docs/guides/database/vault)).
- The `integrations` row holds only `vault_secret_id`. Decryption happens via a `security definer` function callable by `service_role` only, which checks `company_id`.
- The Graph client credential is a **certificate** in Edge Function secrets. Rotate it yearly.

**Least privilege:**
- Delegated permissions only. No application `Mail.*`. No `Mail.Send` / `gmail.send`.
- Incremental `Mail.ReadWrite` / `gmail.compose` only when drafting is enabled.
- Xero: granular `.read` scopes only.
- QBO: the single accounting scope is unavoidable, so enforce read-only in the adapter with an HTTP method allowlist: GET plus the `query` and `cdc` endpoints.

**Write fence:**
- Each adapter has an explicit allowlist of (method, path) pairs.
- Mail adapters allow exactly one write: draft create/update.
- Unit tests assert that `/send`, `DELETE` and `/move` are unreachable.

**Webhook verification:**

| Provider | Check |
|---|---|
| Graph | `validationToken` echo plus a per-subscription `clientState` secret |
| Gmail | Pub/Sub OIDC JWT audience |
| Intuit | `intuit-signature` HMAC (v2-04) |
| Xero | `x-xero-signature` HMAC |

All of them are idempotent on (provider, event id).

**Data retention defaults (proposal):**
- Message **meta** is kept 90 days, then deleted unless linked to a filed document.
- Bodies are not stored, only fetched on demand. A cache, if any, expires after 24 h.
- **Filed attachments** follow project retention.
- `acct_records.raw` is kept 30 days.
- Everything is purged within 24 h of disconnect.
- This also satisfies Google Limited Use / CASA deletion checks and Xero's "describe how you store" clause ([Xero terms](https://developer.xero.com/xero-developer-platform-terms-conditions)).

**C3 data (platform rule):**
- Accounting vendor records can carry tax IDs (QBO `Vendor.TaxIdentifier`), and bank details can appear in payment records or in emailed W-9 and ACH forms.
- **Adapters must drop these fields before storing anything.** That includes the `raw` JSON: strip by allowlist, not denylist.
- Store only a status, such as "W-9 on file". Leave the data itself in QuickBooks, as `platform/CLAUDE.md` requires.
- An emailed W-9 or ACH form gets filed only to an approved restricted location, never parsed into our tables, without an approved plan.

**AI use:**
- Never train or fine-tune on customer mail or accounting data. This is explicitly required for Xero ([terms](https://developer.xero.com/xero-developer-platform-terms-conditions)) and Google Workspace ([v2-04](../assistant-v2/04-connectors-and-notifications.md)).
- State it in the privacy policy.

**Paperwork:**
- **DATA-MAP:** add new entries for Microsoft Graph, Xero, any IMAP worker host and any unified-API vendor.
- **Sub-processor list:** Nylas/Aurinko/Conductor if used.
- Complete **Microsoft Publisher Attestation**. Its questionnaire doubles as our internal security baseline.

---

## 10. Phased plan: start the slow reviews now

| Phase | When | Build | Reviews / paperwork to start now (owner) |
|---|---|---|---|
| **0. Paperwork** | Week 0–2 | `integrations` additions, Vault helpers, connector interfaces, write-fence tests | **(1)** Microsoft AI Cloud Partner Program account + verification (days to weeks **(estimate)**) → publisher verification. **(2)** Google brand verification + restricted-scope submission (v2-04 Phase 1c; 2–4 months). **(3)** Intuit app assessment questionnaire for production keys (~1 h). **(4)** Xero developer app (Starter). **(5)** Privacy policy and home page on our domain (needed by all four). |
| **1. Microsoft Graph** | Weeks 2–5 | OAuth (work + personal), delta polling of Inbox/Junk/Deleted Items, attachment streaming, drafts, shared-mailbox probe | Publisher Attestation. Test against a GoDaddy-M365 tenant and an Outlook.com account. |
| **1b. Gmail** | Weeks 2–5 (parallel) | Same adapter shape; internal app at Ultra if on Workspace, Testing mode for pilots | CASA once Google requests it |
| **2. QuickBooks Online** | Weeks 4–7 | Read vendors, bills, bill payments, purchases, invoices, payments, projects; CDC sweep + webhooks (CloudEvents) | Production keys from Phase 0 |
| **3. Push** | Weeks 6–8 | Graph subscriptions + lifecycle handling, Gmail Pub/Sub, renewal crons | none |
| **4. Long tail** | Weeks 6–9 | Forwarding inbound address (per-company), IMAP adapter behind a flag (poll), test Edge→993 | Choose Nylas/Aurinko only if IMAP demand exceeds about 15% |
| **5. Xero** | When the 1st Xero customer signs | Granular read scopes, poll + webhooks | Upgrade to Core at the 6th connection |
| **6. QuickBooks Desktop** | On demand | Conductor adapter | Conductor DPA |
| Later | | Sage / construction ERPs via unified accounting API; OneDrive reference attachments (`Files.Read.All`, admin consent) | |

**Critical path:** Google verification and CASA (months). Microsoft is fast once Partner Center verifies us. **Start both in week 0.**

---

## Needs input
- Customer email-provider mix (survey the first 20). Is Ultra on Google Workspace or Microsoft 365, and is it GoDaddy-resold?
- Which domain/legal entity to use for the Microsoft Partner account and Google brand verification. It must match the privacy-policy domain.
- Budget owner for the annual Google CASA, and an actual lab quote.
- Retention periods. 90-day meta and 24 h body cache are proposed above.
- Whether QuickBooks Desktop customers exist in the target list. That decides whether to budget Conductor at $49 per file per month.
- Whether to offer app-password IMAP at all, or only the forwarding address.

## Unverified items to confirm before committing
- Deno TLS sockets to port 993 from Supabase Edge Functions.
- Xero refresh-token rotation behavior, and the exact dates for granular-scope enforcement.
- Whether Intuit's CloudEvents migration deadline was extended to 31 Jul 2026, and whether legacy payloads have stopped.
- QBO `IsProject` / `Job` flags on Customer for reading projects without the premium Projects API.
- Default user-consent behavior in GoDaddy-managed Microsoft 365 tenants.
- Yahoo OAuth commercial-access approval timeline.
- Market-share figures in §1 (all secondary sources).
