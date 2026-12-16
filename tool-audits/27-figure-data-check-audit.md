# Tool 27: Figure data check, read-only audit (Dec 16, 2026)

Code: page `source/app/app.js` 1260–1282 (`registerView('figdata')`); data reading `source/app/sgs/src/data/adapter.js` 1–136 (missing values 9–18, numbers 20–26, roles 53–72, fingerprint 78–97, describeTable 100–124); SHA-256 `source/app/sgs/src/util/sha256.js`. Only TAL's own copy under source/app/sgs was audited, not the master sgs/ folder.
Repro: `node tool-audits/27-figure-data-check-repro.js source/app` (made-up data only). Output: `test-results/27-figure-data-check-repro.txt`.
The page itself was not opened in a browser; its logic is all in describeTable, which was run directly. No code or tests were changed.

## Confirmed defects

| # | Severity | Finding | Where | Repro result |
|---|---|---|---|---|
| G1 | Moderate | ID columns are spotted only when the name is MRN, id, subject or ends in `_id`. "Study ID" (the De-identifier's own output) becomes a category with one level per patient, and "Patient ID" a continuous number. | adapter.js:59 | studyId |
| G2 | Moderate | An ID repeated over rows (long format, one row per lab result) is not an ID, so MRN is read as a continuous number. The sample Lab export shows this. | adapter.js:59 (`distinct.length === present.length`) | repeatedMrn, sampleLab |
| G3 | Moderate | Only ISO dates with no time count as dates. Date-and-time text, which TAL itself writes when it loads Excel date-times (core.js:81), and US dates become categories with one level per value (sample Lab export Result Date: 1,210 levels). | adapter.js:11, 69 | dateTime, sampleLab |
| G4 | Low | Lowercase "na" and "n/a" and "." are not missing; "Unknown" is a level. | adapter.js:9 | missingWords (nMissing 1 of 7) |
| G5 | Low | A number column with more than 10% text (three "90+" in ten ages) becomes a category with every number as a level, instead of a number column with the text counted. | adapter.js:64 | ageText |
| G6 | Low | Text levels sort by character code, so "Grade 10" comes before "Grade 2". The code says this matches R in the C locale, so it is deliberate, but the page shows it as the level order. | adapter.js:70 | levelOrder |

## Risks, not reproduced in normal use
- A cell holding a date object (`{ d: … }`) is read as the text "[object Object]", so all such dates become one level (dateCells). Tables loaded from files have their dates turned into text first (core.js:81), so I didn't find a route in the app that gives this page date objects.
- describeTable computes the fingerprint twice (adapter.js:117 and 119). 200,000 rows × 10 columns take 1.0 s, so this only matters for very large tables.

## Checked and working
- SHA-256 matches Node's own for empty text, "abc", non-English text with emoji, 1 MB of text and JSON (5 of 5).
- The fingerprint doesn't change with row or column order or with spaces around values, and does change when "1" is written "1.0" (both deliberate, per the code comments).
- Duplicate column names and rows longer than the header stop with a clear message.
- Number columns with a few text entries are kept as numbers and the text count is shown.
- 0/1 columns are read as binary (1 = event).

## Proposed fixes (none made)
1. G1–G2: Treat a column as an ID when its name says ID, MRN, record, subject or patient number with spaces or underscores, whether or not values repeat, and show "repeats: long format" when they do.
2. G3: Read ISO date-times as dates (with time), and offer the date order for other formats as the Labs page does.
3. G4: Treat ".", "na" and "n/a" in any case as missing, and list "Unknown"-style levels so you can choose.
4. G5: Keep a mostly numeric column as numbers when the text entries are few distinct values (such as "90+"), and show them.
5. G6: Order levels naturally on the page (Grade 2 before Grade 10) while keeping the code-point order for the fingerprint.
6. Compute the fingerprint once.
Each fix gets a regression test from the repro above. These changes are in the figure engine's adapter, so the same change would be needed in the master sgs/ folder; I'd confirm with you before touching sgs/.

## Questions
- Q1: Should ".", "na" and "n/a" count as missing in figures? I suggest yes, with "Unknown" kept as a level and listed.
