# Last encounter finder (`lastenc`): audit of the fixes for LE-1 to LE-15

Date: Dec 19, 2026. Independent auditor; did not write the tool or the fixes. Made-up data only. Nothing under `source/`, `TAL-offline.html` or `README.md` was changed. Work was done in copies:
- `/tmp/audit2-app`: copy of `source/app`, rebuilt with `python3 build.py`. The built `index.html` is byte-identical to `TAL-offline.html` (`cmp`).
- `/tmp/audit2-pre`: the same copy with the six pre-fix files from `work-lastenc/source-app-backup-before-audit-fixes/` put back, rebuilt, used for before/after comparisons.

Probes and outputs are in `docs/lastenc/fixes-audit/` (`f1`–`f10`, plus `rerun-original-probes/` with the first audit's probes run on the fixed code). To rerun: copy the folder into a built copy of `source/app` as `fixes-audit/` (the first audit's probes go in `audit/`) and run `node fixes-audit/fN_*.js`. `f2`, `f3` and `f4` take two folders (pre-fix and post-fix copies). `f7` needs `NODE_PATH=/tmp/jsdeps/node_modules`. `f1 tz` and `f9` were run under several `TZ=` values.

## Summary

All 15 findings are fixed. Every original probe was rerun, and each gives the expected result now. Every test suite gives the same result as before the fixes: all pass except `t_harm.js`, which fails exactly as it did before (`TypeError ... reading 'table'`). `t_lastenc.js` now has 88 checks (was 55).

The shared `engine.js` change works as intended. Only years written with three or four digits from 0000 to 0099 (and three-digit years) now read differently in other tools, for example "0001-01-01" is year 1, not 2001. Two-digit years, Excel numbers and ordinary dates read the same as before in every tool. No ALA or Labs test changed.

The fixes introduced or exposed 9 new findings. None is high; 5 are medium:
- **LF-1:** the short-date column was renamed to "Short date of last encounter (…)". The ISO column has no "date" in its name, so tools that look for "date" now pick the short column, which they cannot read.
- **LF-2:** time-zone conversion runs before the placeholder check, so placeholder dates written with "Z" depend on the computer's time zone. "9999-12-31T23:59:59Z" becomes a future year-10000 date east of UTC. "1900-01-01T00:00:00Z" is removed as before 1900 west of UTC.
- **LF-3:** 6- and 7-digit digit text is read as Excel day numbers. Some values ("123124", "202503") are newly labelled future encounters instead of unreadable. Others ("031425") were already kept as false 1958–2009 encounters before the fixes.
- **LF-4:** "Use the Data page setting" ignores the per-column day/month answers saved on the Data page, which every other tool uses.
- **LF-5:** other tools now show "0001-01-01" on screen, but the .xlsx writer saves that text as 1901-01-01 (and "0025-03-14" as 1925-03-14).

## LE-1 to LE-15

