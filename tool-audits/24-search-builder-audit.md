# Tool 24: Search builder, read-only audit (Dec 16, 2026)

Code: `source/app/tools-b.js` lines 462–491 (concept match 473, synonyms 474, PubMed and Embase terms 475–476, filters 481–486). Heading list: `source/app/refdata.js` 238–277 (`MESH`).
Repro: `node tool-audits/24-search-builder-repro.js source/app`. Output: `test-results/24-search-builder-repro.txt`.
The strings were not run in PubMed, Embase or Scopus (no access from here). No code or tests were changed.

## Confirmed defects

| # | Severity | Finding | Where | Repro result |
|---|---|---|---|---|
| B1 | High | Headings are matched by any substring either way, so a short concept picks an unrelated heading and adds its synonyms: "CT" becomes Thrombectomy (with thrombectomy, endovascular therapy, EVT), "AI" becomes Migraine Disorders. A general concept is narrowed: "hemorrhage" becomes Cerebral Hemorrhage. | 473 | match_CT, match_AI, match_hemorrhage |
| B2 | Moderate | The built-in synonym "T2*" for susceptibility imaging is written as `T2*[tiab]`, `T2*:ti,ab,kw` and `T2*` in Scopus. In all three the asterisk means "T2 followed by anything", not T2-star, so the search pulls in T2-weighted papers broadly. | refdata.js (SWI entry), 474–477 | t2star |
| B3 | Moderate | An apostrophe inside an Embase phrase: `'Alzheimer's disease':ti,ab,kw`. Embase marks phrases with single quotes, so from my knowledge (not run) the apostrophe ends the phrase early and the line is malformed. | 476 (`replace(/"/g, "'")`), refdata.js (Alzheimer entry) | apostrophe |
| B4 | Moderate | The Scopus string gets no humans and no study design filter, with no note, so the three strings are not the same search. | 482–484 | filters |
| B5 | Low | A year range the wrong way round (2024 to 2015) is written as is. | 486 | yearsReversed |
| B6 | Low | Built-in synonyms include two-letter abbreviations searched as text words (AD, AF; also ICH, CMB, SAH) and very broad words ("association*", "frequency", "proportion"). These make searches much larger. | refdata.js 238–277 | shortSyn |

## Risks to check (from my knowledge, not verified against MeSH or Emtree)
- `superficial siderosis` maps to MeSH "Hemosiderosis", `triptans` to "Tryptamines" (which, as I recall, explodes to serotonin and melatonin), and `cortical thickness` to "Cerebral Cortex". Each is worth checking in the MeSH browser.
- The study design filters are short versions, not a validated filter such as the Cochrane highly sensitive search strategy for trials. The panel doesn't say so.

## Checked and working
- No network calls: the tool only builds text.
- Multi-word terms are quoted, synonyms are de-duplicated, PubMed date ranges and Embase and Scopus language and year limits use the usual syntax.
- The note already tells researchers to check every heading and have a librarian review the strategy (PRESS).

## Proposed fixes (none made)
1. B1: Match headings only on the whole concept or whole words, never on short fragments, and show which heading each concept got (already in the table) with a warning when it wasn't an exact match.
2. B2: Write T2-star as `"T2 star"` and `T2-star` and drop `T2*`.
3. B3: Write Embase phrases without the apostrophe (for example `'Alzheimer disease'`), or warn and leave such terms for manual entry.
4. B4: Add a note on the Scopus block that humans and design filters are not included, or add plain-text design words.
5. B5: Stop when the start year is after the end year.
6. B6: Leave two-letter abbreviations and very broad words out of the default synonyms; offer them as optional.
Each fix gets a regression test from the repro above.

## Questions
- Q1: Should headings match only exact concept names or whole words? I suggest yes.
- Q2: Leave two-letter abbreviations out of the default synonyms? I suggest yes.
