# Tool 17 audit: Report text miner (read-only)

Code: `source/app/tools-b.js` 139–211 (word lists 140–146, FINDINGS 147–162, `RT.mineText` 164–186, tool 188–210).
Repro: `node tool-audits/17-report-text-miner-repro.js source/app` (made-up report sentences). Output: `test-results/17-report-text-miner-repro.txt`.
No code or tests were changed. The tool already says it is rule-based and that a hand-checked sample is needed before publication; these findings show where that check would disagree.

## Confirmed defects

| # | Severity | What happens (reproduced) | Where |
|---|---|---|---|
| X1 | High | Negation reaches across a comma to the next finding: "No hemorrhage, scattered chronic microbleeds." → Microbleeds Absent. | line 172: negation looked for in the 7 words before the term, stopped only by but/however/which...; commas don't stop it. |
| X2 | High | A long negated list loses the "No" after 7 words: "No acute infarct, hemorrhage, hydrocephalus, extra-axial collection, mass effect or microbleeds." → Microbleeds Present. | line 171 (`slice(-7)`). |
| X3 | High | Structured templates: "Microbleeds: none." and "Microbleeds: 0" → Present. | NEG_POST line 141 has no "none"/"0"; no rule for "term: value". |
| X4 | High | Any hematoma counts as intracerebral hemorrhage: "scalp hematoma" and "subdural hematoma" → ICH Present. | FINDINGS.ich terms line 150 include bare "hematoma". |
| X5 | Moderate | "Mild mass effect without midline shift." → Midline shift Present, because "mass effect" is one of its terms and Present outranks Absent. | FINDINGS.shift line 158; rank line 166. |
| X6 | Moderate | Microbleed counts: two counts in a sentence give the larger (12 + 3 → 12); a count after the term "(n=5)" is not read; a nearby number is taken as the count: "Series 7 image 22 shows a microbleed" → 22, "Since 2019 two new microbleeds" → 2019. | line 177 (looks back 4 words, takes the leftmost number, keeps the maximum). |
| X7 | Moderate | Aneurysm size: "4 x 3 mm" → 3 mm; "previously 5 mm, now 7 mm" → 5 mm. | line 178 (first "number mm" after the term). |
| X8 | Moderate | Fazekas: "periventricular 2, deep 1" and "grade II" give Present with no grade; "Fazekas 1-2" gives 1. | grade regex line 155. |
| X9 | Low | "History of ICH in 2019" counts as Present for this report; "Likely chronic microbleed" counts as Uncertain (Q2). | no history rule; "likely" in UNC line 142. |

## Works correctly
- "No microbleeds" Absent, "Possible microbleed" Uncertain, "Three lobar microbleeds" count 3, "Fazekas grade 2", "4 mm aneurysm", and "No hemorrhage, but scattered microbleeds" all read right.
- Sample MRI reports: Microbleeds 12 present / 3 uncertain / 6 absent / 9 not mentioned (summary in the output file).
- Source sentence column lets a reviewer check each answer. Speed: 50k reports × 6 findings about 0.6 s.

## Recommended fixes (need approval)
1. X1–X2: end a negation at commas that start a new finding phrase and at "with/and" before a new positive term; replace the 7-word window with "same clause" logic; add the reproduced sentences as tests.
2. X3: read "Finding: none/no/absent/0/negative" as Absent and "Finding: N" as a count.
3. X4–X5: remove bare "hematoma" from ICH (keep intraparenchymal/intracerebral/lobar hematoma); give midline shift and mass effect separate findings.
4. X6–X7: read counts after the term, sum separate counts in one sentence when they name different locations (or flag), ignore numbers next to "series/image/year"; for size, take the largest dimension of "a x b mm" and the latest value after "now/currently" (or flag both).
5. X8: read regional Fazekas (keep both numbers) and Roman numerals; flag ranges.
6. X9: optional "history" status, decided by you (Q1, Q2).
7. Add a small hand-labelled test set of made-up sentences (about 100) with expected answers, and report agreement in the tool.

## Questions for you
- Q1: Should "history of X" be a separate status (History) rather than Present?
- Q2: Should "likely" and "probable" count as Present or Uncertain?
- Q3: For microbleeds, should separate location counts be added up?
