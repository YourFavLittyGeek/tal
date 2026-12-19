# ALA Phase 1 report: import, data checks and patient timelines

Date: Dec 17, 2026. Scope: Phase 1 only, as approved on Dec 17 (decisions D1 to D10). Nothing was committed, pushed, released or published. No branch was changed. Accio, the Report text miner and every other TAL tool are unchanged.

All data used here is made up (SYN patient numbers and invented report text). No real patient data was used. Nothing has been checked against real reports, so no clinical validity is claimed.

## 1. Files created and changed

### Changed (3 files, in `research-toolkit/source/app/`)

| File | Change | Why |
|---|---|---|
| `build.py` | Line 2 `D='/home/user/app/'` replaced by `import os` and `D=os.path.dirname(os.path.abspath(__file__))+os.sep`. One entry `'ALA': ...` added to the parts list, joining the 6 ALA source files. | D7: the portable path. ALA has to be inlined into the single-file app. |
| `shell.html` | One line `<script>/*ALA*/</script>` added right after `<script>/*APP*/</script>`. | ALA registers its page with `RTApp`, which exists only once app.js has run. |
| `core.js` | One line `{ id: 'imaging', name: 'Imaging', color: 'teal' },` added to `RT.GROUPS`, after Figures. | D2: new Imaging sidebar group. |

No other existing file was touched. `app.js`, `tools-a.js`, `tools-b.js` (Report text miner), `reader.js`, `engine.js` and all tests are byte-for-byte as before.

### build.py check before changing it (D7)

- The shared-folder `build.py` and the repository `build.py` (commit 450f967) differed only in line 2, the hard-coded `/home/user/app/` path. Every other line was identical.
- All other source files in the shared folder were byte-identical to the repository at 450f967.
- Building the pre-ALA source with the portable `build.py` gave a file byte-identical to `TAL-offline.html` and the repository `index.html` (SHA-256 starts `7d13e2cb0652d44a531b`). So no build behaviour was lost.
- After the change, the only difference from the repository `build.py` is the added ALA line.

### Created (8 files, in `research-toolkit/source/app/ala/`)

| File | Lines | What it does |
|---|---|---|
| `schema.js` | 72 | Version stamp (schema 1.0.0, rules ingest-1.0.0), named states for MRN, date, text and modality, the list of warning codes with level and plain-English text, required fields (MRN, exam date, report text; modality optional) and the mapping check. |
| `ingest.js` | 221 | Reads sheets into sources, guesses column mapping, previews, plans each date column's day/month order, reads MRNs, dates and modality, and builds one report record per row with full provenance. |
| `validate_input.js` | 118 | Near-MRN flags, duplicate detection and the data-quality summary and its Excel tables. |
| `cohort.js` | 60 | Groups reports by exact MRN and builds each patient's timeline in date order. |
| `sample.js` | 41 | Two made-up workbooks for the "Try the example" button. |
| `ui.js` | 228 | The page itself, with 4 steps. |
| `t_ala_ingest.js` | 225 | Engine tests in Node (89 checks). |
| `t_ala_ui.js` | 74 | Page tests in a simulated browser (30 checks). |

### Build for review

- `research-toolkit/builds/TAL-offline-ala-phase1.html` (2,313,449 bytes; SHA-256 starts `3eb63f29894486392c1b`). This is the full TAL with ALA added.
- `research-toolkit/TAL-offline.html` was left as it was (the pre-ALA build), so the copy in use is not replaced until you approve.

## 2. Architecture and how it fits into TAL

- ALA is its own set of modules under one global, `ALA` (`ALA.schema`, `ALA.ingest`, `ALA.validate`, `ALA.cohort`, `ALA.sample`, `ALA.ui`). It does not call or copy Accio, the Report text miner (`tools-b.js`) or any clinical extraction code (D1). A test checks the ALA source for any use of `mineText`, `FINDINGS`, `textmine`, `tools-b` or Accio.
- It uses only TAL's shared helpers, so it follows TAL's conventions exactly:
  - `RT.mrn` for the MRN rule (trim, keep leading zeros and case, drop a trailing ".0" after digits).
  - `TalRead.readFile(file, {mode:'iso'})` to read workbooks, so Excel date cells arrive as YYYY-MM-DD text.
  - `LabEngine.parseDate` and `LabEngine.guessHeaderRow`.
  - `RT.toXlsx` and the app's save function for the data-quality workbook.
  - `SGS.util.sha256` for fingerprints in the example; the browser's own SHA-256 for real files.
