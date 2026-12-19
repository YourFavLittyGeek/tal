// Labs lab-name and unit review (Dec 18 2026): engine and pipeline tests.
// Node, no browser. Made-up data only: every ID, date and value below is invented. Run: node t_labunits.js (exit code 1 on any failure).
// Software checks only; they do not validate any clinical definition.
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js');
const E = require('./engine.js');
const XW = require('./xlsxw.js');
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, tol = 1e-6) => a != null && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const H = ['MRN', 'Test', 'Result', 'Unit', 'Date'];
const MAP = { mrn: 0, lab: 1, value: 2, unit: 3, range: -1, date: 4 };
const AN = (id) => E.ANALYTES.find((a) => a.id === id);
const hgb = AN('hgb');
const sheet = (T, name) => T.find((s) => s.name === name);
const rows = [H,
  ['A1', 'Hemoglobin', 13, 'g/dL', '2024-01-01'],
  ['A2', 'Hb', 12, 'gm/dl', '2024-01-02'],
  ['A3', 'Hgb external', 135, 'g/L', '2024-01-03'],
  ['A4', 'Hemoglobin', 12000, 'mg/dL', '2024-01-04'],
  ['A5', 'Hemoglobin', 11, '', '2024-01-05'],
  ['A6', 'Hb%', 40, '%', '2024-01-06'],
  ['A7', 'MCV', 90, 'fL', '2024-01-07'],
  ['A8', 'Hemoglobin', 14, 'g/dk', '2024-01-08'],
];
const labs = () => ({ Hemoglobin: { include: true, analyte: 'hgb', out: '' }, Hb: { include: true, analyte: 'hgb', out: '' }, 'Hgb external': { include: true, analyte: 'hgb', out: '' },
  'Hb%': { include: false, analyte: '', out: '' }, MCV: { include: false, analyte: 'mcv', out: '' } });
const go = (x) => E.run({ labRows: rows, labHeader: 0, labMap: MAP, labs: labs(), unitReview: true, nameReview: true, anchorMode: 'none', plausibility: true, dateOrder: 'auto', censored: 'keep',
  dup: { exact: true, perDay: false, keep: 'first' }, random: () => 0.5, ...x });
const CH = { Hemoglobin: { units: { 'g/dL': 'default', 'g/L': 'convert', 'mg/dL': 'exclude', '': 'default' } } };

