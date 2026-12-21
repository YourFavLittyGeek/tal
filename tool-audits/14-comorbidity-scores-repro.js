// Tool 14 Comorbidity scores repro checks. Made-up patients and codes only. Run: node 14-comorbidity-scores-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
const run = (dx, pts, P = {}) => RT.runTool(RT.byId.comorb, pts ? { main: dx, other: pts } : { main: dx }, { which: 'both', look: 365, ...P }, {});
const show = (o) => { const c = o.table.cols; const ci = c.indexOf('Charlson index'), cq = c.indexOf('Charlson index (Quan 2011 weights)'), vw = c.indexOf('Elixhauser van Walraven score'); return o.table.rows.map((r) => `${r[0]}: CCI ${r[ci]}, Quan ${r[cq]}, vW ${r[vw]}`).join('; ') + '  | ' + o.report[0].items.map((x) => x.join(' ')).join(', '); };
const R = {};
{ const S = RT.sampleWorkspace().tables; const o = RT.runTool(RT.byId.comorb, { main: S.Diagnoses, other: S.Cohort }, { which: 'both', look: 365 }, {}); R.sample = o.report[0].items.map((x) => x.join(' ')).join(', ') + ' | params used: pidx=' + (o.params ? o.params.pidx : '(see resolve)'); }
// 1 known weights: CHF + metastatic cancer + diabetes with complications
{ const dx = T(['MRN', 'ICD-10 Code', 'Diagnosis Date'], [['P1', 'I50.9', '2024-01-01'], ['P1', 'C78.0', '2024-01-01'], ['P1', 'E11.21', '2024-01-01'], ['P1', 'E11.9', '2024-01-01']]);
  R.weights = show(run(dx)) + '   (hand check: Charlson 1+6+2=9; Quan 2+6+1=9; vW CHF 7 + metastatic 12 + diabetes 0 = 19)'; }
// 2 patient with blank index date: codes after the index of others are used
{ const dx = T(['MRN', 'ICD-10 Code', 'Diagnosis Date'], [['P1', 'I50.9', '2025-01-01'], ['P2', 'I50.9', '2025-01-01']]); const pts = T(['MRN', 'Index Date'], [['P1', '2024-06-01'], ['P2', '']]);
  R.blankIndex = show(run(dx, pts, { pmrn: 'MRN', pidx: 'Index Date' })) + '   (both codes are after June 2024; P2 has no index date)'; }
// 3 index-date guess picks the first column with "date" (Date of birth)
{ const dx = T(['MRN', 'ICD-10 Code', 'Diagnosis Date'], [['P1', 'I50.9', '2024-05-01']]); const pts = T(['MRN', 'Date of birth', 'Index Date'], [['P1', '1950-01-01', '2024-06-01']]);
  R.indexGuess = show(run(dx, pts, { pmrn: 'MRN' })) + '   (pidx left to the guess; code is 31 days before index)'; }
// 4 code-column guess picks "Diagnosis date" when it comes first
{ const dx = T(['MRN', 'Diagnosis date', 'ICD code'], [['P1', '2024-05-01', 'I50.9']]); R.codeGuess = show(run(dx)) + '   (code column left to the guess)'; }
// 5 unreadable diagnosis dates are counted as "outside the window"
{ const dx = T(['MRN', 'ICD-10 Code', 'Diagnosis Date'], [['P1', 'I50.9', 'unknown'], ['P1', 'C78.0', '2024-02-30']]); const pts = T(['MRN', 'Index Date'], [['P1', '2024-06-01']]);
  R.badDates = show(run(dx, pts, { pmrn: 'MRN', pidx: 'Index Date' })); }
// 6 several codes in one cell: only the first is read
{ const dx = T(['MRN', 'ICD-10 Code'], [['P1', 'I10; C78.0'], ['P2', 'C78.0, I10']]); R.multiCell = show(run(dx)) + '   (both cells hold the same two codes)'; }
// 7 ICD-9 codes give zero with no warning and are counted as used
{ const dx = T(['MRN', 'ICD-10 Code'], [['P1', '428.0'], ['P1', '197.0']]); R.icd9 = show(run(dx)) + '   (ICD-9 heart failure and metastasis)'; }
// 8 leading zeros merge patients
{ const dx = T(['MRN', 'ICD-10 Code'], [['00123', 'C78.0'], ['123', 'I50.9']]); R.zeros = show(run(dx)); }
// 9 code on the index day is used; code the day after is not
{ const dx = T(['MRN', 'ICD-10 Code', 'Diagnosis Date'], [['P1', 'I50.9', '2024-06-01'], ['P2', 'I50.9', '2024-06-02']]); const pts = T(['MRN', 'Index Date'], [['P1', '2024-06-01'], ['P2', '2024-06-01']]);
  R.indexDay = show(run(dx, pts, { pmrn: 'MRN', pidx: 'Index Date' })); }
// 10 speed
{ const n = 200000; const codes = ['I50.9', 'E11.9', 'I10', 'C78.0', 'J44.1', 'N18.3', 'F32.9', 'Z00.0']; const dx = T(['MRN', 'ICD-10 Code'], Array.from({ length: n * 5 }, (_, i) => ['P' + (i % n), codes[i % 8]]));
  const t = Date.now(); run(dx); R.speed = (Date.now() - t) + ' ms for 1M code rows, 200k patients'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
