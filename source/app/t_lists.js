// Your own lists (Dec 21 2026): drug list, allowed ranges, findings list, names to remove. Made-up data only.
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } }; const J = JSON.stringify;
const T = (cols, rows) => ({ cols, rows }); const run = (id, I, P = {}) => RT.runTool(RT.byId[id], I, P, {}); const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const col = (t, c) => t.rows.map((r) => r[t.cols.indexOf(c)]); const said = (o, re) => re.test(J(o.report));
const DL = T(['Brand names', 'Generic name', 'Drug class', 'Drug group'], [['Zorvex, Zorva', 'zorvastib', 'Kinase inhibitor', 'Oncology'], ['ASA81', 'aspirin', '', ''], ['Coumadin', 'mywarf', 'Mine', 'Mine'], ['', '', 'x', ''], ['Zorva', 'other', '', '']]);
// normalizer
{ const M = T(['MRN', 'Medication'], [['1', 'ZORVA 5 mg tablet'], ['2', 'ASA81'], ['3', 'Coumadin 5 mg'], ['4', 'Eliquis 5 mg'], ['5', 'zorvastib']]);
  const a = run('medsnorm', { main: M }), b = run('medsnorm', { main: M, list: DL });
  ok(J(col(a.table, 'Generic name')) === J(['', '', 'warfarin', 'apixaban', '']), 'without a list: built-in only ' + J(col(a.table, 'Generic name')));
  ok(J(col(b.table, 'Generic name')) === J(['zorvastib', 'aspirin', 'mywarf', 'apixaban', 'zorvastib']), 'own names are read, win over built-in ones, and the rest still works ' + J(col(b.table, 'Generic name')));
  ok(col(b.table, 'Drug group')[0] === 'Oncology' && /Antithrombotic|Antiplatelet/.test(col(b.table, 'Drug group')[1]), 'group from the list, or from the built-in list when the row has none');
  ok(said(b, /8 names read/) && said(b, /1 row with no generic name skipped/) && said(b, /1 name is listed with two different generic names/), 'names read, skipped rows and clashes are reported: ' + J(b.report.filter((r) => /Your drug list/.test(J(r)))));
  const one = run('medsnorm', { main: M, list: T(['Drug'], [['Zorva']]) }); ok(col(one.table, 'Generic name')[0] === 'zorva', 'a one-column list works');
  ok(/has no names/.test(err(() => run('medsnorm', { main: M, list: T(['Drug'], [['']]) }))), 'an empty list stops with a message');
  ok(/Choose the name column/.test(err(() => run('medsnorm', { main: M, list: T(['x'], [['Zorva']]) }))), 'a list with no usable column stops with a message'); }
