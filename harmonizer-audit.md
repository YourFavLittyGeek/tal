# TAL Code Harmonizer: baseline audit

Date: Dec 16. Scope: the Category harmonizer in TAL as published in version 1797380614-9253.
Files audited (copies of the audited state are kept as `/tmp/*.before.js` in the build machine during this work):

- `source/app/harmon.js` (1026 lines): engine (profiling, grouping, lists, missing values, ranges, recipes).
- `source/app/tools-a.js` (661 lines): the `harmonize` tool (lines 443 to 540) that writes the output table, code book and change log.
- `source/app/app.js` (1221 lines): the review interface (Categories, Codes, Review steps, approve, undo).
- Tests: `t_harm2.js` to `t_harm7.js`, `t_run.js`, `t_ui.js`.

The repository folder `research-toolkit/` is not a git working copy on this machine (`git status` reports "not a git repository"), so no branch was switched and nothing was committed or pushed. The GitHub copy (YourFavLittyGeek/tal) was not touched.

Line numbers below refer to the audited state.

## A. Suggestions, preview and approval

| # | Finding | Where | Severity |
|---|---|---|---|
| A1 | The tool transforms every chosen column on every run, approved or not. Approval is only a boolean `approved` stored in the recipe and printed in the log; nothing in the engine checks it. | `tools-a.js` 486 to 516 (loop over `cols`, `vals` written at 512); `harmon.js` 518, 704, 952 (`approved: !!…`) | Critical |
| A2 | Approval is not tied to a mapping version. The flag survives as long as the interface remembers to clear it (`app.js` 563). Any code path that edits a recipe without going through `hEdit` (a pipeline file edited by hand, a recipe file loaded with `"approved": true`) keeps the flag. | `app.js` 554 to 566, 961 | Critical |
| A3 | Approval is not tied to the data. A recipe approved on one table is reported "approved" on any table with a column of the same name, including in a pipeline rerun on new data. | `tools-a.js` 488 (`recs[col]` by name only) | Critical |
| A4 | Preview and execution are the same code path, so there is no "preview only" state; the result table is the transformed table. Source data itself is not mutated (`RT.copy`, line 471), which is correct. | `tools-a.js` 471 | High |
| A5 | Approval can be given while entries remain unsorted or unconfirmed (only duplicate codes block it). | `app.js` 528, 961 | High |

## B. Numeric ranges and quantiles

| # | Finding | Where | Severity |
|---|---|---|---|
| B1 | Each distinct number is pushed into the working list at most 1000 times, so quantile cut points are computed on a distorted sample whenever any value repeats more than 1000 times. Example (reproduced in `t_harm8.js`): the values 1, 2, 3, 4 and 5 with 3000, 1, 1, 1 and 2500 rows. The true median is 1; the capped list (1000, 1, 1, 1, 1000 entries) gives a median of 3, so the quarter cuts come out as 3 and 5 instead of 5 alone. | `harmon.js` 880 | Critical |
| B2 | The displayed range uses only the first 100,000 entries of that capped list, so min and max can be wrong on large columns. | `harmon.js` 892 | High |
| B3 | The automatic preset (age, BMI, quarters) looks at the first 5000 entries only to decide the value range. | `harmon.js` 842 | Medium |
| B4 | Quantile cut points are rounded to a "nice" number (`niceRound`) without saying so, which moves the cut away from the quantile. | `harmon.js` 828 to 829 | Medium |
| B5 | Values written with `<` or `>` are silently turned into numbers just below or above the limit (`<5` becomes 4.999999999) and binned as if measured. | `harmon.js` 813 to 815 | Medium |
| B6 | The quantile convention is not documented; ties at a cut point always go to the upper group (`v >= cut`), also not documented. | `harmon.js` 818, 889 | Low |

## C. Coded output

| # | Finding | Where | Severity |
|---|---|---|---|
| C1 | In code output, a category without a code writes its name, so one column mixes numbers and words. | `tools-a.js` 503 (`c == null ? g.name : c`) | Critical |
| C2 | Unsorted entries ("Not sorted yet", "Not a number") are written as typed in both name and code output, so unharmonized text sits next to harmonized categories without any decision by the user. | `tools-a.js` 498 to 503, 509 | Critical |
| C3 | Codes that mix numbers and letters (for example 1, 2, X) produce a column of mixed types; nothing warns. | `harmon.js` 692; `tools-a.js` 497 | High |
| C4 | Missing written by name in code output (`missingOut: 'name'`) puts text into a numeric code column. | `tools-a.js` 503 | Medium |
| C5 | A multi-answer cell with no "more than one" label writes codes joined with "; " into a code column (text in a code column). | `tools-a.js` 503 | Medium |

## D. Matching and suggestions

| # | Finding | Where | Severity |
|---|---|---|---|
| D1 | Ready-made list matches (`how: 'rule'`) are applied without confirmation and are not counted as "to check". This includes race and ethnicity rules. | `harmon.js` 779, 789 (`CHECK` has typo, abbrev, contains only) | High |
| D2 | Word order is ignored when grouping (`H.fingerprint` sorts words), and such matches are labelled "Same words" with no confirmation. "Not current" and "Current not" become one group. | `harmon.js` 11, 284 to 286, 778 | High |
| D3 | When an entry fits two categories equally, it silently drops to the pile with no reason shown. | `harmon.js` 781, 790 | Medium |
| D4 | No match level is shown per entry beyond a short "How" label; there is no distinction between exact, normalized, list, close spelling, ambiguous and unmapped. | `tools-a.js` 445 (`GHOW`) | Medium |
| D5 | Fuzzy matching itself is careful (edit distance limits by word length, short-word and number guards) and gives no numeric score, which is correct. Kept. | `harmon.js` 32, 246 to 262 | Note |

