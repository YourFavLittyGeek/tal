// ALA Phase 3 tests: the same aneurysm across exams, size comparisons, radiologist statements, the 8 pretreatment
// categories and the treatment boundary. Made-up data only (SYN patient numbers, invented report text).
// Every expected value below was written by hand from the spec (sections 4 to 5.1, decisions D3 and D4), not copied
// from the program's output. Run from source/app: node ala/t_ala_longit.js
const crypto = require('crypto');
require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js');
const MT = require('./match.js'), TL = require('./timeline.js'), PT = require('./pretreat.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const HDR = ['MRN', 'Exam Date', 'Modality', 'Report'];

function build(rows, opts) {
  const aoa = [HDR].concat(rows);
  const book = { order: ['Sheet1'], sheets: { Sheet1: { rows: aoa, offset: 0 } } };
  const srcs = ING.sourcesFromBook(book, { name: 'SYN-longit.xlsx', size: 1, sha256: crypto.createHash('sha256').update(JSON.stringify(aoa)).digest('hex') });
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = true; }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 17) });
  if (!res.ok) throw new Error('import failed');
  const cohort = COH.build(res.reports); const ex = X.cohort(res.reports);
  const R = PT.run(cohort, ex, opts || {});
  const pat = (m) => R.patients.find((p) => p.mrn === m);
  const an = (m) => pat(m).aneurysms;
  const obsOn = (m, date, artery) => { for (const a of an(m)) for (const o of a.observations) if (o.date === date && (!artery || (o.location && o.location.artery === artery))) return o; return null; };
  return { reports: res.reports, cohort, ex, R, pat, an, obsOn };
}
const cmpRows = (a) => a.pretreatment.comparisons.map((c) => [c.key, c.fromDate, c.toDate, c.comparable, c.deltaMm, c.pct]);
const allOK = [];

const MCA = (mm) => `IMPRESSION: Right MCA bifurcation aneurysm, ${mm} mm in maximal diameter.`;

console.log('--- Matching: the same aneurysm across three exams ---');
{
  const r = build([['SYN-L1', '2019-02-01', 'CTA', MCA(4)], ['SYN-L1', '2020-02-03', 'CTA', MCA(4)], ['SYN-L1', '2021-02-05', 'CTA', MCA('4.0')]]);
  const A = r.an('SYN-L1'); allOK.push(r);
  ok(A.length === 1, 'three descriptions of a right MCA bifurcation aneurysm make one aneurysm');
  ok(A[0].nExams === 3 && A[0].observations.every((o) => o.phase === 'pre'), 'it has three exams, all before any treatment');
  ok(eq(cmpRows(A[0]), [['max', '2019-02-01', '2020-02-03', true, 0, 0], ['max', '2020-02-03', '2021-02-05', true, 0, 0]]), 'each maximum is compared with the one before: 0 mm and 0%');
  ok(A[0].category === 'No documented interval change' && A[0].pretreatment.basis === 'computed sizes', 'category: No documented interval change, resting on computed sizes (no statement)');
  ok(/^P\d{4}-A\d+$/.test(A[0].aneurysmId) && !JSON.stringify(A.map((a) => [a.aneurysmId, a.observations.map((o) => o.obsId)])).includes('SYN'), 'aneurysm and observation IDs do not contain the MRN');
}

console.log('--- Matching: two aneurysms in one patient stay apart ---');
{
  const t1 = 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Left ophthalmic ICA aneurysm, 3 mm in maximal diameter.';
  const t2 = 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter. Left ophthalmic ICA aneurysm, 3 mm in maximal diameter.';
  const r = build([['SYN-L2', '2019-03-01', 'CTA', t1], ['SYN-L2', '2020-03-02', 'CTA', t2]]); allOK.push(r);
  const A = r.an('SYN-L2'); const mca = A.find((a) => a.location.artery === 'MCA'), ica = A.find((a) => a.location.artery === 'ICA');
  ok(A.length === 2 && mca && ica, 'two aneurysms: right MCA and left ICA');
  ok(mca.nExams === 2 && ica.nExams === 2, 'each is followed over both exams');
  ok(!mca.possibleSameAs.length && !ica.possibleSameAs.length, 'neither is marked as possibly the other');
  ok(eq(cmpRows(mca), [['max', '2019-03-01', '2020-03-02', true, 1, 25]]), 'MCA: 4 mm to 5 mm, +1 mm, +25%');
  ok(mca.category === 'Quantitative increase', 'MCA category: Quantitative increase (no threshold; not called growth)');
  ok(eq(cmpRows(ica), [['max', '2019-03-01', '2020-03-02', true, 0, 0]]) && ica.category === 'No documented interval change', 'ICA: 3 mm to 3 mm, No documented interval change');
  ok(r.R.summary.patients === 1 && r.R.summary.patientsMultiple === 1 && r.R.summary.aneurysms === 2, 'summary counts the patient once and two aneurysms');
}

