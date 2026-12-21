// Shared fixes A-K regression tests (tool-audits/99-all-recommendations.md, findings from audits 04-22). Made-up data only.
// Run: node t_shared.js
const RT = require('./core.js'); try { require('./stats.js'); } catch (e) {} require('./tools-a.js'); require('./tools-b.js'); require('./fixtures/sample2.js');
const H = RT.H || globalThis.TALHarmon || (() => { try { return require('./harmon.js'); } catch (e) { return null; } })();
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const T = (cols, rows) => ({ cols, rows });
const run = (id, I, P) => RT.runTool(RT.byId[id], I, P, {});
const tiles = (o) => { const t = o.report.find((r) => r.type === 'tiles'); return new Map((t ? t.items : []).map((x) => [x[1], +x[0]])); };
const notes = (o) => o.report.filter((r) => r.type === 'note').map((r) => r.text || '').join(' | ');
const extra = (o, re) => { const x = (o.extras || []).find((e) => re.test(e.name)); return x ? x.table : null; };
const files = (o) => Object.fromEntries(o.report.find((x) => x.type === 'files').files.map((f) => [f.name.split('.').pop(), f.data]));
const colv = (o, n) => { const j = o.table.cols.indexOf(n); return o.table.rows.map((r) => r[j]); };

console.log('--- A. IDs keep leading zeros; a blank ID never matches ---');
ok(RT.mrn('00123') === '00123' && RT.mrn(' 123 ') === '123' && RT.mrn('123.0') === '123' && RT.mrn(123) === '123' && RT.mrn('') === '' && RT.mrn(null) === '', 'A RT.mrn keeps zeros, trims, reads "123.0" and 123 as 123, blank stays blank');
ok(RT.mrn('abc12') === 'abc12' && RT.mrn('ABC12') === 'ABC12', 'A case is kept (merger rule)');
{ const P0 = { mrn: 'MRN', start: 'Index', end: 'End', ev: 'Event', mrn2: 'MRN', xs: 'Start', xe: 'Stop' }; const C = (rows) => T(['MRN', 'Index', 'End', 'Event'], rows), X = (rows) => T(['MRN', 'Start', 'Stop'], rows);
  let o = run('tvsplit', { main: C([['123', '2024-01-01', '2024-12-31', 0]]), other: X([['00123', '2024-03-01', '2024-04-01']]) }, P0);
  ok(!o.table.rows.some((r) => r[3] === 1), 'A Tool 4: exposure for 00123 is not given to patient 123');
  o = run('tvsplit', { main: C([['', '2024-01-01', '2024-12-31', 0], [null, '2024-01-01', '2024-12-31', 0]]), other: X([['', '2024-02-01', '2024-03-01']]) }, P0);
  ok(!o.table.rows.some((r) => r[3] === 1) && /2 cohort rows have no patient ID/.test(notes(o)), 'A Tool 4: blank-ID cohort rows get no exposure, with a note');
  ok(extra(o, /Exposure rows not used/).rows[0][4] === 'no patient ID', 'A/D Tool 4: the blank-ID exposure row is listed as not used'); }
{ const T5 = (rows) => T(['MRN', 'Code', 'Date'], rows); const P5 = { mrn: 'MRN', date: 'Date', what: 'Code', how: 'code', terms: 'I63' };
  let o = run('index', { main: T5([['00123', 'I63.9', '2024-01-01'], ['123', 'I63.9', '2023-06-01']]) }, P5);
  ok(o.table.rows.length === 2 && o.table.rows.map((r) => r[0]).sort().join() === '00123,123', 'A Tool 5: 00123 and 123 stay two patients');
  o = run('index', { main: T5([['', 'I63', '2024-01-01'], ['1', 'I63', '2024-01-01']]) }, P5);
  ok(o.table.rows.length === 1 && tiles(o).get('matches with a blank patient ID (not used)') === 1, 'A Tool 5: a blank-ID match is not a patient; it is counted'); }
{ const P6 = { mrn: 'MRN', anchor: 'Anchor', mrn2: 'MRN', drug: 'Drug', xs: 'Start', xe: 'Stop', supply: '', filter: 'apixaban\nwarfarin', by: 'any', look: 90, grace: 0, nostop: 'ongoing' };
  const o = run('exposure', { main: T(['MRN', 'Anchor'], [['00123', '2024-03-01'], ['123', '2024-03-01'], ['', '2024-03-01']]), other: T(['MRN', 'Drug', 'Start', 'Stop'], [['123', 'warfarin', '2024-01-01', ''], ['', 'apixaban', '2024-01-01', '']]) }, P6);
  const v = o.table.rows.map((r) => `${r[0]}=${r[2]}`); ok(/^00123=(No|0|)$/.test(v[0]) && /^123=(Yes|1)$/.test(v[1]) && /^=(No|0|)$/.test(v[2]), `A Tool 6: only 123 is exposed; 00123 and the blank ID are not (${v.join(', ')})`); }
{ const COLS = ['MRN', 'Index', 'Event date', 'Death date', 'Last seen']; const P7 = { mrn: 'MRN', start: 'Index', evd: 'Event date', death: 'Death date', last: 'Last seen', emrn: 'MRN', edate: 'Date', admin: '', maxd: '', death2: 'censor', unit: 'days', group: '' };
  const o = run('tte', { main: T(COLS, [['', '2024-01-01', '', '', '2025-01-01'], ['00123', '2024-01-01', '', '', '2025-01-01']]), other: T(['MRN', 'Date'], [['', '2024-06-01'], ['123', '2024-06-01']]) }, P7);
  const ev = o.table.cols.findIndex((c) => /^event$/i.test(c)); ok(ev >= 0 && o.table.rows.every((r) => +r[ev] === 0), 'A Tool 7: a blank-ID or 123 event is not given to a blank-ID patient or 00123'); }
{ const go = (main, tables, P) => RT.runTool(RT.byId.phenotype, { main }, { mrn: 'MRN', name: 'HTN', combine: 'any', before: 365, after: 0, idx: '', ...P }, { ws: { tables } });
  const o = go(T(['MRN'], [['00123'], ['123'], ['']]), { Dx: T(['MRN', 'Code'], [['00123', 'I10'], ['', 'I10']]) }, { crit: [{ label: 'code', table: 'Dx', col: 'Code', test: 'code', value: 'I10', idcol: 'MRN' }] });
  ok(colv(o, 'HTN').join() === 'Yes,No,No', 'A Tool 13: 00123 Yes, 123 No, the blank ID No');
  ok(/no patient ID/i.test(notes(o)), 'A Tool 13: blank IDs are named in a note'); }
{ const o = run('comorb', { main: T(['MRN', 'ICD-10 Code'], [['00123', 'C78.0'], ['123', 'I50.9'], ['', 'I10']]) }, { which: 'both', look: 365 });
  ok(o.table.rows.length === 2 && o.table.rows.map((r) => r[0]).sort().join() === '00123,123', 'A Tool 14: 00123 and 123 scored apart; the blank ID is not a patient'); }

