// De-identifier regression tests (audit findings I1-I10, tool-audits/23-deidentifier-audit.md). Made-up data only.
// Run: node t_deid.js
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js');
const E = RT.E || globalThis.LabEngine || require('./engine.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const T = (cols, rows) => ({ cols, rows });
const run = (I, P) => RT.runTool(RT.byId.deid, I, P, {});
const col = (o, name) => { const j = o.table.cols.indexOf(name); return o.table.rows.map((r) => r[j]); };
const keyOf = (o) => { const k = o.extras.find((e) => /ID key/.test(e.name)).table; return new Map(k.rows.map((r) => [r[0], { id: r[1], sh: r[2] }])); };
const extra = (o, re) => { const x = (o.extras || []).find((e) => re.test(e.name)); return x ? x.table : null; };
const tile = (o, label) => { const t = o.report.find((r) => r.type === 'tiles'); const it = t && (t.items || t.tiles || t.rows || []).find((x) => (x[1] || x.label) === label); return it ? +(it[0] ?? it.value) : NaN; };
const notes = (o) => o.report.filter((r) => r.type === 'note').map((r) => r.text || r.html || '').join(' | ');
const dayDiff = (a, b) => Math.round((RT.date(a) - RT.date(b)) / RT.DAY);

console.log('--- I1 every readable date is shifted (US style, mixed with "pending"), unreadable cells are listed ---');
{ const t = T(['MRN', 'Visit date', 'Scan'], [['101', '05/01/2024', '2024-03-02 09:15'], ['102', '06/15/2024', '2024-03-05'], ['103', 'pending', '1/5/2024 9:15'], ['101', '07/04/2024', '']]);
  // second pass (Dec 16 2026, "stop, ask, save answer"): "Scan" holds one 1/5/2024-style date that could be read either way,
  // so the run now asks; this test gives the user's answer (month first) and checks the shifting as before.
  RT.dateAnswers = { Scan: 'mdy' };
  const o = run({ main: t }, { mrn: 'MRN', drop: [], scrub: [] }); const K = keyOf(o); const v = col(o, 'Visit date'), s = col(o, 'Scan');
  ok(dayDiff(v[0], '2024-05-01') === K.get('101').sh && K.get('101').sh !== 0, 'I1 05/01/2024 (month first, since 06/15 shows the order) moved by the patient\'s shift');
  ok(dayDiff(v[1], '2024-06-15') === K.get('102').sh, 'I1 06/15/2024 moved by its patient\'s shift');
  ok(dayDiff(v[3], '2024-07-04') === K.get('101').sh, 'I1 the same patient keeps one shift across rows');
  ok(v[2] === 'pending', 'I1 "pending" is left as written');
  const ns = extra(o, /Dates not shifted/); ok(ns && ns.rows.length === 1 && ns.rows[0][0] === 3 && ns.rows[0][2] === 'pending', 'I1 "pending" is listed under "Dates not shifted" with its row');
  ok(tile(o, 'date cells not shifted') === 1 && tile(o, 'date columns shifted') === 2, 'I1 tiles count 2 shifted date columns and 1 unshifted cell');
  ok(/09:15$/.test(s[0]) && dayDiff(s[0], '2024-03-02') === K.get('101').sh, 'I1/E a date-time keeps its time and moves by the shift');
  ok(/could not be read as dates/.test(notes(o)), 'I1 a note asks to check the unshifted cells'); }
{ const t = T(['MRN', 'When'], [['1', '03/04/2024'], ['2', '05/06/2024']]); RT.dateAnswers = {};
  // second pass: this used to run with a note and TAL's setting; it now stops and asks, and the answer is named in the notes
  let e = null; try { run({ main: t }, { mrn: 'MRN', drop: [], scrub: [] }); } catch (x) { e = x; }
  ok(e && /Day\/month order needed/.test(e.message) && e.dateAsk && e.dateAsk[0].name === 'When' && e.dateAsk[0].dmy === '2024-04-03' && e.dateAsk[0].mdy === '2024-03-04', 'I1 a column where day and month order cannot be told stops the run and asks, with both readings');
  RT.dateAnswers = { When: 'dmy' }; const o = run({ main: t }, { mrn: 'MRN', drop: [], scrub: [] }); const K = keyOf(o);
  ok(dayDiff(col(o, 'When')[0], '2024-04-03') === K.get('1').sh && /"When" were read day first \(your answer for this column\)/.test(notes(o)), 'I1 with the answer day first, 03/04/2024 is 3 April and the note names the answer');
  RT.dateAnswers = {}; }
{ const t = T(['MRN', 'Admit date'], [['1', 45000], ['2', '2024-02-01']]); const o = run({ main: t }, { mrn: 'MRN', drop: [], scrub: [] });
  ok(col(o, 'Admit date')[0] === 45000 && extra(o, /Dates not shifted/).rows.length === 1, 'I1 a plain number in a date column is not guessed as a date; it is listed'); }

console.log('--- I2 default list of columns to remove ---');
{ const t = T(['MRN', 'DOB', 'Date of birth', 'Insurance ID', 'Encounter CSN', 'Lab test', 'Site', 'Value'], [['1', '1950-01-01', '1950-01-01', 'X9', 'C1', 'Na', 'A', 140]]);
  const P = RT.resolve(RT.byId.deid, {}, { main: t }); ok(['DOB', 'Date of birth', 'Insurance ID', 'Encounter CSN'].every((c) => P.drop.includes(c)), 'I2 DOB, Date of birth, Insurance ID and Encounter CSN are removed by default');
  ok(!P.drop.includes('Lab test') && !P.drop.includes('Site') && !P.drop.includes('Value'), 'I2 Lab test, Site and Value are not removed');
  const o = run({ main: t }, { mrn: 'MRN', drop: P.drop, scrub: [] }); ok(!o.table.cols.includes('DOB') && !o.table.cols.includes('Date of birth'), 'I2 birth dates are not in the output'); }

console.log('--- I3 blank IDs are left out and counted; leading zeros make different patients ---');
{ const t = T(['MRN', 'x'], [['00123', 1], ['123', 2], ['', 3], [null, 4], ['  ', 5], ['123', 6]]);
  const o = run({ main: t }, { mrn: 'MRN', drop: [], scrub: [], shift: false }); const K = keyOf(o);
  ok(o.table.rows.length === 3, 'I3 the 3 rows with a blank ID are left out');
  ok(K.has('00123') && K.has('123') && K.get('00123').id !== K.get('123').id, 'I3 00123 and 123 get different study IDs');
  ok(col(o, 'Study ID')[1] === col(o, 'Study ID')[2], 'I3 the two 123 rows share one study ID');
  const lo = extra(o, /Rows left out/); ok(lo && lo.rows.map((r) => r[0]).join() === '3,4,5', 'I3 "Rows left out" lists rows 3, 4 and 5');
  ok(tile(o, 'rows left out (no ID)') === 3 && /3 rows have no patient ID/.test(notes(o)), 'I3 tile and note count them'); }

console.log('--- I4 an earlier key with no shift stops instead of leaving real dates ---');
{ const t = T(['MRN', 'Visit date'], [['A1', '2024-01-10'], ['A2', '2024-01-11'], ['A3', '2024-01-12']]);
  const key0 = T(['MRN', 'Study ID', 'Date shift (days)'], [['A1', 'S0001', 0], ['A2', 'S0002', '']]);
  ok(/2 patients with no date shift/.test(err(() => run({ main: t, other: key0 }, { mrn: 'MRN', drop: [], scrub: [] }))), 'I4 default: stops and says 2 patients have no shift');
  const o = run({ main: t, other: key0 }, { mrn: 'MRN', drop: [], scrub: [], keyShift: 'new' }); const K = keyOf(o); const v = col(o, 'Visit date');
  ok(K.get('A1').id === 'S0001' && K.get('A2').id === 'S0002', 'I4 "new shift": earlier study IDs kept');
  ok(v[0] !== '2024-01-10' && v[1] !== '2024-01-11' && K.get('A1').sh !== '' && K.get('A1').sh !== 0, 'I4 "new shift": their dates move and the new shift is in the key');
  ok(/had no date shift and got a new one/.test(notes(o)), 'I4 a note says their dates differ from earlier exports');
  const key7 = T(['MRN', 'Study ID', 'Date shift (days)'], [['A1', 'S0001', 7], ['A2', 'S0002', -3]]);
  const o2 = run({ main: t, other: key7 }, { mrn: 'MRN', drop: [], scrub: [] }); const v2 = col(o2, 'Visit date');
  ok(v2[0] === '2024-01-17' && v2[1] === '2024-01-08' && keyOf(o2).get('A3').id === 'S0003', 'I4 a key with shifts keeps the same IDs and shifts; a new patient gets the next ID');
  const o3 = run({ main: t, other: key0 }, { mrn: 'MRN', drop: [], scrub: [], shift: false }); ok(col(o3, 'Visit date')[0] === '2024-01-10' && /Dates were not shifted/.test(notes(o3)), 'I4 with shifting off, nothing stops and a note says dates are real'); }

console.log('--- I5 free-text scrub ---');
{ const sc = (s, o) => E.scrubText(s, o);
  ok(sc('Mr. Smith reports headache') === '[name] reports headache', 'I5 "Mr. Smith" removed, "reports" kept');
  ok(/^Patient \[name\] was admitted/.test(sc('Patient John Smith was admitted')), 'I5 "Patient John Smith" removed');
  ok(!/9[0-9]/.test(sc('A 92-year-old man')) && !/9[0-9]/.test(sc('age 94')), 'I5 ages over 89 removed');
  ok(sc('Lives at 12 Oak Street in town') === 'Lives at [address] in town', 'I5 street address removed');
  ok(!/January|03\/04/.test(sc('Seen January 3 and on 03/04/2023')), 'I5 written and number dates removed');
  ok(sc('Dr. Jane Doe called 555-123-4567, jd@example.org') .indexOf('Jane') < 0 && sc('Dr. Jane Doe called 555-123-4567, jd@example.org').indexOf('555') < 0 && sc('Dr. Jane Doe called 555-123-4567, jd@example.org').indexOf('@') < 0, 'I5 earlier patterns (Dr, phone, email) still caught');
  ok(sc('Hemoglobin 12.5 g/dL, MS lesions') === 'Hemoglobin 12.5 g/dL, MS lesions', 'I5 short clinical numbers and "MS" (multiple sclerosis) kept');
  ok(/\[number\] mL/.test(sc('Infused 1525 mL; BP 120/80')) , 'I5 default (Q3 not answered): long numbers still blanked, even with a unit');
  const k = sc('Infused 1525 mL; BP 120/80; aneurysm 7 mm', { keepUnits: true }); ok(/1525 mL/.test(k) && /120\/80/.test(k) && /7 mm/.test(k), 'I5 option "keep clinical units" keeps 1525 mL, BP 120/80 and 7 mm');
  const o = run({ main: T(['MRN', 'Note'], [['1', 'Mr. Smith, 1525 mL']]) }, { mrn: 'MRN', drop: [], scrub: ['Note'], keepUnits: true }); ok(col(o, 'Note')[0] === '[name], 1525 mL', 'I5 the tool passes the option to the scrub'); }

console.log('--- I6 the key keeps MRNs exactly as written ---');
{ const o = run({ main: T(['MRN', 'x'], [['000456', 1], [' 789 ', 2], [1001, 3]]) }, { mrn: 'MRN', drop: [], scrub: [], shift: false }); const K = keyOf(o);
  ok(K.has('000456') && !K.has('456'), 'I6 000456 is saved as 000456'); ok(K.has('789') && K.has('1001'), 'I6 spaces trimmed; a number ID saved as its digits');
  ok([...K.values()].every((v) => v.sh === ''), 'I6 with shifting off the key shift is blank, not 0'); }

console.log('--- I7 date shifting is on by default ---');
{ ok(RT.byId.deid.params.find((p) => p.key === 'shift').def === true, 'I7 default is on');
  const t = T(['MRN', 'Visit date'], [['1', '2024-01-10']]); const P = RT.resolve(RT.byId.deid, {}, { main: t }); const o = RT.runTool(RT.byId.deid, { main: t }, P, {});
  ok(col(o, 'Visit date')[0] !== '2024-01-10', 'I7 with default settings the date moves'); }

console.log('--- I8 study IDs are not handed out in row order ---');
{ const n = 200; const t = T(['MRN'], Array.from({ length: n }, (_, i) => [String(1000 + i)])); const o = run({ main: t }, { mrn: 'MRN', drop: [], scrub: [], shift: false }); const ids = col(o, 'Study ID');
  ok(new Set(ids).size === n, 'I8 every patient gets a different study ID'); ok(ids.join() !== ids.slice().sort().join(), 'I8 sorted MRNs do not give sorted study IDs'); }

console.log('--- I9 an empty "Columns to remove" list removes nothing ---');
{ const t = T(['MRN', 'Name', 'Value'], [['1', 'Pat', 3]]); const P = RT.resolve(RT.byId.deid, { drop: [], scrub: [] }, { main: t });
  ok(Array.isArray(P.drop) && P.drop.length === 0, 'I9 the emptied list stays empty');
  const o = run({ main: t }, P); ok(o.table.cols.includes('Name') && /name suggests an identifier: Name/.test(notes(o)), 'I9 Name is kept, with a note that it looks like an identifier');
  const P2 = RT.resolve(RT.byId.deid, {}, { main: t }); ok(P2.drop.includes('Name'), 'I9 when never set, the list is still guessed'); }

console.log('--- I10 shifts: never 0, every other shift equally likely; a largest shift of 0 is an error ---');
{ const n = 4000; const t = T(['MRN'], Array.from({ length: n }, (_, i) => [String(i + 1)])); const o = run({ main: t }, { mrn: 'MRN', drop: [], scrub: [], maxShift: 2 }); const K = keyOf(o);
  const c = new Map(); for (const v of K.values()) c.set(v.sh, (c.get(v.sh) || 0) + 1);
  ok(!c.has(0) && [...c.keys()].every((k) => [-2, -1, 1, 2].includes(k)), 'I10 only -2, -1, 1, 2 appear');
  ok([-2, -1, 1, 2].every((k) => c.get(k) > 850 && c.get(k) < 1150), `I10 each shift about a quarter of 4000 (${[-2, -1, 1, 2].map((k) => c.get(k)).join(', ')})`);
  ok(/whole number of days, 1 or more/.test(err(() => run({ main: t }, { mrn: 'MRN', drop: [], scrub: [], maxShift: 0 }))), 'I10 a largest shift of 0 is an error');
  ok(/whole number/.test(err(() => run({ main: t }, { mrn: 'MRN', drop: [], scrub: [], maxShift: 2.5 }))), 'I10 a largest shift of 2.5 is an error');
  const P = RT.resolve(RT.byId.deid, { maxShift: '' }, { main: t }); ok(Math.max(...[...keyOf(RT.runTool(RT.byId.deid, { main: T(['MRN'], [['1'], ['2']]) }, { ...P, mrn: 'MRN', drop: [], scrub: [] }, {})).values()].map((v) => Math.abs(v.sh))) <= 30, 'I10 a blank largest shift means 30'); }

console.log('--- original table is not changed ---');
{ const t = T(['MRN', 'Visit date', 'Note'], [['007', '05/01/2024', 'Mr. Smith'], ['', '06/15/2024', '']]); const cp = JSON.stringify(t); run({ main: t }, { mrn: 'MRN', drop: [], scrub: ['Note'] }); ok(JSON.stringify(t) === cp, 'input table not changed'); }

console.log(`t_deid: ${pass} passed, ${fail} failed`); process.exitCode = fail ? 1 : 0;
