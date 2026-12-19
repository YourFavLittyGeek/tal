# Last encounter finder (`lastenc`): audit of the fixes for LF-1 to LF-9

Date: Dec 19, 2026. Independent auditor; did not write the tool or the fixes. Made-up data only. Nothing under `source/`, `TAL-offline.html` or `README.md` was changed. Work was done in copies:
- `/tmp/audit3-app`: copy of `source/app`, rebuilt with `python3 build.py`. The built `index.html` is byte-identical to `TAL-offline.html` (`cmp`).
- `/tmp/audit3-pre`: the same copy with the four pre-round files from `work-lastenc/source-app-backup-before-fixes2/` put back (core.js, tools-a.js, t_lastenc.js, t_lastenc_ui.js), rebuilt. Used for before/after comparisons ("pre-round" below).
- `/tmp/audit3-suites`: a fresh copy for the full test run.

Probes and outputs are in `docs/lastenc/fixes2-audit/`:
- New probes `g1`–`g8` (`.js` + `.out`).
- `rerun-fixes-audit/`: the second audit's probes `f1`–`f10` rerun on the new code. `f1_parse_newcolnames.js` is `f1_parse.js` with the two new column names; the other probes ran unchanged.
- `rerun-first-audit/`: the first audit's probes `p1`–`p9` rerun.
- `suites.out` (every suite), `t_lastenc_tz.out` (t_lastenc in five time zones), `runall.sh` (the suite runner).

To rerun: copy the folder into a built copy of `source/app` as `fixes2-audit/` and run `node fixes2-audit/gN_*.js`. `g1` takes two folders (pre-round and current) and was run under `TZ=UTC`, `America/New_York` and `Asia/Tokyo`. Page probes need `NODE_PATH=/tmp/jsdeps/node_modules` (jsdom 31.3.0).

## Summary

All nine LF findings are fixed. Every earlier probe gives the expected result now. Every test suite gives the same result as before this round: all pass except `t_harm.js`, which fails exactly as before (`TypeError: Cannot read properties of undefined (reading 'table')`). `t_lastenc.js` passes 117 of 117 under UTC, New York, Kolkata, Honolulu and Tokyo. LE-1 to LE-15 still hold.

The round introduced or exposed 6 new findings. None is high. Two are medium:
- **LG-1:** a time range such as "2025-03-14 14:00-15:00" or "03/14/2025 9:00-10:00" is read as a time plus a UTC offset. Since this round it applies to every date style, and a range whose end is after 14:00 makes the row unreadable. Before, it moved the date by a day. Other TAL tools read these as 2025-03-14.
- **LG-2:** the .xlsx writer saves 1900-01-01 to 1900-02-28 one Excel day too late. A kept 1900-01-01 last encounter (his decision: a real date) shows as 1900-01-02 in Excel, while the short column says 19000101. LF-5 kept the cut-off at 1900, so this is still open for every tool.

The other four are low: anchor-column order not named (LG-3), note wording (LG-4), README "any date style" claim (LG-5), and column guesses with the YYYY-MM-DD column off (LG-6, unchanged, already noted in the output).

## LF-1 to LF-9

