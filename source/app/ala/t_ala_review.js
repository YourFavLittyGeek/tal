// ALA Phase 5 tests: review decisions, the audit trail, review session files, dashboard counts and the safety rules.
// Made-up data only (SYN patient numbers, invented report text). Expected values were written by hand from the spec
// (section 8 review, section 9 dashboard, section 12 missing data, section 16 safety) and the Phase 0 invariants,
// not copied from the program's output. Run from source/app: node ala/t_ala_review.js
const crypto = require('crypto');
const fs = require('fs');
require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js'), VAL = require('./validate_input.js');
const PT = require('./pretreat.js'), REV = require('./review.js'), ST = require('./stats.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const HDR = ['MRN', 'Exam Date', 'Modality', 'Report'];
let tick = 0; const now = () => new Date(Date.UTC(2026, 11, 18, 3, 0, tick++)).toISOString();

function build(rows) {
  const aoa = [HDR].concat(rows);
  const book = { order: ['Sheet1'], sheets: { Sheet1: { rows: aoa, offset: 0 } } };
  const file = { name: 'SYN-review.xlsx', size: 1, sha256: crypto.createHash('sha256').update(JSON.stringify(aoa)).digest('hex') };
  const srcs = ING.sourcesFromBook(book, file);
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = true; }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 17) });
  if (!res.ok) throw new Error('import failed');
  const textsBefore = res.reports.map((r) => r.text);
  const cohort = COH.build(res.reports); const extraction = X.cohort(res.reports); const found = VAL.check(res.reports);
  const quality = VAL.summary(srcs, include, res.reports, cohort, found);
  const longitMachine = PT.run(cohort, extraction, {});
  const built = { reports: res.reports, cohort, extraction, quality, longitMachine, longit: longitMachine };
  const rerun = (store) => { built.longit = PT.run(cohort, extraction, { reviews: REV.engineReviews(store) }); return built.longit; };
  return { built, rerun, textsBefore, file, srcs };
}
const ans = (L, m) => L.patients.find((p) => p.mrn === m).aneurysms;
const mcaR = (mm) => `IMPRESSION: Right MCA bifurcation aneurysm, ${mm} mm in maximal diameter.`;
const mcaL = (mm) => `IMPRESSION: Left MCA bifurcation aneurysm, ${mm} mm in maximal diameter.`;

const DATA = [
  // SYN-R1: one right MCA aneurysm on three CTAs (4, 4, 6 mm)
  ['SYN-R1', '2019-01-10', 'CTA', mcaR(4)], ['SYN-R1', '2020-01-12', 'CTA', mcaR(4)], ['SYN-R1', '2021-01-14', 'CTA', mcaR(6)],
  // SYN-R2: right MCA then left MCA: two aneurysms by the rules (different sides)
  ['SYN-R2', '2019-05-01', 'CTA', mcaR(3)], ['SYN-R2', '2020-05-03', 'CTA', mcaL(3)],
  // SYN-R3: one exam only
  ['SYN-R3', '2022-02-02', 'MRA', 'IMPRESSION: Basilar tip aneurysm, 5 mm.'],
  // SYN-R4: a CTA then an MRA of the same aneurysm (not compared by default, D4)
  ['SYN-R4', '2018-03-03', 'CTA', mcaL(5)], ['SYN-R4', '2019-03-05', 'MRA', mcaL(6)],
  // SYN-R5: no aneurysm
  ['SYN-R5', '2021-07-07', 'CTA', 'IMPRESSION: No intracranial aneurysm.'],
];

console.log('--- Reviewer initials (D9) ---');
{
  const S = REV.create({ now });
  let r = REV.decide(S, { kind: 'value', field: 'location', target: { type: 'aneurysm', anchor: 'Rx:L1' }, value: 'right MCA', reason: 'checked', machineValue: 'x' });
  ok(!r.ok && /initials/.test(r.error) && S.decisions.length === 0 && S.audit.length === 0, 'no decision can be made before initials are typed');
  ok(!REV.setReviewer(S, '').ok && !REV.setReviewer(S, '   ').ok && !REV.setReviewer(S, '12').ok && !REV.setReviewer(S, 'ABCDEFGHI').ok, 'blank, digit-only and over-long initials are refused');
  ok(REV.setReviewer(S, ' st ').ok && S.reviewer === 'ST' && S.audit.length === 1 && S.audit[0].action === 'reviewer-set', 'initials are trimmed, upper-cased and written to the audit trail');
  REV.setReviewer(S, 'ST'); ok(S.audit.length === 1, 'typing the same initials again adds nothing');
  const eng = PT.run(build(DATA).built.cohort, build(DATA).built.extraction, { reviews: [{ kind: 'phase', obs: 'x', phase: 'post', reviewer: '' }] });
  ok(eng.patients.some((p) => p.ignoredReviews.some((i) => i.reason === 'no reviewer initials')), 'the analysis itself ignores a review with no initials and says why');
}

