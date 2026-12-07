# SpecAbove Data Processing Addendum (DPA)

> **DRAFT — not legal advice — have a Colorado attorney review before publishing.**
> Placeholders in [BRACKETS]. **[BUILD BEFORE PUBLISHING]** marks promises that depend on features not built yet.
> Modelled on the structure of vendor DPAs we rely on (e.g. [Anthropic DPA](https://www.anthropic.com/legal/data-processing-addendum),
> effective 2025-02-24). It covers US state privacy laws; EU/UK transfer terms are not included because SpecAbove is
> sold to US contractors [attorney: confirm].

This DPA forms part of the [SpecAbove Terms of Service](terms-of-service.md) between **[ENTITY LEGAL NAME]**
("**SpecAbove**") and the Customer. If they conflict on personal data, this DPA controls.

## 1. Definitions

- **Customer Personal Data:** personal information in Customer Data that SpecAbove processes for the Customer.
- **Data Protection Laws:** US federal and state laws on personal information that apply to the processing, including
  the California Consumer Privacy Act (CCPA) as amended, the Colorado Privacy Act (CPA) and C.R.S. 6-1-713 to 6-1-716,
  to the extent each applies.
- **Security Incident:** a breach of security leading to accidental or unlawful destruction, loss, alteration, or
  unauthorized disclosure of or access to Customer Personal Data.
- **Subprocessor:** a third party SpecAbove engages that processes Customer Personal Data.

## 2. Roles

The Customer is the **controller** (or "business"); SpecAbove is the **processor** (or "service provider"). The
Customer's instructions are these Terms, this DPA, and the Customer's configuration of the service (who is invited,
what is shared, which features and connections are turned on).

## 3. Processing details

| | |
|---|---|
| **Subject matter and purpose** | Providing the SpecAbove service: project hub, punch lists, schedules, RFIs, photos and files, timesheets with clock-in location, client/sub sharing, AI assistant, connected tools, support and security |
| **Duration** | The subscription term plus the export and deletion period in §9 |
| **Data subjects** | Customer's staff; Guests (clients, architects, subcontractors); people named in Customer records (e.g. homeowners, vendor contacts) |
| **Categories of data** | Names, emails, roles, job titles; job-site addresses; project records, comments and messages; photos and files (photo location data stripped on upload); job-cost and money records; timesheet records; **precise location at clock-in/out only**; push-device identifiers (opt-in); AI chats; data read from connected tools |
| **Sensitive data** | Precise geolocation (clock-in/out only). The service is not designed for SSNs, tax IDs, bank/routing/card numbers, insurance policy numbers, signatures or health data; Customer will not upload them except where a feature is designed for it |

## 4. SpecAbove's obligations

SpecAbove will:
1. Process Customer Personal Data **only on the Customer's documented instructions** and for the purposes above, and
   tell the Customer if it believes an instruction violates law.
2. **Not sell or share** Customer Personal Data (as those terms are defined in the CCPA); not retain, use or disclose
   it outside the direct business relationship or for any purpose other than the business purposes in this DPA; and
   not combine it with personal information from other sources except as the CCPA permits for service providers.
3. **Not use Customer Personal Data to train AI models**, and require the same of its AI provider.
4. Ensure that personnel with access are bound by confidentiality.
5. Comply with Data Protection Laws that apply to it as a processor/service provider, provide the same level of
   privacy protection they require, and notify the Customer if it can no longer meet its obligations. The Customer may
   take reasonable steps to stop and remediate unauthorized use.
6. Implement the security measures in **Annex A**.
7. Help the Customer, taking into account the nature of processing, to respond to data-subject requests, carry out
   data protection assessments, and meet breach-notification duties.

## 5. Customer's obligations

The Customer will: have a lawful basis and give all notices and obtain all consents required for the data it puts
into the service (including notice to workers about timesheet and clock-in location records — see the
[employee location notice template](employee-location-notice.md)); configure sharing appropriately; and not instruct
SpecAbove to process data unlawfully.

## 6. Subprocessors

1. The Customer authorizes the Subprocessors on the [SpecAbove subprocessor list](subprocessors.md).
2. SpecAbove will impose data-protection terms on each Subprocessor that are at least as protective as this DPA, and
   remains responsible for their performance.
3. SpecAbove will give at least **[15] days' notice** of a new Subprocessor (by updating the list and emailing
   Customers who subscribe to updates). The Customer may object on reasonable data-protection grounds; if the parties
   cannot resolve it, the Customer may terminate the affected service and receive a pro-rated refund of prepaid fees.

