# Last encounter finder (`lastenc`): audit of the fixes for LG-1 to LG-6

Date: Dec 19, 2026. Independent auditor; did not write the tool or the fixes. Made-up data only. Nothing under `source/`, `TAL-offline.html` or `README.md` was changed, and nothing was committed or pushed.

Work was done in copies:
- `/tmp/audit4-app`: copy of `source/app`, rebuilt with `python3 build.py`. The built `index.html` is byte-identical to `TAL-offline.html` (`cmp`).
- `/tmp/audit4-pre`: the same copy with the pre-round files from `work-lastenc/source-app-backup-before-fixes3/` put back (core.js, tools-a.js, t_lastenc.js, t_lastenc_ui.js), rebuilt. "Pre-round" below means this copy.
- `/tmp/audit4-pre0`: the same with `source-app-backup-before-audit-fixes/` put back. Used only as the "pre" side of `f2`–`f4`; their "post" columns are what matter here.
- `/tmp/audit4-suites`: a fresh copy for the full test run.

This round's changes (diff against the backup): `tools-a.js` (new `leZone`, the `zoneOk` rule, the HL7 pattern, comma fractions, separate anchor counters `ainfo`, new Summary rows and note wording, tvsplit `not: /^days\b/i`), `core.js:174` (`isoCell` keeps dates before 1900-03-01 as text), `t_lastenc.js` (117 → 143 checks), README section. `t_lastenc_ui.js` is unchanged.

Probes and outputs are in `docs/lastenc/fixes3-audit/`:
- New probes `h1`–`h9` (`.js` + `.out`). `h1` and `h9` take two folders (pre-round, current) and were run under several `TZ` values. The others run from a built copy of `source/app` with the folder copied in as `fixes3-audit/`.
- `rerun/first/`: the first audit's probes `p1`–`p9`, rerun. `rerun/fixes/`: the second audit's `f1`–`f10`. `rerun/fixes2/`: the third audit's `g1`, `g3`, `g5`–`g8` (and `h2_guess_rerun_g2.out` is `g2`).
- `suites.out` (every suite), `t_lastenc_tz.out` (t_lastenc in 11 time zones), `runall.sh`.

## Summary

The fixes for LG-1 to LG-6 all work as written:
- Time ranges are no longer read as zones or made unreadable (LG-1).
- 1900-01-01 to 1900-02-28 are saved as text, so Excel no longer shows them a day late (LG-2).
- The anchor column's date order has its own Summary row (LG-3).
- The notes now say which table a value came from, with correct singulars (LG-4).
- HL7 compact forms and comma fractions are converted (LG-5).
- tvsplit's exposure start/stop guesses no longer take "Days from last encounter to anchor" (LG-6).

LE-1 to LE-15 and LF-1 to LF-9 still hold. The one intended change is LF-7: offsets over 14 hours are now read as written and counted, instead of unreadable.

Every test suite gives the same exit code as in the third audit. All pass except `t_harm.js`, which fails as before (`TypeError: Cannot read properties of undefined (reading 'table')`). `t_lastenc.js` passes 143 of 143 in 7 zones: UTC, New York, Kolkata, Honolulu, Tokyo, St John's and Etc/GMT+12 (that is, every zone the task named except Kiritimati, plus Etc/GMT+12). It fails 1 check at UTC+12 and beyond (Kiritimati, Auckland, Fiji, Tonga). That is a wrong test expectation, not a tool error, and it was already there before this round (LH-4).

There are 5 new findings. None is high, and one is medium:
- **LH-1 (medium):** the LG-1 rule also drops real zones. A number offset written straight after hh:mm, with no "T", no seconds and no space before it, is now read as written with no count and no note. Examples: "2025-03-14 23:30-05:00", "2025-03-14 23:30+05:30", "03/14/2025 11:30PM-05:00", "Mar 14, 2025 23:30-0500".
  - Before this round these were converted. That changes days and the after-today decision.
  - "+" offsets and 4-digit "-0500" offsets cannot be time ranges, so dropping them buys nothing.
  - "20250314T23:30-05:00" went from converted to unreadable.
  - This side effect comes from the third audit's own LG-1 recommendation.
- LH-2 to LH-5 are low: Summary labels for the zone counts, the over-14-hours note wording, gaps in the HL7 pattern, the test at UTC+12 and the regression table's coverage claim.

## LG-1 to LG-6

