# Tool 15 audit: Stroke and bleeding risk scores (read-only)

Code: `source/app/tools-b.js` 88–106 (`yes` helper line 8, `RT.truthy` core.js:40).
Repro: `node tool-audits/15-risk-scores-repro.js source/app` (made-up patients). Output: `test-results/15-risk-scores-repro.txt`.
No code or tests were changed.

## Scoring arithmetic
The points match CHA2DS2-VASc (age 65–74 = 1, 75+ = 2, female 1, HF 1, HTN 1, DM 1, stroke/TIA/thromboembolism 2, vascular 1) and HAS-BLED (HTN, renal, liver, stroke, bleeding, labile INR, age over 65, drugs, alcohol, 1 each), as I know the published scores. Hand check: 76-year-old woman with all five conditions = 9; HAS-BLED with HTN, stroke and age = 3. Both reproduced.

## Confirmed defects

| # | Severity | What happens (reproduced) | Where |
|---|---|---|---|
| S1 | High | The stroke guess `/stroke\|tia\|thrombo/` matches "Dementia" (it contains "tia"). With Dementia listed before Prior stroke, a patient with dementia and no stroke gets 2 points. | line 92 guess; core.js:124. |
| S2 | High | The vascular guess `/vasc/` matches "Cerebrovascular disease" first, so a stroke is also counted as vascular disease (3 points instead of 2). | line 92 guess. |
| S3 | High | The labile INR guess `/labile\|inr/` picks a plain "INR" value column; any INR above 0 (here 1.1) counts as labile INR. | line 94 guess + `yes` line 8 (any number above 0 is yes). |
| S4 | High | The bleeding guess `/bleed/` picks a follow-up outcome ("Major bleeding at 1 year"), so the outcome feeds the baseline score. | line 93 guess. |
| S5 | Moderate | A blank age or text like "80 years" scores as under 65, with no count of patients missing age. | line 99 (`RT.num`). |
| S6 | Moderate | Sex: only F, W or 2 count as female. A dataset coded 1 = female, and blank or "Unknown" sex, all score as male with no count. | line 99. |
| S7 | Moderate | Any chosen column with a number above 0 counts as yes, so an eGFR of 90 picked as "renal" scores abnormal renal function. "Unknown" counts as no, with no count. | `yes` line 8. |
| S8 | Low | The note lists missing items by internal key (chf, dm, inr...) and, when items are missing, drops the warning that HAS-BLED "H" should be uncontrolled hypertension. | line 104. |

## Risks and questions on the science
- R1: The 2024 ESC atrial fibrillation guideline, as I understand it, recommends CHA2DS2-VA (no sex point). I haven't checked this against the guideline text here. If your studies follow it, the tool would need an option (Q2).
- R2: Saved columns that no longer exist are swapped for a guess (core.js:126).

## Works correctly
- Sample: the guesses pick the right columns (Age, Sex, Heart failure, Hypertension, Diabetes, Prior stroke, Vascular disease); medians 3 and 1.5.
- Speed: 500k patients about 1.4 s.

## Recommended fixes (need approval)
1. S1–S4: tighten the guesses (stroke: whole word stroke/TIA/thromboembolism, never dementia; vascular: skip cerebro-; INR: only "labile"; bleeding: skip columns with follow-up/after/outcome words), and show the chosen column for every item before the run.
2. S5–S7: count rows with missing or unreadable age, sex and each item, and show them; add a "female is coded as" choice; only treat 1/yes/true as yes (not any number) for these items.
3. S8: list missing items by their names and always show the "H" caveat.
4. Optional CHA2DS2-VA column if you want it (Q2).

## Questions for you
- Q1: Missing age or item values: score as 0 and flag, or leave the score blank for that patient?
- Q2: Add CHA2DS2-VA beside CHA2DS2-VASc?
