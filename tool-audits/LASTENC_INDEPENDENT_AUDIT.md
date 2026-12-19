# Last encounter finder (`lastenc`): independent audit

Date: Dec 19, 2026. Auditor did not write the code. Made-up data only. No code under `source/`, `TAL-offline.html` or `README.md` was changed; all work was done in a copy (`/tmp/audit-app`, copied from `source/app`, rebuilt with `python3 build.py`; the built `index.html` is byte-identical to `TAL-offline.html`, checked with `cmp`).

Probe scripts and their outputs are in `docs/lastenc/audit/`. To rerun them, copy the folder into a copy of `source/app` (as `source-copy/audit/`) and run `node audit/pN_*.js` (p3 needs `TZ=... FAKE=<ISO instant>`; p6 needs jsdom: `NODE_PATH=<jsdom folder> node audit/p6_page.js` after `python3 build.py`).

## Summary

The core logic is sound for the common case. Blank dates come out first. Year 9999 (in every style tried), future dates and unreadable dates are removed and listed. The latest remaining date per MRN is correct. Anchor mode (anchor day counts or not, earliest of several anchors, days to anchor) works. Counts add up: rows read = rows used + every removed reason, in every mix tried. Short dates are stored as text in .xlsx and YYYY-MM-DD columns become real Excel dates. "Today" from the computer clock is the local calendar day in every time zone tried. All author tests pass.

No high-severity finding: no wrong last-encounter date or wrong count on plausible, ordinary data. Five medium findings:
- LE-1: one MRN with about 150,000 or more rows crashes the run.
- LE-2: in a pipeline, the next tools pick the short-date column, which they cannot read.
- LE-3: the placeholder "0001-01-01" becomes a real 2001 encounter.
- LE-4: UTC "Z" and offset times are read as written, which can move the date by a day at midnight.
- LE-5: the Data page's "day first for every column" setting is ignored.

The rest are low.

## Findings

### LE-1 (medium): one MRN with very many rows crashes the run
- What happens: the latest date is found with `Math.max(...L)`. Spreading a very large array over-runs the JavaScript call stack. The run stops with "Maximum call stack size exceeded", and no result is produced for anyone.
- Reproduce: `audit/p4_large.js`. One MRN with 125,000 rows works. 150,000 and 200,000 rows give `RangeError: Maximum call stack size exceeded`. On the page (jsdom, `audit/p6_page.js` step 6), 160,000 rows for MRN "X" show that message as the run status. The exact limit depends on the browser.
- Expected: one row for the MRN, with its latest date.
- Plausible when: a placeholder MRN ("0", "UNKNOWN", a test patient) is repeated, or a wrong column is chosen as the MRN (for example a clinic code). The message gives the user no hint of the cause.
- File: `tools-a.js:522` (`const last = Math.max(...L)`).
- Fix: use a loop, or `L.reduce((a, b) => (b > a ? b : a))`. Better, keep a running maximum per MRN while reading the rows. `per` could store `{ last, n, days:Set }` instead of every day.

### LE-2 (medium): pipeline steps after this tool pick the short-date column, which they cannot read
- What happens: the output columns run `MRN`, `Last encounter (YYYYMMDD)`, `Last encounter (YYYY-MM-DD)`, and so on. Other tools guess date columns by name in column order, so they take the short-date column first. TAL's shared date reader (`RT.date`) reads 8-digit text as nothing, so those dates count as unreadable.
- Reproduce: `audit/p5_pipeline.js`. The pipeline is Last encounter finder → Sheet merger (Cohort + this output) → Time-to-event builder. Time-to-event chose "Last follow-up date" = `Last encounter (YYYYMMDD)`. Every patient got "no end date", with the note "Unreadable dates were treated as missing: 2 last follow-up date". The same happens with the YYYY-MM-DD column on or off. Other guesses on this output: `tvsplit.end` and `tte.last` both take `Last encounter (YYYYMMDD)`, and so does `dupes.last` (Last name).
- Expected: the design says the output feeds other TAL tools, and the README says the YYYY-MM-DD column is there "so other TAL tools can read the date". The ISO column should be the one chosen.
- Files: `tools-a.js:511` (column order); guesses at `tools-a.js:640` (`/^last|.../`) and `tools-a.js:317` (`/end|last|censor|exit/`).
- Fix: put `Last encounter (YYYY-MM-DD)` (and `Anchor date (YYYY-MM-DD)`) before the short-date columns. Or give the short column a name that does not start with "Last", such as "Short date of last encounter (YYYYMMDD)". With the ISO column turned off, add a run note that later steps cannot read YYYYMMDD.