## 7. Security Incidents

SpecAbove will notify the Customer **without undue delay, and in any event within [72] hours** after confirming a
Security Incident affecting the Customer's Personal Data, with the information then available (what happened, data
and people affected, steps taken, contact point), and will update the Customer as it learns more. SpecAbove will
cooperate so the Customer can meet its own deadlines (for example, Colorado's 30-day notice to residents and notice to
the Attorney General for 500+ residents under [C.R.S. 6-1-716](https://colorado.public.law/statutes/crs_6-1-716)).
Unless the law requires otherwise or the Customer asks us to, the Customer decides on notices to its people.
[Attorney: 72 hours vs. a shorter period; note our AI provider commits to 48 hours to us.]

## 8. Data-subject requests

If SpecAbove receives a request from a person about Customer Personal Data, it will pass it to the Customer and not
respond except to say so, unless the law requires otherwise. The service lets owners and admins export company data
and managers correct records; SpecAbove will help with anything the Customer cannot do itself.

## 9. Return and deletion

On termination, the Customer may export its data for **[60] days**. SpecAbove then deletes Customer Personal Data from
the live service within **[30] days**, and from backups as they expire within **[BACKUP RETENTION]**, unless law requires
retention (in which case it remains protected by this DPA). On request, SpecAbove will confirm deletion in writing.
[BUILD BEFORE PUBLISHING: company deletion that also removes stored files — DATA-MAP "Deletion gaps" 2.]

## 10. Audits

On written request no more than once a year, SpecAbove will answer a reasonable security questionnaire and provide
summaries of its controls and test results (e.g. the access-test reports). [Add third-party reports such as SOC 2 if
obtained later.] Any on-site audit requires mutual agreement on scope, timing and cost.

## 11. Liability

This DPA is subject to the limitation of liability in the Terms. [Attorney: consider a separate data-breach cap.]

---

## Annex A — Security measures (only measures that exist today; see DATA-MAP)

**Tenant isolation and access control**
- Every table carries the company it belongs to; **Row Level Security is enabled on every table** in the same
  migration that creates it, default deny. Each access rule has failing-then-passing attack tests (signed-out user,
  another company, lower role, spoofed creator, unknown or oversized fields, server-only fields) in `supabase/tests/`.
- Roles: owner, admin, office, field; guests (client, architect, sub) see only items shared with them, through
  functions that return only allowed fields. Money records are visible only to managers and people given the money
  permission.
- The website uses only the public key plus the user's session; the service-role key never reaches the browser.
- Change history is written only by database triggers; nobody can edit or delete it through the API.

**Authentication**
- Passwords: minimum 10 characters, stored by Supabase Auth as bcrypt hashes. Guests sign in with a 6-digit code
  that expires in 10 minutes. Invitation links are stored only as SHA-256 hashes.
- Supabase Auth rate limits; Cloudflare Turnstile bot check on sign-in *(built; enabled at deploy)*.

**Storage and files**
- Private buckets only; files are read through signed links that expire (1 hour, or shorter for restricted files);
  uploads limited by type and size into the uploader's own company/project folder; no rename or overwrite.
- Photos are re-encoded on the device, removing GPS, camera and time-stamp data.

**Transport and browser**
- HTTPS with HSTS; Content-Security-Policy with a per-request nonce.

**AI processing**
- The assistant acts with the asking user's own permissions (RLS); it cannot write records, only propose changes for
  owner/admin approval.
- Bank, routing, card, SSN and tax ID numbers are masked before any text reaches the AI provider.
- Logs record counts only (tokens, number of sources), never questions, answers or names.

**Location**
- Location is captured only at clock-in, clock-out and switch-job taps, after the worker accepts a notice; it is sent
  only to our database (no map or geocoding service) and erased after 1 year.

**Connected tools** *(when turned on)*
- OAuth with signed, expiring state and PKCE; tokens stored only in Supabase Vault; read-only scopes by default;
  email bodies processed in memory and not stored; disconnect revokes at the provider and deletes the token.

**Push reminders** *(opt-in)*
- Message content is end-to-end encrypted (RFC 8291); the push service cannot read it; device keys are not readable by
  anyone through the app.

**Not yet in place (do not claim until done):** backup restore drill, monitoring alerts, independent penetration
test, server-side photo stripping, own rate limits on invites and uploads (DATA-MAP "Still open"; playbook Phase 6).

DRAFT — review before sending
