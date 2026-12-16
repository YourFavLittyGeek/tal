# Tool 18 audit: Test chooser (read-only)

Code: `source/app/tools-b.js` 217–278; statistics `source/app/stats.js` 77–132.
Repro: `node tool-audits/18-test-chooser-repro.js source/app` (made-up data). Output: `test-results/18-test-chooser-repro.txt`.
Statistics check: `tool-audits/18-stats-vs-scipy/gen.js` + `cmp.py`, output `test-results/18-stats-vs-scipy.txt` (scipy 1.18.1 installed in the work container only, not added to TAL).
No code or tests were changed.

## Statistics against scipy
On the same made-up samples, TAL matches scipy to about 1e-15 for: Welch and Student t, paired t, Mann-Whitney (asymptotic, with and without ties), Wilcoxon signed-rank (approximate, zeros dropped), chi-square (2×3, and 2×2 without Yates), Fisher 2×2, one-way ANOVA, Kruskal-Wallis, Pearson r/p and Spearman ρ/p. Pearson CI differs by 7e-6 (TAL uses 1.96).
Choices worth knowing (not defects): the 2×2 chi-square has no Yates correction (scipy's default has it: p 0.035 vs 0.061 on one table), but Fisher is used whenever an expected count is under 5; rank tests always use the normal approximation (S7).

## Confirmed defects

| # | Severity | What happens (reproduced) | Where |
|---|---|---|---|
| S1 | High | A yes/no outcome coded 0/1 is treated as ordinal and compared with Mann-Whitney; the same outcome written Yes/No gets chi-square. The test (and the summary, as mean ± SD instead of counts and %) depends on how the column is coded. | line 245: numbers with 7 or fewer distinct values become "ordinal". |
| S2 | High | Categories that differ only in case are kept apart: group B answered "Yes"/"No", group A "yes"/"NO", the same answers, and chi-square runs on a 2×4 table with every row fully separated. | line 256 (`RT.str(x).trim()`, no case folding). |
| S3 | Moderate | Paired outcome set to "Categories": the card recommends McNemar but the test that runs is Wilcoxon signed-rank (the note says so, the card doesn't). | lines 231 and 251; no McNemar in stats.js. |
| S4 | Moderate | Values that aren't numbers ("<5", "n/a") are dropped from the groups with no count: 9 rows, 3 dropped, only "n=3" per group shows. | line 263. |
| S5 | Moderate | "Unknown" (or "NA") in the group column becomes a group of its own, so a two-arm comparison turns into Kruskal-Wallis across three groups. | line 253. |
| S6 | Low | Without a table, "Work it out from the data" is treated as numbers (line 237), so a categorical question gets a t-test or Mann-Whitney recommendation. | line 237. |
| S7 | Low | Rank tests use the normal approximation even for tiny groups: [1,2,3] vs [4,5,6,7] gives p 0.052, the exact p is 2/35 = 0.057. | stats.js 86–98. |

## Works correctly
- Sample (NIHSS by anticoagulant): Mann-Whitney, 22 vs 14.
- Normality rule (15+ per group and |skew| under 1) is conservative; independence assumption is stated; more than 12 groups is stopped.

## Recommended fixes (need approval)
1. S1: treat an outcome with exactly two values (0/1, Yes/No, any two labels) as categorical; show counts and % for it.
2. S2: compare categories ignoring case and extra spaces; show the merged spellings in a note.
3. S3: add McNemar (exact for small discordant counts) for paired two-category outcomes, and run what the card recommends.
4. S4–S5: count and show rows dropped as not numeric or with blank group; offer to treat Unknown/NA/Missing in the group column as missing (Q1).
5. S6: without a table, ask for the outcome type instead of assuming numbers.
6. S7: exact Mann-Whitney and Wilcoxon p-values for small samples without ties (for example total n under 20), with a note.
7. Keep the scipy comparison as a regression test with stored expected values (no scipy needed in TAL).

## Questions for you
- Q1: Should Unknown/NA/Missing in the group column be left out by default?
- Q2: Should the 2×2 chi-square offer Yates correction, or stay without it (Fisher already covers small counts)?
