# Last encounter finder (`lastenc`): audit of the fixes for LJ-1 to LJ-3 (seventh audit)

Date: Dec 19, 2026. I am an independent auditor and did not write the tool or the fixes. I used made-up data only. Nothing under `source/`, `TAL-offline.html` or `README.md` was changed (checked with `diff -rq` and `cmp` at the end). Nothing was committed or pushed.

## Summary

**Ready to push, from my point of view.**

- LJ-1, LJ-2 and LJ-3 all work as described.
- Every earlier probe (first audit through sixth audit) gives the same result as in the sixth audit, apart from changes these three fixes intend, new Summary rows and labels, and timings.
- No time zone flipped between "converted" and "read as written" outside LJ-1 and LJ-2.
- No date moves to another day without being counted. I checked 1,458 matrix values in 10 zones (UTC−12 to UTC+14), plus every earlier probe.
- `t_lastenc.js` passes 163 of 163 in all 13 zones.
- All 60 suites have the same exit codes as in the sixth audit. `t_harm.js` fails as before, with the known `TypeError ... 'table'`.

I found 2 new issues, both low:
- **LK-1:** an HL7 value with a space and an overnight-style 4-digit offset is converted but not counted on the new LJ-3 row.
- **LK-2:** the LJ-3 note points anchor rows to the wrong sheet, and the rows it asks you to check are not marked.

Neither one gives a wrong last-encounter date beyond the documented rule, and neither loses data. Every affected row is still counted in the Summary's time-zone row.

## Setup

| Copy | What it is |
|---|---|
| `/tmp/audit7-app` | `source/app`, rebuilt with `python3 build.py`. Its `index.html` is byte-identical to `TAL-offline.html`. |
| `/tmp/audit7-pre6` | `source/app` with `work-lastenc/source-app-backup-before-fixes6/` (tools-a.js, t_lastenc.js) put back. This is the sixth audit's "current" code. Its build is byte-identical to `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes6.html`, and its files are identical to `/tmp/audit6-app`. |
| `/tmp/audit7-pre5`, `-pre4`, `-pre0` | Copies of the sixth audit's "pre" folders, so the saved "pre" columns can be compared. |
| `/tmp/audit7-run` | The current build with every earlier probe folder inside it. |
| `/tmp/audit7-suites` | A fresh copy for the full test run. |

This round changed only `tools-a.js` (lines 464, 487–488, 493–495, 543, 628 and 640–643), `t_lastenc.js` (155 → 163 checks) and the README time-zone line.

Probes and outputs are in `docs/lastenc/fixes6-audit/`.

**New probes:**
- `k1_matrix.js`: the j1 matrix plus 10 new tokens and the tz4 counter, 1,458 values. Output is in `k1/` (10 zones) and condensed in `k1_summary.out`.
- `k2_tz4.js`: run level. Covers the Summary rows, notes, plurals, whether counts add up, placeholders and both tables.
- `k3_page.js`: the page in jsdom. Covers both modes and Save all as .xlsx, plus the files `k3_*.xlsx`.
- `k4_large.js`: 1M rows and 300k rows.
- `k6_planted.out`: the new `t_lastenc.js` run against the pre-round code.

**Reruns:**
- `rerun/{first,fixes,fixes2,fixes3,fixes4,fixes5}` holds every earlier probe rerun on the current build. `rerun.sh` reruns them all.
- In `rerun/fixes4/`, `*_vs6.out` compares directly with the pre-round code.

**Tests:** `suites.out`, `t_lastenc_tz.out`, `t_lastenc_ui_tz.out`, `runall.sh` and `tz13.sh`.

## LJ-1 to LJ-3

| ID | Status | Evidence |
|---|---|---|
| LJ-1: two-digit "+hh" (+00 to +14) after a time is a zone; "+h" and "+15" to "+99" stay open; "dash or plus sign" wording | **Fixed** | Details below |
| LJ-2: HL7 with a space and seconds is a zone | **Fixed** | Details below |
| LJ-3: a 4-digit "-hhmm" that can't be a later time is converted and counted on its own Summary row, with a note | **Fixed**, with two low gaps (LK-1, LK-2) | Details below |

### LJ-1

Evidence: `k1/` and `k2_tz4.out` k and l, `rerun/fixes4/i1_zone_vs6.out` and `rerun/fixes5/j1_vs6_*.out`.

Converted now (straight after a time, in ISO with a space, US 24h, US with AM/PM, with or without a space before AM/PM, "Mar 14, 2025" and "14-Mar-2025"):