/* ---------- A. unit groups and conversion sources ---------- */
let g = E.unitGroup('gm/dl', hgb);
ok(g.key === 'g/dL', 'A "gm/dl" is grouped with g/dL for hemoglobin');
g = E.unitGroup('g/L', hgb);
ok(g.key === 'g/L' && g.convert && near(g.convert.example(135), 13.5) && /sundhed|Labcorp|LabCorp|Merck|definition/i.test(g.convert.src), 'A g/L hemoglobin offers convert, 135 g/L -> 13.5 g/dL, with a named source');
g = E.unitGroup('', hgb);
ok(g.key === '', 'A a blank unit has its own group');
g = E.unitGroup('g/dk', hgb);
ok(g.key.startsWith('~') && !g.isDefault, 'A an unknown spelling "g/dk" is its own group, not merged silently');
// Dec 18 2026 round 2 (Selim: "TAL didn't offer to convert them"): units of the same kind convert exactly by the metric prefixes
let gm = E.unitGroup('mg/dL', hgb);
ok(gm.convert && near(gm.convert.example(12000), 12) && /metric prefixes/.test(gm.convert.src), 'A mg/dL hemoglobin now offers an exact conversion: 12000 mg/dL -> 12 g/dL');
ok(E.unitGroup('mg/mL', hgb).convert && near(E.unitGroup('mg/mL', hgb).convert.example(120), 12), 'A mg/mL hemoglobin: 120 mg/mL -> 12 g/dL');
ok(E.unitGroup('gm%', hgb).key === 'g/dL' && E.unitGroup('g/dL (calc)', hgb).key === 'g/dL', 'A "gm%" and "g/dL (calc)" are read as g/dL');
const crp = AN('crp');
ok(E.unitGroup('nmol/L', crp).convert == null, 'A a mass lab in an amount unit (CRP in nmol/L) has no conversion: it needs a molar mass with a source');
ok(near(E.prefixFactor('pg/mL', 'ng/mL'), 0.001) && near(E.prefixFactor('µmol/L', 'mmol/L'), 0.001) && near(E.prefixFactor('/µL', '10^9/L'), 0.001) && E.prefixFactor('mg/dL', 'mmol/L') == null, 'A metric prefix factors: pg/mL to ng/mL, µmol/L to mmol/L, /µL to 10^9/L; never mass to amount');
const bnp = AN('bnp');
if (bnp) ok(E.convInfo(bnp, 'pmol/L') == null && !(E.unitGroup('pmol/L', bnp).convert), 'A BNP pmol/L is not offered: no factor with a published source');
let missingSrc = 0;
for (const [k, v] of Object.entries(E.CONV_SRC)) { if (!v || !String(v).trim()) missingSrc++; }
ok(Object.keys(E.CONV_SRC).length > 40 && missingSrc === 0, `A every one of ${Object.keys(E.CONV_SRC).length} listed conversions has a source`);
// every factor the review offers comes from CONV_SRC
let unsourced = [];
for (const a of E.ANALYTES) for (const u of Object.keys(a.conv || {})) { const ci = E.convInfo(a, u); const gg = E.unitGroup(u, a); if (gg.convert && !ci) unsourced.push(a.id + '|' + u); }
ok(unsourced.length === 0, 'A no conversion is offered without a listed source' + (unsourced.length ? ': ' + unsourced.join(', ') : ''));
// spot checks against published factors
const chk = [['glucose', 'mmol/L', 5.5, 99.1, 0.5], ['creat', 'µmol/L', 88.4, 1.0, 0.01], ['chol', 'mmol/L', 5.0, 193.3, 0.5], ['tg', 'mmol/L', 1.7, 150.6, 0.6], ['ca', 'mmol/L', 2.5, 10.0, 0.05], ['alb', 'g/L', 40, 4.0, 0.001], ['bun', 'mmol/L', 7.1, 19.9, 0.1]];
for (const [id, u, x, want, tol] of chk) { const a = AN(id); const ci = a && E.convInfo(a, u); ok(ci && Math.abs(ci.example ? ci.example(x) - want : x * ci.factor - want) <= tol, `A ${id}: ${x} ${u} -> about ${want} ${a ? a.unit : ''}`); }

/* ---------- B. run with name and unit choices ---------- */
let r = go({ unitChoices: CH });
const by = (m) => r.recs.find((x) => x.mrn === m);
ok(!by('A1').excluded && by('A1').num === 13 && by('A1').unit === 'g/dL', 'B g/dL kept as is');
ok(!by('A2').excluded && by('A2').num === 12, 'B gm/dl kept (same unit, other spelling)');
ok(!by('A3').excluded && near(by('A3').num, 13.5) && by('A3').unit === 'g/dL', 'B g/L converted by choice: 135 -> 13.5 g/dL');
ok(by('A3').factorSrc && by('A3').factorSrc.length > 3, 'B the converted row carries its factor source');
ok(by('A4').excluded && /left out by your choice/.test(by('A4').reason || by('A4').unitStatus || ''), 'B mg/dL left out by choice, with the reason');
ok(!by('A5').excluded && by('A5').status === E.ST_REV, 'B blank unit kept as the standard unit by choice is marked for review');
ok(by('A8').excluded, 'B an unknown unit with no choice is left out (never guessed)');
ok(!r.recs.some((x) => x.mrn === 'A6' && !x.excluded) && !r.recs.some((x) => x.mrn === 'A7' && !x.excluded), 'B Hb% and MCV (names left out) are not in the clean rows');
const uc = r.unitChoices || [];
ok(uc.some((c) => c.unit === 'g/L' && c.action === 'convert' && c.rows === 1 && c.factor && c.source), 'B unit choice log: g/L converted, 1 row, factor and source');
ok(uc.some((c) => c.unit === 'mg/dL' && c.action === 'exclude' && c.rows === 1), 'B unit choice log: mg/dL left out, 1 row');