| ID | Status | Evidence |
|---|---|---|
| LF-1 short-date column picked by other tools | **Fixed** | `rerun-fixes-audit/f5_guess.out` and `g2_guess.out` (ISO column on). Every date guess now takes a readable YYYY-MM-DD column. "On or before today" mode: Index event finder, Exposure windows, PDC, Comorbidity, Time-to-event (`tte.last`), tvsplit.end, a second Last encounter finder and the Labs anchor date all take "Last encounter date (YYYY-MM-DD)". Anchor mode: these take "Anchor date (YYYY-MM-DD)" or "Last encounter date (YYYY-MM-DD)". `RT.date` reads every one. Pipeline (`rerun-first-audit/p5_pipeline.out`): Time-to-event picks "Last encounter date (YYYY-MM-DD)". The CSV header quotes "Last encounter, short (YYYYDDMM)" correctly (`p6_page.out` step 7). Stats-ready export names the column `last_encounter_short_yyyymmdd` (`g6_statsexport.out`). |
| LF-2 zone shift before the placeholder check | **Fixed** | `rerun-fixes-audit/f1_tz.out`, five zones. "9999-12-31T23:59:59Z" and "9999-12-31T23:59:59-10:00" are "Year 9999 (placeholder date)" (short date 99991231) in every zone. "0001-01-01T00:00:00Z" is "Year before 1900" everywhere. "1900-01-01T00:00:00Z" and "1900-01-01T02:00:00+05:00" are kept as 1900-01-01 everywhere. `f9_misc.out` d gives the same in UTC, New York and Tokyo. Edges in `g1_zone.out`: see "Checked and fine". |
| LF-3 6–7 digit text read as Excel days | **Fixed** | `rerun-fixes-audit/f2_compare_pre.out` (pre-round vs now). "123124", "250314", "202503", "1234567", "021524", "031425" and "040124" are now all "Unreadable date". Before, they were future dates or false 1958–2009 encounters. "45730", "45730.5" and "20000" are still read. "19999" and "5000" are unreadable. "2958465" (text and number) and 2958465.5 are year 9999. "99999" is a future 2173 date, as the LF-3 fix specified. Number cells keep the 20000–2958465 range (250314 → future, by design). The 6-digit note shows with correct plurals (`g3_misc.out` b; wording: LG-4). |
| LF-4 per-column Data page answers ignored | **Fixed** | `g3_misc.out` a and `f9_misc.out` b. Data page on auto with saved answer {"Visit Date":"dmy"}: tool default reads 03/04/2025 as 2025-04-03, and the Summary says "day first (your saved answer for this column)". Index event finder gives the same date. An answer saved for another column is ignored. An explicit Data page setting still wins over a saved answer, as in `RT.planDates`. The tool's own mdy/dmy choice still wins. On the page (`rerun-fixes-audit/f7_page.out` step 3): after answering "Day first" in auto mode, setting the tool back to "Use the Data page setting" keeps 2025-04-03 (was 2025-03-04). The ask path in auto mode still works (`p6_page.out` step 4). The anchor column also gets its own saved answer, but the output does not name it (LG-3). |
| LF-5 .xlsx saved 0001-01-01 as 1901-01-01 | **Fixed** (for years before 1900; see LG-2) | `rerun-fixes-audit/f4_othertool.out`: Index event finder with "0001-01-01" and "0025-03-14". Pre-round, the saved cells were Excel dates 1901-01-01 and 1925-03-14. Now they are the text "0001-01-01" and "0025-03-14", which matches the screen. `g4_xlsx.out` (openpyxl): 1899-12-31 is saved as text. 1900-03-01 and later dates are real Excel dates with the right day. `core.js:174`. No suite changed. |
| LF-6 zones outside ISO not converted | **Fixed** (with gaps, see LG-5) | `f1_tz.out`, New York: "03/15/2025 02:30 UTC" and "Sat, 15 Mar 2025 02:30:00 GMT" → 2025-03-14. "2025-03-15T02:30:00+05" → 2025-03-14. "Fri Mar 14 2025 22:30:00 GMT-0400 (Eastern Daylight Time)" → 2025-03-15 in UTC, Kolkata and Tokyo, and 2025-03-14 in New York and Honolulu, all correct. `g1_zone.out` adds: "03/14/2025 12:00 AM Z", "03/14/2025 11:30 PM -05:00", "March 14, 2025 11:30 PM UTC", "14/Mar/2025 23:30Z", "Mar-14-2025 23:30 Z", "2025-Mar-14 23:30Z", "20250314 23:30Z", "3/14/25 23:30 Z", "GMT+5", "GMT +5", "UTC-3", "GMT+05:30". All are converted correctly and counted. |
| LF-7 offsets beyond ±14:00 | **Fixed** | `f1_tz.out`: "2025-03-15T02:30:00+25:00" is "Unreadable date" in all five zones. `g1_zone.out`: "+14:00" and "GMT+14" are accepted; "GMT+14:01" is unreadable; "-12:00" is accepted. `tools-a.js:457`. Side effect: LG-1. |
| LF-8 (a) zone not recorded, (b) YYYYDDMM choice sticky | **Fixed** | (a) The Summary has "This computer's time zone" (`America/New_York`, `Asia/Tokyo`, `UTC`), and the time-zone note names it and warns that another zone can give another day (`f9_misc.out` a, `g3_misc.out` b2). It is also in the saved Summary sheet. (b) The new hint note: with "8-digit dates in the file" = YYYYDDMM and the values 20230106, 20230403, 20231225, it says "1 8-digit date could not be read as YYYYDDMM but would be valid as YYYYMMDD. If this file writes dates as YYYYMMDD, set …" (`g3_misc.out` b). On the sample Encounters table, 8 of its 16 such values trigger it: "8 8-digit dates could not be read as YYYYDDMM …" (`f10_in8.out`, `g8_in8_note.out`). The select itself still stays at YYYYDDMM when the table changes (`f7_page.out` step 5), and values that fit both orders (20230106) are still read the chosen way. The fix offered was the note, so this is fixed as offered. |
| LF-9 wording | **Fixed** | `g3_misc.out` c: "1 patient has an anchor date after today; it was used as written. Check it …" and "2 patients have anchor dates after today; they were used as written. Check them …". With 8-digit input YYYYDDMM the note now says "8-digit dates like 20251403 are read as YYYYDDMM". With YYYYMMDD it says 20250314. |

