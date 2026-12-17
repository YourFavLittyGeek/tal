# TAL: independent second-pass safety audit, Tools 4–27

Date: Dec 16 2026. Scope as set in Selim's message of Dec 16 05:21 UTC: Tool 15 risk scores, shared date parsing, Tool 14 comorbidity and ICD coding, Tool 27 Figure data check vs the figure engine, and cross-tool effects.

This was an audit only. No source, test, build, master `sgs/` or `source/app/sgs/` file was changed. Nothing was committed or pushed, and no branch was switched. The only new file is this report. Every test below used made-up data and was run by me; scratch scripts lived in `/tmp/l3` and were not added to the project.

---

## Preflight

| Check | Result |
|---|---|
| Branch and HEAD (clone `/home/claude/tal`) | `main`, `90e8dd9b2efe3b29d5085f3a90e4da5e108bffb3` |
| Clone tree | Clean (`git status --porcelain` empty) |
| Working copy (channel folder `research-toolkit/`) vs 90e8dd9 | Changed: `README.md`, `build.py` (both differ by design: repo header, portable path), `TAL-offline.html`, `source/app/` `app.js core.js engine.js harmon.js refdata.js t_labfix.js t_shared.js template.html tools-a.js tools-b.js ui.js`. New: `t_labsafe.js`, `t_labsafe_ui.js`, `t_tools.js`, `tool-audits/28-*`, `tool-audits/29-*` (2 files). Only in repo: `.gitignore`. |
| `source/app/sgs` vs 90e8dd9 | Unchanged |
| `source/app/sgs` vs master `sgs/src` and `sgs/fonts` | Identical |
| `TAL-offline.html` vs a fresh build of the current source | Byte-identical, sha256 `1cccfc47…f6f8584d` |

**Discrepancy, explained before going on.** Report 28 gives the offline file's hash as `bf2b7228…83aa`. The file now differs because the Labs second pass (report 29, which Selim queued first) changed `engine.js`, `ui.js`, `template.html`, the `labs` step in `tools-a.js` and `t_labfix.js`, added `t_labsafe*.js`, and rebuilt the offline file. Everything else in the change list matches report 28. No change is unexplained, so I went on.

**Which source each test exercises.**
- Node tests load `core.js`, `engine.js`, `tools-a.js`, `tools-b.js`, `harmon.js`, `harmcore.js`, `stats.js` and the sample and writer files directly: `t_deid t_diff t_harm8 t_harm9 t_harm10 t_labfix t_labsafe t_list t_merge t_perf t_quant (harmon only) t_run t_shared t_tools`, plus the legacy `test2.js` and `test_wt.js` (`engine.js`).
- jsdom tests load the built `index.html`, which is the same build as `TAL-offline.html`: `t_diffui t_dnd t_harm t_harm2–7 t_harm10ui t_lab t_labsafe_ui t_mergeui t_nav t_ui`.
- The master figure-engine tests (`sgs/tests/*.test.js`) load `sgs/src`. I ran them on a copy in `/tmp`, so the master folder was not touched.

---

## A. Verdict

**Safe to proceed to remediation, with these limits.** The software fixes are well defined and can start. Until they land, three things should not be used for analysis:

1. Tool 15 scores on data with any blank, unknown or uncoded item, or with no sex or age column.
2. Tool 14 scores on data that holds ICD-9 codes, or where you can't confirm every code was recognized.
3. Any date-based result (time-to-event, windows, index dates, eligibility, stats-ready export) from a column with day-first dates while the date setting is left on "Work it out from the file".

No defect found loses or changes the original data, and the earlier fixes all still pass.

---

## B. Findings by severity

No critical findings. A finding is rated High when it can silently give a wrong number that looks right.

