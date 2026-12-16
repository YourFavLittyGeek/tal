# Tool 25: Number consistency checker, read-only audit (Dec 16, 2026)

Code: `source/app/tools-b.js` lines 495–539 (`RT.checkNumbers` 495–528, tool 529–539).
Repro: `node tool-audits/25-number-checker-repro.js source/app` (made-up text only). Output: `test-results/25-number-checker-repro.txt`.
No code or tests were changed. The tool runs offline and is not a pipeline step.

## Confirmed defects

| # | Severity | Finding | Where | Repro result |
|---|---|---|---|---|
| N1 | Moderate | "n (x%)" with the total stated elsewhere ("N = 200 … 45 (37.5%)") is never checked. The total is collected (`maxN`) but never used. This is the most common format in tables. | 503 (comment), 526–527 | n_pct_with_N (45/200 is 22.5%, not flagged), maxNUsed |
| N2 | Moderate | A p-value written with < is not compared with the CI. "HR 0.75 (95% CI 0.60–0.94), p < 0.001" passes, though the CI implies p of about 0.01. | 514 | p_strict_mismatch |
| N3 | Moderate | The ratio check matches the English word "or" (the search ignores case), so "aspirin or clopidogrel 75 mg (range 100 to 325 …)" is reported as a Problem: "estimate 75 is outside its CI". | 505 (`'gi'` with `a?OR`) | or_word |
| N4 | Low | Any percentage over 100 is a Problem, including a relative change ("rose by 150%"). | 503 | over100 |
| N5 | Low | "x% (n/N)" (percentage first) is not checked. | 500 | pct_first |
| N6 | Low | Only ratio estimates are checked against their CI. A mean difference outside its CI (−2.1, CI −1.5 to −0.4) passes. The description says "estimates outside their CI" without limiting it to ratios. | 505, 531 | md |

## Checked and working
- n/N (x%) with rounding to the stated decimals, "of", and thousands separators; a wrong percentage is flagged.
- Ratio estimate outside its CI; CI that excludes 1 with p = 0.08 (with the p implied by the CI); p = 0 and p > 1 style checks.
- The same phrase followed by different numbers is listed as Check.
- Speed: 250,000 characters in under 0.1 s.

## Proposed fixes (none made)
1. N1: When the text gives N = …, check "n (x%)" against it, as Check (not Problem), since a subgroup may use another total.
2. N2: Compare p < and p ≤ against the p implied by the CI, as Check.
3. N3: Match OR, HR and RR in capitals only, or require "odds ratio" and the like when written in lowercase.
4. N4: Skip percentages over 100 when the words around them say increase, rise, higher or change.
5. N5: Also read the x% (n/N) order.
6. N6: Check mean differences and betas against their CI (estimate inside the interval only, no log-scale test), or say in the description that only ratios are checked.
Each fix gets a regression test from the repro above.

## Questions
None. These are rule changes with no clinical judgement involved.
