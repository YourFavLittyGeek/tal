# Tool 23: De-identifier, read-only audit (Dec 16, 2026)

Code: `source/app/tools-b.js` lines 438–459 (run 446–458). Shared: `engine.js:283` `scrubText` (also used by Labs exports), `core.js:50` `RT.isDateCol`, `engine.js:237` `normMrn` via `RT.mrn`, `core.js:125` cols guess.
Repro: `node tool-audits/23-deidentifier-repro.js source/app` (made-up data only). Output: `test-results/23-deidentifier-repro.txt`.
No code or tests were changed.

## Confirmed defects

| # | Severity | Finding | Where | Repro result |
|---|---|---|---|---|
| I1 | High | Only columns that are at least 80% ISO dates (2024-05-01) or real Excel dates get shifted. US-style dates (05/01/2024) and a date column with some "pending" entries keep their real dates, while the tile says "1 date columns shifted". | 452, core.js:50 | usDates |
| I2 | High | The default list of columns to remove leaves DOB, Date of birth, Insurance ID and Encounter CSN in the output. With shifting on, a birth date moves by 30 days at most. | 443 (drop guess) | dropDefault |
| I3 | High | Rows with a blank patient ID all get one study ID and one shift, so different patients become one. 00123 and 123 also become one study ID (leading zeros removed). | 450, 454 (`RT.mrn`) | blankIds |
| I4 | High | When an earlier key made with shifting off is loaded, its patients have shift 0, so their dates stay real when shifting is now on, while new patients are shifted. No warning. | 448 (`RT.num(...) || 0`), 457 | keyReuse (S0001 and S0002 unchanged, S0003 moved 7 days) |
| I5 | Moderate | The free-text scrub misses names without Dr or Nurse in front ("Mr. Smith", "Patient John Smith"), ages over 89, street addresses, towns and written dates ("January 3"). It also blanks clinical numbers such as "15.25 mL" and "BP 120/80". The tool's note says it catches common patterns only. | engine.js:283–289 | scrub |
| I6 | Moderate | The key stores MRNs with leading zeros removed ("000456" is saved as "456"), so linking back gives the wrong MRN where zeros matter. Your Sheet merger rule was to keep leading zeros. | 448, 450, 456 | keyZeros |
| I7 | Moderate | Date shifting is off by default, so dates stay real unless it is turned on. | 444 (`def: false`) | sampleCohort was run with shifting on to compare |
| I8 | Low | Study IDs follow row order, so a file sorted by MRN gives study IDs in MRN order. | 450 | order |
| I9 | Low | An empty "Columns to remove" list is replaced by the guess again, so you can't choose to remove nothing. | core.js:125 | emptyDrop |
| I10 | Low | A shift of 0 is changed to +1, so +1 is twice as likely as any other shift (24,026 vs about 12,000 of 60,000 with largest shift 2). A largest shift of 0 means 30. | 450 | shiftSpread |

## Risk, not a defect
- From my knowledge (not checked against the rule text): HIPAA Safe Harbor asks for all date parts except the year to be removed, so shifted dates fit a limited data set or expert determination, not Safe Harbor. The tool doesn't claim Safe Harbor. A one-line note would help researchers pick the right IRB category.

## Checked and working
- Study IDs come from a secure random source; each patient keeps one shift across all their rows and date columns. An earlier key with shifts keeps the same IDs and shifts.
- The key is a separate table with a note to store it apart.
- Emails, phone numbers and long digit runs are caught; "Dr. Jane Doe" is caught.
- Speed: 200,000 rows with shifting and scrubbing in 1.0 s.

## Proposed fixes (none made)
1. I1: Detect date columns with the shared date reader, shift every date it can read, and list date-like columns or cells it couldn't shift.
2. I2: Add birth, DOB, insurance, member, account, encounter, CSN and accession-style names to the default list, and show the list for review.
3. I3: Keep leading zeros, and leave out rows with a blank patient ID with a count, unless you choose otherwise.
4. I4: When a loaded key has no shift column or shift 0 and shifting is on, stop and ask whether to give those patients a new shift (which changes their dates against earlier exports) or keep 0.
5. I5: Add Mr, Mrs, Ms, Miss and Mx titles, ages 90 and over, written month-day dates and street patterns. Keep numbers followed by a clinical unit if you agree (Q3).
6. I6: Store the MRN exactly as written in the key.
7. I7: Turn shifting on by default (Q2).
8. I8: Hand out study IDs in random order.
9. I9: Let an empty list mean remove nothing once you've opened the setting.
10. I10: Draw again on 0 instead of using +1, and treat a largest shift of 0 as an error.
Each fix gets a regression test from the repro above. I5 touches `scrubText`, which Labs exports also use, so Labs would get the same change.

## Questions
- Q1: Rows with no patient ID: leave them out with a count, or give each row its own study ID? I suggest leave them out and list them.
- Q2: Turn date shifting on by default? I suggest yes.
- Q3: In free text, keep numbers followed by a clinical unit (mL, mm, mg) and blood pressures? I suggest yes; all other long numbers stay blanked.
