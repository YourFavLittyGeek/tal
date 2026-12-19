# Last encounter finder (`lastenc`): audit of the fixes for LH-1 to LH-5 (fifth audit)

Date: Dec 19, 2026. Independent auditor; I did not write the tool or the fixes. Made-up data only. Nothing under `source/`, `TAL-offline.html` or `README.md` was changed, and nothing was committed or pushed.

Work was done in copies:
- `/tmp/audit5-app`: copy of `source/app`, rebuilt with `python3 build.py`. The built `index.html` is byte-identical to `TAL-offline.html` (`cmp`).
- `/tmp/audit5-pre`: the same copy with the pre-round files from `work-lastenc/source-app-backup-before-fixes4/` put back (core.js, tools-a.js, t_lastenc.js, t_lastenc_ui.js), rebuilt. "Pre-round" below means this copy.
- `/tmp/audit5-pre0`: the same with `source-app-backup-before-audit-fixes/`. Used only as the "pre" side of `f2`–`f4`.
- `/tmp/audit5-run`: a copy with every earlier probe folder placed inside, to rerun them. `/tmp/audit5-suites`: a fresh copy for the full test run.

This round's code changes (diff against the backup): `tools-a.js` only (line 447 whitespace collapse; 455–460 HL7 pattern; 474–478 `zoneOk` and the `ambZone` counter; 527 counters; 612 Summary rows; 624–625 notes) and `t_lastenc.js` (143 → 149 checks). `core.js`, `engine.js` and `t_lastenc_ui.js` are unchanged this round. README section updated.

Probes and outputs are in `docs/lastenc/fixes4-audit/`:
- New probes `i1`–`i8` (`.js` + `.out`). `i1`, `i7` and `i8` take two folders (pre-round, current). The others run from a built copy with the folder placed as `fixes4-audit/`.
- `rerun/first`, `rerun/fixes`, `rerun/fixes2`, `rerun/fixes3`: every earlier probe rerun on the current build (`rerun.sh` runs them all). `f1` was run through `f1_parse_newcolnames.js`, as in the third and fourth audits.
- `suites.out` (all 60 suites), `t_lastenc_tz.out` (13 time zones), `runall.sh`, `i4_today.xlsx` and `i4_anchor.xlsx` (saved from the page in jsdom).

## Summary

**Ready to push, from my point of view.** All five fixes work as written. Every earlier finding still holds. Every suite has the same exit code as in the fourth audit. `t_lastenc.js` passes 149 of 149 in all 13 zones tried, from UTC−12 to UTC+14.

There are 3 new findings, all low. None changes the last encounter date for data a hospital export would plausibly contain, and none loses data:
- **LI-1:** the new "always a zone" rules also catch a few rare time-range forms, such as "9:00AM-10:00", "11:00PM-11:30" and "20250314 1200-1300". These are now converted as time zones, so the day can move in some computer zones. They are counted in the time-zone Summary row and note, so this is not silent.
- **LI-2:** the new ambiguous counter also counts rows that are later unreadable, year 9999 or future. Its note says they were "read on the day as written", which is wrong for an unreadable row.
- **LI-3:** wording polish. The anchor Summary label is shorter than the encounter one. The two-table note repeats its explanation. The YYYYDDMM hint misses "20250314T23:30-05:00".

The whitespace collapse (LH-5) changes no reading for the worse. In 851 whitespace variants of 27 date strings, 21 that were unreadable are now read, 12 now get their stated zone, and none was lost (`i7`).

## LH-1 to LH-5

| ID | Status | Evidence |
|---|---|---|
| LH-1 real offsets after hh:mm dropped | **Fixed** (side effect: LI-1) | See the table below. |
| LH-2 Summary labels and the over-14 note | **Fixed** | See below. |
| LH-3 HL7 gaps | **Fixed** | See below. |
| LH-4 test portability and regression-table claim | **Fixed** | See below. |
| LH-5 long whitespace runs slow | **Fixed** | See below. |

**LH-1.** Evidence is in `i1_zone.out` (UTC, New York, Tokyo, Kolkata), `rerun/fixes3/h1_zone.out` and `h9_lh1.out`.

These real-zone forms are now converted and counted (tz=1) in every zone. The pre-round code read them as written with no count:

