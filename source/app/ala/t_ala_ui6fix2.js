// ALA Phase 6 fix1 audit fixes: page test in a simulated browser (jsdom), on the built page. Made-up data only.
// Covers A7-2 (a review decision that re-runs the analysis keeps the procedure-row exam IDs of a saved crosswalk),
// A7-10 ("Save results" on the Validation page needs the same tick or saved crosswalk as the export) and A7-11 (Clear
// all warns again when something new is unsaved). The cases are the independent auditor's probe q4
// (docs/ala/phase6/fix1audit/q4_page.js), written here as pass/fail checks.
// Run from the folder that holds the built index.html: node ala/t_ala_ui6fix2.js
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = []; const saved = [];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const okBridge = { use: async (k) => (k === 'downloads' ? { save: async (f) => { saved.push(f); } } : null) };
let idbOpens = 0;
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); w.claude = okBridge; w.indexedDB = { open: () => { idbOpens++; return {}; } }; } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const $ = (s) => d.querySelector(s);
const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const main = () => $('#rt-main').textContent;
const prob = () => ($('.ala-prob') ? $('.ala-prob').textContent : '');
const dis = (sel) => { const e = $(sel); return !e || e.disabled; };
async function press(sel) { const n = saved.length; click($(sel)); for (let i = 0; i < 80 && saved.length === n; i++) await wait(25); await wait(30); return saved.length > n ? saved[saved.length - 1] : null; }
const fake = (name, data) => ({ name, size: data.length, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), text: async () => new TextDecoder().decode(data) });
async function feed(sel, file) { const el = $(sel); Object.defineProperty(el, 'files', { value: [file], configurable: true }); el.dispatchEvent(new w.Event('change', { bubbles: true })); for (let i = 0; i < 40; i++) await wait(25); }
const SV = require('../fixtures/saved.js'); const readBook = (data) => SV.book(data, (b) => w.TalRead.readBuffer(w.XLSX, b, { mode: 'iso' })); // a save is one-sheet files; opened together here
const rebuild = () => { click($('[data-ala-step=columns]')); click($('[data-ala=build]')); click($('[data-ala-step=export]')); };
const writeBook = async (book, edit) => { const named = book.order.map((n) => ({ name: n, table: { cols: book.sheets[n].rows[0], rows: book.sheets[n].rows.slice(1) } })); if (edit) edit(named); return Buffer.from((await w.RT.bundle(named, 'SYN-set')).data); };
const REP = [['MRN', 'Exam Date', 'Modality', 'Report'],
  ['SYN-T1', '2019-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation.'],
  ['SYN-T1', '2021-01-10', 'CTA', 'There is a 5 mm aneurysm of the right MCA bifurcation.'],
  ['SYN-P2', '2020-03-01', 'MRA', 'There is a 7 mm aneurysm of the basilar tip.'],
  ['SYN-P3', '2020-04-01', 'MRA', 'No intracranial aneurysm.']];
const PROC = [['MRN', 'Procedure Date', 'Procedure', 'Location', 'Status'],
  ['SYN-T1', '2018-01-01', 'Coil embolization', 'Basilar tip', 'Completed'],
  ['SYN-T1', '2021-06-01', 'Coil embolization', 'Right MCA bifurcation', 'Completed'],
  ['SYN-Q9', '2020-05-05', 'Clipping', 'Left ICA', 'Completed']];

