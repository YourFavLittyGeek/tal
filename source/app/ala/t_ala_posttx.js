// ALA Phase 4 tests: treatment type and date, the optional procedures table, and the analysis after treatment.
// Made-up data only (SYN patient numbers, invented report text). Every expected value below was written by hand from
// the spec (sections 5, 5.1, 6, 9, 16 and decision D5) before the program was run, not copied from its output.
// Run from source/app: node ala/t_ala_posttx.js
const crypto = require('crypto');
require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js');
const TL = require('./timeline.js'), PT = require('./pretreat.js'), TR = require('./treatment.js'), PO = require('./posttreat.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const HDR = ['MRN', 'Exam Date', 'Modality', 'Report'];
const TODAY = Date.UTC(2026, 11, 17);

function build(rows, opts) {
  const aoa = [HDR].concat(rows);
  const book = { order: ['Sheet1'], sheets: { Sheet1: { rows: aoa, offset: 0 } } };
  const srcs = ING.sourcesFromBook(book, { name: 'SYN-posttx.xlsx', size: 1, sha256: crypto.createHash('sha256').update(JSON.stringify(aoa)).digest('hex') });
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = true; }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: TODAY });
  if (!res.ok) throw new Error('import failed');
  const ex = X.cohort(res.reports);
  const R = PT.run(COH.build(res.reports), ex, opts || {});
  const an = (m) => R.patients.find((p) => p.mrn === m).aneurysms;
  const one = (m, artery) => an(m).find((a) => !artery || (a.location && a.location.artery === artery));
  return { R, an, one, reports: res.reports, ex };
}
// a procedures table read the way the page reads it (decision D5)
function table(rows) {
  const aoa = [['MRN', 'Procedure Date', 'Procedure', 'Location', 'Status']].concat(rows);
  const book = { order: ['P'], sheets: { P: { rows: aoa, offset: 0 } } };
  const s = ING.sourcesFromBook(book, { name: 'SYN-procedures.xlsx', size: 1, sha256: 'b'.repeat(64) })[0];
  const mp = TR.guessProcMapping(s.cols, s.rows);
  const plan = ING.planDateColumn(s, mp.date, { dateAnswers: {} });
  return Object.assign(TR.fromTable(s, mp, plan, TODAY), { mp, s });
}
const P = (a) => a.posttreatment; const TS = (a) => a.treatmentSummary;
const C = PO.POSTCAT;
const examKinds = (a) => P(a).exams.map((q) => [q.date, q.phase, q.status]);

console.log('--- Treatment type from words (section 5) ---');
{
  const k = (t) => TR.classify(t).type;
  ok(k('Status post clipping of the aneurysm') === 'clipping' && TR.classify('clip ligation').group === 'surgical', 'clipping is microsurgical clipping, surgical group');
  ok(k('coil embolization') === 'coiling' && k('Coiled aneurysm') === 'coiling', 'coil embolization and "coiled" are coiling');
  ok(k('stent-assisted coil embolization') === 'stent-assisted-coiling', 'stent-assisted coiling is its own type, not plain coiling');
  ok(k('balloon-assisted coiling') === 'balloon-assisted-coiling', 'balloon-assisted coiling is its own type');
  ok(k('Pipeline flow diverter placement') === 'flow-diversion' && k('flow diversion') === 'flow-diversion', 'a flow diverter (by name or by device) is flow diversion');
  ok(k('endovascular treatment') === 'endovascular-unspecified', 'endovascular treatment with no device is unspecified catheter-based');
  ok(k('surgical treatment') === 'surgery-unspecified', 'surgical treatment with no method is unspecified surgery');
  ok(k('treated aneurysm') === 'unspecified' && TR.classify('treated aneurysm').group === 'not stated', '"treated" alone is "type not stated" (never guessed)');
  ok(k('prior clipping and coil embolization') === 'several', 'a clip and coils both named: "several types named", not one of them');
}

console.log('--- Dates written in a report ---');
{
  const w = (t) => { const d = TR.writtenDate(t); return d ? [d.state, d.date] : null; };
  ok(eq(w('clipped on 2015-06-10'), ['stated', '2015-06-10']), 'an ISO date is a stated date');
  ok(eq(w('coiled on March 4, 2016'), ['stated', '2016-03-04']), 'a month-name full date is a stated date');
  ok(w('coiled in 2016') && w('coiled in 2016')[0] === 'approximate', 'a year alone is approximate, never a boundary on its own');
  ok(w('coiled 3 years ago') && w('coiled 3 years ago')[0] === 'approximate', '"3 years ago" is approximate');
}

console.log('--- Clipping, read from a follow-up report ---');
{
  const r = build([
    ['SYN-T1', '2018-01-01', 'CTA', 'IMPRESSION: Left PCOM aneurysm, 5 mm.'],
    ['SYN-T1', '2019-01-01', 'CTA', 'IMPRESSION: Status post clipping of the left PCOM aneurysm. No residual aneurysm filling.'],
  ]);
  const a = r.one('SYN-T1');
  ok(a.category === 'Treated' && TS(a).type === 'clipping' && TS(a).group === 'surgical', 'type: microsurgical clipping (surgical)');
  ok(TS(a).firstDate === '' && a.needsReview.includes('treatment date not known'), 'the clipping date is not written, so it is "not known" and goes to review (D5)');
  ok(P(a).categoryKey === 'complete', '"No residual aneurysm filling" after clipping is complete occlusion reported');
}