### High
| # | Finding | Where | Shown by |
|---|---|---|---|
| H1 | With the default date setting ("auto"), the order is decided cell by cell, not by column. In one day-first column, `15/03/2024` is read as 15 March but `10/03/2024` as 3 October. | `core.js:28–35` → `engine.js:12–41` | B-1 |
| H2 | Because of H1, Time-to-event turns a real follow-up into "end before index" and drops the patient's time with no date warning. Stats-ready export writes wrong ISO dates into the file it saves. | `tools-a.js` tte; `tools-b.js` statsexport | B-2, B-3 |
| H3 | Risk scores: a blank, `unknown`, `NA`, `2`, `-1` or any unreadable item scores 0, the same as "no". The output has no completeness column, so an all-blank row and an all-negative row are identical in the table and in every export. | `tools-b.js` riskscores, `y()` | A-2, A-3, A-9 |
| H4 | Risk scores: if no sex column or no age column is chosen, every patient gets 0 for that item and no note says so. | `tools-b.js` riskscores | A-6, A-7 |
| H5 | Comorbidity: some ICD-9 codes match ICD-10 lists by prefix. ICD-9 E860–E869 and E870–E879 (external causes) count as Elixhauser "fluid and electrolyte disorders"; ICD-9 E890 would count as hypothyroidism. The ICD-9 warning only catches 3-digit codes with a dot, so it counted 3 of 7 ICD-9 codes. | `core.js:213–230` `codeHit`; `tools-b.js` comorb ICD-9 regex | C-2, C-8 |
| H6 | Comorbidity: no count of unrecognized or invalid codes per patient or per run. A patient whose codes were all unrecognized scores 0, the same as a patient with none of the conditions. The "codes used" tile counts unrecognized rows as used. | `tools-b.js` comorb | C-2, C-4, C-7 |

### Moderate
| # | Finding | Where |
|---|---|---|
| M1 | With "Month/day/year", a day-first date like `15/03/2024` (and `15/03/2024 23:59`) becomes no date. Tools then treat it as unreadable or missing. | `engine.js` parseDate |
| M2 | Bare numbers in a date column are read as Excel day numbers from 1.something up: `3.5` becomes 2 Jan 1900 at noon. | `core.js:33` |
| M3 | A time-zone suffix (`Z`, `-05:00`) is dropped and the clock time kept. A date-and-time at midnight can't be told from a date with no time once read. | `engine.js` parseDate; `RT.hasTime` reads text only |
| M4 | The date setting is one global choice that is not saved in the pipeline file or written into any output, so the same saved pipeline can give different results in another session. The Labs page detects the file's order and says so, but in "auto" it still reads cell by cell (`ui.js:87` stores the detected order and never uses it). | `app.js:169, 185, 1075`; `ui.js:84–87` |
| M5 | Comorbidity prefix matching accepts invalid codes (`I21XYZ` counts as MI, `I509999` as heart failure) and misses wrapped codes (`ICD10:I21.4` scores nothing). Free text like `heart failure` and short codes like `I5` score 0 with no note. | `core.js:228–230` |
| M6 | Risk scores, female setting left blank: `false` and `Wife?` count as female (the test is "starts with f or w, or is 2"). Values that don't count are listed in a note. | `tools-b.js` riskscores `isFem` (unchanged since 90e8dd9) |
| M7 | Risk scores: age is not checked. `-5` scores as under 65, `200` as 75 and over, and `90+` and `80 years` score as under 65 (counted in a note as unreadable). | `tools-b.js` riskscores |
| M8 | Figure engine still reads `00123` MRNs as numbers, date-and-time text and non-ISO dates as categories, and `na` and `.` as values (G1–G5). TAL's check flags each of these; the engine is unchanged. | `sgs/src/data/adapter.js:9–11, 59–69` |
| M9 | Warnings stay on the step that made them. The next tool and the stats-ready export get only the table, so risk-score missingness and unrecognized ICD codes don't reach the analysis file. | `core.js:177` `runPipeline` |

