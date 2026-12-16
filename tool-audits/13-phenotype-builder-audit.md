# Tool 13 audit: Phenotype builder (read-only)

Code: `source/app/tools-b.js` 11–42 (helpers `RT.codeList` core.js:187, `RT.codeHit` core.js:198, `RT.guessCol` core.js:49).
Repro: `node tool-audits/13-phenotype-builder-repro.js source/app` (made-up patients). Output: `test-results/13-phenotype-builder-repro.txt`.
No code or tests were changed.

## Confirmed defects

| # | Severity | What happens (reproduced) | Where |
|---|---|---|---|
| P1 | High | Each rule table's date column is guessed, never chosen: the first column with "date" or "time" in its name. A blood-pressure table with columns MRN, Birth date, Reading date, SBP uses Birth date, so both readings fall outside the window and the patient is No (expected Yes). | line 26 `cd = guessCol(T.cols, /date\|time/i)` |
| P2 | High | Each rule table's patient ID is guessed, never chosen; if no column matches the ID pattern it uses the first column. Columns Visit ID, Patient MRN… use Visit ID, so no patient matches (expected Yes). | line 26 `cm = guessCol(T.cols, MRN) \|\| T.cols[0]`; pattern line 7 is anchored, so "Patient MRN" doesn't match. |
| P3 | High | A patient with a blank or unreadable index date gets no window at all: the same 2014 reading makes P3 (blank index) Yes and P2 (index 2024) No. | line 31 (`ix != null` check skips the window). |
| P4 | Moderate | A rule table with no date column ignores the window, with no warning. | line 31 (`cd >= 0`). |
| P5 | Moderate | "Times needed 2" counts rows: one reading entered twice, or two readings an hour apart, meet "2 readings". Many definitions need separate days or visits. | line 32. |
| P6 | Moderate | "number at least/at most" with the value left blank compares with 0, so every number meets it. | line 28 (`+c.value` of '' is 0). |
| P7 | Moderate | A code range with a decimal end, "I60-I69.9", becomes one literal code and matches nothing (I63.4 not hit). "I60-I69" and "I63.0-I63.9" work. | core.js:191–194 (digit counts differ, falls to literal). Shared with other code-list tools. |
| P8 | Moderate | "text contains" counts negated and partial words: "No history of hypertension", "denies hypertension", "prehypertension" are all Yes. | line 28. |
| P9 | Low | "at least 2 rules" with only one rule can never be Yes; the row still lists the rule as met, with no warning. | line 37. |
| P10 | Low | Days before left blank means 0 (index day only), so a reading 31 days before doesn't count. | line 31 `+P.before \|\| 0`. |
| P11 | High (shared) | Leading zeros: 00123 and 123 are treated as one patient (both Yes). | `RT.mrn` (engine.js:237), as in earlier tools. |

## Risks (not reproduced as wrong output)
- R1: Dates like 05/01/2024 are read one way (core `RT.date`); with a short window, day-month order could move a reading in or out. Not shown wrong here.
- R2: Saved patient-table columns that no longer exist are swapped for a guess (core.js:126).
- R3: A patient listed twice in the patient table keeps the last index date (line 23).

## Works correctly
- Sample: 36 patients, 25 Yes (69.4%); its rule tables use the right date columns (Index Date, Diagnosis Date).
- Code prefixes ignore dots and case; ranges with equal digits expand; "all"/"any" work; rows show which rules were met.
- Speed: 100k patients × 5 readings about 0.6 s.

## Recommended fixes (need approval)
1. P1–P2: add a Patient ID column and a Date column to each rule (pre-filled with today's guess so old setups still run), and stop with a clear message when a chosen column is missing.
2. P3–P4: when a window is set, patients without an index date and rule tables without a date column are counted and shown; choice of exclude or include (question Q1).
3. P5: option "count separate days" for Times needed, and count exact duplicate rows once.
4. P6, P9, P10: block a blank threshold, warn when "at least 2" has one rule, treat blank Days before as a required entry.
5. P7: expand ranges like I60-I69.9 (shared code-list helper; also used by other tools, so audit those first).
6. P8: warn that "text contains" ignores negation, and offer an "exclude if preceded by no/denies/without" option, flag-only by default.

## Questions for you
- Q1: Patients with no index date when a window is set: exclude from the rules, or use all dates and flag?
- Q2: Should "Times needed" mean separate days by default?
- Q3: Should negation handling in "text contains" be on by default?
