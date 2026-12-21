// Tool 10 Logic checker repro checks. Made-up data only. Run: node 10-logic-checker-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'fixtures/sample2.js'));
const run = (cols, rows, P = {}) => RT.runTool(RT.byId.logic, { main: { cols, rows } }, { id: cols[0], auto: true, rules: [], action: 'flag', ...P }, {});
const iss = (o) => o.table.rows.map((r) => r[0] + ': ' + (r[r.length - 1] || '(none)')).join(' ; ');
const R = {};
// 0 sample
{ const S = RT.sampleWorkspace().tables; const o = RT.runTool(RT.byId.logic, { main: S.Cohort }, {}, {}); R.sample = o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', ') + ' / kinds: ' + JSON.stringify((o.report[1].items || []).slice(0, 6)); }
// 1 readmission column listed first is paired with discharge: a normal stay is flagged
R.readmit = iss(run(['MRN', 'Readmission date', 'Admission date', 'Discharge date'], [['1', '2024-03-01', '2024-01-01', '2024-01-05']]));
// 2 US-format dates in columns not named "date" are not checked at all
R.usDates = iss(run(['MRN', 'Admitted', 'Discharged'], [['2', '03/15/2024', '03/10/2024']]));
R.isoDates = iss(run(['MRN', 'Admitted', 'Discharged'], [['2', '2024-03-15', '2024-03-10']]));
// 3 age in months flagged as over 110
R.ageMonths = iss(run(['MRN', 'Age (months)'], [['3', 120]]));
// 4 a negative weight change is flagged as an impossible weight
R.weightChange = iss(run(['MRN', 'Weight change (kg)'], [['4', -3]]));
// 5 a planned future date is flagged as an error
R.future = iss(run(['MRN', 'Next appointment date'], [['5', '2030-01-01']]));
// 6 your rule on a column that is missing in a new file is skipped silently: "No issues found"
{ const o = run(['MRN', 'NIHSS score'], [['6', 99]], { auto: false, rules: [{ a: 'NIHSS', op: '>', v: '42' }] }); R.missingRuleCol = iss(o) + ' / report: ' + JSON.stringify(o.report[1]); }
// 7 your rule comparing to a column that is missing falls back to the blank value and never fires
{ const o = run(['MRN', 'Surgery date', 'Admit date'], [['7', '2024-01-01', '2024-02-01']], { auto: false, rules: [{ a: 'Surgery date', op: 'before', b: 'Admission date', v: '' }] }); R.missingRuleB = iss(o); }
// 8 unreadable values are skipped by number and date rules, with no count
{ const o = run(['MRN', 'NIHSS'], [['8', 'unknown'], ['9', 50]], { auto: false, rules: [{ a: 'NIHSS', op: '>', v: '42' }] }); R.unreadable = iss(o) + ' / tiles: ' + o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', '); }
// 9 "equal to" compares text: 1 and 1.0 differ
{ const o = run(['MRN', 'Diabetes'], [['10', '1.0'], ['11', 1]], { auto: false, rules: [{ a: 'Diabetes', op: '!=', v: '1' }] }); R.eqText = iss(o); }
// 10 same-day times in the wrong order are not flagged
R.sameDayTimes = iss(run(['MRN', 'Admission date', 'Discharge date'], [['12', '2024-01-01 10:00', '2024-01-01 08:00']]));
// 11 last follow-up before index is not a built-in check
R.followBefore = iss(run(['MRN', 'Index date', 'Last follow-up date'], [['13', '2024-06-01', '2024-01-01']]));
// 12 death before index IS caught (works)
R.deathBefore = iss(run(['MRN', 'Index date', 'Death date'], [['14', '2024-06-01', '2024-01-01']]));
// 13 row numbers assume the header is on row 1
{ const o = run(['MRN', 'Age'], [['15', 30], ['16', 130]]); R.rowNo = JSON.stringify(o.extras[0].table.rows); }
// 14 speed
{ const rows = []; for (let i = 0; i < 200000; i++) rows.push([String(i), '2024-01-0' + (1 + i % 9), '2024-01-1' + (i % 9), 40 + i % 80, 70]); const t = Date.now(); run(['MRN', 'Admission date', 'Discharge date', 'Age', 'Weight'], rows); R.speed = (Date.now() - t) + ' ms for 200k rows'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ': ' + v);
