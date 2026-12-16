# Tool 2 audit: Sheet merger (Combine)

Written Dec 15, 2026 (9:15 PM ET) by Claude. Read-only: no TAL file was changed. Checks ran on a scratch copy of `source/app/` with made-up data only. Repro script: `02-sheet-merger-repro.js` (run `node 02-sheet-merger-repro.js <path to source/app>`).
Severity: Critical = wrong data attached to a patient without warning; High = silent data loss or silent wrong result in normal use; Moderate = wrong in less common use or easy to miss; Low = clarity. "Confirmed" = reproduced; "Code-read" = seen in code, not run.

## 1. Purpose and existing functionality
Joins two tables by a patient ID (or any key column), with an optional second key (the label suggests a date). Keep: all rows of the first table (left), only patients in both (inner), everyone in either table (outer). When the second table has several rows per key: use the first row, keep all (rows repeat), or first row plus a count. Clashing column names get " (2)". Output: merged table, a "Who is missing where" sheet, four summary tiles, a log line. IDs are compared after trimming and removing leading zeros from all-digit IDs. Works as a pipeline step (second table chosen per step).

## 2. Files and dependencies inspected
- `source/app/tools-a.js` lines 87-117 (`merge` tool, the whole tool).
- `source/app/core.js`: `RT.ci`, `RT.str`, `RT.uniq`, `RT.groupBy`, `RT.mrn`, `RT.resolve` (parameter checks, lines 119-134), `RT.runTool`, `RT.stepInput` (pipeline inputs), `aoaToTable`.
- `source/app/engine.js` `normMrn` (ID normalization, line 237).
- `source/app/reader.js` (Excel dates become "YYYY-MM-DD" text; CSV dates stay as typed).
- `source/app/app.js` `defaultInput` (which second table is pre-chosen), pipeline step inputs.
- Tests: `t_run.js` (one run on sample data, no checks of the result). No other test touches this tool.

## 3. Overall assessment
Simple and fast (200,000 x 200,000 rows, outer join: 0.7 s), never changes the loaded tables, and the main path (clean IDs, one row per patient) works. But several ordinary situations give a wrong or incomplete merged table with no warning: blank IDs are joined to each other, date keys in different formats do not match, decimal IDs are rounded, and one setting combination drops rows. Not safe to rely on for a study dataset until the critical and high items are fixed.

## 4. Confirmed defects

### C1 (Critical, Confirmed). Rows with a blank ID are joined to each other
A first-table row with an empty or missing ID gets the data of any second-table row with an empty ID. Example: first table MRN "", Age 70 and MRN (empty), Age 80; second table MRN "", mRS 5. Both rows come out with mRS 5, and neither appears in "Who is missing where". Cause: `normMrn` turns blank into "" and "" is used as a normal key. Effect: another person's values attached silently.

### H1 (High, Confirmed). Date as second key is compared as plain text
"2024-01-05" (Excel date) and "1/5/2024" (CSV) do not match; neither do "2024-02-10" and "2024-02-10 08:30". In the test, 1 of 3 same-day visits matched; the other two were listed as "first table only" and "second table only". Cause: the second key is compared as lower-case text, not as a date. The label itself suggests a date here.

### H2 (High, Confirmed). "Everyone in either table" + "Keep all" drops rows
For a key found only in the second table, only its first row is kept. Example: second table has MRN 202 twice (mRS 3 and 4), not in the first table; output has one 202 row (mRS 3). The mRS 4 row is gone and nothing says so.

