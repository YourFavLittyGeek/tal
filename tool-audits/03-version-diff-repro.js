// Tool 3 Version diff repro checks. Made-up data only. Run: node 03-version-diff-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js'));
const T = (cols, rows) => ({ cols, rows });
const run = (I, P) => RT.runTool(RT.byId.diff, I, P, {});
const show = (title, o) => { console.log('\n### ' + title); o.table.rows.forEach((r) => console.log('  ' + r.map((v) => (v === '' ? '·' : v)).join(' | '))); const n = o.report.filter((x) => x.type === 'note').map((x) => x.text).filter(Boolean); if (n.length) console.log('  notes:', n.join(' / ')); console.log('  tiles:', o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', ')); };
const res = {};
// 1 repeated keys: extra rows in the new version and in the old version are not reported
{ const O = T(['MRN', 'Lab', 'Value'], [['1', 'Na', 140], ['2', 'Na', 138], ['2', 'Na', 150]]);
  const N = T(['MRN', 'Lab', 'Value'], [['1', 'Na', 140], ['1', 'Na', 141], ['2', 'Na', 150]]);
  const o = run({ main: N, other: O }, { keys: ['MRN', 'Lab'] }); show('1 repeated keys (new: extra Na 141 for MRN 1; old: two rows for MRN 2)', o); res.dup = o.table.rows.length; }
// 2 key column missing in the new version: silently dropped from the key
{ const O = T(['MRN', 'Visit', 'mRS'], [['1', 'v1', 2], ['1', 'v2', 3]]); const N = T(['MRN', 'Visit no', 'mRS'], [['1', 'v1', 2], ['1', 'v2', 4]]);
  let o, e = ''; try { o = run({ main: N, other: O }, { keys: ['MRN', 'Visit'] }); show('2 key "Visit" missing in new version', o); } catch (x) { e = x.message; console.log('\n### 2 error:', e); } res.missingKeyNew = e || o.table.rows.length + ' rows'; }
// 3 key column missing everywhere: falls back to the first column
{ const O = T(['Code', 'x'], [['A', 1], ['A', 2]]); const N = T(['Code', 'x'], [['A', 1], ['A', 3]]);
  let o, e = ''; try { o = run({ main: N, other: O }, { keys: ['Study ID'] }); show('3 key "Study ID" not in either table', o); } catch (x) { e = x.message; console.log('\n### 3 error:', e); } res.noKey = e || 'ran'; }
// 4 blank keys collapse into one
{ const O = T(['MRN', 'Age'], [['', 50], ['', 60], ['3', 70]]); const N = T(['MRN', 'Age'], [['', 51], ['', 61], ['3', 70]]);
  const o = run({ main: N, other: O }, { keys: ['MRN'] }); show('4 blank keys', o); res.blank = o.table.rows.length; }
// 5 key letter case and leading zeros
{ const O = T(['ID', 'Age'], [['ab12', 50], ['00123', 60]]); const N = T(['ID', 'Age'], [['AB12', 50], [123, 60]]);
  const o = run({ main: N, other: O }, { keys: ['ID'] }); show('5 ID case and leading zeros (ab12 vs AB12; "00123" vs 123)', o); res.caseZeros = o.table.rows.map((r) => r[1]).join(','); }
// 6 date written differently between pulls (Excel vs CSV), as key and as value
{ const O = T(['MRN', 'Date', 'Dx date'], [['1', '2024-01-05', '2023-12-01']]); const N = T(['MRN', 'Date', 'Dx date'], [['1', '1/5/2024', '12/1/2023']]);
  const o = run({ main: N, other: O }, { keys: ['MRN', 'Date'] }); show('6 same dates, other format', o); res.dateFmt = o.table.rows.map((r) => r[1]).join(','); }