/* ---------- C. workbook: clean by default ---------- */
let T = E.tables(r, { methods: E.methodsText(r, {}) });
const det = sheet(T, 'Clean rows detail');
ok(det && !sheet(T, 'All rows cleaned'), 'C default workbook has "Clean rows detail", not "All rows cleaned"');
const stCol = det.head.indexOf('Status');
ok(det.rows.length === 4 && det.rows.every((x) => !/^Excluded|^No/.test(String(x[stCol] ?? ''))), 'C detail sheet holds only the 4 kept rows');
const ln = sheet(T, 'Lab names');
ok(ln && ln.rows.length === 5 && ln.rows.some((x) => x[0] === 'Hb%' && /Left out/.test(x.join(' '))) && ln.rows.some((x) => x[0] === 'MCV' && /Left out/.test(x.join(' '))), 'C Lab names sheet lists all 5 names, Hb% and MCV left out');
const us = sheet(T, 'Unit choices');
ok(us && us.rows.length >= 4 && us.head.some((h) => /source/i.test(h)), 'C Unit choices sheet lists each unit with a source column');
const rv = sheet(T, 'Review summary').rows.map((x) => x.join(' | ')).join('\n');
ok(/left out by lab name/i.test(rv) && /Rows saved in this workbook \| 4 /.test(rv), 'C Review summary counts rows left out by name and says 4 rows saved');
const dH = det.head;
ok(dH[dH.length - 1] === 'Conversion source' && det.rows.some((x) => String(x[dH.length - 1] || '').length > 3), 'C Clean rows detail ends with a Conversion source column, filled for the converted row');
const meth = E.methodsText(r, {});
ok(/1 result was converted/.test(meth) && /Unit choices and Conversion factors sheets/.test(meth) && /every test name in the export was reviewed; 2 results under 2 names .* were excluded/.test(meth), 'C methods text describes the name review (2 results, plural) and the 1 conversion (singular)');
T = E.tables(r, { keepLeftOut: true });
ok(sheet(T, 'All rows cleaned') && sheet(T, 'All rows cleaned').rows.length > 4, 'C keepLeftOut saves every row in "All rows cleaned"');
r = go({ unitChoices: CH, keepLeftOut: true });
ok(sheet(E.tables(r), 'All rows cleaned'), 'C keepLeftOut set on the run is used by tables()');

/* ---------- D. no choice made, and unknown labs ---------- */
r = go({ unitChoices: { Hemoglobin: { units: { 'g/dL': 'default' } } } });
ok(r.recs.find((x) => x.mrn === 'A3').excluded && /no unit choice/.test(r.recs.find((x) => x.mrn === 'A3').unitStatus || ''), 'D a unit with no choice is left out with "no unit choice made"');
const kUnk = E.unitGroup('g/dk', hgb).key;
r = go({ unitChoices: { Hemoglobin: { units: { [kUnk]: 'convert', 'g/dL': 'default', 'mg/dL': 'convert' } } } });
ok(r.recs.find((x) => x.mrn === 'A8').excluded && /conversion not available/.test(r.recs.find((x) => x.mrn === 'A8').unitStatus || ''), 'D convert chosen where no conversion exists: left out, "conversion not available"');
ok(!r.recs.find((x) => x.mrn === 'A4').excluded && near(r.recs.find((x) => x.mrn === 'A4').num, 12) && /metric prefixes/.test(r.recs.find((x) => x.mrn === 'A4').factorSrc), 'D mg/dL converted by choice: 12000 mg/dL -> 12 g/dL, with its source');
const urows = [H, ['B1', 'Zonulin', 5, 'ng/mL', '2024-02-01'], ['B2', 'Zonulin', 6, 'NG/ML', '2024-02-02'], ['B3', 'Zonulin', 7, 'pg/mL', '2024-02-03']];
const k1 = E.unitGroup('ng/mL', null).key, k3 = E.unitGroup('pg/mL', null).key;
ok(E.unitGroup('NG/ML', null).key === k1, 'D unknown lab: "ng/mL" and "NG/ML" are one group');
r = E.run({ labRows: urows, labHeader: 0, labMap: MAP, labs: { Zonulin: { include: true, analyte: '', out: '' } }, unitReview: true, nameReview: true, anchorMode: 'none', dateOrder: 'auto', censored: 'keep', dup: { exact: true }, random: () => 0.5,
  unitChoices: { Zonulin: { units: { [k1]: 'default', [k3]: 'exclude' }, defaultUnit: 'ng/mL' } } });