| Input | Result now (UTC) |
|---|---|
| "2025-03-14 23:30-0500" | 2025-03-15 |
| "2025-03-14 23:30+05:30" | 2025-03-14 18:00 UTC |
| "03/14/2025 11:30PM-05:00" and "11:30 PM-05:00" | 2025-03-15 |
| "Mar 14, 2025 23:30-0500" | 2025-03-15 |
| "2025-03-14 23:30+05" and "+5" | converted |
| "20250314T23:30-05:00" (was unreadable) | 2025-03-15 |

The ambiguous forms are read as written, counted in the new Summary row "Dates with a time then -hh:mm, a range or a zone (read as written)", and named in a note: "2025-03-14 23:30-05:00", "2025-03-14 14:00-15:00", "03/14/2025 9:00-10:00", "2025-03-14 10:42-1", "2025-03-14 09:00-10", "14-Mar-2025 23:30-05:00" and "2025/03/14T23:30-05:00". This matches the user's decision.

`h9` (today = 2026-12-19), compared with the fourth audit's post column:
- MRN A ("2026-12-20 01:00+05:30" plus "2026-11-01"): back to last 2026-12-19, 2 encounters, in UTC and New York. In Tokyo the visit is 2026-12-20 local, so it is still future there, which is correct.
- C and E are converted again.
- B (ambiguous) stays 2025-03-14.

Forms that already worked still do: "T", seconds, a space before the offset, Z, UTC and GMT-5.

**LH-2.** Evidence is in `i2_notes.out` a–h, `rerun/fixes3/h3_notes.out` and `i4_*.xlsx`.
- In anchor mode every zone row is per table: "Encounter dates with a time zone …", "Anchor dates with a time zone …", "Encounter/Anchor dates with an offset that is not a real time zone (read as written)", and "Encounter/Anchor dates with a time then -hh:mm …". In "before today" mode the rows start "Dates with …", and there are no anchor rows even when an anchor table is chosen (f).
- The note now reads "had an offset that is not a real time zone (over 14 hours, or minutes over 59), so it was read as written and then checked like any other date."
- In d, 1 anchor bad zone is counted only in the anchor row.
- The saved .xlsx Summary sheet has the same rows (`i4_page.out`).

**LH-3.** Evidence is in `i1_zone.out`, `rerun/fixes3/h8_hl7_only8.out` and `i8_digits.out`.
- These are now converted: "20250314 233000-0500", "20250314233000-05", "2025031423-0500", "2025031423Z" and "20250314 2330-0500".
- Under YYYYDDMM, HL7 values that only fit YYYYMMDD now give the hint note (h8: both values now show it; `i1` [ydm] rows show `only8`).
- Forms without a zone still go through the first branch: "20250314 2330" and "20250314 233000" are unchanged, as is `f1_parse.out`.
- Digit text with no zone stays unreadable as before: "2025031423", the number 2025031423, "20250314233", "9045551234" and "904-555-1234" (`i8`).

**LH-4.**
- `t_lastenc_tz.out`: 149/149 in UTC, New York, Kolkata, Honolulu, Tokyo, Kiritimati, St John's, Auckland, Etc/GMT+12, Etc/GMT-14, Fiji, Tonga and Pago Pago. The style check uses the local day for Z times.
- The regression table now asserts "12:30 AM 03/14/2025", the "9:00 AM-9:30 AM 03/14/2025" case (unreadable), "19999", "031425.0", "2958466" and "GMT+14:01" (78 values).
- Planted wrong expectations made both the regression table and the new zone table fail: `i6_planted.out` shows "FAIL regression table …"19999": got unread, want 2025-03-14", "FAIL LH-1/LH-3 zone table …", and 147 passed, 2 failed. The tests really assert.
- The README claim ("passes under TZ settings from UTC-10 to UTC+14") is true and conservative.
- `t_lastenc_ui` gives 19/19 in New York, Tokyo and Kiritimati.

**LH-5.** Evidence is in `rerun/fixes3/h5_regex_perf.out`.
- 20,000 spaces then "x": pre 714 ms, now 0 ms. Spaces then "-5x": pre 1,049 ms, now 0 ms.
- A cell with 900,000 mixed whitespace characters between date and time takes 1 ms and still gets its zone (`i3`).
- A t_lastenc check (50,000 spaces under 200 ms) guards it.

