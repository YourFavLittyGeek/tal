// Tool 13 Phenotype builder repro checks. Made-up patients only. Run: node 13-phenotype-builder-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
const go = (main, tables, P) => { const o = RT.runTool(RT.byId.phenotype, { main }, { mrn: 'MRN', name: 'HTN', combine: 'any', before: 365, after: 0, idx: '', ...P }, { ws: { tables } }); const c = o.table.cols; return o.table.rows.map((r) => `${r[0]}=${r[c.indexOf('HTN')]}${r[c.indexOf('HTN: rules met')] ? ' (' + r[c.indexOf('HTN: rules met')] + ')' : ''}`).join(', '); };
const R = {};
{ const S = RT.sampleWorkspace().tables; const o = RT.runTool(RT.byId.phenotype, { main: S.Cohort }, { mrn: 'MRN', name: 'Hypertension', combine: 'any', before: 365, after: 0, idx: 'Index Date', crit: [{ label: 'Hypertension code', table: 'Diagnoses', col: 'ICD-10 Code', test: 'code', value: 'I10', n: 1 }, { label: 'Hypertension flag', table: 'Cohort', col: 'Hypertension', test: 'yes' }] }, { ws: { tables: S } }); R.sample = o.report[0].items.map((x) => x.join(' ')).join(', '); }
const pts = T(['MRN', 'Index Date'], [['P1', '2024-06-01'], ['P2', '2024-06-01'], ['P3', '']]);
// 1 rule table date column guessed: first column whose name has "date" (here Birth date), so every reading is outside the window
{ const bp = T(['MRN', 'Birth date', 'Reading date', 'SBP'], [['P1', '1950-01-01', '2024-05-01', 150], ['P1', '1950-01-01', '2024-05-10', 152]]);
  R.dateColGuess = go(pts, { BP: bp }, { idx: 'Index Date', crit: [{ label: '2 SBP>=140', table: 'BP', col: 'SBP', test: 'ge', value: '140', n: 2 }] }) + '   (P1 has 2 readings 22 and 31 days before index; expected Yes)'; }
// 2 rule table ID column guessed: "Patient MRN" does not match the ID pattern, so the first column (here Visit ID) is used
{ const bp = T(['Visit ID', 'Patient MRN', 'Reading date', 'SBP'], [['V1', 'P1', '2024-05-01', 150]]);
  R.idColGuess = go(pts, { BP: bp }, { crit: [{ label: 'SBP>=140', table: 'BP', col: 'SBP', test: 'ge', value: '140' }] }) + '   (expected P1=Yes)'; }
// 3 patient with blank index date: window not applied, so a reading 10 years earlier counts
{ const bp = T(['MRN', 'Reading date', 'SBP'], [['P3', '2014-01-01', 150], ['P2', '2014-01-01', 150]]);
  R.blankIndex = go(pts, { BP: bp }, { idx: 'Index Date', crit: [{ label: 'SBP>=140', table: 'BP', col: 'SBP', test: 'ge', value: '140' }] }) + '   (same 2014 reading: P2 No, P3 with blank index Yes)'; }
// 4 rule table with no date column: window silently not applied
{ const dx = T(['MRN', 'Code'], [['P1', 'I10']]);
  R.noDateCol = go(pts, { Dx: dx }, { idx: 'Index Date', crit: [{ label: 'code', table: 'Dx', col: 'Code', test: 'code', value: 'I10' }] }) + '   (no date column: window not applied, no warning)'; }
// 5 "2 readings" counts an exact duplicate row and two readings on the same day
{ const bp = T(['MRN', 'Reading date', 'SBP'], [['P1', '2024-05-01', 150], ['P1', '2024-05-01', 150], ['P2', '2024-05-01 08:00', 145], ['P2', '2024-05-01 09:00', 146]]);
  R.sameDay = go(pts, { BP: bp }, { crit: [{ label: '2 SBP>=140', table: 'BP', col: 'SBP', test: 'ge', value: '140', n: 2 }] }) + '   (P1 one reading entered twice; P2 two readings an hour apart)'; }
