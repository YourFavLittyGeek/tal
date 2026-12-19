// ALA Phase 5 audit fixes: tests for the 7 problems in docs/ala/PHASE5_INDEPENDENT_AUDIT.md (P5-1 to P5-7) and the 4 low items (P5-8 to P5-11),
// and the 5 low gaps L1 to L5 of docs/ala/PHASE5_LOW_FIXES_AUDIT.md.
// The cases follow the auditor's scenarios and probes (docs/ala/phase5/audit/scenarios.js, probes.js), on the same
// made-up rows (SYN patient numbers, invented report text). Expected values were written from the audit findings,
// not copied from the program's output. Run from source/app: node ala/t_ala_p5fix.js
const crypto = require('crypto');
require('../core.js');
const ING = require('./ingest.js'), COH = require('./cohort.js'), X = require('./extract.js'), VAL = require('./validate_input.js');
const PT = require('./pretreat.js'), REV = require('./review.js'), ST = require('./stats.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const J = JSON.stringify;
let tick = 0; const now = () => new Date(Date.UTC(2026, 11, 18, 5, 0, tick++)).toISOString();

function build(rows, name) {
  const aoa = [['MRN', 'Exam Date', 'Modality', 'Report']].concat(rows);
  const book = { order: ['S'], sheets: { S: { rows: aoa, offset: 0 } } };
  const file = { name: name || 'SYN-p5fix.xlsx', size: 1, sha256: crypto.createHash('sha256').update(J(aoa)).digest('hex') };
  const srcs = ING.sourcesFromBook(book, file);
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = ING.guessMapping(s.cols, s.rows); include[s.sourceId] = true; }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: {}, today: Date.UTC(2026, 11, 17) });
  if (!res.ok) throw new Error('import failed');
  const found = VAL.check(res.reports), cohort = COH.build(res.reports);
  const quality = VAL.summary(srcs, include, res.reports, cohort, found);
  const extraction = X.cohort(res.reports);
  const longit = PT.run(cohort, extraction, { events: [] });
  return { reports: res.reports, found, cohort, quality, extraction, longit, longitMachine: longit, procedures: { sources: [], rows: [], events: [] }, files: [file] };
}
const rerun = (B, store) => { const rv = REV.engineReviews(store); B.longit = rv.length ? PT.run(B.cohort, B.extraction, { events: [], reviews: rv }) : B.longitMachine; return B.longit; };
const ans = (LG, mrn) => LG.patients.find((p) => p.mrn === mrn).aneurysms;
const sha = (o) => crypto.createHash('sha256').update(J([o.decisions, o.audit])).digest('hex');

const ROWS = [
  ['SYN-A', '2022-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation.'],
  ['SYN-A', '2023-01-10', 'CTA', 'The left MCA bifurcation aneurysm has enlarged, now measuring 6 mm.'],
  ['SYN-A', '2024-06-10', 'CTA', 'Status post coil embolization of the left MCA bifurcation aneurysm on 2024-03-01.'],
  ['SYN-A', '2024-09-10', 'CTA', 'The coiled left MCA bifurcation aneurysm is completely occluded.'],
  ['SYN-B', '2022-02-01', 'CTA', 'There is a 4 mm aneurysm of the left MCA bifurcation. There is also a 3 mm aneurysm of the right posterior communicating artery.'],
  ['SYN-B', '2023-02-01', 'CTA', 'The 4 mm left MCA bifurcation aneurysm is unchanged. The 3 mm right posterior communicating artery aneurysm is unchanged.'],
  ['SYN-C', '2023-03-01', 'MRA', 'There is a 7 mm aneurysm of the basilar tip.'],
  ['SYN-D', '2022-04-01', 'CTA', 'There is a 5 mm aneurysm of the right ICA ophthalmic segment.'],
  ['SYN-D', '2024-04-01', 'CTA', 'Status post coiling of the right ICA ophthalmic segment aneurysm.'],
  ['SYN-D', '2024-10-01', 'CTA', 'Small residual neck filling of the coiled right ICA ophthalmic segment aneurysm.'],
  ['SYN-E', '2023-05-01', 'CTA', 'No intracranial aneurysm.'],
  ['SYN-G', '2022-07-01', 'CTA', 'There is a 6 mm aneurysm of the right MCA bifurcation.'],
  ['SYN-G', '2023-07-01', 'MRA', 'There is a 7 mm aneurysm of the right MCA bifurcation.'],
  ['SYN-H', '2022-08-01', 'CTA', 'There is a 4 mm aneurysm of the left ICA terminus.'],
  ['SYN-H', '2023-08-01', 'CTA', 'There is a 4 mm aneurysm of the left anterior cerebral artery A1 segment.'],
];
const B = build(ROWS); const info = { files: B.files, now };
const machineSnap = J(B.longitMachine);
const an = (m, i) => ans(B.longitMachine, m)[i || 0];
const tgt = (a) => ({ type: 'aneurysm', anchor: REV.anchorOf(a) });
const M = (a) => REV.aneurysmMachine(a);
const store = (ini) => { const s = REV.create({ now }); REV.setReviewer(s, ini || 'AB'); return s; };
const val = (s, a, mrn, field, value, reason) => REV.decide(s, { kind: 'value', field, target: tgt(a), value, reason, machineValue: M(a)[field], mrn, context: { label: a.label, nPreExams: M(a).nPreExams } });
const link = (s, mrn, x, y, value, reason) => REV.decide(s, { kind: 'link', field: 'link', target: { a: x.obsId, b: y.obsId }, value, reason: reason == null ? 'checked' : reason, machineValue: value === 'same' ? 'different' : 'same', mrn });
const unique = (st) => { const ids = st.decisions.map((d) => d.decisionId); return new Set(ids).size === ids.length; };

