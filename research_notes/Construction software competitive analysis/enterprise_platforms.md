# Enterprise Construction Management Platforms: Procore, Autodesk Forma (formerly Autodesk Construction Cloud / Build / BIM 360 / PlanGrid), Kahua

Research date: 2026-12-03. About 15 tool calls. Several official Autodesk pages returned HTTP 403, so the Autodesk findings rely on search snippets of Autodesk blogs rather than full-page reads. Treat them as a little less verified than the Procore and Kahua findings.

**Naming note (important):** Autodesk Construction Cloud was rebranded **Autodesk Forma** starting March 24, 2026. The renames are Autodesk Build → **Forma Build**, Autodesk Docs → **Forma Data Management**, and Autodesk Takeoff / Estimate → **Forma Takeoff / Forma Estimate**. A new lower tier, **Forma Build Essentials**, launched March 25, 2026. — [Autodesk blog: ACC is now Autodesk Forma](https://www.autodesk.com/blogs/construction/autodesk-construction-cloud-is-now-autodesk-forma-heres-what-that-means-for-you/); [APS blog, 24 Mar 2026](https://aps.autodesk.com/blog/get-know-new-autodesk-forma-industry-cloud); [ACC to Forma info](https://construction.autodesk.com/go/acc-to-forma-info/)

---

## Q1. What modules exist per product, and how are they packaged and priced?

### Takeaway
- **Procore** sells individual products. Each product carries an annual fee based on **Annual Construction Volume (ACV)**, and every contract includes **unlimited users** and unlimited storage.
- **Autodesk Forma Build** is sold **per user**, roughly $135–$175 per user per month on third-party listings, with **unlimited sheets**. It now comes in two tiers, Essentials and full Build.
- **Kahua** is quote-only, sold as **Essentials and Premium packages plus add-on suites**, and built on a low-code app platform.

None of the three publishes list prices.

### Cited Findings

**Procore: pricing model**
- Pricing "depends on the products you need and the amount of construction you do." — [Procore pricing](https://procore.com/pricing)
- "We charge an upfront annual fee by product and based upon your Annual Construction Volume (ACV) - the aggregate dollar value of the construction work across your projects." Contracts include unlimited users, customer support, unlimited data storage, and product enhancements at no additional cost. — [Procore Jobsite: Understanding Procore's pricing model](https://www.procore.com/jobsite/understanding-procores-pricing-model)
- Procore positions unlimited users as deliberate: "The key to success on a construction project is ensuring real-time communication and collaboration across all stakeholders." — [Procore Canada pricing](https://www.procore.com/en-ca/pricing)
- Procore has written about making deal structures "more flexible and predictable." — [Procore blog: deal structures](https://blog.procore.com/deal-structures) (not read in full)
- Third-party price estimates vary widely and none are Procore quotes:
  - About $4,500–$10,000/yr for small contractors, about $9,500/yr at the low end, about $55,000 for mid-size GCs, and $100k–$600k+/yr for contractors with $250M+ volume — [Projul 2026 analysis](https://projul.com/blog/procore-pricing-analysis-2026/); [OneCrew](https://www.getonecrew.com/post/procore-pricing); [Lark](https://www.larksuite.com/blog/procore-pricing)
  - Capterra lists the starting price as "about $10,000/year" — [TrustRadius](https://www.trustradius.com/products/procore/pricing)
- Procore's product families, as organized on its site, are Project Management, Quality & Safety, Financial Management / Project Financials, Preconstruction (bidding, prequalification), Workforce, and Owner / Capital Planning. The drawings page sits under `/project-management/drawings`. — [Procore Drawings product page](https://www.procore.com/en-ca/project-management/drawings). The full module list was not fetched page by page; see Gaps.
- Procore support documents separate project-level tools (Drawings, Directory, and others) from company-level tools (Directory, Permissions). — [Procore support: Project Directory](https://support.procore.com/products/online/user-guide/project-level/directory); [Company Permissions](https://support.procore.com/products/online/user-guide/company-level/permissions)
- **Scale (FY2025, 10-K filed Feb 2026):**
  - Revenue $1,323M (+15% YoY), 17,850 organic customers
  - 2,710 customers above $100k ARR, making up 66% of ARR
  - 115 customers above $1M ARR
  - Gross revenue retention 95%, net revenue retention 106%
  - FY2026 revenue guidance $1,489–1,494M
  - Sources: [Procore Q4/FY2025 release](https://www.businesswire.com/news/home/20260212491358/en/Procore-Announces-Fourth-Quarter-and-Full-Year-2025-Financial-Results); [10-K FY2025](https://www.sec.gov/Archives/edgar/data/1611052/000162828026011055/pcor-20251231.htm)

**Autodesk Forma Build (formerly Autodesk Build): pricing and modules**
- Capterra and Software Advice list a starting price of **$165/user/month**. ERPResearch gives a range of about $135–165/user/month billed annually. ERPResearch also claims (unverified) that volume discounts start at 5 users and multi-year terms save 10–15%. — [Capterra](https://www.capterra.com/p/255145/Autodesk-Build/pricing/); [Software Advice](https://www.softwareadvice.com/product/505245-Autodesk-Build/); [ERPResearch](https://www.erpresearch.com/erp-add-ons/construction/autodesk-construction-cloud/pricing)
- Autodesk's own pricing page says the per-user price includes **unlimited sheets**, and directs buyers to sales for unlimited users and custom pricing. — [Autodesk Build pricing](https://construction.autodesk.com/pricing/autodesk-build/); [Buy Autodesk Build](https://getconstructioncloud.autodesk.com/buy-autodesk-build)
- The Forma Build product-details page, as summarized in search, shows per-user plans of about $100 or $175/month ($800 or $1,400/yr), likely the Essentials and full Build tiers. G2 lists $1,625/yr. These figures do not fully reconcile. — [Forma Build product details](https://www.autodesk.com/products/forma-build/product-details); [G2](https://www.g2.com/products/autodesk-forma-formerly-autodesk-construction-cloud/pricing)
- **Tiers.** Both tiers include Issues, Punch list, Daily reports, Forms, Photos, and Sheets. "Project management" (RFIs, submittals, meetings), Specifications, Reviews, Transmittals, and Packages are full-Build only according to Autodesk's comparison tables. Some Autodesk blog copy contradicts this by saying Essentials suits "smaller GCs" managing submittals, RFIs, and meetings. Admins can upgrade from Essentials to Build in-product. — [Forma Build Essentials vs Forma Build](https://www.autodesk.com/blogs/construction/autodesk-forma-build-essentials-vs-autodesk-forma-build-from-jobsite-issues-to-broader-project-management/); [Which one is right for you](https://www.autodesk.com/blogs/construction/forma-build-essentials-or-forma-build-comparison/); [Essentials field workflows](https://www.autodesk.com/blogs/construction/forma-build-essentials-top-field-workflows/)
- Autodesk Help describes Forma Build as handling RFIs, submittals, and meetings. It connects to separate products for preconstruction, design collaboration, model coordination, and cost management. — [About Forma Build (Autodesk Help)](https://help.autodesk.com/cloudhelp/ENG/Build-GS/files/What_is_Build.html)
- Model Coordination features are attributed to separate Forma products ("Forma Design Collaboration" and "Forma for Model Management"), not to Build Essentials:
  - Search Sets, point clouds, and hypermodeling — [September 2026 Forma releases](https://www.autodesk.com/blogs/construction/?p=21792)
- Product lineage is BIM 360 → ACC → Forma. PlanGrid sells under build.plangrid.com/pricing. — [PlanGrid pricing](https://build.plangrid.com/pricing). Retirement dates were not confirmed; see Gaps.

**Kahua: packaging**
- **Essentials package:**
  - Project and document management, RFIs, submittals, drawings and specifications
  - Daily reporting, mobile field execution
  - Safety and quality workflows, checklists and inspections
  - Base 3D/BIM viewing
  - Noa Assist (AI)
  - Standard implementation, "live in as little as 8 weeks"
  - Source: [Kahua pricing – General Contractors](https://kahua.com/pricing/general-contractors/)
- **Premium package** adds:
  - Budgets and WBS, contracts and purchase orders, change management
  - Cashflow forecasting, invoices, pay applications and schedules of values
  - Analytics and dashboards, fillable forms, materials tracking and delivery management
  - DocuSign signature capture
  - Tailored implementation (integrations, configuration, migration)
  - Source: [Kahua pricing – GCs](https://kahua.com/pricing/general-contractors/)
- **Add-on suites:** Noa Premium, Bid Management, Vendor Management, Asset-Centric Project Management, Resource Planning, Snapshot, Reality Capture, and Schedule Management (Microsoft Project and Primavera P6 import). — [Kahua pricing – GCs](https://kahua.com/pricing/general-contractors/)
- Prices are request-only. Pricing depends on organization type, program scale, package, deployment environment, and implementation. Capterra lists the model as "Per User" with no starting price. One third-party site's $16.25/mo figure is unverified and conflicts with the vendor's quote-only model. — [Capterra Kahua](https://www.capterra.com/p/203580/Kahua/); [G2 Kahua pricing](https://www.g2.com/products/kahua/pricing)
- Kahua offers secure deployments for defense work (CUI, CMMC-aligned) and is FedRAMP-authorized. — [Kahua pricing – GCs](https://kahua.com/pricing/general-contractors/); [Kahua security](https://www.kahua.com/security)

### Inferences
- **Procore's ACV model penalizes volume, not headcount.** A small GC with about $3–8M in annual volume would likely land at the low end of the third-party ranges (roughly $5–15k/yr per product bundle). That is still a lot for a residential remodeler, but subs, owners, and architects can be invited free.
- **Autodesk's per-user model is cheaper for a 2–4 person office.** It makes inviting many collaborators expensive, unless they only need free or limited access, which was not verified.
- **Kahua is aimed at owners, public agencies, and capital programs.** Its 8-week minimum implementation and quote-only pricing make it the least relevant to a small residential GC.

### Gaps
- No vendor list prices for any product, and no current verified dollar figure for Forma Build Essentials versus Build.
- I did not fetch Procore's full product catalog page by page. The module list is not exhaustive from primary sources: Correspondence, Meetings, Schedule, Budget, Change Events, Commitments, Invoicing, Bidding, Prequalification, and Payments all exist in Procore per general knowledge, but were not individually cited here.
- No confirmed retirement dates for BIM 360 or PlanGrid.
- No source found on free external collaborator seats in Autodesk Forma.

---

## Q2. Which features are singled out as best-in-class, and why?

### Takeaway
- **Procore** wins on breadth, ease of use, support, field collaboration, and the unlimited-user model. It is the de facto GC standard by review volume.
- **Autodesk** wins where design models (Revit/BIM) drive coordination and sheets. Its sheet and Model Coordination lineage comes from BIM 360 and PlanGrid.
- **Kahua** wins on configurability (kBuilder low-code apps), owner/program-level portfolio management, and government security (FedRAMP).

### Cited Findings
- **Procore reviews:**
  - G2: about 4.6/5 across about 4,100 reviews, the highest support (9.0) and ease-of-use (8.6) scores of the three, and strong field-collaboration and mobile-app ratings
  - Top complaints: "Missing Features" (231 mentions) and "Learning Curve" (192 mentions)
  - Source: [G2 Kahua vs Procore](https://www.g2.com/compare/kahua-vs-procore)
- **Kahua reviews:** about 4.3/5 on only about 23 G2 reviews. It trails Procore on setup, admin, and mobile. — [G2 Kahua vs Procore](https://www.g2.com/compare/kahua-vs-procore)
- **Kahua's self-positioning:** "best for mid-market to enterprise owners, PMOs, general contractors, and owners' reps managing multi-project portfolios." Kahua frames Procore as aimed at project-delivery teams. This is vendor-authored. — [Kahua blog: Kahua vs Procore](https://resources.kahua.com/blog/kahua-vs-procore)
- **Kahua kBuilder:**
  - A low-code platform to "modify or extend existing Kahua apps — and build new ones."
  - More than 600 private and public apps have been built on it. Public apps are on the kStore.
  - kBuilder Canvas adds AI-powered no-code app creation with preview before publish. It was listed as "coming soon" and is referenced as available in the June 2026 FedRAMP AI news.
  - Integrations via open API include Microsoft, Bluebeam, SAP, Oracle Primavera P6, and DocuSign.
  - Sources: [Kahua kBuilder](https://kahua.com/kbuilder/); [PR: FedRAMP AI](https://www.prnewswire.com/news-releases/kahua-is-the-first-fedramp-authorized-construction-pmis-to-enable-ai-within-secure-federal-boundary-302788186.html)
- **Autodesk Build reviews:** I found no substantive head-to-head data. SourceForge shows 4.5/5 overall and 4.0 for ease of use, with a "$39/month/user" figure that conflicts with other listings. — [SourceForge Autodesk Build vs Kahua](https://www.sourceforge.net/software/compare/Autodesk-Build-vs-Kahua)
- **Autodesk Model Coordination:** Search Sets, point clouds, and hypermodeling (2D sheets linked into 3D models) appear in 2026 releases. — [September Forma releases](https://www.autodesk.com/blogs/construction/?p=21792)
- **Procore drawings:**
  - RFIs, submittals, documents, photos, and observations link directly onto drawing markups.
  - Drawings can be synced by discipline for offline use.
  - Sources: [Procore iOS Drawings](https://support.procore.com/procore-mobile-ios/user-guide/drawings-ios); [Link Items to a Drawing (Android)](https://support.procore.com/procore-mobile-android/user-guide/drawings-android/tutorials/link-items-to-a-drawing-android); [Sync drawings by discipline](https://support.procore.com/product-releases/new-releases/drawings-sync-drawings-by-discipline-on-the-procore-mobile-app)

### Inferences
- **Patterns worth copying at small scale:**
  - Procore's hub of drawings with linked items (RFI, photo, or punch item pinned to a sheet location)
  - Procore's "invite everyone free" collaboration model
- **Kahua's configurable-app idea maps well to a custom-built system.** A small GC designing its own tool is effectively doing what kBuilder does: defining its own record types and workflows.
- **BIM Model Coordination matters only for large commercial work.** It is not relevant to residential remodels.

### Gaps
- No ENR or Construction Dive analyst ranking was retrieved.
- Claims that Procore's financials or drawing management are "best-in-class" rest on review aggregates and general reputation, not a specific analyst citation.
- Autodesk review data is thin.

---

## Q3. How does each handle the office-to-field workflow?

### Takeaway
All three provide mobile apps with drawing markup, item linking, and some offline capability:
- **Procore** has the best-documented offline and linking behavior. Drawings are cached or synced by discipline, markups sync on reconnect, and items are hyperlinked to sheet locations.
- **Autodesk** puts Issues, Punch, Daily reports, Forms, Photos, and Sheets even in its cheaper Essentials tier, so the field toolkit is the core of the product.
- **Kahua** includes mobile field execution in Essentials.

### Cited Findings
- **Procore offline and linking:**
  - Drawings open offline once viewed and cached. Bulk download by discipline stores them locally (release note dated Nov 2020).
  - Linking items to drawings requires Standard or Admin permission on the Drawings tool. Viewing requires Read Only.
  - Sources: [Procore View Drawings (Android)](https://support.procore.com/procore-mobile-android/user-guide/drawings-android/tutorials/view-drawings-android); [Sync drawings by discipline](https://support.procore.com/product-releases/new-releases/drawings-sync-drawings-by-discipline-on-the-procore-mobile-app); [Link Items (Android)](https://support.procore.com/procore-mobile-android/user-guide/drawings-android/tutorials/link-items-to-a-drawing-android)
- **Procore marketing claim:** markups and changes made offline save locally and sync when a connection returns. — [Procore mobile & field collaboration](https://www.procore.com/en-gb/fc/mobile-and-field-collaboration)
- **Procore mobile AI:** Procore Assist added mobile search, reporting, and voice in October 2025. — [Procore Groundbreak 2025 press release](https://www.procore.com/press/procore-advances-the-future-of-construction-with-new-ai-innovations)
- **Autodesk field tools:**
  - Field tools in both tiers: Issues, Punch list, Daily reports, Forms, Photos, and Sheets. Essentials is pitched at "specialty contractors, smaller general contractors, and field crews." — [Forma Build Essentials vs Forma Build](https://www.autodesk.com/blogs/construction/autodesk-forma-build-essentials-vs-autodesk-forma-build-from-jobsite-issues-to-broader-project-management/); [Essentials field workflows](https://www.autodesk.com/blogs/construction/forma-build-essentials-top-field-workflows/)
  - Hypermodeling links 2D sheets with 3D models. — [September Forma releases](https://www.autodesk.com/blogs/construction/?p=21792)
- **Kahua field tools:** Essentials includes "mobile field execution," daily reporting, checklists and inspections, and safety and quality workflows. Premium adds "advanced field controls," materials tracking, and delivery management. — [Kahua pricing – GCs](https://kahua.com/pricing/general-contractors/)

### Inferences
- **Small-scale must-haves:**
  - Offline sheet access with markups that sync later (important in mountain or remote sites like Telluride)
  - Photo capture pinned to a location
  - Punch items and daily logs from the phone
  - A clear owner or "ball-in-court" for every open item
- **Large-commercial-only:** discipline-based sync of thousands of sheets, 3D hypermodeling, and multi-tier review packages and transmittals.

### Gaps
- I did not retrieve primary documentation on ball-in-court mechanics, notification settings, or real-time sync for any vendor. The concept is standard in Procore's RFI and Submittal tools per general knowledge, but is uncited here.
- No primary source on Autodesk or Kahua offline behavior.

---

## Q4. How do they structure company → project → user, permissions, and external collaborators?

### Takeaway
Procore has a two-level model:
- A **company-level Directory and Permissions tool** holds reusable **permission templates**.
- **Project Directories** hold invited collaborators. Each user gets a per-tool permission level (None, Read Only, Standard, Admin), assigned via templates.
- Default "External" templates exist for non-employees.

Equivalent primary detail for Autodesk and Kahua was not retrieved.

### Cited Findings
- Procore's Permissions tool lets admins create and manage permission templates for both company-level and project-level tools, and assign or reassign them to users. — [Procore Company Permissions](https://support.procore.com/products/online/user-guide/company-level/permissions); [Manage Project Permissions Templates](https://support.procore.com/products/online/user-guide/company-level/permissions/tutorials/manage-project-permissions-templates)
- Company-level Admin rights on the Directory tool grant Admin permissions across all project-level and company-level tools. — [Company Directory permissions](https://support.procore.com/products/online/user-guide/company-level/directory/permissions)
- The Project Directory is where you "invite project collaborators and control which tools they can access as well as their tool-specific permissions." — [Project Directory](https://support.procore.com/products/online/user-guide/project-level/directory)
- Procore's default templates labeled **"External"** are recommended for collaborators who are not company employees. The defaults can be modified but not deleted, and more templates can be created. Users are not marked as employees by default. — [Default project permissions templates FAQ](https://support.procore.com/faq/what-are-the-default-project-permissions-templates-in-procore?mt-view=f1)
- Users with granular permissions can assign only templates marked "assignable," within their own template's limits. Procore acknowledges "permissions loopholes" in the legacy Directory that a new Directory beta closes. — [Project Directory permissions](https://support.procore.com/products/online/user-guide/project-level/directory/permissions)
- Per-tool permission levels appear in the Drawings docs: Read Only to view, Standard or Admin to link. — [Link Items (Android)](https://support.procore.com/procore-mobile-android/user-guide/drawings-android/tutorials/link-items-to-a-drawing-android)
- Kahua says Noa and Kahua AI operate inside the platform, so AI-assisted work follows existing permissions, governance, and security controls. — [Kahua security](https://www.kahua.com/security)

### Inferences
- For a small GC's own system, the Procore pattern scales down cleanly:
  - Company contact list → per-project team
  - 3–4 role templates: Internal PM, Field, Sub (external), Owner/Architect (external, read plus comment)
  - Per-module access levels

### Gaps
- No primary-source detail retrieved for Autodesk's account admin versus project admin, member/company roles, or folder-level permissions (View, Download, Upload, Edit, Manage) for the Forma/ACC Docs model.
- Nothing retrieved on Kahua's partner and collaborator licensing. The pricing page does not describe it.

---

## Q5. What recent (2024–2026) additions exist, especially AI?

### Takeaway
All three shipped significant AI in late 2025 and 2026:
- **Procore:** Helix intelligence layer, Procore Assist, Agent Builder, and pre-built RFI and Daily Log agents
- **Autodesk:** Autodesk Assistant inside Forma, out of beta in 2026, plus the full rebrand to Forma
- **Kahua:** Enterprise AI with Noa assistant (Oct 2025), the first FedRAMP-authorized construction PMIS with AI (June 2026), AI app-building in kBuilder Canvas, and kCapture reality capture

### Cited Findings
- **Procore at Groundbreak 2025 (Oct 15, 2025):**
  - **Procore Helix** is the umbrella "intelligence layer."
  - **Procore Assist** answers questions from specs, RFIs, submittals, and building codes. New additions: photo intelligence (progress summaries, safety flags from jobsite photos), Spanish and Polish support, and mobile search, reporting, and voice.
  - **Agent Builder** is in **open beta for all customers** and creates no-code agents from natural-language prompts.
  - Pre-built agents: an **RFI Creation Agent** that drafts RFIs and searches project documents for answers, and a **Daily Log Agent** that automates progress, resource, and compliance reporting.
  - Sources: [Procore press release](https://www.procore.com/press/procore-advances-the-future-of-construction-with-new-ai-innovations); [BusinessWire](https://www.businesswire.com/news/home/20251015796723/en/Procore-Advances-the-Future-of-Construction-with-New-AI-Innovations-at-Groundbreak-2025)
- **Procore cross-platform agents:** Procore Developer Studio supports agents that work across apps via MCP, third-party integrations, and APIs. Founder Tooey Courtemanche put the agentic platform "under the caption of Helix." **Ajei Gopal** succeeded Courtemanche as CEO in November 2025. — [ENR: Groundbreak 2025 leadership shift & AI push](https://www.enr.com/articles/61650-procore-groundbreak-2025-marks-leadership-shift-ai-push)
- **Procore 2026:** an April 2026 SMACNA brief describes Helix as answering questions, automating tasks, and surfacing insights. No newer agent launch dated 2026 was found. — [SMACNA: Meet Procore Helix](https://www.smacna.org/news/executive-news-brief/article/2026/04/17/meet-procore-helix--ai-that-builds-with-you)
- **Autodesk Assistant:**
  - At AU 2025, Autodesk Assistant had "been available for Autodesk Construction Cloud for some time" and was expanding to Revit, AutoCAD, and Civil 3D.
  - In 2026, Autodesk brought Autodesk Assistant for construction workflows in Forma out of beta. Stated uses include analyzing project data and building schedules.
  - Sources: [AU 2025 construction announcements](https://www.autodesk.com/blogs/construction/?p=20390); [Meet Autodesk Assistant in Forma](https://www.autodesk.com/blogs/construction/?p=21138); [Autodesk Design & Make Intelligence](https://adsknews.autodesk.com/en/news/autodesk-design-and-make-intelligence/)
- **Autodesk 2026 releases:**
  - Rebrand to Forma and launch of Build Essentials (March 2026)
  - Monthly "Forma Construction Releases" posts (March, May, September 2026), including Model Coordination Search Sets, point clouds, and hypermodeling
  - In-product upgrade from Essentials to Build
  - Sources: [March 2026 releases](https://www.autodesk.com/blogs/construction/?p=21137); [May releases](https://www.autodesk.com/blogs/construction/?p=21449); [September releases](https://www.autodesk.com/blogs/construction/?p=21792); [PM workflows in Forma Build](https://www.autodesk.com/blogs/construction/project-management-workflows-in-forma-build/)
- **Kahua:**
  - Launched **Kahua Enterprise AI** in October 2025, with privately hosted models.
  - On **June 2, 2026**, became the first FedRAMP-authorized construction PMIS to enable AI inside a federal boundary, covering the **Noa** assistant and AI app creation in **kBuilder Canvas**.
  - The Kahua site also announces **kCapture** (reality capture as a connected visual record).
  - Sources: [Kahua Enterprise AI PR](https://resources.kahua.com/news/kahua-launches-enterprise-ai-with-a-security-first-approach); [Kahua FedRAMP AI news](https://kahua.com/news/first-fedramp-authorized-ai-in-secure-federal-boundary/); [PM Global, June 2026](https://news.pm-global.co.uk/2026/06/kahua-becomes-first-fedramp-authorised-construction-platform-to-enable-ai-for-government-projects/)
- **Procore owners product:** Procore promotes "capital portfolio management capabilities with built-in AI" for owners, which moves it into Kahua's territory. — [Procore homepage banner](https://www.procore.com/?r=jcs)

### Inferences
- **The high-value AI patterns at small scale** are the ones that cut admin time:
  - Q&A over specs and plans
  - Auto-drafting RFIs and change-order narratives from photos or notes
  - Generating daily logs from photos and voice
- **Cross-app agents via MCP are directly relevant.** Procore's support for them shows the incumbents expect AI agents to work across tools. A small GC already using Claude with Dropbox, Gmail, QuickBooks, and Notion is assembling the same architecture.

### Gaps
- No independent evaluation of the accuracy or adoption of Procore Helix or Agent Builder, Autodesk Assistant, or Kahua Noa.
- No GA date for Agent Builder found.
- Most AI detail comes from vendor press releases.

---

### Small-scale vs. large-commercial relevance (applies across questions; inference based on the findings above)

**Matters at small residential/remodel scale:**
- Drawings/sheets with versioning and offline access
- Pin-to-sheet linking of photos, RFIs, and punch items
- Daily logs
- Punch lists
- Photos
- Change events → change orders tied to budget
- Simple budget versus cost
- Owner and sub invites with external permission templates
- AI Q&A and auto-drafting

**Mostly large-commercial only:**
- BIM Model Coordination and clash detection, hypermodeling
- Multi-tier submittal review packages and transmittals
- Formal subcontractor prequalification
- Bid management at scale
- Pay apps with lien-waiver compliance across dozens of subs (useful in lighter form)
- Portfolio and capital-program management
- FedRAMP/CMMC
- Primavera P6 schedule import
- Low-code app builders such as kBuilder
