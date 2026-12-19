// ALA Phase 6 tests: research exports, pseudonymization and the crosswalk. Made-up data only (SYN patient numbers,
// invented report text). Expected values were written by hand from the spec (section 11 outputs, section 14
// pseudonymization, D8, Phase 0 requirement 6, "do not export machine predictions as if confirmed"), not copied from
// the program's output. Run from source/app: node ala/t_ala_export.js
const crypto = require('crypto');
const RT = require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js'), VAL = require('./validate_input.js');
const PT = require('./pretreat.js'), REV = require('./review.js'), ST = require('./stats.js'), TRT = require('./treatment.js');
require('./schema.js');
const PS = require('./pseudo.js'), EX = require('./export.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
let tick = 0; const now = () => new Date(Date.UTC(2026, 11, 18, 3, 0, tick++)).toISOString();

const REP = [['MRN', 'Exam Date', 'Modality', 'Report'],
  ['SYN-E1', '2019-01-10', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'],
  ['SYN-E1', '2020-01-12', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'],
  ['SYN-E1', '2021-01-14', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 6 mm in maximal diameter. Patient SYN-E1, accession 12345678.'],
  ['SYN-E2', '2022-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation.'],
  ['SYN-E2', '2024-06-10', 'CTA', 'Status post coil embolization of the left MCA bifurcation aneurysm on 2024-03-01.'],
  ['SYN-E2', '2024-09-10', 'CTA', 'The coiled left MCA bifurcation aneurysm is completely occluded.'],
  ['SYN-E3', '2023-03-03', 'MRA', 'No intracranial aneurysm.'],
  ['', '2023-04-04', 'MRA', 'No intracranial aneurysm.']];
const PROC = [['MRN', 'Procedure Date', 'Procedure', 'Location', 'Status'], ['SYN-E3', '2020-05-05', 'Coil embolization', 'Basilar tip', 'Completed']];
const MRNS = ['SYN-E1', 'SYN-E2', 'SYN-E3'];

function build() {
  const files = [{ name: 'SYN-export-reports.xlsx', aoa: REP, sheet: 'Reports' }, { name: 'SYN-export-procedures.xlsx', aoa: PROC, sheet: 'Procedures' }];
  let srcs = []; const fl = [];
  for (const f of files) { const sha = crypto.createHash('sha256').update(JSON.stringify(f.aoa)).digest('hex'); fl.push({ name: f.name, sha256: sha }); srcs = srcs.concat(ING.sourcesFromBook({ order: [f.sheet], sheets: { [f.sheet]: { rows: f.aoa, offset: 0 } } }, { name: f.name, size: 1, sha256: sha })); }
  const rep = srcs.filter((s) => !/procedures/.test(s.label)), pro = srcs.filter((s) => /procedures/.test(s.label));
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = rep.includes(s); }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 17) });
  if (!res.ok) throw new Error('import failed');
  let events = [];
  for (const s of pro) { const pm = TRT.guessProcMapping(s.cols, s.rows); const pl = ING.planDateColumn(s, pm.date, { dateAnswers: {} }); events = events.concat(TRT.fromTable(s, pm, pl, Date.UTC(2026, 11, 17)).events); }
  const cohort = COH.build(res.reports); const extraction = X.cohort(res.reports); const found = VAL.check(res.reports);
  const quality = VAL.summary(rep, include, res.reports, cohort, found);
  const longitMachine = PT.run(cohort, extraction, { events });
  const built = { reports: res.reports, cohort, extraction, quality, longitMachine, longit: longitMachine, procedures: { events } };
  const rerun = (store) => { built.longit = PT.run(cohort, extraction, { events, reviews: REV.engineReviews(store) }); };
  return { built, rerun, files: fl, textsBefore: res.reports.map((r) => r.text) };
}
const sheet = (E, n) => E.sheets.find((s) => s.name === n);
const allCells = (tables) => tables.flatMap((s) => [s.table.label || '', ...s.table.cols, ...s.table.rows.flat()]).map((v) => String(v == null ? '' : v));
const col = (t, name) => t.cols.indexOf(name);
const rowOf = (t, c, v) => t.rows.find((r) => r[col(t, c)] === v);

const { built, rerun, files, textsBefore } = build();
const anOf = (m) => built.longitMachine.patients.find((p) => p.mrn === m).aneurysms;
ok(anOf('SYN-E1').length === 1 && anOf('SYN-E2').length === 1, 'setup: SYN-E1 and SYN-E2 each have one aneurysm');
ok(anOf('SYN-E2')[0].boundary.kind !== 'none', 'setup: SYN-E2 aneurysm has treatment found');

// ---------- study IDs ----------
const cw = PS.assign(PS.create({ now }), MRNS);
const ids = MRNS.map((m) => PS.studyId(cw, m));
ok(ids.every((x) => PS.ID_RE.test(x)), 'study IDs have the form ALA- and 8 characters');
ok(new Set(ids).size === 3, 'each patient has its own study ID');
ok(ids.every((x, i) => !x.includes(MRNS[i]) && !x.toLowerCase().includes(crypto.createHash('sha256').update(MRNS[i]).digest('hex').slice(0, 8))), 'a study ID does not contain the MRN or the start of its SHA-256');
const cw2 = PS.assign(PS.create({ now }), MRNS);
ok(MRNS.every((m) => PS.studyId(cw2, m) !== PS.studyId(cw, m)), 'a new crosswalk gives new random IDs: the ID is not computed from the MRN (requirement 6)');
const fixed = PS.create({ now, rng: (n) => new Uint8Array(n) });
PS.assign(fixed, ['SYN-X']); let threw = ''; try { PS.assign(fixed, ['SYN-Y']); } catch (e) { threw = e.message; }
ok(/unique/.test(threw), 'a random source that repeats itself stops with an error instead of giving two patients one ID');
const before = PS.studyId(cw, 'SYN-E1'); PS.assign(cw, MRNS.concat(['SYN-E4']));
ok(PS.studyId(cw, 'SYN-E1') === before && PS.ID_RE.test(PS.studyId(cw, 'SYN-E4')), 'assigning again keeps existing IDs and adds new patients only');

