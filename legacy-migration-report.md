# TAL harmonizer: pipelines saved before Dec 15, migrated to approval

> **Superseded, Dec 21, 2026:** no saved pipelines used the old settings, so the old engine and the migration preview described here were removed.

Dec 16, 2026. Your decision: Option 1, require approval. Made-up data only. Not pushed to GitHub.

## 1. Audit of every way earlier settings could run (before the change)

Line numbers are from the build before this change.

| # | Path | Where | Ran without approval? |
|---|---|---|---|
| L1 | A harmonizer step (or the tool page) whose settings came from the earlier harmonizer: `legacy(P)` was true, so it called the earlier engine and returned its table | tools-a.js:450, 468 to 471 | Yes |
| L2 | A step or call with the tool id `harmonize-v1`. `pipe: false` only hid it from menus; `RT.runPipeline` runs any tool by id | tools-a.js:340, core.js:153 to 165 | Yes |
| L3 | The tool id `recode` (the Free-text recoder) pointed at the same earlier engine | tools-a.js:443 | Yes |
| L4 | Loading a saved pipeline file: steps named `recode` or `harmonize-v1` were silently dropped | app.js:934 | No, but it threw away saved work |
| L5 | The tool page for `harmonize-v1`: no menu item or link reaches it; only code can | app.js tool list | Covered by L2 |
| L6 | The sensitivity runner can change one setting of a step (for example add `preset`), which switched `legacy(P)` on | core.js:162 | Yes |

Also checked: no other file calls the earlier engine (`HM.column`). tools-b.js does not use the harmonizer. The ready-made pipeline templates use the new harmonizer with columns only. Pipelines are not stored in the browser; they live only in saved pipeline files.

Proof before the change (logs in test-results/):
- t_harm10.js: 22 of the first 24 checks failed (every earlier setting changed the table, through all of L1, L2, L3, L6), then it stopped because no migration existed.
- t_harm10ui.js: the tool page wrote the earlier result; a pipeline file with a Free-text recoder step, an earlier harmonizer step and an earlier-settings harmonizer step loaded only 1 of 3 steps (L4) and that step changed the data.

## 2. What changed

1. The earlier engine no longer writes data anywhere. Its code is kept only to read, on a copy of the table, what it would have written. Its table is never returned (tools-a.js:447, 473).
2. `harmonize-v1` and `recode` now go through the approval-controlled harmonizer (tools-a.js:449). That closes L2, L3 and L5.
3. A harmonizer step with earlier settings, or with an earlier tool name, gets a migration preview instead of a run (tools-a.js:575). That closes L1 and L6. Nothing in the table changes.
4. Pipeline files: `recode` and `harmonize-v1` steps load as harmonizer steps, with all their settings and their earlier tool name kept (app.js:947). That fixes L4.

## 3. The migration preview

For every affected column (found from what the earlier settings actually touch):
- **Migration preview sheet:** each entry as written, its rows, what the earlier harmonizer wrote (read from its real output, including codes like 1 and 0), the new proposal, Same? and Needs review.
- **Migration log sheet:** migration status, approval status, mapping version, data fingerprint, earlier settings fingerprint, flags for manual review, migrated at, approved at.
- The proposal uses the earlier category names. Only spellings you mapped yourself (your mapping, your own template) count as yours. Everything else the earlier engine decided on its own (typo fixes, built-in rules) comes back as a suggestion you confirm.
- Earlier codes (for example Female 1, Male 0) carry over as codes.
- Unknown, Declined and similar never become ordinary categories; they go to the missing kinds.

## 4. Approval and provenance

- Each column needs its own approval, tied to its exact mapping version and data, as for any new column. A copied approval does not count.
- Looking at the preview saves nothing. The first edit or approval saves in the step: the migrated recipes, and a migration record (from, earlier tool, earlier settings fingerprint, engine, time, per-column status and flags, and a full copy of the original step settings).
- Every earlier setting stays in the step unchanged, so the original definition is never lost. Saving the pipeline again keeps them.
- Each migrated recipe records where it came from (`origin`). This is not part of the mapping version, so existing approvals are unaffected.
- Earlier output files you already saved are untouched: TAL never edits files on your computer.

## 5. Flagged for manual review

A column is flagged, and says why, when the earlier settings:
- put rare answers into Other (the new harmonizer never merges by count)
- made unmatched answers blank or Other
- added a 0/1 column per race
- changed letter case
- made real answers blank
- wrote cells with several answers as one category
- wrote missing answers as words (the proposal leaves them blank until you choose)
- wrote codes for some categories but not all
- wrote into a new column with its own name, or next to the column
- could not be read, or changed the row count

## 6. Tests (run Dec 16, jsdom and node, made-up data)

| Test | Result |
|---|---|
| t_harm10 (engine: every earlier path, preview, flags, approval, new pipelines) | 34 of 34 |
| t_harm10ui (interface: tool page, approval, record, old pipeline file, new pipeline) | 21 of 21 |
| t_harm2 to t_harm7 | 37, 10, 15, 23, 47, 47 checks, 0 fails (same counts as before) |
| t_harm8, t_harm9 | 28 of 28, 58 of 58 |
| t_quant | 25 of 25 |
| t_run | 33 tools ran, 0 fails (the recode and earlier-settings runs now return a migration preview) |
| t_ui | 0 tool fails, 0 errors |
| t_lab, t_dnd, t_nav, t_list | ran, 0 errors |

Not tested in a real browser or in desktop Excel.
