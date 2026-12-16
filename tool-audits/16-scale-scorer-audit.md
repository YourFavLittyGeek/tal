# Tool 16 audit: Scale scorer (read-only)

Code: `source/app/tools-b.js` 107–138; scale definitions `refdata.js` 228–236 (SCALES).
Repro: `node tool-audits/16-scale-scorer-repro.js source/app` (made-up answers). Output: `test-results/16-scale-scorer-repro.txt`.
No code or tests were changed.

## Scale content
Item counts, item ranges and bands match the published NIHSS (15 items, 0–42), PHQ-9, GAD-7, MoCA (7 domains, 30, +1 for 12 or fewer years), mRS, Barthel (Shah bands) and Epworth, as I know them. This is a check from my knowledge, not against the source papers here. Hand check: PHQ-9 25 = Severe with the item-9 safety flag; 0 = Minimal. MoCA 25 + education point = 26 Normal. Both reproduced.

## Confirmed defects

| # | Severity | What happens (reproduced) | Where |
|---|---|---|---|
| K1 | Moderate | Values inside the range but not allowed are scored: PHQ-9 item 1.5 gives total 1.5; Barthel feeding 7 (allowed 0, 5, 10) gives 97 "Slight dependence". | line 123 checks only low and high. |
| K2 | Moderate | Items are matched to the scale by the order the columns were ticked. An export sorted 1, 10, 11…, 2, 3 puts items under the wrong ranges. Here NIHSS was caught as out of range; where the ranges happen to fit, nothing would show. | lines 119–123. |
| K3 | Moderate | "Items allowed missing" prorates every scale, including NIHSS and MoCA: NIHSS with ataxia untestable sums to 10 and is reported as 11. NIHSS untestable items are normally left out of the total, not prorated (Q1). | line 126. |
| K4 | Low | Reverse items written as a range ("1-3") are ignored without a message (total 0 instead of 12). | line 121. |
| K5 | Low | Own scale with the highest value left blank treats it as 0, so every answer is "out of range". | line 120 (`+P.max`). |
| K6 | Low | An out-of-range item is also reported as "items missing" in the flags ("item outside its range; 4 items missing"). | line 130. |
| K7 | Low | MoCA with blank education gets no point and no flag. | line 126. |

## Works correctly
- Sample PHQ-9 survey: 22 scored, 2 not scored, 1 value out of range, median 14.
- Out-of-range values block the total and are flagged; the item-9 flag works; wrong item counts are stopped with a clear message.
- Speed: 300k PHQ-9 rows about 0.5 s.

## Recommended fixes (need approval)
1. K1: add allowed values per item where the scale defines steps (Barthel 0/5/10/15, all others whole numbers), flag others as out of range.
2. K2: match items by the number in the column name when every ticked column has one, and show the item-to-column list before scoring.
3. K3: per-scale missing rule: no proration for NIHSS and MoCA (leave blank, or for NIHSS total of tested items if you choose, Q1); proration allowed for PHQ-9/GAD-7/Epworth up to the number you set.
4. K4–K7: accept ranges in reverse items, require a highest value for own scales, word the flags correctly, flag missing education.

## Questions for you
- Q1: NIHSS with untestable (UN) items: total of the tested items, or leave the total blank?
- Q2: How many missing PHQ-9 items should be allowed before the total is left blank (commonly 1–2)?