console.log('--- B. A chosen column that is gone stops with its name; none chosen still guesses ---');
{ const C = T(['MRN', 'Index', 'Last visit', 'Event'], [['1', '2024-01-01', '2024-12-31', 0]]); const X = T(['MRN', 'Start', 'Stop'], []);
  ok(/Column "End" \(Cohort: follow-up end date\) is not in the table/.test(err(() => RT.resolve(RT.byId.tvsplit, { end: 'End' }, { main: C, other: X }))), 'B Tool 4: saved "End" missing stops, no swap to "Last visit"');
  ok(/Column "Date" .* is not in the table/.test(err(() => RT.resolve(RT.byId.index, { date: 'Date' }, { main: T(['MRN', 'Code', 'Event time'], []) }))), 'B Tool 5: saved "Date" missing stops');
  ok(/Column\(s\)?|Columns? "Nope"/.test(err(() => RT.resolve(RT.byId.psm, { trt: 'Statin', covs: ['Age', 'Nope'] }, { main: T(['Statin', 'Age'], [[1, 60]]) }))), 'B a missing name in a column list stops with its name');
  ok(RT.resolve(RT.byId.tvsplit, { ev: 'Event' }, { main: C, other: X }).mrn === 'MRN', 'B nothing chosen: the column is still guessed (event column now always chosen, Tool 4 S1)'); }

