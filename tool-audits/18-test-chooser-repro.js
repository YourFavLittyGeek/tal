// Tool 18 Test chooser repro checks. Made-up data only. Run: node 18-test-chooser-repro.js <path to source/app>
// The statistics themselves were compared with scipy 1.18.1 by 18-stats-vs-scipy (gen.js + cmp.py); see the audit.
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
const run = (t, P) => { const o = RT.runTool(RT.byId.testchoose, { main: t }, P, {}); const pick = o.report.find((x) => x.type === 'pick'); const note = o.report.find((x) => x.type === 'note' && /Ran the/.test(x.text || '')); return `recommended: ${pick.main} | ${note ? note.text.split('.')[0] : ''} | groups: ${o.table.rows.map((r) => r[0] + ' n=' + r[1]).join(', ')}`; };
const R = {};
// 1 binary 0/1 outcome between two groups is treated as ordinal: Mann-Whitney, not chi-square/Fisher
{ const rows = []; for (let i = 0; i < 60; i++) rows.push([i % 2 ? 'Drug' : 'Placebo', i % 5 === 0 ? 1 : 0]); R.binary01 = run(T(['Arm', 'Died'], rows), { goal: 'compare', out: 'Died', grp: 'Arm' }); }
// 2 same binary outcome written Yes/No goes to chi-square/Fisher
{ const rows = []; for (let i = 0; i < 60; i++) rows.push([i % 2 ? 'Drug' : 'Placebo', i % 5 === 0 ? 'Yes' : 'No']); R.binaryYesNo = run(T(['Arm', 'Died'], rows), { goal: 'compare', out: 'Died', grp: 'Arm' }); }
// 3 categories differ only in case or spacing: "Yes" and "yes" become separate categories
{ const rows = []; for (let i = 0; i < 40; i++) rows.push([i % 2 ? 'A' : 'B', ['Yes', 'yes', 'No', 'NO'][i % 4]]); R.caseCats = run(T(['Group', 'Smoker'], rows), { goal: 'compare', out: 'Smoker', grp: 'Group' }); }
// 4 paired yes/no outcome set to "Categories": recommends McNemar but runs Wilcoxon
{ const rows = []; for (let i = 0; i < 30; i++) rows.push([i % 3 ? 1 : 0, i % 4 ? 1 : 0]); R.pairedCat = run(T(['Before', 'After'], rows), { goal: 'paired', out: 'Before', grp: 'After', otype: 'cat' }); }
// 5 values that are not numbers ("<5", "n/a") are dropped from the groups with no count
{ const rows = [['A', 10], ['A', 12], ['A', '<5'], ['A', 'n/a'], ['A', 11], ['B', 20], ['B', 21], ['B', 22], ['B', '<5']]; R.textValues = run(T(['Group', 'Value'], rows), { goal: 'compare', out: 'Value', grp: 'Group', otype: 'num' }) + '   (9 rows, 3 not numbers)'; }
// 6 "Unknown" or "NA" in the group column becomes its own group
{ const rows = []; for (let i = 0; i < 30; i++) rows.push([['Drug', 'Placebo', 'Unknown'][i % 3], 50 + i]); R.unknownGroup = run(T(['Arm', 'Score'], rows), { goal: 'compare', out: 'Score', grp: 'Arm' }); }
// 7 small groups use the normal approximation for rank tests (exact p differs)
{ const St = require(path.join(D, 'stats.js')); R.smallMW = 'Mann-Whitney [1,2,3] vs [4,5,6,7]: p ' + St.mannWhitney([1, 2, 3], [4, 5, 6, 7]).p.toFixed(4) + ' (exact two-sided p is 2/35 = 0.0571)'; }
// 8 sample
{ const S = RT.sampleWorkspace().tables; R.sample = run(S.Cohort, { goal: 'compare', out: 'NIHSS admission', grp: 'Anticoagulant' }); }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
{ const rows = []; for (let i = 0; i < 40; i++) rows.push([i % 2 ? 'A' : 'B', ['Yes', 'yes', 'No', 'NO'][i % 4]]); const o = RT.runTool(RT.byId.testchoose, { main: T(['Group', 'Smoker'], rows) }, { goal: 'compare', out: 'Smoker', grp: 'Group' }, {}); console.log('caseCats summary:\n   ' + o.table.rows.map((r) => r[0] + ': ' + r[2]).join(' | ')); }