console.log('--- Values are checked; a blank never becomes a value ---');
{
  const S = REV.create({ now }); REV.setReviewer(S, 'ST');
  const t = { type: 'measurement', measId: 'R1-S1' };
  const bad = [['size', ''], ['size', '0'], ['size', '-3'], ['size', '4 x 0'], ['size', 'abc'], ['size', '1 x 2 x 3 x 4'], ['dimension', 'diagonal']];
  ok(bad.every(([f, v]) => !REV.decide(S, { kind: 'value', field: f, target: t, value: v, reason: 'r', machineValue: [4] }).ok) && S.decisions.length === 0, 'sizes of 0, below 0, blank, words or four numbers, and an unknown dimension are refused');
  const g = REV.decide(S, { kind: 'value', field: 'size', target: t, value: '6 x 4', reason: 'typo in report', machineValue: [6, 3] });
  ok(g.ok && JSON.stringify(g.decision.value) === '[6,4]', '"6 x 4" is kept as 6 and 4 mm');
  const e = { type: 'exam', reportId: 'Rabc' };
  ok(!REV.decide(S, { kind: 'value', field: 'examDate', target: e, value: '2021-02-30', reason: 'r', machineValue: '2021-02-03' }).ok && !REV.decide(S, { kind: 'value', field: 'examDate', target: e, value: '', reason: 'r', machineValue: '' }).ok, 'an impossible date (Feb 30) and a blank date are refused');
  ok(!REV.decide(S, { kind: 'value', field: 'modality', target: e, value: 'PET', reason: 'r', machineValue: 'CTA' }).ok && REV.decide(S, { kind: 'value', field: 'modality', target: e, value: 'MRA', reason: 'column wrong', machineValue: 'CTA' }).ok, 'modality must be CTA, MRA, DSA or Unknown');
  const an = { type: 'aneurysm', anchor: 'R9:L1' };
  ok(!REV.decide(S, { kind: 'value', field: 'treatment', target: an, value: '', reason: 'r', machineValue: 'no treatment found in these reports' }).ok, 'treatment cannot be set to blank');
  ok(!REV.decide(S, { kind: 'value', field: 'postStatus', target: an, value: 'Occluded', reason: 'r', machineValue: 'none' }).ok, 'a post-treatment status outside the four categories is refused');
  ok(REV.decide(S, { kind: 'value', field: 'treatmentDate', target: an, value: 'unknown', reason: 'no procedure note', machineValue: 'not known' }).ok, 'treatment date may be set to "unknown", never to a blank');
}

console.log('--- Reasons ---');
{
  const S = REV.create({ now }); REV.setReviewer(S, 'ST');
  const an = { type: 'aneurysm', anchor: 'R1:L1' };
  ok(!REV.decide(S, { kind: 'value', field: 'location', target: an, value: 'left MCA', reason: '', machineValue: 'right MCA' }).ok, 'a correction with no reason is refused');
  ok(REV.decide(S, { kind: 'value', field: 'identification', target: an, value: 'confirmed', reason: '', machineValue: 'aneurysm (definite wording)' }).ok, 'confirming the machine identification needs no reason');
  ok(!REV.decide(S, { kind: 'value', field: 'identification', target: an, value: 'rejected', reason: ' ', machineValue: 'aneurysm (definite wording)' }).ok, 'rejecting an identification needs a reason');
  ok(!REV.decide(S, { kind: 'link', field: 'link', target: { a: 'X:1', b: 'X:1' }, value: 'same', reason: 'r' }).ok, 'an observation cannot be linked with itself');
}

