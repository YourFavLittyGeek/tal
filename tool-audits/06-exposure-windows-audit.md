# Tool 6: Exposure windows — read-only audit

Date: Dec 16, 2026. Scope: Exposure windows only (`source/app/tools-a.js` lines 354–401). No code or tests changed.
Evidence: `06-exposure-windows-repro.js` (made-up data only), output in `test-results/06-exposure-windows-repro.txt`.
Run: `node tool-audits/06-exposure-windows-repro.js source/app`.

## What the tool does
For each patient row it reads an anchor date, finds that patient's medication rows (matched by ID), keeps drugs on the filter list (generic or brand, via the shared medication normalizer), builds an exposure interval start → stop (or start + days supply, or an assumed length, or "still on"), adds grace days to the stop, and writes four columns per drug, class, or "any": at anchor (Yes/No), in N days before (Yes/No), days since last start, days since stop.

Sample data: guesses are correct (Index Date, Medication, Start Date, Stop Date); result DOAC 13, Vitamin K antagonist 5.

## Confirmed defects (each reproduced)

| # | Severity | Finding | Where | Repro |
|---|---|---|---|---|
| E1 | High | Leading zeros merged: patient "00123" gets patient "123"'s warfarin (both show Yes). | `RT.mrn` at lines 379, 387 → engine.js:237 | check 1 |
| E2 | High | A cohort row with a blank ID picks up medication rows with a blank ID (shows Yes). | lines 379, 387 (no blank check) | check 2 |
| E3 | High | An unreadable stop date ("unknown") is treated as no stop, so with the default "Treat as still on" the patient is on the drug 17 months later. Not counted anywhere. | lines 375–376 | check 4 |
| E4 | High | Time of day: anchor "2024-01-01 14:00" with stop "2024-01-01" gives "No at anchor" and "0 days since stop"; a start at 15:00 on a date-only anchor day gives No for both columns. Dates are compared to the millisecond, not by day. | lines 374–375, 389–390 | check 7 |
| E5 | Moderate | "Days since stop" includes the grace days: stop Jan 1, grace 30, anchor Mar 1 shows 30, true value 60. | line 377 then 393 | check 6 |
| E6 | Moderate | A drug not in the reference list matches the filter only if the cell is exactly its name: "drugzumab" matches, "Drugzumab 10 mg" does not, silently. | line 372–373 | check 9 |
| E7 | Moderate | Stop before start (a typo) is not flagged and still counts: "in 90 days before = Yes", days since start 10, days since stop 20. | lines 375, 390, 393 | check 5 |
| E8 | Moderate | Days supply written as text ("30 days") is unreadable and silently becomes "still on"; the numeric 30 gives the right No. | line 375 (`RT.num`) | check 13 |
| E9 | Moderate | A saved column that is missing in a new file is swapped for a guess ("Stop" → "End of supply") without saying so. | core.js:126 | check 15 |
| E10 | Moderate | Days-supply guess picks an unrelated column ("Hospital days"), which would set stop dates from hospital stay length. | line 361 guess `/supply|days/i` | check 16 |
| E11 | Low | A repeated cohort row is counted twice in "Patients on the drug" (chart says 2 for one patient). | line 394 | check 3 |
| E12 | Low | A misspelt filter entry ("apixiban") is ignored with no warning; only "No matching drugs" if nothing at all matched. | line 368, 399 | check 10 |
| E13 | Low | Blank filter + unlisted drugs: each raw text becomes its own column set ("drugzumab 10 mg", "drugzumab 20 mg", "study drug a"). | line 378 | check 11 |
| E14 | Low | Look-back left blank becomes 0 and the column is named "in  days before"; a negative look-back (−30) is accepted. | line 382, 397 | check 12 |
| E15 | Low | Patients with a blank or unreadable anchor get blank cells with no count in the notes. | line 388, 399 | check 14 |

## Potential risks (not defects; need a decision or real data)
- R1 Start on the anchor day counts as "on at anchor" (check 8). Many study designs count only exposure before the anchor day. Needs his rule.
- R2 "In N days before" includes the anchor day and anyone on at the anchor. The label could be read as "before only".
- R3 Default for no stop and no supply is "still on" forever. A safer default may be to flag these.
- R4 The four default filter drugs are anticoagulants only; the class split depends on the shared reference list (169 lines, starter set).
- R5 Days since last start uses the latest start on or before the anchor, even if that course stopped long before.
- R6 Overlapping or repeated fills are not merged; this matters only for days-since figures, not Yes/No.
- R7 IDs: `123.0` → `123` (matches the merger rule he approved); zeros are stripped (conflicts with his merger rule "zeros kept").

## Performance
50,000 patients × 10 medication rows, two classes: about 0.75–0.8 s. No concern.

## Test coverage
Only a smoke run in `t_run.js` line 11 (it checks the tool runs, not the values). No test for any of E1–E15.

## Recommended fixes (none made)
1. E1, E2: use the merger ID rules (zeros and case kept, `123.0` → `123`, blank never matches) and count blank-ID rows on both sides in a note.
2. E3, E8: count unreadable stop dates and supply values in a note; give them their own choice (default "flag, do not count as on") instead of falling into "still on". Read "30 days" as 30.
3. E4: compare by calendar day when either side is date-only (same approach as the merger and Version diff).
4. E5: report days since the real stop date; grace only changes Yes/No.
5. E6, E12, E13: match unlisted drugs by whole word in the cell, list filter entries that matched nothing, and group unlisted raw text under the typed filter name.
6. E7: flag and count rows where stop is before start; leave them out of exposure.
7. E9: refuse a missing saved column (`strictCols`), as done for Version diff.
8. E10: narrow the supply guess to "supply" / "days supply" only.
9. E11, E14, E15: count patients once in the chart, refuse blank or negative look-back, count blank anchors.
10. Add regression tests for each confirmed defect.

## Questions for Selim
- Q1 Does a drug started on the anchor day count as exposed at the anchor (R1)?
- Q2 For a medication with no stop date and no supply, should the default stay "still on", or become "flag and leave out"?
- Q3 Should grace days also extend the "in N days before" window (they do now), or only "at anchor"?
