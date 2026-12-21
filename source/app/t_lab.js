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
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const vis = () => [...d.querySelectorAll('#labView section.step')].filter((s) => !s.hidden).map((s) => s.dataset.page).join(',');
  w.RTApp.go('lab');
  log('start page', vis());
  click($('#useSample')); await sleep(900);
  log('after sample page', vis(), 'status', ($('#labStatus')||{}).textContent.slice(0,80));
  click($('#next2')); log('page', vis(), 'lab rows', d.querySelectorAll('#labList tr, #labList .labrow').length);
  click($('#next3')); log('page', vis(), 'matchBox shown', !$('#matchBox').hidden, 'cleanOnly shown', !$('#cleanOnlyBox').hidden);
  // tester
  $('#testerBox').open = true; $('#testerBox').dispatchEvent(new w.Event('toggle')); await sleep(100);
  log('tester labs', d.querySelectorAll('#testerBox input[type=checkbox]').length);
  click($('#next4')); log('page', vis());
  click($('#runBtn')); await sleep(1500);
  log('results shown', !$('#results').hidden, 'runMsg', ($('#runMsg')||{}).textContent.slice(0,100), 'recipeMsg', $('#recipeMsg').hidden ? '' : $('#recipeMsg').textContent.slice(0,100));
  log('sendTal visible', !$('#sendTal').hidden);
  const before = Object.keys(w.RTApp.S.ws.tables).length; click($('#sendTal')); log('tables added', Object.keys(w.RTApp.S.ws.tables).length - before);
  // clean only
  click(d.querySelector('[data-step="3"]'));
  const none = d.querySelector('input[name=amode][value=none]'); none.checked = true; none.dispatchEvent(new w.Event('change', { bubbles: true }));
  log('clean-only: matchBox hidden', $('#matchBox').hidden, 'cleanOnly shown', !$('#cleanOnlyBox').hidden);
  click(d.querySelector('section.step[data-page="3"] [data-step="4"]')); click($('#runBtn')); await sleep(1500);
  log('clean-only results', !$('#results').hidden, ($('#runMsg')||{}).textContent.slice(0,100));
  // error routing: fixed anchor with no date
  click(d.querySelector('.chip[data-step="3"]'));
  const fx = d.querySelector('input[name=amode][value=fixed]'); fx.checked = true; fx.dispatchEvent(new w.Event('change', { bubbles: true }));
  const fd = d.querySelector('#aFixed input[type=date], #aFixed input'); if (fd) { fd.value = ''; fd.dispatchEvent(new w.Event('input', { bubbles: true })); }
  click(d.querySelector('.chip[data-step="4"]')); click($('#runBtn')); await sleep(800);
  log('fixed no date -> page', vis(), 'msg', $('#recipeMsg').hidden ? ($('#runMsg')||{}).textContent.slice(0,120) : $('#recipeMsg').textContent.slice(0,120));
  // chip navigation
  click(d.querySelector('.chip[data-step="1"]')); log('chip 1 page', vis());
  log('errors', errs.length, errs.slice(0, 5));
  process.exit(0);
}, 500);
