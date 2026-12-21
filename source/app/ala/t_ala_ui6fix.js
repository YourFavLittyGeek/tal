// ALA Phase 6 audit fixes: page test in a simulated browser (jsdom), on the built page. Made-up data only.
// Covers A6-2 (a crosswalk saved for an earlier build keeps the export locked), A6-6 (the test share is checked),
// A6-8 (the identifiable tick does not survive a mode switch or a rebuild) and A6-9 (Clear all names both unsaved
// things in one message). The cases are the independent auditor's probe 3 (docs/ala/phase6/audit/p3_page.js),
// written here as pass/fail checks. Run from the folder that holds the built index.html: node ala/t_ala_ui6fix.js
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
const ROWS = [['MRN', 'Exam Date', 'Modality', 'Report'],
  ['0012345', '2022-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation.'],
  ['0012345', '2023-01-10', 'CTA', 'The left MCA bifurcation aneurysm has enlarged, now measuring 6 mm.'],
  [12345, '2023-03-01', 'MRA', 'There is a 7 mm aneurysm of the basilar tip.'],
  ['SYN-D', '2023-04-01', 'CTA', 'No intracranial aneurysm.']];
const ROWS2 = [['MRN', 'Exam Date', 'Modality', 'Report'], ['0012345', '2021-01-10', 'CTA', 'There is a 4 mm saccular aneurysm of the left MCA bifurcation.']];

