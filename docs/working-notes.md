# TAL working notes (historical)

> These notes describe earlier versions. Some parts, such as sample data and multi-sheet exports, no longer apply. See the main `README.md` for current behaviour.

TAL is a browser-only toolkit for clinical research data: lab cleaning and anchor-date matching, a category harmonizer, cohort and follow-up builders, a pipeline that chains tools, and more. It runs entirely in the browser; it has no server and uploads nothing.

**Data in this repository is made up.** Every MRN, name, date and value in the sample files and test scripts is invented. Do not commit real patient data: `.gitignore` blocks spreadsheets and CSVs except the `*-MADE-UP` samples. Check with your institution's IT and IRB before loading real patient data into the app.

## Quick start
- Open `index.html` (in the top folder) in Chrome or Edge. It works offline.
- `lab-cleaner-offline.html` is the older stand-alone lab cleaner (v3).
- Rebuild TAL: `cd source/app && python3 build.py` (writes `source/app/index.html`; copy it to the top-level `index.html`).
- Tests (Node, some need jsdom): `node t_run.js`, `node t_ui.js`, `node t_lab.js`, `node t_dnd.js`, `node t_harm*.js`, `node t_deid.js`, `node t_shared.js` in `source/app/`. UI tests need a built `index.html` next to them.
- `source/app/sgs/` is a copy of the Scientific Graphics Studio figure engine; its master copy is kept separately.

## Layout
- `index.html` (TAL), `lab-cleaner-offline.html`: built one-file pages.
- `source/app/`: TAL source (vendored SheetJS 0.18.5 in `vendor/`, with its license).
- `source/`: source of the older stand-alone lab cleaner.
- `harmonizer-plan-v4.md`: harmonizer audit and plan.
- `harmonizer-audit.md`, `harmonizer-report.md`: Dec 16 harmonizer audit, rebuild and results.
- `legacy-migration-report.md`: Dec 16 migration of pipelines saved before Dec 15 to approval.
- `tool-audits/`: Dec 2026 tool-by-tool audit (one audit and repro script per tool), the summary `99-all-recommendations.md`, and fix reports.
- `test-results/`: outputs of the test runs (made-up data).
- Not in this repository: the `builds/` backup files and the `docs/ala/` folder named in the notes below are kept only in the working folder. The Last encounter finder audit reports are in `tool-audits/LASTENC_*.md` and the Drug at event audit reports in `tool-audits/DRUGEVENT_*.md`.
- `sample-*-MADE-UP.*`: invented sample files to try the app.

The working notes below were kept while building and describe each feature in detail.

---

# TAL (research tools app, formerly "Research toolkit")

Page: "TAL" (artifact bd345440-9ac3-4516-aa47-8613a3412de0, same link as before). Offline one-file copy: `index.html` (open in Chrome or Edge; no internet needed; nothing is sent anywhere). Check with Mayo IT and the IRB before loading real patient data. All sample tables in the app are made up.

## What is in it
- Dec 15: renamed TAL; home is a dashboard of icon tiles (quick actions, then every tool by group); sidebar group headings have icons; the in-app "your data stays" notes were removed at Selim's request (the app still makes no uploads and keeps nothing).
- Left sidebar: Home, Data, Pipeline, then the tool groups (Labs: clean and match sits first in Lab data) (Lab data, Combine and compare, Cohort and follow-up, Clean and recode, Clinical variables, Analysis, Setup and export, Writing). Search box on top. Theme switch Auto / Light / Dark (dark = macOS-style frosted glass).
- 29 tools on their own pages (Last encounter finder added Dec 19; Exposure windows upgraded to Drug at event Dec 20) plus the original lab cleaner (v3) embedded unchanged.
- Pipeline: pick a start table, add steps (+ between steps, + in the sidebar, or a template), drag cards to reorder (pointer events: mouse anywhere on the card, touch on the grip or a short hold; a drop line shows the spot; Escape cancels), drag tools in from the sidebar or the add-step list, arrows and Alt+Up/Down for keyboards, tags on each card show its input tables, turn steps off, duplicate, run all or run up to a step, click the line between steps to see the data at that point, second inputs can be any loaded table or an earlier step's output or side table. Save results (one workbook, one sheet per step + steps log). Save/load pipeline = settings only JSON, no data.
- Saved files: .xlsx (own writer), .csv, and stats syntax files (.sps/.do/.R) from Stats-ready export.

