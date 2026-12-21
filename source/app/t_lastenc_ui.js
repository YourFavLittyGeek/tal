// Last encounter finder (Dec 19 2026) on the built page in a simulated browser (jsdom). Made-up data only.
// Run from the built app folder: node t_lastenc_ui.js (exit code 1 on any failure).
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
  ok(!!w.RTApp.S.ws.tables.Encounters, 'sample data has the Encounters table');
  w.RTApp.go('tool:lastenc');
  ok(!!d.querySelector('#rt-nav [data-go="tool:lastenc"]'), 'listed in the sidebar');
  ok(/Last encounter finder/.test($('#rt-main').textContent), 'tool page opens');
  ok($('[data-inp=main]').value === 'Encounters', 'Encounters chosen as the main table');
  ok($('[data-p=mrn]').value === 'MRN' && $('[data-p=edate]').value === 'Encounter Date', 'MRN and encounter date found automatically');
  ok(!$('[data-p=amrn]'), 'anchor columns hidden with no anchor table');
  $('[data-p=today]').value = '2026-12-19';
  click($('[data-act=runtool]')); await sleep(50);
  ok(/Done/.test($('#rt-tstatus').textContent), 'runs: ' + $('#rt-tstatus').textContent.slice(0, 80));
  const head = [...d.querySelectorAll('#rt-res th')].map((x) => x.textContent);
  ok(head.includes('Last encounter, short (YYYYMMDD)') && head[2] === 'Last encounter date (YYYY-MM-DD)' && head.includes('Note'), 'result table shown');
  ok(/year 9999/.test($('#rt-res').textContent) && /future/.test($('#rt-res').textContent), 'summary tiles shown');
  // anchor mode
  const inp = $('[data-inp=other]'); inp.value = 'MRI dates'; fire(inp, 'change'); await sleep(20);
  ok(!!$('[data-p=amrn]') && $('[data-p=adate]').value === 'MRI Date', 'anchor columns appear and are found');
  const md = $('[data-p=mode]'); md.value = 'anchor'; fire(md, 'change'); $('[data-p=today]').value = '2026-12-19';
  click($('[data-act=runtool]')); await sleep(50);
  ok(/Done/.test($('#rt-tstatus').textContent), 'anchor mode runs: ' + $('#rt-tstatus').textContent.slice(0, 80));
  ok([...d.querySelectorAll('#rt-res th')].some((x) => x.textContent === 'Days from last encounter to anchor'), 'days to anchor column shown');
  click($('[data-act=saveout]')); await sleep(400);
  { const P = require('./fixtures/saved.js').parts(saved[0].data); ok(saved.length === 1 && /\.zip$/.test(saved[0].filename) && P.length > 1 && P.every((x) => /\.xlsx$/.test(x.name) && x.data.length > 1000), 'Save all tables works: one Excel file per table'); }
  saved.length = 0; click($('[data-act=savexlsx]')); await sleep(400);
  ok(saved.length === 1 && /\.xlsx$/.test(saved[0].filename) && saved[0].data.length > 1000, 'Save shown table works: one Excel file');
  // pipeline step
  w.RTApp.S.ws.start = 'Encounters'; w.RTApp.go('tool:lastenc'); click($('[data-addstep=lastenc]')); await sleep(20);
  const P = w.RTApp.S.pipe; const k = P.steps.findIndex((s) => s.tool === 'lastenc'); ok(k >= 0, 'added to the pipeline');
  const node = d.querySelectorAll('.rt-node')[k]; if (node && !$('#rt-sform [data-p=edate]')) click(node); await sleep(20);
  ok($('#rt-sform [data-p=edate]') && $('#rt-sform [data-p=edate]').value === 'Encounter Date', 'step settings find the encounter date column');
  const td = $('#rt-sform [data-p=today]'); if (td) td.value = '2026-12-19';
  w.RTApp.runPipe(); const r = P.results[k]; ok(r && !r.error && r.table && r.table.rows.length > 0, 'runs as a pipeline step: ' + (r && (r.error || r.table.rows.length + ' rows')));
  ok(r && r.extras.some((e) => e.name === 'Removed rows'), 'step keeps its side tables (Removed rows) for later steps');
  click(d.querySelector('[data-addat="1"]')); ok(d.querySelectorAll('[data-pickadd=lastenc]').length === 1, 'offered in the add-step list');
  ok(!errs.length, 'no page errors: ' + errs.slice(0, 3).join(' | '));
  console.log(`t_lastenc_ui: ${n - fails} passed, ${fails} failed; errors ${errs.length}`);
  process.exit(fails ? 1 : 0);
}, 500);
