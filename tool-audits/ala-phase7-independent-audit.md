# ALA Phase 7: independent implementation audit

Date: 18 December 2026. Tool: Aneurysm Longitudinal Analysis (ALA) in TAL.

This is the audit asked for in spec section 17 (Phase 7) and listed as a deliverable in section 19. It covers the whole ALA implementation as it stood after Phase 6 fix 3 (build `builds/TAL-offline-ala-phase6-fix3.html`, sha256 prefix `c49e853083aac133`).

All data in this audit is made up (`SYN-…` patient numbers, invented report text). No real patient data was used. Nothing was committed, pushed, tagged or published. `TAL-offline.html` is unchanged (sha256 prefix `7d13e2cb0652d44a`). `tools-b.js` (Report text miner) is byte-identical (`de194a068c0a5db1`).

## 1. How the audit was done

Three helpers audited the code in parallel. Each worked from the spec, the Phase 0 decisions D1–D10 and a common brief (`docs/ala/phase7/audit/COMMON_BRIEF.md`). They changed no code and wrote their expected results from the spec, not from the program's output.

| Area | Scope | Report |
|---|---|---|
| A | Clinical logic: import, patient grouping, extraction, aneurysm matching, sizes, treatment boundary, post-treatment, missingness | `docs/ala/phase7/audit/A/AREA_A_CLINICAL.md` (112 hand-written cases, 10 probes) |
| B | Review layer, session files, dashboard, exports, pseudonymization, validation, privacy | `docs/ala/phase7/audit/B/AREA_B_DOWNSTREAM.md` (14 probes) |
| C | Page and UI, large input, TAL integration, test suites, documents | `docs/ala/phase7/audit/C/AREA_C_UI_TESTS_DOCS.md` (15 probe folders) |

Severity scale used by all three:

- **Critical**: a silent wrong research result, or an identifier leak, in a default flow.
- **High**: a wrong result in a realistic flow, or a broken section 18 safeguard.
- **Medium** and **Low**: as usual.

## 2. Findings

1 critical, 5 high, 13 medium and 13 low. One of the mediums (A11) was found while fixing A5. All critical and high findings are fixed (section 3). All medium and low findings were fixed afterwards (`docs/ala/PHASE7_ALL_FIXES_REPORT.md`).

| Id | Severity | Finding | State |
|---|---|---|---|
| A1 | Critical | An aneurysm described in the same sentence as a recommendation ("3 mm right PCOM aneurysm, for which follow-up CTA is recommended") was dropped from the analysis. | Fixed |
| A2 | High | "No evidence of growth/rupture of the ... aneurysm" was read as "no aneurysm". A later exam could then be called "New aneurysm". | Fixed |
| A3 | High | A size given in the COMPARISON section (for the prior exam) was taken as the current exam's size. | Fixed |
| A5 | High | An outpouching called "likely an infundibulum" became a definite, measured aneurysm. | Fixed |
| A6 | High | With a blank modality cell, "CT ANGIO" / "MR ANGIO" titles were missed, and the modality of the comparison exam was used. That broke D4 (same modality by default). | Fixed |
| B1 | High | A patient whose aneurysm report has no usable date was exported as "0 aneurysms, no aneurysm described" and left out of the dashboard. | Fixed |
| A4 | Medium | A bound ("less than 2 mm") is compared as an exact size. | Fixed |
| A7 | Medium | A size in history wording ("history of a 3 mm aneurysm") is compared as a current size. | Fixed |
| A8 | Medium | "Two right MCA aneurysms: an M1 ... 2 mm and a bifurcation ... 5 mm" gives 3 records and loses the 5 mm. | Fixed |
| A11 | Medium | Found while fixing A5: a size from an exam where the aneurysm is only possible ("cannot be excluded") is compared with a later definite size, giving "Quantitative increase". This was already the case before Phase 7 for "cannot exclude" wording. | Fixed |
| B2 | Medium | When the treatment date is not known, the Treatment date column holds the exam date. | Fixed |
| B3 | Medium | Aneurysm IDs are renumbered after a reviewer merge or split, so they differ between the Aneurysms sheet and the software-only sheets. | Fixed |
| B4 | Medium | Reviewed exam date, modality and size are not shown beside the software value in Exam findings. | Fixed |
| B5 | Medium | When report sentences are included in an export, some identifier formats still pass the scrub (en dash, non-breaking space, underscore, slash, full-width digits). Sentences are off by default. | Fixed |
| C1 | Medium | After a second file and a re-build, the review page can keep a selection that points at a renumbered aneurysm. | Fixed |
| C2 | Medium | Sizes not linked to an aneurysm can't be reached in review and flag nothing. | Fixed |
| C3 | Medium | Any hyphenated MRN marks every report "to review" in the data-quality count. | Fixed |
| C4 | Medium | The build runs on the page's main thread with no progress shown (about 6 s freeze at 10,000 reports). | Fixed |
| C5 | Medium | The section 19 documents (technical, clinical methods and rule catalogue, known limitations, validation requirements) don't exist as documents of their own; the README doesn't mention ALA. | Fixed (docs) |
| A9 | Low | A negative exam between two exams that describe the aneurysm is not flagged. | Fixed |
| A10 | Low | A modality cell naming two modalities is read as the first one. | Fixed |
| B6 | Low | A free-typed reviewer location is not scrubbed in the Aneurysms sheet. | Fixed |
| B7 | Low | Some software columns lack a "(software)" label; a rejected treatment is not marked on event rows. | Fixed |
| B8 | Low | Export with no analysis result writes zeros. | Fixed |
| B9 | Low | A session file with one very large audit number loads. | Fixed |
| B10 | Low | Validation detection can pair a different artery on a shared date. | Fixed |
| B11 | Low | Wording. | Fixed |
| C6 | Low | Out-of-date "Phase" wording and plurals on the page. | Fixed |
| C7 | Low | The timeline says "no aneurysm described" for a procedure report. | Fixed |
| C8 | Low | The export sheet list is not refreshed after a review decision. | Fixed |
| C9 | Low | Run records lack the extraction version; Methods text doesn't fully match the code. | Fixed |
| C10 | Low | The data-quality report includes file and sheet names, and its wording overstates what it leaves out. | Fixed |

