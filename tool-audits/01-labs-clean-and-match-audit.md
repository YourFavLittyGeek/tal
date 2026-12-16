# Tool 1 audit: Labs: clean and match

Audit cycle 1, 2026-12-16, by Claude. Read-only: no source or test file was changed. All checks used made-up data in a scratch copy (`/tmp`), never real data. Line numbers refer to `research-toolkit/source/app/` as of this audit (same code as commit 45dc7d3 for these files).
Repro scripts (made-up data, read-only, run with Node from this folder): `01-labs-repro-checks.js`, `01-labs-repro-units.js`.

Severity: Critical = silently wrong numbers that a user would not notice; High = wrong output, crash or data loss in a normal workflow; Moderate = misleading output or a risk in less common settings; Low = cosmetic, rare or latent.
Status: **Confirmed** = reproduced with made-up data; **Code-read** = clear from the code but not run; **Potential risk** = could happen, not shown; **Recommendation** = subjective.

## 1. Purpose and existing functionality

Cleans long lab exports (one row per result: MRN, test name, value, unit, optional reference range and qualifier, date), then optionally keeps one value per patient and lab inside a window around an anchor date (per-patient dates from a second sheet, or one fixed date for all).
Two entry points share one engine (`engine.js`, `window.LabEngine`):
- The 4-step page (File, Clean, Anchor date, Results) in `ui.js` + `template.html`, opened from the sidebar item "Labs: clean and match". Extras: per-lab review list (rename, change detected lab, include/exclude, own ranges), per-lab windows, window tester, timelines, coverage chart, methods paragraph, KDIGO/peak/low/platelet fall, eGFR (CKD-EPI 2021), de-identification with key file, saved setups (recipes v3), formatted workbook, CSV, "send to TAL".
- The pipeline step `labs` (`tools-a.js` lines 13-82; old `labclean`/`labmatch` steps load into it) with a reduced option set.
Engine features: date parsing incl. Excel serials and auto day/month order; value parsing (`<`, `>`, flags, comma decimals); unit aliases + misspelling match; 45 analytes with conversion factors and plausible ranges; reference-range check; censored handling (keep, half, exclude); repeat detection; anchor matching (nearest/first/last/min/max/mean/median/all, prefer before/after, calendar days); missing-data report; window tester (suffix sums).

## 2. Files and dependencies inspected

Read in full: `engine.js` (983 lines), `ui.js` (1105), `template.html` (Labs part), `tools-a.js` 1-85, `core.js` 1-120, `app.js` sidebar/back bar/registerView parts, `build.py`, tests `source/test2.js`, `source/test_wt.js`, `t_lab.js`, `t_run.js`, `t_ui.js`.
Dependencies: `xlsxw.js` (streamed workbook writer), `reader.js` (worker reading via vendored SheetJS 0.18.5), `core.js` (`RT.addTable`, `RT.fromAoa`, `RT.dateOrder`), `app.js` (pipeline runner). `source/engine.js` and `source/app/engine.js` are identical copies (the old tests load the first).

## 3. Overall assessment

The engine is carefully built and mostly correct: every conversion factor I checked matches standard references, CKD-EPI 2021 constants are right, nearest-value matching agrees with brute force, the window tester agrees with real runs, and all 49 existing engine checks and the UI smoke runs pass. But it has one Critical unit error and four High issues that can silently change study numbers or break a pipeline: a real unit (mg/L) being "corrected" to mg/dL for creatinine and bilirubin, "<" qualifiers vanishing from the main output, several common test names mapped to the wrong lab, "exact repeat" removal deleting different same-day results, and a pipeline crash when every anchor date is kept. The page and the pipeline step also behave differently with the same data. Not safe for analysis-grade results until the Critical and High items are fixed.

## 4. Confirmed defects

### C1 (Critical, Confirmed). "mg/L" is silently read as "mg/dL" for creatinine and bilirubin (10 times too high)
- Where: `engine.js` 132-147 (`resolveUnit` misspelling match: "mgl" is 1 edit from "mgdl"), 427 (only a note, not a flag).
- Repro: row Creatinine, 10, "mg/L" (= 1.0 mg/dL) → kept as 10 mg/dL, no flag. Bilirubin 8 mg/L → 8 mg/dL. (`01-labs-repro-units.js`)
- Expected: mg/L is a real unit; convert (÷10) or flag as unrecognised. Actual: treated as a typo of mg/dL, value kept unchanged, recorded only in the Notes column (not in Flagged rows).
- Impact: creatinine 10× too high → falsely abnormal results, wrong eGFR and KDIGO stages, plausible range (0.05-80) does not catch it. Same class of risk: "nmol/L" read as µmol/L for creatinine.
- Fix: never treat a known real unit as a misspelling (check the input against the full alias list first, for every analyte); add mg/L as a convertible unit where meaningful; make every spelling match a flag that appears in Flagged rows.
- Test: unit table tests for each analyte with mg/L, g/L, mmol/L, µmol/L, nmol/L; assert either a correct conversion or exclusion, never silent pass-through.

