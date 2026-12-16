# Labs: clean and match — fixes 1 to 5 (approved by Selim, Dec 16 2026)

Scope: only the critical and high findings 1 to 5 from `01-labs-clean-and-match-audit.md`. Findings 6 and 7 (moderate, low) were not touched. No change to censored-value numbers or to KDIGO rules. Made-up data only. Not pushed to GitHub. Tool 2 not started.

## Files changed
- `source/app/engine.js` (and `source/engine.js`, kept byte-identical because the older engine tests load it): units, analyte table, repeat rule, wide-table qualifier, wording.
- `source/app/tools-a.js`: one line (pipeline step finds the wide sheet under either name).
- `source/app/template.html`: the "Remove exact repeats" label.
- `source/test2.js`: one existing assertion replaced (see Fix 5), nothing removed or loosened elsewhere.
- `source/app/t_labfix.js`: new regression tests (76 checks).
- `TAL-offline.html`: rebuilt; the TAL page at the same link updated to the same build.
- `test-results/t_labfix.txt`: output of the new tests.
- Not rebuilt: the old standalone `lab-cleaner-offline.html`.

## Exact corrections
1. Units (audit C1, L2). `resolveUnit`: a string that is a known real unit (mg/L, nmol/L, mmol/L, ...) is never treated as a misspelling of another unit; if the lab has no conversion for it, the row is flagged "unrecognised unit" and left out. Explicit conversions added: mg/L → mg/dL ×0.1 for every lab kept in mg/dL (creatinine, BUN, glucose, calcium, magnesium, phosphorus, bilirubin, fibrinogen, LDL, HDL, total and non-HDL cholesterol, triglycerides); creatinine mmol/L → mg/dL ×1000/88.4. A genuine spelling guess (e.g. "mg/dk") is still read but is now a flag that shows in Flagged rows, not only a note. Original value and unit stay on every row. Missing units: unchanged (still flagged "unit missing, assumed …"), see open decision 1.
2. Qualifiers (audit H2). The wide table ("One row per patient" / "per anchor date") has a new column after each lab's value: "<lab> qualifier" with < or >, or "mean includes < or >" / "median includes < or >" for averaged cells. It flows into the pipeline output, "send to TAL", the CSV and the workbook, and is described in the Data dictionary. The number itself is still set by the user's existing "Results like <0.2" choice; nothing new was invented.
3. Pipeline crash (audit H1). The `labs` step now reads "One row per anchor date" when every anchor date is kept. Earliest/latest/every-date selection is unchanged (tested).
4. Test names (audit H3). New separate labs, checked before the others: BUN/Creatinine ratio (unitless), Non-HDL cholesterol (mg/dL; mmol/L ×38.67), Calcium, ionized (mmol/L; mg/dL ÷4.008, mEq/L ×0.5), Urea (mmol/L; mg/dL ÷6.006, g/L ×16.65). BUN no longer matches plain "urea" or ratios; creatinine no longer matches "BUN/Cr"; HDL no longer matches non-HDL or HDL ratios; LDL no longer matches ratios; total calcium no longer matches free/ionized calcium; "Phosphatase, alkaline" now recognised. LDL/HDL and cholesterol/HDL ratios are left unrecognised (their own lab, no range) rather than mislabelled. The four new labs have no default plausible range (open decision 3).
5. Repeats (audit H4). Repeat = same patient, lab, time, qualifier and the same value after unit conversion, with a tolerance only for floating-point rounding (1e-9 relative). The 2% rule is gone. Label, log and methods text now say a result in two units counts only when the numbers match exactly after conversion.

## Tests executed (on a scratch copy of the changed files, made-up data)
- `t_labfix.js` (new): 76 of 76 passed, including every audit example (creatinine 10 mg/L → 1 mg/dL; bilirubin 8 mg/L → 0.8; Troponin "<6" keeps "<" in wide, pipeline and clean-only outputs; "Use every date" gives 2 rows; 30 test names; urea 40 mg/dL → 6.66 mmol/L urea; free calcium stays 1.2 mmol/L ionized; sodium 140/142/150 all kept).
- `test2.js`: 55 ok, 0 fail. `test_wt.js`: 9 ok, 0 fail. `t_run.js`: 33 tools, 0 fails. `t_harm9.js` 58/58, `t_harm10.js` 34/34, `t_quant.js` 25/25.
- Browser-level (jsdom 24 installed in a scratch folder, scratch build): `t_lab.js` 0 errors (no assertions, by design of that script), `t_ui.js` 0 errors and 0 tool fails (template 1 "Labs around the MRI date" now 9 columns wider, later steps still run), `t_nav.js` ok, `t_dnd.js` 0 errors (its "Choose the column for Diagnoses" message was there before the fixes too), `t_harm10ui.js` 21/21.
- Changed existing assertion in `test2.js`: it expected 88 µmol/L and 1.0 mg/dL at the same time to be merged as one result. 88 µmol/L is 0.9955 mg/dL, not exactly 1.0, so under the approved exact-only rule both rows are now kept and flagged as two different values at one time; the assertion now checks that. This follows your rule; see open decision 2 if you want rounding-aware matching across units instead.

## Independent reference checks (from molar masses and unit definitions, computed in the tests, not taken from the engine)
- mg/L → mg/dL = 0.1 (1 dL = 0.1 L).
- Creatinine 113.12 g/mol: µmol/L → mg/dL = 0.011312, agrees with 1/88.4 (0.011312) within 0.02%.
- Urea 60.06 g/mol: mg/dL → mmol/L = 10/60.06 = 1/6.006. Urea mg/dL → BUN mg/dL = 28.014/60.06 = 0.466, so reading urea as BUN overstated it 2.14 times.
- Calcium 40.078 g/mol: mmol/L = mg/dL ÷ 4.008; divalent, so mEq/L ×0.5 = mmol/L.
- Non-HDL uses the cholesterol factor 38.67 (mg/dL per mmol/L, cholesterol 386.65 g/mol).
These are software checks against standard constants; they are not a clinical validation.

## Open clinical or methodological decisions
1. Missing units (finding 6, not implemented): still assumed and flagged, never silent. Should rows with a blank unit be left out by default instead?
2. Same draw in two units with lab rounding (88 µmol/L next to 1.0 mg/dL at the same time): now two values. Keep, or count as one when they agree at the reported decimals?
3. Default plausible ranges for the four new labs (BUN/creatinine ratio, non-HDL, ionized calcium, urea): none for now. Do you want defaults, and from which source?
4. Qualifier format: separate column chosen (keeps numbers usable in later steps). Prefer a single text cell like "<6"?
5. Saved setups that mapped a name by hand (e.g. "Free calcium" to Calcium) keep that saved choice; only automatic detection changed.

## Decision on the open choices
Dec 15, 2026, 9:05 PM ET: Selim chose to keep all five as they are. No further Labs changes.

## Selim's later Labs decisions (Dec 15, 2026, 9:27 PM ET), recorded, not yet implemented
These replace his 9:05 PM "keep all five as they are". No Labs code has been changed for them; implementation waits for his go-ahead.
1. Missing or unknown units: excluded from quantitative analysis by default; original values preserved and flagged.
2. Same draw in different units: may count as one observation when the values agree within reported precision; keep both source records and their provenance.
3. Plausible ranges: from configurable, authoritative, analyte-specific references; no invented universal ranges.
4. Qualifiers: keep the separate structured column, and also display values such as "<6".
5. Manually saved name mappings: preserved with versioning and provenance.
Seen during the Sheet merger cycle: Labs' ID cleaner (`normMrn`) also rounds decimal ID numbers and removes leading zeros; worth deciding with item 5 above.