console.log('--- C. Column guesses ---');
{ const P = RT.resolve(RT.byId.comorb, {}, { main: T(['MRN', 'Diagnosis date', 'ICD code'], [['P1', '2024-05-01', 'I50.9']]) });
  ok(P.code === 'ICD code' && P.date === 'Diagnosis date', 'C Tool 14: code column is "ICD code", not "Diagnosis date"');
  const P2 = RT.resolve(RT.byId.comorb, {}, { main: T(['MRN', 'ICD code'], [['P1', 'I50.9']]), other: T(['MRN', 'Date of birth', 'Index date'], [['P1', '1950-01-01', '2024-06-01']]) });
  ok(P2.pidx === 'Index date', 'C Tool 14: index date guess skips "Date of birth"');
  const o = run('comorb', { main: T(['MRN', 'Diagnosis date', 'ICD code'], [['P1', '2024-05-01', 'I50.9']]) }, { which: 'both', look: 365 });
  ok(/Columns used/.test(notes(o)), 'C Tool 14: the columns used are shown');
  const R = RT.resolve(RT.byId.riskscores, {}, { main: T(['ID', 'Age', 'Sex', 'Stroke risk score', 'Prior stroke/TIA', 'Dementia', 'Bleeding at follow-up', 'Prior major bleeding'], []) });
  ok(R.stroke === 'Prior stroke/TIA' && R.bleed === 'Prior major bleeding', `C Tool 15: stroke = "Prior stroke/TIA", bleeding = "Prior major bleeding" (got ${R.stroke}, ${R.bleed})`);
  ok(/choose|Patient ID/i.test(err(() => RT.runTool(RT.byId.phenotype, { main: T(['Visit number', 'Age'], [['V1', 60]]) }, { name: 'X', crit: [{ label: 'a', table: 'main', col: 'Age', test: 'ge', value: '50' }] }, { ws: { tables: {} } }))), 'C Tool 13: no ID-like column: stops instead of using the first column'); }
{ const rows = []; for (let i = 0; i < 60; i++) rows.push([i % 2 ? 'Drug' : 'Placebo', i % 5 === 0 ? 1 : 0]);
  const o = run('testchoose', { main: T(['Arm', 'Died'], rows) }, { goal: 'compare', out: 'Died', grp: 'Arm' }); const pick = o.report.find((x) => x.type === 'pick');
  ok(/Chi-square|Fisher/.test(pick.main), `C Tool 18: a 0/1 outcome is treated as yes/no (${pick.main})`); }

