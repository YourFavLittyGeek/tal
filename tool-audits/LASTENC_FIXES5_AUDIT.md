# Last encounter finder (`lastenc`): audit of the fixes for LI-1 to LI-3 (sixth audit)

Date: Dec 19, 2026. I am an independent auditor and did not write the tool or the fixes. I used made-up data only. Nothing under `source/`, `TAL-offline.html` or `README.md` was changed. Nothing was committed or pushed.

## Setup

All work was done in copies:

| Copy | What it is |
|---|---|
| `/tmp/audit6-app` | A copy of `source/app`, rebuilt with `python3 build.py`. Its `index.html` is byte-identical to `TAL-offline.html` (`cmp`). |
| `/tmp/audit6-pre5` | The same, with `work-lastenc/source-app-backup-before-fixes5/` put back. This is the fifth audit's "current" code. Its build is byte-identical to `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes5.html`. |
| `/tmp/audit6-pre4`, `/tmp/audit6-pre0` | The fifth audit's "pre" sides: before-fixes4 and before-audit-fixes. I checked them file by file against `/tmp/audit5-pre*`. |
| `/tmp/audit6-run` | Every earlier probe folder placed inside a current build. |
| `/tmp/audit6-suites` | A fresh copy for the full test run. |

This round changed `tools-a.js` only:
- line 441: new `leLater`
- lines 462–465: HL7 range check
- lines 481–492: zone rule, the inner parse with `info`, and `ambZone` counted after the parse
- line 625: anchor Summary label
- lines 638–639: one shared note

`t_lastenc.js` went from 149 to 155 checks. The README time-zone line was also updated.

Probes and outputs are in `docs/lastenc/fixes5-audit/`:
- **New probes:** `j1_matrix.js` (range/zone matrix), `j2_notes.js`, `j3_lelater.js` and `j4_large.js`, each with a `.out` file. `j1_all_<zone>.out` covers 6 zones, and `j1_compact.out` is the condensed matrix.
- **Planted test:** `j6_planted.out` is the new `t_lastenc.js` run against the pre-round code.
- **Reruns:** `rerun/{first,fixes,fixes2,fixes3,fixes4}` holds every earlier probe rerun on the current build. `rerun.sh` reruns them all.
- **Tests:** `suites.out` (60 suites), `t_lastenc_tz.out` (13 zones) and `runall.sh`.

## Summary

**Ready to push, from my point of view.**
- All three fixes work as described.
- No real time zone moved from "converted" to "read as written", or the other way, outside what LI-1 says it does.
- No date in any probe moves to another day without being counted. That covers 978 matrix values × 6 zones, plus every earlier probe.
- Every earlier probe gives the same result, apart from changes the LI fixes intend and timing.
- All 60 suites have the same exit codes as in the fifth audit. `t_harm.js` fails as before, with the known `TypeError ... 'table'`.
- `t_lastenc.js` passes 155 of 155 in 13 zones from UTC−12 to UTC+14.

I found 3 new issues, all low. None changes a last-encounter date on data a hospital export would plausibly contain, and none loses data. Every row they touch is counted in the Summary and named in a note.

## LI-1 to LI-3

| ID | Status | Evidence |
|---|---|---|
| LI-1: time-range forms converted as zones | **Fixed** | Details below. "22:00-0100" stays converted under the rule the author chose and documented; see LJ-3. |
| LI-2: ambiguous count included unreadable rows; the note said "read" | **Fixed** | Details below. |
| LI-3: anchor label, repeated explanation, YYYYDDMM hint | **Fixed** | Details below. |

### LI-1

Evidence: `rerun/fixes4/i1_zone_vs5.out` (4 zones), `rerun/fixes4/i8_digits.out` and `j1_*`.