### LE-3 (medium): the placeholder year 0001 becomes a real 2001 encounter; other placeholder dates are kept as real
- What happens: in `engine.js`, the two-digit-year rule (`y < 100` → add 2000 or 1900) also runs on four-digit years written with leading zeros. "0001-01-01" (the .NET/SQL minimum date) becomes 2001-01-01, which is kept as a real encounter. "0025-03-14" becomes 2025-03-14. Also, "1900-01-01" and "1899-12-30" (common SQL and Excel null placeholders) are kept as real encounters. "99999999" and "0000-00-00" are counted as unreadable, not as placeholders.
- Reproduce: `audit/p1_parse.js`.
  - `"0001-01-01"` → last=20010101.
  - `"0001-01-01 00:00:00"` → 20010101.
  - `"0025-03-14"` → 20250314.
  - `"1900-01-01"` → 19000101.
  - `"00010101"` (8-digit) → unreadable, which is inconsistent with the dashed form.
- Expected: "0001-01-01" is not read as 2001. A patient whose only dates are placeholders gets "no valid date".
- Effect: it only changes the result when the patient has no later real encounter, but then the patient gets a false 2001 last encounter.
- File: `engine.js:36` (`if (y < 100) y += y < 50 ? 2000 : 1900;` runs after the `^(\d{4})` match at `engine.js:27`). This is shared code, so any fix there touches every tool.
- Fix: in `engine.js`, apply the two-digit rule only when the year was written with 1–2 digits. In `lastenc`, treat years before 1900 (or a set list: 0001-01-01, 1900-01-01, 1899-12-30) as placeholders with their own reason, like year 9999. Ask the user whether 1900-01-01 should count as a placeholder.

### LE-4 (medium): UTC "Z" and offset times are read as written (UTC calendar day), not the local day
- What happens: the time and its offset are dropped and the date is taken as written. A timestamp in UTC can therefore land on the next day compared with when the visit happened locally. At the "today" boundary, a visit that already happened can be removed as a future encounter.
- Reproduce: `audit/p1_parse.js` and `audit/p3_today.js`.
  - `"2025-03-15T02:30:00Z"` (March 14, 9:30 PM in New York) → last=20250315.
  - With `TZ=America/New_York` and the clock at 2026-12-19 22:30 local: `"2026-12-20T03:00:00Z"` (22:00 local, half an hour ago) is removed as "After today (future encounter)". A plain `"2026-12-20 01:00"` is removed too, correctly.
- Expected: a stated offset is used, giving the local calendar day. At least, the user should be told offsets were dropped.
- Plausible when: FHIR or API exports, and some data warehouses, write UTC with "Z".
- Files: `engine.js:20-24` (the time is cut out and the offset text is left over and ignored); `tools-a.js` notes say only "times are dropped".
- Fix: when a value ends in `Z` or `±hh:mm`, convert it to the computer's local date (or to a time zone the user chooses), then take the calendar day. Count those rows and name them in a run note. If the user prefers "date as written", say so in the notes and the README.

### LE-5 (medium): the Data page's "Day/month/year for every column" setting is ignored
- What happens: the tool has its own "Dates like 03/04/2025" setting, defaulting to month first. It only uses the global setting when set to "Find it from the values". A user who set the Data page to "Day/month/year for every column" gets month-first reading in this tool without being told.
- Reproduce: `audit/p2_counts.js` part F. With `RT.dateOrder = 'dmy'` and the tool default, `03/04/2025` → 2025-03-04 (month first). With the tool set to "auto" → 2025-04-03.
- Expected: the Data page promises the order "for every column".
- Files: `tools-a.js:449` (def `'mdy'`); `orderOf` in `run`; `app.js:169` (Data page wording).
- Fix: default the tool setting to "Use the Data page setting", which falls back to month first when the Data page is on "work it out". Or, when the Data page is set to day first or month first, use that and say so in the notes. The user's design (he chooses month or day first) is kept either way.

