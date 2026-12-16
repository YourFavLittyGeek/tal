# Tool 12 audit: Medication normalizer (read-only)

Code: `source/app/tools-a.js` 889–932 (`medNormalizer` 890–903, `FREQ` 905, `RT.parseDose` 906–912, tool 913–932).
Shared: `medNormalizer` is also used by Exposure windows (line 367) and Medication adherence (line 454), so name-matching fixes reach those tools too.
Repro: `node tool-audits/12-medication-normalizer-repro.js source/app` (made-up text only). Output: `test-results/12-medication-normalizer-repro.txt`.
No code or tests were changed.

## Confirmed defects

| # | Severity | What happens (reproduced) | Where |
|---|---|---|---|
| M1 | High | "25 mg three times daily" and "300 mg four times daily" give Times per day 1 and a daily dose a third or a quarter of the true one. "three times a day" and "TID" work. | FREQ line 905: tid/qid rules have "three/four times (a\|per) day" but not "...daily", so the once-daily rule matches the word "daily". |
| M2 | High | Name "Eliquis 5 mg tablet" with instructions "take 2.5 mg BID" gives dose 5, daily 10 (true 2.5 and 5). The strength printed in the name wins over the dose in the instructions. | line 926 joins name then instructions; line 907 takes the first number with a unit. |
| M3 | High | Combinations: "sacubitril-valsartan" → valsartan (ARB); "amlodipine-benazepril" → benazepril (ACE inhibitor); "carbidopa/levodopa" and "carbidopa-levodopa" → not recognised, while "levodopa/carbidopa" works. | line 899 picks the longest single key found in the text; only the exact listed order of a combo is a key. |
| M4 | Moderate | Text that says the drug is not taken is still mapped: "allergic to aspirin", "warfarin stopped", "no ASA", "ASA allergy" all → the drug, with no flag. Exposure windows and Adherence inherit this. | line 899 (containment only). |
| M5 | Moderate | "every 8 hours", "every 6 hours", "every other day" give no Times per day and no daily dose (q8h, q6h, every 12 hours do work). Rows are left blank, not wrong. | FREQ line 905. |
| M6 | Moderate | Liquid "10 ml of 100 mg/ml twice daily" → dose 10 ml, daily dose 20 (ml). The Daily dose column mixes units (mg, ml, units) with only the unit column to tell them apart. | line 907 first number+unit; line 911. |
| M7 | Low | Blank medication cells are counted as "rows recognised": 2 blank + 1 known + 1 unknown shows "3 rows recognised". | line 930 (total rows minus not-recognised). |
| M8 | Low | Your own mapping "ASA 81 = aspirin \| Antiplatelet" writes the same text as class and group; there is no way to give a group. | line 892. |
| M9 | Low | The note says "about 190 drugs"; the list has 168 generics (394 names with brands). | line 930 vs refdata.js DRUGS. |

## Risks (not reproduced as wrong output)
- R1: The name-column guess `/drug|med|name|description/` would take a patient "Name" column if it comes first (line 917). Not run.
- R2: A saved column that no longer exists is swapped for a guess (shared core.js:126, seen in earlier tools).
- R3: "take 1-2 tablets" uses no tablet count (correct to leave unknown), but nothing flags the range.

## Works correctly
- Brands map to generics (sample: 95 rows recognised, 0 unknown). Hyphenated brand "Solu-Medrol", alone or with a dose, matches.
- TID/BID/q12h/"three times a day" read right; PRN flagged.
- Speed: 300k rows about 0.6 s.

## Recommended fixes (need approval)
1. M1: add "three/four/two times daily" and "every 6/8/12/24 hours" and "every other day" (0.5) to FREQ. Tests for each wording.
2. M2: read dose from the instructions column first; use the name's strength only when the instructions have none, and flag rows where both give different numbers.
3. M3: recognise a combination when two listed generics appear joined by / or -, in either order; output both generics and mark it as a combination instead of picking one.
4. M4: add a "Possible not taken" flag for allergy/stopped/no/discontinued/held words near the name. Flag only; don't drop or remap (question Q1).
5. M6: keep the Daily dose but add a warning count for rows whose unit is ml or a concentration; don't convert ml to mg (needs the concentration, question Q2).
6. M7–M9: count blanks separately; allow `name = generic | class | group`; fix the note.

## Questions for you
- Q1: Should "allergic to"/"stopped" text be flagged only, or left out of the generic name column?
- Q2: For liquids with a concentration ("100 mg/ml"), should TAL work out mg, or leave ml and flag?
- Q3: For combinations, one row with both generics, or a 0/1 column per generic?