### H1 (High, Confirmed). Pipeline step crashes with "Use every date"
- Where: `tools-a.js` 72 (`sheetOf(T, 'One row per patient')`) vs `engine.js` 898 (sheet is named "One row per anchor date" when multi = each).
- Repro: pipeline `labs` with an anchor table where a patient has 2 dates and "More than one anchor date per patient" = "Use every date" → error "Cannot read properties of null (reading 'rows')".
- Expected: one row per anchor date. Actual: step fails, pipeline stops.
- Fix: look up the first wide sheet by either name (or have `tables` return the wide sheet explicitly).
- Test: pipeline run with multi = each and multi = first/last, assert row counts.

### H2 (High, Confirmed). "<" and ">" qualifiers are dropped from the main result table
- Where: `engine.js` 919-925 (wide rows push `c.value` only); carried into `tools-a.js` 72 (pipeline output), `ui.js` 717-722 ("send to TAL" uses the first table), CSV save of the first table.
- Repro: Troponin T "<6" ng/L → "Matched values" shows 6 with qualifier "<", but "One row per patient" shows plain 6.
- Impact: with the default "analyse at the limit", a below-detection result looks like a measured 6 in the table people analyse and pass on. The methods text says censored values were analysed at the limit, but nothing in the wide table shows which ones.
- Fix: add a qualifier column per lab in the wide table (or a text cell such as "<6", with a numeric column beside it), and include it in pipeline output and sends.
- Test: wide table keeps "<" for a censored value in all outputs.

### H3 (High, Confirmed). Common test names are mapped to the wrong lab
- Where: `engine.js` 167 (BUN regex catches "urea" and "BUN/Creatinine ratio"), 173 (calcium `not` misses "free"), 188-189 (LDL/HDL catch ratios and "non-HDL"), 203-207 (`detectAnalyte` first match wins).
- Repro (`01-labs-repro-checks.js`): "BUN/Creatinine ratio" → BUN; "Non-HDL cholesterol" → HDL; "LDL/HDL ratio" → LDL; "Cholesterol/HDL ratio" → HDL; "Free calcium" 1.2 mmol/L → total Calcium 4.81 mg/dL (kept, plausible range 2-20); "Urea" 40 mg/dL → BUN 40 mg/dL (urea mg/dL ÷ 2.14 = BUN mg/dL, so 2.14× too high); "Phosphatase, alkaline", "Ionized calcium", "Creatinine clearance" not recognised (left as their own labs, no range check).
- Impact: in the pipeline step there is no review list, so these go straight into the output and can merge with the real lab (e.g. ratios averaged or picked as BUN). On the page they appear in step 2 where a user can fix them, but nothing warns.
- Fix: add `not` patterns for ratio, "/", "non-"; recognise free/ionized calcium separately; treat "urea" as its own analyte (or convert); add word-order variants ("phosphatase, alkaline"); flag any lab whose detected type came from a partial match; give the pipeline step the same lab review (or a "check these names" report).
- Test: a name table of ~50 real EHR test names with expected analytes.

### H4 (High, Confirmed). "Remove exact repeats" removes different results within 2%
- Where: `engine.js` 514-521 (`near2`: same qualifier and within 2%), 532-534 (removed as "duplicate"); label `template.html` 238 ("same patient, lab, time and value"); log and methods say "exact".
- Repro: Sodium 140, 142 and 150 for one patient on 2024-03-01 (date only), cleaning only, default settings → 142 removed as duplicate.
- Impact: on by default. Exports with dates but no times give every same-day result the same timestamp, so genuinely different repeat draws within 2% are deleted, and the methods paragraph misreports it as exact repeats.
- Fix: remove only exact matches (after unit conversion, with a tiny rounding tolerance), or make the 2% rule a separate, labelled option; report the count of each.
- Test: same-day values 140/142 kept; 140 and 140 (or 14 mmol/L vs 140 converted) removed.

### M1 (Moderate, Confirmed). A missing unit is assumed to be the standard unit and kept
- Where: `engine.js` 136 (`missing` → canonical unit), 426 (flag only).
- Repro: Glucose 5.5 with blank unit → 5.5 mg/dL kept (5.5 mmol/L = 99 mg/dL). When all rows of a lab lack units, every value is assumed mg/dL.
- Impact: plausible ranges are wide on purpose, so values in the other unit often pass. Flagged, but kept in results.
- Fix: when a value with no unit fits only the other unit's typical range, flag "unit unclear" and leave it out by default (or ask per lab on the page).
- Test: blank-unit glucose 5.5 among mg/dL values is flagged and excluded by default.

