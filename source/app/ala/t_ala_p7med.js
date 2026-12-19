// ALA Phase 7 medium and low fixes: tests for the medium and low findings of the Phase 7 independent audit
// (tool-audits/ala-phase7-independent-audit.md): sizes (A4, A7, A8, A11), A9, A10, exports (B2-B8, B11), scrub (B5),
// session files (B9), validation matching (B10), review selection and data checks (C2, C3), the stepped build (C4),
// page wording (C6, C7, C8, C10) and run records (C9). The page-level checks for C1, C4 and C8 are also run by the
// auditors' page probes (docs/ala/phase7/audit/C/p4, p6, p14). Cases follow the auditors' probes on made-up rows (SYN
// patient numbers, invented report text). Expected values were written from the audit findings, not copied from the
// program's output. Run from source/app: node ala/t_ala_p7med.js
const crypto = require('crypto');
const fs = require('fs'); const path = require('path');
require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js'), VAL = require('./validate_input.js');
const PT = require('./pretreat.js'), ST = require('./stats.js'), REV = require('./review.js'), SC = require('./schema.js');
const PS = require('./pseudo.js'), EX = require('./export.js'), RF = require('./reference.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const J = JSON.stringify;
let tick = 0; const now = () => new Date(Date.UTC(2026, 11, 18, 18, 0, tick++)).toISOString();

function build(rows) {
  const aoa = [['MRN', 'Exam Date', 'Modality', 'Report']].concat(rows);
  const book = { order: ['S'], sheets: { S: { rows: aoa, offset: 0 } } };
  const file = { name: 'SYN-p7med.xlsx', size: 1, sha256: crypto.createHash('sha256').update(J(aoa)).digest('hex') };
  const srcs = ING.sourcesFromBook(book, file);
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = true; }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 18) });
  if (!res.ok) throw new Error('import failed');
  const found = VAL.check(res.reports), cohort = COH.build(res.reports);
  const quality = VAL.summary(srcs, include, res.reports, cohort, found);
  const extraction = X.cohort(res.reports);
  const longit = PT.run(cohort, extraction, { events: [] });
  return { reports: res.reports, found, cohort, quality, extraction, longit, longitMachine: longit, procedures: { sources: [], rows: [], events: [] }, files: [file], at: new Date(0) };
}
const H = (m, d, mod, t) => [m, d, mod, t];
const anes = (B) => B.longit.patients.flatMap((p) => p.aneurysms);
const cmps = (a) => (a ? a.pretreatment.comparisons : []);
const exportOf = (B, opts) => { const cw = PS.assign(PS.create({ now }), B.cohort.patients.map((p) => p.mrn)); return { cw, E: EX.build(B, null, Object.assign({ crosswalk: cw, files: B.files.map((f) => ({ name: f.name, sha256: f.sha256 })) }, opts || {})) }; };
const sheet = (E, n) => E.sheets.find((s) => s.name === n);
// a labelled sheet keeps its title in cols and its column names in the first row (export.js toSheets)
const heads = (t) => (t.cols.length === 1 && Array.isArray(t.rows[0]) && t.rows[0].length > 1 ? t.rows[0] : t.cols);

/* ---------- A4: a size written as a limit is not compared ---------- */
for (const [k, r1, r2] of [
  ['B1', 'IMPRESSION: Tiny (less than 2 mm) right MCA bifurcation aneurysm.', 'IMPRESSION: 2 mm right MCA bifurcation aneurysm.'],
  ['B2', 'IMPRESSION: Left PCOM aneurysm, <3 mm.', 'IMPRESSION: Left PCOM aneurysm, 3 mm.'],
  ['B3', 'IMPRESSION: Giant basilar tip aneurysm, greater than 25 mm.', 'IMPRESSION: Giant basilar tip aneurysm, 25 mm.'],
  ['B4', 'IMPRESSION: Right PCOM aneurysm measuring less than 3 mm.', 'IMPRESSION: Right PCOM aneurysm measuring 2 mm.']]) {
  const B = build([H('SYN-' + k, '2019-01-01', 'CTA', r1), H('SYN-' + k, '2020-01-01', 'CTA', r2)]); const a = anes(B);
  ok(a.length === 1 && !cmps(a[0]).some((c) => c.comparable), `A4 ${k}: a size written as a limit is not compared (${J(cmps(a[0]).map((c) => [c.from, c.to, c.comparable]))})`);
  ok(a.length === 1 && !['No documented interval change', 'Possible decrease', 'Quantitative increase'].includes(a[0].category), `A4 ${k}: no change, decrease or increase is computed from a limit (${a[0] && a[0].category})`);
}

