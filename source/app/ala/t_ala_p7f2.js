// ALA Phase 7 fix2-audit fixes: tests for the 18 new findings of the second fixes audit (tool-audits/ala-phase7-fix2-audit.md).
// Area A (N-1 to N-8): report reading (generic limit sentences, "today" near a history size, history sentences with a
// comma, "although" after a definite finding, "up from a previous measurement", "no other vascular abnormality",
// "larger than 4 mm on the prior exam", "4 mm or smaller", two-exam modality cells). Area B (N-1 to N-4): junction
// pairing, scrub of "MRN 12345 - date", the place of a "not known" exam moved by a reviewer, the About text. Area C
// (N3): the ingest rules version. The page checks for C N1 and C N4 are in t_ala_p7f2_page.js.
// Unclear wording is not compared: it goes to review (Selim's choice on Dec 18, "Fix all 18", the review approach).
// Cases are made-up rows (SYN patient numbers, invented report text). Expected values were written from the audit
// findings and the agreed fix, not copied from the program's output. Run from source/app: node ala/t_ala_p7f2.js
const crypto = require('crypto');
require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js'), VAL = require('./validate_input.js');
const PT = require('./pretreat.js'), SC = require('./schema.js'), TRT = require('./treatment.js');
const PS = require('./pseudo.js'), EX = require('./export.js'), RF = require('./reference.js'), REV = require('./review.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const J = JSON.stringify;
let tick = 0; const now = () => new Date(Date.UTC(2026, 11, 18, 3, 0, tick++)).toISOString();

function build(rows, proc) {
  const files = [{ name: 'SYN-p7f2.xlsx', aoa: [['MRN', 'Exam Date', 'Modality', 'Report']].concat(rows), sheet: 'Reports' }].concat(proc ? [{ name: 'SYN-p7f2-proc.xlsx', aoa: proc, sheet: 'Procedures' }] : []);
  let srcs = []; const fl = [];
  for (const f of files) { const sha = crypto.createHash('sha256').update(J(f.aoa)).digest('hex'); fl.push({ name: f.name, sha256: sha }); srcs = srcs.concat(ING.sourcesFromBook({ order: [f.sheet], sheets: { [f.sheet]: { rows: f.aoa, offset: 0 } } }, { name: f.name, size: 1, sha256: sha })); }
  const rep = srcs.filter((s) => !/-proc\.xlsx/.test(s.label)), pro = srcs.filter((s) => /-proc\.xlsx/.test(s.label));
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = rep.includes(s); }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 18) });
  if (!res.ok) throw new Error('import failed ' + J(res.problems || res.asks));
  let events = [];
  for (const s of pro) { const pm = TRT.guessProcMapping(s.cols, s.rows); const pl = ING.planDateColumn(s, pm.date, { dateAnswers: {} }); events = events.concat(TRT.fromTable(s, pm, pl, Date.UTC(2026, 11, 18)).events); }
  const found = VAL.check(res.reports), cohort = COH.build(res.reports);
  const quality = VAL.summary(rep, include, res.reports, cohort, found);
  const extraction = X.cohort(res.reports);
  const longit = PT.run(cohort, extraction, { events });
  const built = { reports: res.reports, found, cohort, quality, extraction, longit, longitMachine: longit, procedures: { sources: [], rows: [], events }, files: fl, at: new Date(0) };
  built.rerun = (store) => { const rv = REV.engineReviews(store, built); built.longit = rv.length ? PT.run(cohort, extraction, { events, reviews: rv }) : built.longitMachine; };
  return built;
}
const anes = (B) => B.longit.patients.flatMap((p) => p.aneurysms);
const cmps = (a) => (a ? a.pretreatment.comparisons : []);
const compared = (a) => cmps(a).filter((c) => c.comparable);
const cat = (a) => (a ? a.pretreatment.category : 'none');
const allText = (a) => J(a.needsReview || []) + J(a.flags || []) + J(a.pretreatment.flags || []);
const S = 'right MCA bifurcation aneurysm';
const one = (m, t) => [[m, '2020-01-10', 'CTA', t]];
const two = (m, t1, t2, m1, m2) => [[m, '2019-01-10', m1 || 'CTA', t1], [m, '2020-01-10', m2 || 'CTA', t2]];
const three = (m, t1, t2, t3) => [[m, '2019-01-10', 'CTA', t1], [m, '2020-01-10', 'CTA', t2], [m, '2021-01-10', 'CTA', t3]];