### Low
| # | Finding |
|---|---|
| L1 | Risk scores: one blank hypertension or stroke cell is counted twice in the "not 1/0" note (both scores read it), and blanks are lumped with unreadable values. |
| L2 | The date option "Work it out from the file" does not describe what it does (cell by cell). |
| L3 | Figure check does not flag case-only differences (`m` vs `M`), duplicate rows, number-coded categories read as continuous (`Grade` 1, 2, 3, 10), or `NA` (missing to the engine, a value to TAL). |
| L4 | The engine orders levels by character code (`1, 10, 2`); TAL's page shows them in natural order (`1, 2, 10`). The page shows an order the engine won't use. |
| L5 | Fingerprint: `5` and `"5"` match, but `5` and `"5.0"`, `""` and `"na"`, and `"00123"` and `123` do not. This is by design, but a tool that rewrites values changes the fingerprint. |
| L6 | Comorbidity: codes on the index day are counted, and patients with no index date are scored from all codes. Both are noted on screen as open choices from the first audit. |

---

## C. The four audits

### C1. Tool 15, stroke and bleeding risk scores

Code: `tools-b.js` riskscores (~lines 121–152). Each item goes through `y(k)`: no column chosen → 0 and named in a note; a cell that `RT.ev01` can't read as 1 or 0 → 0 and counted. `RT.ev01` reads 1/0 numbers and text, then yes/no words (`y, yes, true, t, present, positive, pos, +` and the matching no words).

Answers to the seven questions:
1. **Absent item → 0?** Yes. No column → 0 with a note. Blank cell → 0, counted with unreadable values in one note.
2. **Invalid → 0?** Yes: `2`, `-1`, `unknown`, `U`, `NA`, `maybe` all score 0. Before the Tools 4–27 fixes, `2` counted as yes; it now counts as unreadable.
3. **Can unknown lower the total?** Yes. Any unknown scores 0, so the total can only be the same or lower than the true one.
4. **Score despite missing required information?** Yes, always. There is no risk category in the output, only the two totals and their medians.
5. **Consistent with each instrument?** Item weights match the published CHA2DS2-VASc and HAS-BLED definitions as I know them (age 65–74 = 1, 75+ = 2, stroke = 2; HAS-BLED elderly > 65, L and D each one point). HAS-BLED uses the stroke/TIA column for S, and a note says how H is defined. The scores themselves don't handle missing items in any defined way; the published scores assume each item is known.
6. **Does a blank female setting keep the old behaviour, and is it documented?** It keeps the old test exactly (same regex as 90e8dd9). The note lists values that did not count as female, but not values that did, so `false` counting as female is invisible.
7. **Are missing age and missing factors told apart?** Partly. Unreadable age has its own count in the note. A missing age column has no note at all (A-7), and missing items are lumped with unreadable ones.

Tests (script `/tmp/l3/a.js`, made-up rows; "expected" is the safe behaviour):

| Test | Input | Expected | Actual | Result |
|---|---|---|---|---|
| A-1 all valid | every item yes, age 80, F; and every item no | 9 / 9 and 0 / 0 | 9 / 9 and 0 / 0 | Pass |
| A-2 one missing | htn blank | marked incomplete | scores as htn = 0 (2 / 1 vs 3 / 2 with htn = 1); note says "Hypertension 2 rows" for one row | Fail |
| A-3 several missing | four items blank | marked incomplete | 1 / 1, no flag | Fail |
| A-4 values | `2, -1, unknown, '', U, NA, maybe` | not read as no | all 0 | Fail |
| A-4b values | `yes, Y, +, 1.0, True, positive` | 1 | 1 | Pass |
| A-5 missing age | age blank, `80 years`, `90+` | marked | age points 0, counted in a note | Partly |
| A-5b age range | `-5`, `200` | flagged | 0 and 2 points, no flag | Fail |
| A-6 sex blank setting | `''`, `1`, `Unknown` / `false`, `Wife?` | not female / not female | not female (listed) / female | Fail for `false`, `Wife?` |
| A-6b female = `1` | `1` | female | female | Pass |
| A-7 no sex column | — | note | 0 points, no note | Fail |
| A-8 no age column | — | note | 0 points, no note | Fail |
| A-9 no item column | chf not chosen | note | note names it | Pass |
| A-10 negative vs absent | all-no row vs all-blank row | told apart | identical output (1, 1) | Fail |