| ID | Status | Evidence |
|---|---|---|
| LE-1 one MRN with ≥150k rows crashed | Fixed | `rerun-original-probes/p4_large.out`: 150k and 200k rows for one MRN now run (0.14 s, 0.20 s). `f8_large.out`: 300k serial rows for one MRN 0.18 s; 1M text rows for one MRN 1.6 s, 185 MB. Page: 160k rows for one MRN run "Done in 119 ms" (`p6_page.out` step 6). Running maximum per MRN, `tools-a.js:543-544`. |
| LE-2 pipeline picked the short-date column | Fixed for the cases reported (see LF-1) | `p5_pipeline.out`: Time-to-event builder now chooses "Last encounter (YYYY-MM-DD)" and gets times 438 and 517 days; tvsplit.end also picks it. With the ISO column off, a note says later steps cannot read YYYYMMDD. In the saved pipeline workbook, step 3 has real end dates (`f6_xlsx.out`). New problem with other tools' guesses: LF-1. |
| LE-3 "0001-01-01" became 2001 | Fixed | `f1_parse.out`: "0001-01-01", "0001-01-01 00:00:00", "1/1/0001", "01-Jan-0001", "Jan 1, 0001", "00010101", "0025-03-14", "1899-12-30" and "12/31/1899" are all "Year before 1900 (placeholder date)". "1900-01-01", "1/1/1900" and "19000101" are kept as real dates (his decision). Two-digit years are unchanged: 3/14/25 → 2025, 3/14/49 → 2049 (future), 3/14/50 → 1950. Year 9999 is unchanged. Summary and tiles count the new reason. Other tools: `f3_engine.out` (see LF-5). |
| LE-4 Z and offsets read as written | Fixed for ISO date-times (see LF-2, LF-6, LF-7, LF-8) | `f1_tz.out` under UTC, America/New_York, Asia/Kolkata, Pacific/Honolulu and Asia/Tokyo: Z, z, UTC, GMT, +00:00, fractional seconds (.123, .123456), -04:00, -0400, +05:30, +0530, +09:00 and a space before the offset all give the correct local day. DST days in New York (Mar 9 and Nov 2, 2025: 06:30Z and 07:30Z, 05:30Z and 06:30Z) and the leap day (2024-02-29T23:30Z → Mar 1 in Kolkata/Tokyo) are correct. Invalid ones (25:30, Feb 29 2025) stay unreadable. "Today" boundary (`rerun-original-probes/p3_today.out`): at 22:30 New York, "2026-12-20T03:00:00Z" (22:00 local) is kept; at 00:15 Kolkata the same value is correctly a future date. Anchors with offsets are converted the same way and counted (`f9_misc.out` a). Count is in the Summary and a note. |
| LE-5 Data page order ignored | Fixed (see LF-4) | `f7_page.out` step 2: Data page "Day/month/year" → 03/04/2025 read as 2025-04-03; "Month/day/year" → 2025-03-04; "Work it out" → month first, as the option text says. Tool default is "Use the Data page setting" (`f7_page.out` step 1). Choosing "auto" still asks, and the answer reruns correctly (step 3). |
| LE-6 "Visit Type" guessed as the date | Fixed | `p6_page.out` step 5: "Contact Date". `f7_page.out` step 6: Service Line/Service Date → Service Date; Appointment Status/Appt Time → Appt Time; Seen By/Date Seen → Date Seen; Date of Birth/Encounter Type/Contact DT → Contact DT. |
| LE-7 anchor guess took Birth/Death date | Fixed | `p8_misc.out` b: "Surgery Date", "MRI Date", "Stroke Date". |
| LE-8 unused anchor table, no word | Fixed (note) | `p8_misc.out` d: a note names the unused anchor table. On the page the anchor settings stay visible in "today" mode, which the note now explains. |
| LE-9 future anchors not flagged | Fixed | `p8_misc.out` e and `p2_counts.out` B: "Anchor dates after today (used)" in the Summary, plus a note. See LF-9 for the note's wording. |
| LE-10 unreadable export styles | Fixed (see LF-3) | `f1_parse.out`: Mar-14-2025, 2025-Mar-14, 14/Mar/2025, March-14-2025, 2025-March-14, Sept-14-2025, 14/Mar/25, 14.Mar.2025, 2025 Mar 14, Mar/14/2025 (with or without a time), 202503141042, 20250314104200 (text and number) are read. Invalid ones stay unreadable: 2025-Feb-30, Feb-30-2025, 30/Feb/2025, 202513141042, 20250314246000, 20250314106100, 2025031410, Foo-14-2025, Mar-32-2025. Numbers and digit text now share one range: 5000 and "5000" are both unreadable; 20000 → 1954-10-03; 2958465 → year 9999. All the styles that were correct before are still correct. |
| LE-11 "Source row" wrong with title rows | Fixed (renamed + note) | `p8_misc.out` a: the column is now "Row in table", and a note says it counts the header as row 1 and skips blank rows. The number is still not the Excel row; this was the first of the two fixes offered. |
| LE-12 note wording | Fixed | `p2_counts.out` E: "No usable anchor date: 2 encounters not counted". Other notes: "No valid encounter date: 1 future date, 1 year 9999 date"; "2 dates before 1900" uses plurals correctly. |
| LE-13 same anchor twice counted as several | Fixed | `p8_misc.out` c: 0. |
| LE-14 YYYYDDMM read back wrong | Fixed (choice + note) | `f1_parse.out`: with "8-digit dates in the file" = YYYYDDMM, 20250403 → 2025-03-04, 20251201 → 2025-01-12, 20251403 → 2025-03-14 (also 12-digit and number forms). Write-then-read round trips are exact. With YYYYDDMM output, a note says to set the input choice when loading the file again. Page select present (`f7_page.out` step 4). The default still reads YYYYMMDD (`p9_ydm_reread.out`), as designed. See LF-8b. |
| LE-15 "Date as written" became an Excel date | Fixed | `f7_saved_xlsx.out` (page Save all): in Removed rows, row 21 column C is now text "2024-05-02 10:00" (was the number 45414.4166). All 16 Removed-rows and 106 Cleaned-encounters "Date as written" cells are text. The YYYY-MM-DD result column is a real date (style 2), and the short date is text. The pipeline workbook keeps this (`f6_pipeline_xlsx.out`). `textCols` survives JSON copying, row-limit sheet splitting (`xlsxw.js:124` spreads the sheet with `conv`) and both save paths (`saveOut` at `app.js:982`, `saveAllPipe` at `app.js:988`). |

