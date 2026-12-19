# Aneurysm Longitudinal Analysis (ALA): Phase 0 architecture audit and plan

Date: 2026-12-17. Scope: Phase 0 only (sections 17 and 20 of Selim's spec). **No TAL file was changed.** The only new file is this report.
Everything below comes from reading `research-toolkit/source/app/` and running its existing tests on a copy in `/tmp`. Line references are to that folder.

---

## 1. Summary

- TAL is a single-page browser app built from plain JavaScript files that `build.py` inlines into one HTML file (`TAL-offline.html`; `index.html` in the GitHub repo). No framework, no bundler, no server, no network calls.
- ALA fits TAL best as a **full page registered with `RTApp.registerView`** (the same hook the Figures page uses), with its clinical logic in **new files under `source/app/ala/`** that run in Node without a browser, so every module can be tested on its own.
- Integration needs **three small edits to existing files** and nothing else: one script line in `shell.html`, one entry in `build.py`, and (only if you choose a new sidebar group) one line in `core.js`. No existing tool changes.
- **"Accio" does not exist** in TAL, the project folder, or the GitHub notes. I need to know what it refers to (decision D1).
- The existing **Report text miner** (`tools-b.js:296-412`) already pulls an "aneurysm size", but in ways your spec forbids (it takes the largest side of `4 x 3 mm`, the largest size anywhere in the report, and any number after the word). ALA must not reuse it.
- Baseline before any ALA work (copy of source, Node 22): `t_run.js` 0 fails; `t_tools.js` 257 passed 0 failed; `t_shared.js` 73/0; `t_dates.js` 29/0. UI tests (`t_ui.js` and others) need jsdom, which is not installed in this session.

---

## 2. How TAL is structured

### 2.1 Files and build
| Part | File(s) | Role |
|---|---|---|
| Page shell | `shell.html` | Sidebar, main area, one `<script>/*NAME*/</script>` placeholder per source file, in load order |
| Build | `build.py` | Replaces each placeholder with a file's text, inlines SheetJS, the SGS figure engine and its fonts, writes `index.html` |
| Spreadsheet reading | `vendor/xlsx.full.min.js` (SheetJS 0.18.5), `reader.js` (`TalRead`, background worker with fallback) | Excel/CSV to rows |
| Lab engine | `engine.js` (`LabEngine`) | Date parsing (`parseDate`, `detectDateOrder`), header-row guess, free-text scrubbing, lab logic |
| Writer | `xlsxw.js` (`XlsxW`) | Streams .xlsx files with frozen headers, filters, date formats |
| Core | `core.js` (`RT`) | Tables `{cols, rows}`, IDs (`RT.mrn`), dates (`RT.date`, per-column day/month ask-and-save), reading (`RT.readFile`), saving (`RT.toXlsx`, `RT.toCsv`, `RT.save`), tool registry, pipeline runner, groups |
| Statistics | `stats.js` (`RTStats`) | `qnorm`, `ibeta`, tests, regression, KM |
| Tools | `tools-a.js`, `tools-b.js` | 28 tools, each `RT.tool({...run(inputs, P)})`, table in, table out |
| App UI | `app.js`, `app.css` | Routing (`go`), sidebar, Data page, tool pages, pipeline, `registerView` hook |
| Figures | `sgs/` (copy of the Graphics Studio engine) | `SGS`, includes `SGS.util.sha256` |

### 2.2 Two ways to add something
1. **`RT.tool`** (`core.js:205`): a form of parameters and one `run()` that turns input tables into an output table. Good for single-pass tools and pipeline steps. Not a fit for ALA, which needs several stages, a review state that changes over time, and per-patient timelines.
2. **`RTApp.registerView(id, {label, icon, group, desc, render(mainEl, api)})`** (`app.js:52`): adds a sidebar item and a full page. `api` gives `names()`, `tables()`, `table(name)`, `pipelineResult()`, `addTable()`, `save()`, `toast()`, `go()`, `theme()`. Views must not change shared tables. **This is the recommended entry point.**

Note: `app.js` rebuilds the page with `innerHTML` on every `render()` call (`app.js:108-119`), so ALA must keep its state in its own module and redraw from it, as the Labs and Figures pages already do.

### 2.3 Conventions already set in this project (ALA will follow them)
- Patient IDs: `RT.mrn` (trimmed, leading zeros kept, case kept, never rounded, blank never matches) (`core.js:110`).
- Dates: `RT.date` with `RT.planDates`; ambiguous day/month order is decided **per column**, and when a column can be read either way the run **stops, asks, and saves the answer** (`RT.dateAnswers`) (`core.js:26-100`). Excel numbers under 1000 are never read as dates.
- Missing is never 0: risk scores, events and harmonizer all keep blanks blank and count them (`RT.ev01`, audit reports 15 and 31).
- A saved column that is missing from the table stops with a message; it is never swapped for a guess (shared fix B, `core.js:213`).
- Approval is enforced in the engine, not only in the UI (harmonizer, `harmcore.js`).
- Made-up data only in tests and samples; every test file prints `OK`/`FAIL` lines and a pass/fail count; reports go in `tool-audits/`, outputs in `test-results/`.
- No uploads, no network, nothing stored except settings in `localStorage` (theme, harmonizer recipes, templates).

---

## 3. What ALA can reuse, and what must be its own

### 3.1 Reuse (safe, already audited)
| Need | Existing piece | How |
|---|---|---|
| Read one or many workbooks, all sheets, big files | `RT.readFile` / `TalRead` worker | Each sheet becomes a table; ALA adds file name, sheet and original row number to every record |
| Patient IDs | `RT.mrn` | Same rule as every other tool |
| Dates, mixed formats | `RT.planDates`, `RT.date`, `RT.dateAnswers` | Same ask-and-save behaviour; the answer is saved with the ALA session |
| Excel and CSV output | `RT.toXlsx` (XlsxW), `RT.toCsv`, `RT.save` | One workbook, one sheet per output |
| Confidence intervals for validation | `RTStats.qnorm`, `RTStats.ibeta` | Wilson and exact (Clopper-Pearson) intervals |
| Hashes for provenance | `SGS.util.sha256` | Report text hash, run manifest hash |
| Look and feel | `app.css` classes (`rt-card`, `rt-tiles`, `rt-btn`, `rt-warnbox`, `rt-tw`), `ic()` icons, `registerView` api | Same design system, no new CSS framework |
| Free-text scrubbing (optional, for exported excerpts) | `LabEngine.scrubText` | Only if you turn on excerpt scrubbing |

### 3.2 Must be independent (new code in `ala/`)
- **All report reading logic.** The Report text miner's negation lists (`NEG_PRE`, `UNC`, `tools-b.js:297-300`) and its aneurysm size rule (`tools-b.js:356-361`: largest side of any `a x b mm`, then the largest across the report) break spec rules 4.1, 4.2 and 18.4. ALA gets its own lexicon and rules, versioned separately. The Report text miner is left exactly as it is.
- Aneurysm entities, anatomy, measurements, longitudinal matching, treatment, phases, classifications, review store, cohort statistics, ALA exports, validation.
- Pseudonymization: a small ALA module that follows the De-identifier's rules (random study ID order, cryptographic random numbers, crosswalk kept as a separate file) rather than calling the De-identifier tool on each output sheet, which would couple the two and risk different IDs per sheet.

---

## 4. Proposed module structure

All new files live in `source/app/ala/`. Each is a self-contained file in the same style as `core.js` (works as a browser script and as a Node `require`). Clinical logic files never touch the page; UI files never contain clinical rules.

| # (spec 15) | File | Contents |
|---|---|---|
| — | `ala/schema.js` | Record shapes (JSDoc types), enums, missing-data states, `ALA_VERSION`, `RULES_VERSION`, validators that throw on a malformed record |
| 1 | `ala/ingest.js` | Column mapping (MRN, date, report, optional modality), preview, mapping validation, source provenance (file, sheet, row) |
| 2 | `ala/validate_input.js` | Missing MRN/date/text, unreadable dates, exact duplicates (same MRN, date and text hash), possible duplicates (same MRN and date, different text), warnings with reasons |
| 3 | `ala/cohort.js` | Patient grouping by `RT.mrn`, chronological order, stable report IDs, same-day ordering flags |
| 4 | `ala/text.js` | Section detection (history, technique, comparison, findings, impression, recommendation), sentence and clause splitting with character offsets |
| 4 | `ala/context.js` | Context rules: negation, uncertainty, historical, comparison, family history, recommendation, planned vs done, hypothetical; each with a scope and a rule ID |
| 5 | `ala/anatomy.js` | Laterality, artery, segment and branch lexicon (ICA segments incl. ophthalmic/PCOM/AChA/terminus, MCA M1/bifurcation/M2, ACA A1/A2, ACOM, pericallosal, basilar tip/trunk, SCA, PICA, vertebral, VBJ, PCA); normalised location plus how specific it is |
| 5 | `ala/entities.js` | Aneurysm mentions (saccular, fusiform, dissecting, blister, pseudoaneurysm, "outpouching"); infundibulum and junctional dilatation kept apart and flagged, not counted as aneurysm; status: present, negated, uncertain, historical, family |
| 6 | `ala/measure.js` | Measurement grammar (single, 2D, 3D, approximate, ranges, mm/cm, "previously X now Y"), dimension labels (max, height, width, length, neck, dome, unspecified), exclusion of non-aneurysm numbers (vessel calibre, hematoma, infarct, cyst, series/image numbers), link to the nearest compatible aneurysm mention with a stated reason |
| 7 | `ala/statements.js` | Radiologist longitudinal statements (enlarged, stable, unchanged, decreased, new, not visualised, hard to compare), kept separate from computed changes |
| 8 | `ala/match.js` | Same-aneurysm linking within a patient; rule-based verdict Match / Uncertain / Different with the reasons listed; never auto-links an uncertain pair |
| 8 | `ala/treatment.js` | Procedures (clipping, coiling, stent-assisted, balloon-assisted, flow diversion, stent, other, unspecified), completed vs planned vs historical, device evidence (coils, clip, flow diverter) as "evidence of prior treatment, date unknown" |
| 9 | `ala/timeline.js` + `ala/pretreat.js` | Treatment boundary per aneurysm, phase of every exam (pre, treatment, post, uncertain), the 8 pretreatment categories, comparisons only between the same dimension |
| 10 | `ala/posttreat.js` | Occlusion status, residual filling, recanalization, recurrence, de novo, retreatment recommended vs performed, stent/flow diverter/parent vessel findings; "not mentioned" kept as missing |
| 11 | `ala/review.js` | Review decisions stored beside machine values, never over them; effective value = reviewed value if any, else machine value; split and merge of aneurysms; audit trail |
| 12 | `ala/stats.js` | Cohort counts with denominators, patient-level counted once, aneurysm-level counted per aneurysm |
| 13 | `ala/export.js` | Excel and CSV outputs (8 sheets in spec 11), methods and category definitions, optional pseudonymization with a separate crosswalk |
| 14 | `ala/provenance.js` | Run manifest (versions, settings, date answers, input hashes, time), evidence links from every derived value to report, sentence and rule |
| 13.x | `ala/reference.js` | Expert reference labels kept apart from predictions; metrics with intervals; patient-level split |
| UI | `ala/ui_*.js` | Import, extraction review, aneurysms and timelines, dashboard, export, validation pages; drawn only from module state |
| — | `ala/ala.js` | Glue: wires modules into one session object and calls `RTApp.registerView('ala', ...)` |

Load order in `shell.html`: after `/*APP*/` (because `RTApp` is created at the end of `app.js`). Build: one new entry in `build.py` that joins the `ala/` files in a fixed order.

Size: today's build is about 2.1 MB. ALA should add roughly 150 to 300 KB of text.

---

## 5. Proposed data model

All IDs are stable within a session and derived from inputs, so a re-run on the same files gives the same IDs. Every derived value carries `evidence` (report ID, sentence index, character span, exact text) and `rule` (rule ID and `RULES_VERSION`).

```
ImportSource   { sourceId, fileName, sheet, rowCount, sha256, mapping{mrn,date,report,modality?} }
Report         { reportId, sourceId, rowNumber, mrnRaw, mrn, patientKey,
                 dateRaw, date, dateState: 'ok'|'missing'|'unreadable'|'asked',
                 modalityRaw, modality: 'CTA'|'MRA'|'DSA'|'Unknown', modalitySource: 'column'|'inferred'|'none',
                 text (unchanged), textHash, duplicateOf?, warnings[] }
Sentence       { reportId, idx, section, start, end, text }
Mention        { mentionId, reportId, sentenceIdx, span, kind, status: 'present'|'negated'|'uncertain'|'historical'|'family',
                 location{ side:'L'|'R'|'midline'|'bilateral'|'unknown', artery, segment, branch, raw, specificity },
                 morphology?, certainty: 'explicit'|'qualified'|'unclear', rule }
Measurement    { measId, reportId, sentenceIdx, mentionId|null, linkReason, raw, values[], unit, valuesMm[],
                 dims, dimType:'max'|'height'|'width'|'length'|'neck'|'dome'|'3D'|'unspecified',
                 approx, time:'current'|'prior', rule }
Statement      { stmtId, reportId, sentenceIdx, kind:'enlarged'|'stable'|'decreased'|'new'|'not-visualised'|'not-comparable',
                 mentionId|null, scope:'one'|'all'|'unclear', raw, rule }
TreatmentEvent { eventId, patientKey, aneurysmId|null, type, date|null, dateState:'known'|'unknown'|'approximate',
                 status:'completed'|'planned'|'historical'|'uncertain', staged?, isRetreatment?, source:'procedure-report'|'later-reference'|'procedure-table', evidence[] }
Aneurysm       { aneurysmId ('P0007-A2'), patientKey, links[{mentionId, verdict:'match'|'uncertain', reasons[]}], location, firstSeen }
ExamPhase      { reportId, aneurysmId, phase:'pre'|'treatment'|'post'|'uncertain', reason }
Comparison     { aneurysmId, fromMeasId, toMeasId, dimType, deltaMm, pct, comparable, whyNot?, sameModality }
PretreatResult { aneurysmId, category (8 in spec 4.5), statements[], comparisons[], basis, missingStates[] }
PostFinding    { findingId, aneurysmId, reportId, kind, status, evidence, rule }
ReviewDecision { decisionId, targetType, targetId, field, machineValue, reviewedValue,
                 action:'confirm'|'reject'|'correct'|'split'|'merge', reviewer, timestamp, reason }
ReferenceLabel { labelId, patientKey, aneurysmRef, field, value, annotator, timestamp }   // kept apart from predictions
RunManifest    { alaVersion, rulesVersion, settings, dateAnswers, sources[], startedAt, sha256 }
```

Confidence: no numeric scores. Each extraction gets a **named certainty level** that comes from explicit, documented conditions (for example "explicit: side, artery and size in one sentence"), so nothing looks more precise than it is (spec 18.13).

Missing-data states (spec 12) are an enum in `schema.js`: MRN missing, date missing, date unreadable, modality unknown, location unknown, measurement unavailable, dimension unclear, treatment date unknown, follow-up unavailable, match uncertain, extraction incomplete. A blank is never turned into 0, "absent", "untreated", "occluded" or "stable".

---

## 6. Key clinical rules (how the spec maps to code)

- **Treatment boundary**: the first treatment event for that aneurysm with a known date. Exams on the same day as treatment, and exams between two dates when the treatment date is unknown, get phase `uncertain` and wait for review (spec 5.1). Device evidence without a date never sets the boundary by itself.
- **Pretreatment comparisons**: only pre-phase exams, same aneurysm (verdict `match` or reviewer-confirmed), same `dimType`, and by default the same modality. Neck is never compared with sac. When dimension orientation is unclear, values are kept and the comparison is marked not comparable.
- **Single exam**: always "Insufficient longitudinal data", never stable (spec 4.5).
- **Explicit vs computed**: radiologist statements and computed changes are separate fields and separate columns; the category records which one it rests on.
- **Post-treatment**: "no residual filling" is explicit evidence; no mention is "not reported". Residual filling, recurrence and de novo aneurysm are three different kinds.
- **Plural statements** ("the aneurysms are stable") in a patient with several aneurysms get scope `all` or `unclear` and are not applied to one aneurysm without review.

---

## 7. Testing strategy

- **Style**: same as TAL: plain Node files `ala/t_ala_<module>.js`, `OK`/`FAIL` lines and a final count, exit code 1 on any failure. Output saved to `test-results/ala/`.
- **Data**: a synthetic corpus written for these tests (`ala/fixtures/`), each report with a hand-written expected result (gold JSON) next to it. Invented MRNs (for example `SYN0001`), no real phrasing copied from any patient report.
- **Coverage**: every item in spec section 16, one or more cases each, plus invariants checked over the whole corpus:
  - no post-treatment measurement is ever used in a pretreatment comparison;
  - no single-exam aneurysm is ever stable;
  - no blank ever becomes 0, negative, untreated or occluded;
  - two aneurysms are never linked without a `match` verdict or a review decision;
  - original report text is byte-identical after a run;
  - review decisions never change the stored machine value;
  - patient counts equal distinct patients; aneurysm counts equal distinct aneurysm IDs.
- **Regression of TAL**: before and after each phase, run `t_run.js`, `t_tools.js`, `t_shared.js`, `t_dates.js` and the other existing suites, and compare with the baseline in section 1. With jsdom available, also `t_ui.js` (every page still renders) plus a new `t_ala_ui.js`.
- **Honesty about scope**: passing tests show the code does what the rules say on invented text. They do not show clinical accuracy. That needs the reference-standard validation in Phase 6 on your own reports, on a Mayo computer.

---

## 8. Risks

### 8.1 Technical
| Risk | Effect | Mitigation |
|---|---|---|
| `build.py` in the shared folder hardcodes `D='/home/user/app/'`; the repo has a portable version | Building from the shared folder fails unless copied there; two build scripts can drift | Use the repo's portable build.py as the one version when Phase 1 starts (needs your OK, decision D7) |
| `app.js` redraws pages with `innerHTML` on every render | Lost form state, slow redraw with thousands of reports | ALA keeps its own state, draws long lists in pages of rows |
| Large cohorts (thousands of reports, long texts) on the main thread | Page freezes during extraction | Run extraction in a worker built from inline script tags, the same way `reader.js` does (Phase 2) |
| jsdom not installed here | UI tests can't run in this session | Install jsdom in `/tmp` for testing only (earlier sessions did this); nothing added to the app |
| Two copies of the code (shared folder and GitHub) | Confusion about which is current | Work in the shared folder; push only when you say |
| SheetJS 0.18.5 has known issues with crafted files | Mainly a concern for files from outside Mayo | Unchanged; noted |

### 8.2 Clinical
| Risk | Example | Mitigation |
|---|---|---|
| Infundibulum or junctional dilatation read as aneurysm | "PCOM infundibulum, not an aneurysm" | Separate kind, flagged, not counted |
| Same aneurysm, different names | "L ICA at PCOM origin" vs "left PCOM aneurysm"; "ACOM" vs "A1/A2 junction" | Anatomy lexicon with compatible-location sets; uncertain unless clearly compatible |
| Different aneurysms, similar names | two right MCA aneurysms (bifurcation and M2) | Segment and size plausibility; uncertain when segment missing |
| Copy-forward text | prior impression pasted forward with "stable" | Flag identical sentences across exams; statement kept but marked "repeated text" |
| Comparison with a study not in the dataset | "compared with outside CTA 2019" | Statement kept; computed comparison unavailable |
| Cross-modality differences | DSA 3D rotational vs CTA axial | Same-modality comparisons by default (D4) |
| Unit and decimal errors | "0.4 cm", "45 mm" for a small aneurysm | Unit normalised; implausible sizes flagged, never silently fixed |
| Treatment dates absent from imaging reports | "status post coiling" with no date | Date unknown, phase uncertain, review; optional procedure table (D5) |
| Same-day diagnostic DSA and coiling | pre/post order within a day unclear | Phase uncertain for same-day exams |
| Plural statements in multi-aneurysm patients | "aneurysms unchanged" | Scope `all`/`unclear`, review |
| Growth threshold | 4.0 to 4.5 mm | No built-in threshold (D3) |
| Bilateral and midline lesions | ACOM, basilar tip have no side | `midline`, not `unknown` |

### 8.3 Privacy
- Reports carry PHI. ALA, like the rest of TAL, makes no network calls. I confirmed the current build has no `fetch`, `XMLHttpRequest` or font links in it.
- Review sessions and exports hold MRNs and report excerpts; ALA will label them as identifiable and never store them in browser storage on its own (D6).
- Real reports should be used only in the offline copy, on a Mayo computer, after Mayo IT and IRB approval, as with the Labs tool.

---

## 9. Phased implementation plan (each phase stops for your review)

| Phase | Builds | Done when |
|---|---|---|
| 1 Ingestion and cohort | ALA page (Import step), mapping, preview, validation, duplicates, date ask-and-save, patient grouping, data-quality report; integration edits (shell.html, build.py, group) | Tests for spec 16 "Patient grouping" pass; existing suites unchanged |
| 2 Extraction | text, context, anatomy, entities, measure, statements; "Extraction review" page showing each mention with its sentence | Tests for "Aneurysm identification" and "Measurement extraction" pass; you look at extraction on synthetic examples before Phase 3 |
| 3 Matching and pretreatment | match, timeline, pretreat | Tests for "Longitudinal matching" and "Pretreatment" pass |
| 4 Treatment and post-treatment | treatment, posttreat, optional procedure table | Tests for "Treatment" and "Post-treatment" pass |
| 5 Review and dashboard | review store and audit trail, dashboard, patient and aneurysm timelines | Safety invariants pass; review never alters machine values |
| 6 Exports and validation | export (8 sheets, methods), pseudonymization, reference labels and metrics | Export tests pass; validation workflow runs on synthetic labels |
| 7 Independent audit | Audit report in `tool-audits/`, fixes for critical and high findings | Report delivered |

At the end of each phase: files created or changed, what works, exact test commands and results, limits, clinical risks, and whether it's ready for review. No commits, pushes, branch changes or releases without your word.

---

## 10. Decisions for you (with recommended defaults)

| # | Decision | Recommended default |
|---|---|---|
| D1 | What is "Accio"? Nothing by that name is in TAL or the project folder | Until you say, ALA treats the existing Report text miner as off-limits too and reuses none of its text logic |
| D2 | Where ALA sits in the sidebar | A new "Imaging" group (one line in `core.js`); later imaging tools can join it. Alternative: under "Clinical variables", with no change to `core.js` |
| D3 | Size change needed for "Quantitative increase" or "Possible decrease" | No built-in number. You enter your protocol's threshold (mm and/or %) once; it is printed in the methods. Until it is set, computed changes are shown but those two categories are not assigned |
| D4 | Compare sizes across modalities (CTA vs MRA vs DSA)? | Same modality only by default; cross-modality differences shown and labelled "not compared by default" |
| D5 | Treatment dates are often missing from imaging reports. Allow an optional procedures table (MRN, date, procedure)? | Yes, optional; without it, unknown dates go to review |
| D6 | How review work is kept | In memory, plus "Save review session" and "Load review session" files that are labelled as identifiable; nothing written to browser storage |
| D7 | Make the shared folder's `build.py` the repo's portable version when Phase 1 starts | Yes (it's needed anyway to add ALA's files) |
| D8 | Pseudonymized research exports | On by default for exports, with the crosswalk saved as a separate file and the export labelled "pseudonymized, not de-identified" |
| D9 | Reviewer name in the audit trail | Initials typed once per session (no accounts) |
| D10 | Start Phase 1 (ingestion and cohort) | After you approve this plan and D1 to D9 |