## LE-1 to LE-15 recheck

All 15 still hold. The first audit's probes `p1`–`p9` were rerun (`rerun-first-audit/`). The only differences from the previous rerun are the new column names, the singular "Check it" (LF-9), one more Summary row (the time zone) and LF-1's guesses:
- LE-1: one MRN with 150k or 200k rows runs (`p4_large.out`). 300k rows with Z times took 719 ms (`g5_perf.out`). 160k rows ran on the page in 132 ms (`p6_page.out` step 6).
- LE-2: the pipeline gives correct times (`f6_xlsx.out`: 123 and 804 days).
- LE-3, LE-10: `f1_parse.out`.
- LE-4: `f1_tz.out` and `p3_today.out`. At 22:30 New York, "2026-12-20T03:00:00Z" is kept; at 00:15 Kolkata it is a future date.
- LE-5, LE-6: `f7_page.out`.
- LE-7, LE-8, LE-9, LE-13: `p8_misc.out`.
- LE-11, LE-12: `p2_counts.out`.
- LE-14: `f1_parse.out`, `p9_ydm_reread.out`.
- LE-15: `xlsx_dumps.out` ("Date as written" is text in Removed rows and Cleaned encounters; the YYYY-MM-DD column is a date, style 2; the short date is text).

## New findings

| ID | Sev. | One line | Fix |
|---|---|---|---|
| LG-1 | medium | A time range ("14:00-15:00", "9:00-10:00") is read as a time and a UTC offset: the row becomes unreadable or moves a day; now in every date style | Don't take a bare `-hh:mm` after an `hh:mm` time as an offset (require a "T", seconds, a space, or UTC/GMT before it); if the offset is out of range, read the date as written, not as unreadable |
| LG-2 | medium | .xlsx: dates 1900-01-01 to 1900-02-28 are saved one Excel day late; the kept 1900-01-01 shows as 1900-01-02 in Excel | `isoCell`: leave dates before 1900-03-01 as text (or write serial − 1 below 61) |
| LG-3 | low | "Use the Data page setting" uses the anchor column's own saved answer, but the Summary and notes name only the encounter column's order | Add an "Anchor dates like 03/04/2025 read" Summary row in anchor mode |
| LG-4 | low | Note wording: "1 date is written as 6 digits … Write them"; the 6-digit and time-zone notes also count anchor-table values without saying so; "8 8-digit dates" | "Write it" for one; say "(encounter and anchor tables)" or count them apart; "8 dates written as 8 digits" |
| LG-5 | low | README says zones are converted "in any date style"; compact forms with a zone (HL7 "20250314233000-0500", "20250314T233000Z") are unreadable, and "EST" or ",5Z" are read as written with no count | Read `YYYYMMDD[T]HHMM[SS]±hhmm/Z`, or narrow the README sentence and name the forms |
| LG-6 | low | With the YYYY-MM-DD column off, other tools' guesses still take the unreadable short columns (anchor mode: tvsplit.start, exposure.anchor, tte.start and more). In anchor mode, tvsplit's exposure start/stop guesses take "Days from last encounter to anchor" | Unchanged from before; the existing note covers the first part. Optional: keep "anchor"/"last" out of the short names, or leave as is |