## New findings

| ID | Sev. | One line | Fix |
|---|---|---|---|
| LF-1 | medium | Five tools' date guesses now pick the unreadable "Short date of last encounter (YYYYMMDD)" | Put "date" in the ISO column name and take it out of the short column name |
| LF-2 | medium | Time-zone shift happens before the placeholder check; Z placeholders change class by computer zone | Decide year 9999 / before 1900 on the date as written; don't shift those |
| LF-3 | medium | 6–7 digit text read as Excel day numbers: wrong reason, and MMDDYY with 02–04 kept as false real dates | Read digit text as an Excel date only with 5 digits (or exactly 2958465) |
| LF-4 | medium | "Use the Data page setting" ignores per-column answers saved on the Data page | Use `RT.dateAnswers[column]` in that mode, and name it in the note |
| LF-5 | medium | Shared change: other tools now show 0001-01-01, but .xlsx saves it as 1901-01-01 | `isoCell`: leave years before 1900 as text |
| LF-6 | low | Zones in non-ISO forms (RFC 2822 "GMT", "03/15/2025 02:30 UTC", "+05") are read as written and not counted | Convert them too, or say "ISO date-times only" in the note and README |
| LF-7 | low | Offsets beyond ±14:00 are accepted ("+25:00") | Treat them as unreadable |
| LF-8 | low | (a) Results depend on the computer's time zone, which is not recorded. (b) The YYYYDDMM input choice stays set when the table changes, with no warning | (a) Name the zone in the Summary. (b) Add a hint note when 8-digit values only fit YYYYMMDD |
| LF-9 | low | Wording: "1 patient … Check them"; YYYYDDMM note's example 20250314 is not a valid YYYYDDMM | Singular form; example from the chosen order |

### LF-1 (medium): the renamed short-date column is now picked by tools that look for "date"
- **What happens:**
  - The fix moved the ISO column first and renamed the short column "Short date of last encounter (YYYYMMDD)".
  - The ISO column, "Last encounter (YYYY-MM-DD)", has no word "date" in it.
  - Tools whose date guess is `/date|time/` (or similar) now pick the short column. `RT.date("20250314")` reads it as nothing.
  - Before the fixes, those tools guessed nothing on this output (`f5_guess.out`, first lines, pre-fix run). The user then had to choose a column.