console.log('--- Machine values are kept beside, never over (invariant) ---');
{
  const B = build(DATA); const L0 = JSON.stringify(B.built.longitMachine);
  const S = REV.create({ now }); REV.setReviewer(S, 'ST');
  const a = ans(B.built.longit, 'SYN-R1')[0]; const M = REV.aneurysmMachine(a);
  const mv = { label: a.label }; const r = REV.decide(S, { kind: 'value', field: 'location', target: { type: 'aneurysm', anchor: REV.anchorOf(a) }, value: 'right MCA (M1/M2 junction)', reason: 'seen on images', machineValue: mv, mrn: 'SYN-R1' });
  mv.label = 'changed afterwards';
  ok(r.decision.machineValue.label === a.label, 'the machine value is copied into the decision when it is made');
  let threw = false; try { r.decision.value = 'x'; } catch (e) { threw = true; } ok(Object.isFrozen(r.decision) && (threw || r.decision.value !== 'x'), 'a decision cannot be changed after it is made');
  const res = REV.resolve(S, B.built.longit, B.built); const F = res.aneurysms.get(`SYN-R1|${a.aneurysmId}`).fields.location;
  ok(F.machine === M.location && F.reviewed === 'right MCA (M1/M2 junction)' && F.effective === F.reviewed && F.source === 'reviewed', 'effective value = the reviewed value, and the machine value is shown beside it');
  const F2 = res.aneurysms.get(`SYN-R1|${a.aneurysmId}`).fields.side; ok(F2.source === 'machine' && F2.effective === F2.machine && F2.reviewed === null, 'with no decision the effective value is the machine value');
  ok(JSON.stringify(B.built.longitMachine) === L0, 'resolving decisions changes nothing in the analysis result');
  // engine decisions: phase
  const o = a.observations[2]; const ph = REV.decide(S, { kind: 'phase', field: 'phase', target: { obs: o.obsId }, value: 'post', reason: 'procedure note found: coiled 2020-06', machineValue: o.phaseMachine, mrn: 'SYN-R1' });
  ok(ph.ok, 'a phase decision is made');
  const L1 = B.rerun(S); const o1 = ans(L1, 'SYN-R1')[0].observations.find((x) => x.obsId === o.obsId);
  ok(o1.phase === 'post' && o1.phaseMachine === 'pre' && o1.phaseReviewer === 'ST', 'after re-running, the exam is after treatment by review, and its machine phase (before) is kept beside it');
  ok(JSON.stringify(B.built.longitMachine) === L0, 'the software result is unchanged after a reviewed re-run');
  ok(ans(L1, 'SYN-R1')[0].pretreatment.comparisons.every((c) => [c.fromObs, c.toObs].every((id) => ans(L1, 'SYN-R1')[0].observations.find((x) => x.obsId === id).phase === 'pre')), 'no exam after treatment is used in a pretreatment comparison (invariant)');
  ok(B.built.reports.every((rep, i) => rep.text === B.textsBefore[i]), 'every original report text is byte-identical after the runs and reviews (invariant)');
}

console.log('--- Withdraw, supersede and the audit trail ---');
{
  const S = REV.create({ now }); REV.setReviewer(S, 'AB');
  const an = { type: 'aneurysm', anchor: 'R1:L1' };
  const d1 = REV.decide(S, { kind: 'value', field: 'pretreatCategory', target: an, value: 'Possible decrease', reason: 'first look', machineValue: 'Quantitative increase', context: { nPreExams: 3 } }).decision;
  const d2 = REV.decide(S, { kind: 'value', field: 'pretreatCategory', target: an, value: 'Indeterminate', reason: 'second look', machineValue: 'Quantitative increase', context: { nPreExams: 3 } }).decision;
  ok(REV.active(S).size === 1 && REV.find(S, 'value', 'pretreatCategory', an) === d2 && d2.supersedes === d1.decisionId, 'a later decision on the same item replaces the earlier one, which stays in the list');
  ok(!REV.withdraw(S, d1.decisionId, 'x').ok, 'a replaced decision cannot be withdrawn (it is not active)');
  ok(!REV.withdraw(S, d2.decisionId, '').ok, 'withdrawing needs a reason');
  ok(REV.withdraw(S, d2.decisionId, 'back to software').ok && REV.active(S).size === 0 && S.decisions.length === 2, 'after withdrawing, no decision is active and both decisions are still listed');
  ok(REV.effective('Quantitative increase', REV.find(S, 'value', 'pretreatCategory', an)).source === 'machine', 'after withdrawing, the machine value applies again (the earlier decision does not come back)');
  const acts = S.audit.map((e) => e.action).join(',');
  ok(acts === 'reviewer-set,decide,decide,withdraw', 'the audit trail lists every action in order');
  const e2 = S.audit[2];
  ok(e2.reviewer === 'AB' && e2.machineValue === 'Quantitative increase' && e2.effectiveBefore === 'Possible decrease' && e2.value === 'Indeterminate' && e2.reason === 'second look' && /^\d{4}-\d\d-\d\dT/.test(e2.at), 'each entry keeps reviewer, machine value, value before, new value, reason and time');
  ok(S.audit.every((e, i) => e.seq === i + 1) && S.audit.every((e) => Object.isFrozen(e)), 'audit entries are numbered in order and frozen');
  let threw = false; try { S.audit[1].value = 'edited'; } catch (e) { threw = true; } ok(threw || S.audit[1].value === 'Possible decrease', 'an audit entry cannot be edited');
}

