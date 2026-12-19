// ALA Phase 6 tests: the validation workflow (spec section 13). Made-up data and made-up reference labels only.
// Every expected count below was worked out by hand from the labels written here and the spec, not copied from the
// program's output (the working is in the comments). Run from source/app: node ala/t_ala_valid.js
const crypto = require('crypto');
require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js'), VAL = require('./validate_input.js');
const PT = require('./pretreat.js');
require('./review.js'); require('./stats.js');
const PS = require('./pseudo.js'), RF = require('./reference.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.0015;

const REP = [['MRN', 'Exam Date', 'Modality', 'Report'],
  ['SYN-V1', '2019-01-10', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'],
  ['SYN-V1', '2020-01-12', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'],
  ['SYN-V1', '2021-01-14', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 6 mm in maximal diameter.'],
  ['SYN-V2', '2022-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation.'],
  ['SYN-V2', '2024-06-10', 'CTA', 'Status post coil embolization of the left MCA bifurcation aneurysm on 2024-03-01.'],
  ['SYN-V2', '2024-09-10', 'CTA', 'The coiled left MCA bifurcation aneurysm is completely occluded.'],
  ['SYN-V3', '2023-03-03', 'MRA', 'No intracranial aneurysm.'],
  ['SYN-V4', '2022-02-02', 'MRA', 'IMPRESSION: Basilar tip aneurysm, 5 mm.']];
const sha = crypto.createHash('sha256').update(JSON.stringify(REP)).digest('hex');
const srcs = ING.sourcesFromBook({ order: ['R'], sheets: { R: { rows: REP, offset: 0 } } }, { name: 'SYN-valid.xlsx', size: 1, sha256: sha });
const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = true; }
const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 17) });
const cohort = COH.build(res.reports); const extraction = X.cohort(res.reports);
const longit = PT.run(cohort, extraction, {});
const built = { reports: res.reports, cohort, extraction, quality: VAL.summary(srcs, include, res.reports, cohort, VAL.check(res.reports)), longitMachine: longit, longit };
const an = (m) => longit.patients.find((p) => p.mrn === m).aneurysms;
ok(an('SYN-V1').length === 1 && an('SYN-V2').length === 1 && an('SYN-V4').length === 1, 'setup: one software aneurysm each for SYN-V1, V2, V4');
ok(an('SYN-V1')[0].category === 'Quantitative increase' || (an('SYN-V1')[0].pretreatment && an('SYN-V1')[0].pretreatment.category === 'Quantitative increase'), 'setup: SYN-V1 is "Quantitative increase" (software)');

// ---------- Wilson intervals ----------
const w = RF.wilson(3, 4);
ok(near(w.value, 0.75) && near(w.lo, 0.3006) && near(w.hi, 0.9544), 'Wilson 95% interval for 3 of 4 is 0.301 to 0.954 (worked by hand)');
const w0 = RF.wilson(0, 0); ok(w0.value === null && w0.lo === null, 'no cases gives no value, not 0');
const w5 = RF.wilson(5, 5); ok(near(w5.lo, 0.5655) && w5.hi === 1, 'Wilson 95% interval for 5 of 5 is 0.566 to 1');

// ---------- the blinded template ----------
const cw = PS.assign(PS.create(), cohort.patients.map((p) => p.mrn));
const ids = { pid: (m) => PS.studyId(cw, m), toMrn: (x) => cw.byId.get(String(x).trim().toUpperCase()) || '' };
let k = 0; const rng = (n) => Uint8Array.from({ length: n }, () => (k++ * 37) % 256);
const T = RF.template(built, ids, { testFraction: 0.5, rng, label: PS.LABEL });
const lab = T.find((t) => t.name === RF.SHEET).table;
ok(lab.rows.length === 4 && new Set(lab.rows.map((r) => r[0])).size === 4, 'the template has one row per patient (4)');
ok(lab.rows.filter((r) => r[1] === 'test').length === 2 && lab.rows.filter((r) => r[1] === 'development').length === 2, 'half the patients (2 of 4) are in the test set, the rest in development');
ok(lab.rows.every((r) => PS.ID_RE.test(r[0])), 'a pseudonymized template gives patients by study ID');
const tcells = T.flatMap((t) => [...t.table.cols, ...t.table.rows.flat()]).map(String);
ok(!tcells.some((c) => /Quantitative increase|Possible interval|treatment found|Insufficient longitudinal|\b[0-9] mm\b|SYN-V/.test(c)), 'the template holds no software result, no size and no MRN (blinded)');
ok(T.find((t) => t.name === 'Exams').table.rows.length === 8, 'the Exams sheet lists the 8 exams by date and modality only');

