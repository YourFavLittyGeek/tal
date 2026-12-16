# Tool 5 audit: Index event finder

Date: Dec 16, 2026. This audit is read-only: no code or tests were changed. All data is made up.
- Repro script: `tool-audits/05-index-event-finder-repro.js`.
- Output: `test-results/05-index-event-finder-repro.txt`.
- Check numbers below (#1–#12) refer to that script.

## 1. Purpose
The tool finds each patient's first (or last) qualifying event in a long table of events (diagnoses, orders, fills). It can match codes by prefix, text, or a pattern. Options:
- an "N events within W days" confirmation rule
- a date range

The output is one row per patient: ID, index date, matched value, event count, first and last qualifying dates. It is meant to feed later steps as the anchor date.

## 2. Files and lines
| File | Lines | What |
|---|---|---|
| `source/app/tools-a.js` | 321–353 | The whole tool |
| `tools-a.js` | 334 | Terms: `RT.codeList` for codes; lines/commas for text |
| `tools-a.js` | 336–337 | Matching (code prefix, text contains, regex) |
| `tools-a.js` | 339 | Events grouped by `RT.mrn`; unreadable dates counted |
| `tools-a.js` | 340–346 | N-events-within-W rule and first/last choice |
| `tools-a.js` | 342 | Blank ID skipped (`if (!m) continue`) |
| `tools-a.js` | 347, 350–351 | Output and tiles |
| `source/app/core.js` | 187–198 | `RT.codeList`, `RT.codeNorm`, `RT.codeHit` |
| `core.js` | 126 | Missing saved column swapped for a guess |
| `engine.js` | 237 | `normMrn` (drops leading zeros) |
| Tests | `t_run.js` smoke only | No result checks |

## 3. Overall assessment
Simple cases work: code prefixes, dotted and lower-case codes, ranges such as I60–I69 and I63.0–I63.9, date limits, and the first event. On the sample it finds 12 of 36 patients with I63, I61 or I60.

The main risks are:
- code ranges that silently match nothing
- the two-event rule counting same-day duplicates
- leading zeros merging patients (and stripping zeros from the output ID)
- a crash on a non-whole event count

## 4. Confirmed defects

### I1. Code ranges it can't expand silently match nothing (High)
- Where: `core.js:187–196` (unmatched ranges are kept as literal text).
- Repro (#1): these ranges are kept as text and match no code:
  - "A00-B99", a range across letters (a common ICD chapter range)
  - "C7A-C7B"
  - "I1-I15", where the two ends have different numbers of digits

  With A00-B99, A41.9 and B20 are not found, and nothing says the range wasn't understood.
- Fix:
  - Expand ranges across letters and of mixed length properly.
  - Otherwise stop with "Range X could not be read; type it another way".
  - Show the expanded list in the report.

### I2. The two-event rule counts two codes on the same day (High)
- Where: `tools-a.js:345`.
- Repro (#3): two identical I63.9 rows on one day meet "2 events within 365 days".
- Confirmation rules for registry and claims data usually need separate dates (separate encounters).
- Fix: count distinct days by default, with an option to count rows. This needs your decision; distinct days is the cautious default.

### I3. Leading zeros merge patients, and the output ID loses its zeros (High)
- Where: `tools-a.js:339, 347` with `RT.mrn`.
- Repro (#2): "00123" and "123" become one patient "123", with an index date taken from the other ID's event.
- The output ID "123" then won't match "00123" in the Sheet merger, which now keeps zeros.
- Fix: use the exact ID rule (trim only; zeros and case kept; `123.0` = `123`), and output the original ID.

### I4. A non-whole "events needed" crashes the run (Moderate)
- Where: `tools-a.js:340, 345`.
- Repro (#6): an "events needed" value of 2.5 gives `Cannot read properties of undefined (reading 'd')`.
- Fix: require a whole number of 1 or more, with a clear message.

### I5. "Last qualifying date" with the two-event rule returns an earlier date (Moderate)
- Where: `tools-a.js:345` (picks the start of the last qualifying window).
- Repro (#4): events on Jan 1, Feb 1 and Mar 1 with 2 needed and "last" chosen give Feb 1, although the last qualifying date is Mar 1.
- Fix: decide what "last" means with the rule; I suggest the last event of the last qualifying window. Relabel the setting either way.

### I6. A blank "within" silently means same day only (Low)
- Where: `tools-a.js:340` (`+P.within || 0`).
- Repro (#5): two events a day apart with "within" left blank give no index date.
- Fix: a blank falls back to 365 with a note, or stops with a message.

### I7. A bad pattern shows a raw error (Low)
- Where: `tools-a.js:336`.
- Repro (#7): `Invalid regular expression: /I63(/i: Unterminated group`.
- Fix: catch it and name the bad line in plain words.

### I8. Blank IDs are dropped without a count, but still counted as matching events (Low)
- Where: `tools-a.js:342, 351`.
- Repro (#9): "matching events" shows 2, but only 1 patient row comes out, and nothing mentions the blank ID.
- Fix: add a tile and a note for matches with a blank ID.

### I9. A saved column that is missing is swapped for a guess (Moderate)
- Where: `core.js:126`.
- Repro (#10): a saved "Date" column that is missing becomes "Event time".
- Fix: the same tool-only `strictCols` safeguard as the merger and Version diff.

## 5. Potential risks (not confirmed defects)
- R1. **Codes inside text are missed in code mode** (#8): "Stroke (I63.9)" is not found. That's right for a code column, but a text column chosen by mistake gives silent zeros. A note could show how many values in the column look like codes.
- R2. **Index date for the two-event rule:** the index is the first event of the qualifying pair. That is common, but it means the patient wasn't yet confirmed on the index date (a possible immortal time issue downstream). Some designs use the confirming event instead. This is a scientific choice; it needs your decision.
- R3. **Prefix matching** means "I6" matches I60–I69, and ICD-9 numbers such as "43" match 430–438. A mix of ICD-9 and ICD-10 isn't detected.
- R4. **Text mode matches parts of words** ("ASA" matches "nasal").
- R5. **Patients with no index date** are only counted, not listed. Fine for a cohort builder, but no "not found" sheet exists.
- R6. **Speed:** 500,000 events take about 0.5 s (#12). No concern.

## 6. Scientific validity
I1 and I2 directly change who enters the cohort. I3 can assign one patient's index date to another. R2 is a design choice that should be stated in methods.

## 7. Data integrity
Source tables are never changed. No data leaves the browser.

## 8. Usability
- The report doesn't show the expanded code list or the rule used beyond one note.
- Errors are raw (I4, I7).

## 9. Pipeline integration
- The output is usable as a cohort with an index date.
- ID changes (I3) break joins with the merger's exact IDs.
- A missing saved column is swapped silently (I9).

## 10. Test coverage
- `t_run.js` smoke only.
- Proposed: `t_index.js`, with checks for each defect plus clean-data checks (prefix, dotted codes, valid ranges, date limits, first/last), and a page check.

## 11. Proposed repair order
1. I1, I2, I3.
2. I4, I5, I9.
3. I6, I7, I8.
4. Tests, rebuild.

## 12. Compatibility effects
- On clean data with single-letter ranges and IDs without leading zeros, results stay the same.
- Under the two-event rule, patients confirmed only by same-day duplicates would drop out.
- IDs with leading zeros would keep them.

## 13. Questions for you
- Q1. Two-event rule: count distinct days (my suggestion) or rows?
- Q2. With the two-event rule, should the index date be the first event or the confirming event?
- Q3. With the two-event rule and "last": should it give the last event of the last qualifying window?

## Recommendation
Fix I1 to I9 with the defaults above, after Q1 to Q3. I1 and I2 matter most, because they change cohort membership without warning.
