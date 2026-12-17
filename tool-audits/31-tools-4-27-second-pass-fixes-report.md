# TAL Tools 4–27: second-pass safety fixes

Date: December 16, 2026. Follows the second-pass audit (`30-tools-4-27-second-pass-audit.md`) and Selim's four decisions plus "Start fixes".
Made-up data only. Nothing was pushed to GitHub. Software tests show the code does what is described here; they are not scientific validation.

## Decisions applied

| Question | Selim's decision | What TAL does now |
|---|---|---|
| Q1 Risk-score missing items | Option 1: score plus missing count, with safeguards | Observed points, unknown-item count, highest possible score and a status per score. The score itself is blank unless every item is valid. Missing or invalid items are never scored 0. No risk category is given (see Limits). |
| Q2 CHA2DS2-VASc sex | Require column and values | The Sex column is required, and the values that mean female must be typed. TAL no longer guesses them. |
| Q3 Unclear date columns | Stop, ask, save answer | One day/month order per column. When a column is unclear, TAL stops and asks with an example. The answer is kept per column and saved in pipeline and Labs setup files. |
| Q4 Comorbidity coding | ICD-10 only, report ICD-9 | Only ICD-10-shaped codes are matched. ICD-9 and unreadable codes are counted, not scored, and those patients are marked incomplete. |

## Findings fixed

### Dates (H1, H2, M1, M2, M4, L2; shared date code, Labs, De-identifier, time-to-event, stats-ready export)
- H1: "auto" now decides one order per column from all of its dates, never cell by cell. A column with only dates like 04/05/2024 is unclear: TAL stops and shows buttons "Day first" and "Month first" with an example. Dates where both readings are the same (04/04) need no answer.
- H2: time-to-event and the stats-ready export now read every date in a column the same way, so the false "end before index" and wrong ISO dates are gone.
- Conflicting columns (one is clearly day first, another clearly month first) are each read their own way. Choosing one order for every column still works.
- M1: with an order chosen, dates that cannot be in that order (15/03 when month first) are left unreadable and counted in a note.
- M2: plain numbers count as Excel day numbers only from 1000 to 109999, so 3.5 is no longer a date.
- M4: the date setting and the per-column answers are saved in pipeline files and the Labs setup, and restored when loaded. The answers show above the tool with a Clear button.
- L2: the option labels now read "Work it out per column; ask when unclear", "Month/day/year (US) for every column" and "Day/month/year for every column".
- Labs page and the Labs pipeline step use the same rule for the lab, anchor and birth date columns. The log says how each column was read.

### Stroke and bleeding risk scores (H3, H4, M6, M7, M9, L1)
- H3: each score has five columns: the score (blank unless complete), observed points, highest possible, unknown items, and a status. The status is "Complete" or "Unavailable: missing or invalid items (the observed points are a partial sum, not a validated score)". Highest possible uses each item's own weight (CHA2DS2-VASc: age up to 2, stroke 2, the rest 1; HAS-BLED: each item 1).
- H4: an item column that is not chosen makes the score unavailable for everyone, with a note naming it. It no longer scores 0.
- M6: the female values must be typed. If male values are typed too, any other value counts as unknown. If not, other values count as not female and are listed in a note. A value typed as both stops the run.
- M7: ages outside 0–120 are invalid. "80 years", "90+", ">89" and "≥90" are read.
- L1: each blank cell is counted once in the notes.
- M9: the new columns reach the stats-ready export; an unavailable score stays blank there, not 0.
- The tiles count complete and unavailable patients per score. Medians use complete scores only.
- The sample-data example on the tool page and the built-in pipeline template now fill in "F, Female" and "M, Male", because the made-up Cohort uses those values.

### Comorbidity scores (H5, H6, M5, part of L6)
- Each code in a cell is sorted by its shape into ICD-10, ICD-9 or unreadable. Only ICD-10 codes are matched against the ICD-10 lists.
- H5: ICD-9 E860–E879 no longer flag fluid and electrolyte disorders, and E890 no longer flags hypothyroidism. The ICD-9 note now counts every ICD-9 code (dotted, undotted, V codes, an "ICD9:" prefix).
- Codes written E8xx or E9xx with no dot could be either system. If the file has any code that can only be ICD-9, they are taken as ICD-9; otherwise as ICD-10. A note says which and asks to check them.
- H6, M5: new columns per patient: ICD-10 codes scored, ICD-9 codes (not scored), unreadable codes (not scored), codes with an unreadable date (not used), and Coverage. Coverage is "Complete", "Incomplete: …" with the reasons, "No codes in the window" or "No diagnosis codes". "ICD10:I21.4" and "ICD-10-CM: N18.6" are now read. Free text, short codes like "I5" and SNOMED codes are counted as unreadable.
- The misleading "codes used" tile is gone. Tiles now count complete patients and each kind of code. The median Charlson index uses complete patients only.
- A note says a patient marked incomplete may have conditions that are not scored, so a 0 is not evidence of no disease.
- Clean ICD-10 data gives exactly the same flags and scores as before (checked against the earlier code).