| Input | UTC result |
|---|---|
| "2025-03-14 23:30+05" | 2025-03-14 18:30, tz=1. In Kolkata and Tokyo it gives 2025-03-15, counted. |
| "03/14/2025 11:30PM+05" and "11:30 PM+05" | converted |
| "+00" | tz=1, no shift |
| "+09" | converted |
| "2025-03-14 01:30+14" | 2025-03-13 11:30, tz=1 |

Still read as written and counted as "range or zone" (ambZone):
- "22:00+2"
- "23:30+5" and "11:30PM+5"
- "+15" and "+99"

After seconds, a space or `T`, "+5" and "+05" are converted as before ("23:30 +5" and "23:30:00+05" give tz=1). In HL7 forms, "+15" and "+99" are "not a real time zone", as before.

The note now reads "… a dash or plus sign and another time or offset (like 09:00-10:00, 9:00 AM-05:00 or 22:00+2) …". The Summary label is "… with a time then -hh:mm or +h, a range or a zone (read as written)" in both tables.

### LJ-2

Evidence: `k2_tz4.out` m, `rerun/fixes5/j3_lelater.out` and `k1`.

| Input | Before | Now |
|---|---|---|
| "20250314 013000-0500" | 2025-03-14 01:30, ambZone | 2025-03-14 06:30, tz=1 |
| "20250314 233000-0500" | | 2025-03-15, tz |
| "20250314 120000-1300" | | 2025-03-15 01:00, tz (j3) |

"20250314 0130-0500", with no seconds and a later time, is still ambiguous, as intended. The README says "with a space after the date in compact form without seconds", which matches.

### LJ-3

Evidence: `k2_tz4.out` a–j, n and p, `k3_page.out`, `k1`, `k4_large.out` and `rerun/fixes5/j3_lelater.out`.

**Counted (tz4) only when the value is actually converted:**
- "23:30-0500", "20:00-0800", "11:30PM-0500" and "10:00PM-0200" give tz4=1.
- These give tz4=0, as they should:
  - "9999-12-31 23:30-0500", "1899-12-31 23:30-0500" and "1900-01-01 23:30-0500" (placeholders are not shifted)
  - "23:30-1500" (over 14 h, counted as badZone)
  - "23:30-0560" (minutes over 59, counted as badZone)
  - "23:30 -0500", "23:30:00-0500" and "T23:30-0500" (converted, tz only)
- In `k1`, 0 values have tz4 without being a converted "-hhmm" straight after hh:mm (T4-WRONG). 0 values are such a conversion without tz4 (T4-MISSING). This holds in all 10 zones.

**Both tables:**
- `k2` g gives encounter 2 and anchor 2.
- `k2` f gives anchor only: 1.
- `k2` e gives encounter only: 1.
- Today mode with an anchor table given adds no anchor rows (`k2` o).

**Summary rows:**
- "Before today" mode has 20 rows (was 19), with one tz4 row.
- Anchor mode has 36 rows (was 34), with encounter and anchor tz4 rows.
- tz4 is never more than tz.
- The rows are in the saved .xlsx (`k3_*.xlsx`).

**Note and plurals:**
- 1: "1 encounter date had … and was read as a time zone … check this row"
- 2: "… were … check these rows"
- 2 + 1: "2 encounter dates … 1 anchor date … check these rows"
- The page shows the note in both modes (`k3_page.out`, UTC and New York). Page errors: 0.

**New tests assert the fixes:** the new `t_lastenc.js` run against the pre-round code gives 154 passed and 9 failed (`k6_planted.out`). The failures are the LJ-1, LJ-2 and LJ-3 checks plus the zone table rows that changed.

## Earlier probes rerun: differences from the sixth audit's saved outputs

**Identical** (byte for byte):
- First audit: `p1_parse`, `p3_today`, `p5_pipeline`, `p9_ydm_reread`
- Fixes audit: `f1_parse`, `f1_tz` (5 zones), `f2_compare_pre`, `f3_engine`, `f4_othertool`, `f5_guess`, `f6_xlsx`, `f7_saved_xlsx`, `f9_misc` (3 zones), `f10_in8`
- Fixes2 audit: `g1_zone` (3 zones), `g2_guess`, `g3_misc`, `g4_xlsx`, `g6_statsexport`, `g7_compact_zone`, `g8_in8_note`
- Fixes3 audit: `h1_zone`, `h4_xlsx`, `h7_counts` (every "counts add up" check still true), `h8_hl7_only8`, `h9_lh1`
- Fixes4 audit: `i7_ws_fuzz` and `i7_ws_fuzz_vs5`; `i8_digits` and `i8_digits_vs5`
- Against the pre-round code, these show 0 changes:
  - `i7_ws_fuzz_vs6`: 851 values, UTC and Tokyo
  - `i8_digits_vs6`: 0 of 64 lines

