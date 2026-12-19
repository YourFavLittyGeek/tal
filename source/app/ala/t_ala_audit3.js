// ALA Phase 3 audit cases (69 from the independent audit) plus regression cases for the 9 audit fixes (ALA3-01 to 09).
// Made-up data only (SYN numbers, invented text). Expectations were written by hand from spec sections 4 to 5.1, 7 and 12,
// decisions D3 and D4, and the answers used for the audit's two questions (Q1, Q2 defaults), before running.
// One audit expectation was corrected: S8 (see the note there). Run from source/app: node ala/t_ala_audit3.js
const path = require('path'), crypto = require('crypto');
const APP = process.env.ALA_APP || path.join(__dirname, '..'); process.chdir(APP);
require(path.join(APP, 'core.js'));
const ING = require(path.join(APP, 'ala/ingest.js')), COH = require(path.join(APP, 'ala/cohort.js')), X = require(path.join(APP, 'ala/extract.js')), PT = require(path.join(APP, 'ala/pretreat.js'));
let pass = 0, fail = 0; const fails = [];
const ok = (id, c, m, dump) => { if (c) pass++; else { fail++; fails.push(id); } console.log(`${c ? 'OK  ' : 'FAIL'} ${id} ${m}`); if (!c && dump) console.log('     got: ' + dump()); };
const HDR = ['MRN', 'Exam Date', 'Modality', 'Report'];
function run(rows, opts) {
  const aoa = [HDR].concat(rows); const book = { order: ['S'], sheets: { S: { rows: aoa, offset: 0 } } };
  const srcs = ING.sourcesFromBook(book, { name: 'SYN-audit3.xlsx', size: 1, sha256: crypto.createHash('sha256').update(JSON.stringify(aoa)).digest('hex') });
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = true; }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 17) });
  const R = PT.run(COH.build(res.reports), X.cohort(res.reports), opts || {});
  R._reports = res.reports;
  return R;
}
const A = (R, m) => (R.patients.find((p) => p.mrn === m) || { aneurysms: [] }).aneurysms;
const loc = (a) => `${a.location.side || '?'} ${a.location.artery || '?'}${a.location.segment ? ' ' + a.location.segment : ''}`;
const show = (as) => JSON.stringify(as.map((a) => ({ id: a.aneurysmId, loc: loc(a), n: a.nExams, cat: a.category, why: (a.categoryReason || '').slice(0, 90), same: a.possibleSameAs, ph: a.observations.map((o) => o.date + ':' + o.phase), cmp: a.pretreatment.comparisons.map((c) => [c.key, c.fromDate, c.toDate, c.comparable, c.deltaMm, c.pct]) })));
const comparable = (a) => a.pretreatment.comparisons.filter((c) => c.comparable);
// Side is coded 'R' / 'L' by the Phase 2 reader; event locations use the same location object.
const RMCA = { side: 'R', artery: 'MCA', segment: 'bifurcation', branch: '', specificity: 'segment' };
const byArt = (as, art, side) => as.filter((a) => a.location.artery === art && (!side || a.location.side === side));

