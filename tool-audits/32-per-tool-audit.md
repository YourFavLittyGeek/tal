# Per-tool audit: problems, fix plan and row limits

Date: December 21, 2026. Based on reading the current code and running it on made-up rows.

- **[run]** the problem was reproduced: `node tool-audits/32-repro.js` prints it.
- **[read]** it was found by reading the code and was not run separately.
- **Fixed** and **Done** mean it is changed in this version. **Not done** and **Waiting for you** are still open. The problem lines describe the tools as they were found.

## The nine priority problems: fixed

All nine were fixed on December 21, 2026, after approval. Tests: `node t_nine.js` in `source/app`; the rest of the plan is in `node t_plan.js`. The table and the tool sections below describe the problems **as they were found**; `32-repro.js` now prints the new behaviour.

| # | What TAL does now | What to know |
|---|---|---|
| 1 | Ages 90 and over become "90+", also in columns of months, weeks or days | Values above 130 years (such as 999) stay as written, with a note |
| 2 | Names in the name columns are removed from the free text: every part of the patient's own name, and full names of other people in the table | Misspellings, nicknames and people not in the table can remain. Read the text first |
| 3 | A person, record or provider column is never guessed as the drug. A note names the column used | A fill row with two drugs counts for each |
| 4 | Every listed drug in a cell is returned, joined with "+" | Dose columns are blank for those rows; each dose is in "Dose note" |
| 5 | "Cannot exclude", "question of", "rule out", "concerning for" and similar are Uncertain | "Could not rule out" used to be Absent; it is now Uncertain too |
| 6 | Only Yes/No or 1/0 is read without asking. Otherwise TAL stops and asks which value means treated | A dose column needs a Yes/No column first |
| 7 | Negated text does not count, and the rows are listed in "Negated text" | "Count it" brings back the old way |
| 8 | Each patient row is judged on its own index date | |
| 9 | 20 ranges for vital signs and scales, which you can edit. Notes list what was and was not checked | Limits are wide, to catch errors. They are not clinical cut-offs. With "Remove them", rows out of range are removed too |

Saved pipelines use the new behaviour, so their results can change.

## Defaults that changed

A saved pipeline can give different results if the setting was not saved in it.

| Tool | New default |
|---|---|
| Index event finder | 2 or more events need separate days; negated text does not count |
| Medication adherence | Identical fill rows count once |
| Phenotype builder, Comorbidity scores | No index date = Unknown, or not scored |
| Risk scores | HAS-BLED needs the uncontrolled hypertension column |
| Report text miner | "History of" = History; family history = Absent |
| Test chooser | Unknown groups are left out |

## Problems as found

| # | Tool | Problem | Why it matters |
|---|---|---|---|
| 1 | De-identifier | An Age column with values over 89 is left as it is, with no warning [run] | HIPAA Safe Harbor requires ages over 89 to be grouped |
| 2 | De-identifier | A patient's name stays in the note text even when the same name is in the removed name column [run] | Identifiers leave with the "de-identified" file |
| 3 | Medication adherence | The drug column guess can pick "Patient Name" or "Medical Record"; two different drugs are then scored as one [run] | Wrong adherence result with no error |
| 4 | Medication normalizer | Two drugs in one cell: only the first is returned, with no note [run] | A drug is lost silently |
| 5 | Report text miner | "Cannot exclude" and "question of" are counted as Present [run] | False positives |
| 6 | Propensity matcher | A dose or any number over 0 is taken as "treated", with no note; a 1/2 coded arm stops with an unhelpful message [run] | Wrong groups |
| 7 | Phenotype builder | "no hypertension" still makes the patient Yes (a note says so) [run] | False positives |
| 8 | Phenotype builder | A patient with two index dates is judged on the last date for both rows (a note says so) [run] | Wrong answer on the earlier row |
| 9 | Logic checker | Systolic 900, BMI 200, weight 700 kg and NIHSS 55 are not flagged by the automatic rules [run] | Users may think ranges were checked |

## Tool by tool

### 1. Labs: clean and match
- **Fixed:** in clean-only mode, the "main table", its CSV and "Use in TAL tools" gave the plausibility limits instead of the clean results.
- **Fixed:** output is by MRN. Study IDs and a key are made only when you ask.
- Files opened inside Labs are not added to the Data screen by themselves [read].
- Two results at the same time on the same day: the first row in the file is kept, with a note [run].
- **Done:** "Add the result to Data after each run" tick; a same-time rule (first row, mean, highest, lowest or empty), offered in the run message when conflicts exist.

