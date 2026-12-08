# 3D walkthrough: the owner's rules file and how the Appel model was actually built

## 1. The "rules file" the owner uploaded
- **What it is:** `floor-plan-to-3d-walkthrough-ariacodez.pdf`, 18 pages, 151 KB. The owner uploaded it from an iPhone to
  `session_013NHkEW1ozHj8qrfXvy1eA8` on 2026-12-05 19:07 UTC with the message "can we try this?".
  - The file is not in Dropbox, Drive or Gmail. It survives only as 18 page images inside that session's transcript. I extracted
    them and read pages 1–6, 8 and 18. The rest cover the Higgsfield video steps.
  - It is a **public third-party guide**: "Floor Plan → 3D Walkthrough with Claude, Blender + Higgsfield — Full Workflow & Every
    Prompt", by Aria Keshmiri (@ariacodez), from an Instagram reel of 2026-11-30.
  - The guide itself notes that it is **sponsored content** (#HiggsfieldCreator; Higgsfield is a paid product with a 3-day trial
    that renews).
  - Its own FAQ says it is for seeing a house, not building one: "You still need a licensed architect or engineer…".
- **Its pipeline:**
  - Claude Desktop runs Blender through the Blender MCP connector, using the free **Home Builder 5** add-on, to rebuild the plan
    as a walkable Blender model.
  - Optionally, Higgsfield MCP then makes photoreal stills (GPT Image 2.6) and a video (Seedance 2.5, 4–30 s).
  - It needs a **desktop computer** with Blender. The guide says there is no phone or web version.
- **The rules worth keeping.** This is the "Architect Prompt", paraphrased:
  - **Stage 1, read the plan.** List every room with its name, size and which rooms it connects to. List every wall, door (hinge
    side, swing), opening, window and fixture.
    - Work out the scale from a printed number, a scale bar or a room size. If there is none, assume a 0.80 m (32 in) door and
      say so.
    - Put the plan on a grid with the bottom-left outside corner at 0,0 and north up.
    - Produce a walls table (ID, start XY, end XY, thickness, exterior/interior) and an openings table (ID, wall, type, distance
      along the wall, width, height, sill).
    - Defaults when the plan doesn't say: exterior walls 0.20 m, interior walls 0.11 m, ceiling 2.70 m, doors 0.80 × 2.10 m,
      openings 2.20 m tall, windows with a 0.90 m sill and 2.20 m head, floor-to-ceiling glass with no sill.
    - Ask **at most three questions**, and only about things that change the shape of the house. If the answer is "go", use best
      guesses and **list every guess**.
  - **Stage 2, build.**
    - Save versions (`floor_plan_v1.blend` …) and never overwrite.
    - Use metric units.
    - Draw the outside loop first, then the interior walls, with no gaps and no walls poking through.
    - Add floor, ceiling (in its own collection), lights, cabinets and appliances where the plan shows them, and simple furniture
      at real sizes.
    - Keep everything white or grey with see-through glass. Name everything readably (`WALL_Kitchen_North`) and sort it into
      collections.
  - **Stage 3, inspect your own work.**
    - Render a top-down view and compare it wall by wall with the plan.
    - Mark PASS/FAIL for each check: every room present; every room within **5%** of its plan size; doors on the right wall and
      swinging the right way; windows on the right wall; front door reaches every room; no floating walls; nothing blocks a
      doorway.
    - Fix and re-check until everything passes. Deliver three pictures: top-down, 45° dollhouse, and eye-level at the front door.
  - **Stage 4, controls.**
    - Add a walk camera at the front door at 1.5 m eye height with a 21 mm lens.
    - Set walk mode with gravity on.
    - Add one camera per room.
    - Give plain walking instructions and suggest five next changes.
  - **Standing rules:**
    - Real sizes, always.
    - **The plan wins over taste.**
    - Never delete what you didn't make.
    - If a step fails, say so, try one other way, then continue.
    - Show a picture after every stage.
  - **Video (Steps 7–9).**
    - Camera path at 1.5 m: 12 s, 24 fps, 0.6 m/s.
    - No cuts or clipping; open every door on the way.
    - A "locked look" material/light sentence is repeated in every still and in the video prompt.

