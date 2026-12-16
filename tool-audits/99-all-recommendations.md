# TAL tool audit: all recommendations for approval (Dec 16, 2026)

Tools 1–3 are fixed (see 01–03 fixes reports). Tools 4–27 were audited read-only: no code, tests or GitHub were touched.
Every finding below is reproduced with made-up data in `NN-*-repro.js` (output in `../test-results/`) or tied to a file and line in its `NN-*-audit.md`.
Statistics were checked against scipy and statsmodels (tools 18–19). Clinical lists, scales and search headings were checked from my knowledge only, not against the source papers or MeSH.

## Counts, tools 4–27
206 findings: 65 high, 83 moderate, 58 low; 50 open questions.

| Tool | High | Moderate | Low | Audit file |
|---|---|---|---|---|
| 4 Time-varying splitter | 6 | 3 | 2 | 04-time-varying-splitter-audit.md |
| 5 Index event finder | 3 | 3 | 3 | 05-index-event-finder-audit.md |
| 6 Exposure windows | 4 | 6 | 5 | 06-exposure-windows-audit.md |
| 7 Time-to-event builder | 6 | 4 | 4 | 07-time-to-event-builder-audit.md |
| 8 Medication adherence | 3 | 6 | 3 | 08-medication-adherence-audit.md |
| 9 Category harmonizer (follow-up) | 3 | 2 | 1 | 09-category-harmonizer-audit.md |
| 10 Logic checker | 2 | 3 | 3 | 10-logic-checker-audit.md |
| 11 Duplicate patient finder | 3 | 2 | 3 | 11-duplicate-patient-finder-audit.md |
| 12 Medication normalizer | 3 | 3 | 3 | 12-medication-normalizer-audit.md |
| 13 Phenotype builder | 4 | 5 | 2 | 13-phenotype-builder-audit.md |
| 14 Comorbidity scores | 4 | 4 | 0 | 14-comorbidity-scores-audit.md |
| 15 Risk scores | 4 | 3 | 1 | 15-risk-scores-audit.md |
| 16 Scale scorer | 0 | 3 | 4 | 16-scale-scorer-audit.md |
| 17 Report text miner | 4 | 4 | 1 | 17-report-text-miner-audit.md |
| 18 Test chooser | 2 | 3 | 2 | 18-test-chooser-audit.md |
| 19 Propensity matcher | 2 | 2 | 2 | 19-propensity-matcher-audit.md |
| 20 Sensitivity runner | 3 | 2 | 0 | 20-sensitivity-runner-audit.md |
| 21 REDCap builder | 3 | 5 | 1 | 21-redcap-builder-audit.md |
| 22 Stats-ready export | 1 | 5 | 3 | 22-stats-export-audit.md |
| 23 De-identifier | 4 | 3 | 3 | 23-deidentifier-audit.md |
| 24 Search builder | 1 | 3 | 2 | 24-search-builder-audit.md |
| 25 Number consistency checker | 0 | 3 | 3 | 25-number-checker-audit.md |
| 26 Acronym and reference checker | 0 | 3 | 4 | 26-acronym-reference-audit.md |
| 27 Figure data check | 0 | 3 | 3 | 27-figure-data-check-audit.md |

## Recommended order
1. **De-identifier first (privacy).** I1 US-style dates not shifted, I2 birth dates kept by default, I3 blank IDs merged, I4 earlier key leaves dates unshifted, I6 key loses zeros. Real dates and birth dates can stay in a "de-identified" file today.
2. **Shared fixes, done once** (each changes several tools; your Rule 6 asked me to audit the shared-code users first, which is now done):
   - A. IDs: keep leading zeros and never match blank IDs (`RT.mrn`, engine.js:237). Seen in at least tools 4, 5, 13, 14 and 23. Same rule you set for Sheet merger.
   - B. A saved column that no longer exists stops with a clear message instead of being swapped for a guess (core.js:126; tools 4, 5, 15). Sheet merger already works this way.
   - C. Column guesses: show the guess and ask before using it for clinical columns; stop guessing the first column that contains a word (tools 13, 14, 15, 18).
   - D. Count and list unreadable values and dates instead of dropping them silently (tools 4, 14, 18, 19, 20, 22, 23).
   - E. One shared date reader for type and date detection, including US dates and date-times (tools 21, 22, 23, 27).
   - F. Text in a number column ("90+"): keep the column numeric, list the text values, and ask (tools 19, 20, 22, 27).
   - G. Category spelling and case variants: warn and point to Category harmonizer (tools 18, 19, 21, 22).
   - H. Negation and "history of" in text matching (tools 9, 12, 13, 17).
   - I. Code lists: expand ranges like I60-I69.9 and read several codes in one cell (tools 5, 13, 14).
   - J. A blank number setting means "not set", not 0 (tools 5, 13, 16, 19, 22, 23).
   - K. ID columns are kept as text in exports (tools 21, 22, 27).
