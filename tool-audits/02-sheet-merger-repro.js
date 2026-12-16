// Tool 2 Sheet merger repro checks. Made-up data only. Run: node repro.js <path-to-source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js'));
const T = (cols, rows) => ({ cols, rows });
const run = (I, P) => RT.runTool(RT.byId.merge, I, P, {});
const show = (title, out) => { console.log('\n### ' + title); console.log(out.table.cols.join(' | ')); out.table.rows.forEach((r) => console.log(r.map((v) => v == null ? '·' : v).join(' | '))); if (out.extras[0]) console.log('missing sheet:', JSON.stringify(out.extras[0].table.rows)); console.log('log:', out.log.join(' ')); };
const res = {};
// 1 blank IDs join each other
{ const A = T(['MRN', 'Age'], [['101', 60], ['', 70], [null, 80]]); const B = T(['MRN', 'mRS'], [['101', 2], ['', 5]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', how: 'left' }); show('1 blank IDs', o);
  res.blankJoin = o.table.rows.filter((r) => (r[0] == null || r[0] === '') && r[2] === 5).length; }
// 2 first key case-sensitive, second key not
{ const A = T(['Study ID', 'Age'], [['ab12', 60]]); const B = T(['Study ID', 'mRS'], [['AB12', 2]]);
  const o = run({ main: A, other: B }, { k1: 'Study ID', k2: 'Study ID' }); show('2 case of ID', o); res.caseMiss = o.table.rows[0][2] == null; }
// 3 non-integer numeric ID rounded
{ const A = T(['MRN', 'Age'], [[101.4, 60], [101.6, 61]]); const B = T(['MRN', 'mRS'], [[101, 1], [102, 2]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN' }); show('3 decimal IDs', o); res.decimal = o.table.rows.map((r) => r[2]).join(','); }
// 4 date second key: xlsx text vs csv text vs date with time
{ const A = T(['MRN', 'Visit date', 'Age'], [['101', '2024-01-05', 60], ['102', '2024-02-10', 61], ['103', '2024-03-01', 62]]);
  const B = T(['MRN', 'Visit date', 'mRS'], [['101', '1/5/2024', 1], ['102', '2024-02-10 08:30', 2], ['103', '2024-03-01', 3]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', k1b: 'Visit date', k2b: 'Visit date' }); show('4 date key formats', o); res.dateMatched = o.table.rows.filter((r) => r[3] != null).length; }
// 5 second key set on one side only
{ const A = T(['MRN', 'Visit date', 'Age'], [['101', '2024-01-05', 60]]); const B = T(['MRN', 'Visit date', 'mRS'], [['101', '2024-01-05', 1]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', k1b: 'Visit date' }); show('5 second key only in first table', o); res.oneSided = o.table.rows[0][o.table.cols.indexOf('mRS')]; }
// 6 outer + keep all loses repeated second-table-only rows
{ const A = T(['MRN', 'Age'], [['101', 60]]); const B = T(['MRN', 'mRS'], [['101', 1], ['202', 3], ['202', 4]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', how: 'outer', many: 'all' }); show('6 outer + keep all', o); res.outerAll = o.table.rows.filter((r) => r[0] === '202').length; }
// 7 column-name clash makes duplicate names
{ const A = T(['MRN', 'Age'], [['101', 60]]); const B = T(['MRN', 'Age', 'Age (2)'], [['101', 61, 62]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN' }); show('7 name clash', o); res.dupCols = o.table.cols.length - new Set(o.table.cols.map((c) => c.toLowerCase())).size; }
// 8 saved key column missing: silently swapped to the guessed ID column
{ const A = T(['MRN', 'Study ID', 'Age'], [['101', 'S9', 60]]); const B = T(['MRN', 'mRS'], [['101', 2]]);
  const A2 = T(['MRN', 'Age'], [['101', 60]]);
  const o = run({ main: A2, other: B }, { k1: 'Study ID', k2: 'MRN' }); show('8 saved key "Study ID" not in table', o); res.swapped = o.log[0]; }
// 9 saved key column missing and nothing to guess: every row matches the first row
{ const A = T(['Code', 'Age'], [['101', 60], ['102', 61]]); const B = T(['Code', 'mRS'], [['101', 1], ['102', 2]]);
  let o, err = null; try { o = run({ main: A, other: B }, { k1: 'Patient code', k2: 'Code' }); show('9 key not found, no guess', o); } catch (e) { err = e.message; console.log('\n### 9 error:', err); }
  res.noGuess = err || o.table.rows.map((r) => r[2]).join(','); }
// 10 optional second key renamed upstream: dropped silently
{ const A = T(['MRN', 'Date of visit', 'Age'], [['101', '2024-01-05', 60]]); const B = T(['MRN', 'Visit date', 'mRS'], [['101', '2024-01-05', 1], ['101', '2024-06-01', 4]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', k1b: 'Visit date', k2b: 'Visit date' }); show('10 second key missing in first table', o); res.dropKey = o.log[0]; }
// 11 tiles and missing sheet with repeated first-table keys
{ const A = T(['MRN', 'Age'], [['101', 60], ['101', 61], ['303', 70], ['303', 71]]); const B = T(['MRN', 'mRS'], [['101', 1], ['101', 2]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN' }); show('11 repeated keys in first table', o);
  const tiles = JSON.stringify(o.report[0]).match(/\d+/g); console.log('tiles html numbers:', tiles && tiles.slice(0, 8)); res.missRows = o.extras[0].table.rows.length; }
// 12 leading zeros: digits only
{ const A = T(['MRN', 'Age'], [['00123', 60], ['A-0123', 61]]); const B = T(['MRN', 'mRS'], [[123, 1], ['A-123', 2]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN' }); show('12 leading zeros', o); }
// 13 big made-up merge timing
{ const n = 200000; const A = T(['MRN', 'x'], Array.from({ length: n }, (_, i) => [String(i), i])); const B = T(['MRN', 'y'], Array.from({ length: n }, (_, i) => [String(i * 2), i]));
  const t0 = Date.now(); const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', how: 'outer' }); res.big = `${n}x${n} outer: ${o.table.rows.length} rows in ${Date.now() - t0} ms`; }
console.log('\nRESULTS', JSON.stringify(res, null, 1));
