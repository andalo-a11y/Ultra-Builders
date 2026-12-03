# Multi-Tenant Architecture, Permissions, Privacy and External Sharing for a Construction Management SaaS

Research date: 2026-12-03. Sources are mostly vendor help centers and official docs (Procore, Buildertrend, JobTread, Autodesk, Airtable, Supabase, OWASP, AWS). Review-site and blog sources are marked as lower confidence.

## What permission levels and roles do leading construction products ship, and what do users complain about?

### Takeaway
The products split into two groups. Procore and Autodesk Construction Cloud (ACC) use detailed per-tool or per-folder permission levels managed through templates. Buildertrend and JobTread use a short list of roles, with fixed or near-fixed permissions for external users and settings per job or per document. Procore's detailed model is the one users most often call confusing. Every product treats owners/clients and subs/vendors as separate kinds of external user, each with its own portal and a limited default view.

### Cited Findings

**Procore**
- Procore's Permissions tool manages permission templates for both company-level and project-level tools. Company templates set each tool to 'None', 'Read Only', 'Standard' or 'Admin'. — [Procore: Create a Company Permissions Template](https://support.procore.com/products/online/user-guide/company-level/permissions/tutorials/create-a-company-permissions-template)
- "Granular permissions" add specific actions on top of a base level and are only available when a tool is set to Read Only or Standard. Not every tool supports them. Bid Board examples include "Can Manage Notes and Tasks", "Can Edit Project Details" and "Can Manage Documents". — [Procore: Grant Granular Permissions in a Project Permissions Template](https://support.procore.com/products/online/user-guide/company-level/permissions/tutorials/grant-granular-permissions-in-a-project-permissions-template); [Procore User Permissions Matrix](https://support.procore.com/references/user-permissions-matrix-web)
- A global project template can be assigned to any user on any project. A project-specific template can only be assigned to users already added to that project. "Assignable" templates are a subset that lower-permission users are allowed to assign. Procore ships several default role-based project templates. — [Procore Permissions Tool](https://support.procore.com/products/online/user-guide/company-level/permissions)
- Admin on the company-level Directory automatically grants Admin on every company and project tool. — [Procore Permissions Tool](https://support.procore.com/products/online/user-guide/company-level/permissions)
- Procore has visibility switches on individual items:
  - **RFIs:** a "Private" checkbox makes an RFI visible only to its creator and the RFI Manager. The project must have "Allow Private RFIs" enabled, and new RFIs can be set to default to private. — [Procore FAQ: Who can view a Draft RFI?](https://support.procore.com/faq/who-can-view-a-draft-rfi?mt-view=f1); [Procore: Configure Advanced Settings: RFIs](https://support.procore.com/products/online/user-guide/project-level/rfi/tutorials/configure-advanced-settings-rfis?mt-view=f1)
  - **Submittals:** private submittals are visible only to the Submittal Manager, workflow members, distribution list members and Submittals Admins. A granular permission lets users see private submittals from colleagues at their own company. — [Procore: Mark a Submittal as Private](https://v2.support.procore.com/en-au/product-manuals/submittals-project/tutorials/mark-a-submittal-as-private)
- Procore's annual contracts include unlimited users, including clients, subcontractors and vendors. Price is based on Annual Construction Volume and the products bought. — [Procore Pricing](https://www.procore.com/sem/pricing); [Procore: Understanding Procore's pricing model](https://www.procore.com/jobsite/understanding-procores-pricing-model)
- **User complaints (lower confidence, aggregator and review sites):**
  - Reviewers say permissions "can be confusing, overly restrictive, or insufficiently flexible in some modules." — [Capterra Procore reviews](https://www.capterra.com/p/56250/Procore/reviews/); [checkthat.ai summary](https://checkthat.ai/brands/procore/reviews)
  - One IT consultancy writes that Procore's permission model "is granular — and that's the problem." If permissions and folders aren't configured carefully, "people either see too much or too little." — [BASG: Procore IT Setup Guide](https://basgcorp.com/blog/procore-it-setup-guide-construction-teams/)
  - Reviewers mention implementation complexity and say modules "are confusing and don't work well with each other." — [Connecteam Procore review](https://connecteam.com/reviews/procore/)
  - Admins report cleaning up duplicate or incorrect entries in the company directory. — [Procore Community: Directory Entry Permissions](https://community.procore.com/s/question/0D58V00006hHBY5SAO/directory-entry-permissions)

**Buildertrend**
- **Internal users:** permissions come from a role. You can't turn individual permissions on or off for one user. Default and custom roles live in Role Management. Built-in Buildertrend roles can be reassigned but not edited, so custom permissions require a new role. Only the Org Owner and Admin roles can add internal users. A 2025 update split the old "Full Admin" role into Org Owner and Admin. — [Buildertrend: Internal Users Overview](https://buildertrend.com/?p=110222); [Buildertrend Setup & Customization FAQs](https://buildertrend.com/help-article/buildertrend-setup-customization-faqs/)
- **Subs and vendors:** they have a standard set of default permissions that can't be customized, so they only see what is relevant to them. A few settings can be adjusted per job through the Permission Wizard or the sub's profile. Examples are whether a sub can see the owner's contact details, and whether a sub can share documents with owners on change orders and selections. — [Buildertrend: Subcontractor Overview](https://buildertrend.com/help-article/subcontractor-overview/); [Subcontractor FAQs](https://buildertrend.com/help-article/subcontractor-faqs/)
- **Clients/owners:**
  - Adding a client to a job does not invite them. You click "Send Invite", the client gets an email to set up a login, and the invite goes out with whatever permissions are set at that moment. — [Buildertrend: Client Contacts Overview](https://buildertrend.com/help-article/client-contacts-overview/)
  - Client permissions are set per job. Company-wide defaults ("Default Job Permissions") can be applied to new jobs or pushed to existing ones. — [Buildertrend: Client Contacts Overview](https://buildertrend.com/help-article/client-contacts-overview/)
  - Project-management toggles: show the PM's phone number, view locked selections, view the schedule (phases only or all items, with a time window), submit change order requests, submit warranty claims. — [Buildertrend: Client Contacts Overview](https://buildertrend.com/help-article/client-contacts-overview/)
  - Financial toggles: view the job price summary, purchase orders and bills, invoices, and budgets with selectable columns. — [Buildertrend: Client Contacts Overview](https://buildertrend.com/help-article/client-contacts-overview/)
  - A preview mode ("Edit from Client Portal") shows what the client sees. — [Buildertrend: Client Contacts Overview](https://buildertrend.com/help-article/client-contacts-overview/)
- **Daily logs:** each log has a Share toggle (mobile) or Private setting. When off or private, only the internal creator sees the log. When on, you choose which users it is shared with. A separate Notify Users field covers internal users and subs. — [Buildertrend: Daily Logs on Mobile](https://buildertrend.com/help-article/daily-logs-on-mobile/); [Daily Logs Overview](https://buildertrend.com/help-article/daily-logs-overview/)

**JobTread**
- Access is role-based ("A role grants access to specific features in JobTread"). Admins create roles for internal types (estimator, PM, office) and external types (customers, suppliers, subcontractors). — [JobTread blog: Roles and Permissions](https://www.jobtread.com/blog/roles-and-permissions)
- Direct sharing adds to role access. Internal users can be given a single customer, vendor or job. External users can be given a single job or a single document. Recipients are notified. — [JobTread blog: Roles and Permissions](https://www.jobtread.com/blog/roles-and-permissions)
- **Files:** shared with internal and external roles by granting permission on file tags. — [JobTread: targeted messaging and file sharing](https://jobtread.com/blog/targeted-messaging-and-file-sharing)
- **Customer portal:** customers see the status and change history of shared estimates, change orders and invoices. — [JobTread Customer Portal help](https://jobtread.com/resources/help/customer-portal); [JobTread Dec 2023 portal update](https://www.jobtread.com/product-updates/2023-12-08-job-dashboard-and-portal-updates)
- **Vendor portal:** usually needs no username or password. It opens from a unique per-vendor link sent by email. — [JobTread Vendor Portal help](https://jobtread.com/resources/help/vendor-portal)
- **Other controls:**
  - Admins can preview the app as any internal or external user. — [JobTread: Preview as user (2022)](https://www.jobtread.com/product-updates/2022-05-18-preview-as-user)
  - Admins can set default views per role. — [JobTread: Role-based default views (2023)](https://www.jobtread.com/product-updates/2023-12-21-role-based-default-views)
  - Shareable job document portal links exist. — [JobTread: Shareable job document portal links (2022)](https://www.jobtread.com/product-updates/2022-06-23-shareable-job-document-portal-links)

**Autodesk Construction Cloud (Autodesk Docs)**
- Folder permission tiers, from lowest to highest: View only → View + Download → Upload only → View + Download + Upload → View + Download + Upload + Edit → Folder Control. — [Autodesk: Folder Permissions](https://help.autodesk.com/cloudhelp/ENU/BIM360D-Document-Management/files/To-Work-with-Document-Management/To-Work-with-Folders/GUID-2643FEEF-B48A-45A1-B354-797DAD628C37.html)
- Folder Control also allows some admin tasks, such as adding members and managing permissions. — [Autodesk: Folder Permissions](https://help.autodesk.com/cloudhelp/ENU/BIM360D-Document-Management/files/To-Work-with-Document-Management/To-Work-with-Folders/GUID-2643FEEF-B48A-45A1-B354-797DAD628C37.html)
- Users with no permission on a folder can't see it at all. — [Autodesk: Folder Permissions](https://help.autodesk.com/cloudhelp/ENU/BIM360D-Document-Management/files/To-Work-with-Document-Management/To-Work-with-Folders/GUID-2643FEEF-B48A-45A1-B354-797DAD628C37.html)
- Permissions can be granted to an individual, a role or a company. — [Autodesk: Manage Project Members](https://help.autodesk.com/cloudhelp/ENU/Docs-Admin/files/project-administration/Manage_Project_Members.html); [AUGI: Role playing in ACC](https://augi.com/articles/detail/role-playing-in-acc)
- Members join a project with View access unless their role grants more. — [Autodesk: Manage Project Members](https://help.autodesk.com/cloudhelp/ENU/Docs-Admin/files/project-administration/Manage_Project_Members.html)
- Users have asked Autodesk for a folder permissions matrix, a sign that auditing who has access to what is hard. — [Autodesk forum: Folder permissions matrix idea](https://forums.autodesk.com/t5/forma-for-construction-ideas/folder-permissions-matrix/idi-p/13947151)

### Inferences
- **Common structure.** All four products share the same shape:
  - Company account → projects/jobs → people who belong to the project.
  - People are typed as internal employee, client/owner, or sub/vendor (Procore and ACC also add "company" as a grouping, so access can be granted to a whole firm).
  - External users get a limited portal by default.
- **Simplicity vs control.** Buildertrend's fixed sub permissions and JobTread's link-based vendor portal are deliberate simplifications. Procore's per-tool levels plus granular permissions give the most control and draw the most complaints.
- **Per-item privacy.** Visibility on individual items appears in two forms: "Private" flags (Procore RFIs and submittals, Buildertrend daily logs) and direct share-with-person (JobTread documents, Buildertrend daily log sharing).
- **Preview-as-user.** Both Buildertrend and JobTread ship a "preview as client" or "preview as user" view. This is the main safeguard against a GC accidentally exposing cost data.

### Gaps
- No source found for how each vendor's audit log works (for example Procore's per-tool "Change History" or ACC's activity log). These are not cited here.
- Buildertrend: no help article confirmed an explicit per-item "show to owner" checkbox on daily logs, photos or files. Only the Share/Private toggle and job-level client permissions were confirmed.
- ACC Build role/permission levels for tools other than Docs folders (Issues, RFIs, Cost) were not retrieved.
- JobTread's full list of permission toggles inside a role was not found. Its sources are mostly 2022–2023 product updates.
- No structured, high-quality complaint data was found for Buildertrend or JobTread permissions.

## How does Airtable handle workspaces, bases, interfaces, shared views and permissions, and why is it considered simple?

### Takeaway
Airtable uses one ladder of five levels: Owner, Creator, Editor, Commenter, Read-only. The ladder applies at the workspace level and again at the base level, and your effective access is the higher of the two. Interfaces and share links give outsiders a limited, curated surface without access to the underlying base.

### Cited Findings
- **Two levels, highest wins.** Workspace and base permissions are recorded separately, and effective access is the higher of the two. Example: a workspace Creator who is an Editor on one base has Creator access in that base. — [Airtable: Permissions overview](https://support.airtable.com/docs/airtable-permissions-overview)
- **What each level can do:**
  - Owner/Creator: full control, including fields, tables, automations and interfaces. Only this level can rename the base, create invite links and lock views. — [Airtable: Base permissions](https://support.airtable.com/docs/base-permissions)
  - Editor: can add, edit and delete records and create view share links. Can't change fields or tables. — [Airtable: Base permissions](https://support.airtable.com/docs/base-permissions)
  - Commenter: can comment and manage their own personal views. — [Airtable: Base permissions](https://support.airtable.com/docs/base-permissions)
  - Read-only: can view, export and print. — [Airtable: Base permissions](https://support.airtable.com/docs/base-permissions)
- **No privilege escalation.** No one can grant a permission higher than their own. — [Airtable: Permissions overview](https://support.airtable.com/docs/airtable-permissions-overview)
- **Interface-only access.** "Interface-only" collaborators can open the interfaces they were invited to but can't see the base itself. — [Airtable: Permissions overview](https://support.airtable.com/docs/airtable-permissions-overview)
- **Shared view links:**
  - Links can be password protected. Viewers need the random URL plus the password, and no Airtable account. Paid plans only. — [Airtable: Using the view share menu](https://support.airtable.com/docs/using-the-view-share-menu-in-airtable)
  - Links can be restricted to a single email domain, in which case the viewer must be logged in with a verified address on that domain. Paid plans only. — [Airtable: Using the view share menu](https://support.airtable.com/docs/using-the-view-share-menu-in-airtable)
  - Links can't be restricted to a list of individual email addresses. — [Airtable: Using the view share menu](https://support.airtable.com/docs/using-the-view-share-menu-in-airtable)
  - Business and Enterprise Scale plans can block access from enterprise email domains. — [Airtable: Using the view share menu](https://support.airtable.com/docs/using-the-view-share-menu-in-airtable)
- **Hidden fields.** Airtable documents hidden fields in view share links (only the URL was seen in search results, so the details are unverified). — [Airtable: Hidden fields in view share links](https://support.airtable.com/docs/hidden-fields-in-view-share-links)

### Inferences
- **Why it feels simple.** Airtable's model is considered simple because:
  - One ordered ladder of levels applies everywhere.
  - Inheritance is easy to reason about: the higher level wins.
  - Changing the schema (fields and tables) is a clearly separate privilege from editing records.
  - Outsiders are handled by curating what they see (interfaces, filtered views with hidden fields) rather than by a large permission matrix.
- **Lessons for a GC product:**
  - Use a short ordered ladder of levels.
  - Grant access at the company or project level.
  - Give external users a curated "portal" surface instead of the raw data.
  - Remember the risk of share links: anyone with the URL can view unless a password or login is required. Airtable's own limits (one domain, no per-email allowlist) are a known pain point.

### Gaps
- The full definitions in Airtable's Workspace permissions and Interface Designer permissions articles were not fetched. Field-level restrictions on Enterprise plans ("field editing permissions") were not verified.
- Airtable's audit-log features (Enterprise) were not researched.

## What architecture guarantees one company can never see another company's data?

### Takeaway
For a small SaaS, the accepted approach is shared tables keyed by tenant_id, enforced in the database with Postgres Row-Level Security (RLS), and backed by app-layer checks, careful handling of privileged keys, and automated cross-tenant tests. Schema-per-tenant or database-per-tenant gives stronger isolation at higher operating cost. They are usually saved for large or regulated customers.

### Cited Findings
- **AWS isolation models:**
  - Silo: dedicated resources per tenant, database per tenant. — [AWS SaaS Lens: Silo, Pool, and Bridge Models](https://docs.aws.amazon.com/wellarchitected/latest/saas-lens/silo-pool-and-bridge-models.html); [AWS SaaS Storage Strategies: partitioning models](https://docs.aws.amazon.com/whitepapers/latest/multi-tenant-saas-storage-strategies/saas-partitioning-models.html)
  - Pool: shared resources. — [AWS SaaS Lens: Pool isolation](https://docs.aws.amazon.com/wellarchitected/latest/saas-lens/pool-isolation.html)
  - Bridge: a mix of the two, such as a schema per tenant in a shared database. — [AWS SaaS Lens: Bridge model](https://docs.aws.amazon.com/wellarchitected/latest/saas-lens/bridge-model.html)
  - Silo gives "the strongest tenant isolation but incurs the most cost and complexity." Pool "offers the least tenant isolation but costs the least." — [AWS Guidance for Multi-Tenant Architectures](https://docs.aws.amazon.com/solutions/multi-tenant-architectures-on-aws/)
  - Hybrid tiering (silo for large customers, pool or bridge for the rest) is a recognized pattern. — [AWS Guidance for Multi-Tenant Architectures](https://docs.aws.amazon.com/solutions/multi-tenant-architectures-on-aws/)
  - AWS's separate SaaS Tenant Isolation Strategies whitepaper is now marked as historical. — [AWS whitepaper PDF](https://docs.aws.amazon.com/pdfs/whitepapers/latest/saas-tenant-isolation-strategies/saas-tenant-isolation-strategies.pdf)
- **OWASP: isolation and tenant context:**
  - Compares separate databases, separate schemas, shared tables with RLS, and hybrids. Advises documenting and testing the isolation boundary for each class of data. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
  - Establish tenant context from server-verified identity and current membership. "Treat client-supplied tenant identifiers as selectors only." Fail closed when context is missing. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
- **OWASP: Postgres RLS:**
  - Enable and force RLS on tenant tables. Don't serve requests through superuser or BYPASSRLS roles. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
  - Use transaction-local settings (`SET LOCAL` or `set_config(..., true)`) so tenant state doesn't leak through pooled connections. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
  - ORM filters are defense in depth, not the boundary. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
- **OWASP: other controls:**
  - IDOR: check tenant scope and object-level permission on every lookup. Return 404 for objects in other tenants. Opaque IDs are not authorization. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
  - Caching: include the tenant ID in every cache key that varies by tenant. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
  - File storage: use tenant-aware storage keys or buckets, and delete by exact tenant prefix. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
  - Shared queues are "not itself a tenant-isolation boundary." — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
- **OWASP: testing:**
  - Test an authorization matrix per RLS table.
  - Auto-discover tenant tables and fail the build when RLS is missing (compare against `pg_class` and `pg_policies`).
  - Verify the request role isn't a superuser or BYPASSRLS.
  - Test with the production pooling mode, using reused connections across two tenants.
  - Test a single-tenant restore from a two-tenant backup.
  - Source: [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
- **OWASP: audit logs.** Logs should record the verified tenant and the actor. Tenant admins must not get platform-wide audit access. Make logs append-only (database permissions or WORM storage) and tamper-evident. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
- **Supabase: RLS setup:**
  - Enable RLS on every table in an exposed schema. A table without RLS can be read and written by any role with a grant on it. — [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
  - Write one policy per operation (select/insert/update/delete), always with `to <role>`. — [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
  - Never add an `or auth.uid() is null` branch. — [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
  - Use `app_metadata`, not `user_metadata` (which users can edit themselves), for authorization claims. Claims in a JWT can be stale until the token refreshes. — [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- **Supabase: performance and recursion.** Index the columns policies filter on. Wrap `auth.uid()` in `(select ...)` so it runs once per statement, not once per row. Use `security definer` functions with `search_path=''`, kept outside exposed schemas, to break policy recursion between membership tables. — [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- **Supabase: bypass risks.** The service_role/secret key and the BYPASSRLS attribute bypass RLS, so keep them server-side only. Views bypass RLS by default; on Postgres 15+ set `security_invoker = true`. Test policies with pgTAP via `supabase test db`. — [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- Supabase now enables RLS by default on new tables and shows dashboard alerts for tables without RLS (from a blog source, lower confidence). — [Makerkit: Supabase vs Firebase](https://makerkit.dev/blog/md/saas/supabase-vs-firebase)

### Inferences
- **Recommended setup for a small GC SaaS:**
  - One Postgres database (pool model).
  - Every tenant-owned table has a non-null `company_id` (the tenant ID), indexed and leading in composite indexes.
  - RLS policies check membership through a `security definer` helper, for example `is_member(company_id)` / `has_project_role(project_id, role)`.
  - No service-role key in the browser, and no RLS-bypassing views.
  - A CI test that fails when any tenant table is missing RLS, plus a two-tenant test suite.
- **When to move off the pool model.** Schema-per-tenant adds migration overhead for each tenant and is rarely worth it at small scale. Move to bridge or silo only if a large owner or government customer requires it contractually.
- **File storage.** Files need the same isolation as rows. Use storage paths prefixed with `company_id/project_id/` and storage RLS policies.

### Gaps
- No primary-source engineering blog from Procore, Buildertrend or JobTread on their own tenancy architecture was found.
- No vendor-neutral benchmark comparing RLS performance overhead was retrieved.

## What is a sensible, simple permission model for a small GC product?

### Takeaway
Combine a few fixed role presets (like Buildertrend and JobTread) with per-item visibility flags (like Procore "Private" and Buildertrend daily-log sharing) and a "preview as client" view. Avoid Procore-style per-tool permission matrices, which are the leading source of user complaints.

### Cited Findings
- Buildertrend deliberately makes sub/vendor permissions non-customizable so subs "can only view information relevant to their role as external partners." — [Buildertrend: Subcontractor Overview](https://buildertrend.com/help-article/subcontractor-overview/)
- Buildertrend client permissions are a short list of per-job toggles (schedule, change order requests, warranty, price summary, budget columns) with company-wide defaults. — [Buildertrend: Client Contacts Overview](https://buildertrend.com/help-article/client-contacts-overview/)
- JobTread combines roles with direct sharing of single jobs or documents, and shares files by tag per role. — [JobTread blog: Roles and Permissions](https://www.jobtread.com/blog/roles-and-permissions); [JobTread: targeted messaging and file sharing](https://jobtread.com/blog/targeted-messaging-and-file-sharing)
- Procore's granular model is described as "the problem" for small teams without an experienced admin (lower confidence, consultancy blog). — [BASG](https://basgcorp.com/blog/procore-it-setup-guide-construction-teams/)
- Airtable's single ladder with a "higher wins" rule, plus interface-only access, is a model of simplicity. — [Airtable: Permissions overview](https://support.airtable.com/docs/airtable-permissions-overview)
- OWASP: check object-level permission on every lookup, not just tenant scope. — [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)

### Inferences
These are synthesized recommendations, not sourced facts.

**Roles (RBAC presets) and scoping**
- Company-level roles:
  - Owner/Admin: billing, users, all projects.
  - Office/PM: all projects, financials.
  - Field: assigned projects only, no financials.
- Project-level guest roles:
  - Client/Owner.
  - Architect/Consultant.
  - Sub/Vendor, scoped to their own company's records on that project.
- Store memberships in `project_members(project_id, user_id, role)`.

**Per-item visibility**
- Give each shareable record (photo, daily log, document, change order, selection, invoice) a `visibility` enum: `internal` (default), `client`, `subs`, `everyone_on_project`. Alternatively use boolean flags `show_to_client` and `show_to_subs`.
- Default to internal ("fail closed"). Cost and budget fields are never visible to clients unless a specific per-document flag is set.

**Field-level privacy**
- Don't expose internal cost columns through the same table or view a client can query.
- Use a separate client-safe view (`security_invoker`) or a separate table for internal costs, because RLS is row-level, not column-level.

**Other guardrails**
- Add a "preview as client / preview as sub" mode, as Buildertrend and JobTread do.
- ABAC-style rules, such as "a sub sees items where `assigned_company_id` = their company", can be written as RLS conditions on top of RBAC presets without exposing a rules engine in the UI.
- **RBAC vs ABAC:** for a small GC, RBAC with fewer than 7 presets plus 2–3 attribute rules (visibility flag, assigned company, project membership) covers the needs observed in Buildertrend and JobTread. A full ABAC/policy engine (such as OPA or Cedar) is unnecessary at this scale.

### Gaps
- No authoritative source (for example OWASP or NIST) was retrieved specifically comparing RBAC vs ABAC for SaaS. The recommendation above is an inference.
- No user-research data was found on how often GCs actually use custom roles versus presets.

## What stack choices are common, with pros and cons, plus auth, share links, SOC 2 and data export?

### Takeaway
Next.js (React) on Vercel or Netlify with Supabase (Postgres + RLS + Auth + Storage) is the most commonly recommended stack in 2026 blog comparisons for B2B multi-tenant apps. Firebase is favored mainly for mobile/offline-first apps. Share links should be time-limited signed URLs generated on the server. SOC 2 is driven by an auditor, with Security as the only required category; MFA enforcement, access reviews and tamper-resistant logs are the controls most often tested.

### Cited Findings
- **Supabase vs Firebase (blogs, lower confidence):**
  - Blog comparisons favor Supabase for relational, team-and-role data and RLS. They say Firebase's document model leads to duplicated data or multiple round-trip queries for teams and shared resources. — [Makerkit: Supabase vs Firebase](https://makerkit.dev/blog/md/saas/supabase-vs-firebase); [DEV: Supabase vs Firebase in 2026](https://dev.to/pockit_tools/supabase-vs-firebase-in-2026-the-honest-comparison-after-using-both-in-production-3e5)
  - Supabase has a first-party `@supabase/ssr` package for Next.js App Router cookie sessions. Firebase's client/admin SDK split causes friction with SSR. — [Makerkit](https://makerkit.dev/blog/md/saas/supabase-vs-firebase)
  - Firebase is still preferred for mobile-first apps needing offline sync or push notifications. — [tech-insider: Supabase vs Firebase 2026](https://tech-insider.org/supabase-vs-firebase-2026/)
  - Supabase Pro has been reported at $25/month (unverified). — [DEV comparison](https://dev.to/devtoolpicks/supabase-vs-firebase-for-indie-hackers-in-2026-which-backend-is-actually-worth-it-1n1a)
  - The main risk with Supabase is misconfigured RLS policies. — [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- Supabase markets database-layer tenant isolation via RLS for B2B SaaS (vendor framing). — [Supabase for B2B SaaS](https://supabase.com/solutions/b2b-saas)
- **Auth and MFA.** RLS can enforce MFA by requiring `aal2` in a restrictive policy using `auth.jwt()`. — [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- **SSO.** Blog sources say Supabase's native SAML SSO is on a higher tier (Team plan); verify. — [DEV: Supabase Auth vs Firebase Auth 2026](https://dev.to/muhammadalisma/supabase-auth-vs-firebase-auth-which-one-should-you-choose-in-2026-4cm5)
- **Share links:**
  - Supabase private-bucket files are only reachable through time-limited signed URLs created on the server, for example `createSignedUrl(path, expiresInSeconds)`. Signing requires RLS select permission on storage objects. — [Supabase: Serving assets / downloads](https://supabase.com/docs/guides/storage/serving/downloads); [Supabase JS: createSignedUrl](https://supabase.com/docs/reference/javascript/storage-createSignedUrl)
  - Precedents in construction and adjacent products: JobTread vendor portal links (unique per vendor, no password) and Airtable password- or domain-restricted share links. — [JobTread Vendor Portal](https://jobtread.com/resources/help/vendor-portal); [Airtable view share menu](https://support.airtable.com/docs/using-the-view-share-menu-in-airtable)
- **SOC 2 framework:**
  - Based on the AICPA 2017 Trust Services Criteria (revised points of focus, 2022). Security is mandatory; Availability, Confidentiality, Processing Integrity and Privacy are optional. — [Secureframe SOC 2 FAQ](https://support.secureframe.com/en/articles/15111447-faqs-soc-2-audits-trust-services-criteria-and-common-scenarios); [Vanta: SOC 2 trust service criteria](https://www.vanta.com/resources/soc-2s-trust-service-criteria)
  - The organization chooses its own controls and the auditor evaluates them. — [Secureframe SOC 2 FAQ](https://support.secureframe.com/en/articles/15111447-faqs-soc-2-audits-trust-services-criteria-and-common-scenarios)
- **SOC 2 common controls (vendor blogs, illustrative):**
  - CC6 logical access: enforced MFA and periodic (often quarterly) access reviews. — [soc2auditors.org: SOC 2 security controls](https://soc2auditors.org/insights/soc-2-security-controls/); [Sprinto: SOC 2 controls](https://sprinto.com/blog/soc-2-controls)
  - CC7: logging and monitoring, with tamper-resistant audit logs. — [Drata: SOC 2 controls](https://drata.com/learn/soc-2/controls)
  - Typical failure modes: reviews that don't check actual permissions, and MFA that is "available but not enforced". — [soc2auditors.org](https://soc2auditors.org/insights/soc-2-security-controls/)
- **Data ownership and pricing precedent.** Procore bundles unlimited users and unlimited storage into its contract, so collaborators aren't charged per seat. — [Procore pricing model](https://www.procore.com/jobsite/understanding-procores-pricing-model)

### Inferences
**Auth**
- Email magic links or OTP suit clients and subs, who log in rarely and won't remember passwords. They match JobTread's no-password vendor portal.
- Require MFA (TOTP) for internal Admin/PM roles, enforced via `aal2` in RLS.
- Offer SAML SSO only if a larger customer asks.

**Share links**
- Store share tokens in a `share_links(token_hash, record_id, company_id, expires_at, revoked_at, created_by)` table, and look them up through a server route that uses the service key.
- Never put raw record IDs in links.
- Default expiry of 7–30 days, with revoke and access logging.

**Audit log**
- Append-only `audit_events(company_id, actor_id, action, entity, entity_id, before, after, at)`, written by triggers or server code.
- Insert only: no UPDATE or DELETE grants for the app role.
- Visible to company admins for their own company only.

**Data export and ownership**
- Offer a per-company export (CSV/ZIP of records plus files) and a written data-ownership and deletion policy.
- Neither is mandated by a single standard; they are a common SaaS trust expectation and support SOC 2 Confidentiality/Privacy work.

**Hosting**
- Vercel and Netlify both host Next.js. Choose based on existing accounts.
- The security-critical piece is the database and RLS, not the host.

### Gaps
- No primary source compared Vercel and Netlify for Next.js in 2026. Pros and cons are not cited here.
- No authoritative source was found on magic-link security best practice (token lifetime, single use). OWASP's Authentication Cheat Sheet was not fetched.
- No source was retrieved stating whether Procore, Buildertrend or JobTread hold SOC 2 Type II reports.
- No standard was found mandating data export or portability for US B2B SaaS. GDPR's portability right (consumer-focused) was not researched.
- Supabase pricing and SAML plan tiers are from blogs and should be checked against supabase.com/pricing.
