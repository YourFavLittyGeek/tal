// Tool 11 Duplicate patient finder repro checks. Made-up names and dates only. Run: node 11-duplicate-patient-finder-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'fixtures/sample2.js'));
const COLS = ['MRN', 'First', 'Last', 'DOB', 'Sex'];
const run = (rows, P = {}) => RT.runTool(RT.byId.dupes, { main: { cols: COLS, rows } }, { mrn: 'MRN', first: 'First', last: 'Last', dob: 'DOB', sex: 'Sex', min: 0.9, ...P }, {});
const pairs = (o) => o.table.rows.length ? o.table.rows.map((r) => `${r[0]}~${r[1]} (${r[2]} / ${r[3]}, ${r[7]}, score ${r[8]}${r[9] ? ', ' + r[9] : ''})`).join(' ; ') : '(no pairs)';
const R = {};
// 0 sample
{ const S = RT.sampleWorkspace().tables; const t = S['Patient registry']; R.sampleGuess = JSON.stringify(RT.resolve(RT.byId.dupes, {}, { main: t })); const o = RT.runTool(RT.byId.dupes, { main: t }, {}, {}); R.sample = o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', '); }
// 1 an exact duplicate is missed when the same two MRNs were first compared on an older, non-matching row
R.missedExact = pairs(run([['A1', 'Jon', 'Smith', '1980-01-01', 'M'], ['A1', 'John', 'Smith', '1985-05-05', 'M'], ['B2', 'John', 'Smith', '1985-05-05', 'M']]));
R.sameWithoutOldRow = pairs(run([['A1', 'John', 'Smith', '1985-05-05', 'M'], ['B2', 'John', 'Smith', '1985-05-05', 'M']]));
// 2 names in non-Latin script are erased, so any two such people born the same day are "same name"
R.nonLatin = pairs(run([['C1', '伟', '张', '1970-03-03', 'M'], ['C2', 'نا', 'علي', '1970-03-03', 'F']]));
// 3 blank names on both rows also count as "same name"
R.blankNames = pairs(run([['D1', '', '', '1990-07-07', ''], ['D2', '', '', '1990-07-07', '']]));
// 4 MRNs that differ only by leading zeros are treated as the same MRN and never compared
R.zeroMrn = pairs(run([['00123', 'Mary', 'Jones', '1975-02-02', 'F'], ['123', 'Mary', 'Jones', '1975-02-02', 'F']]));
// 5 a placeholder birth date shared by more than 400 records hides a swapped-name duplicate
{ const rows = []; for (let i = 0; i < 401; i++) rows.push(['P' + i, 'Name' + String.fromCharCode(65 + i % 26) + i, 'Fill' + i, '1900-01-01', '']); rows.push(['E1', 'Lee', 'Park', '1900-01-01', 'F'], ['E2', 'Park', 'Lee', '1900-01-01', 'F']);
  const o = run(rows); R.bigBlock = (o.table.rows.some((r) => [r[0], r[1]].sort().join() === 'E1,E2') ? 'found' : 'E1~E2 missed') + ' / notes: ' + JSON.stringify(o.report[1].text); }
R.swapSmall = pairs(run([['E1', 'Lee', 'Park', '1960-01-01', 'F'], ['E2', 'Park', 'Lee', '1960-01-01', 'F']]));
// 6 "year differs in one digit" also fires for 1900 vs 2000 (two digits differ)
R.yearDigit = pairs(run([['F1', 'Ann', 'Gray', '1900-06-06', 'F'], ['F2', 'Ann', 'Gray', '2000-06-06', 'F']]));
// 7 twins: same birth date and last name, close first names, listed as one person
R.twins = pairs(run([['T1', 'Aiden', 'Ross', '2010-04-04', 'M'], ['T2', 'Aidan', 'Ross', '2010-04-04', 'M']]));
// 8 rows with blank MRN dropped without a count
{ const o = run([['', 'Kim', 'Lane', '1980-01-01', 'F'], ['G1', 'Kim', 'Lane', '1980-01-01', 'F']]); R.blankMrn = pairs(o) + ' / records tile: ' + o.report[0].items[0][0]; }
// 9 a similarity of 0 can't be set (becomes 0.9)
R.min0 = pairs(run([['H1', 'Bob', 'Hill', '1950-01-01', 'M'], ['H2', 'Rob', 'Hall', '1950-01-01', 'M']], { min: 0 }));
// 10 speed (letters-only made-up names, so names really differ)
{ let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const word = (n) => { let w = ''; for (let k = 0; k < n; k++) w += 'abcdefghijklmnopqrstuvwxyz'[Math.floor(rnd() * 26)]; return w; }; const rows = [];
  for (let i = 0; i < 100000; i++) rows.push(['M' + i, word(5), word(7), `19${50 + Math.floor(rnd() * 50)}-${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}`, rnd() < 0.5 ? 'F' : 'M']);
  const t = Date.now(); const o = run(rows); R.speed = (Date.now() - t) + ' ms for 100k records, ' + o.table.rows.length + ' pairs'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ': ' + v);
