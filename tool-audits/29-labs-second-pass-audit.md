# Labs: second-pass safety audit (Dec 16, 2026)

Asked for: Selim's "TAL Labs Second-Pass Safety Audit and Remediation" (Dec 16, 04:40 UTC). Scope is Labs only. This file is the audit; the fixes come after it, and their report is `29-labs-second-pass-fixes-report.md`.

## 1. Preflight

| Item | Finding |
|---|---|
| Git clone | `/home/claude/tal`, branch `main`, HEAD `90e8dd9` (last push, Dec 16). |
| Working source | `research-toolkit/source/app/` in the channel folder. This holds 90e8dd9 **plus** the unpushed Tools 4–27 batch (report 28). None of the Tools 4–27 changes touched `engine.js` or the Labs part of `tools-a.js`; `ui.js` and `template.html` are unchanged since 90e8dd9. |
| Labs fixes 1–5 present | Yes, in `source/app/engine.js` (`resolveUnit`, `ANALYTES` buncr/nonhdl/ica/urea, mg/L factors, `near2` exact repeats) and `tools-a.js` (`withQual`, `One row per anchor date`). `t_labfix.js`: all passed. |
| Authoritative engine | `source/app/engine.js`. `source/app/build.py` inlines it, with `app/ui.js` (Labs page) and `app/tools-a.js` (pipeline step `labs`), into `TAL-offline.html`. The pipeline step calls the same `E.run` and `E.tables` (`RT.E`). |
| Second engine copy | `source/engine.js` (with `source/ui.js`, `source/template.html`, `source/build.py`) builds the older `lab-cleaner-offline.html`. Its engine differs from the app's only in `scrubText` (38 diff lines), but **the HTML itself was last built Dec 15 06:05 UTC, before fixes 1 and 4**: it has no `mg/L` conversions and no BUN/creatinine ratio, urea, ionized calcium or non-HDL labs (checked by searching the file). |
| `TAL-offline.html` | A fresh build of the current source is byte-identical to it. |
| Baseline tests (scratch build `/tmp/l2/build/app`) | t_labfix all passed; t_lab 0 errors; test2.js 55 ok / 0 fail; test_wt.js 9 ok / 0 fail (on both engines); t_tools 257/257; t_shared 73/73; t_deid 50/50; t_diff 44/44; t_merge 63/63; t_harm8/9/10 28/58/34; t_quant 25/25; t_run, t_ui, t_harm2–7 fails 0; t_harm.js exits 1 (the same pre-existing failure). |

## 2. Confirmed defects

Every example below was run on made-up data with the current engine (`/tmp/l2/s/repro.js`).

### L1. Patient IDs lose leading zeros and are rounded. Critical
- Where: `engine.js` `normMrn` (line 237). Used for lab rows (`run`, line 436), age/sex sheet (595), anchor sheet (651), the earlier de-identification key (694), and anchor counts on the Labs page (`ui.js` 290, 295).
- Repro: `"00123"→"123"`, `" 0012 "→"12"`, number `123.4→"123"`, text `"123.0"→"123"`. Rows for `00123` and `123` became one patient and the second was removed as a "duplicate". Rows for `123.4` and `123` at the same time were flagged as one patient with two different values.
- Consequence: two patients' results can be merged, de-duplicated against each other, matched to the other's anchor date, or given one study ID.

### L2. A blank unit is assumed to be the standard unit and kept. High
- Where: `resolveUnit` returns `how: 'missing'` with the lab's unit; `run` only adds the flag "unit missing, assumed …".
- Repro: glucose `5.5` with a blank unit is kept as **5.5 mg/dL** (it is almost certainly 5.5 mmol/L, about 99 mg/dL). The value then feeds the wide table, mean/median, eGFR and KDIGO.
- For a lab TAL does not recognise, blank or unknown units are kept whenever every row agrees; a blank row next to a unit is left out only as a "unit mismatch".
- This goes against Selim's recorded decision 1 (Dec 15): missing or unknown units are excluded from quantitative analysis by default.