// ---------- reading labels ----------
const head = RF.COLS;
const row = (o) => head.map((c) => (o[c] == null ? '' : o[c]));
const P = (m) => ids.pid(m);
const LBL = [
  row({ Patient: P('SYN-V1'), Set: 'test', 'Reference aneurysm': 'A', Present: 'yes', Side: 'right', Artery: 'MCA', Segment: 'bifurcation', 'Pretreatment size mm': 6, 'Size date': '2021-01-14', Dimension: 'max', 'Enlargement before treatment': 'yes', Treated: 'no', 'Exam dates describing this aneurysm': '2019-01-10; 2020-01-12; 2021-01-14' }),
  row({ Patient: P('SYN-V2'), Set: 'test', 'Reference aneurysm': 'A', Present: 'yes', Side: 'left', Artery: 'middle cerebral', Segment: 'bifurcation', 'Pretreatment size mm': '5.5 mm', 'Size date': '2022-01-10', 'Enlargement before treatment': 'not assessable', Treated: 'yes', 'Treatment type': 'Coil embolization', 'Treatment date': '2024-03-01', 'Latest post-treatment status': 'Complete occlusion reported', 'Residual filling ever': 'no', 'Recurrence or recanalization ever': 'no', 'Exam dates describing this aneurysm': '2022-01-10;2024-06-10;2024-09-10' }),
  row({ Patient: P('SYN-V3'), Set: 'development', Present: 'no' }),
  row({ Patient: P('SYN-V4'), Set: 'development', 'Reference aneurysm': 'A', Present: 'yes', Artery: 'basilar', 'Enlargement before treatment': 'no', Treated: 'no' }),
  row({ Patient: P('SYN-V4'), Set: 'development', 'Reference aneurysm': 'B', Present: 'yes', Side: 'right', Artery: 'PCOM', 'Exam dates describing this aneurysm': '2022-02-02' }),
  row({ Patient: 'ALA-ZZZZZZZZ', Set: 'test', Present: 'no' }),
];
const bookOf = (rows) => ({ order: [RF.SHEET], sheets: { [RF.SHEET]: { rows: [[PS.LABEL], head].concat(rows), offset: 0 } } });
const L = RF.readLabels(bookOf(LBL), ids);
ok(L.ok, 'the labels load (the label row above the header is skipped)');
ok(L.patients.size === 4 && L.rows.length === 4, '4 labelled patients and 4 reference aneurysms');
ok(L.warnings.some((x) => /not in this import/.test(x)), 'a patient not in this import is warned about and not used');
ok(L.rows.find((r) => r.mrn === 'SYN-V2').artery === 'MCA' && L.rows.find((r) => r.mrn === 'SYN-V2').size === 5.5, '"middle cerebral" is read as MCA and "5.5 mm" as 5.5');

// leakage and bad values
const leak = RF.readLabels(bookOf(LBL.concat([row({ Patient: P('SYN-V1'), Set: 'development', 'Reference aneurysm': 'B', Present: 'yes', Artery: 'ICA' })])), ids);
ok(!leak.ok && leak.errors.some((e) => /both the development and the test set/.test(e)), 'a patient in both sets stops the run (leakage)');
ok(!RF.evaluate(built, leak).ok, 'no results are computed from labels with leakage');
const bad = RF.readLabels(bookOf([row({ Patient: P('SYN-V1'), Set: 'tuning', Present: 'yes' }), row({ Patient: P('SYN-V2'), Set: 'test', Present: 'maybe' }), row({ Patient: P('SYN-V4'), Set: 'test', Present: 'yes', Artery: 'aorta', 'Size date': '14/01/2021', 'Latest post-treatment status': 'fine' })]), ids);
ok(!bad.ok && bad.errors.length >= 5, 'bad set, Present, artery, date and status values are each reported');
const dupRef = RF.readLabels(bookOf([row({ Patient: P('SYN-V1'), Set: 'test', 'Reference aneurysm': 'A', Present: 'yes' }), row({ Patient: P('SYN-V1'), Set: 'test', 'Reference aneurysm': 'A', Present: 'yes' })]), ids);
ok(!dupRef.ok, 'one reference aneurysm name used twice for a patient is refused');