console.log('--- Coiling in a procedure report, then follow-up ---');
{
  const r = build([
    ['SYN-T2', '2018-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 6 mm.'],
    ['SYN-T2', '2018-03-01', 'Cerebral angiogram', 'PROCEDURE: Coil embolization of the right MCA bifurcation aneurysm was performed. Complete occlusion.'],
    ['SYN-T2', '2019-03-01', 'MRA', 'IMPRESSION: Status post coiling of the right MCA bifurcation aneurysm. Complete occlusion, unchanged.'],
  ]);
  const a = r.one('SYN-T2');
  ok(TS(a).type === 'coiling' && TS(a).firstDate === '2018-03-01' && a.boundary.kind === 'known' && a.boundary.date === '2018-03-01', 'the procedure report dates the coiling: first treatment 2018-03-01 (the boundary, 5.1)');
  ok(P(a).immediate.length === 1 && P(a).immediate[0].status === 'complete' && P(a).followups.length === 1, 'the procedure report\'s own result is the immediate result, apart from the one follow-up');
  ok(P(a).categoryKey === 'complete' && P(a).latest && P(a).latest.date === '2019-03-01', 'latest follow-up: complete occlusion reported');
  ok(a.observations.find((o) => o.date === '2018-01-01').phase === 'pre' && a.observations.find((o) => o.date === '2019-03-01').phase === 'post', 'the 2018-01-01 exam is before treatment, the 2019 exam after');
}

console.log('--- Stent-assisted coiling and stent findings ---');
{
  const r = build([
    ['SYN-T3', '2019-05-05', 'MRA', 'HISTORY: Prior stent-assisted coiling of the basilar tip aneurysm. IMPRESSION: Basilar tip aneurysm with small residual neck filling. The stent is patent. No in-stent stenosis.'],
  ]);
  const a = r.one('SYN-T3');
  ok(TS(a).type === 'stent-assisted-coiling' && TS(a).group === 'endovascular', 'type: stent-assisted coiling (endovascular)');
  ok(P(a).categoryKey === 'residual', 'small residual neck filling: residual filling');
  ok(P(a).other.some((o) => o.kind === 'stent-patent') && P(a).other.some((o) => o.kind === 'in-stent-stenosis' && o.negated), 'stent patent and "no in-stent stenosis" are kept as other findings (not occlusion)');
}

console.log('--- Flow diversion with persistent then complete ---');
{
  const r = build([
    ['SYN-T4', '2020-02-02', 'MRA', 'HISTORY: Flow diverter placement for a right ICA ophthalmic aneurysm. IMPRESSION: Persistent filling of the right ICA ophthalmic aneurysm.'],
    ['SYN-T4', '2021-02-02', 'MRA', 'IMPRESSION: The right ICA ophthalmic aneurysm is completely occluded.'],
  ]);
  const a = r.one('SYN-T4');
  ok(TS(a).type === 'flow-diversion', 'type: flow diversion');
  ok(eq(examKinds(a), [['2020-02-02', 'post', 'persistent'], ['2021-02-02', 'post', 'complete']]), 'exams: persistent filling, then complete occlusion');
  ok(P(a).categoryKey === 'complete' && !P(a).stable, 'latest: complete occlusion reported; not stable (the status changed)');
}

console.log('--- Multiple procedures and retreatment (procedures table) ---');
{
  const t = table([['SYN-T5', '2017-02-01', 'Coil embolization', 'Basilar tip', 'Completed'], ['SYN-T5', '2018-08-01', 'Repeat coil embolization', 'Basilar tip', 'Completed']]);
  ok(t.events.length === 2 && t.events.every((e) => e.location && e.location.artery === 'Basilar' && e.location.segment === 'tip'), 'both table rows are used and located at the basilar tip');
  const r = build([
    ['SYN-T5', '2017-01-10', 'CTA', 'IMPRESSION: Basilar tip aneurysm, 6 mm.'],
    ['SYN-T5', '2018-01-15', 'MRA', 'IMPRESSION: Status post coiling of the basilar tip aneurysm. Recurrence with coil compaction. Recommend retreatment.'],
    ['SYN-T5', '2019-02-02', 'MRA', 'IMPRESSION: Status post repeat coiling of the basilar tip aneurysm. Complete occlusion.'],
  ], { events: t.events });
  const a = r.one('SYN-T5');
  ok(eq(TS(a).procedureDates, ['2017-02-01', '2018-08-01']) && TS(a).firstDate === '2017-02-01' && TS(a).retreatment === 'performed', 'two dated procedures: first 2017-02-01, retreatment performed');
  ok(P(a).recurrenceEver && P(a).retreatRecommended.length === 1, 'recurrence stated at a follow-up, and retreatment recommended, are both kept');
  ok(P(a).categoryKey === 'complete', 'latest status (after the retreatment): complete occlusion reported');
  ok(eq(P(a).exams.map((q) => [q.date, q.episode]), [['2018-01-15', 1], ['2019-02-02', 2]]), 'each follow-up is placed after treatment 1 or treatment 2');
  const S = r.R.summary.post;
  ok(S.treated === 1 && S.retreatment === 1 && S.recurrenceEver === 1, 'summary: 1 treated, 1 retreatment, 1 with recurrence stated');
}

console.log('--- Unknown date ---');
{
  const r = build([
    ['SYN-T6', '2021-06-06', 'CTA', 'IMPRESSION: Coiled left ICA ophthalmic aneurysm with residual neck filling, unchanged.'],
  ]);
  const a = r.one('SYN-T6');
  ok(TS(a).firstDate === '' && a.boundary.kind === 'unknown' && a.needsReview.includes('treatment date not known'), 'no date anywhere: treatment date not known, sent to review');
  ok(P(a).categoryKey === 'residual', 'the residual neck filling is still read');
}

console.log('--- Planned vs completed ---');
{
  const r = build([
    ['SYN-T7', '2021-05-05', 'MRA', 'IMPRESSION: Right PCOM aneurysm, 4 mm. Coiling is planned.'],
    ['SYN-T7', '2021-08-05', 'MRA', 'IMPRESSION: Right PCOM aneurysm, 4 mm.'],
  ]);
  const a = r.one('SYN-T7');
  ok(a.category !== 'Treated' && !a.posttreatment, 'a planned coiling is not treatment: no after-treatment analysis');
  const t = table([['SYN-T7', '2021-07-01', 'Coil embolization', 'Right PCOM', 'Planned'], ['SYN-T7', '2021-07-01', 'Coil embolization', 'Right PCOM', 'Cancelled']]);
  ok(t.events.length === 0 && t.rows.every((x) => !x.used && /not treatment/.test(x.why)), 'planned and cancelled table rows are not used, each with the reason');
}

