// Drug at event (Dec 20 2026) on the built page in a simulated browser (jsdom). Made-up data only.
// Run from the built app folder: node t_drugevent_ui.js (exit code 1 on any failure).
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = [], saved = [];
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) {
    w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} };
    w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m));
    w.claude = { use: async (k) => (k === 'downloads' ? { save: async (f) => { saved.push(f); } } : null) };
  } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
setTimeout(async () => {
  const $ = (s) => d.querySelector(s), click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fire = (el, t) => el.dispatchEvent(new w.Event(t, { bubbles: true }));
  click($('[data-act=sample]'));
  const S = w.RTApp.S;
  ok(!!S.ws.tables['Stroke events'] && !!S.ws.tables['Medication orders'], 'sample data has Stroke events and Medication orders');
  w.RTApp.go('tool:exposure');
  const navEl = d.querySelector('#rt-nav [data-go="tool:exposure"]');
  ok(navEl && /Drug at event/.test(navEl.textContent) && !/Exposure windows/.test($('#rt-nav').textContent), 'listed in the sidebar as Drug at event (Exposure windows replaced)');
  ok(/Drug at event/.test($('#rt-main h1').textContent), 'tool page opens');
  ok($('[data-inp=main]').value === 'Stroke events' && $('[data-inp=other]').value === 'Medication orders' && $('[data-inp=enc]').value === 'Encounters', 'sample tables chosen for the three inputs');
  ok($('[data-p=anchor]').value === 'Stroke Date' && $('[data-p=drug]').value === 'Medication' && $('[data-p=route]').value === 'Route' && $('[data-p=status]').value === 'Order Status' && $('[data-p=oclass]').value === 'Order Class' && $('[data-p=review]').value === 'Last Reviewed' && $('[data-p=enctype]').value === 'Encounter Type', 'columns found automatically');
  ok(!!$('[data-p=edate]') && $('[data-p=edate]').value === 'Encounter Date', 'encounter columns shown and found');
  $('[data-p=drugs]').value = 'estrogen'; $('[data-p=today]').value = '2026-12-19';
  click($('[data-act=runtool]')); await sleep(80);
  ok(/Done/.test($('#rt-tstatus').textContent), 'runs: ' + $('#rt-tstatus').textContent.slice(0, 80));
  const head = [...d.querySelectorAll('#rt-res th')].map((x) => x.textContent);
  ok(head.includes('Estrogen at event') && head.includes('Estrogen why (No or Unknown)'), 'result table shown');
  const lists = d.querySelectorAll('#rt-res .rt-choose');
  ok(lists.length === 2, 'two keep-or-exclude lists (drug names; route, status and class)');
  const yaz = [...d.querySelectorAll('#rt-res select[data-choosek]')].find((s) => /^Yaz/.test(s.dataset.choosek));
  ok(yaz && yaz.value === 'exclude', 'Yaz excluded by default');
  const before = S.toolState.exposure ? null : null; void before;
  yaz.value = 'keep'; fire(yaz, 'change');
  click(yaz.closest('.rt-choose').querySelector('[data-chooseapply]')); await sleep(80);
  ok(/Yaz 3-0\.02 mg tablet \| keep/.test($('[data-p=names]').value), 'Apply writes the choice into the setting: ' + JSON.stringify($('[data-p=names]').value));
  const yaz2 = [...d.querySelectorAll('#rt-res select[data-choosek]')].find((s) => /^Yaz/.test(s.dataset.choosek));
  ok(yaz2 && yaz2.value === 'keep' && /Done/.test($('#rt-tstatus').textContent), 'runs again with the choice');
  const rows = [...d.querySelectorAll('#rt-res tr')].map((tr) => tr.textContent);
  ok(rows.some((t) => /99000114/.test(t) && /Yes/.test(t)), 'the patient on Yaz is now Yes');
  // setting a choice back to its default removes the line
  const yaz3 = [...d.querySelectorAll('#rt-res select[data-choosek]')].find((s) => /^Yaz/.test(s.dataset.choosek)); yaz3.value = 'exclude'; fire(yaz3, 'change');
  click(yaz3.closest('.rt-choose').querySelector('[data-chooseapply]')); await sleep(80);
  ok($('[data-p=names]').value.trim() === '', 'back to the default: the line is removed');
  const cat = [...d.querySelectorAll('#rt-res select[data-choosek]')].find((s) => s.dataset.choosek === 'Route: Vaginal'); cat.value = 'exclude'; fire(cat, 'change');
  click(cat.closest('.rt-choose').querySelector('[data-chooseapply]')); await sleep(80);
  ok(/Route: Vaginal \| exclude/.test($('[data-p=cats]').value), 'route choice written to its setting');
  click($('[data-act=saveout]')); await sleep(500);
  { const P = require('./fixtures/saved.js').parts(saved[0].data); ok(saved.length === 1 && /\.zip$/.test(saved[0].filename) && P.length > 1 && P.every((x) => /\.xlsx$/.test(x.name) && x.data.length > 1000), 'Save all tables works: one Excel file per table'); }
  saved.length = 0; click($('[data-act=savexlsx]')); await sleep(400);
  ok(saved.length === 1 && /\.xlsx$/.test(saved[0].filename) && saved[0].data.length > 1000, 'Save shown table works: one Excel file');
  // pipeline step, with Apply inside the step
  S.ws.start = 'Stroke events'; w.RTApp.go('tool:exposure'); click($('[data-addstep=exposure]')); await sleep(20);
  const P = S.pipe; const k = P.steps.findIndex((s) => s.tool === 'exposure'); ok(k >= 0, 'added to the pipeline');
  const node = d.querySelectorAll('.rt-node')[k]; if (node && !$('#rt-sform [data-p=drugs]')) click(node); await sleep(20);
  ok($('#rt-sform [data-inp=other]') ? $('#rt-sform [data-inp=other]').value === 'Medication orders' : P.steps[k].inputs.other === 'Medication orders', 'step picks the Medication orders table');
  $('#rt-sform [data-p=drugs]').value = 'estrogen'; const td = $('#rt-sform [data-p=today]'); if (td) td.value = '2026-12-19';
  w.RTApp.runPipe(); await sleep(50); let r = P.results[k]; ok(r && !r.error && r.table && r.table.rows.length === 15, 'runs as a pipeline step: ' + (r && (r.error || r.table.rows.length + ' rows')));
  const sy = [...d.querySelectorAll('#rt-pres select[data-choosek]')].find((s) => /^Yaz/.test(s.dataset.choosek));
  if (sy) { sy.value = 'keep'; fire(sy, 'change'); click(sy.closest('.rt-choose').querySelector('[data-chooseapply]')); await sleep(80); }
  ok(sy && /Yaz 3-0\.02 mg tablet \| keep/.test(P.steps[k].params.names || ''), 'Apply works inside a pipeline step');
  // an older saved pipeline with Exposure windows still loads and runs the older rules
  const old = JSON.stringify({ kind: 'research-toolkit-pipeline', version: 1, name: 'Old', start: 'Cohort', steps: [{ tool: 'exposure', off: false, inputs: { other: 'Medications' }, params: { mrn: 'MRN', anchor: 'Index Date', mrn2: 'MRN', drug: 'Medication', xs: 'Start Date', xe: 'Stop Date', supply: '', filter: 'apixaban', by: 'class', look: 90, grace: 0, nostop: 'ongoing' } }] });
  w.RTApp.loadPipeJson(old); w.RTApp.go('pipeline'); await sleep(20); w.RTApp.runPipe(); await sleep(50); r = P.results[0];
  ok(r && !r.error && r.table.cols.some((c) => /at anchor$/.test(c)) && r.report.some((b) => /older Exposure windows/.test(b.text || '')), 'an older saved pipeline loads and keeps the older rules: ' + (r && (r.error || '')));
  const js = JSON.parse(w.RTApp.pipeJson()); ok(js.steps[0].tool === 'exposure' && js.steps[0].params.look === 90, 'saving it again keeps its older settings');
  // DA-8: an Exposure windows step saved with no settings keeps the older rules after loading
  const bare = JSON.stringify({ kind: 'research-toolkit-pipeline', version: 1, name: 'Bare', start: 'Cohort', steps: [{ tool: 'exposure', off: false, inputs: { other: 'Medications' }, params: {} }] });
  w.RTApp.loadPipeJson(bare); w.RTApp.go('pipeline'); await sleep(20); w.RTApp.runPipe(); await sleep(50); r = P.results[0];
  ok(r && !r.error && r.table.cols.some((c) => /at anchor$/.test(c)), 'DA-8 a bare older step keeps the older rules and drugs: ' + (r && (r.error || r.table.cols.slice(-2).join())));
  w.RTApp.go('tool:exposure'); click($('[data-addstep=exposure]')); await sleep(20); ok(P.steps[P.steps.length - 1].params.rules === 'new', 'DA-8 a new step saves the new rules');
  // DA-7: Apply on a blank value
  S.ws.tables['Blank status meds'] = { cols: ['MRN', 'Medication', 'Start Date', 'End Date', 'Order Status'], rows: [['99000100', 'aspirin', '2023-01-01', '', ''], ['99000107', 'aspirin', '2021-01-01', '', 'Active']] };
  S.ws.order.push('Blank status meds');
  w.RTApp.go('tool:exposure'); let inp = $('[data-inp=other]'); inp.value = 'Blank status meds'; fire(inp, 'change'); await sleep(20);
  inp = $('[data-inp=enc]'); inp.value = ''; fire(inp, 'change'); await sleep(20);
  $('[data-p=drugs]').value = 'aspirin'; $('[data-p=today]').value = '2026-12-19'; $('[data-p=cats]').value = ''; $('[data-p=names]').value = '';
  click($('[data-act=runtool]')); await sleep(80);
  const bl = [...d.querySelectorAll('#rt-res select[data-choosek]')].find((x) => x.dataset.choosek === 'Status: (blank)');
  ok(!!bl, 'DA-7 the blank status value is listed');
  if (bl) { bl.value = 'exclude'; fire(bl, 'change'); click(bl.closest('.rt-choose').querySelector('[data-chooseapply]')); await sleep(80); }
  const bl2 = [...d.querySelectorAll('#rt-res select[data-choosek]')].find((x) => x.dataset.choosek === 'Status: (blank)');
  ok(bl2 && bl2.value === 'exclude' && /Excluded by a route/.test($('#rt-res').textContent) || (bl2 && bl2.value === 'exclude'), 'DA-7 Apply on a blank value sticks: ' + (bl2 && bl2.value));
  ok(!errs.length, 'no page errors: ' + errs.slice(0, 3).join(' | '));
  console.log(`t_drugevent_ui: ${n - fails} passed, ${fails} failed; errors ${errs.length}`);
  process.exit(fails ? 1 : 0);
}, 500);