// ---------- metrics, worked by hand ----------
// all: refs V1A V2A V4A V4B (4); software definite aneurysms V1 V2 V4 (3); matches V1A-V1, V2A-V2, V4A-V4 (V4A by artery)
const R = RF.evaluate(built, L, { anId: (m, a) => `${PS.studyId(cw, m)}-${a.split('-').pop()}` });
ok(R.ok, 'the comparison runs');
const get = (set, area, measure) => R.rows.find((r) => r[0] === set && r[1].startsWith(area) && r[2] === measure);
const chk = (set, area, measure, num, den, val, msg, rows) => { const r = rows ? rows.find((x) => x[0] === set && x[1].startsWith(area) && x[2] === measure) : get(set, area, measure); ok(r && r[3] === num && r[4] === den && (val === null ? r[5] === 'no cases' : near(r[5], val)), `${set}: ${msg} (${num}/${den})`); };
chk('all', 'Detection', 'Sensitivity', 3, 4, 0.75, 'detection sensitivity 3 of 4 (V4B missed)');
chk('all', 'Detection', 'Positive predictive value (PPV)', 3, 3, 1, 'detection PPV 3 of 3');
ok(near(get('all', 'Detection', 'F1')[5], 6 / 7), 'all: F1 = 2x3/(2x3+0+1) = 0.857');
chk('all', 'Patients with an aneurysm', 'Sensitivity', 3, 3, 1, 'patient-level sensitivity');
chk('all', 'Patients with an aneurysm', 'Specificity', 1, 1, 1, 'patient-level specificity (V3)');
chk('all', 'Number of aneurysms', 'Same number per patient', 3, 4, 0.75, 'same number of aneurysms (V4: 2 against 1)');
chk('all', 'Localization', 'Artery agrees', 3, 3, 1, 'artery agrees');
chk('all', 'Localization', 'Side agrees', 2, 2, 1, 'side agrees (V4A has no side)');
chk('all', 'Localization', 'Segment agrees', 2, 2, 1, 'segment agrees');
ok(near(get('all', 'Measurement', 'Mean absolute error (mm)')[5], 0.25) && get('all', 'Measurement', 'Mean absolute error (mm)')[4] === 2, 'all: mean absolute error 0.25 mm over 2 sizes (0 and 0.5)');
ok(near(get('all', 'Measurement', 'Largest absolute error (mm)')[5], 0.5), 'all: largest error 0.5 mm');
chk('all', 'Matching', 'Correct', 6, 7, 6 / 7, 'matching: 6 of 7 reference exam dates on the matched aneurysm');
chk('all', 'Matching', 'Incorrect', 1, 7, 1 / 7, 'matching: V4B\'s date went to another software aneurysm');
chk('all', 'Enlargement', 'Sensitivity', 1, 1, 1, 'growth sensitivity (V1A)');
chk('all', 'Enlargement', 'Specificity', 1, 1, 1, 'growth specificity (V4A)');
ok(get('all', 'Enlargement before treatment', 'Reference "not assessable"')[3] === 1, 'all: V2A "not assessable" is left out of the growth measures and counted apart');
const g = R.growth.find((x) => x[0] === 'all'); ok(g.join() === 'all,1,0,0,1,0,1', 'growth confusion table (all): 1 0 0 1, not assessable 0 and 1');
chk('all', 'Treatment detection', 'Sensitivity', 1, 1, 1, 'treatment sensitivity (V2A)');
chk('all', 'Treatment detection', 'Specificity', 2, 2, 1, 'treatment specificity (V1A, V4A)');
chk('all', 'Treatment (both treated)', 'Type agrees', 1, 1, 1, 'treatment type agrees');
chk('all', 'Treatment (both treated)', 'Date the same', 1, 1, 1, 'treatment date the same');
chk('all', 'After treatment', 'Latest status agrees', 1, 1, 1, 'latest status agrees');
chk('all', 'Residual filling ever', 'Sensitivity', 0, 0, null, 'residual filling: no positive reference case, so "no cases"');
chk('test', 'Detection', 'Sensitivity', 2, 2, 1, 'detection (V1, V2)');
chk('development', 'Detection', 'Sensitivity', 1, 2, 0.5, 'detection (V4A found, V4B missed)');
ok(get('test', 'All', 'Labelled patients')[3] === 2 && get('development', 'All', 'Labelled patients')[3] === 2, 'each set counts its own patients only (2 and 2)');
ok(get('all', 'Detection', 'Sensitivity')[8].includes('fewer than 30'), 'a small denominator is flagged as giving a wide interval');
ok(R.pairs.some((p) => p[2] === 'B' && /no software aneurysm/.test(p[3])), 'the missed reference aneurysm is listed in the matched pairs');
const R2 = RF.evaluate(built, L, { growthPositive: ['Possible interval enlargement'] });
chk('all', 'Enlargement', 'Sensitivity', 0, 1, 0, 'with only "Possible interval enlargement" counted positive, V1A is missed', R2.rows);

