# Labs: second-pass safety fixes (Dec 16, 2026)

Asked for: Selim's "TAL Labs Second-Pass Safety Audit and Remediation". Scope was Labs only. The audit came first (`29-labs-second-pass-audit.md`, defects L1–L8). This file reports the fixes. No other tool was changed, Percival was not touched, and nothing was pushed to GitHub.

All tests use made-up data. Passing tests show that the software behaves as written. They do not validate any clinical definition.

## 1. Where things stand

| Item | State |
|---|---|
| Git | `/home/claude/tal`, branch `main`, HEAD `90e8dd9`. Nothing committed or pushed. |
| Working source | `research-toolkit/source/app/` holds 90e8dd9, plus the unpushed Tools 4–27 batch (report 28), plus this Labs work. |
| Files changed by this work | `engine.js`, `ui.js`, `template.html`, the `labs` step in `tools-a.js`, `t_labfix.js` (3 checks updated, see section 5). New: `t_labsafe.js`, `t_labsafe_ui.js`. |
| Files not changed | Legacy page `lab-cleaner-offline.html` and its `source/engine.js`; legacy `test2.js`; `sgs/`; every other tool. |
| Offline build | `research-toolkit/TAL-offline.html` was rebuilt. A second fresh build from source is byte-identical (sha256 `1cccfc47…f8584d`, 2,216,312 bytes). |
| TAL page | Same link. New version `1797400262-3886`. |
| Engine version string | `TAL Labs engine 2026-12-16 (Labs second pass)`. It is written to the Provenance sheet. |

## 2. What changed, by part of the spec

### A. Patient IDs (L1)
- IDs stay text exactly as written. Leading zeros are kept, decimals are kept, and no arithmetic or rounding is done. Two forms are tidied: a number stored as `123.0` becomes `123`, and spaces at either end are trimmed. The trimming is noted on the row.
- A blank ID never matches anything. Its row is excluded as "missing MRN".
- No case folding. `AB12` and `ab12` are kept apart.
- IDs that differ only by leading zeros (`00123` and `123`) or only by letter case are kept apart. They are marked **Needs review** and listed under "Patient IDs needing attention".
- IDs that the file stored as numbers are disclosed in a row note and in that list. They are not marked for review (see decision 4).
- Anchor sheet and age/sex sheet: an ID that matches a lab-file ID only after removing zeros or changing case is **not matched**. It is reported in the log and in the attention list.
- De-identification with an older key: an exact match always wins. An older key whose ID differs only by leading zeros is reused only when exactly one current ID fits it, and the key sheet says "matched after leading zeros (older key: X)". When two current IDs could claim the same older key, neither reuses it.
- The display copy is kept separate from the identity. "Original patient ID" is a new column, shown as `[removed]` when de-identifying.

### B. Missing and unknown units (L2, L3)
- Every unit gets one of these statuses:

  | Unit status | Meaning |
  |---|---|
  | missing unit | No unit in the file. |
  | converted | Recognised and converted. |
  | same unit | Already in the standard unit. |
  | recognised, not convertible | Known unit with no conversion to the standard unit. |
  | unrecognised unit | Not a unit TAL knows. |
  | spelling guess | Matched as a likely misspelling. |
  | resolved by you | Set by the investigator, with a reason. |
  | no unit needed | Analyte has no unit. |
  | as written | Kept as the file wrote it. |
  | calculated | eGFR computed by TAL. |
- Missing, unrecognised and not-convertible units are **excluded from every number** by default. The original value and unit are kept on the row, and the reason is stated.
- A spelling guess is used, but the row is marked for review.
- **Resolving a unit:** on step 2 of the Labs page, each problem unit has a "Resolve as…" control and a required reason box. In the pipeline step the format is `Lab | unit in file | unit to use | reason`. A resolution is used only if it has a reason and the chosen unit has a conversion. It never overrides a unit TAL already recognised. The unit and reason are written on the row and in Provenance.
- The exclusion carries through to all outputs. All of these are tested:
  - The wide table cell is empty, with the reason.
  - Clean results and Matched values.
  - Pipeline output and CSV.
  - The Excel workbook keeps the row with "Used = No: missing unit".

### C. Plausibility limits (L4)
- These are now called plausibility limits everywhere. The log and the methods text say they are meant to catch impossible values and are **not reference intervals or diagnostic cut-offs**. The reference range in the file is still handled separately, and so are KDIGO thresholds.
- Out-of-limit values are excluded from numbers but stay in the workbook. The flag shows the value, the limit and its source. The source can be "limit you typed for this lab", "default limit you edited", or the built-in source.
- Values exactly on a limit are kept.
- **Restore:** in the "Check before saving" list, an excluded out-of-limit value can be restored. A reason is required. The restore is matched by row, lab and value, so a saved setup can't restore a different row in another file. A restored value is used and marked for review. Restore lifts only a plausibility exclusion, never a unit or ID exclusion. Pipeline format: `row | reason`.
- Limits stay configurable per lab. No limits were added or changed.