// 7 leading zeros and decimals in value columns are read as numbers
{ const O = T(['MRN', 'ZIP', 'ICD9', 'Flag'], [['1', '02134', '250.00', 'TRUE']]); const N = T(['MRN', 'ZIP', 'ICD9', 'Flag'], [['1', '2134', '250.0', true]]);
  const o = run({ main: N, other: O }, { keys: ['MRN'] }); show('7 ZIP 02134 vs 2134, ICD 250.00 vs 250.0, TRUE vs true', o); res.numText = o.table.rows.map((r) => r[2]).join(','); }
// 8 tolerance: label says "smaller than", code ignores equal; negative tolerance
{ const O = T(['MRN', 'x'], [['1', 1.0], ['2', 2.0]]); const N = T(['MRN', 'x'], [['1', 1.5], ['2', 2.0]]);
  const o = run({ main: N, other: O }, { keys: ['MRN'], tol: 0.5 }); show('8a tolerance 0.5, difference exactly 0.5', o); res.tolEq = o.table.rows.length;
  const o2 = run({ main: N, other: O }, { keys: ['MRN'], tol: -1 }); show('8b tolerance -1', o2); res.tolNeg = o2.table.rows.length; }
// 9 row key shown lower-cased, added and removed rows show no values
{ const O = T(['MRN', 'Name'], [['A1', 'x'], ['B2', 'y']]); const N = T(['MRN', 'Name'], [['A1', 'x'], ['C3', 'z']]);
  const o = run({ main: N, other: O }, { keys: ['MRN'] }); show('9 display of keys and added/removed rows', o); res.display = JSON.stringify(o.table.rows); }
// 10 speed: 100,000 rows x 40 columns
{ const n = 100000, c = 40; const cols = ['MRN', ...Array.from({ length: c - 1 }, (_, i) => 'Col ' + i)];
  const mk = (bump) => T(cols, Array.from({ length: n }, (_, i) => [String(i), ...Array.from({ length: c - 1 }, (_, j) => (bump && i % 100 === 0 && j === 3 ? i + 1 : i))]));
  const O = mk(false), N = mk(true); const t0 = Date.now(); const o = run({ main: N, other: O }, { keys: ['MRN'] }); res.speed = `${n} rows x ${c} cols: ${o.table.rows.length} changes in ${Date.now() - t0} ms`; }
console.log('\nRESULTS', JSON.stringify(res, null, 1));
// 11 date written differently in a value column
{ const O = T(['MRN', 'Dx date'], [['1', '2023-12-01']]); const N = T(['MRN', 'Dx date'], [['1', '12/1/2023']]);
  const o = run({ main: N, other: O }, { keys: ['MRN'] }); show('11 same date, other format, in a value column', o); res.dateVal = o.table.rows.length; }
// 12 two key columns whose values contain " | " collide
{ const O = T(['A', 'B', 'x'], [['p | q', 'r', 1]]); const N = T(['A', 'B', 'x'], [['p', 'q | r', 2]]);
  const o = run({ main: N, other: O }, { keys: ['A', 'B'] }); show('12 key values containing " | "', o); res.sep = o.table.rows.map((r) => r[1]).join(','); }
// 13 the pipeline passes the change list, not the data, to the next step
{ const ws = { tables: { New: T(['MRN', 'Age'], [['1', 50]]), Old: T(['MRN', 'Age'], [['1', 49]]) }, order: ['New', 'Old'], start: 'New' };
  const r = RT.runPipeline(ws, [{ id: 'a', tool: 'diff', params: { keys: ['MRN'] }, inputs: { main: '@prev', other: 'Old' } }, { id: 'b', tool: 'logic', params: {}, inputs: { main: '@prev' } }]);
  res.pipeNext = r[1] && r[1].table ? 'next step got columns: ' + r[1].table.cols.slice(0, 5).join(', ') : (r[1] && r[1].error); }
console.log('\nRESULTS2', JSON.stringify({ dateVal: res.dateVal, sep: res.sep, pipeNext: res.pipeNext }));