## LE-1 to LE-15, LF-1 to LF-9, LG-1 to LG-6 recheck

All still hold. Every earlier probe was rerun on the current build, and the outputs were compared with the fourth audit's (`fixes3-audit/rerun/*`, `fixes3-audit/*.out`).

**No differences:** `p1_parse`, `p3_today` (New York 22:30 and Kolkata 00:15 fake clocks), `p5_pipeline`, `p9_ydm_reread`, `f1_parse`, `f1_tz` (5 zones), `f2_compare_pre`, `f3_engine`, `f4_othertool`, `f5_guess`, `f6_xlsx`, `f10_in8`, `g2_guess`, `g6_statsexport`, `g7_compact_zone` and `g8_in8_note`. `h4_xlsx` gives the same cell values (my dumper prints more columns).

**Intended differences only:**
- **`p2_counts`, `p8_misc` and the saved Summary sheet:** the new or renamed Summary rows. Anchor mode now has 34 keys (was 31). The today-mode Summary has 20 rows (was 19) in `f7_saved_xlsx`.
- **`f9_misc`, `g3_misc`, `h7_counts`, `h3_notes`:** their lookups by the old label "Dates with a time zone …" now print `undefined` in anchor mode, because that row is now "Encounter dates with a time zone …" (LH-2). These are probe artifacts, not tool changes. Every "rows read = used + reasons", "removed sheet = reasons" and "cleaned = rows read" check in `h7` is still true (16 of 16).
- **`h1_zone`, `g1_zone`:** only the LH-1 and LH-3 rows changed (listed above). In `g1`, two other post values changed: "2025-03-14 22:00-0100" and "03/14/2025 10:42 AM-2" are now converted (tz=1; see LI-1). Its "<-- changed" markers differ because its pre column is now the fourth round's code. The "over14=" tag disappears because `h1` looks for the old label "over 14 hours". The note still shows. A sanity check passed: this run's pre-round column equals the fourth audit's post column exactly.
- **`h8`:** the HL7 hint now appears (LH-3).
- **`h5`:** much faster (LH-5).
- **`p4_large`, `f8_large`, `g5_perf`, `h6_large`, `p6_page`, `f7_page`:** timings only. Other output is identical once timing is removed.

**Timings:**

| Case | Before | Now |
|---|---|---|
| 1M rows, auto order | 3.2 s | 3.5 s |
| One MRN with 300k serial rows | | 276 ms |
| 1M rows with Z | | 4.4 s |
| 1M rows, US date + PM + offset | 4.6 s | 4.9 s |
| 1M rows of range rows | 3.5 s | 4.6 s in `h6`, 3.6 s in `i3` |

**What each finding's evidence shows:**
- LE-15: "Date as written" is text in the saved .xlsx (`f7_saved_xlsx.out` sheet 4, C column).
- LF-2: placeholders are not shifted (`f1_tz.out`, five zones).
- LF-3: 6- and 7-digit text is unreadable (`f2`).
- LF-5 and LG-2: dates before 1900-03-01 are saved as text, and 1900-03-01 and later as real dates (`h4_xlsx.out`).
- LG-1: ranges like "14:00-15:00" are still read as written (`i1`, now also counted as ambiguous).
- LG-6: no change to tvsplit guesses (`g2`).

## New findings

| ID | Sev. | One line | Fix |
|---|---|---|---|
| LI-1 | low | The new "always a zone" rules also catch rare time-range forms. "9:00AM-10:00", "11:00PM-11:30", "2025-03-14 09:00-1000", "22:00-0100", "20250314 1200-1300", "20250314 12-13" and "22:00+2" are now converted as zones, so the day can move. They are counted as time zones, so it is not silent. | Treat "-h", "-hh" or "-hh:mm" after AM/PM as ambiguous too. Optionally treat a compact "hhmm-hhmm" whose hour is 00–23 as ambiguous. Or accept it as documented. |
| LI-2 | low | The ambiguous count and its note include rows later removed as unreadable, year 9999 or future. The note says "TAL read it on the day as written", which is untrue for an unreadable row such as "2025-02-30 10:00-11:00". | Count `ambZone` only when the as-written date parses, or word the note "N … end in -hh:mm …; these were not treated as a time zone". |
| LI-3 | low | Wording and polish. The anchor Summary row "Anchor dates with a time then -hh:mm (read as written)" lacks ", a range or a zone". The two-table note repeats "(like 09:00-10:00), which could be a time range or a time zone" twice. Under YYYYDDMM, "20250314T23:30-05:00" gives no YYYYMMDD hint. | Use the same label for both tables. Say the explanation once after the counts. Pass `info` to the inner call or count `only8` for the "YYYYMMDDT" path. |

