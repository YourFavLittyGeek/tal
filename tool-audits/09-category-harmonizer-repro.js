// Tool 9 Category harmonizer follow-up repro checks. Made-up data only. Run: node 09-category-harmonizer-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js'));
const H = require(path.join(D, 'harmon.js')); const C = require(path.join(D, 'harmcore.js'));
const G = (cells, o = {}) => H.groupColumn(cells, { colName: o.col || 'X', fuzzy: o.fuzzy || 'normal', parseDate: (s) => RT.date(s), ...o }).groups.map((x) => x.name + (x.unsorted ? ' [not sorted]' : '') + ' <- ' + x.values.map((v) => v[0] + ' (' + v[2] + ')').join(', ')).join(' || ');
const AT = '2026-12-16T00:00:00.000Z';
// "Confirm all suggestions" then "Approve", exactly as the page's two buttons do (harmcore.js:223 and the approval)
const confirmApproveRun = (col, cells) => { const OPT = { col, fuzzy: 'normal', num9: false, at: AT }; const a = C.approve(C.confirmAll({ src: 'auto' }, cells, OPT), cells, OPT);
  const o = RT.runTool(RT.byId.harmonize, { main: { cols: ['ID', col], rows: cells.map((c, i) => [String(i), c]) } }, { cols: [col], recipes: { [col]: a.recipe }, fuzzy: 'normal', num9: false, out: 'replace' }, {});
  return 'approved ' + a.ok + ': ' + cells.map((c, i) => c + ' -> ' + o.table.rows[i][1]).join('; '); };
const R = {};
// 1 opposite clinical words grouped as a close spelling; one tap confirms and approval writes it
R.hyperGroups = G(['Hypertension', 'Hypotension', 'Hypertension'], { col: 'Diagnosis' });
R.kalemiaGroups = G(['Hyperkalemia', 'Hypokalemia', 'Hyperkalemia'], { col: 'Diagnosis' });
R.hyperWritten = confirmApproveRun('Diagnosis', ['Hypertension', 'Hypotension', 'Hypertension', 'Diabetes']);
// 2 negated answers sorted as Yes by the ready-made yes/no list
R.negGroups = G(['positive', 'not positive', 'non-positive', 'not yes', 'present', 'not present', 'no'], { col: 'Result' });
R.negWritten = confirmApproveRun('Test', ['positive', 'not positive', 'negative', 'no']);
// 2b "no" is taken as a short form of "not positive" / "not sure" (harmon.js:712-723)
R.shortForm = { 'not positive, no': G(['not positive', 'no']), 'not sure, no, yes': G(['not sure', 'no', 'yes']) };
// 2c a yes/no column named "Test" is matched to the Hispanic ethnicity list (harmon.js:631-640)
R.wrongList = G(['not positive', 'no', 'yes'], { col: 'Test' });
// 3 date cut points typed in other forms are misread or ignored (values themselves are read correctly)
{ const vals = ['2024-01-10', '2024-04-10', '2024-06-10', '2024-12-10']; R.cuts = {};
  for (const cut of ['2024-05-01', '13/04/2024', '2024-02-30', 'May 1 2024']) R.cuts[cut] = G(vals, { col: 'Visit date', recipe: H.tidyRecipe({ src: 'mine', period: 'cuts', dcuts: [cut], groups: [] }) }); }
// 4 a recipe whose column is missing in the new file: unchanged, but the message says no column was chosen
{ const sm = ['never', 'current', 'former']; const OS = { col: 'Smoking', fuzzy: 'normal', num9: false, at: AT }; const a = C.approve(C.confirmAll({ src: 'auto' }, sm, OS), sm, OS);
  const o = RT.runTool(RT.byId.harmonize, { main: { cols: ['ID', 'Smoking status'], rows: sm.map((c, i) => [String(i), c]) } }, { cols: ['Smoking'], recipes: { Smoking: a.recipe }, fuzzy: 'normal', num9: false, out: 'replace' }, {});
  R.missingCol = o.tableName + ' / log: ' + JSON.stringify(o.log || []); }
// 5 things that work (checked so they are not reported as problems)
R.ok = { zerosKeptApart: G(['01', '1', '001', 'A', 'B', 'A']), sexNotMergedLoose: G(['Male', 'Female', 'male'], { fuzzy: 'loose' }), negatedHistory: G(['history of stroke', 'no history of stroke', 'stroke'], { col: 'Prior stroke' }), type1vs2: G(['Type 1', 'Type 2', 'Type 1'], { col: 'Diabetes' }) };
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v, null, 1)));
