# De-identifier fixes (I1–I10) and shared fixes A–K: report

Approved by Selim on Dec 16, 2026 ("Plus shared fixes", option 2 of `99-all-recommendations.md`).
Scope: all 10 De-identifier findings, the 11 shared fixes A–K, and tests for each. Other tools' own findings were not started.
Nothing was pushed to GitHub. Only made-up data was used. Percival, the master `sgs/` folder and Tool 27 (sgs adapter) were not touched.
Page: same TAL link, version 1797394354-8aa9. Offline copy: `research-toolkit/TAL-offline.html`.

## Files changed (all in `source/app/`)

| File | Lines changed | What |
|---|---|---|
| core.js | 54 | `RT.mrn` (A), `RT.resolve` (B, emptyOk), `RT.guessCol` takes a list, new helpers `dateText`, `isDateCol`, `hasTime`, `variants`, `variantNote`, `textInNumbers`, `listCounts`, `codeText`; `codeList` and `codeHit` (I) |
| engine.js | 32 | `scrubText` (I5); Labs de-identified exports use it too |
| tools-a.js | 49 | Time-varying splitter, Index event finder, Exposure windows, Time-to-event builder, Medication normalizer |
| tools-b.js | 228 | De-identifier, REDCap builder, Stats-ready export, Phenotype builder, Comorbidity scores, Risk scores, Scale scorer, Test chooser, Propensity matcher, Sensitivity runner, Report text miner |
| harmon.js | 5 | Tool 9 H2 and H3 |
| t_diff.js, t_merge.js | 6, 8 | One assertion each updated for fix B (explained below) |
| t_deid.js, t_shared.js | new | 50 and 73 checks |

## De-identifier (Tool 23)

| # | Correction |
|---|---|
| I1 | A date column is any column where TAL's shared date reader reads at least half the filled cells (US, day-first, ISO, month names, date-times, Excel dates), or a date-like name with at least one readable date. Day/month order is worked out per column; when it can't be told, TAL's date setting is used and a note says so. Every readable date is shifted (date-times keep their time). Cells that can't be read (e.g. "pending", a bare number) stay as written, are counted in a tile and listed in a new "Dates not shifted" sheet (row, column, value). |
| I2 | Default "Columns to remove" now also catches birth, DOB, insurance, member, account, encounter, CSN, FIN, visit ID, license, passport, device, serial, IP, URL, photo, city, fax; not lab/test/drug/medication/site/scale. Kept columns whose name looks like an identifier are named in a note. |
| I3 | Rows with a blank patient ID are left out (your Q1 suggestion), counted, and listed by row number in "Rows left out (no patient ID)". IDs keep leading zeros (fix A), so 00123 and 123 are two patients. |
| I4 | New setting "Earlier key: patients with no date shift". Default "Stop and tell me": the run stops and says how many patients have no shift (or 0). Option "Give them a new shift" gives a new shift, writes it in the key and adds a note that their dates differ from earlier exports. |
| I5 | Scrub now also removes: Mr/Mrs/Ms/Miss/Mx plus name (no longer eats the next word: "Mr. Smith reports" keeps "reports"), "Patient John Smith" and "wife/son/... First Last", ages over 89 ("age 94", "92-year-old"), street addresses, written and number dates. Uppercase "MS" is no longer taken as a title. Q3 (keep "15 mL", "BP 120/80") is an option, off by default, because you haven't answered Q3. |
| I6 | The key stores each MRN exactly as written (zeros kept). A blank shift in the key means none was given. |
| I7 | Date shifting is on by default (your Q2 suggestion). With it off, a note says which columns keep real dates. |
| I8 | Study IDs are handed out in random order. |
| I9 | An emptied "Columns to remove" (or "Free-text columns") list stays empty. |
| I10 | Shifts are drawn evenly with rejection sampling and drawn again on 0. Largest shift must be a whole number ≥ 1 (blank = 30). |

## Shared fixes