### LE-6 (low): encounter-date guess can pick a text column ("Visit Type") over a real date column
- What happens: the second guess pattern `/visit|contact|appt|appointment|admi|seen|service/` is tried against columns in order, so "Visit Type" (text) wins over "Contact Date".
- Reproduce: `audit/p6_page.js` step 5. Columns `MRN, Visit Type, Contact Date` → Encounter date = "Visit Type". Running it would mark every row unreadable. This is visible to the user, but avoidable.
- File: `tools-a.js:447`.
- Fix: in that pattern, require a date word too (`/(visit|contact|appt|admi|seen|service).*(date|time|dt)|(date|time).*(visit|contact|...)/i`). Or, among matching columns, prefer one where `RT.isDateCol` is true.

### LE-7 (low): anchor-date guess can pick "Birth Date" or "Date of Death"
- Reproduce: `audit/p8_misc.js` part b.
  - Anchor table `MRN, Birth Date, Surgery Date` → anchor = "Birth Date".
  - `MRN, Date of Death, Stroke Date` → "Date of Death".
- File: `tools-a.js:454` (no `not:` on `adate`; the encounter date has `not: /birth|dob|death/`).
- Fix: add `not: /birth|dob|death/i` to `adate`.

### LE-8 (low): an anchor table can be chosen while "Last encounter" stays "On or before today"; the anchors are then ignored silently
- Reproduce: `audit/p8_misc.js` part d. An anchor table with MRN 1 → 2024-02-01, mode left at default: last = 20250601, with no anchor columns and no note. On the page (`p6_page.js` step 3), the anchor settings stay visible in "today" mode.
- File: `tools-a.js:451-456`; `run` reads `I.other` only in anchor mode.
- Fix: when an anchor table is chosen and the mode is "today", add a note ("The anchor table was not used; set Last encounter to …"). Or switch the mode to anchor when an anchor table is picked on the page.

### LE-9 (low): anchor dates after today (or placeholders like 12/31/2099) are used without a flag
- Reproduce: `audit/p8_misc.js` part e. Anchor 2027-06-01 → used, days to anchor 182. Anchor "12/31/2099" → used ("No encounter rows"). No summary line counts anchors after today.
- File: `tools-a.js:476-485` (only blank, unreadable and year 9999 anchors are set aside).
- Fix: count anchors after today in the Summary (for example "Anchor dates after today (used)") and in a note. Or ask the user whether to use them.

### LE-10 (low): some common export styles are unreadable
- Reproduce: `audit/p1_parse.js`. These are counted and listed as "Unreadable date", so nothing is silent:
  - `"20250314104200"`, `"202503141042"` (HL7/compact date-time)
  - `"Mar-14-2025"`, `"2025-Mar-14"`, `"14/Mar/2025"`
- Also inconsistent: the number `5000` reads as 1913-09-08 (Excel date) while the text `"5000"` is unreadable (text needs 20000–80000); the number `1001` reads as 1902-09-27.
- Files: `tools-a.js:430` (the compact pattern allows only 8 digits plus an optional time with a separator); `engine.js:27-32`.
- Fix: in `leParse`, accept `^\d{8}\d{4}(\d{2})?$` (YYYYMMDDHHMM[SS]) and the month-name orders `Mon-DD-YYYY`, `YYYY-Mon-DD`, `DD/Mon/YYYY`. Use the same number range for numbers and digit text.

