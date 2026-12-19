# ALA Phase 7 fixes: independent audit

Date: Dec 18. Audit only: no code, test, build or document was changed, nothing was committed, and only made-up data was used. `TAL-offline.html` is unchanged (sha256 7d13e2cb0652d44a…).

Three fresh helpers audited the 26 Phase 7 fixes in `docs/ala/PHASE7_ALL_FIXES_REPORT.md` against `builds/TAL-offline-ala-phase7-final.html`, each comparing against the pre-fix build. I reran the three High findings myself and confirmed them.

The area reports, probes and saved outputs are in `docs/ala/phase7/fixaudit/A`, `B` and `C`.

Severity: Critical means a silent wrong research result, or an identifier leak, in a default flow. High means a wrong result in a realistic flow, or a broken safeguard.

## 1. Verdict

There is no Critical finding and no identifier leak in a default flow. Three High problems were found, and two of them were caused by the fixes. The earlier problems stay fixed (Area A cases 112/112, Area B probes 0 gaps, all 18 ALA suites pass), but some fixes reach too far or not far enough.

| Fix | Verdict | Fix | Verdict |
|---|---|---|---|
| A4 limit sizes | Partly | B6 reviewer location scrub | Holds |
| A7 history sizes | Partly, causes FA-2 | B7 labels, review status | Partly |
| A8 count lists | Partly | B8 no analysis, no export | Holds |
| A9 negative exam between | Holds | B9 impossible session number | Holds |
| A10 two modalities | Holds, 1 low regression | B10 validation pairing | Over-corrects (FB-1) |
| A11 possible aneurysm | Partly | B11 and plural | Holds |
| IA-6 artifact sentence | Partly, causes FA-1 | C1 selection | Partly |
| B2 treatment date | Holds | C2 unlinked size | Partly |
| B3 IDs after merge or split | Holds | C3 hyphen MRN | Holds |
| B4 reviewed values | Holds | C4 stepped build | Partly |
| B5 look-alike characters | Partly | C5 documents | Partly |
| | | C6 to C10 | Hold |

## 2. Findings

33 in all: 3 high, 13 medium and 17 low. "Pre-existing" means the pre-fix build already behaved this way.

### High

- **FA-1:** "Limited evaluation for aneurysm due to motion." now creates an aneurysm with no location. In a patient with no aneurysm I confirmed one record "location not stated" (sent to review); the pre-fix build made none. Cause: the IA-6 lookbehind at `context.js:15` also covers "evaluation for".
- **FA-2:** a 4 mm exam, then "History of right MCA bifurcation aneurysm, which now measures 5 mm.", gives "Insufficient longitudinal data" with nothing sent to review. I confirmed this; the pre-fix build gave the correct increase from 4 to 5. Cause: `measure.js:257` marks every size of a history-worded aneurysm as historical, even with "now" or "today".
- **FC-1:** during a stepped build (2,000 rows or more), adding a file, Clear all, changing a mapping or loading the sample is overwritten when the old build finishes. After Clear all, 4,000 reports were still built and the export manifest listed no files. Cause: `ui.js:158–185` never checks whether the inputs changed.

### Medium