// labels, results and the analysis stay apart
ok(!JSON.stringify(longit).includes('Reference aneurysm') && built.longit === longit, 'the analysis is not changed by the labels');
ok(RF.isMadeUp(built, []), 'made-up data is recognised (SYN patient numbers)');
const TB = RF.tables(R, L, { madeUp: true, now: '2026-12-18' });
const ab = TB.find((t) => t.name === 'About').table.rows;
ok(ab[0][1] === RF.NOT_VALIDATION && ab.some((r) => r[1] === RF.MADE_UP), 'the results file says agreement, not clinical validation, and "made-up data: not a validation"');
ok(TB.map((t) => t.name).join() === 'About,Results,Growth confusion,Matched pairs', 'the results workbook has About, Results, Growth confusion and Matched pairs');

ok(RF.artAgrees('PCOM', { artery: 'ICA', segment: 'PCOM' }) && RF.artAgrees('ICA', { artery: 'ICA', segment: 'PCOM' }) && !RF.artAgrees('PCOM', { artery: 'ICA', segment: 'ophthalmic' }) && !RF.artAgrees('MCA', { artery: 'ICA', segment: 'PCOM' }), 'a software ICA-PCOM aneurysm agrees with a reference PCOM or ICA, and with nothing else');
ok(RF.sideAgrees('M', { side: 'midline' }) && RF.sideAgrees('L', { side: 'L' }) && !RF.sideAgrees('unknown', { side: 'L' }) && !RF.sideAgrees('R', { side: 'L' }), 'a software midline side agrees with a reference midline; unknown never agrees');