### LI-1 (low): some time-range forms are now read as time zones
- **What happens:** `zoneOk` (`tools-a.js:476-477`) now accepts the offset in any of these cases:
  - after AM/PM (`/[ap]\.?\s?m\.?$/` on `m[1]`),
  - any "+" offset,
  - any 4-digit "±hhmm",
  - after a "YYYYMMDDT" date.

  The HL7 pattern (`tools-a.js:456`) now allows a space and a 2-digit offset. A few time-range spellings fall into these rules.
- **Reproduce:** `i1_zone.out`, `i8_digits.out`. Pre-round results were read as written (or unreadable for the compact forms).

  | Input | UTC | New York | Kolkata | Tokyo |
  |---|---|---|---|---|
  | "03/14/2025 9:00AM-10:00" | 03-14 | 03-14 | **03-15** | **03-15** |
  | "03/14/2025 9:00 AM-10:00", "2025-03-14 9:00a.m.-10:00" | 03-14 | 03-14 | **03-15** | **03-15** |
  | "03/14/2025 11:00PM-11:30" | **03-15** | **03-15** | **03-15** | **03-15** |
  | "2025-03-14 09:00-1000" | 03-14 | 03-14 | **03-15** | **03-15** |
  | "2025-03-14 22:00-0100" (an LG-1 example in the fourth audit) | 03-14 | 03-14 | | **03-15** (h9 D) |
  | "2025-03-14 22:00+2" | 03-14 | | **03-15** | **03-15** |
  | "20250314 0900-1000", "20250314 09-10" | 03-14 | 03-14 | **03-15** | **03-15** |
  | "20250314 1200-1300", "20250314 12-13" | **03-15** | | | |

  Each such row is counted in "Dates with a time zone (changed to this computer's local day)" and named in the time-zone note.
- **Why low:**
  - A time range is unusual in an encounter-date column. These spellings (AM/PM on the start only, or a 4-digit or compact end time) are a narrow subset of the LG-1 ranges.
  - On a US Eastern computer only evening ranges move a day.
  - The rows are counted, not silent.
  - The README documents "after AM/PM" and "any 4-digit offset" as converted.
  - "11:30PM-05:00" can genuinely be a zone. The user's rule names "-05:00 right after a time" as ambiguous, and AM/PM was put on the "zone" side by the author.
- **Fix (optional):**
  - Treat `-h`, `-hh` or `-hh:mm` after AM/PM as ambiguous (read as written, counted, noted). That keeps "+", "-hhmm", "T" and seconds as zones and fits the user's rule more literally.
  - If wanted, also treat a compact "YYYYMMDD␠hhmm-hhmm" or "hh-hh" where the "offset" is a valid hour in the same day as ambiguous.
  - Otherwise accept as documented.

### LI-2 (low): ambiguous count includes rows that were not used
- **Reproduce:** `i2_notes.out` b. Rows "2025-03-14 09:00-10:00", "2025-02-30 10:00-11:00", "9999-12-31 10:00-11:00" and "2026-12-25 10:00-11:00" give:
  - Summary "Dates with a time then -hh:mm, a range or a zone (read as written)" = 4.
  - Note: "4 encounter dates have a time followed by -hh:mm … TAL read them on the day as written."
  - But one row is "Unreadable date", one is year 9999 and one is future.
- **File:** `tools-a.js:478`. The counter is bumped before the as-written parse. The note is at line 625.
- **Fix:** bump `ambZone` only after the fall-through parse succeeds (for example, return through a wrapper that counts when the result is non-null), or reword the note so it does not claim the date was read.
- This is the same kind of issue as LH-2 (e), which was fixed by rewording the over-14 note ("then checked like any other date").

