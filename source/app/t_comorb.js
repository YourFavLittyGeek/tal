// Second-pass fixes for Comorbidity scores (tool-audits/30 H5, H6, M5; Selim's decision Dec 16 2026:
// "ICD-10 only, report ICD-9"). Made-up data only. Run: node t_comorb.js [folder with the earlier tools, to compare clean data]
const RT = require('./core.js'); try { require('./stats.js'); } catch (e) {} require('./tools-a.js'); require('./tools-b.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const H = ['MRN', 'ICD', 'Date'];
const run = (rows, other, P = {}) => RT.runTool(RT.byId.comorb, { main: { cols: H, rows }, other }, Object.assign({ mrn: 'MRN', code: 'ICD', date: 'Date', which: 'both', look: 365 }, other ? { pmrn: 'ID', pidx: 'Index' } : {}, P), {});
const col = (o, n) => { const j = o.table.cols.indexOf(n); return j < 0 ? null : o.table.rows.map((r) => r[j]); };
const val = (o, id, n) => { const j = o.table.cols.indexOf(n); const r = o.table.rows.find((x) => x[0] === id); return r && j >= 0 ? r[j] : undefined; };
const flags = (o, id) => { const r = o.table.rows.find((x) => x[0] === id); return o.table.cols.filter((h, i) => /^(CCI|Elix): /.test(h) && r[i]).join('; '); };
const notes = (o) => o.report.filter((r) => r.type === 'note').map((r) => r.text || '').join(' | ');
const tiles = (o) => { const t = o.report.find((r) => r.type === 'tiles'); return new Map((t ? t.items : []).map((x) => [x[1], x[0]])); };
const D = '2024-01-01';

console.log('--- H5 ICD-9 codes are not matched against ICD-10 lists ---');
{ const o = run([['5', 'E870.0', D], ['5', 'E860.0', D], ['6', 'E890.1', D], ['7', '428.0', D]]);
  ok(!/Fluid/i.test(flags(o, '5')) && flags(o, '5') === '', 'H5 ICD-9 E870.0 and E860.0 no longer flag fluid and electrolyte disorders');
  ok(!/hypothyroid/i.test(flags(o, '6')), 'H5 ICD-9 E890.1 no longer flags hypothyroidism');
  ok(val(o, '7', 'Charlson index') === 0 && val(o, '7', 'ICD-9 codes (not scored)') === 1, 'H5 ICD-9 428.0 is counted as ICD-9, not scored');
  ok(['5', '6', '7'].every((id) => /^Incomplete: ICD-9 codes not scored/.test(val(o, id, 'Coverage'))), 'H5 patients with ICD-9 codes are marked incomplete');
  ok(tiles(o).get('ICD-9 codes not scored') === 4 && tiles(o).get('patients with complete coverage') === 0, 'H5 tiles count 4 ICD-9 codes and 0 complete patients');
  ok(/4 codes look like ICD-9/.test(notes(o)) && /not scored and those patients are marked incomplete/.test(notes(o)), 'H5 the note counts every ICD-9 code (the earlier note caught only some)'); }
{ const o = run([['3', '410.71', D], ['3', '4280', D], ['4', '250.00', D], ['4', 'V42.0', D], ['8', 'ICD9:585.6', D]]);
  ok(val(o, '3', 'ICD-9 codes (not scored)') === 2 && val(o, '4', 'ICD-9 codes (not scored)') === 2 && val(o, '8', 'ICD-9 codes (not scored)') === 1, 'H5 dotted, undotted, V codes and an ICD9: prefix are all counted as ICD-9');
  ok(col(o, 'Charlson index').every((x) => x === 0) && col(o, 'Elixhauser count').every((x) => x === 0), 'H5 none of them gives a flag'); }

console.log('--- E8xx and E9xx written with no dot ---');
{ const o = run([['1', 'E870', D], ['2', '428.0', D]]);
  ok(val(o, '1', 'ICD-9 codes (not scored)') === 1 && flags(o, '1') === '', 'E870 with no dot is taken as ICD-9 when the file has codes that can only be ICD-9');
  ok(/could be ICD-10 or ICD-9.*taken as ICD-9/.test(notes(o)), 'the note says how E870 was read'); }
{ const o = run([['1', 'E870', D], ['2', 'I50.9', D]]);
  ok(val(o, '1', 'ICD-10 codes scored') === 1 && /Fluid/i.test(flags(o, '1')), 'with no ICD-9-only codes in the file, E870 is read as ICD-10 E87.0 (fluid disorder)');
  ok(/could be ICD-10 or ICD-9.*read as ICD-10. Check them/.test(notes(o)), 'the note asks to check them'); }
{ const o = run([['1', 'E11.9', D], ['1', 'E1122', D], ['2', '428.0', D]]);
  ok(/Diabetes/.test(flags(o, '1')) && val(o, '1', 'Coverage') === 'Complete', 'ICD-10 E11.9 and E1122 still score in a file that also has ICD-9 codes'); }

console.log('--- H6 / M5 unreadable codes are counted, never silently 0 ---');
{ const o = run([['10', 'heart failure', D], ['10', 'I5', D], ['18', 'SNOMED:22298006', D], ['18', '22298006', D], ['19', 'R07.9', D]]);
  ok(val(o, '10', 'Unreadable codes (not scored)') === 2 && /^Incomplete: unreadable codes not scored/.test(val(o, '10', 'Coverage')), 'M5 free text and a short code are counted as unreadable; patient incomplete');
  ok(val(o, '18', 'Unreadable codes (not scored)') === 2, 'M5 SNOMED codes are counted as unreadable');
  ok(val(o, '19', 'Coverage') === 'Complete' && val(o, '19', 'ICD-10 codes scored') === 1, 'an ICD-10 code with no condition (R07.9) still gives complete coverage');
  ok(tiles(o).get('unreadable codes not scored') === 4 && !tiles(o).has('codes used'), 'H6 the tiles count unreadable codes; the old "codes used" tile is gone');
  ok(/4 codes are not readable as ICD-10 or ICD-9 \(for example "HEART FAILURE"|"heart failure"/.test(notes(o)), 'H6 the note names the unreadable codes'); }
{ const o = run([['9', 'ICD10:I21.4', D], ['11', 'i50.9', D], ['11', ' C78.0 ', D], ['12', 'ICD-10-CM: N18.6', D]]);
  ok(/Myocardial/.test(flags(o, '9')), 'M5 ICD10:I21.4 is now read (the prefix is removed)');
  ok(/Congestive heart failure/.test(flags(o, '11')) && /Metastatic/.test(flags(o, '11')), 'lower case and spaces around a code are fine');
  ok(/Renal/.test(flags(o, '12')), 'an "ICD-10-CM:" prefix with a space is read'); }
{ const o = run([['9', 'I21XYZ', D]]);
  ok(/Myocardial/.test(flags(o, '9')) && /I21XYZ\) can still match/.test(notes(o)), 'limit kept and stated: I21XYZ has an ICD-10 shape and still matches; the note says the shape check is not a full code check'); }

console.log('--- cells with several codes ---');
{ const o = run([['13', 'I50.9; C78.0', D], ['14', 'I10, 428.0', D], ['15', 'I10 C78.0', D], ['16', 'I50.9 | heart failure', D]]);
  ok(/Congestive/.test(flags(o, '13')) && /Metastatic/.test(flags(o, '13')) && val(o, '13', 'ICD-10 codes scored') === 2, 'a cell "I50.9; C78.0" is read as two ICD-10 codes');
  ok(val(o, '14', 'ICD-10 codes scored') === 1 && val(o, '14', 'ICD-9 codes (not scored)') === 1 && /^Incomplete/.test(val(o, '14', 'Coverage')), 'a cell with one ICD-10 and one ICD-9 code counts each');
  ok(val(o, '15', 'ICD-10 codes scored') === 2, 'two codes split by a space are both read');
  ok(val(o, '16', 'ICD-10 codes scored') === 1 && val(o, '16', 'Unreadable codes (not scored)') === 1, 'free text next to a code is one unreadable entry'); }

console.log('--- dates, windows and patients with no codes ---');
{ const o = run([['14', 'I21.4', '2023-12-31'], ['14', 'G30.9', '2022-01-01'], ['15', 'I21.4', 'not a date'], ['16', 'I50.9', '2023-06-01']],
    { cols: ['ID', 'Index'], rows: [['14', '2024-01-01'], ['15', '2024-01-01'], ['16', ''], ['17', '2024-01-01']] });
  ok(val(o, '14', 'Coverage') === 'Complete' && !/Dementia/.test(flags(o, '14')), 'a code outside the window is not used and does not make coverage incomplete');
  ok(val(o, '15', 'Codes with an unreadable date (not used)') === 1 && /^Incomplete: codes with an unreadable date not used/.test(val(o, '15', 'Coverage')), 'a code with an unreadable date marks the patient incomplete');
  ok(val(o, '17', 'Coverage') === 'No diagnosis codes' && val(o, '17', 'Charlson index') === 0, 'a patient with no codes says "No diagnosis codes"');
  ok(/1 patient has no readable index date/.test(notes(o)), 'the patient with no index date is still noted as before'); }
{ const o = run([['20', 'I21.4', '2020-01-01']], { cols: ['ID', 'Index'], rows: [['20', '2024-01-01']] });
  ok(val(o, '20', 'Coverage') === 'No codes in the window', 'codes only outside the window: "No codes in the window"'); }

console.log('--- tiles and median ---');
{ const o = run([['1', 'C78.0', D], ['2', 'I50.9', D], ['3', '428.0', D], ['3', 'C78.0', D]]);
  const t = tiles(o); ok(t.get('patients with complete coverage') === 2 && t.get('median Charlson index (complete coverage only)') === 3.5, 'the median is over complete patients only (6 and 1, not the incomplete patient 3)'); }

console.log('--- M9 coverage reaches the stats-ready export ---');
{ const o = run([['1', 'I50.9', D], ['2', '428.0', D]]);
  const ex = RT.runTool(RT.byId.statsexport, { main: o.table }, {}, {});
  const c = ex.table.cols.map((x) => String(x).toLowerCase());
  ok(c.includes('coverage') && c.some((x) => /icd_9_codes/.test(x)) && c.some((x) => /unreadable_codes/.test(x)), 'the export has Coverage, ICD-9 and unreadable code counts');
  const j = c.indexOf('coverage'); ok(ex.table.rows.some((r) => /Incomplete/.test(String(r[j]))), 'the incomplete patient keeps "Incomplete" in the export'); }

console.log('--- clean ICD-10 data scores as before ---');
{ const rows = [['1', 'I21.4', D], ['1', 'I50.9', D], ['2', 'E11.9', D], ['2', 'E11.22', D], ['3', 'C78.0; C50.9', D], ['4', 'K70.30', D], ['4', 'K72.90', D], ['5', 'N18.6', D], ['5', 'I10', D], ['6', 'F32.9', D], ['6', 'G30.9', D], ['7', 'B20', D]];
  const now = run(rows);
  const old = process.argv[2];
  if (old) {
    for (const k of Object.keys(require.cache)) delete require.cache[k];
    const R2 = require(old + '/core.js'); try { require(old + '/stats.js'); } catch (e) {} require(old + '/tools-a.js'); require(old + '/tools-b.js');
    const was = R2.runTool(R2.byId.comorb, { main: { cols: H, rows } }, { mrn: 'MRN', code: 'ICD', date: 'Date', which: 'both', look: 365 }, {});
    const pick = (o) => o.table.rows.map((r) => o.table.cols.map((h, i) => (/^(CCI|Elix): |index|Elixhauser/.test(h) ? r[i] : null)).filter((x) => x !== null).join(','));
    ok(JSON.stringify(pick(now)) === JSON.stringify(pick(was)), 'every flag and score for clean ICD-10 data matches the earlier tool');
  } else console.log('(skipped the comparison with the earlier tool: give its folder)');
  ok(col(now, 'Coverage').every((x) => x === 'Complete'), 'clean ICD-10 data: every patient complete'); }

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
