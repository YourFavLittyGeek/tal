// Labs second-pass safety fixes (Dec 16 2026): regression tests for every defect in tool-audits/29-labs-second-pass-audit.md.
// Node, no browser. Synthetic data only: every ID, date and value below is made up. Run: node t_labsafe.js (exit code 1 on any failure).
// Software checks only; they do not validate any clinical definition.
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js');
const E = require('./engine.js');
const XW = require('./xlsxw.js');
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, tol = 1e-6) => a != null && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const H = ['MRN', 'Test', 'Result', 'Unit', 'Date'];
const base = { labHeader: 0, labMap: { mrn: 0, lab: 1, value: 2, unit: 3, range: -1, date: 4 }, plausibility: true, dateOrder: 'auto', censored: 'keep', random: () => 0.5 };
const clean = (rows, x) => E.run({ ...base, labRows: [H, ...rows], anchorMode: 'none', dup: { exact: true, perDay: false, keep: 'first' }, ...x });
const fixedAt = (y, m, d) => ({ anchorMode: 'fixed', fixedDate: Date.UTC(y, m - 1, d), before: 5, after: 5, multi: 'first' });
const fixed = fixedAt(2024, 3, 1);
const sheet = (T, name) => T.find((s) => s.name === name);
const col = (s, name) => s.head.indexOf(name);

