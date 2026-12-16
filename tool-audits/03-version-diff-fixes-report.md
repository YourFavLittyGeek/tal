# Tool 3 fixes: Version diff

Date: Dec 16, 2026 (Selim's time: Dec 15, 9:35 PM ET). Approval: Selim chose "All 14 fixes" for the findings in `03-version-diff-audit.md`.
All tests use made-up data only. Nothing was pushed to GitHub. Tool 4 has not been started.

## What changed

| # | Finding | Fix | Where |
|---|---|---|---|
| D1 | Repeated keys lost rows and showed extra rows as changes | Rows sharing a key are compared as a group. Identical rows are paired first; the rest are listed as "Added (repeated key)" or "Removed (repeated key)". Repeats are counted in both versions, get a tile and are listed in a new "Repeated keys" sheet with row counts. | `tools-a.js`, Version diff `run` |
| D2 | A key missing in the new version was dropped silently | The tool now has `strictCols`. Saved key names are kept, and the run stops with `Column "X" (key) is not in the new version. Choose it again.` (or the old version). The tool page also keeps a missing saved key on screen, ticked and marked "(not in this table)", instead of dropping it when the form is read. | `core.js:127` (only for tools with `strictCols`), `app.js` key picker (only for tools with `strictCols`), `tools-a.js` |
| D3 | Fell back to the first column without saying so | A key is required. A guessed key is named in a note ("Rows matched by MRN"). | `tools-a.js` |
| D4 | Blank keys collapsed into one row | Blank keys are never matched. Each such row is listed as "Not compared: blank key (new/old version)" and counted in a tile. | `tools-a.js` |
| D5 | Codes compared as numbers hid changes | Numbers are compared as numbers only in number columns, and only when both cells are true numbers. Text with a leading zero (ZIP) and code columns (ICD) are compared as exact text. Tolerance applies only to numbers. | `tools-a.js` |
| D6 | ID case ignored | Keys follow your merger ID rules: trimmed only; leading zeros and letter case count; numbers never rounded; `123.0` equals `123`. | `tools-a.js` |
| D7 | Date keys in another format showed as removed and added | Date key columns follow your merger date rules: date-only values match by calendar day and date-and-time values to the minute. A date-only value against a date and time is flagged "Ambiguous" and not compared, unless you choose the new setting "Match them by calendar day". | `tools-a.js`, new setting `mixdate` |
| D8 | Date values in another format were reported as changed | Shown as "Same date, other format", not counted as changes, and counted in a note. A real date change is still "Changed". | `tools-a.js` |
| D9 | Keys lower-cased and joined; no values for added or removed rows | One output column per key, holding the original values. A new sheet, "Added and removed rows", shows every column for each added, removed, ambiguous or blank-key row. | `tools-a.js` |
| D10 | The pipeline passed the change list without saying so | Output kept as before (the change list), so saved pipelines behave the same. A note now says the next step receives the change list, not the data. | `tools-a.js` |
| D11 | Tolerance used "at most"; negative values accepted | "Smaller than" is now strict: a difference equal to the tolerance is reported. Allowance is made for rounding, so 140.0 vs 140.1 with tolerance 0.1 is reported. Negative values stop with a message. | `tools-a.js` |
| D12 | " \| " in key values could collide | Keys are built as a list, not joined text. | `tools-a.js` |
| D13 | 100k × 40 took about 4.3 s | Column positions are looked up once: now about 0.65 s with the same results. | `tools-a.js` |
| D14 | Sample pre-selected the versions the wrong way round | The sample now picks Cohort v2 as New and v1 as Old. The smoke test was changed to match. | `app.js` sample preferences, `t_run.js:9` |

## Choices I made where your questions were still open

I took the option that hides nothing in each case. Each can be changed in a few lines.

- **Q1, key rules:** your merger ID and date rules are applied to every key column. Text keys such as lab names are also compared with case kept, so "Sodium" and "sodium" show as removed and added rather than being merged.
- **Q2, repeated keys:** compared as groups (identical rows paired, the rest listed), not stopped.
- **Q3, date values in another format:** shown as "Same date, other format", not hidden.
- **Q4, blank vs "NA" or ".":** still compared as text, so the change is reported.
- **Q5, pipeline:** the change list is still passed on, now with a note.
- **Q6, shared code:** the stricter key handling applies to Version diff only (and to the Sheet merger, which already had it). Other tools with column-list settings still drop missing names; a test checks this.

## Tests

- New `source/app/t_diff.js`: 43 checks, one or more per finding. They also cover plain data, input tables not being changed, other tools not being changed, the sample and the pipeline.
- New `source/app/t_diffui.js`: 5 page checks.
  - The sample pre-selects v2 as the new version.
  - The new tiles appear.
  - The "Added and removed rows" sheet appears.
  - Site is shown as a new column.
  - A missing saved key gives a clear message on the page.
- Earlier suites, all passing: t_merge 62/62, t_mergeui 5/5, t_run 0 fails, t_labfix all, t_harm9 58/58, t_harm10 34/34, t_quant 25/25, t_ui 0 errors and 0 tool fails, t_lab 0 errors, t_harm10ui 21/21, t_nav ok, t_dnd 0 errors.
  - t_dnd still shows its existing "Diagnoses: ICD-10 code" message, which predates these fixes.
- The results are in `test-results/t_diff.txt`.
- `tool-audits/03-version-diff-repro.js` records the old behaviour. On the fixed code its check 8b now stops on purpose, because negative tolerance is refused.

## Compatibility

- Saved Version diff settings still load. The new setting defaults to flagging date-only vs date and time.
- A saved key that no longer exists now stops with a message instead of running on fewer keys.
- The change list's single "Row key" column is replaced by one column per key. No other tool reads it.
- On clean one-row-per-patient data, results are the same, with three exceptions:
  - IDs that differ only in case no longer match.
  - Code-like values now show changes that were hidden before.
  - The sample reads the right way round.
- The Sheet merger and the other tools are unchanged; their tests pass.

## Not done

- No GitHub push.
- Tool 4 (Time-varying splitter) has not been started.