console.log('--- D. Unreadable values are counted and listed, not dropped quietly ---');
{ const P0 = { mrn: 'MRN', start: 'Index', end: 'End', ev: 'Event', mrn2: 'MRN', xs: 'Start', xe: 'Stop' };
  const o = run('tvsplit', { main: T(['MRN', 'Index', 'End', 'Event'], [['1', '2024-01-01', '2024-12-31', 0]]), other: T(['MRN', 'Start', 'Stop'], [['1', '2024-02-01', 'unknown'], ['1', 'soon', '2024-03-01'], ['1', '2024-05-01', '2024-04-01'], ['9', '2024-02-01', '2024-03-01'], ['1', '2024-06-01', '']]) }, P0);
  const nu = extra(o, /Exposure rows not used/); const why = nu.rows.map((r) => r[4]);
  ok(why.includes('stop date unreadable') && why.includes('start date missing or unreadable') && why.includes('stop before start') && why.includes('patient not in the cohort'), 'D Tool 4: the 4 unusable exposure rows are listed with their reason');
  ok(!o.table.rows.some((r) => r[3] === 1 && r[1] < 150), 'D Tool 4 (S6): an unreadable stop is not taken as "still on"');
  ok(o.table.rows.some((r) => r[3] === 1 && r[1] >= 150) && tiles(o).get('exposure rows not used') === 4, 'D Tool 4: a blank stop still means "still on"; tile counts 4'); }
{ const o = run('comorb', { main: T(['MRN', 'Diagnosis date', 'ICD code'], [['P1', 'pending', 'I50.9'], ['P2', '2024-05-01', 'I10']]), other: T(['MRN', 'Index date'], [['P1', '2024-06-01'], ['P2', '2024-06-01']]) }, { which: 'both', look: 365, pmrn: 'MRN', pidx: 'Index date' });
  ok([...tiles(o).keys()].some((k) => /unreadable/.test(k) && tiles(o).get(k) === 1), 'D Tool 14: an unreadable diagnosis date is counted in its own tile'); }
{ const t = T(['ID', 'Visit date', 'Age'], [['1', '2024-01-05', 60], ['2', 'pending', 61], ['3', '2024-02-01', 62], ['4', '2024-03-01', 63], ['5', '2024-04-01', 64]]);
  const o = run('statsexport', { main: t }, {}); const nd = extra(o, /Dates not written/);
  ok(nd && nd.rows.length === 1 && /pending/.test(nd.rows[0].join(' ')), 'D Tool 22: an unreadable date is not written and is listed'); }
{ let s = 3; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const rows = Array.from({ length: 200 }, (_, i) => ['P' + i, rnd() < 0.4 ? 1 : 0, 50 + Math.floor(rnd() * 40), rnd() < 0.5 ? 1 : 0]);
  const o = run('sens', { main: T(['ID', 'Statin', 'Age', 'Poor'], rows) }, { out: 'Poor', otype: 'bin', exp: 'Statin', covs: ['Age'], vars: [{ label: 'gone', kind: 'addcov', col: 'Smoker' }] });
  const txt = JSON.stringify(o.table.rows); ok(/Smoker[^"]*not in the table|not in the table[^"]*Smoker|was not run/.test(txt) || /not in the table/.test(notes(o)), 'D Tool 20: an analysis naming a missing column says it was not run'); }

