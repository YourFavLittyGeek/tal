// Labs fixes 1 to 5 (approved Dec 16 2026): regression tests for every defect confirmed in tool-audits/01-labs-clean-and-match-audit.md.
// Node, no browser. Made-up data only. Run: node t_labfix.js (exit code 1 on any failure).
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js');
const E = require('./engine.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const H = ['MRN', 'Test', 'Result', 'Unit', 'Date'];
const base = { labHeader: 0, labMap: { mrn: 0, lab: 1, value: 2, unit: 3, range: -1, date: 4 }, plausibility: true, dateOrder: 'auto', censored: 'keep', random: () => 0.5 };
const clean = (rows, x) => E.run({ ...base, labRows: [H, ...rows], anchorMode: 'none', dup: { exact: true, perDay: false, keep: 'first' }, ...x });
const one = (lab, v, u) => clean([['1', lab, v, u, '2024-03-01']]).recs[0];

// ---- Fix 1: units. A real unit is never read as a misspelling of another; recognised units are converted explicitly.
// Independent factors from molar masses (IUPAC atomic weights) and the litre/decilitre relation, not from the engine:
const MM = { creat: 113.12, urea: 60.06, ca: 40.078 };
const mgL_to_mgdL = 0.1; // 1 dL = 0.1 L
const creat_umol_to_mgdl = MM.creat / 10000; // umol/L * g/mol / 1e6 * 100 mL... = mg/dL
ok(near(creat_umol_to_mgdl, 1 / 88.4, 2e-4), 'reference: creatinine umol/L to mg/dL factor 113.12/10000 agrees with 1/88.4');
let r = one('Creatinine', '10', 'mg/L');
ok(r.unit === 'mg/dL' && near(r.num, 10 * mgL_to_mgdL) && !r.excluded, 'audit C1: creatinine 10 mg/L becomes 1 mg/dL (was 10 mg/dL)');
r = one('Bilirubin', '8', 'mg/L');
ok(near(r.num, 0.8) && r.unit === 'mg/dL', 'audit C1: bilirubin 8 mg/L becomes 0.8 mg/dL (was 8)');
r = one('Creatinine', '0.09', 'mmol/L');
ok(near(r.num, 0.09 * 1000 * creat_umol_to_mgdl, 2e-4) && !r.excluded, 'creatinine 0.09 mmol/L converted (90 umol/L, about 1.02 mg/dL), not read as umol/L');
r = one('Creatinine', '90', 'nmol/L');
// Labs second pass: nmol/L is a real unit with no conversion for creatinine, so it is now reported as "recognised, not convertible" (was worded "unrecognised"); still left out and never read as umol/L
ok(r.excluded === 'unit not convertible' && r.unitStatus === 'recognised, not convertible' && r.flags.some((f) => /unit "nmol\/L" not convertible/.test(f)) && r.num === 90, 'creatinine in nmol/L is flagged as not convertible and left out, not read as umol/L');
r = one('Potassium', '4.1', 'mg/dL');
ok(r.excluded === 'unit not convertible', 'a real unit with no conversion for the lab is left out and flagged');
for (const [lab, v, want] of [['BUN', 14, 1.4], ['Glucose', 1000, 100], ['Calcium', 95, 9.5], ['Magnesium', 20, 2], ['Phosphate', 35, 3.5], ['Triglycerides', 1500, 150], ['Cholesterol', 2000, 200], ['LDL', 1000, 100], ['HDL', 500, 50], ['Fibrinogen', 3000, 300]]) {
  r = one(lab, String(v), 'mg/L');
  ok(near(r.num, want) && r.unit === 'mg/dL', `${lab} ${v} mg/L becomes ${want} mg/dL`);
}
r = one('Sodium', '140', 'mmol');
ok(r.unit === 'mmol/L' && r.flags.some((f) => /spelling guess/.test(f)), 'a spelling guess is a flag (shows in Flagged rows), not only a note');
r = one('Creatinine', '1.0', 'mg/dk');
ok(r.unit === 'mg/dL' && near(r.num, 1) && r.flags.some((f) => /spelling guess/.test(f)), 'a true typo (mg/dk) is still read as mg/dL, and flagged');
r = one('Creatinine', '1.0', 'mg/dll');
ok(r.unit === 'mg/dL' && near(r.num, 1), 'a known way of writing mg/dL (mg/dll) is still read as mg/dL');
r = one('Glucose', '5.5', '');
// Labs second pass, fix B: a missing unit is no longer assumed; the row is flagged and excluded from quantitative analysis (stronger than the earlier flag-only check)
ok(r.flags.some((f) => /unit missing, not assumed/.test(f)) && r.excluded === 'missing unit' && r.unitStatus === 'missing unit' && r.rawValue === '5.5', 'a missing unit is flagged, not assumed, and left out of the numbers');
r = clean([['1', 'Creatinine', '1.0', 'mg/L', '2024-03-01']]).recs[0];
ok(r.rawValue === '1.0' && r.rawUnit === 'mg/L', 'original value and unit are kept on the row');

// ---- Fix 2: < and > survive into the main table, the pipeline output and the table sent on.
const fixed = { anchorMode: 'fixed', fixedDate: Date.UTC(2024, 2, 1), fixedLabel: 'Fixed date', before: 5, after: 5, pick: 'nearest', multi: 'first' };
r = E.run({ ...base, labRows: [H, ['6', 'Troponin T', '<6', 'ng/L', '2024-03-01'], ['6', 'Creatinine', '1.0', 'mg/dL', '2024-03-01']], ...fixed });
let T = E.tables(r, {}); let w = T.find((s) => s.name === 'One row per patient');
let qi = w.head.indexOf('Troponin T qualifier'), vi = w.head.indexOf('Troponin T (ng/L)');
ok(qi === vi + 1 && w.rows[0][qi] === '<' && w.rows[0][vi] === 6, 'audit H2: wide table shows Troponin T 6 with qualifier "<" (was a bare 6)');
ok(w.rows[0][w.head.indexOf('Creatinine qualifier')] === '', 'a measured result has a blank qualifier');
ok(T.find((s) => s.name === 'Data dictionary').rows.some((d) => d[1] === 'Troponin T qualifier'), 'the qualifier column is in the data dictionary');
r = E.run({ ...base, labRows: [H, ['6', 'Troponin T', '<6', 'ng/L', '2024-03-01']], ...fixed, censored: 'half' });
w = E.tables(r, {}).find((s) => s.name === 'One row per patient');
ok(w.rows[0][w.head.indexOf('Troponin T qualifier')] === '<' && w.rows[0][w.head.indexOf('Troponin T (ng/L)')] === 3, 'with "half the limit" chosen by the user the value is 3 and the "<" is still shown');
// Labs second pass, fix D: a mean with a "<" value is only computed when a substitution method is chosen (censAgg 'asset'); the default leaves it blank (checked in t_labsafe.js)
r = E.run({ ...base, labRows: [H, ['6', 'Troponin T', '<6', 'ng/L', '2024-02-28'], ['6', 'Troponin T', '10', 'ng/L', '2024-03-02']], ...fixed, pick: 'mean', censAgg: 'asset' });
w = E.tables(r, {}).find((s) => s.name === 'One row per patient');
ok(/includes < or >/.test(w.rows[0][w.head.indexOf('Troponin T qualifier')]), 'a mean that used a "<" result says so in the qualifier column');
const labT = { cols: H, rows: [['6', 'Troponin T', '<6', 'ng/L', '2024-03-01']] };
let o = RT.runTool(RT.byId.labs, { main: labT }, { fixdate: '2024-03-01', before: 5, after: 5 }, {});
ok(o.table.cols.includes('Troponin T qualifier') && o.table.rows[0][o.table.cols.indexOf('Troponin T qualifier')] === '<', 'pipeline step output keeps the "<"');
o = RT.runTool(RT.byId.labs, { main: labT }, { dup: 'exact' }, {});
ok(o.table.cols.includes('Qualifier') && o.table.rows[0][o.table.cols.indexOf('Qualifier')] === '<', 'clean-only pipeline output keeps the "<"');

// ---- Fix 3: the pipeline step runs with every anchor date kept, and date choice is unchanged.
const lab = { cols: H, rows: [['7', 'Creatinine', '1.0', 'mg/dL', '2024-03-01'], ['7', 'Creatinine', '1.4', 'mg/dL', '2024-06-01']] };
const anc = { cols: ['MRN', 'MRI date'], rows: [['7', '2024-03-02'], ['7', '2024-06-02']] };
const runM = (m) => RT.runTool(RT.byId.labs, { main: lab, other: anc }, { amrn: 'MRN', adate: 'MRI date', multi: m, before: 30, after: 30 }, {});
let each = null; try { each = runM('each'); } catch (e) { each = { err: e.message }; }
ok(each.table && each.table.rows.length === 2, 'audit H1: "Use every date" gives one row per anchor date (was a crash)');
const ci = (t, n) => t.cols.indexOf(n);
ok(each.table && each.table.rows.map((x) => x[ci(each.table, 'Creatinine (mg/dL)')]).join() === '1,1.4', 'each anchor date gets its own nearest value');
const f = runM('first'), l = runM('last');
ok(f.table.rows.length === 1 && f.table.rows[0][ci(f.table, 'Creatinine (mg/dL)')] === 1 && l.table.rows[0][ci(l.table, 'Creatinine (mg/dL)')] === 1.4, 'earliest and latest choices unchanged');

// ---- Fix 4: test names.
const det = E.detectAnalyte;
const NAMES = [['BUN/Creatinine ratio', 'buncr'], ['BUN/Cr ratio', 'buncr'], ['BUN:Creatinine', 'buncr'], ['Urea nitrogen/creatinine ratio', 'buncr'], ['BUN', 'bun'], ['Urea nitrogen', 'bun'], ['Blood urea nitrogen', 'bun'],
  ['Urea', 'urea'], ['Serum urea', 'urea'], ['Non-HDL cholesterol', 'nonhdl'], ['Non HDL', 'nonhdl'], ['HDL cholesterol', 'hdl'], ['HDL', 'hdl'], ['LDL/HDL ratio', ''], ['Cholesterol/HDL ratio', ''], ['HDL/LDL', ''],
  ['Total cholesterol', 'chol'], ['LDL cholesterol (calc)', 'ldl'], ['Free calcium', 'ica'], ['Ionized calcium', 'ica'], ['Calcium, ionized', 'ica'], ['iCa', 'ica'], ['Calcium', 'ca'], ['Calcium, total', 'ca'],
  ['Phosphatase, alkaline', 'alp'], ['Alkaline phosphatase', 'alp'], ['Phosphorus', 'phos'], ['Creatinine', 'creat'], ['Creatinine clearance', ''], ['Glucose', 'glucose']];
for (const [n, want] of NAMES) ok(det(n) === want, `name "${n}" -> ${want || 'not recognised'} (got ${det(n) || 'not recognised'})`);
r = one('Urea', '40', 'mg/dL');
ok(r.lab === 'Urea' && near(r.num, 40 / 6.006, 1e-4) && r.unit === 'mmol/L', 'audit H3: urea 40 mg/dL stays urea, 6.66 mmol/L (was BUN 40 mg/dL)');
ok(near(40 / 6.006 * 2.801, 40 * (28.014 / 60.06), 2e-3), 'reference: urea 40 mg/dL is about 18.7 mg/dL as BUN (urea N 28.014 / urea 60.06 g/mol), so the old reading was 2.14 times too high');
ok(near(1 / 6.006, 10 / MM.urea, 1e-4), 'reference: urea mg/dL to mmol/L factor equals 10/60.06');
r = one('Free calcium', '1.2', 'mmol/L');
ok(r.lab === 'Calcium, ionized' && near(r.num, 1.2) && r.unit === 'mmol/L', 'audit H3: free calcium 1.2 mmol/L stays ionized calcium 1.2 mmol/L (was total calcium 4.81 mg/dL)');
r = one('Ionized calcium', '4.8', 'mg/dL');
ok(near(r.num, 4.8 / (MM.ca / 10), 1e-4), 'ionized calcium mg/dL to mmol/L uses 40.078 g/mol');
r = one('BUN/Creatinine ratio', '20', '');
ok(r.lab === 'BUN/Creatinine ratio' && r.num === 20 && !r.excluded, 'BUN/creatinine ratio kept as its own lab, value unchanged');
r = one('Non-HDL cholesterol', '3.5', 'mmol/L');
ok(r.lab === 'Non-HDL cholesterol' && near(r.num, 3.5 * 38.67), 'non-HDL in mmol/L converted with the cholesterol factor 38.67');
ok(['buncr', 'nonhdl', 'ica', 'urea'].every((id) => { const a = E.ANALYTES.find((x) => x.id === id); return a.min == null && a.max == null; }), 'the four new labs have no default plausible range (left to the user)');
r = clean([['1', 'Free calcium', '9.0', 'mmol/L', '2024-03-01']]).recs[0];
ok(!r.excluded, 'a lab with no default range is not range-checked');

// ---- Fix 5: repeats are exact only.
r = clean([['1', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['1', 'Sodium', '142', 'mmol/L', '2024-03-01'], ['1', 'Sodium', '150', 'mmol/L', '2024-03-01']]);
ok(r.recs.filter((x) => !x.excluded).map((x) => x.num).join() === '140,142,150', 'audit H4: same-day sodium 140, 142, 150 all kept (142 was removed)');
r = clean([['1', 'Sodium', '140', 'mmol/L', '2024-03-01'], ['1', 'Sodium', '140', 'mmol/L', '2024-03-01']]);
ok(r.recs.filter((x) => x.excluded === 'duplicate').length === 1, 'an exact repeat is removed');
r = clean([['1', 'Creatinine', '1.0', 'mg/dL', '2024-03-01'], ['1', 'Creatinine', '88.4', 'umol/L', '2024-03-01']]);
ok(r.recs.filter((x) => x.excluded === 'duplicate').length === 1, 'the same result in two units, equal after conversion (1.0 mg/dL and 88.4 umol/L), is removed');
r = clean([['1', 'Creatinine', '1.0', 'mg/dL', '2024-03-01'], ['1', 'Creatinine', '88', 'umol/L', '2024-03-01']]);
ok(r.recs.filter((x) => x.excluded === 'duplicate').length === 0, 'two units that are not equal after conversion (1.0 mg/dL and 88 umol/L) are both kept');
r = clean([['1', 'Potassium', '<2.0', 'mmol/L', '2024-03-01'], ['1', 'Potassium', '2.0', 'mmol/L', '2024-03-01']]);
ok(r.recs.filter((x) => x.excluded === 'duplicate').length === 0, '"<2.0" and "2.0" are not repeats');
ok(/exact repeats/.test(r.log.join(' ')) && !/within 2|2%/.test(r.log.join(' ')), 'log describes exact repeats only');

console.log(fails ? `${fails} failed` : 'all passed');
process.exitCode = fails ? 1 : 0;