// ---------- crosswalk file round trip ----------
const cwT = PS.tables(cw, null);
const book = { order: cwT.map((t) => t.name), sheets: Object.fromEntries(cwT.map((t) => [t.name, { rows: [t.table.cols].concat(t.table.rows), offset: 0 }])) };
const back = PS.fromBook(book);
ok(back.ok && MRNS.every((m) => PS.studyId(back.cw, m) === PS.studyId(cw, m)), 'a saved crosswalk loads back with the same study IDs');
ok(back.ok && !PS.unsaved(back.cw), 'a loaded crosswalk counts as saved');
const dupBook = { order: ['Patients'], sheets: { Patients: { rows: [['Study ID', 'MRN'], [ids[0], 'SYN-E1'], [ids[0], 'SYN-E2']] } } };
ok(!PS.fromBook(dupBook).ok && /twice/.test(PS.fromBook(dupBook).error), 'a crosswalk that gives one study ID to two MRNs is refused');
const badBook = { order: ['Patients'], sheets: { Patients: { rows: [['Study ID', 'MRN'], ['P0001', 'SYN-E1']] } } };
ok(!PS.fromBook(badBook).ok, 'a crosswalk with an ID this tool did not make is refused');
ok(!PS.fromBook({ order: ['X'], sheets: { X: { rows: [['a', 'b']] } } }).ok, 'a file with no Study ID and MRN columns is refused');
ok(PS.scrub('Patient SYN-E1, accession 12345678, seen 2024-03-01.', 'SYN-E1', 'ALA-X') === 'Patient ALA-X, accession [number], seen 2024-03-01.', 'scrub takes out the MRN and a long number and keeps the date');

// ---------- pseudonymized export (default) ----------
const store = REV.create({ now }); REV.setReviewer(store, 'ST');
const a1 = anOf('SYN-E1')[0];
const d1 = REV.decide(store, { kind: 'value', field: 'growth', target: { type: 'aneurysm', anchor: REV.anchorOf(a1) }, value: 'confirmed', reason: '=check SYN-E1 sizes', machineValue: REV.aneurysmMachine(a1).growth, mrn: 'SYN-E1', context: { label: a1.label, nPreExams: 3 } });
ok(d1.ok, 'setup: a growth decision is made');
const E = EX.build(built, store, { crosswalk: cw, files, now });
ok(E.pseudonymized && E.label === 'Pseudonymized — not de-identified', 'the default export is pseudonymized and labelled "Pseudonymized — not de-identified"');
ok(E.sheets.filter((s) => s.name !== 'About').every((s) => s.table.label === E.label), 'every sheet carries the label');
ok(sheet(E, 'About').table.rows.some((r) => r[1] === E.label), 'the About sheet carries the label');
const names = E.sheets.map((s) => s.name);
ok(['Patients', 'Aneurysms', 'Exam findings', 'Treatment events', 'Post-treatment findings', 'Review decisions', 'Data-quality warnings', 'Methods and definitions'].every((n) => names.includes(n)), 'the eight sheets of spec section 11 are present');
const cells = allCells(E.sheets);
ok(E.sheets.every((s) => s.table.rows.every((r) => r.length === s.table.cols.length && r.every((v) => v === '' || typeof v === 'string' || typeof v === 'number'))), 'every row has one cell per column, and every cell is text or a number');
ok(MRNS.every((m) => !cells.some((c) => c.includes(m))), 'no MRN appears anywhere in the pseudonymized export (cells, reasons, targets)');
ok(!cells.some((c) => /R[0-9a-f]{12}/.test(c)), 'no internal report ID (which carries the file location) appears');
ok(!cells.some((c) => /SYN-export-reports|Reports!/.test(c)), 'no file name appears');
ok(!cells.some((c) => /\bP\d{4}-A\d/.test(c)), 'no patient-index aneurysm ID (MRN order) appears');
ok(!cells.some((c) => /12345678/.test(c)), 'the accession number does not appear');
const P = sheet(E, 'Patients').table;
ok(P.rows.length === 3, 'Patients has one row per patient with an MRN (3); the report with no MRN is not a patient');
ok(new Set(P.rows.map((r) => r[0])).size === 3, 'no patient is counted twice');
ok(P.rows.every((r) => PS.ID_RE.test(r[0])), 'patients are given by study ID');
const e3 = rowOf(P, 'Patient', PS.studyId(cw, 'SYN-E3'));
ok(e3 && e3[col(P, 'Treatment status (software)')] === 'no aneurysm described', 'a patient with no aneurysm is "no aneurysm described", not "untreated"');
const e1 = rowOf(P, 'Patient', PS.studyId(cw, 'SYN-E1'));
ok(e1 && e1[col(P, 'Treatment status (software)')] === 'no treatment found in these reports', 'an untreated-looking patient is "no treatment found in these reports"');
ok(e1 && e1[col(P, 'Exams counted')] === 3, 'SYN-E1 has 3 exams counted');
const e2 = rowOf(P, 'Patient', PS.studyId(cw, 'SYN-E2'));
ok(e2 && /treatment found for 1 of 1/.test(e2[col(P, 'Treatment status (software)')]), 'SYN-E2: treatment found for 1 of 1 aneurysm');
ok(e2 && e2[col(P, 'First treatment date (software)')] === '2024-03-01', 'SYN-E2 first treatment date 2024-03-01 (written in the report)');
ok(e2 && e2[col(P, 'Exams after first treatment (software)')] === 2, 'SYN-E2 has 2 exams after the first treatment');
ok(e1 && /1 decision in force/.test(e1[col(P, 'Review status')]), 'SYN-E1 review status counts the decision in force');