### LE-11 (low): "Source row" is wrong when the sheet has title or blank rows
- What happens: `Source row = i + 2` assumes the header is on sheet row 1 and no rows were skipped. File loading finds the header row and drops blank rows.
- Reproduce: `audit/p8_misc.js` part a. A title row, a blank row, the header on row 3, and a blank row between the data rows. MRN 2 (sheet row 6) is listed as Source row 3; MRN 3 (row 7) as 4.
- File: `tools-a.js:489`. Other TAL tools use the same `i + 2` pattern.
- Fix: rename the column "Row in table (after the header)". Or keep the original sheet row number when the file is read (in `aoaToTable`) and show that.

### LE-12 (low): note wording for patients with no anchor
- Reproduce: `audit/p2_counts.js` part E. The note reads "No usable anchor date (2 patient has no anchor date (not counted))".
- File: `tools-a.js:515` (`reasonText` lowercases the reason labels) and `527-531`.
- Fix: use short count phrases per reason ("2 encounters not counted: no anchor date"), with plural forms and no nested parentheses.

### LE-13 (low): the same anchor date repeated counts as "several anchor dates"
- Reproduce: `audit/p8_misc.js` part c. MRN 1 with 2024-02-01 twice → "Patients with several anchor dates (earliest used)" = 1.
- File: `tools-a.js:483-485` (counts rows, not distinct days).
- Fix: count distinct anchor days per MRN.

### LE-14 (low): YYYYDDMM text read back in is misread when the day is 12 or less
- What happens: 8-digit input is always read as YYYYMMDD. This is documented in the README. But the tool writes YYYYDDMM itself, so a saved YYYYDDMM file loaded again, or the short column fed onward, gives the wrong date silently whenever the day is 12 or less (when the day is over 12 the value is unreadable).
- Reproduce: `audit/p9_ydm_reread.js`. The true date 2025-03-04 is written as `20250403`. Read back: 2025-04-03.
- File: `tools-a.js:422-432`.
- Fix: add an input choice "8-digit dates in the file are YYYYMMDD / YYYYDDMM". Or, when the output format is YYYYDDMM, add a note that this tool and other TAL tools read 8-digit dates as YYYYMMDD.

### LE-15 (low): in .xlsx, "Date as written" is not always as written
- What happens: the saver turns any `YYYY-MM-DD` or `YYYY-MM-DD hh:mm` text into an Excel date. In the "Removed rows" and "Cleaned encounters" sheets, a raw value like "2024-05-02 10:00" is saved as an Excel date-time. Other raw values stay text.
- Reproduce: `audit/p6_page.js` (saved file `audit/p6_saved.xlsx`) and `audit/p7_xlsx.out`. In the Removed rows sheet, row 21, column C (sample row with a blank MRN) is a number `45414.41666666667` with a date-time style.
- File: `core.js:174` (`isoCell`, applied to every cell).
- Fix: let a tool mark columns that must stay text (for example a `meta.textCols` list for "Date as written"). Or prefix that column's values so `isoCell` leaves them alone.

## Checked and found fine

- **Long date-times to short dates:**
  - AM/PM, 12:30 AM (→ 00:30), 12:30 PM, "11:59 p.m.", "1:05PM"
  - ISO with T, seconds, milliseconds, Z and offsets (date as written; see LE-4)
  - "14-Mar-2025", "14 March 2025", "March 14, 2025 10:42 AM", "Mar. 14, 2025"
  - weekday prefixes ("Friday, March 14, 2025", JS `Date.toString()` text, RFC 2822)
  - two-digit years (3/14/25 → 2025, 3/14/49 → 2049 removed as future, 3/14/50 → 1950)
  - dots and dashes; 2024-02-29 kept, 2025-02-29 / 02/30/2025 / 13/13/2025 / 00/10/2025 unreadable