## E. Missing values

| # | Finding | Where | Severity |
|---|---|---|---|
| E1 | By default all missing entries go into one "Missing" group; kinds are only kept apart when the user ticks a box. | `harmon.js` 952, 963 | High |
| E2 | Only four kinds exist (Unknown, Declined, Not recorded, Blank). Not available, not applicable, not assessed and spaces-only are folded into others; `N/A` is called "not recorded" though it often means not applicable. | `harmon.js` 545 to 558 | High |
| E3 | A cell of spaces only is counted as empty, so "spaces only" cannot be told apart. | `harmon.js` 590, 609, 852 | Medium |
| E4 | The rule that put each value into missing is kept per value (`how`), but the log shows it only as "Missing" or "Not stated". | `tools-a.js` 445, 523 | Low |
| E5 | Missing is never turned into a negative answer or zero by the harmonizer itself: missing entries are removed before any list or rule runs (`groupWords`, line 625). Kept. | `harmon.js` 625 | Note |

## F. Integer versus categorical

| # | Finding | Where | Severity |
|---|---|---|---|
| F1 | A column of up to 12 distinct whole numbers is read as categories (each number its own group) by default. That is right for codes, wrong for counts such as number of children or pack-years rounded. | `harmon.js` 596, 646 to 647, 948 | High |
| F2 | In name output, number codes are written back as text ("1"), changing the column type. | `tools-a.js` 502 | Medium |

## G. Several answers per cell

| # | Finding | Where | Severity |
|---|---|---|---|
| G1 | A cell where one part is recognised and another is not is written as typed with no explicit policy. | `tools-a.js` 497 to 499 | High |
| G2 | Repeats ("White; White"), empty parts ("White;;Asian") and spaces are handled correctly (set of categories, `splitCell` trims and drops empty parts). A missing part next to a known part is dropped silently. | `harmon.js` 795; `tools-a.js` 497 | Medium |

## H. Race and ethnicity

| # | Finding | Where | Severity |
|---|---|---|---|
| H1 | Race is inferred from nationality, country, language and geography: "Indian", "Chinese", "Nigerian", "Irish", "European", "Arab", "Persian" and similar words are mapped to race categories automatically. | `harmon.js` 106 to 110 | Critical |
| H2 | Ethnicity is inferred from nationality and language ("Mexican", "Cuban", "Spanish", "Colombian"). | `harmon.js` 98 | High |
| H3 | The standards used (1997 and 2024 federal standards) are named, which is good, but list matches need no confirmation (see D1). | `harmon.js` 102 to 117 | High |

## Testing

| # | Finding | Where |
|---|---|---|
| T1 | `ok(true, 'undo runs')` always passes. | `t_harm6.js` 104 |
| T2 | `ok(!/P\d{4}/.test(json) \|\| true, …)` always passes. | `t_harm3.js` 35 |
| T3 | No test checks that undo restores the exact prior recipe, that a pipeline gives the same table as the standalone tool, or that unapproved columns stay unchanged. | all |
| T4 | No test compares quantiles to an independent reference. | all |

## What is sound and kept

- The source table is copied, never modified (`RT.copy`).
- Recipes are plain JSON, tidied on read (`H.tidyRecipe`), and older recipe and mapping files still load.
- Fuzzy grouping is conservative and shows no invented scores.
- Number codes are never guessed.
- Everything runs in the browser; nothing is uploaded.

## Architecture proposal (Phase II)

The harmonizer keeps its two existing modules and gains one new module. No heavy dependency is added; every module runs in node for tests and in the browser.

| Module | Where | Status |
|---|---|---|
| Profiler | `harmon.js` `profileColumn` | Modified: recommends a reading with a reason; low-count whole numbers are no longer read as categories by default. |
| Normalizer | `harmon.js` `norm`, `clean`, `fingerprint` | Kept. |
| Mapper | `harmon.js` `groupWords`, `cluster`, `categorize`, `sortOne` | Modified: word-order matches and ready-made list matches become suggestions; ambiguous entries keep their candidates and reason. |
| Classifier (lists and rules) | `harmon.js` `KINDS`, `LISTS` | Modified: race and ethnicity rules keep only category terms of the standards. |
| Missing-value engine | `harmon.js` `missingKind`, `missType`, `splitMiss` | Modified: eight kinds, kept apart by default for new columns, spaces-only detected, reason kept per value. |
| Numeric engine | new `harmcore.js` `wquantile`, used by `harmon.js` `suggestCuts`, `binColumn` | Replaced: exact weighted quantiles over all rows, documented convention, exact range. |
| Coding engine | new `harmcore.js` `transform` | Moved out of `tools-a.js`: one function turns a column into output values; no mixed types. |
| Validator | new `harmcore.js` `validate` | New: blocking errors and warnings. |
| Approval and provenance controller | new `harmcore.js` `mappingVersion`, `dataPrint`, `approve`, `approvalState` | New: approval tied to mapping version, resolved mapping and data fingerprint. |
| Deterministic transformation engine | new `harmcore.js` `execute` | New: refuses to run without a valid, current approval; checks row counts after running. |
| Tool and exports | `tools-a.js` `harmonize` | Modified: applies only approved columns, adds validation, missingness, transformation log, data dictionary and reproducibility sheets. |
| Interface | `app.js` | Modified: approval state, validation list, match level per entry, decisions for unmapped entries, redo, version history. |