console.log('--- P5-1: decision numbers stay unique after a session is loaded ---');
{
  const s = store(); val(s, an('SYN-A'), 'SYN-A', 'treatmentType', 'Stent-assisted coiling', 'note'); val(s, an('SYN-D'), 'SYN-D', 'treatmentDate', '2024-01-15', 'log');
  const L1 = REV.fromSession(REV.toSession(s, info), info); REV.setReviewer(L1.store, 'EF');
  const nd = val(L1.store, an('SYN-C'), 'SYN-C', 'side', 'midline', 'basilar is midline').decision;
  ok(L1.ok && L1.warnings.length === 0 && unique(L1.store), 'a decision added after loading gets a new number (auditor S06)');
  ok(!s.decisions.some((d) => d.decisionId === nd.decisionId), 'the new number is not one already used in the file');
  // a skipped decision in the file still reserves its number
  const s5 = store(); for (const m of ['SYN-A', 'SYN-C', 'SYN-G']) val(s5, an(m), m, 'location', 'loc ' + m, 'r');
  const o5 = JSON.parse(REV.toSession(s5, info)); o5.decisions[1].value = ''; const T5 = REV.fromSession(J(o5), info);
  REV.setReviewer(T5.store, 'GH'); const n5 = val(T5.store, an('SYN-D'), 'SYN-D', 'location', 'loc D', 'r').decision;
  ok(T5.skipped.length === 1 && unique(T5.store) && n5.decisionId !== o5.decisions[1].decisionId && n5.decisionId !== o5.decisions[2].decisionId, 'a decision skipped on load keeps its number reserved (auditor S11)');
  REV.withdraw(T5.store, n5.decisionId, 'test');
  ok(REV.find(T5.store, 'value', 'location', tgt(an('SYN-G'))) !== null, 'withdrawing the new decision leaves the older SYN-G decision in force (auditor S12)');
  // a decision removed from the file: its number is still known from the audit trail
  const s9 = store(); ['SYN-A', 'SYN-B', 'SYN-H'].forEach((m) => val(s9, an(m), m, 'location', 'x ' + m, 'r'));
  const o9 = JSON.parse(REV.toSession(s9, info)); const removed = o9.decisions.splice(1, 1)[0]; o9.checksum = sha(o9);
  const T9 = REV.fromSession(J(o9), info); REV.setReviewer(T9.store, 'CD'); const n9 = val(T9.store, an('SYN-B', 1), 'SYN-B', 'location', 'y', 'r').decision;
  ok(unique(T9.store) && n9.decisionId !== removed.decisionId, 'a decision removed from the file does not cause a repeated number (auditor P09)');
  ok(T9.warnings.some((w) => /not in the file|no decision|missing/i.test(w)), 'the removed decision is named in a warning on load');
}

