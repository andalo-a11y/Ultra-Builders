# Plan: 3D walkthroughs from a plan set (the "Appel" way, inside the app)

Owner request (2026-12-09): a page in the web app that makes 3D virtual walkthroughs from a plan set, "just like we did
for the artifact" for the Appel residence. "We can work through this together, but please look at that and see how we
did it to import it."

**Status (2026-12-09): BUILT on a branch, owner decisions below; awaiting the owner's OK to run migration 0035.** Not
deployed, nothing written to production. DATA-MAP §8ac rows say "owner decisions 2026-12-09; awaiting owner OK to run the SQL".

### Owner decisions (2026-12-09) and where they are in the code
- **Page:** "Walkthroughs" (`/hub/walkthrough`, side menu): project dropdown, a big switch Build / Completed walkthroughs
  (like the estimator's); each project's Documents tab and Overview show a "3D walkthrough" pill to its own walkthroughs.
- **Appel** is imported as the first completed walkthrough and keeps its look (`site.preset = "appel"`); new houses get a
  neutral look. Import: `scripts/walkthrough-import.mjs` (sync key, `--dry-run`); the Appel data and its site settings
  stay out of git.
- **Viewer:** ported from the Appel engine (`public/w3d/viewer-1.js`), three.js 0.160 served from our own site
  (`public/vendor/three-0.160.0/`, no CDN); walk, dollhouse, level buttons, minimap, phone joystick; phone, iPad, desktop.
- **Plans:** vector CAD PDFs only (scans refused). pdf.js (our own copy, `public/vendor/pdfjs-4.10.38/`) reads them in the
  office's browser; Claude makes the judgement calls (which sheets are floor plans, level names, room names, stairs,
  furniture, finishes) through the `walkthrough` Edge Function. The spec book is optional.
- **AI spend:** $10 per build, checked before every request; the build stops and says so. The real tokens and cost are
  logged on the walkthrough and in the company's AI usage (so the monthly assistant budget and the company AI switch /
  model in `assistant_settings` apply too).
- **Disclaimer** "Illustrative, not for dimensions" always on screen: on the page, the client's page and in the viewer.
- **Who:** owner / admin / office build and edit; field crew see only projects they're assigned to; other staff see all.
  Draft → Reviewed; only Reviewed can be shared; a client sees it only through their portal sign-in on their own
  "Walkthrough" page. Never an open link or a download.
- **Retention:** stays with the project. A Draft unused for 90 days is archived (hidden, kept, restorable).
  **Later option (not built):** a copy into the project's Dropbox folder.

### What is sent to the AI (and nothing else)
Per floor-plan candidate sheet: the sheet picture (JPEG, at most 1600 px), its text with positions in feet, a count and
bounding box of the wall shapes, the scale note, and the level names found so far. Once per build, if a spec book is
picked: the text of its finish / fixture pages (at most 30,000 characters, C3-looking numbers masked). Never: the client's
or anyone's name, email, the project name or address, the company, prices, or any other project record. The client name
on the drawings' title block is not blanked (owner: skipped), but only what is listed above is sent.

Sources:
- the artifact "Appel Residence Walkthrough" (slug `9cc9857c-0377-461f-a6ed-19ba547cbb48`, version `1796501519-0212`), read
  read-only on 2026-12-09;
- `estimator-sources/walkthrough-approach.md` (how the Appel model was made, from the estimating session transcript);
- `estimator.md` §7, §8 and §10;
- migration `0030_estimator_costbook.sql` (`walkthrough_models`), `0029_messaging_markup.sql` (`plan_sheets`);
- `DATA-MAP.md` §7, §8r, §8v, §8w;
- `src/lib/plans.ts` (pdf.js in the browser) and `src/lib/csp.ts`.

## Flagged at the top
- **No contract language is involved.** No notice deadlines, liquidated damages, pay-when-paid, no-damage-for-delay or
  waiver-of-claims language.
- **A walkthrough is the client's house layout (C1).** It is drawn from their plans. It is never public. The owner's rule
  of 2026-12-06 is "no open share links". So a client sees a walkthrough only by signing in to their portal (§2.5), not by
  getting a link.