- **FA-3:** "History of a 3 mm … aneurysm. The … aneurysm now measures 5 mm." in one exam gives "Possible interval enlargement" (`pretreat.js:96`).
- **FA-4:** some limit wordings are still compared as exact sizes, with a silent increase: "at most", "<=", "smaller than", "below", "2 mm or less", "no larger than", "no longer than" (`measure.js:19`, `pretreat.js:58`).
- **FA-5:** 3 mm, then "less than 3 mm" or "possible 3 mm", then 4 mm gives "Indeterminate" with no review item. The outer exams are not compared (`pretreat.js:124`).
- **FA-6:** "Possible left PCOM aneurysm, now 4 mm, previously 3 mm" gives "Possible interval enlargement" with no review item (`pretreat.js:89–104`).
- **FA-7:** "Two MCA aneurysms: a right M1 … 2 mm and a left bifurcation … 5 mm" gives 4 records and loses "left" (`entities.js:130`).
- **FA-8:** "Evaluation of the left MCA bifurcation aneurysm is limited by streak artifact" still drops the aneurysm (`context.js:15`).
- **FA-9 (pre-existing):** a modality cell "CT HEAD ANGIOGRAM" reads as DSA, so CT is compared with a real DSA as DSA vs DSA (`ingest.js:161`).
- **FB-1:** in validation, junction aneurysms an expert calls one are split into a miss and an extra: vertebrobasilar vs basilar, A1-A2 vs ACOM, basilar-SCA vs basilar. Detection sensitivity was 12/18, against 18/18 before the fix (`reference.js:198–201`).
- **FB-2:** the patient's own MRN written with a spaced hyphen ("SYN - 77011") passes the scrub in sentences and in a reviewer's typed location (`pseudo.js:116`, `:152`).
- **FC-2:** opening an aneurysm with the timeline's "Review this aneurysm" and then merging moves the selection silently to another aneurysm (`ui.js:999`).
- **FC-4:** a report saying "Again seen at the right MCA bifurcation, now 6 mm." with no aneurysm word drops the size, sends nothing to review and gives "Insufficient longitudinal data" (`pretreat.js:290`).
- **FC-5:** leaving ALA during a big build lets the progress line draw the ALA page over the other TAL tool.
- **D-1, document errors:**
  - Known limitations: the line "it does not give a wrong treatment" is wrong, because software-only counts miss treated aneurysms until review.
  - Validation: sample size is too small. About 100 aneurysms gives a lower limit of 0.826 at sensitivity 0.90; about 200 are needed for 0.85. The document also leaves out the treatment, enlargement and post-treatment measures.
  - Technical: it says size decisions re-run the analysis, which is wrong.
  - Methods: it lists "173 rules" but there are 171 distinct IDs, the TX-SEC family is missing, and the claim that unlinked sizes "go to review" is wrong for FC-4.
  - The full list of wrong and correct text is in §5 of the Area C report.

### Low

- **FA-10:** "CTA HEAD (ANGIOGRAPHY)" now reads as Unknown, so it is not compared.
- **FA-11:** "No new aneurysm" in a middle exam is flagged as a negative exam.
- **FA-12:** the neck remnant size after coiling is no longer listed.
- **FA-13:** the note for "no more than 2 mm" quotes the limit as "more than".
- **FA-14 (pre-existing):** "previously less than 4 mm" and "less than 1 mm interval change" are read as sizes.
- **FA-15 (pre-existing):** "although an infundibulum cannot be excluded" is read as definite.
- **FB-3:** some characters are not made plain: en, em and hair spaces, and Arabic-Indic and Devanagari digits.
- **FB-4:** after a split, the wrong part keeps the software number and carries its review decisions (`export.js:47–48`).
- **FB-5:** an exam a reviewer moved after treatment is not marked as reviewed in Post-treatment findings, and one moved to uncertain disappears from that sheet.
- **FB-6:** wording: "1 decisions", a 309-digit number in a refusal, and a misleading "build again" message.
- **FB-7 (code reading):** a re-run aneurysm with no software exam would get an exam-style ID.
- **FC-3:** a false "list changed" note after pressing "Review this aneurysm".
- **FC-6:** long reports (about 6.5 KB) take 22 s, with a 3.5 s pause; the documented timing does not say report length matters.
- **FC-7:** the raw code "mrn_near" shows on the page.
- **FC-8:** a header-only sheet builds an empty analysis with no message.
- **FC-9:** the version list is two copies, not one, and schema 1.0.0 is not named.
- **FC-10:** one test check always passes, and the C4 test only greps the source.

## 3. Sound

- **Integration:** only ALA's script and the two shared files differ from production. The TAL regression is identical (33 suites).
- **No network calls and no browser storage.**
- **Dashboard and exports:** the dashboard equals the Cohort summary on all 26 rows. CSV and Excel agree on 1,994 cells. Every sheet but About carries the pseudonymized label.
- **Treatment and review:** no regression in treatment or post-treatment reading. Software output does not change when review decisions are made.
- **IDs after review:** IDs stay consistent across sheets after merge, split, a second reviewer and a reloaded session. Old session files still load.
- **Stepped build:** gives the same result as the one-pass build on 4 sets.
- **Rule catalogue:** every file:line in the 58 sampled rows is right.

## 4. Still true

Made-up data and jsdom only; the tool has never been opened in a real browser or desktop Excel. No clinical validation has been done. The review rule for treatment is kept by Selim's choice.

## 5. State after the fixes (2026-12-18)

All 33 findings are fixed: FA-1 to FA-15, FB-1 to FB-7, FC-1 to FC-10 and the document errors D-1. H05 was checked and left as is (it reads as uncertain and goes to review). Each fix, the tests added and every check run are in `docs/ala/PHASE7_FIXAUDIT_FIXES_REPORT.md`. New build: `builds/TAL-offline-ala-phase7-final2.html`. Nothing committed; `TAL-offline.html` unchanged.