### LG-1 (medium): time ranges are read as a time with a UTC offset
- **What happens:** the new zone pattern (`tools-a.js:455`) accepts any `±h`, `±hh`, `±hhmm` or `±hh:mm` right after a time, in every date style. So "09:00-10:00" is read as 09:00 at UTC−10:00.
  - When the second time is after 14:00, the LF-7 rule makes the whole row "Unreadable date".
  - Otherwise the time is shifted by up to 14 hours, often onto another day.
  - Before this round the rule covered only year-month-day dates. Ranges then moved a day (14:00-15:00 → 2025-03-15) instead of becoming unreadable. US and month-name forms were read as written.
- **Reproduce:** `TZ=… node fixes2-audit/g1_zone.js <pre> <current>` (`g1_zone.out`):

  | Value | UTC | New York | Tokyo | Pre-round (UTC / Tokyo) |
  |---|---|---|---|---|
  | "2025-03-14 14:00-15:00" | Unreadable | Unreadable | Unreadable | 2025-03-15 / 2025-03-15 |
  | "2025-03-14 23:00-23:30" | Unreadable | Unreadable | Unreadable | 2025-03-15 / 2025-03-16 |
  | "03/14/2025 9:00-10:00" | 2025-03-14 (counted as a zone) | 2025-03-14 | **2025-03-15** | 2025-03-14 / 2025-03-14 |
  | "2025-03-14 09:00-10:00" | 2025-03-14 | 2025-03-14 | **2025-03-15** | same |
  | "2025-03-14 10:42-1" | counted as UTC−1 | | | read as written |

  Other TAL tools (`RT.date`) read all of these as 2025-03-14 (last lines of `g1_zone.out`).
  - "03/14/2025 09:00 - 10:00" (with spaces) and "9:00 AM-9:30 AM" are not matched.
- **Effect:**
  - A visit is removed as unreadable, or moved a day, which can change the last date or the "after today" or "after anchor" decision.
  - The time-zone count and note then name these rows as zone conversions.
  - This needs an encounter column that holds a time range. That is less common, but appointment-slot exports do it.
- **Fix:**
  - Treat `hh:mm-hh:mm` and `hh:mm-h:mm` as a range, not an offset.
  - Accept a bare numeric offset only after a "T" date-time, after seconds, after a space, or after UTC/GMT.
  - When the offset part does not fit (more than 14 h), read the date as written (and count it in a note) instead of making the row unreadable.

### LG-2 (medium): Excel's 1900 leap-year rule: 1900-01-01 to 1900-02-28 are saved one day late
- **What happens:** `xlsxw.js:82` writes a date as `ms / DAY + 25569`. That gives serial 2 for 1900-01-01, serial 60 for 1900-02-28 and serial 61 for 1900-03-01. Excel counts 1900-01-01 as serial 1 and has a false 1900-02-29 at serial 60, so serials below 61 show one day later.
  - LF-5's fix (`core.js:174`) keeps text only for years below 1900, so 1900-01-01 to 1900-02-28 still become Excel dates.
  - His decision keeps 1900-01-01 as a real date, so this tool can write it as a patient's last encounter.