## Aneurysm Longitudinal Analysis (ALA)
- A separate tool page in the Imaging group (Dec 17–18, 2026; in `index.html` since Dec 18 together with the Labs lab-name and unit review; the previous TAL file is kept as `builds/TAL-offline-backup-2026-12-18-before-ala-labs.html`). It reads radiology reports by MRN, follows each intracranial aneurysm across exams, and reports size comparisons and a pretreatment category (no growth threshold, same modality by default), treatment type and date, and occlusion, residual filling and recurrence after treatment. Unclear readings go to physician review; review decisions sit beside the software result with initials and a reason. Exports are pseudonymized (not de-identified) with a separate crosswalk.
- Independent of Accio and of the Report text miner. No network calls and no browser storage.
- Made-up data only so far; not clinically validated. Read `docs/ala/ALA_KNOWN_LIMITATIONS.md` before use.
- Documents: `docs/ala/ALA_TECHNICAL.md` (modules, data flow, file formats), `docs/ala/ALA_METHODS_AND_RULES.md` (clinical methods and every rule ID), `docs/ala/ALA_KNOWN_LIMITATIONS.md`, `docs/ala/ALA_VALIDATION_REQUIREMENTS.md`. Phase reports and audits are in `docs/ala/` and `tool-audits/`.
- Source `source/app/ala/`; tests `source/app/ala/t_ala_*.js` (made-up data).

