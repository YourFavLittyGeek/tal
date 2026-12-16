# Tool 22: Stats-ready export, read-only audit (Dec 16, 2026)

Code: `source/app/tools-b.js` lines 418–437 (run 424–435). Shares `inferType` (376–385) and `safeName` (374) with REDCap builder; `core.js:50` `RT.isDateCol`, `core.js:36` `RT.iso`.
Repro: `node tool-audits/22-stats-export-repro.js source/app` (made-up data only). Output: `test-results/22-stats-export-repro.txt`.
SPSS, Stata and R are not installed here, so the scripts were checked by reading their text, not by running them. No code or tests were changed.

## Confirmed defects

| # | Severity | Finding | Where | Repro result |
|---|---|---|---|---|
| E1 | High | Any column holding only 0 and 1 gets value labels 1 = "Yes", 0 = "No" in SPSS and Stata. A sex code (0 = female, 1 = male) or a count of prior strokes is labelled Yes/No. | 381 (inferType yesno), 426, 429–430 | zeroOne |
| E2 | Moderate | The Stata value-label name is the first 28 characters plus `_l`. Two long names that share those 28 characters get the same label name, and the do-file defines it twice. From my knowledge (not run), Stata stops with an error on the second `label define` without `replace`. The date names (`slice(0, 26)` + `_d`) can clash the same way. | 430–431 | stataLabels |
| E3 | Moderate | Category codes follow alphabetical order (`High`=1, `Low`=2, `Medium`=3). Spelling variants each get a code (sample sex F, Female, M, Male; race White and white). "Unknown" and "NA" are coded as real categories, with no missing-value codes in any script. | 383 (`sort()`), 426 | catCodes, sample |
| E4 | Moderate | One text value such as "90+" turns the whole Age column into text (SPSS `A255`, string in Stata and R), with no count or warning. | 381–384 | agePlus |
| E5 | Moderate | In a date column, entries the date reader can't read are written blank, with no count. | 426 (`RT.iso(RT.date(x))`), core.js:36 | badDate |
| E6 | Moderate | Date-and-time columns lose the time. inferType notes the time but the export writes the date only. | 379, 426 | dateTime |
| E7 | Low | A column named `if`, `function`, `for`, `in` and the like is written as `d$if` and `c(if = ...)` in the R script. From my knowledge (not run), R can't read those without backticks, so the script stops. | 432 | rReserved |
| E8 | Low | The "at most this many values" setting has no effect above 12, because inferType never makes a category with more than 12 values; 0 or blank means 12. | 383, 425 | maxcat20, maxcat0 |
| E9 | Low | IDs with leading zeros (MRN 00123) are typed as numbers (SPSS `F8.2`), so the scripts read them as numbers and the zeros go. | 381, 428 | mrn |

## Checked and working
- Names: lowercase with underscores, at most 32 characters, clashes get `_2`. Quote marks in labels become single quotes so the scripts stay valid.
- The CSV is written by the shared writer (quotes checked in Tool 21).
- Speed: 100 columns × 50,000 rows in 1.4 s.

## Not checked
- The scripts were not run in SPSS, Stata or R. I couldn't confirm that SPSS reads ISO dates with `SDATE10`, or how `F8.2` treats numbers wider than 8 characters in a delimited file.

## Proposed fixes (none made)
1. E1: Give Yes/No labels only to columns whose values were yes/no words, or let the researcher set the labels for 0/1 columns. Leave plain 0/1 numbers unlabelled by default.
2. E2: Build Stata label and date names with the same clash check as variable names.
3. E3: Keep the order values first appear in (or a set order), warn on spelling and case variants with a pointer to Category harmonizer, and write chosen missing codes (for example Unknown and NA) as missing in all three scripts.
4. E4: When a mostly numeric column has a few text values, keep it numeric, list the values that couldn't be read and how many, and ask what to do with them.
5. E5–E6: Count and list unreadable dates. Keep the time for date-and-time columns, with matching SPSS, Stata and R formats.
6. E7: Write R names in backticks.
7. E8: Make the setting work above 12, or limit it to 12 in the panel.
8. E9: Keep ID-like columns (MRN, Study ID) as text.
Each fix gets a regression test from the repro above. E1, E3, E4 and E9 come from inferType, which REDCap builder shares, so I'd fix them once for both tools.

## Questions
- Q1: For a 0/1 column, should the export leave it unlabelled unless you set labels? I suggest yes.
- Q2: Should "Unknown", "NA" and blank be written as missing in the scripts by default? I suggest yes, with the list shown so you can change it.
