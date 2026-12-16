# Tool 20 audit: Sensitivity runner (read-only)

Code: `source/app/tools-b.js` 322–374 (`estimate` 322–335, tool 336–374); pipeline override `core.js` 153–175. Models are the logistic regression and OLS checked against statsmodels in Tool 19.
Repro: `node tool-audits/20-sensitivity-runner-repro.js source/app` (made-up patients). Output: `test-results/20-sensitivity-runner-repro.txt`.
No code or tests were changed.

## Confirmed defects

| # | Severity | What happens (reproduced) | Where |
|---|---|---|---|
| V1 | High | Outcome type "Yes/No" given a score column (mRS 0–6) with no cut-off counts any value above 0 as the event: 294 of 300 events, OR 12,669,639,970 with a separation note, no warning about the column. | line 326 (`treat01`: any number above 0 is yes). |
| V2 | High | A covariate that isn't in the table is dropped silently: "Also adjust for Sexx" (typo) gives exactly the main result, labelled as an adjusted analysis. The same happens to main covariates after a pipeline step renames a column. | line 327 (`filter(ci >= 0)`). |
| V3 | High | Pipeline settings: a setting key typed wrong ("befor") or a step number that doesn't exist (9) reruns unchanged and is reported as a separate analysis with the main result. The correct key ("before" 3650) does change the result (OR 1.6 → 0.35 on the sample), so the feature works when typed right. | core.js:162 (override applied only if step and key match, never checked). |
| V4 | Moderate | "Exclude rows where column ≥ value" with the value left blank removes every row with a number (n 0). | line 357 (`+''` is 0). |
| V5 | Moderate | "Exclude rows where column = 1" doesn't remove rows holding "1.0" (60 rows kept). | line 356 (text comparison). |

## Risks (not reproduced as wrong output)
- R1: The design-matrix issue from Tool 19 M1 applies here too: one text value in a numeric covariate splits it into one category per value.
- R2: Exposure or outcome values that can't be read are dropped; only n shows (no count of why).
- R3: With separation the forest plot gets an estimate of 0 to Infinity; not checked in a browser.

## Works correctly
- Main, unadjusted, exclusion and outcome cut-off analyses run and differ as expected; n and events shown per analysis.
- Speed: 100k patients, main + 5 analyses about 1.5 s.

## Recommended fixes (need approval)
1. V1: when "Yes/No" is chosen and the column has more than two distinct numbers, stop and ask for a cut-off.
2. V2: stop with a clear message when any covariate is missing, naming it.
3. V3: check the step number and setting key against the pipeline before running; list valid keys in the message.
4. V4–V5: require a value for exclusions; compare numbers as numbers when both sides are numbers.
5. Show, per analysis, how many rows were dropped and why (exposure unreadable, outcome unreadable, covariate missing).

## Questions for you
- None beyond confirming the fixes; V1's stop-and-ask is my suggestion (an automatic cut-off would be a clinical choice).
