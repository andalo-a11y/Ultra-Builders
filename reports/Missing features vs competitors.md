# What our app is missing, compared with the competition

Prepared 2026-12-09 for the owner. Compares our own app (`platform/`) with JobTread, Buildertrend, Houzz Pro, Contractor Foreman, Knowify, Procore and a few estimating tools, from the point of view of a small residential and remodel GC in Telluride.

> **Flags:** No contract, notice-deadline, liquidated-damages, pay-when-paid or waiver language is involved in this report.
> **How to read it:** Every claim about a competitor links to its source. Most sources are the vendors' own pages, so they describe what the vendor says the product does, not what independent testing found. Anything I could not confirm is marked **(unverified)**. Third-party price figures are marked as such. Where this report reuses facts from the earlier report (`reports/Construction software competitive analysis.md`), it repeats that report's links.

---

## Part 1. Your three questions

### 1. Do competitors have a full cost book, and does any update prices from supplier invoices like ours?

**Short answer:** Yes. Every residential all-in-one has a cost catalog with unit costs, groups or assemblies, and markups. **None that I found updates its catalog automatically from the supplier invoices you have already received.** The competitors refresh prices from live supplier websites instead (mostly Home Depot), or a person updates them by hand. Our nightly "invoices to cost book" run, with price history per item, is unusual. It is live (migration 0037, run 2026-12-09; first nightly run 8:07pm Denver that day).

