// Drug at event (Dec 20 2026; upgrades Exposure windows, id 'exposure'). Made-up data only.
const RT = require('./core.js'); global.XlsxW = require('./xlsxw.js'); require('./tools-a.js'); require('./tools-b.js'); require('./fixtures/sample2.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const T = (cols, rows) => RT.table(cols, rows);
const MC = ['MRN', 'Medication', 'Start Date', 'End Date'];
const EV = (rows) => T(['MRN', 'Stroke Date'], rows);
const run = (main, other, P, enc) => RT.runTool(RT.byId.exposure, { main, other, enc: enc || null }, { today: '2026-12-19', ...P });
const cj = (o, name) => { let j = o.table.cols.indexOf(name); if (j < 0) j = o.table.cols.findIndex((c) => c.endsWith(name)); if (j < 0) j = o.table.cols.findIndex((c) => c.includes(name)); return j; };
const col = (o, name) => { const j = cj(o, name); return o.table.rows.map((r) => r[j]); };
const get = (o, m, name, k = 0) => { const rows = o.table.rows.filter((r) => r[0] === m); const j = cj(o, name); return rows[k] ? rows[k][j] : undefined; };
const sum = (o, k) => (o.extras.find((e) => e.name === 'Summary').table.rows.find((r) => r[0] === k) || [])[1];
const ex = (o, name) => (o.extras.find((e) => e.name === name) || { table: { rows: [] } }).table.rows;
const notes = (o) => o.report.filter((b) => b.type === 'note').map((b) => b.text).join('\n');
const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const E1 = EV([['1', '2024-03-10']]);
const one = (rows, P, ev = E1, enc) => run(ev, T(MC, rows), { drugs: 'aspirin', unk: 'never', ...P }, enc); // Unknown is tested on its own in part 9

// 1. the core rule: start before the event, not stopped by the event day
{ let o = one([['1', 'aspirin 81 mg', '2024-01-01', '']]); ok(get(o, '1', 'at event') === 'Yes' && get(o, '1', 'at event (1/0)') === 1, 'open order before the event = Yes, 1');
  o = one([['1', 'aspirin 81 mg', '2024-01-01', '2024-03-10']]); ok(get(o, '1', 'at event') === 'Yes', 'stop on the event day still counts');
  o = one([['1', 'aspirin 81 mg', '2024-01-01', '2024-03-09']]); ok(get(o, '1', 'at event') === 'No' && /Stopped before the event \(last stop 2024-03-09\)/.test(get(o, '1', 'why')) && get(o, '1', 'days since stop') === 1, 'stop the day before = No, why and days since stop');
  o = one([['1', 'aspirin 81 mg', '2024-03-10', '']]); ok(get(o, '1', 'at event') === 'No' && /event day/.test(get(o, '1', 'why')), 'his rule: a start on the event day does not count');
  o = one([['1', 'aspirin 81 mg', '2024-03-10', '']], { sameday: 'counts' }); ok(get(o, '1', 'at event') === 'Yes', 'switch: a start on the event day counts');
  o = one([['1', 'aspirin 81 mg', '2024-03-09', '']]); ok(get(o, '1', 'at event') === 'No' && /blackout/.test(get(o, '1', 'why')), 'default 1-day blackout: start the day before does not count');
  o = one([['1', 'aspirin 81 mg', '2024-03-09', '']], { blackout: 0 }); ok(get(o, '1', 'at event') === 'Yes', 'blackout 0: start the day before counts');
  o = one([['1', 'aspirin 81 mg', '2024-03-08', '']]); ok(get(o, '1', 'at event') === 'Yes', 'start two days before counts');
  o = one([['1', 'aspirin 81 mg', '2024-03-07', '']], { blackout: 3 }); ok(get(o, '1', 'at event') === 'No', 'blackout 3 days');
  o = one([['1', 'aspirin 81 mg', '2024-05-01', '']]); ok(get(o, '1', 'at event') === 'No' && /after the event/.test(get(o, '1', 'why')), 'start after the event = No, why');
  o = one([['1', 'aspirin 81 mg', '2024-01-01', '2024-03-05']], { grace: 5 }); ok(get(o, '1', 'at event') === 'Yes' && /grace/.test(get(o, '1', 'notes')), 'grace days reach the event, noted');
  o = one([['1', 'aspirin 81 mg', '2024-01-01', '2024-03-05']], { grace: 4 }); ok(get(o, '1', 'at event') === 'No' && get(o, '1', 'days since stop') === 5, 'grace days short; days since stop from the real stop');
  o = one([['1', 'aspirin 81 mg', '2024-03-10 08:00', '']], {}, EV([['1', '2024-03-10 23:00']])); ok(get(o, '1', 'at event') === 'No', 'dates compared by calendar day (start earlier the same day still the event day)'); }

// 2. loose version
{ let o = one([['1', 'aspirin 81 mg', '2023-06-01', '2024-01-01']]); ok(get(o, '1', 'at event') === 'No', 'stopped before the event: strict No');
  o = one([['1', 'aspirin 81 mg', '2023-06-01', '2024-01-01']]); ok(get(o, '1', '90 days before') === 'Yes', 'stop 69 days before is inside the 90-day loose window');
  o = one([['1', 'aspirin 81 mg', '2023-06-01', '2023-12-01']]); ok(get(o, '1', '90 days before') === 'No', 'stop 100 days before is outside the 90-day loose window');
  o = one([['1', 'aspirin 81 mg', '2023-06-01', '2023-12-01']], { loose: 120 }); ok(get(o, '1', '120 days before') === 'Yes' && o.table.cols.some((c) => /in 120 days before \(1\/0\)$/.test(c)), 'loose days editable and named in the column'); }

// 3. drug names: ingredients, brands, combinations, groups, keep and exclude
{ const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10'], ['4', '2024-03-10'], ['5', '2024-03-10'], ['6', '2024-03-10'], ['7', '2024-03-10']]);
  const med = T(MC, [['1', 'Excedrin Migraine', '2024-01-01', ''], ['2', 'Excedrin PM', '2024-01-01', ''], ['3', 'ASA 325', '2024-01-01', ''], ['4', 'Aggrenox 25-200 mg capsule', '2024-01-01', ''], ['5', 'aspirin sensitivity / allergy', '2024-01-01', ''], ['6', 'Ecotrin', '2024-01-01', ''], ['7', 'acetaminophen', '2024-01-01', '']]);
  const o = run(ev, med, { drugs: 'aspirin' });
  ok(col(o, 'at event').join() === 'Yes,No,Yes,Yes,No,Yes,No', 'Excedrin = aspirin, Excedrin PM is not, ASA, Aggrenox, Ecotrin; an allergy line is not: ' + col(o, 'at event').join());
  const names = ex(o, 'Drug names found'); const nm = (s) => names.find((r) => r[0] === s) || [];
  ok(nm('Excedrin Migraine')[3] === 'Yes' && nm('Excedrin PM')[3] === 'No' && /test or a reaction/.test(nm('aspirin sensitivity / allergy')[5]) && nm('aspirin sensitivity / allergy')[4] === 'Exclude', 'names sheet: matches, choices and notes');
  ok(nm('acetaminophen')[4] === 'Other drug (not used)', 'another drug is listed as not used');
  const o2 = run(ev, med, { drugs: 'aspirin', names: 'Excedrin Migraine | exclude\naspirin sensitivity / allergy | keep\nacetaminophen | keep' });
  ok(col(o2, 'at event').join() === 'Yes,No,Yes,Yes,Yes,Yes,Yes'.replace(/^Yes/, 'No'), 'your choices win: Excedrin excluded, allergy line and a non-matching name kept: ' + col(o2, 'at event').join());
  ok(sum(o2, 'Drug names excluded') === 1, 'excluded name rows counted');
  ok(ex(o2, 'Removed rows').some((r) => r[2] === 'Excedrin Migraine' && /drug-name step/.test(r[5])), 'excluded name rows listed in Removed rows');
  const choose = o.report.find((b) => b.type === 'choose' && b.param === 'names');
  ok(choose && choose.rows.some((r) => r.key === 'Excedrin Migraine' && r.choice === 'keep' && r.def === 'keep') && !choose.rows.some((r) => r.key === 'acetaminophen'), 'keep/exclude list offered for matching names');
  const o3 = run(ev, med, { drugs: 'Bayer\naspirn' }); ok(/No drug name matched "aspirn"/.test(notes(o3)) && get(o3, '6', 'at event') === 'Yes', 'a brand from the shared list counts; a typed drug that matched nothing is named'); }
{ const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10'], ['4', '2024-03-10'], ['5', '2024-03-10'], ['6', '2024-03-10'], ['7', '2024-03-10']]);
  const med = T(MC, [['1', 'Premarin 0.625 mg', '2024-01-01', ''], ['2', 'Yaz 3-0.02 mg', '2024-01-01', ''], ['3', 'estrogen receptor test', '2024-01-01', ''], ['4', 'Estrace vaginal cream', '2024-01-01', ''], ['5', 'conjugated estrogens', '2024-01-01', ''], ['6', 'NuvaRing', '2024-01-01', ''], ['7', 'Estrogen 0.625 mg tablet', '2024-01-01', '']]);
  const o = run(ev, med, { drugs: 'estrogen' });
  ok(col(o, 'at event').join() === 'Yes,No,No,Yes,Yes,No,Yes', 'estrogen group: Premarin, Estrace, conjugated estrogens, "Estrogen" kept; Yaz, NuvaRing (contraceptives) and the receptor test excluded by default: ' + col(o, 'at event').join());
  const names = ex(o, 'Drug names found'); ok(/hormonal contraceptive/.test((names.find((r) => r[0] === 'Yaz 3-0.02 mg') || [])[5]) && /route in the name: vaginal/.test((names.find((r) => r[0] === 'Estrace vaginal cream') || [])[5]), 'contraceptive and vaginal route are noted');
  const o2 = run(ev, med, { drugs: 'estrogen', names: 'Yaz 3-0.02 mg | keep' }); ok(get(o2, '2', 'at event') === 'Yes', 'a contraceptive counts once you keep it');
  const o3 = run(ev, med, { drugs: 'ethinyl estradiol' }); ok(get(o3, '2', 'at event') === 'Yes' && get(o3, '6', 'at event') === 'Yes' && get(o3, '1', 'at event') === 'No', 'typing ethinyl estradiol counts the contraceptives only');
  ok(o.table.cols.includes('Estrogen at event'), 'column name from the first line'); const o4 = run(ev, med, { drugs: 'estrogen', label: 'HT' }); ok(o4.table.cols.includes('HT at event'), 'your own column name'); }

// 4. route, form, status and class steps (skipped when the column is not chosen)
{ const C2 = ['MRN', 'Medication', 'Start Date', 'End Date', 'Route', 'Order Status', 'Discontinue Reason'];
  const med = T(C2, [['1', 'estradiol', '2024-01-01', '', 'Vaginal', 'Active', ''], ['2', 'estradiol', '2024-01-01', '', 'Oral', 'Cancelled', ''], ['3', 'estradiol', '2024-01-01', '', 'oral', 'Discontinued', 'Patient not taking'], ['4', 'estradiol', '2024-01-01', '', 'Oral', 'Active', '']]);
  const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10'], ['4', '2024-03-10']]);
  const o = run(ev, med, { drugs: 'estrogen', route: 'Route', status: 'Order Status', dcreason: 'Discontinue Reason' });
  ok(col(o, 'at event').join() === 'Yes,No,Yes,Yes', 'a cancelled status is dropped by default; a discontinue reason (patient not taking) keeps the time before it (DA-5): ' + col(o, 'at event').join());
  ok(sum(o, 'Excluded by route, form, status, class or reason') === 1 && /Status: Cancelled/.test(ex(o, 'Removed rows').map((r) => r[5]).join()) && /says why the order ended/.test((ex(o, 'Values found').find((r) => r[1] === 'Patient not taking') || [])[4]), 'counted, with the value as the reason; the reason value is noted');
  const o2 = run(ev, med, { drugs: 'estrogen', route: 'Route', status: 'Order Status', dcreason: 'Discontinue Reason', cats: 'Route: Vaginal | exclude' });
  ok(get(o2, '1', 'at event') === 'No' && /removed \(route: vaginal\)/i.test(get(o2, '1', 'why')), 'vaginal route excluded by choice, and the why says so: ' + get(o2, '1', 'why'));
  ok(ex(o, 'Values found').some((r) => r[0] === 'Route' && r[1] === 'Oral' && r[2] === 3), 'values listed with row counts (Oral and oral are one value)');
  const o3 = run(ev, T(MC, med.rows.map((r) => r.slice(0, 4))), { drugs: 'estrogen' }); ok(/Skipped because the column was not chosen: .*Route step.*Status filter/.test(notes(o3)) && /Route step/.test(sum(o3, 'Steps skipped (column not chosen)')), 'missing columns: steps skipped and named in Summary and notes');
  ok(RT.resolve(RT.byId.exposure, {}, { main: ev, other: med }).route === 'Route' && RT.resolve(RT.byId.exposure, {}, { main: ev, other: med }).status === 'Order Status', 'route and status columns found automatically'); }

// 5. open orders: blank, 9999, before 1900, after today; days supply and refills; longest length
{ const C3 = ['MRN', 'Medication', 'Start Date', 'End Date', 'Days Supply', 'Refills'];
  const r1 = (end, sup = '', ref = '') => run(E1, T(C3, [['1', 'aspirin', '2023-01-01', end, sup, ref]]), { drugs: 'aspirin' });
  ok(get(r1('12/31/9999'), '1', 'at event') === 'Yes' && sum(r1('12/31/9999'), 'Year 9999 stop date (no stop date)') === 1, '9999 stop = still on, counted');
  ok(get(r1('1899-12-31'), '1', 'at event') === 'Yes' && sum(r1('1899-12-31'), 'Stop date before 1900 (no stop date)') === 1 && sum(r1('01/01/1900'), 'Stop date before start date') === 1, 'stop before 1900 = placeholder = still on, counted; 1900-01-01 is a real date (as in the Last encounter finder)');
  ok(get(r1('2027-06-01'), '1', 'at event') === 'Yes' && sum(r1('2027-06-01'), 'Stop date after today (no stop yet)') === 1, 'future stop = no stop yet, counted');
  let o = r1('', 30, 2); ok(get(o, '1', 'at event') === 'No' && sum(o, 'Open orders ended by days supply') === 1 && get(o, '1', 'period stop') === '' && /2023-03-31/.test(get(o, '1', 'why')), 'open order ended at supply × (refills + 1) = 90 days, last day Mar 31 (DA-10): ' + get(o, '1', 'why'));
  o = run(EV([['1', '2023-03-15']]), T(C3, [['1', 'aspirin', '2023-01-01', '', 30, 2]]), { drugs: 'aspirin' }); ok(get(o, '1', 'at event') === 'Yes' && /days supply/.test(get(o, '1', 'notes')) && get(o, '1', 'period stop') === '2023-03-31', 'inside the supply window = Yes, noted');
  o = r1('', 30, 2); o = run(E1, T(C3, [['1', 'aspirin', '2023-01-01', '', 30, 2]]), { drugs: 'aspirin', openend: 'on' }); ok(get(o, '1', 'at event') === 'Yes', 'choice: ignore days supply, still on');
  o = run(E1, T(C3, [['1', 'aspirin', '2023-01-01', '', 'a month', '']]), { drugs: 'aspirin' }); ok(sum(o, 'Unreadable days supply') === 1 && get(o, '1', 'at event') !== 'Yes', 'unreadable supply is removed, never read as still on');
  o = run(E1, T(C3, [['1', 'aspirin', '2023-01-01', '', 30, 'two']]), { drugs: 'aspirin' }); ok(sum(o, 'Unreadable refills') === 1, 'unreadable refills removed');
  o = run(E1, T(C3, [['1', 'aspirin', '2023-01-01', '', '30 days', '']]), { drugs: 'aspirin' }); ok(sum(o, 'Open orders ended by days supply') === 1, '"30 days" is read as 30');
  o = run(E1, T(MC, [['1', 'aspirin', '2023-01-01', '']]), { drugs: 'aspirin', maxopen: 365 }); ok(get(o, '1', 'at event') === 'No' && sum(o, 'Open orders ended at the longest allowed length') === 1, 'longest allowed length ends an open order');
  o = run(E1, T(MC, [['1', 'aspirin', '2023-06-01', '']]), { drugs: 'aspirin', maxopen: 365 }); ok(get(o, '1', 'at event') === 'Yes', 'inside the longest length = Yes');
  ok(/whole number/.test(err(() => run(E1, T(MC, []), { maxopen: -3 }))) && /whole number/.test(err(() => run(E1, T(MC, []), { gap: '' }))), 'bad numbers stop with a clear message'); }

// 6. blanks first, unreadable and placeholder dates
{ const o = run(EV([['1', '2024-03-10'], ['2', '2024-03-10']]), T(MC, [['1', '', '2024-01-01', ''], ['', 'aspirin', '2024-01-01', ''], ['1', 'aspirin', '', ''], ['1', 'aspirin', 'soon', ''], ['1', 'aspirin', '9999-12-31', ''], ['1', 'aspirin', '2024-01-01', 'see note'], ['1', 'aspirin', '2024-02-01', '2024-01-01'], ['1', 'aspirin', '2027-01-01', ''], ['2', 'aspirin', '2024-01-01', '']]), { drugs: 'aspirin' });
  ok(sum(o, 'Blank drug names (removed first)') === 1 && sum(o, 'Blank patient ID') === 1 && sum(o, 'Blank start date') === 1 && sum(o, 'Unreadable start date') === 1 && sum(o, 'Placeholder start date') === 1 && sum(o, 'Unreadable stop date') === 1 && sum(o, 'Stop date before start date') === 1 && sum(o, 'Start date after today') === 1, 'every removal reason counted');
  ok(ex(o, 'Removed rows').length === 8 && ex(o, 'Removed rows').every((r) => r[5]), 'each removed row listed with a reason');
  ok(get(o, '1', 'at event') === 'No' && /No usable rows for the drug: .*removed/.test(get(o, '1', 'why')) && get(o, '2', 'at event') === 'Yes', 'patient 1 has only removed rows, and the why says so: ' + get(o, '1', 'why'));
  ok(!ex(o, 'Removed rows').some((r) => /unreadable stop/i.test(r[5]) && r[1] === '2'), 'nothing removed for patient 2'); }

// 7. merging refills
{ const med = T(MC, [['1', 'aspirin', '2023-01-01', '2023-03-31'], ['1', 'aspirin', '2023-04-20', '2023-06-30'], ['1', 'Ecotrin', '2023-07-20', '2024-12-31'], ['2', 'aspirin', '2023-01-01', '2023-03-31'], ['2', 'aspirin', '2023-06-01', '2024-12-31']]);
  const o = run(EV([['1', '2024-03-10'], ['2', '2024-03-10']]), med, { drugs: 'aspirin' });
  ok(get(o, '1', 'period start') === '2023-01-01' && get(o, '2', 'period start') === '2023-06-01', 'gaps up to 30 days merge; a 62-day gap does not');
  ok(ex(o, 'Periods (after merging)').some((r) => r[0] === '1' && r[4] === 3) && /aspirin; Ecotrin/.test(get(o, '1', 'names in period')), 'merged orders counted and names listed');
  const o2 = run(EV([['1', '2024-03-10']]), med, { drugs: 'aspirin', gap: 10 }); ok(get(o2, '1', 'period start') === '2023-07-20', 'merge gap editable');
  // a restart after the event never bridges back across the event
  const o3 = run(EV([['1', '2024-03-10']]), T(MC, [['1', 'aspirin', '2023-01-01', '2024-03-01'], ['1', 'aspirin', '2024-03-15', '']]), { drugs: 'aspirin' }); ok(get(o3, '1', 'at event') === 'No', 'a restart after the event does not merge across it'); }

// 8. event's own visit and historical orders
{ const C4 = ['MRN', 'Medication', 'Start Date', 'End Date', 'Encounter Type', 'Order Date', 'Order Class', 'Last Reviewed'];
  const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10'], ['4', '2024-03-10'], ['5', '2024-03-10']]);
  const med = T(C4, [['1', 'aspirin', '2024-03-09 22:00', '', 'Emergency', '2024-03-09 22:00', 'Inpatient', ''], ['2', 'aspirin', '2024-03-07', '', 'ED Visit', '2024-03-07', 'Outpatient', ''], ['3', 'aspirin', '2024-03-08', '', 'Office Visit', '', 'Outpatient', ''],
    ['4', 'aspirin', '2024-04-01', '', 'Office Visit', '', 'Historical Med', '2023-11-01'], ['5', 'aspirin', '', '', 'Office Visit', '', 'Historical Med', '2023-12-01']]);
  const P = { drugs: 'aspirin', enctype: 'Encounter Type', odate: 'Order Date', oclass: 'Order Class', review: 'Last Reviewed' };
  let o = run(ev, med, P);
  ok(get(o, '1', 'at event') === 'No' && /own hospital or ED visit/.test(get(o, '1', 'why')), 'ED order the night before: ignored as the event visit');
  ok(get(o, '2', 'at event') === 'Yes', 'an ED order 3 days before is outside the 1-day setting');
  o = run(ev, med, { ...P, acute: 3 }); ok(get(o, '2', 'at event') === 'No', 'event-visit days editable');
  o = run(ev, med, P);
  ok(get(o, '3', 'at event') === 'Yes', 'an office order 2 days before counts');
  ok(get(o, '4', 'at event') === 'Yes' && get(o, '4', 'period start') === '2023-11-01' && /historical/.test(get(o, '4', 'notes')) && sum(o, 'Historical orders: start moved to the review date') === 1, 'historical order: start moved back to the review date and flagged');
  ok(get(o, '5', 'at event') === 'Yes' && sum(o, 'Historical orders with no start: review date used') === 1, 'historical order with no start: review date used');
  ok(ex(o, 'Changed rows').some((r) => /review date/.test(r[5])) && ex(o, 'Orders not counted for an event').some((r) => r[0] === '1'), 'changed and not-counted orders listed');
  o = run(ev, T(C4.slice(0, 6), med.rows.map((r) => r.slice(0, 6))), { drugs: 'aspirin' }); ok(get(o, '5', 'at event') !== 'Yes' && sum(o, 'Blank start date') === 1, 'without the class and review columns, a blank start is removed'); }

// 9. Unknown: encounters or medication records in the year before
{ const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10']]);
  const med = T(MC, [['1', 'aspirin', '2021-01-01', '2021-06-01'], ['2', 'lisinopril', '2023-12-01', ''], ['3', 'metformin', '2020-01-01', '']]);
  let o = run(ev, med, { drugs: 'aspirin' });
  ok(col(o, 'at event').join() === 'Unknown,No,No', 'no records in the year before = Unknown; another drug started in it, or an open order of another drug running through it = No (DA-6): ' + col(o, 'at event').join());
  ok(get(o, '1', 'at event (1/0)') === '' && /No record in the 365 days before the event \(no medication row of any drug\)/.test(get(o, '1', 'why')), 'Unknown is blank in 1/0 and explained');
  o = run(ev, med, { drugs: 'aspirin', unkcode: '9' }); ok(get(o, '1', 'at event (1/0)') === 9 && get(o, '1', '90 days before (1/0)') === 9, 'your Unknown code in the 1/0 columns');
  const enc = T(['MRN', 'Visit Date'], [['1', '2023-10-01'], ['3', '2024-03-10'], ['3', '2022-01-01']]);
  const ev4 = EV([['1', '2024-03-10'], ['4', '2024-03-10'], ['5', '2024-03-10']]), med4 = T(MC, [['1', 'aspirin', '2021-01-01', '2021-06-01'], ['4', 'aspirin', '2021-01-01', '2021-06-01'], ['5', 'aspirin', '2021-01-01', '2021-06-01']]), enc4 = T(['MRN', 'Visit Date'], [['1', '2023-10-01'], ['4', '2024-03-10'], ['4', '2022-01-01']]);
  o = run(ev4, med4, { drugs: 'aspirin' }, enc4); ok(col(o, 'at event').join() === 'No,Unknown,Unknown' && /no encounter and no medication row/.test(get(o, '4', 'why')), 'with Encounters: a visit in the year = No; the event-day visit alone does not count: ' + col(o, 'at event').join());
  o = run(ev, med, { drugs: 'aspirin', unk: 'never' }); ok(col(o, 'at event').join() === 'No,No,No', 'Unknown can be turned off');
  o = run(ev, med, { drugs: 'aspirin', unkdays: 2000 }); ok(get(o, '1', 'at event') === 'No', 'lookback editable');
  o = run(ev, med, { drugs: 'aspirin', unk: 'enc' }); ok(col(o, 'at event').join() === 'Unknown,No,No', 'an older Unknown choice reads as no record of any kind');
  o = run(EV([['1', '2024-03-10']]), T(MC, [['1', 'aspirin', '2020-01-01', '']]), { drugs: 'aspirin' }); ok(get(o, '1', 'at event') === 'Yes', 'a Yes is never changed to Unknown');
  o = run(EV([['1', '2024-03-10']]), T(MC, [['1', 'aspirin', '2024-03-10', '']]), { drugs: 'aspirin' }); ok(get(o, '1', 'at event') === 'Unknown' && /also: treatment started on the event day/.test(get(o, '1', 'why')), 'Unknown keeps the No reason: ' + get(o, '1', 'why')); }

// 10. events: same file, several per patient, blanks, repeats, columns kept
{ const both = T(['MRN', 'Medication', 'Start Date', 'End Date', 'Stroke Date'], [['1', 'aspirin', '2024-01-01', '', '2024-03-10'], ['1', 'lisinopril', '2023-01-01', '', '2024-03-10'], ['2', 'aspirin', '2024-05-01', '', '2024-03-10']]);
  let o = run(both, both, { drugs: 'aspirin', anchor: 'Stroke Date', unk: 'never' });
  ok(o.table.rows.length === 2 && o.table.cols[0] === 'MRN' && o.table.cols[1] === 'Event date (YYYY-MM-DD)' && col(o, 'at event').join() === 'Yes,No', 'event date in the medication file: one row per patient, MRN and event date only');
  const ev = T(['MRN', 'Stroke Date', 'Age'], [['1', '2024-03-10', 70], ['1', '2023-01-05', 70], ['1', '2023-01-05', 70], ['2', '', 60], ['', '2024-01-01', 50], ['3', 'March 3rd', 40], ['4', '2027-01-01', 30]]);
  const med = T(MC, [['1', 'aspirin', '2023-06-01', '']]);
  o = run(ev, med, { drugs: 'aspirin' });
  ok(o.table.rows.length === 4 && get(o, '1', 'Event date (YYYY-MM-DD)') === '2023-01-05' && get(o, '1', 'at event') !== 'Yes', 'earliest event by default; event-table columns kept');
  ok(o.table.cols.includes('Age') && get(o, '2', 'why') === 'Blank event date' && get(o, '3', 'why') === 'Unreadable event date', 'blank and unreadable event dates explained');
  ok(sum(o, 'Same patient and event day repeated (counted once)') === 1 && sum(o, 'Event rows with a blank patient ID') === 1 && sum(o, 'Event dates after today (used as written)') === 1, 'event counts in Summary');
  o = run(ev, med, { drugs: 'aspirin', multi: 'each' }); ok(o.table.rows.filter((r) => r[0] === '1').length === 2 && get(o, '1', 'at event', 1) === 'Yes', 'every event as its own row');
  o = run(ev, med, { drugs: 'aspirin', evcols: 'id' }); ok(o.table.cols[1] === 'Event date (YYYY-MM-DD)', 'MRN and event date only when chosen');
  ok(/same column/.test(err(() => run(ev, med, { drugs: 'aspirin', anchor: 'MRN' }))), 'same column for ID and event date stops');
  ok(/Type the drug/.test(err(() => run(ev, med, { drugs: '' }))), 'no drug typed stops'); }

// 11. dates: day first, Data page, auto ask, time zones
{ const o = run(EV([['1', '03/04/2024']]), T(MC, [['1', 'aspirin', '01/02/2024', '']]), { drugs: 'aspirin', order: 'dmy' }); ok(get(o, '1', 'Event date (YYYY-MM-DD)') === '2024-04-03' && /day first/.test(sum(o, 'Event dates like 03/04/2025 read')), 'day first');
  RT.dateOrder = 'dmy'; const o2 = run(EV([['1', '03/04/2024']]), T(MC, [['1', 'aspirin', '01/02/2024', '']]), { drugs: 'aspirin' }); ok(get(o2, '1', 'Event date (YYYY-MM-DD)') === '2024-04-03' && /Data page/.test(sum(o2, 'Event dates like 03/04/2025 read')), 'follows the Data page'); RT.dateOrder = 'auto';
  let asked = null; try { run(EV([['1', '03/04/2024'], ['2', '05/06/2024']]), T(MC, [['1', 'aspirin', '2024-01-01', '']]), { drugs: 'aspirin', order: 'auto' }); } catch (e) { asked = e.dateAsk; } ok(asked && asked.some((a) => a.name === 'Stroke Date'), 'auto asks when it cannot tell');
  const o3 = run(EV([['1', 45361]]), T(MC, [['1', 'aspirin', 45292, '']]), { drugs: 'aspirin' }); ok(get(o3, '1', 'Event date (YYYY-MM-DD)') === '2024-03-10' && get(o3, '1', 'at event') === 'Yes', 'Excel day numbers read');
  const o4 = run(EV([['1', '20240310']]), T(MC, [['1', 'aspirin', '20240101', '20240309']]), { drugs: 'aspirin' }); ok(get(o4, '1', 'at event') === 'No' && get(o4, '1', 'days since stop') === 1, '8-digit dates read as YYYYMMDD'); }

// 12. older Exposure windows setups keep the older rules
{ const P0 = { mrn: 'MRN', anchor: 'Anchor', mrn2: 'MRN', drug: 'Drug', xs: 'Start', xe: 'Stop', filter: 'warfarin', by: 'drug', look: 90, grace: 0, nostop: 'ongoing' };
  const A = T(['MRN', 'Anchor'], [['1', '2024-03-01']]), M = T(['MRN', 'Drug', 'Start', 'Stop'], [['1', 'warfarin', '2024-03-01', '']]);
  let o = RT.runTool(RT.byId.exposure, { main: A, other: M }, P0); ok(o.table.cols.includes('warfarin at anchor') && col(o, 'warfarin at anchor')[0] === 'Yes' && /older Exposure windows/.test(notes(o)), 'a saved older setup runs the older rules (start on the anchor day counted), with a note');
  o = RT.runTool(RT.byId.exposure, { main: A, other: M }, { ...P0, rules: 'new', drugs: 'warfarin', unk: 'never' }); ok(get(o, '1', 'at event') === 'No' && o.table.cols.includes('Warfarin at event'), 'Rules = new switches it to Drug at event');
  o = RT.runTool(RT.byId.exposure, { main: A, other: M }, { mrn: 'MRN', anchor: 'Anchor', mrn2: 'MRN', drug: 'Drug', xs: 'Start', xe: 'Stop', drugs: 'warfarin', rules: 'old', today: '2026-12-19' }); ok(o.table.cols.includes('Anticoagulant (vitamin K antagonist) at anchor') || o.table.cols.some((c) => /at anchor$/.test(c)), 'Rules = old runs the older rules with their defaults');
  ok(RT.byId.exposure.name === 'Drug at event' && RT.tools.filter((t) => t.id === 'exposure').length === 1, 'one tool in the list, named Drug at event'); }

// 13. sample tables, pipeline template, Excel
{ const ws = RT.sampleWorkspace(); const S = ws.tables; ok(S['Stroke events'] && S['Medication orders'], 'sample tables added');
  const o = RT.runTool(RT.byId.exposure, { main: S['Stroke events'], other: S['Medication orders'], enc: S['Encounters'] }, { drugs: 'estrogen', today: '2026-12-19' });
  ok(o.table.rows.length === 15 && col(o, 'at event').filter((x) => x === 'Yes').length >= 5 && col(o, 'at event').includes('Unknown'), 'sample runs: ' + col(o, 'at event').join());
  ok(ex(o, 'Removed rows').length >= 5 && ex(o, 'Changed rows').length >= 5, 'sample shows removed and changed rows');
  ws.start = 'Cohort'; const steps = [{ id: 'a', tool: 'harmonize', params: { cols: ['Smoking status', 'Race', 'Diabetes', 'Heart failure', 'Sex'] }, inputs: {} }, { id: 'b', tool: 'exposure', params: { drugs: 'apixaban\nrivaroxaban\ndabigatran\nedoxaban\nwarfarin', label: 'DOAC or warfarin' }, inputs: { other: 'Medications' } }, { id: 'c', tool: 'tte', params: { edate: '' }, inputs: {} }];
  const r = RT.runPipeline(ws, steps); ok(r.every((x) => !x.error) && r[2].params.start === 'Index Date' && r[1].table.rows.length === 36, 'pipeline: Cohort -> Drug at event -> Time-to-event still works: ' + r.map((x) => x.error || 'ok').join());
  const kept = RT.runPipeline(ws, [{ id: 'z', tool: 'exposure', params: { mrn: 'MRN', anchor: 'Index Date', mrn2: 'MRN', drug: 'Medication', xs: 'Start Date', xe: 'Stop Date', filter: 'apixaban', by: 'class', look: 90, grace: 0, nostop: 'ongoing' }, inputs: { other: 'Medications' } }]);
  ok(!kept[0].error && kept[0].table.cols.some((c) => /at anchor$/.test(c)), 'a saved pipeline step with the older settings still loads and runs');
  if (RT.toXlsx) RT.bundle([{ name: 'Result', table: o.table }, ...o.extras], 'x').then((b) => { ok(b.data.length > 2000 && b.files.length === 1 + o.extras.length, 'saves to Excel, one file per table'); done(); }).catch((e) => { ok(false, 'xlsx ' + e.message); done(); }); else done(); }

// 14. audit fixes (Dec 20 2026, DA-1 to DA-12)
{ // DA-1 inverted EHR names, singular and plural group word
  const names = ['ESTROGENS, CONJUGATED 0.625 MG TABLET', 'ESTROGENS, ESTERIFIED 0.3 MG', 'estrogens conjugated synthetic B', 'ESTRADIOL, MICRONIZED 1 MG'];
  const ev = EV(names.map((_, i) => [String(i), '2024-03-10'])), med = T(MC, names.map((nm, i) => [String(i), nm, '2024-01-01', '']));
  for (const d of ['estrogen', 'estrogens', 'conjugated estrogens\nesterified estrogens\nestradiol', 'Premarin\nMenest\nEstrace']) { const o = run(ev, med, { drugs: d, unk: 'never' }); ok(col(o, 'at event').join() === 'Yes,Yes,Yes,Yes', `DA-1 inverted names matched with "${d.replace(/\n/g, ', ')}": ` + col(o, 'at event').join()); }
  const o = run(ev, med, { drugs: 'estrogen', unk: 'never' }); ok(o.report.find((b) => b.param === 'names').rows.length === 4, 'DA-1 they are in the keep list'); }
{ // DA-2 aspirin look-alikes
  const names = ['5-ASA 800 mg tablet', 'mesalamine (5-ASA) 1.2 g', 'Non-Aspirin Pain Reliever 500 mg', 'aspirin free pain relief 500 mg', 'Alka-Seltzer Original', 'Alka-Seltzer Plus Cold', 'ASPIRIN, EC 81 MG', 'ASA 81', 'Excedrin Migraine'];
  const ev = EV(names.map((_, i) => [String(i), '2024-03-10'])), med = T(MC, names.map((nm, i) => [String(i), nm, '2024-01-01', '']));
  const o = run(ev, med, { drugs: 'aspirin', unk: 'never' }); ok(col(o, 'at event').join() === 'No,No,No,No,Yes,No,Yes,Yes,Yes', 'DA-2 5-ASA and aspirin-free are not aspirin; Alka-Seltzer Original is: ' + col(o, 'at event').join());
  ok(/not aspirin/.test(ex(o, 'Drug names found').map((r) => r[5]).join()), 'DA-2 they are noted in the names sheet'); }
{ // DA-3 event-visit window, outpatient, historical
  const C4 = ['MRN', 'Medication', 'Start Date', 'End Date', 'Encounter Type', 'Encounter Date', 'Order Class'];
  const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10'], ['4', '2024-03-10'], ['5', '2024-03-10']]);
  const med = T(C4, [['1', 'aspirin', '2020-01-01', '', 'Inpatient', '2024-06-15', 'Inpatient'], ['2', 'aspirin', '2019-05-01', '', 'Inpatient', '2024-03-10', 'Historical Med'], ['3', 'aspirin', '2024-01-01', '', 'Hospital Outpatient Visit', '2024-03-09', 'Outpatient'], ['4', 'aspirin', '2024-03-09', '', 'Emergency', '2024-03-09', 'Inpatient'], ['5', 'aspirin', '2024-03-08', '', 'ED', '2024-03-11', 'Inpatient']]);
  const o = run(ev, med, { drugs: 'aspirin', enctype: 'Encounter Type', encdate: 'Encounter Date', oclass: 'Order Class', unk: 'never', blackout: 0 });
  ok(col(o, 'at event').join() === 'Yes,Yes,Yes,No,No', 'DA-3 a later stay, a home medicine and a hospital outpatient visit are not the event visit; ED the day before and the day after are: ' + col(o, 'at event').join()); }
{ // DA-4 renewals continue a treatment period
  const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10'], ['4', '2024-03-10'], ['5', '2024-03-10']]);
  const med = T(MC, [['1', 'aspirin', '2019-01-01', '2024-03-09'], ['1', 'aspirin', '2024-03-09', ''], ['2', 'aspirin', '2019-01-01', '2024-03-05'], ['2', 'aspirin', '2024-03-09', ''], ['3', 'aspirin', '2019-01-01', '2024-03-09'], ['3', 'aspirin', '2024-03-10', ''], ['4', 'aspirin', '2024-03-09', ''], ['5', 'aspirin', '2019-01-01', '2023-12-01'], ['5', 'aspirin', '2024-03-09', '']]);
  let o = run(ev, med, { drugs: 'aspirin', unk: 'never' });
  ok(col(o, 'at event').join() === 'Yes,No,Yes,No,No', 'DA-4 a back-to-back renewal the day before or on the event day continues the period; after 3 days with no order (DB-4) or as a new start in the blackout it does not count: ' + col(o, 'at event').join());
  ok(/renewed on or just before the event/.test(get(o, '1', 'notes')) && get(o, '1', 'period start') === '2019-01-01', 'DA-4 the renewal is noted and the period starts in 2019');
  ok(/blackout/.test(get(o, '5', 'why')) && /Stopped before the event/.test(get(o, '5', 'why')), 'DA-11 the why names the new start set aside: ' + get(o, '5', 'why'));
  o = run(ev, med, { drugs: 'aspirin', unk: 'never', gap: 0 }); ok(col(o, 'at event').join() === 'Yes,No,Yes,No,No', 'DA-4 the same answers with merge gap 0: ' + col(o, 'at event').join());
  { const m2 = T(MC, [['1', 'aspirin', '2019-01-01', '2023-12-31'], ['1', 'aspirin', '2024-01-20', '']]); ok(get(run(E1, m2, { drugs: 'aspirin', unk: 'never' }), '1', 'period start') === '2019-01-01' && get(run(E1, m2, { drugs: 'aspirin', unk: 'never', gap: 10 }), '1', 'period start') === '2024-01-20', 'the merge gap sets where a treatment period starts'); }
  ok(ex(o, 'Periods (after merging)').some((r) => r[0] === '4' && /not counted/.test(r[7])), 'periods sheet says which periods were not counted'); }
{ // DA-6 Unknown never beside a loose Yes; open orders of any drug count as records
  const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10']]);
  const med = T(MC, [['1', 'aspirin', '2023-06-01', '2024-01-10'], ['2', 'metformin', '2015-01-01', ''], ['3', 'metformin', '2015-01-01', '2016-01-01']]);
  const enc = T(['MRN', 'Visit Date'], [['9', '2024-01-01']]);
  const o = run(ev, med, { drugs: 'aspirin' }, enc); ok(col(o, 'at event').join() === 'No,No,Unknown' && col(o, '90 days before').join() === 'Yes,No,Unknown', 'DA-6 loose Yes keeps strict No; an open order of another drug is a record: ' + col(o, 'at event').join() + ' / ' + col(o, '90 days before').join()); }
{ // DA-7 blank values; DA-12 header names and unused lines
  const C2 = ['MRN', 'Medication', 'Start Date', 'End Date', 'Order Status'];
  const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10']]), med = T(C2, [['1', 'aspirin', '2024-01-01', '', ''], ['2', 'aspirin', '2024-01-01', '', 'Active']]);
  let o = run(ev, med, { drugs: 'aspirin', unk: 'never', cats: 'Status: (blank) | exclude' }); ok(col(o, 'at event').join() === 'No,Yes', 'DA-7 "Status: (blank) | exclude" excludes blank status rows');
  o = run(ev, med, { drugs: 'aspirin', unk: 'never', cats: 'Order Status: Active | exclude' }); ok(col(o, 'at event').join() === 'Yes,No', 'DA-12 the column header works like the step name');
  o = run(ev, med, { drugs: 'aspirin', unk: 'never', names: 'asprin 81 | exclude', cats: 'Stat: Active | exclude' }); ok(/2 choice lines matched nothing/.test(notes(o)) && /asprin 81/.test(notes(o)), 'DA-12 unused choice lines are named'); }
{ // DA-9 Summary counts an order once
  const C3 = ['MRN', 'Medication', 'Start Date', 'End Date', 'Days Supply'];
  const o = run(E1, T(C3, [['1', 'aspirin', '2024-01-01', '', 30], ['1', 'aspirin', '2023-01-01', '', ''], ['1', 'aspirin', '2023-01-01', '', 'lots']]), { drugs: 'aspirin', unk: 'never' });
  ok(sum(o, 'No stop date (still on)') === 1 && sum(o, 'Open orders ended by days supply') === 1 && ex(o, 'Changed rows').length === 2 && sum(o, 'Unreadable days supply') === 1, 'DA-9 an order ended by supply is not also "still on"; a removed row is not listed as changed'); }
{ // DA-11 a blank name is not a row of the drug
  const o = run(E1, T(MC, [['1', '', '2024-01-01', ''], ['1', 'lisinopril', '2024-01-01', '']]), { drugs: 'aspirin' }); ok(get(o, '1', 'why') === 'No rows for the drug', 'DA-11 blank-name rows are not counted as removed rows of the drug'); }
{ // DA-8 older pipeline step saved with no settings keeps the older rules (also checked on the page)
  const ws = RT.sampleWorkspace(); ws.start = 'Cohort';
  const r = RT.runPipeline(ws, [{ id: 'a', tool: 'exposure', params: { look: 90 }, inputs: { other: 'Medications' } }]); ok(!r[0].error && r[0].table.cols.some((c) => /at anchor$/.test(c)), 'DA-8 a step loaded with the older defaults runs the older rules'); }

// 15. second audit fixes (Dec 20 2026, DB-1 to DB-8)
{ const names = ['amlodipine-benazepril 5-10 mg', 'amlodipine/benazepril 5/10 mg', 'lisinopril-hydrochlorothiazide 20-12.5', 'losartan-hydrochlorothiazide', 'sitagliptin-metformin', 'ezetimibe-simvastatin', 'sacubitril-valsartan'];
  const ev = EV(names.map((_, i) => [String(i), '2024-03-10'])), med = T(MC, names.map((nm, i) => [String(i), nm, '2024-01-01', '']));
  const want = { amlodipine: 'YYNNNNN', benazepril: 'YYNNNNN', lisinopril: 'NNYNNNN', hydrochlorothiazide: 'NNYYNNN', metformin: 'NNNNYNN', ezetimibe: 'NNNNNYN', sacubitril: 'NNNNNNY' };
  for (const [d, w] of Object.entries(want)) { const o = run(ev, med, { drugs: d, unk: 'never' }); ok(col(o, 'at event').map((x) => x[0]).join('') === w, `DB-1 combinations keep both ingredients (${d}): ` + col(o, 'at event').map((x) => x[0]).join('')); } }
{ const names = ['Alka-Seltzer, Heartburn', 'Alka-Seltzer, Gold', 'Excedrin, PM', 'Excedrin, Aspirin Free', 'Anacin, Aspirin Free', 'Aspirin Free Excedrin', 'Aspirin Free Anacin', 'St. Joseph Aspirin-Free 80 mg', 'Bayer Aspirin Free Back & Body', 'aspirin, buffered', 'Tylenol, Extra Strength', 'ESTROGENS, CONJUGATED 0.625 MG', 'Alka-Seltzer Original'];
  const ev = EV(names.map((_, i) => [String(i), '2024-03-10'])), med = T(MC, names.map((nm, i) => [String(i), nm, '2024-01-01', '']));
  let o = run(ev, med, { drugs: 'aspirin', unk: 'never' }); ok(col(o, 'at event').map((x) => x[0]).join('') === 'NNNNNNNNNYNNY', 'DB-2, DB-3 comma names and aspirin-free word orders are not aspirin; "aspirin, buffered" and Alka-Seltzer Original are: ' + col(o, 'at event').map((x) => x[0]).join(''));
  o = run(ev, med, { drugs: 'estrogen', unk: 'never' }); ok(get(o, '11', 'at event') === 'Yes', 'DA-1 still holds'); }
{ // DB-4 restart on the event day after days with no order
  const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10']]);
  const med = T(MC, [['1', 'aspirin', '2019-01-01', '2024-02-20'], ['1', 'aspirin', '2024-03-10', ''], ['2', 'aspirin', '2019-01-01', '2024-03-07'], ['2', 'aspirin', '2024-03-09', ''], ['3', 'aspirin', '2019-01-01', '2024-03-10'], ['3', 'aspirin', '2024-03-10', '']]);
  let o = run(ev, med, { drugs: 'aspirin', unk: 'never' }); ok(col(o, 'at event').join() === 'No,No,Yes', 'DB-4 a restart after 18 days or 1 day with no order does not count; an overlapping renewal does: ' + col(o, 'at event').join());
  ok(/treatment started on the event day/.test(get(o, '1', 'why')), 'DB-4 the why names the new start: ' + get(o, '1', 'why'));
  o = run(ev, med, { drugs: 'aspirin', unk: 'never', gap: 365 }); ok(get(o, '1', 'at event') === 'No', 'DB-4 a long merge gap does not change it');
  o = run(ev, med, { drugs: 'aspirin', unk: 'never', grace: 1 }); ok(get(o, '2', 'at event') === 'Yes', 'DB-4 grace days count as covered (1 day after 03-07 reaches 03-08)'); }
{ // DB-5 automatic ends in the Unknown check; DB-6 blank names are records
  const C3 = ['MRN', 'Medication', 'Start Date', 'End Date', 'Days Supply'];
  const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10'], ['4', '2024-03-10']]);
  const med = T(C3, [['1', 'lisinopril', '2015-01-01', '', 30], ['2', 'lisinopril', '2015-01-01', '', ''], ['3', 'lisinopril', '2015-01-01', '2015-02-15', ''], ['4', '', '2024-01-05', '', '']]);
  let o = run(ev, med, { drugs: 'aspirin' }); ok(col(o, 'at event').join() === 'Unknown,No,Unknown,No', 'DB-5 an old open order ended by its days supply is not a record; DB-6 a blank-name row is: ' + col(o, 'at event').join());
  o = run(ev, med, { drugs: 'aspirin', maxopen: 365 }); ok(get(o, '2', 'at event') === 'Unknown', 'DB-5 the longest length ends it too'); }
{ // DB-7 encounter types; DB-8 wording
  const C4 = ['MRN', 'Medication', 'Start Date', 'End Date', 'Encounter Type'];
  const ev = EV([['1', '2024-03-10'], ['2', '2024-03-10'], ['3', '2024-03-10']]);
  const o = run(ev, T(C4, [['1', 'aspirin', '2024-03-08', '', 'ED Clinical Decision Unit'], ['2', 'aspirin', '2024-03-08', '', 'Hospital Outpatient Observation'], ['3', 'aspirin', '2024-03-08', '', 'Hospital Outpatient Visit']]), { drugs: 'aspirin', enctype: 'Encounter Type', unk: 'never', acute: 2 });
  ok(col(o, 'at event').join() === 'No,No,Yes', 'DB-7 ED decision unit and outpatient observation are the event visit; a hospital outpatient visit is not: ' + col(o, 'at event').join());
  ok(/from 2 days before to 2 days after/.test(sum(o, 'Orders from the event\'s own visit')) && /1 day before to 1 day after/.test(sum(run(ev, T(C4, []), { drugs: 'aspirin', enctype: 'Encounter Type' }), 'Orders from the event\'s own visit')), 'DB-8 "1 day", "2 days"'); }

// 16. third audit fixes (Dec 20 2026, DC-1 to DC-5)
{ const names = ['amlodipine-valsartan-hydrochlorothiazide 10-320-25', 'olmesartan-amlodipine-hydrochlorothiazide', 'clopidogrel-aspirin-atorvastatin', 'Sacubitril, Valsartan', 'amlodipine, benazepril', 'Levodopa, Carbidopa', 'Tylenol, Extra Strength', '5-ASA 800 mg', 'Durlaza ER 162.5 mg'];
  const ev = EV(names.map((_, i) => [String(i), '2024-03-10'])), med = T(MC, names.map((nm, i) => [String(i), nm, '2024-01-01', '']));
  const want = { hydrochlorothiazide: 'YYNNNNNNN', amlodipine: 'YYNNYNNNN', valsartan: 'YNNYNNNNN', olmesartan: 'NYNNNNNNN', clopidogrel: 'NNYNNNNNN', atorvastatin: 'NNYNNNNNN', aspirin: 'NNYNNNNNY', sacubitril: 'NNNYNNNNN', benazepril: 'NNNNYNNNN', carbidopa: 'NNNNNYNNN', levodopa: 'NNNNNYNNN' };
  for (const [d, w] of Object.entries(want)) { const o = run(ev, med, { drugs: d, unk: 'never' }); ok(col(o, 'at event').map((x) => x[0]).join('') === w, `DC-1 three-part and comma combinations keep every ingredient (${d}): ` + col(o, 'at event').map((x) => x[0]).join('')); } }
{ const C4 = ['MRN', 'Medication', 'Start Date', 'End Date', 'Encounter Type'];
  const types = ['Post-ED Follow-up Clinic', 'ED Follow-up (Outpatient Clinic)', 'Telephone call after ER visit', 'Outpatient Infusion (after ED)', 'Office visit - Emergency Medicine follow up', 'Emergency Telehealth', 'ED Clinical Decision Unit', 'Hospital Outpatient Observation', 'Emergency Department', 'Inpatient Admission'];
  const ev = EV(types.map((_, i) => [String(i), '2024-03-10'])), med = T(C4, types.map((t, i) => [String(i), 'aspirin', '2024-03-08', '', t]));
  const o = run(ev, med, { drugs: 'aspirin', enctype: 'Encounter Type', unk: 'never', acute: 2 });
  ok(col(o, 'at event').map((x) => x[0]).join('') === 'YYYYYYNNNN', 'DC-2 follow-up clinics, calls, infusions and office visits are not the event visit; ED, decision unit, observation and admission are: ' + col(o, 'at event').map((x) => x[0]).join('')); }
{ // DC-3 the latest period is the one reported
  const o = run(E1, T(MC, [['1', 'aspirin', '2023-01-01', '2024-01-20'], ['1', 'aspirin', '2024-02-05', '2024-03-08'], ['1', 'aspirin', '2024-03-09', '']]), { drugs: 'aspirin', unk: 'never', grace: 60, gap: 0 });
  ok(get(o, '1', 'at event') === 'Yes' && get(o, '1', 'period start') === '2024-02-05' && get(o, '1', 'days since period start') === 34, 'DC-3 the refill joins the latest period and that period is reported: ' + get(o, '1', 'period start') + ' ' + get(o, '1', 'days since period start')); }
{ // DC-4 the rules are in the Summary; DC-5 "1 day"
  const C3 = ['MRN', 'Medication', 'Start Date', 'End Date'];
  const o = run(E1, T(C3, [['1', 'aspirin', '2020-01-01', '2020-02-01'], ['1', 'aspirin', '2023-01-01', '']]), { drugs: 'aspirin', loose: 1, unkdays: 1, maxopen: 1 });
  ok(/back to back/.test(sum(o, 'A renewal on the event day or in the blackout')) && /end by days supply or the longest length/.test(sum(o, 'Unknown when')) && /back to back/.test(notes(o)), 'DC-4 the back-to-back rule and the automatic ends are stated in the Summary and notes');
  const all = [notes(o), JSON.stringify(ex(o, 'Summary')), JSON.stringify(ex(o, 'Changed rows')), o.table.rows.map((r) => r.join(' ')).join(' ')].join(' ');
  ok(!/\b1 days\b/.test(all.replace(/in 1 days before/g, '')), 'DC-5 no "1 days" in texts (column names stay as they are)'); }

function done() { console.log(`t_drugevent: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }
