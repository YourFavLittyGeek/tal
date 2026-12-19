# ALA Phase 7: audit of the 33 fixes-audit fixes (2026-12-18)

Audit only. No source, build or document outside the audit folders was changed. Nothing was committed, pushed or published. Made-up data only.
Build under test: `builds/TAL-offline-ala-phase7-final2.html` (sha256 11b5c7745240ecb2). A fresh build of `source/app` is byte-identical.
`TAL-offline.html` (7d13e2cb0652d44a) and `tools-b.js` (de194a068c0a5db1) are unchanged.

Three helper audits, one per area. Each wrote probes and a report:
- Area A, report reading: `docs/ala/phase7/fix2audit/A/REPORT.md`
- Area B, export, scrub and validation: `docs/ala/phase7/fix2audit/B/REPORT.md`
- Area C, page, build and documents: `docs/ala/phase7/fix2audit/C/REPORT.md`

I re-ran every high finding, all of Area A's medium findings except N-7 and N-8, Area B's N-2 and Area C's N1 myself (see "Checked myself").

## 1. Verdict on the 33 fixes

| Area | Holds | Partly | Fails |
|---|---|---|---|
| A, FA-1 to FA-15 | 9 (FA-1, 3, 5, 6, 7, 9, 10, 12, 13) | 6 (FA-2, 4, 8, 11, 14, 15) | 0 |
| B, FB-1 to FB-7 | 6 (FB-1 reaches too far, see B N-1) | 1 (FB-5) | 0 |
| C, FC-1 to FC-10 and D-1 | 11 | 0 | 0 |

"Partly" means the targeted wording is now read right, but the same change breaks another wording.

Area A's own summary says 8 hold and 7 partly, but its verdict table lists 9 and 6; this table follows the verdict table. FA-9 holds, with a low side issue (A N-8).

## 2. New problems (18: 3 high, 5 medium, 10 low)

### High (all in report reading; each confirmed by me)
- **A N-1** (`context.js:16`, `:57`, from FA-8): a general sentence about exam limits makes an aneurysm with no location. "Evaluation of small aneurysms is limited by motion artifact." after a negative exam gives **New aneurysm** (location not stated). Before these fixes: no record.
- **A N-2** (`measure.js:273`, from FA-2): "today" near a size in a history sentence makes the old size current. 5 mm, then "Seen today with history of a 3 mm right MCA bifurcation aneurysm." gives **Possible decrease**, no review item. Before: Insufficient longitudinal data.
- **A N-3** (`context.js:55`, from FA-2): a comma then "the" or "a" after "History of…" drops the history reading. 4 mm, then "History of aneurysm, the right MCA bifurcation aneurysm measured 3 mm at diagnosis." gives **Possible decrease**, no review item.

### Medium
- **A N-3b** (`context.js:31`, `:65`, from FA-15): "although … cannot be excluded" reaches back over a definite aneurysm earlier in the sentence. 5 → 6 mm basilar tip becomes Indeterminate (with a review item) instead of Quantitative increase.
- **A N-4** (`measure.js:153`, from FA-14): "up from a previous measurement of 4 mm" reads the 4 mm as current. 4 → 5 mm becomes Indeterminate with no review item (before: Possible interval enlargement).
- **A N-5** (`pretreat.js:226`, from FA-11): "No intracranial aneurysm and no other vascular abnormality is seen." between two exams of the aneurysm raises no flag and no review item.
- **A N-6** (`measure.js:19`, `statements.js:79`, from FA-4): "now measures 6 mm, larger than 4 mm on the prior exam" reads 4 mm as a limit; a single exam becomes Insufficient with no review item (before: Possible interval enlargement).
- **C N1** (`ui.js:72-105`, `:253`; not a regression): pressing Build while a second file is still reading builds from the first file only, with no message; the export manifest lists both files.

