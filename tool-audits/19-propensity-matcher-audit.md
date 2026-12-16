# Tool 19 audit: Propensity matcher (read-only)

Code: `source/app/tools-b.js` 290–321 (design matrix 277–287, `treat01` 288); logistic regression `stats.js` 145–167, SMD 176–177.
Repro: `node tool-audits/19-propensity-matcher-repro.js source/app` (made-up patients). Output: `test-results/19-propensity-matcher-repro.txt`.
Regression check: `tool-audits/19-regression-vs-statsmodels/` (genreg.js + cmpreg.py), output `test-results/19-regression-vs-statsmodels.txt` (statsmodels installed in the work container only).
No code or tests were changed.

## Model against statsmodels
On 400 made-up patients, TAL's logistic regression matches statsmodels Logit (coefficients 3e-15, SEs 2e-9, p 8e-11) and OLS matches statsmodels OLS (coefficients, SEs, p, R²). The SMD formulas are the usual pooled-SD forms. Caliper is 0.2 × SD of the logit of the score, matching without replacement, greedy nearest neighbour.

## Confirmed defects

| # | Severity | What happens (reproduced) | Where |
|---|---|---|---|
| M1 | High | One text value in a numeric covariate ("90+" in Age) turns the whole column into one category per age: 41 model terms instead of 2, and only 41 of 109 treated matched. No warning. | line 280 (design matrix: any non-number makes the column categorical). Shared with Sensitivity runner. |
| M2 | High | Categories are compared as written: the sample's Sex column has "Female", "M" and "Male", and the model treats M and Male as different groups (balance rows "Sex = M" and "Sex = Male"). Same case issue as Tool 18 S2. | line 280. |
| M3 | Moderate | "Random order" uses sort with a random comparator, which is not a fair shuffle: over 20,000 seeds the first patient never stayed first and ended last half the time. The order (and so which controls are taken) also depends on the browser's sort, so the same seed may give a different matched set in Chrome and Safari (not tested in browsers here). | line 305. |
| M4 | Moderate | Rows whose treatment can't be read ("Unknown") are left out without a count: 100 rows, 20 Unknown, tiles show 27 + 53 and "0 left out". | line 299. |
| M5 | Low | A caliper of 0 or blank becomes 0.2 with no message. | line 303. |
| M6 | Low | Exact matching treats blank as a value, so a patient with no site is matched to a control with no site. | line 309. |

## Risks (not reproduced as wrong output)
- R1: With 1:2 to 1:4, treated patients who get fewer controls are not weighted in the "after" balance (line 314), so the SMD after can look better or worse than the weighted matched set.
- R2: The logistic fit's "converged" result is not shown; only separation is (line 320).

## Works correctly
- Sample: 14 treated, 22 untreated, 13 matched pairs; balance before and after shown (Sex still imbalanced after, shown honestly).
- Speed: 2k treated × 20k untreated, 1:2, about 1.9 s.

## Recommended fixes (need approval)
1. M1: if more than 90% of a covariate's values are numbers, keep it numeric, treat the rest as missing and count them; never expand a numeric column into dozens of categories without a warning.
2. M2: compare categories ignoring case and spaces; suggest the harmonizer when a column has near-duplicate spellings.
3. M3: Fisher-Yates shuffle with the seed (same result in every browser); record the seed in the output.
4. M4: count and show rows with an unreadable treatment value.
5. M5–M6: accept only a positive caliper (or "no caliper" explicitly); treat blank exact-match values as missing.
6. R1: weight controls 1/k in the after-balance for variable ratios.
7. Keep the statsmodels comparison as a regression test with stored expected values.

## Questions for you
- Q1: For a numeric covariate with a few text values like "90+", treat them as missing, or as the number (90)?