/* ---------- A N-1: a general sentence about limited evaluation makes no aneurysm ---------- */
for (const t of ['Evaluation of small aneurysms is limited by motion artifact.', 'Evaluation of aneurysms is limited due to motion.', 'Motion precludes evaluation of small aneurysms.',
  'Venous contamination compromises evaluation of small aneurysms.', 'Motion limits evaluation of small aneurysms.', 'Evaluation of the posterior circulation for aneurysm is limited by artifact.']) {
  ok(anes(build(one('SYN72001', t))).length === 0, `A N-1: "${t}" makes no aneurysm record`);
}
for (const t of [`Evaluation of the left MCA bifurcation aneurysm is limited by streak artifact.`, 'Metallic artifact precludes evaluation of the left MCA bifurcation aneurysm.', 'Evaluation of the 4 mm left MCA bifurcation aneurysm is somewhat limited by motion.']) {
  ok(anes(build(one('SYN72002', t))).length === 1, `A N-1 guard: "${t.slice(0, 60)}…" keeps the named aneurysm`);
}
{
  const B = build(two('SYN72003', 'Evaluation of small aneurysms is limited by motion artifact. No intracranial aneurysm is identified.', `New 3 mm ${S}.`));
  const A = anes(B);
  ok(A.length === 1 && cat(A[0]) === 'New aneurysm', `A N-1: a negative exam with the limit sentence, then a new aneurysm, gives one "New aneurysm" (${A.length}: ${A.map(cat)})`);
}

/* ---------- A N-2: "today" before history words, and "recurrence of a N mm", are not compared ---------- */
for (const t2 of [`Seen today with history of a 3 mm ${S}.`, `Follow-up today for history of a 3 mm ${S}.`]) {
  const A = anes(build(two('SYN72101', `5 mm ${S}.`, t2)));
  ok(A.length === 1 && compared(A[0]).length === 0, `A N-2: 5 mm then "${t2}": the 3 mm is not compared (${J(cmps(A[0]).map((c) => [c.comparable, c.reason]))})`);
  ok(A.length === 1 && /size_time_unclear/.test(allText(A[0])) && (A[0].needsReview || []).some((x) => /this exam or an earlier one/.test(x)), 'A N-2: and the aneurysm goes to review with a note on the unclear time');
}
{
  const A = anes(build(two('SYN72102', `4 mm ${S}.`, `History of a 3 mm aneurysm, here today for follow-up. The ${S} measures 5 mm.`)));
  const c = A.find((a) => compared(a).length);
  ok(!!c && compared(c).length === 1 && compared(c)[0].deltaMm === 1 && !/Indeterminate/.test(cat(c)), `A N-2: "History of a 3 mm aneurysm, here today for follow-up" keeps 3 mm as history; 4 -> 5 is compared (${A.map(cat)})`);
}
{
  const A = anes(build(two('SYN72103', '5 mm basilar tip aneurysm.', 'History of recurrence of a 7 mm basilar tip aneurysm elsewhere, now presenting for follow-up.')));
  ok(A.length === 1 && !/increase|enlargement/i.test(cat(A[0])) && /size_time_unclear/.test(allText(A[0])), `A N-2: "recurrence of a 7 mm …" after 5 mm is not read as growth and goes to review (${cat(A[0])})`);
}
{ // guards: a size with its own "today" in a history sentence stays this exam's size
  for (const t2 of [`Known history of ${S}, measuring 5 mm today.`, `History of ${S}, which measures 5 mm on this exam.`]) {
    const A = anes(build(two('SYN72104', `4 mm ${S}.`, t2)));
    ok(A.length === 1 && compared(A[0]).length === 1, `A N-2 guard: "${t2}" is compared with 4 mm (${cat(A[0])})`);
  }
}