console.log('--- Single-exam aneurysm is never stable (invariant) ---');
{
  const B = build(DATA); const S = REV.create({ now }); REV.setReviewer(S, 'ST');
  const a = ans(B.built.longit, 'SYN-R3')[0]; const M = REV.aneurysmMachine(a);
  ok(a.nExams === 1 && M.pretreatCategory === 'Insufficient longitudinal data', 'SYN-R3: one exam, software category Insufficient longitudinal data');
  const r = REV.decide(S, { kind: 'value', field: 'pretreatCategory', target: { type: 'aneurysm', anchor: REV.anchorOf(a) }, value: 'No documented interval change', reason: 'looks stable', machineValue: M.pretreatCategory, context: { nPreExams: M.nPreExams } });
  ok(!r.ok && /fewer than two exams/.test(r.error), 'a reviewer cannot make a single-exam aneurysm "No documented interval change"');
  ok(!REV.decide(S, { kind: 'value', field: 'pretreatCategory', target: { type: 'aneurysm', anchor: REV.anchorOf(a) }, value: 'No documented interval change', reason: 'r', machineValue: M.pretreatCategory }).ok, 'nor when the exam count is not given');
  const D = ST.dashboard(B.built, S); const one = new Set(); for (const p of B.built.longit.patients) for (const x of p.aneurysms) if (x.observations.filter((o) => o.phase === 'pre').length < 2 && ST.anValues(x, D.resolved.aneurysms.get(`${p.mrn}|${x.aneurysmId}`)).pre === 'No documented interval change') one.add(x.aneurysmId);
  ok(one.size === 0, 'no aneurysm with fewer than two exams before treatment is counted as stable, in either column');
}

