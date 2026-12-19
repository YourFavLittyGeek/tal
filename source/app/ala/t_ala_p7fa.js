// ALA Phase 7 fixes-audit fixes: tests for the 33 findings of the fixes audit (tool-audits/ala-phase7-fixes-audit.md).
// Area A (FA): report reading (lists on one artery, size limits, history sentences, negative middle exams, artifact,
// uncertain wording, modality cells). Area B (FB): artery junctions, scrub of spaced and non-Latin digits, export labels
// after a re-run, the place set by a reviewer, wording. Area C (FC): exams that name no aneurysm, version rows, duplicate
// patient wording. The page-level checks for FC-1, FC-2, FC-5 and FC-8 are in t_ala_p7fa_page.js.
// Cases are made-up rows (SYN patient numbers, invented report text). Expected values were written from the audit
// findings and the agreed fix, not copied from the program's output. Run from source/app: node ala/t_ala_p7fa.js
const crypto = require('crypto');
require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js'), VAL = require('./validate_input.js');
const PT = require('./pretreat.js'), ST = require('./stats.js'), SC = require('./schema.js');
const PS = require('./pseudo.js'), EX = require('./export.js'), RF = require('./reference.js'), REV = require('./review.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const J = JSON.stringify;

function build(rows) {
  const aoa = [['MRN', 'Exam Date', 'Modality', 'Report']].concat(rows);
  const book = { order: ['S'], sheets: { S: { rows: aoa, offset: 0 } } };
  const file = { name: 'SYN-p7fa.xlsx', size: 1, sha256: crypto.createHash('sha256').update(J(aoa)).digest('hex') };
  const srcs = ING.sourcesFromBook(book, file);
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = true; }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 18) });
  if (!res.ok) throw new Error('import failed ' + J(res.problems || res.asks));
  const found = VAL.check(res.reports), cohort = COH.build(res.reports);
  const quality = VAL.summary(srcs, include, res.reports, cohort, found);
  const extraction = X.cohort(res.reports);
  const longit = PT.run(cohort, extraction, { events: [] });
  return { reports: res.reports, found, cohort, quality, extraction, longit, longitMachine: longit, procedures: { sources: [], rows: [], events: [] }, files: [file], at: new Date(0) };
}
const anes = (B) => B.longit.patients.flatMap((p) => p.aneurysms);
const cmps = (a) => (a ? a.pretreatment.comparisons : []);
const sizesOf = (a) => a.observations.map((o) => (o.current || []).map((m) => Math.max(...(m.valuesMm || []))));
const S = 'right MCA bifurcation aneurysm', P = 'left PCOM aneurysm';
const two = (m, t1, t2, m1, m2) => [[m, '2019-01-10', m1 || 'CTA', t1], [m, '2020-01-10', m2 || 'CTA', t2]];
const three = (m, t1, t2, t3) => [[m, '2019-01-10', 'CTA', t1], [m, '2020-01-10', 'CTA', t2], [m, '2021-01-10', 'CTA', t3]];
const compared = (a) => cmps(a).filter((c) => c.comparable);
const allText = (a) => J(a.needsReview || []) + J(a.flags || []) + J(a.pretreatment.flags || []);

/* ---------- A8 (kept): two aneurysms of one artery written as a list ---------- */
for (const [t, want] of [
  ['Two right MCA aneurysms: an M1 segment aneurysm measuring 2 mm and a bifurcation aneurysm measuring 5 mm.', [2, 5]],
  ['Two right MCA aneurysms: M1 segment aneurysm, 2 mm; bifurcation aneurysm, 5 mm.', [2, 5]],
  ['Two left ICA aneurysms: an ophthalmic segment aneurysm measuring 3 mm and a PCOM segment aneurysm measuring 4 mm.', [3, 4]],
]) {
  const B = build([['SYN71001', '2020-01-10', 'CTA', t]]);
  const A = anes(B); const got = A.map((a) => sizesOf(a)[0]).flat().sort((x, y) => x - y);
  ok(A.length === 2 && J(got) === J(want), `A8 kept: "${t.slice(0, 40)}…" gives two aneurysms with sizes ${J(want)} (${A.length}: ${J(got)})`);
}
{
  const B = build([['SYN71002', '2020-01-10', 'CTA', 'Two MCA aneurysms: a right M1 segment aneurysm measuring 2 mm and a left bifurcation aneurysm measuring 5 mm.']]);
  const A = anes(B); const sides = A.map((a) => a.location && a.location.side).sort();
  ok(A.length === 2, `FA-7: "Two MCA aneurysms: a right M1 … and a left bifurcation …" gives two records, not four (${A.length})`);
  ok(J(sides) === J(['L', 'R']) || A.every((a) => /count_list_mismatch|listed aneurysms/.test(allText(a))), `FA-7: the left side is kept, or the records go to review (${J(sides)})`);
}

