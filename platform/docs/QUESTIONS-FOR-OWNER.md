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