### LI-3 (low): wording and a hint gap
- **Reproduce:** `i2_notes.out` c–e and h, and `i1_zone.out` row `[ydm] "20250314T23:30-05:00"`.
  - The Summary has "Encounter dates with a time then -hh:mm, a range or a zone (read as written)" but "Anchor dates with a time then -hh:mm (read as written)".
  - The two-table note reads: "2 encounter dates have a time followed by -hh:mm (like 09:00-10:00), which could be a time range or a time zone. 1 anchor date has a time followed by -hh:mm (like 09:00-10:00), which could be a time range or a time zone. TAL read them …".
  - Under YYYYDDMM, "20250314T23:30-05:00" is unreadable with no hint. "20250314T233000Z" gets the hint.
- **File:** `tools-a.js:612`, `625`. The zone branch at `479` calls the inner `leParse` with `info: null`, so `only8` is not counted.
- **Fix:**
  - Use the same label for both tables.
  - Put the shared explanation once after the counts ("2 encounter dates and 1 anchor date have a time followed by -hh:mm …").
  - Count `only8` in the inner call or before it.

## Test results (`/tmp/audit5-suites`, a fresh copy; NODE_PATH with jsdom 31.3.0)

All 60 suites have the same exit code as in the fourth audit's `suites.out` (`diff` of name and rc: identical). Per-suite lines are in `fixes4-audit/suites.out`.

| Suite | Result |
|---|---|
| t_comorb | 35 passed, 0 failed |
| t_dates / t_dates_ui | 29 / 14 passed, 0 failed |
| t_deid | 51 passed, 0 failed |
| t_diff / t_diffui | 44 / 5 passed, 0 failed |
| t_dnd | rc 0, errors 0 |
| t_harm | **fails as before**: `TypeError: Cannot read properties of undefined (reading 'table')` (known) |
| t_harm2–t_harm7 | fails 0, errors 0 |
| t_harm8 / t_harm9 / t_harm10 / t_harm10ui | 28/28, 58/58, 34/34, 21/21 |
| t_lab / t_labfix | rc 0 / all passed |
| t_labsafe / t_labsafe_ui | 109 / 21 passed, 0 failed |
| t_labunits / t_labunits_step2 / t_labunits_ui | 81/81, 24/24, 20 passed |
| **t_lastenc** | **149 passed, 0 failed** |
| t_lastenc_ui | 19 passed, 0 failed, errors 0 |
| t_list, t_nav | rc 0 |
| t_merge / t_mergeui | 63 / 5 passed, 0 failed |
| t_perf | ok=true at 10k/100k/500k |
| t_quant | 25 of 25 |
| t_risk | 26 passed, 0 failed |
| t_run | fails 0 |
| t_shared | 73 passed, 0 failed |
| t_tools | 257 passed, 0 failed |
| t_ui | home tile clicks 30, wrong 0, errors 0, tool fails 0 |
| ala/t_ala_* (22 suites) | all rc 0, 0 failed (audit2 175, audit3 94, export 147, extract 112, ingest 126, longit 76, p5fix 80, p7f2 70, p7f2_page 14, p7fa 72, p7fa_page 19, p7fix 47, p7med 78, posttx 128, review 79, ui 80, ui5 52, ui5fix 32, ui6 52, ui6fix 22, ui6fix2 22, valid 85) |

`t_lastenc.js` by time zone (`t_lastenc_tz.out`): 149 passed, 0 failed in all of these:
- UTC
- America/New_York, America/St_Johns
- Asia/Kolkata, Asia/Tokyo
- Pacific/Honolulu, Pacific/Kiritimati, Pacific/Auckland, Pacific/Fiji, Pacific/Tongatapu, Pacific/Pago_Pago
- Etc/GMT+12, Etc/GMT-14

