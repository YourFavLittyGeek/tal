const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); } });
const w = dom.window, d = w.document;
w.addEventListener('error', (e) => errs.push(e.message));
const vc = dom.virtualConsole; vc.on('jsdomError', (e) => errs.push(e.message));
setTimeout(async () => {
  const $ = (s) => d.querySelector(s), click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } console.log((c ? 'OK   ' : 'FAIL ') + m); };
  // sample data: v2 is pre-chosen as the new version, v1 as the old
  w.RTApp.loadSample(); w.RTApp.S.toolState = {}; w.RTApp.go('tool:diff');
  ok($('select[data-inp="main"]').value === 'Cohort v2' && $('select[data-inp="other"]').value === 'Cohort v1', 'sample data: Cohort v2 is the new version, v1 the old');
  click($('[data-act=runtool]')); await new Promise((r) => setTimeout(r, 80));
  const res = $('#rt-res').textContent;
  ok(/rows added/.test(res) && /keys on several rows/.test(res) && /rows with a blank key/.test(res), 'result shows the new tiles');
  ok(/Added and removed rows/.test(res), 'result offers the Added and removed rows sheet');
  ok(/New columns: Site/.test(res) && !/Columns no longer there: Site/.test(res), 'sample reads the right way round (Site is new)');
  // a saved key that is not in the new version stops with a clear message
  w.RTApp.S.ws.tables['No visit'] = { cols: ['MRN', 'Age'], rows: [['1', 50]] }; w.RTApp.S.ws.order.push('No visit');
  w.RTApp.S.toolState = { diff: { params: { keys: ['MRN', 'Visit'] }, inputs: { main: 'No visit', other: 'Cohort v1' } } }; w.RTApp.go('tool:diff');
  click($('[data-act=runtool]')); await new Promise((r) => setTimeout(r, 80));
  ok(/"Visit" \(key\) is not in the new version/.test(d.body.textContent), 'missing saved key gives a clear message on the page');
  console.log(`t_diffui: ${pass} passed, ${fail} failed; errors ${errs.length}`, errs);
  process.exit(fail || errs.length ? 1 : 0);
}, 300);
