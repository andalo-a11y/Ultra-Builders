# SpecAbove Privacy Policy

> **DRAFT — not legal advice — have a Colorado attorney review before publishing.**
> Written from `platform/DATA-MAP.md` (as of 2026-12-07). Every statement must stay true to that file; when DATA-MAP
> changes, this policy changes in the same PR. Placeholders in [BRACKETS]; **[BUILD BEFORE PUBLISHING]** marks
> promises that depend on features not built yet. Sections marked *(when turned on)* describe built-but-off or
> planned features: publish them only once the feature is live.

**Effective date:** [EFFECTIVE DATE]

This policy explains how **[ENTITY LEGAL NAME]** ("SpecAbove", "we") handles personal information in the SpecAbove
software and website at [DOMAIN].

## 1. Who is responsible

- **Customer data:** SpecAbove is sold to construction companies ("**Customers**"). When a Customer, its staff, or
  the clients, architects and subcontractors it invites ("**Guests**") put information into SpecAbove, **the
  Customer decides what is collected and why.** We process that information on the Customer's behalf, under our
  [Data Processing Addendum](data-processing-addendum.md). If you are a Customer's worker or Guest, contact that
  company first about your information; we will help them respond.
- **Our own data:** We decide how to use information about Customer account owners, billing contacts, and visitors
  to our website, and information we need to secure the service.

## 2. Who we collect information about

- **Customer staff** (owners, admins, office and field staff, foremen).
- **Guests** invited to a project: clients/homeowners, architects, and subcontractors.
- **People named in records** a Customer enters: for example a homeowner's name and job-site address, or a
  subcontractor contact.
- **Website visitors** and people who contact us.

## 3. What we collect