const A = sheet(E, 'Aneurysms').table;
const nAn = built.longit.patients.reduce((s, p) => s + p.aneurysms.length, 0);
ok(A.rows.length === nAn && nAn === 2, 'Aneurysms has one row per aneurysm (2): aneurysms are not combined');
const r1 = rowOf(A, 'Patient', PS.studyId(cw, 'SYN-E1'));
ok(r1[col(A, 'Aneurysm')] === `${PS.studyId(cw, 'SYN-E1')}-A1`, 'the aneurysm ID is the study ID and the aneurysm number');
ok(/suspected/.test(r1[col(A, 'Suspected growth before treatment (software)')]), 'the software growth value says "suspected", never confirmed');
ok(/^confirmed \(reviewed ST, D/.test(r1[col(A, 'Suspected growth before treatment (reviewed)')]), 'the reviewed value says who reviewed it and the decision');
ok(r1[col(A, 'Pretreatment category (reviewed)')] === '', 'a value nobody reviewed has an empty reviewed column (not called reviewed)');
ok(/4 mm.*6 mm/.test(r1[col(A, 'Size comparisons (software)')]), 'size comparisons are listed with both sizes');
ok(r1[col(A, 'Side (software)')] === 'right' && r1[col(A, 'Artery (software)')] === 'MCA', 'location and side are exported');
ok(r1[col(A, 'Measurement dates before treatment')].includes('2019-01-10'), 'measurement dates are exported');
const r2 = rowOf(A, 'Patient', PS.studyId(cw, 'SYN-E2'));
ok(r2[col(A, 'Treatment type (software)')] === 'Coil embolization', 'treatment type per aneurysm');
ok(/occlusion/i.test(r2[col(A, 'Latest status after treatment (software)')]), 'latest status after treatment per aneurysm');
ok(!names.includes('Aneurysms (software only)'), 'no software-only sheet when no decision re-ran the analysis');
ok(col(A, 'Evidence sentences') < 0 && !cells.some((c) => c.includes('maximal diameter')), 'report sentences are not exported unless asked for');

const EXS = sheet(E, 'Exam findings').table;
ok(EXS.rows.filter((r) => r[1]).length === 6, 'one exam-findings row per aneurysm per exam (3 + 3)');
ok(EXS.rows.some((r) => r[0] === PS.studyId(cw, 'SYN-E3') && /no aneurysm followed/.test(r[col(EXS, 'Described as (software)')])), 'an exam with no aneurysm is listed as such');
ok(EXS.rows.every((r) => !r[2] || /^ALA-[0-9A-Z]{8}-R\d+$/.test(r[2])), 'exam IDs are the study ID and the place in the timeline');

const TX = sheet(E, 'Treatment events').table;
ok(TX.rows.some((r) => r[0] === PS.studyId(cw, 'SYN-E2') && r[col(TX, 'Treatment date (software)')] === '2024-03-01'), 'the treatment event of SYN-E2 is exported with its date');
ok(TX.rows.some((r) => r[0] === PS.studyId(cw, 'SYN-E2') && r[col(TX, 'Date as written (software)')] === '2024-03-01'), 'the treatment date as written in the report is exported as text');
ok(TX.rows.some((r) => r[0] === PS.studyId(cw, 'SYN-E3') && r[col(TX, 'Kind (software)')] === 'not tied to an aneurysm'), 'a procedures-table row tied to no aneurysm is listed, not dropped');
const PO = sheet(E, 'Post-treatment findings').table;
ok(PO.rows.length >= 1 && PO.rows.every((r) => r[0] === PS.studyId(cw, 'SYN-E2')), 'post-treatment findings rows belong to the treated patient only');

const DE = sheet(E, 'Review decisions').table;
ok(DE.rows.length === 1 && DE.rows[0][col(DE, 'Status')] === 'in force' && DE.rows[0][col(DE, 'Reviewer')] === 'ST', 'the decision is exported with its reviewer and status');
ok(DE.rows[0][col(DE, 'Reason')] === `=check ${PS.studyId(cw, 'SYN-E1')} sizes`, 'the MRN in a reviewer\'s reason is replaced by the study ID');
ok(sheet(E, 'Audit trail').table.rows.length === store.audit.length, 'the audit trail has every entry');
const Q = sheet(E, 'Data-quality warnings').table;
ok(Q.rows.length >= 1 && !Q.cols.includes('Excel row'), 'data-quality warnings are listed without file rows in a pseudonymized export');
const CS = sheet(E, 'Cohort summary').table;
const pi = CS.rows.find((r) => r[1] === 'Patients imported');
ok(pi && pi[2] === 3 && pi[5] === 3, 'cohort summary: 3 patients imported in both columns (the dashboard count)');
const gc = CS.rows.find((r) => r[1] === 'Growth confirmed by a reviewer');
ok(gc && gc[2] === '' && gc[5] === 1, 'confirmed growth is counted only after review (software column empty)');

// crosswalk
ok(E.crosswalk && E.crosswalk.some((t) => t.name === 'Patients') && E.crosswalk.some((t) => t.name === 'Exams'), 'the crosswalk has Patients and Exams sheets');
const cwCells = allCells(E.crosswalk);
ok(cwCells.some((c) => c === 'SYN-E1') && cwCells.some((c) => c === 'SYN-export-reports.xlsx'), 'the crosswalk holds the MRNs and the file names');
ok(cwCells.some((c) => /IDENTIFIABLE/.test(c)), 'the crosswalk says it is identifiable');
ok(E.manifestSha && E.manifestSha.length === 64 && sheet(E, 'About').table.rows.some((r) => r[1] === E.manifestSha), 'the run record has a SHA-256 that is in the About sheet');
ok(E.manifest.versions.export === EX.VERSION && E.manifest.versions.pretreat === PT.VERSION, 'module versions are in the run record');
ok(E.manifest.inputs.every((f) => f.name === '(in crosswalk)' && f.sha256.length === 64), 'input files are given by fingerprint only');
const E2 = EX.build(built, store, { crosswalk: back.cw, files, now });
ok(sheet(E2, 'Patients').table.rows.map((r) => r[0]).join() === P.rows.map((r) => r[0]).join(), 'a loaded crosswalk gives the same study IDs in a later export');
let noCw = ''; try { EX.build(built, store, { files }); } catch (e) { noCw = e.message; }
ok(/crosswalk/.test(noCw), 'a pseudonymized export without a crosswalk is refused');

// ---------- sentences, CSV, identifiable ----------
const ES = EX.build(built, store, { crosswalk: cw, files, now, excerpts: 'sentences' });
const sc = allCells(ES.sheets);
ok(sc.some((c) => c.includes('maximal diameter')), 'evidence sentences are exported when asked for');
ok(!sc.some((c) => c.includes('SYN-E1') || c.includes('12345678')), 'the MRN and the accession number are taken out of exported sentences');
const csv = EX.csvOf(sheet(E, 'Review decisions'), RT);
ok(csv.includes(`'=check`) && !/(^|,)=check/m.test(csv), 'CSV: text starting with "=" is not left as a formula');
ok(csv.split('\r\n')[0].includes('Pseudonymized'), 'CSV: the label is the first line');
const xt = EX.xlsxTables(E.sheets);
ok(xt.find((t) => t.name === 'Patients').table.cols[0] === E.label, 'workbook: the label is the first row of each sheet');
const EI = EX.build(built, store, { pseudonymize: false, files, now });
ok(!EI.pseudonymized && EI.label.startsWith('IDENTIFIABLE') && !EI.crosswalk, 'an identifiable export is labelled IDENTIFIABLE and has no crosswalk');
ok(sheet(EI, 'Patients').table.rows.some((r) => r[0] === 'SYN-E1'), 'an identifiable export uses MRNs');
ok(sheet(EI, 'Data-quality warnings').table.cols.includes('Excel row'), 'an identifiable export keeps file rows in data-quality warnings');

// ---------- a decision that re-runs the analysis ----------
const o2 = a1.observations[1];
const dp = REV.decide(store, { kind: 'phase', field: 'phase', target: { obs: o2.obsId }, value: 'uncertain', reason: 'synthetic test', machineValue: o2.phaseMachine, mrn: 'SYN-E1' });
ok(dp.ok, 'setup: a phase decision is made'); rerun(store);
const ER = EX.build(built, store, { crosswalk: cw, files, now });
const SO = sheet(ER, 'Aneurysms (software only)');
ok(!!SO && !SO.table.cols.some((c) => /\(reviewed\)/.test(c)), 'after a decision that re-runs the analysis, a software-only aneurysm sheet is added, with no reviewed columns');
ok(ER.sheets.find((s) => s.name === 'About').table.rows.some((r) => r[0] === 'Analysis re-run' && /re-ran/.test(r[1])), 'the About sheet says the analysis was re-run');
const EXR = sheet(ER, 'Exam findings').table; const ph = EXR.rows.find((r) => r[col(EXR, 'Place against treatment (reviewed)')]);
ok(ph && /not known \(reviewed ST\)/.test(ph[col(EXR, 'Place against treatment (reviewed)')]) && ph[col(EXR, 'Place against treatment (software)')] === 'before treatment', 'the exam keeps its software place beside the reviewed place');
const dRow = sheet(ER, 'Review decisions').table; ok(dRow.rows.length === 2, 'both decisions are listed');
REV.withdraw(store, dp.decision.decisionId, 'synthetic test'); rerun(store);
const EW = EX.build(built, store, { crosswalk: cw, files, now });
ok(sheet(EW, 'Review decisions').table.rows.find((r) => r[0] === dp.decision.decisionId)[11] === 'withdrawn', 'a withdrawn decision is listed as withdrawn');


// ---------- Phase 6 audit fixes (A6-1, A6-2, A6-4, A6-5) ----------
// A6-1: after a decision that re-runs the analysis, the main sheets do not call the re-run "software"
const dp2 = REV.decide(store, { kind: 'phase', field: 'phase', target: { obs: o2.obsId }, value: 'uncertain', reason: 'synthetic test', machineValue: o2.phaseMachine, mrn: 'SYN-E1' });
ok(dp2.ok, 'setup: the phase decision is made again'); rerun(store);
const E1 = EX.build(built, store, { crosswalk: cw, files, now });
const AN1 = sheet(E1, 'Aneurysms').table;
ok(!AN1.cols.some((c) => /\(software\)$/.test(c)) && AN1.cols.some((c) => c === 'Pretreatment category (software re-run with review decisions)'), 'A6-1: the Aneurysms sheet columns say "(software re-run with review decisions)", none says only "(software)"');
const rs1 = rowOf(AN1, 'Patient', PS.studyId(cw, 'SYN-E1'))[col(AN1, 'Review status')];
ok(new RegExp('re-run with review decision.*' + dp2.decision.decisionId).test(rs1), 'A6-1: the Review status of the SYN-E1 aneurysm names the decision the re-run used');
const rs2 = rowOf(AN1, 'Patient', PS.studyId(cw, 'SYN-E2'))[col(AN1, 'Review status')];
ok(rs2 === 'not reviewed', 'A6-1: another patient\'s aneurysm is still "not reviewed"');
ok(sheet(E1, 'Exam findings').table.cols.includes('Match to the aneurysm (software re-run with review decisions)') && sheet(E1, 'Treatment events').table.cols.includes('Why (software re-run with review decisions)'), 'A6-1: Exam findings and Treatment events say re-run too');
const SO1 = sheet(E1, 'Aneurysms (software only)').table;
ok(SO1.cols.includes('Pretreatment category (software)') && rowOf(SO1, 'Patient', PS.studyId(cw, 'SYN-E1'))[col(SO1, 'Pretreatment category (software)')] === 'Quantitative increase', 'A6-1: the software-only sheet keeps "(software)" and the pure software result');
ok(sheet(E, 'Aneurysms').table.cols.includes('Pretreatment category (software)'), 'A6-1: with no re-run the columns still say "(software)"');
REV.withdraw(store, dp2.decision.decisionId, 'synthetic test'); rerun(store);
// A6-2: a crosswalk file is checked against the exam IDs of this build
const xwBook = (sheets) => ({ order: sheets.map((t) => t.name), sheets: Object.fromEntries(sheets.map((t) => [t.name, { rows: [t.table.cols].concat(t.table.rows.map((r) => r.slice())), offset: 0 }])) });
const EXN = EX.build(built, store, { crosswalk: cw, files, now });
const exTab = EXN.crosswalk.find((t) => t.name === PS.EXAMS_SHEET).table;
const cwBack = PS.fromBook(xwBook(EXN.crosswalk));
ok(cwBack.ok && cwBack.cw.exams && cwBack.cw.exams.size === exTab.rows.length, 'A6-2: a saved crosswalk is read back with its Exams sheet');
ok(PS.examsMatch(cwBack.cw, exTab), 'A6-2: the crosswalk saved for this build matches this build\'s exam IDs');
const shifted = { cols: exTab.cols, rows: exTab.rows.map((r, i) => (i === 0 ? [r[0], ...r.slice(1)].map((v, j) => (j === exTab.cols.indexOf('Report ID') ? 'R000000000000' : v)) : r)) };
ok(exTab.cols.includes('Report ID') && !PS.examsMatch(cwBack.cw, shifted), 'A6-2: one exam ID pointing at another report is a mismatch');
ok(!PS.examsMatch(cwBack.cw, { cols: exTab.cols, rows: exTab.rows.slice(1) }), 'A6-2: a different number of exams is a mismatch');
ok(!PS.examsMatch(back.cw, exTab), 'A6-2: a crosswalk with no Exams sheet does not count as matching');
// A6-4: a procedures-table row of a patient with no study ID is left out and counted
built.procedures.events.push(Object.assign({}, built.procedures.events[0], { mrn: 'SYN-E9', eventId: 'synthetic-E9' }));
const EP = EX.build(built, store, { crosswalk: cw, files, now });
const TE = sheet(EP, 'Treatment events').table;
ok(!TE.rows.some((r) => /no study ID/.test(String(r[0])) || /no study ID/.test(String(r[3]))), 'A6-4: no "(no study ID)" row in Treatment events');
ok(EP.manifest.counts.procedureRowsWithNoStudyId === 1 && sheet(EP, 'About').table.rows.some((r) => r[0] === 'Procedures table' && /1 procedures-table row/.test(r[1])), 'A6-4: the row left out is counted in the run record and the About sheet');
ok(!EP.crosswalk.find((t) => t.name === PS.EXAMS_SHEET).table.rows.some((r) => /no study ID/.test(r.join(' '))), 'A6-4: and it is not in the crosswalk Exams sheet');
built.procedures.events.pop();
// A6-5: scrub takes out the MRN only where it stands alone, and phone numbers in every common form
ok(PS.scrub('A 6 mm aneurysm, MRN 77, seen at 7700 Main St, size 77.5 mm', '77', 'ALA-X') === 'A 6 mm aneurysm, MRN ALA-X, seen at 7700 Main St, size 77.5 mm', 'A6-5: a short MRN is not taken out of a street number or a size');
ok(PS.scrub('Prior 2019-03-01 exam; MRN 2019', '2019', 'ALA-X') === 'Prior 2019-03-01 exam; MRN ALA-X', 'A6-5: an MRN that looks like a year is not taken out of a date');
ok(PS.scrub('A 3 mm aneurysm of the left MCA bifurcation. MRN MCA.', 'MCA', 'ALA-X') === 'A 3 mm aneurysm of the left MCA bifurcation. MRN ALA-X.', 'A6-5: a word-like MRN is replaced after its label only, not inside the anatomy');
ok(PS.scrub('Enlarged since 12345; MRN 12345 (record 0012345).', '0012345', 'ALA-X') === 'Enlarged since ALA-X; MRN ALA-X (record ALA-X).', 'A6-5: the MRN is found with and without its leading zeros');
ok(PS.scrub('MRN 5566778 seen.', 'SYN-E1', 'ALA-X') === 'MRN [MRN] seen.', 'A6-5: a labelled MRN that is not this patient\'s is taken out too');
ok(PS.scrub('Phone (904) 555-0199 or 904.555.0199 or +1 904 555 0199; SSN 123 45 6789.', 'SYN-1', 'ALA-X') === 'Phone [number] or [number] or [number]; SSN [number].', 'A6-5: phone numbers in brackets, with dots or with +1 and an SSN with spaces are taken out');
ok(PS.scrub('Now 7.25 mm, was 6.5 mm.', 'SYN-1', 'ALA-X') === 'Now 7.25 mm, was 6.5 mm.', 'A6-5: sizes with decimals are kept');
ok(sheet(ES, 'About').table.rows.some((r) => r[0] === 'Report sentences' && r[1].includes(PS.SCRUB_TEXT)), 'A6-5: the About sheet says exactly what is taken out of sentences');
// (Phase 7 B7: software columns of Exam findings and Treatment events now say "(software)"; the checks below use the new names)
// ---------- Phase 6 fix1 audit fixes (A7-1 to A7-6) ----------
function mkA7(rep, proc) {
  const fs2 = [{ name: 'SYN-a7-reports.xlsx', aoa: rep, sheet: 'Reports' }].concat(proc ? [{ name: 'SYN-a7-procedures.xlsx', aoa: proc, sheet: 'Procedures' }] : []);
  let srcs = [];
  for (const f of fs2) srcs = srcs.concat(ING.sourcesFromBook({ order: [f.sheet], sheets: { [f.sheet]: { rows: f.aoa, offset: 0 } } }, { name: f.name, size: 1, sha256: crypto.createHash('sha256').update(JSON.stringify(f.aoa)).digest('hex') }));
  const rp = srcs.filter((x) => !/procedures/.test(x.label)), pr = srcs.filter((x) => /procedures/.test(x.label));
  const mappings = {}, include = {}; for (const x of srcs) { mappings[x.sourceId] = ING.guessMapping(x.cols, x.rows); include[x.sourceId] = rp.includes(x); }
  const r = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 17) });
  let evs = []; for (const x of pr) { const pm = TRT.guessProcMapping(x.cols, x.rows); const pl = ING.planDateColumn(x, pm.date, { dateAnswers: {} }); evs = evs.concat(TRT.fromTable(x, pm, pl, Date.UTC(2026, 11, 17)).events); }
  const coh = COH.build(r.reports); const xt = X.cohort(r.reports);
  const LM0 = PT.run(coh, xt, { events: evs });
  const B = { reports: r.reports, cohort: coh, extraction: xt, quality: VAL.summary(rp, include, r.reports, coh, VAL.check(r.reports)), longitMachine: LM0, longit: LM0, procedures: { events: evs } };
  // as ui.js rerunLongit(): with no decision the engine can use, the result is the software result itself
  B.rerun = (st) => { const rv = REV.engineReviews(st, B); B.longit = rv.length ? PT.run(coh, xt, { events: evs, reviews: rv }) : LM0; };
  return B;
}
const tabA7 = (E2, n) => (E2.sheets.find((x) => x.name === n) || {}).table;
// A7-1: after a merge, the software-only place of each exam stays under "(software)" and the re-run place has its own column
const B1 = mkA7([['MRN', 'Exam Date', 'Modality', 'Report'],
  ['SYN-R5', '2019-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation.'],
  ['SYN-R5', '2020-01-10', 'CTA', 'Status post coil embolization of the left MCA bifurcation aneurysm on 2019-06-01. The coiled aneurysm is completely occluded.'],
  ['SYN-R5', '2021-01-10', 'CTA', 'There is a 5 mm aneurysm of the right MCA bifurcation.'],
  ['SYN-R6', '2019-02-10', 'CTA', 'There is a 4 mm aneurysm of the basilar tip.'],
  ['SYN-R6', '2020-02-10', 'CTA', 'There is a 4 mm aneurysm of the basilar tip.']]);