**Changed:**

| Probe | Change | Cause |
|---|---|---|
| `p2_counts`, `h3_notes`, `i2_notes`, `i5_pipeline`, `j2_notes` | Ambiguous label renamed; new tz4 Summary row(s) with value 0; note says "dash or plus sign". With labels and wording normalized, `i2` and `h3` are identical. `j2` d ("23:30+05") goes from amb 1 to tz 1. | LJ-1 wording, LJ-3 row, LJ-1 |
| `i2_notes` (o) | The extra "23:30-0500" row now also gives the tz4 note | LJ-3 |
| `p8_misc` | Anchor Summary keys 34 → 36 | LJ-3 |
| `f7_saved_xlsx_dump`, `p6_page`, `f7_page`, `i4_page` | Summary has one more row; .xlsx about 200–400 bytes larger. Result rows are identical. The saved `i4` Summary counts are the same (2/1/3 and 2/0/1/1/3/1), with the new labels and tz4 rows at 0. | LJ-3, LJ-1 |
| `i1_zone`, `i1_zone_vs5`, `i1_zone_vs6` | Only "2025-03-14 23:30+05": amb → tz. Tokyo and Kolkata give 2025-03-15, counted. This is back to the fifth audit's result. | LJ-1 |
| `j1_all_*` (6 zones) | 28 values amb → tz (identical set in all 6 zones). There are 24 "+05" values in 6 spellings × 4 times, plus "01:00+05", "23:30+09" and "23:30+00" (hand-written), and "20250314 013000-0500". ZONE-WRITTEN flags 192 → 164. 0 MOVED-UNCOUNTED. | LJ-1, LJ-2 |
| `j3_lelater` | 4-digit conversions now show "tz,tz4" with the same date (10 values × 2 zones). "20250314 120000-1300" and "120030-1201" go from ambZone to tz (2025-03-15, counted). | LJ-3, LJ-2 |
| `j4_large` | "+05" 1M rows: tz 0 → 1M. "amb undefined" only because the probe looks up the old label. All tz counts are otherwise the same. | LJ-1, label |
| `i3_large` | "amb undefined" (old label in the probe); tz counts unchanged | label |
| `p4`, `f8`, `g5`, `h5`, `h6` | Timings or heap only | — |

Every change is one of these:
- a two-digit "+hh" (00–14) after a time, or HL7 with a space and seconds, moving from "read as written and counted" to "converted and counted"
- a tz4 counter added with the same date
- a renamed label or new row

No value moved from converted to read as written. No value became unreadable or readable. No day move is uncounted.

## Edge cases of the new rules (`k1`, 1,458 values, 10 zones; `k2`)

**Tokens added to the matrix:** "+00", "+14", "+15", "+99", "-0000", "+0000", "-1400", "-1401", "-0560" and "-2400", each after 4 times in 12 spellings.

**Classification is identical in all 10 zones:**
- UTC, America/New_York, America/St_Johns
- Asia/Kolkata, Asia/Tokyo
- Pacific/Honolulu, Pacific/Kiritimati, Pacific/Pago_Pago
- Etc/GMT+12, Etc/GMT-14

**Flags:**
- MOVED-UNCOUNTED: 0
- T4-WRONG: 0
- T4-MISSING: 0
- RANGE-CONVERTED: 10. These are the overnight and equal-time hand-written ranges ("22:00-0100", "20:00-0800", "10:00PM-0200", "10:00-1000" and so on). The author accepted them as LJ-3, and they now carry tz4.
- HL7SP-4DIGIT-CONVERTED-NO-T4: 17. See LK-1.

**Single tokens:**

| Input | Result |
|---|---|
| "+00" after a time | tz, no shift |
| "+14" after a time | converted (−14 h, e.g. 01:30 → previous day 11:30 UTC, counted) |
| "+15" after a time | ambZone |
| "+5" after AM/PM | ambZone |
| "+05" after AM/PM | tz |
| "+5" or "+05" after seconds or a space | tz |
| "-0000" | tz and tz4, no shift |
| "-1400" | tz4, converted |
| "-1401" after 01:30 | ambiguous (a later time) |
| "-1401" after 23:30 | badZone (over 14 h) |
| "-0560" | badZone |
| "-2400" | badZone |

**Counts add up** in all 16 `k2` scenarios, in UTC and Tokyo:
- rows read = used + reasons
- Removed rows sheet = reasons
- Cleaned encounters = rows read
- tz4 ≤ tz

The mixed anchor case (`k2` n) has a blank, an unreadable row, year 9999 with "-0500", tz4, "+05" and "+5".