### L3. No way to resolve a unit on purpose. High
There is no setting to say "this lab's blank unit is mg/dL, per the lab manual", and nowhere a reason would be recorded.

### L4. Plausibility exclusions can't be restored, and the label mixes up three ideas. Moderate
- Values outside a default limit are left out, with a flag and a count; that part is not silent.
- But:
  - there is no way to put a flagged value back;
  - the flag and reason say "outside range", the same word used for the file's reference range;
  - the limit's source is not on the row;
  - many defaults are TAL's own judgement, not an authoritative reference (decision 3).
- Repro: potassium 0.9 and glucose 2800 left out; the glucose hint says "looks like mg/L", which is wrong for a value that big.

### L5. Values like "<6" are averaged as if exact. High
- Where: `run` matching, `pickM === 'mean' | 'median'`, and the clean-only "one result per day: mean".
- Repro:
  - The mean of `<6` and `10` is reported as **8**; the qualifier column says "mean includes < or >".
  - With "half the limit" chosen it is 6.5, and `>` values are kept at the limit.
- Lowest and highest picks compare `<6` with `5` as 6 against 5, so the order is really unknown; this is not flagged.

### L6. KDIGO uses a baseline that can be after the index date. Critical
- Where: `run`, extra measures (`cell.base` = the matched value), creatinine block.
- Repros:
  - E1: matched value 2.0 on day +1 was the baseline.
  - E5: pre-index 1.0 (day −4) was passed over for 1.3 on day +1.
  - E6: a post-index 0.8 became the baseline, with no follow-up, so no stage.
  - E7: a mean was used as the baseline and dated to the anchor day.
  - E2 and E4: the 1.5× rule only counts values within 7 days of the baseline's date. A rise seen later is reported as **stage 0**, not as "can't be assessed".
- Pre-index baseline, closest to index, lowest in the lookback and post-index follow-up are not shown separately. Neither the baseline's date nor the rule used is in the output.
- A single value gives a blank stage (correct), but the output does not say why.

### L7. No review categories, pre-export summary, ID attention list or provenance sheet. Moderate
- Each row says only Used / Not used and lists its flags.
- Missing:
  - Accepted / Needs review / Excluded;
  - a unit status;
  - the conversion factor;
  - the original ID;
  - a count of IDs that need attention;
  - a record of hand-made lab mappings with their history;
  - the software version.

### L8. The older Lab cleaner page is out of date. Moderate
- `lab-cleaner-offline.html` and its artifact (`KA1survSicW1pWe2z6HMaz`) were built before fixes 1 and 4.
- Its source (`source/engine.js`, `source/ui.js`) is a second copy that drifts.

## 3. Proposed changes (only what the spec asks for)

