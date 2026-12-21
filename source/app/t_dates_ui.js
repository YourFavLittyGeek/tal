// Second-pass date fixes in a simulated browser (jsdom), made-up data only: the ask buttons on a tool page and on a
// pipeline step, saving the answers in the pipeline file, the relabelled date setting, and the ask on the Labs page.
// Run from the built app folder: node t_dates_ui.js
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; } });
const w = dom.window, d = w.document;
w.addEventListener('error', (e) => errs.push(e.message));
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
setTimeout(async () => {
  const $ = (s) => d.querySelector(s), click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fire = (el, t) => el.dispatchEvent(new w.Event(t, { bubbles: true }));
  let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
  const A = w.RTApp, RT = w.RT || w.ResearchToolkit;
  A.S.ws.tables.Visits = { cols: ['MRN', 'Visit'], rows: [['2', '10/03/2024'], ['3', '03/10/2024']] }; A.S.ws.order.push('Visits');
  A.S.toolState = { statsexport: { params: {}, inputs: { main: 'Visits' } } }; A.go('tool:statsexport');
  click($('[data-act=runtool]')); await sleep(80);
  const bDmy = $('#rt-res [data-act=dateans][data-o=dmy]'), bMdy = $('#rt-res [data-act=dateans][data-o=mdy]');
  ok(/Day\/month order needed/.test($('#rt-res').textContent) && bDmy && bMdy, 'tool page: an either-way column shows the question with two buttons');
  ok(bDmy && /Day first \(2024-03-10\)/.test(bDmy.textContent) && /Month first \(2024-10-03\)/.test(bMdy.textContent), 'tool page: each button shows what the example would become');
  click(bDmy); await sleep(80);
  ok(/Kept as text so leading zeros stay/.test($('#rt-res').textContent) && !$('#rt-res [data-act=dateans]') && /read day first \(your answer for this column\)/.test($('#rt-res').textContent), 'tool page: pressing Day first reruns and the result names the answer');
  ok(JSON.parse(A.pipeJson()).dateAnswers.Visit === 'dmy' && JSON.parse(A.pipeJson()).dateOrder === 'auto', 'pipeline file: the date setting and the answer are saved (settings only)');
  A.go('data'); await sleep(30);
  const sel = $('#rt-dorder');
  ok(sel && /Work it out per column; ask when unclear/.test(sel.options[0].textContent) && sel.value === 'auto', 'Data page: the date option says what it does');
  ok($('#rt-dans') && /Your date answers: Visit day first/.test($('#rt-dans').textContent) && $('[data-act=dateclear]'), 'Data page: saved answers are shown with a Clear button');
  click($('[data-act=dateclear]')); await sleep(30);
  ok(!$('#rt-dans'), 'Data page: Clear removes the saved answers');
  const saved = JSON.stringify({ kind: 'research-toolkit-pipeline', version: 1, name: 'p', start: 'Visits', dateOrder: 'auto', dateAnswers: { Visit: 'mdy', Bad: 'xyz' }, steps: [{ tool: 'statsexport', inputs: {}, params: {} }] });
  A.loadPipeJson(saved); A.go('pipeline'); await sleep(30);
  ok(JSON.parse(A.pipeJson()).dateAnswers.Visit === 'mdy' && !('Bad' in JSON.parse(A.pipeJson()).dateAnswers), 'pipeline file: loading restores valid answers and drops invalid ones');
  A.loadPipeJson(JSON.stringify({ kind: 'research-toolkit-pipeline', version: 1, name: 'p', start: 'Visits', steps: [{ tool: 'statsexport', inputs: {}, params: {} }] }));
  // clear the answer by hand to reach the ask on a pipeline step
  A.go('data'); await sleep(20); click($('[data-act=dateclear]')); await sleep(20); A.go('pipeline'); await sleep(20);
  A.runPipe(); await sleep(80);
  const pb = $('[data-act=dateans][data-where=pipe][data-o=mdy]');
  ok(!!pb, 'pipeline: the stopped step shows the two buttons');
  if (pb) { click(pb); await sleep(80); }
  ok(!$('[data-act=dateans]') && /2024-10-03/.test($('#rt-main').textContent), 'pipeline: pressing Month first reruns the pipeline with the answer');
  // Labs page: either-way lab dates stop the run with buttons; the answer is kept in the setup file
  w.makeSample = () => ({ Labs: [['MRN', 'Lab Name', 'Result Value', 'Reference Range', 'Units', 'Result Date'], ['0042', 'Sodium', 140, '135-145', 'mmol/L', '10/03/2024'], ['0042', 'Sodium', 141, '135-145', 'mmol/L', '03/10/2024']] });
  A.go('lab'); click($('#useSample')); await sleep(900);
  ok(/could be read either way\. When you run, TAL asks once/.test($('#dateMsg').textContent), 'Labs page: step 1 says it will ask when you run');
  click($('#next2')); await sleep(80); click($('#next3')); await sleep(50);
  const none = d.querySelector('input[name=amode][value=none]'); none.checked = true; fire(none, 'change');
  click(d.querySelector('section.step[data-page="3"] [data-step="4"]')); await sleep(50);
  click($('#runBtn')); await sleep(800);
  const lb = $('#runMsg [data-dkey="labs:Result Date"][data-dord="dmy"]');
  ok(!!lb && /Day\/month order needed/.test($('#runMsg').textContent), 'Labs page: the run stops and asks with two buttons');
  if (lb) { click(lb); await sleep(1500); }
  ok(!$('#results').hidden && /Done in/.test($('#runMsg').textContent), 'Labs page: pressing Day first runs');
  ok(/"Result Date".*read day first \(your answer for this column\)/.test($('#log').textContent), 'Labs page: the log names the answer');
  console.log(`t_dates_ui: ${pass} passed, ${fail} failed; errors ${errs.length}`, errs);
  process.exit(fail || errs.length ? 1 : 0);
}, 300);