### M2 (Moderate, Code-read). Study IDs are on by default and break later merges
- Where: `template.html` 369 (`deid` checked), `engine.js` 888 (ID column becomes "Study ID"), `ui.js` 717-722.
- Impact: a user who sends the result to TAL and then uses Sheet merger with the cohort by MRN gets no matches; IDs are random per session unless the key is saved and reloaded. Privacy-friendly default, but surprising inside a toolkit where later steps join by MRN.
- Fix: decision needed (see questions). At least show a clear note on "send to TAL" when IDs are replaced.

### M3 (Moderate, Confirmed). Same-time conflict note names the wrong row
- Where: `engine.js` 762, 804.
- Repro: Potassium 4.0 (row 2) and 5.5 (row 3) at the same time, pick = highest → 5.5 from row 3 kept, note says "kept the first row in the file".
- Fix: say which row was kept and why (the rule used).

### M4 (Moderate, latent, Confirmed in engine). Engine default for several anchor dates picks the latest but says earliest
- Where: `engine.js` 603 (`multi = cfg.multi || 'first'`) vs 633 (`cfg.multi === 'first'`).
- Repro: call `E.run` without `multi`: patient with 2 anchor dates → June value used, log says "the earliest was used".
- Impact: today both callers always pass `multi`, so users are not affected; any new caller would be.
- Fix: use the local `multi` in the comparison.

### L1 (Low, Confirmed). A bare year becomes a 1905 date
- Where: `engine.js` 12-40 (`parseDate` treats a number as an Excel serial). Repro: 2024 → 1905-07-16. Two-digit years 00-49 read as 2000s.
- Fix: treat 1900-2100 integers in a date column as "year only, unreadable", flag.

### L2 (Low, Confirmed). Creatinine in mmol/L is converted as if µmol/L, then excluded
- Where: same misspelling match as C1. Repro: 0.09 mmol/L → 0.001 mg/dL → excluded as outside range (flagged, data lost rather than converted).

### L3 (Low, Code-read). Stale wording
- `app.js` 1256 back bar mentions a pipeline step "Match labs to anchor date" that no longer exists (it is now "Labs: clean and match").

## 5. Scientific and statistical concerns

- Verified against standard references (by reading): HbA1c IFCC→NGSP 0.09148×+2.152; Hb g/L ÷10 and mmol/L ×1.611; creatinine ÷88.4; BUN mmol/L ×2.801; glucose ×18.016; calcium ×4.008 (mmol/L) and ×2.004 (mEq/L); magnesium ×2.431/1.215; phosphate ×3.097; bilirubin ÷17.1; µkat/L ×60; lactate ÷9.008; NT-proBNP pmol/L ×8.457; BNP ×3.47; cholesterol ×38.67, triglycerides ×88.57; CRP mg/dL ×10; ferritin pmol/L ÷2.247; free T4 pmol/L ÷12.87; CKD-EPI 2021 (κ 0.7/0.9, α −0.241/−0.302, 142, 0.9938^age, ×1.012 female). Software tests alone do not validate these; they agree with the published factors.
- KDIGO staging (Moderate, Code-read, `engine.js` 779-796): the baseline is the matched value, which can be after the anchor (nearest within the window); follow-up is counted from the anchor, not from the baseline; points before the baseline enter the 7-day ratio. KDIGO baseline is usually the pre-event value. Results can differ from a standard definition; the methods text does not say how the baseline was chosen. Option off by default and not in the pipeline step.
- eGFR from a static age column if no birth date (Low): age at result date is approximated.
- eGFR unit alias "ml/min" (`engine.js` 93) accepts creatinine clearance units as eGFR (Potential risk).
- Plausible ranges are deliberately wide (they catch impossible values, not unit errors); this is why C1, H3 and M1 pass silently. Several ranges are marked "Judgement" in their source note.
- "Analyse at the limit" for censored values is the default; with H2 the analysed table hides which values were censored.

## 6. Data-integrity risks

- C1, H2, H3, H4, M1 above change values or drop rows silently or near-silently.
- Inputs are never modified: results are new tables; re-running restores. But "send to TAL" adds a table named "Labs · One row per patient" each time (no overwrite check observed in code; Potential risk of duplicates).
- With study IDs on, the ID key exists only in memory until saved; closing the page loses the link (by design, but easy to miss).
- Two copies of `engine.js` (`source/` and `source/app/`) must be kept identical; a fix in one only would make tests pass on the wrong copy (Potential risk).

