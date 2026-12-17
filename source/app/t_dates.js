// Second-pass fixes (tool-audits/30, H1/H2, M1/M2/M4, L2; Selim's choice "stop, ask, save answer", Dec 16 2026).
// Text dates like 03/04/2024 get ONE day/month order per column; a column that could be read either way stops and asks.
// Made-up data only. Run: node t_dates.js
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js');
const E = RT.E || globalThis.LabEngine || require('./engine.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const T = (cols, rows) => ({ cols, rows });
const run = (id, I, P) => RT.runTool(RT.byId[id], I, P || {}, {});
const notes = (o) => o.report.filter((r) => r.type === 'note').map((r) => r.text || '').join(' | ');
const colv = (o, n) => { let j = o.table.cols.indexOf(n); if (j < 0) j = o.table.cols.indexOf(String(n).toLowerCase()); // Stats-ready export writes lower-case names
   return o.table.rows.map((r) => r[j]); };
const ask = (f) => { try { f(); return null; } catch (e) { return e; } };
const reset = () => { RT.dateOrder = 'auto'; RT.dateAnswers = {}; };

console.log('--- H1 one order per column (shared reader) ---');
reset();
{ const o = run('statsexport', { main: T(['MRN', 'Visit'], [['1', '15/03/2024'], ['2', '10/03/2024'], ['3', '03/10/2024']]) });
  ok(JSON.stringify(colv(o, 'Visit')) === JSON.stringify(['2024-03-15', '2024-03-10', '2024-10-03']), 'H1/H2 a day-first column is read day first in every cell (10/03/2024 is 10 March, not 3 October)');
  ok(/"Visit" were read day first \(found from the values\)/.test(notes(o)) && /2 dates in this column are read differently from before Dec 16 2026/.test(notes(o)), 'H1 the note names the column, the order, how it was decided and how many dates changed from the old rule'); }
{ const o = run('statsexport', { main: T(['MRN', 'Visit'], [['1', '03/15/2024'], ['2', '03/10/2024']]) });
  ok(JSON.stringify(colv(o, 'Visit')) === JSON.stringify(['2024-03-15', '2024-03-10']) && /read month first \(found from the values\)/.test(notes(o)) && !/differently/.test(notes(o)), 'H1 a month-first column is read month first; no "read differently" count'); }
{ const C = (rows) => T(['MRN', 'Index', 'Event date', 'Death', 'Last seen'], rows);
  const o = run('tte', { main: C([['1', '15/01/2024', '', '', '20/06/2024'], ['2', '10/01/2024', '', '', '05/06/2024']]) }, { mrn: 'MRN', start: 'Index', evd: 'Event date', death: 'Death', last: 'Last seen' });
  ok(colv(o, 'Time (days)')[1] === 147 && colv(o, 'End reason')[1] === 'last follow-up' && colv(o, 'End date')[1] === '2024-06-05', 'H2 Time-to-event keeps patient 2 (10 January to 5 June, 147 days) instead of "end before index"'); }

console.log('--- ask when a column could be read either way ---');
reset();
{ const t = T(['MRN', 'Visit'], [['2', '10/03/2024'], ['3', '03/10/2024']]);
  const e = ask(() => run('statsexport', { main: t }));
  ok(e && /Day\/month order needed: "Visit" \(for example 10\/03\/2024\)/.test(e.message), 'ask: a column with only either-way dates stops the run with a plain question');
  ok(e && e.dateAsk && e.dateAsk.length === 1 && e.dateAsk[0].name === 'Visit' && e.dateAsk[0].dmy === '2024-03-10' && e.dateAsk[0].mdy === '2024-10-03', 'ask: the question carries the column and both readings of the example');
  RT.dateAnswers = { Visit: 'mdy' }; const o = run('statsexport', { main: t });
  ok(JSON.stringify(colv(o, 'Visit')) === JSON.stringify(['2024-10-03', '2024-03-10']) && /read month first \(your answer for this column\)/.test(notes(o)), 'ask: with the answer the run goes through and the note names the answer');
  RT.dateAnswers = {}; RT.dateOrder = 'dmy'; const o2 = run('statsexport', { main: t });
  ok(colv(o2, 'Visit')[0] === '2024-03-10' && /read day first \(your date setting\)/.test(notes(o2)), 'ask: an explicit date setting is used for every column without asking'); }
reset();
{ const o = run('statsexport', { main: T(['MRN', 'Visit'], [['1', '04/04/2024'], ['2', '2024-05-01']]) });
  ok(colv(o, 'Visit')[0] === '2024-04-04', 'ask: 04/04/2024 is the same either way, so nothing is asked'); }
{ const o = run('statsexport', { main: T(['MRN', 'Admit', 'Discharge'], [['1', '03/15/2024', '20/03/2024'], ['2', '03/02/2024', '05/03/2024']]) });
  ok(JSON.stringify(colv(o, 'Admit')) === JSON.stringify(['2024-03-15', '2024-03-02']) && JSON.stringify(colv(o, 'Discharge')) === JSON.stringify(['2024-03-20', '2024-03-05']), 'per column: a month-first column and a day-first column in one table each keep their own order'); }
{ const e = ask(() => run('statsexport', { main: T(['MRN', 'Admit', 'Discharge'], [['1', '03/15/2024', '20/03/2024'], ['2', '03/05/2024', '03/05/2024']]) }));
  ok(e && /read day first in one column and month first in another/.test(e.message), 'per column: the same text read two ways in two columns stops with a clear message'); }
{ const e = ask(() => run('statsexport', { main: T(['MRN', 'Visit'], [['1', '15/03/2024'], ['2', '03/15/2024'], ['3', '03/04/2024']]) }));
  ok(e && e.dateAsk && e.dateAsk[0].name === 'Visit', 'mixed: a column with both day-first and month-first dates asks instead of reading each cell its own way'); }

reset(); RT.dateOrder = 'mdy';
{ const o = run('statsexport', { main: T(['MRN', 'Visit'], [['1', '03/04/2024'], ['2', '15/03/2024']]) });
  ok(colv(o, 'Visit')[1] === '' && /1 date in this column cannot be month first and was left unreadable/.test(notes(o)), 'M1 with "month/day/year" set, 15/03/2024 is unreadable and the note counts it'); }
console.log('--- pipeline keeps the question and the answer ---');
reset();
{ const ws = { tables: { A: T(['MRN', 'Visit'], [['2', '10/03/2024'], ['3', '03/10/2024']]) }, start: 'A' };
  const steps = [{ id: 's1', tool: 'statsexport', params: {}, inputs: {} }];
  let res = RT.runPipeline(ws, steps);
  ok(res[0].error && res[0].dateAsk && res[0].dateAsk[0].name === 'Visit', 'pipeline: the stopped step keeps the question for the page to show');
  RT.dateAnswers.Visit = 'dmy'; res = RT.runPipeline(ws, steps);
  ok(!res[0].error && res[0].table.rows[1][1] === '2024-10-03', 'pipeline: after the answer the step runs');
  ok(JSON.stringify(RT.labDateOrders()) === JSON.stringify({ 'labs:Visit': 'dmy', 'anchor:Visit': 'dmy', 'demo:Visit': 'dmy' }), 'pipeline: saved answers are handed to the lab engine by column name'); }

console.log('--- small numbers are not Excel days (M2) and date detection needs no order ---');
reset();
ok(RT.date(3.5) === null && RT.date(999) === null && RT.iso(RT.date(45000)) === '2023-03-15', 'M2 3.5 and 999 are not read as Excel day numbers; 45000 still is (lower limit 1000, a software choice)');
ok(RT.dateText('13/01/2024') && RT.dateText('01/13/2024') && RT.dateText('03/04/2024') && !RT.dateText('13/13/2024'), 'detection: a date is recognised whatever its order; an impossible one is not');
{ const d = E.detectDateOrder(['03/04/2024', '04/04/2024', '15/01/2024']); ok(d.dmy === 1 && d.amb === 2 && d.order === 'dmy' && d.strict === 1 && d.example === '03/04/2024', 'engine detectDateOrder keeps its old fields and adds strict and example'); }

console.log('--- Labs (engine) uses one order per date column and asks ---');
reset();
const LP = { lmrn: 'MRN', llab: 'Lab', lval: 'Value', lunit: 'Unit', ldate: 'Date', plaus: true, cens: 'keep' };
const lab = (rows) => T(['MRN', 'Lab', 'Value', 'Unit', 'Date'], rows);
{ const o = run('labs', { main: lab([['1', 'Sodium', 140, 'mmol/L', '15/03/2024'], ['1', 'Sodium', 141, 'mmol/L', '10/03/2024']]) }, LP);
  const ds = colv(o, o.table.cols.find((c) => /date/i.test(c)));
  ok(ds.includes('2024-03-15') && ds.includes('2024-03-10') && !ds.includes('2024-10-03'), 'Labs: in a day-first lab file 10/03/2024 is 10 March (one order for the column)'); }
{ const e = ask(() => run('labs', { main: lab([['1', 'Sodium', 140, 'mmol/L', '10/03/2024'], ['1', 'Sodium', 141, 'mmol/L', '03/10/2024']]) }, LP));
  ok(e && e.dateAsk && e.dateAsk[0].key === 'labs:Date' && e.dateAsk[0].name === 'Date', 'Labs: an either-way lab date column stops and asks (Labs page and toolkit step)');
  RT.dateAnswers = { Date: 'dmy' }; const o = run('labs', { main: lab([['1', 'Sodium', 140, 'mmol/L', '10/03/2024'], ['1', 'Sodium', 141, 'mmol/L', '03/10/2024']]) }, LP);
  const ds = colv(o, o.table.cols.find((c) => /date/i.test(c)));
  ok(ds.includes('2024-03-10') && ds.includes('2024-10-03'), 'Labs: the saved answer reaches the lab engine'); }
reset();
{ const A = T(['MRN', 'Scan date'], [['1', '05/04/2024']]);
  const e = ask(() => run('labs', { main: lab([['1', 'Sodium', 140, 'mmol/L', '2024-04-01']]), other: A }, { ...LP, amrn: 'MRN', adate: 'Scan date', before: 30, after: 30 }));
  ok(e && e.dateAsk && e.dateAsk.some((a) => a.key === 'anchor:Scan date'), 'Labs: an either-way anchor date column asks too');
  RT.dateAnswers = { 'Scan date': 'mdy' }; const o = run('labs', { main: lab([['1', 'Sodium', 140, 'mmol/L', '2024-04-01']]), other: A }, { ...LP, amrn: 'MRN', adate: 'Scan date', before: 30, after: 30 });
  ok(o.table.rows.length === 1 && /2024-05-04/.test(JSON.stringify(o.table.rows)), 'Labs: with the answer the anchor is 4 May and the result is matched'); }
reset();
{ const cfg = { labRows: [['MRN', 'Value', 'Date'], ['1', 140, '10/03/2024'], ['1', 141, '03/10/2024']], labHeader: 0, labMap: { mrn: 0, lab: -1, value: 1, unit: -1, range: -1, date: 2 }, singleLabName: 'Sodium', dateOrder: 'auto', random: Math.random, deid: { on: false } };
  const e = ask(() => E.run(cfg)); ok(e && e.dateAsk && e.dateAsk[0].key === 'labs:Date' && e.dateAsk[0].dmy === '2024-03-10', 'engine: E.run asks with the column key and both readings');
  const r = E.run({ ...cfg, dateOrders: { 'labs:Date': 'mdy' } });
  ok(r.recs[0].date === Date.UTC(2024, 9, 3) && r.dateOrders && r.dateOrders['labs:Date'] === 'mdy' && r.log.some((l) => /"Date".*read month first \(your answer for this column\)/.test(l)), 'engine: the answer is used, recorded in the summary and named in the log'); }

console.log('--- fixed anchor date and De-identifier use the same rule ---');
reset();
{ const e = ask(() => run('labs', { main: lab([['1', 'Sodium', 140, 'mmol/L', '2024-04-01']]) }, { ...LP, fixdate: '03/04/2024' }));
  ok(e && /could be 2024-04-03 or 2024-03-04/.test(e.message), 'fixed date: 03/04/2024 typed as the anchor asks for year-month-day instead of guessing');
  const o = run('labs', { main: lab([['1', 'Sodium', 140, 'mmol/L', '2024-04-01']]) }, { ...LP, fixdate: '2024-04-03' });
  ok(o.table.rows.length === 1, 'fixed date: 2024-04-03 works as before'); }
{ const o = run('deid', { main: T(['MRN', 'Visit date'], [['1', '15/03/2024'], ['2', '10/03/2024']]) }, { mrn: 'MRN', drop: [], scrub: [], shift: true });
  const k = o.extras.find((x) => /ID key/.test(x.name)).table; const sh = new Map(k.rows.map((r) => [r[0], r[2]]));
  const v = colv(o, 'Visit date'); const dd = (a, b) => Math.round((RT.date(a) - Date.parse(b)) / RT.DAY);
  ok(dd(v[1], '2024-03-10') === sh.get('2'), 'De-identifier: 10/03/2024 in a day-first column is shifted from 10 March'); }

console.log(`t_dates: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