### 2. Sheet merger
- MRN 00123 and 123 do not match, and nothing says that only the zeros differ [run].
- When both sheets repeat a key, the first row of the second sheet is used (a note says so) [run].
- Checking of unclear rows slows down when there are many of them [read].
- **Done:** IDs that differ only by leading zeros are listed in their own table and never joined; the unclear-row check is faster.

### 3. Version diff
- "A " against "a", and text "1.00" against the number 1, are listed as changes [run].
- Many rows under one key make pairing slow [read].
- **Done:** "Ignore spaces and letter case" and "Ignore how a number is written", both off by default; repeated keys are paired by lookup (still slow with a number tolerance).

### 4. Time-varying splitter
- The stop date counts as the first day off the drug (days 10 to 19 for January 11 to 20) [run]. Many files mean "last day taken".
- Row numbers differ between the two "not used" lists: one counts the header, the other does not [read].
- **Done:** "The stop date is" setting: first day off (default) or last day taken; both lists use the Excel row number.

### 5. Index event finder
- "Needs 2 events" counts two rows on the same day as 2 by default [run].
- Text search counts "No evidence of stroke" as a stroke [run].
- **Done:** separate days are the default for 2 or more events; negated text is not counted and is listed, with a setting to count it.

### 6. Last encounter finder
- No new problem found. Future visits are left out correctly [run].
- **Plan:** none.

### 7. Drug at event
- An order with no stop date counts as still on years later (2020 order, 2024 event = Yes); the row carries a note [run].
- There are more than 30 settings, so setup errors are easy [read].
- **Done:** a note counts Yes answers that rest on an open order started more than a year before; 28 settings are under "Advanced settings".

### 8. Time-to-event builder
- **Fixed:** the survival chart crashed on very large tables.
- An event on the index date is not counted (a note says so) [run].
- **Done:** "An event on the index date": not counted (default), counted at half a day, or the patient is left out.

### 9. Medication adherence
- **Fixed:** crash on very large tables.
- Drug column guess can pick the patient name (table above, 3) [run].
- Identical fill rows are counted twice by default (a note says so) [run].
- **Done:** identical rows are counted once by default; the drug column guess was fixed earlier.

### 10. Category harmonizer
- Nothing changes until each column is approved, so a first run changes 0 cells [run]. This is safe but easy to miss.
- It is the most complex tool: separate old and new versions are kept for old pipelines [read].
- **Done:** a "Nothing has been changed yet" note says each column waits for approval. **Done (Dec 21):** the old version, the Free-text recoder and their templates are removed. A pipeline file that still uses them loads, keeps its columns, changes nothing and says so.

### 11. Logic checker
- Automatic rules cover ages, impossible dates, date order and negative weight or height only (table above, 9) [run].
- **Done:** 20 editable ranges, and a list of what was not checked.

### 12. Duplicate patient finder
- Groups of more than 400 records with the same birth date and same-sounding name are not compared (reported) [read].
- The same name in two scripts, such as Иван and Ivan, is not matched [run].
- Time grows faster than the rows [run]: 5 s at 250,000, 86 s at 1,000,000.
- **Done:** big groups are split by full name; a note says when names use another alphabet; about twice as fast at 1,000,000 rows.

### 13. Medication normalizer
- Two drugs in one cell (table above, 4) [run]. "asprin" is listed as not recognised, with no suggestion [run].
- The list has 168 drugs [run].
- **Done:** every listed drug is returned; "Not recognised" has a ready mapping line for close spellings. **Done (Dec 21):** you can load your own drug list here, in Drug at event and in Medication adherence. It is checked before the built-in list.

### 14. Phenotype builder
- Negated text and repeated patients (table above, 7 and 8) [run].
- A patient with no index date counts codes from any date (a note says so) [run].
- **Done:** negated text is not counted; each row uses its own index date; no index date = "Unknown" when the answer depends on the window.

### 15. Comorbidity scores
- ICD-10 only. Codes on the index day are counted, so the index event itself can score [run].
- A patient with no index date is scored on all codes, including later ones [run].
- A code that is not real, such as I21XYZ, still scores [run].
- **Done:** each row uses its own index date (a patient with two dates was scored on one of them); no index date = not scored; "Codes dated on the index day" setting (still counted by default); an optional ICD-10-CM list, so unreal codes are not scored.