Source and function for all: `tools-b.js`, `RT.byId.riskscores.run`, helpers `RT.ev01` and `RT.truthy` in `core.js`.

### C2. Shared date reading (`RT.date`)

How it works now: `RT.date` (`core.js:28–35`) returns a time in ms. Date objects use their local parts; numbers between 1 and 110000 are Excel day numbers; text goes to `engine.js` `parseDate(v, RT.dateOrder)`. With `auto`, a slash date is month-first unless the first part is over 12 and the second is 12 or under. TAL reads Excel files with date cells as ISO text (`core.js:96`), so the slash problem is about text dates.

Tools that call it: tools-a `diff, dupes, exposure, harmonize (passes RT.date into harmcore), index, labs step (passes the global order to engine.js), logic, merge, pdc, tte, tvsplit`; tools-b `comorb, phenotype, refcheck, sens, statsexport, redcap (column type guess)`. Tools that read dates another way: the De-identifier (`tools-b.js:731–744`, per-column order from `detectDateOrder`), the Labs page (`ui.js`, its own date select), and `harmon.js` `parseIso` when no reader is passed (month-first). TAL's harmonizer always passes `RT.date`, so `parseIso` is only a fallback.

Answers:
1. **One order per column?** No in `auto`. Yes when dmy or mdy is chosen.
2. **Ambiguity detected?** Only in the De-identifier and the Labs page message. `detectDateOrder` on the test column gives `{dmy: 3, mdy: 0, ambiguous: 4, order: dmy}`, so per-column detection would work.
3. **Unambiguous dates kept?** In `auto`, yes. In mdy, day-first dates become no date (M1).
4. **Date vs date-and-time?** Not after reading: midnight date-times and dates give the same ms; only `RT.hasTime` on the original text tells them apart.
5. **Can time zone move the calendar date?** No. Results were the same under UTC, New York and Auckland, including for Date objects. The cost is that time-zone suffixes are ignored (M3).
6. **Does the De-identifier use a different mechanism?** Yes, per-column detection; it reads the test column consistently as day-first and notes ambiguous columns.
7. **Can a shared reader be added without breakage?** Yes, with care (design below).
8. **Which tools bypass the shared reader?** De-identifier, Labs page, `harmon.js` fallback.

Tests (`/tmp/l3/b.js`, `/tmp/l3/b2.js`; source `core.js` `RT.date`, `engine.js` `parseDate`):

| Test | Input | Expected | Actual | Result |
|---|---|---|---|---|
| B-1 auto, one column | `15/03/2024, 10/03/2024, 03/10/2024` | one order | 15 Mar, 3 Oct, 10 Mar | Fail |
| B-1b dmy | same | day-first | 15 Mar, 10 Mar, 3 Oct | Pass |
| B-1c mdy | `15/03/2024`, `15/03/2024 23:59` | flagged | no date, silently | Fail |
| B-1d ISO | `2024-03-15`, `2024-03-10` | kept | kept | Pass |
| B-1e Excel number | `45366.75`, text `'45366'` | 15 Mar 2024 18:00 / date | as expected | Pass |
| B-1f small number | `3.5` | not a date | 2 Jan 1900 12:00 | Fail |
| B-1g time zone | `…T23:30Z`, `…-05:00` | stated handling | offset dropped, 23:30 kept | Note |
| B-1h invalid | `31/02/2024`, `13/13/2024`, text | no date | no date | Pass |
| B-1i three zones | all above under UTC, New York, Auckland | same | same | Pass |
| B-2 Time-to-event, auto | index `10/01/2024`, last seen `05/06/2024` (day-first) | 147 days | "end before index", no time | Fail |
| B-2b same tool | index `15/01/2024`, last `20/06/2024` | 157 days | 157 days | Pass |
| B-3 Stats-ready export, auto | `15/03, 10/03, 03/10/2024` | consistent | writes `2024-03-15, 2024-10-03, 2024-03-10` | Fail |
| B-3b same, dmy | same | consistent | `2024-03-15, 2024-03-10, 2024-10-03` | Pass |
| B-3c same, mdy | same | flagged | column left as text (safe) | Pass |
| B-4 De-identifier, shift on | same column | consistent | read day-first by its own detection, shifted | Pass |