| ID | Status | Evidence |
|---|---|---|
| LG-1 time ranges read as zones | **Fixed** (side effect: LH-1) | `h1_zone.out` (UTC, New York, Tokyo) and `rerun/fixes2/g1_zone.out`. "2025-03-14 14:00-15:00", "2025-03-14 23:00-23:30", "03/14/2025 9:00-10:00", "2025-03-14 09:00-10:00", "2025-03-14 10:42-1" and "2025-03-14 22:00-0100" are 2025-03-14 in every zone, are not counted as zones, and match `RT.date`. Before: unreadable or a day off. Offsets over 14 h ("+25:00", "+14:30", "+05:75", "GMT+25", "GMT+14:01", "-99") are read as written and counted in "Dates with an offset over 14 hours (read as written)", with a note. Real offsets still convert after "T" ("2025-03-14T10:42-05"), after seconds ("…10:42:00-0500", "…23:30:00.000-05:00", "…23:30:00-05") and after a space ("10:42 -5", "10:42:00 PM -05:00", "Mar 14 2025 10:42 +0100"). Residual, by the recommended design: "2025-03-14 09:00:00-10:00", "2025-03-14 09:00 -10:00" and "2025-03-14T09:00-10:00" are still read as UTC−10:00 (2025-03-15 in Tokyo). The last one is a real ISO offset. |
| LG-2 .xlsx 1900-01-01 to 1900-02-28 one day late | **Fixed** | `h4_xlsx.out` (openpyxl). Last encounter finder: 1900-01-01 and 1900-02-28 are now text cells "1900-01-01" and "1900-02-28"; 1900-03-01 and 2025-03-14 are real dates (yyyy-mm-dd) with the right day. Index event finder: 0001-01-01, 1899-12-31, 1900-01-01 and 1900-02-28 are text; 1900-03-01 and 2023-05-01 are dates. `core.js:174`. `msToSerial` in engine.js is exported but not called by any writer (grep). |
| LG-3 anchor order not named | **Fixed** | `h3_notes.out` f–i. "Anchor dates like 03/04/2025 read" appears in anchor mode only. With the Data page on "work it out" and a saved answer for the anchor column only: encounter "month first (the default …)", anchor "day first (your saved answer for this column)", anchor used 2025-04-03. Tool set to mdy: both "this tool's setting". Data page dmy: both "the Data page setting". Auto: the anchor is "day first (found from the values)" and the encounter "month first (found from the values)". There is no anchor row in "before today" mode (j). |
| LG-4 note wording | **Fixed** | `h3_notes.out` a–c, `rerun/fixes2/g3_misc.out`, `g8_in8_note.out`. "1 encounter date is written as 6 digits … Write it with separators or a 4-digit year." Plural: "3 encounter dates … Write them". "8 encounter dates written as 8 digits could not be read as YYYYDDMM …". Anchor values say "anchor date", with time zones counted in their own Summary row. Both tables in one note read: "1 encounter date had a time zone … 1 anchor date had a time zone …". Remaining wording: LH-2. |
| LG-5 compact forms with a zone; "any date style" | **Fixed** (gaps: LH-3) | `h1_zone.out`, `rerun/fixes2/g7_compact_zone.out` (UTC, Tokyo). "20250314233000-0500" → 2025-03-15T04:30 (UTC) or 13:30 (Tokyo). "20250314233000+0000", "20250314T233000Z", "20250314T2330Z", "202503142330-0500", "20250314233000.1234-0500" and "20250314233000-05:00" are converted and counted. "2025-03-14T23:30:00,5Z" and "…,123-05:00" are converted. Placeholders are not shifted: "99991231235959-0500" is year 9999 and "00010101000000Z" is before 1900. YYYYDDMM "20251403233000-0500" with the YYYYDDMM setting gives 2025-03-15 (UTC). "EST" is read as written, as the README now says. The README sentence now lists the forms; it does not mention LH-1's silent case. |
| LG-6 guesses | **Fixed** (optional part done) | `h2_guess_rerun_g2.out` vs `g2_guess.out`: the only difference is that tvsplit `xs` and `xe` no longer guess "Days from last encounter to anchor" (in either ISO setting). `h2b_tvsplit_guess.out`: ordinary exposure tables still guess "Start date"/"Stop date", "Fill start"/"End", and "Start"/"Stop" next to "Days from start". The YYYYMMDD-only guesses with the ISO column off are unchanged, by design (note in the output). |

## LE-1 to LE-15 and LF-1 to LF-9 recheck

