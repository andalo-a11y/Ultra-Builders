# Questions for the owner (2026-12-07)

Answer by number, e.g. "1 yes, 2 today, 3 Andalo". "Rec." is my recommendation; "OK all rec." accepts every one.

## A. Approvals to keep building (these block work)
1. **Playbook data rows** (DATA-MAP §8o): OK to build the tables for connections, the copy of QuickBooks bills and
   payments, the cards and the run log, each walled off by company with attack tests? Nothing turns on until you say.
   *Rec.: yes.*
2. **Photo copy job** (the proposed photo row in DATA-MAP, `docs/adr/plan-photos-copy.md`): OK to copy jobsite photos from Dropbox into
   the site (viewing size, location and camera data removed)? *Rec.: yes.*
3. **Assistant chat formatting**: OK to add the Streamdown library so the assistant's answers show tables and lists
   cleanly? *Rec.: yes.*
4. **Side-by-side run**: OK to run Unpaid bills in the app for 2 weeks next to today's routine, and turn the old routine
   and the markup form off only after it matches the sheet to the cent? *Rec.: yes.*

## B. Unpaid bills: how Ultra works
5. **Bill age**: count days from today, or from the date on the Projects sheet (10/16)? *Rec.: from today.*
6. **Who pays the bills?** Who gets "this is paid / needs paying" notices? (I didn't assume it's you.)
7. **Who gets the morning notice?** One person or several? Phone push, email, or both?
8. **Admin mailbox**: the Black Canyon bills go to the admin mailbox. Connect that mailbox too, not only Ricky's?
   *Rec.: yes.*
9. **Ace Hardware**: give it one statement line (like Builders First Source), or leave it off the list? The policy says
   one line; the sheet has none.
10. **Overhead to leave off**: anything besides office rent, HOA, software, insurance and personal? List any vendors.
11. **Payment terms**: is net 30 from the invoice date right for everyone, or do some vendors differ?
12. **Payment check start**: keep 2026-11-17 as the first date payments are checked? *Rec.: yes.*

## C. Other services
13. **E-signatures**: does Ultra sign anything through DocuSign, Dropbox Sign or Acrobat Sign? Which?
14. **Notion**: which pages or trackers matter most to import first?
15. **Inspections calendar**: which calendar holds inspection dates (Google or Outlook, and whose)?
16. **Lien waivers**: should the app track lien waivers from subs? *Rec.: on, but never for EAS Framing (payroll).*
17. **Other tools**: anything I missed that you or the office use daily (CompanyCam, text messages, Box, Excel files,
    Procore)?

## D. Clean-up
18. **Lead Finder**: it has failed with "access denied" since 12/04. Fix it or delete it?
19. **Weekly audit task** (already turned off, replaced by the Sunday full check): OK to delete it?
20. **Storage**: Supabase's free plan holds 500 MB. Photos will need more. OK to move to a paid Supabase plan (I'll
    check the current price first) before the photo copy job? *Rec.: yes, when photos start.*

## E. Selling it as SpecAbove (can wait)
21. **Google and Intuit approvals**: OK to start the paperwork now (Google needs 2–4 months to approve reading other
    companies' Gmail; Intuit reviews the QuickBooks app)? *Rec.: start now; it's the slowest step.*
22. **Accountant or lawyer**: who can confirm how long to keep records (we planned 7 years) and whether lien waivers
    or pay records need longer?
23. **AI terms**: OK for me to write up what Anthropic's business terms say about keeping and training on data, for
    you or your lawyer to confirm before the crew uses the assistant?
24. **Go-live**: when do you want the website on its own Supabase project and Netlify site for real use (task #4)?

---
## Answers (owner, 2026-12-07)
- 1 yes (build the connection tables). 2 yes (photo copy). 3 yes, but show an example first and weigh every option.
- 4 needs more explanation.
- 5 & 11: always net 30, counted from the day the bill was SENT TO US (not the printed date). Done in code (`dueDate`).
- 6: bills are paid from Ricky's bank account; Andalo pays them through QuickBooks' print-checks screen. Keep check
  printing in QuickBooks (customers already pay for it there).
- 8: connect Ricky's, admin and Nick's mailboxes now; all mailboxes later.
- 9: statement/material vendors (Builders First Source, Ace Hardware, Vikings Rental, England Fence, …) are a separate
  rule: every invoice is stored on its project under **Materials** (multi-project PDFs split page by page by job / PO
  address), paid monthly on statement, still tracked because the client pays us back. New feature asked for:
  **Generate draw** = every bill since the last sent-and-paid draw gathered into one package.
- 10: leave overhead off (owner open to a better idea).
- 12 needs more explanation.
- 13: DocuSign yes; Nicole uses Adobe Acrobat (connect Acrobat Sign).
- 14: Notion projects and punch lists first; plus Leads.
- New features asked for: a **Leads** section (permit / design-review / application records for the company's own
  county, found weekly) and a **Subcontractors** contact directory everyone can see.
- 15: Google Calendar for Ultra (Outlook for other companies). 16: lien waivers tracked. 17: Excel uploads yes;
  messaging maybe later.
- 18: fix Lead Finder. 20: already on Supabase Pro. 21: start the paperwork. 22: 7 years unless there's a better option.
- 23: yes, write up Anthropic's business terms. Plus: all legal pages needed to sell SpecAbove (terms, privacy, …).

## Answers, round 2 (owner, 2026-12-07)
- Side-by-side run: yes. Payment checks start 11/17: yes. Generate draw (Nicole presses it, app drafts, never
  sends): yes. Overhead on its own page with monthly totals: yes.
- Lead Finder: town/county projects are tracked as **public bid** leads; Lot AR-54 is Ultra's own spec home (skip).
  Scheduled task updated the same day.
- Leads + subcontractor directory: write the privacy rows for OK first: yes.
- SpecAbove: domain owned; no LLC and no trademark yet.
- Still open: who gets the morning notice; retention periods (8 yr projects / 4 yr timesheets / 1 yr locations /
  60 days after a customer leaves) vs the earlier 7 years.

## Answers, round 3 (owner, 2026-12-07)
- Retention: **7 years** (approved; replaces the 8/4/1-year suggestion).
- Customers may work in any state; Colorado first.
- Ask Anthropic for **zero data retention**.
- **Nick has nothing to do with the computer or bills: everything is Andalo** (decides new bills, pays, gets the
  morning notice).
- New: the whole app in **English and Spanish**.
- Asked: what "60 days to download before deletion" means.