// drug at event
{ const A = T(['MRN', 'Event date'], [['1', '2024-03-01'], ['2', '2024-03-01']]), M = T(['MRN', 'Drug', 'Start date', 'Stop date'], [['1', 'Zorva 5 mg', '2024-01-01', '2024-06-01'], ['2', 'Eliquis 5 mg', '2024-01-01', '2024-06-01']]);
  const yes = (P, l) => { const o = run('exposure', { main: A, other: M, ...(l ? { list: DL } : {}) }, P); return [(J(o.report).match(/\[(\d+),"[^"]*at event: Yes"\]/) || [])[1], o]; };
  ok(yes({ drugs: 'zorvastib' })[0] === '0' && yes({ drugs: 'zorvastib' }, 1)[0] === '1', 'a brand in the list counts for its generic name');
  ok(yes({ drugs: 'Oncology' }, 1)[0] === '1', 'a group in the list can be typed'); ok(yes({ drugs: 'apixaban' }, 1)[0] === '1', 'built-in names still work');
  ok(said(yes({ drugs: 'zorvastib' }, 1)[1], /Your drug list: 8/), 'the list is reported'); 
  const old = run('exposure', { main: A, other: M, list: DL }, { rules: 'old', filter: 'zorvastib', look: 90 }); ok(said(old, /Your drug list/), 'older rules read the list too'); }
// adherence
{ const F = T(['MRN', 'Drug', 'Fill date', 'Days supply'], [['1', 'Zorvex', '2024-01-01', 30], ['1', 'zorva', '2024-01-31', 30]]); const o = run('pdc', { main: F, list: DL }, { by: 'drug', days: 60 });
  ok(o.table.rows.length === 1 && /zorvastib/i.test(o.table.rows[0][1]) && o.table.rows[0][6] === 1, 'two brands of one drug are one drug: ' + J(o.table.rows)); }
// speed and same answers with a long list
{ const words = ['alp', 'bet', 'gam', 'del', 'eps', 'zet', 'eta', 'the']; const big = T(['Brand', 'Generic'], Array.from({ length: 100000 }, (_, i) => [`${words[i % 8]}${i}ol`, `gen${i}`])); const M = T(['Medication'], Array.from({ length: 20000 }, (_, i) => [`${words[i % 8]}${i}ol ${i} mg`]));
  const t0 = Date.now(), o = run('medsnorm', { main: M, list: big }); const ms = Date.now() - t0; ok(col(o.table, 'Generic name').every((g, i) => g === 'gen' + i), '100,000 listed names, 20,000 rows: every one found'); ok(ms < 20000, `in ${ms} ms`); console.log('long list', ms, 'ms'); }
// ranges
{ const D = T(['MRN', 'Weird score', 'SBP', 'Change score'], [['1', 5, 120, 1], ['2', 50, 190, 99]]), L = T(['Column', 'Lowest', 'Highest'], [['Weird score', 0, 10], ['sbp', 90, 180], ['Change score', 0, 10], ['bad', 9, 1]]);
  const a = J(run('logic', { main: D }).extras), o = run('logic', { main: D, list: L }), b = J(o);
  ok(!/SBP = 190/.test(a) && /Weird score = 50/.test(b) && /SBP = 190/.test(b) && /Change score = 99/.test(b), 'own ranges are used and win over built-in ones'); ok(!/Weird score = 5"/.test(b), 'values inside are not flagged');
  ok(said(o, /3 read and used/) && said(o, /1 row was not usable.*row 4/), 'unusable rows are named'); }
// findings
{ const R = T(['Report Text'], [['There is a cavernous malformation in the pons.'], ['No cavernoma.'], ['Normal.']]);
  const o = run('textmine', { main: R, list: T(['Finding', 'Terms'], [['Cavernoma', 'cavernoma'], ['', 'cavernous malformation'], ['Pons (any)', 'pons']]) }, { find: [] });
  ok(J(col(o.table, 'Cavernoma')) === J(['Present', 'Absent', 'Not mentioned']) && col(o.table, 'Pons (any)')[0] === 'Present', 'findings list with one word per row: ' + J(o.table.rows)); ok(said(o, /2 findings read/), 'the list is reported');
  const p = run('textmine', { main: R, list: T(['Finding'], [['Cavernoma']]) }, { find: [] }); ok(col(p.table, 'Cavernoma')[1] === 'Absent', 'without words the finding name is looked for'); }
// names to remove
{ const D = T(['MRN', 'Note'], [['1', 'Seen by Dr Patel with Ana Gomez. Later Ana smiled.'], ['2', 'patel called. Gomez later.']]), L = T(['Staff name'], [['Patel'], ['Ana Gomez']]);
  const o = run('deid', { main: D, list: L }, { scrub: ['Note'], names: [], shift: false }), n = col(o.table, 'Note');
  ok(!/patel/i.test(n.join()) && !/Ana Gomez/.test(n[0]) && /Ana smiled/.test(n[0]) && /Gomez later/.test(n[1]), 'one-word rows go anywhere, two-word rows only together: ' + J(n));
  ok(said(o, /2 rows read/) || /2 rows read/.test(J(o)), 'the list is reported'); ok(!/Patel/.test(J(o.extras)), 'the listed names are not written to any output');
  ok(/no free-text column/.test(err(() => run('deid', { main: D, list: L }, { scrub: [], names: [] }))), 'a list with no text column stops with a message');
  const q = run('deid', { main: D }, { scrub: ['Note'], names: [], shift: false }); ok(/patel called/.test(col(q.table, 'Note')[1]), 'without a list nothing changes'); }
console.log(`t_lists: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