console.log('--- P5-2: making the file is not the same as saving it ---');
{
  const s = store(); val(s, an('SYN-C'), 'SYN-C', 'side', 'midline', 'basilar');
  ok(REV.unsaved(s), 'a new decision is unsaved');
  REV.toSession(s, info);
  ok(REV.unsaved(s), 'building the session file alone leaves the review unsaved');
  const f = REV.saveFailed(s, 'Save cancelled.');
  ok(f.ok && REV.unsaved(s) && s.audit[s.audit.length - 1].action === 'session-save-not-done', 'a cancelled save is logged as not done and the review stays unsaved');
  ok(!REV.markSaved(s).ok && REV.unsaved(s), 'after a failed save there is nothing to mark as saved');
  REV.toSession(s, info); ok(REV.markSaved(s).ok && !REV.unsaved(s), 'a save that went through clears the unsaved flag');
  val(s, an('SYN-A'), 'SYN-A', 'side', 'right', 'x'); ok(REV.unsaved(s), 'a decision after the save makes the review unsaved again');
  const s2 = store(); val(s2, an('SYN-C'), 'SYN-C', 'side', 'midline', 'b'); REV.toSession(s2, info);
  val(s2, an('SYN-A'), 'SYN-A', 'side', 'right', 'x'); REV.markSaved(s2);
  ok(REV.unsaved(s2), 'a decision made while the file was being saved stays unsaved (the file does not hold it)');
}

console.log('--- P5-3: confirming treatment with no reason ---');
{
  const s = store(); const c = an('SYN-C'), a = an('SYN-A');
  ok(!/^treatment found/.test(String(M(c).treatment)) && /^treatment found/.test(String(M(a).treatment)), 'made-up data: the software finds treatment for SYN-A and not for SYN-C');
  ok(!val(s, c, 'SYN-C', 'treatment', 'confirmed', '').ok, 'confirming treatment of SYN-C with no reason is refused (auditor R06)');
  ok(!val(s, an('SYN-B', 0), 'SYN-B', 'treatment', 'confirmed', '').ok, 'confirming treatment of SYN-B with no reason is refused (auditor P07)');
  ok(val(s, a, 'SYN-A', 'treatment', 'confirmed', '').ok, 'confirming treatment that the software found needs no reason');
  ok(val(s, c, 'SYN-C', 'identification', 'confirmed', '').ok, 'confirming an identification the software gives needs no reason (auditor R05)');
  ok(val(s, c, 'SYN-C', 'treatment', 'confirmed', 'clinic note: coiled').ok, 'with a reason the confirmation is accepted');
  ok(REV.agreesWith('value', 'treatment', 'confirmed', 'treatment found (date known)') && !REV.agreesWith('value', 'treatment', 'confirmed', 'no treatment found'), 'agreesWith: treatment agrees only with a found treatment');
  // a reasonless confirmation saved on other data (where it agreed) is a conflict here, not counted
  const d = { decisionId: 'Dzz-1', key: `value|treatment|${REV.targetKey('value', tgt(c))}`, kind: 'value', field: 'treatment', target: tgt(c), value: 'confirmed', machineValue: 'treatment found (date known)', reason: '', reviewer: 'AB', at: now(), mrn: 'SYN-C', context: {} };
  const r = REV.resolve({ decisions: [d], audit: [], reviewer: 'AB', seq: 1, savedSeq: 0, sessionId: 'Sx' }, B.longit, B);
  const keyC = `SYN-C|${c.aneurysmId}`;
  ok(r.aneurysms.get(keyC).fields.treatment.source !== 'reviewed' && r.conflicts.some((x) => J(x).includes('Dzz-1')), 'a reasonless confirmation that no longer agrees with the software is listed as a conflict and not used');
}

console.log('--- P5-4: merging aneurysms from the same report ---');
{
  const s = store(); const b0 = an('SYN-B', 0), b1 = an('SYN-B', 1);
  const r = link(s, 'SYN-B', b0.observations[0], b1.observations[0], 'same', 'one aneurysm described twice');
  ok(!r.ok && /same report/.test(r.error) && s.decisions.length === 0, 'a merge of two aneurysms from the same report is refused with the reason (auditor P04, D08)');
  // across exams the merge works and two value decisions then conflict (auditor P05b)
  const h0 = an('SYN-H', 0), h1 = an('SYN-H', 1);
  ok(ans(B.longitMachine, 'SYN-H').length === 2, 'made-up data: the software keeps SYN-H ICA terminus and A1 apart');
  ok(link(s, 'SYN-H', h0.observations[0], h1.observations[0], 'same').ok, 'a merge across two exams is accepted');
  val(s, h0, 'SYN-H', 'side', 'left', 'r1'); val(s, h1, 'SYN-H', 'side', 'right', 'r2');
  rerun(B, s); const D = ST.dashboard(B, s);
  ok(ans(B.longit, 'SYN-H').length === 1 && D.review.conflicts === 1 && D.review.notApplied === 0, 'after the merge: one aneurysm, the two side decisions conflict, no merge listed as without effect');
  // a merge that the analysis did not apply is listed, not counted silently
  const rs = REV.resolve(s, B.longitMachine, B);
  ok(rs.notApplied.length === 1 && rs.notApplied[0].decision.kind === 'link' && /no effect/.test(rs.notApplied[0].why), 'checked against a result where the two stay apart, the merge is listed as having no effect');
  B.longit = B.longitMachine;
}