- **Reproduce:** `node fixes2-audit/g4_xlsx.js`, then openpyxl and the bundled SheetJS (`g4_xlsx.out`, files `g4_lastenc.xlsx`, `g4_index.xlsx`):

  | Value on screen | Short column | Cell written | Shown by SheetJS (Excel rules) | openpyxl |
  |---|---|---|---|---|
  | 1900-01-01 | 19000101 | serial 2 | **1900-01-02** | **1900-01-02** |
  | 1900-02-28 | 19000228 | serial 60 | **1900-02-29** | 1900-02-28 |
  | 1900-03-01 | 19000301 | serial 61 | 1900-03-01 | 1900-03-01 |

  Index event finder output gives the same cells.
- **Effect:**
  - In the saved workbook, a patient whose only date is the 1900-01-01 placeholder has "Last encounter date" 1900-01-02 next to the short date 19000101.
  - Any TAL tool that saves a date in Jan–Feb 1900 is one day off in Excel.
  - The screen and CSV are correct.
- **Fix:** in `isoCell`, keep the text when the date is before 1900-03-01: `+m[1] > 1900 || (+m[1] === 1900 && +m[2] >= 3)`. Or subtract one from serials below 61 in `xlsxw.js`. Text is simpler and matches LF-5.

### LG-3 (low): the anchor column's date order is not named
- **Reproduce:** `g3_misc.out` a3.
  - Setup: Data page auto, saved answers {"Surgery Date":"dmy"}, encounter column with no answer, tool default.
  - The anchor "03/04/2025" is used as 2025-04-03, correctly.
  - The Summary says only "Dates like 03/04/2025 read: month first (the default, since the Data page is set to work it out)", which is the encounter column's order. No note names the anchor column's order.
  - In "Find it from the values" mode the shared run notes (`RT.dateNotes`) name both columns, so only this default mode is silent.
- **File:** `tools-a.js:507` (`orderHow` uses `t, id` only) and `tools-a.js:593`.
- **Fix:** in anchor mode, add a Summary row "Anchor dates like 03/04/2025 read" from `orderOf(A, ad)`, with its own reason.

### LG-4 (low): note wording
- **Singular:** `tools-a.js:604`, with one value: "1 date is written as 6 digits (like 031425) and was not read, … **Write them** with separators" (`g3_misc.out` b). It should say "Write it".
- **Anchor values counted without saying so:** `info.six`, `info.tz` and `info.only8` also count anchor-table values, because the anchor loop passes the same `popt`.
  - `g3_misc.out` b2: "Unreadable dates" in the Summary is 0, and "Anchor rows with a blank or unreadable date" is 1, while the note says "1 date is written as 6 digits … was not read".
  - A Z time only in the anchor table gives "1 date had a time zone".
  - The numbers are right, but the reader cannot tell which table they come from.
- **Number pile-up:** "1 8-digit date could not be read …" and, on the sample table, "8 8-digit dates could not be read …" (`tools-a.js:603`, `g8_in8_note.out`) read as two numbers. "8 dates written as 8 digits could not be read …" would read better.

### LG-5 (low): "any date style" is broader than the code
- **README:** "Times with a stated time zone in any date style (Z, UTC, GMT, +05, +05:00, -0400, GMT-0400) are changed to the computer's local day."
- **What the code does** (`g7_compact_zone.out`, `g1_zone.out`):
  - HL7-style "20250314233000-0500" and "20250314233000+0000" are unreadable, and so are "20250314T233000Z" and "20250314T2330Z". These were unreadable before this round too.
  - "2025-03-14T23:30:00 EST" and "2025-03-14 10:42 PST" are read as written, with no conversion and no count.
  - "2025-03-14T23:30:00,5Z" (comma fraction) is read as written, with no count.
- **File:** `tools-a.js:440` (the 8-digit pattern has no zone) and `tools-a.js:455`.
- **Fix:** extend the 8-digit pattern with an optional `Z` or `±hhmm` and pass it through the same conversion, and accept a comma before the fraction. Or narrow the README sentence and list the forms that are converted. Abbreviations like EST can stay "as written", but the README should say so.

