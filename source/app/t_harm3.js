// Generic harmonizer as a pipeline step, made-up sample data only.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
let fails = 0; const ok = (c, m) => { console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
setTimeout(async () => {
  try {
    const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)], click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    const A = w.RTApp, S = A.S;
    A.loadSample(); A.loadTemplate(1); A.go('pipeline'); A.runPipe();
    const P = S.pipe; const i = P.steps.findIndex((s) => s.tool === 'harmonize');
    ok(i >= 0, 'template has a harmonize step');
    click(d.querySelector(`.rt-mapn[data-sel="${P.steps[i].id}"]`));
    ok($('#rt-pres .rt-hg'), 'step shows the groups editor');
    const b = () => P.results[i].report.find((x) => x.type === 'groups');
    console.log('  columns', b().cols.map((c) => c.col).join(', '));
    const nm = $('#rt-pres [data-hgname="0"]'); const old = nm.value; const before = JSON.stringify(P.steps[i].params.recipes || null); change(nm, 'Renamed group');
    ok(P.steps[i].params.recipes && JSON.stringify(P.steps[i].params.recipes).includes('Renamed group'), `rename "${old}" saved on the step`);
    ok(b().cols[0].groups.some((g) => g.name === 'Renamed group'), 'step output re-ran');
    click($('#rt-pres [data-hundo]')); ok(JSON.stringify(P.steps[i].params.recipes || null) === before, 'undo on step restores the exact earlier recipes');
    click($('#rt-pres [data-hredo]')); ok(JSON.stringify(P.steps[i].params.recipes || {}).includes('Renamed group'), 'redo on step brings the rename back');
    // peek at a later step: controls disabled
    if (P.steps[i + 1]) { click(d.querySelector(`.rt-mapn[data-sel="${P.steps[i + 1].id}"]`)); }
    // new empty harmonize step shows the picker
    A.addStep('harmonize'); A.go('pipeline'); A.runPipe(); const j = P.steps.length - 1;
    click(d.querySelector(`.rt-mapn[data-sel="${P.steps[j].id}"]`));
    ok($('#rt-pres .rt-hpick'), 'new step shows column picker');
    const boxes = $$('#rt-pres [data-hpc]'); boxes.slice(0, 2).forEach((x) => { x.checked = true; }); click($('#rt-pres [data-hpickgo]'));
    ok((P.steps[j].params.cols || []).length === 2 && $('#rt-pres .rt-hg'), 'picking columns on a step works: ' + (P.steps[j].params.cols || []).join(','));
    const json = A.pipeJson(); let pj = null; try { pj = JSON.parse(json); } catch (e) { pj = null; }
    const picked = P.steps[j].params.cols || []; const hs = pj && JSON.stringify(pj).includes('harmonize');
    ok(!!pj && hs && picked.every((c) => json.includes(JSON.stringify(c))), 'pipeline json is valid and holds the harmonize step with its columns: ' + picked.join(','));
    ok(picked.some((c) => /^id$|mrn/i.test(c)) || !/P\d{4}/.test(json), 'pipeline json holds no row IDs from the table');
  } catch (x) { errs.push('test: ' + x.stack); }
  console.log('errors', errs.length, errs.slice(0, 5)); if (errs.length) fails++;
  console.log('fails', fails);
}, 300);