/* ---------- FA-4 and FA-13: a size written as a limit is not compared ---------- */
for (const t of ['no more than 2 mm', 'at most 2 mm', '2 mm or less', 'under 2 mm', 'less than 0.2 cm']) {
  const B = build(two('SYN71101', `4 mm ${S}.`, `The ${S} measures ${t}.`));
  const A = anes(B);
  ok(A.length === 1 && compared(A[0]).length === 0, `FA-4: 4 mm then "${t}" is not compared as a change (${J(cmps(A[0]).map((c) => [c.comparable, c.reason]))})`);
}

/* ---------- A7 (kept) and FA-2: a size in a history sentence is not measured on this exam; a current size in it is ---------- */
for (const h of [`History of a 3 mm ${S}.`, `H/o 3 mm ${S}.`, `Remote history of a 3 mm ${S}.`]) {
  const B = build(two('SYN71201', h, `5 mm ${S}.`));
  const A = anes(B);
  ok(!compared(A[0] || { pretreatment: { comparisons: [] } }).some((c) => c.from && c.from.mm === 3 && c.to && c.to.mm === 5) && !(A[0] && compared(A[0]).some((c) => J(c).includes('"mm":3'))),
    `A7 kept: "${h}" then 5 mm: the history 3 mm is not compared as measured (${J(A.map((a) => cmps(a).map((c) => [c.comparable, c.reason])))})`);
}
for (const t2 of [`In this patient with known history of aneurysm, there is a 5 mm ${S}.`, `Patient with history of ${S}. The ${S} measures 5 mm.`, `History of ${S}, today measuring 5 mm.`]) {
  const B = build(two('SYN71202', `4 mm ${S}.`, t2));
  const A = anes(B);
  ok(A.length === 1 && compared(A[0]).length === 1, `FA-2: 4 mm then "${t2.slice(0, 50)}…": the size measured on this exam is compared (${J(A.map((a) => cmps(a).map((c) => [c.comparable, c.reason])))})`);
}

/* ---------- A9 (kept) and FA-11: a negative exam between two sizes is flagged ---------- */
for (const mid of ['No intracranial aneurysm.', 'No evidence of intracranial aneurysm.', 'The intracranial arteries are normal without aneurysm.']) {
  const B = build(three('SYN71301', `3 mm ${S}.`, mid, `3 mm ${S}.`));
  const A = anes(B);
  ok(A.length === 1 && /negative_exam_between/.test(allText(A[0])), `A9 kept: 3 mm, "${mid}", 3 mm flags a negative exam between (${J(A.map((a) => a.flags))})`);
}
{
  const B = build(two('SYN71302', `3 mm ${S}.`, 'No intracranial aneurysm.'));
  const A = anes(B);
  ok(A.length === 1 && /negative_exam_after/.test(allText(A[0])), `A9 kept: 3 mm then a later negative exam flags a negative exam after (${J(A.map((a) => a.flags))})`);
}
{
  const B = build(three('SYN71303', `3 mm ${S}.`, 'No new aneurysm.', `3 mm ${S}.`));
  const A = anes(B);
  ok(A.length === 1 && !/negative_exam_between/.test(allText(A[0])), `FA-11: "No new aneurysm." is not read as a negative exam (${J(A.map((a) => a.flags))})`);
}