### H3 (High, Confirmed). A chosen key column that is not in the table is silently replaced or ignored
In `RT.resolve` (shared core, all tools): if a saved key column (for example from a pipeline after a column was renamed) is not in the table, TAL silently uses the column its ID guess finds (e.g. "MRN" instead of "Study ID"). If nothing can be guessed, the tool runs anyway with every key blank: no error, nothing matches (and with C1, if the second table has blank-ID rows, every first-table row would get that row's data). The log shows the used column only in passing.

### H4 (High, Confirmed). Decimal ID numbers are rounded
A numeric ID 101.4 matched 101 and 101.6 matched 102. IDs like 12.1, 12.2 (site.subject) stored as numbers in Excel all become 12 and match the same row. Cause: `normMrn` does `Math.round` on numbers.

### M1 (Moderate, Confirmed). Second key set on one side only, or not found on one side
Second key chosen for the first table but not the second: no row matches (keys "101|2024-01-05" vs "101"), and the second table's unused date column is added as "Visit date (2)". If the second key column is not found in one table, it is dropped on that side only, again giving zero matches. No error in either case.

### M2 (Moderate, Confirmed). Column-name clash can create two columns with the same name
First table "Age"; second table "Age" and "Age (2)": output has "Age (2)" twice. Later steps and Excel lookups by name then pick the first one.

### M3 (Moderate, Confirmed). ID letter case is handled inconsistently
The first key is case-sensitive ("ab12" does not match "AB12") while the second key ignores case. The log does not say that case matters.

### L1 (Low, Confirmed). Counts and the missing list are hard to read
"keys with several rows in the second table" counts first-table rows (shows 2 for one key when the first table repeats it); "rows matched" counts first-table rows, not output rows. "Who is missing where" repeats a key once per first-table row and shows the internal key ("101|2024-01-05", lower case, leading zeros removed) instead of the original values.

### L2 (Low, Code-read). Repeated keys in the first table are not reported
With "Keep all", repeated keys on both sides multiply rows (every pair) with no warning or count.

### L3 (Low, Code-read). Second table is pre-chosen
The page picks another loaded table as the second table, or the same table as the first when only one is loaded. Easy to merge the wrong table without noticing.

## 5. Scientific and statistical concerns
- "Use the first row" depends on the order of rows in the file. For a second table with several visits per patient, the chosen row is arbitrary unless the user sorted it; the note says how many keys were affected but not which value was used. Methods text should say how one row was chosen.
- Leading zeros are removed from all-digit IDs ("00123" = "123"). Usually right for Excel exports, but in a registry where "007" and "7" are different people this merges them. It is stated in the log.
- No match rate (% of first-table patients found) is given, which a methods section usually needs.
- Software checks here are not a scientific validation of any merged dataset.

## 6. Data-integrity risks
- C1, H3 and H4 can attach one patient's values to another without warning.
- H1, H2 and M1 lose matches or rows silently.
- Good: the loaded tables are never changed; output is a new table; the first table's row order is kept.

## 7. UI/UX problems
- No warning before running when key columns differ in type or format (dates, numbers vs text), or when many keys are blank.
- Tiles mix rows and keys (L1). The missing list shows internal keys (L1).
- The "Keep" and "several rows" choices do not say what happens to second-table-only rows with several entries (H2).

## 8. Integration problems
- Labs (Tool 1) still turns study IDs on by default (cycle 1 finding M2, not fixed): merging Labs output with another table by MRN then finds no matches. Worth knowing when the two are chained.
- H3 is in shared core code (`RT.resolve`), so the silent column swap can affect every tool's saved settings, not only this one.
- In a pipeline, a missing second table stops the step with a clear message (good).

## 9. Test coverage assessment
Only `t_run.js` runs the tool once on sample data and checks that it does not crash. No test checks a merged value, blank IDs, repeated keys, date keys, outer joins, name clashes or the missing list. Every defect above is untested.

## 10. Prioritized repair plan (nothing done yet; each needs your approval)
1. C1: blank IDs never match; they stay in the output unmatched and are counted as "no ID" in the tiles and the missing list.
2. H3: if a chosen key column is not in the table, stop with an error naming it (scope depends on question 3).
3. H1: compare the second key as a date when both columns hold dates, using TAL's date reader (rule depends on question 2).
4. H2: "Everyone" + "Keep all" keeps every second-table row.
5. H4: never round numeric IDs; only strip a trailing ".0".
6. M1: stop with an error when the second key is set on one side only or not found.
7. M2: make every output column name unique.
8. M3: depends on question 4.
9. L1 to L3: clearer counts (rows vs keys), original values in the missing list with one line per key, a warning and count for repeated first-table keys, no pre-chosen same table, match rate in the log.
10. Regression tests for each item, using the repro examples.

## 11. Expected compatibility effects
- Saved settings and pipelines keep loading. Results change where they were wrong: blank-ID rows lose borrowed values, more date-key rows match, outer + keep all gives more rows, decimal IDs match differently, and some runs that silently gave nothing will stop with an error.
- A third clashing column may be named "(3)" instead of a repeated "(2)".

## 12. Questions requiring your decision
1. Which group to approve: (a) critical and high (C1, H1 to H4), (b) a plus moderate (M1 to M3), (c) everything including low, or none for now?
2. Date second key: count two values as the same when they fall on the same calendar day (time ignored), or only when date and time are identical?
3. The silent column swap (H3) is in shared code used by every tool. Fix it for Sheet merger only now, or for all tools (one shared change, every tool then stops with an error instead of swapping)?
4. Text IDs: treat "ab12" and "AB12" as the same ID, or keep case-sensitive and say so in the log?
5. Keep the leading-zero rule ("00123" = "123")?