**YYYYDDMM file:** "20251403 23:30-0500" gives tz4=1, read as 2025-03-14 (`k2` p).

**Big files** (`k4_large.out`, run alone in UTC; pre-round times in brackets):

| Case | Time | tz4 |
|---|---|---|
| 1M "23:30-0500" | 5.1 s (5.1) | 1,000,000 |
| 1M "20:00-0800" | 5.2 s (4.8) | 1,000,000 |
| 1M "11:30PM-0500" | 6.0 s (5.0) | 1,000,000 |
| 1M "+05" | 5.4 s (3.9; was the ambiguous path) | 0 (tz 1,000,000) |
| 1M HL7 with space and seconds | 4.2 s (2.8; was ambiguous) | 0 (tz 1,000,000) |
| 1M with 6 mixed forms | 4.4 s (4.5) | 166,667 (tz 500,001, amb 499,999, exact) |
| One MRN, 300k rows, anchor mode with tz4 in both tables | 1.1 s (1.1) | encounter 150,000, anchor 2 |

**Page (jsdom):**
- `k3_page` (UTC and New York): both modes run, the tz4 note and the "dash or plus sign" note show, and Save all as .xlsx holds 20 and 36 Summary rows with the new rows. Page errors: 0.
- The pipeline step runs.
- `t_lastenc_ui`: 19 of 19 in New York, Tokyo and Kiritimati.

**Other tools:**
- `leParse`, `leZone` and `leLater` are used only by lastenc (grep).
- `f3_engine`, `f4_othertool`, `f2_compare_pre`, `i7_ws_fuzz` (which includes the RT.date column) and `g6_statsexport` are identical.
- Every other suite has the same result.

## New findings

| ID | Sev. | One line | Fix |
|---|---|---|---|
| LK-1 | low | HL7 with a space and a 4-digit offset that can't be a later time ("20250314 2300-0100", "20250314 1200-1200", "20250314 2000-0800") is converted, so the day can move. It is counted only in the general time-zone row, not on the new LJ-3 row, and gets no overnight note. | In the HL7 branch, count tz4 the same way the other path does: when the value has a space, no seconds, a 4-digit "-hhmm" and is not later, and `leZone` raised tz. |
| LK-2 | low | The LJ-3 note says "check this row in Cleaned encounters" also for anchor dates, which are not in that sheet. Cleaned encounters also does not mark which rows were read through a 4-digit offset (Status says "Kept"). | Word it per table ("check these anchor dates in your anchor table"). Mark the rows in Status (e.g. "Kept (time zone from 4-digit offset)") or tell the user what to look for in "Date as written". Optionally add "(included in the time zone row)" to the tz4 label. |

### LK-1 (low): HL7 with a space and an overnight-style 4-digit offset is not on the LJ-3 row

**Reproduce** (`k2_tz4.out` i; `k1` flag HL7SP-4DIGIT-CONVERTED-NO-T4, 17 values, the same in all 10 zones):

| Input | UTC result | Counts |
|---|---|---|
| "20250314 2300-0100" | 2025-03-15 00:00 | tz=1, tz4=0 |
| "20250314 1200-1200" | 2025-03-15 00:00 | tz=1, tz4=0 |
| "20250314 2330-0500" | 2025-03-15 | tz=1, tz4=0 |

- Summary: "Dates with a time zone" = 3, the 4-digit row = 0.
- No "overnight time ranges" note appears.
- The same time in ISO ("2025-03-14 23:00-0100") gives tz4=1 and the note.

**Expected:** the same treatment as the non-HL7 form. The HL7-with-space form is already treated as range-capable when the end is later ("20250314 1200-1300" is ambiguous, LI-1). So the overnight shape "2300-0100" has exactly the ambiguity LJ-3 describes. The README says a 4-digit "-hhmm" straight after a time that can't be a later time is "counted on its own Summary row".

**File:** `tools-a.js:464–465`. The HL7 branch returns `leZone(startMs, m[5], opt)` without the `tz0`/`tz4` bookkeeping that lines 493–494 add on the other path.

**Why low:**
- A space inside an HL7 value is non-standard.
- The row is converted by a documented rule and is counted in the time-zone row and its note.
- Only the extra "check overnight ranges" hint is missing.

### LK-2 (low): the LJ-3 note points to the wrong sheet for anchors, and the rows are not marked