console.log('--- Family history and recommendations are not treatment ---');
{
  const r = build([
    ['SYN-T8', '2022-01-01', 'MRA', 'INDICATION: Family history of aneurysm; mother had a clipped aneurysm. IMPRESSION: Left MCA bifurcation aneurysm, 3 mm. RECOMMENDATION: Consider endovascular coiling.'],
    ['SYN-T8', '2023-01-01', 'MRA', 'IMPRESSION: Left MCA bifurcation aneurysm, 3 mm.'],
  ]);
  const a = r.one('SYN-T8');
  ok(a.category !== 'Treated' && !a.posttreatment && r.R.summary.post.treated === 0, 'a relative\'s clipping and a recommendation to coil make no treatment');
}

console.log('--- Residual is not recurrence; recanalization; stable residual ---');
{
  const r = build([
    ['SYN-T9', '2019-01-01', 'MRA', 'HISTORY: Prior coiling of the right MCA bifurcation aneurysm. IMPRESSION: Small residual neck filling of the coiled right MCA bifurcation aneurysm.'],
    ['SYN-T9', '2020-01-01', 'MRA', 'IMPRESSION: Stable small residual neck filling of the coiled right MCA bifurcation aneurysm. No recurrence.'],
  ]);
  const a = r.one('SYN-T9');
  ok(P(a).categoryKey === 'residual' && !P(a).recurrenceEver, 'residual neck filling is residual filling, never recurrence');
  ok(P(a).stable === true, 'the same residual on two follow-ups in a row: stable post-treatment findings');
  const r2 = build([
    ['SYN-T10', '2019-01-01', 'MRA', 'HISTORY: Prior coiling of the left ICA ophthalmic aneurysm. IMPRESSION: Complete occlusion of the coiled left ICA ophthalmic aneurysm.'],
    ['SYN-T10', '2020-01-01', 'MRA', 'IMPRESSION: Recanalization of the coiled left ICA ophthalmic aneurysm.'],
  ]);
  const b = r2.one('SYN-T10');
  ok(P(b).categoryKey === 'recur' && P(b).latest.status === 'recanal' && P(b).recurrenceEver, 'recanalization after complete occlusion: recanalization or recurrence');
  ok(!P(b).stable, 'complete then recanalized is not stable');
}

console.log('--- No follow-up, and no mention of occlusion ---');
{
  const r = build([
    ['SYN-T11', '2018-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 6 mm.'],
    ['SYN-T11', '2018-03-01', 'Cerebral angiogram', 'PROCEDURE: Coil embolization of the right MCA bifurcation aneurysm was performed. Complete occlusion.'],
  ]);
  const a = r.one('SYN-T11');
  ok(P(a).followups.length === 0 && P(a).categoryKey === 'uncertain', 'only the procedure report (immediate result), no follow-up: uncertain or insufficient follow-up, not complete');
  const r2 = build([
    ['SYN-T12', '2017-01-01', 'MRA', 'IMPRESSION: Left PCOM aneurysm, 5 mm.'],
    ['SYN-T12', '2019-01-01', 'MRA', 'HISTORY: Prior clipping of the left PCOM aneurysm. IMPRESSION: Clip artifact. No acute intracranial abnormality.'],
  ]);
  const b = r2.one('SYN-T12');
  ok(b && P(b) && P(b).categoryKey === 'uncertain' && P(b).categoryKey !== 'complete', 'a follow-up that does not mention occlusion is missing information, never complete occlusion');
}

console.log('--- Hedged or limited wording goes to review ---');
{
  const r = build([
    ['SYN-T13', '2019-01-01', 'CTA', 'HISTORY: Prior clipping of the left PCOM aneurysm. IMPRESSION: Clip artifact limits assessment of residual filling of the clipped left PCOM aneurysm.'],
  ]);
  const a = r.one('SYN-T13');
  ok(P(a).categoryKey === 'uncertain' && P(a).needsReview.length > 0, '"clip artifact limits assessment of residual filling": uncertain, with something to review; not residual');
}

console.log('--- Post-treatment sizes are never used for pretreatment growth ---');
{
  const r = build([
    ['SYN-T14', '2018-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm.'],
    ['SYN-T14', '2018-03-01', 'Cerebral angiogram', 'PROCEDURE: Coil embolization of the right MCA bifurcation aneurysm was performed. Complete occlusion.'],
    ['SYN-T14', '2019-03-01', 'CTA', 'IMPRESSION: Coiled right MCA bifurcation aneurysm, 7 mm, with residual neck filling.'],
  ]);
  const a = r.one('SYN-T14');
  ok(a.pretreatment.comparisons.length === 0 && a.category === 'Treated', 'the 7 mm after coiling is not compared with the 5 mm before: no growth comparison');
  ok(P(a).sizes.length >= 1 && P(a).sizes.some((z) => /7 mm/.test(z.raw)), 'the after-treatment size is listed only');
}

console.log('--- A new aneurysm elsewhere is not recurrence ---');
{
  const t = table([['SYN-T15', '2015-03-01', 'Stent-assisted coil embolization', 'Right MCA bifurcation', 'Completed']]);
  const r = build([
    ['SYN-T15', '2015-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm.'],
    ['SYN-T15', '2016-01-01', 'CTA', 'IMPRESSION: Coiled right MCA bifurcation aneurysm. No residual filling.'],
    ['SYN-T15', '2017-01-01', 'CTA', 'IMPRESSION: Coiled right MCA bifurcation aneurysm. No residual filling. New 3 mm basilar tip aneurysm.'],
  ], { events: t.events });
  const a = r.one('SYN-T15', 'MCA'); const b = r.one('SYN-T15', 'Basilar');
  ok(TS(a).type === 'stent-assisted-coiling' && TS(a).firstDate === '2015-03-01' && P(a).categoryKey === 'complete' && !P(a).recurrenceEver, 'the treated MCA aneurysm stays complete occlusion; no recurrence');
  ok(b && !b.posttreatment && P(a).newElsewhere.length === 1, 'the new basilar aneurysm is its own aneurysm, noted as new elsewhere, never a recurrence');
}

