const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); } });
const w = dom.window, d = w.document;
w.addEventListener('error', (e) => errs.push(e.message));
const vc = dom.virtualConsole; vc.on('jsdomError', (e) => errs.push(e.message));
setTimeout(async () => {
  const $ = (s) => d.querySelector(s), click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } console.log((c ? 'OK   ' : 'FAIL ') + m); };
  // 1. only one table loaded: second table is not pre-chosen
  const RT = w.RT; w.RTApp.S.ws.tables = { 'Only table': { cols: ['MRN', 'Age'], rows: [['1', 50], ['', 60]] } }; w.RTApp.S.ws.order = ['Only table']; w.RTApp.S.toolState = {};
  w.RTApp.go('tool:merge');
  const sel = $('select[data-inp="other"]');
  ok(sel && sel.value === '' && /choose a table/.test(sel.options[0].textContent), 'one table loaded: second table shows "(choose a table)"');
  click($('[data-act=runtool]')); await new Promise((r) => setTimeout(r, 50));
  ok(/Choose a table for "Second table"/.test(d.body.textContent), 'running without a second table asks for it');
  // 2. sample data: merge runs, tiles and missing sheet shown
  w.RTApp.S.toolState = {}; w.RTApp.loadSample(); w.RTApp.go('tool:merge');
  ok($('select[data-inp="other"]').value === 'PHQ-9 survey', 'sample data: second table pre-chosen as before');
  click($('[data-act=runtool]')); await new Promise((r) => setTimeout(r, 80));
  const res = $('#rt-res').textContent;
  ok(/first-table rows matched/.test(res) && /keys only in the second table/.test(res), 'result shows the new tiles');
  ok(/Who is missing where/.test(res), 'result offers the Who is missing where sheet');
  console.log(`t_mergeui: ${pass} passed, ${fail} failed; errors ${errs.length}`, errs);
  process.exit(fail || errs.length ? 1 : 0);
}, 300);
