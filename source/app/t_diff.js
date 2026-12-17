// Version diff regression tests (audit 03, Dec 2026). Made-up data only. Run: node t_diff.js
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js'); require('./sample2.js');
// Second pass (Dec 16 2026): text dates are now read per column and an undecided column asks. These fixtures were written
// month first, as the old default read them, so the test answers "month first" the way a user would. The per-column rule
// itself is tested in t_dates.js.
RT.dateOrder = 'mdy';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const T = (cols, rows) => ({ cols, rows });
const run = (I, P) => RT.runTool(RT.byId.diff, I, P, {});
const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const rows = (o) => o.table.rows;
const ch = (o) => rows(o).map((r) => r[r.length - 4]);
const tile = (o, name) => { const x = o.report[0].items.find((i) => i[1] === name); return x ? x[0] : undefined; };
const notes = (o) => o.report.filter((x) => x.type === 'note').map((x) => x.text).join(' ');
const extra = (o, name) => (o.extras.find((e) => e.name === name) || {}).table;

// D1 repeated keys: identical rows paired, the rest added or removed, both versions counted
{ const O = T(['MRN', 'Lab', 'Value'], [['1', 'Na', 140], ['2', 'Na', 138], ['2', 'Na', 150]]);
  const N = T(['MRN', 'Lab', 'Value'], [['1', 'Na', 140], ['1', 'Na', 141], ['2', 'Na', 150]]);
  const o = run({ main: N, other: O }, { keys: ['MRN', 'Lab'] });
  ok(!ch(o).includes('Changed'), 'D1 an extra row is not reported as a changed value');
  ok(rows(o).some((r) => r[0] === '1' && r[2] === 'Added (repeated key)'), 'D1 new extra row reported as added');
  ok(rows(o).some((r) => r[0] === '2' && r[2] === 'Removed (repeated key)'), 'D1 old extra row reported as removed');
  ok(tile(o, 'keys on several rows') === 2, 'D1 repeated keys counted in both versions');
  const rep = extra(o, 'Repeated keys'); ok(rep && rep.rows.length === 2 && rep.rows.find((r) => r[0] === '2')[2] === 2, 'D1 Repeated keys sheet lists old/new row counts');
  const ar = extra(o, 'Added and removed rows'); ok(ar.rows.some((r) => r[0] === 'Removed (repeated key)' && r[3] === 138), 'D1 removed row values shown');
  const o2 = run({ main: T(['MRN', 'V'], [['1', 5], ['1', 5]]), other: T(['MRN', 'V'], [['1', 5], ['1', 5]]) }, { keys: ['MRN'] });
  ok(rows(o2).length === 0 && /appear on more than one row/.test(notes(o2)), 'D1 identical repeated rows give no change but a note'); }

// D2 key missing in the new or old version: clear stop, never dropped
{ const O = T(['MRN', 'Visit', 'mRS'], [['1', 'V1', 2], ['1', 'V2', 3]]); const N = T(['MRN', 'mRS'], [['1', 4]]);
  ok(/"Visit" \(key\) is not in the new version/.test(err(() => run({ main: N, other: O }, { keys: ['MRN', 'Visit'] }))), 'D2 missing in new version stops');
  ok(/"Visit" \(key\) is not in the old version/.test(err(() => run({ main: O, other: N }, { keys: ['MRN', 'Visit'] }))), 'D2 missing in old version stops');
  const P = RT.resolve(RT.byId.diff, { keys: ['MRN', 'Visit'] }, { main: N, other: O }); ok(P.keys.includes('Visit'), 'D2 saved key name kept by parameter resolution'); }

// D3 no key: clear stop, no first-column fallback; guessed key named in a note
{ const A = T(['Name', 'x'], [['a', 1]]);
  ok(/Choose the columns that identify a row/.test(err(() => run({ main: A, other: A }, {}))), 'D3 no key stops');
  ok(/"Patient" \(key\) is not in the new version/.test(err(() => run({ main: A, other: A }, { keys: ['Patient'] }))), 'D3 unknown key stops');
  const B = T(['MRN', 'x'], [['1', 1]]); const o = run({ main: B, other: B }, {}); ok(/Rows matched by MRN/.test(notes(o)), 'D3 guessed key is named'); }

// D4 blank keys never matched, all listed
{ const O = T(['MRN', 'Age'], [['', 60], [null, 70], ['5', 1]]); const N = T(['MRN', 'Age'], [['  ', 61], ['', 71], ['5', 1]]);
  const o = run({ main: N, other: O }, { keys: ['MRN'] });
  ok(!ch(o).includes('Changed'), 'D4 blank keys not compared');
  ok(ch(o).filter((c) => /blank key/.test(c)).length === 4 && tile(o, 'rows with a blank key') === 4, 'D4 all 4 blank-key rows listed and counted'); }