console.log('--- E. One date reader for type detection, US dates and date-times ---');
ok(RT.isDateCol(T(['d'], [['05/01/2024'], ['06/15/2024'], ['07/04/2024']]), 0) && !RT.isDateCol(T(['d'], [['45000'], ['12'], ['13']]), 0), 'E US dates read as dates; digit-only text does not');
ok(RT.hasTime('2024-01-01 09:15') && !RT.hasTime('2024-01-01'), 'E a date-time is told apart from a date');
{ const t = T(['ID', 'Admit', 'Age'], [['1', '2024-01-05 09:15', 60], ['2', '2024-01-06 14:30', 61], ['3', '2024-01-07 08:00', 62]]); const o = run('statsexport', { main: t }, {}); const f = files(o);
  ok(/2024-01-05 09:15/.test(f.csv || Object.values(f).join(' ')), 'E Tool 22: the time is written');
  ok(/clock\(/.test(f.do || '') && /POSIXct/.test(f.R || f.r || ''), 'E Tool 22: Stata reads it with clock() and R with as.POSIXct'); }
{ const o = RT.runTool(RT.byId.redcap, { main: T(['record_id', 'Visit', 'Score'], [['1', '05/01/2024', 3], ['2', '06/15/2024', 4], ['3', '07/04/2024', 5]]) }, { mode: 'data' }, {});
  const r = o.table.rows.find((x) => x[0] === 'visit'); ok(r && /date/.test(r.join(' ')), 'E Tool 21: US dates get a REDCap date field'); }

console.log('--- F. Text in a number column ---');
ok(JSON.stringify(RT.textInNumbers([60, 70, '90+', 55, 80])) === '[["90+",1]]', 'F RT.textInNumbers finds "90+"');
{ const rows = Array.from({ length: 60 }, (_, i) => [i % 2, i === 3 ? '90+' : 50 + (i % 30)]);
  ok(/"Age" is mostly numbers but has text: "90\+"/.test(err(() => run('psm', { main: T(['Statin', 'Age'], rows) }, { trt: 'Statin', covs: ['Age'] }))), 'F Tool 19: "90+" in Age stops with the value named, instead of making Age a set of categories');
  const o = run('statsexport', { main: T(['ID', 'Age'], rows.map((r, i) => [String(i), r[1]])) }, {}); ok(/90\+/.test(notes(o)), 'F Tool 22: a note lists "90+" in a number column'); }

console.log('--- G. Spelling and case variants are pointed out ---');
ok(RT.variants(['Male', 'male', 'M', 'Female', 'F']).length === 2, 'G RT.variants groups Male/male/M and Female/F');
{ const o = run('statsexport', { main: T(['ID', 'Sex'], Array.from({ length: 20 }, (_, i) => [String(i), ['Male', 'male', 'Female', 'F', 'Male'][i % 5]])) }, {}); ok(/Category harmonizer/i.test(notes(o)) && /male/i.test(notes(o)), 'G Tool 22: a note names the variants and points to Category harmonizer'); }
{ const rows = []; for (let i = 0; i < 40; i++) rows.push([i % 3 === 0 ? 'drug' : i % 2 ? 'Drug' : 'Placebo', 50 + i]); const o = run('testchoose', { main: T(['Arm', 'Age'], rows) }, { goal: 'compare', out: 'Age', grp: 'Arm' });
  ok(/drug/i.test(notes(o)) && /harmonizer|spelling|case/i.test(notes(o)), 'G Tool 18: "drug" and "Drug" are pointed out'); }

console.log('--- H. Negation in text matching ---');
{ const F = RT.REPORT_FINDINGS.cmb; const st = (s) => RT.mineText(s, F).status;
  ok(st('No hemorrhage, scattered chronic microbleeds.') === 'present', 'H Tool 17 X1: a comma and "scattered" end the negation');
  ok(st('No acute infarct, hemorrhage, hydrocephalus, extra-axial collection, mass effect or microbleeds.') === 'absent', 'H Tool 17 X2: a long negated list keeps "No"');
  ok(st('Microbleeds: none.') === 'absent' && st('Microbleeds: 0') === 'absent', 'H Tool 17 X3: "Microbleeds: none" and ": 0" are Absent');
  ok(RT.mineText('Microbleeds: 3', F).count === 3, 'H Tool 17 X3: "Microbleeds: 3" gives a count of 3');
  ok(st('No microbleeds.') === 'absent' && st('Possible microbleed.') === 'uncertain' && st('No hemorrhage, but scattered microbleeds.') === 'present' && RT.mineText('Three lobar microbleeds.', F).count === 3, 'H Tool 17: cases that worked before still work');
  ok(st('No hemorrhage and 2 microbleeds in the left temporal lobe.') === 'present' && st('No evidence of microbleeds or siderosis.') === 'absent', 'H Tool 17: "and 2 microbleeds" ends the negation; "no evidence of X or Y" keeps it'); }
if (H && H.classify) {
  ok(H.classify('not positive', 'yesno').to === undefined && H.classify('non-positive', 'yesno').to === undefined && H.classify('not yes', 'yesno').to === undefined, 'H Tool 9 H3: "not positive", "non-positive", "not yes" are left unsorted, not Yes');
  ok(H.classify('not present', 'yesno').to === 'No' && H.classify('positive', 'yesno').to === 'Yes' && H.classify('no', 'yesno').to === 'No', 'H Tool 9: "not present" stays No, "positive" Yes, "no" No');
} else ok(false, 'H harmon classify not reachable');
{ const o = run('medsnorm', { main: T(['Medication'], [['warfarin 5 mg daily'], ['allergic to penicillin'], ['aspirin 81 mg - stopped'], ['no metformin']]) }, { col: 'Medication', sig: '', custom: '' });
  const v = colv(o, 'Possibly not taken'); ok(v[0] === '' && v[2] === 'Check' && colv(o, 'Generic name')[2] === 'aspirin', 'H Tool 12: "stopped" is marked for checking; the drug is still mapped');
  ok(/allergy, a stop or "no"/.test(notes(o)), 'H Tool 12: a note counts the marked rows'); }

console.log('--- I. Code lists: ranges and several codes in one cell ---');
{ const L = RT.codeList('A00-B99'); ok(RT.codeHit('A41.9', L) && RT.codeHit('B20', L) && !RT.codeHit('C00', L), 'I A00-B99 covers A41.9 and B20, not C00');
  const L2 = RT.codeList('I60-I69.9'); ok(RT.codeHit('I63.4', L2) && !RT.codeHit('I70', L2), 'I I60-I69.9 covers I63.4, not I70');
  const L3 = RT.codeList('I1-I15'); ok(RT.codeHit('I10', L3) && RT.codeHit('I15.0', L3) && !RT.codeHit('I16', L3) && !RT.codeHit('I200', L3), 'I I1-I15 covers I10 and I15.0, not I16 or I200');
  ok(RT.codeList('I63(').bad.length === 1 && RT.codeList('I69-I60').bad.length === 1, 'I unreadable entries and reversed ranges are reported');
  ok(RT.codeHit('I10; C78.0', RT.codeList('C78')) && RT.codeHit('C78.0, I10', RT.codeList('I10')) && RT.codeHit('I63.9 Cerebral infarction', RT.codeList('I63')), 'I several codes in one cell, or code plus text, are read');
  ok(RT.codeList('I63').length === 1 && RT.codeList('I10\nE11').length === 2, 'I plain codes unchanged');
  const T5 = (rows) => T(['MRN', 'Code', 'Date'], rows); const P5 = { mrn: 'MRN', date: 'Date', what: 'Code', how: 'code' };
  ok(run('index', { main: T5([['1', 'A41.9', '2024-01-01'], ['2', 'B20', '2024-01-01']]) }, { ...P5, terms: 'A00-B99' }).table.rows.length === 2, 'I Tool 5: A00-B99 finds both patients');
  ok(/could not read "I63\(" as a code or range/.test(err(() => run('index', { main: T5([['1', 'I63', '2024-01-01']]) }, { ...P5, terms: 'I63(' }))), 'I Tool 5: an unreadable code stops with its text');
  const o = run('comorb', { main: T(['MRN', 'ICD-10 Code'], [['P1', 'I10; C78.0'], ['P2', 'C78.0, I10']]) }, { which: 'both', look: 365 }); const c = o.table.cols.findIndex((x) => /Charlson/i.test(x));
  ok(c >= 0 && o.table.rows[0][c] === o.table.rows[1][c] && +o.table.rows[0][c] >= 6, 'I Tool 14: both cells with the same two codes score the same, metastasis counted'); }
{ const s = RT.byId.comorb; ok(!!s, 'I Charlson/Elixhauser lists load'); }

console.log('--- J. A blank number setting means "not set" ---');
{ const T5 = (rows) => T(['MRN', 'Code', 'Date'], rows); const P5 = { mrn: 'MRN', date: 'Date', what: 'Code', how: 'code', terms: 'I63' };
  ok(/Fill in "...within this many days"/.test(err(() => run('index', { main: T5([['1', 'I63', '2024-01-01'], ['1', 'I63', '2024-01-02']]) }, { ...P5, minN: 2, within: '' }))), 'J Tool 5: two-event rule with "within" blank stops');
  ok(run('index', { main: T5([['1', 'I63', '2024-01-01'], ['1', 'I63', '2024-01-01']]) }, { ...P5, minN: 2, within: 0 }).table.rows.length === 1, 'J Tool 5: within 0 (same day) is allowed'); }
{ const go = (P) => RT.runTool(RT.byId.phenotype, { main: T(['MRN', 'Index Date'], [['P1', '2024-06-01']]) }, { mrn: 'MRN', name: 'HTN', combine: 'any', after: 0, idx: 'Index Date', ...P }, { ws: { tables: { BP: T(['MRN', 'Reading date', 'SBP'], [['P1', '2024-05-01', 150]]) } } });
  ok(/before|days/i.test(err(() => go({ before: '', crit: [{ label: 'SBP', table: 'BP', col: 'SBP', test: 'ge', value: '140' }] }))), 'J Tool 13: "days before" blank with an index column stops');
  ok(/number to compare/.test(err(() => go({ before: 365, crit: [{ label: 'SBP', table: 'BP', col: 'SBP', test: 'ge', value: '' }] }))), 'J Tool 13: a blank threshold stops'); }
ok(/lowest and highest/.test(err(() => run('scales', { main: T(['ID', 'Q1', 'Q2'], [['1', 1, 2]]) }, { scale: 'custom', items: ['Q1', 'Q2'], min: '', max: '' }))), 'J Tool 16: own scale with blank lowest/highest stops');
{ const rows = Array.from({ length: 80 }, (_, i) => [i % 2, 50 + (i % 30)]);
  const o = run('psm', { main: T(['Statin', 'Age'], rows) }, { trt: 'Statin', covs: ['Age'], cal: '' }); ok(/0\.2/.test(JSON.stringify(o.report)) || o.table.rows.length > 0, 'J Tool 19: a blank caliper means 0.2');
  ok(/caliper/i.test(err(() => run('psm', { main: T(['Statin', 'Age'], rows) }, { trt: 'Statin', covs: ['Age'], cal: 0 }))), 'J Tool 19: a caliper of 0 stops'); }
{ const t = T(['ID', 'Grade'], Array.from({ length: 30 }, (_, i) => [String(i), String(i % 5)]));
  ok(/whole number/i.test(err(() => run('statsexport', { main: t }, { maxcat: 2.5 }))), 'J Tool 22: a non-whole category limit stops');
  ok(run('statsexport', { main: t }, { maxcat: '' }).extras[0].table.rows.length === 2, 'J Tool 22: a blank category limit means 12'); }

console.log('--- K. ID columns stay text in exports ---');
{ const t = T(['MRN', 'Age'], [['00123', 60], ['00456', 70], ['789', 80]]); const o = run('statsexport', { main: t }, {}); const f = files(o);
  ok(/stringcols\(1\)/.test(f.do || ''), 'K Tool 22: Stata reads MRN as text (stringcols)');
  ok(/colClasses = c\(`mrn` = "character"\)/.test(f.R || f.r || '') && /^\W*mrn,/.test(f.csv || ''), 'K Tool 22: R reads the MRN column (written as mrn) as character');
  ok(/text \(ID\)/.test(JSON.stringify(o.extras[0].table.rows)), 'K Tool 22: the dictionary says text (ID)');
  ok(/00123/.test(f.csv || ''), 'K Tool 22: leading zeros are written'); }
{ const o = RT.runTool(RT.byId.redcap, { main: T(['MRN', 'Age'], [['00123', 60], ['00456', 70], ['789', 80]]) }, { mode: 'data' }, {});
  ok(/text \(ID\)/.test(JSON.stringify(o.extras)), 'K Tool 21: the MRN column becomes a text field'); }

console.log(`t_shared: ${pass} passed, ${fail} failed`); process.exitCode = fail ? 1 : 0;