### 16. Stroke and bleeding risk scores
- HAS-BLED "hypertension" uses the same column as CHA2DS2-VASc, but its definition is uncontrolled (systolic over 160); a note says so [read].
- **Done:** a separate "uncontrolled hypertension" column. Without it HAS-BLED is unavailable.

### 17. Scale scorer
- One missing item makes the total blank by default; this is safe [run]. NIHSS and MoCA are never prorated [read].
- **Plan:** none, unless you want prorating for a named scale.

### 18. Report text miner
- "Cannot exclude" and "question of" = Present (table above, 5) [run].
- "Family history of" = Present, with a note [run].
- **Done:** uncertain phrases are Uncertain; family history is Absent; "history of" and "prior" findings are History.

### 19. Test chooser
- "Unknown" is compared as its own group, which can change the test (a note says so) [run].
- Normality is judged from skew and sample size only [read]. Exact tests for tables bigger than 2×2 are not offered [read].
- **Done:** Unknown groups are left out by default, with a count; a normality plot; a note when a bigger table needs R or SPSS.

### 20. Propensity matcher
- Treatment coding (table above, 6) [run]. Rows with a missing covariate are left out, with a count [read].
- **Lowest row limit of all tools:** 18 s at 50,000 rows and 77 s at 100,000 [run].
- **Done:** the treated value is asked for; the new search picks the same controls (60 random tables and 400 random sets compared) and is about 40 times faster at 100,000 rows.

### 21. Sensitivity runner
- An outcome coded 1/2 is refused with a clear message [run]. No new problem found.
- **Done:** boxes for the value that means Yes, for the outcome and the exposure.

### 22. REDCap builder
- **Fixed:** crash on very large tables.
- "Unknown" becomes a normal choice [run]. Column types are worked out twice, which wastes time [read].
- **Done:** a setting for "Unknown" (kept by default, with a note); types are worked out once.

### 23. Stats-ready export
- **Fixed:** crash on very large tables.
- SPSS text is cut at 255 characters, and numbers use a 2-decimal display format [read].
- "Unknown" is coded as a real category (a note says so) [run].
- **Done:** SPSS text width and decimals come from the data; a note if text passes the SPSS limit of 32,767 bytes. "Unknown" stays a category unless you list it as missing.

### 24. De-identifier
- **Fixed:** the ID key was a sheet in the same file as the data. It is now a separate file and is left out of "save all".
- Ages over 89 and names in text (table above, 1 and 2) [run].
- **Done:** ages over 89 become "90+"; names are removed from the text.

### 25. Search builder
- About 40 built-in headings; an unknown topic is searched as text words only and says so [run].
- **Done:** boxes for your own MeSH and Emtree headings.

### 26. Number consistency checker
- Finds wrong percentages and impossible confidence intervals [run].
- Does not notice that 45 men + 50 women is not 100 patients [run].
- **Done:** groups such as men and women, or cases and controls, that do not add up to the stated total are listed as a check.

### 27. Acronym and reference checker
- Works for numbered citations [run]. It cannot look up DOIs or retractions because TAL works offline [run].
- **Plan:** none.

### 28. Figure data check
- The figure engine can read some values differently from TAL, such as "90+" or "na" (flagged) [read].
- **Done (Dec 21, with your approval):** the figure engine now reads values through TAL's reader. "na", "n/a" and "." are missing, "1,200" is a number, date-times and US dates are dates, IDs stay IDs, and a number column with a few "90+" stays numbers with the text counted. The table fingerprint is unchanged. The change is in `source/app/sgs/src/data/adapter.js` (`useReader`) and two optional column fields in `sgs/src/spec/schema.js`; the separate master copy of the figure engine needs the same change.

### 29. Aneurysm imaging reports (ALA)
- It is rule-based and has not been checked against reports read by a clinician [read]. Do not use its output without review.
- **Fixed:** MRN is the default. Exports are one-sheet files in a .zip.
- **Not done:** a blinded check on real, locally held reports with agreement figures.