// D5 codes and leading zeros compared as text; numbers still numbers
{ const O = T(['MRN', 'ZIP', 'ICD', 'Na'], [['1', '02134', 'E11.9', 140], ['2', '02139', '250.00', '141']]);
  const N = T(['MRN', 'ZIP', 'ICD', 'Na'], [['1', '2134', 'E11.9', '140.0'], ['2', '02139', '250.0', 141]]);
  const o = run({ main: N, other: O }, { keys: ['MRN'] }); const c = rows(o).map((r) => r[0] + r[1] + r[2]);
  ok(c.includes('1ChangedZIP'), 'D5 ZIP 02134 vs 2134 reported');
  ok(c.includes('2ChangedICD'), 'D5 ICD 250.00 vs 250.0 reported (code column compared as text)');
  ok(!rows(o).some((r) => r[1] === 'Changed' && r[2] === 'Na'), 'D5 140 vs "140.0" in a number column is not a change'); }

// D6 ID case and leading zeros kept (merger rules 1 and 2); "123.0" still equals 123
{ const O = T(['ID', 'x'], [['ab12', 1], ['00123', 1], ['77.0', 1]]); const N = T(['ID', 'x'], [['AB12', 1], [123, 1], [77, 1]]);
  const o = run({ main: N, other: O }, { keys: ['ID'] });
  ok(ch(o).filter((c) => c === 'Added').length === 2 && ch(o).filter((c) => c === 'Removed').length === 2, 'D6 case and leading zeros make different IDs');
  ok(!rows(o).some((r) => String(r[0]) === '77'), 'D6 "77.0" and 77 are the same ID'); }

// D7 date keys: calendar day, minute, date-only vs datetime flagged or matched by day
{ const O = T(['MRN', 'Date', 'v'], [['1', '2024-01-05', 1], ['1', '2024-01-06 08:00', 1], ['2', '2024-02-01', 1]]);
  const N = T(['MRN', 'Date', 'v'], [['1', '1/5/2024', 1], ['1', '2024-01-06 08:00:40', 1], ['2', '2024-02-01 09:30', 1]]);
  const o = run({ main: N, other: O }, { keys: ['MRN', 'Date'] });
  ok(!ch(o).includes('Added') && !ch(o).includes('Removed'), 'D7 same day other format and same minute match');
  ok(ch(o).filter((c) => /^Ambiguous/.test(c)).length === 2 && tile(o, 'keys ambiguous (date vs date and time)') === 2, 'D7 date only vs date and time flagged by default');
  const d = run({ main: N, other: O }, { keys: ['MRN', 'Date'], mixdate: 'day' });
  ok(rows(d).length === 0 && /matched by calendar day/.test(notes(d)), 'D7 policy "calendar day" matches them');
  const m = run({ main: T(['MRN', 'Date', 'v'], [['1', '2024-01-06 08:01', 1]]), other: T(['MRN', 'Date', 'v'], [['1', '2024-01-06 08:00', 1]]) }, { keys: ['MRN', 'Date'] });
  ok(ch(m).includes('Added') && ch(m).includes('Removed'), 'D7 a different minute is a different key'); }

// D8 date values: same date other format labelled, not a change; a real date change still reported
{ const O = T(['MRN', 'Dx date'], [['1', '2023-12-01'], ['2', '2023-12-01']]); const N = T(['MRN', 'Dx date'], [['1', '12/1/2023'], ['2', '12/2/2023']]);
  const o = run({ main: N, other: O }, { keys: ['MRN'] });
  ok(rows(o).some((r) => r[0] === '1' && r[1] === 'Same date, other format'), 'D8 same date other format labelled');
  ok(rows(o).some((r) => r[0] === '2' && r[1] === 'Changed') && tile(o, 'cells changed') === 1, 'D8 real date change counted, format-only not'); }

// D9 output: original key values in their own columns; added/removed rows with values
{ const O = T(['MRN', 'Lab', 'v'], [['A1', 'Na', 1], ['B2', 'K', 4]]); const N = T(['MRN', 'Lab', 'v'], [['A1', 'Na', 2], ['C3', 'Cl', 99]]);
  const o = run({ main: N, other: O }, { keys: ['MRN', 'Lab'] });
  ok(o.table.cols.join() === 'MRN,Lab,Change,Column,Old value,New value', 'D9 one column per key');
  ok(rows(o).some((r) => r[0] === 'A1' && r[1] === 'Na' && r[2] === 'Changed'), 'D9 key shown with its original case');
  const ar = extra(o, 'Added and removed rows'); ok(ar.rows.some((r) => r[0] === 'Added' && r[3] === 99) && ar.rows.some((r) => r[0] === 'Removed' && r[3] === 4), 'D9 added and removed rows show their values'); }

// D10 pipeline: runs, note says the next step gets the change list
{ const ws = RT.sampleWorkspace(); ws.start = 'Cohort v2';
  const r = RT.runPipeline(ws, [{ id: 's1', tool: 'diff', params: {}, inputs: { main: '@prev', other: 'Cohort v1' } }]);
  ok(r[0] && r[0].table && !r[0].error, 'D10 pipeline step runs');
  ok(/next step receives this change list/.test(notes(r[0])), 'D10 pipeline output explained'); }