| Category | Examples | Source |
|---|---|---|
| Account and sign-in | Email address; password (stored only as a one-way hash, never readable, even by us); last sign-in time, IP address and browser type (kept by our database provider for session security) | You |
| Google sign-in *(where offered)* | Google name, email, profile photo link, Google account ID | Google, when you choose "Continue with Google" |
| Profile | Name, job title, language (English/Spanish), display preferences | You or your company |
| Company and roles | Company name, your role, project assignments, what a Guest may see | Your company |
| Invitations | Invitee email; the invite link itself is stored only as a scrambled (hashed) value | The person inviting you |
| Project records | Project name and job-site address, client name, dates, punch items, schedule, RFIs, notes, comments, messages, schedule notes from clients and subs, change history | Your company and its users |
| Photos and files | Job-site photos (which may show homes and people), plans, PDFs, documents. **Photos are re-saved on the device before upload so GPS location, camera and time-stamp data are removed** | Your company and its users |
| Job costs and money records | Cost amounts, invoices, estimates, draws, change orders (visible only to the company's managers and people given the "can handle money" permission) | Your company |
| Timesheets | Hours, jobs, work type, breaks/lunch, notes, approvals, corrections and disputes | The worker, their foreman, the office |
| **Location at clock-in/out** | Latitude, longitude, accuracy and distance from the job pin, **captured only at the moment someone taps Clock in, Clock out or Switch job**, after the person has accepted a location notice. **We do not track location at any other time.** If a foreman clocks a crew in or out, the foreman's phone location is recorded | The worker's or foreman's browser |
| Job-site pins | The location of each job site | Your company's managers |
| Push reminders *(optional)* | A device address from the browser's push service and its encryption keys, device label | Your browser, only if you turn reminders on |
| AI assistant | Your questions, the assistant's answers, the sources it used, suggestions it made and who approved them, token usage and cost | You and the assistant |
| Connected tools *(when turned on)* | Which tool and account was connected (e.g. the account email), granted permissions, and the data the feature reads (see §6) | The tool, with your company's permission |
| Website and technical | IP address, browser type and pages requested (our hosting provider's server logs) | Your browser |

**What we do not collect or store:** Social Security numbers, taxpayer ID numbers, bank or routing numbers, card
numbers, insurance policy numbers or signatures are not stored in SpecAbove's own records; they belong in your
accounting system or payment processor, and SpecAbove may store only a status such as "W-9 on file". If a company
imports records that already contain such details (for example a loan number or an image of a payment receipt in
its Project Hub), access is limited to its owner, admin and office users, files are kept in private storage, and
they open only through short-lived links. We do not use analytics, advertising or tracking tools, and we do not sell or share personal
information for advertising.

## 4. How we use it

- To provide the service: show the right records to the right people, run timesheets, send sign-in codes and
  reminders, run the assistant and connected-tool features your company turns on.
- To secure it: keep you signed in, stop bots and abuse, investigate problems, and keep a change history so records
  can't be silently altered.
- To support you and bill your company.
- To comply with law and enforce our [Terms](terms-of-service.md).

We use counts that identify no one (for example, number of AI requests) to run and improve the service. **We never
use Customer data, or data from connected tools, to train AI models.**

## 5. The AI assistant

- When someone asks the assistant a question, we send to our AI provider, **Anthropic** (its API at
  api.anthropic.com): the question, the company's assistant instructions, the person's name and role, and the
  records and file text the assistant reads to answer. **Before anything is sent, bank, routing, card, Social
  Security and tax ID numbers are masked.**
- The assistant **sees only what the asking person is allowed to see**, and it **cannot change records**: it can
  only suggest changes, which wait for the company's owner or admin to approve.
- The assistant may search and read **public web pages**; that search is run by Anthropic.
- **Chats are private to the person who had them** (the company owner does not read other people's chats). Chats are
  deleted after a period of inactivity the company sets (default **90 days**), or when the person deletes them. Our
  logs record counts only, never questions or answers.
- **Anthropic's terms:** Anthropic "may not train models on Customer Content" from its commercial services
  ([Commercial Terms §B](https://www.anthropic.com/legal/commercial-terms)), acts as our processor under its
  [Data Processing Addendum](https://www.anthropic.com/legal/data-processing-addendum), and by default deletes API
  inputs and outputs within 30 days, except where it must keep them longer to enforce its Usage Policy (up to 2 years
  for flagged content) or to comply with law
  ([Anthropic retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)).
  [Update if zero data retention is arranged.]
- AI answers can be wrong. People decide; the assistant drafts.

## 6. Connected tools *(when turned on)*

A company owner or admin can connect tools such as Gmail or Google Calendar/Drive, Microsoft 365 (Outlook,
OneDrive, calendar), QuickBooks Online, Xero, Dropbox, Notion, e-signature services, and Slack or Teams.

- We **read** from these tools only with the permission shown on the tool's own consent screen, and only for the
  features the company turned on. We send them only our sign-in requests and queries.
- Access tokens are kept in an encrypted secrets vault, never in ordinary tables.
- **Email bodies are read in memory and not stored.** We store only what a feature needs, for example the vendor,
  number, dates and amount read from a bill, and the sender and subject.
- Slack or Teams receive only the notices the company chooses (titles and counts; no amounts unless the company
  turns that on).
- Disconnecting a tool revokes our access at the tool and deletes the stored token.

**Google user data.** SpecAbove's use and transfer to any other app of information received from Google APIs will
adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy),
including the Limited Use requirements. Specifically:
- We use Google user data only to provide and improve the user-facing features the company turned on (for example,
  finding bills and plan sets in email, or showing inspections from a calendar).
- We do not transfer it to others except as needed to provide those features (for example, text sent to our AI
  provider to read a bill, with bank and ID numbers masked first), for security, to comply with law, or as part of a
  merger or sale with notice.
- We do not use it for advertising, do not sell it, and do not use it to determine creditworthiness or for lending.
- **We do not use Google Workspace data to develop, improve or train generalized or non-personalized AI or machine
  learning models**, and we do not retain it for that purpose.
- Our staff do not read it unless you ask us to (for support), it is needed for security, or the law requires it.

## 7. Who receives information

We share personal information only with:
- **The people in your company and on your projects** who are allowed to see it, as your company's settings decide.
  Guests see only what is shared with them; clients never see which crew member is assigned.
- **Our service providers (subprocessors)**, listed with what each receives on our [subprocessor list](subprocessors.md):
  hosting and database (Supabase, US West region), website hosting (Netlify), sign-in emails (Resend), AI (Anthropic),
  bot protection (Cloudflare, *when turned on*), push-notification services (Apple, Google, Mozilla, Microsoft) for
  people who turn reminders on, and Google Fonts.
- **Connected tools** your company chooses (§6).
- **Authorities or others** when required by law, to protect rights and safety, or in a merger or sale of our
  business (with notice and this policy continuing to apply).

We do not sell personal information and do not "share" it for cross-context behavioural advertising.

## 8. How long we keep it

| Data | How long |
|---|---|
| Project records, items, costs, files | While the company's account is active; after a company leaves, [see retention decision — `retention-options.md`] |
| Change history | Life of the company, plus the same hold as project records; when a user is deleted, their comment text and name copies are blanked |
| Project Hub edit history | 1 year |
| Timesheet hours and approvals | 3 years [accountant to confirm; see `retention-options.md`] |
| **Clock-in/out location** | **Erased after 1 year** (the hours stay) |
| Location-notice acceptance | As long as the timesheet records (3 years) |
| Schedule notes from clients and subs | 1 year after the note's date |
| Invitations | 30 days after accepted or expired [BUILD BEFORE PUBLISHING: cleanup job] |
| Assistant chats | Deleted after the company's inactivity setting (default 90 days) or when the person deletes them |
| Assistant suggestions (decided) / usage records | 1 year / 2 years |
| Push-reminder device records | Until turned off, sign-out, 60 days unused, or the person leaves every company |
| Sign-in logs (IP address) | Per our database provider's log retention [Needs input: plan] |
| Account and profile | While the account exists |

[BUILD BEFORE PUBLISHING: account deletion and company deletion, including stored files — DATA-MAP "Deletion gaps".]

## 9. Security

We protect information with database rules that keep each company's data separate (tested with automated attack
tests), private file storage with short-lived links, hashed passwords and invite links, a strict browser security
policy and HTTPS, masking of sensitive numbers before AI processing, and logs that record counts rather than content.
See our [Security overview](security.md). No system is perfectly secure; if a breach affects your information, we
will notify the affected company (and, where we are responsible, you) as the law requires.

## 10. Your choices and rights

- **Workers and Guests of a Customer:** ask your company to see, correct, export or delete your information; we
  help them respond. You can also write to us at [PRIVACY EMAIL] and we will pass the request to the right company.
- **Location:** you are asked to accept a location notice before your first clock-in. Your browser also lets you
  refuse location access; your company decides what happens then (for example, the entry is flagged "no location").
- **Push reminders** are off unless you turn them on, per device.
- **Email:** sign-in codes are needed to sign in; marketing emails (if we send any) will have an unsubscribe link.
- **Account owners and website visitors:** request access, correction or deletion at [PRIVACY EMAIL]. We will verify
  your identity and respond within 45 days. We will not discriminate against you for using your rights.

## 11. Colorado residents

The Colorado Privacy Act gives Colorado consumers rights to access, correct, delete and port their personal data and
to opt out of targeted advertising, sale and certain profiling. We do not sell personal data, do targeted advertising
or profile people for decisions with legal or similarly significant effects. Information about people acting in a
business or employment role is generally outside that Act, but we honour reasonable requests anyway. To appeal a
decision on your request, reply to our answer with "Appeal"; if you disagree with the result you may contact the
[Colorado Attorney General](https://coag.gov). [Attorney: confirm whether the CPA applies to SpecAbove and adjust.]

## 12. California residents

Under the California Consumer Privacy Act (as amended), California residents may request to know, delete and correct
personal information, and to limit use of sensitive personal information. In the last 12 months we collected the
categories in §3: identifiers (name, email, IP address), professional or employment information (role, timesheets),
**precise geolocation** (clock-in/out only, used only to confirm a worker was at the job site), photos, internet
activity (server logs) and account credentials. We use sensitive personal information (precise geolocation, account
log-in) only to provide the service as requested, and not to infer characteristics about people. We do not sell or
share personal information and have no actual knowledge of selling or sharing information of anyone under 16. For a
Customer's workers and Guests, we act as that Customer's service provider. Authorized agents may submit requests
with written permission. Contact [PRIVACY EMAIL]. [Attorney: confirm whether SpecAbove is a "business" under CCPA.]

## 13. Children

SpecAbove is a business tool for people 18 and older. It is not directed to children, and we do not knowingly collect
information from children under 13 (or from anyone under 18). If you believe a child has given us information,
contact [PRIVACY EMAIL] and we will delete it.

## 14. Where data is stored

Our main database and files are hosted in the United States (US West). Some providers may process data in other
countries under their own safeguards.

## 15. Changes

We will post changes here with a new effective date, and tell Customers by email or in the app at least 30 days
before a material change takes effect.

## 16. Contact

[ENTITY LEGAL NAME], [MAILING ADDRESS] · Privacy: [PRIVACY EMAIL] · Security reports: [SECURITY EMAIL]

DRAFT — review before sending