ok(r.recs.filter((x) => !x.excluded).length === 2 && r.recs.find((x) => x.mrn === 'B3').excluded, 'D unknown lab: chosen standard unit kept, other unit left out');

/* ---------- E. without the review, nothing changes ---------- */
r = E.run({ labRows: rows, labHeader: 0, labMap: MAP, labs: labs(), anchorMode: 'none', dateOrder: 'auto', censored: 'keep', dup: { exact: true }, random: () => 0.5 });
ok(!r.recs.find((x) => x.mrn === 'A3').excluded && near(r.recs.find((x) => x.mrn === 'A3').num, 13.5), 'E with no review the old automatic path still converts g/L');
ok(!(r.unitChoices || []).length, 'E with no review there is no unit choice log');

/* ---------- G. round 2 (Selim, Dec 18 2026): no blank rows, plausibility limits, MRN coverage, window coverage ---------- */
{
  const lr = [H, ['A1', 'Hemoglobin', 13, 'g/dL', '2024-01-01'], ['A1', 'Hemoglobin', 13, 'g/dL', '2024-01-01'], ['A1', 'Hemoglobin', 12, 'g/dL', '2024-03-01'], ['A1', 'Hemoglobin', 99, 'g/dL', '2024-01-03'],
    ['A1', 'Hemoglobin', 13000, 'mg/dL', '2024-01-06'], ['A2', 'Hemoglobin', '', 'g/dL', '2024-01-02'], ['A2', 'Hemoglobin', 'pending', 'g/dL', '2024-01-02'], ['A3', 'Hemoglobin', 11, 'g/dL', '2023-01-01'],
    ['A9', 'Hemoglobin', 10, 'g/dL', '2024-01-01'], ['A5', 'Hemoglobin', 0.2, 'g/dL', '2024-01-05']];
  const an = [['MRN', 'MRI date'], ['A1', '2024-01-05'], ['A2', '2024-01-05'], ['A3', '2024-01-05'], ['A4', '2024-01-05'], ['A5', '2024-01-05']];
  const cfgA = (x) => ({ labRows: lr, labHeader: 0, labMap: MAP, labs: { Hemoglobin: { include: true, analyte: 'hgb' } }, unitReview: true, nameReview: true, unitChoices: { Hemoglobin: { units: { 'g/dL': 'default', 'mg/dL': 'convert' } } },
    anchorMode: 'sheet', anchorRows: an, anchorHeader: 0, anchorMap: { mrn: 0, dates: [{ col: 1, name: 'MRI date' }], label: -1 }, before: 30, after: 30, pick: 'nearest', multi: 'first', plausibility: true, dateOrder: 'auto', censored: 'keep', dup: { exact: true }, random: () => 0.5, ...x });
  const rA = E.run(cfgA());
  let TA = E.tables(rA, {});
  const one = sheet(TA, 'One row per patient'), mv = sheet(TA, 'Matched values');
  ok(one.rows.length === 1 && one.rows[0][0] === 'A1' && mv.rows.length === 1 && mv.rows.every((x) => x[4] !== '' && x[4] != null), 'G the saved one-row and matched sheets hold only anchors with a value (A1); A2 to A5 are not saved');
  const rs = sheet(TA, 'Review summary').rows.find((x) => /Anchor rows with no value/.test(x[0]));
  ok(rs && rs[1] === 4 && /not saved; see MRN coverage/.test(rs[0]), 'G the Review summary counts the 4 anchor rows with no value, not saved');
  TA = E.tables(rA, { keepLeftOut: true });
  ok(sheet(TA, 'One row per patient').rows.length === 5, 'G with "save the left-out rows" on, all 5 anchor rows are saved');
  TA = E.tables(rA, {});
  const mc = sheet(TA, 'MRN coverage');
  const rowOf = (m) => mc.rows.find((x) => x[0] === m);
  ok(mc && mc.rows.length === 6 && mc.rows.slice(0, 5).map((x) => x[0]).join() === 'A1,A2,A3,A4,A5' && rowOf('A9')[1] === 'No', 'G MRN coverage lists the 5 anchor MRNs in file order, then A9 (lab file only)');
  ok(rowOf('A1').slice(3).join() === 'Yes,4,3,2', 'G A1: 4 unique non-blank results in the lab file (the exact repeat counted once), 3 after cleaning, 2 inside the window');
  ok(rowOf('A2').slice(3).join() === 'Yes,1,0,0' && rowOf('A4').slice(3).join() === 'No,0,0,0' && rowOf('A3').slice(3).join() === 'Yes,1,1,0', 'G A2: only a text result; A4: not in the lab file; A3: a clean result outside the window');
  ok(rA.mrnCov.nAnchorMrn === 5 && rA.mrnCov.notInLab === 1 && rA.mrnCov.labOnly === 1 && rA.mrnCov.tot.Hemoglobin.anyWin === 1, 'G MRN coverage totals: 5 anchor MRNs, 1 not in the lab file, 1 lab-only MRN, 1 with a result in the window');
  const wc = sheet(TA, 'Window coverage');
  const wrow = (lbl) => wc.rows.find((x) => x[0] === lbl);
  ok(wrow('0 days each side')[1] === 0 && wrow('1 day each side')[1] === 1 && wrow('365 days each side')[1] === 1 && /^Your window: 30 days before, 30 after$/.test(wc.rows[wc.rows.length - 1][0]) && wc.rows[wc.rows.length - 1][1] === 1, 'G window coverage: 0 at 0 days, 1 at 1 day (A1); A3 (369 days away) not even at 365; your window last');
  const pl = sheet(TA, 'Plausibility limits');
  ok(pl && pl.rows.length === 1 && pl.rows[0][2] === 1 && pl.rows[0][3] === 25 && pl.rows[0][4] === 'Yes' && pl.rows[0][6] === 1 && pl.rows[0][7] === 1 && pl.rows[0][8] === 2, 'G plausibility sheet: 1 to 25 g/dL used, 1 row below (0.2) and 1 above (99), 2 removed');
  const rOff = E.run(cfgA({ plausibility: false }));
  const plOff = sheet(E.tables(rOff, {}), 'Plausibility limits');
  ok(plOff.rows[0][4] === 'No (built-in limits off)' && plOff.rows[0][8] === 0, 'G with built-in limits off, the sheet says so and nothing is removed');
  const plC = sheet(E.tables(go({ unitChoices: CH }), {}), 'Plausibility limits');
  ok(plC && plC.rows[0][4] === 'Yes', 'G the plausibility sheet is also saved when cleaning only');
}

/* ---------- H. Dec 18 2026: blank values removed first (Selim), and more units (his "Go ahead") ---------- */
{
  const hr = [H, ['B1', 'Hemoglobin', 13, 'g/dL', '2024-01-01'], ['B2', 'Hemoglobin', '', 'g/dL', '2024-01-02'], ['B3', 'Hemoglobin', '  ', '', '2024-01-03'], ['B4', 'MCV', '', 'fL', '2024-01-04'], ['B5', 'Hemoglobin', 'pending', 'g/dL', '2024-01-05']];
  const rB = E.run({ labRows: hr, labHeader: 0, labMap: MAP, labs: { Hemoglobin: { include: true, analyte: 'hgb' }, MCV: { include: false, analyte: 'mcv' } }, unitReview: true, nameReview: true, unitChoices: { Hemoglobin: { units: { 'g/dL': 'default' } } }, anchorMode: 'none', dateOrder: 'auto', dup: { exact: true }, random: () => 0.5 });
  ok(rB.blankVal === 3 && rB.recs.length === 2 && !rB.recs.some((x) => ['B2', 'B3', 'B4'].includes(x.mrn)), 'H 3 rows with a blank value are removed first: they never reach any step');
  ok(!rB.recs.some((x) => x.unitStatus === 'missing unit') && !rB.droppedLabs.MCV, 'H a blank value with a blank unit is not counted as a missing unit, and a blank MCV row is not counted under names left out');
  ok(rB.recs.find((x) => x.mrn === 'B5').excluded === 'non-numeric', 'H a text result ("pending") is not blank: it is still left out as non-numeric, later');
  const rsB = sheet(E.tables(rB, {}), 'Review summary').rows;
  ok(rsB[0][0] === 'Rows with a blank value, removed first (not in the counts below)' && rsB[0][1] === 3 && rsB.find((x) => x[0] === 'Rows imported')[1] === 2, 'H the Review summary shows the 3 blank-value rows first, and Rows imported counts the other 2');
  ok(/blank result value \(3\) were removed first/.test(E.methodsText(rB, {})), 'H the methods text says blank values were removed first');
  // units
  const nu = (u) => E.normUnit(u);
  ok(nu('mIU/mL') === 'U/L' && nu('mU/mL') === 'U/L' && nu('IU/mL') === 'kU/L' && nu('U/mL') === 'kU/L' && nu('µIU/mL') === 'mU/L', 'H mIU/mL and mU/mL read as U/L (same number); IU/mL and U/mL as kU/L; µIU/mL as mU/L');
  ok(nu('mOsm/kg H2O') === 'mOsm/kg' && nu('mm Hg') === 'mmHg' && nu('kPa') === 'kPa' && nu('mg/24 hr') === 'mg/24h' && nu('g/day') === 'g/24h' && nu('mg/g creat') === 'mg/g' && nu('mg/mmol') === 'mg/mmol' && nu('pg') === 'pg' && nu('per HPF') === '/hpf' && nu('mins') === 'min' && nu('fmol/L') === 'fmol/L', 'H new units are recognised: mOsm/kg, mmHg, kPa, mg/24h, g/24h, mg/g, mg/mmol, pg, /hpf, min, fmol/L');
  ok(nu('mL/min') === 'mL/min' && nu('mL/min/1.73m2') === 'mL/min/1.73m²', 'H plain mL/min is its own unit, not eGFR\'s mL/min/1.73m²');
  const eg = AN('egfr');
  ok(E.unitGroup('mL/min', eg).key === 'mL/min' && E.unitGroup('mL/min', eg).convert == null, 'H eGFR in mL/min is its own group and is never converted');
  ok(near(E.prefixFactor('kPa', 'mmHg'), 7.500617, 1e-6) && near(E.prefixFactor('mmHg', 'kPa'), 0.133322, 1e-5) && /millimetre of mercury/.test(E.unitGroup('kPa', null, 'mmHg').convert.src), 'H kPa to mmHg ×7.50062, from the definition of the mmHg');
  ok(E.prefixFactor('g/24h', 'mg/24h') === 1000 && E.prefixFactor('fmol/L', 'pmol/L') === 0.001 && E.prefixFactor('kU/L', 'U/L') === 1000 && E.prefixFactor('min', 's') === 60, 'H exact factors: g/24h to mg/24h, fmol/L to pmol/L, kU/L to U/L, min to s');
  ok(E.prefixFactor('mg/g', 'mg/mmol') == null && E.prefixFactor('mOsm/kg', 'mmol/L') == null && E.prefixFactor('pg', 'fL') == null, 'H no conversion between different kinds (mg/g and mg/mmol need a molar mass)');
  const tsh = AN('tsh');
  ok(E.unitGroup('µIU/mL', tsh).how === 'same' && E.unitGroup('mIU/L', tsh).how === 'same' && E.unitGroup('U/L', tsh).convert.factor === 1000, 'H TSH: µIU/mL and mIU/L are its own unit (mU/L); U/L converts exactly ×1000');
}