console.log('--- Matching: side not stated in the later exam is uncertain, not forced ---');
{
  const r = build([['SYN-L3', '2019-04-01', 'CTA', MCA(4)], ['SYN-L3', '2020-04-02', 'CTA', 'IMPRESSION: MCA bifurcation aneurysm, 4 mm in maximal diameter.']]); allOK.push(r);
  const A = r.an('SYN-L3');
  ok(A.length === 2, 'the two descriptions are kept as two records');
  ok(eq(A[1].possibleSameAs, [A[0].aneurysmId]) && eq(A[0].laterMaybe, [A[1].aneurysmId]), 'they are marked as possibly the same aneurysm');
  ok(A[1].category === 'Indeterminate' && /match uncertain/.test(A[1].categoryReason), 'the later record is Indeterminate because the match is uncertain');
  ok(A[0].category === 'Insufficient longitudinal data', 'the earlier record has one exam: Insufficient longitudinal data, never stable');
  ok(A[0].needsReview.length && A[1].needsReview.length, 'both are on the review list');
  ok(r.R.summary.matchUncertain === 1, 'summary: one uncertain match');
  const L = r.pat('SYN-L3').links.find((l) => l.verdict === 'uncertain'); ok(L && L.rule === 'MT-SIDE-ONE', 'the link record names the rule: side stated in only one exam');

  // a reviewer decision with initials joins them; without initials it is ignored with a reason (D9)
  const oA = A[0].observations[0].obsId, oB = A[1].observations[0].obsId;
  const rv = build([['SYN-L3', '2019-04-01', 'CTA', MCA(4)], ['SYN-L3', '2020-04-02', 'CTA', 'IMPRESSION: MCA bifurcation aneurysm, 4 mm in maximal diameter.']], { reviews: [{ kind: 'link', a: oB, b: oA, decision: 'same', reviewer: 'ST', reason: 'same aneurysm on the images' }] });
  const B = rv.an('SYN-L3');
  ok(B.length === 1 && B[0].nExams === 2 && B[0].observations[1].linkVerdict === 'reviewed', 'with reviewer initials the two records become one aneurysm, marked as reviewed');
  ok(B[0].category === 'No documented interval change', 'after the review the equal sizes give No documented interval change');
  const rn = build([['SYN-L3', '2019-04-01', 'CTA', MCA(4)], ['SYN-L3', '2020-04-02', 'CTA', 'IMPRESSION: MCA bifurcation aneurysm, 4 mm in maximal diameter.']], { reviews: [{ kind: 'link', a: oB, b: oA, decision: 'same', reviewer: '' }] });
  ok(rn.an('SYN-L3').length === 2 && rn.pat('SYN-L3').ignoredReviews.some((x) => x.reason === 'no reviewer initials'), 'without initials the decision is ignored and listed with the reason "no reviewer initials"');
}

console.log('--- Matching: two new descriptions fit one earlier aneurysm ---');
{
  const r = build([['SYN-L6', '2021-04-04', 'CTA', 'IMPRESSION: Left MCA bifurcation aneurysm, 3 mm in maximal diameter.'], ['SYN-L6', '2022-04-10', 'CTA', 'IMPRESSION: Two left MCA aneurysms measuring 3 mm and 4 mm.']]); allOK.push(r);
  const A = r.an('SYN-L6');
  ok(A.length === 3 && A[0].nExams === 1, 'neither of the two later left MCA aneurysms is joined to the earlier one (the order of the lesions does not matter)');
  ok(eq(A[1].possibleSameAs, [A[0].aneurysmId]) && eq(A[2].possibleSameAs, [A[0].aneurysmId]) && A[1].category === 'Indeterminate' && A[2].category === 'Indeterminate', 'both are marked as possibly the earlier one and are Indeterminate');
}