All still hold. Every earlier probe was rerun on the current build, and the outputs were compared with the third audit's reruns (`fixes2-audit/rerun-*`):
- **No differences:** `p1_parse`, `p3_today` (New York 22:30 and Kolkata 00:15 fake clocks), `p5_pipeline`, `p9_ydm_reread`, `f1_parse`, `f5_guess`, `f10_in8` and `g6_statsexport`.
- **Expected differences only:**
  - `p2_counts` and `p8_misc`: the new Summary rows (31 keys in anchor mode, was 28).
  - `f1_tz`: "+25:00" is now read as written (2025-03-15) in all five zones, the LF-7 change on LG-1's advice.
  - `f9_misc` and `g3_misc`: notes now split encounter and anchor, so "3 dates had a time zone" is now "2 encounter dates … 1 anchor date …".
  - `g7`: HL7 is now read.
  - `p6_page` and `f7_page`: timing and file size (+159 bytes for the new Summary rows).
  - `f2`, `f3` and `f4`: post columns unchanged.
- **Probe output by finding:**
  - LE-1, large files: `p4_large.out` (one MRN with 200k rows: 181 ms; 1M rows in auto order: 3.2 s), `f8_large.out` (one MRN with 300k rows: 250 ms; 1M with Z: 4.1 s) and `g5_perf.out` (one MRN with 300k and Z: 740 ms; 1M with US date, PM and offset: 4.6 s, was 4.2 s).
  - LE-15: `f7_saved_xlsx.out`: "Date as written" is text; the YYYY-MM-DD column is a date (style 2); the short date is text.
  - LF-3: `f2_compare_pre.out`, post column: 6- and 7-digit text is unreadable; "99999" is a future 2173 date; "2958465" is year 9999.
  - LF-5: `f4_othertool.out`, post: "0001-01-01" and "0025-03-14" are saved as text.
  - LF-2: `f1_tz.out`: placeholders are not shifted in five zones.
  - LF-4: `f9_misc.out` b and `f7_page.out` step 3.
  - LF-8: the zone name is in the Summary; the YYYYDDMM hint works (`g8`).
- **The author's regression table (`t_lastenc.js:142-157`)** really asserts:
  - Each value is run in its own MRN. The kept date or removed reason is compared with the expected one, and the check fails listing every mismatch.
  - A planted wrong expectation ("2024-02-29" → unread) made it fail: "FAIL regression table (72 values …): "2024-02-29": got 2024-02-29, want unread".
  - It also checks rows read = used + every reason.
  - Two listed values are not asserted, and a few audit values are missing (LH-4).

## New findings

| ID | Sev. | One line | Fix |
|---|---|---|---|
| LH-1 | medium | A number offset right after hh:mm (no "T", seconds or space) is now read as written with no count or note, so "2025-03-14 23:30-05:00" or "2026-12-20 01:00+05:30" gives another day than before; "+hh:mm" and "-hhmm" can't be time ranges; "20250314T23:30-05:00" became unreadable | Always accept "+" offsets and 4-digit "±hhmm"; treat only "-h:mm"/"-hh:mm" (and "-h"/"-hh") straight after hh:mm as a possible range; read those as written but count them and add a note naming them; take "20250314T…" as a "T" date-time |
| LH-2 | low | "Dates with a time zone" counts encounter dates only (unlabelled) while "Dates with an offset over 14 hours" adds both tables; the over-14 note says "over 14 hours" for "+05:75" and counts rows later removed as year 9999 or future | Label the first row "Encounter dates with a time zone …" and split the over-14 row like the zone rows; word it "an offset that is not a real time zone (over 14 hours or over 59 minutes)" |
| LH-3 | low | HL7 pattern gaps: under YYYYDDMM an unreadable HL7 value is not counted in the "would be valid as YYYYMMDD" hint; "20250314 233000-0500" (space) and "202503142330-05" (2-digit offset) are unreadable | Count `only8` in the HL7 branch as in the 8-digit branch; allow `[T\s]?` between date and time, and `[+-]\d{2}` offsets |
| LH-4 | low | `t_lastenc.js` fails 1 check at UTC+12 and beyond (style "2025-03-14T12:00:00Z" expects 20250314; New Zealand, Fiji, Tonga, Kiritimati correctly give 20250315); the regression table skips 2 listed values and misses some audit values though the README says "every value" | Use a local-day expectation (as the LG-1/LG-5 checks do) or a Z time near noon of a day-safe value only for zones within ±11 h; assert the two skipped values; add "19999", "031425.0", "2958466" (text), "GMT+14:01" |
| LH-5 | low (pre-existing) | A cell with a long run of spaces between the time and trailing text is slow: 20,000 spaces take 0.7 s per cell (quadratic; the pre-round code took 0.8 s) | Collapse runs of whitespace once before the zone regex (`s.replace(/\s+/g, ' ')`), or drop the extra `\s*` inside group 1 |