| Fix | Correction | Tools affected |
|---|---|---|
| A | `RT.mrn` keeps zeros and case, trims spaces, reads "123.0" and 123 as 123. Blank IDs never match: cohort rows with no ID get no exposure/events (noted), blank-ID matches are counted, not made into a patient. | 4, 5, 6, 7, 8, 13, 14, 23 (Labs keeps its own `normMrn`; your Labs decisions are still pending) |
| B | A chosen column that is no longer in the table stops with `Column "X" (label) is not in the table. Choose it again.` instead of a silent swap or drop. Nothing chosen still means TAL guesses. The app clears column choices when you load a new table, so this only shows for saved settings or pipelines. | every tool except Sheet merger and Version diff (they already had their own messages) |
| C | Stricter column guesses: comorbidity code column prefers ICD/code and skips dates and descriptions; index date skips birth/death; risk score stroke/bleeding guesses skip "risk score", "dementia" and follow-up columns; Phenotype builder no longer falls back to the first column for the patient ID (stops instead). Tools 13, 14, 15 show "Columns used" in a note. Not done: a dialog that asks before using a guess. The note shows the guess instead. | 13, 14, 15, 18 |
| C (18 S1) | An outcome with only 0 and 1 is treated as yes/no (chi-square/Fisher), with a note. | 18 |
| D | Time-varying splitter: exposure rows not used are listed with the reason in "Exposure rows not used" (no ID, not in cohort, start unreadable, stop unreadable, stop before start, outside follow-up); only a blank stop means "still on", an unreadable stop leaves the row out (S6). Comorbidity: unreadable dates get their own tile. Stats-ready export: unreadable dates are written blank and listed in "Dates not written". Sensitivity runner: an analysis naming a missing column says it was not run. Test chooser: non-number outcome values counted and listed. Propensity matcher: rows with no treatment value counted. | 4, 14, 18, 19, 20, 22, 23 |
| E | One date reader for type detection (`RT.isDateCol`), so US dates and date-times count. Exports write date-times with their time: SPSS A16 with a note, Stata `clock()` with `%tc`, R `as.POSIXct(..., tz="UTC")`. | 21, 22, 23 |
| F | A number column with some text ("90+"): Propensity matcher and Sensitivity runner stop and name the values (before, the column silently became categories); Stats-ready export lists them in a note. TAL does not decide what "90+" means (Tool 19 Q1 is still open). | 19, 20, 22 |
| G | Spelling and case variants ("Male"/"male", "F"/"Female") are named in a note that points to Category harmonizer. Nothing is merged. | 18, 19, 21, 22 |
| H | Report text miner X1–X3: a negation covers its whole clause and stops where a new affirmed finding starts (comma, "and" or "with" plus a count or describing word, or "there is"/"is seen"); "Finding: none/0/absent" is Absent; "Finding: 3" gives the count. Category harmonizer H2: "no", "not" and similar answers are never taken as a short form of another answer; H3: "not positive", "non-positive", "not yes" are left unsorted for you ("not present" stays No). Medication normalizer M4: a "Possibly not taken" column marks rows that mention an allergy, a stop, "held" or "no"; the drug is still mapped. Phenotype builder P8: negated text matches are counted in a note; they still count (13 Q3 open). | 9, 12, 13, 17 |
| I | Code lists read ranges of any length (A00-B99, I60-I69.9, I1-I15, letter borrowed when missing) and several codes in one cell or code plus text ("I10; C78.0", "I63.9 Cerebral infarction"). Unreadable entries and reversed ranges stop with their text. Built-in Charlson/Elixhauser lists read the same as before (checked). | 5, 13, 14 |
| J | A blank number setting means "not set": Index event finder stops when "within" is blank with a two-event rule (0 = same day is allowed); Phenotype builder stops on a blank "days before"/"after" with an index column and on a blank threshold; own scale needs lowest/highest; Propensity caliper blank = 0.2, ≤ 0 stops; Stats export category limit blank = 12, 0 = none, non-whole stops; De-identifier largest shift (I10). | 5, 13, 16, 19, 22, 23 |
| K | ID columns (MRN, patient, record, subject, study ID, ...) are text in exports: Stata `stringcols()`, R `colClasses = "character"`, dictionary "text (ID)", REDCap text field. | 21, 22 |

## Test results (real runs, `test-results/*.txt`)

- New: `t_deid.js` 50 passed, 0 failed. `t_shared.js` 73 passed, 0 failed. On the code before this batch, t_deid fails 5 checks and then crashes; t_shared crashes (the helpers don't exist there).
- Existing: t_diff 44/44, t_merge 63/63, t_diffui 5/5, t_mergeui 5/5, t_harm8 28/28, t_harm9 58/58, t_harm10 34/34, t_harm10ui 21/21, t_quant 25/25, t_labfix all passed; t_harm2–7, t_run, t_ui, t_dnd, t_lab, t_list, t_nav, t_perf run with 0 failures/errors.
- `t_harm.js` exits with an error, the same error on the code before this batch (it reads a "Column profile" sheet the harmonizer no longer makes). Not caused by this batch; left as is.
- Two assertions changed, not weakened: t_diff ("other tools: cols parameter still filters missing names") and t_merge ("other tools unchanged, Time-varying splitter still uses its guessed ID column") checked the old behaviour that fix B replaces. Your Rule 6 kept the safeguard to Sheet merger until the other tools were audited; after the audit you approved B. They now check that other tools stop with the column's name, and that columns that are there, or a guess when nothing was chosen, still work.
- Same output on clean data: on the built-in sample workspace, Comorbidity, Risk scores, Index event finder, Exposure windows and Time-to-event give exactly the same rows before and after; Medication normalizer gives the same rows plus the new column.
- The audit repro scripts for tools 4–8, 13, 16 and 19 now stop at a case that used a missing column, a blank setting or "90+": that is the new behaviour. They were left as records of the old behaviour.
- Software tests show the code does what was specified on made-up data. They are not scientific validation; the page was not opened in a real browser.

## Choices made, and what is still open

- Applied as safe defaults from my suggestions: I3/Q1 (leave blank-ID rows out), I7/Q2 (shift on), I4 default "stop".
- Opt-in only: I5/Q3 keep clinical units.
- Still waiting on your answers: Tool 17 X9 (history), 12 Q1, 13 Q3, 19 Q1 ("90+" value), 22 E1 (0/1 labels), Tool 27 / sgs parts, Labs `normMrn` and your 5 Labs decisions.
- Compatibility effects to know: saved settings or pipelines that name a column no longer in the table now stop with a message (B); IDs with leading zeros now stay apart in tools 4–8, 13, 14 (A); de-identified Labs exports get the new scrub rules (I5); the De-identifier now shifts dates by default and drops more columns by default.
