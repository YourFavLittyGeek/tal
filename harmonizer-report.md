# TAL Code Harmonizer: correction and rebuild report

Date: Dec 16, 2026. App version published: 1797383988-4315 (https://claude.ai/artifact/QN6iMXm2hm3DVjmccBhumR).
Offline copy: `research-toolkit/TAL-offline.html`. Sources: `research-toolkit/source/app/`. Baseline audit: `harmonizer-audit.md`.
Test outputs: `research-toolkit/test-results/`.

All data used in development and testing was made up. Nothing was committed, pushed or uploaded anywhere; the
`research-toolkit` folder is not a git working copy on this machine, so no branch was touched. All processing stays in the browser.

## 1. Summary of problems found

The baseline audit (`harmonizer-audit.md`) lists 30 findings with file and line references. The ones that mattered most:

- Approval was a flag that nothing checked. Every chosen column was transformed whether approved or not, and the flag was not tied to the mapping, the data or the column (A1 to A3, A5).
- Quantile ranges were computed on a list where each value was copied at most 1000 times, so cut points were wrong whenever a value repeated more often (B1, B2), and cuts were silently rounded (B4).
- In code output, a category with no code wrote its name, so one column could mix numbers and words; unsorted text could reach the result column (C1 to C3).
- Close spellings and ready-made-list matches were applied as if certain (D).
- All missing values were one group; a blank, "Unknown" and "Declined" were not kept apart (E).
- Whole numbers with few values were read as categories without asking (F).
- A cell with several answers where one part was unknown was counted as if fully known (G).
- Race lists could take a nationality ("Nigerian") into a race category (H).
- Two tests could never fail (`ok(true, 'undo runs')`, a check ending in `|| true`) (T1).

The defect test `t_harm8.js` reproduced these on the old build: **1 of 19 checks passed, 18 failed** (`test-results/t_harm8.before.txt`).
On the new build: **28 of 28 checks passed** (`test-results/t_harm8.txt`; 9 checks were added while fixing).

## 2. Architecture

| Module | Where | What it does |
|---|---|---|
| Profiler | `harmon.js` `profileColumn`, `typeAdvice` | Describes a column; recommends a reading (words, several answers, numbers, dates, or keep) with the reason. Never decides for whole numbers with few values. |
| Normalizer | `harmon.js` `clean`, `norm`, `fingerprint`, missing kinds | Case, spaces, punctuation, word order; detects the 9 missing kinds. |
| Mapper / matcher | `harmon.js` `categorize`, `sortOne` | Exact, then normalized, then word order, ready-made list, contains, short form, close spelling; ties become "ambiguous"; the rest is "not sorted yet". |
| Classifier | `harmcore.js` `classify` | Per cell: categories, a missing kind, or the unsorted pile (with the multi-answer policy). |
| Numeric engine | `harmon.js` `wquantile`, `suggestCuts` | Exact type 7 quantiles over value counts; ranges closed at the bottom. |
| Missing engine | `harmon.js` `MISS_TYPES`, `missTypeWhy` | Keeps each kind apart with why it was given that kind. |
| Coding engine | `harmcore.js` `transform`, `codeOf` | Writes names, codes, both, 0/1 columns, or a separate column for unsorted text. Numbers stay numbers. |
| Validator | `harmcore.js` `validate` | 13 blocking errors and 11 warnings (list in section 7). |
| Approval and provenance | `harmcore.js` `mappingVersion`, `dataPrint`, `mapPrint`, `stateOf`, `approvalRecord`, `approve`, `recordEdit` | Ties approval to one mapping version, one table and one column; keeps a version history. |
| Deterministic transformation | `harmcore.js` `run`, `execute`, `preview` | Writes output only when the approval is current and valid, then checks the result again before writing. |

The tool (`tools-a.js`, harmonize) and the interface (`app.js`) call the engine; neither can write output by itself.

## 3. Files changed

- `harmon.js`: missing kinds, match reasons, confirmation set, race origin safeguard, exact quantiles, censored values, type advice, multi-answer policy, recipe fields (pile decision, version, history, approval), merged categories keep their suggestions as suggestions (`also`).
- `harmcore.js` (new): the engine above.
- `tools-a.js`: harmonize run loop rebuilt on the engine; new exports.
- `app.js`, `app.css`: approval state banner, validation panel, decisions for unsorted entries and partial multi-answers, per-entry Confirm, version history with Bring back, Redo, kind-based missing codes.
- `build.py`: includes `harmcore.js`.
- Tests: `t_harm2.js` to `t_harm7.js` updated to the approval workflow; `t_harm8.js`, `t_harm9.js`, `t_quant.js`, `t_quant_ref.py`, `quant_ref.json`, `t_perf.js` new.

## 4. Corrections made (by audit finding)

- A1 to A5: output is written only for a column whose approval is current. Approval stores the mapping version, data fingerprint, mapping fingerprint, column, rows, time, engine and validation result. Approval is refused while there are blocking errors.
- B1 to B6: exact weighted quantiles, no cap, no rounding beyond 10 decimals; dropped duplicate cuts are counted; `<5` and `>100` are marked as limits and need confirming.
- C1 to C5: a category without a code blocks approval; letters mixed with numbers block approval; unsorted text never reaches the result column.
- D: every guessed match carries its reason and needs confirming; ties are "ambiguous"; no scores are shown.
- E: 9 missing kinds kept apart by default, each with its own code; missing never becomes an answer.
- F: whole numbers with few different values are left unchanged until the user chooses words or numbers.
- G: several answers per cell with an unknown part: the whole cell waits (default) or the known parts are used and the unknown part is listed.
- H: a nationality, country or language is never put into a race; with a race list it waits with the reason.
- T1: the two always-true checks were replaced with real comparisons (undo restores the exact earlier recipes and table).

## 5. Workflow

Per column: 1 Categories (TAL's suggestion, a ready-made list, spelling groups or your own list), 2 Codes, 3 Review.
Review shows the state (not approved, approved, changed since approval, approved on other data, fails checks), a preview count,
errors apart from warnings, the decisions for unsorted entries, and **Approve this version**, which is the only way to make a column run.
Any edit after approval marks the column "changed since approval" and it is left unchanged until approved again. Each column needs its own approval.

Exports on each run: harmonized table, Code book, Change log (only what was written), Mapping dictionary (every mapping with Applied or Not applied),
Missingness report, Data dictionary, Validation report, Transformation log, Reproducibility, and the recipe file.

## 6. Statistics and the quantile convention

Quantiles are Hyndman and Fan type 7 (the default in R, NumPy and Excel's PERCENTILE.INC), computed on value counts, so no row is dropped or capped.
Cut points are rounded to 10 decimals only to drop floating-point noise. A cut equal to the lowest value, or to another cut, is dropped and reported.
Ranges are closed at the bottom: a value equal to a cut goes to the upper range. Missing and non-numbers are left out of the calculation and shown as missing.
Checked against NumPy 2.5.3 and Python `statistics.quantiles(method='inclusive')` on 13 made-up cases, including 5,005 rows with one value repeated 5,000 times, a constant column, n = 1 and 2, negative and extreme values and 20,000 skewed values: all matched (`t_quant.js`, 25 of 25).

## 7. Approval design

States: none, legacy (an old approved flag with no record), edited, otherdata, changed, invalid, current. Only current runs.
Blocking errors: rows, twice, lost, unconfirmed, unsorted, pilewhy, nocode, dupcode, mixed, multicode, missconv, cuts, determinism.
Warnings: excluded, separate, missname, missnamecode, partial, partialmiss, emptybins, collapsed, outside, ref, norows.
The mapping version covers the recipe and the settings that change the result (spelling setting, 99/999 setting). The data fingerprint covers every value and its count.
After writing, the engine checks the row count and that the result matches the approved mapping; if not, nothing is written and the log says so.

## 8. Tests run (exact commands, run on Dec 16 in node 22 with jsdom; no real browser)

| Command | Result |
|---|---|
| `node t_harm8.js` on the old build | 1 of 19 passed, 18 failed (defects reproduced) |
| `node t_harm8.js` | 28 of 28 passed |
| `node t_harm9.js` | 58 of 58 passed (approval rules 1 to 9, versions, matching cases, exports, pipeline = standalone) |
| `python3 t_quant_ref.py && node t_quant.js` | 25 of 25 passed |
| `node t_harm2.js` | 37 checks, 0 failed |
| `node t_harm3.js` | 10 checks, 0 failed |
| `node t_harm4.js` | 15 checks, 0 failed |
| `node t_harm5.js` | 23 checks, 0 failed |
| `node t_harm6.js` | 47 checks, 0 failed |
| `node t_harm7.js` | 47 checks, 0 failed |
| `node t_run.js` | 33 tools ran, 0 failed |
| `node t_ui.js` | 27 ok, 0 failed |
| `node t_lab.js`, `node t_dnd.js`, `node t_nav.js`, `node t_list.js` | ran with no errors (these print results; they have few pass or fail checks) |
| `node --expose-gc t_perf.js` | see section 10 |

**Not run or not passing:**
- `t_harm.js` (the first harmonizer test) fails on its first step because it expects a "Column profile" export removed in an earlier rebuild. It failed the same way before this work (checked on the old build). It is obsolete, not a new failure.
- No test ran in a real browser (Chrome, Safari, Edge) or on Windows desktop Excel files; jsdom only.
- `t_harm9.js`, `t_quant.js` and `t_perf.js` cannot run on the old build (the engine file did not exist), so their "before" result is not available; the before and after evidence is `t_harm8.js`.

The approval rules 1 to 9 (`t_harm9.js`): suggestions and preview leave the source unchanged; unapproved, legacy-flagged and hand-forged approvals on invalid mappings do not run; rename, output change and spelling-setting change invalidate approval; one changed cell or another column name prevents reuse; the run equals the approved preview and repeats identically; a forced failure leaves the input and the column unchanged and is logged as not applied; the transformation log names the version, data and time that ran, and the change log lists only what was written.

## 9. Limitations

- Not opened in a real browser; layout and touch behaviour are checked only by the jsdom tests and earlier screenshots.
- Matching lists (ready-made lists, synonyms) are small starter sets; they suggest, and every suggestion needs confirming.
- The validator checks consistency, not meaning: it cannot tell whether a category choice is scientifically right.
- This is not validated software for clinical or regulatory use.
- Recipe files hold the raw spellings and now earlier versions in their history: check that no value identifies a person before sharing one.

## 10. Performance (made-up data, node, one column grouped and approved, then the whole tool on 2 approved columns)

| Rows | Group | Approve | Run | Whole tool | Heap after |
|---|---|---|---|---|---|
| 10,000 | 40 ms | 28 ms | 18 ms | 98 ms | 27 MB |
| 100,000 | 43 ms | 136 ms | 83 ms | 670 ms | 138 MB |
| 500,000 | 137 ms | 537 ms | 393 ms | 3.3 s | 277 MB |

Heap was read between steps, so short peaks inside a step are not captured. Browser timings will differ.

## 11. Compatibility changes (decisions made under the spec, please check)

1. Columns that were "approved" in earlier versions have no approval record, so they now show "Approved in an earlier version" and are left unchanged until approved again.
2. Loading a recipe file or a kept recipe removes its approval: it must be previewed and approved on the current table.
3. A saved pipeline re-run on different data leaves harmonized columns unchanged until approved again; on the same data it runs.
4. Missing kinds are kept apart by default for new columns; older recipes with one Missing group keep it.
5. In code output, every category needs a code before approval (it used to write the name).
6. Recipe files now carry each column's version history and approval (with the engine name); older files still load.

**Decided Dec 16 (Option 1, require approval):** pipelines saved with the first harmonizer's settings (before Dec 15) no longer run that engine. They show a migration preview and each column needs approval. Details in `legacy-migration-report.md`.

~~Open decision: pipelines saved before Dec 15 still run the old engine without approval.~~ [Edit: closed by the Dec 16 migration.]

## 12. Independent review notes

- Reviewed the engine against each spec rule with a test that fails when the rule is broken (the forged-approval and forced-failure tests are the strongest).
- Found and fixed during review: merging a category used to send its suggested entries to "Not sorted yet"; they now follow it and still need confirming. The duplicate-code warning now names the code. The change log used to list mappings of unapproved columns; they moved to the Mapping dictionary marked Not applied.
- Weak spots left: approval regroups the column twice (fine to 500,000 rows here); the multi-answer partial policy is tested on small data only.

Privacy: please check with Mayo IT before using real patient data in TAL.