**Column-level design (evaluated, not built).** ISO kept as is; a column whose slash dates show an order (a first part over 12) read that way; a column with only ambiguous slash dates flagged and the user asked; explicit dmy or mdy always honoured; the order used written into the pipeline file, the run notes and the Provenance sheet; every tool uses it.

Feasibility: `detectDateOrder` already exists and the De-identifier already does this. The work is a column-level helper (for example `RT.dateCol(table, colIndex)` returning a reader with the order and counts), then replacing about 50 `RT.date(cell)` calls in 17 tools with readers made once per column.

Migration and compatibility risks:
- Saved pipelines on mixed columns will give different, correct, results. Like the harmonizer migration, they should show a before/after preview and need approval rather than change silently.
- A column with only ambiguous dates needs an answer. In an unattended pipeline run that means a stop unless the order is saved.
- The pipeline file needs a version bump to carry per-column orders; old files must load with the current global choice recorded.
- Tests that rely on today's per-cell `auto` (some in `t_tools.js`, legacy `test2.js`) would need their expected values reviewed, not weakened.
- Excel day numbers, Date objects and the `{d: ms}` objects some tools pass must keep working.
- The Labs engine takes `cfg.dateOrder`; the Labs page should use the order it already detects.
- Date-only vs date-and-time should be carried with the reader, so tools that compare by day (merger rules) keep working.

### C3. Tool 14, comorbidity scores and ICD coding

Code: `tools-b.js` comorb (~lines 70–120), lists in `refdata.js:175–220`, matching in `core.js:213–231`.

Answers:
1. **Indices:** Charlson (original weights and Quan 2011 weights) and Elixhauser 31 categories with the van Walraven score.
2. **Systems:** ICD-10 lists only, from Quan 2005.
3. **ICD-9:** not mapped. 3-digit codes with a dot are noted as "look like ICD-9" and score nothing, except ICD-9 E and V codes, which are not detected and some of which match ICD-10 prefixes (H5).
4. **Decimals:** dots, spaces and case are removed before matching (`I21.4` = `I214` = ` i21.4 `). Pass.
5. **Exact vs prefix:** prefix. It accepts any longer text after a valid start (`I21XYZ`) and misses codes behind a label (`ICD10:I21.4`) (M5).
6. **Duplicates counted twice?** No. Each condition is counted once per patient (C-5). Pass.
7. **Unsupported codes visible?** No, apart from the partial ICD-9 note (H6).
8. **Can partial recognition look complete?** Yes. Nothing in the output shows coverage.
9. **Index date and timing:** codes after the index day and more than `look` days before are skipped and counted; codes on the index day are used (noted as open); codes with unreadable dates are dropped and counted in a tile only; patients without an index date use all codes (noted).
10. **Duplicate patient records:** a repeated patient in the patients table appears twice in the output and twice in the median and bar chart, with a note.

Weights: the original Charlson and Quan 2011 weights in `refdata.js` match the published values as I know them. I did not check each ICD-10 code list line by line against Quan 2005; that needs the paper's tables (references below).

Per-dataset results (`/tmp/l3/c.js`, `/tmp/l3/c2.js`; source `RT.byId.comorb.run`, `RT.codeHit`, `RT.codeList`):