// 6 "number at least" with the value left blank: every number counts
{ const bp = T(['MRN', 'Reading date', 'SBP'], [['P1', '2024-05-01', 110], ['P2', '2024-05-01', 0]]);
  R.blankThreshold = go(pts, { BP: bp }, { crit: [{ label: 'SBP at least (blank)', table: 'BP', col: 'SBP', test: 'ge', value: '' }] }); }
// 7 code range written with a decimal end matches nothing
R.codeRange = ['I60-I69', 'I60-I69.9', 'I63.0-I63.9', 'E11.0-E11.9', 'I10-I15'].map((v) => `"${v}" -> [${RT.codeList(v).slice(0, 4).join(' ')}${RT.codeList(v).length > 4 ? ' ...' : ''}] hits I63.4: ${RT.codeHit('I63.4', RT.codeList(v))}`).join('; ');
// 8 text contains: negated and partial words count
{ const notes = T(['MRN', 'Note'], [['P1', 'No history of hypertension'], ['P2', 'Patient denies hypertension'], ['P3', 'prehypertension']]);
  R.textNeg = go(pts, { Notes: notes }, { crit: [{ label: 'text htn', table: 'Notes', col: 'Note', test: 'text', value: 'hypertension' }] }) + '   (all three notes say no hypertension)'; }
// 9 "at least 2 rules" with one rule: never Yes, no warning
{ const dx = T(['MRN', 'Code'], [['P1', 'I10']]); R.k2OneRule = go(pts, { Dx: dx }, { combine: 'k2', crit: [{ label: 'code', table: 'Dx', col: 'Code', test: 'code', value: 'I10' }] }); }
// 10 leading zeros: patient 00123 and 123 merged
{ const p = T(['MRN'], [['00123'], ['123']]); const dx = T(['MRN', 'Code'], [['00123', 'I10']]); R.zeros = go(p, { Dx: dx }, { crit: [{ label: 'code', table: 'Dx', col: 'Code', test: 'code', value: 'I10' }] }); }
// 11 days before left blank: only the index day counts
{ const bp = T(['MRN', 'Reading date', 'SBP'], [['P1', '2024-05-01', 150]]); R.blankBefore = go(pts, { BP: bp }, { idx: 'Index Date', before: '', crit: [{ label: 'SBP>=140', table: 'BP', col: 'SBP', test: 'ge', value: '140' }] }) + '   (reading 31 days before, Days before left blank)'; }
// 12 check (passed): US-style and written-out reading dates are read, so these rows are kept
{ const bp = T(['MRN', 'Reading date', 'SBP'], [['P1', '05/01/2024', 150], ['P2', 'May 1 2024', 150]]); R.badDates = go(pts, { BP: bp }, { idx: 'Index Date', crit: [{ label: 'SBP>=140', table: 'BP', col: 'SBP', test: 'ge', value: '140' }] }); }
// 13 speed
{ const n = 100000; const p = T(['MRN', 'Index Date'], Array.from({ length: n }, (_, i) => ['P' + i, '2024-06-01'])); const bp = T(['MRN', 'Reading date', 'SBP'], Array.from({ length: n * 5 }, (_, i) => ['P' + (i % n), '2024-0' + (1 + (i % 5)) + '-15', 120 + (i % 40)]));
  const t = Date.now(); RT.runTool(RT.byId.phenotype, { main: p }, { mrn: 'MRN', idx: 'Index Date', before: 365, after: 0, combine: 'any', crit: [{ label: 's', table: 'BP', col: 'SBP', test: 'ge', value: '140', n: 2 }] }, { ws: { tables: { BP: bp } } }); R.speed = (Date.now() - t) + ' ms for 100k patients x 5 readings'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