### LH-1 (medium): real offsets written straight after hh:mm are now dropped silently
- **What happens:** `zoneOk` (`tools-a.js:471`) accepts a bare `±` offset only if:
  - there is a space before it (`m[2]` or `/\s$/` on `m[1]`), or
  - the time has seconds, or
  - the cell starts `YYYY-MM-DD T`.

  Otherwise the zone branch is skipped, and the rest of `leParse` (`E.parseDate`) reads the date as written. Nothing is counted (`info.tz` and `info.badZone` stay 0), and no note is shown. Before this round all of these were converted and counted.
- **Reproduce:** `h1_zone.out`, rows "2025-03-14 23:30-05:00", "2025-03-14 23:30-0500", "2025-03-14 23:30+05:30", "2025-03-14 23:30-05", "03/14/2025 23:30-05:00", "03/14/2025 11:30PM-05:00", "03/14/2025 11:30 PM-05:00", "2025/03/14T23:30-05:00", "14-Mar-2025 23:30-05:00", "Mar 14, 2025 23:30-0500".
  - Pre-round: 2025-03-15 tz=1 in UTC, New York (EDT) and Tokyo.
  - Now: 2025-03-14 with no count, in all three zones.
  - "20250314T23:30-05:00": pre-round converted, now "Unreadable date" (the 8-digit and HL7 branches don't take a colon time, and `zoneOk` needs a dashed date before "T").
  - `h9_lh1.out` (MRN-level effect, today = 2026-12-19):

    | MRN, rows | UTC / New York, pre-round | Now (every zone) |
    |---|---|---|
    | A: "2026-12-20 01:00+05:30", "2026-11-01" | last 2026-12-19, 2 encounters | last 2026-11-01, 1 encounter; the visit is removed as "After today" |
    | B: "2025-03-14 23:30-05:00", "2025-03-14 08:00" | 2025-03-15 | 2025-03-14 |
    | E: "20250314T23:30-05:00" | 2025-03-15 | no valid date (1 unreadable) |

    Summary "Dates with a time zone": pre-round 5, now 0.
- **Why it matters:**
  - These forms are less common than "T" or seconds, but exports and hand-made sheets do write "yyyy-mm-dd hh:mm±hh:mm".
  - The output gives no sign that a zone was ignored, so the user cannot tell.
  - "+05:30", "+0100" and "-0500" are never time ranges. Only "-hh:mm" or "-h:mm" after hh:mm is ambiguous with "09:00-10:00".
- **Fix:**
  - In `zoneOk`, also accept a token that starts with "+" or is 4 digits without a colon (`/^[+-]\d{4}$/`).
  - For the remaining ambiguous "hh:mm-hh:mm" or "hh:mm-hh", keep reading as written, but count them (for example `info.rangeLike`) and add a note: "N dates end in something like 23:30-05:00, which could be a time range or a time zone; they were read as written. Add seconds or a space before the offset if it is a time zone."
  - Accept "YYYYMMDDT" as a "T" date-time.
  - Add the README sentence for the read-as-written case.

### LH-2 (low): Summary labels and the over-14 note
- **Reproduce:** `h3_notes.out` b–e.
  - In anchor mode the Summary has "Dates with a time zone (changed to this computer's local day)" = encounter dates only, and "Anchor dates with a time zone (changed the same way)" = anchor only. But "Dates with an offset over 14 hours (read as written)" = `info.badZone + ainfo.badZone` (c: 3 = 1 encounter + 2 anchor).
  - (d) "2025-03-14T10:00:00+05:75" is counted and named "had an offset over 14 hours". The problem is 75 minutes, not 14 hours.
  - (e) "9999-12-31T00:00:00+25:00" and "2026-12-25T00:00:00+25:00" are counted as "read as written", then removed as year 9999 and future. That is literally true, but they appear in a "read as written" count while not being used.
- **File:** `tools-a.js:433-439` (leZone counts the bad offset before the placeholder check), `tools-a.js:605`, `tools-a.js:617`.
- **Fix:** see the table. Optional: count `badZone` only for rows that end up kept, or say "read as written (then checked like any other date)".

### LH-3 (low): HL7 pattern gaps
- **Reproduce:** `h8_hl7_only8.out`: with "8-digit dates in the file" = YYYYDDMM, "20250314" and "20250314 2330" give the hint note, but "20250314233000-0500" and "20250314T233000Z" do not.
  - `h1_zone.out`: "20250314 233000-0500" (space between date and time) and "20250314233000-05" (2-digit offset) are "Unreadable date". The first branch reads "20250314 233000" without a zone.
  - "2025031423-0500" (HL7 hour precision) is unreadable.
- **File:** `tools-a.js:455-458` (no `only8` count; `T?` only; `[+-]\d{2}:?\d{2}` only).
- **Fix:**
  - When `leCompact(m[1], 'ydm')` fails and `'ymd'` works, add to `opt.info.only8` as the 8-digit branch does.
  - Allow `[T\s]?` between the date and the time.
  - Optionally accept `[+-]\d{2}`.

### LH-4 (low): test portability and the regression table claim
- **Reproduce:** `t_lastenc_tz.out`: 143/143 in UTC, New York, Kolkata, Honolulu, Tokyo, St John's and Etc/GMT+12.
  - In Pacific/Kiritimati, Pacific/Auckland, Pacific/Fiji and Pacific/Tongatapu: "FAIL style "2025-03-14T12:00:00Z" -> 20250315" (142/143).
  - The tool is right: 12:00Z is 2025-03-15 at UTC+12 or more.
  - Before this round it failed the same way (`/tmp/audit4-pre`, Kiritimati: 116 passed, 1 failed).
  - File: `t_lastenc.js:12-13` (styles list).
- **Regression table** (`t_lastenc.js:142-157`):
  - "12:30 AM 03/14/2025" (expected `null`) is filtered out. The tool gives 2025-03-14, the same as `RT.date`.
  - In the LG-1 loop, "9:00 AM-9:30 AM 03/14/2025" is run and then skipped with `continue`. It is "Unreadable date" here, and `RT.date` gives null too.
  - Not in the table, though raised by audits: text "19999" (LF-3, unreadable), "031425.0" (6-digit note), text "2958466", and "GMT+14:01" (now read as written).
  - The README says the table holds "every value the three audits raised" and tells users to run it under several TZ settings.

### LH-5 (low, pre-existing): long whitespace runs
- **Reproduce:** `h5_regex_perf.out`.
  - "2025-03-14 10:42" + 20,000 spaces + "x": 710 ms now (822 ms pre-round).
  - With 5,000 spaces: about 45 ms.
  - Linear cases (long digit runs, "1:1" repeats, long "(x" runs) stay at 0–2 ms.
- **Effect:** cells like this are not realistic. It is noted only because the zone regex has two adjacent `\s*` (`tools-a.js:469`, group 1's `\s*` and the new `(\s*)`), and the old regex had the same pair.

## Test results (`/tmp/audit4-suites`, a fresh copy; NODE_PATH with jsdom 31.3.0)

Per-suite lines are in `fixes3-audit/suites.out`. All 60 suites have the same exit code as in the third audit's `suites.out` (checked with `join`). The only pass-count change is `t_lastenc` (117 → 143).

| Suite | Result |
|---|---|
| t_comorb | 35 passed, 0 failed |
| t_dates / t_dates_ui | 29 / 14 passed, 0 failed |
| t_deid | 51 passed, 0 failed |
| t_diff / t_diffui | 44 / 5 passed, 0 failed |
| t_dnd | rc 0, errors 0 |
| t_harm | **fails** as before: `TypeError: Cannot read properties of undefined (reading 'table')` (known) |
| t_harm2–t_harm7 | fails 0, errors 0 |
| t_harm8 / t_harm9 / t_harm10 / t_harm10ui | 28/28, 58/58, 34/34, 21/21 |
| t_lab | rc 0, errors 0 |
| t_labfix / t_labsafe | all passed / all ok |
| t_labsafe_ui | 21 passed, 0 failed |
| t_labunits / t_labunits_step2 / t_labunits_ui | 81/81, 24/24, 20 passed, 0 failed |
| **t_lastenc** | **143 passed, 0 failed** (UTC; see `t_lastenc_tz.out` for every zone and LH-4) |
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
| ala/t_ala_* (22 suites) | all rc 0, 0 failed (audit2 175, audit3 94, export 147, ingest 126, longit 76, posttx 128, review 79, ui 80, ui5 52, ui6 52, valid 85, p7* and fix suites) |

`t_lastenc.js` by time zone (`t_lastenc_tz.out`):

| Zone | Result |
|---|---|
| UTC, America/New_York, Asia/Kolkata, Pacific/Honolulu, Asia/Tokyo, America/St_Johns, Etc/GMT+12 | 143 passed, 0 failed |
| Pacific/Kiritimati, Pacific/Auckland, Pacific/Fiji, Pacific/Tongatapu | 142 passed, 1 failed (LH-4; the test's expectation, not the tool) |

## Checked and found fine
- **The zoneOk rule on the forms the task named** (`h1_zone.out`):

  | Input | Result |
  |---|---|
  | "2025-03-14 10:42 -5" | zone, converted |
  | "10:42-5" (no space) | not a zone, read as written |
  | "T10:42-05" | zone |
  | "T10:42:00-0500" | zone |
  | "10:42:00 PM -05:00" | zone (UTC: 2025-03-15, correct) |
  | "Mar 14 2025 10:42 +0100" | zone |
  | "10:00:00-11:00:00" | not matched, read as written 2025-03-14 |
  | "9:00-10:00 AM" | not matched |
  | "03/14/2025 9:00 AM-9:30 AM" | not matched |

  No non-zone string in the probe set is newly taken as a zone. The only strings newly *not* taken are those in LH-1.
- **The badZone path:** "+25:00", "+14:30", "+05:75", "GMT+25", "GMT+14:01", "-99" and HL7 "+1500" are read as written and counted. Placeholders with a bad offset keep their own reason (year 9999 or before 1900). A future date with "+15:00" is still removed as future. There is no recursion or double count: the inner call passes `info: null`.
- **HL7 regex ordering:** 8 digits plus a 4- or 6-digit time without a zone ("20250314233000", "202503141042", "20250314 1042", "20250314T104200") is still taken by the first branch (`f1_parse.out` unchanged, regression table). "20250314233000.5" (fraction, no zone) is unreadable, as before.
- **The info/ainfo counts in both modes** (`h3_notes.out`, `h7_counts.out`):
  - In "before today" mode with an anchor table given, anchors are not parsed and there is no anchor zone row.
  - In anchor mode, encounter and anchor zone counts are separate. The six-digit and 8-digit notes name the right table and agree with "Unreadable dates" and "Anchor rows with a blank or unreadable date".
- **Counts add up** (`h7_counts.out`, UTC and Tokyo, 16 mixed rows including HL7, a range, over-14, a comma fraction, 6-digit, YYYYDDMM, a blank MRN and 1900-01-01), in "before today", anchor, anchor-day-not-counted and YYYYDDMM modes:
  - Rows read = used + every reason.
  - Removed rows = reasons.
  - Cleaned encounters = rows read.
  - Patients = with a last encounter + no valid date + no anchor + anchor-only.
- **isoCell for every tool:** the only change is that 1900-01-01 to 1900-02-28 now stay text. `ISO_RE` and the 10–16 length check are unchanged. 1900-03-01 and later are real dates in Last encounter finder and Index event finder (`h4_xlsx.out`), and the saved sample workbook still has real dates (`rerun/fixes/f7_saved_xlsx.out`). All other tool suites (t_shared, t_tools, t_run, t_merge, Labs, ALA) pass unchanged. `textCols` still keeps "Date as written" as text.
- **Big files:**
  - `h6_large.out`: 1M HL7 rows took 3.3 s. 1M range rows took 3.5 s (no zone count). 1M over-14 rows took 4.3 s (all counted). 1M comma-fraction rows with Z took 5.3 s. One MRN with 300k rows in anchor mode took 1.0 s.
  - `f8_large.out`, `p4_large.out` and `g5_perf.out` are listed above.
- **Page (jsdom):** `rerun/fixes/f7_page.out` and `rerun/first/p6_page.out` cover run, ask buttons, column guesses, 160k rows for one MRN (147 ms), CSV and "Save all as .xlsx", with 0 page errors. `t_lastenc_ui` gives 19/19.
- **Pipeline:** `rerun/first/p5_pipeline.out` is unchanged (Time-to-event picks "Last encounter date (YYYY-MM-DD)").
- **README section:** it matches the behaviour except for the silent case in LH-1 and the "every value" claim in LH-4. The test count (143) is right.