/* ---------- A N-3: a comma and "the/a" after a history cue does not make an old size current ---------- */
for (const t2 of [`History of aneurysm, the ${S} measured 3 mm at diagnosis.`, `Known history of aneurysm, a 3 mm ${S} was first seen in 2015.`]) {
  const A = anes(build(two('SYN72201', `4 mm ${S}.`, t2)));
  ok(A.length === 1 && compared(A[0]).length === 0 && !/decrease/i.test(cat(A[0])), `A N-3: 4 mm then "${t2}": no decrease from the old 3 mm (${cat(A[0])})`);
}
for (const t2 of [`History of SAH, a 3 mm ${S} was coiled in 2015.`, `Status post coiling, the 3 mm ${S} was treated in 2015.`]) {
  const B = build(two('SYN72202', `4 mm ${S}.`, t2));
  const ms = [...B.extraction.byId.values()].flatMap((r) => r.measurements || []).filter((m) => m.valuesMm && m.valuesMm[0] === 3);
  ok(ms.length === 1 && ms[0].time !== 'current', `A N-3: "${t2.slice(0, 40)}…": the old 3 mm is not a size of this exam (${ms.map((m) => m.time)})`);
}
{
  const A = anes(build(two('SYN72203', `4 mm ${S}.`, `In this patient with a history of aneurysm, the ${S} measures 5 mm.`)));
  ok(A.length === 1 && compared(A[0]).length === 1, `A N-3 guard: "In this patient with a history of aneurysm, the X measures 5 mm" is compared (${cat(A[0])})`);
}

/* ---------- A N-3b: "although … cannot be excluded" does not reach back over an earlier definite aneurysm ---------- */
{
  const A = anes(build(two('SYN72301', 'There is a 5 mm basilar tip aneurysm.', 'There is a 6 mm basilar tip aneurysm and a small left PCOM outpouching, although an infundibulum cannot be excluded.')));
  const b = A.find((a) => a.location && a.location.artery === 'Basilar');
  ok(!!b && cat(b) === 'Quantitative increase', `A N-3b: the basilar tip aneurysm 5 -> 6 mm is a "Quantitative increase" (${cat(b)})`);
}
{
  const A = anes(build(one('SYN72302', 'There is a 2 mm left PCOM aneurysm, although an infundibulum cannot be excluded.')));
  ok(A.length === 1 && /uncertain_wording/.test(allText(A[0])), 'A N-3b guard: one finding with "although … cannot be excluded" is still uncertain');
}