console.log('--- Merge and split (spec 8: separate merged aneurysms, merge split ones) ---');
{
  const B = build(DATA); const S = REV.create({ now }); REV.setReviewer(S, 'ST');
  const two = ans(B.built.longit, 'SYN-R2');
  ok(two.length === 2, 'SYN-R2: right MCA and left MCA are two aneurysms by the rules');
  const D0 = ST.dashboard(B.built, S);
  const later = two[1].observations[0], earlierAnchor = REV.anchorOf(two[0]);
  ok(REV.decide(S, { kind: 'link', field: 'link', target: { a: later.obsId, b: earlierAnchor }, value: 'same', reason: 'side typed wrongly in 2020 report', machineValue: later.linkVerdict, mrn: 'SYN-R2' }).ok, 'a merge decision is made');
  B.rerun(S); const merged = ans(B.built.longit, 'SYN-R2');
  ok(merged.length === 1 && merged[0].nExams === 2, 'after re-running, the two descriptions are one aneurysm with two exams');
  const lk = B.built.longit.patients.find((p) => p.mrn === 'SYN-R2').links.find((l) => l.obsId === merged[0].observations[1].obsId);
  ok(merged[0].observations[1].linkVerdict === 'reviewed' && lk && lk.reviewer === 'ST' && lk.machine !== 'match', 'the link is marked as a reviewer decision (ST), and the machine verdict (not a match) is kept beside it');
  const D1 = ST.dashboard(B.built, S);
  ok(D1.machine.aneurysms === D0.machine.aneurysms && D1.reviewed.aneurysms === D0.machine.aneurysms - 1, 'the software count is unchanged; the after-review count has one aneurysm fewer');
  // split SYN-R1's three exams: the last exam is a different aneurysm
  const one = ans(B.built.longit, 'SYN-R1')[0]; const last = one.observations[2];
  ok(REV.decide(S, { kind: 'link', field: 'link', target: { a: last.obsId, b: REV.anchorOf(one) }, value: 'different', reason: 'second aneurysm on images', machineValue: last.linkVerdict, mrn: 'SYN-R1' }).ok, 'a split decision is made');
  B.rerun(S); const split = ans(B.built.longit, 'SYN-R1');
  ok(split.length === 2 && split.map((a) => a.nExams).join() === '2,1', 'after re-running, SYN-R1 has two aneurysms: two exams and one exam');
  ok(split[0].pretreatment.comparisons.length === 1 && split[0].pretreatment.comparisons[0].deltaMm === 0, 'the 6 mm size of the split-off exam is no longer compared with the 4 mm aneurysm');
  // conflict: decisions on both aneurysms of SYN-R2 before the merge land on one aneurysm after it
  const B2 = build(DATA); const S2 = REV.create({ now }); REV.setReviewer(S2, 'ST');
  const t2 = ans(B2.built.longit, 'SYN-R2');
  REV.decide(S2, { kind: 'value', field: 'location', target: { type: 'aneurysm', anchor: REV.anchorOf(t2[0]) }, value: 'right MCA M1', reason: 'a', machineValue: 'x' });
  REV.decide(S2, { kind: 'value', field: 'location', target: { type: 'aneurysm', anchor: REV.anchorOf(t2[1]) }, value: 'right MCA M2', reason: 'b', machineValue: 'y' });
  REV.decide(S2, { kind: 'link', field: 'link', target: { a: t2[1].observations[0].obsId, b: REV.anchorOf(t2[0]) }, value: 'same', reason: 'c', machineValue: 'no-match' });
  B2.rerun(S2); const R2 = REV.resolve(S2, B2.built.longit, B2.built);
  const A2 = [...R2.aneurysms.values()].find((x) => x.mrn === 'SYN-R2');
  ok(R2.conflicts.length === 1 && A2.fields.location.source === 'machine' && A2.fields.location.conflict, 'two location decisions that land on one merged aneurysm are both shown and neither is used');
}

console.log('--- Comparison across modalities needs a review decision (D4) ---');
{
  const B = build(DATA); const S = REV.create({ now }); REV.setReviewer(S, 'ST');
  const a = ans(B.built.longit, 'SYN-R4')[0]; const c = a.pretreatment.comparisons[0];
  ok(a.pretreatment.comparisons.length === 1 && !c.comparable && /different modalities/.test(c.whyNot), 'SYN-R4: CTA 5 mm then MRA 6 mm is not compared by default');
  REV.decide(S, { kind: 'compare', field: 'compare', target: { from: c.fromObs, to: c.toObs, key: c.key }, value: 'allow', reason: 'same reader measured both', machineValue: 'not comparable: ' + c.whyNot, mrn: 'SYN-R4' });
  B.rerun(S); const c1 = ans(B.built.longit, 'SYN-R4')[0].pretreatment.comparisons[0];
  ok(c1.comparable && c1.approvedBy === 'ST' && /different modalities/.test(c1.whyNotMachine) && c1.deltaMm === 1, 'after the decision it is compared (+1 mm), marked as allowed by ST, and the machine reason is kept');
  ok(!ans(B.built.longitMachine, 'SYN-R4')[0].pretreatment.comparisons[0].comparable, 'the software result still has it not comparable');
}

console.log('--- Orphans: a decision whose target is not in the data ---');
{
  const B = build(DATA); const S = REV.create({ now }); REV.setReviewer(S, 'ST');
  REV.decide(S, { kind: 'value', field: 'location', target: { type: 'aneurysm', anchor: 'Rnotthere:L1' }, value: 'left ICA', reason: 'x', machineValue: 'y' });
  REV.decide(S, { kind: 'phase', field: 'phase', target: { obs: 'Rnotthere:L2' }, value: 'post', reason: 'x', machineValue: 'pre' });
  REV.decide(S, { kind: 'value', field: 'modality', target: { type: 'exam', reportId: 'Rnotthere' }, value: 'DSA', reason: 'x', machineValue: 'CTA' });
  const R = REV.resolve(S, B.built.longit, B.built);
  ok(R.orphans.length === 3 && [...R.aneurysms.values()].every((x) => Object.values(x.fields).every((f) => f.source === 'machine')), 'three decisions with missing targets are listed as not found and applied to nothing');
}