console.log('--- Procedures table rows (D5) ---');
{
  const t = table([
    ['SYN-T16', '', 'Clipping', 'Left PCOM', 'Completed'],
    ['SYN-T16', '2016-04-04', 'Coil embolization', '', ''],
    ['SYN-T16', '2016-04-04', 'Coil embolization', 'Left MCA and right PCOM', ''],
    ['', '2016-04-04', 'Coil embolization', 'Left PCOM', ''],
  ]);
  ok(t.rows.length === 4 && t.rows[0].used && /date missing/.test(t.rows[0].why) && t.events[0].date === '', 'an undated row is kept as a treatment with no date, and says so');
  ok(t.rows[1].used && !t.rows[1].location && /no aneurysm location/.test(t.rows[1].why), 'a row with no location is kept but names no single aneurysm');
  ok(t.rows[2].used && !t.rows[2].location && /more than one/.test(t.rows[2].why), 'a row naming two locations is tied to no single aneurysm');
  ok(!t.rows[3].used && /MRN/.test(t.rows[3].why), 'a row with no MRN is not used');
  ok(eq(TR.checkProcMapping(t.s.cols, {}).length > 0, true), 'a procedures table with no columns chosen is refused with a reason');
}

console.log('--- Provenance: every finding points at its own words ---');
{
  const texts = [
    'IMPRESSION: Status post coiling of the right MCA aneurysm. Small residual neck filling, unchanged. The stent is patent.',
    'IMPRESSION: Recanalization of the coiled left ICA ophthalmic aneurysm. Recommend retreatment.',
    'IMPRESSION: No residual filling of the clipped left PCOM aneurysm. No in-stent stenosis.',
  ];
  let all = true, n = 0;
  for (const t of texts) { const x = X.report({ text: t, reportId: 'p' + n }); for (const f of PO.readReport(t, x)) { n++; if (t.slice(f.span.start, f.span.end) !== f.raw) all = false; } }
  ok(all && n >= 6, `all ${n} findings: the report text at the finding's span is exactly the words shown`);
}

console.log('--- Word-level safeguards ---');
{
  const kinds = (t) => { const x = X.report({ text: t, reportId: 'w' }); return PO.readReport(t, x).map((f) => f.kind); };
  ok(!kinds('IMPRESSION: Coiled right MCA aneurysm. Residual hemorrhage in the left frontal lobe.').some((k) => k.startsWith('residual')), '"residual hemorrhage" is not residual aneurysm filling');
  ok(kinds('IMPRESSION: The coiled right MCA aneurysm is not completely occluded.').includes('incomplete'), '"not completely occluded" is incomplete, never complete');
  ok(kinds('IMPRESSION: No residual filling of the coiled right MCA aneurysm.').includes('complete'), '"no residual filling" reads as complete occlusion');
  ok(!kinds('IMPRESSION: Coiled right MCA aneurysm with satisfactory occlusion.').includes('complete'), '"satisfactory occlusion" is not taken as complete');
  ok(kinds('IMPRESSION: Coiled right MCA aneurysm without change in residual neck filling.').includes('residual-neck'), '"without change in residual neck" keeps the residual neck (the negation is about change)');
  const h = (t) => { const x = X.report({ text: t, reportId: 'h' }); return PO.readReport(t, x).filter((f) => f.kind !== 'retreat-recommended').every((f) => f.hedged); };
  ok(h('IMPRESSION: Possible small residual neck filling of the coiled right MCA aneurysm.'), '"possible residual neck filling" is hedged');
  const s = PO.examStatus([{ kind: 'complete', hedged: false }, { kind: 'residual-neck', hedged: false }]);
  ok(s.status === 'conflict', 'complete occlusion and residual filling both stated in one exam: conflicting, never complete');
}

