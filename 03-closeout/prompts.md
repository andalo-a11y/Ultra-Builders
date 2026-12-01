# Closeout & Handover Prompts (replaces Webinar Session 3)

Templates:
- [`punch-list.csv`](punch-list.csv): one row per punch item
- [`closeout-tracker.csv`](closeout-tracker.csv): every closeout deliverable the contract requires
- [`handover-checklist.md`](handover-checklist.md): substantial completion → final payment

**Start closeout at ~75% complete, not at the end.** Run prompt 1 then, so subs know what they owe before they demobilize.

---

## 1. Build the closeout requirements list from the contract & specs

```
Read the attached contract and spec Division 01 (esp. 01 77 00 Closeout Procedures, 01 78 00 Closeout Submittals, 01 78 23 O&M Data, 01 78 39 Project Record Documents) plus each technical spec section's "Closeout Submittals" paragraph for [project].
Build a closeout tracker with columns exactly matching our closeout-tracker.csv:
Item # | Spec Section | Deliverable | Responsible Sub | Copies/Format Required | Due Date | Requested Date | Received Date | Reviewed (Y/N) | Status | Notes
Include: O&M manuals, warranties (with length and start-date trigger), as-builts/record drawings, attic stock/extra materials, training sessions, keys, test & balance reports, commissioning, certificates of occupancy, final inspections, lien waivers, consent of surety, affidavits.
Cite spec section for each row.
```

## 2. Walkthrough notes → punch list

```
Here are my walkthrough notes / voice memo transcript / photo captions from [date] at [project]: [paste]
Turn them into punch list rows matching our punch-list.csv columns:
Item # | Date Added | Building/Floor | Room/Area | Trade | Responsible Sub | Description | Priority (1 = life safety/blocks occupancy, 2 = functional, 3 = cosmetic) | Photo Ref | Due Date | Status | Date Completed | Verified By | Notes
Rules: one defect per row; description must say exactly what's wrong and what "fixed" looks like (e.g. "Door 204 closer not latching — adjust so door self-closes and latches"); assign trade based on the work, and flag if unclear.
```

## 3. Punch notices to subs

```
From this punch list [paste], group open items by Responsible Sub.
For each sub, draft a short punch notice email: project, list of their items (item #, location, description, priority), required completion date [date], request to reply with crew date, and note that unfinished items may be completed by others and back-charged per subcontract [clause # if known].
Professional and direct. Then a follow-up version for items still open after the due date.
```

## 4. Closeout document chaser

```
Here is our closeout tracker [paste CSV]. For every item not "Received":
- Draft one consolidated request email per responsible sub listing what's missing, spec section, required format, and due date.
- Flag items that block final payment or certificate of occupancy.
- Flag warranties where the start date isn't clear (should start at substantial completion unless contract says otherwise).
```

## 5. Transmittal / cover letter for closeout package

```
Draft a transmittal for the closeout package to [owner/architect] for [project]:
list each document (from the tracker rows marked Received + Reviewed), number of copies/format, spec reference, and remarks. Add a short cover letter confirming the package is complete except for: [list outstanding].
```

## 6. Owner walkthrough agenda

```
Create an agenda for the owner/facilities walkthrough at [project] on [date], [duration].
Include: attendees by role, route through the building by area, systems demos (HVAC controls, fire alarm, security/access, lighting controls, plumbing shutoffs, roof access, generators — include only those in this project: [list]), O&M/warranty handover, keys/access cards, attic stock location, open items review, sign-off.
```

## 7. Plain-language handover summary for the owner

```
Using the O&M manuals, warranties list, and closeout tracker [attach], write a 2–3 page "Welcome to your building" handover summary for [owner]'s facilities team.
Plain English, no jargon. Sections: Who to call (by system, with warranty expiration dates), Routine maintenance calendar (monthly/quarterly/annual), Where things are (shutoffs, panels, attic stock), First-year warranty walkthrough date [date], and Our contact info.
```

## 8. Weekly closeout status report

```
From the punch list and closeout tracker [paste both], give me a status report:
- Punch: total / open / closed, open by sub, overdue items, priority-1 items still open
- Closeout docs: % received, missing items by sub, anything blocking final payment
- Retainage release: what's still needed
- Top 3 actions this week, with owner of each
Keep under half a page.
```

## 9. Lessons learned (feed back into estimating)

```
Review this job's change order log, punch list, and final job cost report from QuickBooks [attach/pull] for [project].
Tell me:
1. Where we lost money vs. estimate (by cost code) and why
2. Scope items we missed or underpriced that should be added to our estimating template/checklist
3. Subs with the most punch items or late closeout documents
4. 5 concrete changes for our next bid on a similar job
```
