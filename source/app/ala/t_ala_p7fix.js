// ALA Phase 7 audit fixes: tests for the critical and high findings of the Phase 7 independent audit
// (tool-audits/ala-phase7-independent-audit.md): A1, A2, A3, A5, A6 (clinical reading) and B1 (undated-only patients).
// The cases follow the auditors' probes (docs/ala/phase7/audit/A/probe_*.js, B/probes/b06b_undated.js) on made-up rows
// (SYN patient numbers, invented report text). Expected values were written from the audit findings, not copied from
// the program's output. Run from source/app: node ala/t_ala_p7fix.js
const crypto = require('crypto');
require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js'), VAL = require('./validate_input.js');
const PT = require('./pretreat.js'), ST = require('./stats.js');
require('./schema.js');
const PS = require('./pseudo.js'), EX = require('./export.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const J = JSON.stringify;
let tick = 0; const now = () => new Date(Date.UTC(2026, 11, 18, 6, 0, tick++)).toISOString();

function build(rows) {
  const aoa = [['MRN', 'Exam Date', 'Modality', 'Report']].concat(rows);
  const book = { order: ['S'], sheets: { S: { rows: aoa, offset: 0 } } };
  const file = { name: 'SYN-p7fix.xlsx', size: 1, sha256: crypto.createHash('sha256').update(J(aoa)).digest('hex') };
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
const one = (mrn, text, mod) => build([[mrn, '2020-01-01', mod == null ? 'CTA' : mod, 'IMPRESSION: ' + text]]);
const lesions = (B, i) => B.extraction.byId.get(B.reports[i || 0].reportId).lesions;
const counted = (B, i) => lesions(B, i).filter((l) => l.counted);
const meas = (B, i) => B.extraction.byId.get(B.reports[i || 0].reportId).measurements;
const anes = (B) => B.longit.patients.flatMap((p) => p.aneurysms);

// A1 (critical): an aneurysm in the same sentence as a recommendation is still an aneurysm
for (const [k, t] of [
  ['R1', '3 mm right posterior communicating artery aneurysm, for which follow-up CTA in 12 months is recommended.'],
  ['R2', 'Small 2 mm left ICA ophthalmic segment aneurysm which should be followed with MRA.'],
  ['R3', 'Unchanged 4 mm left PCOM aneurysm; continued surveillance with CTA in 1 year is recommended.'],
  ['R4', 'Stable 3 mm basilar tip aneurysm, consider follow-up MRA in 2 years.']]) {
  const B = one('SYN-R', t); const c = counted(B);
  ok(c.length === 1 && c[0].kind === 'aneurysm' && c[0].status === 'present', `A1 ${k}: aneurysm before a recommendation in the same sentence is counted as present (${J(c.map((l) => [l.kind, l.status]))})`);
  ok(anes(B).length === 1, `A1 ${k}: the patient has one aneurysm record`);
}
{ // a recommendation for a study looking for an aneurysm is still a recommendation, not an aneurysm
  const B = one('SYN-R8', 'CTA is recommended to evaluate for a right MCA aneurysm.');
  ok(counted(B).every((l) => l.status !== 'present'), 'A1 R8: "CTA is recommended to evaluate for a ... aneurysm" is not a present aneurysm');
}
{ // R6: growth stated in a sentence that also recommends keeps the enlargement
  const B = build([['SYN-R6', '2019-01-01', 'CTA', 'IMPRESSION: 4 mm right MCA bifurcation aneurysm.'],
    ['SYN-R6', '2020-01-01', 'CTA', 'IMPRESSION: The right MCA bifurcation aneurysm has enlarged, now measuring 6 mm, and neurosurgical consultation is recommended.']]);
  const a = anes(B); const cmp = a.length ? a[0].pretreatment.comparisons : [];
  ok(a.length === 1 && a[0].nExams === 2, `A1 R6: both exams belong to one aneurysm (${J(a.map((x) => x.nExams))})`);
  ok(cmp.some((c) => c.comparable && c.deltaMm === 2), `A1 R6: 4 mm to 6 mm is compared (${J(cmp.map((c) => [c.from, c.to, c.comparable, c.deltaMm]))})`);
  ok(a.length === 1 && a[0].pretreatment.explicit.some((s) => /enlarg|increase|growth/.test(s.kind + ' ' + s.raw)), 'A1 R6: the stated enlargement is kept');
}

// A2 (high): "No evidence of growth/rupture of the ... aneurysm" does not deny the aneurysm
for (const [k, t] of [
  ['N1', 'No evidence of growth of the small right MCA bifurcation aneurysm.'],
  ['N2', 'No evidence of enlargement of the 4 mm right MCA bifurcation aneurysm.'],
  ['N3', 'No evidence of rupture of the 5 mm left PCOM aneurysm.'],
  ['N4', 'No evidence of interval growth of the left PCOM aneurysm, which measures 3 mm.']]) {
  const B = one('SYN-N', t); const c = counted(B);
  ok(c.length === 1 && c[0].status === 'present', `A2 ${k}: the aneurysm is present, not negated (${J(c.map((l) => l.status))})`);
}
{ // controls: a real denial is still a denial
  const B = one('SYN-N0', 'No evidence of intracranial aneurysm.');
  ok(counted(B).every((l) => l.status !== 'present'), 'A2 control: "No evidence of intracranial aneurysm" is still negative');
  const B2 = one('SYN-N0', 'No evidence of aneurysm of the right MCA.');
  ok(counted(B2).every((l) => l.status !== 'present'), 'A2 control: "No evidence of aneurysm of the right MCA" is still negative');
}
{ // N7: the second exam is kept on the same aneurysm and is not read as a new aneurysm
  const B = build([['SYN-N7', '2019-01-01', 'CTA', 'IMPRESSION: 4 mm left PCOM aneurysm.'],
    ['SYN-N7', '2020-01-01', 'CTA', 'IMPRESSION: No evidence of growth of the left PCOM aneurysm.']]);
  const a = anes(B);
  ok(a.length === 1 && a[0].nExams === 2, `A2 N7: both exams belong to one aneurysm (${J(a.map((x) => x.nExams))})`);
  ok(a.length === 1 && !/new/i.test(a[0].category), `A2 N7: not categorised as a new aneurysm (${a[0] && a[0].category})`);
}

// A3 (high): a size in the COMPARISON section is the prior exam's size, not the current one
{
  const first = ['SYN-C', '2019-01-01', 'MRA', 'IMPRESSION: 3 mm right MCA bifurcation aneurysm.'];
  const B1 = build([first, ['SYN-C', '2020-01-01', 'MRA', 'COMPARISON: MRA 01/01/2019, which showed a 3 mm right MCA bifurcation aneurysm.\nIMPRESSION: The right MCA bifurcation aneurysm is again seen.']]);
  const m1 = meas(B1, 1).filter((m) => m.status !== 'excluded' && /3 mm/.test(m.raw));
  ok(m1.length >= 1 && m1.every((m) => m.time === 'prior'), `A3 C1: the comparison-section 3 mm is a prior size (${J(m1.map((m) => m.time))})`);
  const c1 = anes(B1)[0].pretreatment.comparisons.filter((c) => c.comparable);
  ok(c1.every((c) => !(c.fromDate === '2019-01-01' && c.toDate === '2020-01-01' && c.from === c.to)), `A3 C1: no 3 to 3 comparison is made from a single measurement (${J(c1.map((c) => [c.from, c.to]))})`);
  const B2 = build([first, ['SYN-C', '2020-01-01', 'MRA', 'COMPARISON: MRA 01/01/2019, which showed a 3 mm right MCA bifurcation aneurysm.\nIMPRESSION: Right MCA bifurcation aneurysm now measures 5 mm.']]);
  const c2 = anes(B2)[0].pretreatment.comparisons;
  ok(c2.some((c) => c.comparable && c.deltaMm === 2), `A3 C2: 3 mm to 5 mm is compared (${J(c2.map((c) => [c.from, c.to, c.comparable, c.deltaMm, c.whyNot]))})`);
}

// A5 (high): an outpouching "likely an infundibulum" is not a definite aneurysm
for (const [k, t] of [
  ['U1', '2 mm outpouching at the left PCOM origin, likely infundibulum; a small aneurysm cannot be excluded.'],
  ['U2', '2 mm outpouching at the left PCOM origin, likely infundibulum, although a small aneurysm cannot be excluded.'],
  ['U7', '2 mm outpouching at the left PCOM origin, likely an infundibulum.'],
  ['U8', '3 mm outpouching at the left PCOM origin, favored to represent an infundibulum.']]) {
  const B = one('SYN-U', t);
  ok(counted(B).every((l) => l.status !== 'present'), `A5 ${k}: not read as a present aneurysm (${J(lesions(B).map((l) => [l.kind, l.status, l.counted]))})`);
  ok(anes(B).every((a) => !a.definite), `A5 ${k}: no definite aneurysm record`);
}
{ // control: a plain aneurysm next to the word "likely" for something else is still present
  const B = one('SYN-U0', '4 mm left PCOM aneurysm. Likely infundibulum at the right PCOM origin.');
  ok(counted(B).some((l) => l.kind === 'aneurysm' && l.status === 'present'), 'A5 control: a plain aneurysm in its own sentence stays present');
}
{ // U6: a possible lesion followed by a definite 3 mm aneurysm is not a definite quantitative increase
  const B = build([['SYN-U6', '2019-01-01', 'CTA', 'IMPRESSION: 2 mm outpouching at the left PCOM origin, likely infundibulum; a small aneurysm cannot be excluded.'],
    ['SYN-U6', '2020-01-01', 'CTA', 'IMPRESSION: 3 mm left PCOM aneurysm.']]);
  const a = anes(B); const o = a.length ? a[0].observations : [];
  // the first exam is now a possible (uncertain) aneurysm, as "cannot exclude a 2 mm ... aneurysm" already was; it is no
  // longer a definite aneurysm. How an uncertain exam's size is compared with a later definite size is unchanged (open item).
  ok(o.length === 2 && o[0].status === 'uncertain' && o[1].status === 'present', `A5 U6: the first exam is a possible aneurysm, the second a definite one (${J(o.map((x) => x.status))})`);
}

// A6 (high): CT ANGIO / MR ANGIO titles are recognised; the comparison exam's modality is not used
{
  const t = (s) => (ING.modalityFromText(s) || {}).modality;
  ok(t('EXAM: CT ANGIO HEAD W WO CONTRAST.\nCOMPARISON: MRA head 01/02/2019.\nFINDINGS: 4 mm right MCA bifurcation aneurysm.') === 'CTA', 'A6: "CT ANGIO" with an MRA comparison is CTA');
  ok(t('EXAM: MR ANGIO HEAD WO CONTRAST.\nCOMPARISON: CTA head 01/02/2019.\nFINDINGS: 4 mm right MCA bifurcation aneurysm.') === 'MRA', 'A6: "MR ANGIO" with a CTA comparison is MRA');
  ok(t('EXAM: MRA HEAD WO CONTRAST.\nCOMPARISON: CTA head 01/02/2019.\nFINDINGS: 4 mm right MCA bifurcation aneurysm.') === 'MRA', 'A6: "MRA" with a CTA comparison is MRA');
  ok(t('EXAM: CT ANGIO HEAD.\nFINDINGS: 4 mm right MCA bifurcation aneurysm.') === 'CTA', 'A6: "CT ANGIO" alone is CTA');
  ok(t('Compared with the prior CTA, the 4 mm right MCA aneurysm is unchanged.') !== 'CTA', 'A6: a CTA named only as the prior exam does not set the modality');
  ok(t('CTA head: 4 mm right MCA aneurysm.') === 'CTA', 'A6 control: a plain CTA title is still CTA');
  const B = build([['SYN-M1', '2019-01-02', 'CTA', 'IMPRESSION: 4 mm right MCA bifurcation aneurysm.'],
    ['SYN-M1', '2020-01-01', '', 'EXAM: MR ANGIO HEAD WO CONTRAST.\nCOMPARISON: CTA head 01/02/2019.\nIMPRESSION: 5 mm right MCA bifurcation aneurysm.']]);
  ok(B.reports[1].modality === 'MRA', `A6 M1: the second exam is MRA (${B.reports[1].modality})`);
  const c = anes(B)[0].pretreatment.comparisons;
  ok(c.every((x) => !x.comparable), `A6 M1: CTA 4 mm and MRA 5 mm are not compared by default (${J(c.map((x) => [x.comparable, x.whyNot]))})`);
}

// B1 (high): a patient whose only aneurysm report is undated is not exported as "0 aneurysms / no aneurysm described"
{
  const B = build([['SYN-U', 'unknown', 'CTA', 'There is a 7 mm aneurysm of the right MCA bifurcation.'],
    ['SYN-V', '2021-02-02', 'CTA', 'There is a 7 mm aneurysm of the right MCA bifurcation.'],
    ['SYN-V', 'not recorded', 'CTA', 'Status post clipping of the right MCA bifurcation aneurysm.'],
    ['SYN-W', '2021-02-02', 'CTA', 'No intracranial aneurysm.']]);
  const cw = PS.assign(PS.create({ now }), B.cohort.patients.map((p) => p.mrn));
  const E = EX.build(B, null, { crosswalk: cw, files: B.files.map((f) => ({ name: f.name, sha256: f.sha256 })) });
  const t = E.sheets.find((s) => s.name === 'Patients').table;
  const row = (m) => t.rows.find((r) => r[0] === PS.studyId(cw, m));
  const st = t.cols.findIndex((c) => /status|treatment/i.test(c) && !/date/i.test(c));
  const rU = row('SYN-U'), rV = row('SYN-V'), rW = row('SYN-W');
  ok(rU && rU[1] !== 0 && !rU.some((v) => v === 'no aneurysm described'), `B1: the undated-only patient is not 0 aneurysms / "no aneurysm described" (${J(rU)})`);
  ok(rU && rU.some((v) => /undated/.test(String(v))), 'B1: the undated-only patient row says the aneurysm is only in an undated report');
  ok(rV && (!rV.some((v) => /no treatment found/.test(String(v))) || rV.some((v) => /undated|no usable date/.test(String(v)))), `B1: the undated clipping report is noted beside "no treatment found" (${J(rV)})`);
  ok(rW && rW.some((v) => /no aneurysm described/.test(String(v))) && !rW.some((v) => /undated/.test(String(v))), `B1 control: a dated negative patient still reads "no aneurysm described" with no undated note (${J(rW)})`);
  const D = ST.dashboard(B, null);
  ok(D.machine.patientsUndatedOnly === 1, `B1: the dashboard counts 1 patient with an aneurysm only in undated reports (${D.machine.patientsUndatedOnly})`);
  ok(D.machine.patientsWithAneurysm === 1, `B1: patients with an analysed aneurysm stays 1 (${D.machine.patientsWithAneurysm})`);
  void st;
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
