# Remaining tool-by-tool fixes, Tools 4–27 (Dec 16, 2026)

Asked for: Selim's "Go ahead" (Dec 16, 04:36 UTC), following `99-all-recommendations.md`.
Rule used: anything that needs a clinical choice keeps its old behaviour with a visible flag (a note, or a setting whose default is the old behaviour) until Selim answers. Non-clinical fixes use the audits' cautious defaults: list it, or leave it out with a reason, or stop with a message.

Source changed only in `research-toolkit/source/app/`. The master `sgs/` folder and TAL's copy of the figure-engine adapter (`source/app/sgs/`) were **not** changed. Nothing was pushed to GitHub; the last push is still commit 90e8dd9.

Offline build: `research-toolkit/TAL-offline.html` (SHA-256 bf2b7228…83aa), same TAL link, version 1797398175-e050.

## Files changed

| File | What |
|---|---|
| core.js | `RT.ev01` (1/0/yes/no or nothing) |
| harmon.js | Tool 9 follow-up fixes (opposites, strict ISO dates, bad cut points) |
| tools-a.js | Tools 4–8, 10–12 |
| tools-b.js | Tools 13–27; new helpers `RT.exactMW`, `RT.exactWilcoxon`, `RT.rng` (seeded mulberry32), `RT.redcapChoices`, `RT.natSort`, `RT.figFlags` |
| refdata.js | Search builder: "T2*" synonym replaced by "T2 star", "T2-star" |
| app.js | Time-varying splitter example; harmonizer cut points split on `,` and `;`; Figure data check page gets a "TAL's check" column |
| t_tools.js | New: 257 checks, one section per tool |
| t_shared.js | Line 47 passes the event column (tool now needs it); line 149 expects the R script's backticked `mrn` |

## What changed, by tool

| Tool | Fixed | Default chosen (non-clinical) | Kept as is, flagged (needs Selim) |
|---|---|---|---|
| 4 Time-varying splitter | Event column never guessed; only 1/0/yes/no events; repeated cohort IDs stop; same-day follow-up, unreadable dates listed in "Cohort rows not used"; unique column names; columns used named | Rows that can't be used are listed, not dropped silently | Stop day = first day off the drug (note) |
| 5 Index event finder | See t_tools section 5 | Stop on blank "within" for two-event rules | — |
| 6 Exposure windows | Combos match by part; filter entries that match nothing are named | — | — |
| 7 Time-to-event builder | Event codes via 1/0/yes/no; listed exclusions | — | — |
| 8 Adherence (PDC) | Period ends at the data end date; invalid dates listed | — | — |
| 9 Category harmonizer (follow-up) | Opposite answers, strict ISO dates, bad cut points | — | — |
| 10 Logic checker | Missing columns listed as "rules not run" (never "No issues found"); whole-word pair matching; unreadable values counted; numeric = and !=; times compared when both have them; index → last follow-up | Death after last follow-up is a note, not an issue | Future dates in "next/planned" columns (Q1, note) |
| 11 Duplicate patient finder | Score must be 0–1; letters in any language kept; blank MRNs and nameless records counted; big blocks split again; best pair per MRN pair; placeholder names flagged | — | Possible twins (Q1, note, still listed) |
| 12 Medication normalizer | Custom mapping with class and group; combos in any order; more frequency words; ranges give no daily dose; instructions' dose wins, with a "Dose note"; blank rows counted | — | Liquid doses (Q2, flag); combos (Q3, note) |
| 13 Phenotype builder | Count rows or separate days; no-index and duplicate-patient counts; notes for no date column and one-rule "at least 2" | Separate days needs a date column (stops) | Hits with no index date (Q1, counted); rows vs days (Q2, note) |
| 14 Comorbidity scores | Each distinct code text matched once (200k rows ≈ 0.5 s); duplicate patient rows noted | — | ICD-9 codes (Q3, warning only); no-index rows (Q1, note); index-day codes counted (Q2, note) |
| 15 Risk scores | New "female" setting (blank = old rule); missing ages counted; items read as 1/0/yes/no, other values counted and scored 0; item names in notes | — | Missing age (Q1, counted) |
| 16 Scale scorer | Columns ordered by item number, with a note; reverse ranges checked; built-in items must be whole numbers; only blanks count as missing; education flag | — | NIHSS and MoCA not prorated, total left blank (Q1, note) |
| 17 Report text miner | Qualified hematoma only; midline shift only, new "Mass effect"; Fazekas with Roman numerals and ranges; counts skip series/image/years; largest size; flags column only when needed | Several counts: keeps the largest, flagged | History wording (X9/Q1, flag); several counts (Q3) |
| 18 Test chooser | Advice table when no type is chosen; case/space merge with note; McNemar for paired categories; blank group counted; exact p for ≤ 20 values with no ties | — | Unknown/NA as a group (Q1, note) |
| 19 Propensity matcher | Categories merged by case and spaces; seeded shuffle (seed in a note, default 2026); blank exact-match values not matched, counted; balance weighted 1/k; non-convergence warning | — | "90+" in a number column still stops (Q1) |
| 20 Sensitivity runner | A score column read as Yes/No (any number other than 0 or 1) is not run and says why (outcome and exposure); missing covariate named (shared fix D); pipeline step number and setting key checked, valid keys listed; exclusions need a value; "1" matches "1.0"; new "Rows left out" column with reasons; separation named; infinite estimates kept off the forest plot; tile of analyses not run | Stop and ask for a cut-off rather than pick one | — |
| 21 REDCap builder | List mode keeps codes as written (`0=No`, `0, No`, `0: No`); splits on `\|`, then `;`; duplicate or half-coded lists stop; checkbox and dropdown types; number limits blank unless asked; first-seen choice order (alphabetical still available); identifier marking no longer catches "Drug name", now catches city, county, town and more; full dates marked as identifiers; ZIP and phone stay text; commas kept in choice labels, look-alike choices flagged; yes/no 1/0 recode note | Dates marked as identifiers by default (Q3 suggestion, can be turned off) | — |
| 22 Stats-ready export | 0/1 columns get no Yes/No labels by default (yes/no words still do); Stata label and date names clash-checked; first-seen category order; listed values written as missing and counted; missing-looking categories pointed out; R names in backticks | 0/1 unlabelled (Q1 suggestion, option to label) | Unknown/NA stay categories unless listed (Q2) |
| 23 De-identifier (leftover) | Note that shifted dates are not HIPAA Safe Harbor | — | Clinical units in scrub still opt-in (Q3) |
| 24 Search builder | Headings only for an exact name or whole words (no "CT" → Thrombectomy), with a note; "T2 star" instead of "T2*"; Embase phrases lose apostrophes, with a note; Scopus note on missing filters and unvalidated design filters; reversed years stop; doubtful headings pointed out | Two-letter abbreviations and broad words left out of default synonyms (Q2 suggestion, option to include) | — |
| 25 Number checker | n (x%) checked against stated N (as Check); p < compared with the CI; "or" no longer read as an odds ratio; rises over 100% not flagged; x% (n/N) checked; differences and coefficients checked against their CI | — | — |
| 26 Acronym and reference checker | Wrapped reference lines join the one above; counts in round brackets ignored when the text uses [n]; new superscript setting; "ICH (intracerebral hemorrhage)" counts as a definition; surnames like McDonald skipped; ranges of any length; "In 2019" not a citation; accented names; COVID-19 counts as known | Brackets stay the default (Q1) | — |
| 27 Figure data check | TAL-side only: a "TAL's check" column flags ID columns, repeated MRNs, date-time text, "na"/".", "Unknown" levels and "90+" where the engine reads them differently; levels shown in natural order | Engine reading and fingerprint unchanged | The sgs adapter fixes G1–G5 (held, they also need the master sgs/ folder) |