setTimeout(async () => {
  const ls0 = Object.keys(w.localStorage).length, ss0 = Object.keys(w.sessionStorage).length;
  click($('#rt-nav [data-go="view:ala"]'));
  w.ALA.ui.addBook({ order: ['Reports'], sheets: { Reports: { rows: REP, offset: 0 } } }, { name: 'SYN-u7-reports.xlsx', size: 1, sha256: 'c'.repeat(64) });
  w.ALA.ui.addBook({ order: ['Procedures'], sheets: { Procedures: { rows: PROC, offset: 0 } } }, { name: 'SYN-u7-procedures.xlsx', size: 1, sha256: 'd'.repeat(64) });
  const S = w.ALA._state;
  S.step = 'columns'; w.RTApp.go('home'); w.RTApp.go('view:ala'); click($('[data-ala=build]'));
  ok(S.built && S.built.cohort.patients.length === 3 && S.built.procedures.events.length === 3, 'setup: 3 patients and 3 procedure rows built');
  click($('[data-ala-step=export]')); change($('[data-ala-exid=pseudo]')); click($('[data-ala=ex-make]'));
  const cwFile = await press('[data-ala=ex-cwsave]');
  const cwBook = readBook(cwFile.data);
  const savedMap = new Map(cwBook.sheets.Exams.rows.slice(1).map((r) => [String(r[0]), String(r[2])]));
  const evDate = new Map(S.built.procedures.events.map((e) => [e.eventId, e.date]));
  const tIds = cwBook.sheets.Exams.rows.slice(1).filter((r) => /-T\d+$/.test(String(r[0])));
  ok(tIds.length === 3 && tIds.every((r) => evDate.has(String(r[2]))), 'setup: the saved crosswalk lists the 3 procedure rows');
  const t1 = tIds.find((r) => /^ALA-[0-9A-Z]{8}-T1$/.test(String(r[0])) && S.ex.cw.patients.get('SYN-T1') === String(r[0]).slice(0, 12));
  ok(t1 && evDate.get(String(t1[2])) === '2018-01-01', 'A7-2: in the saved crosswalk, SYN-T1\'s T1 is its first procedures-table row (2018)');
  // A7-2: the crosswalk is loaded, then a merge decision re-runs the analysis with no rebuild
  rebuild(); await feed('#ala-cwfile', fake('SYN-cw.zip', cwFile.data));
  ok(!dis('[data-ala=ex-save]'), 'setup: the matching crosswalk unlocks the export');
  click($('[data-ala-step=review]')); $('#ala-ini').value = 'qa'; click($('[data-ala=rv-ini]'));
  const P = S.built.longitMachine.patients.find((p) => p.mrn === 'SYN-T1'); const [a1, a2] = P.aneurysms;
  const dm = w.ALA.review.decide(S.review, { kind: 'link', field: 'link', target: { a: a2.observations[0].obsId, b: w.ALA.review.anchorOf(a1) }, value: 'same', reason: 'synthetic: side typed wrongly', machineValue: a2.observations[0].linkVerdict, mrn: 'SYN-T1' });
  w.ALA.ui.rerunLongit(); click($('[data-ala-step=export]'));
  ok(dm.ok && S.built.longit !== S.built.longitMachine, 'setup: the merge decision re-ran the analysis');
  const ex1 = await press('[data-ala=ex-save]');
  ok(!!ex1, 'A7-2: the export still saves (the exam IDs did not change)');
  const te1 = ex1 ? readBook(ex1.data).sheets['Treatment events'].rows.slice(2).filter((r) => /-T\d+$/.test(String(r[3]))) : [];
  ok(te1.length === 3 && te1.every((r) => evDate.get(savedMap.get(String(r[3]))) === String(r[5])), 'A7-2: every procedure row in the export has the treatment date of the row the saved crosswalk names');
  // A7-2 defence: if the exam IDs the export would write ever differ from the ones the crosswalk was saved with, the export locks
  S.ex.cwExams = '["changed"]'; w.ALA.ui.rerunLongit(); click($('[data-ala-step=export]'));
  ok(dis('[data-ala=ex-save]') && /no longer matches/.test(main()), 'A7-2: when the exam IDs change after a re-run, the export locks and says why');
  await feed('#ala-cwfile', fake('SYN-cw.zip', cwFile.data));
  ok(!dis('[data-ala=ex-save]'), 'A7-2: loading the crosswalk again unlocks it');
  // A7-10: "Save results" needs the identifiable tick too
  change($('[data-ala-exid=ident]')); $('#ala-exack').checked = true; change($('#ala-exack'));
  click($('[data-ala-step=valid]')); change($('#ala-vafrac'), '0.5');
  const tf = await press('[data-ala=va-tpl]'); const tb = readBook(tf.data);
  const named = tb.order.map((n) => ({ name: n, table: { cols: tb.sheets[n].rows[1], rows: tb.sheets[n].rows.slice(2) } }));
  const lab = named.find((x) => x.name === 'Reference labels').table; const ip = lab.cols.indexOf('Present'); for (const r of lab.rows) r[ip] = 'no';
  await feed('#ala-vafile', fake('SYN-labels.zip', Buffer.from((await w.RT.bundle(named, 'SYN-labels')).data))); click($('[data-ala=va-run]'));
  ok(!!(S.va.result && S.va.result.ok), 'setup: identifiable labels loaded and compared');
  const vr0 = await press('[data-ala=va-save]');
  ok(!!vr0, 'A7-10: with the tick, "Save results" saves');
  click($('[data-ala-step=export]')); $('#ala-exack').checked = false; change($('#ala-exack'));
  ok(dis('[data-ala=ex-save]'), 'setup: with the tick removed, the identifiable export is locked');
  click($('[data-ala-step=valid]'));
  const vr = await press('[data-ala=va-save]');
  ok(!vr && /patient IDs are not ready/.test(main()), 'A7-10: with the tick removed, "Save results" saves nothing and says why');
  click($('[data-ala-step=export]')); change($('[data-ala-exid=pseudo]'));
  // A8-2: the report-sentences warning states what is taken out, without "any value written after MRN"
  change($('#ala-exexc'), 'sentences');
  ok(/record numbers written after an MRN label \(5 or more digits/.test(main()) && !/any value written after/.test(main()) && /About file lists the exact rules/.test(main()), 'A8-2: the report-sentences warning no longer says any value after "MRN" is taken out');
  change($('#ala-exexc'), 'none');
  // A7-11: Clear all warns again when something new is not saved
  click($('[data-ala-step=review]')); const rs = await press('[data-ala=rv-save]');
  ok(!!rs && !w.ALA.review.unsaved(S.review), 'setup: the review session is saved');
  click($('[data-ala-step=export]')); S.ex.cw = null; click($('[data-ala-step=export]')); click($('[data-ala=ex-make]'));
  click($('[data-ala-step=files]')); click($('[data-ala=clear]'));
  ok(/study IDs/.test(S.msg) && !/review decisions/.test(S.msg) && S.files.length === 2, 'setup: the first press names only the study IDs');
  const P2 = S.built.longitMachine.patients.find((p) => p.mrn === 'SYN-P2'); const b1 = P2.aneurysms[0];
  const dv = w.ALA.review.decide(S.review, { kind: 'value', field: 'side', target: { type: 'aneurysm', anchor: w.ALA.review.anchorOf(b1) }, mrn: 'SYN-P2', value: 'midline', reason: 'synthetic', machineValue: w.ALA.review.aneurysmMachine(b1).side });
  ok(dv.ok && w.ALA.review.unsaved(S.review), 'setup: a new review decision is made and not saved');
  click($('[data-ala-step=files]')); click($('[data-ala=clear]'));
  ok(S.files.length === 2 && /review decisions/.test(S.msg) && /study IDs/.test(S.msg), 'A7-11: the second press does not clear; it warns again and names the new review decision');
  click($('[data-ala=clear]'));
  ok(S.files.length === 0, 'A7-11: a third press, with nothing new, clears');
  // another action between the two presses disarms Clear all
  w.ALA.ui.addBook({ order: ['Reports'], sheets: { Reports: { rows: REP, offset: 0 } } }, { name: 'SYN-u7-reports.xlsx', size: 1, sha256: 'c'.repeat(64) });
  S.step = 'columns'; w.RTApp.go('home'); w.RTApp.go('view:ala'); click($('[data-ala=build]'));
  click($('[data-ala-step=export]')); change($('[data-ala-exid=pseudo]')); click($('[data-ala=ex-make]'));
  click($('[data-ala-step=files]')); click($('[data-ala=clear]'));
  const n0 = S.files.length;
  const other = d.createElement('button'); other.dataset.ala = 'lnext'; $('#rt-main').firstElementChild.appendChild(other); click(other);
  click($('[data-ala-step=files]')); click($('[data-ala=clear]'));
  ok(n0 === 1 && S.files.length > 0 && /not saved/.test(S.msg), 'A7-11: after another action, the next Clear all press warns again instead of clearing');

  ok(Object.keys(w.localStorage).length === ls0 && Object.keys(w.sessionStorage).length === ss0 && idbOpens === 0, 'nothing was written to browser storage');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ' [' + errs.slice(0, 3).join(' | ') + ']' : ''));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}, 300);
