# Tool 8: Medication adherence (PDC) — read-only audit

Date: Dec 16, 2026. Scope: Medication adherence only (`source/app/tools-a.js` lines 446–468). No code or tests changed.
Evidence: `08-medication-adherence-repro.js` (made-up data only), output in `test-results/08-medication-adherence-repro.txt`.
Run: `node tool-audits/08-medication-adherence-repro.js source/app`.

## What the tool does
Groups fill rows by patient and drug (or class, or any drug). The period starts at the first fill and lasts N days (default 365). Each fill covers days from its fill date (shifted forward past earlier supply if "shift" is on). PDC = covered days / N; MPR = total supply of fills in the period / N; adherent if PDC ≥ cut-off (default 0.8).

Sample data: guesses are correct; 20 patient-class periods, 80% adherent, median PDC 0.83.

## Confirmed defects (each reproduced)

| # | Severity | Finding | Where | Repro |
|---|---|---|---|---|
| A1 | High | Exact duplicate fill rows (an export that repeats rows) are shifted forward as extra supply: PDC 0.493 becomes 0.986 and the patient flips to adherent. | line 460 (no duplicate check) | check 2 |
| A2 | High | Leading zeros merge patients: "00123" and "123" become one patient "123" with PDC 0.986 (each alone ≈ 0.49). | `RT.mrn` line 455 | check 5 |
| A3 | High | The period is always N days from the first fill, with no end of observation (death, data end, leaving the plan). Two perfect monthly fills with the data ending 60 days in give PDC 0.164, "not adherent", with no warning. | lines 456–461 | check 1 |
| A4 | Moderate | Adherence cut-off typed as a percentage (80) makes everyone non-adherent (PDC 0.986 → No); a blank cut-off makes everyone adherent (PDC 0.082 → Yes). | line 462 `+P.cut` | check 6 |
| A5 | Moderate | Dropped rows are not counted: blank ID, unreadable date, supply written as text ("30 days"), zero supply. The note says nothing. | line 455 filter | check 4 |
| A6 | Moderate | A reversed claim (negative supply) is dropped, but the original fill still counts (90 days covered). | line 455 `x.s > 0` | check 3 |
| A7 | Moderate | Period length: a negative value gives a 1-day period (PDC 1, MPR 30, adherent). | line 456 | check 7 |
| A8 | Moderate | Days-supply guess picks an unrelated column ("Days to event"). | line 450 guess `/supply|days/i` | check 12 |
| A9 | Moderate | A saved column missing in a new file is swapped for a guess ("Fill" → "Fill date") without saying so. | core.js:126 | check 12b |
| A10 | Low | A drug outside the reference list is split by strength ("Drugzumab 10 mg" and "drugzumab 20 mg" are two measures, each PDC 0.49 instead of one at 0.99). | line 455 | check 9 |
| A11 | Low | A fractional supply (7.5) covers 8 days for PDC but 7.5 for MPR. | line 460 | check 11 |
| A12 | Low | A typo in days supply (for example 20,000,000) makes the loop run that many times (64 ms here; a larger typo can freeze the page). | line 460 | check 8 |

## Potential risks (need his rule)
- R1 Period starts at the first fill; many study designs start at an index date (for example discharge) and count days before the first fill as uncovered.
- R2 MPR counts the full supply of the last fill even when it runs past the period end (one common definition; others truncate).
- R3 Switching drugs inside a class carries leftover supply forward (check 10: 180 days covered). This is the usual class-level rule but should be stated.
- R4 Hospital stays are not removed from the denominator.
- R5 A blank drug cell gives a blank "Drug or class" group.

## Performance
600,000 fills (50,000 patients): about 0.9 s.

## Test coverage
Smoke run only in `t_run.js`; no value checks.

## Recommended fixes (none made)
1. A1: treat identical rows (same patient, drug, date, supply) as one fill by default, and count and list them.
2. A2: merger ID rules (zeros and case kept, `123.0` → `123`, blank never matches).
3. A3: add an optional end-of-observation column (death, last date in data) or a study end date; shorten the period to it and say how many periods were shortened. Warn when a period runs past the last fill date in the whole file.
4. A4: accept 80 as 80% (or refuse values above 1 with a clear message); refuse a blank cut-off.
5. A5, A6: count each kind of dropped row in a note; offer to net a reversal against its matching fill (same patient, drug, date).
6. A7, A12: refuse a period of 0 or less, and a supply above a set limit (for example 365), flagging those rows.
7. A8, A9: narrow the supply guess to "supply"; refuse missing saved columns (`strictCols`).
8. A10, A11: group unlisted names by the typed name without strength; round supply consistently for PDC and MPR.
9. Regression tests for each.

## Questions for Selim
- Q1 Should the period start at the first fill (now) or at an index date from the cohort?
- Q2 What should end a period early: death, last follow-up, a study end date, or all of these?
- Q3 For identical repeated fill rows, count once (my suggestion) or keep both?