// D11 tolerance: strictly smaller than; negative refused
{ const O = T(['MRN', 'x'], [['1', 1], ['2', 2], ['3', 140.0]]); const N = T(['MRN', 'x'], [['1', 1.5], ['2', 2.3], ['3', 140.1]]);
  const o = run({ main: N, other: O }, { keys: ['MRN'], tol: 0.5 }); const c = rows(o).map((r) => r[0]);
  ok(c.includes('1') && !c.includes('2') && !c.includes('3'), 'D11 difference of exactly 0.5 reported, 0.3 and 0.1 ignored');
  const o1 = run({ main: N, other: O }, { keys: ['MRN'], tol: 0.1 }); ok(rows(o1).some((r) => r[0] === '3'), 'D11 140.0 vs 140.1 with tolerance 0.1 is reported');
  ok(/must be 0 or a positive number/.test(err(() => run({ main: N, other: O }, { keys: ['MRN'], tol: -1 }))), 'D11 negative tolerance refused'); }

// D12 separator collision
{ const O = T(['a', 'b', 'x'], [['p | q', 'r', 1]]); const N = T(['a', 'b', 'x'], [['p', 'q | r', 2]]);
  const o = run({ main: N, other: O }, { keys: ['a', 'b'] }); ok(!ch(o).includes('Changed') && ch(o).includes('Added') && ch(o).includes('Removed'), 'D12 keys with " | " do not collide'); }

// D13 speed: 100,000 rows x 40 columns
{ const cols = ['MRN', ...Array.from({ length: 39 }, (_, i) => 'c' + i)]; const O = T(cols, []), N = T(cols, []);
  for (let i = 0; i < 100000; i++) { const r = [String(1000000 + i), ...Array.from({ length: 39 }, (_, j) => (i * 7 + j) % 97)]; O.rows.push(r); const n = r.slice(); if (i % 100 === 0) n[5] = 999; N.rows.push(n); }
  const t0 = Date.now(); const o = run({ main: N, other: O }, { keys: ['MRN'] }); const ms = Date.now() - t0;
  ok(tile(o, 'cells changed') === 1000, 'D13 large file finds all 1000 changes'); ok(ms < 2500, `D13 100k x 40 under 2.5 s (${ms} ms)`); console.log('speed 100k x 40:', ms, 'ms'); }

// D14 sample: v2 is the new version; result reads the right way round
{ const S = RT.sampleWorkspace().tables; const o = run({ main: S['Cohort v2'], other: S['Cohort v1'] }, {});
  ok(tile(o, 'rows added') === 1 && tile(o, 'rows removed') === 1 && tile(o, 'cells changed') === 2, 'D14 sample: 1 added, 1 removed, 2 cells changed');
  ok(/New columns: Site/.test(notes(o)), 'D14 sample: Site is a new column');
  const fs = require('fs'); ok(/diff: inp\.key === 'main' \? \['Cohort v2'\] : \['Cohort v1'\]/.test(fs.readFileSync(__dirname + '/app.js', 'utf8')), 'D14 page pre-selects v2 as the new version'); }

// unchanged behaviour: identical files, plain one-row-per-patient data, inputs not changed
{ const A = T(['MRN', 'Age', 'Sex'], [['1', 60, 'F'], ['2', 70, 'M']]); const cp = JSON.stringify(A);
  const o = run({ main: A, other: T(['MRN', 'Age', 'Sex'], [['1', 60, 'F'], ['2', 71, 'M']]) }, { keys: ['MRN'] });
  ok(rows(o).length === 1 && rows(o)[0][2] === 'Age' && rows(o)[0][3] === '71' && rows(o)[0][4] === '70', 'plain data: one change with old and new values');
  ok(JSON.stringify(A) === cp, 'input table not changed'); }

// other tools: since shared fix B (approved Dec 16, option "Plus shared fixes") a chosen column that is not in the table
// stops the run with a message naming it, instead of being dropped without a word. Columns that are there still work.
{ const tool = RT.byId.harmonize || RT.byId.recode; const pc = tool && tool.params.find((p) => p.type === 'cols');
  if (pc) { ok(/Column "Nope" .* is not in the table/.test(err(() => RT.resolve({ params: [pc] }, { [pc.key]: ['Nope', 'Sex'] }, { main: T(['Sex'], [['F']]) }))), 'other tools: a chosen column missing from the table stops with its name (shared fix B)');
    const P = RT.resolve({ params: [pc] }, { [pc.key]: ['Sex'] }, { main: T(['Sex'], [['F']]) }); ok(JSON.stringify(P[pc.key]) === '["Sex"]', 'other tools: columns that are in the table are kept'); }
  else ok(true, 'no other cols tool'); }

console.log(`t_diff: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