### D. Censored values (<, >, ≤, ≥) (L5)
- The qualifier is always kept. A "Censored" column shows the original, for example `Yes (<6)`, and censored rows are marked for review.
- **Mean and median that would include a censored value are not computed by default.** The cell is left blank with the reason, and "Mean or median not computed (censored values)" becomes its own missing-data reason. This holds whether all or only some of the values are censored. Nothing is silently set to 0, to half the limit, or to the limit.
- New choice "Compute with the value at the limit". The cell then carries "includes < or >", a note naming the method, and the method is written in the methods text and in Provenance. The existing "half the limit" setting still works and is named the same way.
- Highest or lowest with a censored value in the window: the value keeps its qualifier, and the note says the order is uncertain.
- Clean only, one value per day with "daily mean": a day that includes a censored value is not averaged. All of that day's rows are kept and flagged.

### E. Creatinine baseline and KDIGO (L6)
The definition used now:

| Item | Rule |
|---|---|
| Baseline | Only creatinine **before the anchor day**, within a look-back (default: the creatinine window's days before; can be set). |
| Default baseline rule | The most recent value before the anchor. "Lowest before the anchor" can be chosen instead. |
| What is shown | The lowest value before the anchor is always shown, with its day. The note says how many candidates there were. |
| Follow-up | Values from the anchor day onward. An anchor-day value is follow-up only and never the baseline. |
| Stage by ratio | Follow-up up to day 7: 1.5× stage 1, 2× stage 2, 3× stage 3. |
| Stage by rise | A rise of 0.3 mg/dL or more within 48 hours, where the later value is a follow-up value: stage 1. |
| Stage 3 by peak | A peak of 4 mg/dL or more with an acute rise. |
| Not staged | No value before the anchor, only one value, a censored baseline, or creatinine not in mg/dL. The reason is given. |
| Censored follow-up | A `<` follow-up value is not used for a rise. A `>` value is counted at its limit, with a note. |

The wide table gains these columns: KDIGO stage, baseline, baseline day, baseline rule, lowest before anchor (and its day), and KDIGO note. The methods text and the log state the definition.

Before this change, KDIGO could use an anchor-day or later value as the baseline. That old behaviour was **not kept as an option**, because it is scientifically wrong.

### Labs page and outputs (L7)
- Every row now has a status: **Accepted / Needs review / Excluded from quantitative analysis**, with the exact reason. Excluded rows are never hidden. They stay in "All rows cleaned" and never enter Clean results or any number.
- New "Check before saving" box under the results tiles. It shows these counts:
  - rows imported, accepted, needs review, excluded
  - missing unit, unrecognised unit, not convertible
  - spelling guesses, resolved units
  - outside a plausibility limit, restored
  - exact repeats, same-time conflicts
  - censored
  - IDs needing attention
- Pressing a count lists its rows (first 300; all of them are in the workbook).
- "All rows cleaned" gains 8 columns **at the end**: Status, Reason, Original patient ID, Recognised lab, Unit status, Conversion factor, Censored, Resolved or restored by you. Existing columns keep their positions. Clean results gains Status and Reason at the end. The wide table gains a "<lab> note" column.
- New sheets:
  - **Review summary**: the same counts.
  - **Provenance**:
    - software version
    - limits and their sources
    - censored handling and aggregation method
    - unit resolutions and restorations, with reasons
    - lab-name mapping history (each manual change, with the date)
    - anchor, window and pick settings
    - KDIGO baseline rule
    - repeats and de-identification
- The pipeline `labs` step has the same review tiles, both new sheets, and three new settings: censored aggregation, unit resolutions and restorations.

### Older lab cleaner page (L8)
Not changed. See decision 5.

## 3. Saved setups and pipelines (schema changes)
- Setup file version **4**. New fields:
  - `cleaning.censAgg` (`block` or `asset`)
  - `cleaning.restore` (`[{row, reason, lab, value}]`)
  - `extra.kbase` and `extra.kLook`
  - `mapHistory`
  - `labs[name].unitFix` (`{"<unit in file>": {unit, reason}}`)
- Older setups (v1–v3) still load. They get the safe defaults: no means over censored values, no restorations, no unit resolutions.
- Engine config fields added: `censAgg`, `unitFix`, `restore`, `mapHistory`, `kbase`, `kLook`. All are optional.
- **Behaviour changes for existing pipelines and setups:**
  - A mean or median pick now leaves a cell blank where a censored value is present, unless the user chooses to compute at the limit.
  - Rows with a blank unit are now excluded. Before, they were assumed to be in the standard unit.
  - IDs with leading zeros are no longer merged with their zero-less form.
  - KDIGO no longer stages patients with no creatinine before the anchor.
  - The exclusion reason "outside range" is now "outside plausibility limit".

## 4. Tests

| Suite | Result |
|---|---|
| `t_labsafe.js` (new, engine and pipeline) | **108 passed, 0 failed.** |
| `t_labsafe_ui.js` (new, Labs page in jsdom) | **15 passed, 0 failed.** |
| `t_labfix.js` (the 5 earlier fixes) | All passed. |
| `t_tools` | 257/257 |
| `t_shared` | 73/73 |
| `t_deid` | 50/50 |
| `t_diff` | 44/44 |
| `t_merge` | 63/63 |
| `t_harm8`, `t_harm9`, `t_harm10` | 28/28, 58/58, 34/34 |
| `t_harm10ui` | 21/21 |
| `t_quant` | 25/25 |
| `t_diffui`, `t_mergeui` | 5/5 each |
| `t_lab`, `t_ui`, `t_run`, `t_dnd`, `t_harm2–7`, `t_nav`, `t_perf` | No errors and no failures. Same as before. |
| `test_wt.js` | All ok. |
| `t_harm.js` | Exits 1, the same pre-existing failure as before this work. |
| `test2.js` (legacy, not edited) | 2 failures on the TAL engine, both caused by intended changes. It still passes on the legacy engine. |

The 2 `test2.js` failures on the TAL engine:
1. It expects the old label "outside range".
2. Its KDIGO case uses an anchor-day value as the baseline, which the new rule correctly refuses ("no baseline").

**What the new tests cover:**
- **IDs:** zeros, decimals, letters and case, spaces, blanks, numeric IDs, anchor-sheet near matches, de-identification key reuse.
- **Units:** all five unit cases; resolution with and without a reason; resolution to a unit with no conversion; resolution of an unrecognised lab; exclusion carried into the wide table, pipeline, CSV and Excel.
- **Plausibility:** boundaries and extremes; the rule and source in the flag; restore with no reason, a mismatched value, or the wrong exclusion; log and methods wording.
- **Censored values:** single, mixed, upper and lower; mean and median blocked; substitution named; half the limit; clean-only daily mean.
- **KDIGO:** the 6 scenarios from the spec plus anchor-day values, the 48-hour rise, a censored baseline, the look-back, a window with 0 days before, stages 2 and 3, and day-11 follow-up.
- **Status and outputs:** status counts add up; drill-down; column positions; the new sheets.
- **The 5 earlier fixes:** each checked again.
- **Labs page:** unit resolve control; summary and drill-down; restore needing a reason; resolution used on rerun; saved workbook contents; setup v4 round trip and an older setup getting the safe default; no script errors.

**Test changes, documented in the files:**
- `t_labfix.js`: 3 checks now expect the spec's behaviour. They now expect that creatinine in nmol/L is not convertible and is excluded, that a missing unit is excluded rather than assumed, and that the mean-qualifier check selects the substitution method explicitly. None was deleted or loosened.
- `test2.js`: not edited. It is reported above instead.

**Real defect found by the page test and fixed:** the Restore button used `CSS.escape`, which some browsers lack. It now finds the reason box without it.

**Not tested:** a real browser (no browser here can open the page; jsdom only), Windows desktop Excel, and the older `lab-cleaner-offline.html`.

## 5. Decisions for Selim (each has a default in place)
1. **KDIGO baseline.**
   - Default rule: most recent creatinine before the anchor.
   - Default look-back: the creatinine window's days before.
   - Ratio uses follow-up up to day 7.
   - Anchor-day values count as follow-up only.

   Your study protocol may define these differently, for example as the lowest value in 7 to 365 days before the anchor. "Lowest" and a custom look-back are available.
2. **Plausibility limits marked "Clinical judgement".** Some built-in limits have no published source. They are labelled as judgement in the output. The default keeps them on.
3. **Censored values.** The default leaves means and medians blank. The other choice is "compute at the limit", which is named in the output. Censored rows also go to Needs review; say if that is too noisy.
4. **IDs stored as numbers** are disclosed but not sent to review. The alternative is to send them to review.
5. **Older "Lab cleaner and window matcher" page** (`lab-cleaner-offline.html`). It predates fix 1 (mg/L) and fix 4 (urea, ionized calcium, non-HDL, BUN/creatinine ratio), and it has none of this pass's safety fixes. Recommendation: retire it, or keep it with a clear "legacy, not maintained" banner. Rebuilding it would create a second engine to keep in step. No change was made.
6. **Same-draw results in two units** (your earlier decision 2) remain out of scope for this pass.

## 6. Limits
- No clinical validation. Each rule matches its written definition on made-up cases only.
- The page has not been opened in a real browser.
- Not pushed. GitHub is still at 90e8dd9, without the Tools 4–27 batch or this work.