// ---------------- Matching ----------------
{ const R = run([['SYN-A1', '2019-01-10', 'CTA', 'IMPRESSION: Anterior communicating artery aneurysm, 3 mm in maximal diameter.'], ['SYN-A1', '2020-01-12', 'CTA', 'IMPRESSION: Anterior communicating artery aneurysm, 3 mm in maximal diameter.']]);
  const as = A(R, 'SYN-A1'); ok('M1', as.length === 1 && as[0].nExams === 2 && !as[0].possibleSameAs.length && as[0].category === 'No documented interval change', 'midline AComm aneurysm (no side exists) is followed confidently over 2 exams; 3 to 3 mm, No documented interval change', () => show(as)); }
{ const R = run([['SYN-A2', '2019-01-10', 'MRA', 'IMPRESSION: Basilar tip aneurysm measuring 5 mm.'], ['SYN-A2', '2021-01-12', 'MRA', 'IMPRESSION: Basilar tip aneurysm measuring 6 mm.']]);
  const as = A(R, 'SYN-A2'); ok('M2', as.length === 1 && as[0].nExams === 2 && comparable(as[0]).length === 1 && comparable(as[0])[0].deltaMm === 1 && comparable(as[0])[0].pct === 20 && as[0].category === 'Quantitative increase', 'basilar tip 5 to 6 mm on MRA: one aneurysm, +1 mm, +20%, Quantitative increase', () => show(as)); }
{ const R = run([['SYN-A3', '2021-05-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.'], ['SYN-A3', '2019-05-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.']]);
  const as = A(R, 'SYN-A3'); const c = as[0] && comparable(as[0])[0]; ok('M3', as.length === 1 && c && c.fromDate === '2019-05-01' && c.toDate === '2021-05-01' && c.deltaMm === 1 && c.pct === 25, 'rows out of date order: change is later minus earlier (4 to 5 mm, +1 mm, +25%)', () => show(as)); }
{ const R = run([['SYN-A4', '2019-02-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-A4', '2020-02-01', 'CTA', 'IMPRESSION: Left MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-A4', '2021-02-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.']]);
  const as = A(R, 'SYN-A4'); const right = byArt(as, 'MCA', 'R'), left = byArt(as, 'MCA', 'L');
  ok('M4a', left.length === 1 && left[0].possibleSameAs.length > 0, 'right, then left, then right again: the left description is kept apart and marked possibly the same (side error), not merged', () => show(as));
  ok('M4b', right.length === 1 && right[0].nExams === 2 && comparable(right[0]).length === 1 && comparable(right[0])[0].fromDate === '2019-02-01' && comparable(right[0])[0].toDate === '2021-02-01', 'the two right descriptions stay one aneurysm, compared 2019 with 2021', () => show(as)); }
{ const t = 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Right M1 segment aneurysm, 2 mm in maximal diameter.';
  const t2 = 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Right M1 segment aneurysm, 3 mm in maximal diameter.';
  const R = run([['SYN-A5', '2019-03-01', 'CTA', t], ['SYN-A5', '2020-03-01', 'CTA', t2]]); const as = A(R, 'SYN-A5');
  const bif = as.find((a) => /bif/i.test(a.location.segment || '')), m1 = as.find((a) => /M1/i.test(a.location.segment || ''));
  ok('M5', as.length === 2 && bif && m1 && bif.category === 'No documented interval change' && m1.category === 'Quantitative increase' && comparable(m1)[0] && comparable(m1)[0].deltaMm === 1, 'two right MCA aneurysms (bifurcation and M1) stay apart; sizes are not crossed (bifurcation 4 to 4, M1 2 to 3)', () => show(as)); }
{ const R = run([['SYN-A6', '2019-04-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-A6', '2020-04-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. New left posterior communicating artery aneurysm, 2 mm.']]);
  const as = A(R, 'SYN-A6'); const pc = as.find((a) => a.location.side === 'L'); const mca = byArt(as, 'MCA', 'R')[0];
  ok('M6', as.length === 2 && pc && pc.category === 'New aneurysm' && mca && mca.nExams === 2, 'a new left PComm aneurysm at a new site is New aneurysm; the right MCA keeps both exams', () => show(as)); }
{ const R = run([['SYN-A7', '2019-04-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-A7', '2020-04-01', 'CTA', 'IMPRESSION: New right MCA bifurcation aneurysm, 4 mm in maximal diameter.']]);
  const as = A(R, 'SYN-A7'); ok('M7', as.length === 2 && as.some((a) => a.possibleSameAs.length) && !as.some((a) => a.category === 'No documented interval change' || a.category === 'New aneurysm' && !a.possibleSameAs.length), '"new" at the known right MCA bifurcation site goes to review: kept apart, possibly the same, and not stable or confidently new', () => show(as)); }
{ const R = run([['SYN-A8', '2019-04-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-A8', '2020-04-01', 'CTA', 'IMPRESSION: No acute intracranial abnormality.']]);
  const as = A(R, 'SYN-A8'); ok('M8', as.length === 1 && as[0].category === 'Insufficient longitudinal data' && as[0].category !== 'Possible decrease', 'aneurysm not mentioned in the next report: missing is not negative; one exam, Insufficient longitudinal data', () => show(as)); }
{ const R = run([['SYN-A9', '2019-04-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-B9', '2020-04-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.']]);
  ok('M9', A(R, 'SYN-A9').length === 1 && A(R, 'SYN-B9').length === 1 && A(R, 'SYN-A9')[0].category === 'Insufficient longitudinal data' && A(R, 'SYN-B9')[0].category === 'Insufficient longitudinal data', 'same text in two different patients is never joined; each has one exam', () => show(A(R, 'SYN-A9').concat(A(R, 'SYN-B9')))); }
{ const R = run([['SYN-A10', '2019-04-01', 'CTA', 'IMPRESSION: R MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-A10', '2020-04-01', 'CTA', 'IMPRESSION: Aneurysm at the bifurcation of the right middle cerebral artery, 4 mm in maximal diameter.']]);
  const as = A(R, 'SYN-A10'); ok('M10', as.length === 1 && as[0].nExams === 2 && !as[0].possibleSameAs.length, '"R MCA bifurcation" and "bifurcation of the right middle cerebral artery" are one aneurysm', () => show(as)); }
{ const R = run([['SYN-A11', '2019-04-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Left MCA bifurcation aneurysm, 3 mm in maximal diameter.'], ['SYN-A11', '2020-04-01', 'CTA', 'IMPRESSION: Bilateral MCA bifurcation aneurysms, unchanged.']]);
  const as = A(R, 'SYN-A11'); ok('M11', as.length >= 2 && !as.some((a) => a.category === 'No documented interval change' && a.pretreatment.basis !== 'computed sizes' && !a.needsReview.length), '"bilateral ... unchanged" about two aneurysms is not silently applied as stable to each without review', () => show(as)); }