| # | Change | Default |
|---|---|---|
| A | `normMrn`: trim only. Leading zeros, letters, letter case, inner spaces and decimals are kept; numbers are written as they are (`123.4` stays `123.4`), never rounded. A text ID of digits ending in `.0` loses the `.0`, the same rule Selim approved for the Sheet merger. A blank never matches. Each row keeps `Original patient ID`. The log and the summary list IDs that need attention: IDs stored as numbers (leading zeros may already be lost, and can't be recovered), IDs that differ only by leading zeros, and IDs that differ only by letter case. They are never merged. | — |
| A2 | Earlier de-identification key: an exact match first. A key ID that matches a data ID only after removing leading zeros, with exactly one candidate, is reused so study IDs stay the same, and the key file marks it. | keeps study IDs stable |
| B | Unit status on every row: `same`, `converted`, `missing`, `recognised, not convertible`, `unrecognised`, `spelling guess` (+ converted), `no unit needed`, `as written` (lab TAL doesn't recognise, unit TAL knows), `resolved by you`. Missing and unrecognised (and not-convertible) rows are excluded from quantitative analysis by default, for every lab, also labs TAL doesn't recognise. Originals stay on the row. | excluded (Selim's decision 1) |
| B2 | Unit resolution per lab: "blank (or this unit) in *lab* means *unit*", with a reason that is required. It's on the Labs page (step 2) and in the pipeline step (`unitfix` + `unitwhy`). The row is then included as "Needs review" and the resolution goes into the provenance sheet. | none |
| C | Plausibility: the reason becomes "outside plausibility limit", and the row's flag shows the rule and its source. The log and methods name these as plausibility limits, not reference intervals or diagnostic cut-offs. Restore by source row with a required reason (Labs page results and pipeline `restore` + `restorewhy`). A restored row is "Needs review". Defaults stay as they are; Selim decides whether judgement-based limits should stay. | excluded, restorable |
| D | Mean and median in the window (and the clean-only daily mean) are **not computed** when a censored value is in the set. The cell is blank, with the reason "mean not computed: n censored values". A new setting lets the investigator choose "use the values as set under 'Results like <0.2'"; the output and methods then name the substitution. Lowest/highest picks that compare a censored value whose order is unknown are flagged. The existing keep/half/exclude choice is unchanged. | not computed |
| E | Creatinine (extra measures on): new columns for the pre-index baseline, its date (days from index), the rule used, the lowest value before index, the stage and why. The baseline comes only from values before the index day, within the creatinine window's "days before". Rule choices: most recent before index (default), lowest before index, or the old behaviour "matched value (legacy; may be after the index date)". Index-day values (calendar day 0) are never the baseline, but count as follow-up. KDIGO stage 1: rise of 0.3 mg/dL or more within 48 h. 1.5×, 2× and 3× the baseline are counted from creatinine values from the index day to 7 days after the index. Stage 3 also when 4.0 mg/dL or more with an acute rise. If no pre-index baseline exists, there is no stage and the reason is given. If no follow-up value falls in a KDIGO window, there is no stage and the reason is given; stage 0 only when follow-up exists in the windows. A censored baseline gives no stage. | most recent before index |
| UI | Status column (Accepted / Needs review / Excluded from quantitative analysis) and reason on every row. New columns are appended to "All rows cleaned" and "Flagged rows". A "Review summary" (counts: imported, accepted, needs review, excluded, missing unit, unrecognised unit, duplicates, censored, IDs needing attention) is on the results page, with a "show rows" list for each count, in the workbook and in the pipeline report. | — |
| P | A "Provenance" sheet: engine version, run time, settings, plausibility limits with sources, unit resolutions and reasons, restorations and reasons, hand-made lab mappings with their history (saved setups become version 4 and keep `mapHistory`; older setups still load), anchor and window choices, aggregation method and the KDIGO definition. | — |

### Compatibility

| Change | Effect |
|---|---|
| Output schema | New columns are appended at the end of "All rows cleaned" and "Flagged rows". New sheets: "Review summary", "Provenance". Creatinine extra-measure columns are added after the existing ones. No column is renamed or removed. |
| Results change on purpose | Blank-unit rows are now left out. IDs `00123` and `123` stay apart, so a lab sheet with text IDs and an anchor sheet where Excel dropped the zeros will no longer match. The log counts this and the summary lists the IDs. A mean or median with a censored value becomes blank. The KDIGO stage now uses a pre-index baseline. |
| Saved setups | Older setups load. New settings default as in the table above. Setups that relied on the old KDIGO baseline can choose "legacy". |
| Pipeline steps | They keep running. New optional settings default to the new safe behaviour. |

### Test plan (made-up data only)

`t_labsafe.js`, a new file, covers:
- IDs (zeros, decimals, letters, spaces, blanks, case, numbers);
- each unit status and the resolution;
- plausibility flag, source, restore and boundaries;
- censored single, mixed, upper and lower, and the aggregation setting;
- the six KDIGO scenarios plus mean pick and censored baseline;
- the review summary and provenance;
- pipeline step, CSV text and workbook build (XlsxW) carrying the exclusions;
- the 5 earlier fixes.

The Labs page is tested in jsdom: the summary and drill-down, the unit resolution control and restore. All existing suites are rerun, plus `test2.js` and `test_wt.js` on the app engine.
