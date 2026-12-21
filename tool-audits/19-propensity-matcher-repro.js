// Tool 19 Propensity matcher repro checks. Made-up patients only. Run: node 19-propensity-matcher-repro.js <path to source/app>
// Logistic regression and OLS were compared with statsmodels by 19-regression-vs-statsmodels (genreg.js + cmpreg.py); see the audit.
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
let s = 5; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const make = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const tiles = (o) => o.report[0].items.map((x) => x.join(' ')).join(', ');
const R = {};
{ const S = RT.sampleWorkspace().tables; const o = RT.runTool(RT.byId.psm, { main: S.Cohort }, { trt: 'Anticoagulant', covs: ['Age', 'Sex', 'Hypertension', 'Diabetes'] }, {}); R.sample = tiles(o) + ' | balance: ' + o.extras[0].table.rows.map((r) => r.join(' ')).join('; '); }
// 1 one text value in a numeric covariate turns the column into one category per distinct value
{ const rows = make(200, (i) => { const age = 50 + Math.floor(rnd() * 40); return ['P' + i, age > 75 ? 1 : rnd() < 0.3 ? 1 : 0, i === 7 ? '90+' : age, rnd() < 0.5 ? 'F' : 'M']; });
  const o = RT.runTool(RT.byId.psm, { main: T(['ID', 'Treated', 'Age', 'Sex'], rows) }, { trt: 'Treated', covs: ['Age', 'Sex'] }, {});
  R.textInNumeric = 'model terms: ' + (o.extras[1].table.rows.length - 1) + ' (expected 2: Age, Sex) e.g. ' + o.extras[1].table.rows.slice(1, 4).map((r) => r[0]).join(', ') + ' | ' + tiles(o); }
// 2 treatment values that can't be read are left out and not counted anywhere
{ const rows = make(100, (i) => ['P' + i, i < 20 ? 'Unknown' : i % 3 ? 'No' : 'Yes', 40 + (i % 30)]); const o = RT.runTool(RT.byId.psm, { main: T(['ID', 'Treated', 'Age'], rows) }, { trt: 'Treated', covs: ['Age'] }, {}); R.badTreatment = tiles(o) + '   (100 rows, 20 "Unknown")'; }
// 3 a caliper of 0 becomes 0.2
{ const rows = make(100, (i) => ['P' + i, i % 3 ? 0 : 1, 40 + (i % 30)]); const o = RT.runTool(RT.byId.psm, { main: T(['ID', 'Treated', 'Age'], rows) }, { trt: 'Treated', covs: ['Age'], cal: 0 }, {}); R.caliperZero = o.report[o.report.length - 1].text.match(/Caliper [0-9.]+/)[0] + ' (0 asked)'; }
// 4 exact matching treats blank as a value: blank site matched to blank site
{ const rows = [['T1', 1, 50, ''], ['C1', 0, 50, ''], ['T2', 1, 60, 'A'], ['C2', 0, 61, 'A'], ['C3', 0, 55, 'B'], ['T3', 1, 70, 'B'], ['C4', 0, 40, 'A']]; const o = RT.runTool(RT.byId.psm, { main: T(['ID', 'Treated', 'Age', 'Site'], rows) }, { trt: 'Treated', covs: ['Age'], exact: 'Site', cal: 10 }, {});
  R.exactBlank = o.table.rows.map((r) => r[0] + '(' + r[3] + ')=' + r[6]).join(' ') + '   (T1 and C1 have no site)'; }
// 5 random order uses sort with a random comparator: positions are not equally likely
{ const cnt = new Array(5).fill(0); for (let seed = 1; seed <= 20000; seed++) { let sd = seed; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }; const a = [0, 1, 2, 3, 4].sort(() => r() - 0.5); cnt[a.indexOf(0)]++; }
  R.shuffle = 'item 0 ends in positions 1-5: ' + cnt.join(', ') + ' of 20000 (equal would be 4000 each); also depends on the browser\'s sort'; }
// 6 speed
{ const rows = make(22000, (i) => ['P' + i, i < 2000 ? 1 : 0, 40 + Math.floor(rnd() * 50), rnd() < 0.5 ? 'F' : 'M', rnd() < 0.4 ? 1 : 0]); const t0 = Date.now(); RT.runTool(RT.byId.psm, { main: T(['ID', 'Treated', 'Age', 'Sex', 'HTN'], rows) }, { trt: 'Treated', covs: ['Age', 'Sex', 'HTN'], ratio: '2' }, {}); R.speed = (Date.now() - t0) + ' ms for 2k treated x 20k untreated, 1:2'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
