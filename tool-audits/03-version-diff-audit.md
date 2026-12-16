# Tool 3 audit: Version diff

Audit date: Dec 16, 2026. Read-only: no code or tests were changed in this cycle (`diff -rq` of a scratch copy against `source/app` is empty).
All checks used made-up data. Reproduction script: `tool-audits/03-version-diff-repro.js` (run `node 03-version-diff-repro.js <path to source/app>`). Its output is saved in `test-results/03-version-diff-repro.txt`.

## 1. Purpose

Version diff compares two pulls of the same export, the "New version" (input `main`) and the "Old version" (input `other`). It lists every added row, removed row and changed cell, matched by one or more key columns. The output table has the columns Row key, Change, Column, Old value and New value. The report has tiles, a bar chart of changed cells per column, and notes about new or missing columns and repeated keys.

Settings:
- `keys`, "Columns that identify a row" (type `cols`, guessed from MRN-like names). Help text: "For one row per patient, the MRN. For long data, add the date and lab or code."
- `tol`, "Ignore number differences smaller than" (default 0).

## 2. Files and lines

| File | Lines | What |
|---|---|---|
| `source/app/tools-a.js` | 177–208 | The whole tool |
| `source/app/tools-a.js` | 183 | Falls back to the first column when no key is left |
| `source/app/tools-a.js` | 184–185 | Checks keys in the old version only |
| `source/app/tools-a.js` | 186 | Row key: lower-cased values joined with `" \| "` |
| `source/app/tools-a.js` | 188 | Maps by key; a repeated key keeps the last row |
| `source/app/tools-a.js` | 194–195 | Cell comparison: number if both parse, else trimmed text |
| `source/app/tools-a.js` | 200 | Removed rows |
| `source/app/tools-a.js` | 206 | Notes (repeats counted in the new version only) |
| `source/app/core.js` | 119–134, line 127 | `RT.resolve` silently drops saved `cols` names that are not in the table |
| `source/app/app.js` | 277 | Sample defaults: Cohort v1 as New, Cohort v2 as Old |
| `source/app/t_run.js` | 9 | The only test: a smoke run with no checks on the result |

## 3. Overall assessment

The tool works for the simple case: one row per patient, the same ID format and the same key columns in both files. On the sample it gives the right answer.

It is not safe yet for long data (labs, visits, codes) or for files whose formats drift between pulls. In those cases it can report a wrong change, or miss a real one, and say nothing. The main causes are listed below:
- repeated keys
- silent key fallbacks
- blank keys
- numeric parsing of code-like text

None of these touch the original tables: the tool only reads them. The risk is to the conclusions someone draws from the change list.

## 4. Confirmed defects

Severity scale: Critical = wrong result with no sign; High = wrong or missing changes in common situations; Moderate = misleading but visible, or limited to some data; Low = cosmetic or edge case.

### D1. Repeated keys: rows are lost and changes are misreported (High)
- Where: `tools-a.js:188`.
- What happens: each map keeps only the last row per key.
  - In the new version, an extra row is reported as a change to the existing row.
  - In the old version, extra rows disappear without any note. Only repeats in the new version are counted (line 206).
- Repro (check 1): with keys MRN+Lab, old has MRN 2 twice (Na 138, Na 150) and new has MRN 1 twice (Na 140, Na 141).
  - The result is one line, "1 | na Changed Value 140 → 141".
  - The new 141 row is not reported as added, and the removed 138 row is not reported at all.
- Proposed fix:
  - Detect repeated keys in both versions.
  - Under a stated policy, compare the repeated rows as a group, matching identical rows first, then reporting leftovers as added or removed.
  - Or stop with a clear message naming the repeated keys and suggesting another key column.
  - List repeated keys in an extra sheet.

### D2. A key column missing from the new version is silently dropped (High)
- Where: `core.js:127` (shared `cols` filter), `tools-a.js:184–185` (checks the old version only).
- What happens: if the saved key includes a column that the new version lacks, the column is removed from the key with no message. The diff then runs on fewer keys.
- Repro (check 2): keys MRN+Visit, where the new version has no Visit column. Visits collapse, and the result is a wrong "Changed mRS 3 → 4".
- Proposed fix: in this tool only, keep the chosen names and stop with "Column X (key) is not in the new version. Choose it again." This uses the `strictCols` approach already in place for the Sheet merger, extended to `cols` for this tool. Check both versions.

### D3. No usable key falls back to the first column without saying so (High)
- Where: `tools-a.js:183`.
- What happens: if no key is chosen or guessed (or every saved key was dropped by D2), the first column is used. Nothing tells the user.
- Repro (check 3): keys that are in neither table still produce a "Changed" result keyed on the first column.
- Proposed fix: require a key. If one is guessed, name it in a note ("Rows matched by MRN").

