// Tool 15 Stroke and bleeding risk scores repro checks. Made-up patients only. Run: node 15-risk-scores-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
const run = (t, P = {}) => { const o = RT.runTool(RT.byId.riskscores, { main: t }, P, {}); const c = o.table.cols; return { o, rows: o.table.rows.map((r) => `${r[0]}: VASc ${r[c.indexOf('CHA2DS2-VASc')]}, HAS-BLED ${r[c.indexOf('HAS-BLED')]}`).join('; '), used: Object.entries(o.params || {}).filter(([, v]) => v).map(([k, v]) => k + '=' + v).join(', '), note: o.report[1].text || JSON.stringify(o.report[1]).slice(0, 200) }; };
const R = {};
{ const S = RT.sampleWorkspace().tables; const x = run(S.Cohort); R.sample = 'columns used: ' + x.used + ' | ' + x.o.report[0].items.map((i) => i.join(' ')).join(', '); }
// 1 hand check: 76-year-old woman with HF, HTN, DM, prior stroke, vascular disease = 9; HAS-BLED with HTN, stroke, elderly = 3
{ const t = T(['ID', 'Age', 'Sex', 'Heart failure', 'Hypertension', 'Diabetes', 'Prior stroke', 'Vascular disease'], [['P1', 76, 'F', 'Yes', 'Yes', 'Yes', 'Yes', 'Yes'], ['P2', 64, 'M', 'No', 'No', 'No', 'No', 'No']]);
  R.handCheck = run(t).rows + '   (expected P1 VASc 9, HAS-BLED 3; P2 0 and 0)'; }
// 2 stroke guess /stroke|tia|thrombo/ matches "Dementia" (contains "tia") when it comes first
{ const t = T(['ID', 'Age', 'Sex', 'Dementia', 'Prior stroke'], [['P1', 60, 'M', 'Yes', 'No']]); const x = run(t); R.dementiaAsStroke = x.rows + ' | ' + x.used + '   (no stroke; expected VASc 0)'; }
// 3 vascular guess /vasc/ matches "Cerebrovascular disease" first, so a stroke counts 3 points
{ const t = T(['ID', 'Age', 'Sex', 'Cerebrovascular disease', 'Prior stroke', 'Vascular disease'], [['P1', 60, 'M', 'Yes', 'Yes', 'No']]); const x = run(t); R.cerebroAsVasc = x.rows + ' | ' + x.used + '   (stroke only; expected VASc 2)'; }
// 4 labile INR guess /labile|inr/ picks a plain INR value column: any INR above 0 counts as labile
{ const t = T(['ID', 'Age', 'Sex', 'INR'], [['P1', 50, 'M', 1.1]]); const x = run(t); R.inrValue = x.rows + ' | ' + x.used + '   (INR 1.1; expected HAS-BLED 0)'; }
// 5 bleeding guess /bleed/ picks an outcome column
{ const t = T(['ID', 'Age', 'Sex', 'Major bleeding at 1 year'], [['P1', 50, 'M', 'Yes']]); const x = run(t); R.bleedOutcome = x.rows + ' | ' + x.used + '   (a follow-up outcome feeds the baseline score)'; }
// 6 blank or text age counts as under 65, with no count
{ const t = T(['ID', 'Age', 'Sex'], [['P1', '', 'M'], ['P2', '80 years', 'M'], ['P3', 80, 'M']]); R.age = run(t).rows + '   (P1 blank, P2 "80 years", P3 80)'; }
// 7 sex coding: only F, W or 2 count as female; 1 = female and blank both scored as male
{ const t = T(['ID', 'Age', 'Sex'], [['P1', 50, 'Female'], ['P2', 50, '2'], ['P3', 50, '1'], ['P4', 50, ''], ['P5', 50, 'Unknown']]); R.sex = run(t).rows; }
// 8 "Unknown" in a yes/no column counts as 0 with no count; a numeric column counts any value above 0
{ const t = T(['ID', 'Age', 'Sex', 'Hypertension', 'Renal eGFR'], [['P1', 50, 'M', 'Unknown', 90], ['P2', 50, 'M', 'Yes', 0]]); const x = run(t, { renal: 'Renal eGFR' }); R.unknownAndNumeric = x.rows + '   (P1 eGFR 90 counted as abnormal renal function)'; }
// 9 note: with missing columns the hypertension caveat is not shown
{ const t = T(['ID', 'Age', 'Sex', 'Hypertension'], [['P1', 50, 'M', 'Yes']]); R.note = run(t).note; }
// 10 speed
{ const n = 500000; const t = T(['ID', 'Age', 'Sex', 'Hypertension', 'Diabetes'], Array.from({ length: n }, (_, i) => ['P' + i, 40 + (i % 50), i % 2 ? 'F' : 'M', i % 3 ? 'Yes' : 'No', i % 5 ? 'No' : 'Yes'])); const t0 = Date.now(); run(t); R.speed = (Date.now() - t0) + ' ms for 500k patients'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
