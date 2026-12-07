# SpecAbove: legal and policy checklist before selling

> **DRAFT — not legal advice — have a Colorado attorney review before publishing.**
> Prepared 2026-12-07 from `platform/DATA-MAP.md` (approved 2026-12-03, updated through 2026-12-07) and
> `platform/docs/SECURITY-PRIVACY-PLAYBOOK.md`. Web sources checked 2026-12-07; links are inline.

## Flags (read first)

- **Limitation of liability, warranty disclaimer, indemnity and the claim-notice clauses** in the Terms are the
  clauses that protect the business most. They are only placeholders until the attorney sets the cap and wording.
- **Breach-notice deadlines:** Colorado requires notice to affected residents **within 30 days** after a breach is
  determined, and to the Attorney General if 500+ Coloradans are affected
  ([C.R.S. 6-1-716(2)(a), (2)(f)](https://colorado.public.law/statutes/crs_6-1-716)). As a service provider to
  contractors, SpecAbove must notify the customer "in the most expedient time possible, and without unreasonable
  delay" (6-1-716(2)(b)). The DPA draft promises **72 hours**; Anthropic promises us **48 hours** (see
  `anthropic-terms-summary.md`).
- **Some promises in these drafts depend on features that are not built yet.** Account deletion, company deletion
  (including Storage files) and the 30-day invitation cleanup are listed as "Deletion gaps" in DATA-MAP. Each draft
  marks these with **[BUILD BEFORE PUBLISHING]**. A policy must never say something the code doesn't do
  (playbook Phase 6).
- **AI web tools vs. zero data retention:** the assistant uses `web_search_20260318` / `web_fetch_20260318`
  (`supabase/functions/assistant/agent.ts`). Anthropic says versions from `20260209` on are **not** zero-data-retention
  eligible by default unless `allowed_callers: ["direct"]` is set
  ([API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)).

## The documents in this folder

| File | What it is | Public? |
|---|---|---|
| `terms-of-service.md` | Subscription terms between SpecAbove and the customer company | Yes, linked from sign-up and footer |
| `privacy-policy.md` | What we collect, why, who gets it, rights | Yes, footer + Google/Intuit/Microsoft app settings |
| `data-processing-addendum.md` | Customer = controller, SpecAbove = processor | Yes (incorporated into Terms) |
| `subprocessors.md` | Services that receive customer data | Yes |
| `acceptable-use-policy.md` | What customers and their guests may not do | Yes |
| `cookie-notice.md` | Cookies and browser storage (essential only) | Yes |
| `security.md` | Public security overview + how to report a vulnerability | Yes |
| `accessibility.md` | Accessibility statement | Yes |
| `employee-location-notice.md` | Template for customers to give their workers about clock-in location | Given to customers |
| `anthropic-terms-summary.md` | What Anthropic's terms say about retention and training | Internal |
| `retention-options.md` | Record-retention options and recommendation | Internal |

## Checklist

Status key: **Drafted** = a draft is in this folder; **Open** = not started; **Partly** = some work exists.
"Required" means a law, a platform we depend on, or a contract we must sign requires it; "Recommended" means a
gap a lawyer or insurer would expect closed.

### A. Business set-up (outside the website)

| # | Item | Why | Required / Recommended | Sign-off | Status |
|---|---|---|---|---|---|
| A1 | **Separate legal entity for SpecAbove** (e.g. a new Colorado LLC owned by the owner or by Ultra Builders, LLC), with its own bank account | Keeps software liability (data breach, AI errors, customer lawsuits) away from the construction company's assets and bonding, and vice versa. The Terms, DPA, Google/Microsoft/Intuit developer accounts and insurance must all be in the **same** name | Recommended (strongly) | Owner + attorney + accountant | Open |
| A2 | **Trademark clearance for "SpecAbove"**: knockout search in [USPTO Trademark Search](https://tmsearch.uspto.gov/), Colorado [business/trade-name search](https://www.sos.state.co.us/biz/BusinessEntityCriteriaExt.do), domain and app stores; then a lawyer's clearance opinion; then file a federal application (classes 9 and 42 are typical for SaaS) | Avoids being forced to rename after launch; protects the name | Recommended (before spending on branding) | Owner + trademark attorney | Open |
| A3 | **Domain** for the product (homepage + policies on the same verified domain) | Google requires the privacy policy on the homepage's verified domain, linked from the homepage and the consent screen ([Google verification requirements](https://support.google.com/cloud/answer/13464321)); Microsoft publisher verification needs a DNS-verified domain (not `*.onmicrosoft.com`) ([Microsoft](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)) | Required for connectors | Owner | Open |
| A4 | **Insurance**: technology errors & omissions (E&O) **and** cyber liability (first-party breach costs + third-party claims). Check that Ultra's existing general liability does **not** cover software services | Covers claims that the software failed or data leaked; many customer contracts will ask for proof | Recommended (strongly; often required by bigger customers) | Owner + insurance broker | Open |
| A5 | **Accountant**: sales tax on SaaS (Colorado and home-rule cities tax some software; other states vary), revenue recognition, entity tax set-up | Avoid tax exposure on subscriptions | Required once charging | Accountant | Open |
| A6 | **Payments processor** (e.g. Stripe) if SpecAbove bills by card; accept its terms and DPA, add to subprocessors | Card data stays with the processor (DATA-MAP §7: "payments: not used" today) | Required if billing in-app | Owner | Open |

### B. Contracts with our own vendors (subprocessors)

| # | Item | Why | Required / Recommended | Sign-off | Status |
|---|---|---|---|---|---|
| B1 | **Supabase** account in the SpecAbove entity's name; accept the [Supabase DPA](https://supabase.com/legal/dpa) (a signable PDF version is offered too); confirm auth-log and backup retention on the chosen plan | Holds everything (DATA-MAP §7: "account not created yet"); DATA-MAP Needs input 2 | Required | Owner | Open |
| B2 | **Netlify**: confirm which DPA covers our plan (the published [Netlify DPA](https://www.netlify.com/pdf/netlify-dpa.pdf) refers to the Enterprise agreement) and log retention | Sees every page request (IP, URLs) | Required | Owner | Open |
| B3 | **Anthropic**: Commercial Terms + DPA apply automatically to API use; decide on asking sales for zero data retention; settle web-tool setting (see Flags) | See `anthropic-terms-summary.md` | Required before the assistant goes live | Owner + attorney | Partly (summary drafted) |
| B4 | **Resend**: [Resend DPA](https://resend.com/legal/dpa); set the shortest sent-email log retention offered (DATA-MAP §7) | Sends sign-in codes | Required | Owner | Partly (account + domain set up) |
| B5 | **Cloudflare Turnstile**: [Cloudflare DPA](https://www.cloudflare.com/en-us/dpa/) when the bot check is turned on | Sees sign-in visitors' IP and browser signals | Required when turned on | Owner | Open |
| B6 | Push services (Apple, Google, Mozilla, Microsoft) | Receive only encrypted reminders they can't read (DATA-MAP 8h); covered by their platform terms; list them | Recommended (disclose) | — | Drafted (in subprocessors list) |
| B7 | Google Fonts | Visitors' IP when the Hub page loads fonts; self-hosting the fonts removes this | Recommended: self-host before selling | Developer | Open |

### C. Website / in-product pages

| # | Item | Why | Required / Recommended | Sign-off | Status |
|---|---|---|---|---|---|
| C1 | **Terms of Service** (click-to-accept at company sign-up, record who/when/version) | Sets ownership, liability cap, disclaimers; without it the default law applies | Required (practically, and by Intuit/Google/Microsoft app settings) | Attorney + owner | Drafted |
| C2 | **Privacy Policy** | Required by Google ([User Data Policy](https://developers.google.com/terms/api-services-user-data-policy)), Intuit (privacy policy + EULA URLs in app settings, public, not behind a login), Microsoft, app stores, and by California law (CalOPPA) for any site that collects personal information from Californians | Required | Attorney + owner | Drafted |
| C3 | **DPA** offered to customers | Customers who are covered by CCPA/CPA or who ask in procurement need it; CCPA requires specific service-provider contract terms | Required for those customers; recommended for all | Attorney | Drafted |
| C4 | **Subprocessor list** | Promised in the DPA; customers rely on it | Required with the DPA | Owner | Drafted |
| C5 | **Acceptable Use Policy** | Lets us suspend misuse; passes through Anthropic's Usage Policy obligations | Recommended (required in substance by Anthropic's terms) | Attorney | Drafted |
| C6 | **Cookie notice** | Explains the essential cookies; no banner needed while there is no analytics (DATA-MAP §7: analytics not used) | Recommended | Owner | Drafted |
| C7 | **Security page + vulnerability reporting address** (`security.txt` too) | Customers, Google CASA and Intuit's questionnaire ask about it | Recommended | Owner | Drafted |
| C8 | **Accessibility statement** + an accessibility review against WCAG 2.2 AA | ADA Title III claims against websites are common; DOJ says businesses must make sites accessible but has no Title III technical rule ([ADA.gov guidance](https://www.ada.gov/resources/web-guidance/)) | Recommended | Owner | Drafted (statement only) |
| C9 | **Google "Limited Use" disclosure** on the homepage or privacy policy | Required for Gmail/Drive/Calendar scopes ([Workspace policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)) | Required before Google connectors | Owner | Drafted (in privacy policy) |
| C10 | **AI disclosure in the assistant UI** ("You're talking to an AI assistant; check its answers") | Anthropic's Commercial Terms D.3 and Usage Policy ([AUP](https://www.anthropic.com/legal/aup)) | Required | Developer | Open (check UI) |
| C11 | **Employee location notice template** for customers | Customers are the employers; they must give their workers notice that fits their state | Recommended (required in some states, e.g. [New York Civil Rights Law §52-c](https://www.nysenate.gov/legislation/laws/CVR/52-C*2)) | Employment lawyer | Drafted |
| C12 | Support contact, physical mailing address in marketing emails | CAN-SPAM requires a valid postal address and an opt-out in commercial email ([FTC guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)); sign-in codes are transactional | Required for marketing email | Owner | Open |
| C13 | Text messages (SMS) | **Not used today.** If added: prior express consent (written consent for marketing texts) under the TCPA ([FCC](https://www.fcc.gov/general/telemarketing-and-robocalls)) and carrier 10DLC registration | Required if SMS is added | Attorney | Not needed yet |

### D. Product work that the policies depend on (from DATA-MAP "Deletion gaps")

| # | Item | Status |
|---|---|---|
| D1 | Account deletion that works (fix the foreign keys listed in DATA-MAP Deletion gaps 1, 3, 6) | Open — **[BUILD BEFORE PUBLISHING]** |
| D2 | Company deletion that also removes Storage files (`project-files`, `hub-files`, `branding`) | Open — **[BUILD BEFORE PUBLISHING]** |
| D3 | Invitation cleanup job (30 days) | Open |
| D4 | Company export that includes files (today: JSON, file contents not included) | Open (recommended) |
| D5 | Backups on + one restore drill; incident-response runbook (playbook Phase 6) | Open |
| D6 | Terms acceptance record (who, when, version) at company creation | Open |
| D7 | Privacy-rights request handling (a form or address, a log) | Open |
| D8 | Rename the `ub_company` cookie and Ultra-specific notice text (`src/lib/time.ts`) so each customer's name appears instead of "Ultra Builders" | Open |

### E. Platform reviews (start early; they gate connectors, not the core app)

| # | Item | What it needs from these documents | Status |
|---|---|---|---|
| E1 | **Google** brand verification + restricted-scope review + annual CASA security assessment for `gmail.readonly` | Homepage on a verified domain describing the app (not only a login page); privacy policy on the same domain, linked from homepage and consent screen, disclosing how Google user data is accessed, used, stored and shared; demo video; scope justification; annual assessment by a Google-empanelled assessor ([Google](https://support.google.com/cloud/answer/13464321)); Limited Use statement; commitment not to use Workspace data to train non-personalized AI models ([Workspace policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)) | Open (2–4 months; `docs/adr/spec-connectors.md`) |
| E2 | **Microsoft** publisher verification (+ Publisher Attestation) | Microsoft AI Cloud Partner Program account, DNS-verified domain, privacy statement and terms URLs in the app registration ([Microsoft](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)) | Open |
| E3 | **Intuit** QuickBooks production keys | App assessment questionnaire; EULA (Terms) and privacy policy URLs on a public site; host domain, launch and disconnect URLs ([Codat's walkthrough of the questionnaire](https://docs.codat.io/integrations/accounting/quickbooksonline/qbo-app-assessment-questionnaire)); annual review once listed or over 500 connections ([Apideck](https://developers.apideck.com/connectors/quickbooks/docs/application_owner+app_compliance)) | Open |
| E4 | Xero, Dropbox, Notion, DocuSign/Acrobat Sign, Slack/Teams app terms | Each has developer terms; Xero forbids using API data to train AI ([Xero](https://developer.xero.com/xero-developer-platform-terms-conditions)) | Open |

## Laws checked and how they apply (summary)

| Law | Applies to SpecAbove? | Notes |
|---|---|---|
| **Colorado Privacy Act** | Probably **not yet** as a controller: it applies to businesses that process personal data of **100,000+** Colorado consumers a year, or **25,000+** while getting revenue from selling data ([privacyrights.org overview](https://privacyrights.org/resources-tools/law-overviews/colorado-privacy-act)). People acting in a business or employment role are not "consumers" (C.R.S. 6-1-1303). Customers who are covered will still want a DPA. The minors' provisions (SB 24-041) apply regardless of size, but only to services offered to known minors | Attorney to confirm; re-check every year as customer count grows |
| **Colorado data security + breach law** (C.R.S. 6-1-713, 6-1-713.5, 6-1-716) | **Yes**, for any business holding Colorado residents' personal information | 30-day resident notice; AG notice at 500+; service providers must notify the covered entity without unreasonable delay ([6-1-716](https://colorado.public.law/statutes/crs_6-1-716)). Personal information includes a username/email **plus password** (6-1-716(1)(g)(I)(B)) |
| **Colorado ADMT law** (SB 26-189, replaces the 2024 Colorado AI Act; effective 2027-01-01) | Low risk: it covers AI that materially influences "consequential decisions" such as employment ([leg.colorado.gov](https://leg.colorado.gov/bills/SB26-189); [Mayer Brown summary](https://www.mayerbrown.com/en/insights/publications/2026/05/colorado-enacts-new-admt-law-replacing-colorado-ai-act)). The AUP forbids using the assistant to make hiring, firing, pay or discipline decisions | Attorney to confirm |
| **CCPA/CPRA (California)** | Applies to a "business" with gross revenue over **$26,625,000** (2025 adjusted figure; next adjustment January 2027) or large data volumes ([CPPA](https://www.cppa.ca.gov/regulations/cpi_adjustment.html)). SpecAbove is unlikely to be one; it would act as a **service provider** for California customers that are, which needs the contract terms in the DPA | California section included in the privacy policy |
| **CalOPPA** | Any website collecting personal information from Californians must post a privacy policy | Covered by the privacy policy |
| **Employee location** | No Colorado statute requiring notice before GPS tracking was found; consent is still the safe course, and other states differ (e.g. New York §52-c written notice + acknowledgment). Colorado restricts using **biometric** data to track employees (HB 24-1130) — we use none | Employment lawyer for the template |
| **FLSA / Colorado wage records** | Customers' obligation; our retention must not delete hours too early | See `retention-options.md` |
| **COPPA** | Not directed to children; business users only. Terms require 18+ | FTC [COPPA rule](https://www.ftc.gov/legal-library/browse/rules/childrens-online-privacy-protection-rule-coppa) |
| **CAN-SPAM / TCPA** | CAN-SPAM for marketing email only; TCPA only if SMS is added | C12, C13 |
| **ADA** | Risk of website accessibility claims | C8 |

## Order to do them in

1. **Entity + name** (A1, A2) — everything else is signed in this name.
2. **Domain + homepage** (A3), and open the developer accounts in the entity's name.
3. **Attorney review** of Terms, Privacy Policy, DPA, AUP (C1–C5); employment lawyer on C11; accountant on retention (`retention-options.md`) and sales tax (A5).
4. **Insurance** quotes (A4) — brokers will ask for the Terms and security page.
5. **Vendor contracts** (B1–B5), then update `subprocessors.md` with the real plans and regions.
6. **Build the gaps** (D1, D2, D6, D7, D8; D5 before launch).
7. **Publish** the pages on the domain; add footer links, sign-up checkbox, AI disclosure (C10).
8. **Start Google verification/CASA and Microsoft publisher verification** as soon as the policies are public (they take the longest), then Intuit (E1–E4).
9. Re-check every 12 months, and whenever DATA-MAP §7 gets a new row.

## Needs input

1. Legal name, state and formation date of the entity that will sell SpecAbove (A1).
2. Product domain, homepage URL, support email, privacy email, security email, mailing address.
3. Plans and prices, billing method (card via a processor or invoice), free trial terms.
4. Liability cap amount and any carve-outs (attorney).
5. Governing law/venue: Colorado county for venue; arbitration or courts (attorney).
6. Insurance carrier, limits (E&O, cyber).
7. Supabase plan and its auth-log + backup retention; Netlify plan and log retention; Resend log setting.
8. Whether to request Anthropic zero data retention, and the web-tool setting.
9. Retention decision (see `retention-options.md`), confirmed by the accountant/lawyer.
10. Whether any customer works in states with employee-monitoring notice laws (NY, CT, DE, etc.).
11. Who handles privacy requests and security reports (name/role).

DRAFT — review before sending