console.log('--- Dashboard counts (spec 9; invariants: patients once, aneurysms once) ---');
{
  const B = build(DATA.concat([['SYN-R6', '2020-01-01', 'CTA', mcaR(4) + ' Left ICA ophthalmic segment aneurysm, 3 mm.'], ['SYN-R6', '2021-01-01', 'CTA', mcaR(4) + ' Left ICA ophthalmic segment aneurysm, 3 mm.']]));
  const D = ST.dashboard(B.built, null); const m = D.machine;
  ok(m.patients === 6 && m.reports === 11, '6 patients and 11 reports');
  ok(m.patientsWithAneurysm === 5 && m.aneurysms === 7, '5 patients with an aneurysm; 7 aneurysms (R1 1, R2 2, R3 1, R4 1, R6 2)');
  ok(m.patientsMultiple === 2, '2 patients with more than one definite aneurysm (R2 and R6)');
  ok(m._sets.P.size === new Set(B.built.cohort.patients.map((p) => p.mrn)).size, 'patients counted = distinct MRNs');
  let nA = 0; const ids = new Set(); for (const p of B.built.longit.patients) for (const a of p.aneurysms) { nA++; ids.add(p.mrn + '|' + a.aneurysmId); }
  ok(m.aneurysms === ids.size && ids.size === nA, 'aneurysms counted = distinct aneurysm IDs');
  ok(m.patientsTreated + m.patientsNotTreated === m.patientsWithAneurysm && m.patientsTreated === 0, 'treated + no treatment found = patients with an aneurysm (no treatment in this data)');
  ok(Object.values(m.pre).reduce((s, v) => s + v, 0) === m.aneurysms, 'pretreatment categories add up to the aneurysm count');
  ok(m.pre['Insufficient longitudinal data'] >= 1 && m.pre['No documented interval change'] >= 1 && m.pre['Quantitative increase'] === 1, 'R3 is insufficient; R6 stable; R1 a quantitative increase (4 to 6 mm), never "growth"');
  ok(D.cohort.every((c) => typeof c.machine === 'number' && c.def) && D.pre.every((r) => r.of && r.of.label === 'aneurysms') && D.post.every((r) => r.of.label === 'treated aneurysms'), 'every count has a definition, and each category has its denominator');
  ok(D.cohort.find((c) => c.key === 'patientsNotTreated').def.includes('does not mean'), 'no treatment found is explained as not meaning never treated');
  // rejection removes an aneurysm from the after-review column only
  const S = REV.create({ now }); REV.setReviewer(S, 'ST');
  const r3 = ans(B.built.longit, 'SYN-R3')[0];
  REV.decide(S, { kind: 'value', field: 'identification', target: { type: 'aneurysm', anchor: REV.anchorOf(r3) }, value: 'rejected', reason: 'infundibulum on images', machineValue: REV.aneurysmMachine(r3).identification, mrn: 'SYN-R3' });
  const D2 = ST.dashboard(B.built, S);
  ok(D2.machine.aneurysms === 7 && D2.reviewed.aneurysms === 6 && D2.reviewed.patientsWithAneurysm === 4 && D2.reviewed.aneurysmsRejected === 1, 'a rejected aneurysm leaves the after-review counts (6 aneurysms, 4 patients) but not the software counts');
  // treatment confirmed by review: counted as treated, post status uncertain (no follow-up words), never complete
  const r4 = ans(B.built.longit, 'SYN-R4')[0];
  REV.decide(S, { kind: 'value', field: 'treatment', target: { type: 'aneurysm', anchor: REV.anchorOf(r4) }, value: 'confirmed', reason: 'procedure note seen', machineValue: REV.aneurysmMachine(r4).treatment, mrn: 'SYN-R4' });
  const D3 = ST.dashboard(B.built, S);
  ok(D3.reviewed.patientsTreated === 1 && D3.reviewed.post['Uncertain or insufficient follow-up'] === 1 && D3.reviewed.post['Complete occlusion reported'] === 0, 'a reviewer-confirmed treatment with no follow-up words counts as uncertain follow-up, never as complete occlusion');
  ok(D3.machine.patientsTreated === 0, 'the software column still shows no treatment found');
}