/* ---------- A7: a size given as history is shown but not compared ---------- */
for (const [k, r1, r2, mod] of [
  ['H1', 'IMPRESSION: History of a 3 mm right MCA bifurcation aneurysm. No other findings.', 'IMPRESSION: 5 mm right MCA bifurcation aneurysm.', 'CTA'],
  ['H2', 'FINDINGS: Known history of 4 mm left PCOM aneurysm. Vessels otherwise normal.', 'IMPRESSION: 4 mm left PCOM aneurysm.', 'MRA']]) {
  const B = build([H('SYN-' + k, '2019-01-01', mod, r1), H('SYN-' + k, '2020-01-01', mod, r2)]); const a = anes(B);
  ok(a.length >= 1 && !a.some((x) => cmps(x).some((c) => c.comparable)), `A7 ${k}: a historical size is not compared with a current one (${J(a.map((x) => cmps(x).map((c) => [c.from, c.to, c.comparable])))})`);
  ok(!a.some((x) => ['Quantitative increase', 'No documented interval change'].includes(x.category)), `A7 ${k}: no size category from a historical size (${J(a.map((x) => x.category))})`);
}

/* ---------- A8: a count phrase followed by a list of aneurysms ---------- */
{
  const B = build([H('SYN-W1', '2020-01-01', 'CTA', 'IMPRESSION: Two right MCA aneurysms: an M1 segment aneurysm measuring 2 mm and a bifurcation aneurysm measuring 5 mm.')]);
  const a = anes(B); const sizes = a.map((x) => x.observations.flatMap((o) => o.current.map((m) => m.valuesMm && m.valuesMm[0]))).flat().sort();
  ok(a.length === 2, `A8 W1: two aneurysm records, not three (${J(a.map((x) => x.label))})`);
  ok(J(sizes) === J([2, 5]), `A8 W1: the 2 mm and the 5 mm each belong to one aneurysm (${J(sizes)})`);
  ok(a.every((x) => x.location && x.location.side === 'R' && x.location.artery === 'MCA'), `A8 W1: both keep right MCA from the count phrase (${J(a.map((x) => x.location))})`);
}

/* ---------- A11: an exam that describes only a possible aneurysm ---------- */
{
  const B = build([H('SYN-U6', '2019-01-01', 'CTA', 'IMPRESSION: A 2 mm right MCA bifurcation aneurysm cannot be excluded.'), H('SYN-U6', '2020-01-01', 'CTA', 'IMPRESSION: 3 mm right MCA bifurcation aneurysm.')]);
  const a = anes(B);
  ok(a.length === 1 && !cmps(a[0]).some((c) => c.comparable), `A11 U6: a size on an exam with only uncertain wording is not compared (${J(cmps(a[0]).map((c) => [c.from, c.to, c.comparable]))})`);
  ok(a.length === 1 && a[0].category !== 'Quantitative increase', `A11 U6: no quantitative increase from an uncertain exam (${a[0] && a[0].category})`);
}
{
  const B = build([H('SYN-U7', '2020-01-01', 'CTA', 'IMPRESSION: Small outpouching at the right MCA bifurcation, which could represent a small aneurysm.')]);
  const L = B.extraction.byId.get(B.reports[0].reportId).lesions;
  ok(L.some((l) => l.status === 'uncertain' && (l.flags || []).includes('outpouching_possible_aneurysm')), `A11 U7: an outpouching that could be an aneurysm is an uncertain finding flagged as a possible aneurysm (${J(L.map((l) => [l.kind, l.status, l.flags]))})`);
}