console.log('--- Matching: conflicting sides ---');
{
  const r = build([['SYN-L4', '2019-05-01', 'CTA', MCA(4)], ['SYN-L4', '2020-05-02', 'CTA', 'IMPRESSION: Left MCA bifurcation aneurysm, 4 mm in maximal diameter.']]); allOK.push(r);
  const A = r.an('SYN-L4');
  ok(A.length === 2, 'right then left MCA: never merged');
  ok(eq(A[1].possibleSameAs, [A[0].aneurysmId]) && A[1].category === 'Indeterminate', 'the left one is not called new: possible left/right error, Indeterminate, for review');
  ok(r.pat('SYN-L4').links.some((l) => l.rule === 'MT-SIDE-SWAP'), 'the link record names the possible side swap');
  const t = 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Left MCA bifurcation aneurysm, 3 mm in maximal diameter.';
  const r2 = build([['SYN-L5', '2019-05-01', 'CTA', t], ['SYN-L5', '2020-05-02', 'CTA', t]]); allOK.push(r2);
  const B = r2.an('SYN-L5');
  ok(B.length === 2 && B.every((a) => a.nExams === 2 && !a.possibleSameAs.length), 'right and left MCA aneurysms seen on both exams: two aneurysms, each followed, no uncertain link');
}

console.log('--- New aneurysms ---');
{
  const r = build([['SYN-N1', '2019-06-01', 'CTA', 'IMPRESSION: No intracranial aneurysm.'], ['SYN-N1', '2020-06-02', 'CTA', 'IMPRESSION: New 3 mm left PCOM aneurysm.']]); allOK.push(r);
  const A = r.an('SYN-N1');
  ok(A.length === 1 && A[0].category === 'New aneurysm' && A[0].pretreatment.basis === 'radiologist statement', 'a lesion the report calls new: New aneurysm, from the statement');
  const r2 = build([['SYN-N2', '2019-06-01', 'CTA', MCA(4)], ['SYN-N2', '2020-06-02', 'CTA', MCA(4) + ' Basilar tip aneurysm, 2 mm in maximal diameter.']]); allOK.push(r2);
  const B = r2.an('SYN-N2'); const bas = B.find((a) => a.location.artery === 'Basilar');
  // Phase 3 fixes (ALA3-04, Q1 default): an earlier CTA that is only silent about the basilar tip is missing data, not
  // absence, so the aneurysm is "first described" and sent to review, not called new.
  ok(B.length === 2 && bas && bas.category === 'Insufficient longitudinal data' && bas.flags.includes('first_described_later') && bas.needsReview.some((t) => /first described on 2020-06-02/.test(t)), 'a basilar aneurysm first described on the second exam, earlier CTA silent about it: not called new; first described, sent to review');
  ok(B.find((a) => a.location.artery === 'MCA').category === 'No documented interval change', 'the MCA aneurysm in the same patient keeps its own category');
  const r4 = build([['SYN-N4', '2019-06-01', 'CTA', MCA(4)], ['SYN-N4', '2020-06-02', 'CTA', 'IMPRESSION: New right MCA bifurcation aneurysm, 3 mm in maximal diameter.']]); allOK.push(r4);
  const N4 = r4.an('SYN-N4');
  ok(N4.length === 2 && eq(N4[1].possibleSameAs, [N4[0].aneurysmId]) && N4[1].category === 'Indeterminate', 'called "new" at the site of an aneurysm already described: kept apart, marked possibly the same, Indeterminate');
  ok(r4.pat('SYN-N4').links.some((l) => l.rule === 'MT-NEW-CONFLICT'), 'the link record names the rule: called new at a known site');
  const r3 = build([['SYN-N3', '2019-06-01', 'CTA', MCA(4)]]); allOK.push(r3);
  ok(r3.an('SYN-N3')[0].category === 'Insufficient longitudinal data', 'an aneurysm on the first and only exam is not called new: Insufficient longitudinal data');
}