- **Reproduce:** `node fixes-audit/f5_guess.js`. In "on or before today" mode, these all take the short-date column, whose value is unreadable:
  - Index event finder `index.date`
  - Exposure windows `exposure.anchor`
  - PDC `pdc.date`
  - Comorbidity `comorb.date`
  - A second Last encounter finder `lastenc.edate`

  In anchor mode, `lastenc.edate` and `comorb.date` still take the short column. Time-to-event and tvsplit pick the ISO column correctly.
- **Expected:** the README says the YYYY-MM-DD column comes first "so other TAL tools and later pipeline steps pick a date they can read".
- **File:** `tools-a.js:549-552` (column names).
- **Fix:** name the ISO columns "Last encounter date (YYYY-MM-DD)" and "Anchor date (YYYY-MM-DD)", and keep "date" out of the short names, for example "Last encounter, short (YYYYMMDD)" and "Anchor, short (YYYYMMDD)". Then rerun the f5 check.

### LF-2 (medium): placeholder dates written with a time zone change class with the computer's time zone
- **What happens:** the zone conversion (`tools-a.js:447-452`) runs inside `leParse`, before the year-9999 and before-1900 checks (`tools-a.js:533-534`).
- **Reproduce:** `TZ=... node fixes-audit/f1_parse.js tz` (`f1_tz.out`), and `f9_misc.out` part d.
  - `"9999-12-31T23:59:59Z"` in Asia/Kolkata or Asia/Tokyo becomes 10000-01-01. It is removed as "After today (future encounter)" with the 9-digit short date `100000101`, not as year 9999. The same happens with `"9999-12-31T23:59:59-10:00"` everywhere east of UTC-10.
  - `"1900-01-01T00:00:00Z"` in New York or Honolulu becomes 1899-12-31. It is removed as "Year before 1900", although his decision was that 1900-01-01 stays a real date. In UTC, Kolkata and Tokyo it is kept.
  - `"0001-01-01T00:00:00Z"` in New York or Honolulu becomes year 0. It is counted as "Unreadable date", not as a placeholder.
- **Effect:**
  - The reason counts differ by computer.
  - A 1900-01-01 midnight-UTC row is dropped on US computers and kept elsewhere. That changes a patient's last date only if it is the patient's only date.
- **Fix:** in `leParse`, return the date as written (no shift) when its written year is 9999 or below 1900, or when it is 1900-01-01. Or decide placeholders from the written year before converting. Keep `leShort` to 4-digit years.

### LF-3 (medium): 6- and 7-digit text is read as an Excel day number
- **What happens:** digit-only text is read as an Excel date when it is from 20000 to 2958465 (`tools-a.js:444-445`). Before the fixes the text range was 20000–80000.
- **Reproduce:** `f1_parse.out` and `f2_compare_pre.out` (pre-fix vs post-fix):
  - **New with the fix:**
    - `"123124"` (MMDDYY for 2024-12-31) is now "After today (future encounter)" with short date `22370205`. Before, it was "Unreadable date".
    - `"250314"` (YYMMDD), `"202503"` (YYYYMM), `"99999"` and `"1234567"` are also future dates in the 22nd–53rd century.
  - **Already so before the fixes (not new, but in the same rule):**
    - `"021524"` is kept as a real encounter on 1958-12-05.
    - `"031425"` → 1986-01-13.
    - `"040124"` → 2009-11-07.
- **Effect:**
  - The new part only mislabels removed rows. A file written as MMDDYY or YYMMDD would show "future encounters" instead of "unreadable".
  - The old part gives a false last encounter, on less common data.
- **Fix:** read digit text as an Excel date only when it has exactly 5 digits with no leading zero (optionally with a decimal part), or is exactly "2958465". Count 6-digit text as unreadable, perhaps with a hint ("looks like MMDDYY"). Keep the 20000–2958465 range for number cells.