// ---------------- Comparisons (D4, spec 4.1 to 4.4) ----------------
{ const R = run([['SYN-C1', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 0.4 cm in maximal diameter.'], ['SYN-C1', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.']]);
  const as = A(R, 'SYN-C1'); const c = as[0] && comparable(as[0])[0]; ok('C1', c && c.deltaMm === 1 && c.pct === 25, '0.4 cm then 5 mm: converted to mm, +1 mm, +25%', () => show(as)); }
{ const R = run([['SYN-C2', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 4 x 3 mm.'], ['SYN-C2', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 5 x 3 mm.']]);
  const as = A(R, 'SYN-C2'); ok('C2', as[0] && comparable(as[0]).length === 0 && as[0].category !== 'Quantitative increase', '4 x 3 then 5 x 3 mm with no dimension names: the first number is not assumed to be the maximum; not compared', () => show(as)); }
{ const R = run([['SYN-C3', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 4 mm in height and 3 mm in width.'], ['SYN-C3', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm measuring 5 mm in height and 3 mm in width.']]);
  const as = A(R, 'SYN-C3'); const cs = as[0] ? comparable(as[0]) : []; const h = cs.find((c) => c.key === 'height'), w = cs.find((c) => c.key === 'width');
  ok('C3', h && w && h.deltaMm === 1 && w.deltaMm === 0 && as[0].category === 'Quantitative increase', 'height 4 to 5 and width 3 to 3: each dimension compared with itself; Quantitative increase', () => show(as)); }
{ const R = run([['SYN-C4', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-C4', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.'], ['SYN-C4', '2021-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.']]);
  const as = A(R, 'SYN-C4'); ok('C4', as[0] && comparable(as[0]).length === 2 && !['Quantitative increase', 'Possible decrease', 'No documented interval change'].includes(as[0].category), '4, 5, 4 mm: up then down is not a single direction (not increase, decrease or no change)', () => show(as)); }
{ const R = run([['SYN-C5', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-C5', '2020-01-01', 'MRA', 'IMPRESSION: Right MCA bifurcation aneurysm, 6 mm in maximal diameter.'], ['SYN-C5', '2021-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.']]);
  const as = A(R, 'SYN-C5'); const cs = as[0] ? comparable(as[0]) : []; const nc = as[0] ? as[0].pretreatment.comparisons.filter((c) => !c.comparable) : [];
  ok('C5a', cs.length === 1 && cs[0].fromDate === '2019-01-01' && cs[0].toDate === '2021-01-01' && cs[0].deltaMm === 0, 'CTA, MRA, CTA: the two CTAs are compared (0 mm); the MRA is not used in a number', () => show(as));
  ok('C5b', nc.some((c) => c.toDate === '2020-01-01' || c.fromDate === '2020-01-01'), 'the MRA size is still shown, marked not comparable', () => show(as));
  ok('C5c', as[0] && as[0].category === 'No documented interval change' && as[0].nExams === 3, 'category from the CTAs only: No documented interval change; the MRA exam stays in the timeline', () => show(as)); }
{ const R = run([['SYN-C6', '2019-01-01', '', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-C6', '2020-01-01', '', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.']]);
  const as = A(R, 'SYN-C6'); ok('C6', as[0] && comparable(as[0]).length === 0 && as[0].category !== 'Quantitative increase', 'modality not recorded on either exam: not compared (same modality cannot be shown)', () => show(as)); }
{ const R = run([['SYN-C7', '2019-01-01', 'DSA', 'IMPRESSION: Right ICA ophthalmic segment aneurysm, 3 mm in maximal diameter.'], ['SYN-C7', '2020-01-01', 'DSA', 'IMPRESSION: Right ICA ophthalmic segment aneurysm, 3.5 mm in maximal diameter.']]);
  const as = A(R, 'SYN-C7'); const c = as[0] && comparable(as[0])[0]; ok('C7', c && c.deltaMm === 0.5 && c.pct === 16.7, 'DSA 3 to 3.5 mm: +0.5 mm, +16.7%', () => show(as)); }
{ const R = run([['SYN-C8', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, less than 3 mm.'], ['SYN-C8', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 3 mm in maximal diameter.']]);
  const as = A(R, 'SYN-C8'); const cs = as[0] ? comparable(as[0]) : []; ok('C8', !cs.some((c) => c.deltaMm === 0) && as[0] && as[0].category !== 'No documented interval change', '"less than 3 mm" is not an exact 3 mm: not reported as 0 mm change or No documented interval change', () => show(as)); }
{ const R = run([['SYN-C9', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-C9', '2019-01-01', 'DSA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.']]);
  const as = A(R, 'SYN-C9'); ok('C9', as[0] && comparable(as[0]).length === 0 && as[0].category !== 'Quantitative increase', 'CTA and DSA on the same day: no change computed', () => show(as)); }
{ const R = run([['SYN-C10', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter, neck 2 mm.'], ['SYN-C10', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter, neck 3 mm.']]);
  const as = A(R, 'SYN-C10'); const cs = as[0] ? comparable(as[0]) : []; ok('C10', cs.some((c) => c.key === 'neck' && c.deltaMm === 1) && cs.some((c) => c.key === 'max' && c.deltaMm === 0) && !cs.some((c) => c.key === 'neck' && c.fromValue === 4), 'neck compared with neck (+1 mm) and max with max (0 mm); never neck with max', () => show(as)); }
{ const R = run([['SYN-C11', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.'], ['SYN-C11', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4.5 mm in maximal diameter.']]);
  const as = A(R, 'SYN-C11'); const c = as[0] && comparable(as[0])[0]; ok('C11', c && c.deltaMm === -0.5 && c.pct === -10 && as[0].category === 'Possible decrease', '5 to 4.5 mm: -0.5 mm, -10%, Possible decrease (no threshold either way)', () => show(as)); }
{ const R = run([['SYN-C12', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-C12', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4.1 mm in maximal diameter.']]);
  const as = A(R, 'SYN-C12'); ok('C12', as[0] && as[0].category === 'Quantitative increase' && !/growth|enlargement/i.test(as[0].category), '4 to 4.1 mm: Quantitative increase, never called growth or enlargement (D3: no threshold)', () => show(as)); }

// ---------------- Statements (spec 4.3) ----------------
{ const R = run([['SYN-S1', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-S1', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter, slightly larger than on the prior study.']]);
  const as = A(R, 'SYN-S1'); ok('S1', as[0] && as[0].category === 'Indeterminate', '"slightly larger" with 4 then 4 mm: statement and numbers disagree, Indeterminate', () => show(as)); }
{ const R = run([['SYN-S2', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-S2', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter. No significant interval change.']]);
  const as = A(R, 'SYN-S2'); ok('S2', as[0] && as[0].category === 'Indeterminate', '"No significant interval change" with 4 then 5 mm: disagreement, Indeterminate', () => show(as)); }
{ const R = run([['SYN-S3', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-S3', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Slight enlargement cannot be excluded.']]);
  const as = A(R, 'SYN-S3'); ok('S3', as[0] && as[0].category !== 'Possible interval enlargement' && as[0].category !== 'No documented interval change', '"slight enlargement cannot be excluded": hedged, not called enlargement and not called no change', () => show(as)); }
{ const R = run([['SYN-S4', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-S4', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter, without evidence of enlargement.']]);
  const as = A(R, 'SYN-S4'); ok('S4', as[0] && as[0].category === 'No documented interval change', '"without evidence of enlargement" is a no-change statement, not an enlargement', () => show(as)); }
{ const R = run([['SYN-S5', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm. Left ICA ophthalmic segment aneurysm, 3 mm.'], ['SYN-S5', '2020-01-01', 'CTA', 'IMPRESSION: The right MCA bifurcation aneurysm has enlarged, now 5 mm. The left ICA ophthalmic segment aneurysm is unchanged at 3 mm.']]);
  const as = A(R, 'SYN-S5'); const mca = byArt(as, 'MCA')[0], ica = byArt(as, 'ICA')[0];
  ok('S5', mca && ica && mca.category === 'Possible interval enlargement' && ica.category === 'No documented interval change', 'statements go to the aneurysm they name: MCA enlarged, ICA unchanged', () => show(as)); }
{ const R = run([['SYN-S6', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-S6', '2020-01-01', 'CTA', 'INDICATION: Follow-up of enlarging aneurysm. IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.']]);
  const as = A(R, 'SYN-S6'); ok('S6', as[0] && as[0].category !== 'Possible interval enlargement', '"enlarging aneurysm" in the indication is the referrer\'s question, not the radiologist\'s finding', () => show(as)); }
{ const R = run([['SYN-S7', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.'], ['SYN-S7', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm has decreased in size, now 4 mm.']]);
  const as = A(R, 'SYN-S7'); ok('S7', as[0] && as[0].category === 'Possible decrease', 'decrease stated and 5 to 4 mm: Possible decrease', () => show(as)); }
{ const R = run([['SYN-S8', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-S8', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, previously 4 mm, now measures 5 mm.']]);
  // Corrected expectation: the audit asked for a computed +1 mm, but exam 1 gives a maximum and exam 2 a size with no
  // dimension named. Different dimensions are never compared (D4, spec 4.2), so the computed row is shown as not
  // comparable with its reason, and the report's own pair (4 to 5 mm) gives category 1 (Q2 default).
  const as = A(R, 'SYN-S8'); const P = as[0] && as[0].pretreatment; ok('S8', as[0] && as[0].category === 'Possible interval enlargement' && P.reportedPairs.some((x) => x.deltaMm === 1) && P.comparisons.some((c) => !c.comparable && /different dimensions/.test(c.whyNot)), '"previously 4 mm, now 5 mm": category 1 from the reported pair (+1 mm); the max vs no-dimension row is shown as not comparable', () => show(as)); }
{ const R = run([['SYN-S9', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-S9', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Not definitely enlarged.']]);
  const as = A(R, 'SYN-S9'); ok('S9', as[0] && as[0].category !== 'Possible interval enlargement', '"not definitely enlarged" is not an enlargement statement', () => show(as)); }

// ---------------- Treatment boundary (spec 5, 5.1) ----------------
{ const R = run([['SYN-T1', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-T1', '2020-01-01', 'CTA', 'IMPRESSION: Status post coiling of the right MCA bifurcation aneurysm. Residual neck 2 mm.'], ['SYN-T1', '2021-01-01', 'CTA', 'IMPRESSION: Status post coiling of the right MCA bifurcation aneurysm. Residual neck 3 mm.']]);
  const as = A(R, 'SYN-T1'); const mca = byArt(as, 'MCA');
  ok('T1a', mca.length >= 1 && mca.some((a) => a.category === 'Treated'), 'coiled aneurysm: Treated', () => show(as));
  ok('T1b', !as.some((a) => comparable(a).some((c) => c.fromDate >= '2020-01-01' || c.toDate >= '2020-01-01')), 'post-treatment sizes (residual neck 2 then 3 mm) are never compared', () => show(as)); }
{ const R = run([['SYN-T2', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm. Left ICA ophthalmic segment aneurysm, 3 mm.'], ['SYN-T2', '2020-01-01', 'CTA', 'IMPRESSION: Status post clipping of the right MCA bifurcation aneurysm. Left ICA ophthalmic segment aneurysm, 4 mm.']]);
  const as = A(R, 'SYN-T2'); const ica = byArt(as, 'ICA')[0], mca = byArt(as, 'MCA')[0];
  ok('T2a', mca && mca.category === 'Treated', 'the clipped right MCA aneurysm is Treated', () => show(as));
  ok('T2b', ica && ica.category === 'Quantitative increase' && comparable(ica).some((c) => c.deltaMm === 1), 'treatment is aneurysm-specific: the untreated left ICA is still compared, 3 to 4 mm, Quantitative increase', () => show(as)); }
{ const R = run([['SYN-T3', '2019-01-01', 'CTA', 'IMPRESSION: Left ICA ophthalmic segment aneurysm, 6 mm.'], ['SYN-T3', '2020-01-01', 'CTA', 'IMPRESSION: Status post pipeline embolization device placement for the left ICA ophthalmic segment aneurysm. Aneurysm measures 5 mm.']]);
  const as = A(R, 'SYN-T3'); ok('T3', as.length && as.every((a) => a.category === 'Treated' || !comparable(a).length) && !as.some((a) => a.category === 'Possible decrease'), 'flow diverter (pipeline): the later 5 mm is after treatment, so no decrease is computed from it', () => show(as)); }
{ const R = run([['SYN-T4', '2019-01-01', 'CTA', 'IMPRESSION: Left ICA ophthalmic segment aneurysm, 6 mm.'], ['SYN-T4', '2020-01-01', 'CTA', 'IMPRESSION: Interval stent-assisted coiling of the left ICA ophthalmic segment aneurysm. Aneurysm sac measures 5 mm.']]);
  const as = A(R, 'SYN-T4'); ok('T4', as.length && !as.some((a) => a.category === 'Possible decrease') && as.some((a) => a.category === 'Treated'), 'stent-assisted coiling: Treated, no decrease computed across the treatment', () => show(as)); }
{ const R = run([['SYN-T5', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-T5', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter. No evidence of prior coiling or clipping.']]);
  const as = A(R, 'SYN-T5'); ok('T5', as[0] && as[0].category === 'Quantitative increase', '"no evidence of prior coiling or clipping" is not treatment; 4 to 5 mm is compared', () => show(as)); }
{ const R = run([['SYN-T6', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-T6', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.']], { events: [{ eventId: 'E1', mrn: 'SYN-T6', date: '2019-06-01', location: RMCA }] });
  const as = A(R, 'SYN-T6'); ok('T6', as[0] && as[0].category === 'Treated' && comparable(as[0]).length === 0, 'treatment dated between the exams (procedures table): Treated, and 4 vs 5 mm is not compared (second exam is after)', () => show(as)); }
{ const R = run([['SYN-T7', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-T7', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.']], { events: [{ eventId: 'E2', mrn: 'SYN-T7', date: '2021-06-01', location: RMCA }] });
  const as = A(R, 'SYN-T7'); ok('T7', as[0] && as[0].category === 'Treated' && comparable(as[0]).some((c) => c.deltaMm === 1) && /Quantitative increase/.test(JSON.stringify(as[0].pretreatment)), 'treatment dated after both exams: both are pre-treatment; +1 mm compared; pretreatment result Quantitative increase shown beside Treated', () => show(as)); }
{ const R = run([['SYN-T8', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-T8', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.']], { events: [{ eventId: 'E3', mrn: 'SYN-T8', date: '', location: RMCA }] });
  const as = A(R, 'SYN-T8'); ok('T8', as[0] && as[0].category === 'Treated' && comparable(as[0]).length === 0 && as[0].needsReview.length > 0, 'treatment with no date: not inferred; no comparison counted; review needed', () => show(as)); }
{ const R = run([['SYN-T9', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-T9', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter. Endovascular coiling is recommended.']]);
  const as = A(R, 'SYN-T9'); ok('T9', as[0] && as[0].category === 'Quantitative increase', 'coiling recommended (not done): not a treatment boundary; 4 to 5 mm compared', () => show(as)); }
{ const R = run([['SYN-T10', '2019-01-01', 'CTA', 'IMPRESSION: Previously coiled right MCA bifurcation aneurysm. Residual neck 2 mm.'], ['SYN-T10', '2020-01-01', 'CTA', 'IMPRESSION: Previously coiled right MCA bifurcation aneurysm. Residual neck 2 mm.']]);
  const as = A(R, 'SYN-T10'); ok('T10', as.length && as.every((a) => comparable(a).length === 0) && as.some((a) => a.category === 'Treated') && !as.some((a) => a.category === 'No documented interval change'), 'already coiled on the first exam: Treated, no pretreatment comparison, never "no change"', () => show(as)); }
{ const R = run([['SYN-T11', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-T11', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Surgical clip noted along the left MCA.'], ['SYN-T11', '2021-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm in maximal diameter.']]);
  const as = A(R, 'SYN-T11'); const r = byArt(as, 'MCA', 'R')[0];
  ok('T11', r && r.category !== 'Treated', 'a clip on the left MCA is not treatment of the right MCA aneurysm (aneurysm-specific)', () => show(as)); }

// ---------------- Categories ----------------
{ const R = run([['SYN-K1', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter, unchanged from outside study.']]);
  const as = A(R, 'SYN-K1'); ok('K1', as[0] && as[0].category === 'Insufficient longitudinal data', 'one exam is never No documented interval change, even with "unchanged"', () => show(as)); }
{ const R = run([['SYN-K2', '2019-01-01', 'CTA', 'IMPRESSION: No intracranial aneurysm.'], ['SYN-K2', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 3 mm in maximal diameter.']]);
  const as = A(R, 'SYN-K2'); ok('K2', as.length === 1 && as[0].category === 'New aneurysm', 'no aneurysm on the earlier exam, one now: New aneurysm', () => show(as)); }
{ const R = run([['SYN-K3', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm.'], ['SYN-K3', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm. Left ICA ophthalmic segment aneurysm, 3 mm.'], ['SYN-K4', '2019-01-01', 'CTA', 'IMPRESSION: Basilar tip aneurysm, possible.']]);
  const s = R.summary; const tot = Object.values(s.byCategory).reduce((x, y) => x + y, 0) + s.uncategorised;
  ok('K3', tot === s.aneurysms, 'category counts plus not categorised add up to the number of aneurysms', () => JSON.stringify(s)); }
{ const R = run([['SYN-K5', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.'], ['SYN-K5', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter.']]);
  const s = JSON.stringify(R); ok('K4', !/SYN-K5/.test(JSON.stringify(R.patients.map((p) => p.aneurysms.map((a) => [a.aneurysmId, a.observations.map((o) => o.obsId)])))) && !/grow/i.test(JSON.stringify(Object.keys(R.summary.byCategory))), 'IDs carry no MRN; no category is named growth', () => ''); }

// ---------------- Added after the first run, to pin down what the first run showed ----------------
const B = 'IMPRESSION: Right MCA bifurcation aneurysm';
const two = (m, t2, t1) => run([[m, '2019-01-01', 'CTA', t1 || B + '.'], [m, '2020-01-01', 'CTA', t2]]);
{ const as = A(two('SYN-N1', B + ' without evidence of interval enlargement.'), 'SYN-N1'); ok('N1', as[0] && as[0].category !== 'Possible interval enlargement', 'in-clause "without evidence of interval enlargement" is not an enlargement', () => show(as)); }
{ const as = A(two('SYN-N2', B + ', no evidence of enlargement.'), 'SYN-N2'); ok('N2', as[0] && as[0].category !== 'Possible interval enlargement', 'in-clause "no evidence of enlargement" is not an enlargement', () => show(as)); }
{ const as = A(two('SYN-N3', B + ', without evidence of interval growth.'), 'SYN-N3'); ok('N3', as[0] && as[0].category !== 'Possible interval enlargement', 'in-clause "without evidence of interval growth" is not an enlargement', () => show(as)); }
{ const as = A(two('SYN-N4', B + ', no evidence of decrease.'), 'SYN-N4'); ok('N4', as[0] && as[0].category !== 'Possible decrease', 'in-clause "no evidence of decrease" is not a decrease', () => show(as)); }
{ const as = A(two('SYN-H1', B + ', questionable interval enlargement.'), 'SYN-H1'); ok('H1', as[0] && (as[0].category !== 'Possible interval enlargement' || as[0].needsReview.length > 0), '"questionable interval enlargement": hedged, so not a plain enlargement with nothing to review', () => show(as)); }
{ const as = A(two('SYN-H2', B + ', possibly slightly larger.'), 'SYN-H2'); ok('H2', as[0] && (as[0].category !== 'Possible interval enlargement' || as[0].needsReview.length > 0), '"possibly slightly larger": hedged', () => show(as)); }
{ const as = A(two('SYN-H3', B + ', slight enlargement cannot be excluded.'), 'SYN-H3'); ok('H3', as[0] && (as[0].category !== 'Possible interval enlargement' || as[0].needsReview.length > 0), 'in-clause "slight enlargement cannot be excluded": hedged', () => show(as)); }
{ const as = A(two('SYN-H4', B + ', probably stable.'), 'SYN-H4'); ok('H4', as[0] && (as[0].category !== 'No documented interval change' || as[0].needsReview.length > 0), '"probably stable": hedged stability is not plain No documented interval change with nothing to review', () => show(as)); }
{ const as = A(two('SYN-U1', B + '. No interval change.'), 'SYN-U1'); const P = as[0] && as[0].pretreatment; ok('U1', P && (P.explicit.length + P.unappliedStatements.length) > 0, 'a separate sentence "No interval change." in a one-aneurysm report is kept somewhere (applied or listed as not applied), not dropped', () => show(as)); }
{ const as = A(two('SYN-U2', B + ', 5 mm in maximal diameter. No significant interval change.', B + ', 4 mm in maximal diameter.'), 'SYN-U2'); ok('U2', as[0] && (as[0].category === 'Indeterminate' || as[0].needsReview.length > 0), '"No significant interval change." beside 4 to 5 mm: the disagreement is visible (Indeterminate or review)', () => show(as)); }
{ const as = A(two('SYN-D1', B + ' measuring 5 mm.', B + ', 4 mm in maximal diameter.'), 'SYN-D1'); const P = as[0] && as[0].pretreatment; ok('D1', P && P.comparisons.length > 0 && !/no sizes/.test(as[0].categoryReason), 'maximum (4 mm) then a size with no dimension (5 mm): shown as a comparison marked not comparable, not "no sizes"', () => show(as)); }
{ const as = A(two('SYN-D2', B + ', 5 mm in maximal diameter.', B + ', 4 mm in height.'), 'SYN-D2'); const P = as[0] && as[0].pretreatment; ok('D2', P && P.comparisons.length > 0 && as[0].category !== 'Insufficient longitudinal data', 'height then maximum: shown as not comparable; two exams with sizes are Indeterminate, not Insufficient', () => show(as)); }
{ const R = run([['SYN-W1', '2019-01-01', 'CT', 'IMPRESSION: No acute intracranial hemorrhage.'], ['SYN-W1', '2020-01-01', 'CTA', B + ', 3 mm.']]); const as = A(R, 'SYN-W1');
  ok('W1', as[0] && (as[0].category !== 'New aneurysm' || as[0].needsReview.length > 0), 'a non-contrast head CT that does not mention an aneurysm is silence, not absence: "New aneurysm" is not asserted without review', () => show(as)); }
{ const as = A(two('SYN-X1', B + ', 5 mm in maximal diameter. No coil or clip artifact.', B + ', 4 mm in maximal diameter.'), 'SYN-X1'); ok('X1', as[0] && as[0].category === 'Quantitative increase', '"No coil or clip artifact" is not treatment; 4 to 5 mm is compared', () => show(as)); }
{ const as = A(two('SYN-X2', 'HISTORY: Mother had aneurysm coiling. ' + B + ', 5 mm in maximal diameter.', B + ', 4 mm in maximal diameter.'), 'SYN-X2'); ok('X2', as[0] && as[0].category === 'Quantitative increase', 'family history of coiling is not this patient\'s treatment', () => show(as)); }
{ const as = A(two('SYN-X3', 'HISTORY: Prior clipping of a left PCOM aneurysm. ' + B + ', 5 mm in maximal diameter.', B + ', 4 mm in maximal diameter.'), 'SYN-X3'); ok('X3', as[0] && as[0].category === 'Quantitative increase', 'clipping of a named other aneurysm (left PCOM) does not hold back the right MCA comparison', () => show(as)); }
{ const R = run([['SYN-L1', '2019-01-01', 'CTA', B + ', 4 mm in maximal diameter.'], ['SYN-L1', '2019-01-01', 'CTA', B + ', 4.5 mm in maximal diameter.'], ['SYN-L1', '2020-01-01', 'CTA', B + ', 5 mm in maximal diameter.']]); const as = A(R, 'SYN-L1');
  ok('L1', as[0] && (as[0].needsReview.length > 0 || as[0].pretreatment.flags.length > 0), 'two same-day CTAs with different sizes (4 and 4.5 mm): which one the later exam is compared with is flagged', () => show(as)); }

// ---------------- Regression cases for the Phase 3 audit fixes (ALA3-01 to ALA3-09) ----------------
const exs = (a) => a.pretreatment.explicit;
const txt = (R, id) => (R._reports.find((r) => r.reportId === id) || {}).text || '';
// ALA3-01 negation of change words
{ const as = A(two('SYN-F01', B + ', 4 mm in maximal diameter, no evidence of interval increase in size.', B + ', 4 mm in maximal diameter.'), 'SYN-F01');
  ok('F01', as[0] && as[0].category === 'No documented interval change' && exs(as[0]).some((s) => s.kind === 'no enlargement stated' && !s.hedged), 'ALA3-01: "no evidence of interval increase in size" is a stated no-enlargement; 4 to 4 mm, No documented interval change', () => show(as)); }
{ const as = A(two('SYN-F02', B + ', 4 mm in maximal diameter, not appreciably larger.', B + ', 4 mm in maximal diameter.'), 'SYN-F02');
  ok('F02', as[0] && as[0].category === 'No documented interval change' && exs(as[0]).some((s) => s.kind === 'no enlargement stated' && /not appreciably larger/i.test(s.raw)), 'ALA3-01: "not appreciably larger" is negated, read as no enlargement with its words kept', () => show(as)); }
{ const as = A(two('SYN-F03', B + ', 4 mm in maximal diameter. No evidence of interval change.', B + ', 4 mm in maximal diameter.'), 'SYN-F03');
  ok('F03', as[0] && as[0].category === 'No documented interval change' && exs(as[0]).some((s) => s.kind === 'stable or unchanged'), 'ALA3-01/03: "No evidence of interval change." on its own is a stable statement for the only aneurysm', () => show(as)); }
{ const as = A(two('SYN-F04', 'IMPRESSION: No new aneurysm; the known right MCA bifurcation aneurysm has enlarged.'), 'SYN-F04');
  ok('F04', as[0] && as[0].category === 'Possible interval enlargement', 'ALA3-01: a negation in another clause ("No new aneurysm;") does not cancel "has enlarged"', () => show(as)); }
// ALA3-02 hedged statements
{ const as = A(two('SYN-F05', B + ', which may have minimally enlarged.'), 'SYN-F05');
  ok('F05', as[0] && as[0].category === 'Indeterminate' && exs(as[0]).some((s) => s.hedged) && as[0].needsReview.some((t) => /hedged/.test(t)), 'ALA3-02: "which may have minimally enlarged" is hedged: Indeterminate, sent to review', () => show(as)); }
{ const as = A(two('SYN-F06', B + ', 4 mm in maximal diameter, probably unchanged.', B + ', 4 mm in maximal diameter.'), 'SYN-F06');
  ok('F06', as[0] && as[0].category === 'No documented interval change' && as[0].pretreatment.basis === 'computed sizes' && as[0].needsReview.some((t) => /hedged/.test(t)), 'ALA3-02: "probably unchanged" with 4 to 4 mm: the category rests on the sizes, the hedged words go to review', () => show(as)); }
{ const as = A(two('SYN-F07', B + ', 5 mm in maximal diameter, possibly slightly larger.', B + ', 4 mm in maximal diameter.'), 'SYN-F07');
  ok('F07', as[0] && as[0].category === 'Quantitative increase' && as[0].pretreatment.basis === 'computed sizes' && as[0].needsReview.some((t) => /hedged/.test(t)), 'ALA3-02: "possibly slightly larger" with 4 to 5 mm: Quantitative increase from the sizes, never category 1 from hedged words', () => show(as)); }
{ const as = A(two('SYN-F08', B + ', 4 mm in maximal diameter, slight enlargement cannot be excluded.', B + ', 4 mm in maximal diameter.'), 'SYN-F08');
  ok('F08', as[0] && as[0].category === 'Indeterminate' && as[0].pretreatment.conflicts.some((c) => /hedged/.test(c.why)), 'ALA3-02: hedged enlargement against equal sizes is a disagreement: Indeterminate', () => show(as)); }
// ALA3-03 sentences with no aneurysm word
{ const as = A(two('SYN-F09', B + ', 4 mm in maximal diameter. Grossly unchanged.', B + ', 4 mm in maximal diameter.'), 'SYN-F09');
  ok('F09', as[0] && exs(as[0]).some((s) => s.kind === 'stable or unchanged' && s.flags.includes('no_aneurysm_word')) && as[0].pretreatment.flags.includes('statement_without_aneurysm_word'), 'ALA3-03: "Grossly unchanged." on its own is applied to the only aneurysm and marked as having no aneurysm word', () => show(as)); }
{ const t2 = 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Left ICA ophthalmic segment aneurysm, 3 mm in maximal diameter. No interval change.';
  const t1 = 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm in maximal diameter. Left ICA ophthalmic segment aneurysm, 3 mm in maximal diameter.';
  const as = A(two('SYN-F10', t2, t1), 'SYN-F10');
  ok('F10', as.length === 2 && as.every((a) => a.pretreatment.unappliedStatements.some((u) => /No interval change/i.test(u.raw)) && !exs(a).some((s) => s.kind === 'stable or unchanged')), 'ALA3-03: with two aneurysms, "No interval change." is listed as not applied for each, never applied to one', () => show(as)); }
{ const as = A(two('SYN-F11', B + ', 4 mm in maximal diameter. Ventricles are stable. Follow-up CTA in 1 year to assess for interval growth.', B + ', 5 mm in maximal diameter.'), 'SYN-F11');
  ok('F11', as[0] && !exs(as[0]).length && !as[0].pretreatment.unappliedStatements.length && as[0].category === 'Possible decrease', 'ALA3-03: "Ventricles are stable" and "to assess for interval growth" are not statements about the aneurysm', () => show(as)); }
{ const as = A(two('SYN-F12', B + ', 4 mm in maximal diameter. The examination is otherwise unchanged.', B + ', 4 mm in maximal diameter.'), 'SYN-F12');
  ok('F12', as[0] && !exs(as[0]).some((s) => s.kind === 'stable or unchanged') && as[0].pretreatment.unappliedStatements.length === 1 && as[0].category === 'No documented interval change' && as[0].pretreatment.basis === 'computed sizes', 'ALA3-03: "The examination is otherwise unchanged." is about the whole exam: listed as not applied, not used', () => show(as)); }
// ALA3-04 New aneurysm needs "new" wording or an earlier vessel study that says no aneurysm
{ const R = run([['SYN-F13', '2019-01-01', 'MRI', 'IMPRESSION: No acute infarct.'], ['SYN-F13', '2020-01-01', 'CTA', B + ', 3 mm.']]); const as = A(R, 'SYN-F13');
  ok('F13', as[0] && as[0].category === 'Insufficient longitudinal data' && as[0].flags.includes('first_described_later') && as[0].needsReview.some((t) => /first described/.test(t)), 'ALA3-04: an earlier MRI brain that is silent: first described, sent to review, not New aneurysm', () => show(as)); }
{ const R = run([['SYN-F14', '2019-01-01', 'MRA', 'IMPRESSION: No left ICA aneurysm.'], ['SYN-F14', '2020-01-01', 'MRA', B + ', 3 mm.']]); const as = A(R, 'SYN-F14');
  ok('F14', as[0] && as[0].category !== 'New aneurysm' && as[0].flags.includes('first_described_later'), 'ALA3-04: an earlier MRA that rules out an aneurysm at another site says nothing about the right MCA', () => show(as)); }
{ const R = run([['SYN-F15', '2019-01-01', 'CTA', 'IMPRESSION: No residual aneurysm at the coiled basilar tip.'], ['SYN-F15', '2020-01-01', 'CTA', B + ', 3 mm.']]); const as = A(R, 'SYN-F15'); const mca = byArt(as, 'MCA')[0];
  ok('F15', mca && mca.category !== 'New aneurysm', 'ALA3-04: "No residual aneurysm" is not a statement that the patient has no aneurysm', () => show(as)); }
{ const R = run([['SYN-F16', '2019-01-01', 'DSA', 'IMPRESSION: No intracranial aneurysm.'], ['SYN-F16', '2020-01-01', 'CTA', B + ', 3 mm.']]); const as = A(R, 'SYN-F16');
  ok('F16', as[0] && as[0].category === 'New aneurysm' && as[0].pretreatment.basis === 'earlier exam states no aneurysm' && !as[0].flags.includes('first_described_later'), 'ALA3-04: an earlier DSA stating no aneurysm: New aneurysm, with that basis', () => show(as)); }
// ALA3-05 different dimensions
{ const as = A(two('SYN-F17', B + ', 5 mm in maximal diameter.', B + ', 4 mm in height.'), 'SYN-F17'); const P = as[0] && as[0].pretreatment;
  ok('F17', as[0] && as[0].category === 'Indeterminate' && P.comparisons.length === 1 && !P.comparisons[0].comparable && /different dimensions \(height and max\)/.test(P.comparisons[0].whyNot) && P.comparisons[0].from === 4 && P.comparisons[0].to === 5 && P.comparisons[0].deltaMm === null, 'ALA3-05: height 4 then maximum 5: one row, not comparable, reason names both dimensions, no change computed; Indeterminate', () => show(as)); }
// ALA3-06 treatment words
{ const as = A(two('SYN-F18', B + ', 5 mm in maximal diameter. Negative for coil or clip artifact.', B + ', 4 mm in maximal diameter.'), 'SYN-F18');
  ok('F18', as[0] && as[0].category === 'Quantitative increase' && as[0].observations.every((o) => o.phase === 'pre'), 'ALA3-06: "Negative for coil or clip artifact" is not treatment', () => show(as)); }
{ const as = A(two('SYN-F19', 'IMPRESSION: Coiled right MCA bifurcation aneurysm without residual filling.', B + ', 4 mm in maximal diameter.'), 'SYN-F19');
  ok('F19', as[0] && as[0].categoryKey === 'treated', 'ALA3-06: "Coiled ... without residual filling" is still treatment (only negation of the treatment word itself counts)', () => show(as)); }
{ const as = A(two('SYN-F20', 'HISTORY: Prior coiling of a left MCA bifurcation aneurysm. ' + B + ', 5 mm in maximal diameter.', B + ', 4 mm in maximal diameter.'), 'SYN-F20');
  ok('F20', as[0] && as[0].observations[1].phase === 'uncertain', 'ALA3-06: treatment of the same site on the other side may be a side error, so the later exam is still "not known"', () => show(as)); }
{ const R = two('SYN-F21', 'HISTORY: Prior clipping of a left PCOM aneurysm. ' + B + ', 5 mm in maximal diameter.', B + ', 4 mm in maximal diameter.'); const p = R.patients.find((x) => x.mrn === 'SYN-F21');
  ok('F21', p && p.treatmentNotes.some((n) => n.kind === 'other-aneurysm' && n.rule === 'TX-OTHER-ANEURYSM'), 'ALA3-06: treatment of a named other aneurysm is kept as a note, not dropped', () => JSON.stringify(p && p.treatmentNotes)); }
// ALA3-07 event sides written as words
{ const R = run([['SYN-F22', '2019-01-01', 'CTA', B + ', 4 mm in maximal diameter.'], ['SYN-F22', '2020-01-01', 'CTA', B + ', 5 mm in maximal diameter.'], ['SYN-F22', '2021-06-01', 'CTA', B + ', 5 mm in maximal diameter.']], { events: [{ eventId: 'EV-F22', mrn: 'SYN-F22', date: '2021-01-01', location: { side: 'right', artery: 'mca', segment: 'bifurcation' }, source: 'procedures table' }] }); const as = A(R, 'SYN-F22');
  ok('F22', as[0] && as[0].categoryKey === 'treated' && as[0].boundary.kind === 'known' && as[0].observations.map((o) => o.phase).join() === 'pre,pre,post' && as[0].pretreatment.category === 'Quantitative increase', 'ALA3-07: an event written "right", "mca" fits the right MCA aneurysm; exams before it are pre-treatment', () => show(as)); }
// ALA3-08 same-day sizes
{ const R = run([['SYN-F23', '2019-01-01', 'CTA', B + ', 4 mm in maximal diameter.'], ['SYN-F23', '2019-01-01', 'CTA', B + ', 4.5 mm in maximal diameter.'], ['SYN-F23', '2020-01-01', 'CTA', B + ', 5 mm in maximal diameter.']]); const as = A(R, 'SYN-F23'); const P = as[0] && as[0].pretreatment;
  ok('F23', P && P.sameDaySizes.length === 1 && P.flags.includes('same_day_sizes_differ') && P.comparisons.some((c) => c.comparable && c.flags.includes('same_day_size_differs')) && as[0].needsReview.some((t) => /two exams on one day/.test(t)), 'ALA3-08: two same-day sizes that differ are listed, the comparison from one of them is flagged, and it goes to review', () => show(as)); }
{ const R = run([['SYN-F24', '2019-01-01', 'CTA', B + ', 4 mm in maximal diameter.'], ['SYN-F24', '2019-01-01', 'CTA', B + ', 4 mm in maximal diameter.'], ['SYN-F24', '2020-01-01', 'CTA', B + ', 5 mm in maximal diameter.']]); const as = A(R, 'SYN-F24'); const P = as[0] && as[0].pretreatment;
  ok('F24', P && !P.sameDaySizes.length && !P.flags.includes('same_day_sizes_differ'), 'ALA3-08: equal same-day sizes raise no flag', () => show(as)); }
// ALA3-09 reported pair keeps its sentence
{ const R = two('SYN-F25', B + ', previously 4 mm, now measures 5 mm.', B + ', 4 mm in maximal diameter.'); const as = A(R, 'SYN-F25'); const pr = as[0] && as[0].pretreatment.reportedPairs[0];
  const t = pr ? txt(R, pr.reportId) : '';
  ok('F25', pr && Number.isInteger(pr.sentenceIdx) && pr.span && t.slice(pr.span.start, pr.span.end) === '4 mm, now measures 5 mm' && pr.priorRaw === '4 mm' && pr.currentRaw === '5 mm', 'ALA3-09: the reported pair keeps its sentence and the words from the earlier size to the current size', () => JSON.stringify(pr)); }

console.log(`\n${pass} passed, ${fail} failed`); if (fails.length) console.log('Failed: ' + fails.join(', '));
process.exit(fail ? 1 : 0);