What the auditors found sound (with evidence in each area report):

- Patient grouping and different patients kept apart; missing MRNs reported.
- Treatment status per aneurysm; the review rule for treatment.
- Review layer kept separate from machine output; session files; old session files load.
- Dashboard sums; CSV matches Excel; metrics checked by hand.
- No network calls and no browser storage.
- Page walk with no errors; 2,000 patients and 10,000 reports in 11.5 s.
- TAL integration: only `reader.js`, `core.js` and the ALA script differ from production.

## 3. Fixes for the critical and high findings

Details, code locations and test evidence: `docs/ala/PHASE7_FIXES_REPORT.md`.

| Id | Fix |
|---|---|
| A1 | A recommendation in the sentence now only affects mentions that come after the recommendation words. An aneurysm described before them stays an aneurysm. |
| A2 | "No (definite) evidence of (interval) growth / enlargement / change / rupture / hemorrhage of the ..." is treated as a pseudo-negation: it denies the change, not the aneurysm. |
| A3 | A size in the COMPARISON section is marked as the prior exam's size. |
| A5 | "likely / probably / favored to represent / consistent with ... an infundibulum (or vessel origin, loop, junctional dilatation)" after a lesion makes it uncertain, not present. |
| A6 | "CT ANGIO" and "MR ANGIO" are recognised. Text under COMPARISON / PRIOR / HISTORY / INDICATION headings, and a modality just after "prior / previous / compared ...", no longer sets this exam's modality. |
| B1 | A patient with an aneurysm only in undated reports gets blank counts and "aneurysm described only in an undated report: not known" in the Patients sheet, and a dashboard row of their own. A patient with undated treatment reports gets a note beside "no treatment found". |

## 4. Checks after the fixes

All run on a fresh build of the fixed source (`builds/TAL-offline-ala-phase7.html`, sha256 prefix `82545976cdae0279`).

- New suite `ala/t_ala_p7fix.js`: 47 passed, 0 failed. On the code before the fixes, 37 of the 47 fail; the 10 that pass are the controls.
- All 11 ALA node suites pass: 1,149 checks. All 6 page suites pass: 260 checks.
- One existing expectation changed, in `t_ala_ingest.js`: "MRA head. Compared with prior CTA." used to give Unknown (two modalities named). It now gives MRA, which is the A6 fix. A row naming two modalities for the same exam still gives Unknown, and that case was added.
- Area A cases: 107 of 112 pass (97 before). The 5 that fail are A4, A7, A8, A9 and A10, all medium or low.
- Area B probes: gaps changed only for B1 (2 gaps to 0). The page privacy probe is unchanged (13 as expected).
- Phase 4 harnesses, fuzz, earlier probes, guards and the entity diff: same results as Phase 6 fix 3. In one blind case the review reason text is now shorter, because the aneurysm is no longer dropped from a sentence with a recommendation (A1).
- Phase 5 auditor: only the expected checks fail (by design S02, D08, D09; known limits P01, P10). Phase 5 probes: 0 gaps of 22; old session file loads.
- TAL regression: identical to the baseline (33 lines).
- Integration: only `reader.js`, `core.js` and the ALA script differ from production `TAL-offline.html`.

## 5. Is the tool ready for research use?

Spec section 17 asks for the critical and high issues to be fixed before the tool is called ready for research use. That is done.

These limits still apply:

- **Synthetic tests only.** Every test uses made-up reports. This is not clinical validation. Accuracy on real reports must be measured against expert labels (the Phase 6 validation tools) before results are used, as spec section 13 requires.
- **All 13 medium and 13 low findings are now fixed** (Dec 18; `docs/ala/PHASE7_ALL_FIXES_REPORT.md`, build `builds/TAL-offline-ala-phase7-final.html`). What remains is in `docs/ala/ALA_KNOWN_LIMITATIONS.md`.
- **Never opened in a real browser.** The page was tested in jsdom only, and exports were not opened in Windows desktop Excel.
- **Exports are pseudonymized, not de-identified.** With report sentences included, the scrub still keeps names and some identifier forms (see the limitations document); sentences are off by default.
- **Institutional approval.** Use with real reports needs Mayo IT and privacy approval first.