Every LI-1 example is now read as written and counted as ambiguous, with tz=0, in UTC, New York, Tokyo and Kolkata:
- "03/14/2025 9:00AM-10:00", "9:00 AM-10:00" and "2025-03-14 9:00a.m.-10:00"
- "03/14/2025 11:00PM-11:30"
- "2025-03-14 09:00-1000"
- "2025-03-14 22:00+2" and "10:00+1"
- "20250314 0900-1000", "20250314 09-10", "20250314 1200-1300" and "20250314 12-13"
- "03/14/2025 8:00AM-5" and "8:00AM-5:00"

`i8` shows "20250314 0800-1700" and "08-17" move from "bad zone" to "ambiguous". Both are still read on the written day.

Real zones still convert in all 6 zones:
- "+05:30", "+0530"
- "23:30-0500"
- `T` forms, seconds, a space before the offset
- Z, UTC, GMT-5
- HL7 with no space ("20250314233000-0500")
- "11:30 PM -05:00" and "11:30:00PM-05:00"

"2025-03-14 22:00-0100" is still converted and counted as a zone. It was listed in LI-1, but the chosen rule ("a 4-digit -hhmm that can't be a later time that day is a zone") keeps it a zone on purpose, and the README says so. See LJ-3.

### LI-2

Evidence: `j2_notes.out` b, c and j, and `rerun/fixes4/i2_notes.out` b.

| Case | Result |
|---|---|
| (b) "09:00-10:00", "2025-02-30 10:00-11:00", "9999-12-31 10:00-11:00", "2026-12-25 10:00-11:00" | ambiguous = 3 (was 4), Unreadable = 1 |
| (c) only unreadable ambiguous rows | count 0, no note |
| (j) unreadable ambiguous anchor | not counted |

The note now reads: "TAL took the day as written, then checked them like any other date." That is true for the year-9999 and future rows, which are then removed.

### LI-3

Evidence: `j2_notes.out` f–i and l, `rerun/fixes4/i2_notes.out`, `rerun/fixes4/i4_page.out` (saved `.xlsx`) and `rerun/fixes3/h3_notes.out`.
- Both tables now use the label "… with a time then -hh:mm, a range or a zone (read as written)".
- The explanation appears once: "2 encounter dates and 1 anchor date have …" and "1 encounter date and 2 anchor dates have …". The verb follows the total ("1 anchor date has").
- Under YYYYDDMM, "20250314T23:30-05:00", "20250314 23:30-05:00", "20250314 23:30+05:30" and "20250314 09:00-10:00" all give the YYYYMMDD hint (4 of 4 in `j2` l). `i1` [ydm] rows now show `only8`.

### The new tests assert

Running the new `t_lastenc.js` against the pre-round `tools-a.js` gives 148 passed and 7 failed (`j6_planted.out`). The failures are:
- the LI-1 range table
- LI-2
- the three LI-3 checks
- the changed LH-1 rows

## Earlier probes rerun: differences from the fifth audit's saved outputs

I used the same "pre" folders as the fifth audit, and the "pre" columns match the saved ones.

**Identical:**
- First audit: `p1_parse`, `p3_today`, `p5_pipeline`, `p8_misc`, `p9_ydm_reread`
- Fixes audit: `f1_parse`, `f1_tz` (5 zones), `f2_compare_pre`, `f3_engine`, `f4_othertool`, `f5_guess`, `f6_xlsx`, `f9_misc` (rerun in the same 3 zones as saved), `f10_in8`
- Fixes2 audit: `g2_guess`, `g3_misc`, `g4_xlsx`, `g6_statsexport`, `g7_compact_zone`, `g8_in8_note`
- Fixes3 audit: `h4_xlsx`, `h7_counts` (every "counts add up" check still true), `h8_hl7_only8`
- Fixes4 audit: `i5_pipeline`, and `i7_ws_fuzz` (UTC section identical; current vs pre-round code: 0 of 851 changed in UTC and Tokyo)
- `f7_saved_xlsx`: identical when dumped with the original `fixes-audit/xlsx_dump.py` (`f7_saved_xlsx_dump.out`)