setTimeout(async () => {
  const ls0 = Object.keys(w.localStorage).length, ss0 = Object.keys(w.sessionStorage).length;
  click($('#rt-nav [data-go="view:ala"]'));
  w.ALA.ui.addBook({ order: ['S'], sheets: { S: { rows: ROWS, offset: 0 } } }, { name: 'SYN-fixa.xlsx', size: 1, sha256: 'a'.repeat(64) });
  w.ALA._state.step = 'columns'; w.RTApp.go('home'); w.RTApp.go('view:ala'); click($('[data-ala=build]'));
  const S = w.ALA._state;
  ok(S.built && S.built.cohort.patients.length === 3, 'setup: 3 patients built');
  click($('[data-ala-step=export]')); change($('[data-ala-exid=pseudo]')); click($('[data-ala=ex-make]'));
  const cwFile = await press('[data-ala=ex-cwsave]');
  ok(!!cwFile && !!readBook(cwFile.data).sheets.Exams, 'setup: the crosswalk is saved with its Exams sheet');
  const firstIds = new Map(S.ex.cw.patients);

  // A6-2: the crosswalk saved for this build opens the export; one saved for an earlier build does not
  S.ex.cw.savedSize = S.ex.cw.patients.size;
  await feed('#ala-cwfile', fake('SYN-cw.zip', cwFile.data));
  ok([...firstIds].every(([m, id]) => S.ex.cw.patients.get(m) === id) && !dis('[data-ala=ex-save]') && /It lists the exam IDs of this build/.test(main()), 'A6-2: the crosswalk saved for this build loads and opens the export');
  w.ALA.ui.addBook({ order: ['S'], sheets: { S: { rows: ROWS2, offset: 0 } } }, { name: 'SYN-fixb.xlsx', size: 1, sha256: 'b'.repeat(64) });
  rebuild();
  ok(dis('[data-ala=ex-save]'), 'A6-2: after a rebuild that adds an earlier report the export is locked');
  await feed('#ala-cwfile', fake('SYN-cw-old-build.zip', cwFile.data));
  ok(dis('[data-ala=ex-save]'), 'A6-2: loading the crosswalk saved for the earlier build keeps the export locked');
  ok(/Its exam IDs are not the ones of this build/.test(main()) && /save the crosswalk again/.test(main()), 'A6-2: the page says the exam IDs differ and the crosswalk must be saved again');
  ok([...firstIds].every(([m, id]) => S.ex.cw.patients.get(m) === id), 'A6-2: the study IDs from the file are kept');
  const cw2 = await press('[data-ala=ex-cwsave]');
  ok(!!cw2 && !dis('[data-ala=ex-save]'), 'A6-2: saving the crosswalk for this build opens the export');

  // A6-8: the identifiable tick is cleared by a mode switch and by a rebuild
  change($('[data-ala-exid=ident]')); $('#ala-exack').checked = true; change($('#ala-exack'));
  ok(S.ex.identAck && !dis('[data-ala=ex-save]'), 'A6-8: setup: identifiable export opens once ticked');
  change($('[data-ala-exid=pseudo]')); change($('[data-ala-exid=ident]'));
  ok(!S.ex.identAck && dis('[data-ala=ex-save]') && !$('#ala-exack').checked, 'A6-8: switching to pseudonymized and back clears the tick');
  $('#ala-exack').checked = true; change($('#ala-exack'));
  rebuild();
  ok(dis('[data-ala=ex-save]') && !$('#ala-exack').checked, 'A6-8: a rebuild needs a new tick');
  change($('[data-ala-exid=pseudo]'));

  // A6-6: the test share must leave patients in both sets
  click($('[data-ala=ex-make]')); await press('[data-ala=ex-cwsave]');
  click($('[data-ala-step=valid]'));
  for (const [v, why] of [['', 'an empty box'], ['0', '0'], ['1', '1'], ['abc', 'text'], ['0.05', 'a share that puts no patient in the test set (3 patients)']]) {
    change($('#ala-vafrac'), v);
    const n = saved.length; const f = await press('[data-ala=va-tpl]');
    ok(!f && saved.length === n && /test share|leaves one set empty/.test(prob() + main()), `A6-6: ${why} is refused and no template is saved`);
  }
  change($('#ala-vafrac'), '0.5');
  const tf = await press('[data-ala=va-tpl]');
  const tb = tf && readBook(tf.data);
  const tr = tb ? tb.sheets['Reference labels'].rows : []; const hi = tr.findIndex((r) => r[0] === 'Patient');
  const sets = tr.slice(hi + 1).map((r) => r[1]);
  ok(!!tf && sets.includes('test') && sets.includes('development') && !!tb.sheets['Set assignment'], 'A6-6: a share of 0.5 saves a template with both sets and the set assignment sheet');

  // A6-9: Clear all with unsaved study IDs and unsaved review decisions names both in one message
  click($('[data-ala-step=review]')); $('#ala-ini').value = 'zz'; click($('[data-ala=rv-ini]'));
  const P = S.built.longitMachine.patients.find((p) => p.aneurysms.length); const an = P.aneurysms[0];
  const r = w.ALA.review.decide(S.review, { kind: 'value', field: 'side', target: { type: 'aneurysm', anchor: w.ALA.review.anchorOf(an) }, mrn: P.mrn, value: 'right', reason: 'synthetic', machineValue: w.ALA.review.aneurysmMachine(an).side });
  S.ex.cw = null; click($('[data-ala-step=export]')); click($('[data-ala=ex-make]'));
  ok(r.ok && w.ALA.pseudo.unsaved(S.ex.cw) && w.ALA.review.unsaved(S.review), 'A6-9: setup: unsaved study IDs and an unsaved review decision');
  S.step = 'files'; click($('[data-ala-step=files]'));
  click($('[data-ala=clear]'));
  const m1 = S.msg || '';
  ok(S.files.length > 0 && /study IDs/.test(m1) && /review decisions/.test(m1), 'A6-9: the first Clear all press keeps the files and names both unsaved things in one message');
  click($('[data-ala=clear]'));
  ok(S.files.length === 0, 'A6-9: the second press clears');

  ok(Object.keys(w.localStorage).length === ls0 && Object.keys(w.sessionStorage).length === ss0 && idbOpens === 0, 'nothing was written to browser storage');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ' [' + errs.slice(0, 3).join(' | ') + ']' : ''));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}, 300);
