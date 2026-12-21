// The nine priority fixes from tool-audits/32-per-tool-audit.md. Made-up data only. Run: node t_nine.js
const RT = require('./core.js'); require('./stats.js'); require('./tools-a.js'); require('./tools-b.js');
let pass = 0, fail = 0; const eq = (a, b, m) => { const A = JSON.stringify(a), B = JSON.stringify(b), c = A === B; if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}${c ? '' : `\n     got  ${A}\n     want ${B}`}`); };
const ok = (c, m) => eq(!!c, true, m); const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const T = (c, ...rows) => ({ cols: c.split('|'), rows }); const run = (id, main, P, other, ctx) => RT.runTool(RT.byId[id], { main, other }, P || {}, ctx || {});
const col = (o, n) => o.table.rows.map((r) => r[o.table.cols.indexOf(n)]); const notes = (o) => o.report.filter((r) => r.type === 'note').map((r) => r.text).join(' | '); const ex = (o, n) => ((o.extras || []).find((e) => e.name === n) || { table: { rows: [] } }).table.rows;

console.log('--- 1 De-identifier: ages over 89');
{ let o = run('deid', T('MRN|Age', ['1', 94], ['2', 89], ['3', '94 years'], ['4', '90+'], ['5', 89.9], ['6', 90], ['7', ''], ['8', 999], ['9', '>89'], ['10', '80 (DOB 1944)'], ['11', '88-95']));
  eq(col(o, 'Age'), ['90+', 89, '90+', '90+', 89.9, '90+', '', 999, '>89', '80 (DOB 1944)', '90+'], 'ages 90 and over become 90+; 89, blanks and codes stay'); ok(/changed to "90\+" in Age/.test(notes(o)) && /1 age value is above 130/.test(notes(o)), 'both are noted');
  o = run('deid', T('MRN|patient_age|AgeAtOnset|Age (months)|Dosage|Stage|Percentage|Image count', ['1', 95, 95, 95, 95, 95, 95, 95], ['2', 5, 5, 1100, 5, 5, 5, 5])); eq(o.table.rows, [[o.table.rows[0][0], '90+', '90+', 95, 95, 95, 95, 95], [o.table.rows[1][0], 5, 5, '90+', 5, 5, 5, 5]], 'age columns are found by whole word and by unit; Dosage, Stage, Percentage and Image are not ages'); }

console.log('--- 2 De-identifier: names in text');
{ const N = (name, note, more) => run('deid', T('MRN|Patient Name|Note', ['1', name, note], ...(more || []))); const t = (name, note, more) => col(N(name, note, more), 'Note')[0];
  eq(t('Mary Jones', 'Mary Jones is well. MARY JONES, mary jones and Ms. Jones; Jones, Mary.'), '[name] is well. [name] and [name]; [name].', 'full names in any case and order');
  eq(t('Mary Jones', "Mary's son met Mrs Jones's team. Mary J. Jones left."), '[name] son met [name] team. [name] left.', 'possessives, titles and a middle initial');
  eq(t('White, Peter', 'White matter lesions; white matter; white count. Mr. White agreed. Peter agreed.'), '[name] matter lesions; white matter; white count. [name] agreed. [name] agreed.', 'ordinary words that are also names go only when capitalised');
  eq(t('José O’Brien-Núñez', "Jose Obrien seen; O'Brien; Nunez."), '[name] seen; [name]; [name].', 'accents, apostrophes and double names');
  eq(t('Li Wu', 'Li is well. Mild lithium effect, li.'), '[name] is well. Mild lithium effect, li.', 'two-letter names');
  eq(t('Иван Петров', 'Пациент Иван Петров здоров.'), 'Пациент [name] здоров.', 'names in other scripts');
  eq(t('Ann Lee', 'Sister Mary Jones visited. Jones syndrome.', [['2', 'Mary Jones', 'x']]), 'Sister [name] visited. Jones syndrome.', 'another patient: the full name goes, a single part stays');
  eq(t('April May', 'Seen April 3, 2024 and May 4, 2024.'), 'Seen [date] and [date].', 'month names stay part of a date');
  let o = run('deid', T('MRN|First Name|Last Name|Hospital Name|Note', ['1', 'Mary', 'Jones', 'General', 'General health good. Mary Jones.'])); eq(col(o, 'Note')[0], 'General health good. [name].', 'first and last name columns; hospital names are not people');
  ok(/1 name from First Name, Last Name was replaced/.test(notes(o)), 'counted in a note'); ok(!o.table.cols.some((c) => /First|Last/.test(c)), 'the name columns are still removed');
  ok(/No name column was chosen/.test(notes(run('deid', T('MRN|Note', ['1', 'ok'])))), 'says so when there is no name column');
  o = run('deid', T('MRN|Patient Name|Note', ['1', 'Mary Jones', 'a'], ['1', 'Mary Smith', 'Now Mrs Smith, was jones.'])); eq(col(o, 'Note')[1], 'Now [name], was [name].', 'all names a patient has had'); eq(col(run('deid', T('MRN|Patient Name|Note', ['1', 'Mary Jones', null], ['1', 'Mary Jones', 12])), 'Note'), [null, '12'], 'blank and number notes'); }

console.log('--- 3 Medication adherence: drug column');
{ const g = (...c) => RT.guessCol(c, RT.byId.pdc.params.find((p) => p.key === 'drug').guess, RT.byId.pdc.params.find((p) => p.key === 'drug').not);
  eq([g('Patient Name', 'Drug'), g('Medical Record', 'Medication'), g('Patient Name', 'Provider Name', 'Name'), g('Drug Class', 'Drug Name'), g('med_name'), g('Medication Name'), g('Meds'), g('Generic Name'), g('Medicare ID'), g('Drug Code', 'Drug')], ['Drug', 'Medication', '', 'Drug Name', 'med_name', 'Medication Name', 'Meds', 'Generic Name', '', 'Drug'], 'never a person, record or provider column');
  const m = RT.byId.medsnorm.params.find((p) => p.key === 'col'); eq(RT.guessCol(['Medical Record Number', 'Medication'], m.guess, m.not), 'Medication', 'Medication normalizer uses the same rule');
  let o = run('pdc', T('MRN|Patient Name|Fill Date|Days Supply|Drug', ['1', 'Mary Jones', '2024-01-01', 30, 'aspirin'], ['1', 'Mary Jones', '2024-01-01', 30, 'atorvastatin'])); eq(o.table.rows.length, 2, 'two drugs give two results'); ok(/Drug column used: "Drug"/.test(notes(o)), 'names the column used');
  o = run('pdc', T('MRN|Patient Name|Fill Date|Days Supply', ['1', 'Mary Jones', '2024-01-01', 30])); ok(/No drug column was found/.test(notes(o)), 'no drug column: says so');
  o = run('pdc', T('MRN|Drug|Fill Date|Days Supply', ['1', 'aspirin 81 mg, atorvastatin 40 mg', '2024-01-01', 30], ['1', 'aspirin', '2024-02-01', 30]), { by: 'drug' }); eq(o.table.rows.map((r) => [r[1], r[2]]), [['aspirin', 2], ['atorvastatin', 1]], 'a fill row with two drugs counts for each'); }

console.log('--- 4 Medication normalizer: two drugs in a cell');
{ const G = (x) => { const o = run('medsnorm', T('Medication', [x])); return [col(o, 'Generic name')[0], col(o, 'Dose')[0], col(o, 'Dose note')[0]]; };
  const n2 = 'Dose and frequency left blank; split the row to use them';
  eq(G('aspirin 81mg/clopidogrel 75 mg'), ['aspirin + clopidogrel', '', `2 drugs in this cell: aspirin 81 mg; clopidogrel 75 mg. ${n2}`], 'slash'); eq(G('Plavix 75 mg daily, Lipitor 40 mg; metformin')[0], 'clopidogrel + atorvastatin + metformin', 'three drugs, brand names');
  eq(G('aspirin 81 mg\nEliquis 5 mg BID')[0], 'aspirin + apixaban', 'line break'); eq(G('Lipitor (atorvastatin) 40 mg'), ['atorvastatin', 40, ''], 'brand plus its generic is one drug');
  eq(G('sacubitril/valsartan 49-51 mg')[0], 'sacubitril/valsartan', 'a listed combination stays one'); eq(G('Entresto (sacubitril-valsartan)')[0], 'sacubitril/valsartan', 'brand of a combination'); eq(G('insulin glargine (Lantus) 10 units')[0], 'insulin glargine', 'insulin');
  eq(G('apixaban 5 mg (replaces warfarin)')[0], 'apixaban', 'a replaced drug is not added'); eq(G('aspirin 81 mg, allergic to clopidogrel')[0], 'aspirin', 'an allergy is not added'); eq(G('metoprolol succinate 50 mg')[0], 'metoprolol', 'one drug is unchanged'); }

console.log('--- 5 Report text miner: unsure wording');
{ const st = (x) => RT.mineText(x, RT.REPORT_FINDINGS.ich).status; const u = ['Cannot exclude intracerebral hemorrhage.', 'Can not exclude ICH.', "Can't entirely exclude ICH.", 'Could not rule out ICH.', 'Question of ICH.', 'ICH cannot be ruled out.', 'ICH is not excluded.', 'ICH cannot be completely excluded.', 'Concerning for ICH.', 'No infarct, cannot exclude ICH.', 'Rule out ICH.', 'Possible ICH.', 'CT does not exclude ICH.'];
  eq(u.map(st), u.map(() => 'uncertain'), 'all Uncertain'); const a = ['No ICH.', 'ICH is excluded.', 'ICH ruled out.', 'Cannot exclude infarct, no ICH.', 'No evidence of ICH.', 'No question of ICH.', 'ICH: none.']; eq(a.map(st), a.map(() => 'absent'), 'clear negatives stay Absent');
  const p = ['There is ICH.', 'Cannot exclude infarct, but there is ICH.', 'ICH in the left thalamus, infarct not excluded.', 'Acute ICH.']; eq(p.map(st), p.map(() => 'present'), 'clear positives stay Present'); }

console.log('--- 6 Propensity matcher: who is treated');
{ const mk = (f) => ({ cols: ['MRN', 'Arm', 'Age'], rows: Array.from({ length: 60 }, (_, i) => [i, f(i), 50 + (i * 7) % 23]) }); const P = { trt: 'Arm', covs: ['Age'] }; const n = (o) => o.report[0].items.slice(0, 2).map((x) => x[0]);
  ok(/holds "2", "1"\. Type which one means treated/.test(err(() => run('psm', mk((i) => (i % 3 ? 1 : 2)), P))), '1/2 asks which is treated'); eq(n(run('psm', mk((i) => (i % 3 ? 1 : 2)), { ...P, treated: '2' })), [20, 40], 'then uses it');
  ok(/first make a Yes\/No column/.test(err(() => run('psm', mk((i) => (i % 3 ? 0 : i)), P))), 'a dose column stops'); ok(/more than two values/.test(err(() => run('psm', mk((i) => ['A', 'B', 'C'][i % 3]), { ...P, treated: 'A' }))), 'three values ask for the untreated one'); eq(n(run('psm', mk((i) => ['A', 'B', 'C'][i % 3]), { ...P, treated: 'a ', untreated: 'C' })), [20, 20], 'then use both, any case');
  eq(n(run('psm', mk((i) => (i % 3 ? 'No' : 'Yes')), P)), [20, 40], 'Yes/No needs nothing'); eq(n(run('psm', mk((i) => (i % 3 ? 0 : '1.0')), P)), [20, 40], '1/0 needs nothing'); ok(/not a value in "Arm"/.test(err(() => run('psm', mk((i) => i % 2), { ...P, treated: 'Drug' }))), 'a wrong value is named'); eq(n(run('psm', mk((i) => i % 2), { ...P, treated: '0' })), [30, 30], 'can be reversed'); }

console.log('--- 7 and 8 Phenotype builder');
{ const E = (...r) => T('MRN|Date|V', ...r); const go = (main, e, P, c) => run('phenotype', main, { mrn: 'MRN', name: 'X', crit: [{ label: 'r', table: 'E', col: 'V', test: 'text', value: 'hypertension', ...c }], ...P }, null, { ws: { tables: { E: e } } });
  const neg = ['no hypertension', 'Denies hypertension.', 'without diabetes or hypertension', 'hypertension: none', 'hypertension ruled out', 'negative for hypertension'], pos = ['hypertension', 'no diabetes, has hypertension', 'No stroke but hypertension', 'No diabetes. Hypertension.', 'hypertension, not controlled', 'not well controlled hypertension', 'No hypertension in 2010. Now has hypertension.', 'no change in hypertension', 'cannot exclude hypertension', 'hypertensions'];
  const yn = (l, P) => { const r = l.map((x, i) => [String(i + 1), '2024-01-01', x]); return col(go(T('MRN', ...r.map((x) => [x[0]])), E(...r), P), 'X'); }; eq(yn(neg), neg.map(() => 'No'), 'negated text is not counted'); eq(yn(pos), pos.map(() => 'Yes'), 'real mentions still count'); eq(yn(neg, { neg: 'count' }), neg.map(() => 'Yes'), 'the old way can be chosen');
  let o = go(T('MRN', ['1']), E(['1', '2024-01-01', 'no hypertension'])); eq(ex(o, 'Negated text').length, 1, 'negated rows are listed');
  const two = T('MRN|Index', ['1', '2010-01-01'], ['1', '2024-01-01'], ['2', '']), e = E(['1', '2023-12-01', 'hypertension'], ['1', '2023-12-01', 'hypertension'], ['2', '1990-01-01', 'hypertension']); o = go(two, e, { idx: 'Index', before: 365, after: 0 }); eq(col(o, 'X'), ['No', 'Yes', 'Unknown'], 'each row uses its own index date'); ok(/each row was judged on its own index date/.test(notes(o)), 'noted');
  eq(col(go(two, e, { idx: 'Index', before: 365, after: 0 }, { n: 2 }), 'X'), ['No', 'Yes', 'No'], 'count of 2 rows'); eq(col(go(two, e, { idx: 'Index', before: 365, after: 0 }, { n: 2, count: 'days' }), 'X'), ['No', 'No', 'No'], 'count of 2 separate days'); }

console.log('--- 9 Logic checker: ranges');
{ const D = T('MRN|Systolic BP|BMI|Weight kg|Weight|NIHSS_admission|SpO2|Temp|PHQ-9|Change in NIHSS|Glucose', ['1', 900, 200, 700, 700, 55, 0.95, 98.6, 28, -3, 100], ['2', 120, 25, 70, 150, 5, 97, 37, 9, 60, 90], ['3', '', 'n/a', -1, null, 0, 20, 60, 0, 0, 1]);
  let o = run('logic', D); eq(col(o, 'Issues'), ['Systolic BP = 900; BMI = 200; Weight kg = 700; NIHSS_admission = 55; PHQ-9 = 28', '', 'Weight kg = -1; SpO2 = 20; Temp = 60'], 'values out of range are flagged once, good ones are not');
  ok(/Ranges checked: Systolic BP \(40 to 300\)/.test(notes(o)) && /not checked: Change in|no range, so not checked: Glucose/.test(notes(o)), 'says what was and was not checked');
  o = run('logic', D, { ranges: 'glucose = 20 to 95' }); eq(col(o, 'Issues'), ['Glucose = 100', '', 'Weight kg = -1; Glucose = 1'], 'your own ranges'); eq(col(run('logic', D, { ranges: '' }), 'Issues'), ['', '', 'Weight kg = -1'], 'an empty box turns it off'); ok(/could not read "sbp 40"/.test(err(() => run('logic', D, { ranges: 'sbp 40' }))), 'a bad line is named'); }
console.log(`t_nine: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