### LF-4 (medium): "Use the Data page setting" ignores per-column answers saved on the Data page
- **What happens:**
  - With the Data page on "Work it out per column; ask when unclear", other tools use the per-column answers in `RT.dateAnswers`. The Data page lists these answers.
  - In this tool's default mode, `orderOf` uses only the global setting and falls back to month first (`tools-a.js:494-495`).
- **Reproduce:**
  - `f9_misc.out` b: with `RT.dateAnswers = {"Visit Date":"dmy"}` and the Data page on auto, the tool default reads 03/04/2025 as 2025-03-04. Index event finder on the same column reads it as 2025-04-03.
  - On the page (`f7_page.out` step 3): answer "Day first" in auto mode, then set the tool back to the default. The same table is read month first again.
- **Effect:** after answering "day first" for a column in any tool, this tool's default silently reads that column month first. The note does say "month first (the default …)".
- **Fix:** in "data" mode with the Data page on auto, use `RT.dateAnswers[column name]` when set, and say "your saved answer for this column" in the Summary. Otherwise use month first.

### LF-5 (medium): shared change: other tools show "0001-01-01", but the .xlsx saves 1901-01-01
- **What happens:**
  - After the `engine.js` change, other tools read "0001-01-01" as year 1 and show `RT.iso` text "0001-01-01". The padding comes from the new `fmtDate`.
  - The .xlsx writer's `isoCell` (`core.js:173-174`) turns any `YYYY-MM-DD` text into an Excel date with `Date.UTC(+y, …)`. `Date.UTC` reads years 0–99 as 1900–1999.
  - Before the fixes, the screen and the file both said 2001-01-01: wrong, but they agreed.
- **Reproduce:** `node f4_othertool.js <pre> <post>` (`f4_othertool.out`). Index event finder with Dx dates "0001-01-01" and "0025-03-14":
  - Post-fix screen: "0001-01-01" and "0025-03-14".
  - Saved .xlsx cells: 1901-01-01 and 1925-03-14.
  - Pre-fix: 2001-01-01 and 2025-03-14 in both places.

  `f3_engine.out` lists every input whose reading changed. Only years 0000–0099 written with four digits, and three-digit years, changed.
- **Scope:** placeholder-year rows in tools other than this one. The Last encounter finder never writes a pre-1900 date in an ISO column; those rows are removed and their short date is text.
- **Fix:** in `isoCell`, leave text alone when the year is below 1900 (Excel cannot show those dates anyway). Or build the date with `setUTCFullYear`.

### LF-6 (low): time zones outside the ISO pattern are read as written and not counted
- **Reproduce:** `f1_tz.out`, in New York:
  - `"03/15/2025 02:30 UTC"` → 2025-03-15.
  - `"Sat, 15 Mar 2025 02:30:00 GMT"` → 2025-03-15.
  - `"2025-03-15T02:30:00+05"` (hour-only offset) → 2025-03-15.
  - None are counted. The ISO form `"2025-03-15 02:30 GMT"` gives 2025-03-14.
- **Note:** the README says "Times with a stated time zone (Z, +05:00, -0400) are changed…".
- **File:** `tools-a.js:447`.
- **Fix:** also accept `±hh` offsets and the US/RFC 2822 forms. Or say in the note and the README that only ISO date-times (2025-03-15T02:30:00Z, +05:00, -0400) are converted.

### LF-7 (low): offsets beyond ±14:00 are accepted
- **Reproduce:** `f1_tz.out`. `"2025-03-15T02:30:00+25:00"` → 2025-03-14 in UTC and 2025-03-13 in New York. It should be "Unreadable date".
- **File:** `tools-a.js:449`.
- **Fix:** reject offsets above 14:00 (or minutes above 59).