| Dataset | Code rows | Recognized | ICD-9 or unsupported | Invalid or odd | Excluded (timing) | Patients complete / incomplete coverage | Safe to read? |
|---|---|---|---|---|---|---|---|
| C-1 ICD-10, with and without dots | 4 | 4 | 0 | 0 | 0 | 2 / 0 | Yes |
| C-2 ICD-9 only | 7 | 0 true; 2 false (E870.0, E860.0 → fluid and electrolyte) | 7 (note says 3) | 0 | 0 | 0 / 4 | No: patient 5 gets vW 5 from ICD-9 injury codes; 3, 4, 6 score 0 |
| C-3 mixed | 4 | 2 | 2 (noted) | 0 | 0 | 0 / 2 | No: scores too low, shown as plain numbers |
| C-4 invalid and odd | 8 | 5 (one is `I21XYZ`) | 0 | 3 (`ICD10:I21.4`, `heart failure`, `I5`) | 0 | 1 / 3 | No |
| C-5 duplicates, several rows | 4 | 4 | 0 | 0 | 0 | 1 / 0 | Yes (each condition once) |
| C-6 timing, repeated patient | 6 | 3 used | 0 | 0 | 2 outside window, 1 unreadable date | 2 / 2 (patient 15 lost its only code; patient 17 has none) | Partly: patient 14 listed twice; patients 15 and 17 show 0 like healthy patients |
| C-7 other systems | 3 | 1 (`R07.9`, not a condition) | 2 (SNOMED) | 0 | 0 | 0 / 1 | No: SNOMED rows silently 0, tile says "3 codes used" |

Authoritative references needed before any new mapping (none added on guesswork):
- Quan H, et al. Coding algorithms for defining comorbidities in ICD-9-CM and ICD-10 administrative data. Med Care 2005;43:1130–9 (Table 1 for both systems).
- Quan H, et al. Updating and validating the Charlson comorbidity index … Am J Epidemiol 2011;173:676–82 (weights).
- van Walraven C, et al. A modification of the Elixhauser comorbidity measures … Med Care 2009;47:626–33.
- The ICD-10-CM code set for the years in the data (CMS/CDC) and WHO ICD-10, to validate codes rather than just prefixes, and the ICD-9-CM code set if ICD-9 support is wanted.
- If AHRQ's Elixhauser Comorbidity Software is preferred over Quan's lists, its version for the data years.

### C4. Tool 27, Figure data check vs the figure engine

**G1–G5** (from audit 27): G1 ID columns only spotted by a few names; G2 repeated IDs (long format) not treated as IDs; G3 only ISO dates without time count as dates; G4 `na`, `n/a`, `.` not missing and `Unknown` kept as a level; G5 a number column with over 10% text becomes a category. The Tools 4–27 fixes added TAL-side flags for each and left the engine alone.