**Changed, all intended by LI-1/2/3:**

| Probe | Change | Cause |
|---|---|---|
| `p2_counts` | Anchor Summary key renamed | LI-3 |
| `h3_notes` | Anchor ambiguous row now shown, because the probe's filter matches the new label | LI-3 |
| `i2_notes` | New note wording. (b) 4 → 3. (g) "9:00AM-10:00": tz 5 → 4, ambiguous 1 → 2 | LI-1, LI-2, LI-3 |
| `i4_page` | MRN 5 "03/14/2025 11:30PM-05:00": 2025-03-15 → 2025-03-14 (ambiguous, by the user's rule). Saved .xlsx Summary has the new label. Page errors 0 | LI-1, LI-3 |
| `h9_lh1` | C "03/14/2025 11:30PM-05:00": 03-15 → 03-14; tz count 4 → 3 in UTC, New York and Tokyo | LI-1 |
| `g1_zone` | "03/14/2025 10:42 AM-2" no longer converted | LI-1 |
| `h1_zone` | Same kind of change as g1 | LI-1 |
| `i1_zone` | 19 values changed (list above); "14/Mar/2025 09:00-10:00" and similar were unreadable and are now read on the written day | LI-1 restructure |
| `i3_large` | "US + 11:30PM-05:00" 1M rows: tz → ambiguous. "amb anchor undefined" only because the probe looks up the old label | LI-1, LI-3 |
| `i8_digits` | HL7 space ranges now ambiguous | LI-1 |
| `p4`, `p6`, `f7_page`, `f8`, `g5`, `h5`, `h6` | Timings or heap only | — |

These reruns ran alongside the test suites, so their timings are about 10–20% high. `j4` below was run alone.

Every change listed is one of these:
- converted → read as written and counted
- not-a-real-zone → ambiguous (still read as written)
- unreadable → read on the written day

No value moved from ambiguous to converted. No value moved from readable to unreadable.

## Time-range vs time-zone matrix (`j1`)

The matrix has 978 values, all written on 2025-03-14, run in UTC, America/New_York, Asia/Kolkata, Pacific/Honolulu, Asia/Tokyo and Pacific/Kiritimati. The values are:
- 4 start times (01:30, 09:00, 14:00, 23:30)
- times 18 tokens: -1, -5, -05, -10, -05:00, -10:00, -0500, -1000, -0100, -1500, +2, +5, +05, +05:30, +0530, +09:00, +0900, +14:00
- in 12 spellings: ISO with a space, ISO with `T`, a space before the offset, seconds, US with AM/PM (with and without a space), US 24h, "Mar 14, 2025", "14-Mar-2025", and HL7 with no space, with a space and with `T`
- plus 66 hand-written ranges and 54 hand-written zones (AM/PM at either or both ends, midnight-crossing ranges, `(EST)`, `[America/New_York]`, RFC 2822, fractions, UTC±, `+00`/`-00`)

Results:
- The classification is identical in all 6 zones.
- **0 rows move day without tz=1.**

Condensed results (full list in `j1_compact.out`):

| Spelling, straight after hh:mm | "-h", "-hh", "-hh:mm" | 4-digit "-hhmm" | "+h", "+hh" | "+hh:mm", "+hhmm" |
|---|---|---|---|---|
| ISO with space, US 24h, "Mar 14, 2025", "14-Mar-2025" | written, counted | converted if not a later time, else written and counted; over 14 h is "not a real zone" | written, counted | converted |
| US with AM/PM, with or without a space before AM/PM | written, counted | as above, with AM/PM read as 24h | written, counted | converted |
| `T`, seconds, or a space before the offset | converted | converted (over 14 h is "not a real zone") | converted | converted |
| HL7 with no space or with `T` ("-1"/"+2" one-digit: unreadable, as before) | converted | converted | converted ("+hh") | converted |
| HL7 with a space ("20250314 hhmm-…") | written and counted if a later time, else converted | same | converted | converted |

Is each result right or defensible?

**Read as written and counted (defensible, by design):**
- Every range where the end is plainly a later time the same day, in every spelling without `T`, seconds or a space: 31 of 66 hand ranges plus every class "E" cell.
- "-05:00" after a time, with or without AM/PM: the user's rule.
- "+h"/"+hh" (see LJ-1).
- An early time with "-hhmm" ("2025-03-14 01:00-0500", "07:00-0800"). This could be the military-time range "0700-0800", so ambiguous is fair.

**Read as written, no flag (correct):**
- Ranges with AM/PM on the end time ("9:00 AM-10:00 AM", "9:00-10:00 AM", "11:00 PM-12:30 AM")
- Ranges with spaces ("09:00 - 10:00")
- Ranges with seconds ("10:00:00-11:00:00")
- Compact ranges without a colon ("0900-1000", "9 AM-10 AM")

These are unchanged from before.

**Converted, and plainly a zone (correct):** every `T`, seconds, spaced, Z/UTC/GMT, "+hh:mm", RFC 2822 and HL7 form, and "23:30-0500".

**Converted, but could also be a range (counted as tz; see LJ-3):**
- 4-digit ends that are not later than the start: overnight ranges "2025-03-14 20:00-0800", "22:00-0100", "22:00-0200", "23:00-0100", "03/14/2025 10:00PM-0200", "20250314 2300-0100"
- Equal or near-equal times: "10:00-1000", "10:00-0959", "03/14/2025 12:00PM-1200", "1:00PM-1300", "20250314 1200-1200"
- "2:00PM-0300" and "11:00PM-1130"

Each of these is also a valid offset (−08:00, −01:00, −10:00 and so on), so converting is defensible, and the README states the rule. Day moves: "20:00-0800" gives 03-15 in UTC, New York and Tokyo, and "22:00-0100" gives 03-15 in Tokyo.

**Not converted, and plainly a zone:**
- "2025-03-14 23:30 EST", "23:30:00 EDT" and "…T23:30-05:00[America/New_York]" are read as written with no count. This is unchanged, and the README says zone names are not converted.
- "20250314 013000-0500" and "20250314 0100-0500": see LJ-2.
- "+05", "+09": see LJ-1.

## New findings

| ID | Sev. | One line | Fix |
|---|---|---|---|
| LJ-1 | low | "+hh" with two digits straight after a time ("2025-03-14 23:30+05", "+09") is now read as written, though "+" can't start a range. The note and label call it "a dash" / "-hh:mm". | Treat zero-padded "+hh" (00–14) as a zone and keep only one-digit "+h" open, or word the note "a dash or plus sign". |
| LJ-2 | low | HL7 with a space and seconds ("20250314 013000-0500") is read as written. The same time with seconds in ISO ("2025-03-14 01:30:00-0500") is converted. The README says any offset after seconds is converted. | In the HL7 check, skip the range test when seconds are present (`m[4] == null &&`). |
| LJ-3 | low | Overnight or equal-time ranges with a 4-digit end ("20:00-0800", "22:00-0100", "10:00PM-0200") are converted as zones, so the day can move. They are counted, and the README states the rule. | Accept as documented. Optionally add "(like 22:00-0100, which could also be an overnight range)" to the time-zone note. |

### LJ-1 (low): "+hh" after a time is now ambiguous, and the note says "dash"

**Reproduce** (`j2_notes.out` d; `rerun/fixes4/i1_zone_vs5.out`):
- "2025-03-14 23:30+05" was 2025-03-14 18:30, tz=1.
- It is now 2025-03-14 23:30, ambiguous=1.
- In Tokyo, the converted value was 2025-03-15. The written day is kept now.

The note for it says the date "has a time followed by a dash and another time or offset … which could be a time range". The Summary label is "… with a time then -hh:mm …".

**Why it matters:**
- This reverses part of LH-1, where "23:30+05" and "+5" were converted.
- LI-1 states the reversal ("Short +h/+hh straight after a time is ambiguous"), so it is intended.
- No range is written with "+", so the explanation does not fit these rows.

**Why low:** "+hh" without minutes and without seconds is rare in exports. ISO dates with `T`, seconds or a space still convert, and the row is counted.

**File:** `tools-a.js:487` (`/^\+\d{1,2}:?\d{2}$/` requires minutes), `tools-a.js:639` (note), `tools-a.js:625` (label).

**Fix:** Accept "+hh" with two digits as a zone and keep "+h" with one digit ("22:00+2") open. Or keep the rule and change the wording to "a dash or plus sign" and "-hh:mm or +hh".

### LJ-2 (low): HL7 with a space and seconds is treated as a possible range

**Reproduce** (`j1_all_Pacific_Honolulu.out`):

| Input | Before | Now | Note |
|---|---|---|---|
| "20250314 013000-0500" | 2025-03-13 20:30, tz | 2025-03-14 01:30, ambiguous | New York: 02:30 tz → 01:30 ambiguous |
| "20250314013000-0500" (no space) | | converted | |
| "2025-03-14 01:30:00-0500" | | converted | the seconds rule |

**File:** `tools-a.js:464`. The range test uses only `h` and `mi` and ignores `m[4]`. In the zone branch, seconds always make a zone (`tools-a.js:486`).

**Why low:** a space inside an HL7 value is non-standard, and only early-morning times with a later offset hour are affected. The row is counted and named. The README's "any offset … after seconds" claim is not quite true for this form.

**Fix:** `if (/^\d{8}\s/.test(s) && m[4] == null && m[5][0] === '-' && leLater(...))`.

### LJ-3 (low, accept as documented): overnight and equal-time ranges with a 4-digit end are converted

**Reproduce** (`j1`, hand ranges; `j3_lelater.out`):

| Input | UTC | Honolulu / Tokyo |
|---|---|---|
| "2025-03-14 20:00-0800" | 2025-03-15 04:00, tz | |
| "2025-03-14 22:00-0100" | | Tokyo 03-15 |
| "03/14/2025 12:00PM-1200" | 2025-03-15, tz | |
| "03/14/2025 1:00PM-1300" | 2025-03-15 02:00, tz (−13:00 is not a real zone but is within 14 h) | |
| "2025-03-14 10:00-1000" | | Honolulu-style −10:00, converted |

**File:** `tools-a.js:487` (`!leLater(...)`) and `:441`.

**Why low:** each value is also a valid offset form, so this can't be decided from the text. The rows are counted as time zones and named in the time-zone note. The README says a 4-digit "-hhmm" converts "when it can't be a later time that day".

**Fix:** none needed. Optionally mention overnight ranges in the time-zone note.

## Other checks

**`leLater` edge cases** (`j3_lelater.out`, UTC and Kiritimati):

| Edge | Result |
|---|---|
| Midnight | "00:00-0000" zone (no shift); "00:00-0001" ambiguous; "00:00-2359" ambiguous; "00:00-2400" not a real zone |
| 24:00 start | "24:00-0100" unreadable |
| "-0060", "-1060" | not a real zone |
| 12 AM and PM | "12:00AM-0001" ambiguous; "12:30AM-0100" ambiguous (12 AM = 0); "12:00PM-1201" ambiguous; "12:30PM-0100" zone |
| a.m. and p.m. | "1:00 p.m.-1400" ambiguous; "12:00 a.m.-0500" ambiguous |
| Equal times | zone ("10:00-1000", "20250314 1000-1000", "20250314 10-10") |
| HL7 hour only | "20250314 10-11" ambiguous; "20250314 23-00" zone; "20250314 00-23" ambiguous |

No row moves day without a count.

**Counts add up** in all 15 `j2` scenarios and all 16 `h7` checks (UTC and Tokyo):
- rows read = used + every reason
- removed sheet = reasons
- cleaned = rows read

**Summary rows:**

| Mode | Rows |
|---|---|
| "Before today" | 19 (no anchor rows, even with an anchor table given) |
| Anchor | 34 |

Plurals ("1 anchor date has", "2 encounter dates and 1 anchor date have", "it"/"them") are right.

**Anchor-day rule with ambiguous dates** (`j2` n, "does not count"): the encounter on the anchor's written day is removed as "On the anchor day". The day before is used.

**Big files** (`j4_large.out`, run alone):

| Case | Now | Pre-round |
|---|---|---|
| 1M "11:30PM-05:00" | 4.9 s | 5.4 s |
| 1M "01:30-0500" | 4.7 s | 4.5 s |
| 1M "23:30-0500" | 5.4 s | 4.4 s |
| 1M "9:00AM-1000" | 4.8 s | 5.1 s |
| 1M HL7 space range | 3.4 s | 3.7 s |
| 1M "+05" | 4.4 s | 5.1 s |
| 1M with 6 mixed forms | 5.2 s | 4.0 s |
| One MRN with 300k rows, anchor mode (two forms) | 0.9–1.0 s | |

Counts are exact. The mixed file gives 333,334 tz, 500,000 ambiguous and 0 unreadable.

**Page (jsdom):**
- `i4_page`, `p6_page`, `f7_page`: both modes run, the ambiguous note shows on the page, and "Save all as .xlsx" writes the new labels. Page errors 0.
- `t_lastenc_ui`: 19 of 19 in New York, Tokyo and Kiritimati.

**Pipeline:** `i5_pipeline` and `p5_pipeline` are unchanged (lastenc → Sheet merger → Time-to-event).

**Other tools:**
- `leParse` is used only by lastenc.
- `RT.date` results are unchanged (the `i1` RT.date column).
- `f3_engine` and `f4_othertool` are unchanged.
- Every other suite passes as before.

**README:** the time-zone line matches the behaviour, except the LJ-1 wording and the LJ-2 HL7-with-seconds case. The test count (155) is right.

**Backup:** `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes5.html` exists and equals the pre-round build.

## Test results

Run in `/tmp/audit6-suites` (fresh copy) with `NODE_PATH` pointing at jsdom 31.3.0.

All 60 suites have the same exit code as in the fifth audit (`diff` of name and rc: identical). Per-suite lines are in `fixes5-audit/suites.out`.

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
| **t_lastenc** | **155 passed, 0 failed** |
| t_lastenc_ui | 19 passed, 0 failed, errors 0 |
| t_list, t_nav | rc 0 |
| t_merge / t_mergeui | 63 / 5 passed, 0 failed |
| t_perf | ok=true |
| t_quant | 25 of 25 |
| t_risk | 26 passed, 0 failed |
| t_run | fails 0 |
| t_shared | 73 passed, 0 failed |
| t_tools | 257 passed, 0 failed |
| t_ui | 30 tile clicks, 0 wrong, 0 errors |
| ala/t_ala_* (22 suites) | all rc 0, 0 failed: audit2 175, audit3 94, export 147, extract 112, ingest 126, longit 76, p5fix 80, p7f2 70, p7f2_page 14, p7fa 72, p7fa_page 19, p7fix 47, p7med 78, posttx 128, review 79, ui 80, ui5 52, ui5fix 32, ui6 52, ui6fix 22, ui6fix2 22, valid 85 |

`t_lastenc.js` gives 155 passed and 0 failed in all 13 zones (`t_lastenc_tz.out`):
- UTC
- America/New_York, America/St_Johns
- Asia/Kolkata, Asia/Tokyo
- Pacific/Honolulu, Pacific/Kiritimati, Pacific/Auckland, Pacific/Fiji, Pacific/Tongatapu, Pacific/Pago_Pago
- Etc/GMT+12, Etc/GMT-14
