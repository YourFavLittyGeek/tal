# Tool 21: REDCap builder, read-only audit (Dec 16, 2026)

Code: `source/app/tools-b.js` lines 374–417 (safeName 374, IDENT 375, inferType 376–385, tool 388–417). Shared: `core.js:50` `RT.isDateCol`.
Repro: `node tool-audits/21-redcap-builder-repro.js source/app` (made-up variables only). Output: `test-results/21-redcap-builder-repro.txt`.
No code or tests were changed.

## Confirmed defects

| # | Severity | Finding | Where | Repro result |
|---|---|---|---|---|
| R1 | High | List mode throws away the codes you wrote and renumbers from 1. `0=No|1=Yes` becomes `1, No | 2, Yes`; mRS `0|1|6` becomes `1|2|3`. Data already coded 0/1 will not match the dictionary on import. | 410 (strip `^\d+[=,:]`), 400 (`k + 1`) | listCodes |
| R2 | High | List mode splits choices on commas, so REDCap's own format `0, No | 1, Yes` becomes four choices `0`, `No`, `1`, `Yes`, and `2=With aura, prolonged` becomes two. | 410 (`split(/[|;,]/)`) | redcapFormat |
| R3 | High | A `checkbox` (tick all that apply) variable becomes `radio` (one answer only). There is no checkbox branch. | 410 type mapping, 399–404 | checkbox |
| R4 | Moderate | Number fields get min and max set to the sample's own lowest and highest values, so valid later values (age 30 when the sample's lowest is 45) raise REDCap range warnings. MRN gets an integer field with a range. | 381, 402 | minMax, idInteger, sample (age 42–212 from the made-up sample) |
| R5 | Moderate | US-style dates (`05/01/2024`) are not seen as dates and become plain text with no date validation. Only ISO text or real dates count. | core.js:50 | usDates |
| R6 | Moderate | Category codes follow alphabetical order, so ordered scales lose order (`High`=1, `Low`=2, `Medium`=3). Spelling variants each become a choice with no warning (sample: sex `F`, `Female`, `M`, `Male`; race `White` and `white`). | 383 (`sort()`) | alphaOrder, sample |
| R7 | Moderate | Identifier marking is a name regex. It marks `Drug name` (contains "name") and misses admission dates, death dates and city. HIPAA Safe Harbor (from my knowledge, not checked against the rule text) counts all dates tied to a person except the year, and places smaller than a state. REDCap can drop tagged identifiers on export, so a missed tag can leave dates in a "de-identified" export. | 375, 398 | identifiers, names |
| R8 | Moderate | In data mode a comma or bar inside a level is replaced by a space. `Home, independent` and `Home independent` become two choices that read the same. | 400 | commaLevels |
| R9 | Low | A Y/N column becomes a REDCap `yesno` field, which REDCap stores as 1/0. The tool doesn't say the data must be recoded before import. | 382, 399 | yn |

## Checked and working
- CSV has the 18 REDCap columns, record_id first, and quotes a label with a comma and a quote mark correctly (csv).
- Field names: lowercase with underscores, 26-character limit, a leading digit gets `v_`, clashes get `_2`, a "Record ID" column becomes `record_id_2` (names). A Name changes table lists every change.
- Speed: 300 columns × 20,000 rows in 0.9 s.

## Risks not reproduced
- A variable needs fewer distinct values than half its rows to become a choice field (383), so very small tables give text fields. Not run.

## Proposed fixes (none made)
1. R1–R2: In list mode, read the codes as written, accept both `0=No` and REDCap's `0, No`, split choices on `|` only (fall back to `;` when there is no `|`), and stop on duplicate codes.
2. R3: Map checkbox, tick all and multiple answer types to REDCap `checkbox`.
3. R4: Leave min and max blank by default, with an option to fill them. Treat ID-like columns (MRN, Study ID) as text.
4. R5: Use the shared date reader for type guessing, with a count of values it couldn't read.
5. R6: Keep the order values first appear in, with an option for a set order. Warn when levels differ only by case, spaces or spelling, and point to Category harmonizer.
6. R7: Also mark full dates and city, county or town columns as identifiers, and stop matching "name" inside drug or test names. Show the list so the researcher can untick.
7. R8: Keep the original text in the label, with the comma written as REDCap allows, or warn when two levels would read the same.
8. R9: Add a note that yesno fields expect 1/0, with the values found.
Each fix gets a regression test from the repro above.

## Questions
- Q1: In list mode, should the codes you wrote always be kept (0=No stays 0)? I suggest yes.
- Q2: Leave number limits blank by default? I suggest yes.
- Q3: Mark every full date as an identifier by default? I suggest yes, so a REDCap de-identified export drops them unless you untick.
