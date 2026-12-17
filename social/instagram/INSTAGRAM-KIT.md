# UltraBuilders Instagram kit

Set up 2026-12-17. Account: **ultrabuildersllc** (Instagram business account), posted through **Buffer**
(account admin@ultrabuildersllc.com, organization "My organization", free plan: 3 channels, 10 scheduled posts per channel).
Buffer channel id `6b244231b77058c04001891c`, organization id `6b24405fd8b4fce30b2303b4`.

## Rules

1. **Real photographs only.** Every photo comes from ultrabuildersllc.com or, since 2026-12-17 (owner decision), from Dropbox `/Jobsite Progress Photos Hub/<project>/` for a project that has a page on ultrabuildersllc.com (never `0-INACTIVE PROJECTS`, never a project without a site page). Nothing generated, no invented rooms, houses or people (the December 2026 Christmas-photo attempt is why).
2. **No people, no licence plates.** A photo that shows a person, a licence plate, or a readable plan, document or screen is skipped for Instagram.
3. **Approved facts only.** Captions use what the site already says. Never "40+ years", never "award-winning". UltraBuilders is one word. No client dollar amounts. No em dashes.
4. **Photo first.** At most the text slides a post needs; no quote-card feeds.
5. **Scheduled without weekly approval** (owner decision, 2026-12-17). The weekly task follows `WEEKLY.md` and schedules posts in Buffer directly; a post that can't meet every rule here is skipped, never bent to fit.

## Look

- Slide size 1080 x 1350 (4:5). Fonts and colours are the website's: Newsreader (headlines), Inter (labels, body);
  paper #fafaf5, bone #f2efe6, stone #ded7cd, charcoal #3f2d26, rust #b03d14 / #8f3010 for small text, taupe #736a65. No `!important`.
- Four slide types, all made by `igkit.py`:
  - **cover**: photograph on top, bone band with a rust kicker and the title, small logo, "Swipe".
  - **photo**: photograph as an inset plate with rounded corners, kicker (date or project) and a one-line caption under it, page number.
  - **text**: bone ground, kicker, serif headline, short body and/or hairline rows of label and figure, source line.
  - **close**: logo, one line, where to read more.
- A carousel is cover, then 4 to 8 slides, then close (Buffer and Instagram's API take up to 10 images).

## Three weekly posts

| Day | Post | Comes from |
|---|---|---|
| Mon | Field Note as a carousel (the one people forward) | the latest Field Note on the site; figures and sources copied from it, never restated from memory |
| Wed | Finished work | one project page from Finished projects, 6 to 8 photographs |
| Fri | On site | the newest week of an "On site now" project, or a start-to-now sequence |

Caption shape: what it is and where, one or two plain sentences, "link in bio", five hashtags
(#telluride #mountainvillage #telluridecolorado #customhomebuilder + one specific).

## Making a post

```
python3 igkit.py POST.json OUT_DIR      # prints KIT-OK, or KIT-FAIL if text overflows a slide
```
Then in Buffer: `upload_asset` (file name + exact size) and PUT each file to the returned URL, `create_post` on the
Instagram channel with `mode: "customScheduled"` and `dueAt` 9:00 am Mountain (see `WEEKLY.md`), `metadata.instagram = {type: "post", shouldShareToFeed: true}`, alt text on every image.

## First week (scheduled in Buffer on 2026-12-17 with Andalo's OK, 9:00 am Mountain each)

- Fri Dec 18, on site: "A new ADU, January to November" (110 Lawson Overlook ADU), 8 slides. Post `6b244252eea9b0b50bef2a99`.
- Mon Dec 21, Field Notes: "What a new home pays before construction starts" (from the Nov 27 note), 6 slides. Post `6b244262eea9b0b50bef2d47`.
- Wed Dec 23, finished work: "114 Lawson Overlook", 9 slides. Post `6b244262bf4d51cafd6fc755`.

Pace: three a week for the first month, then five (add a weekly Reel cut from the walkthrough videos and a second on-site post).
The weekly task runs from the team workspace and follows `WEEKLY.md`.

## Open items

- Three ADU photographs on the live site dated Nov 17 and 18 show workers (files ending c857c4a5, de688905, a7fcacd8). Not used here; they should come off the site.
- The newest on-site photographs on the site are from Nov 20. The Friday posts need the site's photo update to be running.
- The Instagram bio needs the website link, since captions say "link in bio".