### LG-6 (low; unchanged): guesses with the YYYY-MM-DD column off, and one odd guess in anchor mode
- **ISO column off** (`g2_guess.out`):
  - "Before today" mode: `tvsplit.end`, `tte.last` and `dupes.last` take "Last encounter, short (YYYYMMDD)", which `RT.date` cannot read.
  - Anchor mode: also `labs.adate`, `tvsplit.start`, `exposure.anchor`, `tte.start`, `phenotype.idx` and `comorb.pidx` take "Anchor, short (YYYYMMDD)".
  - The run note "Other TAL tools cannot read YYYYMMDD dates. Turn on the YYYY-MM-DD column …" covers this. The pipeline shows "Unreadable dates were treated as missing" in the next step (`p5_pipeline.out`). This is the same as before the round and as designed (LE-2).
- **Anchor mode, ISO on or off:** tvsplit's second-input guesses "Exposure: start date" and "Exposure: stop date" take "Days from last encounter to anchor" (a number). This only matters if the output were used as an exposure table, which is unlikely.
- "Last name (or full name)" in the duplicate finder takes "Last encounter date (YYYY-MM-DD)". This was the same before.
- **Fix:** optional. Leave as is, or give tvsplit's `xs`/`xe` guesses a `not: /^days/i`.

## Test results (`/tmp/audit3-suites`, a fresh copy; NODE_PATH with jsdom 31.3.0)

Per-suite lines are in `fixes2-audit/suites.out`. Every suite's exit code is the same as in the previous audit's run (`fixes-audit/suites_post.out`). The pass counts are the same except `t_lastenc` (88 → 117).

| Suite | Result |
|---|---|
| t_comorb | 35 passed, 0 failed |
| t_dates | 29 passed, 0 failed |
| t_dates_ui | 14 passed, 0 failed, errors 0 |
| t_deid | 51 passed, 0 failed |
| t_diff | 44 passed, 0 failed |
| t_diffui | 5 passed, 0 failed |
| t_dnd | ran, rc 0 (same output as before) |
| t_harm | **fails**: `TypeError: Cannot read properties of undefined (reading 'table')`, as before (known) |
| t_harm2–t_harm7 | fails 0, errors 0 |
| t_harm8 / t_harm9 / t_harm10 / t_harm10ui | 28/28, 58/58, 34/34, 21/21 |
| t_lab | ran, errors 0 |
| t_labfix | all passed |
| t_labsafe | all ok |
| t_labsafe_ui | 21 passed, 0 failed |
| t_labunits / t_labunits_step2 / t_labunits_ui | ok (rc 0; ui 20 passed, 0 failed) |
| **t_lastenc** | **117 passed, 0 failed** under UTC, America/New_York, Asia/Kolkata, Pacific/Honolulu and Asia/Tokyo (`t_lastenc_tz.out`) |
| t_lastenc_ui | 19 passed, 0 failed, errors 0 |
| t_list, t_nav | ran |
| t_merge / t_mergeui | 63 / 5 passed, 0 failed |
| t_perf | ok=true at 10k/100k/500k |
| t_quant | 25 of 25 |
| t_risk | 26 passed, 0 failed |
| t_run | fails 0 |
| t_shared | 73 passed, 0 failed |
| t_tools | 257 passed, 0 failed |
| t_ui | home tile clicks 30, wrong 0, errors 0, tool fails 0 |
| ala/t_ala_* (21 suites) | all rc 0, 0 failed (audit2 175, export 147, ingest 126, posttx, longit, review 79, ui 80, ui5 52, ui6 52, valid, p7* etc.) |

## Checked and found fine

- **Zone pattern, false matches** (`g1_zone.out`): none of these are taken as zones:
  - "2025-03-14 10:42 - 5" and "UTC - 3" (space after the sign)
  - "10:42 seen" and "10:42 (clinic)" (text after the time)
  - "2025-03-14Z", "2025-03-14 UTC" (no time)
  - "Z", "10:42Z", "UTC" (no date; still unreadable)
  - Nested parentheses "GMT (x(y))" and two groups "GMT (a) (b)" are not matched and are read as written.
  - "Z (UTC)" and "GMT ((x)" are matched and converted, which is harmless.

  Real time ranges are the one problem (LG-1).