### LF-8 (low): two settings that change results without a trace
- **(a) The computer's time zone is not recorded.** The same file gives different last dates on computers in different zones (`f1_tz.out`: "2025-03-15T02:30:00Z" → Mar 15 in UTC, Kolkata and Tokyo, but Mar 14 in New York and Honolulu). The Summary says "changed to this computer's local day" but not which zone. Fix: add the zone name (`Intl.DateTimeFormat().resolvedOptions().timeZone`) to the Summary and the note. Optionally offer a zone choice.
- **(b) The "8-digit dates" choice stays at YYYYDDMM when the input table changes.**
  - `f7_page.out` step 5: after the YYYYDDMM table, the select still reads `ydm` on the sample Encounters table.
  - `f10_in8.out`: the sample's ordinary YYYYMMDD dates are then silently misread when the day is 12 or less (20230106 → 2023-06-01, 20230403 → 2023-03-04), and the rest are unreadable. The Summary does say "read as YYYYDDMM".
  - Fix: when the choice is YYYYDDMM and some 8-digit values fit only YYYYMMDD, add a hint note, like the existing day-first hint.

### LF-9 (low): wording
- `tools-a.js:593`, with one future anchor: "1 patient has an anchor date after today; it was used as written. **Check them** if …" (`rerun-original-probes/p2_counts.out` B). It should say "Check it".
- `tools-a.js:585`, with the input set to YYYYDDMM: "8-digit dates like 20250314 are read as YYYYDDMM". 20250314 is not a valid YYYYDDMM (month 14); use 20251403 as the example in that case.

## Test results (copy `/tmp/audit2-app`, NODE_PATH with jsdom 31.3.0; pre-fix copy run the same way)

Full per-suite lines: `fixes-audit/suites_post.out` and `suites_pre.out`. Results are identical before and after the fixes, except `t_lastenc.js`, which has 33 more checks.

| Suite | Result after fixes | Change |
|---|---|---|
| t_comorb | 35 passed, 0 failed | same |
| t_dates | 29 passed, 0 failed | same |
| t_dates_ui | 14 passed, 0 failed, 0 errors | same |
| t_deid | 51 passed, 0 failed | same |
| t_diff | 44 passed, 0 failed | same |
| t_diffui | 5 passed, 0 failed | same |
| t_dnd | ran, errors 0 | same |
| t_harm | **fails** (TypeError: Cannot read properties of undefined (reading 'table')) | same as before (known) |
| t_harm2–t_harm7 | fails 0, errors 0 | same |
| t_harm8 | 28 of 28 | same |
| t_harm9 | 58 of 58 | same |
| t_harm10 | 34 of 34 | same |
| t_harm10ui | 21 of 21 | same |
| t_lab | ran, errors 0 | same |
| t_labfix | all passed | same |
| t_labsafe | all ok | same |
| t_labsafe_ui | 21 passed, 0 failed | same |
| t_labunits | 81/81 | same |
| t_labunits_step2 | 24/24 | same |
| t_labunits_ui | 20 passed, 0 failed | same |
| t_lastenc | 88 passed, 0 failed | was 55 |
| t_lastenc_ui | 19 passed, 0 failed, 0 errors | same |
| t_list | ran | same |
| t_merge | 63 passed, 0 failed | same |
| t_mergeui | 5 passed, 0 failed | same |
| t_nav | ran | same |
| t_perf | ok=true at 10k/100k/500k | same |
| t_quant | 25 of 25 | same |
| t_risk | 26 passed, 0 failed | same |
| t_run | fails 0 | same |
| t_shared | 73 passed, 0 failed | same |
| t_tools | 257 passed, 0 failed | same |
| t_ui | home tile clicks 30, wrong 0, errors 0, tool fails 0 | same |
| ala/t_ala_audit2 | 175 / 0 | same |
| ala/t_ala_audit3 | 94 / 0 | same |
| ala/t_ala_export | 147 / 0 | same |
| ala/t_ala_extract | all OK | same |
| ala/t_ala_ingest | 126 / 0 | same |
| ala/t_ala_longit | 76 / 0 | same |
| ala/t_ala_p5fix | 80 / 0 | same |
| ala/t_ala_p7f2 | all OK | same |
| ala/t_ala_p7f2_page | 14 / 0 | same |
| ala/t_ala_p7fa | 72 / 0 | same |
| ala/t_ala_p7fa_page | 19 / 0 | same |
| ala/t_ala_p7fix | 47 / 0 | same |
| ala/t_ala_p7med | 78 / 0 | same |
| ala/t_ala_posttx | 128 / 0 | same |
| ala/t_ala_review | 79 / 0 | same |
| ala/t_ala_ui | 80 / 0 | same |
| ala/t_ala_ui5 | 52 / 0 | same |
| ala/t_ala_ui5fix | 32 / 0 | same |
| ala/t_ala_ui6 | 52 / 0 | same |
| ala/t_ala_ui6fix | 22 / 0 | same |
| ala/t_ala_ui6fix2 | 22 / 0 | same |
| ala/t_ala_valid | 85 / 0 | same |