Answers:
1. **G1–G5:** as above.
2. **Remaining adapter defects:** all five remain in the engine (M8), plus L3 and L4.
3. **Master and TAL copies identical?** Yes.
4. **Does the check inspect what the engine uses?** Yes. The page calls the engine's own `describeTable`, so its reading is the engine's reading. But TAL has no figure-drawing path yet (the editor isn't in TAL), so the only engine use in TAL is this page.
5. **Can TAL flag something the engine ignores?** Yes, by design: the flags are where TAL and the engine read a column differently.
6. **Can the engine change data in ways TAL misses?** It changes nothing in the table, but it reads `00123` as 123 (continuous), and case variants and duplicate rows pass without a flag (L3).
7. **IDs, dates, missing values, numeric-looking categories consistent?** No: see the table below.
8. **Fingerprint unchanged?** Yes; `t_tools` checks it and my run agreed.
9. **Reproducible?** Yes: same reading and fingerprint twice, and the fingerprint ignores row and column order.
10. **Offline build in sync?** Yes, byte-identical to a fresh build.

Trace (`/tmp/l3/d.js`; source `sgs/src/data/adapter.js` `describeTable`, `tools-b.js` `RT.figFlags`):

| Case | Engine reads | TAL reads | TAL flag |
|---|---|---|---|
| Repeated and blank MRNs (`00123` twice, one blank) | continuous, 1 missing | ID, 1 blank | yes (long format) |
| `Study ID` (`S0001…`) | categorical, one level per patient | ID | yes |
| Mixed dates (`2024-03-15`, `15/03/2024`, `03/10/2024`, `March 3 2024`, blank) | categorical, 7 levels | date | yes |
| Date-and-time text | categorical, 9 levels | date with time | yes |
| `na`, `.`, `Unknown`, `NA` | `na` and `.` levels, `Unknown` level, `NA` missing | `NA` is a value | yes for `na`, `.`, `Unknown`; none for `NA` |
| Age with three `90+` | categorical, every age a level | number column with text | yes |
| `5`, `"5"`, `"5.0"`, blanks | continuous, 2 missing | numbers | none needed |
| Grade `1, 2, 3, 10` | continuous | — | none (L3) |
| Sex `F, M, m, Unknown` | 4 levels incl. `m` and `M` | — | `Unknown` only (L3) |
| Duplicate row | both kept | — | none (L3) |
| Level order `1, 10, 2` | code-point order | natural order shown | none (L4) |

Master engine tests on a copy: 88 tests, 63 passed, 25 skipped (the 21 R comparisons and font checks still waiting on Selim), 0 failed.

---

## D. Cross-tool findings

- **Can date reading change eligibility or index dates?** Yes. B-2 shows Time-to-event dropping a patient as "end before index" because one date was read month-first. Index event finder, exposure windows, the splitter, adherence and comorbidity windows use the same reader.
- **Can missing risk inputs look negative in export?** Yes. The stats-ready export gets the two totals only; nothing marks the rows with blanks.
- **Can unsupported ICD codes vanish from stats exports?** Yes. The output has no count of unrecognized codes, and notes don't travel with the table (M9).
- **Can the Figure data check catch export problems?** No. It reads a table inside TAL, not the file the stats-ready export writes. It would show a date column the export rewrote, but not compare the two.
- **Are warnings and exclusions kept between tools?** Exclusion reasons kept as columns (for example tte's End reason) travel with the table. Notes stay on the step that made them.

---

## E. Test runs

Command: `/tmp/l2/runall.sh /tmp/l2/nb/app` on a fresh build of the current source (`/tmp/l2/mk.sh`), Node 22.

| Suite | Result |
|---|---|
| t_tools | 257 passed, 0 failed |
| t_shared | 73 / 0 |
| t_deid | 50 / 0 |
| t_diff | 44 / 0 |
| t_merge | 63 / 0 |
| t_labsafe | 108 / 0 |
| t_labsafe_ui | 15 / 0 |
| t_labfix | all passed |
| t_harm8 / t_harm9 / t_harm10 / t_harm10ui / t_quant | 28 / 58 / 34 / 21 / 25 passed, 0 failed |
| t_diffui / t_mergeui | 5 / 5 passed |
| t_harm2–7, t_lab, t_ui, t_run, t_dnd, t_nav, t_list, t_perf | 0 errors, 0 tool failures (t_dnd's one "Choose the column" message is the expected stop) |
| t_harm.js | exits 1: looks for a "Column profile" extra the harmonizer rebuild removed. Same as before this audit. |
| legacy test2.js | 2 expected failures, unchanged: the creatinine case now has no baseline because only values before the anchor count (approved Labs rule), and a renamed message. |
| legacy test_wt.js | ok |
| master `sgs` tests (copy) | 88 tests, 63 passed, 25 skipped, 0 failed |

Audit scripts (`/tmp/l3`): `a.js` (13 risk-score cases above), `b.js` (date reader, 3 time zones), `b2.js` (tte, stats-ready export, De-identifier), `c.js` and `c2.js` (7 comorbidity datasets, 18 single codes), `d.js` (figure trace). Pass and fail are as listed in section C. Existing tests pass because they test what the code does today; the failures above are behaviours no test covers yet.

---

## F. Remediation plan

**Pure software (no clinical decision needed)**
1. Column-level date reader and per-column order recorded in pipeline files, notes and Provenance; Labs page uses the order it detects; relabel the date option; stop reading small numbers such as 3.5 as Excel day numbers (the lower limit is a software choice to state in the fix). (H1, H2, M1, M2, M4, L2)
2. Risk scores: note when no sex or age column is chosen; count blanks apart from unreadable values and count each cell once; add "Items missing" and "Complete" columns (the scoring rule itself waits on Q1). (H3 partly, H4, L1)
3. Comorbidity: per-patient columns for codes read, codes recognized, codes not recognized; run-level counts by kind (ICD-9-like, invalid, other system); detect ICD-9 V and E codes and 4-digit codes and keep them out of ICD-10 matching; require a valid ICD-10 shape before matching; read `ICD10:` style labels; fix the "codes used" tile. (H5, H6, M5)
4. Carry key flags as columns so the stats-ready export keeps them; add a run summary to the export notes. (M9)
5. Regression tests for every confirmed defect above.

**Clinical or methodological decisions for Selim:** Q1–Q4 below.

**Master SGS coordination:** G1–G5, L3, L4 belong in `sgs/src/data/adapter.js`, which is master code. Change it in the figure-engine work first, then copy into TAL. Changing which words count as missing changes fingerprints, so the canonical form needs a new version (`sgs-table-v2`) rather than a silent change. Role and level-order changes don't affect fingerprints.

**New scientific validation needed:** check the Charlson and Elixhauser ICD-10 lists against Quan 2005 Table 1, ideally with a second person; any ICD-9 lists only from that table; compare scores with an established implementation (for example the R `comorbidity` package or AHRQ software) on a made-up file; confirm the risk-score definitions against the guideline your team cites.

---

## G. Files that would change (not modified)

- `source/app/core.js`: column date reader, `RT.date` number range, ICD code shape check in `codeHit`.
- `source/app/engine.js`: only if `parseDate` gains options; `detectDateOrder` reused as is.
- `source/app/tools-a.js`: date-using tools (diff, dupes, exposure, harmonize, index, labs step, logic, merge, pdc, tte, tvsplit).
- `source/app/tools-b.js`: riskscores, comorb, phenotype, refcheck, sens, statsexport, redcap, `RT.figFlags`.
- `source/app/app.js`: date setting label, pipeline file version and saved order, figure page level order.
- `source/app/ui.js`: Labs page uses its detected order.
- `source/app/harmon.js`: `parseIso` fallback.
- `source/app/refdata.js`: only if Selim approves ICD-9 lists from Quan 2005.
- Tests: `t_tools.js`, `t_shared.js`, new `t_dates.js`, `t_risk.js`, `t_comorb.js`; expected values in legacy `test2.js` reviewed, not weakened.
- `TAL-offline.html`: rebuilt.
- Master `sgs/src/data/adapter.js` and `sgs/tests/adapter.test.js`, then the `source/app/sgs` copy: only with figure-engine coordination.

---

## H. Questions for Selim

1. **Risk scores with missing items.** Options: (a) leave the score blank when any item is unknown; (b) give the score with "Items missing" and the highest score possible if the missing items were present; (c) keep today's behaviour with a completeness column. I recommend (b): you keep every patient, and you can still run a complete-case analysis by filtering. It changes the exported file (two new columns).
2. **Sex for CHA2DS2-VASc.** I recommend requiring a sex column and the exact values that mean female, instead of the "starts with f or w" guess, and stopping if the column is missing. If your team now uses a version of the score without the sex point, say so and I'll offer both; I didn't check which guideline you follow.
3. **Date columns where every slash date could be either order** (all days 12 or under). Options: (a) stop and ask for the order, saving the answer in the pipeline; (b) use the global setting and note it. I recommend (a) for interactive use, with saved answers so pipelines rerun unattended. Saved pipelines that read such columns today would need approval once, like the harmonizer migration.
4. **ICD-9 codes in comorbidity scoring.** Options: (a) keep ICD-10 only, report ICD-9 codes as not scored with per-patient coverage, and mark those patients' scores incomplete; (b) add Quan 2005 ICD-9-CM lists, entered from the paper and checked by a second person. I recommend (a) now and (b) only if your data have pre-October 2015 codes you need to score.

Still open from earlier reports and not repeated here: comorbidity index-day codes and patients without an index date (audit 14), the six Labs decisions (report 29), and De-identifier Q3.