## 2. What the session actually built (Appel Residence Walkthrough)
- **Artifact:** "Appel Residence Walkthrough", slug `9cc9857c-0377-461f-a6ed-19ba547cbb48`, private to the owner, at
  https://claude.ai/artifact/LMvZrTmVDauzwAhp56fNpo. Its last version was 2026-12-05 20:12 UTC. A copy was written to
  `/home/user/Appel_Residence_Walkthrough.html` in that session's container, which can't be reached.
- **No Blender.** The cloud session had no desktop, Blender or Higgsfield, so it followed the guide's *rules* with a different
  engine:
  - **Python on the vector PDF:**
    - `pdftotext -bbox` gives words with coordinates (room names, levels, dimensions).
    - The PDF's own vector paths give wall poly-fills (wall shading), glass lines, furniture outlines and CAB/plumbing tags.
    - It used numpy only: scipy, cv2, skimage and shapely were missing, and `pip install pymupdf` was **denied**.
  - The scripts were `walktools/build_data*.py` and `ovl.py`. They write a JSON model: levels → walls (triangles), glass and
    solid segments, floors with materials, labels, items (furniture types), stairs, roofs, and start points.
  - The viewer, `walksite/app*.js`, is **three.js 0.160 from the jsDelivr CDN**. It has walk and dollhouse modes, a level switcher,
    a minimap, a phone joystick and tap-to-walk, and procedural canvas textures. It is published as one HTML artifact.
- **Iterations (owner requests → result):**

  | Iteration | Owner request → result |
  |---|---|
  | v1 | Main level only (A2.2), walls and glass at true scale. Scale check: modelled 2,780 vs plan 3,014 SF living; 1,165 vs 1,250 SF garage |
  | v2 | All three levels aligned on shared site lines. Floor heights from sections (lower −11'-9", upper +11'-6"). Roofs with ~5 ft overhangs. Furniture raised from plan shapes. Room names from plan text |
  | v3 | Materials: oak, concrete, limestone, plaster, board-formed concrete, standing-seam roof, cedar soffits. Drawn in code from the renderings, **not the actual selections** |
  | v4 | Climbable stair. Bath fixtures from the plumbing tags on A2.1. Upper bath fixtures placed by eye ("approximate") |
  | v5 | Movement polish: drag to look, tap to walk, slide along walls. Pocket-door and shelf lines filtered out of the walls. Cars, beds and outdoor items added |
  | v6 | Closet cabinetry from the "CAB" tags, split at cross walls. Showers, tubs, vanities and toilets reworked. 14 stray furniture pieces removed |

- **Limits the session reported:**
  - Can't walk down from main to lower.
  - No stair handrail.
  - The lower guest bath walls didn't come through, so those fixtures were left out.
  - Mirrors reflect the sky.
  - Furniture placement is a guess.
  - Upper and lower exterior walls are traces.
- **Cost:** list-price API cost was about **$18** across the six turns: $6.10 + $3.08 + $0.94 + $2.30 + $2.97 + $3.04, from the
  session's result events. That covers about 4 hours of wall-clock work over one afternoon.

## 3. What this means for the app (feeds `../estimator.md` §6)
- **What works:** vector plan PDFs with wall shading, room text and tags, the kind architects' CAD exports produce. **Scanned or
  raster plans won't work** with this method; they would need image-based wall detection, which is much less reliable.
- **Reusable parts:**
  - the JSON model schema (recorded in the summary of this plan's research)
  - the three.js viewer approach
  - the guide's checks: 5% room-size tolerance, the PASS/FAIL list, "list every guess", "the plan wins"
- **Not reusable as-is:**
  - The Blender/Higgsfield path needs a desktop and paid third-party services; it is out of scope for a web app.
  - The CDN three.js would have to be self-hosted under our CSP.
  - The Python extraction can't run in Supabase Edge Functions (Deno). It needs a separate worker or a Claude Code session.
- **Unrecoverable:**
  - The walktools/walksite source code (`build_data2.py`/`build_data3.py`, `ovl.py`, `app6.js`, `data6.json`) lived only in that
    session's scratchpad.
  - Only fragments appear in the transcript. Write tool inputs for those files could be extracted from the transcript if needed;
    I did not do that, to stay within read-only scope and size.
  - The **published artifact HTML is complete and readable** with `read_artifact`. It embeds the final viewer code and model data,
    so it is the practical source.
