// Tool 22 Stats-ready export repro checks. Made-up data only. Run: node 22-stats-export-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
const run = (t, p = {}) => RT.runTool(RT.byId.statsexport, { main: t }, p, {});
const files = (o) => Object.fromEntries(o.report.find((x) => x.type === 'files').files.map((f) => [f.name.split('.').pop(), f.data]));
const dict = (o) => o.extras[0].table.rows.map((r) => `${r[0]}: ${r[2]}${r[3] ? ' {' + r[3] + '}' : ''}`).join(' | ');
const R = {};
{ const S = RT.sampleWorkspace().tables; const o = run(S.Cohort); R.sample = o.report[0].items.map((x) => x.join(' ')).join(', ') + '\n   ' + dict(o).slice(0, 1200); }
// 1 a 0/1 count or a 0/1 sex code gets Yes/No labels
{ const o = run(T(['Sex (0=female, 1=male)', 'Number of prior strokes'], [[0, 0], [1, 1], [1, 0], [0, 1], [1, 0]])); const f = files(o); R.zeroOne = dict(o) + '\n   SPSS: ' + f.sps.split('\n').filter((l) => /^VALUE/.test(l)).join(' ') + '\n   R script makes no factor for them: ' + !/factor\(d\$sex/.test(f.R); }
// 2 categories coded alphabetically, and "Unknown"/"NA" coded as real categories
{ const o = run(T(['Pain level', 'Smoking'], Array.from({ length: 30 }, (_, i) => [['Low', 'Medium', 'High'][i % 3], ['Never', 'Former', 'Current', 'Unknown', 'NA'][i % 5]]))); R.catCodes = dict(o); }
// 3 one "90+" turns Age into a text column in all three scripts, with no count
{ const o = run(T(['Age'], [[45], [67], ['90+'], [71], [58], [62], [80], [33], [49], [51], [77], [64], [69], [72]])); const f = files(o); R.agePlus = dict(o) + '   SPSS reads it as: ' + f.sps.split('\n').find((l) => /^\s+age /.test(l)).trim(); }
// 4 maxcat above 12 has no effect, and maxcat 0 or blank means 12
{ const rows = Array.from({ length: 60 }, (_, i) => ['Site ' + String.fromCharCode(65 + (i % 15))]); R.maxcat20 = dict(run(T(['Site'], rows), { maxcat: 20 })) + '   (15 sites, maxcat 20)'; R.maxcat0 = dict(run(T(['Arm'], Array.from({ length: 20 }, (_, i) => [['A', 'B'][i % 2]])), { maxcat: 0 })) + '   (maxcat 0)'; }
// 5 a date column with a few unreadable entries: those cells are written blank, no count
{ const o = run(T(['Stroke date'], [['2024-01-05'], ['2024-02-10'], ['2024-03-15'], ['2024-04-20'], ['2024-05-25'], ['2024-06-30'], ['2024-07-04'], ['2024-08-08'], ['2024-09-09'], ['sometime in 2023']])); R.badDate = dict(o) + '   last row written as ' + JSON.stringify(o.table.rows[9][0]) + ' (input "sometime in 2023")'; }
// 6 a date and time column loses the time
{ const o = run(T(['Arrival'], [['2024-01-05 08:30'], ['2024-02-10 14:15'], ['2024-03-15 23:59']])); R.dateTime = 'type ' + o.extras[0].table.rows[0][2] + ', written as ' + o.table.rows.map((r) => r[0]).join(', '); }
// 7 Stata: two long names that share 28 characters get the same value-label name
{ const c1 = 'Treatment arm assigned at randomisation visit one', c2 = 'Treatment arm assigned at randomisation visit two'; const o = run(T([c1, c2], Array.from({ length: 20 }, (_, i) => [['A', 'B'][i % 2], ['A', 'B'][(i + 1) % 2]]))); R.stataLabels = files(o).do.split('\n').filter((l) => /^label define/.test(l)).join(' || '); }
// 8 R: a column named "if" or "function" is written as d$if, which R can't read (not run: R is not installed here)
{ const o = run(T(['If', 'Function'], [[1, 2], [3, 4]])); R.rReserved = files(o).R.split('\n').filter((l) => /labels <-/.test(l)).join(''); }
// 9 IDs with leading zeros are typed as numbers
{ const o = run(T(['MRN'], [['00123'], ['04567'], ['00089']])); R.mrn = dict(o) + '   SPSS: ' + files(o).sps.split('\n').find((l) => /^\s+mrn /.test(l)).trim(); }
// 10 speed
{ const cols = Array.from({ length: 100 }, (_, j) => 'v' + j); const rows = Array.from({ length: 50000 }, (_, i) => cols.map((_, j) => j % 3 ? (i * j) % 97 : ['a', 'b', 'c'][i % 3])); const t0 = Date.now(); run(T(cols, rows)); R.speed = (Date.now() - t0) + ' ms for 100 columns x 50,000 rows'; }
for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
