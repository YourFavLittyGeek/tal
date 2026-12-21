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
  const $ = (s) => d.querySelector(s), log = (...a) => console.log(...a);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const PE = w.PointerEvent || w.MouseEvent;
  const fire = (el, type, x, y, extra = {}) => { const e = new PE(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ...extra }); if (!('pointerId' in e)) Object.defineProperty(e, 'pointerId', { value: extra.pointerId || 1 }); if (!('pointerType' in e) || e.pointerType === undefined) Object.defineProperty(e, 'pointerType', { value: extra.pointerType || 'mouse' }); el.dispatchEvent(e); };
  const layout = () => { // fake layout: each card 60px tall, 20px apart, flow at x 100..500
    const f = $('#rt-flow'); const nodes = [...d.querySelectorAll('#rt-flow .rt-node')];
    f.getBoundingClientRect = () => ({ left: 100, right: 500, width: 400, top: 100, bottom: 100 + nodes.length * 80, height: nodes.length * 80 });
    nodes.forEach((n, k) => { n.getBoundingClientRect = () => ({ left: 100, right: 500, width: 400, top: 100 + k * 80, bottom: 160 + k * 80, height: 60 }); });
  };
  const names = () => w.RTApp.S.pipe.steps.map((s) => s.tool + ':' + s.id.slice(-3)).join(',');
  w.RTApp.loadSample(); w.RTApp.go('pipeline');
  ['labs', 'merge', 'comorb'].forEach((t) => w.RTApp.addStep(t)); w.RTApp.go('pipeline'); layout();
  log('start', names(), 'chips', d.querySelectorAll('.rt-in-chip').length, 'chip text', [...d.querySelectorAll('.rt-node')[0].querySelectorAll('.rt-in-chip')].map((c) => c.textContent).join(' | '));
  log('draggable attr left', d.querySelectorAll('[draggable=true].rt-node').length);
  // mouse: drag step 1 (labs) below step 3
  let n0 = d.querySelectorAll('#rt-flow .rt-node')[0]; const t0 = n0.querySelector('.t');
  fire(t0, 'pointerdown', 200, 130); fire(d, 'pointermove', 205, 140); fire(d, 'pointermove', 220, 300);
  log('ghost', !!$('.rt-ghost'), 'line shown', $('.rt-dropline') && !$('.rt-dropline').hidden, 'line top', $('.rt-dropline') && $('.rt-dropline').style.top);
  fire(d, 'pointerup', 220, 300);
  log('after move', names(), 'ghost gone', !$('.rt-ghost'), 'line gone', !$('.rt-dropline'));
  // small move is a click, not a drag
  layout(); n0 = d.querySelectorAll('#rt-flow .rt-node')[1];
  fire(n0.querySelector('.t'), 'pointerdown', 200, 210); fire(d, 'pointermove', 202, 211); fire(d, 'pointerup', 202, 211);
  log('tiny move keeps order', names());
  // drop outside the flow cancels
  layout(); n0 = d.querySelectorAll('#rt-flow .rt-node')[0];
  fire(n0.querySelector('.t'), 'pointerdown', 200, 130); fire(d, 'pointermove', 220, 150); fire(d, 'pointermove', 900, 150); fire(d, 'pointerup', 900, 150);
  log('outside cancels', names());
  // escape cancels
  layout(); n0 = d.querySelectorAll('#rt-flow .rt-node')[0];
  fire(n0.querySelector('.t'), 'pointerdown', 200, 130); fire(d, 'pointermove', 220, 300);
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); fire(d, 'pointerup', 220, 300);
  log('escape cancels', names());
  // drag a tool from the sidebar to the top
  layout(); const side = d.querySelector('#rt-nav .rt-item[data-go="tool:egfr"]') || d.querySelector('#rt-nav .rt-item[data-go^="tool:"]');
  const tid = side.dataset.go.slice(5);
  fire(side, 'pointerdown', 40, 300); fire(d, 'pointermove', 60, 300); fire(d, 'pointermove', 200, 110); fire(d, 'pointerup', 200, 110);
  log('sidebar add', tid, '->', names());
  // drag the Labs entry from the sidebar to the end
  layout(); const lab = d.querySelector('#rt-nav .rt-item[data-go="lab"]');
  fire(lab, 'pointerdown', 40, 200); fire(d, 'pointermove', 60, 210); fire(d, 'pointermove', 200, 480); fire(d, 'pointerup', 200, 480);
  log('labs from sidebar', names());
  // touch on the grip
  layout(); n0 = d.querySelectorAll('#rt-flow .rt-node')[0]; const grip = n0.querySelector('.handle');
  fire(grip, 'pointerdown', 480, 130, { pointerType: 'touch', pointerId: 7 }); fire(d, 'pointermove', 480, 150, { pointerType: 'touch', pointerId: 7 }); fire(d, 'pointermove', 480, 230, { pointerType: 'touch', pointerId: 7 }); fire(d, 'pointerup', 480, 230, { pointerType: 'touch', pointerId: 7 });
  log('touch grip move', names());
  // touch hold on the card
  layout(); n0 = d.querySelectorAll('#rt-flow .rt-node')[0];
  fire(n0.querySelector('.t'), 'pointerdown', 200, 130, { pointerType: 'touch', pointerId: 8 }); await sleep(450);
  fire(d, 'pointermove', 200, 150, { pointerType: 'touch', pointerId: 8 }); fire(d, 'pointermove', 200, 230, { pointerType: 'touch', pointerId: 8 }); fire(d, 'pointerup', 200, 230, { pointerType: 'touch', pointerId: 8 });
  log('touch hold move', names());
  // touch scroll on the card does not drag
  layout(); n0 = d.querySelectorAll('#rt-flow .rt-node')[0];
  fire(n0.querySelector('.t'), 'pointerdown', 200, 130, { pointerType: 'touch', pointerId: 9 }); fire(d, 'pointermove', 200, 180, { pointerType: 'touch', pointerId: 9 }); await sleep(450); fire(d, 'pointerup', 200, 180, { pointerType: 'touch', pointerId: 9 });
  log('touch scroll no drag', names(), 'ghost', !!$('.rt-ghost'));
  // up/down buttons still work
  const before = names(); d.querySelectorAll('#rt-flow .rt-node')[0].querySelector('[data-act=down]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  log('arrow down', before, '->', names());
  // pipeline still runs
  w.RTApp.runPipe(); log('run errors', w.RTApp.S.pipe.results.filter((r) => r && r.error).map((r) => r.error));
  log('errors', errs.length, errs.slice(0, 5));
  process.exit(0);
}, 500);
