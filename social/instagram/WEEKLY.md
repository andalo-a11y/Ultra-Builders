# Weekly Instagram run

The weekly scheduled task follows this file. It builds next week's three posts and **schedules** them in Buffer
(owner decision, 2026-12-17: no weekly approval). Rules and look are in `INSTAGRAM-KIT.md`; they all still apply.
When a post can't meet every rule, skip that post. Don't bend a rule to fill the slot.

## Fixed values

- Buffer organization `6b24405fd8b4fce30b2303b4` ("My organization"), Instagram channel `ultrabuildersllc` `6b244231b77058c04001891c`, timezone America/Denver.
- Post times: 9:00 am Mountain on next week's Monday, Wednesday and Friday.
- Website: https://ultrabuildersllc.com/ (`sitemap.xml`, `field-notes.xml`, `projects/*.html`, photos under `img/`).
- Work folder: a new temporary folder (for example `/tmp/ig-week`). Nothing from it is committed.

## Steps

1. **Kit check.** `cd social/instagram`. If `python3 -c "import playwright"` fails, run
   `pip install --break-system-packages -q playwright==1.63.0`.
2. **What's already there.** `list_posts` for the channel with status scheduled, sent and draft (newest 50).
   - A day of next week that already has a scheduled post is skipped (that makes reruns safe).
   - Count the channel's scheduled posts. The free plan holds 10. Never go over, and never build more than three weeks ahead.
   - Note which Field Notes and projects the last 8 weeks of posts used, so they aren't repeated.
3. **Pick the sources** (website only; Dropbox photos are not cleared for the public, so they are never used):
   - **Mon, Field Note:** the newest item in `field-notes.xml` not already posted. Figures, dates and sources are copied from that page word for word. Never restate a figure from memory or from an older post.
   - **Wed, Finished work:** a finished project page from `projects.html` not posted in the last 8 weeks, with 6 to 8 usable photos.
   - **Fri, On site:** the "On site now" project with the newest progress photos (`img/prog-*`) not yet posted. If no new photos have been added since the last Friday post, skip Friday.
4. **Photos.** Download each candidate from `https://ultrabuildersllc.com/img/...` into the work folder, then open and look at every one.
   Skip any photo that shows a person or part of one (reflections included), a licence plate, a readable screen or document,
   or any of the files ending `c857c4a5`, `de688905` or `a7fcacd8`. If fewer than 4 usable photos are left for a post, skip that post.
5. **Build.** Write a `POST.json` in the work folder, shaped like `posts/p114.json` (cover, 4 to 8 slides, close; at most 10).
   Photo paths are relative to that JSON file. Run `python3 igkit.py /tmp/ig-week/POST.json /tmp/ig-week/out-<slug>`.
   It must print `KIT-OK`. On `KIT-FAIL`, shorten the text and rerun. Then open every rendered slide and check it: no cut-off text, and the photo still shows no people or plates.
6. **Caption.** What it is and where, in one or two plain sentences taken from the site, then "Link in bio.", then five hashtags:
   `#telluride #mountainvillage #telluridecolorado #customhomebuilder` plus one specific tag.
   Never "40+ years" or "award-winning", "UltraBuilders" as one word, no client dollar amounts, no em dashes.
7. **Schedule.** For each slide: `upload_asset` with `file {name, size}`, then `curl --fail-with-body -X PUT --data-binary @FILE URL`.
   Then `create_post`: channel above, `schedulingType: "automatic"`, `mode: "customScheduled"`,
   `dueAt` 09:00 on the right day with the Denver offset (`-07:00` in winter, `-06:00` in summer), `metadata.instagram = {type: "post", shouldShareToFeed: true}`,
   and `altText` on every image (a plain description of the photo).
8. **Summary.** Make a Gmail draft in admin@ (don't send it) titled "Instagram: next week's posts (scheduled)". List each post's day, title, source page and Buffer post id; and list any skipped day and why.
   No action is needed from anyone; a post can be removed in Buffer before it goes out.

## Never

- Change or delete a post the run didn't make (the Dec 18, 21 and 23 posts included).
- Use a generated, edited-in or stock image, or a photo that isn't already on ultrabuildersllc.com.
- Publish immediately (`shareNow`) or push to `main`.
