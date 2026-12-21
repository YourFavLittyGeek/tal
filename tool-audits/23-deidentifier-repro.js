// Tool 23 De-identifier repro checks. Made-up data only. Run: node 23-deidentifier-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
const run = (t, p = {}, other) => RT.runTool(RT.byId.deid, other ? { main: t, other } : { main: t }, p, {});
const R = {};
{ const S = RT.sampleWorkspace().tables; const o = run(S.Cohort, { shift: true }); R.sampleCohort = o.report[0].items.map((x) => x.join(' ')).join(', ') + '   kept columns: ' + o.table.cols.join(', ');
  const m = run(S['MRI reports'], { shift: true, scrub: ['Report Text'] }); R.sampleMri = m.report[0].items.map((x) => x.join(' ')).join(', '); }
// 1 blank MRNs share one study ID and one shift; 00123 and 123 also share one
{ const o = run(T(['MRN', 'Visit'], [['', '2024-01-01'], ['', '2024-02-01'], ['00123', '2024-03-01'], ['123', '2024-04-01'], ['555', '2024-05-01']]), { shift: true }); R.blankIds = o.table.rows.map((r) => r[0]).join(', ') + '   key: ' + o.extras[0].table.rows.map((r) => JSON.stringify(r[0]) + '->' + r[1]).join(', '); }
// 2 US-style dates and a column under 80% ISO are not shifted, while the tile counts the ISO column
{ const t = T(['MRN', 'Admit date', 'Discharge date', 'Scan date'], [['1', '05/01/2024', '2024-05-03', '2024-05-02'], ['2', '06/12/2024', '2024-06-15', 'pending'], ['3', '07/03/2024', '2024-07-09', 'pending'], ['4', '08/09/2024', '2024-08-10', '2024-08-11']]);
  const o = run(t, { shift: true }); R.usDates = 'tiles: ' + o.report[0].items.map((x) => x.join(' ')).join(', ') + '\n   row 1 before: ' + t.rows[0].slice(1).join(', ') + '\n   row 1 after:  ' + o.table.rows[0].slice(1).join(', '); }
// 3 default columns to remove: DOB, insurance number and encounter number are kept
{ const t = T(['MRN', 'Patient Name', 'DOB', 'Date of birth', 'Insurance ID', 'Encounter CSN', 'Phone', 'Home address', 'Medication name'], [['1', 'A B', '1950-01-01', '1950-01-01', 'X1', '99', '555-111-2222', '1 Main St', 'aspirin']]);
  const o = run(t); R.dropDefault = 'kept: ' + o.table.cols.join(', '); }
// 4 an earlier key made without shifting has shift 0, so re-used patients are not shifted when shifting is on
{ const first = run(T(['MRN', 'Visit'], [['111', '2024-01-01'], ['222', '2024-01-02']]), { shift: false }); const key = first.extras[0].table;
  const o = run(T(['MRN', 'Visit'], [['111', '2024-03-01'], ['222', '2024-03-02'], ['333', '2024-03-03']]), { shift: true }, key);
  R.keyReuse = o.table.rows.map((r) => r.join(' ')).join(' | ') + '   (input dates 2024-03-01, 02, 03)'; }
// 5 the key stores MRNs with leading zeros removed
{ const o = run(T(['MRN', 'Visit'], [['000456', '2024-01-01']])); R.keyZeros = 'key MRN: ' + JSON.stringify(o.extras[0].table.rows[0][0]) + ' (input "000456")'; }
// 6 free-text scrub: what is caught and what is left
{ const notes = ['Seen by Dr. Jane Doe on 05/01/2024.', 'Mr. Smith called from 555-123-4567.', 'Patient John Smith, 92 years old, lives at 12 Oak Lane, Rochester.', 'Admitted January 3, 2024; MRN 1234567.', 'Email j.doe@example.com', 'Hematoma volume 15.25 mL, BP 120/80, NIHSS 4.'];
  const o = run(T(['MRN', 'Note'], notes.map((n, i) => [String(i + 1), n])), { scrub: ['Note'] }); R.scrub = o.table.rows.map((r) => r[1]).join('\n   '); }
// 7 removing nothing: an empty list of columns to remove is replaced by the guess again
{ const o = run(T(['MRN', 'Phone'], [['1', '555-111-2222']]), { drop: [] }); R.emptyDrop = 'kept with drop = []: ' + o.table.cols.join(', '); }
// 8 study IDs follow row order: a file sorted by MRN gives study IDs in MRN order
{ const o = run(T(['MRN'], [['1001'], ['1002'], ['1003'], ['1004']])); R.order = o.extras[0].table.rows.map((r) => r[0] + '->' + r[1]).join(', '); }
// 9 shift spread: 0 is replaced by +1, so +1 is twice as likely
{ const cnt = {}; for (let i = 0; i < 20; i++) { const rows = Array.from({ length: 3000 }, (_, k) => [String(i * 3000 + k), '2024-01-01']); const o = run(T(['MRN', 'D'], rows), { shift: true, maxShift: 2 }); for (const r of o.extras[0].table.rows) cnt[r[2]] = (cnt[r[2]] || 0) + 1; } R.shiftSpread = 'maxShift 2, 60,000 patients: ' + JSON.stringify(cnt); }
// 10 speed
{ const rows = Array.from({ length: 200000 }, (_, i) => [String(i % 50000), '2024-01-0' + (1 + (i % 9)), 'Dr. Lee saw patient on 01/0' + (1 + (i % 9)) + '/2024, call 555-123-4567']); const t0 = Date.now(); run(T(['MRN', 'Visit', 'Note'], rows), { shift: true, scrub: ['Note'] }); R.speed = (Date.now() - t0) + ' ms for 200,000 rows with shift and scrub'; }
for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