/* ---------- IA6 (kept), FA-8 and FA-1: artifact that limits the evaluation of a named aneurysm keeps it; a general limited evaluation makes none ---------- */
for (const t of ['Streak artifact limits the evaluation of the left MCA bifurcation aneurysm.', 'Evaluation of the left MCA bifurcation aneurysm is limited by streak artifact.', 'Metallic artifact precludes evaluation of the left MCA bifurcation aneurysm.']) {
  const B = build([['SYN71401', '2020-01-10', 'CTA', t]]);
  ok(anes(B).length === 1, `FA-8: "${t.slice(0, 50)}…" keeps the named aneurysm (${anes(B).length})`);
}
for (const t of ['Limited evaluation for aneurysm due to motion. No intracranial aneurysm.', 'Suboptimal evaluation for aneurysm due to venous contamination. No aneurysm is seen.']) {
  const B = build([['SYN71402', '2020-01-10', 'CTA', t]]);
  ok(anes(B).length === 0, `FA-1: "${t.slice(0, 45)}…" makes no aneurysm record (${anes(B).length})`);
}

/* ---------- A11 (kept): uncertain wording is not compared ---------- */
for (const t of [`2 mm outpouching at the left PCOM origin may represent a small aneurysm.`, `2 mm left PCOM infundibulum vs small aneurysm.`, `POSSIBLE 2 MM LEFT PCOM ANEURYSM.`]) {
  const B = build(two('SYN71501', t, `3 mm ${P}.`));
  const A = anes(B);
  ok(A.every((a) => !compared(a).length), `A11 kept: "${t.slice(0, 45)}…" then 3 mm: no growth comparison (${J(A.map((a) => cmps(a).map((c) => [c.comparable, c.reason])))})`);
}

/* ---------- A10 (kept): a modality cell that names two exam kinds ---------- */
{
  const B = build(two('SYN71601', `4 mm ${S}.`, `5 mm ${S}.`, 'CTA', 'CTA + DSA'));
  ok(B.reports[1].modality !== 'CTA' && B.reports[1].modality !== 'DSA', `A10 kept: "CTA + DSA" is not read as one exam kind (${B.reports[1].modality})`);
  ok(compared(anes(B)[0]).length === 0, 'A10 kept: so the 4 mm and 5 mm are not compared');
}
{
  const B = build(two('SYN71602', `4 mm ${S}.`, `5 mm ${S}.`, 'CTA', 'CT ANGIOGRAPHY HEAD AND NECK W CONTRAST'));
  ok(B.reports[1].modality === 'CTA' && compared(anes(B)[0]).length === 1, `A10 kept: "CT ANGIOGRAPHY HEAD AND NECK W CONTRAST" reads as CTA and is compared (${B.reports[1].modality})`);
}
{
  const B = build(two('SYN71603', `4 mm ${S}.`, `5 mm ${S}.`, 'CTA', 'MR ANGIOGRAPHY HEAD W/O CONTRAST'));
  ok(B.reports[1].modality === 'MRA' && compared(anes(B)[0]).length === 0, `A10 kept: "MR ANGIOGRAPHY HEAD W/O CONTRAST" reads as MRA and is not compared with a CTA (${B.reports[1].modality})`);
}

