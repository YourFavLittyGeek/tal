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
  const log = (...a) => console.log(...a);
  log('theme', d.documentElement.getAttribute('data-rt-theme'), 'nav items', d.querySelectorAll('#rt-nav .rt-item').length, 'groups', d.querySelectorAll('#rt-nav h4').length);
  click($('[data-act=sample]'));
  log('view', w.RTApp.S.view, 'tables', Object.keys(w.RTApp.S.ws.tables).length, 'cards', d.querySelectorAll('.rt-tcard').length, 'preview rows', d.querySelectorAll('#rt-dprev tr').length);
  // every tool page renders and runs
  let fails = 0;
  for (const t of w.RT.tools) {
    w.RTApp.go('tool:' + t.id);
    if (t.id === 'numcheck' || t.id === 'refcheck') click($('[data-act=sampletext]')); if ($('[data-act=example]')) click($('[data-act=example]'));
    click($('[data-act=runtool]'));
    const st = $('#rt-tstatus').textContent; const ok = /Done/.test(st);
    if (!ok) fails++;
    log((ok ? 'ok  ' : 'FAIL') + ' ' + t.id.padEnd(12) + st.slice(0, 90) + ' | rep ' + d.querySelectorAll('#rt-res .rt-rep > *').length + ' rows ' + d.querySelectorAll('#rt-rtable tr').length);
  }
  // pipeline: templates
  w.RTApp.go('pipeline');
  for (let k = 0; k < 4; k++) {
    w.RTApp.loadTemplate(k); w.RTApp.runPipe();
    const P = w.RTApp.S.pipe; log('template', k, P.results.map((r, i) => r.error ? 'ERR:' + r.error : (r.table ? r.table.rows.length + 'x' + r.table.cols.length : '-')).join(' | '));
  }
  // interactive bits
  const P = w.RTApp.S.pipe;
  click(d.querySelector('[data-addat="1"]')); log('picker open', !!$('.rt-picker'), 'opts', d.querySelectorAll('[data-pickadd]').length);
  click($('[data-pickadd=dupes]')); log('steps after insert', P.steps.map((s) => s.tool).join(','));
  click(d.querySelector('[data-act=down][data-i="1"]')); log('after move', P.steps.map((s) => s.tool).join(','));
  click(d.querySelector('[data-act=toggle][data-i="2"]')); log('off', P.steps[2].off);
  w.RTApp.runPipe(); log('run', P.results.map((r) => r.error ? 'ERR ' + r.error : r.skipped ? 'skip' : r.table.rows.length).join(','));
  click(d.querySelector('[data-peek]:not([data-peek=start])')); log('peek table rows', d.querySelectorAll('#rt-pres tr').length);
  const j = w.RTApp.pipeJson(); w.RTApp.loadPipeJson(j); w.RTApp.go('pipeline'); log('json roundtrip steps', w.RTApp.S.pipe.steps.length, j.includes('99000') ? 'HAS DATA' : 'settings only');
  click(d.querySelector('.rt-node')); log('panel form fields', d.querySelectorAll('#rt-sform [data-p]').length);
  // theme switch
  click(d.querySelector('[data-t=light]')); log('theme now', d.documentElement.getAttribute('data-rt-theme'));
  // lab view
  w.RTApp.go('lab'); log('lab visible', !$('#labView').hidden, 'main hidden', $('#rt-main').hidden, 'lab steps', d.querySelectorAll('#labView .step').length);
  // figures group + SGS engine
  log('figures nav', d.querySelectorAll('#rt-nav [data-go="view:figdata"]').length, 'SGS', !!w.SGS, w.SGS && w.SGS.VERSION && w.SGS.VERSION.app, 'parts', w.SGS && ['util','dist','describe','lm','km','spec','data','registry','Store','text'].filter((k) => !w.SGS[k]).join(',') || 'all');
  w.RTApp.go('view:figdata'); log('figdata page', $('#rt-main').hidden ? 'HIDDEN' : 'shown', 'rows in column table', d.querySelectorAll('#rt-main table tr').length, 'error box', !!d.querySelector('#rt-main .rt-err'));
  let hookRan = 0; w.RTApp.registerView('t_hook', { label: 'Test hook', render(el, api) { hookRan++; el.innerHTML = '<p id="t-hook">' + api.names().length + '</p>'; } });
  w.RTApp.go('view:t_hook'); log('registerView', hookRan > 0, 'tables seen', ($('#t-hook') || {}).textContent);
  try { const t = w.SGS.text; log('text measure', JSON.stringify(t.measure('Mean ± SD', { family: 'Arimo', size: 10 })).slice(0, 80)); } catch (e) { log('text ERR', e.message); }
  w.RTApp.go('lab');
  w.RTApp.go('home'); { const tiles = d.querySelectorAll('#rt-main .rt-qt,#rt-main .rt-tt'); const noIc = [...tiles].filter((b) => !b.querySelector('.ic svg')).length; log('home tiles', tiles.length, 'without icon', noIc, 'groups', d.querySelectorAll('.rt-gbox').length, 'privacy text', ((d.body.textContent.match(/.{0,60}stays.{0,40}/g)) || ['none']).join(' // '), 'title', d.title, 'brand', d.querySelector('.rt-brand b').textContent); }
  { const t = [...d.querySelectorAll('#rt-main .rt-tt')]; let bad = 0; for (const b of t) { w.RTApp.go('home'); const k = b.dataset.go; const el = d.querySelector(`#rt-main .rt-tt[data-go="${k}"]`); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); const want = k.startsWith('tool:') ? 'tool' : k.startsWith('view:') ? 'view' : k; if (w.RTApp.S.view !== want) bad++; } log('home tile clicks', t.length, 'wrong', bad); }
  log('errors', errs.length, errs.slice(0, 5));
  log('tool fails', fails);
  process.exit(0);
}, 500);