### All tools
- **Fixed:** the ID guess now prefers MRN and understands names such as `pat_mrn_id`.
- Work ran on the page itself, so the page froze during a big run [read]. **Done:** from 20,000 rows, tools and pipelines run in the background, with the time (and the pipeline step) shown and a Cancel button. There is no percentage bar. Labs, Figure data check and ALA still run on the page.
- The Search, Number and Acronym tools take typed text, so they have no Excel/CSV import.

## Row limits

Seconds to run, made-up data, Node with 4 GB memory. Rows = the largest table. The machine is a cloud server, so your computer will differ.

| Tool | 10,000 | 100,000 | 250,000 | 500,000 | 1,000,000 |
|---|---|---|---|---|---|
| Labs | 0.5 | 2.4 | 6.1 | 11.6 | 28.5 |
| Sheet merger | 0.1 | 0.4 | 1.4 | 3.6 | 6.8 |
| Version diff | 0.2 | 0.8 | 2.3 | 5.3 | 10.3 |
| Time-varying splitter | 0.1 | 0.6 | 1.1 | 1.9 | 3.7 |
| Index event finder | 0.03 | 0.1 | 0.2 | 0.3 | 0.5 |
| Last encounter finder | 0.1 | 0.3 | 0.7 | 1.1 | 2.5 |
| Drug at event | 0.2 | 0.7 | 1.4 | 2.3 | 6.3 |
| Time-to-event builder | 0.2 | 0.8 | 1.7 | 4.4 | 10.2 |
| Medication adherence | 0.1 | 0.5 | 0.8 | 1.9 | 3.6 |
| Category harmonizer | 0.2 | 0.7 | 1.9 | 2.9 | 5.5 |
| Logic checker | 0.1 | 0.6 | 1.5 | 2.4 | 6.3 |
| Duplicate patient finder | 0.1 | 1.1 | 3.6 | 12.8 | 42.6 |
| Medication normalizer | 0.1 | 0.4 | 0.8 | 1.6 | 4.0 |
| Phenotype builder | 0.03 | 0.1 | 0.2 | 0.3 | 0.7 |
| Comorbidity scores | 0.1 | 0.4 | 0.6 | 1.1 | 2.1 |
| Risk scores | 0.1 | 0.5 | 1.5 | 2.9 | 7.0 |
| Scale scorer | 0.1 | 0.3 | 0.4 | 1.0 | 2.0 |
| Report text miner | 0.3 | 1.8 | 4.6 | 9.3 | 19.2 |
| Test chooser | 0.1 | 0.4 | 0.8 | 1.8 | 3.5 |
| Propensity matcher | 0.2 | 1.8 | 4.7 | 9.3 | 17.3 |
| Sensitivity runner | 0.2 | 0.6 | 1.2 | 2.3 | 4.8 |
| REDCap builder | 0.1 | 1.1 | 3.0 | 5.9 | 10.8 |
| Stats-ready export | 0.2 | 1.1 | 2.3 | 4.0 | 9.7 |
| De-identifier | 0.2 | 1.0 | 3.1 | 6.4 | 14.7 |

Imaging reports (ALA): 1,000 reports 0.5 s, 5,000 in 0.8 s, 20,000 in 3.3 s, 50,000 in 7.2 s. Short made-up reports; long real ones take longer. Not measured: Figure data check and the three text tools.

Whole path in the real browser (Chromium, Logic checker: import, run, save), seconds. Excel above 500,000 rows was not tested:

| File | Size | Open | Run | Save .xlsx | Save .csv | Memory |
|---|---|---|---|---|---|---|
| 100,000 CSV | 7.9 MB | 0.9 | 0.6 | 3.1 | 0.2 | 242 MB |
| 250,000 CSV | 19.7 MB | 1.9 | 2.0 | 7.4 | 0.4 | 290 MB |
| 500,000 CSV | 39.5 MB | 2.7 | 2.1 | 12.7 | 0.8 | 1,221 MB |
| 1,000,000 CSV | 78.9 MB | 6.4 | 5.1 | 25.3 | 1.6 | 1,297 MB |
| 100,000 Excel | 7.1 MB | 3.3 | 0.5 | 2.4 | 0.2 | 169 MB |
| 250,000 Excel | 18 MB | 9.3 | 1.4 | 5.7 | 0.4 | 415 MB |
| 500,000 Excel | 36.2 MB | 15.5 | 1.7 | 9.5 | 0.9 | 905 MB |

One Excel sheet holds 1,048,576 rows. A bigger result is split into part files, never into extra sheets.
