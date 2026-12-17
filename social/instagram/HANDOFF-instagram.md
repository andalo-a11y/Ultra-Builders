# Handoff: UltraBuilders Instagram, personal account to team workspace

Written 2026-12-17 for Andalo. Read this with `INSTAGRAM-KIT.md`, which holds the rules and the look.

## What already works and does not need moving

- **Buffer** holds the Instagram connection and the scheduled posts. Buffer is its own account
  (admin@ultrabuildersllc.com, organization "My organization", free plan). Nothing in Buffer depends on which Claude account is used.
- **Instagram channel:** ultrabuildersllc, business account, Buffer channel id `6b244231b77058c04001891c`,
  Buffer organization id `6b24405fd8b4fce30b2303b4`, timezone America/Denver.
- **Scheduled, 9:00 am Mountain each:**
  - Fri Dec 18: "A new ADU, January to November", post `6b244252eea9b0b50bef2a99`
  - Mon Dec 21: "What a new home pays before construction starts", post `6b244262eea9b0b50bef2d47`
  - Wed Dec 23: "114 Lawson Overlook", post `6b244262bf4d51cafd6fc755`
- Three leftover entries under Buffer Ideas duplicate those posts. Safe to delete.

## What has to be set up again in the team workspace

1. **The kit files.** Copy this bundle into the website repo as `social/instagram/`:
   `kit/igkit.py`, `kit/INSTAGRAM-KIT.md`, `kit/logo.png`, `kit/fonts/*.ttf`, `posts/*.json`.
   The `out/` folder is the first week's finished slides, kept for reference only.
   `adu/` and `p114/` hold just the 16 source photographs those three posts use, so the kit can be test-run
   from the unzipped bundle. They are copies of site images and do not need to go into the repo.
2. **The Buffer connector.** On a Team plan an Owner adds Buffer under Organization settings > Connectors,
   then Andalo connects it under Customize > Connectors, signing in to Buffer as admin@ultrabuildersllc.com.
3. **The weekly task.** None exists anywhere yet. Build it in the team workspace so it lives beside the website.
4. **Memory.** The team account starts without it. `INSTAGRAM-KIT.md` and this file carry what matters.

## What the kit needs to run

- Python 3 with Playwright and Chromium (`python3 igkit.py POST.json OUT_DIR`, prints `KIT-OK` or `KIT-FAIL`).
- Photographs: the site's own images (public on ultrabuildersllc.com) or, since the owner's 2026-12-17 decision, Dropbox
  `/Jobsite Progress Photos Hub/<project>/` for a project with a page on the site (rule 1 of `INSTAGRAM-KIT.md`).

## Weekly routine

> **Superseded (owner, 2026-12-17).** This handoff first said the weekly task saves Buffer *drafts* and waits for a
> yes. The owner then decided there is **no weekly approval**: the task schedules posts in Buffer directly and skips
> any post that can't meet every rule. The current instructions are `WEEKLY.md` (the routine) and `INSTAGRAM-KIT.md`
> (rules and look); where this file disagrees with them, they win.

| Day | Post | Source |
|---|---|---|
| Mon | Field Note carousel | the newest Field Note; figures and sources copied from it |
| Wed | Finished work | one finished project page, 6 to 8 photographs, a different project each week |
| Fri | On site | the newest week of an "On site now" project |

Buffer's free plan holds 10 scheduled posts per channel, so do not build more than three weeks ahead.

## Open items carried over

- ADU slide labels in the Dec 18 post are a reading of the photos, not confirmed by Andalo.
- The $69,690 housing fee in the Dec 21 post: the county was revising it in December.
- Three ADU photos on the live site dated Nov 17 and 18 show workers (files ending c857c4a5, de688905, a7fcacd8). They should come off the site.
- The newest on-site photos on the site are from Nov 20. The Friday post runs dry if the weekly photo update is not running.
- The Instagram bio needs the website link.
- Plan: three posts a week for a month, then five (add a weekly Reel from the walkthrough videos and a second on-site post).

## Prompt to paste into the team workspace

Kept as the record of the 2026-12-17 move (already done). Its step 5 ("drafts only until Andalo says yes") was
replaced the same day by the owner's no-weekly-approval decision; follow `CLAUDE.md`, `INSTAGRAM-KIT.md` and `WEEKLY.md`.

```
I'm moving UltraBuilders' Instagram setup into this workspace. The attached bundle
(UltraBuilders-Instagram-kit.zip) has the kit and a handoff.

1. Read kit/HANDOFF-instagram.md and kit/INSTAGRAM-KIT.md first. Follow the rules in the kit file exactly.
2. Copy kit/ and posts/ into this repo as social/instagram/ (igkit.py, INSTAGRAM-KIT.md,
   HANDOFF-instagram.md, logo.png, fonts/, posts/). Leave out/, adu/ and p114/ out of the repo.
3. Prove the kit runs here, from the unzipped bundle (its sample photos are in adu/ and p114/):
   python3 kit/igkit.py posts/p114.json /tmp/ig-test
   It must print "KIT-OK 9 slides". If Playwright or Chromium is missing, say so and stop.
   New posts should point at this repo's own site image files, not at copies.
4. Check Buffer: list channels and confirm the Instagram channel ultrabuildersllc
   (id 6b244231b77058c04001891c) is visible. If Buffer is not connected, tell me and stop. Do not change
   the three posts already scheduled for Dec 18, 21 and 23.
5. Add a short "Instagram" section to CLAUDE.md pointing at social/instagram/INSTAGRAM-KIT.md and stating:
   real photographs only, no people or plates, approved facts only, drafts only until Andalo says yes.
6. Commit as "Add Instagram kit (moved from Andalo's personal account, 2026-12-17)" and push or open a PR.
7. Do not create a scheduled task yet and do not deploy anything. Tell me in five lines or fewer what
   worked, what did not, and what you need from me to set up the weekly task.
```
