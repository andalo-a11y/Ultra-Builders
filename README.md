# Ultra Builders — Bid → Change Orders → Closeout Toolkit

An in-house replacement for the USATrainings webinar
"From Bid to Handover: Smarter Construction Estimating, Change Orders & Closeout (3-Part Series)"
(Dec 2, 2026 · $399 live / $599 live+recording / $899–$1,599 corporate).

## Should we go to the training?

**Recommendation: skip it and use this toolkit instead.**

| Factor | What we found |
|---|---|
| Price | $399 for one person live, $599 with the recording, and $899 for up to 3 people. That works out to about $114/hour. |
| Content | Session 1 is literally "Claude for Construction Estimation." Sessions 2–3 use AI for change-order and closeout paperwork. We already have Claude, with Gmail, Dropbox, QuickBooks and Notion connected. |
| Speaker | "Soundarya J." No bio, no credentials, and no construction track record we could find online. |
| Credits | No CEU/PDH credits are stated. |
| Provider | It's a generic webinar reseller: the page is filed under "Real Estate," it offers DVD and flash-drive versions of an AI class, and we found no reviews or BBB profile. The refund-policy link returns a 404. |
| Depth | It's 3 hours across 3 topics, so it can't go deep. The agenda reads like a list of prompts and templates. |
| Timing | Tomorrow. There's no time to get a group discount or plan around it. |

**When it *would* be worth it:** you want someone who doesn't use Claude yet (a PM or a super) to see it done live, and $399 is cheaper than an afternoon of your time teaching them. Even then, buy the **recording** ($399) rather than live, so they can pause and copy along.

Everything on their agenda is covered below as ready-to-use prompts and templates.

## What's in here

| Folder | Covers webinar session | Contents |
|---|---|---|
| [`01-estimating/`](01-estimating/) | Session 1: Estimating & bids | Scope/RFP review, gap check, estimate narrative, exclusions, cover letter, pre-submit cross-check |
| [`02-change-orders/`](02-change-orders/) | Session 2: Change orders & claims | CO log template, notice of change and notice of claim letters, chronology builder, cost/time impact, claim-gap audit |
| [`03-closeout/`](03-closeout/) | Session 3: Closeout & handover | Punch list template, closeout document tracker, sub follow-ups, owner walkthrough, handover summary |
| [`CLAUDE.md`](CLAUDE.md) | — | Standing instructions so Claude acts as our estimating/PM assistant in this repo |

## How to use it

1. Open Claude (chat, Cowork, or Claude Code in this repo).
2. Attach or point it at the project documents: plans, specs, RFP, contract, daily logs, emails. Dropbox and Gmail are connected, so you can say "pull the RFIs from the Smith job folder in Dropbox."
3. Copy the prompt you need from the folder, fill in the `[brackets]`, and run it.
4. Paste results into the CSV templates (they open in Excel or Google Sheets).
5. **Always review before sending.** Claude drafts and organizes; we check quantities, prices, contract clauses, and dates.

## The ground rules (what the webinar calls "AI limits")

- Claude does not know our labor rates, sub pricing, or local costs unless we give them. Never let it invent unit prices.
- It can misread drawings. Use it for reading specs, scope, and contracts, and use takeoff software or your own eyes for quantities.
- For notices and claims, the **contract's notice clause controls**: deadline, recipient, and delivery method. Have Claude find the clause, then confirm it yourself.
- Anything going to an attorney, a lien filing, or a formal claim gets a human (and possibly legal) review.
