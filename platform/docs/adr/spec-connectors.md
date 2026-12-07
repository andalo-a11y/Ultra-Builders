# Spec: connectors — every tool a company uses, one framework (draft for owner OK)

Owner, 2026-12-07: "go in order for each service. So after the emails will be QuickBooks, and then … whatever people use
… Airtable, Acrobat 365, Dropbox, Notion … they need to be able to connect them … the most important features based off
what I use." Sources: `docs/research/playbooks/04-email-and-accounting-connectors.md` (CON) and
`05-other-connectors.md` (OTH), `docs/research/assistant-v2/04-connectors-and-notifications.md` (V2).

## 0. Flags first
- **Signatures are C3 data.** Signed waivers/contracts: store the *status* and a link, never the signed PDF, unless the
  owner approves a plan (OTH flags; platform/CLAUDE.md).
- **Lien waivers and notice deadlines** are never decided by a connector — always a "Needs your call" card.
- **Slow approvals start now** (they gate selling, not Ultra's own use): Google app verification + CASA for Gmail
  (~2–4 months), Microsoft publisher verification (needs a Microsoft partner account and our own domain), Intuit app
  review, Dropbox production review before the 50th linked user (CON §10, OTH flags).

## 1. The rule: playbooks use capabilities, not vendors
Each playbook declares what it needs (`mail.read`, `accounting.read`, `files.write`, `calendar.read`, `sign.status`, …);
at run time the company's healthy connection for that capability is used (project-linked first, then company default).
A missing capability is a setup card ("Connect a calendar so tomorrow's inspections show up here" [Google] [Outlook]
[Skip]), never a failure (OTH §4.4). So a company on Outlook + Xero + OneDrive gets the same Unpaid bills playbook as
Ultra on Gmail + QuickBooks + Dropbox.

**Built so far (code, tested, not connected to anything yet)** — plain-words list of every rule: `docs/playbooks/RULEBOOK.md`:
- `connectors/mail/` — Gmail and Outlook adapters, sweeps, collection, coverage gaps, sender authentication (DMARC).
- `connectors/accounting/` — QuickBooks Online and Xero adapters (payment method, bank account, dates validated).
- `connectors/files/` — Dropbox, Google Drive, OneDrive/SharePoint; jobsite photo day folders.
- `connectors/calendar/` — Google/Outlook events; inspection lifecycle.
- `connectors/notes/` — Notion, Airtable, Sheets/Excel import; `connectors/notify/` — Slack/Teams.
- `connectors/registry.ts`, `oauth.ts` — capabilities, health, signed OAuth state + PKCE.
- `playbooks/` — Unpaid bills, Plans & documents, Draws & payments, project matching, flags, e-sign, cards, morning
  brief, reports, run control. Two adversarial security reviews (2026-12-07), all findings fixed with tests.

## 2. Build order (owner's tools first, then what customers use)

| # | Service | Capabilities | Scopes (least privilege) | Approval needed to sell | What it does in the product |
|---|---|---|---|---|---|
| 1 | **Gmail** | mail.read (+ mail.draft later) | `gmail.readonly` (+ `gmail.compose` later) | Google verification + CASA (restricted scope), annual | Unpaid bills, Plans from email, Project update; confirmations in Trash (Spam not readable) |
| 1 | **Outlook / Microsoft 365** (work + personal) | mail.read (+ draft) | `Mail.Read`, `Mail.Read.Shared`, `offline_access`, `User.Read` | Publisher verification (free); tenant admin approval only where the company restricts consent | Same as Gmail; Junk, Deleted Items and Recoverable Items readable |
| 1 | **Forwarding address** (Yahoo, iCloud, GoDaddy mail, anything) | mail.read (pushed) | none — the company forwards bills to `<company>@in.<our domain>` | none | Same playbooks; no Trash search (confirmations must be forwarded too) |
| 2 | **QuickBooks Online** | accounting.read | `com.intuit.quickbooks.accounting` (read used only) | Intuit app review | Bills, payments, vendors, projects; change feed reaches back only 30 days |
| 2 | **Xero** | accounting.read | `accounting.invoices.read`, `accounting.payments.read`, `accounting.contacts.read` | Xero partner certification; paid past 5 connections | Same; terms forbid training AI on their data (we don't) |
| 2b | QuickBooks Desktop | accounting.read | via a hosted service (~$49/company file/month) | vendor contract | Only on request |
| 3 | **Dropbox** | files.read → files.write, files.watch | `files.metadata.read`, `files.content.read` (+ `files.content.write` when "copy plans to Dropbox" is turned on) | Production review before 50 linked users | Plans/specs/contracts with page cites; site photos (incl. CompanyCam's Dropbox sync); copy approved plan sets to the job folder |
| 4 | **Google Calendar** | calendar.read, calendar.write (own events) | `calendar.events.readonly` + `calendar.app.created` | Rides the Google verification | Inspections/meetings in the morning brief; approved inspection events written to an app-created calendar |
| 5 | **Google Drive** | files.read/write/pick | `drive.file` + Google Picker (no restricted scope) | Rides the Google verification | Same as Dropbox for Drive users. To verify: whether picking a *folder* exposes its files |
| 6 | **Notion** | notes.read (write later) | Notion public integration, pages the owner shares | Notion review for public listing (optional) | First-run import of trackers/notes; facts with page links. Ultra rule: never write to Notion |
| 7 | **E-sign status from email** | sign.status | none (uses mail.read) | none | "Waiver/contract signed" from DocuSign, Dropbox Sign and Acrobat Sign completion emails |
| 8 | **OneDrive / SharePoint** | files.* | `Files.Read`, `Files.ReadWrite.AppFolder` / `Sites.Selected` | Same Microsoft app | Files for Microsoft 365 companies |
| 9 | **Outlook Calendar** | calendar.* | `Calendars.Read` (+ `Calendars.ReadWrite` for app events) | Same Microsoft app | Same as Google Calendar |
| 10 | **Slack / Teams** | notify.post | Slack incoming webhook; Teams Workflows URL | none (posting only) | Morning brief and urgent notices in the company's chat |
| 11 | **DocuSign**, then **Dropbox Sign** | sign.status | `signature` (read envelopes) / Dropbox Sign OAuth | DocuSign Go-Live review | Status only; signed PDFs not stored |
| 11b | **Adobe Acrobat Sign** | sign.status | API only on Enterprise/developer plans | Adobe | Enterprise customers only; everyone else is covered by #7 |
| 12 | **Text messages (Twilio)** | sms.send | per-company A2P 10DLC brand + campaign | carrier vetting per company, recurring fees | Optional urgent alerts |
| 13 | **CompanyCam** | photos.read | new API (old one ends early 2027) | partner | Only when tags/GPS are needed; most users already sync photos to Dropbox/Drive |
| 14 | **Airtable**, **Google Sheets / Excel**, **Box** | records.read / files.* | per base / via files connectors | varies | On request: import trackers, estimates |

"Acrobat 365" in the owner's message = both Adobe Acrobat (covered by #7, #11b) and Microsoft 365 (#1, #8, #9).

## 3. What each connection stores (proposal — needs owner OK on DATA-MAP rows before any migration)
| Table | Holds | Who can read |
|---|---|---|
| `connections` | company, connector, account shown to the user, granted scopes, capabilities, health, last success/error, connected by/when; **token only as a Vault secret id** | company owner/admin |
| `connection_resources` | what was linked: mailbox, folder, calendar, Notion page, base; optional project link and column mapping | company owner/admin |
| `sync_cursors` | per resource: Gmail history id, Graph delta link, Dropbox cursor, sync tokens, webhook ids, expiry | server only |
| `sync_jobs` | queue: initial / incremental / renew / refresh / sweep, attempts, lock, last error | server only |
| `webhook_inbox` | verified provider events (ids and types only), processed flag | server only |
| `connector_events` | audit: connected, scopes changed, refreshed, failed, disconnected | company owner/admin |

Mail bodies and file contents are read in memory and not stored, except files a person approves into Documents or onto a
bill. All rows carry `company_id` with RLS and attack tests.

## 4. Health and reconnect (for owners who aren't technical)
- **Settings → Connections:** one card per tool with a green/amber/red dot, "Last checked 6:02 am", and what it's used for.
- Hourly health job: token refresh works; idle-expiry deadlines (Airtable 60 days, Acrobat 60, Microsoft 90); webhook/
  subscription renewals (Graph mail ≤ 7 days, Airtable 7); Dropbox 50-user gate.
- Plain words, never codes: "Dropbox needs you to sign in again (disconnected Dec 3). Plan imports are paused."
  [Reconnect]. One notice per problem; the morning brief lists anything broken.
- **Disconnect** revokes at the provider, deletes the Vault secret and subscriptions, purges cached content; the audit
  stays.

## 5. Security (applies to every connector)
- OAuth with PKCE and a signed `state` = {company, user, provider, nonce, expiry}; callbacks check it; tokens go straight
  to Vault; refresh tokens rotate under a per-connection lock (Notion, Airtable, Box, Microsoft rotate).
- Least privilege per capability; turning on a feature asks for the extra scope then, not at sign-up.
- Webhooks: verify the provider signature, store ids only, answer fast, process in the worker.
- Everything a connector returns is untrusted text: masked for C3, fenced before the AI sees it, and the AI step has no
  tools that change data (see `spec-playbook-unpaid-bills.md` §8).
- Contract tests per capability (list, read, watch, cursor expired, 429 with Retry-After, revoked token) — a new vendor is
  added by passing those, not by editing playbooks.

## 6. Owner actions (when you're ready to sell; Ultra's own use doesn't need them)
1. Buy the domain (specabove.com) and set up a company Google Workspace + Microsoft partner account on it.
2. Start Google OAuth verification (brand + restricted scope) — longest pole.
3. Microsoft publisher verification for the app registration.
4. Intuit developer app → production keys questionnaire.
5. Dropbox app → apply for production before the 50th user.

## 7. Needs input
- Does Ultra sign anything through Dropbox Sign, DocuSign or Acrobat Sign today?
- Which Notion pages/trackers matter most for the first import?
- Which calendar does the office use for inspections?