## Checked and found fine
- **Whitespace collapse (LH-5)** (`i7_ws_fuzz.out`, UTC and Tokyo):
  - Tested: 851 values made from 27 date strings by replacing their spaces with tab, newline, CRLF, NBSP, a double space, " \t ", thin space or ideographic space.
  - 53 changed. 21 were unreadable and are now read (for example "14\u00a0Mar\u00a02025", "2025\r\nMar 14", "Fri,\r\n14\r\nMar …"). 32 now get their stated zone, where a newline before the time used to hide it (for example "2025-03-14\n23:30 -05:00", "Mar\n14 2025 10:42 +0100").
  - 0 were readable and are now unreadable. No date moved for any other reason.
  - "Date as written" still shows the raw text.
  - A zero-width space (not whitespace in JS) behaves as before.
  - A cell holding two dates ("2025-03-14\n2025-04-01") still gives the first date, as before and as in `RT.date`.
- **Widened HL7 pattern** (`i8_digits.out`, `i1_zone.out`):
  - Without a zone, 10–14-digit text and numbers are unchanged: "2025031423", 2025031423, "20250314233", "2025031423000", 20250314233000 (2025-03-14) and "20250314 2330" (first branch).
  - Phone-like values stay unreadable: "9045551234", 9045551234, "904-555-1234", "(904) 555-1234", "+1 904 555 1234".
  - "12345678-0500", "20250314-0500", "20250314 12", "20250314 99-05" and "20250314 2460-0500" stay unreadable.
  - Placeholders keep their reason: "99991231235959-0500" is year 9999 and "00010101000000Z" is before 1900.
  - "19000101 0000Z" is now read as 1900-01-01 and not shifted, as `leZone` does for years up to 1900.
  - "20250314 0800-1700" is read as written, as a bad offset.
- **New zone rules on real zones:** "T", seconds, a space, Z, UTC, GMT-5, "+hh:mm", "+hh", "-hhmm" and AM/PM forms are converted in all four zones. No real zone in the probe set is missed. Ranges written with seconds ("10:00:00-11:00:00"), with spaces ("09:00 - 10:00"), with AM/PM at both ends ("9:00 AM-9:30 AM", "9:00-10:00 AM") or plain ("09:00-10:00", "9:00-9:30", "21:00-22") stay on the written day.
- **ambZone in both modes and plurals** (`i2_notes.out`):
  - "1 encounter date has …", "4 encounter dates have …", "1 anchor date has …", "2 anchor dates have …".
  - "TAL read it/them" follows the total.
  - "Before today" mode with an anchor table does not read or count anchors.
  - In anchor mode with "anchor day does not count", an ambiguous anchor and encounter on the same day give "On the anchor day", as written.
- **Counts add up:** rows read = used + every reason, removed sheet = reasons, and cleaned sheet = rows read, in all 8 `i2` scenarios and all 16 `h7` checks (UTC and Tokyo).
- **Big files** (`i3_large.out`):

  | Case | Time |
  |---|---|
  | 1M ambiguous rows | 3.6 s |
  | 1M "+05:30" with no space | 4.7 s |
  | 1M "-0500" with no space | 4.9 s |
  | 1M HL7 with space | 3.4 s |
  | 1M with NBSP and tabs | 3.3 s |
  | 1M "11:30PM-05:00" | 4.9 s |
  | One MRN with 300k ambiguous rows, anchor mode | 0.7 s |

  Counts are exact (1,000,000 tz or amb, 0 unreadable).
- **Page (jsdom)** (`i4_page.out`):
  - Both modes run on a table of the new forms, the notes show on the page, and "Save all as .xlsx" writes the new Summary rows in both modes, with 0 page errors.
  - The rerun `p6_page` and `f7_page` cover the ask buttons, column guesses, 160k rows for one MRN, CSV and .xlsx, with 0 page errors.
  - `t_lastenc_ui` gives 19/19.
- **Pipeline** (`i5_pipeline.out`, `rerun/first/p5_pipeline.out`): lastenc → Sheet merger → Time-to-event, and lastenc on `@extra:a:Cleaned encounters`. Both work on the new forms with the same dates. p5 is unchanged.
- **Other tools:** engine.js and core.js are unchanged this round, and `f3_engine` and `f4_othertool` are unchanged. `leParse` is used only by lastenc and its tests (grep). Every other suite passes as before.
- **README section:** it matches the behaviour, including "after AM/PM" and "any 4-digit offset", which LI-1 is about. The test count is right (149). Backup `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes4.html` exists.