/* ---------- FA-3, FA-5, FA-6, FA-9, FA-10, FA-12 to FA-15: the remaining Area A findings ---------- */
{ // FA-3: a history size and a current size in one exam are not a reported pair
  const B = build(two('SYN71701', `4 mm ${S}.`, `History of a 3 mm ${S}. The ${S} now measures 5 mm.`));
  const a = anes(B)[0];
  ok(a && !(a.pretreatment.reportedPairs || []).length && compared(a).length === 1 && compared(a)[0].deltaMm === 1, `FA-3: the history 3 mm is not paired with the current 5 mm; the exams 4 -> 5 mm are compared (${J(a && a.pretreatment.reportedPairs)})`);
}
{ // FA-5: a limit in a middle exam: the outer exams are still compared
  const B = build(three('SYN71702', `3 mm ${S}.`, `The ${S} measures less than 3 mm.`, `4 mm ${S}.`));
  const a = anes(B)[0];
  ok(a && compared(a).some((c) => c.fromDate === '2019-01-10' && c.toDate === '2021-01-10'), `FA-5: 3 mm, "less than 3 mm", 4 mm compares the outer exams (${J(a && cmps(a).map((c) => [c.fromDate, c.toDate, c.comparable]))})`);
  ok(a && (a.needsReview || []).some((x) => /limit/.test(x)), 'FA-5: and lists the limit for review');
}
{ // FA-6: an exam that describes only a possible aneurysm and reports earlier and current sizes
  const B = build(two('SYN71703', `3 mm ${P}.`, `Possible ${P}, now 4 mm, previously 3 mm.`));
  const a = anes(B)[0];
  ok(a && !/enlargement|increase/i.test(a.pretreatment.category || '') && (a.needsReview || []).some((x) => /possible aneurysm/.test(x)), `FA-6: no enlargement from a possible aneurysm; sent to review (${a && a.pretreatment.category})`);
}
{ // FA-9 and FA-10: modality cells
  const B = build([['SYN71704', '2019-01-10', 'CTA', `4 mm ${S}.`], ['SYN71704', '2020-01-10', 'CT HEAD ANGIOGRAM', `5 mm ${S}.`], ['SYN71704', '2021-01-10', 'DSA', `6 mm ${S}.`]]);
  ok(B.reports[1].modality !== 'DSA', `FA-9: "CT HEAD ANGIOGRAM" is not read as DSA (${B.reports[1].modality})`);
  ok(!compared(anes(B)[0]).some((c) => c.toDate === '2021-01-10'), 'FA-9: so the CT is not compared with the real DSA');
  const B2 = build(two('SYN71705', `4 mm ${S}.`, `5 mm ${S}.`, 'CTA', 'CTA HEAD (ANGIOGRAPHY)'));
  ok(B2.reports[1].modality === 'CTA' && compared(anes(B2)[0]).length === 1, `FA-10: "CTA HEAD (ANGIOGRAPHY)" reads as CTA and is compared (${B2.reports[1].modality})`);
}
{ // FA-12: the neck remnant size after coiling is listed again
  const B = build(two('SYN71706', `5 mm ${S}.`, `Status post coiling of the ${S}, which shows a 2 mm neck remnant.`));
  const a = anes(B)[0]; const post = a.observations.find((o) => o.phase === 'post');
  ok(post && post.current.some((m) => (m.valuesMm || []).includes(2)), `FA-12: the 2 mm neck remnant is a post-treatment size (${J(post && post.current.map((m) => m.raw))})`);
  ok((a.flags || []).includes('size_differs_twofold'), 'FA-12: the "size differs twofold" review item is back');
}
{ // FA-13: the note quotes the limit the right way round
  for (const t of ['no more than 2 mm', 'not greater than 2 mm']) {
    const B = build(two('SYN71707', `4 mm ${S}.`, `The ${S} measures ${t}.`));
    const c = cmps(anes(B)[0])[0]; const w = t.replace(' 2 mm', '');
    ok(c && String(c.whyNot || '').includes(`("${w}")`), `FA-13: the note for "${t}" quotes "${w}" (${c && c.whyNot})`);
  }
}
{ // FA-14: limit words next to other numbers
  const B = build(two('SYN71708', `4 mm ${S}.`, `The ${S} measures 5 mm, previously less than 4 mm.`));
  const a = anes(B)[0];
  ok(compared(a).length === 1 && compared(a)[0].deltaMm === 1, `FA-14: "measures 5 mm, previously less than 4 mm" keeps 5 mm as the current size (${a.pretreatment.category})`);
  const B2 = build(two('SYN71709', `4 mm ${S}.`, `The ${S} measures 4 mm. Less than 1 mm interval change.`));
  const x2 = B2.extraction.byId.get(B2.reports[1].reportId);
  ok(x2.measurements.some((m) => m.excludeRule === 'MS-EX-CHANGE') && anes(B2)[0].pretreatment.category === 'No documented interval change', `FA-14: "less than 1 mm interval change" is a change amount, not a size (${anes(B2)[0].pretreatment.category})`);
  const B3 = build(two('SYN71710', `4 mm ${S}.`, `The ${S} measures 5 mm, located less than 2 mm from the M1 origin.`));
  const x3 = B3.extraction.byId.get(B3.reports[1].reportId);
  ok(x3.measurements.some((m) => m.excludeRule === 'MS-EX-DISTANCE'), 'FA-14: "located less than 2 mm from the M1 origin" is a distance, not a size');
}
{ // FA-15: "although an infundibulum cannot be excluded" is not definite
  const B = build(two('SYN71711', `3 mm ${P}.`, `There is a 2 mm ${P}, although an infundibulum cannot be excluded.`));
  const a = anes(B)[0];
  ok(a && compared(a).length === 0 && a.observations[1].status === 'uncertain', `FA-15: read as uncertain and not compared (${a && a.observations[1].status})`);
}