Found while fixing (not in the audits): Acronym and reference checker merged every line of an author-year list into one reference; each line is now its own reference unless it plainly continues the one above.

## Tests (made-up data only)

| Test | Result |
|---|---|
| t_tools.js (new) | 257 passed, 0 failed |
| Same checks on the code before this batch | 54 passed, 156 failed, 7 sections crashed (the 54 are "clean data still works" checks) |
| t_shared | 73/73 · t_deid 50/50 · t_diff 44/44 · t_merge 63/63 |
| t_harm2–7, t_run, t_ui | fails 0 |
| t_harm8 28/28 · t_harm9 58/58 · t_harm10 34/34 · t_harm10ui 21/21 · t_quant 25/25 |
| t_diffui 5/5 · t_mergeui 5/5 · t_dnd, t_lab, t_nav, t_list, t_perf, t_labfix | errors 0 |
| t_harm.js | Still exits with an error, the same error as before this batch (reads a sheet the harmonizer no longer makes) |

UI tests ran in jsdom, not a real browser. Software tests show the code does what was specified on made-up data; they are not scientific validation.

## Shared issue to decide

RT.date reads each cell on its own, so in one column "15/03/2024" is read day-first and "10/03/2024" month-first. The De-identifier works out the order per column; the other tools don't yet. I suggest one per-column date-order rule for all tools.

## Open questions for Selim (behaviour kept as before, flagged)

- 10 Q1 future dates in planned columns · 11 Q1 twins · 12 Q1, Q2 liquids, Q3 combos
- 13 Q1 hits with no index, Q2 rows or days, Q3 negated text · 14 Q1–Q3
- 15 Q1 missing age · 16 Q1 NIHSS/MoCA proration · 17 X9 history wording, Q3 several counts
- 18 Q1 Unknown/NA group · 19 Q1 "90+" · 22 Q2 Unknown/NA as missing
- 23 Q3 clinical units in scrub · 26 Q1 citation style of target journals
- 27 sgs adapter changes (and the master sgs/ folder)
- Labs `normMrn` and the 5 Labs decisions: next, in the Labs second pass
