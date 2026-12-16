# Tool 11: Duplicate patient finder — read-only audit

Date: Dec 16, 2026. Scope: Duplicate patient finder only (`source/app/tools-a.js` lines 859–888). No code or tests changed.
Evidence: `11-duplicate-patient-finder-repro.js` (made-up names and dates only), output in `test-results/11-duplicate-patient-finder-repro.txt`.
Run: `node tool-audits/11-duplicate-patient-finder-repro.js source/app`.

## What the tool does
Puts records into blocks (same birth date; same sound of last name plus birth year; same sound of first and last name), compares pairs with different MRNs inside each block by name similarity (Jaro-Winkler, also with first and last swapped) and birth date (same, day/month swapped, one day apart, year off by one, year differing in one digit). Lists pairs above the similarity setting with a score.

Sample data: guesses correct; 27 records, 3 likely pairs.

## Confirmed defects (each reproduced)

| # | Severity | Finding | Where | Repro |
|---|---|---|---|---|
| D1 | High | A true exact duplicate is missed when the same two MRNs were first compared on another, non-matching row: MRN A1 has an old row (Jon Smith 1980) and a current row (John Smith 1985); B2 is John Smith 1985. No pair is listed. Without the old row the pair is found with score 1. | line 875: the MRN pair is marked as seen before the match test | check 1 |
| D2 | High | MRNs that differ only by leading zeros ("00123" and "123") are treated as the same MRN and never compared. | `RT.mrn` line 868, `a.m === b.m` line 875 | check 4 |
| D3 | High | A birth date shared by more than 400 records (for example a placeholder 1900-01-01) is skipped as a block with no note, so a swapped-name duplicate on that date is missed (the same pair on a normal date is found). | line 873 `list.length > 400` | check 5 |
| D4 | Moderate | Names in non-Latin script are erased by the cleaning step, so any two such people born the same day are "same name" (score 0.85 even with different sex). | line 867 (only a–z kept), `jw('', '') = 1` line 851 | check 2 |
| D5 | Moderate | Two records with blank names and the same birth date are listed as "same name", score 1. | lines 867, 851 | check 3 |
| D6 | Low | "Year differs in one digit" also fires for 1900 vs 2000 (two digits differ). | line 878 `% 10 === 0` | check 6 |
| D7 | Low | Rows with a blank MRN are dropped with no count. | line 868 filter | check 8 |
| D8 | Low | A similarity setting of 0 silently becomes 0.9. | line 871 `+P.min || 0.9` | check 9 |

## Potential risks
- R1 Twins (same birth date and last name, close first names, same sex) score as one person (Aiden/Aidan Ross, 0.972). "Baby Boy"/"Baby Girl" style placeholder names behave the same way because digits are removed from names.
- R2 Numbers in names are removed, so names that differ only by a number become identical.
- R3 The note correctly says every pair is a suggestion; nothing is merged by the tool.

## Performance
100,000 records with distinct made-up names: about 1.5 s.

## Test coverage
Smoke run only in `t_run.js`; no value checks.

## Recommended fixes (none made)
1. D1: mark an MRN pair as seen only after it is listed, and keep the best-scoring row pair for each MRN pair.
2. D2: compare MRNs as written (merger ID rules: zeros and case kept, `123.0` → `123`).
3. D3: don't skip big blocks silently; compare inside them using the name blocks, and say how many records share a birth date (likely a placeholder).
4. D4, D5: keep letters of any script when cleaning names; never treat two blank names as the same name.
5. D6: test "one digit differs" by comparing the digits.
6. D7, D8: count blank MRNs; accept 0 as a setting.
7. R1: add a "possible twins" note when birth date and last name match but first names differ.
8. Regression tests for each.

## Questions for Selim
- Q1 Should possible twins be listed with a note, or left out?