- **Plan pictures go to the AI provider** when a walkthrough is built from plans (phase 2). This is the same provider
  (Anthropic) and the same open question as the assistant: its data terms must be confirmed before go-live (DATA-MAP
  "Needs input" 3).
- **Two gaps in the existing `walkthrough_models` table (0030, not applied yet).** Both should be fixed before it is
  first applied (§6):
  - **Any staff member can read any project's model, field staff included.** Plan sheets limit field staff to their own
    projects.
  - **Models are deleted 3 years after they were *made*, even if still in use.**
- **The extraction code from the Appel session is lost.** The Python scripts lived in a container that was never pushed.
  What survives is the finished artifact: the viewer and the model data. So phase 1 can import Appel exactly, but
  "generate from plans" (phase 2) has to be written again.

---

## 1. How the Appel walkthrough works, and how it was made

### In plain words
- It is **one web page**, about 104 KB, that draws the house in 3D in the browser. It uses **three.js**, a free and widely
  used 3D library, loaded from a public CDN.
- The page has two parts:
  - a **viewer engine** (about 59 KB of code): lighting, materials, furniture shapes, walking, controls;
  - the **house data** (about 41 KB): a list of walls, glass, floors, room names, furniture, stairs and roofs for the
    three levels, in feet.
- You can **walk** through it at eye height (5.4 ft):
  - on a computer: drag to look around, WASD/arrows to move, or click a spot on the floor to walk there;
  - on a phone: a thumb joystick, or tap a spot on the floor.
- You can switch to **Dollhouse**, which looks down from above, and orbit around the house. Upper, Main, Lower and
  Whole-house buttons lift off the floors above.
- A **minimap** in the corner shows where you are; tap it to jump there. The current room name shows at the bottom.
- The **stairs** are climbable between Lower ↔ Main ↔ Upper. In practice only Main → Upper and Upper → Main are active
  (session note: "can't walk down from main to lower").
- **Materials** (oak floors, board-formed concrete, cedar soffits, standing-seam roof, limestone pavers, bath tile) are
  painted by the code. They suggest the renderings. **They are not the actual selections.**

### How it was made from the plan set (`walkthrough-approach.md` §2)
The owner gave the session a third-party guide ("Floor Plan → 3D Walkthrough with Claude, Blender + Higgsfield"). That
guide needs a desktop with Blender. The cloud session had neither, so it **kept the guide's rules but used a different
engine**: Python on the vector PDF, plus a three.js page. It took six rounds over one afternoon, at about **$18** of AI
usage at list price.

| Step | Automatic or by hand? | What happened |
|---|---|---|
| Find the floor-plan sheets (A2.1–A2.3, pages 13–15 of the bid set) | By hand (the session chose them) | |
| Read room names, level names, dimensions | **Automatic** | `pdftotext -bbox` gives each word with its position on the sheet |
| Walls | **Automatic, then cleaned by hand** | The architect's CAD shades walls with solid fills ("poché"). Those filled shapes were taken straight from the PDF and cut into triangles. Shelf lines and pocket-door lines had to be filtered out in round 5 |
| Glass walls, glass rails | Automatic from line styles, checked by eye | |
| Scale and alignment of the three levels | **By hand** | Matched on shared site lines. Scale was checked against the plan's areas: modelled 2,780 vs plan 3,014 SF living; 1,165 vs 1,250 SF garage |
| Floor heights | **By hand** from the sections | Lower −11'-9", upper +11'-6" |
| Roofs | **By hand** | Outlines with ~5 ft overhangs |
| Furniture, beds, cars | **Half and half** | Positions came from furniture outlines in the PDF. Type and size were guessed. 14 stray pieces were removed by hand |
| Bath fixtures, closets | **Half and half** | From plumbing and "CAB" tags on A2.1. Upper bath fixtures were placed by eye |
| Materials, sky, mountains, trees, terrace | **Hand-written code** | Drawn to suggest the renderings and the site, not the selections |
| Checks | By eye, against the plan | The guide's PASS/FAIL list was used as a guide, not run as code |

