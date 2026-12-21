// More harmonizer controls in jsdom, made-up data only.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const YN = ['Y', 'y', 'Yes', 'YES', 'N', 'no', 'No', 'n', '999', 'unk', ''];
const CITY = []; for (let i = 0; i < 60; i++) CITY.push('Town ' + String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String.fromCharCode(65 + (i % 7)) : ''));
const rows = []; for (let i = 0; i < 220; i++) rows.push(['P' + i, YN[i % YN.length], CITY[i % CITY.length], i % 4 ? 'Aspirin' : 'asprin']);
let fails = 0; const ok = (c, m) => { console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
setTimeout(async () => {
  try {
    const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)], click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    const A = w.RTApp, S = A.S;
    S.ws.order.push('T'); S.ws.tables.T = { cols: ['ID', 'Statin', 'City', 'Drug'], rows };
    A.go('tool:harmonize'); change($('[data-inp="main"]'), 'T'); click($('[data-act="runtool"]'));
    $$('#rt-res [data-hpc]').filter((x) => x.value !== 'ID').forEach((x) => { x.checked = true; }); click($('#rt-res [data-hpickgo]'));
    const out = () => S.toolOut.harmonize, blk = () => out().report.find((b) => b.type === 'groups'), cur = () => blk().cols[Number($('#rt-res [data-hsel][aria-selected=true]').dataset.hsel)];
    const count = (name) => { const m = {}; const t = out().table; const i = t.cols.indexOf(name); for (const r of t.rows) { const k = r[i] == null ? '' : r[i]; m[k] = (m[k] || 0) + 1; } return m; };
    console.log('  statin', cur().groups.map((g) => g.name + '(' + g.n + ')').join(' '));
    ok(cur().groups.filter((g) => !g.missing && g.n).length === 2 || cur().groups.filter((g) => !g.missing && g.n).length === 3, 'Y/N spellings form 2 groups (999 is a plain value until the option is on)');
    // select all + cancel
    click($('#rt-res [data-hselall="0"]')); ok($$('#rt-res .rt-hgrp[data-gi="0"] .rt-hchip[aria-pressed=true]').length === cur().groups[0].values.length, 'select all presses every chip');
    ok(!$('#rt-res .rt-hmove').hidden && /entr/.test($('#rt-res [data-hmovelbl]').textContent), 'move bar counts: ' + $('#rt-res [data-hmovelbl]').textContent);
    click($('#rt-res [data-hmovecancel]')); ok($('#rt-res .rt-hmove').hidden && !$('#rt-res .rt-hchip[aria-pressed=true]'), 'cancel clears');
    // option: 999 as missing
    const f = $('#rt-toolform'); const n9 = f.querySelector('[name="num9"],[data-p="num9"]') || [...f.querySelectorAll('input[type=checkbox]')].find((x) => /999|code/i.test(x.closest('label') ? x.closest('label').textContent : ''));
    if (n9) { n9.checked = true; change(n9); click($('[data-act="runtool"]')); console.log('  with 999 option', cur().groups.map((g) => g.name + '(' + g.n + ')').join(' ')); ok(cur().groups.some((g) => g.missing && g.mtype === 'notrec' && g.values.some((v) => v[0] === '999')), '999 goes to Not recorded (missing) with the option on'); } else ok(false, 'num9 option not found in form');
    // next column + filter + show all
    click($('#rt-res [data-hnav="1"]')); ok(cur().col === 'City', 'next column is City');
    ok($$('#rt-res .rt-hgrp').length === cur().groups.length, 'all groups drawn: ' + cur().groups.length);
    const fq = $('#rt-res [data-hfilter]'); ok(fq, 'filter shows when more than 8 groups');
    if ($('#rt-res [data-hmoreg]')) { click($('#rt-res [data-hmoreg]')); ok(!$$('#rt-res .rt-hgrp').some((g) => g.hidden), 'show all groups'); }
    // Drug: typo, mark as checked
    click($('#rt-res [data-hnav="1"]')); ok(cur().col === 'Drug' && cur().unsure > 0, 'Drug has a ? match: ' + cur().groups.map((g) => g.name + ':' + g.values.map((v) => v[0] + '/' + v[2]).join(',')).join(' '));
    click($('#rt-res [data-hok]')); ok(cur().unsure === 0 && !$('#rt-res .rt-hwarn'), 'mark all as checked');
    ok(count('Drug').asprin === 55, 'nothing written before approval');
    click($('#rt-res .rt-hsteps [data-hstep="3"]')); click($('#rt-res [data-happrove]'));
    ok(JSON.stringify(count('Drug')) === '{"Aspirin":220}', 'drug output after approval ' + JSON.stringify(count('Drug')));
    // add-column output
    const outSel = f.querySelector('[name="out"],[data-p="out"]') || [...f.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'add'));
    if (outSel) { change(outSel, 'add'); click($('[data-act="runtool"]')); ok(out().table.cols.includes('Drug (harmonized)') && out().table.cols.includes('Drug'), 'add a new column keeps the original'); } else ok(false, 'out option not found');
    // pipeline peek disables controls
    A.addStep('harmonize'); const P = S.pipe; P.steps[P.steps.length - 1].params.cols = ['Drug']; S.ws.start = 'T'; A.go('pipeline'); A.runPipe();
    A.addStep('logic'); A.go('pipeline'); A.runPipe();
    const pk = $(`.rt-mapn[data-sel="${P.steps[P.steps.length - 2].id}"]`); click(pk);
    ok($('#rt-pres .rt-hg'), 'harmonize step editor shows in the pipeline');
  } catch (x) { errs.push('test: ' + x.stack); }
  console.log('errors', errs.length, errs.slice(0, 5)); if (errs.length) fails++;
  console.log('fails', fails);
}, 300);