/* ================= A. Patient IDs ================= */
const ids = [['00123', '00123'], [123.4, '123.4'], ['123.4', '123.4'], ['AB12', 'AB12'], ['ab12', 'ab12'], [' 0012 ', '0012'], ['', ''], [null, ''], [123, '123'], ['123.0', '123'], ['00123.0', '00123'], ['A0012', 'A0012'], ['12 34', '12 34']];
for (const [v, want] of ids) ok(E.normMrn(v) === want, `A normMrn(${JSON.stringify(v)}) = ${JSON.stringify(want)} (no zero stripping, no rounding, no case change)`);
let r = clean([['00123', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['123', 'Sodium', '140', 'mmol/L', '2024-03-01']]);
ok(r.recs.every((x) => !x.excluded) && !r.recs.some((x) => x.copyOf), 'A 00123 and 123 are different patients: neither row is removed as a repeat of the other');
ok(r.recs.every((x) => x.status === E.ST_REV && /leading zeros/.test(x.reason)), 'A IDs that differ only by leading zeros are marked Needs review with the reason');
ok(r.idAttn.some((g) => /leading zeros/.test(g.why) && g.ids.includes('00123') && g.ids.includes('123')), 'A the zero-only clash is listed among IDs needing attention');
r = clean([[123.4, 'Sodium', '140', 'mmol/L', '2024-03-01'], [123, 'Sodium', '141', 'mmol/L', '2024-03-01']]);
ok(r.recs[0].mrn === '123.4' && r.recs[1].mrn === '123' && !r.recs.some((x) => x.sameTime), 'A 123.4 and 123 are not rounded together (no false same-time conflict)');
ok(r.recs.every((x) => /stored as a number/.test(x.idNote)) && r.idAttn.some((g) => /stored as numbers/.test(g.why) && g.count === 2), 'A IDs stored as numbers are disclosed (row note and IDs needing attention)');
r = clean([['AB12', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['ab12', 'Sodium', '140', 'mmol/L', '2024-03-01']]);
ok(r.recs.every((x) => !x.excluded && !x.copyOf) && r.recs.every((x) => /letter case/.test(x.reason)), 'A AB12 and ab12 are kept apart (no case folding) and marked for review');
r = clean([[' 0012 ', 'Sodium', '140', 'mmol/L', '2024-03-01']]);
ok(r.recs[0].mrn === '0012' && /spaces/.test(r.recs[0].idNote) && r.recs[0].rawMrn === ' 0012 ', 'A spaces at the ends are trimmed, zeros kept, the original ID is preserved for display');
r = clean([['', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['  ', 'Sodium', '140', 'mmol/L', '2024-03-01'], [null, 'Sodium', '141', 'mmol/L', '2024-03-01']]);
ok(r.recs.every((x) => x.excluded === 'missing MRN') && !r.recs.some((x) => x.copyOf), 'A blank IDs never match each other or anyone (each row excluded as missing MRN)');
// anchor sheet: an ID that matches only after removing zeros is reported, never matched
r = E.run({ ...base, labRows: [H, ['123', 'Sodium', '140', 'mmol/L', '2024-03-01']], anchorMode: 'sheet', anchorRows: [['MRN', 'Index'], ['00123', '2024-03-01'], ['', '2024-03-01']], anchorHeader: 0, anchorMap: { mrn: 0, dates: [{ col: 1, name: 'Index' }], label: -1 }, multi: 'first', before: 5, after: 5 });
ok(r.wide.length === 1 && r.wide[0].id === '00123' && r.wide[0].cells.Sodium.value == null, 'A anchor ID 00123 is not matched to lab ID 123; a blank anchor ID is skipped');
ok(r.idAttn.some((g) => /anchor sheet/.test(g.why)) && r.log.some((l) => /anchor sheet match a lab-file ID only after removing leading zeros/.test(l)), 'A the near-match between anchor and lab IDs is reported in IDs needing attention and the log');
// A2: older de-identification keys stored IDs with zeros removed
const deidRun = (rows, key) => clean(rows, { deid: { on: true, prefix: 'S', digits: 4, shift: false, key } });
r = deidRun([['00123', 'Sodium', '140', 'mmol/L', '2024-03-01']], [{ mrn: '123', id: 'S0007', shift: 0 }]);
ok(r.pid('00123') === 'S0007' && r.key.find((k) => k.mrn === '00123').status === 'matched after leading zeros (older key: 123)', 'A2 an ID matching exactly one older key only after zeros reuses its study ID, and the key says so');
r = deidRun([['00123', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['123', 'Sodium', '141', 'mmol/L', '2024-03-01']], [{ mrn: '123', id: 'S0007', shift: 0 }]);
ok(r.pid('123') === 'S0007' && r.pid('00123') !== 'S0007', 'A2 an exact key match wins; 00123 then gets its own new study ID');
r = deidRun([['00123', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['0123', 'Sodium', '141', 'mmol/L', '2024-03-01']], [{ mrn: '123', id: 'S0007', shift: 0 }]);
ok(r.pid('00123') !== 'S0007' && r.pid('0123') !== 'S0007', 'A2 when two IDs could claim the same older key, neither reuses it');
const Tdeid = E.tables(deidRun([['00123', 'Sodium', '140', 'mmol/L', '2024-03-01']], []), { keepLeftOut: true });
const acD = sheet(Tdeid, 'All rows cleaned');
ok(acD.rows[0][col(acD, 'Original patient ID')] === '[removed]', 'A the original ID column is removed when de-identifying');

/* ================= B. Units ================= */
const one = (lab, v, u, x) => clean([['1', lab, v, u, '2024-03-01']], x).recs[0];
r = one('Glucose', '5.5', '');
ok(r.excluded === 'missing unit' && r.unitStatus === 'missing unit' && r.status === E.ST_EX && r.rawValue === '5.5', 'B missing unit: excluded from quantitative analysis, original kept, status says why');
r = one('Glucose', '5.5', 'mmol/L');
ok(r.unitStatus === 'converted' && /^×18/.test(r.factor) && near(r.num, 99.088, 1e-3), 'B recognised and convertible: converted, with the factor recorded');
r = one('Creatinine', '90', 'nmol/L');
ok(r.unitStatus === 'recognised, not convertible' && r.excluded === 'unit not convertible' && r.num === 90, 'B recognised but not convertible: excluded, number untouched');
r = one('Glucose', '5.5', 'furlongs');
ok(r.unitStatus === 'unrecognised unit' && r.excluded === 'unrecognised unit', 'B unrecognised unit: excluded');
r = one('Creatinine', '1.0', 'mg/dk');
ok(r.unitStatus === 'spelling guess' && !r.excluded && r.status === E.ST_REV && /spelling guess/.test(r.reason), 'B spelling guess: used, but marked Needs review');
r = one('Mystery test', '5', '');
ok(r.excluded === 'missing unit', 'B unrecognised lab with a blank unit: excluded as missing unit, not silently kept');
// investigator resolution
r = one('Glucose', '5.5', '', { unitFix: [{ lab: 'Glucose', from: '', unit: 'mmol/L', reason: 'lab manual says mmol/L' }] });
ok(!r.excluded && r.unitStatus === 'resolved by you' && near(r.num, 99.088, 1e-3) && r.resolved.reason === 'lab manual says mmol/L' && r.status === E.ST_REV, 'B a blank unit resolved with a reason is used, converted, and marked for review');
r = one('Glucose', '5.5', '', { unitFix: [{ lab: 'Glucose', from: '', unit: 'mmol/L', reason: '' }] });
ok(r.excluded === 'missing unit' && r.flags.some((f) => /not used: no reason/.test(f)), 'B a resolution without a reason is not used');
r = one('Glucose', '5.5', '', { unitFix: [{ lab: 'Glucose', from: '', unit: 'furlongs', reason: 'guess' }] });
ok(r.excluded === 'missing unit' && r.flags.some((f) => /has no conversion/.test(f)), 'B a resolution to a unit with no conversion is not used');
r = one('Mystery test', '5', '', { labs: { 'Mystery test': { include: true, analyte: '', out: '', unitFix: { '': { unit: 'U/L', reason: 'only unit this assay reports' } } } } });
ok(!r.excluded && r.unit === 'U/L' && r.unitStatus === 'resolved by you', 'B a per-lab resolution (as the Labs page saves it) works for an unrecognised lab');
r = one('Glucose', '5.5', 'mmol/L', { unitFix: [{ lab: 'Glucose', from: 'mmol/L', unit: 'mg/dL', reason: 'try' }] });
ok(r.unitStatus === 'converted' && !r.resolved, 'B a resolution never overrides a unit that was already recognised');
// exclusion carries into every output
const bRows = [['1', 'Glucose', '5.5', '', '2024-03-01'], ['2', 'Glucose', '100', 'mg/dL', '2024-03-01']];
let rb = E.run({ ...base, labRows: [H, ...bRows], ...fixed });
const wideB = rb.wide.find((w) => w.id === '1');
ok(wideB.cells.Glucose.value == null && wideB.cells.Glucose.miss === 'Value in the window was removed by cleaning', 'B wide table: a missing-unit value leaves the cell empty, with the reason');
let TB = E.tables(rb, { keepLeftOut: true });
const acB = sheet(TB, 'All rows cleaned');
const rowB = acB.rows.find((x) => x[0] === '1');
ok(rowB[col(acB, 'Used')] === 'No: missing unit' && rowB[col(acB, 'Unit status')] === 'missing unit' && rowB[col(acB, 'Status')] === E.ST_EX, 'B All rows cleaned keeps the row with Used = No, unit status and status');
const pc = RT.byId.labs.run({ main: RT.fromAoa([H, ...bRows]) }, { lmrn: 'MRN', llab: 'Test', lval: 'Result', lunit: 'Unit', ldate: 'Date' });
ok(pc.table.rows.length === 1 && pc.table.rows[0][0] === '2', 'B pipeline clean-only output leaves out the missing-unit row');
const csv = RT.toCsv(pc.table);
ok(!/\n1,Glucose/.test(csv), 'B CSV of the pipeline output has no missing-unit value');
const pcFix = RT.byId.labs.run({ main: RT.fromAoa([H, ...bRows]) }, { lmrn: 'MRN', llab: 'Test', lval: 'Result', lunit: 'Unit', ldate: 'Date', unitfix: 'Glucose |  | mmol/L | lab manual' });
ok(pcFix.table.rows.length === 2, 'B pipeline: a unit resolved in the step (Lab | unit in file | unit | reason) is used');
ok(pcFix.extras.some((x) => x.name === 'Provenance' && x.table.rows.some((rw) => /Unit resolved by you/.test(rw[0]) && /lab manual/.test(rw[1]))), 'B pipeline: the resolution and its reason are in the Provenance sheet');

/* ================= C. Plausibility ================= */
const kLim = E.ANALYTES.find((a) => a.id === 'k');
r = clean([['1', 'Potassium', String(kLim.min), 'mmol/L', '2024-03-01'], ['1', 'Potassium', String(kLim.max), 'mmol/L', '2024-03-02'], ['1', 'Potassium', String(kLim.max + 0.01), 'mmol/L', '2024-03-03'], ['1', 'Potassium', '999', 'mmol/L', '2024-03-04']]);
ok(!r.recs[0].excluded && !r.recs[1].excluded, 'C values exactly on a plausibility limit are kept (boundaries inclusive)');
ok(r.recs[2].excluded === 'outside plausibility limit' && r.recs[3].excluded === 'outside plausibility limit', 'C a value just outside, and an extreme value, are excluded');
ok(r.recs[2].flags.some((f) => /outside plausibility limit/.test(f) && /limit 1–15/.test(f) && /source:/.test(f)), 'C the flag shows the rule and its source');
ok(r.recs[2].status === E.ST_EX && r.recs[2].plaus && r.recs[2].plaus.src, 'C the row stays in the output with status and rule recorded');
ok(r.log.some((l) => /not reference intervals and not diagnostic cut-offs/.test(l)), 'C the log says plausibility limits are not reference intervals or diagnostic cut-offs');
const rowOf = (res, i) => String(res.recs[i].row);
r = clean([['1', 'Potassium', '22', 'mmol/L', '2024-03-01']], { restore: [{ row: 2, reason: 'confirmed with the lab report' }] });
ok(!r.recs[0].excluded && r.recs[0].restored && r.recs[0].status === E.ST_REV && /restored by you/.test(r.recs[0].reason), 'C a value restored with a reason is used and marked Needs review');
r = clean([['1', 'Potassium', '22', 'mmol/L', '2024-03-01']], { restore: [{ row: 2, reason: '' }] });
ok(r.recs[0].excluded === 'outside plausibility limit' && r.recs[0].flags.some((f) => /restore not used: no reason/.test(f)), 'C a restore without a reason is not used');
r = clean([['1', 'Potassium', '22', 'mmol/L', '2024-03-01']], { restore: [{ row: 2, reason: 'x', lab: 'Potassium', value: '23' }] });
ok(r.recs[0].excluded === 'outside plausibility limit', 'C a saved restore whose value does not match the row is not used (protects against another file)');
r = clean([['1', 'Glucose', '5.5', '', '2024-03-01']], { restore: [{ row: 2, reason: 'x' }] });
ok(r.recs[0].excluded === 'missing unit', 'C restore only lifts a plausibility exclusion, never another reason');
r = clean([['1', 'Potassium', '22', 'mmol/L', '2024-03-01']], { labs: { Potassium: { include: true, analyte: 'k', out: '', min: 0, max: 30 } } });
ok(!r.recs[0].excluded, 'C a limit typed for one lab replaces the built-in one');
r = clean([['1', 'Potassium', '22', 'mmol/L', '2024-03-01']], { restore: [{ row: 2, reason: 'checked' }] });
let TC = E.tables(r, { keepLeftOut: true });
const acC = sheet(TC, 'All rows cleaned');
ok(/restored: checked/.test(acC.rows[0][col(acC, 'Resolved or restored by you')]) && sheet(TC, 'Provenance').rows.some((x) => x[0] === 'Restored by you'), 'C the restoration is shown on the row and in Provenance');
ok(/not reference intervals/.test(E.methodsText(r, {})), 'C methods text separates plausibility limits from reference intervals');

/* ================= D. Censored values ================= */
for (const [v, q, num] of [['<0.2', '<', 0.2], ['>100', '>', 100], ['≤5', '<=', 5], ['≥10', '>=', 10]]) { const p = E.parseValue(v); ok(p.kind === 'censored' && p.qual === q && p.num === num, `D "${v}" keeps its qualifier (${q}) and is not an exact number`); }
const trop = (rows, x) => E.run({ ...base, labRows: [H, ...rows], ...fixed, ...x });
const mixed = [['6', 'Troponin T', '<6', 'ng/L', '2024-02-28'], ['6', 'Troponin T', '10', 'ng/L', '2024-03-02']];
r = trop(mixed, { pick: 'mean' });
let c = r.wide[0].cells['Troponin T'];
ok(c.value == null && c.blocked && /mean not computed: 1 of 2 values are censored/.test(c.note), 'D default: a mean with one "<" value is not computed; the note says why');
ok(r.stats['Troponin T'].miss['Mean or median not computed (censored values)'] === 1, 'D the missing-data report counts it under its own reason');
r = trop(mixed, { pick: 'median' });
ok(r.wide[0].cells['Troponin T'].value == null, 'D default: a median with a "<" value is not computed either');
r = trop([['6', 'Troponin T', '<6', 'ng/L', '2024-02-28'], ['6', 'Troponin T', '<8', 'ng/L', '2024-03-02']], { pick: 'mean' });
ok(r.wide[0].cells['Troponin T'].value == null, 'D default: a mean of only censored values is not computed (no LOD, LOD/2 or zero)');
r = trop(mixed, { pick: 'mean', censAgg: 'asset' });
c = r.wide[0].cells['Troponin T'];
ok(c.value === 8 && /includes < or >/.test(c.qual) && /counted at the reported limit/.test(c.note), 'D with substitution chosen: mean 8 at the limit, qualifier and method named');
ok(/computed by substituting the reported limit/.test(E.methodsText(r, {})) && sheet(E.tables(r, {}), 'Provenance').rows.some((x) => /Means and medians/.test(x[0]) && /substitution/.test(x[1])), 'D the method is named in the methods text and Provenance');
r = trop(mixed, { pick: 'mean', censAgg: 'asset', censored: 'half' });
ok(r.wide[0].cells['Troponin T'].value === 6.5 && /half the limit/.test(r.wide[0].cells['Troponin T'].note), 'D the existing "half the limit" setting still works and is named');
// Dec 18 2026 round 2 (Selim): rows with no value are not saved by default, so this check saves the left-out rows
ok(/includes < or >|not computed/.test(sheet(E.tables(trop(mixed, { pick: 'mean' }), { keepLeftOut: true }), 'Matched values').rows[0][col(sheet(E.tables(trop(mixed, { pick: 'mean' }), { keepLeftOut: true }), 'Matched values'), 'Flags')]), 'D the matched-values sheet carries the reason (with the left-out rows saved)');
r = trop([['6', 'Troponin T', '>100', 'ng/L', '2024-02-28'], ['6', 'Troponin T', '>50', 'ng/L', '2024-03-02']], { pick: 'max' });
c = r.wide[0].cells['Troponin T'];
ok(c.value === 100 && c.qual === '>' && /order uncertain/.test(c.note), 'D upper: max among ">" values keeps ">" and says the order is uncertain');
r = trop([['6', 'Troponin T', '<6', 'ng/L', '2024-02-28'], ['6', 'Troponin T', '4', 'ng/L', '2024-03-02']], { pick: 'min' });
ok(/order uncertain/.test(r.wide[0].cells['Troponin T'].note), 'D lower: min with a "<" value in the window says the order is uncertain');
r = trop([['6', 'Troponin T', '<6', 'ng/L', '2024-02-28']], { pick: 'nearest' });
ok(r.wide[0].cells['Troponin T'].value === 6 && r.wide[0].cells['Troponin T'].qual === '<', 'D single: one "<" value is shown with its qualifier, never as a bare number');
r = clean([['6', 'Troponin T', '<6', 'ng/L', '2024-03-01T08:00'], ['6', 'Troponin T', '10', 'ng/L', '2024-03-01T12:00']], { dup: { exact: true, perDay: true, keep: 'mean' } });
ok(r.recs.every((x) => !x.excluded) && r.recs.every((x) => /daily mean not computed/.test(x.flags.join(';'))), 'D clean only: a daily mean with a "<" value is not computed; both results are kept and flagged');
r = clean([['6', 'Troponin T', '<6', 'ng/L', '2024-03-01']]);
const acDc = sheet(E.tables(r, { keepLeftOut: true }), 'All rows cleaned');
ok(acDc.rows[0][col(acDc, 'Censored')] === 'Yes (<6)' && acDc.rows[0][col(acDc, 'Qualifier')] === '<' && r.recs[0].status === E.ST_REV, 'D the row keeps "<" in Qualifier and Censored and is marked for review');

/* ================= E. Creatinine baseline and KDIGO ================= */
const kd = (rows, x) => E.run({ ...base, labRows: [H, ...rows.map(([v, d]) => ['1', 'Creatinine', v, 'mg/dL', d])], ...fixed, before: 7, after: 7, extra: { on: true, days: 7 }, ...x }).wide[0].cells.Creatinine;
c = kd([['1.0', '2024-02-25'], ['1.0', '2024-02-28'], ['1.1', '2024-03-02']]);
ok(c.kBase === 1 && c.kBaseDay === -2 && c.aki === 0 && c.kRule === 'most recent before the anchor', 'E1 stable pre-index baseline: baseline 1.0 (day -2), no rise, stage 0');
c = kd([['2.0', '2024-03-02'], ['3.1', '2024-03-04']]);
ok(c.aki == null && c.kBase == null && /no baseline/.test(c.kNote), 'E2 no pre-index value: not staged, reason given (a post-index value never becomes the baseline)');
c = kd([['1.0', '2024-02-27'], ['1.6', '2024-03-04']]);
ok(c.kBase === 1 && c.aki === 1, 'E3 rise after the index: 1.6 is 1.6 times the pre-index 1.0, stage 1');
c = kd([['1.0', '2024-02-27'], ['2.1', '2024-03-03']]);
ok(c.aki === 2, 'E3b 2.1 times baseline is stage 2');
c = kd([['1.0', '2024-02-29'], ['3.2', '2024-03-03']]);
ok(c.aki === 3, 'E3c 3.2 times baseline is stage 3');
c = kd([['1.4', '2024-02-28'], ['0.8', '2024-03-02']]);
ok(c.kBase === 1.4 && c.aki === 0 && c.value === 0.8, 'E4 post-index value lower than baseline: stage 0; the matched value 0.8 is not the baseline');
c = kd([['1.2', '2024-02-24'], ['0.9', '2024-02-26'], ['1.1', '2024-02-29'], ['1.4', '2024-03-03']]);
ok(c.kBase === 1.1 && c.kLow === 0.9 && /3 values before the anchor; used the most recent/.test(c.kNote) && c.aki === 0, 'E5 several possible baselines: most recent used (1.1), lowest shown (0.9), choice explained');
c = kd([['1.2', '2024-02-24'], ['0.9', '2024-02-26'], ['1.1', '2024-02-29'], ['1.4', '2024-03-03']], { kbase: 'lowest' });
ok(c.kBase === 0.9 && c.aki === 1 && c.kRule === 'lowest before the anchor', 'E5b with the "lowest" rule chosen, baseline 0.9 and 1.4 (1.56 times) is stage 1');
c = kd([['1.0', '2024-02-10'], ['1.6', '2024-03-20']]);
ok(c.aki == null && /no baseline/.test(c.kNote), 'E6 values outside the windows (baseline 20 days before, follow-up day 19): not staged');
c = kd([['1.0', '2024-02-27'], ['1.6', '2024-03-12']], { after: 30, extra: { on: true, days: 14 } });
ok(c.aki === 0 && c.kBase === 1, 'E6b 1.6 times baseline on day 11 is not staged: the ratio only uses follow-up up to day 7');
c = kd([['1.0', '2024-03-01']]);
ok(c.aki == null, 'E7 a single value is never AKI');
c = kd([['1.0', '2024-03-01T06:00'], ['1.3', '2024-03-02T06:00']]);
ok(c.aki == null && c.kBase == null, 'E8 an index-day value is follow-up only, never the baseline');
c = kd([['1.0', '2024-02-29T08:00'], ['1.3', '2024-03-01T20:00']]);
ok(c.kBase === 1 && c.aki === 1, 'E9 rise of 0.3 mg/dL within 48 hours from a pre-index baseline is stage 1');
c = kd([['<0.5', '2024-02-28'], ['1.5', '2024-03-02']]);
ok(c.aki == null && /censored/.test(c.kNote), 'E10 a censored baseline is not staged');
c = kd([['1.0', '2024-02-20'], ['1.6', '2024-03-02']], { kLook: 3 });
ok(c.aki == null && /no creatinine in the 3 days before/.test(c.kNote), 'E11 the look-back can be set; outside it there is no baseline');
c = kd([['1.0', '2024-02-27'], ['1.6', '2024-03-02']], { before: 0 });
ok(c.aki == null && /0 days/.test(c.kNote), 'E12 a window with 0 days before gives no baseline unless a look-back is set');
r = E.run({ ...base, labRows: [H, ['1', 'Creatinine', '1.0', 'mg/dL', '2024-02-27'], ['1', 'Creatinine', '1.6', 'mg/dL', '2024-03-04']], ...fixed, before: 7, after: 7, extra: { on: true, days: 7 } });
const wE = sheet(E.tables(r, {}), 'One row per patient');
ok(['Creatinine KDIGO stage (lab criteria)', 'Creatinine KDIGO baseline', 'Creatinine KDIGO baseline day', 'Creatinine KDIGO baseline rule', 'Creatinine lowest before anchor', 'Creatinine KDIGO note'].every((h) => wE.head.includes(h)), 'E the wide table shows the stage, baseline, baseline day, rule, lowest before anchor and note');
ok(wE.rows[0][col(wE, 'Creatinine KDIGO baseline')] === '1' && wE.rows[0][col(wE, 'Creatinine KDIGO stage (lab criteria)')] === 1, 'E baseline and stage values are in the sheet');
ok(/never used as the baseline/.test(E.methodsText(r, {})) && r.log.some((l) => /never the baseline/.test(l)), 'E the definition is documented in the methods text and log');

/* ================= Status, summary, provenance ================= */
const mix = [['1', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['1', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['2', 'Glucose', '5.5', '', '2024-03-01'], ['3', 'Potassium', '22', 'mmol/L', '2024-03-01'], ['4', 'Troponin T', '<6', 'ng/L', '2024-03-01'], ['00123', 'Sodium', '139', 'mmol/L', '2024-03-01'], ['123', 'Sodium', '139', 'mmol/L', '2024-03-02'], ['5', 'Creatinine', '1', 'mg/dk', '2024-03-01']];
r = clean(mix);
const S = r.summary.counts;
ok(S.imported === 8 && S.accepted + S.review + S.excluded === 8, 'S every row is Accepted, Needs review or Excluded (counts add up)');
ok(S.missingUnit === 1 && S.plaus === 1 && S.censored === 1 && S.duplicates === 1 && S.ids === 2 && S.spelling === 1, 'S summary counts missing units, plausibility, censored, duplicates, ID issues and spelling guesses');
ok(E.reviewRows(r, 'missingUnit').length === 1 && E.reviewRows(r, 'missingUnit')[0].mrn === '2', 'S drill-down returns the rows behind a number');
const TS = E.tables(r, { keepLeftOut: true });
const acS = sheet(TS, 'All rows cleaned');
ok(acS.head[11] === 'Used' && acS.head[12] === 'Flags' && acS.head[14] === 'Source row', 'S existing columns keep their positions (new columns are added at the end)');
ok(['Status', 'Reason', 'Original patient ID', 'Recognised lab', 'Unit status', 'Conversion factor', 'Censored', 'Resolved or restored by you'].every((h) => acS.head.includes(h)), 'S All rows cleaned has the provenance columns');
ok(acS.rows.length === 8 && sheet(TS, 'Clean results').rows.length === S.accepted + S.review, 'S excluded rows are never hidden from All rows cleaned and never in Clean results');
ok(!!sheet(TS, 'Review summary') && sheet(TS, 'Provenance').rows.some((x) => x[0] === 'Software' && /Labs engine/.test(x[1])), 'S Review summary and Provenance sheets exist, with the software version');
r = clean([['1', 'Sodium', '140', 'mmol/L', '2024-03-01']], { mapHistory: [{ name: 'NA SERUM', from: 'not recognised', to: 'Sodium', at: '2026-12-16' }] });
ok(sheet(E.tables(r, {}), 'Provenance').rows.some((x) => x[0] === 'Lab name mapping' && /NA SERUM: not recognised → Sodium/.test(x[1])), 'S manual lab mappings are recorded in Provenance');

/* ================= The five earlier fixes still hold ================= */
ok(near(one('Creatinine', '10', 'mg/L').num, 1) && near(one('Creatinine', '0.09', 'mmol/L').num, 90 / 88.4, 2e-3), 'F1 mg/L and creatinine mmol/L conversions');
r = E.run({ ...base, labRows: [H, ['6', 'Troponin T', '<6', 'ng/L', '2024-03-01'], ['6', 'Troponin T', '>100', 'ng/L', '2024-03-05']], ...fixed, pick: 'all' });
const wq = sheet(E.tables(E.run({ ...base, labRows: [H, ['6', 'Troponin T', '<6', 'ng/L', '2024-03-01']], ...fixed }), {}), 'One row per patient');
ok(wq.rows[0][col(wq, 'Troponin T qualifier')] === '<', 'F2 "<" qualifier shown in the wide table');
const anc = RT.fromAoa([['MRN', 'Index'], ['1', '2024-03-01'], ['1', '2024-03-10']]);
let pm; try { pm = RT.byId.labs.run({ main: RT.fromAoa([H, ['1', 'Sodium', '140', 'mmol/L', '2024-03-02']]), other: anc }, { lmrn: 'MRN', llab: 'Test', lval: 'Result', lunit: 'Unit', ldate: 'Date', amrn: 'MRN', adate: 'Index', multi: 'each', before: 5, after: 5 }); } catch (e) { pm = null; }
ok(pm && pm.table.rows.length === 2, 'F3 pipeline with every anchor date runs (one row per anchor date)');
ok(E.detectAnalyte('Urea') === 'urea' && E.detectAnalyte('Calcium, ionized') === 'ica' && E.detectAnalyte('Non-HDL cholesterol') === 'nonhdl' && E.detectAnalyte('BUN/Creatinine ratio') === 'buncr', 'F4 urea, ionized calcium, non-HDL and BUN/creatinine ratio recognised separately');
r = clean([['1', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['1', 'Sodium', '142', 'mmol/L', '2024-03-01'], ['1', 'Sodium', '140', 'mmol/L', '2024-03-01']]);
ok(r.recs.filter((x) => x.excluded === 'duplicate').length === 1 && r.recs.filter((x) => !x.excluded).length === 2, 'F5 only exact repeats removed (140 vs 142 both kept)');

/* ================= Excel file carries the exclusions ================= */
(async () => {
  try {
    const res = E.run({ ...base, labRows: [H, ...bRows], ...fixed });
    const zip = await XW.build(E.tables(res, {}));
    const bytes = zip instanceof Uint8Array ? zip : new Uint8Array(await (zip.arrayBuffer ? zip.arrayBuffer() : zip));
    ok(bytes.length > 1000 && bytes[0] === 0x50 && bytes[1] === 0x4b, 'X the workbook builds (zip file) with the new sheets');
    // sheet XML is stored uncompressed or deflated; look for the sheet names in the workbook part
    const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
    const f = path.join(os.tmpdir(), 't_labsafe_' + process.pid + '.xlsx'); fs.writeFileSync(f, bytes);
    const wb = cp.execFileSync('python3', ['-c', 'import sys,zipfile;print(zipfile.ZipFile(sys.argv[1]).read("xl/workbook.xml").decode())', f]).toString();
    const s1 = cp.execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print("\\n".join(z.read(n).decode() for n in z.namelist() if n.startswith("xl/")))', f]).toString();
    fs.unlinkSync(f);
    ok(/Review summary/.test(wb) && /Provenance/.test(wb), 'X the workbook lists the Review summary and Provenance sheets');
    // Dec 18 2026 (Selim): "counted but the final excel file is clean". The saved file holds only kept rows by default;
    // the left-out row is counted in the Review summary. With "also save the left-out rows" on, it is saved with its reason.
    ok(!/No: missing unit/.test(s1) && /Missing unit/.test(s1) && /left-out rows are counted above but not saved/.test(s1), 'X by default the Excel file holds only kept rows; the excluded row is counted in the Review summary');
    const zip2 = await XW.build(E.tables(res, { keepLeftOut: true }));
    const b2 = zip2 instanceof Uint8Array ? zip2 : new Uint8Array(await (zip2.arrayBuffer ? zip2.arrayBuffer() : zip2));
    const f2 = path.join(os.tmpdir(), 't_labsafe2_' + process.pid + '.xlsx'); fs.writeFileSync(f2, b2);
    const s2 = cp.execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print("\\n".join(z.read(n).decode() for n in z.namelist() if n.startswith("xl/")))', f2]).toString();
    fs.unlinkSync(f2);
    ok(/No: missing unit/.test(s2), 'X with "also save the left-out rows" on, the Excel file keeps the excluded row with its reason');
  } catch (e) { ok(false, 'X workbook build failed: ' + e.message); }
  console.log(`t_labsafe: ${n - fails} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();
