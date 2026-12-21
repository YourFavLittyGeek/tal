// Tool 6 Exposure windows repro checks. Made-up data only. Run: node 06-exposure-windows-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'fixtures/sample2.js'));
const C = (rows) => ({ cols: ['MRN', 'Anchor'], rows });
const M = (rows, cols) => ({ cols: cols || ['MRN', 'Drug', 'Start', 'Stop'], rows });
const P0 = { mrn: 'MRN', anchor: 'Anchor', mrn2: 'MRN', drug: 'Drug', xs: 'Start', xe: 'Stop', supply: '', filter: 'apixaban\nwarfarin', by: 'any', look: 90, grace: 0, nostop: 'ongoing' };
const run = (c, m, P) => RT.runTool(RT.byId.exposure, { main: C(c), other: M(m.rows || m, m.cols) }, { ...P0, ...P }, {});
const err = (f) => { try { f(); return 'ran'; } catch (e) { return 'error: ' + e.message; } };
const show = (t, o) => { console.log('\n### ' + t); console.log('  ' + o.table.cols.join(' | ')); o.table.rows.forEach((r) => console.log('  ' + r.join(' | '))); console.log('  report: ' + JSON.stringify(o.report)); };
const R = {};
// 0 sample data: what the page guesses
{ const S = RT.sampleWorkspace().tables; R.sampleGuess = RT.resolve(RT.byId.exposure, {}, { main: S.Cohort, other: S.Medications }); const o = RT.runTool(RT.byId.exposure, { main: S.Cohort, other: S.Medications }, {}, {}); R.sampleBars = o.report[0].items; }
// 1 leading zeros: patient 00123 picks up patient 123's warfarin
{ const o = run([['00123', '2024-03-01'], ['123', '2024-03-01']], [['123', 'warfarin', '2024-01-01', '']]); show('1 leading zeros', o); R.zeros = o.table.rows.map((r) => r[0] + '=' + r[2]).join(', '); }
// 2 blank cohort ID picks up blank-ID medication rows
{ const o = run([['', '2024-03-01'], ['7', '2024-03-01']], [['', 'apixaban', '2024-01-01', '']]); show('2 blank IDs', o); R.blankId = o.table.rows.map((r) => (r[0] || '(blank)') + '=' + r[2]).join(', '); }
// 3 repeated cohort ID counted twice in the chart
{ const o = run([['5', '2024-03-01'], ['5', '2024-03-01']], [['5', 'apixaban', '2024-01-01', '']]); show('3 repeated cohort row', o); R.repeatBars = o.report[0].items; }
// 4 unreadable stop date ("unknown") treated as still on; no count
{ const o = run([['8', '2025-06-01']], [['8', 'warfarin', '2024-01-01', 'unknown']]); show('4 stop "unknown", anchor 17 months later', o); R.unknownStop = o.table.rows[0][2] + ' / note: ' + JSON.stringify(o.report[1]); }
// 5 stop before start (typo) still counts in the look-back window
{ const o = run([['9', '2024-03-01']], [['9', 'warfarin', '2024-02-20', '2024-02-10']]); show('5 stop 10 days before start', o); R.stopBeforeStart = 'at anchor ' + o.table.rows[0][2] + ', look-back ' + o.table.rows[0][3]; }
// 6 grace days shift the "days since stop" figure
{ const o = run([['10', '2024-03-01']], [['10', 'warfarin', '2023-06-01', '2024-01-01']], { grace: 30 }); show('6 stop 2024-01-01, grace 30, anchor 2024-03-01 (true days since stop = 60)', o); R.graceSince = o.table.rows[0][5]; }
// 7 time of day: same-day stop and same-day start are missed when the anchor has a time
{ const o = run([['11', '2024-01-01 14:00'], ['12', '2024-01-01']], [['11', 'warfarin', '2023-06-01', '2024-01-01'], ['12', 'warfarin', '2024-01-01 15:00', '']]); show('7 time of day', o); R.timeOfDay = o.table.rows.map((r) => r[0] + '=' + r[2]).join(', '); }
// 8 start on the anchor day counts as "at anchor"
{ const o = run([['13', '2024-01-01']], [['13', 'warfarin', '2024-01-01', '']]); show('8 start on anchor day', o); R.startOnAnchor = o.table.rows[0][2]; }
// 9 a drug not in the reference list never matches the filter
{ const o = run([['14', '2024-03-01'], ['21', '2024-03-01']], [['14', 'Drugzumab 10 mg', '2024-02-01', ''], ['21', 'drugzumab', '2024-02-01', '']], { filter: 'drugzumab' }); show('9 made-up drug outside the reference list: with a dose (14) and bare name (21)', o); R.offList = o.table.rows.map((r) => r[0] + '=' + r[2]).join(', '); }
// 10 a misspelt drug in the filter gives no warning
{ const o = run([['15', '2024-03-01']], [['15', 'apixaban', '2024-02-01', '']], { filter: 'apixiban\nwarfarin' }); show('10 filter typo apixiban', o); R.typo = JSON.stringify(o.report); }
// 11 blank filter: each unmatched drug text becomes its own set of columns, named after the raw text
{ const o = run([['20', '2024-03-01']], [['20', 'Drugzumab 10 mg', '2024-02-01', ''], ['20', 'drugzumab 20 mg', '2024-02-01', ''], ['20', 'study drug A', '2024-02-01', '']], { filter: '', by: 'class' }); R.blankFilterCols = o.table.cols.slice(2).filter((c, i) => i % 4 === 0).join(' ; ') + ' (' + (o.table.cols.length - 2) + ' columns)'; }
// 12 look-back left blank or negative
{ const o = run([['16', '2024-03-01']], [['16', 'warfarin', '2023-06-01', '2024-02-20']], { look: '' }); show('12a look-back blank', o); R.lookBlank = o.table.cols[3] + ' = ' + o.table.rows[0][3]; }
{ const o = run([['16', '2024-03-01']], [['16', 'warfarin', '2023-06-01', '2024-02-20']], { look: -30 }); R.lookNeg = o.table.cols[3] + ' = ' + o.table.rows[0][3]; }
// 13 days supply written as text
{ const o = run([['17', '2024-03-20']], M([['17', 'warfarin', '2024-01-01', '30 days']], ['MRN', 'Drug', 'Start', 'Supply']), { xe: '', supply: 'Supply' }); R.supplyText = '"30 days" supply, anchor 79 days later: at anchor ' + o.table.rows[0][2]; }
{ const o = run([['17', '2024-03-20']], M([['17', 'warfarin', '2024-01-01', '30']], ['MRN', 'Drug', 'Start', 'Supply']), { xe: '', supply: 'Supply' }); R.supplyNum = '30 supply, anchor 79 days later: at anchor ' + o.table.rows[0][2]; }
// 14 blank or unreadable anchors give blank cells with no count
{ const o = run([['18', ''], ['19', 'soon']], [['18', 'warfarin', '2024-01-01', '']]); R.blankAnchor = o.table.rows.map((r) => r[0] + '=' + JSON.stringify(r[2])).join(', ') + ' / notes: ' + JSON.stringify(o.report.slice(1)); }
// 15 saved column missing is swapped for a guess
{ const m = { cols: ['MRN', 'Drug', 'Start', 'End of supply'], rows: [] }; R.swap = RT.resolve(RT.byId.exposure, { ...P0, xe: 'Stop' }, { main: C([]), other: m }).xe; }
// 16 supply guess picks an unrelated "days" column
{ const m = { cols: ['MRN', 'Drug', 'Start', 'Stop', 'Hospital days'], rows: [] }; R.supplyGuess = RT.resolve(RT.byId.exposure, {}, { main: C([]), other: m }).supply; }
// 17 speed: 50k patients, 10 medication rows each, two classes
{ const c = [], m = []; for (let i = 0; i < 50000; i++) { c.push([String(i), '2024-03-01']); for (let j = 0; j < 10; j++) m.push([String(i), j % 2 ? 'warfarin' : 'apixaban', '2023-0' + (1 + j % 9) + '-01', '']); }
  const t = Date.now(); run(c, m, { by: 'class' }); R.speed = (Date.now() - t) + ' ms for 50k patients x 10 rows'; }
console.log('\n=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v)));