console.log('--- Phase 4 audit fixes (ALA4-01 to ALA4-07; expectations from the audit and Selim\'s chosen defaults) ---');
{
  const rd = (t) => { const x = X.report({ text: t, reportId: 'f' }); return PO.readReport(t, x); };
  const kinds = (t) => rd(t).map((f) => f.kind);
  const firm = (t, k) => rd(t).some((f) => f.kind === k && !f.hedged);
  const hedgedK = (t, k) => rd(t).some((f) => f.kind === k && f.hedged);
  // ALA4-01
  ok(!kinds('IMPRESSION: The coiled right MCA aneurysm is not occluded.').includes('complete') && kinds('IMPRESSION: The coiled right MCA aneurysm is not occluded.').includes('incomplete'), 'ALA4-01 "is not occluded" is incomplete, never complete');
  ok(!kinds('IMPRESSION: The coiled right MCA aneurysm was never occluded.').includes('complete'), 'ALA4-01 "was never occluded" is not complete');
  ok(firm('IMPRESSION: The coiled right MCA aneurysm is now occluded.', 'complete'), 'ALA4-01 "is now occluded" is still complete occlusion');
  // ALA4-02
  ok(hedgedK('IMPRESSION: Coiled right MCA aneurysm. Recurrence cannot be excluded.', 'recur') && !firm('IMPRESSION: Coiled right MCA aneurysm. Recurrence cannot be excluded.', 'recur'), 'ALA4-02 "recurrence cannot be excluded" is hedged');
  ok(hedgedK('IMPRESSION: Coiled right MCA aneurysm. Recanalization is possible.', 'recanal'), 'ALA4-02 "recanalization is possible" is hedged');
  ok(hedgedK('IMPRESSION: Coiled right MCA aneurysm. Small residual neck, questionable.', 'residual-neck'), 'ALA4-02 "small residual neck, questionable" is hedged');
  ok(hedgedK('IMPRESSION: Coiled right MCA aneurysm. Residual filling may be present.', 'residual'), 'ALA4-02 "residual filling may be present" is hedged');
  ok(!kinds('IMPRESSION: Coiled right MCA aneurysm. Residual neck filling is not excluded.').includes('complete'), 'ALA4-02 "is not excluded" is a hedge, not complete occlusion');
  ok(firm('IMPRESSION: Coiled right MCA aneurysm. Small residual neck filling.', 'residual-neck'), 'ALA4-02 a plain residual neck stays definite');
  // ALA4-07
  const k7 = kinds('FINDINGS: Prior MRA showed residual neck filling. The coiled right MCA aneurysm is now completely occluded.');
  ok(k7.includes('prior-exam') && k7.includes('complete') && !k7.includes('residual-neck'), 'ALA4-07 "prior MRA showed residual neck filling" is an earlier-exam note; this exam is complete');
  const k7b = kinds('FINDINGS: The residual neck filling seen on the prior MRA has resolved.');
  ok(k7b.includes('resolved') && !k7b.includes('complete') && !k7b.includes('residual-neck'), 'ALA4-07 "has resolved" is a note, not residual and not complete occlusion');
  ok(firm('FINDINGS: Coiled right MCA aneurysm. Residual neck filling, unchanged from the prior MRA.', 'residual-neck'), 'ALA4-07 "unchanged from the prior MRA" is this exam\'s residual');
  ok(firm('FINDINGS: Coiled right MCA aneurysm. The residual neck filling seen on the prior MRA is again noted.', 'residual-neck'), 'ALA4-07 "seen on the prior MRA is again noted" is this exam\'s residual');
}
{ // ALA4-03: "Coiled" in the next sentence is not about the right MCA aneurysm
  const b = build([['SYN4101', '2015-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm. Left MCA bifurcation aneurysm, 5 mm.'], ['SYN4101', '2017-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm. Coiled left MCA bifurcation aneurysm.']]);
  const r = b.an('SYN4101').find((a) => a.location.side === 'R'), l = b.an('SYN4101').find((a) => a.location.side === 'L');
  ok(!r.treatmentSummary || !r.treatmentSummary.type, 'ALA4-03 the untreated right MCA aneurysm is not treated');
  ok(r.observations.every((o) => o.phase === 'pre') && r.pretreatment.comparisons.some((c) => c.comparable && c.toDate === '2017-01-01'), 'ALA4-03 the right MCA aneurysm keeps its 2015 to 2017 comparison');
  ok(l.treatmentSummary && l.treatmentSummary.type === 'coiling', 'ALA4-03 the left MCA aneurysm is coiled');
}
{ // ALA4-04
  for (const [id, t] of [['SYN4102', 'Left MCA bifurcation aneurysm, 5 mm. If treated, endovascular coiling would be favored.'], ['SYN4103', 'Left MCA bifurcation aneurysm, 5 mm, not yet treated.'], ['SYN4104', 'Left MCA bifurcation aneurysm, 5 mm, to be coiled next month.']]) {
    const b = build([[id, '2020-01-01', 'MRA', 'IMPRESSION: Left MCA bifurcation aneurysm, 4 mm.'], [id, '2021-01-01', 'MRA', 'IMPRESSION: ' + t]]);
    const a = b.an(id)[0]; ok(!a.posttreatment && a.observations.every((o) => o.phase === 'pre'), `ALA4-04 "${t.split('. ').pop()}" is not treatment`);
  }
  const b = build([['SYN4105', '2020-01-01', 'MRA', 'IMPRESSION: Left MCA bifurcation aneurysm, 4 mm.'], ['SYN4105', '2021-01-01', 'MRA', 'IMPRESSION: Left MCA bifurcation aneurysm, previously coiled.']]);
  ok(!!b.an('SYN4105')[0].posttreatment, 'ALA4-04 "previously coiled" is still treatment');
}
{ // ALA4-05
  const b = build([['SYN4106', '2015-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm. Left MCA bifurcation aneurysm, 4 mm.'], ['SYN4106', '2016-01-01', 'DSA', 'PROCEDURE: Coil embolization of the right MCA bifurcation aneurysm and the left MCA bifurcation aneurysm.'], ['SYN4106', '2017-01-01', 'CTA', 'IMPRESSION: Coiled right MCA bifurcation aneurysm, complete occlusion. Coiled left MCA bifurcation aneurysm with residual neck filling.']]);
  const as = b.an('SYN4106'); const r = as.find((a) => a.location.side === 'R'), l = as.find((a) => a.location.side === 'L');
  // Review rule (Dec 18): was "both treated on 2016-01-01" (Q3). One procedure sentence that names two aneurysms now goes to review.
  { const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(r.treatmentSummary.firstDate === '' && l.treatmentSummary.firstDate === '' && RV(r) && RV(l), 'ALA4-05 (review rule) a procedure sentence naming both aneurysms dates no treatment and sends both to review'); }
  ok(P(r).categoryKey === 'complete' && P(l).categoryKey === 'residual', 'ALA4-05 each keeps its own result after treatment');
  const b2 = build([['SYN4107', '2015-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 5 mm. Left MCA bifurcation aneurysm, 4 mm.'], ['SYN4107', '2016-01-01', 'DSA', 'PROCEDURE: Coil embolization of bilateral MCA bifurcation aneurysms.'], ['SYN4107', '2017-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 6 mm. Left MCA bifurcation aneurysm, 7 mm.']]);
  // Review rule (Dec 18): was "both treated on 2016-01-01". "Bilateral" now goes to review; the later sizes must still not be compared.
  { const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(b2.an('SYN4107').length === 2 && b2.an('SYN4107').every((a) => RV(a) && !(a.treatmentSummary && a.treatmentSummary.type) && !a.pretreatment.comparisons.some((c) => c.comparable && c.toDate === '2017-01-01')), 'ALA4-05 (review rule) "bilateral MCA aneurysms": both sent to review, and no size after the procedure is compared'); }
}
{ // ALA4-06
  const t = table([['SYN4108', '2016-04-04', 'Diagnostic cerebral angiogram', 'Left MCA', 'Completed'], ['SYN4108', '2016-05-04', 'Lumbar puncture', '', 'Completed'], ['SYN4108', '2016-06-04', 'Embolization of meningioma', 'Left frontal', 'Completed'], ['SYN4108', '2016-07-04', 'Embolization', 'Left MCA', 'Completed'], ['SYN4108', '2016-08-04', 'Embolization', '', 'Completed'], ['SYN4108', '2016-09-04', 'Aneurysm repair', 'Left MCA', 'Completed'], ['SYN4108', '2016-10-04', 'Procedure XYZ', 'Left MCA', 'Completed'], ['SYN4108', '2016-11-04', 'Parent artery occlusion', 'Left ICA', 'Completed'], ['SYN4108', '2016-12-04', 'Coil embolization', 'Left MCA', 'Completed']]);
  const used = t.rows.map((r) => r.used); const rev = t.rows.map((r) => !!r.review);
  ok(eq(used, [false, false, false, true, false, true, false, true, true]), 'ALA4-06 only rows that name an aneurysm treatment are used (angiogram, LP, meningioma, sideless embolization and an unknown name are not)');
  ok(eq(rev, [false, false, false, false, true, false, true, false, false]), 'ALA4-06 embolization with no site and an unknown procedure name are sent to check');
  ok(t.rows[7].type === 'endovascular-other' && t.events.length === 4, 'ALA4-06 parent artery occlusion is an endovascular treatment; 4 events in all');
}

