// Remaining tool-by-tool fixes (tool-audits/04-27 audits), Dec 2026. One section per tool. Made-up data only.
// Run: node t_tools.js
const RT = require('./core.js'); try { require('./stats.js'); } catch (e) {} require('./tools-a.js'); require('./tools-b.js'); require('./fixtures/sample2.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const T = (cols, rows) => ({ cols, rows });
const run = (id, I, P) => RT.runTool(RT.byId[id], I, P, {});
const tiles = (o) => { const t = o.report.find((r) => r.type === 'tiles'); return new Map((t ? t.items : []).map((x) => [x[1], +x[0]])); };
const notes = (o) => o.report.filter((r) => r.type === 'note').map((r) => r.text || '').join(' | ');
const extra = (o, re) => { const x = (o.extras || []).find((e) => re.test(e.name)); return x ? x.table : null; };
const colv = (o, n) => { const j = o.table.cols.indexOf(n); return o.table.rows.map((r) => r[j]); };
const S = RT.sample ? RT.sample() : null;

/* ---------------- Tool 4: Time-varying splitter ---------------- */
console.log('--- Tool 4 Time-varying splitter ---');
{ const P0 = { mrn: 'MRN', start: 'Index', end: 'End', ev: 'Event', mrn2: 'MRN', xs: 'Start', xe: 'Stop' };
  const C = (rows, extraCols = []) => T(['MRN', 'Index', 'End', 'Event', ...extraCols], rows), X = (rows) => T(['MRN', 'Start', 'Stop'], rows);
  // S1: no guessed event column
  ok(/Choose the column for "Cohort: event column/.test(err(() => RT.resolve(RT.byId.tvsplit, {}, { main: T(['MRN', 'Index Date', 'Last Follow-up', 'Smoking status'], []), other: X([]) }))), 'S1 event column is never guessed (sample would have picked "Smoking status")');
  // S2: event codes
  let o = run('tvsplit', { main: C([['1', '2024-01-01', '2024-12-31', 2], ['2', '2024-01-01', '2024-12-31', 'Died'], ['3', '2024-01-01', '2024-12-31', ''], ['4', '2024-01-01', '2024-12-31', 'Yes'], ['5', '2024-01-01', '2024-12-31', '0'], ['6', '2024-01-01', '2024-12-31', 1]]), other: X([]) }, P0);
  ok(tiles(o).get('patients') === 3 && tiles(o).get('events') === 2, 'S2 only 1/0/yes/no events are used: "Yes" and 1 are events, "0" is not');
  const cn = extra(o, /Cohort rows not used/); ok(cn && cn.rows.length === 3 && cn.rows.every((r) => /event value/.test(r[5])), 'S2 code 2, "Died" and blank are listed in "Cohort rows not used", not turned into event/censored');
  ok(!colv(o, 'MRN').includes('1'), 'S2 code 2 is not counted as the main event');
  // S5: repeated cohort IDs stop
  ok(/on more than one cohort row \("7" rows 2, 3\)/.test(err(() => run('tvsplit', { main: C([['7', '2024-01-01', '2024-12-31', 1], ['7', '2024-01-01', '2024-12-31', 1]]), other: X([]) }, P0))), 'S5 a repeated cohort ID stops with the rows named');
  // S8: same-day follow-up
  o = run('tvsplit', { main: C([['8', '2024-01-05 08:00', '2024-01-05 20:00', 1], ['9', '2024-01-01', '2024-01-11', 0]]), other: X([]) }, P0);
  ok(tiles(o).get('patients') === 1 && /shorter than one day/.test(extra(o, /Cohort rows not used/).rows[0][5]), 'S8 same-day follow-up is listed and not counted as a patient with 0 rows');
  ok(tiles(o).get('cohort rows not used') === 1, 'S8 tile counts the row left out');
  // unreadable start/end listed
  o = run('tvsplit', { main: C([['1', 'soon', '2024-12-31', 0], ['2', '2024-01-01', '', 0], ['3', '2024-05-01', '2024-01-01', 0]]), other: X([]) }, P0);
  ok(extra(o, /Cohort rows not used/).rows.map((r) => r[5]).join('|') === 'follow-up start missing or unreadable|follow-up end missing or unreadable|end before start', 'skipped patients are listed with the reason');
  // S10: names stay unique
  o = run('tvsplit', { main: C([['1', '2024-01-01', '2024-12-31', 0, 'x']], ['Exposed']), other: X([]) }, Object.assign({ keep: true }, P0));
  ok(o.table.cols.join('|') === 'MRN|Start (days)|Stop (days)|Exposed|Event|Exposed (2)', 'S10 a cohort column named "Exposed" becomes "Exposed (2)"');
  // S11: notes
  ok(/Columns used: patient ID "MRN".*event "Event"/.test(notes(o)) && /first day off the drug/.test(notes(o)), 'S11 notes name the columns and the open stop-day choice');
  // clean data unchanged: overlaps merged, clip, blank stop, event on last period
  o = run('tvsplit', { main: C([['1', '2024-01-01', '2024-12-31', 1]]), other: X([['1', '2023-12-01', '2024-02-01'], ['1', '2024-01-20', '2024-03-01'], ['1', '2024-06-01', '']]) }, P0);
  ok(JSON.stringify(o.table.rows.map((r) => r.slice(1, 5))) === JSON.stringify([[0, 60, 1, 0], [60, 152, 0, 0], [152, 365, 1, 1]]), 'clean data: overlap merged, clipped to day 0, blank stop = still on, event on last period');
  ok(/started before the follow-up start/.test(notes(o)), 'exposure before day 0 is noted');
}

/* ---------------- Tool 5: Index event finder ---------------- */
console.log('--- Tool 5 Index event finder ---');
{ const E = (rows) => T(['MRN', 'Date', 'Code'], rows); const P = (x) => Object.assign({ mrn: 'MRN', date: 'Date', what: 'Code', how: 'code', terms: 'I63', minN: 2, within: 365 }, x);
  const two = E([['1', '2024-01-01', 'I63.9'], ['1', '2024-01-01', 'I63.9'], ['2', '2024-01-01', 'I63.9'], ['2', '2024-02-01', 'I63.0']]);
  let o = run('index', { main: two }, P({}));
  ok(o.table.rows.length === 1 && o.table.rows[0][0] === '2', 'I2 default counts separate days: two codes on one day are not two events');
  o = run('index', { main: two }, P({ count: 'rows' }));
  ok(o.table.rows.length === 2 && /1 patient met the 2-event rule only through events on the same day/.test(notes(o)), 'I2 "Every matching row" counts rows, and flags patients confirmed only by same-day codes');
  o = run('index', { main: two }, P({ count: 'days' }));
  ok(o.table.rows.length === 1 && o.table.rows[0][0] === '2', 'I2 "Separate days only" needs two different days');
  ok(/must be a whole number, 1 or more \(it is 2.5\)/.test(err(() => run('index', { main: two }, P({ minN: 2.5 })))), 'I4 a non-whole "events needed" stops with a message (was a crash)');
  ok(/Fill in "Events needed"/.test(err(() => run('index', { main: two }, P({ minN: '' })))), 'I4 a blank "events needed" stops');
  o = run('index', { main: E([['1', '2024-01-01', 'I63'], ['1', '2024-02-01', 'I63'], ['1', '2024-03-01', 'I63']]) }, P({ which: 'last' }));
  ok(o.table.rows[0][1] === '2024-02-01' && /"last" gives the first event of the last qualifying run/.test(notes(o)), 'I5 "last" behaviour kept (open question) and said plainly');
  ok(/Pattern 1 \("I63\("\) is not a valid pattern/.test(err(() => run('index', { main: two }, P({ how: 'regex', terms: 'I63(', minN: 1 })))), 'I7 a bad pattern is named in plain words');
  o = run('index', { main: E([['1', '2024-01-01', 'Stroke (I63.9)'], ['2', '2024-01-01', 'I63.9']]) }, P({ minN: 1 }));
  ok(o.table.rows.length === 2, 'R1 a code inside other text ("Stroke (I63.9)") is found (shared fix I)');
  o = run('index', { main: E([['00123', '2024-01-01', 'I63'], ['123', '2024-03-01', 'I63']]) }, P({ minN: 1 }));
  ok(o.table.rows.map((r) => r[0]).join() === '00123,123', 'I3 still separate patients with zeros kept (shared fix A)');
}

/* ---------------- Tool 6: Exposure windows ---------------- */
console.log('--- Tool 6 Exposure windows ---');
{ const A = (rows) => T(['MRN', 'Anchor'], rows); const M = (rows) => T(['MRN', 'Drug', 'Start', 'Stop', 'Days supply'], rows);
  const P = (x) => Object.assign({ mrn: 'MRN', anchor: 'Anchor', mrn2: 'MRN', drug: 'Drug', xs: 'Start', xe: 'Stop', supply: 'Days supply', filter: 'warfarin', by: 'drug', look: 90, grace: 0, nostop: 'ongoing' }, x);
  let o = run('exposure', { main: A([['1', '2025-06-01']]), other: M([['1', 'warfarin', '2024-01-01', 'unknown', ''], ['2', 'warfarin', '2025-01-01', '', '']]) }, P({}));
  ok(colv(o, 'warfarin at anchor')[0] === 'No' && /1 stop date unreadable/.test(notes(o)) && extra(o, /Medication rows not used/).rows[0][6] === 'stop date unreadable', 'E3 an unreadable stop is listed and not read as still on');
  o = run('exposure', { main: A([['1', '2024-03-01']]), other: M([['1', 'warfarin', '2024-01-01', '', '30 days']]) }, P({}));
  ok(colv(o, 'warfarin at anchor')[0] === 'No', 'E8 "30 days" supply is read as 30');
  o = run('exposure', { main: A([['1', '2024-03-01']]), other: M([['1', 'warfarin', '2024-01-01', '', 'a month'], ['2', 'warfarin', '2024-01-01', '', '']]) }, P({}));
  ok(colv(o, 'warfarin at anchor')[0] === 'No' && /days supply unreadable/.test(notes(o)), 'E8 unreadable supply is listed, not still on');
  o = run('exposure', { main: A([['1', '2024-01-01 14:00'], ['2', '2024-01-01']]), other: M([['1', 'warfarin', '2023-06-01', '2024-01-01', ''], ['2', 'warfarin', '2024-01-01 15:00', '', '']]) }, P({}));
  ok(colv(o, 'warfarin at anchor').join() === 'Yes,Yes', 'E4 compared by calendar day (stop on the anchor day; start later on the anchor day)');
  o = run('exposure', { main: A([['1', '2024-03-01']]), other: M([['1', 'warfarin', '2023-06-01', '2024-01-01', '']]) }, P({ grace: 30 }));
  ok(colv(o, 'warfarin days since stop')[0] === 60, 'E5 days since stop counts from the real stop date (60, not 30)');
  o = run('exposure', { main: A([['1', '2024-03-01']]), other: M([['1', 'Drugzumab 10 mg', '2024-01-01', '', '']]) }, P({ filter: 'drugzumab' }));
  ok(colv(o, 'drugzumab at anchor')[0] === 'Yes', 'E6 an unlisted drug matches by whole word in the cell');
  o = run('exposure', { main: A([['1', '2024-03-01']]), other: M([['1', 'warfarin', '2024-02-01', '2024-01-01', ''], ['2', 'warfarin', '2024-01-01', '', '']]) }, P({}));
  ok(/stop before start/.test(notes(o)) && colv(o, 'warfarin in 90 days before')[0] === 'No', 'E7 stop before start is listed and left out');
  ok(RT.resolve(RT.byId.exposure, {}, { main: A([]), other: T(['MRN', 'Drug', 'Start', 'Hospital days'], []) }).supply === '', 'E10 "Hospital days" is not guessed as days supply');
  o = run('exposure', { main: A([['1', '2024-03-01'], ['1', '2024-03-01']]), other: M([['1', 'warfarin', '2024-01-01', '', '']]) }, P({}));
  ok(o.report[0].items[0][1] === 1, 'E11 a repeated cohort row counts one patient in the chart');
  o = run('exposure', { main: A([['1', '2024-03-01']]), other: M([['1', 'warfarin', '2024-01-01', '', '']]) }, P({ filter: 'warfarin\napixiban' }));
  ok(/No rows matched "apixiban"/.test(notes(o)), 'E12 a filter entry that matched nothing is named');
  ok(/look-back window/.test(err(() => run('exposure', { main: A([]), other: M([]) }, P({ look: '' })))) && /look-back window/.test(err(() => run('exposure', { main: A([]), other: M([]) }, P({ look: -30 })))), 'E14 blank or negative look-back stops');
  o = run('exposure', { main: A([['1', ''], ['2', '2024-03-01']]), other: M([['2', 'warfarin', '2024-01-01', '', '']]) }, P({}));
  ok(/1 patient has no usable anchor date/.test(notes(o)), 'E15 blank anchors are counted');
  o = run('exposure', { main: A([['1', '2024-03-01'], ['2', '2024-03-01']]), other: M([['1', 'warfarin', '2024-01-01', '2024-02-01', ''], ['2', 'Coumadin', '2024-02-15', '', '']]) }, P({}));
  ok(colv(o, 'warfarin at anchor').join() === 'No,Yes' && colv(o, 'warfarin in 90 days before').join() === 'Yes,Yes', 'clean data: brand name matched, look-back window works');
}

/* ---------------- Tool 7: Time-to-event builder ---------------- */
console.log('--- Tool 7 Time-to-event builder ---');
{ const C = (rows) => T(['MRN', 'Index', 'Event date', 'Death', 'Last'], rows); const P = (x) => Object.assign({ mrn: 'MRN', start: 'Index', evd: 'Event date', death: 'Death', last: 'Last', death2: 'censor', unit: 'days' }, x);
  const X = (rows) => T(['MRN', 'Date'], rows);
  let o = run('tte', { main: C([['1', '2023-06-01', '2023-01-01', '', '2024-12-31']]), other: X([['1', '2024-01-01']]) }, P({ emrn: 'MRN', edate: 'Date' }));
  ok(colv(o, 'Event')[0] === 1 && colv(o, 'End date')[0] === '2024-01-01' && /1 event date before the index date was not used/.test(notes(o)), 'T1 an event before index no longer hides a later events-table event');
  o = run('tte', { main: C([['1', '2024-01-01', '', '2024-01-01', '2025-01-01']]) }, P({ death2: 'event' }));
  ok(colv(o, 'Time (days)')[0] === '' && /death on the index date/.test(colv(o, 'End reason')[0]), 'T2 death on the index day is not shown as 366 days alive; listed with a reason');
  o = run('tte', { main: C([['1', '2024-01-01', '', '2023-06-01', '2025-01-01']]) }, P({}));
  ok(colv(o, 'Time (days)')[0] === '' && /death before index/.test(colv(o, 'End reason')[0]), 'T3 death before index is flagged, not ignored');
  o = run('tte', { main: C([['1', '2024-01-01', '2024-09-01', '', '2024-06-01']]) }, P({}));
  ok(colv(o, 'Event')[0] === 0 && /1 patient has an event or death after the last follow-up date/.test(notes(o)), 'T6 event after last follow-up: behaviour kept (open question) and counted');
  o = run('tte', { main: C([['1', '2024-01-01', 'unknown', 'deceased', '2024-06-01']]) }, P({}));
  ok(/Unreadable dates were treated as missing: 1 event date; 1 death date/.test(notes(o)), 'T7 unreadable event and death dates are counted');
  o = run('tte', { main: C([['1', '2024-01-01', '', '', '2024-06-01'], ['1', '2024-01-01', '', '', '2024-06-01']]) }, P({}));
  ok(/1 patient ID is on more than one row \("1"\)/.test(notes(o)), 'T8 repeated patient IDs are named');
  o = run('tte', { main: T(['MRN', 'Index', 'Last'], [['1', '2024-01-01', '2024-06-01']]) }, { mrn: 'MRN', start: 'Index', last: 'Last', evd: '', death: '', death2: 'censor', unit: 'days' });
  ok(/No event source was chosen/.test(notes(o)), 'T10 no event source gives a warning');
  ok(/more than 0/.test(err(() => run('tte', { main: C([]) }, P({ maxd: -5 })))) && /more than 0/.test(err(() => run('tte', { main: C([]) }, P({ maxd: 0 })))), 'T13 a negative or 0 maximum follow-up stops');
  o = run('tte', { main: C([['1', '2024-01-01', '2024-01-11', '', '2026-01-01'], ['2', '2024-01-01', '2024-01-21', '', '2026-01-01'], ['3', '2024-01-01', '', '', '2026-01-01']]) }, P({}));
  ok(tiles(o).get('median follow-up (days, reverse Kaplan-Meier)') === 731 && tiles(o).get('median time, all patients (days)') === 20, 'T14 reverse Kaplan-Meier median follow-up (731) shown beside the plain median (20)');
  const many = C(Array.from({ length: 8 }, (_, i) => [String(i), '2024-01-01', '', '', '2024-06-01'])); many.cols.push('G'); many.rows.forEach((r, i) => r.push('g' + i));
  o = run('tte', { main: many }, P({ group: 'G' })); ok(/Only the first 6 of 8 groups are drawn/.test(notes(o)), 'T11 dropped groups are noted');
  o = run('tte', { main: C([['1', '2024-01-01', '2024-03-01', '2024-03-01', '2024-06-01']]) }, P({ death2: 'compete' }));
  ok(colv(o, 'Event')[0] === 2 && /death \(2\) is kept/.test(notes(o)), 'R2 event and death on the same day: behaviour kept (open question) and said plainly');
}

/* ---------------- Tool 8: Medication adherence ---------------- */
console.log('--- Tool 8 Medication adherence ---');
{ const F = (rows) => T(['MRN', 'Drug', 'Fill', 'Supply'], rows); const P = (x) => Object.assign({ mrn: 'MRN', drug: 'Drug', date: 'Fill', sup: 'Supply', by: 'drug', days: 365, shift: true, cut: 0.8 }, x);
  const six = Array.from({ length: 6 }, (_, i) => ['1', 'atorvastatin', `2024-${String(1 + i).padStart(2, '0')}-01`, 30]);
  let o = run('pdc', { main: F([...six, ...six]) }, P({ dupes: 'keep' }));
  ok(/6 fill rows are identical to an earlier row/.test(notes(o)), 'A1 identical rows: "Count each row" counts them and flags the number');
  o = run('pdc', { main: F([...six, ...six]) }, P({ dupes: 'once' }));
  ok(o.table.rows[0][5] === 180, 'A1 "Count them once" counts each fill once');
  o = run('pdc', { main: F([['1', 'atorvastatin', '2024-01-01', 30], ['1', 'atorvastatin', '2024-01-31', 30]]) }, P({ studyEnd: '2024-03-01' }));
  ok(o.table.rows[0][4] === 61 && o.table.rows[0][6] > 0.98 && /shortened to the end of observation/.test(notes(o)), 'A3 the period ends at the data end date (61 days, PDC near 1)');
  o = run('pdc', { main: F([['1', 'atorvastatin', '2024-01-01', 30], ['1', 'atorvastatin', '2024-01-31', 30]]) }, P({}));
  ok(/runs past the last fill date in the file/.test(notes(o)), 'A3 without an end date, a warning says the period runs past the data');
  ok(/between 0 and 1 \(for 80% type 0.8; it is 80\)/.test(err(() => run('pdc', { main: F(six) }, P({ cut: 80 })))) && /Fill in the adherence cut-off/.test(err(() => run('pdc', { main: F(six) }, P({ cut: '' })))), 'A4 a cut-off of 80 or blank stops with a message');
  o = run('pdc', { main: F([['', 'atorvastatin', '2024-01-01', 30], ['1', 'atorvastatin', 'x', 30], ['1', 'atorvastatin', '2024-01-01', '30 days'], ['1', 'atorvastatin', '2024-02-01', 0], ['1', 'atorvastatin', '2024-03-01', -30]]) }, P({}));
  ok(extra(o, /Fill rows not used/).rows.length === 4 && o.table.rows[0][5] === 30 && /negative supply/.test(notes(o)), 'A5/A6 dropped rows listed with reasons; "30 days" read as 30; reversal noted');
  ok(/whole number of days, more than 0/.test(err(() => run('pdc', { main: F(six) }, P({ days: -5 })))), 'A7 a negative period stops');
  ok(/Choose the column for "Days supply"/.test(err(() => RT.resolve(RT.byId.pdc, {}, { main: T(['MRN', 'Drug', 'Fill date', 'Days to event'], []) }))), 'A8 "Days to event" is not guessed as days supply');
  o = run('pdc', { main: F([['1', 'Drugzumab 10 mg', '2024-01-01', 30], ['1', 'drugzumab 20 mg', '2024-01-31', 30]]) }, P({}));
  ok(o.table.rows.length === 1, 'A10 an unlisted drug is not split by strength');
  o = run('pdc', { main: F([['1', 'atorvastatin', '2024-01-01', 7.5]]) }, P({ days: 10 }));
  ok(o.table.rows[0][5] === 8 && o.table.rows[0][7] === 0.8, 'A11 7.5 days supply counts 8 days for PDC and MPR');
  o = run('pdc', { main: F([['1', 'atorvastatin', '2024-01-01', 20000000]]) }, P({}));
  ok(/days supply above 365/.test(notes(o)), 'A12 an unbelievable supply is flagged, not looped over');
  o = run('pdc', { main: F(six) }, P({}));
  ok(o.table.rows[0][5] === 180 && o.table.rows[0][6] === 0.493, 'clean data: six monthly fills give the same PDC as before (180 days, 0.493)');
}

/* ---------------- Tool 9: Category harmonizer (follow-up) ---------------- */
console.log('--- Tool 9 Category harmonizer ---');
{ const H = require('./harmon.js');
  let r = H.groupColumn(['Hypertension', 'Hypertension', 'Hypotension', 'Hyperkalemia', 'Hypokalemia', 'Hypertensoin', 'normal', 'abnormal'], {});
  const home = (v) => (r.groups.find((g) => g.values.some((x) => x[0] === v)) || {}).name;
  ok(home('Hypotension') === 'Hypotension' && home('Hypokalemia') === 'Hypokalemia' && home('abnormal') === 'abnormal', 'H1 hypo/hyper and ab-normal are never merged as close spellings');
  ok(home('Hypertensoin') === 'Hypertension', 'H1 a real typo still joins its word');
  ok(H.opposite('preoperative', 'postoperative') && H.opposite('non-smoker', 'smoker') && !H.opposite('Hypertension', 'Hypertensoin'), 'H1 opposite check: pre/post, non-, but not a typo');
  r = H.groupColumn(['yes', 'no', 'yes', 'no'], { colName: 'Test' }); ok(r.srcUsed === 'yesno' || /yes/i.test(r.listName || ''), 'H4 a yes/no column named "Test" is read as yes/no, not Hispanic ethnicity');
  r = H.groupColumn(['Hispanic', 'Not Hispanic', 'Hispanic'], { colName: 'Ethnicity' }); ok(r.srcUsed !== 'yesno', 'H4 a real ethnicity column still gets the ethnicity list');
  r = H.groupColumn(['2024-01-05', '2024-06-01'], { recipe: { type: 'dates', period: 'cuts', dcuts: ['2024-02-30', '2024-04-01'], groups: [] } });
  ok(r.badCuts && r.badCuts[0] === '2024-02-30' && r.groups.map((g) => g.name).join('|') === 'Before 2024-04-01|2024-04-01 and after', 'H5 a date that does not exist (2024-02-30) is listed, not rolled into March');
  r = H.groupColumn(['2024-01-05', '2024-06-01'], { recipe: { type: 'dates', period: 'cuts', dcuts: ['13/04/2024', 'May 1 2024'], groups: [] }, parseDate: (s) => RT.date(s) });
  ok(r.groups.map((g) => g.name).join('|') === 'Before 2024-04-13|2024-04-13 to 2024-04-30|2024-05-01 and after', 'H5 cut points are read with TAL\'s date reader ("13/04/2024", "May 1 2024")');
  const o = run('harmonize', { main: T(['MRN', 'Smoking status'], [['1', 'never']]) }, { recipes: { Smoking: { type: 'words', groups: [] } } });
  ok(/Saved settings name "Smoking", which is not in this table/.test(notes(o)), 'H6 a saved column that is missing is named');
}


/* ---------------- Tool 10: Logic checker ---------------- */
console.log('--- Tool 10 Logic checker ---');
{ const iss = (o) => colv(o, 'Issues');
  let o = run('logic', { main: T(['MRN', 'Age'], [['1', 50]]) }, { id: 'MRN', auto: false, rules: [{ a: 'Gone column', op: '>', v: '5' }], action: 'flag' });
  ok(tiles(o).get('rules not run') === 1 && /was not run: Rule 1: column "Gone column"/.test(notes(o)) && !/^No issues found\.$/.test(notes(o)), 'L1 a rule on a missing column is reported as not run, never "No issues found"');
  o = run('logic', { main: T(['MRN', 'Age'], [['1', 50]]) }, { id: 'MRN', auto: false, rules: [{ a: 'Age', op: '>', b: 'Gone' }], action: 'flag' });
  ok(tiles(o).get('rules not run') === 1 && /to compare with is not in the table/.test(notes(o)), 'L2 a missing comparison column is reported, not silently compared with blank');
  o = run('logic', { main: T(['MRN', 'Readmission date', 'Discharge date'], [['1', '2024-01-01', '2024-01-10']]) }, { id: 'MRN', auto: true, rules: [], action: 'flag' });
  ok(!/before/.test(iss(o)[0]), 'L3 "Readmission date" is not treated as the admission date');
  o = run('logic', { main: T(['MRN', 'Admission date', 'Discharge date', 'ICU admission date', 'ICU discharge date'], [['1', '2024-01-01', '2024-01-10', '2024-01-05', '2024-01-03']]) }, { id: 'MRN', auto: true, rules: [], action: 'flag' });
  ok(/ICU discharge date before ICU admission date/.test(iss(o)[0]), 'L3 every matching pair is checked (ICU pair found too)');
  // Second pass: "Discharged" alone (03/10) could be read either way, so TAL now asks; the user's answer is month first.
  RT.dateAnswers = { Discharged: 'mdy' };
  o = run('logic', { main: T(['MRN', 'Admit', 'Discharged'], [['1', '03/15/2024', '03/10/2024']]) }, { id: 'MRN', auto: true, rules: [], action: 'flag' });
  ok(/before/.test(iss(o)[0]), 'L4 03/15/2024-style dates in columns without "date" in the name are checked');
  o = run('logic', { main: T(['MRN', 'Index date', 'Last follow-up date', 'Death date'], [['1', '2024-02-01', '2024-01-01', ''], ['2', '2024-01-01', '2024-03-01', '2024-06-01']]) }, { id: 'MRN', auto: true, rules: [], action: 'flag' });
  ok(/Last follow-up date before Index date/.test(iss(o)[0]) && iss(o)[1] === '' && /1 row has Death date after Last follow-up date/.test(notes(o)), 'R1 last follow-up before index is an issue; death after last follow-up is a note only');
  o = run('logic', { main: T(['MRN', 'Start', 'Stop'], [['1', '2024-01-01', 'unknown'], ['2', '2024-01-05', '2024-01-01']]) }, { id: 'MRN', auto: false, rules: [{ a: 'Stop', op: 'before', b: 'Start' }], action: 'flag' });
  ok(/1 row could not be read/.test(notes(o)) && /Stop before Start/.test(iss(o)[1]), 'L5 unreadable values are counted per rule');
  o = run('logic', { main: T(['MRN', 'Age in months', 'Weight change'], [['1', 240, -3]]) }, { id: 'MRN', auto: true, rules: [], action: 'flag' });
  ok(iss(o)[0] === '', 'L6 age in months and a negative weight change are not flagged');
  o = run('logic', { main: T(['MRN', 'Next appointment date'], [['1', '2099-01-01']]) }, { id: 'MRN', auto: true, rules: [], action: 'flag' });
  ok(/planned date/.test(notes(o)), 'L6 future dates in a planned-date column carry a note (open choice)');
  o = run('logic', { main: T(['MRN', 'Code'], [['1', '1.0']]) }, { id: 'MRN', auto: false, rules: [{ a: 'Code', op: '!=', v: '1' }], action: 'flag' });
  ok(iss(o)[0] === '', 'L7 "1.0" equals 1 (numbers compared as numbers)');
  o = run('logic', { main: T(['MRN', 'Admission', 'Discharge'], [['1', '2024-01-01 14:00', '2024-01-01 09:00'], ['2', '2024-01-01', '2024-01-01 09:00']]) }, { id: 'MRN', auto: true, rules: [], action: 'flag' });
  ok(/before/.test(iss(o)[0]) && iss(o)[1] === '', 'L8 times are compared when both have them; date-only vs time is by day');
  o = run('logic', { main: T(['MRN', 'Admission date', 'Discharge date'], [['1', '2024-01-01', '2024-01-10']]) }, { id: 'MRN', auto: true, rules: [], action: 'flag' });
  ok(iss(o)[0] === '' && tiles(o).get('rows with an issue') === 0, 'clean data: no issues');
}

/* ---------------- Tool 11: Duplicate patient finder ---------------- */
console.log('--- Tool 11 Duplicate patient finder ---');
{ const P0 = { mrn: 'MRN', first: 'First', last: 'Last', dob: 'DOB', sex: 'Sex', min: 0.9 };
  const C = (rows) => T(['MRN', 'First', 'Last', 'DOB', 'Sex'], rows);
  let o = run('dupes', { main: C([['A1', 'Jon', 'Smith', '1980-01-01', 'M'], ['A1', 'John', 'Smith', '1985-05-05', 'M'], ['B2', 'John', 'Smith', '1985-05-05', 'M']]) }, P0);
  ok(o.table.rows.length === 1 && o.table.rows[0][8] === 1, 'D1 the exact duplicate is found even when the MRN pair met first on another row');
  o = run('dupes', { main: C([['00123', 'Ann', 'Lee', '1970-02-02', 'F'], ['123', 'Ann', 'Lee', '1970-02-02', 'F']]) }, P0);
  ok(o.table.rows.length === 1, 'D2 "00123" and "123" are different MRNs and are compared');
  const many = []; for (let i = 0; i < 450; i++) many.push(['P' + i, 'Name' + String.fromCharCode(97 + (i % 26)) + i, 'Fam' + i, '1900-01-01', '']);
  many.push(['X1', 'Mary', 'Jones', '1900-01-01', 'F'], ['X2', 'Jones', 'Mary', '1900-01-01', 'F']);
  o = run('dupes', { main: C(many) }, P0);
  ok(o.table.rows.some((r) => [r[0], r[1]].sort().join() === 'X1,X2') && /1900-01-01 \(452\)/.test(notes(o)), 'D3 a big shared birth date is still searched and named as a possible placeholder');
  o = run('dupes', { main: C([['1', 'Лев', 'Иванов', '1960-03-03', 'M'], ['2', 'Анна', 'Петрова', '1960-03-03', 'F']]) }, P0);
  ok(o.table.rows.length === 0, 'D4 two different non-Latin names are not "same name"');
  o = run('dupes', { main: C([['1', '', '', '1960-03-03', ''], ['2', '', '', '1960-03-03', '']]) }, P0);
  ok(o.table.rows.length === 0 && /2 records have no name/.test(notes(o)), 'D5 blank names are not matched and are counted');
  o = run('dupes', { main: C([['1', 'Ann', 'Lee', '1900-02-02', ''], ['2', 'Ann', 'Lee', '2000-02-02', ''], ['3', 'Bo', 'Kim', '1985-02-02', ''], ['4', 'Bo', 'Kim', '1975-02-02', '']]) }, P0);
  ok(o.table.rows.length === 1 && o.table.rows[0][7] === 'year differs in one digit', 'D6 1900 vs 2000 is not "one digit"; 1985 vs 1975 is');
  o = run('dupes', { main: C([['', 'Ann', 'Lee', '1970-02-02', ''], ['5', 'Ann', 'Lee', '1970-02-02', '']]) }, P0);
  ok(tiles(o).get('rows with no MRN') === 1, 'D7 rows with no MRN are counted');
  o = run('dupes', { main: C([['1', 'Ann', 'Lee', '1970-02-02', ''], ['2', 'Zed', 'Quo', '1970-02-02', '']]) }, { ...P0, min: 0 });
  ok(o.table.rows.length === 1 && /between 0 and 1/.test(err(() => run('dupes', { main: C([]) }, { ...P0, min: 5 }))), 'D8 a setting of 0 is used as 0; 5 stops');
  o = run('dupes', { main: C([['1', 'Aiden', 'Ross', '2010-06-06', 'M'], ['2', 'Aidan', 'Ross', '2010-06-06', 'M']]) }, P0);
  ok(/possible twins/.test(o.table.rows[0][9]) && /open choice/.test(notes(o)), 'R1 possible twins are listed with a note (open question)');
  o = run('dupes', { main: C([['1', 'Mary', 'Jones', '1970-02-02', 'F'], ['2', 'Marry', 'Jones', '1970-02-02', 'F'], ['3', 'Tom', 'Brown', '1980-04-05', 'M'], ['4', 'Tom', 'Brown', '1980-05-04', 'M']]) }, P0);
  ok(o.table.rows.length === 2, 'clean data: a spelling slip and a day/month swap are both found');
}

/* ---------------- Tool 12: Medication normalizer ---------------- */
console.log('--- Tool 12 Medication normalizer ---');
{ const P0 = { col: 'Drug', sig: 'Sig', custom: '' }; const M = (rows) => T(['MRN', 'Drug', 'Sig'], rows);
  let o = run('medsnorm', { main: M([['1', 'gabapentin', '300 mg four times daily'], ['2', 'baclofen', '25 mg three times daily']]) }, P0);
  ok(colv(o, 'Times per day').join() === '4,3' && colv(o, 'Daily dose').join() === '1200,75', 'M1 "four/three times daily" read as 4 and 3 a day');
  o = run('medsnorm', { main: M([['1', 'Eliquis 5 mg tablet', 'take 2.5 mg BID']]) }, P0);
  ok(colv(o, 'Dose')[0] === 2.5 && colv(o, 'Daily dose')[0] === 5 && /instructions used/.test(colv(o, 'Dose note')[0]), 'M2 the dose in the instructions wins and the difference is flagged');
  o = run('medsnorm', { main: M([['1', 'sacubitril-valsartan', ''], ['2', 'amlodipine-benazepril', ''], ['3', 'carbidopa-levodopa', ''], ['4', 'carbidopa/levodopa', '']]) }, P0);
  ok(colv(o, 'Generic name').join('|') === 'sacubitril/valsartan|amlodipine + benazepril|levodopa/carbidopa|levodopa/carbidopa' && /open choice/.test(notes(o)), 'M3 combinations are recognised in any order and kept with both drugs');
  o = run('medsnorm', { main: M([['1', 'allergic to aspirin', '']]) }, P0);
  ok(colv(o, 'Possibly not taken')[0] === 'Check', 'M4 allergy text is flagged (shared fix H, unchanged)');
  o = run('medsnorm', { main: M([['1', 'levetiracetam', '500 mg every 8 hours'], ['2', 'aspirin', '81 mg every other day'], ['3', 'oxycodone', '5 mg every 6 hours']]) }, P0);
  ok(colv(o, 'Times per day').join() === '3,0.5,4', 'M5 every 8 hours, every other day and every 6 hours are read');
  o = run('medsnorm', { main: M([['1', 'levetiracetam', '10 ml of 100 mg/ml twice daily']]) }, P0);
  ok(/liquid/.test(colv(o, 'Dose note')[0]) && /not mg/.test(notes(o)), 'M6 liquid doses are flagged, not converted (open choice)');
  o = run('medsnorm', { main: M([['1', '', ''], ['2', '', ''], ['3', 'aspirin', ''], ['4', 'unknownium', '']]) }, P0);
  ok(tiles(o).get('rows recognised') === 1 && tiles(o).get('blank rows') === 2, 'M7 blank rows are not counted as recognised');
  o = run('medsnorm', { main: M([['1', 'ASA 81', '']]) }, { ...P0, custom: 'ASA 81 = aspirin | Antiplatelet | Antithrombotic' });
  ok(colv(o, 'Drug class')[0] === 'Antiplatelet' && colv(o, 'Drug group')[0] === 'Antithrombotic', 'M8 your own mapping can give a group');
  ok(/list has 168 drugs/.test(notes(o)), 'M9 the note gives the real count');
  ok(RT.resolve(RT.byId.medsnorm, {}, { main: T(['Name', 'MRN', 'Medication'], []) }).col === 'Medication', 'R1 a patient "Name" column is not guessed as the drug');
  o = run('medsnorm', { main: M([['1', 'acetaminophen', 'take 1-2 tablets 500 mg every 6 hours']]) }, P0);
  ok(colv(o, 'Daily dose')[0] === '' && /dose range/.test(colv(o, 'Dose note')[0]), 'R3 a dose range gives no daily dose, with a note');
  o = run('exposure', { main: T(['MRN', 'Index'], [['1', '2024-03-01']]), other: T(['MRN', 'Drug', 'Start', 'Stop'], [['1', 'amlodipine-benazepril', '2024-01-01', '2024-06-01']]) }, { mrn: 'MRN', anchor: 'Index', mrn2: 'MRN', drug: 'Drug', xs: 'Start', xe: 'Stop', filter: 'benazepril', by: 'generic', look: 0 });
  ok(o.table.rows.length === 1 && o.table.cols.some((c) => /benazepril/.test(c)), 'M3 in Exposure windows a combination still matches a filter on either drug');
  o = run('medsnorm', { main: M([['1', 'Eliquis', '5 mg twice daily'], ['2', 'Lipitor 40 mg', 'once daily']]) }, P0);
  ok(colv(o, 'Generic name').join() === 'apixaban,atorvastatin' && colv(o, 'Daily dose').join() === '10,40' && colv(o, 'Dose note').join('') === '', 'clean data: brand to generic and daily dose as before');
}

/* ---------------- Tool 13: Phenotype builder ---------------- */
console.log('--- Tool 13 Phenotype builder ---');
{ const runP = (pts, tbl, crit, extra = {}) => RT.runTool(RT.byId.phenotype, { main: pts }, { mrn: 'MRN', name: 'HTN', combine: 'any', crit, ...extra }, { ws: { tables: { BP: tbl } } });
  const pts = T(['MRN', 'Index'], [['1', '2024-06-01'], ['2', ''], ['00123', '2024-06-01']]);
  const bp = T(['MRN', 'Reading date', 'SBP'], [['1', '2024-05-01', 150], ['1', '2024-05-01', 150], ['2', '2014-01-01', 150], ['123', '2024-05-01', 150]]);
  let o = runP(pts, bp, [{ table: 'BP', col: 'SBP', test: 'ge', value: '140', n: 2 }], { idx: 'Index', before: 365, after: 0 });
  ok(colv(o, 'HTN').join() === 'Yes,No,No', 'P5 as before, two rows on one day count as 2 (patient 1 Yes); P11 00123 is not 123');
  ok(/counts every matching row/.test(notes(o)) && /no readable index date/.test(notes(o)), 'P5 and P3 are flagged as open choices');
  o = runP(pts, bp, [{ table: 'BP', col: 'SBP', test: 'ge', value: '140', n: 2, count: 'days' }], { idx: 'Index', before: 365, after: 0 });
  ok(colv(o, 'HTN')[0] === 'No', 'P5 "Separate days only" counts one day once');
  o = runP(pts, bp, [{ table: 'BP', col: 'SBP', test: 'ge', value: '140', n: 1 }], { idx: 'Index', before: 365, after: 0 });
  ok(colv(o, 'HTN')[1] === 'Unknown' && /Unknown when the answer depends on the window/.test(notes(o)), 'P3 a patient with no index date is Unknown when only undated-window records match');
  o = runP(pts, bp, [{ table: 'BP', col: 'SBP', test: 'ge', value: '140', n: 1 }], { idx: 'Index', before: 365, after: 0, noidx: 'any' });
  ok(colv(o, 'HTN')[1] === 'Yes' && /patients with no readable index date/.test(notes(o)), 'P3 "any date" counts them, and flags it');
  o = runP(pts, T(['MRN', 'SBP'], [['1', 150]]), [{ table: 'BP', col: 'SBP', test: 'ge', value: '140' }], { idx: 'Index', before: 30, after: 0 });
  ok(/has no date column, so the window was not applied/.test(notes(o)), 'P4 a rule table with no date column is reported');
  o = runP(pts, bp, [{ table: 'BP', col: 'SBP', test: 'ge', value: '140' }], { combine: 'k2' });
  ok(/only one rule/.test(notes(o)), 'P9 "at least 2 rules" with one rule is reported');
  o = runP(T(['MRN', 'Index'], [['1', '2024-06-01'], ['1', '2023-01-01']]), bp, [{ table: 'BP', col: 'SBP', test: 'ge', value: '140' }], { idx: 'Index', before: 365, after: 0 });
  ok(/more than one patient row with different index dates/.test(notes(o)), 'R3 a patient listed twice with different index dates is reported');
  o = runP(T(['MRN', 'Index'], [['1', '2024-06-01']]), T(['MRN', 'Dx date', 'Code'], [['1', '2024-05-01', 'I63.4']]), [{ table: 'BP', col: 'Code', test: 'code', value: 'I60-I69.9' }], { idx: 'Index', before: 365, after: 0 });
  ok(colv(o, 'HTN')[0] === 'Yes', 'P7 the range I60-I69.9 matches I63.4 (shared fix I)');
}

/* ---------------- Tool 14: Comorbidity scores ---------------- */
console.log('--- Tool 14 Comorbidity scores ---');
{ const P0 = { mrn: 'MRN', code: 'ICD', date: 'Dx date', pmrn: 'MRN', pidx: 'Index', look: 365, which: 'charlson' };
  const Dx = (rows) => T(['MRN', 'ICD', 'Dx date'], rows); const Pt = (rows) => T(['MRN', 'Index'], rows);
  const ci = (o, m) => o.table.rows.find((r) => r[0] === m)[o.table.cols.indexOf('Charlson index')];
  let o = run('comorb', { main: Dx([['1', 'I10; C78.0', '2024-01-01']]), other: Pt([['1', '2024-06-01']]) }, P0);
  ok(ci(o, '1') === 6, 'C1 several codes in one cell are each read (metastatic cancer scores 6)');
  o = run('comorb', { main: Dx([['1', 'C78.0', '2024-08-01'], ['2', 'C78.0', '2024-08-01']]), other: Pt([['1', '2024-06-01'], ['2', '']]) }, P0);
  ok(ci(o, '1') === 0 && ci(o, '2') === '' && /no readable index date/.test(notes(o)), 'C2 a patient with no index date is not scored, and flagged');
  o = run('comorb', { main: Dx([['1', 'C78.0', '2024-08-01'], ['2', 'C78.0', '2024-08-01']]), other: Pt([['1', '2024-06-01'], ['2', '']]) }, { ...P0, noidx: 'all' });
  ok(ci(o, '2') === 6, 'C2 "all codes" scores them from any date');
  ok(RT.resolve(RT.byId.comorb, {}, { main: Dx([]), other: T(['MRN', 'Date of birth', 'Index Date'], []) }).pidx === 'Index Date', 'C3 the index date guess skips "Date of birth"');
  o = run('comorb', { main: Dx([['00123', 'C78.0', '2024-01-01'], ['123', 'I50.9', '2024-01-01']]) }, { ...P0, pmrn: '' });
  ok(ci(o, '00123') === 6 && ci(o, '123') === 1, 'C4 00123 and 123 are different patients');
  ok(RT.resolve(RT.byId.comorb, {}, { main: T(['MRN', 'Diagnosis date', 'ICD code'], []) }).code === 'ICD code', 'C5 the code guess skips "Diagnosis date"');
  o = run('comorb', { main: Dx([['1', '428.0', '2024-01-01']]), other: Pt([['1', '2024-06-01']]) }, P0);
  ok(/1 code looks like ICD-9/.test(notes(o)) && /^Incomplete: ICD-9 codes not scored/.test(o.table.rows[0][o.table.cols.indexOf('Coverage')]), 'C6 ICD-9 codes are warned about, and the patient is marked incomplete (second-pass fix H5: note now counts codes, not rows)');
  o = run('comorb', { main: Dx([['1', 'I50.9', 'unknown'], ['1', 'I50.9', '2020-01-01']]), other: Pt([['1', '2024-06-01']]) }, P0);
  ok(tiles(o).get('codes with an unreadable date (not used)') === 1 && tiles(o).get('codes outside the window') === 1, 'C7 unreadable dates are counted apart from codes outside the window');
  const big = []; for (let i = 0; i < 200000; i++) big.push([String(i % 40000), ['I10', 'E11.9', 'I50.9', 'C78.0', 'J44.9'][i % 5], '2024-01-01']);
  let t0 = Date.now(); o = run('comorb', { main: Dx(big) }, { ...P0, pmrn: '', which: 'both' }); const ms = Date.now() - t0;
  ok(ms < 4000 && o.table.rows.length === 40000, `C8 200k code rows for 40k patients in ${ms} ms`);
  o = run('comorb', { main: Dx([['1', 'I21.9', '2024-01-01'], ['1', 'I50.9', '2024-02-01'], ['1', 'I63.9', '2024-03-01']]), other: Pt([['1', '2024-06-01'], ['1', '2024-06-01']]) }, P0);
  ok(ci(o, '1') === 3 && /appears more than once/.test(notes(o)) && /dated on the index day were counted/.test(notes(o)), 'clean data: MI, heart failure and stroke give Charlson 3; repeated patient row and index-day choice noted');
}

/* ---------------- Tool 15: Stroke and bleeding risk scores ---------------- */
console.log('--- Tool 15 Risk scores ---');
{ const cols = ['Age', 'Sex', 'CHF', 'HTN', 'Diabetes', 'Prior stroke', 'Vascular disease'];
  const P0 = { age: 'Age', sex: 'Sex', chf: 'CHF', htn: 'HTN', dm: 'Diabetes', stroke: 'Prior stroke', vasc: 'Vascular disease' };
  const g = RT.resolve(RT.byId.riskscores, {}, { main: T(['Age', 'Sex', 'Dementia', 'Prior stroke', 'Cerebrovascular disease', 'Peripheral artery disease', 'INR', 'Major bleeding at 1 year'], []) });
  ok(g.stroke === 'Prior stroke' && g.vasc === 'Peripheral artery disease' && !g.inr && !g.bleed, 'S1-S4 guesses skip Dementia, Cerebrovascular, a plain INR value and a follow-up bleeding outcome (shared fix C)');
  // Second pass (Dec 16 2026, Selim's decisions): the female values are required, missing or invalid items are never 0, and
  // the score is given only when every item is known. These checks keep the earlier intent with the new rules.
  const PF = { ...P0, female: 'F' }, ALL = (o) => colv(o, 'CHA2DS2-VASc status');
  let o = run('riskscores', { main: T(cols, [['', 'M', 0, 0, 0, 0, 0], ['80 years', 'M', 0, 0, 0, 0, 0]]) }, PF);
  ok(colv(o, 'CHA2DS2-VASc observed points')[1] === 2 && colv(o, 'CHA2DS2-VASc highest possible')[0] === 2 && /Age 1 missing/.test(notes(o)), 'S5 a blank age is unknown (not "under 65"); "80 years" is read as 80');
  o = run('riskscores', { main: T(cols, [[50, '1', 0, 0, 0, 0, 0], [50, '', 0, 0, 0, 0, 0]]) }, PF);
  ok(colv(o, 'CHA2DS2-VASc')[0] === 0 && colv(o, 'CHA2DS2-VASc')[1] === '' && /Counted as not female \(no sex point\): "1"/.test(notes(o)) && /Sex 1 missing/.test(notes(o)), 'S6 a value that is not female is listed; a blank sex is missing, not male');
  o = run('riskscores', { main: T(cols, [[50, '1', 0, 0, 0, 0, 0]]) }, { ...P0, female: '1' });
  ok(colv(o, 'CHA2DS2-VASc')[0] === 1, 'S6 "1 = female" can be chosen');
  o = run('riskscores', { main: T([...cols, 'eGFR'], [[50, 'M', 0, 0, 0, 0, 0, 90], [50, 'M', 'Unknown', 0, 0, 0, 0, 1]]) }, { ...PF, renal: 'eGFR' });
  ok(colv(o, 'HAS-BLED observed points').join() === '0,1' && colv(o, 'HAS-BLED unknown items')[0] >= 1 && /abnormal renal function: "90"/.test(notes(o)) && /Heart failure 1 missing/.test(notes(o)), 'S7 an eGFR of 90 is invalid (not "abnormal renal"); Unknown is missing');
  o = run('riskscores', { main: T(cols, [[50, 'M', 0, 0, 0, 0, 0]]) }, PF);
  ok(/No column chosen for: [^.]*abnormal renal function/.test(notes(o)) && /uncontrolled hypertension/.test(notes(o)) && colv(o, 'HAS-BLED')[0] === '' && colv(o, 'CHA2DS2-VASc')[0] === 0, 'S8 an item with no column is unknown for everyone, named, and leaves HAS-BLED unavailable; uncontrolled hypertension is one of them');
  o = run('riskscores', { main: T(cols, [[78, 'F', 'Yes', 1, 0, 1, 0], [60, 'M', 0, 0, 0, 0, 0]]) }, PF);
  ok(colv(o, 'CHA2DS2-VASc').join() === '7,0' && ALL(o).every((x) => x === 'Complete'), 'clean data: 78-year-old woman with CHF, HTN and prior stroke scores 7');
}

/* ---------------- Tool 16: Scale scorer ---------------- */
console.log('--- Tool 16 Scale scorer ---');
{ const ph = Array.from({ length: 9 }, (_, i) => `PHQ ${i + 1}`); const tot = (o, n) => colv(o, n);
  let o = run('scales', { main: T(ph, [[1.5, 0, 0, 0, 0, 0, 0, 0, 0]]) }, { scale: 'phq9', items: ph, maxMiss: 0 });
  ok(tot(o, 'PHQ-9 total')[0] === '' && /not an allowed value/.test(tot(o, 'PHQ-9 flags')[0]), 'K1 a PHQ-9 item of 1.5 is not scored');
  const bt = ['Feeding', 'Bathing', 'Grooming', 'Dressing', 'Bowels', 'Bladder', 'Toilet use', 'Transfers', 'Mobility', 'Stairs'];
  o = run('scales', { main: T(bt, [[7, 5, 5, 10, 10, 10, 10, 15, 15, 10]]) }, { scale: 'barthel', items: bt, maxMiss: 0 });
  ok(tot(o, 'Barthel Index total')[0] === '', 'K1 Barthel feeding 7 (allowed 0, 5, 10) is not scored');
  const mixed = ['PHQ 1', 'PHQ 10', 'PHQ 2', 'PHQ 3', 'PHQ 4', 'PHQ 5', 'PHQ 6', 'PHQ 7', 'PHQ 8'].map((x) => x.replace('10', '9'));
  const ticked = ['PHQ 9', 'PHQ 1', 'PHQ 2', 'PHQ 3', 'PHQ 4', 'PHQ 5', 'PHQ 6', 'PHQ 7', 'PHQ 8'];
  o = run('scales', { main: T(ph, [[0, 0, 0, 0, 0, 0, 0, 0, 2]]) }, { scale: 'phq9', items: ticked, maxMiss: 0 });
  ok(/item 9/.test(tot(o, 'PHQ-9 flags')[0]) && /order of the numbers in their names/.test(notes(o)), 'K2 items follow the numbers in the column names (item 9 flag lands on item 9)');
  const ni = ['N1a', 'N1b', 'N1c', 'N2', 'N3', 'N4', 'N5a', 'N5b', 'N6a', 'N6b', 'N7', 'N8', 'N9', 'N10', 'N11'];
  o = run('scales', { main: T(ni, [[1, 0, 0, 1, 1, 1, 2, 0, 2, 0, '', 1, 1, 0, 0]]) }, { scale: 'nihss', items: ni, maxMiss: 1 });
  ok(tot(o, 'NIHSS total')[0] === '' && /not prorated/.test(notes(o)) && /open choice/.test(notes(o)), 'K3 NIHSS with an untestable item is not prorated; total left blank (Q1 open)');
  o = run('scales', { main: T(ph, [[0, 0, 0, 0, 0, 0, 0, 0, 0]]) }, { scale: 'custom', items: ph.slice(0, 4), min: 0, max: 3, rev: '1-3', maxMiss: 0 });
  ok(tot(o, 'Scale total')[0] === 9, 'K4 reverse items written as a range are used');
  ok(/fill in the lowest and highest/.test(err(() => run('scales', { main: T(ph, [[0]]) }, { scale: 'custom', items: ph.slice(0, 2), min: 0, max: '' }))), 'K5 own scale with no highest value stops (shared fix J)');
  o = run('scales', { main: T(ph, [[4, 0, 0, 0, 0, 0, 0, 0, 0]]) }, { scale: 'phq9', items: ph, maxMiss: 0 });
  ok(!/missing/.test(tot(o, 'PHQ-9 flags')[0]), 'K6 an out-of-range item is not also called missing');
  const mo = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'];
  o = run('scales', { main: T([...mo, 'Education'], [[5, 3, 6, 3, 2, 5, 6, '']]) }, { scale: 'moca', items: mo, edu: 'Education', maxMiss: 0 });
  ok(/education missing/.test(tot(o, 'MoCA flags')[0]), 'K7 missing education is flagged');
  o = run('scales', { main: T(ph, [[1, 2, 1, 2, 1, 0, 1, 1, 0], [3, 3, 3, 3, 3, 3, 3, 3, 3]]) }, { scale: 'phq9', items: ph, maxMiss: 0 });
  ok(tot(o, 'PHQ-9 total').join() === '9,27' && tot(o, 'PHQ-9 category').join() === 'Mild,Severe', 'clean data: PHQ-9 totals and bands as before');
}

/* ---------------- Tool 17: Report text miner ---------------- */
console.log('--- Tool 17 Report text miner ---');
{ const F = RT.REPORT_FINDINGS; const mt = (x, k) => RT.mineText(x, F[k]);
  ok(mt('No hemorrhage, scattered chronic microbleeds.', 'cmb').status === 'present', 'X1 negation stops at a comma before a new finding (shared fix H)');
  ok(mt('No acute infarct, hemorrhage, hydrocephalus, extra-axial collection, mass effect or microbleeds.', 'cmb').status === 'absent', 'X2 a long negated list keeps the "No" (shared fix H)');
  ok(mt('Microbleeds: none.', 'cmb').status === 'absent' && mt('Microbleeds: 0', 'cmb').status === 'absent', 'X3 "Microbleeds: none / 0" read as Absent (shared fix H)');
  ok(mt('Small scalp hematoma.', 'ich').status === '' && mt('Left subdural hematoma.', 'ich').status === '' && mt('Lobar hematoma in the left parietal lobe.', 'ich').status === 'present', 'X4 scalp and subdural hematomas are not ICH; lobar hematoma is');
  ok(mt('Mild mass effect without midline shift.', 'shift').status === 'absent' && mt('Mild mass effect without midline shift.', 'mass').status === 'present', 'X5 mass effect is its own finding; midline shift reads Absent');
  let r = mt('Series 7 image 22 shows a microbleed.', 'cmb'); ok(r.count !== 22 && /not read as a count/.test(r.flags.join()), 'X6 an image number is not read as a count');
  r = mt('Since 2019 two new microbleeds.', 'cmb'); ok(r.count === 2, 'X6 "since 2019 two new microbleeds" counts 2');
  r = mt('Lobar microbleeds (n=5).', 'cmb'); ok(r.count === 5, 'X6 a count after the term "(n=5)" is read');
  r = mt('12 lobar microbleeds and 3 deep microbleeds.', 'cmb'); ok(r.count === 12 && /more than one count/.test(r.flags.join()), 'X6 two counts: the largest kept and marked (Q3 open)');
  ok(mt('Aneurysm measuring 4 x 3 mm.', 'aneurysm').size === 4, 'X7 "4 x 3 mm" gives 4 mm');
  r = mt('Aneurysm previously 5 mm, now 7 mm.', 'aneurysm'); ok(r.size === 7 && /latest used/.test(r.flags.join()), 'X7 the size after "now" is used and marked');
  ok(mt('Fazekas grade II.', 'fazekas').grade === 2, 'X8 Roman numerals are read');
  r = mt('Fazekas 1-2.', 'fazekas'); ok(r.grade == null && /range 1-2/.test(r.flags.join()), 'X8 a range is flagged, not cut to 1');
  r = mt('Fazekas periventricular 2, deep 1.', 'fazekas'); ok(r.status === 'present' && /periventricular 2, deep 1/.test(r.flags.join()), 'X8 regional grades are kept as written');
  r = mt('History of ICH in 2019.', 'ich'); ok(r.status === 'history', 'X9 history wording is its own answer'); ok(RT.mineText('History of ICH in 2019.', F.ich, { hist: 'present' }).status === 'present', 'X9 or counts as Present when chosen');
  ok(mt('No microbleeds.', 'cmb').status === 'absent' && mt('Three lobar microbleeds.', 'cmb').count === 3 && mt('Fazekas grade 2.', 'fazekas').grade === 2 && mt('4 mm aneurysm.', 'aneurysm').size === 4, 'clean data: the sentences that read right before still do');
  const o = run('textmine', { main: T(['Report'], [['Small scalp hematoma.'], ['Fazekas 1-2.']]) }, { text: 'Report', find: ['ich', 'fazekas'], snip: true });
  ok(colv(o, 'Fazekas grade check')[1] === 'range 1-2: no single grade' && colv(o, 'Intracerebral hemorrhage')[0] === 'Not mentioned', 'the tool adds a check column only where something is marked');
}

/* ---------------- Tool 18: Test chooser ---------------- */
console.log('--- Tool 18 Test chooser ---');
{ const pick = (o) => o.report.find((r) => r.type === 'pick'); const pval = (o) => tiles(o) && o.report.find((r) => r.type === 'tiles').items[1][0];
  let o = run('testchoose', { main: T(['Grp', 'Out'], [['A', 0], ['A', 1], ['A', 0], ['B', 1], ['B', 1], ['B', 0]]) }, { goal: 'compare', out: 'Out', grp: 'Grp', otype: 'auto' });
  ok(/Fisher|Chi-square/.test(pick(o).main), 'S1 a 0/1 outcome gets the categories test (shared fix C)');
  o = run('testchoose', { main: T(['Grp', 'Out'], [['A', 'yes'], ['A', 'NO'], ['A', 'yes'], ['B', 'Yes'], ['B', 'No'], ['B', 'No ']]) }, { goal: 'compare', out: 'Out', grp: 'Grp', otype: 'auto' });
  ok(o.table.rows[0][2].split(';').length === 2 && /treated as one/.test(notes(o)), 'S2 "Yes" and "yes" are one category (2x2, not 2x4)');
  o = run('testchoose', { main: T(['Before', 'After'], [['yes', 'no'], ['yes', 'no'], ['yes', 'no'], ['yes', 'no'], ['no', 'no'], ['yes', 'yes']]) }, { goal: 'paired', out: 'Before', grp: 'After', otype: 'cat' });
  ok(pick(o).main === 'McNemar test' && /McNemar/.test(notes(o)), 'S3 paired categories run McNemar, as the card says');
  ok(String(pval(o)) === '0.13' && /exact \(binomial\)/.test(notes(o)), 'S3 4 changes one way, 0 the other: exact p 0.125 (shown 0.13)');
  o = run('testchoose', { main: T(['Grp', 'Out'], [['A', 1], ['A', 2], ['A', '<5'], ['B', 4], ['B', 'n/a'], ['B', 6], ['', 3]]) }, { goal: 'compare', out: 'Out', grp: 'Grp', otype: 'num' });
  ok(/2 outcome values are not a number/.test(notes(o)) && /1 row has no group/.test(notes(o)), 'S4 rows left out are counted');
  o = run('testchoose', { main: T(['Grp', 'Out'], [['A', 1], ['A', 2], ['B', 4], ['B', 5], ['Unknown', 3], ['Unknown', 3]]) }, { goal: 'compare', out: 'Out', grp: 'Grp', otype: 'num' });
  ok(/2 rows with "Unknown" in the group column were left out/.test(notes(o)) && o.table.rows.length === 2, 'S5 an Unknown group is left out and counted');
  o = run('testchoose', {}, { goal: 'compare', otype: 'auto', ng: '2', normal: 'unsure' });
  ok(o.table.rows.length === 3 && /Chi-square/.test(o.table.rows[2][1]), 'S6 without a table, advice is given for each outcome type');
  o = run('testchoose', { main: T(['Grp', 'Out'], [['A', 1], ['A', 2], ['A', 3], ['B', 4], ['B', 5], ['B', 6], ['B', 7]]) }, { goal: 'compare', out: 'Out', grp: 'Grp', otype: 'num' });
  ok(String(pval(o)) === '0.06' && /exact p-value/.test(notes(o)), 'S7 [1,2,3] vs [4,5,6,7] gives the exact p 2/35 = 0.057');
  ok(Math.abs(RT.exactMW([1, 2, 3], [4, 5, 6, 7]) - 2 / 35) < 1e-12 && Math.abs(RT.exactWilcoxon([12, 14, 13, 17, 9.5], [10, 11, 9, 12, 8]) - 2 / 32) < 1e-12 && RT.exactMW([1, 1, 2], [3, 4]) === null, 'S7 exact p-values are 2/35 and 2/32; ties fall back to the approximation');
  o = run('testchoose', { main: T(['Before', 'After'], [[10, 12], [11, 14], [9, 13], [12, 17], [8, 9.5]]) }, { goal: 'paired', out: 'Before', grp: 'After', otype: 'num' });
  ok(/0\.06/.test(String(pval(o))), 'S7 exact Wilcoxon: 5 pairs all up gives p 2/32 = 0.0625');
}

/* ---------------- Tool 19: Propensity matcher ---------------- */
console.log('--- Tool 19 Propensity matcher ---');
{ const mk = (n, f) => { const rows = []; for (let i = 0; i < n; i++) rows.push(f(i)); return rows; };
  const base = mk(80, (i) => [i < 30 ? 1 : 0, 40 + (i * 7) % 40, ['Female', 'Male', 'male', 'MALE '][i % 4], ['A', 'B', ''][i % 3]]);
  const P0 = { trt: 'Treated', covs: ['Age', 'Sex'], ratio: '1', cal: 0.2, seed: 7 };
  ok(/mostly numbers but has text/.test(err(() => run('psm', { main: T(['Treated', 'Age', 'Sex', 'Site'], base.map((r, i) => (i === 3 ? [r[0], '90+', r[2], r[3]] : r))) }, P0))), 'M1 "90+" in Age stops with a message (shared fix F)');
  let o = run('psm', { main: T(['Treated', 'Age', 'Sex', 'Site'], base) }, P0);
  const bal = extra(o, /Balance/); ok(bal.rows.length === 2 && bal.rows[1][0] === 'Sex = Male' && /treated as one/.test(notes(o)), 'M2 "Male", "male" and "MALE " are one category');
  const o2 = run('psm', { main: T(['Treated', 'Age', 'Sex', 'Site'], base) }, P0);
  ok(JSON.stringify(o.table.rows) === JSON.stringify(o2.table.rows) && /Random seed 7/.test(notes(o)), 'M3 the same seed gives the same matched set, and the seed is stated');
  { let first = 0; const N = 2000; for (let sd = 1; sd <= N; sd++) { const rnd = RT.rng(sd); const a = [0, 1, 2, 3, 4]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } if (a[0] === 0) first++; }
    ok(first / N > 0.15 && first / N < 0.25, `M3 the shuffle is fair: the first patient stays first in ${RT.round((first / N) * 100, 1)}% of seeds (about 20% expected)`); }
  o = run('psm', { main: T(['Treated', 'Age', 'Sex', 'Site'], [...base, ['Unknown', 50, 'Male', 'A']]) }, P0);
  ok(tiles(o).get('left out (treatment not readable)') === 1, 'M4 an unreadable treatment is counted (shared fix D)');
  ok(/caliper must be a number above 0/.test(err(() => run('psm', { main: T(['Treated', 'Age', 'Sex', 'Site'], base) }, { ...P0, cal: 0 }))), 'M5 a caliper of 0 stops (shared fix J)');
  o = run('psm', { main: T(['Treated', 'Age', 'Sex', 'Site'], base) }, { ...P0, exact: 'Site', cal: 5 });
  const roleSite = o.table.rows.map((r) => r[3]); ok(!roleSite.includes('') && /no value in "Site"/.test(notes(o)), 'M6 patients with a blank exact-match value are not matched');
  o = run('psm', { main: T(['Treated', 'Age', 'Sex', 'Site'], base) }, { ...P0, ratio: '2', cal: 5 });
  ok(/counts each control as 1\/k/.test(notes(o)) && extra(o, /Balance/).rows.every((r) => typeof r[2] === 'number'), 'R1 1:2 balance is weighted 1/k');
}
/* ---------------- Tool 20: Sensitivity runner ---------------- */
console.log('--- Tool 20 Sensitivity runner ---');
{ let sd = 3; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const rows = Array.from({ length: 300 }, (_, i) => { const age = 50 + Math.floor(rnd() * 40), ex = rnd() < 0.4 ? 1 : 0; const mrs = Math.min(6, Math.max(0, Math.round(1 + 0.04 * (age - 50) + ex + 1.5 * (rnd() - 0.5)))); return ['P' + i, ex, age, rnd() < 0.5 ? 'F' : 'M', mrs, mrs >= 3 ? 1 : 0, i % 10 === 0 ? 'Site B' : 'Site A', i % 5 === 0 ? '1.0' : '0']; });
  const tb = T(['ID', 'Statin', 'Age', 'Sex', 'mRS 90 days', 'Poor outcome', 'Site', 'Flag'], rows);
  const P0 = { out: 'Poor outcome', otype: 'bin', exp: 'Statin', covs: ['Age'] };
  const row = (o, l) => o.table.rows.find((r) => r[0] === l); const ci = (o, n) => o.table.cols.indexOf(n);
  // V1
  let o = run('sens', { main: tb }, { ...P0, out: 'mRS 90 days' });
  ok(o.table.rows[0][3] === '' && /read as Yes\/No but holds other numbers \(2, 3, 4/.test(o.table.rows[0][7]), 'V1 a score column read as Yes/No is not run, and the message names the other numbers');
  o = run('sens', { main: tb }, { ...P0, out: 'mRS 90 days', ocut: '3' });
  const pr = run('sens', { main: tb }, P0);
  ok(o.table.rows[0][3] === pr.table.rows[0][3] && o.table.rows[0][3] !== '', 'V1 with a cut-off of 3 the score gives the same result as "Poor outcome"');
  o = run('sens', { main: tb }, { ...P0, exp: 'Age' });
  ok(/exposure "Age" is read as Yes\/No but holds other numbers/.test(o.table.rows[0][7]), 'V1 the same check applies to the exposure');
  ok(pr.table.rows[0][7] === '', 'V1 a real 1/0 outcome runs with no note');
  // V2
  o = run('sens', { main: tb }, { ...P0, vars: [{ label: 'Also adjust for sex (typo)', kind: 'addcov', col: 'Sexx' }] });
  ok(row(o, 'Also adjust for sex (typo)')[3] === '' && /"Sexx" is not in the table/.test(row(o, 'Also adjust for sex (typo)')[7]), 'V2 a missing extra covariate is named and the analysis is not run');
  ok(/1 analysis not run/.test(JSON.stringify(o.report)) || tiles(o).get('analysis not run') === 1, 'V2 a tile counts the analyses not run');
  // V4
  o = run('sens', { main: tb }, { ...P0, vars: [{ label: 'blank', kind: 'exclge', col: 'Age', value: '' }, { label: 'text', kind: 'exclge', col: 'Age', value: 'old' }] });
  ok(/no value was given/.test(row(o, 'blank')[7]) && row(o, 'blank')[1] === '', 'V4 an exclusion with no value is not run (it removed every row before)');
  ok(/"old" is not a number/.test(row(o, 'text')[7]), 'V4 a ≥ exclusion needs a number');
  // V5
  o = run('sens', { main: tb }, { ...P0, vars: [{ label: 'Exclude Flag = 1', kind: 'excl', col: 'Flag', value: '1' }, { label: 'Exclude Site b', kind: 'excl', col: 'Site', value: ' site b ' }] });
  ok(row(o, 'Exclude Flag = 1')[1] === 240 && /60 by the exclusion/.test(row(o, 'Exclude Flag = 1')[ci(o, 'Rows left out')]), 'V5 "1" removes the 60 rows holding "1.0"');
  ok(row(o, 'Exclude Site b')[1] === 270, 'V5 text exclusions ignore case and spaces');
  // fix 5: rows left out with reasons
  const t3 = T(tb.cols, rows.map((r, i) => i < 4 ? [r[0], 'maybe', ...r.slice(2)] : i < 7 ? [...r.slice(0, 5), '?', ...r.slice(6)] : i < 9 ? [r[0], r[1], '', ...r.slice(3)] : r));
  o = run('sens', { main: t3 }, P0);
  ok(o.table.rows[0][1] === 291 && /4 exposure not readable; 3 outcome not readable; 2 a covariate missing/.test(o.table.rows[0][ci(o, 'Rows left out')]), 'fix 5 each analysis says how many rows were left out and why');
  // V3 pipeline
  const ws = RT.sampleWorkspace(); const steps = [
    { id: 's1', tool: 'phenotype', inputs: { main: 'Cohort' }, params: { mrn: 'MRN', name: 'HTN', combine: 'any', idx: 'Index Date', before: 365, after: 0, crit: [{ label: 'code', table: 'Diagnoses', col: 'ICD-10 Code', test: 'code', value: 'I10' }] } },
    { id: 's2', tool: 'sens', inputs: { main: '@prev' }, params: { out: 'HTN', otype: 'bin', exp: 'Anticoagulant', covs: [], vars: [{ label: 'before 3650', kind: 'step', step: 1, setting: 'before', value: '3650' }, { label: 'befor (typo)', kind: 'step', step: 1, setting: 'befor', value: '3650' }, { label: 'step 9', kind: 'step', step: 9, setting: 'before', value: '3650' }, { label: 'step 2 (itself)', kind: 'step', step: 2, setting: 'out', value: 'x' }] } }];
  const r = RT.runPipeline(ws, steps); o = r[1];
  ok(!o.error && row(o, 'before 3650')[3] !== '' && row(o, 'before 3650')[3] !== row(o, 'Main analysis')[3], 'V3 a correct step setting still reruns and changes the result');
  ok(/has no setting "befor"; its settings are .*before/.test(row(o, 'befor (typo)')[7]) && row(o, 'befor (typo)')[3] === '', 'V3 a wrong setting key is not run and the valid keys are listed');
  ok(/step 9 is not an earlier step; use a number from 1 to 1/.test(row(o, 'step 9')[7]) && /not an earlier step/.test(row(o, 'step 2 (itself)')[7]), 'V3 a step number that does not exist (or is this step) is not run');
  // R3: separation / infinite estimates kept off the plot
  const sep = T(['E', 'O', 'A'], Array.from({ length: 40 }, (_, i) => [i < 20 ? 1 : 0, i < 20 ? 1 : (i % 3 === 0 ? 1 : 0), i]));
  o = run('sens', { main: sep }, { out: 'O', otype: 'bin', exp: 'E', covs: [] });
  const fp = o.report.find((x) => x.type === 'forest');
  ok(/separation/.test(o.table.rows[0][7]) && fp.rows.every((x) => x.slice(1).every(Number.isFinite)), 'R3 separation is named and no infinite or zero value reaches the forest plot');
  // example still runs
  o = run('sens', { main: RT.sampleWorkspace().tables.Cohort }, { out: 'ICH at follow-up', exp: 'Anticoagulant', covs: ['Age', 'Hypertension'], vars: [{ label: 'No covariates', kind: 'nocov' }, { label: 'Without implausible ages', kind: 'exclge', col: 'Age', value: '120' }, { label: 'Poor outcome (mRS 3 or more)', kind: 'ocut', col: 'mRS 90 days', value: '3' }] });
  ok(o.table.rows.length === 4 && o.table.rows.filter((x) => x[3] !== '').length === 4, 'the built-in example still runs all four analyses');
}
/* ---------------- Tool 21: REDCap builder ---------------- */
console.log('--- Tool 21 REDCap builder ---');
{ const rc = (o, n) => o.table.rows.find((r) => r[0] === n) || [];
  const L = (rows) => T(['Variable', 'Label', 'Type', 'Choices'], rows);
  let o = run('redcap', { main: L([['smoker', 'Current smoker', 'radio', '0=No|1=Yes'], ['mrs', 'mRS', 'radio', '0=No symptoms|1=No significant disability|6=Dead']]) }, { mode: 'list' });
  ok(rc(o, 'smoker')[5] === '0, No | 1, Yes' && rc(o, 'mrs')[5] === '0, No symptoms | 1, No significant disability | 6, Dead', 'R1 list mode keeps the codes as written (0=No stays 0, mRS 6 stays 6)');
  o = run('redcap', { main: L([['smoker', 'Smoker', 'radio', '0, No | 1, Yes'], ['aura', 'Migraine', 'radio', '1=Without aura|2=With aura, prolonged'], ['c', 'C', 'radio', '0: No; 1: Yes'], ['d', 'D', 'radio', '0=No,1=Yes'], ['e', 'E', 'radio', 'Low|Medium|High']]) }, { mode: 'list' });
  ok(rc(o, 'smoker')[5] === '0, No | 1, Yes' && rc(o, 'aura')[5] === '1, Without aura | 2, With aura, prolonged', 'R2 REDCap\'s own "0, No | 1, Yes" and a comma inside a label are read right');
  ok(rc(o, 'c')[5] === '0, No | 1, Yes' && rc(o, 'd')[5] === '0, No | 1, Yes', 'R2 "0: No; 1: Yes" and "0=No,1=Yes" are read right');
  ok(rc(o, 'e')[5] === '1, Low | 2, Medium | 3, High' && /numbered from 1 in the order written: e/.test(notes(o)), 'R2 choices with no codes are numbered in the order written, with a note');
  ok(/code 1 is used twice/.test(err(() => run('redcap', { main: L([['x', 'X', 'radio', '1=A|1=B']]) }, { mode: 'list' }))), 'R1 a code used twice stops');
  ok(/some choices have a code and some do not/.test(err(() => run('redcap', { main: L([['x', 'X', 'radio', '1=A|B']]) }, { mode: 'list' }))), 'R1 a mix of coded and uncoded choices stops');
  o = run('redcap', { main: L([['symptoms', 'Symptoms', 'checkbox', '1=Headache|2=Weakness'], ['site', 'Site', 'dropdown', '1=A|2=B'], ['tick', 'T', 'tick all that apply', '1=A|2=B'], ['mc', 'M', 'multiple choice', '1=A|2=B']]) }, { mode: 'list' });
  ok(rc(o, 'symptoms')[3] === 'checkbox' && rc(o, 'tick')[3] === 'checkbox' && rc(o, 'site')[3] === 'dropdown' && rc(o, 'mc')[3] === 'radio', 'R3 checkbox and "tick all that apply" become checkbox; dropdown stays dropdown; "multiple choice" stays radio');
  o = run('redcap', { main: T(['Age', 'SBP'], [[45, 120], [88, 165], [60, 140], [71, 130]]) }, { mode: 'data' });
  ok(rc(o, 'age')[8] === '' && rc(o, 'age')[9] === '', 'R4 number limits are blank by default');
  o = run('redcap', { main: T(['Age'], [[45], [88]]) }, { mode: 'data', limits: 'data' });
  ok(rc(o, 'age')[8] === 45 && rc(o, 'age')[9] === 88, 'R4 limits from the data only when asked');
  o = run('redcap', { main: T(['Visit date'], [['05/01/2024'], ['06/12/2024'], ['07/03/2024']]) }, { mode: 'data' });
  ok(rc(o, 'visit_date')[7] === 'date_ymd', 'R5 US-style dates become date fields');
  o = run('redcap', { main: T(['Pain level'], Array.from({ length: 30 }, (_, i) => [['Low', 'Medium', 'High'][i % 3]])) }, { mode: 'data' });
  ok(rc(o, 'pain_level')[5] === '1, Low | 2, Medium | 3, High' && /ordered scale/.test(notes(o)), 'R6 codes follow the order values first appear, with a note to check ordered scales');
  o = run('redcap', { main: T(['Pain level'], Array.from({ length: 30 }, (_, i) => [['Low', 'Medium', 'High'][i % 3]])) }, { mode: 'data', order: 'alpha' });
  ok(rc(o, 'pain_level')[5] === '1, High | 2, Low | 3, Medium', 'R6 alphabetical order is still available');
  o = run('redcap', { main: T(['First Name', 'Birth Date', 'ZIP', 'City', 'Admission date', 'Age', 'Drug name'], [['A', '1950-01-01', '05590', 'Rochester', '2024-01-02', 74, 'aspirin'], ['B', '1960-02-02', '55902', 'Austin', '2024-02-03', 64, 'warfarin']]) }, { mode: 'data' });
  const ids = o.table.rows.filter((r) => r[10] === 'y').map((r) => r[0]).join(',');
  ok(ids === 'first_name,birth_date,zip,city,admission_date', 'R7 admission date and city are marked; "Drug name" is not');
  ok(rc(o, 'zip')[7] === '' && rc(o, 'zip')[3] === 'text', 'R7 ZIP is a text field so leading zeros stay');
  ok(/Marked as identifiers .*admission_date \(full date\)/.test(notes(o)), 'R7 the marked fields are listed with the reason');
  o = run('redcap', { main: T(['Admission date'], [['2024-01-02']]) }, { mode: 'data', dateid: 'no' });
  ok(rc(o, 'admission_date')[10] === '', 'R7 date marking can be turned off');
  o = run('redcap', { main: T(['Outcome'], Array.from({ length: 20 }, (_, i) => [['Home, independent', 'Home independent', 'Rehab|SNF', 'Died'][i % 4]])) }, { mode: 'data' });
  ok(rc(o, 'outcome')[5] === '1, Home, independent | 2, Home independent | 3, Rehab/SNF | 4, Died' && /read the same apart from commas/.test(notes(o)), 'R8 commas are kept, a bar becomes "/", and look-alike choices are flagged');
  o = run('redcap', { main: T(['On statin'], [['Y'], ['N'], ['Y'], ['N']]) }, { mode: 'data' });
  ok(/stores 1 for yes and 0 for no; this table holds "Y", "N"/.test(notes(o)), 'R9 a Y/N column gets the 1/0 recode note');
  o = run('redcap', { main: T(['Flag'], [[0], [1], [0]]) }, { mode: 'data' });
  ok(!/stores 1 for yes/.test(notes(o)), 'R9 no note when the data is already 1/0');
}
/* ---------------- Tool 22: Stats-ready export ---------------- */
console.log('--- Tool 22 Stats-ready export ---');
{ const file = (o, ext) => o.report.find((x) => x.type === 'files').files.find((f) => f.name.endsWith(ext)).data;
  const dict = (o) => new Map(extra(o, /dictionary/).rows.map((r) => [r[0], r[3]]));
  let o = run('statsexport', { main: T(['Sex 0 female 1 male', 'Smoker'], [[0, 'yes'], [1, 'no'], [1, 'Yes'], [0, 'No']]) }, {});
  ok(dict(o).get('sex_0_female_1_male') === '0 and 1, no labels' && !/sex_0_female_1_male 1 "Yes"/.test(file(o, '.sps')) && !/label values sex_0/.test(file(o, '.do')), 'E1 a column of only 0 and 1 gets no Yes/No labels by default');
  ok(dict(o).get('smoker') === '1 = Yes; 0 = No' && /VALUE LABELS smoker 1 "Yes" 0 "No"/.test(file(o, '.sps')), 'E1 a column of yes/no words still gets Yes/No labels');
  ok(/plain 0\/1 numbers with no value labels: Sex 0 female 1 male/.test(notes(o)), 'E1 a note names the 0/1 columns left unlabelled');
  o = run('statsexport', { main: T(['Flag'], [[0], [1]]) }, { zol: 'yesno' });
  ok(dict(o).get('flag') === '1 = Yes; 0 = No', 'E1 Yes/No labels for 0/1 columns when asked');
  const lv = ['A', 'B', 'A', 'B', 'A', 'B'];
  o = run('statsexport', { main: T(['Treatment arm assigned at randomisation', 'Treatment arm assigned at randomization'], lv.map((x, i) => [x, lv[(i + 1) % 6]])) }, {});
  const defs = file(o, '.do').match(/label define (\S+)/g).map((x) => x.split(' ')[2]);
  ok(defs.length === 2 && new Set(defs).size === 2 && defs.every((x) => x.length <= 32), 'E2 two long names that share 28 characters get different Stata label names');
  o = run('statsexport', { main: T(['Admission date of the patient to the hospital A', 'Admission date of the patient to the hospital B'], [['2024-01-01', '2024-01-02']]) }, {});
  const gens = file(o, '.do').match(/gen (\S+)/g).map((x) => x.split(' ')[1]);
  ok(new Set(gens).size === 2 && gens.every((g) => !o.table.cols.includes(g)), 'E2 new Stata date variables never clash with each other or with existing names');
  const pain = Array.from({ length: 30 }, (_, i) => [['Low', 'Medium', 'High'][i % 3], ['Never', 'Former', 'Current', 'Unknown', 'NA'][i % 5]]);
  o = run('statsexport', { main: T(['Pain level', 'Smoking'], pain) }, {});
  ok(dict(o).get('pain_level') === '1 = Low; 2 = Medium; 3 = High' && /ordered scale/.test(notes(o)), 'E3 codes follow the order values first appear, with a note to check ordered scales');
  ok(/look like missing-value answers .*"Smoking" \("Unknown", "NA"\)/.test(notes(o)) && dict(o).get('smoking') === '1 = Never; 2 = Former; 3 = Current; 4 = Unknown; 5 = NA', 'E3 Unknown and NA stay as categories by default (Q2 open), and a note points them out');
  o = run('statsexport', { main: T(['Pain level', 'Smoking'], pain) }, { miss: 'unknown; na' });
  ok(dict(o).get('smoking') === '1 = Never; 2 = Former; 3 = Current' && colv(o, 'smoking').filter((x) => x === '').length === 12 && /Written as missing \(blank\): 12 in "Smoking"/.test(notes(o)), 'E3 listed values are written as missing and counted');
  o = run('statsexport', { main: T(['Pain level'], pain.map((r) => [r[0]])) }, { order: 'alpha' });
  ok(dict(o).get('pain_level') === '1 = High; 2 = Low; 3 = Medium', 'E3 alphabetical order is still available');
  o = run('statsexport', { main: T(['If', 'Function', 'Grp'], [[1, 2, 'a'], [3, 4, 'b'], [5, 6, 'a'], [7, 8, 'b'], [9, 1, 'a']]) }, {});
  ok(/`if` = "If"/.test(file(o, '.R')) && /d\$`grp` <- factor\(d\$`grp`/.test(file(o, '.R')) && !/[^`]\bif = /.test(file(o, '.R')), 'E7 R names are written in backticks, so "if" and "function" work');
}
/* ---------------- Tool 23: De-identifier leftover ---------------- */
console.log('--- Tool 23 De-identifier leftover ---');
{ let o = run('deid', { main: T(['MRN', 'Visit date'], [['1', '2024-01-05'], ['2', '2024-02-05']]) }, { mrn: 'MRN', drop: [], scrub: [] });
  ok(/HIPAA Safe Harbor removes every date part except the year/.test(notes(o)), 'risk note: shifted dates are named as not meeting Safe Harbor');
  o = run('deid', { main: T(['MRN', 'Age'], [['1', 50], ['2', 60]]) }, { mrn: 'MRN', drop: [], scrub: [] });
  ok(!/Safe Harbor/.test(notes(o)), 'risk note: no note when there are no dates');
}
/* ---------------- Tool 24: Search builder ---------------- */
console.log('--- Tool 24 Search builder ---');
{ const sr = (concepts, P = {}) => RT.runTool(RT.byId.search, {}, { concepts, ...P }, {});
  const blk = (o, n) => (o.report.find((x) => x.type === 'copy' && x.title.startsWith(n)) || o.report.find((x) => (x.title || x.label || '').startsWith(n)) || {});
  const txt = (o) => JSON.stringify(o.report);
  let o = sr([{ name: 'CT' }, { name: 'AI' }, { name: 'hemorrhage' }]);
  ok(o.table.rows.every((r) => r[1] === '(no heading in the built-in list)') && !/thrombectomy|Migraine|Cerebral Hemorrhage/.test(txt(o)), 'B1 "CT", "AI" and "hemorrhage" no longer pick an unrelated or narrower heading');
  o = sr([{ name: 'cerebral microbleeds' }, { name: 'Intracerebral hemorrhage' }]);
  ok(o.table.rows[1][1] === 'Cerebral Hemorrhage' && /got the heading for "microbleeds"/.test(notes(o)) && !/"Intracerebral hemorrhage" got/.test(notes(o)), 'B1 whole words still match, with a note; an exact name (any case) needs no note');
  o = sr([{ name: 'susceptibility weighted imaging' }]);
  ok(!/T2\*/.test(txt(o)) && /T2 star/.test(txt(o)), 'B2 "T2*" (a truncation) is written as "T2 star"');
  o = sr([{ name: 'alzheimer disease' }]);
  const em = (txt(o).match(/Alzheimer[^:]*:ti,ab,kw/g) || []);
  ok(em.length && em.every((x) => !/Alzheimer's/.test(x)) && /apostrophe was taken out/.test(notes(o)), 'B3 Embase phrases carry no apostrophe, with a note');
  o = sr([{ name: 'stroke' }], { humans: true, design: 'rct' });
  ok(/Scopus string has no humans-only limit and study design filter/.test(notes(o)) && /not a validated filter/.test(notes(o)), 'B4 the Scopus string says it has no humans or design filter');
  ok(/start year \(2024\) is after the end year \(2015\)/.test(err(() => sr([{ name: 'stroke' }], { from: 2024, to: 2015 }))), 'B5 a reversed year range stops');
  o = sr([{ name: 'alzheimer disease' }, { name: 'atrial fibrillation' }, { name: 'prevalence' }]);
  ok(!/"AD\[tiab\]|\bAD\[tiab\]|\bAF\[tiab\]|frequency\[tiab\]/.test(txt(o)) && /Left out of the text words.*AD.*AF.*frequency/.test(notes(o)), 'B6 two-letter abbreviations and broad words are left out by default and named');
  o = sr([{ name: 'atrial fibrillation', terms: 'AF' }]);
  ok(/AF\[tiab\]/.test(txt(o)), 'B6 an abbreviation typed as an extra synonym is kept');
  o = sr([{ name: 'atrial fibrillation' }], { broad: true });
  ok(/AF\[tiab\]/.test(txt(o)), 'B6 the option brings them back');
  o = sr([{ name: 'superficial siderosis' }]);
  ok(/worth checking in the MeSH browser: Hemosiderosis/.test(notes(o)), 'risk: doubtful headings are pointed out');
}
/* ---------------- Tool 25: Number consistency checker ---------------- */
console.log('--- Tool 25 Number consistency checker ---');
{ const ck = (x) => RT.checkNumbers(x).out; const has = (x, re) => ck(x).some((r) => re.test(r[1] + ': ' + r[2]));
  ok(has('Of all patients (N = 200), 45 (37.5%) had atrial fibrillation.', /^Check: 45 is 22.5% of N = 200, not 37.5%/), 'N1 "n (x%)" is checked against the stated N, as a Check');
  ok(!ck('Of all patients (N = 200), 90 (45%) had atrial fibrillation; women n = 120 (60%) of N = 200.').length, 'N1 a matching n (x%) and an "n = 120 (60%)" are not flagged');
  ok(!ck('In the subgroup (n = 80) 20 (25%) bled, of N = 200 overall.').length, 'N1 any stated total that fits is accepted');
  ok(has('HR 0.75 (95% CI 0.60-0.94), p < 0.001.', /^Check: p < 0.001 but the CI implies p of about 0.01/), 'N2 p < 0.001 is compared with the p implied by the CI');
  ok(!ck('HR 0.50 (95% CI 0.40-0.62), p < 0.001.').length, 'N2 a p < that fits the CI passes');
  ok(!ck('Patients took aspirin or clopidogrel 75 mg (range 100 to 325 mg in the other arm).').length, 'N3 the word "or" is not read as an odds ratio');
  ok(has('The odds ratio was 2.5 (95% CI 1.1 to 2.2).', /outside its CI/), 'N3 "odds ratio" in lower case is still checked');
  ok(!ck('Admissions rose by 150% over the decade.').length && has('Of these, 150% were women.', /150% is over 100/), 'N4 a rise over 100% is not flagged; a share over 100% still is');
  ok(has('Atrial fibrillation was present in 37.5% (45/200).', /^Problem: 45\/200 is 22.5%, not 37.5%/) && !ck('present in 22.5% (45/200).').length, 'N5 "x% (n/N)" is checked');
  ok(has('The mean difference was -2.1 (95% CI -1.5 to -0.4).', /estimate -2.1 is outside its CI -1.5 to -0.4/) && !ck('The mean difference was -0.9 (95% CI -1.5 to -0.4).').length, 'N6 a mean difference outside its CI is flagged; one inside passes');
  ok(has('beta 0.3 (95% CI 0.5 to 0.1)', /wrong way/), 'N6 a CI written the wrong way round is flagged');
}
/* ---------------- Tool 26: Acronym and reference checker ---------------- */
console.log('--- Tool 26 Acronym and reference checker ---');
{ const chk = (b, r = '', o) => RT.checkRefs(b, r, o).out.map((x) => `${x[1]}: ${x[2]}`);
  const refs3 = '1. Smith J. Paper one. Stroke. 2020;51:1-5.\n2. Lee K. Paper two. Neurology. 2021;96:10-20.\n3. Patel R. Paper three. Lancet Neurol. 2019;18:5-9.';
  ok(!chk('Intracerebral hemorrhage (ICH) is common [1]. ICH after anticoagulation [2,3] is severe. ICH recurs.', refs3).length, 'clean text still passes');
  ok(chk('ICH is common. Intracerebral hemorrhage (ICH) was studied. ICH recurs [1-3].', refs3).some((x) => /ICH is used before it is defined/.test(x)), 'use before definition still found');
  const r1 = '1. Smith J. Paper one. Stroke.\n2021. doi:10.1161/STROKE.1\n2. Lee K. Paper two. Neurology. 2021;96:10-20.';
  ok(!chk('Text [1,2].', r1).length && RT.checkRefs('Text [1,2].', r1).nRefs === 2, 'F1 a wrapped line starting "2021." joins the reference above');
  ok(chk('Text [1,2,4].', '1. A. T. 2020.\n2. B. T. 2020.\n4. C. T. 2020.').some((x) => /number 3 is missing/.test(x)), 'F1 a real gap in the numbers is still found');
  ok(!chk('Patients with ICH (8) and SAH (4) were included [1-3]. Intracerebral hemorrhage (ICH) and subarachnoid hemorrhage (SAH).', refs3).some((x) => /\[8\]|order/.test(x)), 'F2 counts in round brackets are not citations when the text uses [n]');
  ok(chk('Risk is high (1). Patients (40) were seen (2,3).', refs3).some((x) => /round brackets .* read as counts/.test(x)) && !chk('Risk is high (1). Patients (40) were seen (2,3).', refs3).some((x) => /\[40\]/.test(x)), 'F2 with round-bracket citations, a number beyond the list is read as a count, with a note');
  ok(!chk('Anticoagulation raises risk.1,2 Recurrence is common.3 T2 lesions and COVID-19 were not.', refs3, { cite: 'super' }).filter((x) => !/^Style/.test(x)).length, 'F3 superscript citations are read when chosen; T2 and COVID-19 are not citations');
  ok(chk('Anticoagulation raises risk.1,2', refs3).some((x) => /never cited/.test(x)), 'F3 brackets stay the default');
  ok(!chk('ICH (intracerebral hemorrhage) is common [1-3]. ICH recurs.', refs3).length, 'F4 "ICH (intracerebral hemorrhage)" defines ICH');
  ok(chk('ICH (intracerebral hemorrhage) is common [1-3].', refs3).some((x) => /ICH is defined but never used again/.test(x)), 'F4 a reversed definition used once is still "defined but never used again"');
  ok(!chk('We used the McDonald criteria and the DeLong test [1-3].', refs3).length && chk('The MoCA was low [1-3].', refs3).some((x) => /MoCA/.test(x)), 'F5 surnames like McDonald are skipped; MoCA is still checked');
  ok(!chk('Many studies [1-60].', Array.from({ length: 60 }, (_, i) => `${i + 1}. Author${i}. Title. J. 2020.`).join('\n')).some((x) => /never cited/.test(x)), 'F6 a range of 60 counts every reference');
  const ay = chk('Smith et al. (2019) showed this. In 2019 the guideline changed. Müller (2020) disagreed.', 'Smith J. A paper. Stroke. 2019;50:1.\nMüller A. Another. Neurology. 2020;94:2.');
  ok(!ay.length, 'F7 "In 2019" is not a citation and Müller (2020) is matched');
  ok(chk('Smith (2019) only.', 'Smith J. A. Stroke. 2019.\nLee K. B. Neurology. 2020.').some((x) => /not cited in the text: lee 2020/.test(x)), 'author-year lists: each line is its own reference (before, the lines were merged into one)');
}
/* ---------------- Tool 27: Figure data check (the engine reads through TAL's reader, Dec 21) ---------------- */
console.log('--- Tool 27 Figure data check ---');
{ let SG = null; try { SG = require('./sgs/src/data/adapter.js'); } catch (e) {}
  if (!SG || !SG.describeTable) { const g = globalThis.SGS; SG = g && g.data; }
  if (!SG || !SG.describeTable) ok(false, 'Tool 27: the figure engine adapter could not be loaded in node');
  else {
    const tb = T(['Study ID', 'MRN', 'Result date', 'Age', 'Grade', 'Smoker'], Array.from({ length: 12 }, (_, i) => [`S${i}`, String(100 + (i % 4)), `2024-01-${String(i + 1).padStart(2, '0')} 08:30`, i < 3 ? '90+' : 40 + i, `Grade ${[2, 10, 1][i % 3]}`, ['yes', 'no', 'na', 'Unknown'][i % 4]]));
    const D = (x) => SG.describeTable(x, { kind: 'toolkit-table', name: 't', step: null });
    const own = D(tb); SG.useReader(RT.figReader); const ref = D(tb), fl = RT.figFlags(tb, ref); const at = (n) => fl[tb.cols.indexOf(n)], C = (n) => ref.columns[tb.cols.indexOf(n)];
    ok(C('Study ID').role === 'id' && !at('Study ID'), 'G1 "Study ID" is read as an ID');
    ok(C('MRN').role === 'id' && /IDs repeat/.test(at('MRN')), 'G2 a repeated MRN is an ID, with a note that patients repeat');
    ok(C('Result date').role === 'date' && C('Result date').hasTime, 'G3 date-and-time text is read as dates');
    ok(C('Smoker').nMissing === 3 && !C('Smoker').levels.includes('na') && /"Unknown" is kept as a category/.test(at('Smoker')), 'G4 "na" is missing; "Unknown" stays a level and is named');
    ok(C('Age').role === 'continuous' && C('Age').nNonNumeric === 3 && /text left out of the numbers: "90\+"/.test(at('Age')), 'G5 ages with "90+" stay numbers and the text is counted: ' + at('Age'));
    const t2 = T(['Platelets', 'Visit', 'Flag', 'Grp'], [['1,200', '1/5/2024', '1', '1'], ['.', '1/25/2024', '0', 'N/A'], ['300', '', 'unknown', '2'], ['450', '2/3/2024', '1', '3']]); const r2 = D(t2);
    ok(r2.columns[0].role === 'continuous' && r2.columns[0].nMissing === 1 && SG.toNumber('1,200') === 1200, 'thousands commas are numbers and "." is missing');
    ok(r2.columns[1].role === 'date' && r2.columns[1].nMissing === 1, 'US dates are dates'); ok(r2.columns[2].role === 'categorical', '0/1 with "unknown" stays a category, not a number');
    { const Sp = require('./sgs/src/spec/schema.js'); const v = (globalThis.SGS || {}).spec || Sp; const f = v && (v.validateDataRef || v.validate); if (v && v.validateDataRef) { const x = v.validateDataRef(ref); ok(x.ok, 'the description is still valid for the figure engine: ' + JSON.stringify(x.errors)); } }
    ok(ref.fingerprint.value === own.fingerprint.value, "the fingerprint is the engine's own and does not depend on the reader");
    ok(RT.natSort(['Grade 10', 'Grade 2', 'Grade 1']).join('|') === 'Grade 1|Grade 2|Grade 10', 'G6 levels are shown in natural order (Grade 2 before Grade 10)');
    SG.useReader(null); ok(JSON.stringify(D(tb)) === JSON.stringify(own), 'without a lent reader the engine reads exactly as before');
  }
}
console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exitCode = 1;