console.log('--- Comparisons: modality, dimension, unlabelled sizes, ranges ---');
{
  const rows = [['SYN-C1', '2019-07-01', 'CTA', MCA(4)], ['SYN-C1', '2020-07-02', 'MRA', MCA(5)]];
  const r = build(rows); allOK.push(r);
  const A = r.an('SYN-C1')[0]; const c = A.pretreatment.comparisons;
  ok(c.length === 1 && c[0].comparable === false && /different modalities \(CTA and MRA\)/.test(c[0].whyNot) && c[0].deltaMm === null, 'CTA 4 mm then MRA 5 mm: shown, not compared, reason "different modalities"');
  ok(A.observations.every((o) => o.current.length === 1), 'both sizes stay in the timeline');
  ok(A.category === 'Indeterminate', 'two exams whose sizes cannot be compared: Indeterminate');
  const rr = build(rows, { reviews: [{ kind: 'compare', from: A.observations[0].obsId, to: A.observations[1].obsId, key: 'max', reviewer: 'ST' }] });
  const B = rr.an('SYN-C1')[0]; const d = B.pretreatment.comparisons.find((x) => x.comparable);
  ok(d && d.deltaMm === 1 && d.pct === 25 && d.approvedBy === 'ST' && B.category === 'Quantitative increase', 'a reviewer comparison with initials: +1 mm, +25%, Quantitative increase, marked as reviewer-allowed');
  const rx = build(rows, { reviews: [{ kind: 'compare', from: A.observations[0].obsId, to: A.observations[1].obsId, key: 'max' }] });
  ok(rx.an('SYN-C1')[0].category === 'Indeterminate' && rx.R.ignoredReviews.some((x) => x.reason === 'no reviewer initials'), 'the same comparison without initials is ignored');

  const r2 = build([['SYN-C2', '2019-07-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter with a 3 mm neck.'], ['SYN-C2', '2020-07-02', 'CTA', MCA(5)]]); allOK.push(r2);
  const C = r2.an('SYN-C2')[0];
  ok(eq(cmpRows(C), [['max', '2019-07-01', '2020-07-02', true, 0, 0]]), 'maximum 5 then 5 is compared; the 3 mm neck is never compared with a maximum');
  const r3 = build([['SYN-C3', '2019-07-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 7 x 5 mm.'], ['SYN-C3', '2020-07-02', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 8 x 5 mm.']]); allOK.push(r3);
  const D = r3.an('SYN-C3')[0];
  ok(D.pretreatment.comparisons.length === 1 && !D.pretreatment.comparisons[0].comparable && /no dimension names/.test(D.pretreatment.comparisons[0].whyNot), '7 x 5 then 8 x 5 mm with no labels: not compared (which number is the maximum is not known)');
  ok(D.category === 'Indeterminate', 'and the category is Indeterminate, not an increase');
  const r4 = build([['SYN-C4', '2019-07-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 4-5 mm.'], ['SYN-C4', '2020-07-02', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 4-5 mm.']]); allOK.push(r4);
  const E = r4.an('SYN-C4')[0];
  ok(E.pretreatment.comparisons.length === 0 && E.pretreatment.sizesNotUsed.length === 2 && E.category === 'Indeterminate', 'a range (4-5 mm) is never compared; it is listed as not used, and the category is Indeterminate');
  const r5 = build([['SYN-C5', '2019-07-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 4 mm.'], ['SYN-C5', '2020-07-02', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 4.5 mm.']]); allOK.push(r5);
  const F = r5.an('SYN-C5')[0]; const f = F.pretreatment.comparisons[0];
  ok(f && f.key === 'single size (no dimension named)' && f.comparable && f.deltaMm === 0.5 && f.pct === 12.5 && f.flags.includes('no_dimension_named'), 'a single size with no dimension named is compared only with the same kind and flagged: +0.5 mm, +12.5%');
}

console.log('--- Radiologist statements stay apart from computed changes ---');
{
  const r = build([['SYN-S1', '2019-08-01', 'CTA', 'IMPRESSION: Right MCA aneurysm measuring 4 mm.'], ['SYN-S1', '2020-08-02', 'CTA', 'IMPRESSION: The right MCA aneurysm has enlarged, now measuring 5 mm.']]); allOK.push(r);
  const A = r.an('SYN-S1')[0];
  ok(A.pretreatment.explicit.some((s) => s.kind === 'enlarged' && s.date === '2020-08-02') && A.pretreatment.comparisons.some((c) => c.comparable && c.deltaMm === 1), 'the statement "has enlarged" and the computed +1 mm are both kept, each in its own list');
  ok(A.category === 'Possible interval enlargement' && A.pretreatment.basis === 'radiologist statement', 'category: Possible interval enlargement, from the statement');
  const r2 = build([['SYN-S2', '2019-08-01', 'CTA', MCA(4)], ['SYN-S2', '2020-08-02', 'CTA', 'IMPRESSION: Stable right MCA bifurcation aneurysm, 5 mm in maximal diameter.']]); allOK.push(r2);
  const B = r2.an('SYN-S2')[0];
  ok(B.pretreatment.conflicts.length === 1 && /says unchanged, the sizes show larger/.test(B.pretreatment.conflicts[0].why) && B.category === 'Indeterminate', '"stable" with 4 then 5 mm: the conflict is shown and the category is Indeterminate');
  ok(B.needsReview.includes('statements and sizes disagree'), 'and it is on the review list');
  const r3 = build([['SYN-S3', '2019-08-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm.'], ['SYN-S3', '2020-08-02', 'CTA', 'IMPRESSION: Stable right MCA bifurcation aneurysm.']]); allOK.push(r3);
  const C = r3.an('SYN-S3')[0];
  ok(C.category === 'No documented interval change' && C.pretreatment.basis === 'radiologist statement', '"stable" over two exams with no sizes: No documented interval change, from the statement');
  const r4 = build([['SYN-S4', '2019-08-01', 'CTA', 'IMPRESSION: Stable right MCA bifurcation aneurysm, 4 mm in maximal diameter.']]); allOK.push(r4);
  ok(r4.an('SYN-S4')[0].category === 'Insufficient longitudinal data', '"stable" on the only exam: Insufficient longitudinal data, never stable');
  const r5 = build([['SYN-S5', '2019-08-01', 'CTA', MCA(6)], ['SYN-S5', '2020-08-02', 'CTA', MCA(5)]]); allOK.push(r5);
  const E = r5.an('SYN-S5')[0];
  ok(eq(cmpRows(E), [['max', '2019-08-01', '2020-08-02', true, -1, -16.7]]) && E.category === 'Possible decrease', '6 mm then 5 mm: -1 mm, -16.7%, Possible decrease');
  const t1 = 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Left MCA bifurcation aneurysm, 3 mm in maximal diameter.';
  const t2 = 'IMPRESSION: Right MCA bifurcation aneurysm and left MCA bifurcation aneurysm. Both aneurysms have enlarged.';
  const r7 = build([['SYN-S7', '2019-08-01', 'CTA', MCA(4)], ['SYN-S7', '2020-08-02', 'CTA', MCA(4) + ' Comparison is limited by motion.']]); allOK.push(r7);
  const H = r7.an('SYN-S7')[0];
  ok(H.pretreatment.explicit.some((s) => s.kind === 'hard to compare') && H.category === 'Indeterminate', '"comparison is limited" with equal sizes: the sizes are not taken as stable; Indeterminate');
  const r6 = build([['SYN-S6', '2019-08-01', 'CTA', t1], ['SYN-S6', '2020-08-02', 'CTA', t2]]); allOK.push(r6);
  const F = r6.an('SYN-S6');
  ok(F.length === 2 && F.every((a) => a.category !== 'Possible interval enlargement'), '"both aneurysms have enlarged" is not applied to either aneurysm by itself');
  ok(F.every((a) => a.pretreatment.unappliedStatements.length >= 1 && a.needsReview.includes('a statement about change could not be tied to one aneurysm')), 'it is listed on each aneurysm for review');
}

console.log('--- Treatment boundary ---');
{
  const rows = [['SYN-T1', '2019-09-01', 'CTA', MCA(4)], ['SYN-T1', '2020-01-02', 'CTA', MCA(5)], ['SYN-T1', '2021-09-03', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm status post coiling, 6 mm in maximal diameter.']];
  const first = build(rows); const o1 = first.obsOn('SYN-T1', '2019-09-01');
  const r = build(rows, { events: [{ eventId: 'E1', mrn: 'SYN-T1', date: '2020-06-01', obs: o1.obsId, source: 'procedures table' }] }); allOK.push(r);
  const A = r.an('SYN-T1'); const a = A[0];
  ok(A.length === 1 && a.boundary.kind === 'known' && a.boundary.date === '2020-06-01', 'a dated procedure sets the boundary at 2020-06-01');
  ok(eq(a.observations.map((o) => o.phase), ['pre', 'pre', 'post']), 'exams before it are pre-treatment, the exam after it is post-treatment');
  ok(eq(cmpRows(a), [['max', '2019-09-01', '2020-01-02', true, 1, 25]]), 'only the two pre-treatment sizes are compared (+1 mm, +25%); the 6 mm post-treatment size is not used');
  ok(a.category === 'Treated' && a.pretreatment.category === 'Quantitative increase', 'category Treated, with the pretreatment result Quantitative increase shown beside it');

  const rs = build([['SYN-T2', '2019-09-01', 'CTA', MCA(4)], ['SYN-T2', '2020-06-01', 'DSA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.']]);
  const s1 = rs.obsOn('SYN-T2', '2019-09-01');
  const r2 = build([['SYN-T2', '2019-09-01', 'CTA', MCA(4)], ['SYN-T2', '2020-06-01', 'DSA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.']], { events: [{ eventId: 'E2', mrn: 'SYN-T2', date: '2020-06-01', obs: s1.obsId }] }); allOK.push(r2);
  const b = r2.an('SYN-T2')[0];
  ok(eq(b.observations.map((o) => o.phase), ['pre', 'uncertain']) && /same day/.test(b.observations[1].phaseWhy), 'an exam on the treatment day is "not known", not assigned to either side');

  const r3 = build([['SYN-T3', '2020-01-10', 'CTA', MCA(4)], ['SYN-T3', '2021-01-12', 'CTA', MCA(5)], ['SYN-T3', '2022-06-01', 'DSA', 'IMPRESSION: Interval coiling of the right MCA aneurysm.'], ['SYN-T3', '2023-01-01', 'CTA', 'IMPRESSION: Coiled right MCA aneurysm, 3 mm residual neck.']]); allOK.push(r3);
  const c = r3.an('SYN-T3')[0];
  ok(c.boundary.kind === 'unknown' && c.treatment === 'treated (date not known)', 'treatment shown only by report words: date not known');
  ok(eq(c.observations.map((o) => o.phase), ['uncertain', 'uncertain', 'post', 'post']), 'exams before the first treated report are "not known" (treatment could be between them); the treated reports are post');
  ok(c.pretreatment.comparisons.length === 0 && c.pretreatment.category === 'Insufficient longitudinal data', 'no pre-treatment exam is certain, so no comparison is made');
  ok(c.provisional && c.provisional.category === 'Quantitative increase' && /For review only/.test(c.provisional.note), 'a provisional result (if those exams were pre-treatment) is shown separately, for review only');
  ok(c.needsReview.includes('treatment date not known'), 'the unknown date is on the review list');

  const t1 = 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Left MCA bifurcation aneurysm, 3 mm in maximal diameter.';
  const r4 = build([['SYN-T4', '2019-10-01', 'CTA', t1], ['SYN-T4', '2020-10-01', 'CTA', 'IMPRESSION: Coil artifact limits evaluation of the circle of Willis.'], ['SYN-T4', '2021-10-01', 'CTA', t1]]); allOK.push(r4);
  const D = r4.an('SYN-T4');
  ok(D.length === 2 && D.every((a) => eq(a.observations.map((o) => o.phase), ['pre', 'uncertain'])), 'coil words tied to no aneurysm: later exams of both aneurysms become "not known"');
  ok(D.every((a) => a.pretreatment.comparisons.length === 0), 'so no size after the coil words enters a comparison');

  const r5 = build([['SYN-T5', '2019-11-01', 'CTA', MCA(5)], ['SYN-T5', '2020-11-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter. Coiling is planned.']]); allOK.push(r5);
  const E = r5.an('SYN-T5')[0];
  ok(E.boundary.kind === 'none' && E.category === 'No documented interval change', 'planned coiling is not treatment: no boundary');
  ok(r5.pat('SYN-T5').treatmentNotes.some((n) => n.kind === 'planned'), 'the plan is kept as a note');

  const fr = build([['SYN-T6', '2019-12-01', 'CTA', MCA(4)], ['SYN-T6', '2020-12-01', 'CTA', MCA(5)]]); const f1 = fr.obsOn('SYN-T6', '2019-12-01');
  const r6 = build([['SYN-T6', '2019-12-01', 'CTA', MCA(4)], ['SYN-T6', '2020-12-01', 'CTA', MCA(5)]], { events: [{ eventId: 'E6', mrn: 'SYN-T6', date: '', obs: f1.obsId }] }); allOK.push(r6);
  const F = r6.an('SYN-T6')[0];
  ok(F.boundary.kind === 'unknown' && F.observations.every((o) => o.phase === 'uncertain') && F.pretreatment.comparisons.length === 0, 'a procedure with no date: every exam is "not known" and nothing is compared');

  const r7 = build([['SYN-T7', '2019-12-01', 'CTA', MCA(4)], ['SYN-T7', '2020-12-01', 'CTA', 'IMPRESSION: Coiled right MCA bifurcation aneurysm, 6 mm in maximal diameter.']]); allOK.push(r7);
  const G = r7.an('SYN-T7')[0];
  ok(G.observations[1].phase === 'post' && G.pretreatment.comparisons.length === 0, 'a coiled aneurysm\'s 6 mm size is post-treatment and never compared with the earlier 4 mm');

  // a phase decision with initials moves an exam; it is recorded beside the machine phase
  const o3 = r3.obsOn('SYN-T3', '2021-01-12'), o0 = r3.obsOn('SYN-T3', '2020-01-10');
  const r8 = build([['SYN-T3', '2020-01-10', 'CTA', MCA(4)], ['SYN-T3', '2021-01-12', 'CTA', MCA(5)], ['SYN-T3', '2022-06-01', 'DSA', 'IMPRESSION: Interval coiling of the right MCA aneurysm.'], ['SYN-T3', '2023-01-01', 'CTA', 'IMPRESSION: Coiled right MCA aneurysm, 3 mm residual neck.']], { reviews: [{ kind: 'phase', obs: o0.obsId, phase: 'pre', reviewer: 'ST' }, { kind: 'phase', obs: o3.obsId, phase: 'pre', reviewer: 'ST' }] });
  const H = r8.an('SYN-T3')[0];
  ok(eq(H.observations.map((o) => o.phase), ['pre', 'pre', 'post', 'post']) && H.observations[0].phaseMachine === 'uncertain' && H.observations[0].phaseReviewer === 'ST', 'reviewed phases (initials ST) are used; the machine phase is kept beside them');
  ok(H.pretreatment.category === 'Quantitative increase', 'with both exams reviewed as pre-treatment, the pretreatment result is Quantitative increase');
}

console.log('--- Safety invariants over every case above ---');
{
  let usedNonPre = 0, nPatients = 0, mrnsOnce = true, textOK = true, mergedSides = 0;
  for (const r of allOK) {
    const mrns = r.R.patients.map((p) => p.mrn); if (new Set(mrns).size !== mrns.length) mrnsOnce = false; nPatients += mrns.length;
    for (const p of r.R.patients) for (const a of p.aneurysms) {
      const phase = new Map(a.observations.map((o) => [o.obsId, o.phase]));
      for (const c of a.pretreatment.comparisons) if (phase.get(c.fromObs) !== 'pre' || phase.get(c.toObs) !== 'pre') usedNonPre++;
      const sides = new Set(a.observations.map((o) => o.location && o.location.side).filter((s) => s === 'R' || s === 'L')); if (sides.size > 1) mergedSides++;
      for (const s of a.pretreatment.explicit) { const rep = r.cohort.byId.get(s.reportId); if (!rep || !rep.text.includes(s.raw)) textOK = false; }
    }
  }
  ok(usedNonPre === 0, 'no comparison uses a post-treatment or "not known" exam');
  ok(mrnsOnce, `each patient is counted once (${nPatients} patients in ${allOK.length} cases)`);
  ok(mergedSides === 0, 'no aneurysm joins a right-sided and a left-sided description');
  ok(textOK, 'every radiologist statement used links back to its report and its exact words');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
