// Tool 8 Medication adherence repro checks. Made-up data only. Run: node 08-medication-adherence-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); try { require(path.join(D, 'stats.js')); } catch (e) {} require(path.join(D, 'tools-a.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (rows) => ({ cols: ['MRN', 'Drug', 'Fill', 'Supply'], rows });
const P0 = { mrn: 'MRN', drug: 'Drug', date: 'Fill', sup: 'Supply', by: 'class', days: 365, shift: true, cut: 0.8 };
const run = (rows, P) => RT.runTool(RT.byId.pdc, { main: T(rows) }, { ...P0, ...P }, {});
const err = (f) => { try { f(); return 'ran'; } catch (e) { return 'error: ' + e.message; } };
const line = (o) => o.table.rows.map((r) => `${r[0]} ${r[1]}: fills ${r[2]}, covered ${r[5]}/${r[4]}, PDC ${r[6]}, MPR ${r[7]}, adherent ${r[8]}`).join(' ; ');
const notes = (o) => o.report.filter((x) => x.type === 'note').map((x) => x.text).join(' ');
const monthly = (id, drug, from, n, sup = 30) => { const out = []; const d0 = RT.date(from); for (let i = 0; i < n; i++) out.push([id, drug, RT.iso(d0 + i * 30 * RT.DAY), sup]); return out; };
const R = {};
// 0 sample
{ const t = RT.sampleWorkspace().tables['Pharmacy fills']; R.sampleGuess = RT.resolve(RT.byId.pdc, {}, { main: t }); R.sampleTiles = RT.runTool(RT.byId.pdc, { main: t }, {}, {}).report[0].items.map((x) => x[0] + ' ' + x[1]).join(', '); }
// 1 perfect refills, but the data end 60 days after the first fill: PDC uses 365 days anyway
{ const o = run(monthly('1', 'apixaban', '2024-11-01', 2)); R.shortFollowUp = line(o) + ' (2 monthly fills, data ends 60 days in)'; }
// 2 exact duplicate rows (an export repeated each fill) inflate PDC when overlaps are shifted
{ const base = monthly('2', 'apixaban', '2024-01-01', 6); R.dupBase = line(run(base)); R.dupRows = line(run([...base, ...base])); }
// 3 a reversed claim (negative supply) is dropped but the original fill still counts
{ const o = run([['3', 'apixaban', '2024-01-01', 90], ['3', 'apixaban', '2024-01-01', -90]]); R.reversal = line(o); }
// 4 dropped rows are not counted: blank ID, unreadable date, text supply, zero supply
{ const o = run([['', 'apixaban', '2024-01-01', 30], ['4', 'apixaban', 'soon', 30], ['4', 'apixaban', '2024-02-01', '30 days'], ['4', 'apixaban', '2024-03-01', 0], ['4', 'apixaban', '2024-04-01', 30]]); R.dropped = line(o) + ' / note: ' + JSON.stringify(notes(o)); }
// 5 leading zeros merge two patients
{ const o = run([...monthly('00123', 'apixaban', '2024-01-01', 6), ...monthly('123', 'apixaban', '2024-07-01', 6)]); R.zeros = line(o); }
// 6 adherence threshold typed as a percentage (80) makes everyone non-adherent; blank makes everyone adherent
{ const rows = monthly('6', 'apixaban', '2024-01-01', 12); R.cut80 = line(run(rows, { cut: 80 })); R.cutBlank = line(run(monthly('6b', 'apixaban', '2024-01-01', 1), { cut: '' })); }
// 7 period length: negative gives a 1-day period, fractional crashes
R.daysNeg = line(run(monthly('7', 'apixaban', '2024-01-01', 2), { days: -30 }));
R.daysFrac = err(() => run(monthly('7', 'apixaban', '2024-01-01', 2), { days: 30.5 }));
// 8 a typo in days supply makes the loop run that many times
{ const t = Date.now(); run([['8', 'apixaban', '2024-01-01', 2e7]]); R.hugeSupply = (Date.now() - t) + ' ms for one fill with supply 20,000,000 (time grows with the number)'; }
// 9 unlisted drug: strengths become separate measures
{ const o = run([...monthly('9', 'Drugzumab 10 mg', '2024-01-01', 6), ...monthly('9', 'drugzumab 20 mg', '2024-07-01', 6)], { by: 'drug' }); R.unlisted = line(o); }
// 10 switching drugs inside a class: leftover supply carries over (expected for class level) — record the figure
{ const o = run([['10', 'apixaban', '2024-01-01', 90], ['10', 'rivaroxaban', '2024-02-01', 90]]); R.classSwitch = line(o); }
// 11 fractional supply covers a whole extra day; MPR uses the fraction
{ const o = run([['11', 'apixaban', '2024-01-01', 7.5]], { days: 10 }); R.fracSupply = line(o); }
// 12 supply guess picks an unrelated "days" column; missing saved column swapped
{ const t = { cols: ['MRN', 'Drug', 'Fill date', 'Days to event'], rows: [] }; R.supGuess = RT.resolve(RT.byId.pdc, {}, { main: t }).sup; }
{ const t = { cols: ['MRN', 'Drug', 'Fill date', 'Qty'], rows: [] }; R.swap = RT.resolve(RT.byId.pdc, { ...P0, date: 'Fill' }, { main: t }).date; }
// 13 speed
{ const rows = []; for (let i = 0; i < 50000; i++) rows.push(...monthly(String(i), i % 2 ? 'apixaban' : 'atorvastatin', '2024-01-01', 12)); const t = Date.now(); run(rows); R.speed = (Date.now() - t) + ' ms for 600k fills'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v)));