// ---------- Phase 6 audit fixes (A6-3, A6-7, A6-10, A6-11) ----------
// A6-3: a reference aneurysm on the opposite side is never paired with a software aneurysm on the same artery
ok(typeof RF.sideOpposite === 'function' && RF.sideOpposite('L', { side: 'R' }) && RF.sideOpposite('R', { side: 'L' }) && !RF.sideOpposite('L', { side: 'L' }) && !RF.sideOpposite('L', { side: 'unknown' }) && !RF.sideOpposite('L', { side: 'midline' }) && !RF.sideOpposite('', { side: 'R' }), 'A6-3: only left against right counts as opposite sides');
const LR = RF.readLabels(bookOf([row({ Patient: P('SYN-V1'), Set: 'test', 'Reference aneurysm': 'A', Present: 'yes', Side: 'left', Artery: 'MCA', 'Exam dates describing this aneurysm': '2021-01-14' })]), ids);
const RLR = RF.evaluate(built, LR, {});
ok(RLR.ok && RLR.pairs.some((p) => p[2] === 'A' && /no software aneurysm/.test(p[3])) && !RLR.pairs.some((p) => p[2] === 'A' && !/no software aneurysm/.test(p[3])), 'A6-3: a left MCA reference aneurysm is not matched to the right MCA software aneurysm, even on the same exam date');
const sensLR = RLR.rows.find((r) => r[0] === 'all' && r[1].startsWith('Detection') && r[2] === 'Sensitivity');
ok(sensLR && sensLR[3] === 0 && sensLR[4] === 1, 'A6-3: so detection sensitivity is 0 of 1, not 1 of 1');
// A6-11a: every Matched pairs row has as many cells as the header
const TBLR = RF.tables(RLR, LR, { madeUp: true, now: '2026-12-18' });
const MP = TBLR.find((t) => t.name === 'Matched pairs').table;
ok(MP.rows.length >= 2 && MP.rows.every((r) => r.length === MP.cols.length), 'A6-11a: every Matched pairs row (also the "no reference aneurysm" row) has 9 cells, like the header');
// A6-11b: artery names
const art = (v) => RF.artery(v);
ok(art('bad') === null && art('BA') === 'Basilar' && art('basilar tip') === 'Basilar' && art('BA tip') === 'Basilar', 'A6-11b: "BA" is basilar but the word "bad" is not');
ok(art('ICA-PCOM') === 'PCOM' && art('ica/pcomm') === 'PCOM' && art('A-com') === 'ACOM', 'A6-11b: "ICA-PCOM" is read as PCOM, not ICA');
// A6-7: a row with only Patient and Set filled in is "not labelled", left out with one warning
const LU = RF.readLabels(bookOf(LBL.slice(0, 4).concat([row({ Patient: P('SYN-V1'), Set: 'test' })])), ids);
ok(LU.ok && LU.rows.length === 3 && LU.warnings.some((w) => /1 row not labelled yet/.test(w)), 'A6-7: an untouched template row is left out with a "not labelled yet" warning, not an error');
// A6-10: a patient not in this import is not written back into the warning
const LX = RF.readLabels(bookOf(LBL.slice(0, 4).concat([row({ Patient: 'SYN-9988776', Set: 'test', Present: 'no' })])), ids);
ok(LX.warnings.some((w) => /not in this import/.test(w)) && !LX.warnings.some((w) => w.includes('SYN-9988776')), 'A6-10: the warning about a patient not in this import does not repeat what was written');
// A6-11c: the template's set assignment is checked
const tplBook = (sheets, edit) => { const b = { order: [], sheets: {} }; for (const t of sheets) { const rows = [[PS.LABEL], t.table.cols.slice()].concat(t.table.rows.map((r) => r.slice())); b.order.push(t.name); b.sheets[t.name] = { rows, offset: 0 }; } if (edit) edit(b); return b; };
const AS = T.find((t) => t.name === RF.ASSIGN_SHEET);
ok(!!AS && AS.table.rows.length === 5 && /^sum-[0-9a-f]{16}$/.test(AS.table.rows[4][1]), 'A6-11c: the template has a "Set assignment" sheet with each patient and a checksum');
const fill = (b, m, set) => { const r = b.sheets[RF.SHEET].rows.find((x) => x[0] === P(m)); r[1] = set; r[COLS_I('Present')] = 'no'; };
const COLS_I = (c) => RF.COLS.indexOf(c);
const v1Set = AS.table.rows.find((r) => r[0] === P('SYN-V1'))[1]; const other = v1Set === 'test' ? 'development' : 'test';
const Lok = RF.readLabels(tplBook(T, (b) => fill(b, 'SYN-V1', v1Set)), ids);
ok(Lok.ok && !Lok.warnings.some((w) => /Set assignment/.test(w)), 'A6-11c: a filled-in template with the set kept loads with no assignment warning');
const Lmv = RF.readLabels(tplBook(T, (b) => fill(b, 'SYN-V1', other)), ids);
ok(!Lmv.ok && Lmv.errors.some((e) => /given the .* set by the template/.test(e)), 'A6-11c: a patient moved to the other set is refused');
const Lsum = RF.readLabels(tplBook(T, (b) => { fill(b, 'SYN-V1', other); const ar = b.sheets[RF.ASSIGN_SHEET].rows.find((x) => x[0] === P('SYN-V1')); ar[1] = other; }), ids);
ok(!Lsum.ok && Lsum.errors.some((e) => /changed after the template was saved/.test(e)), 'A6-11c: moving the patient in the assignment sheet too breaks the checksum and is refused');
const Lun = RF.readLabels(tplBook(T, (b) => fill(b, 'SYN-V1', '')), ids);
ok(Lun.ok && Lun.patients.get('SYN-V1').set === v1Set, 'A6-11c: a patient with the set left empty takes the template\'s set');
const Lno = RF.readLabels(tplBook(T.filter((t) => t.name !== RF.ASSIGN_SHEET), (b) => fill(b, 'SYN-V1', v1Set)), ids);
ok(!Lno.ok && Lno.errors.some((e) => /made by the template but its "Set assignment" sheet is gone or renamed/.test(e)), 'A7-9: a template file whose assignment sheet was deleted is refused (was a warning in A6-11c)');
const LnoOwn = RF.readLabels(tplBook(T.filter((t) => t.name !== RF.ASSIGN_SHEET && t.name !== 'Instructions'), (b) => fill(b, 'SYN-V1', v1Set)), ids);
ok(LnoOwn.ok && LnoOwn.warnings.some((w) => /no "Set assignment" sheet/.test(w)), 'A6-11c: a file not made by the template, with no assignment sheet, loads with a warning');

// ---------- Phase 6 fix1 audit fixes (A7-7, A7-8, A7-9) ----------
// A7-7: punctuation between the parts of an artery name is read as a space
ok(art('BA-tip') === 'Basilar' && art('BA/SCA') === 'Basilar' && art('BA.tip') === 'Basilar', 'A7-7: "BA-tip", "BA/SCA" and "BA.tip" are basilar again');
ok(art('bad') === null && art('A-Com') === 'ACOM' && art('M.C.A.') === 'MCA' && art('ICA-PCOM') === 'PCOM' && art('Ica - pcom') === 'PCOM' && art('carotid-PComm') === 'PCOM', 'A7-7: "bad" stays unknown and "A-Com", "M.C.A.", "ICA-PCOM", "carotid-PComm" still read right');
// A7-8: the annotator's initials or a note alone do not make a row labelled
const LA = RF.readLabels(bookOf(LBL.slice(0, 4).concat([row({ Patient: P('SYN-V1'), Set: 'test', Annotator: 'AB' }), row({ Patient: P('SYN-V1'), Set: 'test', Notes: 'look again' })])), ids);
ok(LA.ok && LA.rows.length === 3 && LA.warnings.some((w) => /2 rows not labelled yet/.test(w)), 'A7-8: rows with only Patient, Set and Annotator or Notes are left out as not labelled, not an error');
const LA2 = RF.readLabels(bookOf(LBL.slice(0, 4).concat([row({ Patient: P('SYN-V1'), Set: 'test', Annotator: 'AB', Side: 'left' })])), ids);
ok(!LA2.ok && LA2.errors.some((e) => /Present must be yes or no/.test(e)), 'A7-8: a row with a label in it (Side) but no Present is still an error');
// A7-9: study IDs in small letters, a renamed assignment sheet, and the stated limit
const Llow = RF.readLabels(tplBook(T, (b) => { fill(b, 'SYN-V1', v1Set); for (const r of b.sheets[RF.ASSIGN_SHEET].rows.slice(2)) if (/^ALA-/.test(String(r[0]))) r[0] = String(r[0]).toLowerCase(); }), ids);
ok(Llow.ok, 'A7-9: study IDs written in small letters in the assignment sheet are accepted');
const LlowMv = RF.readLabels(tplBook(T, (b) => { fill(b, 'SYN-V1', other); for (const r of b.sheets[RF.ASSIGN_SHEET].rows.slice(2)) if (/^ALA-/.test(String(r[0]))) r[0] = String(r[0]).toLowerCase(); }), ids);
ok(!LlowMv.ok && LlowMv.errors.some((e) => /given the .* set by the template/.test(e)), 'A7-9: with small-letter study IDs, a moved patient is still refused');
const Lren = RF.readLabels(tplBook(T, (b) => { fill(b, 'SYN-V1', other); b.sheets['Sets old'] = b.sheets[RF.ASSIGN_SHEET]; delete b.sheets[RF.ASSIGN_SHEET]; }), ids);
ok(!Lren.ok && Lren.errors.some((e) => /gone or renamed/.test(e)), 'A7-9: renaming the assignment sheet and moving a patient is refused, not accepted with a warning');
const ins = T.find((t) => t.name === 'Instructions');
ok(ins.table.rows.some((r) => r[0] === 'Set assignment check' && r[1] === RF.ASSIGN_LIMIT) && /not a lock/.test(RF.ASSIGN_LIMIT), 'A7-9: the template\'s Instructions state that the check is not a lock');
ok(TB.find((t) => t.name === 'About').table.rows.some((r) => r[0] === 'Set assignment check' && r[1] === RF.ASSIGN_LIMIT), 'A7-9: the results\' About sheet states the same limit');
ok(ins.table.rows.some((r) => r[0] === 'Not labelled yet' && /Annotator or Notes/.test(r[1])), 'A7-8: the Instructions say a row with only Annotator or Notes is not labelled');
// A8-5: ICA-PCOM written with punctuation inside "P-comm" is PCOM; the basilar spellings stay basilar
for (const v of ['ICA/P-comm', 'ICA P-comm', 'ICA-P.Com', 'carotid/P-comm', 'internal carotid-P.Comm']) ok(RF.artery(v) === 'PCOM', `A8-5: artery("${v}") is PCOM`);
ok(['BA-tip', 'BA/SCA', 'BA.tip'].every((v) => RF.artery(v) === 'Basilar') && RF.artery('bad') === null && RF.artery('ICA-ophthalmic') === 'ICA' && RF.artery('A-Com') === 'ACOM' && RF.artery('P-comm') === 'PCOM', 'A8-5: BA-tip, BA/SCA and BA.tip stay basilar; "bad" unknown; ICA-ophthalmic ICA; A-Com ACOM; P-comm PCOM');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
