# Anthropic's business terms: retention, training and what it means for SpecAbove

> **DRAFT — not legal advice — have a Colorado attorney review before publishing.** Internal document.
> Owner OK to write this up: `docs/QUESTIONS-FOR-OWNER.md` item 23. Answers DATA-MAP "Needs input" 3.
> All pages read on **2026-12-07**. Anthropic changes these pages; re-check before go-live and every 6 months.

## Which terms apply to us

SpecAbove calls the **Claude API** directly (`api.anthropic.com`) from a Supabase Edge Function
(`supabase/functions/assistant/`, model `claude-opus-5-5` by default). API use by a business is governed by
Anthropic's **Commercial Terms of Service**, not the consumer terms. The Commercial Terms include the **Data
Processing Addendum** and the **Usage Policy** by reference.

| Document | Date shown on page | Link |
|---|---|---|
| Commercial Terms of Service | Effective **2025-06-17** | <https://www.anthropic.com/legal/commercial-terms> |
| Data Processing Addendum | Effective **2025-02-24** | <https://www.anthropic.com/legal/data-processing-addendum> |
| Usage Policy | Effective **2026-11-12** | <https://www.anthropic.com/legal/aup> |
| "How long do you store my organization's data?" (commercial retention) | Updated **2026-07-01** | <https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data> |
| "Is my data used for model training?" | Updated **2026-08-18** | <https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training> |
| API and data retention (ZDR, feature eligibility) | No date shown; read 2026-12-07 | <https://platform.claude.com/docs/en/manage-claude/api-and-data-retention> |

## What the terms say

### Training
- **Commercial Terms §B (Customer Content):** "Anthropic may not train models on Customer Content from Services."
  Customer Content includes inputs and outputs.
- **Training article:** "By default, we will not use your inputs or outputs from our commercial products" (the API
  is listed) to train models. **Exception:** if a customer reports feedback or bugs, or otherwise allows use of its
  data, Anthropic "may use your chats and coding sessions to train our models"; feedback is stored up to 5 years.
- **API retention page:** "Retained data is never used for model training without your express permission."
- **Meaning for us:** our privacy promise "we never use your data to train AI" holds, **as long as we never send
  feedback to Anthropic or opt in to any data-sharing program.** Rule for the team: no thumbs-up/down or bug reports
  to Anthropic containing customer data.

### Retention
- **Standard API:** "we automatically delete inputs and outputs on our backend within **30 days** of receipt or
  generation", with exceptions: (a) features with longer retention under our control (e.g. Files API), (b) a
  zero-data-retention agreement, (c) "to enforce our Usage Policy", (d) "in compliance with the law".
- **Flagged content:** if Anthropic's automated trust-and-safety systems flag a request as violating the Usage
  Policy, inputs and outputs may be kept **up to 2 years**; classification scores up to **7 years**. This applies
  **even with ZDR** ("Retention regardless of arrangement").
- **Feedback:** 5 years.
- **Meaning for us:** customer text we send (with C3 numbers masked) can sit at Anthropic for up to 30 days, longer if
  flagged or legally required. The privacy policy says this.

### Zero data retention (ZDR)
- Under Legacy ZDR, "Anthropic does not store customer prompts or responses at rest after the API response is
  returned." It is arranged **through Anthropic's sales team**, per organization.
- **Not every feature is covered.** Batch, Files API, code execution and the MCP connector are **not** ZDR-eligible.
  The **web search and web fetch tools from version `20260209` on are not ZDR-eligible by default** "because they use
  dynamic filtering"; setting `"allowed_callers": ["direct"]` on the tool turns that off.
- Some models ("Covered Models": Claude Fable and Mythos 5.x) require 30-day retention and are not available under
  Legacy ZDR. **Our default model, `claude-opus-5-5`, is not on that list.**
- **Meaning for us:** our assistant uses `web_search_20260318` and `web_fetch_20260318`
  (`supabase/functions/assistant/agent.ts` lines 46–47). If we get ZDR, we must also set `allowed_callers: ["direct"]`
  on both tools, or web lookups fall outside ZDR. We do not use Batch, Files or code execution (checked 2026-12-07).

### Anthropic's role and the DPA
- **DPA §B.1:** "Customer is the controller and Anthropic is Customer's processor" ("processor" includes "service
  provider" where the law requires). For SpecAbove's customers, Anthropic is therefore **our subprocessor**.
- **§B.3:** Anthropic will not "sell" or "share" Customer Personal Data and limits use to the business relationship.
- **§C:** general authorization of Anthropic's subprocessors; reasonable notice of new ones; **15 days** to object.
- **§G.1:** breach notice to us "without undue delay, but in any event within **48 hours**".
- **§H.1:** return and deletion within **30 days** after termination, with exceptions (legal retention, disputes,
  combating harmful use).
- **§F:** annual external audits; SOC 2 report on written request.

### Other clauses that affect us
- **§B — Outputs:** we own outputs; Anthropic assigns any rights it has.
- **§D.3 — Notice to users:** we must evaluate outputs and tell our users that factual assertions "should not be
  relied upon without independently checking their accuracy". → Terms §4 and an in-app notice (README C10).
- **§D.4 — Use restrictions:** no building a competing AI product, no reselling the API itself without approval.
  SpecAbove is an application built on the API, not resale of raw access [attorney to confirm].
- **§K — Indemnity:** Anthropic defends us against third-party IP claims about **paid** use and outputs, excluding
  claims from our inputs.
- **§L.3 — Liability cap:** generally the fees paid in the previous 12 months.
- **§M.3 — Changes:** Anthropic may update the terms, effective 30 days after posting or notice.
- **Usage Policy:** "High-risk AI Recommendations" in areas including **legal, finance and employment** need review
  by a qualified person before they reach the individual, and the individual must be "clearly told that AI was used
  to produce it". Chatbots that talk to external users must "disclose to users that they are interacting with AI".
  → Our "drafts, a person decides" design and the AUP's ban on employment decisions fit this; add the AI disclosure in
  the chat UI and on any AI-drafted text sent to clients or subs.

## What this means for SpecAbove (summary)

1. Anthropic does not train on our customers' data under the Commercial Terms. Our policy can say so.
2. Data we send is normally deleted within 30 days; up to 2 years if flagged; ZDR available by request.
3. We must list Anthropic as a subprocessor and flow its terms (Usage Policy) into our AUP. Done in the drafts.
4. Our breach promise to customers (72 h draft) is longer than Anthropic's to us (48 h) — consistent.
5. Masking of bank/SSN/tax ID numbers before sending (`mask.ts`) and RLS-scoped reads keep what we send minimal.

## Open questions for the lawyer

1. Is the 30-day default retention acceptable for our customers' data, or should we request ZDR before selling?
   (If yes: set `allowed_callers: ["direct"]` on web tools and confirm with Anthropic which features we use are
   covered.)
2. Does building SpecAbove on the API fall inside §D.4's resale restriction? (We believe not; confirm.)
3. Do we need a signed copy of the DPA, or does click-through acceptance of the Commercial Terms suffice for our
   customers' procurement?
4. Is the "up to 2 years if flagged" exception acceptable to disclose as-is, and does it conflict with any
   connected-tool terms (Google Limited Use transfers; Xero's AI restrictions)?
5. Should our Terms pass through Anthropic's IP indemnity (§K) to customers, or exclude AI output from our own
   indemnity (current draft excludes changed/combined output)?
6. Where does Anthropic process data (region)? The privacy policy says US hosting for our own database only;
   confirm whether a data-residency setting is needed.

DRAFT — review before sending