**Known faults** the session reported:
- no walking down from Main to Lower;
- no stair handrail;
- the lower guest bath walls were missing, so its fixtures were left out;
- mirrors reflect the sky;
- furniture positions are guesses;
- upper and lower outside walls are traced.

### Generic engine versus Appel-only parts
- **Generic, reusable as-is:**
  - the geometry builders (wall prisms, floors with stair holes, glass with frames, roofs);
  - the furniture kit: bed, sofa, chairs, tables, rug, plants, pendants, toilet, vanity, shower, tub, closet cabinetry,
    car, garage door;
  - the procedural materials;
  - walk/dollhouse controls, joystick, tap-to-walk, wall sliding, minimap, room names.
- **Appel-only, written into the engine code** (must become data or settings):
  - the site: a hillside cut at a fixed line, a ground level 12.4 ft below Main, the round terrace, the mountain
    ridgeline, the spruce and aspen groves;
  - the title, subtitle and help text;
  - exactly three levels, with "Main" assumed to be the second, and stair rules written for that order;
  - the palette chosen from the Appel renderings.

Appendix A has the data format field by field.

---

## 2. The proposed page

**Where:** a new **Walkthrough** tab on each project in the Hub, next to Takeoff, plus a menu entry "3D walkthrough" that
lists every model. There is one model per plan-set revision, and older ones are kept so you can compare.

### 2.1 Pick a project and a plan set
- Choose the project, then choose a plan set that is already in that project's **Documents**, or upload one there first
  (the normal Documents upload).
- The plan set must already be "prepared" for the Plans viewer (§8w): pdf.js has made a picture of each page and indexed
  its sheet number and title. That gives us the page pictures and the sheet list for free.
- Tick the sheets to use. The app pre-ticks the ones titled like floor plans ("A2.x", "FLOOR PLAN", "LEVEL") and sections.
  You can change the ticks.

### 2.2 "Build walkthrough": what the system does
The work is split so that **the heavy geometry runs in the office person's own browser**, as plan preparation already
does, and **Claude only helps with judgement calls**. No new server, no Python worker, and nothing leaves our system except
what is listed in step 2.

