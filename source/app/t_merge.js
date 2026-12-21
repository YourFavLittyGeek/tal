// Sheet merger regression tests (audit 02, Dec 2026). Made-up data only. Run: node t_merge.js
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js'); require('./fixtures/sample2.js');
// Second pass (Dec 16 2026): text dates are now read per column and an undecided column asks. These fixtures were written
// month first, as the old default read them, so the test answers "month first" the way a user would. The per-column rule
// itself is tested in t_dates.js.
RT.dateOrder = 'mdy';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const T = (cols, rows) => ({ cols, rows });
const run = (I, P) => RT.runTool(RT.byId.merge, I, P, {});
const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const col = (o, name) => o.table.cols.indexOf(name);
const miss = (o) => o.extras[0].table;
const tiles = (o) => o.report[0].items.map((x) => x[0]);
const notes = (o) => o.report.filter((x) => x.type === 'note').map((x) => x.text).join(' ');

// C1 blank IDs never match
{ const A = T(['MRN', 'Age'], [['101', 60], ['', 70], [null, 80], ['  ', 90]]); const B = T(['MRN', 'mRS'], [['101', 2], ['', 5], [null, 6]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN' });
  ok(o.table.rows[0][2] === 2, 'C1 normal ID still matches');
  ok(o.table.rows.slice(1).every((r) => r[2] == null), 'C1 blank, null and spaces IDs get no second-table values');
  ok(miss(o).rows.filter((r) => /no ID/.test(r[r.length - 2])).length === 5, 'C1 all 5 blank-ID rows listed in Who is missing where');
  ok(tiles(o)[2] === 3, 'C1 tile counts 3 first-table rows with a blank key');
  ok(/3 first-table rows and 2 second-table rows have a blank ID/.test(notes(o)), 'C1 note explains blank IDs');
  const oo = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', how: 'outer' });
  ok(oo.table.rows.length === 6, 'C1 outer keeps the 2 blank-ID second-table rows as their own rows (4 + 2)');
  const oi = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', how: 'inner' });
  ok(oi.table.rows.length === 1, 'C1 inner keeps only the real match');
  // blank second key never matches either
  const A2 = T(['MRN', 'Visit', 'Age'], [['101', '', 60]]); const B2 = T(['MRN', 'Visit', 'mRS'], [['101', '', 3]]);
  const o2 = run({ main: A2, other: B2 }, { k1: 'MRN', k2: 'MRN', k1b: 'Visit', k2b: 'Visit' });
  ok(o2.table.rows[0][col(o2, 'mRS')] == null, 'C1 blank second key does not match a blank second key'); }

// H1 date second key across formats; exact date and time
{ const A = T(['MRN', 'Visit date', 'Age'], [['101', '2024-01-05', 60], ['102', '2024-02-10', 61], ['103', '2024-03-01', 62], ['104', '2024-04-01 09:15', 63]]);
  const B = T(['MRN', 'Visit date', 'mRS'], [['101', '1/5/2024', 1], ['102', '2024-02-10 08:30', 2], ['103', '2024-03-01', 3], ['104', '2024-04-01 09:15', 4]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', k1b: 'Visit date', k2b: 'Visit date' }); const m = col(o, 'mRS');
  ok(o.table.rows[0][m] === 1, 'H1 2024-01-05 matches 1/5/2024');
  ok(o.table.rows[2][m] === 3 && o.table.rows[3][m] === 4, 'H1 identical dates and date-times match');
  ok(o.table.rows[1][m] == null, 'H1 date only vs same day at 08:30: not matched by default (rule 5)');
  ok(/compared as a date/.test(o.log[0]) && /calendar day/.test(notes(o)) && /to the minute/.test(notes(o)), 'H1 log and note say the date rule');
  ok(/1 first-table rows were not matched because one table had only a date/.test(notes(o)), 'rule 5 ambiguous row explained in a note');
  ok(miss(o).rows.filter((r) => /Ambiguous/.test(r[4])).length === 2, 'rule 5 both sides listed as ambiguous in Who is missing where');
  ok(o.report[0].items.some((x) => /ambiguous/.test(x[1]) && x[0] === 1), 'rule 5 ambiguous tile shows 1');
  const od = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', k1b: 'Visit date', k2b: 'Visit date', mixdate: 'day' });
  ok(od.table.rows[1][col(od, 'mRS')] === 2 && /matched by calendar day/.test(notes(od)), 'rule 5 explicit policy: matched by calendar day');
  ok(od.table.rows[0][col(od, 'mRS')] === 1 && od.table.rows[3][col(od, 'mRS')] === 4, 'rule 5 policy keeps the other matches');
  // rule 3 and 4: date-only by calendar day, date-time to the minute
  const A5 = T(['MRN', 'D', 'x'], [['1', '2024-04-01 09:15', 'a'], ['2', '2024-04-01 09:15', 'b'], ['3', { d: Date.UTC(2024, 4, 2), t: false }, 'c']]);
  const B5 = T(['MRN', 'D', 'y'], [['1', '2024-04-01 09:15:40', 'A'], ['2', '2024-04-01 09:16', 'B'], ['3', '5/2/2024', 'C']]);
  const o5 = run({ main: A5, other: B5 }, { k1: 'MRN', k2: 'MRN', k1b: 'D', k2b: 'D' });
  ok(o5.table.rows[0][3] === 'A', 'rule 4 09:15 matches 09:15:40 (same minute)');
  ok(o5.table.rows[1][3] == null, 'rule 4 09:15 does not match 09:16');
  ok(o5.table.rows[2][3] === 'C', 'rule 3 a date cell matches a date-only text on the same calendar day');
  const o6 = run({ main: A5, other: B5 }, { k1: 'MRN', k2: 'MRN', k1b: 'D', k2b: 'D', mixdate: 'day' });
  ok(o6.table.rows[1][3] == null, 'rule 4 policy does not loosen date-time vs date-time (still to the minute)');
  // a text second key still works, ignoring case
  const A3 = T(['MRN', 'Eye', 'x'], [['1', 'Left', 1], ['1', 'Right', 2]]); const B3 = T(['MRN', 'Eye', 'y'], [['1', 'RIGHT', 'R'], ['1', 'left', 'L']]);
  const o3 = run({ main: A3, other: B3 }, { k1: 'MRN', k2: 'MRN', k1b: 'Eye', k2b: 'Eye' });
  ok(o3.table.rows[0][3] === 'L' && o3.table.rows[1][3] === 'R' && /as text/.test(o3.log[0]), 'H1 text second key matches ignoring case');
  // numbers in the second key are not read as Excel dates
  const A4 = T(['MRN', 'Visit no', 'x'], [['1', 1, 'a'], ['1', 2, 'b']]); const B4 = T(['MRN', 'Visit no', 'y'], [['1', 2, 'B'], ['1', 1, 'A']]);
  const o4 = run({ main: A4, other: B4 }, { k1: 'MRN', k2: 'MRN', k1b: 'Visit no', k2b: 'Visit no' });
  ok(o4.table.rows[0][3] === 'A' && o4.table.rows[1][3] === 'B' && /as text/.test(o4.log[0]), 'H1 visit numbers compared as values, not dates'); }

// H2 outer + keep all keeps every second-table-only row
{ const A = T(['MRN', 'Age'], [['101', 60]]); const B = T(['MRN', 'mRS'], [['101', 1], ['202', 3], ['202', 4]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', how: 'outer', many: 'all' });
  ok(o.table.rows.filter((r) => r[0] === '202').map((r) => r[2]).join(',') === '3,4', 'H2 both rows of 202 kept');
  const of = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', how: 'outer', many: 'first' });
  ok(of.table.rows.filter((r) => r[0] === '202').length === 1, 'H2 "Use the first row" still keeps one row');
  const oc = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', how: 'outer', many: 'count' });
  ok(oc.table.rows.find((r) => r[0] === '202')[3] === 2, 'H2 count mode shows 2 for 202'); }

// H3 chosen column not in the table: clear error, no swap
{ const A = T(['MRN', 'Age'], [['101', 60]]); const B = T(['MRN', 'mRS'], [['101', 2]]);
  ok(/Column "Study ID" \(key\) is not in the first table/.test(err(() => run({ main: A, other: B }, { k1: 'Study ID', k2: 'MRN' }))), 'H3 missing first key: error, no swap to MRN');
  ok(/not in the second table/.test(err(() => run({ main: A, other: B }, { k1: 'MRN', k2: 'Patient code' }))), 'H3 missing second key: error');
  const C = T(['Code', 'Age'], [['101', 60]]);
  ok(/not in the first table/.test(err(() => run({ main: C, other: C }, { k1: 'Patient code', k2: 'Code' }))), 'H3 no guessable column: error, no blank-key run');
  ok(/second key\) is not in the first table/.test(err(() => run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', k1b: 'Visit date', k2b: 'MRN' }))), 'H3 optional second key not found: error, not dropped');
  const o = run({ main: A, other: B }, {}); ok(o.table.rows[0][2] === 2, 'H3 empty settings still guess the ID column');
  // other tools: Rule 6 kept this safeguard to Sheet merger until the other tools were audited. After that audit Selim approved
  // shared fix B (Dec 16), so other tools now stop with a clear message too, instead of quietly using a guessed ID column.
  ok(/Column "Study ID" \(.*\) is not in the table/.test(err(() => RT.resolve({ params: RT.byId.tvsplit.params.slice(0, 1) }, { mrn: 'Study ID' }, { main: A, other: B }))), 'H3 other tools (Time-varying splitter): a missing ID column stops with its name, no swap to MRN (shared fix B)');
  const pr = RT.resolve({ params: RT.byId.tvsplit.params.slice(0, 1) }, {}, { main: A, other: B });
  ok(pr.mrn === 'MRN', 'H3 other tools still guess the ID column when none was chosen'); }

// H4 decimal IDs never rounded
{ const A = T(['MRN', 'Age'], [[101.4, 60], [101.6, 61], [12.1, 62], [12.2, 63], [101, 64], ['101.0', 65], ['00101', 66], ['00123', 67]]); const B = T(['MRN', 'mRS'], [[101, 1], [102, 2], [12, 3], ['123', 4], ['00123', 5]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN' }); const v = o.table.rows.map((r) => r[2]);
  ok(v[0] == null && v[1] == null && v[2] == null && v[3] == null, 'H4 101.4, 101.6, 12.1, 12.2 match nothing');
  ok(v[4] === 1 && v[5] === 1, 'H4 101 and "101.0" match 101');
  ok(v[6] == null, 'rule 1 "00101" does not match 101 (leading zeros kept)');
  ok(v[7] === 5, 'rule 1 "00123" matches "00123", not "123"'); }

// M1 second key on one side only
{ const A = T(['MRN', 'Visit date', 'Age'], [['101', '2024-01-05', 60]]); const B = T(['MRN', 'Visit date', 'mRS'], [['101', '2024-01-05', 1]]);
  ok(/only one table/.test(err(() => run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', k1b: 'Visit date' }))), 'M1 second key only in first table: error');
  ok(/only one table/.test(err(() => run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', k2b: 'Visit date' }))), 'M1 second key only in second table: error'); }

// M2 unique column names
{ const A = T(['MRN', 'Age'], [['101', 60]]); const B = T(['MRN', 'Age', 'Age (2)'], [['101', 61, 62]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN' }); const lc = o.table.cols.map((c) => c.toLowerCase());
  ok(new Set(lc).size === lc.length, 'M2 no repeated column names: ' + o.table.cols.join(', '));
  ok(o.table.rows[0].join(',') === '101,60,61,62', 'M2 values stay in order');
  const oc = run({ main: T(['MRN', 'Rows in second table'], [['1', 'x']]), other: T(['MRN', 'y'], [['1', 'z']]) }, { k1: 'MRN', k2: 'MRN', many: 'count' });
  ok(new Set(oc.table.cols).size === oc.table.cols.length, 'M2 count column name stays unique'); }

// M3 letter case counts and the log says so
{ const o = run({ main: T(['ID', 'a'], [['ab12', 1]]), other: T(['ID', 'b'], [['AB12', 2]]) }, { k1: 'ID', k2: 'ID' });
  ok(o.table.rows[0][2] == null && /leading zeros and letter case count/.test(o.log[0]), 'rule 2 case-sensitive IDs, stated in the log'); }

// L1 counts and missing list
{ const A = T(['MRN', 'Age'], [['101', 60], ['101', 61], ['303', 70], ['303', 71]]); const B = T(['MRN', 'mRS'], [['101', 1], ['101', 2], ['404', 9]]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN' }); const t = tiles(o);
  ok(t[0] === 2 && t[1] === 2 && t[3] === 1 && t[4] === 1, 'L1 tiles: 2 rows matched, 2 not found, 1 key only in second, 1 key with several rows (' + t + ')');
  const m = miss(o); ok(m.rows.length === 2 && m.rows[0][0] === '303' && m.rows[0][3] === 2 && m.rows[1][1] === '404', 'L1 one line per key with original value and row count');
  ok(/1 of 2 first-table keys \(50%\)/.test(o.log[1]), 'L1 match rate in the log');
  ok(/1 keys had more than one row/.test(notes(o)) && /2 keys appear on more than one row of the first table/.test(notes(o)), 'L2 notes for repeated keys on both sides');
  const md = run({ main: T(['MRN', 'D', 'x'], [['00101', '2024-01-05', 1]]), other: T(['MRN', 'D', 'y'], [['101', '1/5/2024', 2]]) }, { k1: 'MRN', k2: 'MRN', k1b: 'D', k2b: 'D' });
  ok(miss(md).rows[0][0] === '00101' && miss(md).rows[0][1] === '2024-01-05', 'L1 missing list shows original values, not the internal key'); }

// L2 many-to-many with keep all
{ const A = T(['MRN', 'x'], [['1', 'a'], ['1', 'b']]); const B = T(['MRN', 'y'], [['1', 'A'], ['1', 'B']]);
  const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', many: 'all' });
  ok(o.table.rows.length === 4 && /one row for every pair/.test(notes(o)), 'L2 every pair kept and explained'); }

// L3 same table as both inputs is pointed out
{ const A = T(['MRN', 'x'], [['1', 'a']]); const o = run({ main: A, other: A }, { k1: 'MRN', k2: 'MRN' });
  ok(/same table/.test(notes(o)), 'L3 note when both inputs are the same table'); }

// Compatibility: built-in sample, every Keep and several-rows choice runs and keeps every first-table row
{ const T0 = RT.sampleWorkspace().tables;
  for (const how of ['left', 'inner', 'outer']) for (const many of ['first', 'all', 'count']) {
    const o = run({ main: T0['Cohort'], other: T0['PHQ-9 survey'] }, { how, many });
    ok(o.table.rows.length >= (how === 'inner' ? 1 : T0['Cohort'].rows.length), `sample ${how}/${many} runs (${o.table.rows.length} rows)`); }
  ok(T0['Cohort'].rows.every((r) => r.length === T0['Cohort'].cols.length), 'input table not changed'); }

// Pipeline: step with a second table, and a missing second table
{ const ws = RT.sampleWorkspace(); ws.start = 'Cohort';
  const r = RT.runPipeline(ws, [{ id: 's1', tool: 'merge', params: {}, inputs: { main: '@prev', other: 'PHQ-9 survey' } }]);
  ok(r[0] && r[0].table && !r[0].error, 'pipeline step runs');
  const r2 = RT.runPipeline(ws, [{ id: 's1', tool: 'merge', params: {}, inputs: { main: '@prev' } }]);
  ok(r2[0] && /Choose a table for "Second table"/.test(r2[0].error || ''), 'pipeline step without a second table gives a clear message'); }

// Speed: 200,000 x 200,000 outer join
{ const n = 200000; const A = T(['MRN', 'x'], Array.from({ length: n }, (_, i) => [String(i), i])); const B = T(['MRN', 'y'], Array.from({ length: n }, (_, i) => [String(i * 2), i]));
  const t0 = Date.now(); const o = run({ main: A, other: B }, { k1: 'MRN', k2: 'MRN', how: 'outer' }); const ms = Date.now() - t0;
  ok(o.table.rows.length === 300000 && ms < 5000, `200k x 200k outer join: ${o.table.rows.length} rows in ${ms} ms`); }

console.log(`t_merge: ${pass} passed, ${fail} failed`); if (fail) process.exit(1);