/* ---------- FC-4: an exam that names no aneurysm but gives a size goes to review ---------- */
{
  const B = build([['SYN72001', '2019-01-10', 'CTA', 'IMPRESSION: 4 mm right MCA bifurcation aneurysm.'], ['SYN72001', '2020-01-10', 'CTA', 'FINDINGS: Again seen at the right MCA bifurcation, now 6 mm. IMPRESSION: Stable appearance.']]);
  const A = anes(B);
  const items = A.flatMap((a) => a.needsReview || []);
  ok(items.some((s) => /an exam that names no aneurysm/.test(s)), `FC-4: a size on an exam that names no aneurysm is listed for review (${J(items)})`);
  const ids = A.flatMap((a) => a.looseReportIds || []);
  ok(ids.includes(B.reports[1].reportId), 'FC-4: that exam is recorded on the aneurysm');
  const col = ST.column(B, B.longit, null);
  ok(col.reportsToReview === 2, `FC-4: both exams count among the reports to review (${col.reportsToReview})`);
}

/* ---------- FC-7: duplicate patient number wording ---------- */
{
  const src = require('fs').readFileSync(require('path').join(__dirname, 'schema.js'), 'utf8');
  ok(/flagged for review as possibly the same patient\./.test(src), 'FC-7: the unusual patient number text says the rows are flagged for review as possibly the same patient');
  ok(!/flagged as mrn_near/.test(src), 'FC-7: the raw code no longer shows in that text');
}

/* ---------- FC-9: one list of versions ---------- */
{
  const v = SC.allVersions(); const t = SC.versionText(); const names = Object.keys(v);
  ok(['schema', 'ingest rules', 'context', 'measure', 'pretreat', 'exporter', 'pseudo'].every((n) => names.includes(n)), `FC-9: the version list names the schema, the ingest rules and each module (${names.join(', ')})`);
  ok(v.context === 'context-1.3.2' && v.pretreat === 'pretreat-1.3.3' && v.exporter === 'export-1.4.2', `FC-9: it gives the versions of this round (${v.context}, ${v.pretreat}, ${v.exporter})`);
  ok(J(RF.allVersions ? RF.allVersions() : v) === J(v) && J(EX.allVersions ? EX.allVersions() : v) === J(v), 'FC-9: the export and the reference use the same list');
  ok(typeof t === 'string' && /schema/i.test(t) && /ingest rules/i.test(t), `FC-9: the version text for the data check names the schema and ingest rules (${t.slice(0, 80)})`);
}

/* ---------- FB-1: artery junctions are neighbours, not a different artery ---------- */
{
  const D = RF.artDiffers;
  ok(!D('Basilar', { artery: 'VBJ' }) && !D('Vertebral', { artery: 'VBJ' }) && !D('VBJ', { artery: 'Basilar' }), 'FB-1: the vertebrobasilar junction is not a different artery from the basilar or vertebral artery');
  ok(!D('Basilar', { artery: 'SCA', segment: 'basilar junction' }) && !D('Vertebral', { artery: 'PICA', segment: 'vertebral junction' }), 'FB-1: a basilar-SCA or vertebral-PICA junction is not a different artery from its parent');
  ok(!D('ACOM', { artery: 'ACA', segment: 'A1' }) && !D('ACA', { artery: 'ACOM' }), 'FB-1: an A1 or A2 aneurysm and the anterior communicating artery are neighbours');
  ok(D('ACOM', { artery: 'Basilar' }) && D('MCA', { artery: 'PCOM' }) && D('Basilar', { artery: 'PICA', segment: 'vertebral junction' }), 'FB-1: unrelated arteries are still different');
}