### Low
- **A N-7** (`measure.js:85`): "4 mm or smaller" / "or larger" are limits, and the word alone then sets the result.
- **A N-8** (`ingest.js:161`): "CT HEAD AND CEREBRAL ANGIOGRAM" reads CTA, "MRI BRAIN AND CEREBRAL ANGIOGRAPHY" reads MRA; both should be Unknown (before: DSA, also wrong).
- **B N-1** (`reference.js:208-211`, from FB-1): the junction rule pairs non-junction aneurysms (basilar tip with reference SCA/AICA, ACOM with pericallosal, V4 with distal PICA). Pairs still show "artery agrees: no".
- **B N-2** (`pseudo.js:116`, regression of FB-2): the spaced-dash rule eats text after an MRN label and " - ". "MRN 12345 - 2021-03-01 exam" becomes "MRN [MRN]1-03-01 exam". No identifier is left; the sentence text is damaged.
- **B N-3** (`export.js:338`): an exam placed "not known" that a reviewer moves to before treatment disappears from Post-treatment findings (Exam findings still shows it).
- **B N-4** (`reference.js:350`): the validation About sheet's "Matching" text no longer matches the junction rule; no document describes the rule.
- **C N2**: `ALA_TECHNICAL.md` is out of date (11 of 17 module versions, where `allVersions` lives, "2,000 or more reports" should be rows, test list, three headers still name `phase7-final.html`).
- **C N3** (`schema.js:10`): the modality reading changed this round, but ingest still says "ingest-1.2.0", so "validate again when a rule version changes" would miss it.
- **C N4** (`ui.js:135`): after Clear all during a stepped build, the page says to press Build "from what is loaded now", but nothing is loaded.
- **C N5**: `PHASE7_ALL_FIXES_REPORT.md:53` labels the catalogue correction C9 (it came from D-1); the validation document sizes the test set by aneurysms but its lower-limit target counts patients.

### Older problems found again (in both builds, not caused by these fixes)
- A 5-word gap in "evaluation of … for aneurysm" still makes an aneurysm.
- A change statement in an exam that only describes a possible aneurysm sets the result with no review item.
- "Status post coiling of a 7 mm … with residual filling" lists 7 mm as a post-treatment size.
- "Bilateral MCA aneurysms: … a left bifurcation …" loses the segment.

None of the new or older findings are in `ALA_KNOWN_LIMITATIONS.md`. No finding asks to loosen the treatment review rule, and owner decisions (no growth threshold, same modality, P10, H05) were not counted as defects.

## 3. Checked myself
On a fresh build identical to final2, with the Area A harness:
- A N-1: negative exam then the limits sentence gives "New aneurysm", location not stated, 1 review item. Confirmed.
- A N-2: 5 → 3 mm "Possible decrease", 0 review items. Confirmed.
- A N-3: 4 → 3 mm "Possible decrease", 0 review items. Confirmed.
- A N-3b, N-4, N-5, N-6: each reproduced as described.
- B N-2: `scrub()` on the three sentences gives "MRN [MRN]1-03-01 exam", "MRN [MRN] mL" and "MRN [MRN]0-03-01 shows right side". Confirmed.
- C N1: probe output read; the build holds only the first file's reports while the manifest lists both. Accepted as reported.

## 4. Tests (run by the helpers on this build, results captured)
- 13 ALA node suites: 0 failures (ingest 126, extract 112, audit2 175, longit 76, audit3 94, posttx 128, review 79, p5fix 80, export 147, valid 85, p7fix 47, p7med 78, p7fa 72).
- Page suites (jsdom): ui4 80, ui5 52, ui5fix 32, ui6 52, ui6fix 22, ui6fix2 22, p7fa_page 19; all pass.
- Area A cases 112/112. Rule catalogue 176/176, 0 wrong lines. Integration compare: only scripts 3, 8 and 17 differ, as before. Auditor: only the expected checks fail (S02, D08, D09, P01, P10). TAL regression: all 33 suites match the baseline.
- The suites pass because none of them hold the wordings behind the new findings.
- Running `run_cases.js` rewrote its own `results.json` and `results.md` in `docs/ala/phase7/audit/A` (now this run's 112/112), as in earlier rounds.

## 5. What this means
The page, build and document fixes are solid. The export fixes hold, with small side effects. Report reading is where the fixes cause new misreadings: three of them can show a size change or a new aneurysm that the reports don't support, with no review item. Those three should be fixed before the merge with the Labs build. A safer way to fix them is to send each of these wordings to review rather than add more reading rules, as was done for treatment.

## 6. State after the fixes (2026-12-18, later)
All 18 findings were fixed on Selim's "Fix all 18". Unclear-time sizes now go to review instead of more reading rules. New build `builds/TAL-offline-ala-phase7-final3.html` (sha256 c442f94da5324d8e). Every ALA and TAL check passes as before, plus 70 + 14 new checks for these wordings. Details: `docs/ala/PHASE7_FIX2_FIXES_REPORT.md`. Nothing committed; `TAL-offline.html` unchanged.