console.log('--- P5-5: one separation gives two aneurysms, not one per exam ---');
{
  const s = store(); const o = an('SYN-A').observations;
  ok(link(s, 'SYN-A', o[0], o[1], 'different').ok, 'separating SYN-A exam 1 from exam 2 is accepted');
  rerun(B, s); const As = ans(B.longit, 'SYN-A');
  ok(As.length === 2, `one separation gives 2 aneurysms (auditor P06): got ${As.length}`);
  const second = As.find((a) => a.observations.some((x) => x.obsId === o[1].obsId));
  ok(second && J(second.observations.map((x) => x.obsId)) === J(o.slice(1).map((x) => x.obsId)), 'exams 2 to 4 stay together as the second aneurysm');
  ok(second && second.observations.slice(1).every((x) => (x.linkFlags || []).includes('follows_reviewer_split')), 'the later exams that followed the separation are flagged so a reviewer can see why');
  ok(/^treatment found/.test(String(M(second).treatment)) && M(As.find((a) => a !== second)).nPreExams === 1, 'the treatment stays with the later part; exam 1 alone has one exam');
  const D = ST.dashboard(B, s);
  ok(D.reviewed.aneurysms === 9 && D.machine.aneurysms === 8 && Object.values(D.reviewed.pre).reduce((x, y) => x + y, 0) === D.reviewed.aneurysms, `one more aneurysm after review and the counts add up (auditor D10): ${D.reviewed.aneurysms} vs ${D.machine.aneurysms}`);
  ok(J(B.longitMachine) === machineSnap && !ans(B.longitMachine, 'SYN-A')[0].observations.some((x) => (x.linkFlags || []).includes('follows_reviewer_split')), 'the software result is unchanged');
  B.longit = B.longitMachine;
}

console.log('--- P5-6: audit entries edited by hand in a session file ---');
{
  const s = store();
  val(s, an('SYN-A'), 'SYN-A', 'treatmentType', 'Stent-assisted coiling', 'procedure note says stent');
  val(s, an('SYN-D'), 'SYN-D', 'treatmentDate', '2024-01-15', 'procedure log');
  const wd = val(s, an('SYN-G'), 'SYN-G', 'side', 'left', 'x').decision; REV.withdraw(s, wd.decisionId, 'mistake');
  const file = REV.toSession(s, info);
  const L1 = REV.fromSession(file, info);
  ok(L1.ok && L1.warnings.length === 0 && L1.skipped.length === 0 && L1.notHonoured.length === 0, 'an untouched file loads with no warning');
  ok(REV.find(L1.store, 'value', 'side', tgt(an('SYN-G'))) === null && REV.find(L1.store, 'value', 'treatmentDate', tgt(an('SYN-D'))) !== null, 'its withdrawal is kept and its other decisions are in force');
  // forged withdrawal, checksum not fixed (auditor S08)
  const o2 = JSON.parse(file); const dD = o2.decisions[1];
  o2.audit.push({ seq: 999, at: now(), action: 'withdraw', decisionId: dD.decisionId, reviewer: 'ZZ', reason: 'forged' });
  const T2 = REV.fromSession(J(o2), info);
  ok(T2.ok && REV.find(T2.store, 'value', 'treatmentDate', tgt(an('SYN-D'))) !== null && T2.notHonoured.length === 1, 'a withdrawal added by hand is not used; the decision stays in force (auditor S08)');
  ok(T2.warnings.some((w) => /checksum/.test(w)) && T2.warnings.some((w) => /withdrawal/.test(w)), 'the checksum warning and a warning naming the withdrawal both show');
  // forged withdrawal, checksum recomputed (auditor P02)
  const o3 = JSON.parse(file); o3.audit.push({ seq: 999, at: now(), action: 'withdraw', decisionId: o3.decisions[0].decisionId, reviewer: 'ZZ', reason: 'forged' }); o3.checksum = sha(o3);
  const T3 = REV.fromSession(J(o3), info);
  ok(T3.ok && T3.warnings.length >= 1 && REV.find(T3.store, 'value', 'treatmentType', tgt(an('SYN-A'))) !== null, 'with the checksum recomputed, the added withdrawal is still not used and a warning shows (auditor P02)');
  // deleted withdrawal (auditor S09)
  const o4 = JSON.parse(file); o4.audit = o4.audit.filter((e) => e.action !== 'withdraw'); const T4 = REV.fromSession(J(o4), info);
  ok(T4.ok && T4.warnings.length >= 2, `deleting a withdrawal from the file shows warnings (gap in entry numbers, checksum): ${T4.warnings.length}`);
  // decision added by hand with no audit entry (auditor P03)
  const o5 = JSON.parse(REV.toSession(store(), info)); const b = an('SYN-B', 0);
  o5.decisions.push({ decisionId: 'Dforged-1', kind: 'value', field: 'treatment', target: tgt(b), value: 'confirmed', machineValue: 'treatment found (date known)', reason: '', reviewer: 'QQ', at: now(), mrn: 'SYN-B', context: {} }); o5.checksum = sha(o5);
  const T5 = REV.fromSession(J(o5), info); rerun(B, T5.store); const D5 = ST.dashboard(B, T5.store); B.longit = B.longitMachine;
  ok(T5.ok && T5.skipped.length === 1 && D5.reviewed.patientsTreated === D5.machine.patientsTreated, 'a decision added by hand with no matching audit entry is not used and not counted (auditor P03)');
  // a decision whose recorded reviewer was changed no longer matches its audit entry
  const o6 = JSON.parse(file); o6.decisions[0].reviewer = 'QQ'; o6.checksum = sha(o6); const T6 = REV.fromSession(J(o6), info);
  ok(T6.ok && T6.skipped.some((x) => x.decisionId === o6.decisions[0].decisionId), 'a decision whose reviewer was changed in the file is not used');
  // the audit trail is kept whole, with a session-loaded entry
  ok(L1.store.audit.length === s.audit.length + 1 && L1.store.audit[L1.store.audit.length - 1].action === 'session-loaded', 'the loaded audit trail keeps every entry and adds "session-loaded"');
}

