# Tool 9: Category harmonizer — follow-up audit (read-only)

Date: Dec 16, 2026. Scope: Category harmonizer (`source/app/tools-a.js` from line 698, engine `harmon.js`, approval `harmcore.js`). No code or tests changed.
This tool already had a full audit and rebuild on Dec 16 (`harmonizer-audit.md`, 30 findings; `harmonizer-report.md`; `legacy-migration-report.md`). This pass does not repeat that work. It re-runs the existing tests and probes cases those tests do not cover.
Evidence: `09-category-harmonizer-repro.js` (made-up data only), output in `test-results/09-category-harmonizer-repro.txt`.
Run: `node tool-audits/09-category-harmonizer-repro.js source/app`.

## Existing tests, re-run today
t_harm8 28/28, t_harm9 58/58, t_harm10 34/34 passed.

## What still holds from the rebuild (checked)
Approval is enforced: an unapproved, edited or forged mapping leaves the column unchanged. Codes "01", "1" and "001" stay apart. Male and Female are not merged even with loose spelling. "No history of stroke" stays apart from "history of stroke". "Type 1" and "Type 2" stay apart. Column values that are dates are read with TAL's main date reader (tools-a.js:663, 733), so invalid dates in the data are not misread.

## Confirmed defects (each reproduced)
All suggestions below are marked "?" (needs your confirmation) on the page. The problem is that the page offers a one-tap "Confirm all N suggestions" button (app.js:543, harmcore.js:223), and after that one tap plus "Approve this version" they are written into the column. The repro does exactly those two steps.

| # | Severity | Finding | Where | Repro |
|---|---|---|---|---|
| H1 | High | Words with opposite clinical meaning are grouped as a close spelling: "Hypotension" joins "Hypertension", "Hypokalemia" joins "Hyperkalemia". After Confirm all + Approve, Hypotension is written as Hypertension. | spelling-distance grouping, harmon.js:32 (allowed letters) and the typo step in `groupWords` (harmon.js:659 on) | check 1 |
| H2 | High | A plain "no" is taken as a short form of "not positive" or "not sure". In a column with positive, not positive, negative, no: "no" is written as **Yes** after Confirm all + Approve. "not sure" ends in No. | short-form rule, harmon.js:712–723 (prefix of the first word) | checks 2, 2b |
| H3 | High | Negated answers are sorted as Yes by the ready-made yes/no list: "not positive", "non-positive", "not yes" → Yes ("not present" is handled correctly). | yes/no rule lines harmon.js:89–90 (No list lacks a general "not") | check 2 |
| H4 | Moderate | A yes/no column named "Test" is matched to the Hispanic ethnicity list: "yes" → "Hispanic or Latino", "no" → "Not Hispanic or Latino". | list guessing, harmon.js:631–640 (column name only breaks ties) | check 2c |
| H5 | Moderate | Date cut points typed in other forms are misread or ignored: "13/04/2024" becomes 2025-01-04; "2024-02-30" becomes 2024-03-01; "May 1 2024" is ignored and the column falls back to years. The label shows the misread date. | `parseIso` harmon.js:930, used for cuts at line 978 | check 3 |
| H6 | Low | When a saved recipe's column is missing in a new file, the column is left unchanged (correct), but the message says "No columns chosen yet" instead of naming the missing column. | tools-a.js `want` filter in the harmonize run | check 4 |

## Potential risks
- R1 "Confirm all" is the fastest path and its warning counts suggestions without naming the risky ones.
- R2 Ready-made lists are starter sets (already noted in the earlier report); more clinical opposites (hyper/hypo, pre-, non-, ab-normal) are likely beyond the two shown.

## Recommended fixes (none made)
1. H1: never offer a close-spelling merge when the two words differ in a known meaning-changing prefix (hyper/hypo, pre, non, un, ab, anti, in), and keep a small list of clinical opposite pairs to block.
2. H2: drop the prefix-of-first-word short form for words like "no" and "not"; only accept a short form when the short word is not itself a real answer (yes, no, none, neg, pos).
3. H3: add "not" / "non-" negation handling to the yes/no list (any "not X" where X is a Yes word becomes No, or stays unsorted for review).
4. H4: when two ready-made lists score the same, prefer yes/no over ethnicity unless the column name says ethnicity or Hispanic.
5. R1: make "Confirm all" skip close-spelling, short-form and list suggestions that fall in the risky groups above, and list them by name for one-by-one review.
6. H5: read cut points with TAL's main date reader and refuse dates that don't exist.
7. H6: name the missing column in the message.
8. Regression tests for each.

## Questions for Selim
- Q1 Should "Confirm all suggestions" stay, or should risky suggestion types (close spellings and short forms) always need one-by-one confirmation?
