// Tool 7 Time-to-event builder repro checks. Made-up data only. Run: node 07-time-to-event-builder-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); try { require(path.join(D, 'stats.js')); } catch (e) {} require(path.join(D, 'tools-a.js')); require(path.join(D, 'fixtures/sample2.js'));
const COLS = ['MRN', 'Index', 'Event date', 'Death date', 'Last seen', 'Group'];
const C = (rows) => ({ cols: COLS, rows: rows.map((r) => COLS.map((_, i) => (r[i] == null ? '' : r[i]))) });
const P0 = { mrn: 'MRN', start: 'Index', evd: 'Event date', death: 'Death date', last: 'Last seen', emrn: '', edate: '', admin: '', maxd: '', death2: 'censor', unit: 'days', group: '' };
const run = (rows, P, ev) => RT.runTool(RT.byId.tte, ev ? { main: C(rows), other: { cols: ['MRN', 'Date'], rows: ev } } : { main: C(rows) }, { ...P0, ...(ev ? { emrn: 'MRN', edate: 'Date' } : {}), ...P }, {});
const err = (f) => { try { f(); return 'ran'; } catch (e) { return 'error: ' + e.message; } };
const tail = (o) => o.table.rows.map((r) => r[0] + ': ' + r.slice(-4).join(' | ')).join(' ; ');
const notes = (o) => o.report.filter((x) => x.type === 'note').map((x) => x.text).join(' ');
const show = (t, o) => { console.log('\n### ' + t); console.log('  ' + o.table.cols.slice(-4).join(' | ')); o.table.rows.forEach((r) => console.log('  ' + r[0] + ': ' + r.slice(-4).join(' | '))); console.log('  tiles: ' + o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', ') + ' / note: ' + notes(o)); };
const R = {};
// 0 sample data guesses and result
{ const S = RT.sampleWorkspace().tables; R.sampleGuess = RT.resolve(RT.byId.tte, {}, { main: S.Cohort }); const o = RT.runTool(RT.byId.tte, { main: S.Cohort }, {}, {}); R.sampleTiles = o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', '); }
// 1 an event date before index in the cohort hides a real later event in the events table
{ const o = run([['1', '2023-06-01', '2023-01-01', '', '2025-01-01']], {}, [['1', '2024-01-01']]); show('1 prior event in cohort (2023-01-01) + later event in events table (2024-01-01)', o); R.priorHidesLater = tail(o); }
// 2 death on the index day is ignored; follow-up runs to last seen
{ const o = run([['2', '2024-01-01', '', '2024-01-01', '2025-01-01']], { death2: 'event' }); show('2 death on index day, death counts as the event', o); R.deathDay0 = tail(o); }
// 3 death before index ignored silently
{ const o = run([['3', '2024-01-01', '', '2023-06-01', '2025-01-01']], {}); show('3 death 7 months before index', o); R.deathBefore = tail(o) + ' / note: ' + JSON.stringify(notes(o)); }
// 4 event after last follow-up is dropped without a count
{ const o = run([['4', '2024-01-01', '2024-09-01', '', '2024-06-01']], {}); show('4 event after last seen', o); R.eventAfterLast = tail(o) + ' / note: ' + JSON.stringify(notes(o)); }
// 4b death after last seen, with death counted as the event
{ const o = run([['4b', '2024-01-01', '', '2024-09-01', '2024-06-01']], { death2: 'event' }); R.deathAfterLast = tail(o); }
// 5 same-day event and death with competing risks: death wins, the event is lost
{ const o = run([['5', '2024-01-01', '2024-05-01', '2024-05-01', '2025-01-01']], { death2: 'compete' }); show('5 event and death same day, competing', o); R.sameDayCompete = tail(o); }
// 6 unreadable death and event dates are treated as none, with no count
{ const o = run([['6', '2024-01-01', 'unknown', 'deceased', '2025-01-01']], {}); show('6 event "unknown", death "deceased"', o); R.unreadable = tail(o) + ' / note: ' + JSON.stringify(notes(o)); }
// 7 repeated cohort row counted as two patients with two events
{ const o = run([['7', '2024-01-01', '2024-03-01', '', '2025-01-01'], ['7', '2024-01-01', '2024-03-01', '', '2025-01-01']], {}); R.repeat = o.report[0].items.slice(0, 2).map((x) => x[0] + ' ' + x[1]).join(', '); }
// 8 leading zeros: patient 00123 gets patient 123's event from the events table
{ const o = run([['00123', '2024-01-01', '', '', '2025-01-01'], ['123', '2024-01-01', '', '', '2025-01-01']], {}, [['123', '2024-06-01']]); show('8 leading zeros with events table', o); R.zeros = tail(o); }
// 9 blank cohort ID picks up blank-ID events
{ const o = run([['', '2024-01-01', '', '', '2025-01-01']], {}, [['', '2024-06-01']]); R.blankId = tail(o); }
// 10 events-table events before index are dropped without a count
{ const o = run([['10', '2024-01-01', '', '', '2025-01-01']], {}, [['10', '2023-06-01']]); R.evTableBefore = tail(o) + ' / note: ' + JSON.stringify(notes(o)); }
// 11 curves: only the first 6 groups are drawn, with no note
{ const rows = []; for (let g = 1; g <= 8; g++) rows.push([String(g), '2024-01-01', '', '', '2025-01-01', 'G' + g]); const o = run(rows, { group: 'Group' }); R.groups = o.report[1].curves.length + ' curves drawn for 8 groups / note: ' + JSON.stringify(notes(o)); }
// 12 negative or zero maximum follow-up accepted
{ const o = run([['12', '2024-01-01', '', '', '2025-01-01']], { maxd: -30 }); R.maxNeg = tail(o); }
{ const o = run([['12', '2024-01-01', '2024-01-10', '', '2025-01-01']], { maxd: 0 }); R.maxZero = tail(o); }
// 13 no last follow-up, but a study end date: censored at study end (assumes complete follow-up)
{ const o = run([['13', '2024-01-01', '', '', '']], { admin: '2026-01-01' }); R.adminOnly = tail(o); }
// 14 event on the index day ignored, counted in the note
{ const o = run([['14', '2024-01-01', '2024-01-01', '', '2025-01-01']], {}); R.eventDay0 = tail(o) + ' / note: ' + JSON.stringify(notes(o)); }
// 15 "median follow-up" is the plain median of times (events included)
{ const o = run([['a', '2024-01-01', '2024-01-11', '', '2026-01-01'], ['b', '2024-01-01', '2024-01-21', '', '2026-01-01'], ['c', '2024-01-01', '', '', '2026-01-01']], {}); R.median = o.report[0].items[2][0] + ' days shown (times 10, 20, 731)'; }
// 16 saved column missing is swapped for a guess
{ const t = { cols: ['MRN', 'Index', 'Date of death', 'Last visit'], rows: [] }; R.swap = JSON.stringify(RT.resolve(RT.byId.tte, { ...P0, death: 'Death date', last: 'Last seen' }, { main: t })); }
// 17 speed
{ const rows = [], ev = []; for (let i = 0; i < 100000; i++) { rows.push([String(i), '2020-01-01', '', i % 9 ? '' : '2023-01-01', '2025-01-01', 'G' + (i % 3)]); if (i % 4 === 0) ev.push([String(i), '2022-0' + (1 + i % 9) + '-01']); }
  const t = Date.now(); run(rows, { group: 'Group' }, ev); R.speed = (Date.now() - t) + ' ms for 100k patients, 25k events'; }
console.log('\n=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v)));