const cwB = PS.assign(PS.create({ now }), ['SYN-R5', 'SYN-R6']);
const anB = (L, m) => L.patients.find((p) => p.mrn === m).aneurysms;
ok(anB(B1.longitMachine, 'SYN-R5').length === 2, 'setup A7-1: the software reads the 2021 exam (side typed wrongly) as a second aneurysm');
const o21 = anB(B1.longitMachine, 'SYN-R5').flatMap((a) => a.observations).find((o) => o.date === '2021-01-10');
ok(o21 && o21.phaseMachine === 'uncertain', 'setup A7-1: with no review, the 2021 exam\'s place against treatment is "not known"');
const stB = REV.create({ now }); REV.setReviewer(stB, 'QA');
const [lB, rB] = anB(B1.longitMachine, 'SYN-R5');
const dB = REV.decide(stB, { kind: 'link', field: 'link', target: { a: rB.observations[0].obsId, b: REV.anchorOf(lB) }, value: 'same', reason: 'synthetic: side typed wrongly in 2021', machineValue: rB.observations[0].linkVerdict, mrn: 'SYN-R5' });
ok(dB.ok, 'setup A7-1: the merge decision is made'); B1.rerun(stB);
const EB = EX.build(B1, stB, { crosswalk: cwB, now });
const EFB = tabA7(EB, 'Exam findings');
const r21 = EFB.rows.find((r) => r[0] === PS.studyId(cwB, 'SYN-R5') && r[col(EFB, 'Exam date (software)')] === '2021-01-10');
ok(EFB.cols.includes('Place against treatment (software)') && EFB.cols.includes('Place against treatment (software re-run with review decisions)'), 'A7-1: after a re-run, Exam findings has a software place column and a re-run place column');
ok(r21 && r21[col(EFB, 'Place against treatment (software)')] === 'not known' && r21[col(EFB, 'Place against treatment (software re-run with review decisions)')] === 'after treatment', 'A7-1: the 2021 exam shows "not known" as software and "after treatment" as re-run');
ok(r21 && r21[col(EFB, 'Place against treatment (reviewed)')] === '', 'A7-1: the reviewed place stays empty (no reviewer chose a place)');
ok(tabA7(EB, 'About').rows.some((r) => r[0] === 'Analysis re-run' && /"Place against treatment \(software\)" is each exam's place in the analysis with no review decision/.test(r[1])), 'A7-1: the About sheet explains the two place columns');
ok(!tabA7(E, 'Exam findings').cols.includes('Place against treatment (software re-run with review decisions)'), 'A7-1: with no re-run there is no re-run place column');
// A7-3: a decision the analysis could not use does not mark the export as re-run
const stU = REV.create({ now }); REV.setReviewer(stU, 'QA');
const dU = REV.decide(stU, { kind: 'link', field: 'link', target: { a: 'Rdeadbeef0000:1', b: REV.anchorOf(anB(B1.longitMachine, 'SYN-R6')[0]) }, value: 'different', reason: 'synthetic: exam from another import', machineValue: 'same', mrn: 'SYN-R6' });
ok(dU.ok, 'setup A7-3: a link decision naming an exam not in this import is made'); B1.rerun(stU);
const EU = EX.build(B1, stU, { crosswalk: cwB, now });
const ANU = tabA7(EU, 'Aneurysms');
ok(!ANU.cols.some((c) => /re-run/.test(c)) && !tabA7(EU, 'Aneurysms (software only)'), 'A7-3: an unused decision does not rename columns to "re-run" or add the software-only sheet');
ok(ANU.rows.filter((r) => r[0] === PS.studyId(cwB, 'SYN-R6')).every((r) => !/re-run with review decision/.test(r[col(ANU, 'Review status')])), 'A7-3: the Review status does not name a decision the analysis did not use');
ok(/^not used/.test(tabA7(EU, 'Review decisions').rows.find((r) => r[0] === dU.decision.decisionId)[11]), 'A7-3: the Review decisions sheet still lists it as not used');
ok(EU.manifest.review.analysisRerun === false, 'A7-3: the run record says the analysis was not re-run');
// A7-2: procedures-table rows keep their exam IDs when a review decision re-runs the analysis
const B2 = mkA7([['MRN', 'Exam Date', 'Modality', 'Report'],
  ['SYN-T1', '2019-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation.'],
  ['SYN-T1', '2021-01-10', 'CTA', 'There is a 5 mm aneurysm of the right MCA bifurcation.']],
  [['MRN', 'Procedure Date', 'Procedure', 'Location', 'Status'], ['SYN-T1', '2018-01-01', 'Coil embolization', 'Basilar tip', 'Completed'], ['SYN-T1', '2021-06-01', 'Coil embolization', 'Right MCA bifurcation', 'Completed']]);
const cwP = PS.assign(PS.create({ now }), ['SYN-T1']); const idP = PS.studyId(cwP, 'SYN-T1');
const tRefs = (E2) => E2.crosswalk.find((t) => t.name === PS.EXAMS_SHEET).table.rows.filter((r) => /-T\d+$/.test(r[0])).map((r) => [r[0], r[2]]);
const EPa = EX.build(B2, null, { crosswalk: cwP, now }); const tBefore = tRefs(EPa);
const evP = B2.procedures.events.map((e) => e.eventId);
ok(tBefore.length === 2 && tBefore[0][0] === `${idP}-T1` && tBefore[0][1] === evP[0] && tBefore[1][0] === `${idP}-T2` && tBefore[1][1] === evP[1], 'A7-2: procedure rows are T1 and T2 in the order of the procedures table');
const stP = REV.create({ now }); REV.setReviewer(stP, 'QA');
const [tA, tB] = anB(B2.longitMachine, 'SYN-T1');
const dP = REV.decide(stP, { kind: 'link', field: 'link', target: { a: tB.observations[0].obsId, b: REV.anchorOf(tA) }, value: 'same', reason: 'synthetic: side typed wrongly in 2021', machineValue: tB.observations[0].linkVerdict, mrn: 'SYN-T1' });
ok(dP.ok, 'setup A7-2: the merge decision is made'); B2.rerun(stP);
const EPb = EX.build(B2, stP, { crosswalk: cwP, now });
ok(JSON.stringify(tRefs(EPb)) === JSON.stringify(tBefore), 'A7-2: after the re-run, T1 and T2 still point at the same procedures-table rows');
const savedP = PS.fromBook({ order: EPa.crosswalk.map((t) => t.name), sheets: Object.fromEntries(EPa.crosswalk.map((t) => [t.name, { rows: [t.table.cols].concat(t.table.rows), offset: 0 }])) }).cw;
ok(PS.examsMatch(savedP, EPb.crosswalk.find((t) => t.name === PS.EXAMS_SHEET).table), 'A7-2: the crosswalk saved before the review still matches the export after it');
const TEP = tabA7(EPb, 'Treatment events'); const rowP1 = TEP.rows.find((r) => r[col(TEP, 'Exam or procedure row')] === `${idP}-T1`);
ok(rowP1 && rowP1[col(TEP, 'Treatment date (software)')] === '2018-01-01', 'A7-2: in the export, T1 is the 2018 procedure, as the crosswalk says');
ok(tabA7(EPb, 'About').rows.some((r) => r[0] === 'Identifiers' && /procedures-table rows are the study ID and T/.test(r[1])), 'A7-2: the About sheet says how procedure rows are numbered');
// A7-4: gaps in sentence cleaning
const scA7 = (t, m) => PS.scrub(t, m, 'ALA-X');
ok(scA7('Record 123-4567 reviewed.', '1234567') === 'Record ALA-X reviewed.' && scA7('Record 123 4567 reviewed.', '1234567') === 'Record ALA-X reviewed.', 'A7-4: the patient\'s own MRN written with hyphens or spaces is replaced');
ok(scA7('Call +1.904.555.0199, 904/555-0199 or 555-0199.', 'SYN-1') === 'Call [number], [number] or [number].', 'A7-4: phone numbers with +1 and dots, with a slash, and 7-digit ones are replaced');
ok(scA7('MRN: ABCDEF.', 'SYN-1') === 'MRN: [MRN].' && scA7('Med Rec # 12345 and MRN - 54321.', 'SYN-1') === 'Med Rec # [MRN] and MRN - [MRN].', 'A7-4: a letters-only MRN after "MRN:" and 5-digit values after "Med Rec #" and "MRN -" are replaced');
ok(scA7('Pt 1234', '0001234') === 'Pt 1234' && /leading zeros when 5 or more digits remain/.test(PS.SCRUB_TEXT) && /Shorter numbers/.test(PS.SCRUB_TEXT), 'A7-4: "1234" for MRN 0001234 stays, and SCRUB_TEXT states that limit');
// A7-5: no over-replacement
ok(scA7('Compared with MR #2, unchanged.', 'SYN-1') === 'Compared with MR #2, unchanged.' && scA7('Per medical record 2019, stable.', 'SYN-1') === 'Per medical record 2019, stable.' && scA7('MRN 4 mm', 'SYN-1') === 'MRN 4 mm', 'A7-5: "MR #2", "medical record 2019" and "MRN 4 mm" are kept');
ok(scA7('Now 77 mm.', '77') === 'Now 77 mm.' && scA7('Known since 2019, stable.', '2019') === 'Known since 2019, stable.' && scA7('Aneurysm at the left M1 segment.', 'M1') === 'Aneurysm at the left M1 segment.', 'A7-5: a short MRN (77, 2019, M1) standing alone is not replaced');
ok(scA7('Phone 100-1200 range; 4-5 mm.', 'SYN-1') === 'Phone 100-1200 range; 4-5 mm.', 'A7-5: a range like 100-1200 is not read as a phone number');
// A7-6: a study ID with 6 or more digits in a row is put in whole
ok(PS.scrub('Patient SYN-E1 seen, accession 12345678.', 'SYN-E1', 'ALA-123456XY') === 'Patient ALA-123456XY seen, accession [number].' && PS.scrub('MRN SYN-E1.', 'SYN-E1', 'ALA-1234567X') === 'MRN ALA-1234567X.', 'A7-6: a study ID with 6 or more digits in a row is not cut by the number rules');
// ---------- Phase 6 fix2 audit fixes (A8-1 to A8-4) ----------
const scA8 = (t, m) => PS.scrub(t, m, 'ALA-X');
// A8-1: more label forms, and the patient's own letters-and-digits MRN without its hyphen
ok(scA8('Prior study MRN#: 54321, MRN #: 54322, MRN no. 54323, MRN (54324) and MRN=54325.', 'SYN-1') === 'Prior study MRN#: [MRN], MRN #: [MRN], MRN no. [MRN], MRN ([MRN]) and MRN=[MRN].', 'A8-1: 5-digit values after "MRN#:", "MRN #:", "MRN no.", "MRN (" and "MRN=" are replaced');
ok(scA8('Compare MRN SYN 1234 today.', 'SYN-1') === 'Compare MRN [MRN] today.', 'A8-1: a letters-and-digits value written with a space after a label is replaced');
ok(scA8('Patient SYN12345 seen; also SYN 12345 and syn.12345.', 'SYN-12345') === 'Patient ALA-X seen; also ALA-X and ALA-X.', 'A8-1: the own letters-and-digits MRN written without its hyphen, with a space or a dot is replaced');
ok(scA8('Aneurysm at the left M1 segment, MRN 4 mm.', 'M1') === 'Aneurysm at the left M1 segment, MRN 4 mm.' && scA8('MRN not on file.', 'SYN-1') === 'MRN not on file.', 'A8-1: short values and "MRN not" are still kept');
ok(/"no\.", "#:", "=", "\(" or "is"/.test(PS.SCRUB_TEXT) && /SSNs written with dots/.test(PS.SCRUB_TEXT) && /written with commas/.test(PS.SCRUB_TEXT), 'A8-1: SCRUB_TEXT names the label forms and the limits that stay');
// A8-3: no new over-replacement
ok(scA8('Compared with the exam of 2024-03-01 and 2024.03.01.', '20240301') === 'Compared with the exam of 2024-03-01 and 2024.03.01.' && scA8('Seen 20240301.', '20240301') === 'Seen ALA-X.', 'A8-3: a date with the same digits as the MRN stays a date; the MRN itself is still replaced');
ok(scA8('DWI b-value 500-1000 used; TR 300-2500 ms.', 'SYN-1') === 'DWI b-value 500-1000 used; TR 300-2500 ms.', 'A8-3: number ranges are not read as phone numbers');
ok(scA8('Ext 555-0199. Pager: 555-0198.', 'SYN-1') === 'Ext [number]. Pager: [number].', 'A8-3: a 7-digit number after a phone word is still replaced');
ok(scA8('MR noted 12345 voxels.', 'SYN-1') === 'MR noted 12345 voxels.', 'A8-3: "MR noted" is not read as the label "MR No"');
// A8-4: a study ID already in the text (exam and aneurysm IDs) is kept whole
ok(PS.scrub('Target a ALA-1234567X-R1, b ALA-12345678-A1', 'SYN-1', 'ALA-ZZZZZZZZ') === 'Target a ALA-1234567X-R1, b ALA-12345678-A1', 'A8-4: study IDs with 6 or more digits already in the text are not cut');
ok(PS.scrub('Accession 12345678 and ALA-1234567X-R2.', 'SYN-1', 'ALA-ZZZZZZZZ') === 'Accession [number] and ALA-1234567X-R2.', 'A8-4: a run of digits next to a kept study ID is still replaced');
{
  const B4 = mkA7([['MRN', 'Exam Date', 'Modality', 'Report'],
    ['SYN-R5', '2019-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation.'],
    ['SYN-R5', '2020-01-10', 'CTA', 'Status post coil embolization of the left MCA bifurcation aneurysm on 2019-06-01. The coiled aneurysm is completely occluded.'],
    ['SYN-R5', '2021-01-10', 'CTA', 'There is a 5 mm aneurysm of the right MCA bifurcation.']]);
  const cw4 = PS.create({ now }); cw4.patients.set('SYN-R5', 'ALA-1234567X'); cw4.byId.set('ALA-1234567X', 'SYN-R5'); PS.markSaved(cw4);
  const st4 = REV.create({ now }); REV.setReviewer(st4, 'QA');
  const [l4, r4] = anB(B4.longitMachine, 'SYN-R5');
  const d4 = REV.decide(st4, { kind: 'link', field: 'link', target: { a: r4.observations[0].obsId, b: REV.anchorOf(l4) }, value: 'same', reason: 'synthetic: side typed wrongly', machineValue: r4.observations[0].linkVerdict, mrn: 'SYN-R5' });
  ok(d4.ok, 'setup A8-4: a merge decision for a patient whose study ID has 7 digits in a row'); B4.rerun(st4);
  const E4 = EX.build(B4, st4, { crosswalk: cw4, now, excerpts: 'sentences' });
  const all4 = JSON.stringify(E4.sheets.map((x) => x.table));
  ok(!/ALA-\[number\]/.test(all4) && /ALA-1234567X-R\d/.test(tabA7(E4, 'Review decisions').rows.map((r) => r.join(' ')).join(' ')), 'A8-4: in the export, the Review decisions target and every sheet keep the study ID whole');
}
// nothing changed
ok(built.reports.every((r, i) => r.text === textsBefore[i]), 'exports do not change the report text');
const m1 = JSON.stringify(REV.aneurysmMachine(anOf('SYN-E1')[0]));
EX.build(built, store, { crosswalk: cw, files, now });
ok(JSON.stringify(REV.aneurysmMachine(anOf('SYN-E1')[0])) === m1, 'exports do not change the software result');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
