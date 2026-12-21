// Tool 4 Time-varying splitter repro checks. Made-up data only. Run: node 04-time-varying-splitter-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
const run = (I, P) => RT.runTool(RT.byId.tvsplit, I, P, {});
const P0 = { mrn: 'MRN', start: 'Index', end: 'End', ev: 'Event', mrn2: 'MRN', xs: 'Start', xe: 'Stop' };
const C = (rows) => T(['MRN', 'Index', 'End', 'Event'], rows);
const X = (rows) => T(['MRN', 'Start', 'Stop'], rows);
const show = (t, o) => { console.log('\n### ' + t); o.table.rows.forEach((r) => console.log('  ' + r.slice(0, 5).join(' | '))); console.log('  tiles: ' + o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', ')); };
const R = {};
// 1 sample: event column guessed as "Smoking status"; every medication counts as exposure
{ const S = RT.sampleWorkspace().tables; const P = RT.resolve(RT.byId.tvsplit, {}, { main: S.Cohort, other: S.Medications }); const o = run({ main: S.Cohort, other: S.Medications }, {});
  console.log('\n### 1 sample guesses:', JSON.stringify(P)); R.sampleEventCol = P.ev; R.sampleEvents = o.table.rows.filter((r) => r[4] === 1).length; R.sampleExposed = o.report[0].items[2][0] + ' of ' + o.report[0].items[0][0]; }
// 2 leading zeros: exposure for "00123" attaches to cohort patient "123"
{ const o = run({ main: C([['123', '2024-01-01', '2024-12-31', 0]]), other: X([['00123', '2024-03-01', '2024-04-01']]) }, P0); show('2 leading zeros', o); R.zeros = o.table.rows.some((r) => r[3] === 1); }
// 3 blank cohort IDs pick up blank-ID exposure rows
{ const o = run({ main: C([['', '2024-01-01', '2024-12-31', 0], [null, '2024-01-01', '2024-12-31', 0]]), other: X([['', '2024-02-01', '2024-03-01']]) }, P0); show('3 blank IDs', o); R.blank = o.table.rows.filter((r) => r[3] === 1).length; }
// 4 repeated cohort ID: person-time counted twice
{ const o = run({ main: C([['1', '2024-01-01', '2024-12-31', 1], ['1', '2024-01-01', '2024-12-31', 1]]), other: X([]) }, P0); show('4 repeated cohort ID', o); R.dupRows = o.table.rows.length; R.dupEvents = o.table.rows.filter((r) => r[4] === 1).length; }
// 5 unreadable stop date treated as "still on"
{ const o = run({ main: C([['1', '2024-01-01', '2024-12-31', 0]]), other: X([['1', '2024-02-01', 'unknown']]) }, P0); show('5 unreadable stop date', o); R.badStop = o.table.rows.find((r) => r[3] === 1); }
// 6 exposure rows dropped without a count (unreadable start, stop before start, ID not in cohort)
{ const o = run({ main: C([['1', '2024-01-01', '2024-12-31', 0]]), other: X([['1', 'soon', '2024-03-01'], ['1', '2024-05-01', '2024-04-01'], ['9', '2024-02-01', '2024-03-01']]) }, P0); show('6 dropped exposure rows', o); R.dropped = o.report.map((x) => x.text || '').join(' '); }
// 7 zero-length follow-up: counted as a patient, no rows, event lost
{ const o = run({ main: C([['1', '2024-01-05 08:00', '2024-01-05 20:00', 1]]), other: X([]) }, P0); show('7 same-day follow-up with event', o); R.zero = o.table.rows.length + ' rows, tile patients ' + o.report[0].items[0][0]; }
// 8 event values not recognised become 0 (censored) silently
{ const o = run({ main: C([['1', '2024-01-01', '2024-06-01', 2], ['2', '2024-01-01', '2024-06-01', 'Died'], ['3', '2024-01-01', '2024-06-01', ''], ['4', '2024-01-01', '2024-06-01', 'Yes']]), other: X([]) }, P0); show('8 event values 2, Died, blank, Yes', o); R.events = o.table.rows.map((r) => r[4]).join(','); }
// 9 saved column missing: guessed column swapped in silently
{ const Cx = T(['MRN', 'Index', 'Last visit', 'Event'], [['1', '2024-01-01', '2024-12-31', 0]]); const P = RT.resolve(RT.byId.tvsplit, { ...P0, end: 'End' }, { main: Cx, other: X([]) }); console.log('\n### 9 saved "End" missing -> resolved end =', P.end); R.swap = P.end; }
// 10 output column name clash
{ const Cc = T(['MRN', 'Index', 'End', 'Event', 'Exposed'], [['1', '2024-01-01', '2024-12-31', 0, 'statin']]); const o = run({ main: Cc, other: X([]) }, P0); console.log('\n### 10 columns:', o.table.cols.join(' | ')); R.cols = o.table.cols.filter((c) => c === 'Exposed').length; }
// 11 stop day convention: one-day exposure (start = stop) dropped; stop day itself not exposed
{ const o = run({ main: C([['1', '2024-01-01', '2024-12-31', 0]]), other: X([['1', '2024-03-01', '2024-03-01'], ['1', '2024-05-01', '2024-05-02']]) }, P0); show('11 one-day exposures', o); R.oneDay = o.table.rows.filter((r) => r[3] === 1).map((r) => r[1] + '-' + r[2]).join(','); }
// 12 exposure starting on the event day: event period counted as exposed or not
{ const o = run({ main: C([['1', '2024-01-01', '2024-03-01', 1]]), other: X([['1', '2024-03-01', '']]) }, P0); show('12 exposure starts on the end/event day', o); R.evDay = o.table.rows.map((r) => r.slice(1, 5).join('/')).join(' ; '); }
// 13 speed: 50,000 patients x 4 exposure rows
{ const cr = [], xr = []; for (let i = 0; i < 50000; i++) { const m = String(1e6 + i); cr.push([m, '2023-01-01', '2024-12-31', i % 5 === 0 ? 1 : 0]); for (let j = 0; j < 4; j++) xr.push([m, `2023-${String(1 + j * 3).padStart(2, '0')}-01`, `2023-${String(2 + j * 3).padStart(2, '0')}-15`]); }
  const t0 = Date.now(); const o = run({ main: C(cr), other: X(xr) }, P0); R.speed = `${Date.now() - t0} ms, ${o.table.rows.length} periods`; }
console.log('\nRESULTS', JSON.stringify(R, null, 1));