console.log('--- P5-7: a replaced decision does not come back ---');
{
  const s = store(); const b0 = an('SYN-B', 0);
  val(s, b0, 'SYN-B', 'side', 'right', 'first'); val(s, b0, 'SYN-B', 'side', 'bilateral', 'corrected');
  const o = JSON.parse(REV.toSession(s, info)); o.decisions[1].reason = ''; o.decisions[1].value = 'nonsense';
  const T = REV.fromSession(J(o), info);
  ok(T.ok && REV.find(T.store, 'value', 'side', tgt(b0)) === null, 'when the newest decision is unusable, the one it replaced is not put back (auditor S10)');
  ok(T.skipped.length === 2 && T.skipped.some((x) => /replaced/.test(x.why)), 'both are listed as not used, the earlier one because it was replaced');
  const s2 = store(); const b1 = an('SYN-B', 1);
  val(s2, b1, 'SYN-B', 'location', 'left ICA', 'first read'); val(s2, b1, 'SYN-B', 'location', 'right PCOM origin', 'corrected');
  const o2 = JSON.parse(REV.toSession(s2, info)); o2.decisions[1].reviewer = ''; o2.checksum = sha(o2);
  const T2 = REV.fromSession(J(o2), info); const f = REV.find(T2.store, 'value', 'location', tgt(b1));
  ok(T2.ok && !(f && f.value === 'left ICA'), 'with the checksum recomputed, the replaced "left ICA" is still not put back (auditor P08)');
  // a removed newest decision: the earlier one stays replaced too
  const o3 = JSON.parse(REV.toSession(s2, info)); o3.decisions.splice(1, 1); o3.checksum = sha(o3);
  const T3 = REV.fromSession(J(o3), info);
  ok(T3.ok && REV.find(T3.store, 'value', 'location', tgt(b1)) === null, 'when the newest decision is removed from the file, the replaced one is not put back');
}