/* ---------- I. Dec 19 2026: every factor listed with its source; hemoglobin spellings ---------- */
{
  const CT = E.conversionTable();
  const offered = CT.filter((r) => !/^not offered/.test(r.src));
  ok(CT.length > 70 && offered.every((r) => r.src && r.src.length > 10), `I the conversion list has ${CT.length} rows, and every offered one names its source`);
  ok(CT.some((r) => r.lab === 'BNP' && r.from === 'pmol/L' && /^not offered/.test(r.src)) && E.unitGroup('pmol/L', AN('bnp')).convert == null, 'I BNP pmol/L is listed as not offered, and is not offered');
  for (const a of E.ANALYTES) for (const u of Object.keys(a.conv || {})) { const ci = E.convInfo(a, u); const row = CT.find((r) => r.lab === a.name && r.from === u); if (ci && !(row && row.src === ci.src)) ok(false, `I ${a.name} ${u}: the factor offered is in the list with the same source`); }
  ok(['mass per volume', 'amount per volume', 'cells per volume', 'pressure'].every((k) => CT.some((r) => r.lab === 'Any lab' && r.std === k)), 'I the same-kind rules (mass, amount, cells, pressure and others) are in the list');
  const T = E.tables(go({ unitChoices: CH }), {});
  ok(sheet(T, 'Conversion factors') && sheet(T, 'Conversion factors').rows.length === CT.length, 'I every workbook has the Conversion factors sheet');
  const hgbOK = ['g/dL', 'G/DL', 'gm/dL', 'gms/dl', 'g%', 'gm%', 'g/100mL', 'gm/100ml', 'g/100 cc', 'g / dl', 'g/dL (calc)', 'g/dl.'].every((u) => E.unitGroup(u, hgb).key === 'g/dL');
  ok(hgbOK, 'I hemoglobin: g/dL, G/DL, gm/dL, gms/dl, g%, gm%, g/100mL, gm/100ml, g/100 cc, g / dl, g/dL (calc), g/dl. all read as g/dL (Keep)');
  ok(['g/L', 'gm/L', 'g/liter', 'mmol/L', 'MMOL/L', 'mg/dL', 'mg%', 'mg/100ml', 'mg/mL', 'mg/L', 'ug/dL'].every((u) => E.unitGroup(u, hgb).convert), 'I hemoglobin: g/L, gm/L, g/liter, mmol/L, mg/dL, mg%, mg/100ml, mg/mL, mg/L, µg/dL all offer Convert');
}

