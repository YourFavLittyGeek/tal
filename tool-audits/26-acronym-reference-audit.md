# Tool 26: Acronym and reference checker, read-only audit (Dec 16, 2026)

Code: `source/app/tools-b.js` lines 540–592 (`RT.checkRefs` 540–581: acronyms 543–552, reference list parsing 554–556, numbered citations 559–566, author-year 568–572, DOI and duplicates 574–579; tool 582–592). Known acronyms: `refdata.js` (`KNOWN_ACRONYMS`).
Repro: `node tool-audits/26-acronym-reference-repro.js source/app` (made-up text only). Output: `test-results/26-acronym-reference-repro.txt`.
No code or tests were changed. The tool runs offline and is not a pipeline step.

## Confirmed defects

| # | Severity | Finding | Where | Repro result |
|---|---|---|---|---|
| F1 | Moderate | A reference broken across lines, where the next line starts with a year and a full stop ("2021. doi:…", common when copying from a PDF), is read as reference number 2021. The report then lists 2,019 problems ("number 3 is missing" … "number 2020 is missing"). | 555 | wrapped |
| F2 | Moderate | Numbers in parentheses are read as citations, so counts like "ICH (8) and SAH (4)" give "[8] is cited but the list has 3 references" and a citation-order warning. | 559 | counts |
| F3 | Moderate | Superscript citations pasted as plain text ("risk.1,2") are not seen, so every reference is "in the list but never cited". | 559 | superscript |
| F4 | Low | A definition written the other way round, "ICH (intracerebral hemorrhage)", is not recognised, so ICH is "never defined". | 543 | reversed |
| F5 | Low | Surnames with two capitals (McDonald, DeLong) are read as acronyms that are never defined. | 545 | surnames |
| F6 | Low | A citation range of 50 or more ([1-60]) counts only its first number, so references 2 to 60 are "never cited". | 561 | bigRange |
| F7 | Low | Author-year lists: "In 2019" is read as a citation of "in 2019", and names with accents (Müller) are never checked in either direction. | 568–569 | authorYear |

## Checked and working
- Acronym used before its definition, defined twice, and defined but never used again.
- Numbered lists: cited number beyond the list, uncited reference, order of first appearance, missing numbers, duplicates by DOI or title.
- DOI cut off; a DOI ending in a full stop is listed as Check (some styles end with a full stop, so Check is the right level).
- Note on retractions: the page can't look them up offline and points to reference-manager alerts and Retraction Watch.
- Speed: 185,000 characters and 200 references in under 0.1 s.

## Proposed fixes (none made)
1. F1: Treat a line as a new reference only when its number follows the previous one (or the list starts at 1); otherwise join it to the reference above.
2. F2: Count a number in parentheses as a citation only when it is within the list's range and not right after a word like n, patients or a measure, or only accept [n] when the text uses square brackets anywhere.
3. F3: Add a setting "Citations are superscript numbers" that reads digits right after punctuation or a word.
4. F4: Also accept "ACRONYM (long form)".
5. F5: Skip words that look like surnames (Mc, Mac, De, Van followed by a capital and lowercase letters).
6. F6: Expand ranges of any length that stay within the list.
7. F7: Skip "In", "Since", "From" and similar before a year, and allow letters with accents in author names.
Each fix gets a regression test from the repro above.

## Questions
- Q1: Do your target journals use superscript numbers or square brackets for citations? I'd add the superscript setting either way, with brackets as the default.