console.log('--- P5-8: a decision that names another patient is not used ---');
{
  const a = an('SYN-A');
  const s = store(); const r = val(s, a, 'SYN-Z', 'treatmentType', 'Stent-assisted coiling', 'from the file');
  const R = REV.resolve(s, B.longitMachine, B); const F = R.aneurysms.get(`SYN-A|${a.aneurysmId}`);
  ok(r.ok !== false && F && F.fields.treatmentType.source !== 'reviewed', 'a treatment type decision that names SYN-Z is not applied to SYN-A (auditor S15)');
  ok(R.notApplied.some((x) => /SYN-Z/.test(x.why) && /SYN-A/.test(x.why)), 'it is listed as not used, naming both patients');
  const s2 = store(); val(s2, a, 'SYN-A', 'treatmentType', 'Stent-assisted coiling', 'checked');
  const F2 = REV.resolve(s2, B.longitMachine, B).aneurysms.get(`SYN-A|${a.aneurysmId}`);
  ok(F2.fields.treatmentType.source === 'reviewed', 'the same decision naming SYN-A is applied');
  const b0 = an('SYN-B', 0), b1 = an('SYN-B', 1);
  const s3 = store(); link(s3, 'SYN-Z', b0.observations[0], b1.observations[1], 'same', 'from the file');
  ok(REV.engineReviews(s3, B).length === 0, 'a merge decision that names another patient is not given to the analysis');
  ok(REV.resolve(s3, B.longitMachine, B).notApplied.some((x) => /SYN-Z/.test(x.why)), 'and it is listed as not used');
  const s4 = store(); link(s4, 'SYN-B', b0.observations[0], b1.observations[1], 'same', 'checked');
  ok(REV.engineReviews(s4, B).length === 1, 'the same merge decision naming SYN-B is given to the analysis');
}

console.log('--- P5-9: a reviewed treatment date and "incomplete information" ---');
{
  const d = an('SYN-D');
  const s = store(); val(s, d, 'SYN-D', 'treatmentDate', '2024-03-15', 'procedure log');
  const R = REV.resolve(s, B.longitMachine, B); const eff = R.aneurysms.get(`SYN-D|${d.aneurysmId}`);
  ok(eff.fields.treatmentDate.source === 'reviewed' && eff.fields.treatmentDate.effective === '2024-03-15', 'the reviewed date is used as the effective treatment date');
  // with the other gaps closed by hand, the unknown date is the only gap left: the reviewed date closes it
  const clean = Object.assign({}, d, { observations: d.observations.map((o) => Object.assign({}, o, { phase: o.phase === 'uncertain' ? 'pre' : o.phase })), posttreatment: Object.assign({}, d.posttreatment || {}, { followups: [{}] }) });
  const effPre = { fields: Object.assign({}, eff.fields, { pretreatCategory: { source: 'reviewed', effective: 'No documented interval change' } }) };
  const effNoDate = { fields: Object.assign({}, effPre.fields) }; delete effNoDate.fields.treatmentDate;
  ok(ST.anValues(clean, effNoDate).incomplete === true, 'without the reviewed date, the unknown date still counts as incomplete');
  ok(ST.anValues(clean, effPre).incomplete === false, 'with the reviewed date, the unknown date no longer counts (auditor D07)');
  const effUnknown = { fields: Object.assign({}, effPre.fields, { treatmentDate: { source: 'reviewed', effective: 'unknown' } }) };
  ok(ST.anValues(clean, effUnknown).incomplete === true, 'a reviewed "unknown" date counts as incomplete');
  const D = ST.dashboard(Object.assign({}, B, { longit: B.longitMachine }), s); const row = D.cohort.find((c) => c.key === 'patientsIncomplete');
  ok(/does not re-run/.test(row.def), 'the incomplete row says a reviewed date does not re-run which exams count as before treatment');
}

