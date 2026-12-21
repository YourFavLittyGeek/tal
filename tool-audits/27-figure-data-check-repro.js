// Tool 27 Figure data check repro checks (the figure engine's data adapter). Made-up data only.
// Run: node 27-figure-data-check-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const crypto = require('crypto');
const U = require(path.join(D, 'sgs/src/util/sha256.js')); const A = require(path.join(D, 'sgs/src/data/adapter.js'));
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const roles = (t) => A.describeTable(t, null).columns.map((c) => `${c.name}: ${c.role}${c.levels ? ' [' + c.levels.slice(0, 4).join(', ') + (c.levels.length > 4 ? ` … ${c.levels.length} levels` : '') + ']' : ''}${c.nNonNumeric ? ' (' + c.nNonNumeric + ' text left out)' : ''}`).join(' | ');
const R = {};
// 0 SHA-256 against Node's own, including non-ASCII text and long input
{ const tests = ['', 'abc', 'Müller ≤ ≥ é 漢字 😀', 'x'.repeat(1000003), JSON.stringify({ a: [1, 2, 3] })]; R.sha256 = tests.map((s) => U.sha256(s) === crypto.createHash('sha256').update(s, 'utf8').digest('hex')).join(', '); }
{ const S = RT.sampleWorkspace().tables; R.sampleCohort = roles(S.Cohort).slice(0, 900); R.sampleLab = roles(S['Lab export']).slice(0, 500); }
// 1 the De-identifier's own "Study ID" and a "Patient ID" column are not seen as IDs
R.studyId = roles({ cols: ['Study ID', 'Patient ID', 'study_id'], rows: [['S0001', 101, 'S0001'], ['S0002', 102, 'S0002'], ['S0003', 103, 'S0003'], ['S0004', 104, 'S0004']] });
// 2 an MRN repeated over rows (long format) is read as a continuous number
R.repeatedMrn = roles({ cols: ['MRN', 'Value'], rows: [[1001, 5], [1001, 6], [1002, 7], [1003, 8]] });
// 3 dates stored as date cells (as from Excel) are read as one category "[object Object]"
{ const ms = Date.UTC(2024, 0, 5); R.dateCells = roles({ cols: ['Index date'], rows: [[{ d: ms }], [{ d: ms + 864e5 }], [{ d: ms + 2 * 864e5 }]] }); }
// 4 date-and-time text is read as categorical with one level per value
R.dateTime = roles({ cols: ['Arrival'], rows: [['2024-01-05 08:30'], ['2024-01-06 09:15'], ['2024-01-07 10:00']] });
// 5 lowercase "na", "n/a", "Unknown" and "." are not missing
R.missingWords = roles({ cols: ['Smoker'], rows: [['Yes'], ['No'], ['na'], ['n/a'], ['Unknown'], ['.'], ['NA']] }) + '   nMissing=' + A.describeTable({ cols: ['Smoker'], rows: [['Yes'], ['No'], ['na'], ['n/a'], ['Unknown'], ['.'], ['NA']] }).columns[0].nMissing;
// 6 a numeric column with over 10% text becomes categorical with every number as a level
R.ageText = roles({ cols: ['Age'], rows: [[45], [67], ['90+'], [71], ['90+'], [62], [80], [33], [49], ['90+']] });
// 7 text levels sort by code point, so "10" comes before "2"
R.levelOrder = roles({ cols: ['Grade'], rows: [['Grade 2'], ['Grade 10'], ['Grade 1'], ['Grade 3'], ['Grade 2']] });
// 8 fingerprint: row and column order don't matter; "1.0" and 1 differ; leading/trailing spaces don't matter
{ const f = (t) => A.fingerprint(t).value.slice(0, 12); R.fingerprint = ['same table: ' + f({ cols: ['a', 'b'], rows: [[1, 2], [3, 4]] }), 'rows and columns swapped: ' + f({ cols: ['b', 'a'], rows: [[4, 3], [2, 1]] }), '"1.0" for 1: ' + f({ cols: ['a', 'b'], rows: [['1.0', 2], [3, 4]] }), '" 1 " for 1: ' + f({ cols: ['a', 'b'], rows: [[' 1 ', 2], [3, 4]] })].join(' | '); }
// 9 speed: 200,000 rows x 10 columns
{ const t = { cols: Array.from({ length: 10 }, (_, j) => 'c' + j), rows: Array.from({ length: 200000 }, (_, i) => Array.from({ length: 10 }, (_, j) => (j % 2 ? (i * 7 + j) % 1000 : ['A', 'B', 'C'][i % 3]))) }; const t0 = Date.now(); A.describeTable(t, null); R.speed = `${Date.now() - t0} ms for 200,000 rows x 10 columns (describe + fingerprint, the fingerprint is computed twice)`; }
for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