### D4. Blank keys collapse into one row (High)
- Where: `tools-a.js:186–188`.
- What happens: all rows with a blank key share the key "", so only one of them is compared. It is matched against whichever blank row in the old version came last.
- Repro (check 4): two blank-ID rows in each version give one comparison, "· Changed Age 60 → 61", and the other rows are lost.
- Proposed fix: never match blank keys. Count them in a tile and list them, as the Sheet merger now does.

### D5. Code-like text compared as numbers hides real changes (High)
- Where: `tools-a.js:194–195`.
- What happens: when both values parse as numbers, they are compared as numbers. ZIP "02134" → "2134" and ICD "250.00" → "250.0" count as the same, so the loss of a leading zero or a code change is not reported. MRN-like value columns behave the same way.
- Repro (check 7): only the TRUE → true change is reported; the ZIP and ICD changes are not.
- Proposed fix:
  - Compare as numbers only when both cells are true numbers (number type, or numeric text without leading zeros).
  - Otherwise compare text exactly.
  - The tolerance applies only to numeric comparisons.

### D6. ID case is ignored, which conflicts with your merger rule 2 (Moderate)
- Where: `tools-a.js:186` (`RT.lc`).
- What happens:
  - "ab12" and "AB12" are treated as the same row.
  - Leading zeros are already kept: "00123" and 123 show as Removed and Added, which fits your rule 1.
- Repro: check 5.
- Proposed fix: apply the merger's ID rules to keys. Keep case and leading zeros, turn only `123.0` into `123`, and trim spaces.

### D7. A date key in another format shows up as removed and added (Moderate)
- Where: `tools-a.js:186`.
- What happens: "2024-01-05" and "1/5/2024" are treated as different keys. An Excel file read in TAL gives ISO text while a CSV keeps the typed form, so two pulls of the same export in different formats show every long row as removed and re-added.
- Repro: check 6.
- Proposed fix: for date-like key columns, compare by calendar day (date only) or minute (date and time), with the same ambiguity flag the merger uses for date-only vs datetime.

### D8. A date value in another format is reported as changed (Moderate)
- Where: `tools-a.js:195`.
- Repro (check 11): "2023-12-01" vs "12/1/2023" in a Dx date column is reported as Changed.
- Proposed fix: compare date-like value columns as dates. Either show both forms with a "same date, other format" label, or leave the pair out and count it in a note. Which one is your choice (Q3).

### D9. The output shows keys lower-cased and joined, and no values for added or removed rows (Moderate)
- Where: `tools-a.js:186`, `:191`, `:200`.
- What happens: the Row key shows "p | q | r", lower-cased and joined, not the original values in separate columns. Added and removed rows show no values, so you can't see what a removed row held without going back to the file.
- Repro: checks 9 and 12.
- Proposed fix: give one column per key with the original values. For added and removed rows, show the row's values, either in the change list or in an extra "Added and removed rows" sheet.

### D10. In a pipeline, the next step gets the change list, not the data (Moderate)
- Where: `tools-a.js:203` (returns the change table).
- What happens: a step after Version diff receives the columns Row key, Change, Column, Old value and New value, not the new data. This is reasonable for a reporting step but surprising mid-pipeline, and nothing says so.
- Repro: check 13.
- Proposed fix: either mark the tool as an end step (a note in the pipeline builder), or pass the new version on and attach the change list as an extra sheet. This needs your choice (Q5).

### D11. Tolerance uses "at most" while the label says "smaller than"; a negative tolerance is accepted (Low)
- Where: `tools-a.js:195`.
- Repro:
  - Check 8a: tolerance 0.5 ignores a difference of exactly 0.5.
  - Check 8b: tolerance −1 reports identical values (2 vs 2) as changed.
- Proposed fix: use `<` to match the label (or relabel it "up to"), and reject negative values with a message.

### D12. Key values containing " | " can collide (Low)
- Where: `tools-a.js:186`.
- Repro (check 12): keys ["p | q", "r"] match ["p", "q | r"].
- Proposed fix: build the key with a separator that can't appear in cell text (for example a JSON array or a control character).

### D13. Slow on large files (Low)
- Where: `tools-a.js:194` (`RT.ci` looked up per cell).
- Repro (check 10): 100,000 rows × 40 columns takes about 4.3 s.
- Proposed fix: look up column positions once before the loop. Expected to cut the time several-fold. Results are unchanged.

### D14. The sample pre-selects the versions the wrong way round (Low)
- Where: `app.js:277`. `sample2.js:81` builds v2 from v1: it changes one age and one outcome, removes one row, adds one row and adds a Site column.
- What happens: the sample sets Cohort v1 as "New version" and Cohort v2 as "Old version". The demo therefore reports v2's added row as removed and the Site column as "no longer there".
- Proposed fix: swap the sample preference (v2 New, v1 Old). The `t_run.js` smoke test uses the same order and would be updated with it.