- **Excel serials:** numbers and digit text, with fractions; 45730.9999999 stays on the 14th; numbers ≤ 1000 (the 1900 leap-year area) unreadable; 2958465 → 9999-12-31 (year 9999); 2958466 unreadable.
- **8-digit YYYYMMDD:** as number and as text, with or without a time ("20250314 1042", "20250314T104200").
- **YYYYDDMM output:** 2025-03-04 → 20250403; 2025-12-01 → 20250112; 2025-01-12 → 20251201.
- **Month/day order:** month first, day first and auto all correct. Auto finds day first from 25/03, and asks when every date could be either. On the page, the ask buttons appear and the saved answer reruns correctly (`p6_page.js` step 4). A day-first hint is shown when month first leaves dates like 14/03/2025 unreadable.
- **Year 9999** in every style tried ("12/31/9999", "9999-12-31 23:59:59", "31-Dec-9999", "Dec 31, 9999", 99991231, "99991231", "1/1/9999", serial 2958465) is counted as year 9999, not as future.
- **Today:**
  - Typed today ("2026-12-19", "12/19/2026", "20261219") works; "19/12/2026" and "yesterday" stop with a clear message.
  - An encounter later today ("2026-12-19 23:59") counts.
  - The computer-clock "today" is the local calendar day in New York at 22:30, Los Angeles at 23:00, Tokyo just after midnight, and UTC (`p3_today.out`).
- **Blank-first order and mixed problems:**
  - Blank MRN with blank date → blank date.
  - Blank MRN with a future, year 9999 or unreadable date → blank patient ID.
  - null cells → blank.
  - Rows read = sum of all reasons + rows used (`p2_counts.out` part A).
- **Anchor mode:**
  - The anchor day counts or does not; the earliest of several anchors is used (including a date-time anchor "03/01/2024 08:00").
  - Blank, unreadable and year 9999 anchors are set aside.
  - MRNs only in the anchor table → "No encounter rows"; MRNs only in the encounter table → "No usable anchor date".
  - Days to anchor = anchor minus last encounter (0 on the same day, positive before).
  - Summary arithmetic: patients = with a last encounter + no valid date + no anchor + no encounter rows.
- **MRN matching** follows the shared TAL rule: 123, "123", "123.0" match; "00123" stays separate; case is kept ("A9" ≠ "a9"); spaces are trimmed; 123.5 and 1e21 match their text forms.
- **Per-MRN counts:** "Encounters counted" counts the rows used; "Encounter days" counts distinct days; times are dropped.
- **Excel / CSV output:**
  - YYYYMMDD and YYYYDDMM are written as text (`inlineStr`); YYYY-MM-DD columns become real Excel dates (`p7_xlsx.out`).
  - Sheet names ≤ 31 characters ("Patients with no last encounter" is exactly 31).
  - Sheets over the Excel row limit are split by the writer.
  - CSV has a BOM and correct columns.
  - The sample `Encounters` table and `sample-encounters-MADE-UP.csv` match row for row (110 rows).
- **Pipeline:**
  - Runs as a step; `@prev`, `@step:` and `@extra:a:Cleaned encounters` inputs work. A second Last encounter finder step on the "Cleaned encounters" side table guesses "Date as written" and gives the same result.
  - Settings survive a JSON round trip. Params are guessed when the step is added (author UI test).
- **Page (jsdom):**
  - The "Today's date" control is a date input.
  - Anchor settings are hidden with no anchor table and shown when one is chosen.
  - The typed today is kept when the anchor table changes.
  - Anchor mode with no anchor table shows a clear message.
  - Save all as .xlsx and Save shown table as .csv work.
  - No page errors.
- **Large files (`p4_large.out`):**
  - 300k text rows: 0.8 s.
  - 1M Excel-serial rows: 1.9 s, about 100 MB heap.
  - 1M text date-time rows: 3.0 s, about 270 MB heap; "auto" order is no slower.
  - No O(n²) code found. The only scale problem is LE-1.

## Test results (in the audit copy)

- `t_lastenc.js`: 55 passed, 0 failed.
- `t_lastenc_ui.js` (jsdom): 19 passed, 0 failed, 0 page errors.
- `t_run.js`: every tool ran, fails 0.
- `t_ui.js` (jsdom): home tile clicks 30, wrong 0; errors 0; tool fails 0.
- Other Node suites, run for context (`audit/other_node_suites.out`): all suites that ran passed. Several older suites (`t_harm.js`, `t_harm2`–`7`, `t_lab.js`) stopped without `NODE_PATH` because they need jsdom; they were not rerun, since they don't cover this tool.