/* ---------- FB-2 and FB-3: scrub of spaced and non-Latin digit patient numbers ---------- */
{
  const ID = 'ALA-TEST0000', sc = (t, mrn) => PS.scrub(t, mrn, ID);
  const t1 = sc('MRN SYN - 77011 was seen.', 'SYN-77011');
  ok(!/77011/.test(t1), `FB-2: "MRN SYN - 77011" is removed (${t1})`);
  const t2 = sc('MRN 12345 - stable', 'SYN-77011');
  ok(!/12345/.test(t2) && /stable/.test(t2), `FB-2: "MRN 12345 - stable" loses the number and keeps the word (${t2})`);
  const t3 = sc('The size 4 mm - 5 mm is unchanged.', 'SYN-77011');
  ok(t3 === 'The size 4 mm - 5 mm is unchanged.', `FB-2: a size range with a spaced dash is left alone (${t3})`);
  const t4 = sc('MRN\u2003\u0667\u0667\u0660\u0661\u0661 noted.', 'SYN-77011');
  ok(!/[\u0660-\u0669]{3}/.test(t4) && !/77011/.test(t4), `FB-3: an MRN in Arabic-Indic digits after an em space is removed (${t4})`);
  const t5 = sc('MRN\u205F\u0967\u0968\u0969\u096A\u096B\u096C noted.', 'SYN-77011');
  ok(!/[\u0966-\u096F]{3}/.test(t5) && !/123456/.test(t5), `FB-3: an MRN in Devanagari digits is removed (${t5})`);
}

/* ---------- FB-4 and FB-7: labels after a re-run ---------- */
{
  const o = (id) => ({ obsId: id });
  const LS = { patients: [{ mrn: 'SYN-M', aneurysms: [{ aneurysmId: 'P1-A1', observations: [o('r1:L1'), o('r2:L1')] }] }] };
  // the software A1 is split: the part that holds its first exam keeps A1, whatever order the parts come in
  const LR = { patients: [{ mrn: 'SYN-M', aneurysms: [{ aneurysmId: 'P1-A1', observations: [o('r2:L1')] }, { aneurysmId: 'P1-A2', observations: [o('r1:L1')] }, { aneurysmId: 'P1-A3', observations: [] }] }] };
  const R = EX.relabelOf({ longit: LR, longitMachine: LS });
  const lab = (id) => (R.get(`SYN-M|${id}`) || {}).lab;
  ok(lab('P1-A2') === 'A1' && lab('P1-A1') === 'A1b', `FB-4: the part holding the first software exam keeps A1 (${lab('P1-A2')}, ${lab('P1-A1')})`);
  ok(lab('P1-A3') === 'N1', `FB-7: an aneurysm with no software exam is called N1 (${lab('P1-A3')})`);
}

/* ---------- FB-5: the place of a post-treatment finding says who set it ---------- */
{
  const src = require('fs').readFileSync(require('path').join(__dirname, 'export.js'), 'utf8');
  ok(/'Place set by'/.test(src) && /reviewer /.test(src), 'FB-5: the post-treatment sheet has a "Place set by" column naming the reviewer');
  ok(/'Exam date \(software\)'/.test(src), 'FB-5: the treatment events sheet says its exam date is the software one');
}

/* ---------- FB-6: wording of counts in session messages ---------- */
{
  const src = require('fs').readFileSync(require('path').join(__dirname, 'review.js'), 'utf8');
  ok(/more than 1,000,000,000/.test(src), 'FB-6: a very large audit sequence is shown as "more than 1,000,000,000"');
  ok(/plural\(/.test(src), 'FB-6: decision and audit counts use singular and plural');
  void REV;
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