## Last encounter finder
- A tool in Cohort and follow-up (Dec 19, 2026; in `index.html`; earlier files kept as `builds/TAL-offline-backup-2026-12-19-before-last-encounter.html`, `builds/TAL-offline-backup-2026-12-19-before-lastenc-audit-fixes.html` `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes2.html` `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes3.html` `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes4.html` `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes5.html` and `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes6.html`). It is also a pipeline step: its table (one row per MRN) feeds the next step, and its side tables can be used as step inputs.
- Steps: choose the MRN and encounter date columns (found automatically where it can; birth and death dates are skipped). Long dates and times ("03/14/2025 10:42:00 AM", "2025-03-14T10:42", "14-Mar-2025", "Mar-14-2025", Excel dates, 20250314, 202503141042) become short dates, YYYYMMDD or YYYYDDMM as you choose. A "Last encounter date (YYYY-MM-DD)" column comes first by default, so other TAL tools and later pipeline steps pick a date they can read; the short columns ("Last encounter, short") leave out the word "date" so tools don't guess them. Digit text is read as an Excel date only with 5 digits; 6-digit text like 031425 (MMDDYY or YYMMDD) is left unreadable and named in a note.
- Dates like 03/04/2025: by default the Data page setting is used (with the Data page on "work it out", your saved answer for that column, else month first); you can choose month first, day first, or "find it from the values" (TAL asks when it can't tell). 8-digit dates in the file are read as YYYYMMDD unless you choose YYYYDDMM (for example to read back a file this tool saved in YYYYDDMM).
- Times with a stated time zone are changed to the computer's local day and time first, and counted in the Summary (encounter and anchor dates separately), which also names the computer's time zone. Converted: Z, UTC, GMT, GMT-0400; "+hh:mm", "+hhmm" and a two-digit "+hh" from +00 to +14 (+05:30, +0530, +05); a 4-digit "-hhmm" straight after a time when it can't be a later time that day (23:30-0500, or 20250314 2300-0100 in compact form with a space; counted on its own Summary row and named in a note, since an overnight range like 20:00-0800 is written the same way; those encounter rows are marked "time zone from a 4-digit offset: check" in the Status column of Cleaned encounters, and the note sends anchor dates back to your anchor table); and any offset after a "T" date-time, after seconds or after a space, in any date style; compact HL7 forms such as 20250314233000-0500, 20250314T233000Z and 2025031423-0500; comma fractions. Read as written (the day as written, then checked like any other date) and named in a note: a time followed straight away by "-h", "-hh", "-hh:mm", a later "-hhmm", a one-digit "+h" or a "+hh" over 14 (like 09:00-10:00, 9:00 AM-10:00, 09:00-1000, 22:00+2, or with a space after the date in compact form without seconds, 20250314 1200-1300), which could be a time range or a time zone; offsets that are not real time zones (over 14 hours, or minutes over 59). Not converted (read as written): zone names like EST or PST. Placeholder dates (year 9999, years up to 1900) are never shifted.
- Order: blank dates are removed first; then rows with a blank MRN, unreadable dates, placeholder dates (year 9999, or any year before 1900 such as 0001-01-01; 1900-01-01 is kept as a real date) and dates after today (future encounters). "Today" is the computer's date unless you type one (to repeat a run exactly). Dates are compared by calendar day; times are dropped.
- Last encounter: either the latest remaining date on or before today, or on or before each MRN's anchor date from an anchor table matched by MRN (you choose whether the anchor day itself counts; several anchor dates use the earliest, as in Labs; the same day twice counts as one; MRNs with no usable anchor are listed; anchor dates after today are used and counted). Anchor mode adds days from the last encounter to the anchor. An anchor table left unused in "before today" mode is named in the notes.
- Output: one row per MRN with the last encounter (YYYY-MM-DD and short date), encounters counted, encounter days and a note when there is no date. Side tables: Removed rows (every removed or not-counted row and why), Summary (counts and the rules used), Cleaned encounters (every row with its short date and status), Patients with no last encounter. "Row in table" counts the header as row 1 and skips blank rows. "Date as written" stays text in the saved .xlsx. Save all as .xlsx or the shown table as .csv.
- Shared change (Dec 19): the date reader in engine.js now adds 2000 or 1900 only to years written with one or two digits, so "0001-01-01" stays year 1 in every tool; the .xlsx writer keeps dates before 1900-03-01 as text (Excel can't show years before 1900 and counts a false 1900-02-29) and can keep chosen columns as text.
- Made-up sample: the in-app sample data has an "Encounters" table; the same rows are in `sample-encounters-MADE-UP.csv`. Tests: `t_lastenc.js` (176 checks, including checks for every audit fix, a regression table of the dates the audits raised and a time-zone table; it passes under TZ settings from UTC-10 to UTC+14) and `t_lastenc_ui.js` (19 checks, jsdom). Audit: `tool-audits/LASTENC_*.md`.

## Drug at event (upgraded Exposure windows)
- A tool in Cohort and follow-up (Dec 20, 2026; built on Selim's design of Dec 19; in `index.html`; the previous file is kept as `builds/TAL-offline-backup-2026-12-19-before-drug-at-event.html`). It replaces Exposure windows in the sidebar and keeps its id, so pipelines saved with Exposure windows still load. A saved step that has the older settings runs the older rules and says so in a note; set "Rules" to "Drug at event, always" to switch it. It is also a pipeline step: with a cohort as the first table, the cohort columns are kept, so the next step (for example Time-to-event) still finds its columns.
- Tables: event dates (MRN and event date; the medication table itself can hold the event date), medications (MRN, drug, start, stop) and, optionally, encounters (MRN and visit date) to tell No from Unknown. Columns are found automatically where they can be and you confirm them. Optional medication columns: route, dose form, order status, discontinue reason, order class (outpatient, inpatient, historical), last reviewed or reconciliation date, order date, encounter type, encounter date, days supply, refills. A step whose column is not chosen is skipped and named in the Summary and notes.
- Order of steps: blank drug names out first; then the drug-name step; then blank MRNs; then the route, form, status, class and discontinue reason choices; then blank, unreadable or placeholder start dates, unreadable stop dates (never read as "still on"), stop before start. Every removed row is listed with its reason; every changed row (open order, end set by days supply or the longest length, historical start moved) is listed in "Changed rows".
- Drug of interest: type ingredients, brands or the group word "estrogen" (or "estrogens"), one per line. Brands and combinations are matched by ingredient from a starter list in tools-a.js (aspirin products such as Excedrin, Aggrenox, Ecotrin, Alka-Seltzer Original; estradiol, conjugated and esterified estrogens, estropipate, ethinyl estradiol products) plus the shared drug list. EHR names written inverted ("ESTROGENS, CONJUGATED 0.625 MG") are read the other way round when the name as written gives nothing. Combinations keep every ingredient, also with three parts or a comma (amlodipine-benazepril, amlodipine-valsartan-hydrochlorothiazide, "Levodopa, Carbidopa"). 5-ASA (mesalamine) and names with "non-aspirin", "aspirin free" or "no aspirin" anywhere ("Aspirin Free Excedrin", "Bayer Aspirin Free") are not counted as aspirin. Every name found is listed with its row count; matching names are offered in a Keep or Exclude list with an "Apply choices and run again" button (choices are saved in the setting "Drug names", one per line: name as written | keep or exclude). Defaults: names that look like a test or a reaction ("estrogen receptor test", "aspirin allergy") are excluded; hormonal contraceptives (ethinyl estradiol and similar) are excluded when you typed a group word such as estrogen, and counted when you type ethinyl estradiol itself. All kept names count as one drug. Route, form, status, class and reason values get the same list (a line may start with the step name or the column header; "Status: (blank)" sets blank values; choice lines that match nothing are named in a note). Status values that say cancelled, entered in error or not taking are excluded by default; a discontinue reason is kept by default (it says why an order ended), except entered in error or wrong patient.
- Stop dates: blank, year 9999, before 1900 or after today = "no stop date" (counted). By default an open order ends at days supply × (refills + 1) when the supply is given (a 30-day supply covers the start day and the next 29 days), otherwise it is still on; you can set a longest length for open orders (for example 365 days). Historical orders (order class contains "historical") start no later than the review date, and use the review date when the start is blank; they are flagged.
- Orders of the drug that start by the event day are merged into treatment periods when the gap between them is 30 days or less with no order (editable; a start the day after a stop is no gap). An order that starts after the event is never merged, so a restart after the event never bridges back across it.
- On the drug at the event (strict): a treatment period that started before the event and had not stopped by the event day (plus grace days, default 0). Defaults: a period that starts on the event day does not count (Selim's choice; switchable); a period that starts in the 1 day before the event does not count (blackout, editable). These rules apply to the start of the whole treatment period, not to each renewal (Selim's choice, Dec 20), so a refill on or just before the event counts when it continues an earlier period back to back (the earlier order, with its grace days, still covered the day before the refill starts; Selim's choice, Dec 20). A new order on the event day or in the blackout after any day with no order is a new start and does not count, whatever the merge gap. The merge gap sets where a treatment period starts (days since period start). With the encounter type column, orders from an ED, inpatient, admission or observation encounter dated from 1 day before to 1 day after the event are ignored for that event (not outpatient visits, clinics, office visits, calls, video or telehealth visits, follow-ups or infusions, and not historical orders; ED, emergency and observation encounters count even when the name also says outpatient). Loose version: any order running at some point in the 90 days before the event (editable).
- Answers: Yes, No or Unknown. Unknown replaces No only when the patient has no record of any kind in the 365 days before the event (Selim's choice, Dec 20): no encounter (if the Encounters table is chosen), no medication row of any drug dated in that time (a row with a blank drug name counts) and no order running through it. An open order of another drug ends the same way as for the drug of interest (days supply, or the longest length), so one old prescription with a blank stop date does not count forever (Selim's choice, Dec 20). A Yes, or a loose Yes, is never changed to Unknown. Each answer has a 1/0 column; Unknown is blank there unless you type a code such as 9. Each row says why for No and Unknown, and gives the covering period, days since the period started, days since the last stop, and notes (open order, end by supply, historical, event-visit orders ignored).
- Several event dates per MRN: the earliest by default, or every event as its own row. Repeats of the same MRN and day count once.
- Dates are read as in the Last encounter finder (month first or day first, the Data page setting, or found from the values; Excel dates, 8-digit dates, time zones changed to the computer's local day). Dates are compared by calendar day.
- Side tables: Summary (every count and the settings used), Drug names found, Values found, Removed rows, Changed rows, Periods (after merging), Orders not counted for an event.
- An order shows the drug was prescribed, not that it was taken: report the strict and loose versions and check a sample of charts.
- Made-up sample: the in-app sample data has "Stroke events" and "Medication orders" tables (the same rows are in `sample-drug-events-MADE-UP.csv` and `sample-medication-orders-MADE-UP.csv`). Tests: `t_drugevent.js` (engine; passes under TZ settings from UTC-10 to UTC+14) and `t_drugevent_ui.js` (jsdom page checks). Audit: `tool-audits/DRUGEVENT_*.md` (first audit `DRUGEVENT_INDEPENDENT_AUDIT.md` Dec 20: 12 findings, all fixed the same day on Selim's "Fix all 12"; the file before the fixes is `builds/TAL-offline-backup-2026-12-20-before-drugevent-fixes.html`. Second audit `DRUGEVENT_FIXES_AUDIT.md`: 8 findings, all fixed on his "Fix all 8"; the file before is `builds/TAL-offline-backup-2026-12-20-before-drugevent-fixes2.html`. Third audit `DRUGEVENT_FIXES2_AUDIT.md`: ready to push with 5 findings left, all fixed on his "Fix the 5 first"; the file before is `builds/TAL-offline-backup-2026-12-20-before-drugevent-fixes3.html`).

## Honest limits
- Reference lists are bundled and small: drug name map, Charlson/Elixhauser ICD-10 prefixes, 7 scales, 38 MeSH terms, acronym list. Check them against your protocol.
- Statistics are computed in the browser (logistic/linear regression, KM, tests). Good for checking and planning; confirm final numbers in R/SPSS/Stata.
- Text miner is rule based (NegEx style), not a language model.
- Not tested in desktop Excel on Windows. SheetJS 0.18.5 reads files.

## Table and tool interface (for new modules such as Figures)
- A table is `{ cols: [string], rows: [[value]] }`; dates are ISO strings `YYYY-MM-DD`.
- A tool is registered with `RT.tool({ id, group, name, icon, desc, inputs:[{key:'main'|'other', label, need}], params:[{key,label,type,def,guess,not,need,of,options,help}], pipe?, run(inputs, P, ctx) })` and returns `{ table, extras:[{name, table}], report:[blocks], log:[strings] }`.
- Param types: col, cols, num, text, textarea, select, bool, date, multi, list (fields: text/num/select/table/tcol/col).
- Report blocks the UI draws: tiles, text, note, bars, svg, copy, km, forest, love, hist2, stack, pick, files.
- A tool is a pipeline step when it has a `main` input (unless `pipe:false`). A figure tool can be an end step: take `main`, return the same table plus a report block with the figure (e.g. `svg`) and a `files` block for exports.
- Groups live in `RT.GROUPS` (core.js). A Figures group (red) is there now.
- Full pages: `RTApp.registerView(id, { label, icon, group:'figures', desc, render(mainEl, api) })` adds a sidebar item and a page. `api`: names(), tables(), table(name), pipelineResult(), addTable(name, table), save(name, data, mime), toast(msg), go(key), theme(). Views must not change shared tables. Built-in example: "Figure data check" (uses SGS.data.describeTable).
- Pipeline step input refs: `@prev`, `@step:<id>`, `@extra:<id>:<name>`, or a table name. `RT.runPipeline(ws, steps, upTo)`.

## Source
`source/app/`: core.js, stats.js, refdata.js, tools-a.js, tools-b.js, sample2.js, app.js, app.css, shell.html, engine.js, xlsxw.js, sample.js, ui.js, template.html, build.py, `vendor/` (SheetJS 0.18.5 + license), `sgs/` (copy of the Graphics Studio engine: src/ and fonts/). Run `python3 build.py` in that folder to make index.html.
- Figure engine: `sgs/` here is a copy made Dec 15, 2026 from the project's `sgs/` folder, which stays the master copy and keeps developing. To refresh, copy `sgs/src` and `sgs/fonts` over again and rebuild. build.py inlines the engine in dependency order, sets `SGS.fontMetrics` from fonts/font-metrics.json before text/metrics.js, and embeds the 8 WOFF fonts as @font-face "SGS Arimo"/"SGS Tinos" (metrics use family names "Arimo"/"Tinos"). In the page the engine is `window.SGS`. Tests: `node t_run.js` (every tool on made-up data), `node t_ui.js` (jsdom: every page, templates, pipeline actions, Figures page, registerView, SGS loaded and measuring text). Engine tests run in the master `sgs/` folder: `node --test tests/*.test.js` (Dec 15: 63 pass, 0 fail, 25 skipped).

---

# Research toolkit: lab cleaner and window matcher (version 3)

Every MRN, date and value in the sample files is invented. They exist only to try the page.

## Files
- `lab-cleaner-offline.html`: the whole page in one file. Open it in Chrome or Edge on a work computer. It needs no internet and sends nothing anywhere. Saved files go to the browser's Downloads folder. Check with Mayo IT before using real patient data.
- `sample-lab-export-MADE-UP.xlsx`
  - **Labs**: an MDE-style export with deliberate problems: mixed and misspelled units ("mg per dl", "meq/l", "micromol/L", "thou/cu mm", "mg/dll"), impossible values (glucose 2,000,000, platelets 1,000,000, sodium 1400), text results, censored values ("<0.20"), a missing MRN, an unreadable date, an unknown unit, repeats, a same-time conflict, a range that doesn't fit its unit, Vitamin K1 and a urine sodium (both stay out).
  - **Radiology**: MRN and MRI date (the anchor date). Some patients have two dates, one MRN has no labs.
  - **Demographics**: birth date and sex for eGFR.
- `sample-anchor-dates-MADE-UP.csv`: the same anchor dates as a separate file.
- `source/`: the code. `python3 build.py` (with SheetJS 0.18.5 at /tmp/package/dist/xlsx.full.min.js) rebuilds the page. `node test2.js` runs the engine tests and `node test_wt.js` checks the window tester against real runs.

## Three tools, chosen at the start
1. **Clean, then match to an anchor date**
   - Step 1, lab file: columns and date order found automatically.
   - Step 2, clean: one row per lab with the units found and how each is read, and the range kept. Default ranges are on, with their source. Type your own lowest or highest value to override.
   - Step 3, anchor date: a sheet with MRN and date (found automatically, matched by MRN) or one date for everyone. Window = days before + days after; 0 on one side means before only or after only. Presets 30/30, 90/90, 90 before, 90 after.
   - Step 4, one value: the value nearest the anchor date inside the window. Repeats are handled only here. Patients with several anchor dates use the earliest by default.
   - After each run: a missing-data report, total and per lab, with the reason for each empty cell.
2. **Clean only**: the same cleaning, plus an optional duplicate remover (exact repeats; or one result per patient, lab and day).
3. **Window tester**: reports only, makes no file.
   - Compare windows: % missing overall and per lab at several windows.
   - Find my window: the smallest window that keeps missing data under your overall limit and any per-lab limits. Labs can be left out. Equal or unequal windows (fix one side, or both free). If nothing works, it says which lab blocks it and the best reachable.
   - "Use this window" copies the window into the matching tool.

Other options under step 5: censored values, highest/lowest after the anchor, KDIGO creatinine stage (lab criteria only), platelet fall, eGFR (CKD-EPI 2021), and de-identification (on by default: study IDs, optional date shift, free text scrubbed, separate key file, reuse of an earlier key). Setups (settings and column names only, never data) can be saved and loaded as JSON.

## Dec 15 evening: Labs and big files
- One Labs tool. Full page (sidebar "Labs: clean and match") is a 4-step wizard: 1 File, 2 Clean, 3 Anchor date (optional; "No anchor date, clean only"; window tester inside), 4 Results. Results can be saved as Excel or CSV, or sent to TAL as a table ("Use in TAL tools and pipeline").
- Pipeline step `labs` replaces `labclean` and `labmatch` (both ids still load and point to `labs`). Anchor table input is optional; with none and no fixed date it cleans only. Optional qualifier column joins "<"/">" back onto the value, so Clean then Match keeps them.
- Big files: reader.js reads in a Web Worker (built from the inline SheetJS and reader script tags; falls back to the main thread), dense mode, progress shown. xlsxw.js streams the workbook in 4000-row pieces with progress and splits sheets past 1,048,575 rows. Lab page does not re-run on every change above 40,000 rows; press Run. Patient dropdown capped at 1500.
- Made-up 300k-row test (77 MB xlsx), Node: read 3.1 s, clean 2.8 s, save 7.9 s, peak about 1.07 GB (was 2.4 GB). Not yet tried in a real browser.
- Tests: `node t_lab.js` (lab wizard), `node t_dnd.js` (pipeline drag with simulated pointer events).

## Dec 15 night: Category harmonizer

The old Harmonizer and the Free-text recoder are now one tool, "Category harmonizer" (old pipelines that use either still load and run).

- It reads each column first: how many rows, empty cells, missing codes (NA, N/A, ".", "-", null; 99/999 if you tick it), not-stated entries (unknown, declined, patient didn't say, not asked) and how many different values there are before and after.
- Built-in rules for smoking (Never, Former, Current, Unknown, or Never/Ever), race (1997 or 2024 federal categories; several races in one cell become "More than one race" or a list, with optional yes/no columns per race), ethnicity, sex, yes/no and alcohol. Typos are fixed (Caucasain, Hispanc, Formr).
- Any other column: values that differ only by case, spacing, accents, word order or a small typo are grouped under the spelling most rows use. Digits must match, so "Site 10" and "Site 11" stay apart.
- Every value shows what it becomes and why. You can type a new group in the results, change what a column holds, load a mapping file, or undo your changes. "Save this mapping" writes a .json file to reuse on the next export.
- The mapping file holds values as they are written in the data. Check that none identifies a person before sharing it.
- Tested only on made-up data in a simulated browser (jsdom). 300,000 made-up rows took about 2 seconds.
- Source: source/app/harmon.js (rules and grouping), tools-a.js (the tool), app.js (the editable table), t_harm.js (test).

## Dec 15 night (later): harmonizer templates

The harmonizer now works the same way for every column: each column uses a template, which is a list of categories and the spellings each one takes.

- Ready-made templates: Smoking (Never, Former, Current), Smoking (Never, Ever), Race 1997, Race 2024, Ethnicity, Sex, Yes / No, Alcohol use, Any column: group spellings, and Leave this column alone. The ready-made ones keep their built-in rules.
- Edit any template in the column's card: rename a category, give two categories the same name to merge them, remove one, add a category, and add spellings. Choose what happens to values that fit no category (flag, group spellings, keep, call them Other, make blank) and to values that fit several (best fit, one label, or list them all).
- New template from any column: start from the column's current groups, or from an empty list.
- Save to My templates (kept in this browser, names and spellings only), or save or load a template file to share with the team or use offline.
- Tested on made-up data only (jsdom). 300,000 made-up rows still take about 2 seconds.

## Dec 15 late night: harmonizer rebuilt as one generic flow (replaces templates)

No column types any more. Every column is handled the same way.
1. Pick the columns to tidy. Nothing changes until you pick.
2. See the groups: spellings that differ only by case, spacing, typos, short forms (M, F) or word order are grouped. Blanks, unknown, declined, N/A go into one Missing group (999 too if you tick that option). Unsure matches show "?".
3. Tap spellings to move them, type a group name to rename it (same name merges), Split, Undo, Start over.
4. Number codes (1/2, 0/1) are never guessed: type what each code means.
5. Optional suggested names (sex, yes/no, smoking, race 1997 or 2024, ethnicity, alcohol). Accept one or all, or stop suggesting.
6. Keep the recipe in this browser, or save the recipe file to share. Recipe files hold raw spellings: check that no value identifies a person before sharing.
7. Output replaces the column or adds a new one, plus a Change log and Groups sheet.
Old pipelines and the earlier harmonizer settings still load and run. Tests: source/app/t_harm2.js (tool page) and t_harm3.js (pipeline step), made-up data only.

### Harmonizer output codes
Each column can be written as names, as codes you choose (M/F, 1/0, 0 to 6), or as names plus a code column. Type a code next to each group, reorder groups with the up and down buttons, or number them 0,1,2 or 1,2,3 in that order. Missing can stay blank or get a code like 9. The export adds a Code book sheet, and the recipe keeps the codes and order. Recipes hold raw spellings, so check that no value identifies a person before sharing one.

### Harmonizer: categories first, then codes (Dec 16)
Each chosen column goes through three steps.
1. Categories: TAL reads the column as words, several answers per cell, numbers or dates. It suggests categories (a ready-made list such as Sex, Smoking or Race, or spelling groups), or you type your own list and TAL sorts every entry into it. Entries that fit none wait in "Not sorted yet". Numbers become ranges (your cut points or presets like age bands or BMI groups); dates become years, quarters, months or before/after a date.
2. Codes: keep names, write codes (1/0 either way, F/M letters, 0 to n, your own), names plus a code column, or one 0/1 column per category for regression with a reference you pick. Missing can be blank, 9, 99, -1 or NA.
3. Review: see code, category, rows and entries, approve, and use the same categories for other columns. The recipe file keeps all of it (it holds raw values: check that none identifies a person before sharing).
Tests: source/app/t_harm5.js and t_harm6.js, made-up data only.


## Harmonizer core: missing kinds, tables, code styles (Dec 16)
- Missing answers can stay one group or be kept apart: Unknown, Declined, Not recorded, Blank. Each kind has its own name and code (quick sets 9/7/8, 99/77/88, -9/-7/-8). Move entries between kinds like any other entry.
- Categories step has three views: Cards, Category table (order, rename, code, merge, delete) and All entries (pick a category for each entry; filter to not sorted, guesses or missing).
- Codes step has a code style: numbers with a start and a step, 1 and 0 (you pick which is 1), letters (first letter, first letters, A B C in order) or your own. Any single code can still be typed over. Two categories with the same code block Approve.
- Changing how a column is read, where categories come from, ranges, periods or Start over keeps your earlier categories with a "Bring them back" button.
- Recipe files keep the missing kinds and code style; they leave out the kept earlier work. Recipe files still hold raw spellings: check that none identifies a person before sharing.

## Dec 16: harmonizer correction and controlled rebuild

Approval is now enforced inside the engine (`source/app/harmcore.js`): a column changes only when its exact mapping version was approved on this table and still passes validation. Any edit, another table or another column leaves it unchanged until approved again. Quantile ranges use exact type 7 quantiles (checked against NumPy). Full audit in `harmonizer-audit.md`, results and decisions in `harmonizer-report.md`, test outputs in `test-results/`. Made-up data only; recipe files hold raw spellings and earlier versions, so check them before sharing.

## Dec 16: pipelines saved before Dec 15 now need approval

Settings from the first harmonizer and the Free-text recoder no longer run on their own, by any route (harmonizer step, `harmonize-v1`, `recode`, sensitivity runner). They show a migration preview next to what they wrote before, and each column waits for its own approval. Old pipeline files now load all their steps, with every setting kept. The first edit saves a migration record with a copy of the original settings. Audit, design, flags and test results in `legacy-migration-report.md`; logs in `test-results/migration/`. Made-up data only.