/* ---------- A9: a negative exam between two exams that describe the aneurysm ---------- */
{
  const B = build([H('SYN-G1', '2019-01-01', 'CTA', 'IMPRESSION: 3 mm left PCOM aneurysm.'), H('SYN-G1', '2020-01-01', 'CTA', 'IMPRESSION: No intracranial aneurysm.'), H('SYN-G1', '2021-01-01', 'CTA', 'IMPRESSION: 3 mm left PCOM aneurysm.')]);
  const a = anes(B)[0];
  ok(a && a.flags.includes('negative_exam_between'), `A9 G1: the aneurysm is flagged (${J(a && a.flags)})`);
  ok(a && a.needsReview.some((x) => /exam between two exams .*states no aneurysm .*CTA 2020-01-01/.test(x)), `A9 G1: a review item names the exam in between (${J(a && a.needsReview)})`);
  const C = build([H('SYN-G2', '2019-01-01', 'CTA', 'IMPRESSION: 3 mm left PCOM aneurysm.'), H('SYN-G2', '2020-01-01', 'CTA', 'IMPRESSION: Stable 3 mm left PCOM aneurysm.'), H('SYN-G2', '2021-01-01', 'CTA', 'IMPRESSION: 3 mm left PCOM aneurysm.')]);
  ok(!anes(C)[0].flags.includes('negative_exam_between'), 'A9 G2 control: three exams that all describe it raise no such flag');
}

/* ---------- A10: a modality value naming two kinds ---------- */
for (const [v, want] of [['CTA HEAD AND CEREBRAL ANGIOGRAM', 'Unknown'], ['CTA + DSA', 'Unknown'], ['MRA BRAIN / CATHETER ANGIOGRAPHY', 'Unknown'], ['CT ANGIOGRAPHY HEAD', 'CTA'], ['MR ANGIOGRAM', 'MRA'], ['CEREBRAL ANGIOGRAM', 'DSA'], ['Computed tomography angiography', 'CTA']]) {
  const r = ING.modalityFromColumn(v);
  ok(r.modality === want && (want !== 'Unknown' || r.flags.includes('modality_conflict_text')), `A10: "${v}" reads as ${want} (${J(r)})`);
}
{
  const B = build([H('SYN-K1', '2019-01-01', 'CTA', 'IMPRESSION: 4 mm right MCA bifurcation aneurysm.'), H('SYN-K1', '2020-01-01', 'CTA + DSA', 'IMPRESSION: 5 mm right MCA bifurcation aneurysm.')]);
  const a = anes(B)[0];
  ok(a && !cmps(a).some((c) => c.comparable), `A10 K1: a "CTA + DSA" exam is not compared as CTA (${J(cmps(a).map((c) => [c.fromModality, c.toModality, c.comparable]))})`);
  ok(/More than one modality name appears in the modality value/.test(SC.WARN.modality_conflict_text.text), 'A10: the warning text says the modality value can name two kinds');
}

/* ---------- C2: a size given to no single aneurysm goes to review ---------- */
{
  const B = build([H('SYN-U1', '2021-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm and left ICA ophthalmic segment aneurysm. The larger measures 4 mm.'), H('SYN-U1', '2022-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm and left ICA ophthalmic segment aneurysm. The larger measures 6 mm.')]);
  const a = anes(B); const unl = B.extraction.byId.get(B.reports[0].reportId).measurements.filter((m) => m.status === 'unlinked');
  // fixes audit FC-10: no branch that passes by itself; this wording must leave the size unlinked
  ok(unl.length > 0, `C2: "The larger measures 4 mm" with two aneurysms is given to neither (${J(B.extraction.byId.get(B.reports[0].reportId).measurements.map((m) => [m.raw, m.status, m.linkRule]))})`);
  ok(a.length === 2 && a.every((x) => x.flags.includes('size_not_linked') && x.needsReview.some((z) => /not given to one aneurysm/.test(z))), `C2: every aneurysm of the exam gets the review item (${J(a.map((x) => x.needsReview))})`);
}

/* ---------- C3: an MRN with a hyphen is a note, not a reason to review ---------- */
{
  ok(SC.WARN.mrn_unusual.level === 'info', `C3: mrn_unusual is an information note (${SC.WARN.mrn_unusual.level})`);
  const B = build([H('SYN-001', '2020-01-01', 'CTA', 'IMPRESSION: 3 mm right MCA bifurcation aneurysm.'), H('SYN-002', '2020-01-01', 'CTA', 'IMPRESSION: No intracranial aneurysm.')]);
  const D = ST.dashboard ? null : null; void D;
  const issues = (B.quality.issues || []).filter((x) => (x.codes || [x.code]).includes('mrn_unusual'));
  ok(!issues.length, `C3: hyphenated MRNs put no report on the review list (${issues.length})`);
}

