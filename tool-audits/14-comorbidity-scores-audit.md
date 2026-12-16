# Tool 14 audit: Comorbidity scores (read-only)

Code: `source/app/tools-b.js` 43–87; code lists `refdata.js` 175–227 (CHARLSON, ELIX); helpers `RT.codeList`/`RT.codeHit` core.js:187–198.
Repro: `node tool-audits/14-comorbidity-scores-repro.js source/app` (made-up codes). Output: `test-results/14-comorbidity-scores-repro.txt`.
No code or tests were changed.

## Code lists and weights
I compared the lists line by line with the Quan 2005 ICD-10 Charlson and Elixhauser coding algorithms as I know them, and the weights with Charlson 1987, Quan 2011 and van Walraven 2009. I found no difference. This is a check from my own knowledge of those papers, not against the papers themselves, so it still needs a check against your reference copy before publication (the tool's own note says the same).
A hand-worked case matches: heart failure + metastatic cancer + diabetes with complications gives Charlson 9, Quan 9, van Walraven 19.

## Confirmed defects

| # | Severity | What happens (reproduced) | Where |
|---|---|---|---|
| C1 | High | Several codes in one cell: only the first is read. "I10; C78.0" scores as hypertension only (Charlson 0); "C78.0, I10" as metastatic only. | `RT.codeHit` normalises the whole cell into one string (core.js:197–198); tool line 61. |
| C2 | High | A patient with a blank index date gets all codes, including ones after other patients' index dates: P2 scores 1 from a code after index, P1 scores 0 from the same code. | line 57 (`ix != null`). Same pattern as Tool 13 P3. |
| C3 | High | The index-date guess `/index\|anchor\|date/` takes the first column with "date": a patients table with "Date of birth" before "Index Date" uses birth date, so every code is "outside the window" and scores are 0. | line 48 guess; core.js:124. |
| C4 | High (shared) | Leading zeros: 00123 and 123 are scored as one patient (Charlson 7 from both rows). | `RT.mrn`. |
| C5 | Moderate | The code-column guess `/icd\|code\|dx\|diag/` takes "Diagnosis date" when it comes before "ICD code", and every score is 0, with "1 codes used". | line 47 guess. |
| C6 | Moderate | ICD-9 codes ("428.0", "197.0") give 0 with no warning and are counted as "codes used". | line 59–62; no shape check. |
| C7 | Moderate | Unreadable diagnosis dates ("unknown", "2024-02-30") are counted as "codes outside the window", so the tile hides that they couldn't be read. | line 58. |
| C8 | Moderate | Speed: 1M code rows for 200k patients took about 12 s, with the page frozen (each code is matched against every list, normalising it every time). | lines 60–61, core.js:198. |

## Risks (not reproduced as wrong output)
- R1: Codes on the index day are used, codes the next day are not (reproduced; a choice, see Q2).
- R2: The sample shows median Charlson 0 because 123 of the 155 sample codes fall outside the 365 days before index. That is the sample data, not a defect, but it makes the demo look empty.
- R3: A patient listed twice in the patients table appears twice in the output (line 67).
- R4: Saved columns that no longer exist are swapped for a guess (core.js:126).

## Recommended fixes (need approval)
1. C1: split a cell on ; , | and spaces before matching, and count cells that held several codes.
2. C2–C3: index-date guess should prefer index/anchor and never a birth column; count patients with no index date and ask how to treat them (Q1).
3. C5: code-column guess should skip columns named date; warn when no code in the column looks like ICD-10.
4. C6: count codes that look like ICD-9 and show a warning; don't convert (mapping ICD-9 needs a separate approved list).
5. C7: separate tiles for "outside the window" and "date unreadable".
6. C8: normalise each distinct code once and cache its categories (same results, faster). Add a 1M-row speed test.

## Questions for you
- Q1: Patients with no index date: leave out, or score from all codes and flag?
- Q2: Should codes on the index day count? (Many studies use codes before index only.)
- Q3: If ICD-9 codes are present, warn only, or stop the run?