## 5. Potential risks (not confirmed defects)

- R1. **Column name matching** is case-insensitive (`RT.ci`). "Age" and "AGE" pair up, which is probably wanted, but two columns differing only in case in one file would be ambiguous.
- R2. **Renamed columns** show as one new and one gone column, never as a rename. This is fine if the notes are clear, but on long files the change list can't show that a column moved.
- R3. **Whitespace**: values are trimmed before comparing. A change in surrounding spaces is never reported, which is usually wanted.
- R4. **Blank vs missing codes**: blank vs "NA" or "." is reported as a change. This is correct as text, but you may want these treated as equal (Q4).
- R5. **Row order** is ignored, which is right for a keyed diff. A file that was only re-sorted shows no change, and there is no note saying the order changed.
- R6. **Memory**: each version is held in a map. The 100k × 40 test was fine. Very large long-format files (millions of rows) have not been tested.
- R7. **Shared code**: D2's root cause (`core.js:127`) also affects every other tool with a `cols` parameter. Following your rule 6, I propose a tool-only fix here and an audit of the other users of that code before any wider change.

## 6. Scientific validity

- The tool reports differences; it makes no clinical claim. Its validity depends on the change list being complete and correct.
- D1, D4 and D5 can hide or invent changes in exactly the files where audit trails matter most: repeated lab draws, repeated visits and ICD or ZIP codes.
- Your merger rules (exact IDs, calendar-day and minute dates, ambiguity flag) carry over directly to version keys. Using the same rules keeps the two tools consistent.

## 7. Data integrity

- Source tables are never changed: the tool only reads them.
- The integrity risk is a wrong or incomplete change list (D1–D8, D12).
- No data leaves the browser. No outside services are used.

## 8. Usability

- Lower-cased, joined keys and empty rows for added or removed records (D9) make the list hard to act on.
- There is no tile for repeated or blank keys.
- The sample demo runs in the wrong direction (D14).
- The help text for keys is good, but a missing key column gives no warning (D2, D3).

## 9. Pipeline integration

- In a pipeline, the step outputs the change list (D10).
- Saved key names survive reloads, but missing ones are dropped silently (D2).
- The repro script also confirmed that the tool runs inside `RT.runPipeline`.

## 10. Test coverage

- Only `t_run.js:9` runs the tool, on the sample, with no check of the result.
- There are no tests for repeated keys, blank keys, missing keys, dates, codes, tolerance, case or output layout.
- Proposed: a `t_diff.js` regression file with one check per confirmed defect (14), sample compatibility, pipeline behaviour, speed, and a check that other tools are unchanged. Plus a jsdom check of the output in the page.

## 11. Proposed repair order

1. D1, D2, D3, D4: key handling (repeats, missing, fallback, blanks).
2. D5, D6: exact IDs and code-safe value comparison (merger rules).
3. D7, D8: dates as keys and as values (merger date rules plus the ambiguity flag).
4. D9: readable output (original key columns, values for added and removed rows).
5. D10: pipeline behaviour (after your choice).
6. D11, D12, D13, D14: tolerance, separator, speed, sample direction.
7. The new `t_diff.js` and a UI check; run every existing suite; rebuild TAL and update the page.

## 12. Compatibility effects of the proposed fixes

- Saved pipelines with Version diff keep their settings.
- A saved key column that no longer exists will stop with a clear message instead of running on fewer keys (D2). This is a visible change.
- Results on clean one-row-per-patient data stay the same, apart from these differences:
  - IDs that differ only in case would no longer match (D6).
  - Code-like values would start showing changes they used to hide (D5).
- The change-list layout would gain key columns (D9). A saved step that reads the old "Row key" column would need the new layout. No other tool reads it today.
- Other tools are not changed. The `core.js` filter stays as it is (R7).

## 13. Questions for you

- Q1. Should version keys follow the merger's ID rules (case kept, leading zeros kept, only `123.0` → `123`) and date rules (calendar day, minute, flag date-only vs datetime unless a policy is chosen)?
- Q2. For repeated keys (D1), should the tool compare them as groups and report leftovers, or stop and ask for another key column?
- Q3. For date values in another format (D8), should it show them labelled "same date, other format", or leave them out and count them?
- Q4. Should blank and missing codes (blank, NA, ".") count as equal or stay as text (R4)?
- Q5. In a pipeline, should the step pass on the change list (as now, marked as an end step) or the new data with the change list as an extra sheet?
- Q6. Should the fix for silently dropped `cols` names stay limited to Version diff for now, with an audit of the other tools that use it before any wider change (as you set for the merger)?