console.log('--- P5-10: review values that cannot count are flagged as not used ---');
{
  const b0 = an('SYN-B', 0); const k = `SYN-B|${b0.aneurysmId}`;
  const s = store(); const r = val(s, b0, 'SYN-B', 'postStatus', REV.FIELDS['value|postStatus'].choices[0], 'checked');
  const R = REV.resolve(s, B.longitMachine, B);
  ok(r.ok !== false && R.conflicts.some((c) => /no treatment found or confirmed/.test(c.why)), 'a status after treatment on an untreated aneurysm is a conflict (auditor D14)');
  ok(R.aneurysms.get(k).fields.postStatus.source !== 'reviewed', 'and the status is not used');
  const s1 = store(); val(s1, b0, 'SYN-B', 'treatmentDate', '2023-05-01', 'log');
  ok(REV.resolve(s1, B.longitMachine, B).conflicts.some((c) => /no treatment found/.test(c.why)), 'a treatment date on an untreated aneurysm is a conflict');
  const s2 = store(); val(s2, b0, 'SYN-B', 'treatment', 'confirmed', 'clinic note'); val(s2, b0, 'SYN-B', 'postStatus', REV.FIELDS['value|postStatus'].choices[0], 'checked');
  const R2 = REV.resolve(s2, B.longitMachine, B);
  ok(R2.aneurysms.get(k).fields.postStatus.source === 'reviewed' && !R2.conflicts.some((c) => /no treatment found/.test(c.why)), 'once the treatment is confirmed, the status is used');
  const s3 = store(); val(s3, b0, 'SYN-B', 'growth', 'confirmed', 'looked bigger');
  const R3 = REV.resolve(s3, B.longitMachine, B);
  ok(R3.conflicts.some((c) => /not an enlargement/.test(c.why)) && R3.aneurysms.get(k).fields.growth.source !== 'reviewed', 'growth confirmed while the category is no change is a conflict and not used (auditor D15)');
  const s4 = store(); val(s4, b0, 'SYN-B', 'growth', 'confirmed', 'looked bigger'); val(s4, b0, 'SYN-B', 'pretreatCategory', 'Possible interval enlargement', 'remeasured');
  const R4 = REV.resolve(s4, B.longitMachine, B);
  ok(R4.aneurysms.get(k).fields.growth.source === 'reviewed' && !R4.conflicts.some((c) => /not an enlargement/.test(c.why)), 'with the category changed to an enlargement, the confirmation is used');
  const a = an('SYN-A'); const s5 = store(); val(s5, a, 'SYN-A', 'growth', 'confirmed', 'agree');
  ok(!REV.resolve(s5, B.longitMachine, B).conflicts.length, 'confirming growth where the category is an enlargement gives no conflict');
}

console.log('--- P5-11: the dashboard says which decisions re-run the analysis ---');
{
  const a = an('SYN-A'); const s = store(); val(s, a, 'SYN-A', 'treatment', 'rejected', 'not treated');
  const D = ST.dashboard(Object.assign({}, B, { longit: B.longitMachine }), s);
  const row = D.pre.find((p) => p.label === 'Possible interval enlargement');
  ok(row && /does not re-run this category/.test(row.def) && /re-run the analysis/.test(row.def), 'each category row says which decisions re-run it and that a reviewed treatment does not (auditor D06)');
  ok(D.pre.every((p) => /does not re-run/.test(p.def)), 'every category row carries the note');
}

