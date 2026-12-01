# Estimating & Bid Prompts (replaces Webinar Session 1)

Workflow: **1 → 2 → 3** before pricing, then **4 → 5 → 6** after pricing, then **7** right before submitting.
Attach the bid documents (RFP/ITB, specs, drawings list, addenda, contract form) to the chat or point Claude at the Dropbox folder.

---

## 1. Bid package summary (first 10 minutes on any new bid)

```
You are a senior estimator for a [general contractor / trade] in [city, state].
Read the attached bid documents for [project name] and give me:

1. One-paragraph project summary (type, size, location, owner, delivery method).
2. Key dates table: pre-bid meeting, site visit, RFI deadline, bid due (date/time/how to submit), anticipated start, substantial completion, final completion.
3. Bid submission requirements checklist: forms, bonds (bid/performance/payment %), insurance limits, licenses, certifications (MBE/WBE/DBE goals), prevailing wage / Davis-Bacon, references, schedule of values format.
4. Contract risks: liquidated damages, retainage %, payment terms, pay-when-paid/pay-if-paid, no-damage-for-delay, indemnity, warranty length, notice requirements, waiver of consequential damages.
5. Our scope as defined: list every spec section / drawing sheet that applies to us.

Cite document and page/section for every item. If something is not stated, say "Not found" rather than guessing.
```

## 2. Scope gap & conflict check

```
Compare the drawings list, specifications, and RFP scope narrative for [project].
Make a table with columns: # | Issue | Type (Gap / Conflict / Ambiguity / Missing info) | Where found (doc + page) | Cost risk (H/M/L) | Suggested RFI question.

Look specifically for:
- Items shown on drawings but not specified (or specified but not shown)
- Conflicting dimensions, materials, or quantities between documents
- "By others," "N.I.C.," or "coordinate with" language with no clear responsible party
- Allowances, alternates, and unit prices we must price
- Addenda that change earlier documents
- Demolition, temporary facilities, permits, testing, cleanup, and who pays for utilities
```

## 3. RFI drafter

```
Turn issues # [list] from the gap table into formal RFIs. For each, use:
RFI # | Date | Project | To | Subject | Reference (sheet/spec) | Question (one clear question, answerable yes/no or with a single selection where possible) | Suggested resolution | Cost/schedule impact if unresolved.
Keep each question under 60 words and neutral in tone.
```

## 4. Exclusions, clarifications & assumptions

```
Based on the scope gaps and our pricing approach below, write the Exclusions, Clarifications, and Assumptions section of our proposal.

Our pricing approach / notes: [paste — e.g. "excludes rock excavation, includes 1 mobilization, permit by owner, normal working hours M–F"]

Rules:
- Numbered lists, one item per line, plain language.
- Exclusions = what is NOT in our price.
- Clarifications = how we interpreted ambiguous items.
- Assumptions = conditions our price depends on (access, hours, sequencing, owner-furnished items, site conditions).
- Include standard protective items: price validity period ([30] days), escalation clause for [materials], hazardous materials, unforeseen conditions, permit/testing fees if excluded.
```

## 5. Estimate narrative / cost justification

```
Here is our estimate summary by division/cost code: [paste table or attach spreadsheet].
Write a 1-page estimate narrative for the [owner / internal review / bank] that explains:
- Basis of estimate (documents and addenda used, dated)
- Major cost drivers and why
- Allowances and contingency and what they cover
- Schedule assumptions (duration, crew sizes, phasing)
- Key risks and how they are priced
Do NOT change or invent any numbers. If a number looks inconsistent (e.g. totals don't add up), flag it at the top.
```

## 6. Bid cover letter & proposal summary

```
Write a bid cover letter and a 1-page client-ready proposal summary for [project] to [owner/GC name].
Our base bid: $[amount]. Alternates: [list]. Schedule: [duration]. Price valid: [days].
Include: thank-you and acknowledgement of addenda [#s], scope summary in 4–6 bullets, exclusions reference, why Ultra Builders (use: [2–3 points: years in business, similar projects, safety record, local crews]), contact info.
Tone: confident, plain, no hype. Under 1 page each.
```

## 7. Pre-submission cross-check (do this every time)

```
Before we submit, cross-check the attached final bid package against the bid documents:
1. Every addendum acknowledged? (list addenda found in the docs vs. acknowledged on our form)
2. Every required form, bond, and attachment included? (checklist from step 1)
3. Numbers consistent everywhere: written vs. numeric amounts, bid form vs. proposal vs. schedule of values, alternates add/deduct signs.
4. Project name, owner name, bid number, and dates correct on every page.
5. Exclusions don't contradict anything the bid form says is mandatory.
Output: PASS / FIX list. Be strict.
```

---

## Reusable estimating template (build once, reuse)

Prompt to build your own standard template from past jobs:

```
Here are [3–5] of our past estimates/proposals [attach]. Build a reusable estimate template for our typical [project type]:
- Standard cost code list in the order we use
- Standard line items we always include (mobilization, general conditions, supervision, cleanup, dumpsters, permits, insurance, bond, OH&P)
- Our standard exclusions and clarifications language
- A checklist of items we've historically forgotten or underpriced (look for change orders or notes in these files)
Output as a table I can paste into Excel.
```

Tip: once you have it, save it in this folder as `estimate-template.csv` and tell Claude "use our estimate template" on every new bid.
