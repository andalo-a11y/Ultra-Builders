# Record retention: options and recommendation

> **DRAFT — not legal advice — have a Colorado attorney review before publishing.** Internal document. Items marked
> **(accountant)** or **(lawyer)** need their confirmation before the policy is final.
> Context: DATA-MAP owner decision 3 (2026-12-03) set **7 years after a project closes or a company leaves**,
> "provisional until the accountant/lawyer confirms". Owner, 2026-12-07: "7 years is good, unless you think it's just
> not necessary for that long. Consider different options."

## Two different questions

1. **How long Ultra Builders keeps its own construction, money and payroll records.** This is a business and legal
   decision for Ultra as a contractor. The app just has to support it.
2. **How long SpecAbove (the software company) keeps a customer's data after the customer leaves.** For customer
   data, SpecAbove is the customer's processor. The *customer* owes the IRS, the labor department and its clients
   the records; SpecAbove holding them for years after they leave adds breach risk, storage cost and subpoena
   exposure, and the customer can't use them anyway.

## What drives the numbers

| Driver | Period | Source |
|---|---|---|
| IRS — general income tax records | 3 years from filing | [IRS: How long should I keep records](https://www.irs.gov/businesses/small-businesses-self-employed/how-long-should-i-keep-records) (reviewed 2026-06-30) |
| IRS — income under-reported by more than 25% | 6 years | same |
| IRS — bad debt or worthless securities claims | 7 years | same |
| IRS — **employment tax records** | **4 years** after the tax is due or paid, whichever is later | same |
| IRS — no return or fraudulent return | Indefinitely | same |
| FLSA payroll records | 3 years; supporting time cards and wage-rate tables 2 years | [29 CFR 516.5](https://www.ecfr.gov/current/title-29/subtitle-B/chapter-V/subchapter-A/part-516/subpart-A/section-516.5), [516.6](https://www.ecfr.gov/current/title-29/subtitle-B/chapter-V/subchapter-A/part-516/subpart-A/section-516.6) |
| Colorado pay records | At least **3 years** after wages were due, longer while a wage claim is pending | [C.R.S. 8-4-103(4.5)](https://law.justia.com/codes/colorado/2020/title-8/article-4/section-8-4-103/); CDLE [INFO #3A](https://cdle.colorado.gov/sites/cdle/files/info_%233a_timing_of_wage_payments%2C_%26_required_record-keeping_07.11.23.pdf); COMPS Order #40 (effective 2026-02-01) Rule 7 |
| **Colorado construction defect claims** | Claim must be brought within 2 years after it arises, and **never more than 6 years after substantial completion** — but a claim arising in year 5 or 6 gets 2 more years, so up to **8 years after substantial completion** | [C.R.S. 13-80-104](https://colorado.public.law/statutes/crs_13-80-104) (lawyer: tolling under the Construction Defect Action Reform Act notice process) |
| Colorado contract claims | Generally 3 years (lawyer to confirm for each contract type) | C.R.S. 13-80-101 (lawyer) |
| **Colorado mechanic's liens** | Notice of intent at least 10 days before filing; lien statement within **4 months** after last work/materials (2 months after completion for day/piece laborers); lien lost unless foreclosure is started within **6 months** after last work or completion | [C.R.S. 38-22-109](https://colorado.public.law/statutes/crs_38-22-109), [38-22-110](https://colorado.public.law/statutes/crs_38-22-110) |
| Lien waivers, change orders, pay apps | Evidence for lien, payment and defect disputes — keep with the project for the defect window | (lawyer) |
| Contracts, insurance, lenders | Owner contracts, loan agreements, bonds and insurers may require longer retention or audit rights | Check each contract (lawyer) |
| Privacy minimization | Keep personal data no longer than needed; precise location is sensitive | CPA/CCPA principles; DATA-MAP 8d |

## Options

| Option | What it means | Pros | Cons |
|---|---|---|---|
| **A. 3 years after close** | Shortest that meets wage and general IRS rules | Least data to protect | **Misses** the 4-year employment-tax rule and the 6–8-year construction defect window |
| **B. 6 years after close** | Matches the IRS 6-year rule and the 6-year repose | Covers most claims | Misses the IRS 7-year bad-debt rule and the year-7–8 defect tail |
| **C. 7 years after close** (current provisional) | Common accounting rule of thumb | Covers all IRS periods except fraud/no return; simple to explain | "Close" can be soon after substantial completion, so it can still fall short of **8 years after substantial completion** |
| **D. 8 years after substantial completion (or 7 after close, whichever is later)** | Built around the Colorado repose maximum | Covers the defect tail and IRS 7-year rule | One more year of data; needs a substantial-completion date on each project |
| **E. Customer chooses** | Each SpecAbove customer sets its own retention per record type, with safe minimums | Fits customers in other states; puts the legal duty where it belongs | More to build; customers may choose badly |

## Recommendation

**For SpecAbove (the product):**
1. **While a customer is subscribed:** keep their records until they delete them, with the fixed privacy rules that
   already exist (location erased after 1 year, assistant chats after the company's setting — default 90 days, Hub
   edit history 1 year, guest schedule notes 1 year after their date, invitations 30 days).
2. **Later, add Option E**: let each customer set an automatic delete period for closed projects (default "never",
   allowed choices such as 7 or 8 years after close), shown with a plain warning about their own legal duties.
3. **When a customer leaves:** 60 days to export, then delete within 30 days (backups roll off on their schedule).
   **Do not** keep a 7-year hold of a departed customer's data by default. This changes DATA-MAP decision 3 and
   "Deletion gaps" 4 for other companies, so it needs the **owner's OK** and the **lawyer's** confirmation. Offer a
   paid "archive" option later if customers ask.
4. Keep SpecAbove's **own** business records (billing, invoices, contracts with customers) for **7 years**
   (accountant).

**For Ultra Builders' own records (as the first customer):**
1. **Projects, costs, files, lien waivers, change orders and their change history: Option D** — 8 years after
   substantial completion or 7 years after close, whichever is later; extend for any open claim, lien or dispute
   (legal hold). Your "7 years is good" instinct is close; the one extra year covers the Colorado repose tail
   **(lawyer)**.
2. **Timesheet hours: 4 years** instead of 3, to match the IRS employment-tax rule, if the accountant treats them as
   supporting payroll records **(accountant)**. Payroll itself stays in the payroll system.
3. **Clock-in location: keep at 1 year.** It is sensitive, and the hours (not the coordinates) are the payroll record.
4. Everything else as in DATA-MAP.

## What changes if accepted (not done yet)

- DATA-MAP decision 3 and the time-entry retention rows, and the privacy policy retention table.
- A "substantial completion" date field on projects (for Option D).
- The company-deletion job (DATA-MAP Deletion gaps 2) and an export window.
- The time-clock notice text (`src/lib/time.ts`: "your hours are kept for 3 years") if hours move to 4 years.

## Needs input

1. Accountant: 7 vs 8 years for project/financial records; 3 vs 4 years for timesheet hours.
2. Lawyer: Option D for Ultra; no-hold-after-exit for SpecAbove customers; tolling during construction-defect notice;
   contract-specific retention (owner contracts, lenders, bonds).
3. Owner: approve the change to decision 3 for other companies.
4. Supabase backup retention on the chosen plan (sets the "backups roll off" period).

DRAFT — review before sending