/* ---------- C4: the stepped extraction gives the same result ---------- */
(async () => {
  const rows = []; for (let p = 0; p < 40; p++) for (let k = 0; k < 3; k++) rows.push(H('SYN' + (5000 + p), `${2018 + k}-02-0${1 + k}`, k % 2 ? 'MRA' : 'CTA', `IMPRESSION: ${3 + k} mm ${['right MCA bifurcation', 'left PCOM', 'basilar tip'][p % 3]} aneurysm. No other findings.`));
  const B = build(rows);
  let calls = 0; const pause = () => { calls++; return Promise.resolve(); };
  const C = await X.cohortChunked(B.reports, () => {}, pause, 25);
  const strip = (x) => J([...x.byId.entries()].map(([k, v]) => [k, v.state, v.lesions.length, v.measurements.map((m) => m.raw)]));
  ok(strip(C) === strip(B.extraction), 'C4: the stepped extraction gives the same findings as the one-step extraction');
  ok(calls >= 4, `C4: the stepped extraction pauses between chunks (${calls} pauses for ${B.reports.length} reports)`);
  const ui = fs.readFileSync(path.join(__dirname, 'ui.js'), 'utf8');
  ok(/BIG_BUILD = 2000/.test(ui) && /data-ala="build" \$\{S\.building(?: \|\| S\.busy)? \? 'disabled' : ''\}/.test(ui) && /role="status" aria-live="polite"/.test(ui), 'C4: the page locks the Build button and shows progress for a large import');

  /* ---------- B2, B4, B7: treatment events and reviewed columns ---------- */
  {
    const T = build([H('SYN-T1', '2019-01-01', 'CTA', 'IMPRESSION: 5 mm right MCA bifurcation aneurysm.'), H('SYN-T1', '2020-06-01', 'CTA', 'IMPRESSION: Status post coiling of the right MCA bifurcation aneurysm. No residual filling.')]);
    const { E } = exportOf(T);
    const te = sheet(E, 'Treatment events'); const hd = heads(te.table);
    const ci = (n) => hd.indexOf(n);
    ok(['Treatment date (software)', 'Treatment date (reviewed)', 'Type (software)', 'Type (reviewed)', 'Review status', 'Exam date (software)'].every((n) => ci(n) >= 0), `B7: treatment events name software and reviewed columns (${J(hd)})`);
    const body = te.table.rows.filter((r) => r !== hd);
    const words = body.filter((r) => r[ci('Source (software)')] === 'report words');
    ok(words.length >= 1 && words.every((r) => /^not known/.test(r[ci('Treatment date (software)')]) && r[ci('Exam date (software)')] === '2020-06-01'), `B2: a treatment read from report words has no treatment date; the exam date has its own column (${J(words.map((r) => [r[ci('Exam date (software)')], r[ci('Treatment date (software)')]]))})`);
    ok(body.every((r) => r[ci('Review status')] === 'not reviewed'), 'B7: with no review, each event says "not reviewed"');
    const ef = sheet(E, 'Exam findings'); const eh = heads(ef.table);
    ok(['Exam date (software)', 'Exam date (reviewed)', 'Modality (software)', 'Modality (reviewed)', 'Sizes (software)', 'Sizes (reviewed)'].every((n) => eh.includes(n)), `B4: exam findings put reviewed values beside the software values (${J(eh)})`);
  }

  /* ---------- IA-6 (open since the Phase 4 fix 8 audit): hedged device wording in an "artifact limits evaluation" sentence ---------- */
{
  const B = build([H('SYN-I6', '2023-01-01', 'CTA', 'IMPRESSION: 5 mm left MCA bifurcation aneurysm.'), H('SYN-I6', '2024-06-01', 'CTA', 'FINDINGS: Streak artifact, possibly from a clip, limits evaluation of the left MCA bifurcation aneurysm.')]);
  const a = anes(B);
  ok(a.length === 1 && a[0].observations.length === 2, `IA-6: "limits evaluation of the ... aneurysm" still describes the aneurysm (${a.length} aneurysms, ${a[0] && a[0].observations.length} exams)`);
  ok(a.length === 1 && a[0].needsReview.some((r) => /not a clear treatment statement/.test(r) && /clip/.test(r)), `IA-6: "possibly from a clip" goes to review, not silently to no treatment (${J(a[0] && a[0].needsReview)})`);
  const C = build([H('SYN-I6b', '2023-01-01', 'CTA', 'INDICATION: Evaluation for aneurysm. IMPRESSION: No intracranial aneurysm.')]);
  ok(C.extraction.byId.get(C.reports[0].reportId).lesions.length === 0, 'IA-6 control: "evaluation for aneurysm" is still hypothetical');
}

/* ---------- B8: no analysis, no export ---------- */
  {
    const B0 = build([H('SYN-N1', '2020-01-01', 'CTA', 'IMPRESSION: 3 mm right MCA bifurcation aneurysm.')]); B0.longit = null; B0.longitMachine = null;
    let err = ''; try { exportOf(B0); } catch (e) { err = e.message; }
    ok(/analysis is not available/.test(err), `B8: an export with no analysis result is refused (${err})`);
    ok(/noAn/.test(ui) && /nothing to export/.test(ui), 'B8: the export page locks saving when there is no analysis');
  }

  /* ---------- B3: aneurysm labels after a re-run keep the software numbers ---------- */
  {
    const o = (id) => ({ obsId: id });
    const LS = { patients: [{ mrn: 'SYN-M', aneurysms: [{ aneurysmId: 'P1-A1', observations: [o('r1:L1'), o('r2:L1')] }, { aneurysmId: 'P1-A2', observations: [o('r3:L1')] }] }] };
    const LR = { patients: [{ mrn: 'SYN-M', aneurysms: [{ aneurysmId: 'P1-A1', observations: [o('r3:L1')] }, { aneurysmId: 'P1-A2', observations: [o('r1:L1')] }, { aneurysmId: 'P1-A3', observations: [o('r2:L1')] }, { aneurysmId: 'P1-A4', observations: [o('r9:L1')] }] }] };
    const R = EX.relabelOf({ longit: LR, longitMachine: LS });
    const lab = (id) => (R.get(`SYN-M|${id}`) || {}).lab;
    ok(lab('P1-A1') === 'A2', `B3: the re-run aneurysm holding the software A2 exam keeps the label A2 (${lab('P1-A1')})`);
    ok(lab('P1-A2') === 'A1' && lab('P1-A3') === 'A1b', `B3: a software aneurysm split in two keeps A1 and A1b (${lab('P1-A2')}, ${lab('P1-A3')})`);
    ok(lab('P1-A4') === 'N1', `B3 (fixes audit FB-7): an aneurysm with no software exam gets N1 (${lab('P1-A4')})`);
    ok(EX.relabelOf({ longit: LS, longitMachine: LS }).size === 0, 'B3: with no re-run, nothing is relabelled');
  }

  /* ---------- B5: look-alike characters before the scrub ---------- */
  for (const [t, bad] of [['MRN SYN\u201377011 seen', 'SYN'], ['SYN\u00a077011 here', '77011'], ['call 555\u2013123\u20134567', '4567'], ['MRN\uff1a SYN77011', '77011'], ['SYN\u200b77011', '77011'], ['\uff33\uff39\uff2e\uff17\uff17\uff10\uff11\uff11', '\uff17'], ['SYN_77011', '77011']]) {
    const s = PS.scrub(t, 'SYN77011', 'ALA-0001');
    ok(!s.includes(bad), `B5: ${J(t)} is scrubbed (${J(s)})`);
  }
  ok(/every kind of dash or minus sign/.test(PS.SCRUB_TEXT), 'B5: the scrub description names the look-alike characters');

  /* ---------- B9: a session file with an impossible audit number ---------- */
  {
    const store = REV.create({ now }); REV.setReviewer(store, 'AB'); const txt = REV.toSession(store, { files: [] });
    const o9 = JSON.parse(txt); o9.audit[o9.audit.length - 1].seq = 2e7;
    const t0 = Date.now(); const r9 = REV.fromSession(JSON.stringify(o9), { files: [], now }); const ms = Date.now() - t0;
    ok(!r9.ok && /numbered 20,000,000/.test(r9.error), `B9: a file with one entry numbered 20,000,000 is refused (${r9.error || 'loaded'})`);
    ok(ms < 200, `B9: refused at once (${ms} ms)`);
    ok(/has \d+ entries,/.test(r9.error) && !/entrys/.test(r9.error), 'B9: the refusal counts entries in plain words ("4 entries", not "4 entrys")');
    const o10 = JSON.parse(txt); o10.audit[o10.audit.length - 1].seq = 40; const r10 = REV.fromSession(JSON.stringify(o10), { files: [], now });
    ok(r10.ok && r10.warnings.some((w) => /entries \d+ to 39 are missing/.test(w)), `B9: a small gap still loads with the missing entries named (${J(r10.warnings)})`);
  }

  /* ---------- B10: a reference and a software aneurysm on different arteries are not one match ---------- */
  {
    const src = fs.readFileSync(path.join(__dirname, 'reference.js'), 'utf8');
    ok(/if \(artDiffers\(r\.artery, a\.location(?:, r\.segment)?\)\) continue;/.test(src), 'B10: the matching skips pairs whose arteries differ');
    ok(/never made when both name an artery and the arteries differ/.test(src), 'B10: the results About sheet states the rule');
  }

  /* ---------- B11: wording ---------- */
  ok(Object.values(ST).some((v) => v && typeof v === 'object' && J(v).includes('Includes patients whose only aneurysm is described with uncertain wording')) || /Includes patients whose only aneurysm is described with uncertain wording/.test(fs.readFileSync(path.join(__dirname, 'stats.js'), 'utf8')), 'B11: "patients with an aneurysm described" says it counts uncertain-only patients');

  /* ---------- C6, C7, C8, C10: page wording ---------- */
  ok(!/Phase [0-9]: /.test(ui.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')) && !/\(Phase 6\)'/.test(ui) && !/later phases/.test(ui), 'C6: the page shows no out-of-date phase wording');
  ok(/pw\(SU\.patientsTreatmentFound, 'patient with treatment found'/.test(ui) && /plural\(D\.growth\.suspected\.machine, 'aneurysm'\)/.test(ui), 'C6: singular and plural forms on the step 6 tiles and the dashboard');
  ok(/CFLAG\[f\] \|\| f/.test(ui) && /no_dimension_named: 'no dimension named/.test(ui), 'C6: comparison notes are shown in words');
  ok(/a treated aneurysm counts only as Treated here/.test(ui) && /so a treated aneurysm is counted here too/.test(ui), 'C6: step 6 and the dashboard say how each counts a treated aneurysm');
  ok(!/>no aneurysm described</.test(ui) && /no aneurysm finding linked from this report/.test(ui), 'C7: the timeline says "no aneurysm finding linked from this report"');
  ok(/X\.previewKey !== previewKey\(\)/.test(ui), 'C8: the export sheet list is dropped when the build or review decisions change');
  ok(/file and sheet names, counts, reasons and spreadsheet row numbers/.test(ui) && !/counts, reasons and spreadsheet row numbers only/.test(ui), 'C10: the data-quality report says file and sheet names are in it');

  /* ---------- C9: run records name every rule version ---------- */
  {
    const T = build([H('SYN-V1', '2019-01-01', 'CTA', 'IMPRESSION: 5 mm right MCA bifurcation aneurysm.')]);
    const { E } = exportOf(T); const V = E.manifest.versions;
    ok(['extract', 'entities', 'measure', 'match', 'pretreat', 'timeline', 'treatment', 'posttreat', 'review', 'stats', 'pseudo', 'export', 'reference'].every((n) => V[n]), `C9: the export run record names every rule version (${J(V)})`);
    ok(V.extract === 'extract-1.2.0', `C9: the extraction version is named (${V.extract})`);
    const vs = EX.allVersions(); ok(vs.reference && vs.extract, 'C9: one version list is shared by the export and the validation file');
    const R = fs.readFileSync(path.join(__dirname, 'reference.js'), 'utf8');
    ok(/'Rule version: ' \+ n/.test(R), 'C9: the validation results About sheet lists the rule versions');
    const M = EX.methodsRows(true).map((r) => r.join(' ')).join('\n');
    ok(/single size with no dimension named is compared only with another single size/.test(M), 'C9: Methods says unlabelled single sizes are compared with each other');
    ok(/only silent is "first described" and goes to review/.test(M), 'C9: Methods gives the full "New aneurysm" condition');
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