console.log('--- Review session file (D6) ---');
{
  const B = build(DATA); const S = REV.create({ now }); REV.setReviewer(S, 'ST');
  const a = ans(B.built.longit, 'SYN-R1')[0];
  REV.decide(S, { kind: 'value', field: 'side', target: { type: 'aneurysm', anchor: REV.anchorOf(a) }, value: 'left', reason: 'image review', machineValue: 'right', mrn: 'SYN-R1' });
  REV.decide(S, { kind: 'phase', field: 'phase', target: { obs: a.observations[2].obsId }, value: 'uncertain', reason: 'date of coiling not known', machineValue: 'pre', mrn: 'SYN-R1' });
  ok(REV.unsaved(S), 'decisions not yet saved are flagged');
  const txt = REV.toSession(S, { files: [B.file] }); const o = JSON.parse(txt);
  ok(REV.unsaved(S), 'making the file alone does not count as saved (Phase 5 audit P5-2)');
  REV.markSaved(S);
  ok(!REV.unsaved(S), 'after the save is confirmed, nothing is unsaved');
  ok(o.format === 'ala-review-session' && /^IDENTIFIABLE/.test(o.label) && o.decisions.length === 2 && o.audit.length === S.audit.length, 'the file is labelled IDENTIFIABLE and holds every decision and audit entry');
  ok(B.built.reports.every((r) => !txt.includes(r.text)) && !/Right MCA bifurcation aneurysm/.test(txt), 'no report text is written into the file');
  const L = REV.fromSession(txt, { files: [B.file], now });
  ok(L.ok && L.warnings.length === 0 && L.skipped.length === 0 && L.store.decisions.length === 2 && L.lastReviewer === 'ST', 'loading the file gives back both decisions with no warning');
  ok(L.store.reviewer === '' && !!REV.setReviewer(L.store, 'ST').ok, 'after loading, initials must be typed again for this session (D9)');
  ok(L.store.audit[L.store.audit.length - 2].action === 'session-loaded' && L.store.audit.length === o.audit.length + 2, 'loading adds a "session-loaded" entry; the saved audit trail is kept whole');
  ok(JSON.stringify(REV.engineReviews(L.store).map((r) => [r.kind, r.obs, r.phase])) === JSON.stringify(REV.engineReviews(S).map((r) => [r.kind, r.obs, r.phase])), 'the loaded decisions give the same review input to the analysis');
  const t2 = JSON.parse(txt); t2.decisions[0].value = 'right'; const L2 = REV.fromSession(JSON.stringify(t2), { files: [B.file], now });
  ok(L2.ok && L2.warnings.some((w) => /changed after it was saved/.test(w)), 'a hand-edited file is loaded with a warning that it was changed');
  const t3 = JSON.parse(txt); t3.decisions[1].reviewer = ''; const L3 = REV.fromSession(JSON.stringify(t3), { files: [B.file], now });
  ok(L3.ok && L3.store.decisions.length === 1 && L3.skipped.length === 1 && /initials/.test(L3.skipped[0].why) && /not used/.test(L3.store.audit[L3.store.audit.length - 1].note), 'a decision with no initials in the file is not used, and it is listed, not dropped silently');
  const L4 = REV.fromSession(txt, { files: [{ name: 'other.xlsx', sha256: 'f'.repeat(64) }], now });
  ok(L4.ok && L4.warnings.some((w) => /not all loaded/.test(w)), 'loading with other files gives a warning');
  ok(!REV.fromSession('{"format":"something"}').ok && !REV.fromSession('not json').ok && !REV.fromSession(JSON.stringify(Object.assign({}, o, { formatVersion: 9 }))).ok, 'a file that is not a review session, or of another version, is refused');
}

console.log('--- No browser storage ---');
{
  const src = ['review.js', 'stats.js'].map((f) => fs.readFileSync(__dirname + '/' + f, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/localStorage|sessionStorage|indexedDB|document\.cookie|caches\./.test(src), 'review.js and stats.js do not touch localStorage, sessionStorage, IndexedDB, cookies or caches');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
