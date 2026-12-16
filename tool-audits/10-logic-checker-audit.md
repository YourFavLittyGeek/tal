# Tool 10: Logic checker — read-only audit

Date: Dec 16, 2026. Scope: Logic checker only (`source/app/tools-a.js` lines 813–848). No code or tests changed.
Evidence: `10-logic-checker-repro.js` (made-up data only), output in `test-results/10-logic-checker-repro.txt`.
Run: `node tool-audits/10-logic-checker-repro.js source/app`.

## What the tool does
Built-in checks: dates in the future or before 1900; ages outside 0–110; weight, height or BMI of 0 or less; and five date pairs found by column name (admission/discharge, start/stop, onset/arrival, birth/death, index/death). Plus your own rules (less than, more than, before, after, equal, not equal, blank, not blank). Flags rows with an Issues column or removes them.

Sample data: 3 issues in 36 rows (2 future follow-up dates, 1 age).

## Confirmed defects (each reproduced)

| # | Severity | Finding | Where | Repro |
|---|---|---|---|---|
| L1 | High | A rule on a column that is missing in a new file is skipped silently, and the report says "No issues found" (NIHSS 99 not flagged because the column is now "NIHSS score"). | line 831 `if (a < 0) continue` | check 6 |
| L2 | High | A rule that compares to a column that is missing falls back to the blank typed value and never fires (surgery a month before admission not flagged). | line 833 | check 7 |
| L3 | Moderate | Column pairs are found by the first name that matches: with "Readmission date" before "Admission date", a normal stay is flagged "Discharge date before Readmission date", and the real admission/discharge check is not run. | lines 827–828 (`/admi/` matches "Readmission") | check 1 |
| L4 | Moderate | Date columns not named "date" are checked only when they hold YYYY-MM-DD text: "Admitted"/"Discharged" with 03/15/2024 style dates are not checked at all (the same row in ISO form is flagged). | line 823, `RT.isDateCol` core.js:50 | check 2 |
| L5 | Moderate | Values your rule can't read ("unknown" in a number rule, bad dates in a date rule) are skipped with no count, so "1 row with an issue" hides the unreadable row. | lines 835–836 | check 8 |
| L6 | Low | Built-in checks flag normal values: "Age (months)" 120, "Weight change (kg)" −3, "Next appointment date" in 2030. | lines 825–826 | checks 3–5 |
| L7 | Low | "Equal to" compares text, so 1.0 and 1 differ ("Diabetes != 1" flags 1.0). | line 837 | check 9 |
| L8 | Low | Times on the same day in the wrong order (discharge 08:00 before admission 10:00) are not flagged; pairs compare by day only. | line 828 | check 10 |

## Potential risks
- R1 Last follow-up before index, and death after last follow-up, are not built-in pairs (check 11); death before index is (check 12).
- R2 "Row in table" is the row number assuming the header is on row 1 of the original file and no earlier pipeline step removed rows.
- R3 The description promises "blanks in required columns", which only works through your own rules.

## Performance
200,000 rows with two date columns, age and weight: about 0.5 s.

## Test coverage
Smoke run only in `t_run.js` plus the sample template; no value checks.

## Recommended fixes (none made)
1. L1, L2: stop with a clear message when a rule names a missing column (or list it as "rule not run" in the report) so a missing column can never read as "No issues found".
2. L3: match pair names as whole words (admission, not readmission) and check every matching pair, not only the first.
3. L4: detect date columns with TAL's main date reader (any format), not only ISO text.
4. L5: count rows a rule could not read, per rule.
5. L6: skip age checks on columns named with months, days or weeks; skip weight checks on "change" or "difference" columns; treat columns named next, planned, due or scheduled as allowed in the future (or list them as a note instead of an issue).
6. L7: compare numbers as numbers when both sides read as numbers.
7. L8: compare with times when both columns have times.
8. R1: add index/last follow-up and last follow-up/death pairs.
9. Regression tests for each.

## Questions for Selim
- Q1 Should planned future dates (next appointment, due date) be ignored, or listed separately from errors?