**Reproduce** (`k2_tz4.out` f). Encounter "2025-03-14", anchor "2025-03-20 20:00-0800", anchor mode, UTC:
- The anchor becomes 2025-03-21, counted.
- The note reads: "1 anchor date had a time followed straight away by a 4-digit offset (like 23:30-0500) and was read as a time zone. If your file writes overnight time ranges this way (like 20:00-0800), check this row in Cleaned encounters, since the day may have moved."
- Cleaned encounters holds only the encounter row, and no sheet lists anchor rows. `t_lastenc.js:203` asserts this wording ("check this row").
- For encounter rows (`k2` a and h, `k3_today.xlsx`), the rows are in Cleaned encounters but their Status is just "Kept" or the removal reason. With 1M rows, the user has to filter "Date as written" by hand.
- The tz4 row is a subset of the time-zone row above it, and the label does not say so. Counts are correct (tz4 ≤ tz). Only a reader adding rows could double count.

**File:** `tools-a.js:640` (note), `tools-a.js:577–590` (Status "Kept"), `tools-a.js:628` (label).

**Why low:** this is wording and polish only. Counts and dates are right.

## Observations (no ID)

- **"+15" to "+99" straight after a time** is counted with "a range or a zone (read as written)". The same token after `T`, seconds, a space or in HL7 is counted as "not a real time zone". Both are read as written, and this is the rule the author stated for LJ-1. The Summary label says "+h", while the README says "a '+hh' over 14". This is wording only.
- **"-0000"** (and "+00") is counted as a time zone, and "-0000" also as tz4, with "the day may have moved", but an offset of 0 can't move the day. This is harmless.
- **Trailing text (outside this round):** "2025-03-20 x" and "2025-03-20 Room 4" are read as 2025-03-20 by `leParse` and by the shared `RT.date`. The before-audit-fixes code (`/tmp/audit7-pre0`) does the same, so this is pre-existing in the shared reader and is not a regression.

## Test results

Run in `/tmp/audit7-suites` (fresh copy, build identical to `TAL-offline.html`) with `NODE_PATH=/tmp/jsdeps/node_modules` (jsdom 31.3.0).

All 60 suites (`t_*.js` and `ala/t_ala_*.js`) have the same exit code as in the sixth audit (`diff` of name and rc: identical). Per-suite lines are in `suites.out`.

| Suite | Result |
|---|---|
| t_harm.js | **fails as before**: `TypeError: Cannot read properties of undefined (reading 'table')` (known) |
| **t_lastenc** | **163 passed, 0 failed** |
| t_lastenc_ui | 19 passed, 0 failed, errors 0 (also in New York, Tokyo and Kiritimati) |
| All other t_*.js | rc 0, 0 failed (comorb, dates, dates_ui, deid, diff, diffui, dnd, harm2–10, harm10ui, lab, labfix, labsafe, labsafe_ui, labunits, labunits_step2, labunits_ui, list, merge, mergeui, nav, perf, quant, risk, run, shared, tools, ui) |
| ala/t_ala_* (22 suites) | all rc 0, 0 failed |

`t_lastenc.js` gives 163 passed and 0 failed in all 13 zones (`t_lastenc_tz.out`):
- UTC
- America/New_York, America/St_Johns
- Asia/Kolkata, Asia/Tokyo
- Pacific/Honolulu, Pacific/Kiritimati, Pacific/Auckland, Pacific/Fiji, Pacific/Tongatapu, Pacific/Pago_Pago
- Etc/GMT+12, Etc/GMT-14

## What was checked and is fine

- **The three fixes** do what the round describes. The new tests fail on the pre-round code: 9 failures, `k6_planted.out`.
- **No regression in any earlier probe:**
  - All differences are intended (LJ-1 and LJ-2 zones, the tz4 counter, labels) or timings.
  - The "pre" columns match the saved ones.
  - `i7_ws_fuzz_vs6` and `i8_digits_vs6` show 0 changes.
- **Time zone versus time range:**
  - Classification is identical in 10 zones from UTC−12 to UTC+14.
  - 0 day moves without a count.
  - 0 tz4 errors.
- **tz4** is counted only when a value is actually converted. Placeholders, over-14 and bad minutes are not counted. It is counted in both tables, on Summary rows in both modes, on the page and in the saved .xlsx.
- **Notes and plurals** are right, apart from LK-2's sheet name.
- **Big files:** 1M rows in 4–6 s with exact counts; one MRN with 300k rows in 1.1 s.
- **Unchanged:** the pipeline step, other tools and the README test count (163).
- **The README time-zone line** matches the behaviour, except that LK-1's HL7-with-space form is not on the separate row.
- **Backups:** `builds/TAL-offline-backup-2026-12-19-before-lastenc-fixes6.html` exists and equals the pre-round build. `work-lastenc/source-app-backup-before-fixes6/` holds the pre-round `tools-a.js` and `t_lastenc.js`.
