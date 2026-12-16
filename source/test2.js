const E = require('./engine.js');
const { makeSample, materialize } = require('./sample.js');
const assert = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
// analyte detection
const det = (n) => E.detectAnalyte(n);
assert(det('Vitamin K1') === '', 'vitamin K not potassium');
assert(det('CA 19-9') === '' && det('CA-125') === '' && det('CA 15-3') === '', 'tumour markers not calcium');
assert(det('Calcium, total') === 'ca', 'calcium still found');
assert(det('Sodium, urine random') === '' && E.specimenOf('Sodium, urine random') === 'urine', 'urine sodium separate');
assert(det('CSF glucose') === '' && E.specimenOf('Glucose, CSF') === 'CSF', 'CSF glucose separate');
assert(det('Glucose, POC') === 'glucose', 'POC glucose is blood');
assert(det('Creatinine, urine') === '' && det('CREATININE, SERUM') === 'creat', 'creatinine specimens');
assert(det('Bilirubin, direct') === '' && det('Bilirubin, total') === 'bili', 'direct bilirubin separate');
assert(det('POTASSIUM') === 'k' && det('K') === 'k', 'potassium found');
// dates
assert(E.fmtDate(E.parseDate('03/04/2024', 'dmy')) === '2024-04-03', 'day/month order');
assert(E.fmtDate(E.parseDate('03/04/2024', 'mdy')) === '2024-03-04', 'month/day order');
assert(E.detectDateOrder(['13/02/2024', '01/02/2024']).order === 'dmy', 'detects day/month');
// scrubber
const sc = E.scrubText('Called to Dr Smith at 555-0142, MRN 12345678, j.doe@x.org');
assert(!/Smith|0142|12345678|doe/.test(sc), 'scrubber: ' + sc);
// full run on the sample
const s = makeSample();
const lab = materialize(s.Labs), anc = materialize(s.Radiology), demo = materialize(s.Demographics);
const map = E.guessColumns(lab[0], ['mrn', 'lab', 'value', 'unit', 'range', 'date']);
const amap = E.guessColumns(anc[0], ['mrn', 'adate', 'alabel']);
const dmap = E.guessColumns(demo[0], ['mrn', 'dob', 'age', 'sex']);
assert(dmap.dob === 1 && dmap.sex === 2 && dmap.age === -1, 'demographics columns guessed ' + JSON.stringify(dmap));
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const base = { labRows: lab, labHeader: 0, labMap: map, anchorMode: 'sheet', anchorRows: anc, anchorHeader: 0, anchorMap: { mrn: amap.mrn, date: amap.adate, label: amap.alabel }, multi: 'each', before: 7, after: 1, pick: 'nearest', prefer: 'before', calendar: true, random: rnd };
const R = E.run(base);
const byRow = (r) => R.recs.filter((x) => x.mrn === s.Labs.find(() => false));
const find = (pred) => R.recs.filter(pred);
// Dec 16 2026, Labs fix 5 (approved by Selim): repeats are exact only. 88 umol/L is 0.9955 mg/dL, not exactly 1.0 mg/dL,
// so the two rows at the same time are no longer merged; both are kept and flagged as two different values at one time.
const twin = find((r) => r.flags.some((f) => /same result as row .* in another unit/.test(f)));
assert(twin.length === 0, 'two units that differ after conversion (88 umol/L vs 1.0 mg/dL) are not merged as a repeat');
const pair = find((r) => r.labOrig === 'CREATININE, SERUM' && r.flags.some((f) => /same time as row .* with a different value/.test(f)));
assert(pair.length === 2, 'the 88 umol/L and 1.0 mg/dL rows are both kept and flagged as same-time different values');
const bad = find((r) => r.refBad);
assert(bad.length === 1 && /looks like µmol\/L/.test(bad[0].flags.join()) && bad[0].abn === '', 'range contradiction caught: ' + (bad[0] && bad[0].flags.join('; ')));
const cr88 = find((r) => r.rawValue === 88 && /umol/.test(r.rawUnit));
assert(cr88.every((r) => !r.refBad), 'correct µmol/L range not flagged');
// nearest pick: brute force check
let mism = 0;
for (const m of R.matched) {
  if (m.value == null) continue;
  const cands = R.recs.filter((r) => !r.excluded && r.mrn === m.mrn && r.lab === m.lab).map((r) => ({ r, d: Math.round((Math.floor(r.date / E.DAY) - Math.floor(m.anchor.date / E.DAY))) })).filter((x) => x.d >= -7 && x.d <= 1);
  const best = Math.min(...cands.map((x) => Math.abs(x.d)));
  if (Math.abs(m.days) !== best) mism++;
}
assert(mism === 0, 'nearest pick matches brute force over ' + R.matched.filter((m) => m.value != null).length + ' rows');
// de-identified tables have no MRN, no free text
const RD = E.run({ ...base, deid: { on: true, prefix: 'S', digits: 4, shift: true, shiftMax: 30 } });
const TD = E.tables(RD, { methods: E.methodsText(RD) });
const blob = JSON.stringify(TD.map((x) => x.rows.map((r) => r.filter((c) => !(c && typeof c === 'object')))));
assert(!/9900\d{4}/.test(blob), 'no MRN in de-identified tables');
assert(!/Smith|0142|Hemolyzed|See comment/.test(blob), 'no free text in de-identified tables');
// reuse a key: same IDs and shifts for old MRNs, new ones numbered after
const oldKey = RD.key.slice(0, 20).map((k) => ({ mrn: k.mrn, id: k.id, shift: k.shift }));
seed = 99;
const RK = E.run({ ...base, deid: { on: true, prefix: 'S', digits: 4, shift: true, shiftMax: 30, key: oldKey } });
const kmap = Object.fromEntries(RK.key.map((k) => [k.mrn, k]));
assert(oldKey.every((k) => kmap[k.mrn].id === k.id && kmap[k.mrn].shift === k.shift), 'earlier key IDs and shifts reused');
const maxOld = Math.max(...oldKey.map((k) => +k.id.slice(1)));
assert(RK.key.filter((k) => k.status === 'new in this run').every((k) => +k.id.slice(1) > maxOld), 'new IDs numbered after the earlier ones');
assert(new Set(RK.key.map((k) => k.id)).size === RK.key.length, 'IDs unique');
// per-lab window
const RW = E.run({ ...base, labWin: { Platelets: { before: 30, after: 30 } } });
assert(RW.stats.Platelets.hit >= R.stats.Platelets.hit && RW.winOf('Platelets').before === 30 && RW.winOf('Hemoglobin').before === 7, 'per-lab window applied');
// several anchor types
const anc2 = anc.map((r, i) => (i ? [...r, typeof r[amap.adate] === 'number' ? r[amap.adate] + 30 : ''] : [...r, 'Second scan']));
const RM = E.run({ ...base, anchorRows: anc2, anchorMap: { mrn: amap.mrn, dates: [{ col: amap.adate, name: 'MRI Date' }, { col: anc2[0].length - 1, name: 'Second scan' }], label: amap.alabel } });
const types = new Set(RM.anchors.map((a) => a.type));
assert(types.has('MRI Date') && types.has('Second scan') && RM.anchors.length > R.anchors.length, 'two anchor types in one run: ' + RM.anchors.length);
// extra measures and eGFR
const RX = E.run({ ...base, before: 1, after: 0, extra: { on: true, days: 7 }, egfr: true, demo: { rows: demo, header: 0, map: dmap } });
const m26 = String(99000100 + 26 * 7);
const w26 = RX.wide.find((w) => w.id === m26);
assert(w26 && w26.cells.Creatinine.aki >= 1, 'creatinine rise staged: ' + JSON.stringify(w26 && w26.cells.Creatinine));
const m27 = String(99000100 + 27 * 7);
const w27 = RX.wide.find((w) => w.id === m27);
assert(w27 && w27.cells.Platelets.pltFall >= 50, 'platelet fall found: ' + JSON.stringify(w27 && w27.cells.Platelets));
assert(RX.labs.includes(E.EGFR_NAME) && RX.egfr.made > 0 && RX.egfr.young >= 1 && RX.egfr.noSex >= 1 && RX.egfr.noDemo >= 1, 'eGFR calculated: ' + JSON.stringify(RX.egfr));
const eg = RX.recs.filter((r) => r.lab === E.EGFR_NAME);
assert(eg.every((r) => r.num > 0 && r.num < 200), 'eGFR values sensible');
// coverage and methods
const cov = E.coverage(R, 30);
assert(cov.Platelets.length === 31 && cov.Platelets[30] >= cov.Platelets[0] && cov.Platelets.every((v, i, a) => !i || v >= a[i - 1]), 'coverage curve rises');
const mt = E.methodsText(RX, { anchorWord: 'anticoagulant start date', date: '2026-12-15' });
assert(/CKD-EPI/.test(mt) && /KDIGO/.test(mt) && /calendar days/.test(mt), 'methods text written');
console.log('\n' + mt + '\n');
// conflict options
const RC = E.run({ ...base, conflict: 'first' });
assert(RC.recs.some((r) => r.sameTime) && !RC.recs.some((r) => r.excluded === 'same-time conflict'), 'same-time conflict: both rows kept for matching, flagged');
const RBl = E.run({ ...base, conflict: 'blank' });
assert(RBl.missing.na === RC.missing.na + RBl.nConf, 'same-time conflict: "blank" leaves the picked cell empty (' + RBl.nConf + ')');
// v3: units, ranges, duplicates, windows, missing data
const RU = E.resolveUnit;
const A = (id) => E.ANALYTES.find((a) => a.id === id);
const uc = [['micrograms per deciliter', 'b12', null], ['mg per dl', 'glucose', 'mg/dL'], ['MG/DL', 'glucose', 'mg/dL'], ['mg/dll', 'creat', 'mg/dL'], ['umol/L', 'creat', 'µmol/L'], ['μmol/l', 'creat', 'µmol/L'], ['micromol/L', 'creat', 'µmol/L'], ['10 3/ul', 'platelets', '10^3/µL'], ['thou/cu mm', 'platelets', '10^3/µL'], ['x10^9/L', 'platelets', '10^9/L'], ['mEq/L', 'na', 'mEq/L'], ['meq/l', 'k', 'mEq/L']];
for (const [raw, id, want] of uc) { if (!A(id)) continue; const r = RU(raw, A(id)); if (want) assert(r.unit === want, `unit "${raw}" read as ${r.unit} (${r.how})`); }
const labsAll = {}; for (const r of lab.slice(1)) { const n = String(r[map.lab]).trim(); if (!labsAll[n]) { const a = E.detectAnalyte(n); labsAll[n] = { include: !!a && !E.specimenOf(n), analyte: a, out: '' }; } }
const B3 = { labRows: lab, labHeader: 0, labMap: map, labs: labsAll, anchorMode: 'sheet', anchorRows: anc, anchorHeader: 0, anchorMap: { mrn: amap.mrn, dates: [{ col: amap.adate, name: 'MRI Date' }] }, multi: 'first', before: 90, after: 90, pick: 'nearest', plausibility: true, dateOrder: 'mdy' };
const R3 = E.run(B3);
assert(R3.recs.some((r) => r.copyOf) && !R3.recs.some((r) => r.excluded === 'duplicate'), 'anchor mode: repeats marked but not removed before matching');
assert(R3.wide.length === new Set(R3.anchors.map((a) => a.mrn)).size, 'multi first: one row per patient (' + R3.wide.length + ')');
const bigV = R3.recs.filter((r) => r.excluded === "outside range"); assert(bigV.length >= 3, "default ranges drop impossible values: " + bigV.map((r) => r.rawValue).join(', '));
const pltName = Object.keys(labsAll).find((n) => /^platelet/i.test(n));
const ROwn = E.run({ ...B3, labs: { ...labsAll, [pltName]: { ...labsAll[pltName], max: 200 } } });
assert(ROwn.recs.filter((r) => r.rawLab === pltName || r.labOrig === pltName).every((r) => r.excluded || r.num <= 200) && ROwn.rangeUsed && ROwn.ownRange, 'own range overrides the default');
// nearest pick is unaffected by keeping repeats: brute force
let bf = 0, bfBad = 0;
for (const w of R3.wide) for (const l of R3.labs) { const c = w.cells[l]; const an = R3.anchors.find((a) => R3.pid(a.mrn) === w.id); if (!an) continue; const cand = R3.recs.filter((r) => r.mrn === an.mrn && r.lab === l && !r.excluded && r.date != null).map((r) => Math.round((Math.floor(r.date / E.DAY) * E.DAY - Math.floor(an.date / E.DAY) * E.DAY) / E.DAY)).filter((d) => d >= -90 && d <= 90); bf++; if (!!cand.length !== !!(c && c.n > 0)) bfBad++; else if (cand.length && Math.min(...cand.map(Math.abs)) !== Math.abs(c.days)) bfBad++; }
assert(!bfBad, `nearest within ±90 matches brute force (${bf} cells)`);
const Rb = E.run({ ...B3, before: 90, after: 0 }), Ra = E.run({ ...B3, before: 0, after: 90 });
assert(Rb.matched.every((m) => m.days == null || m.days <= 0) && Ra.matched.every((m) => m.days == null || m.days >= 0), 'before-only and after-only windows');
assert(R3.missing.per.every((p) => Object.values(p.why).reduce((a, b) => a + b, 0) === p.na) && R3.missing.na === R3.missing.per.reduce((a, p) => a + p.na, 0), 'missing-data reasons add up');
const RCl = E.run({ ...B3, anchorMode: 'none', dup: { exact: true } });
assert(RCl.recs.some((r) => r.excluded === 'duplicate'), 'clean mode: duplicate tool removes exact repeats');
const RCd = E.run({ ...B3, anchorMode: 'none', dup: { exact: true, perDay: true, keep: 'last' } });
const kept = RCd.recs.filter((r) => !r.excluded && r.date != null); const keyd = new Set(kept.map((r) => r.mrn + '|' + r.lab + '|' + Math.floor(r.date / E.DAY)));
assert(keyd.size === kept.length, 'clean mode: one result per patient, lab and day');
const RH = E.run({ ...base, censored: 'half' });
assert(RH.recs.some((r) => r.qual === '<' && r.num === 0.1), 'censored < set to half');
// tables shape
const T = E.tables(RX, { methods: mt });
console.log(T.map((t) => `${t.name}: ${t.rows.length} rows x ${t.head.length}`).join('\n'));
// speed
const big = [lab[0]];
for (let i = 0; i < 200000; i++) big.push(lab[1 + (i % (lab.length - 1))].map((c, j) => (j === 0 && c ? String(+c + (i % 5000) * 1000) : c)));
const bigA = [anc[0]]; for (let i = 0; i < 5000; i++) bigA.push(anc[1 + (i % 32)].map((c, j) => (j === 0 ? String(+c + i * 1000) : c)));
let t0 = Date.now();
const RB = E.run({ ...base, labRows: big, anchorRows: bigA, extra: { on: true, days: 7 } });
const t1 = Date.now(); E.tables(RB); E.coverage(RB, 60);
console.log(`200k rows x 5000 anchors: run ${t1 - t0} ms, tables+coverage ${Date.now() - t1} ms`);