## Checked and found fine

- **Shared engine change** (`f3_engine.out`, all suites):
  - These read the same as before in `RT.date` / `E.parseDate`: two-digit years (3/14/25, 3/14/99, 3/14/00, 14-Mar-25), Excel numbers from 1000 up, ordinary ISO and US dates, 1899-12-31, 1900-01-01, year 9999.
  - Only four-digit years 0000–0099 and three-digit years changed (now read literally).
  - `fmtDate` padding only affects years below 1000.
  - `xlsxw.js` passes the column index as a second argument to `conv`. The only `conv` functions are `isoCell` (one argument) and the new `textCols` wrapper, so nothing else gets an unexpected argument.
- **Previously correct date styles** are unchanged (`f1_parse.out`): AM/PM, 12:30 AM/PM, "p.m.", ISO with T, month-name forms, weekday prefixes, two-digit years, dots and slashes, Feb 29 checks, Excel numbers with fractions, 8-digit YYYYMMDD with times, every year-9999 style.
- **Excel dates from files:** real Excel date cells reach tools as "YYYY-MM-DD" text (`core.js:163`, reader `mode: 'iso'`). The narrower number range (1001–19999 no longer read as 1902–1954) only affects number cells that are not formatted as dates. The note states the range.
- **Counts:** rows read = rows used + every reason, in every run checked: `p2_counts.out` A and B, sample 110 = 5+1+2+7+0+5+90 (`f7_saved_xlsx.out` Summary), and the `f6` table. Patients = with a last encounter + no valid date + no anchor + no encounter rows.
- **"Today":** the computer-clock day is correct in five zones. A typed today in several forms works. A future encounter is removed after conversion to the local day (`p3_today.out`).
- **Large files** (`f8_large.out`):
  - 1M rows with Z times: 2.4 s, 321 MB.
  - 1M month-name rows: 2.2 s.
  - 1M 14-digit rows: 1.7 s.
  - 1M text rows for one MRN: 1.6 s.
  - No stack or time problem.
- **Page** (jsdom, `f7_page.out`, `p6_page.out`):
  - The new "8-digit dates in the file" select is present (default YYYYMMDD) and works.
  - The order select defaults to "Use the Data page setting".
  - The ask path in "auto" works.
  - Anchor-mode errors are clear.
  - Save all as .xlsx and the CSV work.
  - 0 page errors.
- **Pipeline:** Last encounter finder → Sheet merger → Time-to-event builder gives correct times. `@extra:…:Cleaned encounters` works. Settings survive JSON round trip.
- **README section** matches the behaviour, except the "Z, +05:00, -0400" sentence (LF-6) and the "pick a date they can read" sentence (LF-1).