- The page is registered with `RTApp.registerView('ala', {group: 'imaging', ...})`, so it appears in the new Imaging sidebar group and on the home page like any other tool. It is not a pipeline step (no pipeline changes).
- Order of work: files are read, then each sheet's columns are mapped, then report records are built, then checks run (`validate.check`), then patients are grouped (`cohort.build`), then the summary is made (`validate.summary`).

### Records and provenance (requirement 5)

Every report record keeps:

- `reportId`: R + first 12 hex of SHA-256(file fingerprint | sheet | Excel row). Stable for the same file.
- `fileName`, `fileSha256` (SHA-256 of the file's bytes), `sheet`, `excelRow` (the row number you see in Excel), `sourceLabel`, `loadOrder`.
- Raw values exactly as read (`mrnRaw`, `dateRaw`, `modalityRaw`) next to the read values (`mrn`, `date`, `time`, `modality`) and how each was decided (`mrnState`, `dateState`, `dateOrder`, `dateHow`, `modalitySource`).
- `text`: the report text exactly as in the cell, not trimmed or changed, with `textLength` and `textSha256`.
- `modalityEvidence`: when the modality was inferred from the text, the exact character span and words used.
- `duplicateOf`, `dupKind`, `related` (links to the other rows involved) and `warnings` (codes).

Nothing in Phase 1 reads aneurysm findings, sizes, treatment or follow-up.

### Rules in plain words

- **MRN:** the same rule as the rest of TAL. Zeros and case are kept, so `00042` and `42` are two patients. Near matches (same after dropping leading zeros, case and punctuation) are flagged for review and never merged. A number cell (where Excel may have dropped zeros), a scientific-notation number, a number with decimals or a number too large for Excel to store exactly is flagged; the last three are marked unreadable. Missing MRN: the report is kept but given to no patient.
- **Dates:** decided per sheet column, not per cell. If every slash date in a column fits only day-first or only month-first, that order is used. If the column could be either, ALA stops and asks you, showing an example (for instance 05/02/2023 as 5 Feb 2023 or 2 May 2023); your answer is shown and can be asked again. Excel date cells need no question. Missing or unreadable dates keep the report, undated, after the dated ones. Flags: a date that fits neither order, a two-digit year, a number that looks like an Excel serial, a future date, a date before 1970.
- **Modality:** from the Modality column when there is one (exactly one of CTA, MRA or DSA named; CT angiography counts as CTA). If there is no column or it names none, ALA infers it from the report text only when exactly one of the three is named, and shows the words it used. Anything else stays Unknown or Other. A column that disagrees with the text is flagged. This only labels exams for later; nothing is compared across modalities (D4, requirements 2 and 3).
- **Duplicates:** same MRN, same day and the same text (ignoring spacing) is an exact duplicate. The first loaded row is kept as the original; the copy stays in the timeline, greyed, and is not counted twice. Same day with different text: both counted and marked. Same text on another date, or the same long text (200+ characters) under another MRN: flagged for review. A sheet whose content is identical to one already loaded is flagged; a file loaded twice is refused.
- **Counted exam:** a report with an MRN, a usable date and report text that is not an exact duplicate. Others stay visible with the reason.
- **Timelines:** dated reports by date, then time, then load order; then undated ones. Counted exams are numbered, with days since the first exam and since the previous one. Two counted exams on one day are marked.

### Privacy and local-only

- Everything runs in the browser. There are no network calls (a test checks the ALA source for `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` and similar).
- Nothing is written to browser storage (D6). Work lives only in the page's memory and is gone when the page is closed or reloaded. Saving and loading review sessions as local files comes in a later phase.
- The data-quality summary and its workbook hold counts, sheet names, row numbers and file fingerprints. They hold no MRNs and no report text (tested).
- No logging of MRNs or text (a test checks ALA for any console output).

## 3. The page (description; no real browser was available)

The tool is in the sidebar under **Imaging**, named **Aneurysm Longitudinal Analysis**, and on the home page. The header says plainly that Phase 1 does not read findings, measurements, treatment or follow-up. Four step tabs sit under the header; a step opens only once the one before it has what it needs.

1. **Files.** Choose one or more .xlsx, .xls or .csv files, or press "Try the example". Each sheet shows as a card with file name, sheet, header row, row count and a tick box. Sheets where no MRN or report column could be guessed start unticked. A repeated file is refused with a note.
2. **Columns.** For each ticked sheet: drop-downs for MRN, Exam date, Report text and Modality (optional), each pre-filled with a guess, and a preview of the first 5 rows. A missing required column is named under its sheet and stops the build. If a date column is ambiguous, a box asks "day first or month first", with an example read both ways and two buttons. Your answers are listed with an "Ask again" button.
3. **Data quality.** Tiles for reports, patients, counted exams and reports with warnings. Cards for: each sheet used; MRN results; dates (first, last, and the order used per column and how it was decided); modality counts split by column or inferred; duplicates; reasons reports were not counted; and reports to check, by sheet and Excel row, with each warning in plain words. A button saves this as an Excel workbook (sheets: Summary, Modality, Date order, Not counted, Rows to check, Warning types, Sheets).
4. **Patients.** A search box for MRN, a filter (all; 2 or more exams; 1 exam; no counted exam; with warnings; same-day exams) and a list of 50 per page with exams, reports, first and last date, days between, modalities and warnings. Clicking a patient opens the timeline: exam number, date and time, days since first and previous, modality and where it came from, file, sheet and Excel row, badges (exact duplicate, same day, warnings), and the original report text shown exactly as text. Words used to infer a modality are highlighted. Report text containing HTML is shown as text and never run (tested).

## 4. Tests: exact commands and results

Node v22.23.5. The simulated-browser tests use jsdom 24, installed outside the project for testing only.

```
cd research-toolkit/source/app
node ala/t_ala_ingest.js
```
Result: 89 passed, 0 failed.

```
cd <copy of source/app> && python3 build.py          # wrote 2122 KB
NODE_PATH=<jsdom node_modules> node ala/t_ala_ui.js
```
Result: 30 passed, 0 failed.

What the engine tests cover: grouping and order; missing MRN; leading zeros and number cells; near-MRN flags never merged; every duplicate kind; several real .xlsx files read through TAL's own reader; mixed and ambiguous date columns and the ask-and-answer flow; report text kept exactly (checked against an independent SHA-256); modality from column and from text; mapping errors; no MRN or text in the quality summary; and the source checks for storage, network, console and Accio or text-miner reuse.

What the page tests cover: the Imaging group and tool in the sidebar and on the home page; steps locked until ready; the example loads both workbooks with columns guessed; an incomplete mapping is refused; the date question appears and the answer builds the timelines; tiles 16 reports and 8 patients; reasons for not counting; the quality workbook saves; the patient list, search, filter and timelines; exact report text; HTML not run; nothing written to browser storage; no page errors.

## 5. Regression against the TAL baseline

Every TAL test file (`t_*.js`, 33 files) was run twice with the same script:

- **Baseline:** a copy of the pre-ALA source with the pre-ALA build (`TAL-offline.html`).
- **With ALA:** a copy of the new source with the new build.

The results were the same for all 33 files: same exit code, same count of failed checks and the same final line. The only difference was `t_perf.js` timings, which change from run to run (both runs ended `ok=true`).

Final lines in both runs, for the main suites: t_run fails 0; t_tools 257 passed, 0 failed; t_shared 73 passed; t_dates 29; t_dates_ui 14; t_deid 51; t_diff 44; t_diffui 5; t_merge 63; t_mergeui 5; t_labsafe 108; t_labsafe_ui 15; t_comorb 35; t_risk 26; t_quant 25; t_harm8 28; t_harm9 58; t_harm10 34; t_harm10ui 21; t_harm2 to t_harm7 fails 0; t_ui tool fails 0; t_nav, t_dnd, t_lab no errors.

Known before ALA and unchanged: `t_harm.js` exits with an error in both runs (an obsolete test for the first harmonizer version).

## 6. Synthetic example (the "Try the example" button)

Two made-up workbooks:

- `SYNTHETIC-ala-example-A.xlsx`, sheet Imaging, columns MRN, Exam Date, Modality, Report: 12 rows.
- `SYNTHETIC-ala-example-B.xlsx`, sheet Export, columns Patient ID, Date of Study, Narrative (no modality column): 4 rows, with dates like 05/02/2023 that could be either order.

What happens:

- On building, ALA asks about "Date of Study" in file B, because all 4 dates fit both orders (example 05/02/2023: 5 Feb 2023 or 2 May 2023). The example below answers day first.
- 16 reports, 8 patients (plus 1 report with no MRN).
- SYN0001: 4 counted exams across both files, 2019-03-02 (CTA, column), 2020-04-12 (MRA, column), 2021-09-20 (DSA, inferred from text), 2023-02-05 (MRA, inferred). Days from first: 0, 407, 933, 1436. Days from previous: 407, 526, 503.
- SYN0002: 3 reports, 2 counted. File B row 5 is an exact copy of a file A report from 2022-06-01: kept, greyed, not counted. The other report that day has different text: both counted and marked same-day.
- `00042` and `42`: kept as two patients, both flagged as near matches for review. `42` is also flagged because Excel stored it as a number.
- SYN0003: one report with no date and one with an unreadable date. Both kept as undated; no counted exam.
- SYN0004: blank report text. Kept, not counted.
- SYN0005: CT Head (Other).
- SYN0006: 2 exams, modality Unknown (none named).
- One report with a missing MRN: kept, given to no patient, listed with its sheet and row.
- Patients: 3 with 2 or more exams, 3 with 1, 2 with none counted.

## 7. Remaining issues and risks

1. **Not tried in a real browser or in Excel.** Tests used a simulated browser. Please open `builds/TAL-offline-ala-phase1.html` in Chrome or Edge, press "Try the example", and if possible load a few real-format workbooks (made-up content) from your exports.
2. **No real-report check.** Column guessing, the 200-character rule for the same text under different MRNs, and modality inference were made on invented text. Real exports may need adjustment.
3. **Work is lost on reload.** This is intended (D6, nothing in browser storage). Saving and loading local session files is for a later phase.
4. **Date answers are kept per sheet column**, not by column name across files as in other TAL tools. If two files both have "Exam Date", ALA asks once for each when both are ambiguous. This is stricter, not looser.
5. **Undated reports are not counted as exams.** They stay in the timeline with the reason. Whether a reviewer can add a date later is for a later phase.
6. **Modality inference is cautious.** It labels only when exactly one of CTA, MRA or DSA is named. Reports naming two (for example a follow-up comparing CTA with a prior DSA) stay Unknown. This is deliberate, since a wrong modality would later lead to a wrong comparison.
7. **Imaging icon.** The new sidebar group uses TAL's default group icon, because adding a new icon would mean changing `app.js`. This is cosmetic.
8. **Procedures table (D5), pseudonymized exports (D8) and reviewer initials (D9)** are not part of Phase 1 and are not built yet.
9. **Large files.** ALA reads files with TAL's reader in the page. It was not tested on very large exports (for example 100,000+ reports). The patient list pages at 50, but building may be slow on big files.
10. **GitHub visibility.** Project notes say the repository is private, but a GitHub check in this session reported it as public. I did not change or push anything. Please check its visibility on GitHub before any future push, because the repo holds the app's source.

## 8. Not done (as instructed)

- No aneurysm reading, measurement extraction, aneurysm matching, growth, treatment or post-treatment classification.
- No commit, push, branch change, release, or update of the TAL page on claude.ai.
- `TAL-offline.html` not replaced.