/* ---------- A N-4: "up from a previous measurement of 4 mm" ---------- */
{
  const A = anes(build(two('SYN72401', `4 mm ${S}.`, `The ${S} measures 6 mm, up from a previous measurement of 4 mm.`)));
  ok(A.length === 1 && cat(A[0]) === 'Possible interval enlargement', `A N-4: "6 mm, up from a previous measurement of 4 mm" gives "Possible interval enlargement" (${cat(A[0])})`);
  const A1 = anes(build(one('SYN72402', `The ${S} measures 6 mm, up from a previous measurement of 4 mm.`)));
  ok(A1.length === 1 && cat(A1[0]) === 'Possible interval enlargement' && (A1[0].pretreatment.reportedPairs || []).some((p) => p.from === 4 || p.fromMm === 4 || J(p).includes('4')), `A N-4: in one exam it is a reported pair 4 -> 6 (${cat(A1[0])})`);
}
for (const t2 of [`The ${S} has increased from previous 4 mm to 6 mm.`, `The ${S} has increased in size from a previous measurement of 4 mm to 6 mm.`, `The ${S} has increased from baseline 4 mm to 6 mm.`]) {
  const B = build(one('SYN72403', t2));
  const ms = ([...B.extraction.byId.values()][0].measurements || []).map((m) => [m.valuesMm[0], m.time]);
  ok(J(ms) === J([[4, 'prior'], [6, 'current']]), `A N-4: "${t2.slice(26)}": 4 mm is the earlier size and 6 mm this exam's (${J(ms)})`);
}
{
  const B = build(one('SYN72404', 'The right MCA bifurcation aneurysm, located 2 mm from the M1 origin, measures 5 mm.'));
  ok(([...B.extraction.byId.values()][0].measurements || []).some((m) => m.valuesMm[0] === 5 && m.time === 'current'), 'A N-4 guard: "located 2 mm from the M1 origin" is still a distance, and 5 mm is current');
}

/* ---------- A N-5: "no other vascular abnormality" does not hide a negative exam ---------- */
for (const mid of ['No intracranial aneurysm and no other vascular abnormality is seen.', 'No aneurysm, no other vascular malformation.', 'No aneurysm; no other abnormality.']) {
  const A = anes(build(three('SYN72501', `3 mm ${S}.`, mid, `3 mm ${S}.`)));
  ok(A.length === 1 && /negative_exam_between/.test(allText(A[0])), `A N-5: 3 mm, "${mid}", 3 mm flags a negative exam between (${J(A.map((a) => a.flags))})`);
}
{
  const A = anes(build([['SYN72502', '2019-01-10', 'CTA', `3 mm ${S}.`], ['SYN72502', '2020-01-10', 'CTA', `3 mm ${S}.`], ['SYN72502', '2021-01-10', 'CTA', 'No intracranial aneurysm and no other vascular abnormality.']]));
  ok(A.length === 1 && /negative_exam_after/.test(allText(A[0])), 'A N-5: the same sentence on a later exam flags a negative exam after');
}
for (const mid of ['No new aneurysm.', 'No other aneurysm.', 'No additional aneurysm is seen.']) {
  const A = anes(build(three('SYN72503', `3 mm ${S}.`, mid, `3 mm ${S}.`)));
  ok(A.length === 1 && !/negative_exam_between/.test(allText(A[0])), `A N-5 guard: "${mid}" is not read as a negative exam`);
}

/* ---------- A N-6: "larger than 4 mm on the prior exam", "smaller than 5 mm previously" ---------- */
{
  const A = anes(build(one('SYN72601', `The ${S} now measures 6 mm, larger than 4 mm on the prior exam.`)));
  ok(A.length === 1 && cat(A[0]) === 'Possible interval enlargement', `A N-6: one exam, "6 mm, larger than 4 mm on the prior exam" gives "Possible interval enlargement" (${cat(A[0])})`);
  const A2 = anes(build(one('SYN72602', `The ${S} now measures 3 mm, smaller than 5 mm previously.`)));
  ok(A2.length === 1 && cat(A2[0]) === 'Possible decrease', `A N-6: one exam, "now 3 mm, smaller than 5 mm previously" gives "Possible decrease" (${cat(A2[0])})`);
  const B = build(one('SYN72603', `The ${S} now measures 6 mm, larger than 4 mm on the prior exam.`));
  const ms = ([...B.extraction.byId.values()][0].measurements || []).map((m) => [m.valuesMm[0], m.time]);
  ok(J(ms) === J([[6, 'current'], [4, 'prior']]), `A N-6: 6 mm is this exam's size and 4 mm the earlier one (${J(ms)})`);
}
for (const t of ['smaller than 4 mm', 'no larger than 4 mm', 'not bigger than 4 mm']) {
  const A = anes(build(two('SYN72604', `3 mm ${S}.`, `${S}, ${t}.`)));
  ok(A.length === 1 && compared(A[0]).length === 0, `A N-6 guard: "${t}" alone is still a limit, not compared`);
}