## 7. UI/UX problems

- Label "Remove exact repeats" does not match behaviour (H4).
- The page runs the whole engine on the main thread (`ui.js` 474) and re-runs 400 ms after every change for files up to 40,000 rows (`ui.js` 433); larger files must be run by hand and freeze the page while running (Potential risk on slow computers; reading is already in a worker).
- No warning when a lab name was matched only partially (H3).
- Notes vs Flags: unit spelling corrections appear only in Notes, not in Flagged rows (C1).
- Recommendation: show the qualifier in the results preview, and show which unit was assumed per lab in step 2.

## 8. Integration problems

- H1 pipeline crash with every anchor date.
- The pipeline step and the page differ with the same data: the step has no lab review list, no conflict setting, no calendar-day option, no per-lab windows, no extras/eGFR, and no de-identification, and it always auto-detects labs. Same file can give different results by route.
- `sendTal` converts dates to text (yyyy-mm-dd) before adding the table; downstream tools re-parse them (works in the smoke test; Potential risk for time-of-day data).
- `build.py` in the channel folder still hard-codes `/home/user/app/` (the GitHub copy is portable). Not Labs-specific; noted because the scratch build needed a path change.

## 9. Test coverage assessment

What I ran (scratch copy only, made-up data):
- `node source/test2.js` → all ~40 checks ok (eGFR, units, ranges, nearest vs brute force, windows, missing reasons, duplicates, censored half), 200k rows × 5000 anchors in 2.6 s.
- `node source/test_wt.js` → all 9 checks ok.
- `node source/app/t_run.js` → 33 tool runs ok, 0 fails (includes labclean, labmatch, labs with defaults).
- After installing jsdom 24 in `/tmp` and building a scratch `index.html` with a copy of `build.py` pointed at the scratch folder: `t_lab.js` (runs, 0 errors, no assertions), `t_ui.js` (0 errors, tool fails 0), `t_nav.js` (ok).
- My repro scripts `01-labs-repro-checks.js`, `01-labs-repro-units.js`.
Gaps: no test covers mg/L or other near-miss real units (C1); qualifier in the wide table (H2); pipeline with multi = each (H1); ratio/non-HDL/free calcium names (H3); 2% near-repeat removal (H4); blank-unit values in the other unit (M1); conflict note text (M3); engine default multi (M4); KDIGO baseline choice. `t_lab.js` prints values but asserts nothing. `t_run.js` checks only that tools don't crash on one sample. Engine tests live outside the app folder and load the duplicate `engine.js`.

## 10. Prioritized repair plan (nothing done yet; each needs your approval)

1. C1: stop treating real units as misspellings; add mg/L conversions; make spelling matches flags. Test: unit table per analyte.
2. H2: keep qualifiers in the wide table and every export. Test: "<6" survives to pipeline, CSV and send.
3. H1: find the wide sheet by either name in the pipeline step. Test: multi = each.
4. H3: fix name patterns (ratios, non-HDL, free/ionized calcium, urea, word order) and report partial matches; give the pipeline step a name check report. Test: name table.
5. H4: make repeat removal exact; offer the 2% rule as its own labelled option if wanted. Test: 140/142 kept.
6. M1: flag and leave out values whose blank unit is unclear. Test: glucose 5.5 blank.
7. M3, M4, L1, L2, L3: wording and small logic fixes with tests.
8. M2 and KDIGO baseline: only after your decision (questions below).
Each fix limited to `engine.js`, `tools-a.js` lines 13-82, `ui.js`/`template.html` Labs parts, plus new tests; no shared infrastructure, no other tool.

## 11. Expected compatibility effects

- C1, H3, H4, M1 change numbers on rerun of saved setups (more values flagged or excluded, some converted, fewer rows removed); results from earlier runs would not match. A note in the methods text and change log would be needed.
- H2 adds columns to the wide table; pipelines or scripts that pick columns by position would shift (by name is unaffected).
- H1 only turns a crash into output.
- Recipes v3 keep loading; no format change planned unless you choose new options.

## 12. Questions requiring your decision

1. Which fixes do you approve (all of 1-7, or a subset)?
2. Repeats: exact-only removal, or keep a separate "near repeats within 2%" option (off by default)?
3. Censored values in the wide table: one text cell ("<6") or a numeric column plus a qualifier column per lab?
4. Study IDs: keep on by default, or off by default inside TAL (on in the standalone lab cleaner)?
5. KDIGO baseline: require a value before the anchor (most common in studies), or keep the matched value and state it in the methods text?
6. Should the pipeline step get the page's missing options (lab review, conflict, calendar days, per-lab windows), or stay simpler with a clear "differences" note?