- **Recursion:** the inner call has `noZone: true` and `info: null`, so it cannot recurse twice or double-count. "…10:42:00Z+05:00" is not matched. Long and odd cells: 120,000-character cells take 0–2 ms, with no runaway backtracking (`g5_perf.out`).
- **Placeholder no-shift edges** (`g1_zone.out`; the rule is "written year ≥ 9999 or ≤ 1900", as the README says):
  - "1900-12-31T23:00:00Z" stays 1900-12-31 in every zone and is not counted.
  - "1901-01-01T00:00:00Z" is shifted, giving 1900-12-31 in New York (kept, a real date).
  - "1900-12-31T23:30:00-05:00" stays 1900-12-31 (pre-round 1901-01-01 in UTC/Tokyo). This is a one-day difference only for year-1900 times, and now the same on every computer.
  - "9999-01-01T00:30:00+05:00" is year 9999 everywhere.
  - "9998-12-31T23:00:00Z" in Tokyo becomes 9999-01-01 and is counted as year 9999 rather than future. It was the same before, and it is removed either way.
- **DST and leap days** (`f1_tz.out`): New York Mar 9 and Nov 2, 2025 transitions, Honolulu (no DST), and Feb 29, 2024 23:30Z → Mar 1 east of UTC are all correct. The "today" boundary is correct (`p3_today.out`).
- **Digit text** (`f1_parse.out`, `g3_misc.out`):
  - "45730.5" is read.
  - "031425.0" is a 6-digit note row.
  - "045000" (leading zero) is unreadable and gets no note.
  - "2958465.5" is year 9999, "2958466" is unreadable, and "19999" is unreadable.
  - **Residual, by design:** Excel number cells keep the 20000–2958465 range, so a number cell 31425 (MMDDYY with the zero dropped) would still read as 1986-01-13. The note states the number range.
- **LF-4 with the ask path:** "Find it from the values" still asks and saves the answer (`p6_page.out` step 4). The default mode never throws an ask. An explicit Data page setting beats a saved answer, as in `RT.planDates`.
- **LF-5 in other tools:**
  - Index event finder saves "0001-01-01", "0025-03-14" and "1899-12-31" as text, and dates from 1900-03-01 on as real dates.
  - No other suite changed.
  - Text pre-1900 dates read back into TAL as the same year (engine change from the last round).
- **Counts add up** (`g3_misc.out` d, mixed table with blank, blank ID, junk, 9999, 0001, future, Z time, 6-digit, duplicates, 1900-01-01):
  - Rows read = rows used + every reason in all three modes (today; anchor; anchor day not counted).
  - The Removed rows sheet length equals the reasons.
  - Patients = with a last encounter + no valid date + no usable anchor + anchor-only patients.
- **Large files** (`rerun-fixes-audit/f8_large.out`, `g5_perf.out`):
  - One MRN, 300k serial rows: 274 ms.
  - One MRN, 1M text rows: 1.6 s.
  - 1M rows with Z: 4.1 s (2.4 s last round; the recursive call adds time).
  - 1M US date + PM + offset rows: 4.2 s.
  - 1M month-name rows: 3.0 s.
  - 1M 14-digit rows: 1.8 s.
  - One MRN, 300k rows with Z: 0.7 s.
- **Page** (jsdom; `rerun-fixes-audit/f7_page.out`, `rerun-first-audit/p6_page.out`):
  - Runs and errors work, and the ask buttons work.
  - Column guesses work, including Visit Type / Contact Date.
  - 160k rows for one MRN run.
  - CSV and "Save all as .xlsx" work, with 0 page errors.
  - Saved workbook: the "Last encounter date (YYYY-MM-DD)" column is a real date. The short and "Date as written" columns are text. The Summary includes the time zone.
- **Pipeline:** Last encounter finder → Sheet merger → Time-to-event gives 123 and 804 days (`f6_xlsx.out`). `textCols` survives the JSON round trip.
- **README section** matches the behaviour, except "any date style" (LG-5) and what it doesn't mention (LG-1, LG-2).
