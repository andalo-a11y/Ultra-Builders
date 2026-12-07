# 05: Connectors after email and accounting (files, calendar, notes, e-sign, messaging, photos)

Research date: 2026-12-07. Sources are vendor developer docs and pricing pages unless marked **(third-party)** or **(unverified)**. This file does **not** repeat what `docs/research/assistant-v2/04-connectors-and-notifications.md` (called "04" below) already covers: Option A "own OAuth", Vault token storage, the `integrations` table sketch, the Dropbox webhook basics, `drive.file` vs restricted Drive scopes, Drive/Calendar push channel lifetimes, and the notifications design. Gmail, Outlook mail, QuickBooks and Xero are covered elsewhere. Playbook numbers refer to `docs/adr/plan-playbooks.md`.

## Flags first

- **Signatures are C3 data** (`platform/CLAUDE.md`). A signed lien waiver or contract PDF contains signatures. Default design: store the **status** ("Waiver for Bill #123 signed 2026-12-04 via DocuSign") and a link back to the provider, **not** the signed PDF, until the owner approves a plan to keep the files. The same applies to webhook payloads that can carry the signed document (Acrobat Sign's `includeSignedDocuments` flag, [Acrobat Sign webhook APIs](https://developer.adobe.com/acrobat-sign/docs/overview/developer_guide/webhookapis)). Leave it off.
- **Lien waivers and notice deadlines.** The e-sign connectors only report status. They must never decide whether a waiver is conditional or unconditional, or whether a notice deadline was met. Those stay as "Needs your call" cards (CLAUDE.md flag list).
- **Acrobat Sign's API is for Enterprise and developer accounts only.** Adobe's FAQ says API access "is reserved exclusively for enterprise and developer tier accounts" ([Adobe FAQ](https://helpx.adobe.com/sign/faq/api.html)). Most small builders who "use Acrobat" have Acrobat Pro, so an Acrobat Sign connector will not work for them. Read Acrobat Sign's completion emails through the email connector instead (see §2.9).
- **Teams incoming webhooks (Office 365 Connectors) were retired in May 2026.** Use the Workflows app. Workflows posts can't carry interactive POST buttons or a custom bot name ([M365 dev blog](https://devblogs.microsoft.com/microsoft365dev/retirement-of-office-365-connectors-within-microsoft-teams/), [Teams docs](https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/what-are-webhooks-and-connectors)).
- **Slack penalizes reading channel history from apps that aren't in the Marketplace.** Since 2025-05-29, commercially distributed apps outside the Marketplace get `conversations.history` and `conversations.replies` at 1 request per minute and 15 messages per request ([Slack changelog](https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps)). Posting notifications is unaffected. Don't plan on "read Slack for job facts" without a Marketplace listing.
- **SMS needs carrier registration for each customer company.** Under Twilio's ISV model, each end business is its own A2P 10DLC Brand, ideally in its own subaccount ([Twilio ISV guide](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/onboarding-isv)). Every campaign is vetted by hand, and the fees recur (§2.11).
- **A Drive folder picked with `drive.file` probably doesn't expose its files.** Several community reports and a 2021 Stack Overflow answer say picking a *folder* with `drive.file` gives access to the folder object but not the files inside it ([forum](https://groups.google.com/g/google-apps-script-community/c/_W-NKbttfbo), [SO archive](https://kiwix.lema.org/stackoverflow.com_en_all_2023-11/questions/68462168/google-drive-api-permission-to-children-files)) **(unverified, test before building)**. Google's own docs don't say ([scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)). This decides how "watch the Plans folder" can work on Drive (§2.2).
- **Dropbox production review is triggered at 50 linked users.** From the 50th linked user we have two weeks to get production approval, or linking freezes ([Dropbox developer guide](https://docs.dropboxapi.com/dropbox-api/docs/developer-resources/developer-guide)).

---

## 1. What small builders actually use (evidence, and how sure we are)

| Evidence | What it says | Confidence |
|---|---|---|
| Houzz 2025 U.S. State of the Industry (survey of more than 1,500 pros), Appendix J, **general contractors** | Accounting 69%, billing/invoicing 63%, **estimating software 33%**, payments 28%, website 25%, time tracking 20%, CRM 19%, **project management software 16%**, drafting 16% ([PDF, p.17 and p.36](https://st.hzcdn.com/static/econ/2025_US_Houzz_State_of_the_Industry.pdf)). Design-build firms: PM software 36%, estimating 38%. | Good (primary survey, self-reported) |
| NAHB 2025 Member Census | Remodeler members have a median of 5 employees and $2.1M revenue ([Eye on Housing](https://eyeonhousing.org/2026/09/nahb-remodelers-what-the-data-says/)) | Good |
| Spreadsheet share for estimating | Figures from 30% to 78% appear, all from vendors or uncited ([Estimator Suite](https://estimatorsuite.com/research/2026-contractor-software-adoption-survey/), [TruTec citing HCSS](https://trutec.ai/blog/construction-estimating-software-excel)) | **Low**. Only the conclusion is safe: since about 2 in 3 GCs use no estimating software (Houzz), Excel or Google Sheets, or paper, is the norm. |
| Integrations other builder platforms ship | JobTread's native list: QuickBooks, CompanyCam, Slack, Zapier, Stripe, Gusto, Hover, EagleView, with Xero through a partner. It has no Drive, Dropbox or calendar integration ([JobTread](https://jobtread.com/integrations)). Buildertrend's marketplace page lists QuickBooks, Xero, Sage Intacct, Gusto, HubSpot, Salesforce, Pipedrive and Bluebeam ([Buildertrend](https://www.buildertrend.com/marketplace)). | Good for "what competitors ship". Says nothing about usage. |
| CompanyCam | Claims "30,000+" businesses (marketing). It already syncs photos one way to Dropbox and Google Drive, for new projects only ([Dropbox help](https://help.companycam.com/en/articles/10985726-integrate-companycam-dropbox), [Drive help](https://help.companycam.com/en/articles/10629476-integrate-companycam-google-drive)). | Medium |

**Takeaways (opinion):**
- The universal tools are email, QuickBooks and **a file store**, which is Google Drive, Dropbox or OneDrive depending on whether the company "lives in" Google or Microsoft.
- Calendars are next. Inspections and meetings already live in Google or Outlook calendars.
- Notion and Airtable are niche among small builders. The owner uses Notion, so it's high for him and low in general.
- E-sign is common, but which product varies, and the strongest signal is often already in email.
- CompanyCam is the dominant photo app, and many users already mirror its photos into Drive or Dropbox. So a files connector gets us most photos for free.

---

## 2. Connector by connector

Columns are the same throughout: **Do** (use cases tied to playbooks), **Auth / least privilege**, **Review**, **Limits**, **Change detection**, **Tokens**, **Cost**, **Gotchas**, **Store**.

### 2.1 Dropbox (beyond what 04 covers)

- **Do:**
  - Link a project to its Dropbox folder.
  - Playbook 3: find new plan sets in `/Projects/<job>/Plans` and propose "Add Rev C, supersede Rev B".
  - Copy approved documents and photos into the project folder (write).
  - Index specs and contracts so the assistant can cite page and section.
  - Pick up CompanyCam photos that CompanyCam already syncs into Dropbox.
- **Auth / least privilege:**
  - Scoped app with PKCE plus `token_access_type=offline` for a refresh token.
  - Request scopes per authorization with the `scopes` parameter, and ask for more later. Dropbox recommends the least permission, then re-authorizing ([OAuth guide](https://docs.dropboxapi.com/dropbox-api/docs/oauth)).
  - Choose between **App folder** (access only to `/Apps/<our app>`) and **Full Dropbox** ([developer guide](https://docs.dropboxapi.com/dropbox-api/docs/developer-resources/developer-guide)). Builders' plan folders already exist, so an app folder can't read them. We need Full Dropbox with read-only scopes (`files.metadata.read`, `files.content.read`), and `files.content.write` only when copy-to-Dropbox is turned on.
  - The **Chooser** pre-built component needs no production approval because it only gets what the user picks (same guide). It's an option for "pick one file" flows, but it can't watch a folder.
- **Review:**
  - Development status allows up to 500 users.
  - At 50 linked users, apply within 2 weeks or linking freezes. Review only starts at 50 users unless we request early review with evidence.
  - Reviewers reject "unnecessarily broad permission", and the app name can't change after approval ([developer guide](https://docs.dropboxapi.com/dropbox-api/docs/developer-resources/developer-guide)).
- **Limits:**
  - Dropbox publishes no numbers. A 429 means too many calls **or** too many parallel writes to the same namespace.
  - Honor `Retry-After`, back off, and use batch endpoints ([error handling](https://docs.dropboxapi.com/dropbox-api/docs/error-handling)).
  - Serialize writes per namespace.
- **Change detection:** Webhook plus `list_folder/continue` with a stored cursor, as in 04.
- **Tokens:**
  - Access tokens are short-lived. Long-lived tokens are deprecated.
  - Refresh with `grant_type=refresh_token` ([OAuth guide](https://docs.dropboxapi.com/dropbox-api/docs/oauth)).
- **Cost:** No API fee.
- **Gotchas:**
  - **Team accounts and team folders.** Paths differ between namespaces, so use file IDs or namespace paths and never rebuild display paths. A token requesting team scopes is tied to the team, not the admin who approved it ([OAuth guide](https://docs.dropboxapi.com/dropbox-api/docs/oauth)). v1: user scopes only.
- **Store:** Account ID; the linked folder ID and path for each project; a list cursor; and file ID, `rev`, name, size and modified time for files we act on. File bytes are kept only for documents a person approved into Documents.

### 2.1b Dropbox Sign (formerly HelloSign)

- **Do:**
  - Show the status of lien waivers, subcontracts, change orders and contracts: sent, viewed, signed, declined, expired.
  - Playbooks 1 and 4: "Bill #123 from Acme Electric: conditional waiver signed 12/04". (Per company rule, EAS Framing is our own crew, so no waiver is needed.)
  - Later: send a waiver for signature from a template (a write, behind approval).
- **Auth:** Two models:
  - **(a) Customer's own account via OAuth.** Needs **Support-Assisted app approval** before other users can authorize ([OAuth walkthrough](https://developers.hellosign.com/docs/guides/o-auth/walkthrough.md), [app approval](https://developers.hellosign.com/docs/guides/app-approval/overview.md)).
  - **(b) Our own API account sending on the customer's behalf.** We pay per request. Embedded signing needs approval plus the Standard tier or higher ([Dropbox help: API plans](https://help.dropbox.com/plans/how-much-does-the-dropbox-sign-api-cost)).
  - Reading status of requests the builder already sends himself requires (a).
- **Review:**
  - The approval reviewer wants a complete working workflow ("mockups will not be approved").
  - Production calls need a paid API plan.
  - Dropbox Sign states no timeline ([app approval](https://developers.hellosign.com/docs/guides/app-approval/overview.md)).
- **Change detection:**
  - Callbacks (account or app level) as multipart POST.
  - Verify `event_hash` = HMAC-SHA256(api_key, event_time+event_type) and reply 200 with body `Hello API Event Received`.
  - Retries happen 6 times over about 30 h. After 10 consecutive failures, the callback URL is **cleared** ([callbacks walkthrough](https://developers.hellosign.com/docs/guides/events-and-callbacks/walkthrough.md)).
  - Wait for `signature_request_downloadable` before fetching files ([events](https://developers.hellosign.com/docs/events/overview/)). Health checks must detect a cleared URL.
- **Tokens:** OAuth access token lasts about 1 h, plus a refresh token ([OAuth walkthrough](https://developers.hellosign.com/docs/guides/o-auth/walkthrough.md)).
- **Cost:**
  - API tiers are priced by monthly request volume. The official page doesn't publish exact caps.
  - An AWS listing shows Premium at 24,000 signatures per year for $26,400 ([AWS Marketplace](https://aws.amazon.com/marketplace/pp/B09NCPLLLM)) **(third-party)**.
- **Store:** request ID, title, signer roles (name and email are C1/C2), status, timestamps, our linked bill, project or CO. **No signed PDFs** (C3) without an approved plan.

### 2.2 Google Drive (beyond 04)

- **Do:** Same as Dropbox: project folder link, plan-set intake, document copy, photo pickup. Also **Google Sheets** estimates and trackers (§2.10).
- **Auth / least privilege:**
  - Keep `drive.file` (non-sensitive) with the **Google Picker**.
  - Picker setup needs the Picker and Drive APIs, an API key, and the project number via `setAppId`, which must be the same project as the OAuth client ([Picker sample](https://developers.google.com/workspace/drive/picker/guides/sample)).
  - **Folder gotcha (flags):** if picking a folder doesn't grant its contents, there are two workarounds:
    - (1) The user picks the files themselves, using select-all inside the folder view, each time new plans arrive. That's poor for "watch the Plans folder".
    - (2) Request `drive.readonly`, which is **restricted**: CASA plus annual reassessment, the same burden as Gmail ([scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)).
  - Recommendation: v1 uses `drive.file`, and Plans arrive mainly **from email** (Playbook 3). Drive is a destination where we create the project folder ourselves, so we own it and can see everything inside it, plus a picker for one-off imports. Re-evaluate `drive.readonly` only if Gmail's CASA is already happening, since it could ride the same assessment (04 recommends one submission) **(opinion)**.
- **Limits:**
  - 1,000,000 quota units per minute per project and 325,000 per minute per user. Writes cost 50 units.
  - Uploads up to 750 GB per user per day.
  - 403 `userRateLimitExceeded` and 429 mean exponential backoff ([limits](https://developers.google.com/workspace/drive/api/guides/limits)).
- **Change detection, tokens, review:** As in 04. Bundle with the Gmail verification.
- **Store:** Drive file and folder IDs, names, `md5Checksum` or `headRevisionId`, and the project link. Bytes only for approved documents.

### 2.3 Microsoft OneDrive / SharePoint

- **Do:** The same files use cases for Microsoft 365 shops. Many builders keep jobs in a SharePoint document library or a Teams channel's Files tab, which is SharePoint underneath.
- **Auth / least privilege:**
  - Multi-tenant Entra app with delegated permissions and `offline_access`.
  - Options from narrowest to broadest:
    - **`Files.ReadWrite.AppFolder`.** Our own folder only. Same limitation as Dropbox App folder.
    - **`Files.SelectedOperations.Selected` / `Sites.Selected`.** Access to one file, folder, list or site, and **only after an explicit grant call** (`POST …/permissions`) in addition to consent. Now supported for delegated use. Managing the grants needs high rights such as `Sites.FullControl.All` or Owner on the parent ([Selected permissions](https://learn.microsoft.com/en-us/graph/permissions-selected-overview)). This fits IT-managed tenants, not a 5-person builder **(opinion)**.
    - **`Files.Read` / `Files.Read.All`** (delegated). The app can never exceed the signed-in user's own access ([Selected overview, "How access is calculated"](https://learn.microsoft.com/en-us/graph/permissions-selected-overview)).
  - Plan: **`Files.Read.All` delegated** for v1, read-only, adding `Files.ReadWrite.All` only for copy-in. Whether `Files.Read.All` needs admin consent **(unverified; check the permissions reference)**.
  - **File Picker v8:** runs on the user's delegated rights. It needs SharePoint tokens, not Graph tokens, and returns `{id, driveId, @sharePoint.endpoint}` for each pick. Upload is enabled when the app has `Files.ReadWrite.All` ([File Picker v8](https://learn.microsoft.com/en-us/onedrive/developer/controls/file-pickers/)).
- **Review / verification:**
  - **Publisher verification** is free and needs a Microsoft AI Cloud Partner Program account plus a publisher domain that isn't `*.onmicrosoft.com`. It "can be verified in minutes" once those exist.
  - Without it, tenants with risk-based step-up consent block users from consenting to newer multi-tenant apps that request more than basic sign-in ([publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)). **Do this before the first customer.**
  - It's much lighter than Google CASA.
- **Limits:** SharePoint/OneDrive throttling is resource-unit based and documented separately. Honor `Retry-After`. The global Graph cap is 130,000 requests per 10 s per app ([throttling](https://learn.microsoft.com/en-us/graph/throttling-limits)).
- **Change detection:**
  - Graph change notifications on `driveItem` (OneDrive for Business: **root folder only**). Maximum subscription life is 42,300 min (under 30 days), with notification latency under 1 min on average and up to 6 h.
  - SharePoint `list` subscriptions behave the same way.
  - Then run **delta query** with a stored token ([change notifications](https://learn.microsoft.com/en-us/graph/change-notifications-overview)).
  - Renew with `pg_cron`, and add a daily delta sweep.
- **Tokens:**
  - Refresh tokens last 90 days by default (24 h for SPA redirect URIs, so do the token exchange server-side, not as an SPA).
  - They are replaced on every use, and the old one isn't revoked, so delete it ourselves.
  - Admin actions or user revocation can kill them at any time ([refresh tokens](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens)).
- **Cost:** None.
- **Gotchas:**
  - Personal and work accounts need different picker configs (`consumers` authority, `OneDrive.ReadOnly` scope).
  - Teams channel files live in a SharePoint site.
  - Customers may have Conditional Access policies.
- **Store:** tenant ID, user OID, drive ID, item IDs, eTag/cTag, delta token, subscription ID and expiry.

### 2.4 Google Calendar

- **Do:**
  - Morning brief (Playbook 5): today's inspections and meetings.
  - Playbook 2: after approval, **write** a proposed inspection or walkthrough as an event ("Framing inspection, 225 N Willow, 9:00").
  - Notice an inspection that moved.
- **Auth / least privilege:**
  - Reads: `calendar.events.readonly`.
  - Writes:
    - **`calendar.app.created`**: we create a secondary "Ultra – Inspections" calendar and only touch that one. Narrowest.
    - **`calendar.events.owned`**: write onto the user's own calendars.
  - Google doesn't label sensitivity on this page ([Calendar scopes](https://developers.google.com/workspace/calendar/api/auth)). The verification rules (privacy policy, demo video, scope justification) are on [Google's verification requirements](https://support.google.com/cloud/answer/13464321). Same submission as Gmail (04).
  - Recommendation: `calendar.events.readonly` plus `calendar.app.created`. Owners subscribe their phone to the dedicated calendar (opinion).
- **Limits:** 10,000 requests per minute per project and 600 per minute per user. Writing quickly to one calendar can trigger "operational limits" ([quota](https://developers.google.com/workspace/calendar/api/guides/quota)).
- **Change detection:** Poll with `syncToken` for the brief, as in 04.
- **Store:** calendar IDs, event IDs, start and end, title, location, and the project link. Attendee emails only if needed.

### 2.5 Outlook Calendar (Microsoft 365)

- **Do:** Same as Google Calendar.
- **Auth:** `Calendars.Read` / `Calendars.ReadWrite`, delegated, with **no admin consent required** ([permissions reference](https://learn.microsoft.com/en-us/graph/permissions-reference)). It's the same Entra app as OneDrive and Outlook mail, using incremental consent.
- **Limits:** The Outlook service allows 10,000 requests per 10 min **per app per mailbox**, 4 concurrent requests, and 150 MB of uploads per 5 min ([throttling](https://learn.microsoft.com/en-us/graph/throttling-limits)).
- **Change detection:**
  - `event` subscriptions last up to 10,080 min (under 7 days), or 1,440 min with rich notifications.
  - There is a cap of 1,000 subscriptions per mailbox across all apps ([change notifications](https://learn.microsoft.com/en-us/graph/change-notifications-overview)).
  - For the brief, a calendarView delta poll is enough.
- **Store:** As in §2.4.

### 2.6 Notion (owner uses daily)

- **Do:**
  - **Import** notes and trackers on first run, such as a project list or punch lists, with a proposal for each item.
  - Ongoing: read a "Job notes" data source for facts (Playbook 2) and optionally **write** a daily project-update page (approval-gated).
  - The assistant cites the Notion page as a source.
- **Auth / least privilege:**
  - OAuth (public) integration.
  - During authorization the user **picks the pages and databases** to share. The picker only shows pages the user has full access to. Each user authorizes separately.
  - The token response includes `access_token`, `refresh_token`, `bot_id` and `workspace_id` ([authorization](https://developers.notion.com/docs/authorization)).
  - Request only the read-content capability (plus insert if we write). Capabilities are chosen per integration.
- **Review:** None is documented for OAuth use. A gallery listing is optional **(unverified)**.
- **Limits:**
  - 180 requests per min (about 3/s) per connection, or 600 per min on Business and Enterprise plans.
  - Querying a data source is about 3/s per connection, and the workspace has a shared budget.
  - Payloads are capped at 1,000 blocks and 500 KB. Rich text is 2,000 characters per element, arrays 100 elements.
  - Honor `Retry-After` on 429 and 529 ([request limits](https://developers.notion.com/reference/request-limits)).
- **Change detection:**
  - Webhooks are configured per connection and verified with a one-time `verification_token`. Requests are signed with `X-Notion-Signature` (HMAC-SHA256).
  - Payloads are **metadata only**, and `page.content_updated` is batched, so allow minutes of delay ([webhooks](https://developers.notion.com/reference/webhooks)).
  - Polling `search` with `last_edited_time` works as a fallback.
- **Tokens:** Refreshing returns a new access token **and a new refresh token**, so treat it like QBO: row lock and store the latest one ([authorization](https://developers.notion.com/docs/authorization)).
- **Cost:** None.
- **Gotchas:**
  - API version 2025-09-03 moved databases to **data sources** (`data_source.schema_updated` events).
  - Pin a `Notion-Version` header.
  - Schemas are user-defined, so mapping "Status" or "Job" columns needs a one-time **mapping card**.
- **Store:** workspace ID, bot ID, shared page and data-source IDs, our column mapping, `last_edited_time` cursors. Content is fetched on demand. Only extracted facts are kept, each with its source link.

### 2.7 Airtable

- **Do:** Same pattern as Notion for companies that track jobs, selections or subs in Airtable: import, read facts, optionally write status.
- **Auth / least privilege:**
  - OAuth with **PKCE (S256)**.
  - Scopes: `data.records:read`, `schema.bases:read`, `webhook:manage`, plus `data.records:write` only if writing ([scopes](https://airtable.com/developers/web/api/scopes)).
  - Users can add or revoke bases for a token at any time. Enterprise admins can block bases or allowlist integrations by Client ID ([OAuth reference](https://airtable.com/developers/web/api/oauth-reference)).
- **Review:** No app review is documented. Production needs a ToS URL, support email and privacy policy URL (same page).
- **Limits:** **5 requests per second per base**, and 50/s per user for personal tokens. A 429 forces a **30 s** wait ([rate limits](https://airtable.com/developers/web/api/rate-limits)). Queue each base separately.
- **Change detection:**
  - Webhooks send a ping with no payload, then we call "list payloads".
  - OAuth or personal-token webhooks **expire after 7 days unless refreshed**.
  - The MAC is in `X-Airtable-Content-MAC` (HMAC-SHA256 with the base64-decoded secret) ([webhooks](https://airtable.com/developers/web/api/webhooks-overview)).
  - Refresh daily with `pg_cron`.
- **Tokens:**
  - Access tokens last 60 min. Refresh tokens last 60 days and **rotate**: the old pair is invalidated ([OAuth reference](https://airtable.com/developers/web/api/oauth-reference)).
  - A company that doesn't open the app for 60 days must reconnect, unless our refresh job keeps the token alive (it should).
- **Store:** base, table and field IDs, the mapping, the webhook ID, cursor and expiry.

### 2.8 DocuSign

- **Do:** Same as Dropbox Sign: waiver, subcontract and CO status, and later "send from template".
- **Auth:**
  - Authorization Code grant (confidential), scope `signature` (+ `extended` so refresh tokens renew).
  - Access token `expires_in` was 28,800 s (8 h) in the example. Refresh tokens last "typically around 30 days", and without `extended` they keep the original expiry.
  - Discover the account's `base_uri` through `/oauth/userinfo`, which is itself rate-limited ([auth code token](https://developers.docusign.com/platform/auth/authcode/authcode-get-token/), [auth overview](https://developers.docusign.com/platform/auth/)).
- **Review:**
  - Go-Live review: manual reviews take "typically 24–48 hours".
  - Production needs a paid account. ISV partners may get a free management account ([Go-Live](https://developers.docusign.com/platform/go-live/)).
  - Polling violations can **fail Go-Live**.
- **Limits:** 3,000 calls per hour per account by default, with 30-s bursts of 500 in production. Envelope status may be polled **at most once per 15 min per envelope** ([rules and limits](https://developers.docusign.com/docs/esign-rest-api/esign101/rules-and-limits/)).
- **Change detection:**
  - Connect webhooks, at account level or envelope level. Retries at 5 min … 1 day, then daily for 15 days ([Connect](https://developers.docusign.com/platform/webhooks/connect/)).
  - HMAC is available, using `X-DocuSign-Signature-N` headers. Keys can't be created through the API, but integrators can use their own key with `integratorManaged` ([HMAC setup](https://developers.docusign.com/platform/webhooks/connect/setting-up-hmac/), [DocuSign blog](https://www.docusign.com/blog/developers/introducing-hmac-partners-docusign-connect)).
  - Account-level Connect is a plan-dependent "premium" feature **(plan matrix unverified)**.
  - For envelopes the builder sends outside our app, poll the status-changes list at 20-min intervals or more.
- **Cost:** Nothing to us. Whether the customer's plan allows third-party API access **(unverified)**.
- **Store:** envelope ID, status, recipients' status, timestamps, the link. No documents (C3).

### 2.9 Adobe Acrobat Sign (the "Acrobat" half of "Acrobat 365")

- **Do:** Same status use case.
- **Auth:**
  - OAuth with scopes such as `agreement_read` and `webhook_read`/`webhook_write`. Older docs add `:self`, `:group` or `:account` modifiers.
  - Access tokens last 1 h. Refresh tokens expire after **60 days of inactivity** ([Managing OAuth tokens](https://opensource.adobe.com/acrobat-sign/developer_guide/oauth.html), page about 3 years old, so **re-check**).
- **Eligibility: the blocker.** API access needs Enterprise or developer tier ([FAQ](https://helpx.adobe.com/sign/faq/api.html)). Acrobat Pro's built-in e-sign doesn't include the API, according to an Adobe community answer ([community](https://community.adobe.com/t5/adobe-acrobat-sign-discussions/what-adobe-plan-is-needed-to-use-adobe-acrobat-sign-api/m-p/15591281)) **(community)**.
- **Change detection:**
  - Webhooks with verification of intent: echo the `X-AdobeSign-ClientId` header or `xAdobeSignClientId` in the body. Webhooks can be scoped to ACCOUNT, GROUP, USER or RESOURCE ([webhook APIs](https://developer.adobe.com/acrobat-sign/docs/overview/developer_guide/webhookapis)).
- **Recommendation:**
  - Don't build a direct connector for small builders.
  - Instead, Playbooks 1 and 4 recognize **e-sign completion emails** (Acrobat Sign, DocuSign and Dropbox Sign all email a "completed" notice). The email connector then gives a status card ("Looks like the lien waiver for Bill #123 was signed 12/04, from the Adobe completion email. Mark received?").
  - This "email-as-connector" fallback covers any e-sign tool **(opinion)**.

### 2.10 Spreadsheets: Google Sheets and Excel (estimating)

- **Do:**
  - Read an existing estimate or budget sheet to compare against QuickBooks job costs.
  - Read a selections tracker.
  - **Export** our tables in the CSV column order of `01-estimating/` templates. Export needs no connector, just a download.
- **Auth:**
  - Sheets: use **`drive.file` with the Picker**. It's non-sensitive and works with the Sheets API on picked files. `spreadsheets` and `spreadsheets.readonly` are **sensitive** ([Sheets scopes](https://developers.google.com/workspace/sheets/api/scopes)).
  - Excel: the Graph workbook API on the picked OneDrive file, with the same Files permission as §2.3.
- **Gotcha:** Estimates are free-form, so the parser needs a one-time "which column is cost code, qty, unit price?" mapping card. Never infer unit prices (CLAUDE.md).
- **Store:** file ID, sheet and range mapping, and a hash of the last read.

### 2.11 SMS (Twilio)

- **Do:**
  - Outbound only at first: high-severity alerts to the owner or PM, and inspection reminders to the crew.
  - Inbound later: "reply 1 to approve" is **not** an acceptable approval for money actions (opinion: SMS isn't authenticated). Use SMS as a nudge with a deep link to the card.
- **Compliance:**
  - A2P 10DLC requires each customer company to be registered as a Brand under our ISV account, ideally one subaccount per customer ([ISV guide](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/onboarding-isv)).
  - Alternative: one platform-level campaign for **our own** account-notification messages to the users who signed up. Whether the ISV rules allow a single platform brand for messages from us (not the builder) to its users needs checking with Twilio **(unverified)**.
- **Cost:**
  - $0.0083 per outbound or inbound segment, plus carrier fees (e.g., $0.0035 AT&T, $0.0045 T-Mobile).
  - Long code is $1.15 per month and toll-free $2.15 ([Twilio US pricing](https://www.twilio.com/en-us/sms/pricing/us)).
  - Registration since Aug 2025, according to Twilio's help center:
    - Sole-prop or low-volume brand: $4.50 one-time.
    - Standard brand: $46.
    - Campaign vetting: $15 one-time.
    - Monthly campaign fee: $1.50–$10 ([Twilio help](https://help.twilio.com/articles/1260803965530-What-pricing-and-fees-are-associated-with-the-A2P-10DLC-service-), via search snippet; **re-check**).
- **Timeline:** Campaign vetting is manual. Twilio's ISV page gives no timeline **(unverified, commonly days to weeks)**.
- **Store:** phone numbers (C2), opt-in and opt-out records (needed for compliance), message SIDs and status. No message bodies beyond 30 days (proposal).

### 2.12 Slack and Microsoft Teams (messaging)

- **Do:** Post the morning brief and high-severity cards into a company channel, with a deep link back to the app. Reading chat for facts is out of scope for v1.
- **Slack:**
  - The **`incoming-webhook`** scope makes the installing user pick the channel during OAuth. The channel and name can't be overridden ([incoming webhooks](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks)). Add `chat:write` only if we need threads or updates.
  - Marketplace listing needs **10+ active workspaces**. Preliminary review takes up to 10 business days, functional review up to **10 weeks**. Only scopes for features that already exist are approved ([review guide](https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide)).
  - Posting doesn't need the Marketplace. Reading history does, in practice (flags).
- **Teams:**
  - Simplest path: the user creates a **Workflows** webhook in the channel and pastes the URL. No interactive buttons, generic identity (flags).
  - Richer path: a Teams bot app (Bot Framework) or Graph `ChannelMessage.Send`, which is delegated with no admin consent ([permissions reference](https://learn.microsoft.com/en-us/graph/permissions-reference)). Channel-message POST is limited to 1 rps per channel and 50 rps per app per tenant ([throttling](https://learn.microsoft.com/en-us/graph/throttling-limits)).
  - v1: Workflows URL.
- **Store:** team or workspace ID, channel ID, the webhook URL (**a secret, so keep it in Vault**), install user.

### 2.13 CompanyCam (photos)

- **Do:**
  - Pull new photos per project, matched by address or name through a mapping card.
  - Attach photos to daily updates (Playbook 2), and to CO and claim backup with date, GPS and tags as **facts**.
  - Optional: tag photos back.
- **Auth:**
  - OAuth authorization-code flow. Access token `expires_in` is 7,200 s, with refresh tokens ([OAuth docs](https://docs.companycam.com/docs/oauth)). The partner guidelines require OAuth "if at all possible" ([Partnering](https://docs.companycam.com/docs/partnering-with-companycam)).
  - Scopes are read/write/destroy plus resource scopes **(third-party list, unverified)** ([apis.io](https://apis.io/scopes/companycam/companycam-scopes/)).
- **Plan gate:** API access is on Pro, Premium and Elite only.
- **API version:** The legacy API is "deprecating early 2027", and new work should use `developers.companycam.com` ([welcome](https://companycam.readme.io/docs/welcome.md)). **Build against the new API only.**
- **Change detection:** Webhooks such as "photo tagged", created through the API. Signing via `X-CompanyCam-Signature` according to Hookdeck **(third-party)** ([Hookdeck](https://hookdeck.com/webhooks/platforms/guide-to-companycam-webhooks-features-and-best-practices.md)).
- **Shortcut:** Many users already sync CompanyCam to Dropbox or Drive (§1). So **v1 = get photos through the files connector**, and a direct CompanyCam connector only when tags, GPS or comments matter.
- **Store:** project ID mapping, photo ID, captured time, coordinates, tags, and our thumbnail. Photos of people's homes are customer data, so add a DATA-MAP row.

### 2.14 Box

- **Do:** Files use cases for the rare builder on Box. Low priority.
- **Auth and tokens:** OAuth 2.0. Access tokens last 60 min. Refresh tokens last 60 days **or one use** ([tokens](https://developer.box.com/guides/authentication/tokens/)).
- **Limits:** 1,000 requests per min per user and 240 uploads per min per user. Search is limited per user and per enterprise ([rate limits](https://developer.box.com/guides/api-calls/permissions-and-errors/rate-limits/)).
- **Change detection:** Webhooks v2 are set on files or folders, **not the root**, with 5 retries and payload verification ([webhooks](https://developer.box.com/guides/webhooks/)). That fits a "linked project folder" model well.
- **Review:** Enterprise admins may need to authorize the app **(unverified)**.

---

## 3. Build order

### 3a. For this owner (Dropbox, Drive and Notion daily; Gmail and QBO handled elsewhere)

| # | Connector | Why now | Playbooks it unlocks | Effort (estimate) |
|---|---|---|---|---|
| 1 | **Dropbox** (Full Dropbox, read-only scopes first) | His plans, specs, contracts and photos live there. No security assessment. Dev status covers Ultra plus pilots up to 50 users. | 3 Plans (save into the project folder), 2 Project update (facts from specs and contracts with page cites), photos via CompanyCam sync | 1–2 wks |
| 2 | **Google Calendar** (`events.readonly` + `app.created`) | Rides the Gmail Google verification. Inspections are the most time-critical facts. | 5 Morning brief, 2 (approved inspection events) | 1 wk |
| 3 | **Google Drive** (`drive.file` + Picker; app-created project folders) | Same Google submission. Covers a second file store with no CASA. | 3, Sheets estimates | 1–2 wks |
| 4 | **Notion** (read; write later) | He keeps notes and trackers there. Import once, then read facts. | First-run import, 2 | 1–2 wks |
| 5 | **E-sign status via email** (no vendor API) | Waivers and contracts status at zero connector cost | 1 Unpaid bills (waiver received), 4 Draws | days, inside the Gmail work |
| 6 | **Dropbox Sign** (OAuth, status only) | Only if he signs through Dropbox Sign (Needs input). Comes from the same vendor he already uses. | 1, 4 | 1–2 wks + approval |

### 3b. For typical small builders (multi-company, after the above)

1. **Files: Google Drive, Dropbox, and OneDrive/SharePoint.** Every company has one. Do Microsoft publisher verification early, because it's cheap and unblocks consent.
2. **Calendar: Google and Outlook.** The same Entra app as Outlook mail, with no admin consent.
3. **Messaging out: Slack incoming webhook and the Teams Workflows URL.** Days of work, high visibility.
4. **E-sign status:** the email fallback first, then **DocuSign** (most common outside Dropbox; quick Go-Live), then Dropbox Sign. **Acrobat Sign only for Enterprise customers.**
5. **SMS (Twilio).** Only once per-company 10DLC onboarding is automated in our signup flow.
6. **CompanyCam direct.** Only when tags or GPS are needed. Must be the new API (legacy dies early 2027).
7. **Spreadsheets** (Sheets and Excel through the files connectors), **Airtable**, **Box**. On demand.

Rationale: in the Houzz data, GCs' top software is accounting and billing, and only 16% use PM software. The product wins by plugging into the file store and calendar they already have, not by asking them to move data (opinion).

---

## 4. One connector framework

### 4.1 Registry (code, versioned in repo; not a DB table)

```ts
type Capability =
  | 'files.read' | 'files.write' | 'files.watch' | 'files.pick'
  | 'calendar.read' | 'calendar.write'
  | 'notes.read' | 'notes.write' | 'records.read' | 'records.write'
  | 'sign.status' | 'sign.send'
  | 'photos.read'
  | 'notify.post' | 'sms.send'
  | 'mail.read' | 'mail.draft' | 'accounting.read';   // covered elsewhere

interface ConnectorDef {
  id: 'dropbox' | 'gdrive' | 'onedrive' | 'gcal' | 'outlook_cal' | 'notion' | 'airtable'
    | 'dropbox_sign' | 'docusign' | 'acrobat_sign' | 'box' | 'slack' | 'teams_workflow'
    | 'twilio' | 'companycam' | 'email_esign';      // virtual connector built on mail.read
  label: string; vendorGroup?: 'google' | 'microsoft';  // one OAuth grant, incremental scopes
  auth: { type: 'oauth2_pkce' | 'oauth2' | 'webhook_url' | 'platform'; authorizeUrl?: string; tokenUrl?: string;
          refreshRotates: boolean; refreshIdleDays?: number };   // e.g. Airtable 60, Acrobat 60, MS 90
  capabilities: Partial<Record<Capability, { scopes: string[]; risk: 'read' | 'write' }>>;
  changeDetection: 'webhook+cursor' | 'subscription+delta' | 'poll';
  renewEvery?: string;          // '1d' Airtable webhook (7-day expiry), '25d' Graph driveItem, '6d' Graph event
  rateLimit: { key: 'connection' | 'base' | 'namespace' | 'account'; rps: number };  // Airtable 5/base, Notion 3
  review: { status: 'none' | 'dev_cap' | 'pending' | 'approved'; note: string };     // drives "beta" badges
  dataClasses: string[];        // must match DATA-MAP rows
}
```

- Least privilege comes from **capability → scopes**. A company turning on "Copy approved plans to Dropbox" triggers incremental consent for `files.content.write`, and nothing broader is asked up front.
- `email_esign` is a virtual connector that provides `sign.status` from `mail.read`. Playbooks can't tell it apart from DocuSign, apart from confidence.

### 4.2 Tables (proposal; each needs DATA-MAP rows and owner OK before any migration)

- **`connections`** (extends 04's `integrations`): `id, company_id, connector_id, external_account_id, display_name, granted_scopes[], capabilities[], status ('ok'|'degraded'|'needs_reconnect'|'paused'|'revoked'), vault_secret_id, token_expires_at, refresh_idle_deadline, connected_by, connected_at, last_success_at, last_error_code, last_error_at`.
  - RLS: company admins can read, nothing else is client-readable.
  - Tokens live **only** in Vault (04 §5).
- **`connection_resources`**: what the user linked. `connection_id, kind ('folder'|'calendar'|'data_source'|'base'|'channel'|'project'), external_id, name, project_id NULL, mapping jsonb` (column mapping for Notion, Airtable or Sheets).
- **`sync_cursors`**: `resource_id, cursor_kind ('dropbox_cursor'|'delta_token'|'sync_token'|'webhook_id'), value, expires_at`.
- **`sync_jobs`**: a queue. `id, connection_id, kind ('initial'|'incremental'|'renew_subscription'|'refresh_token'|'sweep'), run_after, attempts, locked_until, last_error`.
  - Run by `pg_cron` every minute calling a worker Edge Function.
  - Per-connection serialization avoids refresh-token rotation races (Notion, Airtable, Box and MS all rotate).
  - Per-`rateLimit.key` token buckets.
- **`webhook_inbox`**: raw event metadata. Verify the signature, insert, return 2xx fast, and let the worker process it. Handles Dropbox Sign's 30-s timeout and body echo, Dropbox's 10 s, and DocuSign/Notion retries. Dedupe by provider event ID.
- **`connector_events`** (audit; same as 04 `integration_events`).

### 4.3 Health and reconnect UX for non-technical owners

- One **Connections** page with a card per tool: a green, amber or red dot, "Last checked 6:02 am", and what it's used for ("Reads plan sets from Dropbox › Projects").
- **Health checks** run hourly via `sync_jobs`:
  - token refresh success;
  - `refresh_idle_deadline` approaching (Airtable 60 d, Acrobat 60 d idle, MS 90 d);
  - webhook or subscription expiry (Airtable 7 d, Graph event 7 d, driveItem 30 d);
  - **Dropbox Sign callback URL cleared** after 10 failures;
  - Slack or Teams webhook returning 404;
  - Dropbox app frozen at the 50-user production gate;
  - CompanyCam legacy-API deprecation.
- **Plain-language states**, never error codes:
  - "Dropbox needs you to sign in again (it was disconnected on Dec 3). Your plan imports are paused." [Reconnect]
  - "Google Calendar is working, but nothing is linked yet." [Pick a calendar]
- **Reconnect** reuses the same OAuth flow with `prompt=consent` where needed, keeps `connection_resources`, and rebinds cursors. A dropped history means a sweep job, not data loss.
- **Escalation:** in-app card on the first failure, push or email after 24 h, and the morning brief lists broken connections. One notice per connection per state (`dedupe_key = conn:<id>:needs_reconnect`, same notifications table as 04).
- **Disconnect:** revoke at the provider, delete the Vault secret, delete subscriptions and webhooks, and purge cached content per retention. Keep the audit log.

### 4.4 Playbooks consume capabilities, not vendors

Each playbook step declares what it **requires** and what is **optional**:

```ts
const plansFromEmail: PlaybookSpec = {
  id: 'plans_from_email',
  requires: ['mail.read'],                       // Gmail or Outlook
  optional: { 'files.write': 'copy approved sheet sets to the project folder',
              'files.watch': 'also watch linked Plans folders' },
};
```

At run time a resolver picks the company's healthy connection for each capability, using the order "linked to this project" → company default → none.

- **"Plans from email":**
  - Reads the email.
  - Proposes the document card.
  - On approval, stores it in Documents. If `files.write` exists, the same approval also copies it to "Dropbox › 225 N Willow › Plans" or the Drive or OneDrive equivalent. The step code calls `files.write(resource, name, bytes)` and never knows which vendor it is.
  - If `files.watch` exists on a linked Plans folder, new files from that folder enter the same pipeline.
- **"Waiver received" (Playbook 1 and 4):** requires `sign.status` from DocuSign, Dropbox Sign, Acrobat Sign **or** `email_esign`.
- **Morning brief:** `calendar.read` (any), `notify.post` (Slack or Teams, optional), `sms.send` (optional).
- **Missing capability → a setup card, not a failure:** "Connect a calendar so tomorrow's inspections show up here" [Google] [Outlook] [Skip].

This keeps playbook specs and their fixture tests vendor-neutral. Each connector gets a **contract test suite** for each capability (fake server fixtures for list, read, watch, the cursor-expired path, 429 with Retry-After, and revoked tokens), so adding OneDrive later means passing the `files.*` suite, not editing playbooks.

---

## 5. Needs input / to verify

- **Owner:**
  - Which e-sign tool does Ultra use for waivers and subcontracts (Dropbox Sign, DocuSign, Adobe, or paper)?
  - Is Ultra's Dropbox a Business **team** account (team folders) or personal?
  - Which Notion databases matter (project list, punch lists)?
  - Should approved documents be copied *into* Dropbox (write scope), or only read?
- **Verify by test:**
  - `drive.file` folder-pick behavior.
  - `Files.Read.All` delegated admin-consent requirement.
  - Calendar scope sensitivity labels in the consent-screen config.
- **Verify with vendor:**
  - Dropbox Sign API tier caps and whether OAuth requests bill the user's plan.
  - DocuSign Connect plan availability and customer-plan API eligibility.
  - Twilio ISV brand model for platform-originated notifications, and vetting timelines.
  - Current A2P fees.
  - CompanyCam new-API scopes and webhook signing.
- **DATA-MAP rows needed** before any code: connections, connection_resources, sync_cursors, sync_jobs, webhook_inbox. New third parties: Dropbox, Google, Microsoft, Notion, Airtable, DocuSign, Dropbox Sign, Adobe, Twilio, Slack, CompanyCam, Box.