3. **Remaining high findings, tool by tool**, in tool order.
4. **Moderate and low findings**, tool by tool.

Each fix gets a regression test from its repro. After each batch: rebuild, run the full test set, publish the same TAL link, and post one short report.

## Clinical questions wait for your answer
Per your Labs rule ("Before implementing any ambiguous clinical interpretation, report the proposed behavior and ask"), any fix that depends on a clinical choice waits for your answer. Until then that tool keeps its current behaviour and gains a visible flag where the choice applies. Non-clinical fixes don't wait.

## Open questions (my suggestion in brackets where I gave one)
- 4 Time-varying splitter: Q1 stop date is last day on or first day off; Q2 event values other than 1/0, and naming the event value; Q3 same-day follow-up; Q4 repeated cohort IDs.
- 5 Index event finder: Q1 two-event rule counts distinct days [days]; Q2 index = first or confirming event; Q3 "last" with the two-event rule.
- 6 Exposure windows: Q1 drug started on the anchor day counts as exposed; Q2 no stop date and no supply: "still on" or flag and leave out; Q3 grace days also widen "in N days before".
- 7 Time-to-event builder: Q1 events after last follow-up; Q2 event on index day; Q3 event and death on the same day.
- 8 Medication adherence: Q1 period starts at first fill or index date; Q2 what ends a period early; Q3 identical repeated fills [count once].
- 9 Category harmonizer: Q1 keep "Confirm all suggestions" for risky suggestion types.
- 10 Logic checker: Q1 planned future dates ignored or listed apart.
- 11 Duplicate patient finder: Q1 possible twins listed with a note or left out.
- 12 Medication normalizer: Q1 allergy or stopped text flagged only or left out; Q2 liquids converted to mg; Q3 combinations as one row or 0/1 columns.
- 13 Phenotype builder: Q1 no index date; Q2 "Times needed" = separate days; Q3 negation on by default.
- 14 Comorbidity scores: Q1 no index date; Q2 index-day codes count; Q3 ICD-9 warn or stop.
- 15 Risk scores: Q1 missing values scored 0 and flagged, or blank; Q2 add CHA2DS2-VA.
- 16 Scale scorer: Q1 NIHSS untestable items; Q2 PHQ-9 missing items allowed.
- 17 Report text miner: Q1 "history of" as its own status; Q2 "likely" as Present or Uncertain; Q3 add microbleed counts across locations.
- 18 Test chooser: Q1 leave out Unknown groups by default; Q2 Yates correction.
- 19 Propensity matcher: Q1 "90+" as missing or 90.
- 21 REDCap builder: Q1 keep list codes as written [yes]; Q2 blank number limits [yes]; Q3 full dates marked identifiers [yes].
- 22 Stats-ready export: Q1 0/1 columns unlabelled unless set [yes]; Q2 Unknown, NA, blank written as missing [yes].
- 23 De-identifier: Q1 blank-ID rows left out with a count [yes]; Q2 shifting on by default [yes]; Q3 keep numbers with clinical units in free text [yes].
- 24 Search builder: Q1 exact or whole-word heading match [yes]; Q2 drop two-letter abbreviations from default synonyms [yes].
- 26 Acronym and reference checker: Q1 superscript or bracket citations [add a superscript setting].
- 27 Figure data check: Q1 ".", "na", "n/a" as missing [yes]. Its adapter is shared with the master sgs/ folder; I'd ask before touching sgs/.

## Still open from earlier tools
- Labs: your 5 later decisions (units excluded and flagged, same-draw units, authoritative ranges, qualifier column, versioned name mappings) are recorded, not built.
- Sheet merger: the second text key still matches without regard to case.
- Version diff: the defaults for its 6 questions need your confirmation.
- GitHub: nothing pushed since commit 45dc7d3.
