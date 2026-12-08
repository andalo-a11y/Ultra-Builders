# Estimator sources (index)

Research inputs for `../estimator.md`. Everything here is **read-only evidence**. Real client files and the verbatim
master prompt are **not** in git: `private/` is git-ignored, and the uploads are referenced by path only.

## Files in this folder

| File | What it is |
|---|---|
| `format.md` | Exact spec of the estimate outputs (Appel workbook, Line Item Detail PDF, Client Summary PDF): sheets, columns, roll-ups, what the client sees, leak findings |
| `estimating-rules.md` | Estimating and pricing rules recovered from the sessions, with client names and prices removed |
| `walkthrough-approach.md` | The owner's walkthrough guide (rules) and how the Appel walkthrough was actually built |
| `private/josefa-PACKAGE_PROMPT.md` | **Git-ignored.** The verbatim master estimating prompt (contains client and project names) |

## Where each source lives

| Source | Location | Notes |
|---|---|---|
| Cost book (current) | Artifact "Ultra Builders Master Cost Book", slug `5fcade3c-be00-49a1-beec-7c40ebc1360d` | Read only, never edit or republish |
| Cost book (master workbook) | `C:\Users\Nick\Documents\UltraBuilders\CostDB\out\UltraBuilders_Master_Cost_Database_REV14.xlsx` on the owner's PC | Built in session `session_013NHkEXp1eQLTbTyfJSa83U` (3 commits: 80c2ffa, 29082fe, 0e63f53). That computer is offline to cloud sessions. The same DB tabs are embedded in the Appel workbook |
| Estimating sessions | `session_013NHkEW1ozHj8qrfXvy1eA8` "Construction estimate from plan set" (Appel estimate, walkthrough, Lot 69 estimate) | Repo `ultrabuilders-estimating` was local to that container, never pushed |
| Example outputs (owner upload) | `/root/.claude/uploads/87a173c9-0dbe-519a-83a0-6923a4f77b66/5b8d8df6-Appel_Residence_Estimate_UltraBuilders.xlsx`, `…/1036da75-Appel_Residence_Estimate_-_Line_Item_Detail.pdf`, `…/9b1fa338-Appel_Residence_Estimate_-_Client_Summary.pdf` | Real client pricing: kept out of git |
| Appel estimate artifact | Slug `69ecd1ab-8801-4bb5-a49b-810f5881c793` | Not read; the uploads are the reference |
| Appel walkthrough | Artifact slug `9cc9857c-0377-461f-a6ed-19ba547cbb48` | Complete viewer + model data, readable |
| Walkthrough guide | `floor-plan-to-3d-walkthrough-ariacodez.pdf`, uploaded to the estimating session 2026-12-05 | Survives only as page images in that transcript |
| Older estimate format | Google Drive "Sawpit Estimate.xlsx" (id `1UHEHY1lkporvOg3DaUvVmyRYrsq-nQFc`) | 24 divisions + Basis of Estimate tab |
| Appel plan set | Dropbox `/ATR-12_5_2025BIDSET__7_-compressed.pdf` | Vector PDF; A2.1–A2.3 on pages 13–15 |
| Quick-estimate templates | `01-estimating/` in this repo | For small jobs; the Appel format supersedes them for full estimates |

## Unrecoverable (lived only in an unpushed container or on the owner's PC)
- `ultrabuilders-estimating`:
  - `CLAUDE.md` and `docs/01_WORKFLOW` … `06_PM_CHECKLIST`. Only summaries and docs/02 fragments are in the transcript.
  - `tools/` (`cb.py`, `new_project.py`, `build.sh`, `compile.py`, `build_xlsx.py`, `visuals.py`, QA, layout and PDF audits).
  - `projects/*/project.json`.
  - The package JSONs (`est/P??.json`, `pm_adjustments.json`). Their content is in the xlsx Estimate sheet.
- The walkthrough build scripts (`walktools/build_data*.py`, `ovl.py`, `walksite/app*.js`). The published artifact has the
  final viewer and data.
- CostDB scripts and docs (`privacy.py` crew scrub list, `export_web.py`, full "Intake Rules", `HISTORY.md`) and REV14 build
  history.
