# Sheet merger: fixes for all 11 findings (approved by Selim, Dec 15, 2026, 9:12 PM ET: "Everything")

Scope: every finding in `02-sheet-merger-audit.md` (C1, H1 to H4, M1 to M3, L1 to L3). Made-up data only. Not pushed to GitHub. Tool 3 not started.
Questions 2 to 5 of the audit were not answered yet, so the cautious choice was used for each (see the end). Each is easy to change.

## Files changed
- `source/app/tools-a.js`: the `merge` tool (whole tool rewritten in place; same settings, same names, same inputs).
- `source/app/core.js`: one line in `RT.resolve`. A tool marked `strictCols` keeps the column name it was given instead of swapping in a guessed column. Only the Sheet merger is marked; every other tool behaves as before (tested).
- `source/app/app.js`: two lines. The Sheet merger never pre-chooses the first table as the second table; a "(choose a table)" choice shows instead. No change for other tools.
- `source/app/t_merge.js` (new, 51 checks) and `source/app/t_mergeui.js` (new, 5 browser-level checks).
- `TAL-offline.html` rebuilt; TAL page updated at the same link.
- `test-results/t_merge.txt`.

## Exact corrections
- C1: a blank ID (empty, spaces, missing) never matches. Same for a blank second key. Those rows stay in the output without second-table values, are counted in a new tile, explained in a note and listed in "Who is missing where". In "Everyone in either table", blank-ID second-table rows are kept as their own rows.
- H1: when both second-key columns hold dates (text dates such as "2024-01-05", "1/5/2024", or Excel dates), they are read with TAL's date reader and compared as dates: date and time must be identical. Day/month order follows TAL's date setting. Plain numbers (visit 1, 2) are compared as values, never read as Excel dates. Other text keys: compared ignoring letter case, as before.
- H2: "Everyone in either table" + "Keep all" keeps every row of keys found only in the second table.
- H3: a chosen key column that is not in the table stops the run with an error that names it ("Column "Study ID" (key) is not in the first table. Choose it again."). No silent swap, no run with blank keys. Empty settings still guess the ID column as before.
- H4: numeric IDs are never rounded (12.1 stays 12.1). "101.0", 101 and "00101" still match 101.
- M1: a second key chosen for only one table, or not found, stops with an error.
- M2: every output column name is unique ("Age (2)", "Age (2) (2)" style; the count column too).
- M3: letter case in IDs still counts (pending your answer); the log now says so.
- L1: tiles: first-table rows matched, first-table rows not found, first-table rows with a blank key, keys only in the second table, keys with several rows in the second table (now counted per key). "Who is missing where": one line per key with the original ID and second key, where it was found, and how many rows. The log gives the match rate (e.g. "1 of 2 first-table keys (50%) were found").
- L2: notes for keys repeated in the first table, and for "Keep all" giving one row per pair. "Use the first row" now says it is the first row in file order (log and note).
- L3: note when both inputs are the same table; second table not pre-chosen when only one table is loaded.

## Tests executed
- `t_merge.js` (new): 51 of 51 passed. Covers every audit example plus: inner/left/outer x first/all/count on sample data, input tables not changed, pipeline step with and without a second table, other tools still swap guessed columns as before, 200,000 x 200,000 outer join (~0.7 s).
- `t_mergeui.js` (new, jsdom on the built page): 5 of 5 passed.
- Same output as before on the built-in sample for all 9 Keep/several-rows combinations and a Cohort + Medications merge (compared row by row against the old code).
- Existing suites: `t_run.js` 33 tools, 0 fails; `t_labfix.js` all passed; `t_harm9.js` 58/58; `t_harm10.js` 34/34; `t_quant.js` 25/25; jsdom `t_ui.js` 0 errors, 0 tool fails; `t_lab.js` 0 errors; `t_nav.js` ok; `t_dnd.js` 0 errors (its "Diagnoses: ICD-10 code" message was there before); `t_harm10ui.js` 21/21.

## Independent reference checks
Not applicable beyond the made-up examples: a join has no conversion factors. Expected results for every example were written by hand before running.

## Selim's final ID and date rules (Dec 15, 2026, 9:27 PM ET), applied
Replaces the earlier cautious defaults. Applied the same evening; TAL page version 1797388197-d154.
1. Leading zeros kept: "00123" and "123" are different IDs. (A trailing ".0" on an all-digit text ID, e.g. "101.0", is still dropped, as before; numbers are not rounded.)
2. Letter case kept: "ab12" and "AB12" are different IDs.
3. Date-only second-key values match by calendar day ("2024-01-05" = "1/5/2024"; day/month order follows TAL's date setting).
4. Date-and-time values match to the minute (09:15 = 09:15:40; 09:15 is not 09:16).
5. Date only against date and time: not matched and flagged as ambiguous by default (note, tile, both sides listed in "Who is missing where"). New setting "Second key: when one table has only a date and the other a date and time" with "Match them by calendar day" as the explicit policy. An exact match on the same kind of value is used first.
6. Missing-key-column stop stays limited to Sheet merger. A shared-code audit comes before any broader change.
Unchanged: a text (non-date) second key is still compared ignoring letter case; rule 2 was applied to the IDs only. Say if you want it for text second keys too.
Tests after the rules: `t_merge.js` 62 of 62, `t_mergeui.js` 5 of 5, sample outputs identical to the original version for all 9 setting combinations, all earlier suites pass.

## Earlier cautious defaults (superseded by the rules above)
2. Date key: same date and time required ("2024-02-10" does not match "2024-02-10 08:30"). Say if you want same calendar day instead.
3. Missing-column fix: Sheet merger only. Other tools still swap a missing saved column for a guessed one. Say if you want it for all tools.
4. Letter case: IDs stay case-sensitive, stated in the log.
5. Leading zeros: kept ("00123" = "123").

## Seen but not changed (other tools)
- Labs uses its own ID cleaner (`normMrn` in engine.js), which still rounds decimal ID numbers. Worth a look when Labs is revisited; not changed here because it is a different tool.