/* ---------- F. pipeline step ---------- */
(async () => {
  const L = RT.byId.labs;
  const P = (L.params || []).map((p) => p.key);
  ok(P.includes('unitchoice') && P.includes('keepout'), 'F pipeline step has unitchoice and keepout settings');
  const main = { name: 'Made-up labs', cols: H, rows: rows.slice(1) };
  let o = RT.runTool(L, { main }, { unitchoice: 'Hemoglobin | g/L | exclude\nHemoglobin | mg/dL | convert\nHemoglobin | | keep' }, { ws: { tables: {} } });
  const vals = o.table.rows.map((x) => x.join(' '));
  ok(!vals.some((x) => /\bA3\b/.test(x)) && vals.some((x) => /\bA4\b.*\b12\b/.test(x)), 'F pipeline: g/L excluded by choice; mg/dL converted by choice (12000 -> 12)');
  ok(vals.some((x) => /\bA5\b/.test(x)) && vals.some((x) => /\bA1\b/.test(x)), 'F pipeline: blank unit kept by choice; g/dL (not listed) read as before');
  const ex = o.extras.map((e) => e.name);
  ok(ex.includes('Unit choices') && ex.includes('Clean rows detail') && !ex.includes('All rows cleaned'), 'F pipeline extras: Unit choices and Clean rows detail, no left-out rows by default');
  const anc = { name: 'Anchors', cols: ['MRN', 'MRI date'], rows: [['A1', '2024-01-02'], ['Z9', '2024-01-02']] };
  const om = RT.runTool(L, { main, other: anc }, { lmrn: 'MRN', llab: 'Test', lval: 'Result', lunit: 'Unit', ldate: 'Date', amrn: 'MRN', adate: 'MRI date', before: 5, after: 5 }, { ws: { tables: {} } });
  ok(om.table.rows.length === 2 && ['Window coverage', 'MRN coverage', 'Plausibility limits'].every((n) => om.extras.some((e) => e.name === n)), 'F pipeline with anchors keeps every anchor row for the next step and adds the coverage and limits tables');
  o = RT.runTool(L, { main }, { keepout: true }, { ws: { tables: {} } });
  ok(o.extras.some((e) => e.name === 'All rows cleaned'), 'F pipeline keepout saves the left-out rows');
  done();
})();
function done() { console.log(`\n${n - fails}/${n} passed`); process.exit(fails ? 1 : 0); }