## Tests

All runs below were done by me on the scratch build of `source/app` and read line by line.

| Test file | Result |
|---|---|
| t_dates.js (new) | 29 passed, 0 failed |
| t_dates_ui.js (new, page tests) | 14 passed, 0 failed |
| t_risk.js (new) | 26 passed, 0 failed |
| t_comorb.js (new) | 36 passed, 0 failed when given the earlier code folder; 35 of 35 without it (the comparison is skipped) |
| t_tools.js | 257 passed, 0 failed |
| t_deid.js | 51 passed |
| t_diff.js | 44 passed |
| t_merge.js | 63 passed |
| t_shared.js | 73 passed |
| t_labsafe.js / t_labsafe_ui.js | 108 / 15 passed |
| t_harm8, t_harm9, t_harm10, t_harm10ui, t_quant | 28, 58, 34, 21, 25 passed |
| t_diffui, t_mergeui | 5, 5 passed |
| t_ui.js | every tool page runs (tool fails 0), no script errors |
| t_run.js, t_lab.js, t_labfix.js, t_harm2–7, t_dnd.js, t_list, t_nav, t_perf | no failures |

Known older failures, unchanged by this work:
- t_harm.js exits 1: a missing "Column profile" extra after the earlier harmonizer rebuild.
- test2.js: 2 expected fails (creatinine baseline on the index day, under the approved KDIGO rule; "default ranges drop impossible values").
- t_dnd.js logs "Choose the column for Diagnoses: ICD-10 code" on a reordered pipeline. I checked: the earlier code logs the same.

### Why existing tests changed
No assertion was removed or loosened. Each change gives the answer the new rule asks for, or follows the approved behaviour:
- t_diff.js, t_merge.js: the US sample dates are unclear, so the test now chooses month first, as a user would.
- t_tools.js: one Labs check answers its unclear date column. The risk-score block was rewritten for the approved rules (blank is unknown, sex values required, missing column makes the score unavailable); clean data still scores 7. The ICD-9 check now matches the new note wording and also checks that the patient is marked incomplete.
- t_deid.js: one block answers its unclear column. The "When" block now expects TAL to ask, then checks the shift after a day-first answer.
- t_run.js: the risk-score step gives the female and male values.

## Files changed (source/app only)
core.js, engine.js, tools-a.js, tools-b.js, app.js, ui.js, template.html; tests t_diff.js, t_merge.js, t_tools.js, t_deid.js, t_run.js; new tests t_dates.js, t_dates_ui.js, t_risk.js, t_comorb.js.
Not changed: Percival, the master sgs/ folder, source/app/sgs/ (checked byte for byte), the figure engine, and every other tool. A copy of source/app and the offline file from before this work is kept in the session.

## Builds
- TAL-offline.html rebuilt; sha256 7d13e2cb0652d44a531b3f846e38a032d54d2f0741a026c2c2e54b64e3f42d83. Two fresh builds gave the same bytes.
- TAL page republished: version 1797403766-e68b, same link.
- GitHub: not pushed. This batch, the Tools 4–27 fixes (report 28) and the Labs second pass (report 29) are all still local.

## Limits
- No risk category is given. Selim's rule allows a category only when the whole score interval falls in one validated category; TAL has no validated cut-offs built in, so it gives none rather than inventing them.
- The ICD shape check is not a full code check: a code with an ICD-10 shape that is not real (for example I21XYZ) still matches. A full check needs the ICD-10-CM code set.
- Time zones in dates (M3) are still dropped; not part of the approved fixes.
- The figure engine items (M8, L3–L5) are unchanged, as agreed.
- In every tool, an empty column choice still means "let TAL guess from the column names".
- Codes on the index day are still counted (L6, open choice), with a note.
- Not opened in a real browser; page tests use jsdom.
