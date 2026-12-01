# Change Orders & Claims Prompts (replaces Webinar Session 2)

Template: [`change-order-log.csv`](change-order-log.csv). One row per potential change, opened the day you first notice it, **not** the day it's priced.

The #1 reason contractors lose change-order money is **late or missing written notice**. Run prompt 1 at the start of every job.

---

## 1. Contract notice & change-order rules (run once per job, at contract signing)

```
Read the attached contract [and general conditions, e.g. AIA A201 / ConsensusDocs / owner form] for [project].
Extract into a table: Topic | Requirement | Deadline | Who to notify / how (email, certified mail, portal) | Clause/page.

Cover: changes/change directives, notice of change, notice of claim, differing site conditions, delays & time extensions, weather, owner-caused delay, suspension, dispute resolution steps, markup limits on changes (OH&P %), documentation required for T&M work, waiver language (lien waivers, final payment waiver of claims).

Then give me a 5-line "cheat sheet" I can tape in the truck: the deadlines that kill our claim if we miss them.
```

## 2. Early warning: is this a change?

```
Here's what happened on site / what we were asked to do: [describe, or paste email/daily log/RFI response].
Compare it to our contract scope [attach scope/exhibit/proposal with exclusions].
Tell me:
1. Is this likely a change to our scope, time, or cost? Why? (cite our scope docs)
2. Which contract clause applies and what is the notice deadline from today ([date])?
3. What documentation we should start collecting today (photos, T&M tickets, daily log entries, emails).
4. A one-line entry for our change order log.
```

## 3. Notice of change (send fast — price can follow)

```
Draft a Notice of Potential Change to [owner/GC/architect] for [project], per contract clause [#] (or find it).
Facts: [date discovered, what happened, who directed it, where on site, related RFI/ASI/email #].
State that the work may impact cost and/or schedule, that we reserve our rights to an adjustment, and that pricing/schedule impact will follow within [X] days or per contract.
Do NOT include speculative dollar amounts. Professional, non-adversarial, under 1 page.
Include a "Sent via:" line matching the contract's required delivery method.
```

## 4. Change order request (pricing package)

```
Prepare a Change Order Request for CO #[ ] on [project].
Description of change: [ ]
Our cost breakdown: [paste labor hours × rates, material quotes, equipment, sub quotes]
Contract markup allowed: [OH% / profit% / bond / insurance — or tell me from the contract]
Schedule impact: [days, and which activities]

Output:
1. Cover letter (half page)
2. Scope narrative (what changed, why it's outside base contract — cite documents)
3. Cost summary table with markup applied exactly per contract
4. Time impact statement
5. List of attachments to include
Flag any number I gave you that doesn't add up. Don't invent any costs.
```

## 5. Build the chronology (for any disputed change or claim)

```
I'm attaching [daily logs, RFIs, meeting minutes, emails, photos list, schedule updates] for [issue] on [project].
Build a chronological fact table: Date | Source document (name + page) | What happened (fact only) | Who | Impact (cost/time/none).

Then three separate sections:
- FACTS: supported by a document
- ASSUMPTIONS: things we believe but can't prove yet
- OPINIONS / characterizations: remove these from anything we send out
Finally list documentation GAPS: dates with no daily log, verbal directions with no written confirmation, missing T&M sign-offs, etc.
```

## 6. Cost & time impact statement

```
Using the chronology above and our cost data [attach], draft the cost and time impact statement for [issue].
Structure: Background → Entitlement (contract basis, cite clauses) → Cost impact by category (direct labor, material, equipment, subs, extended general conditions, markup) → Time impact (critical path activities affected, days requested, concurrency) → Requested relief.
Use only the numbers provided. Mark every number with its source.
```

## 7. Claim-readiness audit (before anything formal goes out)

```
Review this claim/CO package [attach] as if you were the owner's claims consultant trying to reject it.
List every weakness: missing notice, late notice, unsupported numbers, inconsistent dates, opinions stated as facts, markup above contract limits, missing sign-offs, waiver language we may have triggered (e.g. signed lien waivers or CO's with "full and final" language).
Then list what we should fix or add before submitting.
```

## 8. Non-adversarial dispute correspondence

```
Rewrite this email/letter [paste] so it is firm but professional:
- State facts with dates and references
- Remove emotional or accusatory language
- Restate our position and the contract basis in one paragraph
- Propose a specific next step (meeting date, information needed, deadline for response)
- Reserve our rights in one sentence
```

## 9. Weekly CO log update (keep the log alive)

```
Here is our change order log [paste CSV] and this week's emails/daily logs [attach or "search Gmail for [project] this week"].
Update the log: add any new potential changes, update statuses, and flag:
- Any item where notice is due within 7 days
- Items "Submitted" for more than [14] days with no response
- Items with work performed but no signed CO
Give me a 5-line summary for the weekly owner meeting.
```
