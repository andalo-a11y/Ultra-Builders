# Construction Management Software: Retention Drivers and Office-to-Field Sync

Research date: 2026-12-03. Web research, 15 tool calls. Older data is marked **[older: YEAR]**. Vendor marketing claims are labeled as such.

## What metrics show stickiness (retention rates, switching frequency)?

### Takeaway
Procore is the only major pure-play CM vendor that discloses retention. Its gross revenue retention (GRR) has held at about 94-95% since at least 2022, so roughly 5% of ARR churns each year. Net revenue retention (NRR) fell from 114% (2023) to 106% (2025), which means customers rarely leave but now expand more slowly. Product breadth and pricing that doesn't charge per user are the clearest structural lock-in signals.

### Cited Findings
- FY2025 (released Feb 12, 2026): GRR 95% and NRR 106% for 2025. Revenue was $1,323M (+15%) and Q4 revenue $349M (+16%). Organic customers totaled 17,850 (+227 net in Q4). 2,710 customers had more than $100K ARR (+16% YoY) and 115 had more than $1M ARR (+34%). The release calls these results preliminary until the 10-K is filed. — [Procore press release, Q4/FY2025](https://procore.com/press/procore-announces-fourth-quarter-and-full-year-2025-financial-results); [BusinessWire](https://www.businesswire.com/news/home/20260212491358/en/Procore-Announces-Fourth-Quarter-and-Full-Year-2025-Financial-Results)
- Product breadth as a stickiness indicator: 78% of total ARR comes from customers using 4 or more products, and 52% from customers using 6 or more. — [Procore FY2025 release](https://procore.com/press/procore-announces-fourth-quarter-and-full-year-2025-financial-results)
- FY2026 guidance: revenue of $1,489-1,494M (+13%) and a 19% FCF margin. — [Procore FY2025 release](https://procore.com/press/procore-announces-fourth-quarter-and-full-year-2025-financial-results)
- **[older: 2023]** FY2023: GRR 95% and NRR 114%. — [Procore FY2023 results](https://www.procore.com/press/fourth-quarter-full-year-2023-financial-results) (via search summary)
- **[older: 2022-2023]** GRR was 95% as of both Sep 30, 2023 and Sep 30, 2022. — [Procore 10-Q Q3 2023, SEC](https://www.sec.gov/Archives/edgar/data/1611052/000161105223000014/pcor-20230930.htm) (via search summary)
- **[older: 2024]** Q2 2024 GRR was 94%. — [Procore Q2 2024 8-K, SEC](https://www.sec.gov/Archives/edgar/data/1611052/000162828024034119/pcor-q224x8xkxexx991.htm) (via search summary)
- Definition: GRR "reflects only customer losses and does not reflect customer expansion or contraction." It is calculated on ARR from the cohort of active customers 12 months prior. — [Procore 10-Q, SEC](https://www.sec.gov/Archives/edgar/data/1611052/000161105223000014/pcor-20230930.htm) (via search summary)
- Pricing model (10-K language): fixed-fee subscriptions priced on the "number and mix of products and the annual construction volume contracted to run on our platform," with "unlimited users as we do not charge a per-seat or per-user fee." The model is "designed to facilitate adoption and maximize usage of our platform by all project stakeholders." Procore gives no refunds for unused volume and does not bill per project. Its 10-K risk factor says lower construction volume can reduce customer spend. — [Procore 10-K / MD&A excerpts](https://uk.marketscreener.com/quote/stock/PROCORE-TECHNOLOGIES-INC-122799536/news/PROCORE-TECHNOLOGIES-INC-Management-s-Discussion-and-Analysis-of-Financial-Condition-and-Results-39669483/); [Procore FY2024 10-K, SEC](https://www.sec.gov/Archives/edgar/data/1611052/000162828025008121/0001628280-25-008121-index.html)
- Newer deal structures: multi-year volume pools ("Contract volume is set for the entire multi-year term and can be consumed at any time") and pre-priced volume opt-ins, both aimed at cost predictability. — [Procore blog, "Making Procore Pricing More Flexible and Predictable"](https://blog.procore.com/deal-structures)
- Switching intent (AGC/Sage 2025 Outlook, 1,109 firms): nearly all firms plan to increase or maintain tech investment. 59% do not expect to invest in any new software, while "some have plans to swap out current systems." — [Sage blog on AGC report](https://www.sage.com/en-us/blog/agc-report-major-insights/); [AGC 2025 Outlook Report PDF](https://agc.org/sites/default/files/users/user21902/2025%20Construction%20Hiring%20and%20Business%20Outlook%20Report.pdf) (figures via search summary, not verified in the PDF)

### Inferences
- A GRR around 95% is typical of mission-critical vertical SaaS. Churn is low because a project is rarely moved off a platform mid-job. Projects last 1-3+ years and the record (RFIs, submittals, drawings history) lives in the tool, so switching usually happens only at the start of a new project.
- The NRR drop from 114% to 106% points to slower expansion (construction volume and upsell), not to customers leaving. Volume-based pricing ties expansion to the construction cycle.
- Unlimited users is a deliberate network-effect mechanism. Owners, architects, and subs join a GC's project for free, become familiar with the tool, and some later buy it themselves. Procore's filings do not use the phrase "network effect"; that label is our inference.
- Multi-product adoption (78% of ARR from customers on 4+ products) means switching requires replacing several workflows at once, which raises switching costs.

### Gaps
- Procore's FY2024 full-year NRR and GRR were not found in the sources reviewed. The FY2024 10-K should be checked.
- No disclosed retention data was found for Autodesk Construction Cloud, Trimble/Viewpoint, Oracle Aconex, Fieldwire (Hilti), Buildertrend, or CoConstruct. These vendors are private or report CM inside larger segments.
- No independent survey measuring switching frequency (how often contractors change their PM platform) was found.
- No reliable market-share figures (Procore vs. Autodesk vs. others) from a primary source were found.
- The 10-K was cited via the SEC index and an aggregator excerpt. The full Procore 2025 Annual Report PDF exceeded the fetch size limit, so 10-K wording should be checked against EDGAR before quoting.

## What do surveys say about the biggest problems contractors face with tech adoption (too many apps, lack of integration, training)?

### Takeaway
The best-documented problem is lack of integration, not too few tools. The JBKnowledge ConTech reports (2019-2020) found that about 26-27% of respondents had no apps that integrated data and only about 5% were fully integrated. Manual re-keying was the most common workaround. FMI/Autodesk studies tie poor data and miscommunication to a large share of rework. Most hard survey numbers are from 2018-2021; newer editions were not retrieved.

### Cited Findings
- **[older: 2019 ConTech Report, 8th annual edition, JBKnowledge]** Over 26% of respondents have no apps that integrate data. Manual data transfer was the most common workaround, followed by spreadsheets, CSV files, and custom-built integrations. 89% said mobile integration was "very important" or "important" in purchase decisions. — [Construction Junkie, Jan 2020](https://www.constructionjunkie.com/blog/2020/1/12/contech-report-highlights-need-for-software-integration-bim-adoption)
- **[older: 2020 ConTech Report]** About 27% had no way to integrate data across apps and only 5% said all their apps were fully integrated. — [Procore Jobsite article](https://procore.com/jobsite/construction-app-usage-is-up-but-integration-still-playing-catchup) (search snippet; a later fetch of the page did not return the stats, so treat as unverified)
- **[older: 2018, FMI/PlanGrid "Construction Disconnected", ~600 respondents]** Miscommunication and poor project data account for 48% of all rework on U.S. jobsites. FMI estimates the cost at about $17B per year for poor communication plus $14.3B for poor project data, about $31.3B total. It puts the total labor cost of fixing mistakes, looking for data, and managing conflicts at $177.5B per year. — [Autodesk blog summary](https://www.autodesk.com/blogs/construction/construction-disconnected-fmi-report/); [original PDF](https://pg.plangrid.com/rs/572-JSV-775/images/Construction_Disconnected.pdf)
- **[older: 2021, Autodesk/FMI "Harnessing the Data Advantage"]** "Bad data" (inaccurate, incomplete, inaccessible, inconsistent, untimely) may have cost the global industry $1.85T in 2020. That includes $88.69B in rework, 14% of all rework. One press PDF prints "$88.69 million," which appears to be a typo. — [Autodesk blog](https://www.autodesk.com/blogs/construction/autodesk-fmi-study-global-construction-industry-data-strategies/)
- **[older: 2019 FMI report, 738 respondents, mostly contractors/subs]** Lack of integration was cited as a software complaint by 25%. — [FMI 2019 report PDF](https://fmicorp.com/uploads/media/2019FMIReport_RPT_US_FMI_Final.pdf) (via search summary)
- **[older: ~2020-2021] McKinsey, "Rise of the platform era"**: buyer frustration with juggling many point solutions is pushing vendors toward integrated platforms, though the market remains fragmented. — [McKinsey](https://www.mckinsey.com/capabilities/operations/our-insights/rise-of-the-platform-era-the-next-chapter-in-construction-technology) (via search summary)
- **[older: ~2023] McKinsey** (survey of 100+ founders, investors, and software firms): point solutions that solve only one problem constrain contech innovation, and fragmentation is holding back returns on $50B+ of investment. — [Construction Dive](https://constructiondive.com/news/despite-50b-of-investment-contech-is-being-held-back-by-its-fragmented-cu/652240)
- **AGC/Sage 2025**: 41% of firms use cloud-based time tracking, 15% use cloud-based tool management, and 20% do not use the cloud. These were similar to 2023-2024 results. — [Sage blog](https://www.sage.com/en-us/blog/agc-report-major-insights/) (via search summary)
- **[older: 2021, Dodge/Bentley]** 39% of civil contractors don't use field/project management software and 66% don't use model-based tech. Heavy civil lags vertical building in field/mobile tech. — [Dodge brief via FinancialContent](https://markets.financialcontent.com/bentoncourier/article/bizwire-2021-6-21-digital-tools-drive-improved-project-outcomes-for-civil-contractors)

### Inferences
- The "too many apps" problem is really an integration problem. Contractors use many tools, but data doesn't move between them, so office staff re-key it. That pushes buyers toward platforms with accounting and ERP integrations, which in turn makes those platforms stickier.
- Adoption is uneven. Heavy civil and smaller firms lag, and a meaningful minority does not use the cloud at all. For a small GC like Ultra Builders, a full enterprise platform may be more than needed.

### Gaps
- Current (2024-2026) ConTech Report figures were not found. JBKnowledge's site should be checked directly; the report may be discontinued or rebranded.
- No 2024-2026 survey numbers on training burden, field-worker resistance, or the count of apps per firm were found.
- NAHB and Deloitte construction-tech survey data were not retrieved.
- Dodge's 2025-2026 SmartMarket briefs on PM software ("Building Better With Technology") were listed but their findings were not retrieved. The Nasdaq copy of the Dodge press release returned HTTP 503.

## What specific features prevent miscommunication between office and field, and what's the evidence?

### Takeaway
The proven mechanisms are:
- a single "current set" of drawings with automatic supersede and archived revisions
- markups hyperlinked to RFIs, submittals, and photos
- ball-in-court (BIC) ownership with overdue reminders
- offline mobile access with sync on reconnect

Vendor documentation describes how these work. The outcome evidence is indirect: the FMI finding that 48% of rework comes from miscommunication and poor data is the main quantified case for them. No independent controlled studies were found.

### Cited Findings
- **Current set and supersede:** Procore's Drawings tool "enables you to manage and archive project drawings and revisions to ensure that team members always have access to the most current drawing set." The Current Drawings list shows drawings "based on the drawing revisions that have been uploaded," and the "All Sets and Revisions" view includes drawings marked obsolete. — [Procore support, Drawings user guide](https://support.procore.com/products/online/user-guide/project-level/drawings); [Procore customer process DB](https://support.procore.com/tc/Gray_West_Construction/Procore_Process_Database/Drawings)
- **Linking items to sheets:** a contractor's Procore SOP describes circling an area on a sheet, clicking "Link," choosing the RFI, then "Publish so others can see it." Procore marketing says users can link RFIs, documents, submittals, and photos, and drop punch items on sheets. — [Procore customer process DB](https://support.procore.com/tc/Gray_West_Construction/Procore_Process_Database/Drawings); [Procore Drawings product page (marketing)](https://procore.com/project-management/drawings)
- **Offline:** Procore marketing says markups made offline "automatically sync with the platform once a connection has been re-established." Its iOS guide lists viewing drawings offline. — [Procore Drawings page (marketing)](https://procore.com/project-management/drawings); [Procore Drawings (iOS)](https://support.procore.com/procore-mobile-ios/user-guide/drawings-ios)
- **Offline, Fieldwire (vendor claims):** the app "automatically downloads and stores the latest floor plans," and plans, tasks, punch lists, and markups work offline with auto-sync. Counterpoint: G2 reviews report slow performance on large data volumes. A third-party comparison says some coordination workflows need a connection. — [Fieldwire iPad page](https://www.fieldwire.com/construction-apps/ipad/); [Fieldwire G2 reviews](https://g2.com/products/fieldwire-by-hilti/reviews); [G2 discussion](https://www.g2.com/discussions/which-construction-drawing-management-tools-work-offline-and-sync-seamlessly-when-field-crews-regain-connectivity)
- **Ball-in-court (Procore RFIs):**
  - When an assignee forwards an RFI, the recipient takes BIC until they respond.
  - Added assignees share BIC. It shifts to the RFI Manager only after all required responses are in.
  - With "Enable Email Reminders for Overdue RFIs" on, the current BIC holder gets overdue emails.
  - Email notifications per event are configurable.
  - One customer guide recommends leaving overdue reminders off to avoid noise.
  - Customer guides disagree on whether BIC returns to the creator or the RFI Manager after a response, and say a manual shift is sometimes needed.
  — [Procore: Shift the BIC on an RFI](https://support.procore.com/products/online/user-guide/project-level/rfi/tutorials/shift-the-ball-in-court-on-an-rfi); [Procore FAQ: when does RFIs send email](https://support.procore.com/faq/when-does-the-rfis-tool-send-email-notifications); [Procore customer RFI process DB](https://support.procore.com/tc/Gray_West_Construction/Procore_Process_Database/RFI's)
- **Outcome evidence (indirect) [older: 2018]:** 48% of U.S. rework is attributed to miscommunication and poor project data. — [Autodesk/FMI](https://www.autodesk.com/blogs/construction/construction-disconnected-fmi-report/)
- **Outcome evidence [older: 2021]:** a related Autodesk/FMI piece, "Construction's New 80/20 Rule," ties early information and frequent communication to better outcomes. Details were not retrieved. — [Autodesk blog](https://www.autodesk.com/blogs/construction/constructions-new-80-20-rule-the-simple-but-powerful-impact-of-early-information-and-frequent-communication/)

### Inferences
- Supersede plus "All Sets and Revisions" solves two problems at once. The field cannot build from an old sheet, and the office keeps a dated revision history. That history doubles as the claims and disputes audit trail, which is a retention driver: firms keep the platform as the record of what was issued when.
- BIC tracking with configurable reminders turns "who owes what" into data that can be reported. This is also what feeds owner and PM dashboards. Over-notification is a known failure mode, so defaults matter.
- Offline-first mobile is a must-have for the field. Vendor claims differ in how much of the workflow, beyond viewing, truly works offline.

### Gaps
- Mechanics were not verified for photo geotagging and timestamps, daily logs feeding reports, look-ahead scheduling, or owner/PM dashboards. Searches covered RFIs and drawings only.
- Submittal BIC and overdue workflows were not verified.
- No independent study was found that quantifies the reduction in rework or RFI cycle time from these specific features. Vendor case studies were not retrieved.
- Autodesk Build/ACC and Trimble equivalents (sheet versioning, issues, BIC) were not researched.

## What does "handling big projects" mean in practice (scale of drawings, users, items) and which design choices make that work?

### Takeaway
At scale, "handling big projects" means many companies and users on one project, thousands of sheets with many revisions, and high volumes of RFIs, submittals, and observations. The design choices that make this work, as seen in disclosures and docs, are:
- unlimited-user licensing, so every sub and consultant can be on the platform
- a single current set with archived revisions
- item-to-sheet linking
- BIC ownership
- offline caching of the latest set
- multi-product breadth so data does not leave the platform

Hard published numbers on sheet, user, or item limits were not found.

### Cited Findings
- Procore positions unlimited users as a way to "maximize usage of our platform by all project stakeholders." — [Procore 10-K excerpt](https://uk.marketscreener.com/quote/stock/PROCORE-TECHNOLOGIES-INC-122799536/news/PROCORE-TECHNOLOGIES-INC-Management-s-Discussion-and-Analysis-of-Financial-Condition-and-Results-39669483/)
- Large-customer concentration: 115 customers above $1M ARR (+34%) and 2,710 above $100K. This indicates enterprise-scale use. — [Procore FY2025 release](https://procore.com/press/procore-announces-fourth-quarter-and-full-year-2025-financial-results)
- Procore marketing cites data from "three million global projects." This is a vendor claim. — [Procore Jobsite page](https://procore.com/jobsite/construction-app-usage-is-up-but-integration-still-playing-catchup)
- Clark Construction rolled out Fieldwire companywide **[older: ~2019]**. — [Construction Dive](https://www.constructiondive.com/news/clark-rolls-out-fieldwire-companywide/556196/)
- Scale pain point: G2 reviewers report slow performance when processing large amounts of data, and plan view resetting on return. — [Fieldwire G2 reviews](https://g2.com/products/fieldwire-by-hilti/reviews)
- Multi-year volume pools exist to absorb variability in large-program construction volume. — [Procore blog](https://blog.procore.com/deal-structures)

### Inferences
- On large projects, adoption across all parties matters more than any single feature. Per-seat pricing would push subs back to email and PDFs and recreate the integration gap. Unlimited users removes that friction.
- Large sheet sets make automatic supersede and offline pre-caching of only the current set essential. Rendering and sync performance on big sets is where field tools differ, based on user reviews.
- Financial integration (QuickBooks, Sage, Viewpoint) is the other scale lever. Cost and change-order data that flows to accounting avoids the re-keying problem flagged in the ConTech surveys. Specific integration lists were not retrieved.

### Gaps
- No vendor-published scale limits were found (maximum sheets per project, users per project, items) for Procore, ACC, or Fieldwire.
- No primary-source counts of Procore total users or projects were found. The Annual Report PDF was too large to fetch.
- No case study with specific numbers was found (for example, "X sheets, Y subs, Z RFIs on a $500M project").
- The specifics of QuickBooks and Sage integration (what syncs: commitments, cost codes, invoices) were not verified.
