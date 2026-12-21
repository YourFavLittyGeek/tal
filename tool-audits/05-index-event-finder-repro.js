// Tool 5 Index event finder repro checks. Made-up data only. Run: node 05-index-event-finder-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (rows) => ({ cols: ['MRN', 'Code', 'Date'], rows });
const P0 = { mrn: 'MRN', date: 'Date', what: 'Code', how: 'code' };
const run = (rows, P) => RT.runTool(RT.byId.index, { main: T(rows) }, { ...P0, ...P }, {});
const err = (f) => { try { f(); return 'ran'; } catch (e) { return 'error: ' + e.message; } };
const show = (t, o) => { console.log('\n### ' + t); o.table.rows.forEach((r) => console.log('  ' + r.join(' | '))); console.log('  tiles: ' + o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', ')); };
const R = {};
// 1 code ranges that cannot be expanded silently match nothing
R.codeList = { 'A00-B99': RT.codeList('A00-B99'), 'C7A-C7B': RT.codeList('C7A-C7B'), 'I1-I15': RT.codeList('I1-I15'), 'I63.0-I63.9': RT.codeList('I63.0-I63.9').length + ' prefixes' };
{ const o = run([['1', 'A41.9', '2024-01-01'], ['2', 'B20', '2024-01-01']], { terms: 'A00-B99' }); show('1 range A00-B99', o); R.rangeHits = o.table.rows.length; }
// 2 leading zeros: two patients merged, output ID loses its zeros
{ const o = run([['00123', 'I63.9', '2024-01-01'], ['123', 'I63.9', '2023-06-01']], { terms: 'I63' }); show('2 leading zeros', o); R.zeros = o.table.rows.map((r) => r[0] + ' ' + r[1]).join('; '); }
// 3 two codes on the same day count as "2 events within 365 days"
{ const o = run([['1', 'I63.9', '2024-01-01'], ['1', 'I63.9', '2024-01-01']], { terms: 'I63', minN: 2, within: 365 }); show('3 same-day duplicate meets the two-event rule', o); R.sameDay = o.table.rows.length; }
// 4 "last qualifying date" with two events needed returns an earlier date
{ const o = run([['1', 'I63', '2024-01-01'], ['1', 'I63', '2024-02-01'], ['1', 'I63', '2024-03-01']], { terms: 'I63', minN: 2, which: 'last' }); show('4 last with two events (true last is 2024-03-01)', o); R.last2 = o.table.rows[0][1]; }
// 5 blank "within" becomes 0 days (same day only)
{ const o = run([['1', 'I63', '2024-01-01'], ['1', 'I63', '2024-01-02']], { terms: 'I63', minN: 2, within: '' }); show('5 within left blank', o); R.blankWithin = o.table.rows.length; }
// 6 a non-whole "events needed" crashes
R.fracN = err(() => run([['1', 'I63', '2024-01-01'], ['1', 'I63', '2024-01-02'], ['1', 'I63', '2024-01-03']], { terms: 'I63', minN: 2.5 }));
// 7 a bad pattern gives a raw error
R.badRegex = err(() => run([['1', 'I63', '2024-01-01']], { how: 'regex', terms: 'I63(' }));
// 8 codes inside text are missed in code mode
{ const o = run([['1', 'Stroke (I63.9)', '2024-01-01'], ['2', ' i63.9 ', '2024-01-01']], { terms: 'I63' }); show('8 code inside text vs spaced lower-case code', o); R.inText = o.table.rows.map((r) => r[0]).join(','); }
// 9 blank IDs dropped without a count
{ const o = run([['', 'I63', '2024-01-01'], ['1', 'I63', '2024-01-01']], { terms: 'I63' }); show('9 blank ID', o); R.blankId = o.report[0].items.map((x) => x[0]).join(','); }
// 10 saved column missing is swapped for a guess
{ const t = { cols: ['MRN', 'Code', 'Event time'], rows: [] }; R.swap = RT.resolve(RT.byId.index, { ...P0, date: 'Date' }, { main: t }).date; }
// 11 sample default run
{ const S = RT.sampleWorkspace().tables; const o = RT.runTool(RT.byId.index, { main: S.Diagnoses }, {}, {}); R.sample = o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', '); R.sampleParams = JSON.stringify(o.params); }
// 12 speed: 500,000 events
{ const rows = []; for (let i = 0; i < 500000; i++) rows.push([String(1e6 + (i % 50000)), i % 3 ? 'I10' : 'I63.9', `2023-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`]);
  const t0 = Date.now(); const o = run(rows, { terms: 'I63', minN: 2 }); R.speed = `${Date.now() - t0} ms, ${o.table.rows.length} patients`; }
console.log('\nRESULTS', JSON.stringify(R, null, 1));