| Product | What its cost book does | Supplier price updates |
|---|---|---|
| **JobTread** | Cost items (materials, labor, subs, fees), **cost groups** for assemblies and selections, and automatic markup or margin. A dashboard shows "how the costs and pricing for each item… is tracking over time" ([JobTread cost catalog](https://www.jobtread.com/features/cost-catalog)). | Live Home Depot pricing. Connecting a Pro Xtra account applies your member pricing, and a mass action refreshes prices on a budget ([Home Depot quote builder, Apr 2026](https://www.jobtread.com/product-updates/2026-04-16-home-depot-quote-builder); [Pro Xtra update](https://www.jobtread.com/product-updates/2025-08-19-home-depot-pro-xtra-integration)). SRS (roofing) live pricing ([SRS](https://www.jobtread.com/integrations/srs)). A Web Clipper saves products and prices from supplier websites, with AI autofill added in March 2026 ([Web Clipper AI](https://www.jobtread.com/product-updates/2026-03-16-ai-autofill-for-web-clipper)). **Nothing reads your received invoices.** |
| **Buildertrend** | Cost catalog of cost codes, cost items and cost groups ([Advanced Cost Code Overview](https://buildertrend.com/help-article/advanced-cost-code-overview/)). Markup as a %, a flat $, or $ per unit ([Estimate Overview](https://buildertrend.com/help-article/estimate-overview/)). Catalog items link to takeoff parts and assemblies ([help](https://buildertrend.com/help-article/linking-cost-catalog-items-to-takeoff-parts/)). Third parties say it is in the "Advanced" tier ([ContractorToolStack](https://contractortoolstack.com/software/buildertrend/), third party). | A Home Depot pricing and cart integration ([help index](https://buildertrend.com/help-articles)). It has "AI Bill Capture", which reads bills ([BizJet release](https://buildertrend.com/press-releases/buildertrend-acquires-bizjet-ai/)), but I found no sign that it updates catalog prices **(unverified)**. |
| **Houzz Pro** | "Cost Catalog" is listed in its plan comparison, with no further detail ([Houzz Pro pricing](https://www.houzz.com/houzz-pro/pricing)). | None found. |
| **Procore** (Estimating) | Cost catalog from single parts up to assemblies, now five levels deep ([Procore support](https://support.procore.com/products/online/user-guide/company-level/cost-catalog)). Built for commercial work. | Quantities link to the catalog ([Procore takeoff](https://www.procore.com/fc/takeoff)). No invoice feed found. |
| **Contractor Foreman** | A "Cost Items Database" that reuses past items ([GetApp](https://www.getapp.com/construction-software/residential-construction-estimating/f/cost-database/), third party). Assemblies and markup are **unverified**. | None found. |
| **Knowify** | A materials or price book is **unverified**. Its strength is QuickBooks sync and AIA billing. | None found. |
| **CoConstruct** (being retired) | Was known for linked estimates and selections. Not worth evaluating, because new projects are allowed only through March 31, 2027 ([CoConstruct](https://www.coconstruct.com/when-to-migrate)). | n/a |
| **Clear Estimates** | A remodeling price database of "12,000+" items, priced locally for "400+" US areas and repriced every quarter ([Clear Estimates](https://www.clearestimates.com); [quarterly updates](https://www.clearestimates.com/about/quarterly-price-updates)). About $79/mo. | National averages, not your suppliers. |
| **STACK / ProEst** | Commercial takeoff and estimating. STACK runs about $299 per user per month ([Toolradar](https://toolradar.com/tools/stack/pricing), third party; sources conflict). Overkill for us. | Not relevant. |

The closest thing to our invoice feature is **LiveCosts**, a UK and Ireland product. Its AI "extracts and assigns invoice data to jobs", but its page does not say that updates a price catalog ([LiveCosts](https://livecosts.com/construction-price-catalogue/)).

### 2. Do they offer takeoff (measuring on the plans on screen)?

**Short answer:** Yes. Built-in, on-screen takeoff is now standard in residential tools. Houzz Pro adds AI measuring on simple plans. Paid takeoff *services*, where a person does the takeoff for you, exist separately. **We have no on-screen measuring.** Our "Estimate / takeoff" page is a line-item estimate tied to the cost book. Today the quantities come from Claude sessions run outside the app, and the in-app AI takeoff worker is "Not started" (`platform/docs/plans/estimator.md` §phases, row 4).

| Product | Type | Details |
|---|---|---|
| **Buildertrend Takeoff** | Built in | "Digitally measure areas, lengths and item counts." Upload blueprints, then sync quantities and assemblies into Estimates and on to POs ([Buildertrend Takeoff](https://buildertrend.com/financial-tools/construction-takeoff/)). Third parties say it is in the Advanced tier ([ContractorToolStack](https://contractortoolstack.com/software/buildertrend/)). |
| **Houzz Pro Takeoffs** | Built in, with AI | Built on ConX. PDF plans only. AI finds room areas, wall lengths and counts (doors, windows, toilets) and reads the scale, but only on "simplified floor plans and elevations." Symbol search works on electrical and MEP sheets ([Houzz AI for Takeoffs](https://pro.houzz.com/pro-help/r/automate-takeoffs)). Included from the $199/mo Pro plan ([pricing](https://www.houzz.com/houzz-pro/pricing)). |
| **JobTread** | Formula-driven, plus plan measuring | "Formulas to precisely calculate cost item quantities" ([features](https://www.jobtread.com/features)). A January 2025 update titled "Takeoff with plans measurements" suggests on-plan measuring, but the page did not load **(unverified)** ([update](https://www.jobtread.com/product-updates/2025-01-17-takeoff-with-plans-measurements)). Also imports measurements from RENDR room scans ([RENDR](https://www.jobtread.com/product-updates/2025-01-15-rendr-job-tread-integration)) and from Hover and EagleView exterior measurements ([Hover](https://www.jobtread.com/product-updates/2025-02-13-hover-job-tread-integration)). |
| **Procore Takeoff** | Built in (commercial) | 2D takeoff, plus 3D takeoff from models, linked to the cost catalog ([Procore takeoff](https://www.procore.com/fc/takeoff)). |
| **Autodesk Estimate** | Built in (commercial) | Links 2D and 3D takeoff to costs ([Autodesk AU 2025](https://www.autodesk.com/blogs/construction/au-2025-top-autodesk-construction-announcements/)). |
| **Contractor Foreman** | Add-on | Takeoff comes through a third-party tool, Kreo, imported as a CSV ([Kreo help](https://help-takeoff.kreo.net/en/articles/6600742-kreo-software-and-contractor-foreman-integration)). |
| **STACK** | Standalone | A free tier plus paid plans. Prices conflict across sources ([Toolradar](https://toolradar.com/tools/stack/pricing), third party). |
| **ConstructConnect Takeoff as a Service** | **Paid service** | You upload plans. AI pulls the counts, then "a real estimator completes and checks the full takeoff." Paid "per project, per trade," with no contract and no public price. Trades covered: drywall, paint, flooring, concrete, insulation, and a "GC Review" ([ConstructConnect](https://www.constructconnect.com/products/constructconnect-takeoff-as-a-service)). |
| **Freelance takeoff** (Upwork, Fiverr) | Paid service | Residential packages are listed at around $300, $500 and $800 ([Upwork example](https://www.upwork.com/services/product/design-residential-construction-estimating-and-material-takeoffs-boq-rsmeans-2029575209693119457)). Quality varies. |

### 3. Do they offer 3D renderings, walkthroughs or 3D floor plans?

**Short answer:** Among residential PM tools, only **Houzz Pro** really does. Buildertrend and JobTread don't have built-in 3D (JobTread connects to RENDR room scans for measurements). Autodesk and Procore do 3D from BIM or Revit models, not from PDF plan sets.

- **Houzz Pro:** You upload a 2D plan (PDF, JPG or PNG, up to 50 MB). Houzz AI traces walls, doors and windows "for many plans, but not all"; otherwise you trace by hand. It has Floor Plan, Dollhouse and Walkthrough views, plus a life-size AR walkthrough on the phone app ([Houzz help](https://pro.houzz.com/pro-help/r/how-can-i-create-a-3d-floor-plan)). Conversions are limited to 5 a month on Pro and 20 on Teams. "Photorealistic Renders" is listed as an AI feature, with no details ([pricing](https://www.houzz.com/houzz-pro/pricing)).
- **Buildertrend:** No 3D feature found on its features or takeoff pages ([features](https://buildertrend.com/features/)) **(absence unverified)**.
- **JobTread:** Integrates with RENDR. Its phone scans of existing rooms produce floor plans and measurements that feed estimates. A RENDR subscription is required ([JobTread + RENDR](https://www.jobtread.com/product-updates/2025-01-15-rendr-job-tread-integration)).
- **Autodesk / Procore:** 3D comes from design models (the Procore 3D takeoff above). That is commercial BIM work and not relevant to us.

**How ours compares.** Our Walkthroughs page (`/hub/walkthrough`) builds a walkable, multi-level 3D model from a **vector CAD plan set**. It has walk, dollhouse, level buttons, a minimap and a phone joystick. Clients view it through their portal sign-in only. AI spend is capped at $10 per build (`docs/plans/walkthrough.md`). Status: **live** (migration 0035 run by the owner 2026-12-09; the Appel Telluride Residence walkthrough is imported, reviewed, not yet shared). Compared with Houzz Pro, ours handles whole houses from architect sets rather than room-by-room tracing, and it is private to the client. Ours refuses scanned plans, where Houzz has a manual-trace fallback. It has no AR mode and no photoreal renders, and it is labelled "Illustrative, not for dimensions".

---

## Part 2. Our inventory (from the code, not guesses)

Sources: `src/lib/menu.ts`, `src/hub/nav.ts`, the Hub tabs in `src/hub/page.ts`, `supabase/migrations/0001–0037`, `docs/plans/*.md`, and `DATA-MAP.md`. "Built" means the code and migration exist. Correction: the 2026-12-09 builds (0034–0037) were deployed and their SQL run the same day; some plan files still say "not deployed" because they were written before that.

- **Project Hub tabs:** Overview, Calendar, Phases/Schedule (a Gantt-style bar view), Plans & Documents, RFIs (0017), Site Photos, Punch List, Closeout, Invoices, Estimates & Proposals, Cost Book, Budget vs. Actual, Job Cost (subs paid vs. contract, lien waivers; 0007), Estimate/Takeoff, Change Orders, Loan Draws.
- **Money:** Unpaid Bills / A/P list, with retainage and lien-waiver fields; draws; "Prepare next draw" draft (plan `draw-history-map.md`, awaiting OK on DATA-MAP §8t); Supplier materials per job per supplier (approved 12/09).
- **Estimating:** Cost book with price history and trends, a review queue, labor rates and observed tax rates. The book is imported and live (0030). Built 12/09: the estimate page with workbook and PDF exports, and the nightly invoices-to-cost-book run (0037, **live**; first run 2026-12-09 8:07pm Denver).
- **People:** Time clock with job-site pin, location at clock-in and clock-out, foreman crew clock, lunch, approval and a QuickBooks time CSV (0006/0008/0032). Push reminders. Subcontractors directory (`/hub/subs`).
- **Sharing:** Portals for clients, subs and architects (0024); a share builder per person (0018/0019/0022); uploads from guests (0020); guest notes on the schedule (0013).
- **Communication:** WhatsApp-style messages and plan-sheet markup (0029). **Built on a branch, not deployed.** Spanish and English throughout, plus automatic translation (0033, built, not deployed).
- **AI:** An assistant chat whose suggestions the owner approves (0011/0028); AI in estimating and walkthroughs.
- **Phone:** An installable web app with push notices. **No offline copies**: `public/sw.js` says "no caching, no offline copies." **No native iOS or Android app.**
- **Planned, not built:** Leads pipeline (`leads.md`, waiting for OK); field change orders without prices (`change-orders-field.md`, "Nothing here is built"); QuickBooks, Gmail and e-sign connections (`DATA-MAP §8o`, "Nothing is connected yet"); AI takeoff worker (not started).
- **Not found anywhere in the code:** client selections and allowances, client online payments, e-signatures, daily logs, warranty requests, bid requests to subs, purchase orders, submittal workflow ("submittal" exists only as a document type), and schedule baselines or sub confirmations.

---

## Part 3. Gap table (facts + our status + my opinion)

"Matters" is **my opinion** for a small residential and remodel GC in Telluride.

| Feature | Who offers it (source) | Do we have it? | Matters (opinion) |
|---|---|---|---|
| Client selections and allowances with running totals | Buildertrend: client sees allowance totals, remaining and overage ([help](https://buildertrend.com/help-article/selections-and-allowances-overview/)); JobTread ([features](https://www.jobtread.com/features)); Houzz Pro ([pricing](https://www.houzz.com/houzz-pro/pricing)) | **No** | **High** |
| Client online payments (card / ACH) | Buildertrend: 2.99% card fee, $15 ACH ([FAQ](https://buildertrend.com/help-article/buildertrend-payments-faqs/)); JobTread portal and QuickBooks "Pay Now" ([update](https://jobtread.com/product-updates/2024-10-14-quick-books-online-pay-now-button)); Houzz Pro card, debit and ACH ([pricing](https://www.houzz.com/houzz-pro/pricing)) | **No** (the "Pay online" field is for paying *vendors*) | Med (draws are lender-funded) |
| E-signatures on proposals and COs | JobTread ([features](https://www.jobtread.com/features)); Buildertrend "Proposals with digital signatures" ([features](https://buildertrend.com/features/)) | **No** (e-sign *status* connector planned, §8o) | **High** |
| Daily logs / job diary | JobTread, Buildertrend ([features](https://buildertrend.com/features/)); Raken is the standout ([earlier report](https://www.rakenapp.com/pricing)) | **No** | **High** (evidence for CO claims) |
| Submittals | Buildertrend AI submittals ([release](https://buildertrend.com/press-releases/buildertrend-acquires-bizjet-ai/)); Procore | Partial (document type only) | Low |
| Warranty / service requests | JobTread ([features](https://www.jobtread.com/features)); Buildertrend, including claims customers submit ([help index](https://buildertrend.com/help-articles)) | **No** (only "Repair / warranty" as a project type) | Med |
| Bid requests to subs, leveling | JobTread: bids become POs in one click ([features](https://www.jobtread.com/features)); Buildertrend ([bids](https://buildertrend.com/help-article/bids-overview/)); Houzz Pro "Bid Management" ([pricing](https://www.houzz.com/houzz-pro/pricing)) | **No** ("ask subs" list planned in AI takeoff) | Med |
| Purchase orders | JobTread POs and work orders, bills matched to POs ([features](https://www.jobtread.com/features)); Buildertrend ([takeoff page](https://buildertrend.com/financial-tools/construction-takeoff/)) | **No** | Med |
| Lead / CRM pipeline | Buildertrend CRM Hub ([features](https://buildertrend.com/features/)); JobTread CRM and web forms ([features](https://www.jobtread.com/features)); Houzz Pro (leads, marketing) | **Planned** (`leads.md`) | Med |
| Proposals with client approval | All three | Partial: proposals exist and link to takeoffs (§8z), but there is no online client approval or signature | **High** |
| Budget vs. actual | JobTread ([features](https://www.jobtread.com/features)); Buildertrend | **Built** (Budget vs. Actual and Job Cost tabs) | High, covered |
| Change orders | All | **Built** (office); field and sub version **planned** | High, covered |
| Draws / AIA pay apps | JobTread and Knowify AIA ([Knowify](https://knowify.com/pricing/)) | **Built** (lender draws, draft prep awaiting OK). AIA G702/G703 form **not found** | Low (lender draws suit us) |
| Schedule: Gantt, baselines, sub notifications | Buildertrend baseline, critical path, "Notify Assigned Users", sub confirm or decline ([help](https://buildertrend.com/help-article/advanced-schedule-overview/)) | Partial: Gantt view, guest notes, shared phases. No baseline, dependencies or confirmation found | Med |
| Time clock / GPS | Buildertrend, sent to QuickBooks ([help](https://buildertrend.com/help-article/quickbooks-online-integration-overview/)); Knowify geofence ([pricing](https://knowify.com/pricing/)) | **Built** (pin check at each tap, foreman crew clock) | Covered, a strength |
| Photos | All; CompanyCam best ([pricing](https://companycam.com/pricing)) | **Built** (Dropbox copy, guest uploads) | Covered |
| Plans: markup, current set | Procore, Fieldwire ([earlier report](https://support.procore.com/products/online/user-guide/project-level/drawings)) | **Built on a branch** (0029 plan markup) | High, deploy it |
| RFIs | Procore, Buildertrend | **Built** (0017, with guest questions) | Covered |
| Punch lists | All | **Built** | Covered |
| Client portal | Buildertrend, JobTread (free, unlimited) ([pricing](https://www.jobtread.com/pricing)) | **Built** (0024 portals, share builder) | Covered |
| Sub portal | JobTread: subs bid, accept POs, submit bills ([features](https://www.jobtread.com/features)) | **Built**, view and upload only (no bids, POs or bills) | Med |
| Messaging | Buildertrend, JobTread | **Built on a branch** (0029) | High, deploy it |
| Offline | Procore, Fieldwire strong; Buildertrend "limited" ([earlier report](https://contractortoolstack.com/software/buildertrend/)) | **No** (`sw.js`: no offline) | **High** for mountain sites |
| Native mobile app | All residential tools have iOS and Android ([JobTread](https://www.jobtread.com/features); [Buildertrend](https://buildertrend.com/features/)) | **No** (installable web app with push) | Med |
| QuickBooks sync | JobTread two-way QBO ([JobTread](https://jobtread.com/integrations/quickbooks-online)); Buildertrend sends bills, invoices and time, pulls payments ([help](https://buildertrend.com/help-article/quickbooks-online-integration-overview/)); Knowify "nearly everything both ways" ([pricing](https://knowify.com/pricing/)) | **No live sync.** A time CSV export exists; the QuickBooks connector is planned and "not connected" (§8o) | **High** |
| AI | Buildertrend client updates and bill capture; JobTread AI Connector (MCP); Houzz AI takeoff and 3D | **Built** (assistant with approvals, cost-book invoice reader, AI walkthrough) | Covered, a strength |
| Document templates (contracts, CO forms) | JobTread contracts and custom forms ([features](https://www.jobtread.com/features)) | Partial (estimate and draw exports; no contract templates found) | Med |
| Reporting / dashboards | JobTread dashboards and KPIs ([features](https://www.jobtread.com/features)) | Partial (Overview KPIs, Company view, time report) | Med |
| Integrations | JobTread: QBO, Gusto, Home Depot, SRS, Hover, RENDR, Zapier ([pricing](https://www.jobtread.com/pricing)) | Dropbox photo copy, Gmail read by scheduled runs; formal connectors planned (§8o) | Med |
| Takeoff on screen | Buildertrend, Houzz Pro, Procore (Part 1) | **No** (AI takeoff not started) | Med–High |
| 3D walkthrough | Houzz Pro (Part 1) | **Live** (0035) | Low–Med (sales tool) |

---

## Part 4. Opinions: top 8 gaps ranked by value to Ultra

These are my judgments, not facts. Each weighs how often the gap bites on a Telluride custom or remodel job against how hard it is to build.

1. **Daily logs, offline-capable.** This is the dated field record that change-order and delay claims depend on, and our CLAUDE.md asks for documented facts. Mountain sites need capture with no signal. Build a one-screen log (crew, weather, work, deliveries, issues, photos) that is saved on the phone and synced later.
2. **Client selections and allowances with a running total.** This is the most-praised residential feature (Buildertrend, JobTread). On high-end Telluride homes, finish choices drive change orders and disputes. It fits our existing portal and estimate allowances.
3. **E-signature and online approval on proposals and change orders.** It closes the loop between estimate, client OK and CO, and records who approved what and when. It could start with the planned e-sign connector (Dropbox Sign or DocuSign) before we build our own.
4. **Two-way QuickBooks sync.** Today the money side depends on imports and scheduled runs. Every serious competitor syncs bills, invoices and payments. This removes double entry for Nicole.
5. **Use what is already live.** Correction (2026-12-09, after this report was drafted): messages and plan markup (0029), translation (0033: switch it on in Settings → Assistant), the nightly cost book (0037), walkthroughs (0035) and hub hardening (0034) are already live; the owner ran 0034–0037 and the site was deployed the same day. The remaining step is turning on and sharing them (translation switch, sharing the Appel walkthrough).
6. **Schedule baselines and sub date confirmations.** Subs confirm or decline by email or text, and slips show against the original plan. This makes the schedule useful to subs and gives a record for delays.
7. **On-screen takeoff, AI-assisted.** The competitors' baseline is manual measuring. Ours could leapfrog with the planned AI worker, which already proved out on Appel and Lot 69, if a simple manual measuring tool ships alongside it for checking.
8. **Bid requests and POs to subs and suppliers.** Send a scope, collect prices, compare them side by side, then turn the winner into a PO that later matches the bill. Medium value at our volume. It pairs well with the subs directory and the "ask subs" list.

**Not worth chasing (opinion):** formal submittals, AIA G702/G703 pay apps (our draws are lender draws), photoreal renders, and a native app before offline web capture works.

**Where we are already ahead:** cost prices learned from our own supplier invoices, with history (no competitor found doing this); AI walkthroughs from full plan sets; an approval-first AI assistant; Spanish and English with auto-translation; and a time clock built around foremen.