/* ---------- A N-7: "4 mm or smaller" / "4 mm or larger" set no direction ---------- */
for (const [t1, t2] of [[`3 mm ${S}.`, `${S} measuring 4 mm or smaller.`], [`5 mm ${S}.`, `${S} measuring 4 mm or larger.`]]) {
  const A = anes(build(two('SYN72701', t1, t2)));
  ok(A.length === 1 && !/decrease|enlargement|increase/i.test(cat(A[0])) && compared(A[0]).length === 0, `A N-7: "${t2.slice(-22)}" sets no direction (${cat(A[0])})`);
}

/* ---------- A N-8: a modality cell naming a CT or MRI and a catheter angiogram ---------- */
for (const v of ['CT HEAD AND CEREBRAL ANGIOGRAM', 'MRI BRAIN AND CEREBRAL ANGIOGRAPHY', 'CT HEAD WITHOUT CONTRAST AND ANGIOGRAM', 'CT HEAD / DIAGNOSTIC CEREBRAL ANGIOGRAM']) {
  ok(ING.modalityFromColumn(v).modality === 'Unknown', `A N-8: "${v}" names two exams and reads Unknown (${ING.modalityFromColumn(v).modality})`);
}
for (const [v, w] of [['CT HEAD ANGIOGRAM', 'CTA'], ['CT HEAD/NECK ANGIOGRAM', 'CTA'], ['MR HEAD ANGIOGRAPHY', 'MRA'], ['DIAGNOSTIC CEREBRAL ANGIOGRAPHY', 'DSA'], ['CEREBRAL ANGIOGRAM', 'DSA']]) {
  ok(ING.modalityFromColumn(v).modality === w, `A N-8 guard: "${v}" reads ${w} (${ING.modalityFromColumn(v).modality})`);
}

/* ---------- B N-1: junction pairing only for junction aneurysms ---------- */
{
  const D = RF.artDiffers; // artDiffers(reference artery, software location, reference segment)
  ok(D('AICA', { artery: 'Basilar', segment: 'tip' }, '') && D('SCA', { artery: 'Basilar', segment: 'tip' }, 'distal s2'), 'B N-1: a basilar tip aneurysm and a reference AICA or distal SCA aneurysm are different arteries');
  ok(D('ACA', { artery: 'ACOM' }, 'A3'), 'B N-1: an ACOM aneurysm and a reference A3 (pericallosal) aneurysm are different arteries');
  ok(D('PICA', { artery: 'Vertebral', segment: 'V4' }, 'distal tonsillomedullary'), 'B N-1: a vertebral V4 aneurysm and a reference distal PICA aneurysm are different arteries');
  ok(D('SCA', { artery: 'Basilar', segment: 'trunk' }, ''), 'B N-1: a basilar trunk aneurysm and a reference SCA aneurysm are different arteries');
  ok(!D('Basilar', { artery: 'SCA', segment: 'basilar junction' }, '') && !D('Vertebral', { artery: 'VBJ' }, '') && !D('ACOM', { artery: 'ACA', segment: 'A1' }, '') && !D('ACA', { artery: 'ACOM' }, 'A1'),
    'B N-1 guard: true junction aneurysms are still neighbours');
}

