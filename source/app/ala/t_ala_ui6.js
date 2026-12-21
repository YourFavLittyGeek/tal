// ALA Phase 6: page test in a simulated browser (jsdom), on the built page. Made-up data only.
// Covers step 11 (export: study IDs, crosswalk save and load, the export lock, pseudonymized and identifiable
// saves, CSV, report sentences) and step 12 (blinded template, labels, comparison, results file).
// Run from the folder that holds the built index.html: node ala/t_ala_ui6.js
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = []; const saved = [];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const okBridge = { use: async (k) => (k === 'downloads' ? { save: async (f) => { saved.push(f); } } : null) };
const cancelBridge = { use: async (k) => (k === 'downloads' ? { save: async () => { const e = new Error('declined'); e.code = 'declined'; throw e; } } : null) };
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); w.claude = okBridge; } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)];
const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const main = () => $('#rt-main').textContent;
const prob = () => ($('.ala-prob') ? $('.ala-prob').textContent : '');
const dis = (sel) => { const e = $(sel); return !e || e.disabled; };
async function press(sel) { const n = saved.length; click($(sel)); for (let i = 0; i < 80 && saved.length === n; i++) await wait(25); await wait(30); return saved.length > n ? saved[saved.length - 1] : null; }
async function settle() { for (let i = 0; i < 10; i++) await wait(20); }
const fake = (name, data) => ({ name, size: data.length, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), text: async () => new TextDecoder().decode(data) });
async function feed(sel, file) { const el = $(sel); Object.defineProperty(el, 'files', { value: [file], configurable: true }); el.dispatchEvent(new w.Event('change', { bubbles: true })); for (let i = 0; i < 40; i++) await wait(25); }
const SV = require('../fixtures/saved.js'); const readBook = (data) => SV.book(data, (b) => w.TalRead.readBuffer(w.XLSX, b, { mode: 'iso' })); // a save is one-sheet files; opened together here
const allCells = (book) => Object.values(book.sheets).flatMap((s) => s.rows.flat()).map((c) => String(c == null ? '' : c));
const ROWS = [
  ['MRN', 'Exam Date', 'Modality', 'Report'],
  ['SYN-A', '2022-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation. Accession 98765432.'],
  ['SYN-A', '2023-01-10', 'CTA', 'The left MCA bifurcation aneurysm has enlarged, now measuring 6 mm.'],
  ['SYN-A', '2024-06-10', 'CTA', 'Status post coil embolization of the left MCA bifurcation aneurysm on 2024-03-01.'],
  ['SYN-A', '2024-09-10', 'CTA', 'The coiled left MCA bifurcation aneurysm is completely occluded.'],
  ['SYN-B', '2022-02-01', 'CTA', 'There is a 4 mm aneurysm of the left MCA bifurcation. There is also a 3 mm aneurysm of the right posterior communicating artery.'],
  ['SYN-B', '2023-02-01', 'CTA', 'The 4 mm left MCA bifurcation aneurysm is unchanged. The 3 mm right posterior communicating artery aneurysm is unchanged.'],
  ['SYN-C', '2023-03-01', 'MRA', 'There is a 7 mm aneurysm of the basilar tip.'],
  ['SYN-D', '2023-04-01', 'CTA', 'No intracranial aneurysm.'],
];
setTimeout(async () => {
  const lsBefore = Object.keys(w.localStorage).filter((k) => /ala/i.test(k)).length;
  click($('#rt-nav [data-go="view:ala"]'));
  w.ALA.ui.addBook({ order: ['S'], sheets: { S: { rows: ROWS, offset: 0 } } }, { name: 'SYN-p6.xlsx', size: 1, sha256: 'c'.repeat(64) });
  w.ALA._state.step = 'columns'; w.RTApp.go('home'); w.RTApp.go('view:ala'); click($('[data-ala=build]'));
  const S = w.ALA._state;
  ok(!!S.built && S.built.cohort.patients.length === 4, 'the made-up rows build (4 patients)');
  ok(!!$('[data-ala-step=export]') && !$('[data-ala-step=export]').disabled && !!$('[data-ala-step=valid]') && !$('[data-ala-step=valid]').disabled, 'steps 11 Export and 12 Validation are there and open after the build');
  ok(!/Phase \d/.test(main()) && /Import radiology reports/.test(main()), 'the page names no build phase (changed in Phase 7 C6: it said Phase 6)');

  // ---- step 11: export lock and study IDs
  click($('[data-ala-step=export]'));
  ok($('[data-ala-exid=ident]').checked && !$('[data-ala-exid=pseudo]').checked && dis('[data-ala=ex-save]'), 'by MRN is chosen by default, and still needs the tick');
  change($('[data-ala-exid=pseudo]'));
  ok(dis('[data-ala=ex-save]') && dis('[data-ala=ex-csv]') && dis('[data-ala=ex-cwsave]'), 'before study IDs exist, export, CSV and crosswalk save are locked');
  ok(/Pseudonymized — not de-identified/.test(main()), 'the page shows the label "Pseudonymized — not de-identified"');
  click($('[data-ala=ex-make]'));
  const cw = S.ex.cw; const ID_RE = w.ALA.pseudo.ID_RE;
  ok(cw && cw.patients.size === 4 && [...cw.patients.values()].every((v) => ID_RE.test(v)), 'Make new study IDs gives each of the 4 patients a random study ID (ALA-XXXXXXXX)');
  ok([...cw.patients.values()].every((v) => !/SYN/.test(v)), 'study IDs hold nothing of the MRN');
  ok(dis('[data-ala=ex-save]') && !dis('[data-ala=ex-cwsave]') && /not saved yet/.test(main()), 'with study IDs not saved yet, the export stays locked and the page says so');
  w.claude = cancelBridge; click($('[data-ala=ex-cwsave]')); await settle();
  ok(dis('[data-ala=ex-save]') && /Crosswalk not saved/.test(prob()), 'a cancelled crosswalk save keeps the export locked and says so');
  w.claude = okBridge;
  const cwFile = await press('[data-ala=ex-cwsave]');
  ok(cwFile && /^ala-crosswalk-IDENTIFIABLE-\d{4}-\d{2}-\d{2}\.zip$/.test(cwFile.filename), 'the crosswalk is saved as an IDENTIFIABLE file [' + (cwFile && cwFile.filename) + ']');
  const cwBook = readBook(cwFile.data);
  ok(cwBook.sheets.Patients && cwBook.sheets.Patients.rows.length === 5 && cwBook.sheets.Exams && cwBook.sheets.Exams.rows.length >= 8, 'the crosswalk holds Patients (4 rows) and the Exams list');
  ok(cwBook.perFile.length === 3 && cwBook.perFile.every((n) => n === 1), 'the crosswalk is About, Patients and Exams, one Excel file each');
  ok(!dis('[data-ala=ex-save]') && !dis('[data-ala=ex-csv]'), 'after the crosswalk is saved the export opens');

  // ---- pseudonymized export
  const xf = await press('[data-ala=ex-save]');
  ok(xf && /^ala-export-PSEUDONYMIZED-/.test(xf.filename), 'the export is saved as PSEUDONYMIZED [' + (xf && xf.filename) + ']');
  const xb = readBook(xf.data); ok(xb.perFile.length > 5 && xb.perFile.every((n) => n === 1), 'the export is one Excel file per table, one sheet each');
  const want = ['About', 'Cohort summary', 'Patients', 'Aneurysms', 'Exam findings', 'Treatment events', 'Post-treatment findings', 'Review decisions', 'Audit trail', 'Data-quality warnings', 'Methods and definitions'];
  ok(want.every((n) => xb.order.includes(n)), 'the export holds the sheets of the spec [' + xb.order.join(', ') + ']');
  const cells = allCells(xb);
  ok(!cells.some((c) => /SYN-/.test(c)), 'no MRN anywhere in the pseudonymized export');
  ok(!cells.some((c) => /SYN-p6\.xlsx/.test(c)) && !cells.some((c) => /\bR[0-9a-f]{12}\b/.test(c)), 'no file name and no internal report ID in the pseudonymized export');
  ok(xb.sheets.Patients.rows[0][0] === 'Pseudonymized — not de-identified' && xb.sheets.Patients.rows.length === 1 + 1 + 4, 'Patients starts with the label row, then one row per patient (4)');
  ok(/Pseudonymized — not de-identified/.test(main()) && /Run record SHA-256/.test(main()), 'the page confirms the save with the label and the run record');
  ok(!!$('.rt-table') && /Aneurysms/.test($('.rt-table').textContent), 'the sheets and their row counts are shown after the save');

  // ---- CSV of one sheet
  change($('#ala-excsv'), 'Aneurysms');
  const cf = await press('[data-ala=ex-csv]');
  const ct = cf ? new TextDecoder().decode(cf.data) : '';
  ok(cf && /^ala-aneurysms-PSEUDONYMIZED-/.test(cf.filename) && /^\uFEFF?Pseudonymized — not de-identified\r\n/.test(ct), 'the CSV of one sheet starts with the label line [' + (cf && cf.filename) + ']');
  ok(!/SYN-/.test(ct), 'no MRN in the CSV');

  // ---- report sentences setting
  change($('#ala-exexc'), 'sentences');
  ok(/can hold names, places and other identifiers/.test(main()), 'choosing report sentences shows a warning');
  const sf = await press('[data-ala=ex-save]'); const sb = readBook(sf.data); const sc = allCells(sb);
  ok(sc.some((c) => /left MCA bifurcation/.test(c)) && !sc.some((c) => /98765432|SYN-/.test(c)), 'with sentences, the evidence sentences are in, with the accession number and MRN taken out');
  change($('#ala-exexc'), 'none');

  // ---- rebuild: the crosswalk must be saved again for the new build; loading the saved file restores the same IDs
  const firstIds = new Map(cw.patients);
  click($('[data-ala-step=columns]')); click($('[data-ala=build]')); click($('[data-ala-step=export]'));
  ok(dis('[data-ala=ex-save]') && /Save the crosswalk for this build/.test(main()), 'after a rebuild the export is locked until the crosswalk is saved for the new build');
  S.ex.cw = null; w.ALA.ui && 0; click($('[data-ala-step=export]'));
  ok(/No study IDs yet/.test(main()), 'with the crosswalk dropped the page asks for study IDs again');
  await feed('#ala-cwfile', fake('ala-crosswalk.zip', cwFile.data));
  ok(S.ex.cw && [...firstIds].every(([m, id]) => S.ex.cw.patients.get(m) === id), 'loading the saved crosswalk gives the same patients the same study IDs');
  ok(!dis('[data-ala=ex-save]'), 'a loaded crosswalk that covers every patient opens the export');
  S.ex.cw = null; S.ex.cwFor = null; click($('[data-ala-step=export]'));
  { const two = SV.parts(cwFile.data).map((p) => fake(p.name, Buffer.from(p.data))); const el = $('#ala-cwfile'); Object.defineProperty(el, 'files', { value: two, configurable: true }); el.dispatchEvent(new w.Event('change', { bubbles: true })); for (let i = 0; i < 40; i++) await wait(25); }
  ok(S.ex.cw && S.ex.cw.patients.size === 4 && !dis('[data-ala=ex-save]'), 'the unpacked crosswalk files, chosen together, open the export too');
  const bad = await w.RT.toXlsx([{ name: 'Patients', table: { cols: ['Study ID', 'MRN'], rows: [['ALA-0000000I', 'SYN-A']] } }]);
  await feed('#ala-cwfile', fake('bad.xlsx', bad));
  ok(/not loaded/.test(prob()) && S.ex.cw.patients.size === 4, 'a crosswalk with a malformed study ID is refused and the loaded one is kept');

  // ---- identifiable export needs a tick
  change($('[data-ala-exid=ident]'));
  ok(S.ex.pseudo === false && dis('[data-ala=ex-save]') && !!$('#ala-exack'), 'identifiable export: locked until the box is ticked');
  $('#ala-exack').checked = true; change($('#ala-exack'));
  const idf = await press('[data-ala=ex-save]'); const idc = allCells(readBook(idf.data));
  ok(/^ala-export-IDENTIFIABLE-/.test(idf.filename) && idc.some((c) => c === 'SYN-A') && idc.includes('IDENTIFIABLE — contains MRNs and report locations'), 'the identifiable export is named and labelled IDENTIFIABLE and holds MRNs');
  change($('[data-ala-exid=pseudo]'));
  ok(S.ex.pseudo === true && !dis('[data-ala=ex-save]'), 'back to pseudonymized: the loaded crosswalk still opens the export');

  // ---- unsaved review decision warning
  click($('[data-ala-step=review]')); $('#ala-ini').value = 'ab'; click($('[data-ala=rv-ini]'));
  const an = S.built.longitMachine.patients.find((p) => p.mrn === 'SYN-C').aneurysms[0];
  change($('#ala-rvan'), `SYN-C|${an.aneurysmId}`);
  const sideOpt = $$('#ala-rvitem option').find((o) => /^value\|side/.test(o.value) || /Laterality/i.test(o.textContent));
  if (sideOpt) { change($('#ala-rvitem'), sideOpt.value); const v = $('#ala-rvval'); if (v) { const o = [...v.options].find((x) => x.value && x.value !== v.value); if (o) v.value = o.value; } const why = $('#ala-rvwhy'); if (why) why.value = 'reviewed on images'; click($('[data-ala=rv-decide]')); }
  click($('[data-ala-step=export]'));
  ok(S.review.decisions.length >= 1 && /not saved in a review session file/.test(main()), 'with a review decision not saved, the export page says so');
  const rf = await press('[data-ala=ex-save]'); const rb = readBook(rf.data);
  ok(rb.sheets['Review decisions'].rows.length >= 3 && allCells(rb).some((c) => /reviewed on images/.test(c)), 'the decision and its reason are in Review decisions');

  // ---- step 12: validation
  click($('[data-ala-step=valid]'));
  ok(/This is not a clinical validation/.test(main()) && /Made-up data: not a validation/.test(main()), 'the validation page says it is not a clinical validation, and that this is made-up data');
  ok(dis('[data-ala=va-run]'), 'Compare is locked before labels are loaded');
  change($('#ala-vafrac'), '0.5');
  const tf = await press('[data-ala=va-tpl]'); const tb = readBook(tf.data);
  ok(/^ala-reference-template-PSEUDONYMIZED-/.test(tf.filename) && tb.sheets['Reference labels'], 'the blinded template is saved [' + (tf && tf.filename) + ']');
  const tr = tb.sheets['Reference labels'].rows; const hi = tr.findIndex((r) => r[0] === 'Patient');
  const body = tr.slice(hi + 1);
  ok(body.length === 4 && body.every((r) => ID_RE.test(r[0]) && /^(test|development)$/.test(r[1])), 'one template row per patient, with study IDs and a set');
  ok(!allCells(tb).some((c) => /SYN-|Quantitative increase|Possible interval|treatment found/.test(c)), 'the template holds no MRN and no software result');
  // fill in labels: copy the template rows and write the reference answers
  const sid = (m) => S.ex.cw.patients.get(m); const setOf = (m) => body.find((r) => r[0] === sid(m))[1];
  const cols = tr[hi]; const col = (n) => cols.indexOf(n);
  const row = (m, ref, vals) => { const r = cols.map(() => ''); r[0] = sid(m); r[1] = setOf(m); r[col('Reference aneurysm')] = ref; for (const [k, v] of Object.entries(vals)) r[col(k)] = v; return r; };
  const labelRows = [
    row('SYN-A', 'A', { Present: 'yes', Side: 'left', Artery: 'MCA', 'Enlargement before treatment': 'yes', Treated: 'yes', 'Treatment date': '2024-03-01' }),
    row('SYN-B', 'A', { Present: 'yes', Side: 'left', Artery: 'MCA', 'Enlargement before treatment': 'no', Treated: 'no' }),
    row('SYN-B', 'B', { Present: 'yes', Side: 'right', Artery: 'PCOM', 'Enlargement before treatment': 'no', Treated: 'no' }),
    row('SYN-C', 'A', { Present: 'yes', Artery: 'basilar', Treated: 'no' }),
    row('SYN-D', '', { Present: 'no' }),
  ];
  const lx = await w.RT.toXlsx([{ name: 'Reference labels', table: { cols, rows: labelRows } }]);
  await feed('#ala-vafile', fake('labels.xlsx', lx));
  ok(S.va.labels && S.va.labels.ok && S.va.labels.patients.size === 4 && S.va.labels.rows.length === 4, 'the filled-in labels load (4 patients, 4 reference aneurysms) [' + (S.va.labels && S.va.labels.errors.join('; ')) + ']');
  ok(!dis('[data-ala=va-run]'), 'Compare opens once the labels are loaded');
  click($('[data-ala=va-run]'));
  ok(S.va.result && S.va.result.ok, 'the comparison runs');
  change($('#ala-vaset'), 'all');
  const rowsAll = S.va.result.rows.filter((r) => r[0] === 'all');
  const det = rowsAll.find((r) => r[1] === 'Detection (aneurysms)' && r[2] === 'Sensitivity');
  ok(det && det[3] === 4 && det[4] === 4, 'all: the software found the 4 reference aneurysms [' + (det && det.slice(3, 6).join('/')) + ']');
  const pB = S.va.result.pairs.filter((p) => p[0] === sid('SYN-B') && p[2] === 'B')[0];
  ok(pB && /-A2$/.test(pB[3]) && pB[5] === 'yes' && pB[6] === 'yes', 'the right PCOM reference aneurysm is matched to the software ICA-PCOM aneurysm, artery and side agreeing');
  const pC = S.va.result.pairs.filter((p) => p[0] === sid('SYN-C'))[0];
  ok(pC && pC[5] === 'yes' && pC[6] === '', 'the basilar reference aneurysm (no side written) is matched by artery');
  ok(/Detection/.test($('.rt-table').textContent) && /95% CI/.test($('.rt-table').textContent), 'the results table is shown with intervals');
  const vf = await press('[data-ala=va-save]'); const vb = readBook(vf.data); const vc = allCells(vb);
  ok(/^ala-validation-results-PSEUDONYMIZED-/.test(vf.filename) && vc.includes('Agreement between the software and the loaded reference labels. This is not a clinical validation.') && vc.includes('Made-up data: not a validation.'), 'the results file says agreement, not clinical validation, and made-up data');
  ok(!vc.some((c) => /SYN-/.test(c)) && vb.sheets.Results.rows[0][0] === 'Pseudonymized — not de-identified', 'the results file holds no MRN and is labelled');
  ok(['About', 'Results', 'Growth confusion', 'Matched pairs'].every((n) => vb.sheets[n] && vb.sheets[n].rows[0][0] === 'Pseudonymized — not de-identified'), 'A6-10: every sheet of the results file, About included, starts with the label');
  // a patient in both sets is an error, and Compare locks
  const twice = labelRows.concat([Object.assign(labelRows[0].slice(), { 1: setOf('SYN-A') === 'test' ? 'development' : 'test', [col('Reference aneurysm')]: 'Z' })]);
  const lx2 = await w.RT.toXlsx([{ name: 'Reference labels', table: { cols, rows: twice } }]);
  await feed('#ala-vafile', fake('labels2.xlsx', lx2));
  ok(S.va.labels && !S.va.labels.ok && dis('[data-ala=va-run]') && $$('.ala-lvl-error').length >= 1, 'a patient in both sets is shown as an error and Compare stays locked');

  ok(Object.keys(w.localStorage).filter((k) => /ala/i.test(k)).length === lsBefore, 'nothing of ALA was written to browser storage');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}, 300);
