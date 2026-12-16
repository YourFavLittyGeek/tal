# Harmonizer audit and plan v4 (Dec 16, plan only, not built)

## Audit findings
Research side
- One Missing category only; can't keep Unknown, Declined, Not recorded, Blank apart with their own codes.
- Can't delete a category; ready-made lists show empty ones (Sex: Other, Race: More than one race).
- Letters only when first 1 to 3 letters are unique; no first letter, first N letters, A/B/C in order, or own letters.
- Numbers: start fixed at 0 or 1, no step (10, 20) or start value.
- Changing Read as, source or ranges drops earlier edits silently (only Undo).
- Guesses (contains, short form, typo) are placed with a ? but no rule he can write (e.g. contains "smok" -> Smoker).
- Several answers: only "More than one" or list; no priority rule (e.g. Hispanic first) or first answer.
- Output: replace vs new column is one setting for all columns; output column names fixed.
- Recipes keyed by column name; no reusable named category lists of his own.
- No overview of all columns; approval one column at a time.
- No data dictionary, methods sentence or SPSS/Stata/R value labels.
Engineering side
- UI edits recipe groups by array index (fragile); move to ids.
- Every tap reruns the whole table (slow on big files).
- HTML built as long strings; handlers in one large switch.
- Tests in jsdom only; never opened in a real browser.
- Duplicate code warning exists but does not block Approve.

## Proposed design
1. Overview of all columns: kind, categories, not sorted, approved; bulk actions.
2. Per column: Entries table (each entry -> category picker, filters for guesses/not sorted) and Category table (order, name, code, rows, rule, delete, merge).
3. Rules: equals, contains, starts with, number range, list of spellings; his rules beat guesses.
4. Code styles: numbers (start, step, order), 1/0 picking which is 1, letters (first letter, first N, A/B/C in order, own), words; per-row override; duplicates block Approve.
5. Several Missing types with own codes, or merged into one.
6. Several answers: More than one, list all, priority order, first answer, or 0/1 columns.
7. My lists: save a category set (names, codes, rules, spellings), edit copies of ready-made lists, apply to any column.
8. Output per column: replace or new column, its name, dummy prefix.
9. Exports: code book, data dictionary, methods sentence; SPSS/Stata/R labels optional.
10. Safety: changing kind or source keeps a snapshot to restore.
11. Engine: ids instead of indexes, redraw only the open column, background work for big files.