/* ---------- B N-2: scrub of "MRN 12345 - date" ---------- */
{
  const ID = 'ALA-TEST0000', sc = (t, mrn) => PS.scrub(t, mrn, ID);
  const a = sc('MRN 12345 - 2021-03-01 exam', 'SYN-77011');
  ok(!/12345/.test(a) && /2021-03-01/.test(a), `B N-2: "MRN 12345 - 2021-03-01" loses the number and keeps the date (${a})`);
  const b = sc('MRN SYN-77012 - 450 mL', 'SYN-77011');
  ok(!/77012/.test(b) && /450 mL/.test(b), `B N-2: another patient's number before "- 450 mL" is removed and the volume kept (${b})`);
  const c = sc('MRN SYN-77011 - 2020-03-01', 'SYN-77011');
  ok(!/77011/.test(c) && /2020-03-01/.test(c) && c.includes(ID), `B N-2: the patient's own number becomes the study ID and the date stays (${c})`);
  const d = sc('MRN SYN - 77011 seen', 'SYN-77011');
  ok(!/77011/.test(d), `B N-2 guard: "MRN SYN - 77011" is still removed (${d})`);
  const e = sc('The size 4 mm - 5 mm is unchanged.', 'SYN-77011');
  ok(e === 'The size 4 mm - 5 mm is unchanged.', `B N-2 guard: a size range is left alone (${e})`);
}

/* ---------- B N-3 and B N-4: export ---------- */
{
  const B = build([['SYN-Q1', '2021-01-10', 'CTA', 'There is a 5 mm aneurysm of the right ICA ophthalmic segment.'],
    ['SYN-Q1', '2021-06-01', 'CTA', 'The coiled right ophthalmic aneurysm is completely occluded.'],
    ['SYN-Q1', '2022-06-01', 'CTA', 'The coiled right ophthalmic aneurysm is completely occluded.']],
  [['MRN', 'Procedure Date', 'Procedure'], ['SYN-Q1', '2021-06-01', 'Coil embolization right ICA ophthalmic aneurysm']]);
  const cw = PS.assign(PS.create({ now }), ['SYN-Q1']); const sid = PS.studyId(cw, 'SYN-Q1');
  const a = B.longitMachine.patients[0].aneurysms[0]; const o = a.observations.find((x) => x.date === '2021-06-01');
  ok(!!o && o.phase === 'uncertain', `B N-3: the same-day exam is placed "not known" by the software (${o && o.phase})`);
  const st = REV.create({ now }); REV.setReviewer(st, 'AB');
  REV.decide(st, { kind: 'phase', field: 'phase', target: { obs: o.obsId }, value: 'pre', reason: 'checked images', machineValue: o.phase, mrn: 'SYN-Q1' });
  B.rerun(st);
  const E = EX.build(B, st, { crosswalk: cw, files: B.files, now });
  const pt = E.sheets.find((s) => s.name === 'Post-treatment findings').table;
  const r = pt.rows.find((x) => x[0] === sid && x[3] === '2021-06-01');
  ok(!!r && /before treatment/.test(r[pt.cols.indexOf('Place')]) && /reviewer AB/.test(r[pt.cols.indexOf('Place set by')]), `B N-3: a "not known" exam moved to before treatment stays listed and names the reviewer (${J(r)})`);
}
{
  const src = require('fs').readFileSync(require('path').join(__dirname, 'reference.js'), 'utf8');
  ok(/junction/i.test(src.slice(src.indexOf("['Matching', 'Each reference"), src.indexOf("['Matching', 'Each reference") + 2500)), 'B N-4: the About "Matching" text describes the junction exception');
}

/* ---------- C N3 and versions ---------- */
{
  const v = SC.allVersions();
  ok(v['ingest rules'] === 'ingest-1.2.1', `C N3: the ingest rules version is raised with the modality change (${v['ingest rules']})`);
  ok(v.context === 'context-1.3.2' && v.measure === 'measure-1.3.2' && v.statements === 'statements-1.2.2' && v.pretreat === 'pretreat-1.3.3' && v.pseudo === 'pseudo-1.4.2' && v.exporter === 'export-1.4.2' && v.reference === 'reference-1.4.2',
    `versions of this round (${['context', 'measure', 'statements', 'pretreat', 'pseudo', 'exporter', 'reference'].map((k) => v[k]).join(', ')})`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