1. **Read the drawing (automatic, in the browser, no AI).**
   - pdf.js opens the PDF, which the app already ships for the Plans viewer.
   - For each ticked floor-plan sheet it reads two things:
     - **every filled shape and line**, with its colour and line weight. This is the same "vector paths" the Appel
       session read in Python;
     - **every word with its position**: room names, dimension strings, the scale note, tags such as CAB and WC.
   - Code then proposes:
     - **walls**: the solid filled shapes, with hatching, furniture, text boxes and the title block thrown out by size and
       shape rules;
     - **glass** (thin double lines in window/storefront styles) and **openings** (gaps between walls);
     - **room labels**;
     - the **scale**, from the printed note ("1/4" = 1'-0"") and checked against two or three dimension strings.
2. **Ask Claude for help (AI-assisted).** One request per sheet, plus one for the whole house. Claude gets:
   - the sheet's **preview picture** (≈2400 px, already stored);
   - a **short summary** of what the code found: wall count, the room list with areas, the scale used, the unsure shapes
     with ids;
   - the **section sheet picture**, for floor-to-floor heights;
   - the **rules**, taken from the owner's guide: "the plan wins", 5% room tolerance, list every guess, at most three
     questions.

   Claude answers in a fixed JSON format, which the app checks before using it:
   - which unsure shapes are walls, built-ins, stairs or furniture;
   - the floor heights read from the sections;
   - how the levels line up;
   - which tags are fixtures (toilet, vanity, shower, tub, closet run);
   - the **guesses list**;
   - **up to three questions** for the office.
3. **Produce the model.** Code turns the result into the **same model format as the Appel artifact** (Appendix A), with
   a few additions:
   - doors as real gaps with a swing;
   - one camera per room;
   - a `site` block instead of the Appel mountains;
   - a `meta` block: source sheets, scale, guesses, check results.
4. **Run the checks (automatic, no AI).** These are the guide's PASS/FAIL list, run as code:
   - every labelled room is enclosed;
   - each room is within 5% of the plan's area where the plan prints one;
   - doors are on a wall;
   - there is a walkable path from the front door to every room;
   - there are no floating walls;
   - nothing blocks a doorway.

   Each failure becomes a warning stored with the model.

### 2.3 Review and fix (office)
The review screen shows the plan sheet with the model's walls drawn on top (like a markup layer), and the 3D view
beside it. The office can:
- click a wrong wall to delete it, or draw a missing one;
- drag a door or window;
- rename a room;
- set a floor height;
- move or delete a furniture piece, or add one from the kit (bed, sofa, vanity, …);
- answer Claude's questions;
- mark each warning "OK as is" or fix it.

Optional: "Ask Claude to fix this room". It sends that room's crop and the current shapes, and the office accepts or
rejects the suggested change. Nothing changes without a click.

The model has a status: **Draft → Reviewed**. Only a Reviewed model can be shared.

### 2.4 View it in 3D on phone, iPad and desktop
- The viewer is the Appel engine, ported into the app. It runs the same on a phone, iPad and desktop:
  - Walk mode: joystick and tap-to-walk on touch screens, keys and click on a computer;
  - Dollhouse mode with level buttons, the minimap and room names.
- The fixes in the port:
  - three.js is self-hosted (our security rules block outside script sites);
  - stairs work in every direction and for any number of levels;
  - the site comes from the model's data instead of being written into the code;
  - a banner reads **"Study model from plans: not for dimensions or pricing."**
- **Building** works best on a desktop or laptop: big CAD PDFs are heavy to read. **Viewing** works on any device.

### 2.5 Share a view-only walkthrough with the client (optional)
- The client uses the **portal** they already sign in to (§8r). On their portal the office ticks a new screen,
  "Walkthrough", and picks which Reviewed model they see.
- The client can walk around and look. They cannot see:
  - warnings, guesses or the review layer;
  - furniture-pricing or estimate links;
  - other revisions.
- **There is no public or anonymous link** (owner rule 2026-12-06). A downloadable stand-alone page, like the artifact, is
  possible later but is **not recommended**: once sent, it cannot be taken back.

---

## 3. Honest limits (shown on screen, and said to clients)
- **Vector PDFs only.** This works on plans exported from CAD (Revit, ArchiCAD, AutoCAD, Vectorworks), where walls are
  real shapes in the file.
  - **Scanned plans, photos of plans, or PDFs "printed to image" will not work well.** The app tells you so at step 1:
    "no vector walls found".
  - A picture-only fallback (Claude reading walls off an image) is possible, but it is much less accurate. It is **not**
    proposed.
- **It is a study model, not a construction document.** Wall thickness, heights and openings come from the plans and
  are approximate. Never use it for dimensions, quantities or pricing.
- **Furniture, finishes, colours and the landscape are illustrative.** They are guesses unless the office sets them.
- **Stairs, sloped or complex roofs, vaults, split levels and curved walls** need hand help in review.
- **Structure, MEP, exterior elevations and window heights in solid walls are not modelled.** Appel shows glass as
  full-height panels.
- Every model lists its guesses. The client view says "Illustrative" in the corner.

---

## 4. Data and privacy

### What new data and storage is needed
- **No new storage bucket.**
  - The plan pictures already exist (`plan_sheets` previews in `hub-files`).
  - The model is JSON in `walkthrough_models.model`. Appel is 41 KB; the cap is 4 MB.
- **No new table.** `walkthrough_models` (0030, not yet applied) needs a few columns and functions, which should go into
  0030 before it is applied, or into a small follow-on migration:
  - `project_id uuid`, so reads can use `is_project_staff` like plan sheets, and field staff see only their own projects;
  - `doc_id` and `source_file_id`, to link the model to its plan set in Documents;
  - `status` (`draft` / `reviewed`), `updated_at`, `updated_by`, `reviewed_by`;
  - `meta jsonb` (scale, guesses, check results, Claude's questions and the office's answers), or keep this inside
    `model`;
  - **write functions for managers** (`walkthrough_save`, `walkthrough_review`, `walkthrough_delete`). Today only "the
    worker" may write, and there is no worker;
  - an **import** for phase 1, through the sync key, as `estimate-import.mjs` does;
  - for sharing (phase 3): a portal screen key `walkthrough` with a picked model id, and a guest read function
    `portal_walkthrough_read` that returns only a Reviewed model of a project on that portal.
- **New code dependency:** `three` (pinned, served from our own site). It is a library, not a service, so it needs no
  DATA-MAP §7 row.
- **AI usage** is logged in the assistant's existing usage log and budget (§8i).

### Who can see it
| Who | Sees |
|---|---|
| Owner, admin, office | Every model, all statuses; build, fix, review, delete, share |
| Field staff | Models of projects they are assigned to (view only) |
| Client / architect (portal) | Only a Reviewed model the office ticked on their portal, view only, with no warnings or guesses |
| Subs | Nothing by default. The office could tick it on a sub's portal (same rules) |
| Another company | Nothing (company_id + RLS, with attack tests) |

There is **no money in a model**, so the money switch does not apply. Estimate figures are never added to it.

### Retention
- 0030 deletes models **3 years after they were made**. That would delete a model a client is still using.
- Proposed: keep a model **with its project**, under the same 7-year hold as project records. Delete Draft models 90 days
  after their last change.
- Owner decision Q5.

### What goes to the AI provider (Anthropic, already listed in DATA-MAP §7)
- **Sent:**
  - the **pictures of the sheets ticked for the build** (floor plans and sections);
  - the **room names and labels** found on them;
  - a **summary of the shapes** (numbers and ids);
  - the rules text.
- **The title block is in the sheet picture.** It usually shows the client's name, site address, architect and lot
  number.
  - Recommended: **mask the title block** before sending. The code finds the title-block box and blanks it in the copy
    that is sent.
  - Owner decision Q4.
- **Not sent:** estimate or cost data, people's names or emails, other sheets, the full PDF file.
- How long Anthropic keeps inputs, and whether it trains on them, follows its commercial API terms: **confirm before
  go-live** (DATA-MAP Needs input 3).

### Draft DATA-MAP rows (replace the §8v walkthrough row) — **awaiting owner OK**

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| 3D walkthrough model: levels, walls, glass, openings, floors, rooms, fixtures, furniture, stairs, roofs, cameras, site; JSON ≤ 4 MB | 3 levels, 610 wall triangles, 18 rooms | `walkthrough_models.model` | **C1** (the client's house layout) | Owner/admin/office; field staff assigned to the project (`is_project_staff`); a client/architect/sub only through a portal screen the office ticked, Reviewed models only | Owner/admin/office (`walkthrough_save`); the import (sync key) | With the project (7-year hold); Drafts 90 days after last change — **awaiting owner OK** |
| Model facts: title, project, plan set (document + PDF), sheets used, status (draft/reviewed), who/when made, changed, reviewed | "Rev 7 bid set" · A2.1–A2.3 · Reviewed by Nicole 12/10 | `walkthrough_models` columns | C1; names of our staff C2 | As above (guests see title only) | As above | As above — **awaiting owner OK** |
| Build notes: scale used, guesses list, check results (PASS/FAIL), Claude's questions and the office's answers, warnings | "Scale 1/4" = 1'-0", checked on 3 dimensions" · "Upper bath fixtures placed by eye" | `walkthrough_models.meta` / `warnings` | C1 | Our staff as above; **never guests** | As above | As above — **awaiting owner OK** |
| Portal screen "Walkthrough" and the model it shows | Client portal → Walkthrough → model id | `portal_screens` (new key) | C1 | Owner/admin/office | Owner/admin/office (`portal_save_screens`) | With the portal — **awaiting owner OK** |
| Sent to the AI provider during a build or "fix this room": sheet pictures (title block masked if Q4 = yes), labels, shape summary, rules | A2.2 preview, "Kitchen 18'×22'" | Anthropic API (DATA-MAP §7, existing row; add "walkthrough builds") | C1 | Anthropic, per its API terms | The office person's build, through the existing AI function as the signed-in person | Not stored by us beyond the usage log; provider terms — **awaiting owner OK + Needs input 3** |

---

## 5. Phases, effort and what each delivers
Effort is in builder-days, for one builder, as a rough guide. It assumes no surprises from pdf.js on large CAD files.

| Phase | What you get | Rough effort |
|---|---|---|
| **1. Viewer + Appel import** | The Walkthrough tab and a full-screen 3D viewer in the app (phone, iPad, desktop), the Appel engine ported with three.js self-hosted, stairs fixed for any number of levels, site moved into data. The Appel model imported as the first model on the Appel project (from the saved copy, sync key). Column/function changes and attack tests. No AI | **4–6 days** |
| **2a. Build from plans** | "Build walkthrough": pdf.js extraction in the browser, Claude-assisted classification, heights and guesses, model output, automatic checks with warnings. Tested on the Appel bid set first: the new build is compared with the imported Appel model | **10–15 days** |
| **2b. Review and fix** | Plan-overlay editor (walls, doors, rooms, heights, furniture), answer Claude's questions, "fix this room", Draft → Reviewed | **6–9 days** |
| **3. Share with the client** | Portal screen "Walkthrough", the guest read function, client-view banner, tests that guests never see drafts, warnings or other companies' models | **2–3 days** |
| Later, only if asked | Photo-real stills or video (the guide's Higgsfield step: a new paid third party and a new DATA-MAP row); picture-only fallback for scanned plans; finishes from the selections list | Not estimated |

Phase 1 is useful on its own: the Appel walkthrough lives in the app, behind sign-in, instead of in a private artifact.

## 6. Decisions for the owner (short answers welcome)
1. **Start with phase 1 (viewer + Appel import)?** Recommended: **yes**.
2. **Who may build and edit walkthroughs?** Recommended: **owner, admin and office**; field staff view their own
   projects only.
3. **Should field staff see walkthroughs only on projects they're assigned to (fixing the 0030 rule)?** Recommended:
   **yes**.
4. **Blank out the title block (client name, address) before plan pictures go to Claude?** Recommended: **yes**.
5. **How long to keep models?** Recommended: **with the project (7-year hold); unused drafts 90 days**, instead of "3
   years after creation".
6. **Clients see walkthroughs only through their portal sign-in, never by an open link or download?** Recommended:
   **yes**.
7. **Only "Reviewed" models can be shared, and the client view says "Illustrative, not for dimensions"?** Recommended:
   **yes**.
8. **Keep the Appel look (mountain site, Appel materials) for Appel only, and use a plain neutral site and white/oak
   materials for new models unless the office picks a look?** Recommended: **yes**.
9. **Vector PDFs only for now (scanned plans get a clear "can't build" message)?** Recommended: **yes**.
10. **Per-build AI spend cap?** Recommended: **yes, $10 per build**, counted in the assistant's monthly budget (the number
    is the owner's choice).

## 7. Costs (AI usage per plan set) — **estimates, not measured**
The prices are the list prices already in `supabase/functions/_shared/ai.ts`:
- large model: $4 per million input tokens, $20 per million output tokens;
- small model: $0.10 / $0.50.

| Job | Estimate | Basis |
|---|---|---|
| Phase 1 (view, import) | **$0** | No AI |
| One automatic build (phase 2a), 3–5 floor-plan sheets + 1–2 sections | **about $1–5** | Roughly 6–10 sheet pictures + shape summaries ≈ 100–300k input tokens, 20–60k output tokens on the large model, including one retry. My estimate; the image token count per sheet depends on the picture size sent |
| "Fix this room" | **about $0.05–0.30 each** | One crop + a small shape list. Estimate |
| Viewing, sharing, re-opening | **$0** | No AI |
| For comparison: Appel, made by hand in a Claude Code session | **about $18** (measured) | Six rounds; most of it was writing code, which the app will not repeat |

**Needs input**
- The real tokens per build, once phase 2a runs on the Appel bid set. The first builds should log their actual cost
  and replace this table.
- Confirm the list prices in `ai.ts` are still current when phase 2 starts.
- Anthropic's data terms (DATA-MAP Needs input 3).
- The per-build spend cap (Q10).

---

## Appendix A — Technical detail: the Appel artifact

**File.**
- One `index.html`, 105,850 bytes, sha256 `a9726f39…e2db0`, last published 2026-12-05.
- A saved copy is in `walkthrough-sources/private/` (git-ignored, C1):
  - `appel-artifact-original.html`: byte-for-byte;
  - `appel-model.json`: data only, 41,094 bytes;
  - `appel-viewer-engine.js`: 59 KB module;
  - `appel-viewer-engine.html`: the page with the data replaced by `__MODEL_JSON__`.

**Stack.**
- three.js **0.160.0** through an import map from `cdn.jsdelivr.net`, plus `RoundedBoxGeometry` and
  `BufferGeometryUtils.mergeGeometries` from the addons.
- Inter from Google Fonts. No other libraries, no network calls after load, no storage.
- The data is a `<script type="application/json" id="data">` block parsed at start-up.

**Units and axes.**
- Feet. Plan x → three.js x; plan y → three.js z.
- Each level is a group raised to its `y`. Eye height is 5.4 ft and the collision radius is 0.9 ft.

**Model format** (top level: `levels`, `roofs`, `stairs`, `starts`, `circle`):

| Field | Shape | Meaning (Appel counts: Lower / Main / Upper) |
|---|---|---|
| `levels[].name`, `y`, `h` | text, ft, ft | Level name, floor elevation (−11.75 / 0 / 11.5), wall height (10.75 / 11.5 / 10.5) |
| `walls` | `[[x,z],[x,z],[x,z]]` triangles | The plan's wall poché cut into triangles, extruded 0→h. Also the collision edges (333 / 144 / 133) |
| `glass` | `[[x,z],[x,z]]` segments | Full-height glass with bronze mullions every ~5 ft (9 / 11 / 7) |
| `solid` | segments | Board-formed concrete walls, 1.2 ft thick (54 / 0 / 0) |
| `rail` | segments | 3.5 ft glass guard rails (0 / 0 / 3) |
| `floors` | `[polygon, "oak"\|"concrete"\|"stone"\|"deck"]` | Floor slabs 1 ft thick, also the ceiling below (1 / 3 / 2) |
| `holes` | polygons | Openings cut out of floors (the stair) |
| `labels` | `[name, x, z]` | Room names, also used for "nearest room" (20 / 18 / 13) |
| `boxes` | `[x, z, y0, w, d, h, rot, materialIndex]` | Plain blocks for built-ins and counters (6 / 10 / 2) |
| `pieces` | `[polygon, h, materialIndex]` | Extruded furniture outlines (unused in the final version) |
| `items` | `[type, x, z, rot, w, d, extra]` | Kit furniture: `bed sofa chair coffee side rug dining round pendants plant car gdoor cab shower tub toilet vanity` (64 / 57 / 32) |
| `roofs` | `{poly, y, t}` | Flat roof slabs with cedar soffit (2) |
| `stairs` | `{frm, to, a:[x,z], b:[x,z], w}` | Straight run between level indexes; treads ≈ 0.62 ft rise |
| `starts` | `{LevelName: [x,z]}` | Where you appear on each level |
| `circle` | `[x, z, r]` | Appel's round terrace (site-specific) |

**Not in the format today:**
- doors as objects (they are gaps);
- windows in solid walls;
- per-room cameras;
- ceilings by room;
- a site description;
- metadata (scale, sources, guesses).

Phase 2 adds `doors`, `windows`, `cameras`, `site` and `meta`. The viewer will keep reading the Appel shape unchanged:
version field `v: 1` for Appel and `v: 2` for generated models.

**Engine pieces.**
- Rendering:
  - renderer with soft shadows and ACES tone mapping;
  - a sky dome used as the environment light;
  - one sun with a 2048 shadow map;
  - procedural canvas textures (oak, concrete, plaster, pavers, slab, ipe, cedar, standing seam, grass, walnut, linen,
    wool, marble, rug, rift oak, tile, slate).
- Geometry:
  - geometry is merged per material per level, to keep draw calls low;
  - furniture is built from the `KIT` functions.
- Walking:
  - a spatial hash of wall edges, so you slide smoothly along walls and never pass through them;
  - stairs set the eye height along the run.
- Dollhouse mode orbits the chosen level and hides the levels above it.
- The minimap is a 2D canvas.

**Appel-only code to lift into data:**
- the hillside cut (fixed line), ground −12.4 ft, terrace and its glass rail;
- the ridgeline, the tree groves and boulders;
- the title and help text;
- the three-level and "Main = index 1" assumptions, and the stair activation rule;
- the start-at-the-front-door button.

**Performance.**
- 41 KB of data and ~610 wall triangles is light. The cost is in the textures (several 1024² canvases) and shadows.
- The pixel ratio is capped at 2. A "low" setting (no shadows, 512² textures) should be added for older phones.

## Appendix B — Technical detail: the app design

- **Route:** `/hub/walkthrough?id=…`, full-screen. The Walkthrough tab in the Hub is added the same way as the Estimate
  tab (`withEstimator`-style hooks).
- **Viewer:**
  - a client component that lazy-loads `three` (npm, pinned) only on this page;
  - it gets the model JSON from the page, which reads it through RLS with the person's session, embedded with `jsonData()`;
  - no `eval` and no outside script sites; it fits the current CSP (`script-src 'self' 'nonce-…' 'strict-dynamic'`).
- **Extraction (phase 2a):**
  - in the browser, through the existing `loadPdfJs()` (`src/lib/plans.ts`):
    - `page.getOperatorList()` gives the filled paths and strokes (`constructPath`, fill/stroke ops, colours, line
      widths);
    - `page.getTextContent()` gives words with transforms;
  - it runs in a Web Worker (`worker-src 'self'` is already allowed), so the page stays responsive;
  - it does what the Appel Python did: poché fills → wall polygons; text → labels, scale note, dimension strings; tags
    (CAB, WC, LAV, TUB, SHWR) → fixtures; thin parallel strokes → glass.
- **Claude calls (phase 2a):**
  - they go through the existing AI function (`supabase/functions/_shared/ai.ts`), run as the signed-in person, logged
    against the assistant budget;
  - the request carries the sheet preview, with the title block masked if Q4 = yes, the shape summary and the rules;
  - the answer is a JSON schema of shape ids → class, heights, alignments, fixtures, guesses, ≤3 questions. It is
    validated server-side before use;
  - the "fix this room" request is the same, with a crop.
- **Checks:** pure functions in `src/lib/walkthrough/checks.ts`, unit-tested:
  - polygon areas against the printed room areas (5%);
  - a flood fill on a 0.5 ft grid for reachability from the entry;
  - door-on-wall and blocked-door tests.
- **Saving:** `walkthrough_save(model, meta, status)` as a `security definer` function that checks `is_manager`,
  `company_id` and project; size ≤ 4 MB; `no_c3` on text fields. Attack tests go in `supabase/tests/walkthrough.sql`:
  - signed out;
  - another company;
  - field not on the project;
  - a guest without the portal screen;
  - drafts never visible to guests;
  - spoofed `company_id`;
  - oversize model.
- **Phase 1 import:** `scripts/walkthrough-import.mjs` reads `walkthrough-sources/private/appel-model.json` and saves it
  as a Reviewed model on the Appel project through the sync key. The engine's Appel-only site goes into
  `model.site = {preset: "appel"}`.
- **Why not the Python worker that `estimator.md` §10 assumed:** pdf.js already gives the same vector paths and positioned
  text in the browser, and the app already ships it. That avoids a new hosted service (and a new DATA-MAP §7 row) for
  walkthroughs. The cost is that a very large CAD PDF may be slow on an old iPad, so building is recommended on a
  computer.
- **Rehearsal:** a `scripts/rehearsal/walkthrough.cjs` run on made-up plans (a simple 2-bedroom vector PDF we draw
  ourselves). Never the Appel plans in CI.