console.log('--- Phase 4 fixes-audit fixes (ALA4F-01 to ALA4F-09; new variants, expectations written before running) ---');
{ const FU = (id, txt) => build([[id, '2018-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 6 mm.'], [id, '2018-02-01', 'DSA', 'PROCEDURE: Coil embolization of the right MCA bifurcation aneurysm.'], [id, '2019-02-01', 'MRA', 'IMPRESSION: Coiled right MCA bifurcation aneurysm. ' + txt]]).an(id)[0];
  for (const [id, t] of [['SYN4301', 'The aneurysm has never been completely occluded.'], ['SYN4302', 'Complete obliteration was not achieved.']]) { const a = FU(id, t); ok(P(a).categoryKey !== 'complete', `ALA4F-01 "${t}" is not complete occlusion`); }
  for (const [id, t] of [['SYN4303', 'Residual neck filling, possibly artifactual.'], ['SYN4304', 'Residual sac filling, which might represent flow artifact.'], ['SYN4305', 'Recanalization is a consideration.']]) { const a = FU(id, t); ok(!['residual', 'recur', 'complete'].includes(P(a).categoryKey) && !P(a).recurrenceEver && a.needsReview.length > 0, `ALA4F-02 "${t}" is hedged: uncertain and sent to review`); }
  { const a = FU('SYN4306', 'Recurrence is not suspected.'); ok(P(a).categoryKey !== 'recur' && !P(a).recurrenceEver, 'ALA4F-02 "recurrence is not suspected" is not recurrence'); }
  { const a = FU('SYN4307', 'As compared with the previous MRA, which showed recurrence, the aneurysm is now completely occluded.'); ok(P(a).categoryKey === 'complete' && !P(a).recurrenceEver, 'ALA4F-08 recurrence on the earlier exam named in an earlier clause is a note; this exam is complete'); }
  { const a = FU('SYN4308', 'The prior CTA demonstrated complete occlusion. There is now a small residual neck.'); ok(P(a).categoryKey === 'residual', 'ALA4F-08 complete occlusion on the earlier exam is a note; this exam has a residual neck'); }
  { const a = FU('SYN4309', 'Residual neck filling, as noted on the prior exam.'); ok(P(a).categoryKey === 'residual', 'ALA4F-09 "as noted on the prior exam" is this exam\'s residual'); }
}
{ const T1 = (id, t) => build([[id, '2020-01-01', 'MRA', 'IMPRESSION: Left MCA bifurcation aneurysm, 4 mm.'], [id, '2021-01-01', 'MRA', 'IMPRESSION: ' + t]]).an(id)[0];
  for (const [id, t] of [['SYN4310', 'Left MCA bifurcation aneurysm, 5 mm, which has not previously been coiled.'], ['SYN4311', 'Left MCA bifurcation aneurysm, 5 mm, never been treated.'], ['SYN4312', 'Left MCA bifurcation aneurysm, 5 mm, which was not coiled.']]) { const a = T1(id, t); ok(!a.treatmentSummary || !a.treatmentSummary.type, `ALA4F-03/04 "${t}" is not treatment`); }
  { const a = T1('SYN4313', 'The left MCA bifurcation aneurysm, which was previously coiled, shows no residual filling.'); ok(!!a.treatmentSummary && !!a.treatmentSummary.type && P(a) && P(a).categoryKey === 'complete', 'ALA4F-04 "which was previously coiled" is treatment, and "no residual filling" is complete'); /* the type stays "not stated": words on the aneurysm itself carry no type, as before */ }
}
{ const b = build([['SYN4314', '2019-01-01', 'CTA', 'IMPRESSION: Left MCA bifurcation aneurysm, 4 mm. Right ICA ophthalmic aneurysm, 3 mm.'], ['SYN4314', '2020-01-01', 'CTA', 'IMPRESSION: Left MCA bifurcation aneurysm, 5 mm, which is adjacent to the clipped right ICA ophthalmic aneurysm.']]);
  const l = b.an('SYN4314').find((a) => a.location.artery === 'MCA'); ok(!l.treatmentSummary || !l.treatmentSummary.type, 'ALA4F-04 "which is adjacent to the clipped right ICA aneurysm" does not treat the left MCA aneurysm'); }
{ const D3 = (id, txt) => build([[id, '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm. Left MCA bifurcation aneurysm, 5 mm. Basilar tip aneurysm, 3 mm.'], [id, '2019-03-01', 'DSA', 'PROCEDURE: ' + txt]]).an(id);
  const side = (as, s) => as.find((a) => a.location.artery === 'MCA' && a.location.side === s), bas = (as) => as.find((a) => a.location.artery !== 'MCA');
  const tx = (a) => !!(a && a.treatmentSummary && a.treatmentSummary.type);
  { const as = D3('SYN4315', 'Clipping of the right MCA bifurcation aneurysm, with the left MCA bifurcation aneurysm to be coiled at a later date.'); /* Review rule (Dec 18): was "right clipped; left not treated" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(side(as, 'R')) && RV(side(as, 'L')) && !tx(side(as, 'R')) && !tx(side(as, 'L')) && !RV(bas(as)), 'ALA4F-05 (review rule) clipping of the right with the left to be coiled later: both named aneurysms sent to review'); }
  { const as = D3('SYN4316', 'Coil embolization of the right MCA bifurcation aneurysm and surveillance of the left MCA bifurcation aneurysm.'); /* Review rule (Dec 18): was "right treated; left not" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(side(as, 'R')) && RV(side(as, 'L')) && !tx(side(as, 'L')) && !tx(side(as, 'R')), 'ALA4F-06 (review rule) "and surveillance of the left": both sent to review, the left never treated'); }
  { const as = D3('SYN4317', 'Coil embolization of the right MCA bifurcation aneurysm, the left MCA bifurcation aneurysm, and the basilar tip aneurysm.'); /* Review rule (Dec 18): was "all three treated" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok([side(as, 'R'), side(as, 'L'), bas(as)].every((a) => RV(a) && !tx(a)), 'ALA4F-06 (review rule) a list of three: each sent to review'); }
}
{ const t = table([['SYN4318', '2016-01-04', 'Carotid angioplasty and stenting', 'Left ICA', 'Completed'], ['SYN4318', '2016-02-04', 'CEA', 'Left ICA', 'Completed'], ['SYN4318', '2016-03-04', 'Stent-assisted coiling of ICA aneurysm', 'Left ICA', 'Completed']]);
  ok(eq(t.rows.map((r) => r.used), [false, false, true]), 'ALA4F-07 carotid stenting and CEA are other procedures; stent-assisted coiling of an aneurysm is used'); }

console.log('--- Phase 4 second fixes-audit fixes (ALA4F2-01 to ALA4F2-11; new variants, expectations written before running) ---');
{ const FU = (id, txt) => build([[id, '2018-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 6 mm.'], [id, '2018-02-01', 'DSA', 'PROCEDURE: Coil embolization of the right MCA bifurcation aneurysm.'], [id, '2019-02-01', 'MRA', 'IMPRESSION: Coiled right MCA bifurcation aneurysm. ' + txt]]).an(id)[0];
  { const a = FU('SYN4401', 'The previous CTA showed a recurrence, which is now larger.'); ok(P(a).categoryKey === 'recur', 'ALA4F2-06 an earlier-exam recurrence followed by ", which is now larger" is this exam\'s recurrence'); }
  { const a = FU('SYN4402', 'The earlier MRA demonstrated a residual neck, the width of which has increased.'); ok(P(a).categoryKey === 'residual', 'ALA4F2-06 ", the width of which has increased" keeps the residual neck as this exam\'s finding'); }
  { const a = FU('SYN4403', 'Residual neck filling as was noted on the prior exam.'); ok(P(a).categoryKey === 'residual', 'ALA4F2-06 "as was noted on the prior exam" is this exam\'s residual'); }
  { const a = FU('SYN4404', 'Recurrence was described on the prior MRA.'); ok(P(a).categoryKey !== 'recur', 'ALA4F2-06 guard: a recurrence written only for the earlier exam is still a note'); }
  { const a = FU('SYN4405', 'Small residual sac filling, most likely artifactual.'); ok(P(a).categoryKey !== 'residual' && a.needsReview.length > 0, 'ALA4F2-07 "most likely artifactual" is hedged: not a firm residual, sent to review'); }
  { const a = FU('SYN4406', 'Residual neck filling, likely susceptibility artifact.'); ok(P(a).categoryKey !== 'residual' && a.needsReview.length > 0, 'ALA4F2-07 "likely susceptibility artifact" is hedged'); }
  { const a = FU('SYN4407', 'Residual neck filling. Coil artifact is noted.'); ok(P(a).categoryKey === 'residual', 'ALA4F2-07 guard: artifact named in another sentence does not hedge the residual'); }
  { const a = FU('SYN4408', 'Not only is the aneurysm completely occluded, but the coil mass is also unchanged.'); ok(P(a).categoryKey === 'complete', 'ALA4F2-10 "Not only is the aneurysm completely occluded" is complete occlusion'); }
  { const a = FU('SYN4409', 'The aneurysm is not completely occluded.'); ok(P(a).categoryKey !== 'complete', 'ALA4F2-10 guard: "not completely occluded" is still not complete'); }
}
{ const T1 = (id, t) => build([[id, '2020-01-01', 'MRA', 'IMPRESSION: Left MCA bifurcation aneurysm, 4 mm.'], [id, '2021-01-01', 'MRA', 'IMPRESSION: ' + t]]).an(id)[0];
  const tx = (a) => !!(a && a.treatmentSummary && a.treatmentSummary.type);
  for (const [id, t] of [['SYN4410', 'Left MCA bifurcation aneurysm, 5 mm, has not been endovascularly treated.'], ['SYN4411', 'Left MCA bifurcation aneurysm, 5 mm, was never surgically repaired.'], ['SYN4412', 'Left MCA bifurcation aneurysm, 5 mm, not formally stented.']]) { const a = T1(id, t); ok(!tx(a), `ALA4F2-04 "${t}" is not treatment`); }
  { const a = T1('SYN4413', 'Left MCA bifurcation aneurysm, which measured 5 mm on the earlier examination performed at the outside hospital and was subsequently clipped.'); ok(tx(a), 'ALA4F2-11 a long ", which" part with no other aneurysm keeps its treatment word'); }
}
{ const b = build([['SYN4414', '2019-01-01', 'CTA', 'IMPRESSION: Left MCA bifurcation aneurysm, 4 mm. Right ICA ophthalmic aneurysm, 3 mm.'], ['SYN4414', '2020-01-01', 'CTA', 'IMPRESSION: Left MCA bifurcation aneurysm, 5 mm, which lies some distance from the right ICA ophthalmic aneurysm that was clipped.']]);
  const l = b.an('SYN4414').find((a) => a.location.artery === 'MCA'); ok(!l.treatmentSummary || !l.treatmentSummary.type, 'ALA4F2-11 guard: a ", which" part that names another, clipped aneurysm does not treat the left MCA aneurysm'); }
{ const b = build([['SYN4420', '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm. Left MCA bifurcation aneurysm, 5 mm.'], ['SYN4420', '2020-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, which was clipped, and left MCA bifurcation aneurysm, 5 mm.']]);
  const as = b.an('SYN4420'); const r = as.find((a) => a.location.side === 'R'), l = as.find((a) => a.location.side === 'L');
  /* Review rule (Dec 18): was "right treated, left not" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(r) && RV(l) && !(l.treatmentSummary && l.treatmentSummary.type), 'ALA4F2-05 (review rule) "which was clipped, and left MCA aneurysm": both sent to review, left never treated'); }
{ const D3 = (id, txt) => build([[id, '2019-01-01', 'CTA', 'IMPRESSION: Right MCA bifurcation aneurysm, 4 mm. Left MCA bifurcation aneurysm, 5 mm. Basilar tip aneurysm, 3 mm.'], [id, '2019-03-01', 'DSA', 'PROCEDURE: ' + txt]]).an(id);
  const side = (as, s) => as.find((a) => a.location.artery === 'MCA' && a.location.side === s), bas = (as) => as.find((a) => a.location.artery !== 'MCA');
  const tx = (a) => !!(a && a.treatmentSummary && a.treatmentSummary.type);
  const revHas = (a, re) => !!a && a.needsReview.some((x) => re.test(typeof x === 'string' ? x : JSON.stringify(x)));
  { const as = D3('SYN4415', 'Clipping of the left MCA bifurcation aneurysm and of the basilar tip aneurysm.'); /* Review rule (Dec 18): was "left and basilar treated, right not" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(side(as, 'L')) && RV(bas(as)) && !RV(side(as, 'R')) && !tx(side(as, 'R')), 'ALA4F2-01 (review rule) "and of the basilar tip aneurysm": left and basilar sent to review, right untouched'); }
  { const as = D3('SYN4416', 'The left MCA bifurcation aneurysm was clipped, but the right MCA bifurcation aneurysm was left untreated.'); /* Review rule (Dec 18): was "only X treated" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(side(as, 'L')) && RV(side(as, 'R')) && !tx(side(as, 'R')) && !RV(bas(as)), 'ALA4F2-02 (review rule) "X was clipped, but Y was left untreated": both sent to review, Y never treated'); }
  { const as = D3('SYN4417', 'The basilar tip aneurysm was coiled, while the right MCA bifurcation aneurysm remains under observation.'); /* Review rule (Dec 18): was "only X treated" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(bas(as)) && RV(side(as, 'R')) && !tx(side(as, 'R')) && !RV(side(as, 'L')), 'ALA4F2-02 (review rule) "X was coiled, while Y remains under observation": both sent to review, Y never treated'); }
  { const as = D3('SYN4418', 'Coil embolization of the left MCA bifurcation aneurysm, the basilar tip aneurysm.'); /* Review rule (Dec 18): was "review text 'cannot be tied'" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(side(as, 'L')) && RV(bas(as)) && !RV(side(as, 'R')), 'ALA4F2-03 (review rule) a comma list with no "and": each named aneurysm sent to review'); }
  { const as = D3('SYN4419', 'Clipping of the left MCA bifurcation aneurysm and the basilar tip aneurysm was not treated.'); /* Review rule (Dec 18): was "X treated with review, Y not" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(side(as, 'L')) && RV(bas(as)) && !tx(bas(as)) && !tx(side(as, 'L')), 'ALA4F2-09 (review rule) "Clipping of X and Y was not treated": both sent to review, neither decided'); }
  { const as = D3('SYN4421', 'Coiling of the right MCA bifurcation aneurysm and the left MCA bifurcation aneurysm.'); /* Review rule (Dec 18): was "both treated" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(side(as, 'R')) && RV(side(as, 'L')) && !RV(bas(as)) && !tx(bas(as)), 'ALA4F2-05 (review rule) "Coiling of X and the Y": both sent to review, the third untouched'); }
  { const as = D3('SYN4422', 'Coil embolization of the right MCA bifurcation aneurysm, and the left MCA bifurcation aneurysm was clipped.'); /* Review rule (Dec 18): was "each its own type" */ const RV = (a) => !!a && a.needsReview.some((x) => /not a clear treatment statement/.test(String(x))); ok(RV(side(as, 'R')) && RV(side(as, 'L')) && !tx(side(as, 'R')) && !tx(side(as, 'L')), 'ALA4F2-02 (review rule) two statements in one sentence: both sent to review'); }
}
{ const t = table([['SYN4423', '2016-01-04', 'Angioplasty for intracranial stenosis', 'Left MCA', 'Completed'], ['SYN4423', '2016-02-04', 'Stenting of ICAD', 'Right ICA', 'Completed'], ['SYN4423', '2016-03-04', 'Stent-assisted coiling of MCA aneurysm', 'Left MCA', 'Completed'], ['SYN4423', '2016-04-04', 'Flow diverter for ICA aneurysm with parent artery stenosis', 'Right ICA', 'Completed']]);
  ok(eq(t.rows.map((r) => r.used), [false, false, true, true]), 'ALA4F2-08 stenosis and ICAD rows are other procedures; rows that name an aneurysm are used'); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
