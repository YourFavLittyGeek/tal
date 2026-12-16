# Tool 4 audit: Time-varying splitter

Date: Dec 16, 2026. This audit is read-only: no code or tests were changed. All data is made up.
- Repro script: `tool-audits/04-time-varying-splitter-repro.js` (run `node 04-time-varying-splitter-repro.js <path to source/app>`).
- Output: `test-results/04-time-varying-splitter-repro.txt`.
- Check numbers below (#1–#13) refer to that script.

## 1. Purpose
The tool splits each patient's follow-up into periods with and without an exposure. Each row is one period: MRN, Start (days), Stop (days), Exposed, Event. The output is in counting-process form for a Cox model with a time-varying exposure.
- Inputs: a cohort (one row per patient: ID, follow-up start, follow-up end, event) and an exposure table (ID, start, optional stop).
- Option: copy the other cohort columns onto every period.

## 2. Files and lines
| File | Lines | What |
|---|---|---|
| `source/app/tools-a.js` | 288–318 | The whole tool |
| `tools-a.js` | 292–295 | Settings and their column guesses (event guess `/^event\|outcome\|status/i`) |
| `tools-a.js` | 298 | Exposure rows grouped by `RT.mrn` (engine `normMrn`) |
| `tools-a.js` | 303 | Patient skipped if start or end is unreadable or end ≤ start |
| `tools-a.js` | 304 | Event = `RT.truthy(v) === true` or number 1 |
| `tools-a.js` | 305 | Exposure intervals: unreadable start dropped; unreadable or blank stop = "still on"; clipped to follow-up |
| `tools-a.js` | 306–313 | Merge overlaps, cut points, one row per period; event only on the last period |
| `tools-a.js` | 315–316 | Output columns, tiles, one note |
| `source/app/core.js` | 38, 39, 40–46, 126 | `RT.days` (whole days), `RT.mrn`, `RT.truthy`, guessed-column swap for a missing saved column |
| `source/app/engine.js` | 237 | `normMrn` (drops leading zeros) |
| `source/app/app.js` | 277 | Sample: Cohort + Medications |
| Tests | `t_run.js` (smoke only), `t_merge.js:79–80` (checks the column swap still happens) | No result checks |

## 3. Overall assessment
The core splitting is sound for clean data. Overlapping exposures are merged, exposure before the index date is clipped to day 0, exposure after the end is dropped, a blank stop means still on, and the event is put on the last period.

Most problems are at the edges. Several inputs are silently turned into wrong person-time or wrong events:
- the event column the tool guesses
- event codes such as 2
- IDs with leading zeros
- blank IDs
- repeated cohort rows
- unreadable stop dates
- same-day follow-up

None of these change the source tables. The risk is to the Cox model fed by the output.

## 4. Confirmed defects

### S1. Sample guesses "Smoking status" as the event column, giving 0 events (High)
- Where: `tools-a.js:293`, where the guess `/^event|outcome|status/i` matches "Smoking status".
- Repro (#1): on the sample, the event column is "Smoking status". The output has 0 events across 35 patients, and no message.
- The same happens on any real table with a "status" column before the true outcome.
- Fix:
  - Don't guess the event column; require it, like the other settings.
  - Check that the chosen column holds only recognised values (see S2). Stop or warn when it doesn't.

### S2. Event codes: 2 counts as an event; "Died" and blank silently become censored (High)
- Where: `tools-a.js:304` (`RT.truthy` treats any non-zero number as true).
- Repro (#8): event values 2, "Died", blank and "Yes" give 1, 0, 0, 1.
- A competing-risk code 2 (for example, death from another cause) becomes the main event. Unrecognised text and blanks are censored without a count.
- Fix:
  - Accept only 1/0 and yes/no style values.
  - Count and list rows with other values. Leave them out, or stop, with a message.
  - Possibly add a setting naming the event value (for example, 1) for competing-risk data. This needs your decision.

### S3. IDs lose leading zeros, so exposures attach to the wrong patient (High)
- Where: `tools-a.js:298, 305` with `RT.mrn` → `engine.js:237`.
- Repro (#2): an exposure for "00123" is applied to cohort patient "123".
- This breaks your rule 1 ("00123" and "123" are different identifiers).
- Fix: use the merger's exact ID rule (trim only; zeros and case kept; `123.0` = `123`).

### S4. Blank cohort IDs pick up blank-ID exposure rows (High)
- Where: `tools-a.js:298, 305`.
- Repro (#3): two cohort rows with no ID both receive the exposure of an exposure row with no ID. The tile shows 2 exposed patients.
- Fix:
  - A blank ID never matches.
  - Count blank-ID rows in both tables.
  - List cohort rows with a blank ID, or leave them out with a count. This needs your decision; left out is the cautious default.

### S5. A repeated cohort ID doubles person-time and events (High)
- Where: `tools-a.js:302` (loops over cohort rows, not over patients).
- Repro (#4): the same patient on two rows gives two full sets of periods and two events. The tile counts 2 patients.
- Fix: detect repeated IDs. Stop with a list of them, or use only the first row and say so. This needs your decision; stopping is the cautious default.

### S6. An unreadable stop date is treated as "still on" until the end of follow-up (High)
- Where: `tools-a.js:305` (`RT.date` returns null for "unknown", the same as for a blank).
- Repro (#5): stop date "unknown" gives exposure from day 31 to day 365.
- Fix:
  - Only a blank stop means still on.
  - An unreadable stop is counted and listed, and that row is left out (cautious default) or flagged.

### S7. Exposure rows are dropped without a count (Moderate)
- Where: `tools-a.js:305` (`filter`).
- Repro (#6): three kinds of rows vanish with no tile or note:
  - an unreadable start
  - a stop before the start
  - an exposure ID not in the cohort
- Fix: add counts and an extra sheet "Exposure rows not used" with the reason for each row.

### S8. Same-day follow-up: the patient is counted but gets no rows, and the event is lost (Moderate)
- Where: `tools-a.js:303–309`.
- Repro (#7): start "2024-01-05 08:00", end "2024-01-05 20:00", event 1. It passes the end-after-start check, but whole-day time is 0, so 0 periods are written. The tile still counts 1 patient.
- An event on day 0 is common in some designs, such as in-hospital death on the index day.
- Fix:
  - Count these patients.
  - Either write a period of 0 to 0.5 days (a common convention) or leave them out with a note. This needs your decision.

### S9. A saved column that is missing is silently replaced by a guess (Moderate)
- Where: `core.js:126`.
- Repro (#9): a saved end column "End" that is missing is replaced by "Last visit".
- Fix: give this tool the same `strictCols` safeguard as the merger and Version diff. This is a tool-only change; other tools are unaffected.

### S10. Output column names can clash (Low)
- Where: `tools-a.js:315`.
- Repro (#10): a cohort column named "Exposed" gives two "Exposed" columns.
- Fix: make names unique with `RT.uniq`, as the merger does.

### S11. Only a generic note; no record of choices or exclusions (Low)
- Where: `tools-a.js:316`.
- The report doesn't say:
  - which columns were used
  - how many exposure rows were merged or clipped
  - how many patients had exposure before day 0
  - the day convention
- Fix: add these to the notes and log, so a methods paragraph can be written from the output.

## 5. Potential risks (not confirmed defects)
- R1. **Stop day convention:** the stop date is treated as the first unexposed day.
  - Repro (#11): an exposure 1 May to 2 May gives one exposed day (121–122). An exposure that starts and stops on the same day gives no exposed time and is dropped.
  - Medication stop dates usually mean the last day on the drug. If so, every exposure is one day short.
  - This is a scientific choice; it needs your decision.
- R2. **Exposure starting on the event day** is not counted as exposed (#12). That is usually right (exposure must come before the event), but it should be stated.
- R3. **No drug filter:** the sample uses every medication (aspirin, statins, anticoagulants) as one exposure, so 35 of 35 patients are exposed. The tool expects a pre-filtered exposure table, but nothing says so.
- R4. **No lag, grace period or "ever exposed" mode.** Common in pharmacoepidemiology; not a defect, but worth knowing.
- R5. **The event time is the follow-up end date.** If a separate event date exists (for example, the sample's Death Date), it is not used.
- R6. **Time is in whole days** (`RT.days` rounds to days). This is fine for most designs; times within a day are lost.
- R7. **Speed:** 50,000 patients × 4 exposure rows takes about 0.6 s (#13). No concern.

## 6. Scientific validity
The method (merge overlaps, split at exposure changes, event on the last period) matches the standard counting-process setup and avoids immortal time bias. S1, S2, S3, S5 and S6 can change hazard ratios without any warning. R1 and S8 are conventions that should be chosen deliberately and stated in methods.

## 7. Data integrity
Source tables are never changed. The risk is wrong person-time and events in the output (S1–S8). No data leaves the browser.

## 8. Usability
- The guessed event column is wrong on the sample (S1).
- Dropped and skipped rows are counted only for patients with bad dates, and the skipped patients aren't listed.
- No sheet shows excluded exposure rows (S7).

## 9. Pipeline integration
- The step works with `@prev` as the cohort.
- A missing saved column is swapped silently (S9).
- The output is the period table, which is right for a final step or for Stats-ready export.

## 10. Test coverage
- Only a smoke run (`t_run.js`), plus `t_merge.js:79–80`, which checks that the guessed-column swap still happens and would need updating with S9.
- Proposed: `t_tvsplit.js`, with one check per confirmed defect, plus clean-data checks (overlaps merged, clipping, blank stop, event on last period) and a page check.

## 11. Proposed repair order
1. S1, S2 (event column and values).
2. S3, S4, S5 (IDs: exact rule, blank IDs, repeated cohort IDs).
3. S6, S7, S8 (stop dates, dropped rows, same-day follow-up).
4. S9, S10, S11.
5. Tests, rebuild, page update.

## 12. Compatibility effects
- On clean data with 1/0 events and IDs without leading zeros, results stay the same.
- Saved pipelines whose event column was guessed would need it chosen.
- Data with event code 2, blank events or unreadable stops would change. That is the point of the fix.
- The `t_merge.js` check that the splitter still swaps a missing column would be updated.

## 13. Questions for you
- Q1. Stop date: last day exposed (add one day) or first day off the drug (as now)?
- Q2. Event values other than 1/0 or yes/no: stop the run, or leave those patients out with a list? Should you be able to name the event value (for example, 1 when 2 is a competing event)?
- Q3. Same-day follow-up: a 0 to 0.5 day period, or leave those patients out with a note?
- Q4. Repeated cohort IDs: stop with a list, or use the first row with a note?

## Recommendation
Fix S1 to S11 with the cautious defaults named above, and ask you Q1 to Q4. R1 matters most scientifically, because it shifts every exposure by one day.