console.log('--- Low gaps L1 to L5 (docs/ala/PHASE5_LOW_FIXES_AUDIT.md) ---');
{
  const res = (st) => REV.resolve(st, B.longitMachine, B);
  const fieldsOf = (R, m, a) => R.aneurysms.get(`${m}|${a.aneurysmId}`).fields;
  // L1: a size decision on a measurement is checked against the measurement's patient
  const a = an('SYN-A'); const x = B.extraction.byId.get(a.observations[0].obsId.split(':')[0]); const m = x.measurements[0];
  const sz = (st, mrn) => REV.decide(st, { kind: 'value', field: 'size', target: { type: 'measurement', measId: m.measId }, value: [9], reason: 'remeasured', machineValue: m.valuesMm, mrn, context: {} });
  const s1 = store(); sz(s1, 'SYN-Z'); const R1 = res(s1);
  ok(!R1.measurements.has(m.measId) && R1.notApplied.length === 1 && /names patient SYN-Z/.test(R1.notApplied[0].why) && /measurement belongs to patient SYN-A/.test(R1.notApplied[0].why), 'L1: a size decision naming SYN-Z on a SYN-A measurement is listed as not used (auditor A1)');
  const s1b = store(); sz(s1b, 'SYN-A'); const R1b = res(s1b);
  ok(R1b.measurements.has(m.measId) && !R1b.notApplied.length, 'L1: the same decision naming SYN-A is used');
  // L2: a loaded decision with no MRN is not used
  const s2 = store(); val(s2, a, 'SYN-A', 'treatmentType', 'Stent-assisted coiling', 'note');
  const f2 = JSON.parse(REV.toSession(s2, info)); delete f2.decisions[0].mrn; for (const e of f2.audit) if (e.decisionId === f2.decisions[0].decisionId) delete e.mrn; f2.checksum = sha(f2);
  const L2 = REV.fromSession(J(f2), info);
  ok(L2.ok && L2.skipped.length === 1 && /names no patient/.test(L2.skipped[0].why) && fieldsOf(res(L2.store), 'SYN-A', a).treatmentType.source === 'machine', 'L2: a decision whose MRN was removed from the file (checksum recomputed) is listed as not used and not applied (auditor A2)');
  const f2b = JSON.parse(REV.toSession(s2, info)); f2b.decisions[0].mrn = 'SYN-C'; f2b.checksum = sha(f2b);
  const L2b = REV.fromSession(J(f2b), info);
  ok(L2b.ok && L2b.skipped.length === 1 && /does not match its entry/.test(L2b.skipped[0].why), 'L2: a decision whose MRN was changed in the file but not in its audit entry is not used');
  const L2c = REV.fromSession(REV.toSession(s2, info), info);
  ok(L2c.ok && !L2c.skipped.length && fieldsOf(res(L2c.store), 'SYN-A', a).treatmentType.source === 'reviewed', 'L2: an unchanged file still loads its decision');
  // L3: a reviewer-confirmed treatment with no follow-up analysis is incomplete, with or without a reviewed date
  const b0 = an('SYN-B', 0);
  const s3 = store(); val(s3, b0, 'SYN-B', 'treatment', 'confirmed', 'clinic letter'); val(s3, b0, 'SYN-B', 'treatmentDate', '2023-06-01', 'clinic letter');
  const v3 = ST.anValues(b0, res(s3).aneurysms.get(`SYN-B|${b0.aneurysmId}`));
  ok(v3.tx && v3.incomplete && !b0.posttreatment, 'L3: SYN-B treatment confirmed by review with a reviewed date has no follow-up analysis, so it is incomplete (auditor B1)');
  const D0 = ST.dashboard(Object.assign({}, B, { longit: B.longitMachine }), store()); const D3 = ST.dashboard(Object.assign({}, B, { longit: B.longitMachine }), s3);
  const inc = (D) => D.cohort.find((c) => c.key === 'patientsIncomplete');
  ok(inc(D3).machine === inc(D0).machine && inc(D3).reviewed === inc(D0).reviewed + 1, 'L3: the after-review incomplete count rises by one and the software count is unchanged');
  // L4: a reviewed date earlier than an exam that describes the aneurysm untreated is used with a warning
  const d = an('SYN-D');
  const s4 = store(); val(s4, d, 'SYN-D', 'treatmentDate', '2021-01-01', 'typo'); const R4 = res(s4);
  ok(fieldsOf(R4, 'SYN-D', d).treatmentDate.source === 'reviewed' && R4.warnings.length === 1 && R4.warnings[0].field === 'treatmentDate' && R4.warnings[0].dates.join() === '2022-04-01' && !R4.conflicts.length, 'L4: SYN-D reviewed date 2021-01-01, before its untreated exam of 2022-04-01, is used with a warning (auditor B3)');
  const s4b = store(); val(s4b, d, 'SYN-D', 'treatmentDate', '2023-01-15', 'procedure log'); const R4b = res(s4b);
  ok(fieldsOf(R4b, 'SYN-D', d).treatmentDate.source === 'reviewed' && !R4b.warnings.length, 'L4: a reviewed date after the untreated exam and before the first treated one has no warning');
  const s4c = store(); val(s4c, d, 'SYN-D', 'treatmentDate', 'unknown', 'no record'); ok(!res(s4c).warnings.length, 'L4: a reviewed "unknown" date has no warning');
  ok(ST.dashboard(Object.assign({}, B, { longit: B.longitMachine }), s4).review.warnings === 1, 'L4: the dashboard counts the value used with a warning');
  // L5: growth rejected while the category is an enlargement is listed as not used
  const s5 = store(); val(s5, a, 'SYN-A', 'growth', 'rejected', 'measurement error'); const R5 = res(s5);
  const D5 = ST.dashboard(Object.assign({}, B, { longit: B.longitMachine }), s5);
  ok(R5.conflicts.length === 1 && R5.conflicts[0].field === 'growth' && /still "Possible interval enlargement"/.test(R5.conflicts[0].why) && fieldsOf(R5, 'SYN-A', a).growth.source === 'machine' && D5.growth.rejected === 0, 'L5: SYN-A growth rejected while its category is "Possible interval enlargement" is listed as not used and not counted as rejected (auditor C1)');
  const s5b = store(); val(s5b, a, 'SYN-A', 'pretreatCategory', 'Indeterminate', 'size not comparable'); val(s5b, a, 'SYN-A', 'growth', 'rejected', 'measurement error'); const R5b = res(s5b);
  ok(!R5b.conflicts.length && fieldsOf(R5b, 'SYN-A', a).growth.source === 'reviewed' && ST.dashboard(Object.assign({}, B, { longit: B.longitMachine }), s5b).growth.rejected === 1, 'L5: after the category is reviewed away from enlargement, the rejection is used and counted');
}

console.log('--- the software result and source text ---');
ok(J(B.longitMachine) === machineSnap, 'no decision in this file changed the software result');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
