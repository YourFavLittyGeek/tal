// Generic harmonizer UI in jsdom, made-up data only.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const SM = ['never', 'Never smoker', 'Former', 'ex smoker', 'Formr smoker', 'current', 'Current', 'curent', 'declined', 'Unknown', '', 'N/A'];
const SEX = ['M', 'F', 'Male', 'female', 'FEMALE', 'm', 'Unknown', ''];
const SITE = ['Rochester', 'ROCHESTER', 'Rochster', 'Phoenix', 'Pheonix', 'Jacksonville', 'Jacksonvile', 'Scottsdale, AZ', 'AZ, Scottsdale', 'Mayo', '999'];
const rows = []; for (let i = 0; i < 160; i++) rows.push(['P' + (1000 + i), 20 + (i % 60), SM[i % SM.length], SEX[i % SEX.length], SITE[i % SITE.length], String(i % 3 ? 1 : 2), i % 5 ? 'Y' : 'no']);
let fails = 0; const ok = (c, m) => { console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(async () => {
  try {
    const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)], click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    const A = w.RTApp, S = A.S;
    S.ws.order.push('Messy'); S.ws.tables.Messy = { cols: ['ID', 'Age', 'Smoking', 'Gender', 'Site', 'Diabetes', 'Statin'], rows };
    A.go('tool:harmonize');
    change($('[data-inp="main"]'), 'Messy'); click($('[data-act="runtool"]'));
    await wait(50);
    const pcs = $$('#rt-res [data-hpc]').map((x) => x.value);
    ok(pcs.length === 7 && $('#rt-res .rt-hpick'), 'picker shows all columns: ' + pcs.join(','));
    const main = $$('#rt-res .rt-hpick > .rt-hpcs [data-hpc]').map((x) => x.value);
    ok(!main.includes('ID') && main.includes('Age') && main.includes('Diabetes'), 'picker main list (numbers now included) ' + main.join(','));
    ok(S.toolOut.harmonize.table.rows[0][2] === 'never', 'nothing changed before picking');
    $$('#rt-res [data-hpc]').filter((x) => ['Smoking', 'Gender', 'Site', 'Diabetes'].includes(x.value)).forEach((x) => { x.checked = true; });
    click($('#rt-res [data-hpickgo]'));
    await wait(30);
    const out = () => S.toolOut.harmonize, blk = () => out().report.find((b) => b.type === 'groups');
    const col = (n) => blk().cols.find((c) => c.col === n);
    const count = (name) => { const m = {}; const t = out().table; const i = t.cols.indexOf(name); for (const r of t.rows) { const k = r[i] == null ? '' : r[i]; m[k] = (m[k] || 0) + 1; } return m; };
    ok(blk() && blk().cols.length === 4, 'groups block for 4 columns');
    ok($$('#rt-res .rt-htabs button').length === 4, 'tabs shown');
    const gn = (c) => col(c).groups.map((g) => `${g.name}(${g.n}${g.unsure ? '?' : ''})`).join(' ');
    console.log('  smoking', gn('Smoking')); console.log('  gender', gn('Gender')); console.log('  site', gn('Site')); console.log('  diabetes', gn('Diabetes'), 'codes', JSON.stringify(col('Diabetes').codes));
    ok(col('Smoking').groups.filter((g) => g.missing).reduce((a, g) => a + g.n, 0) >= 30 && ['blank', 'na', 'unknown', 'declined'].every((t) => col('Smoking').groups.some((g) => g.missing && g.mtype === t)), 'smoking missing kinds kept apart: blanks, unknown, N/A, declined');
    ok(col('Diabetes').kind === 'keep' && /codes for categories/.test(col('Diabetes').typeAdvice.why), 'diabetes (1/2) left unchanged with advice, not assumed to be categories');
    ok(count('Diabetes')['1'] > 0, 'codes stay numbers until named');
    ok($('#rt-res .rt-hcard [data-hgname="0"]'), 'group name inputs exist');
    const s0 = col('Smoking').groups[0].name; change($('#rt-res [data-hgname="0"]'), 'Never smoked');
    ok(col('Smoking').groups.some((g) => g.name === 'Never smoked'), `renamed "${s0}" to Never smoked`);
    ok(!count('Smoking')['Never smoked'] && count('Smoking').never > 0, 'not approved yet, so the column is unchanged');
    const step = (n) => click($(`#rt-res .rt-hsteps [data-hstep="${n}"]`));
    const approve = () => { const si = $$('#rt-res .rt-htabs button').findIndex((x) => x.getAttribute('aria-selected') === 'true'); step(3); const okb = $('#rt-res [data-hok]'); if (okb) click(okb); const ab = $('#rt-res [data-happrove]'); const can = !!ab && !ab.disabled; if (can) click(ab); if (si >= 0) click($('#rt-res [data-hsel="' + si + '"]')); return can; };
    ok(approve(), 'approve is possible after confirming the suggestions');
    ok(col('Smoking').state === 'current' && count('Smoking')['Never smoked'] > 0, 'after approval the output uses the new name');
    step(1);
    const NS = () => col('Smoking').groups.find((g) => g.name === 'Never smoked');
    const g1 = col('Smoking').groups[1]; const v = g1.values[0][0];
    click($('#rt-res [data-hchip="1:0"]')); ok(!$('#rt-res .rt-hmove').hidden, 'move bar appears after tapping a chip');
    const target = col('Smoking').groups.findIndex((g) => g.name === 'Never smoked');
    change($('#rt-res [data-hmoveto]'), String(target));
    ok(NS().values.some((x) => x[0] === v), `moved "${v}" into Never smoked`);
    click($('#rt-res [data-hundo]')); ok(!NS().values.some((x) => x[0] === v), 'undo moved it back');
    const before = col('Smoking').groups.filter((g) => !g.missing).length;
    const idx = col('Smoking').groups.findIndex((g) => !g.missing && g.name !== 'Never smoked'); const mergedName = col('Smoking').groups[idx].name;
    change($(`#rt-res [data-hgname="${idx}"]`), 'never smoked');
    ok(col('Smoking').groups.filter((g) => !g.missing).length === before - 1, `same name merges "${mergedName}" into Never smoked`);
    const gi2 = col('Smoking').groups.findIndex((g) => !g.missing && g.values.length > 1);
    if (gi2 >= 0) { const nb = col('Smoking').groups.length; click($(`#rt-res [data-hchip="${gi2}:0"]`)); change($('#rt-res [data-hmoveto]'), 'new'); ok(col('Smoking').groups.length === nb + 1, 'move to a new group'); }
    const mi = col('Smoking').groups.findIndex((g) => !g.missing); const mv = col('Smoking').groups[mi].values[0][0];
    click($(`#rt-res [data-hchip="${mi}:0"]`)); change($('#rt-res [data-hmoveto]'), String(col('Smoking').groups.findIndex((g) => g.missing)));
    ok(col('Smoking').groups.find((g) => g.missing).values.some((x) => x[0] === mv), `moved "${mv}" to Missing`);
    const sp = $('#rt-res [data-hsplit]'); if (sp) { const n0 = col('Smoking').groups.length; click(sp); ok(col('Smoking').groups.length > n0, 'split makes more groups'); }
    step(2); change($('#rt-res [data-hmissout]'), 'name'); ok(col('Smoking').state === 'edited' || col('Smoking').state === 'none', 'an edit clears the approval: ' + col('Smoking').state); approve(); ok(col('Smoking').missingOut === 'name' && count('Smoking')[''] === undefined, 'missing written as its name: ' + Object.keys(count('Smoking')).join('|'));
    step(2); ok($('#rt-res [data-hmissout]').value === 'name', 'missing select keeps value');
    click($('#rt-res [data-hreset]')); ok(!((S.toolState.harmonize.params.recipes || {}).Smoking || { groups: [] }).groups.length, 'start over clears smoking recipe');
    const di = blk().cols.findIndex((c) => c.col === 'Diabetes'); click($(`#rt-res [data-hsel="${di}"]`));
    change($('#rt-res [data-hkind]'), 'words');
    ok($('#rt-res [data-hcode="1"]'), 'code inputs on diabetes tab after choosing to read it as words');
    change($('#rt-res [data-hcode="1"]'), 'No'); change($('#rt-res [data-hcode="2"]'), 'Yes');
    approve(); ok(JSON.stringify(count('Diabetes')) === JSON.stringify({ No: 106, Yes: 54 }) || (count('Diabetes').No > 0 && count('Diabetes').Yes > 0 && !count('Diabetes')['1']), 'codes named: ' + JSON.stringify(count('Diabetes')));
    const gi = blk().cols.findIndex((c) => c.col === 'Gender'); click($(`#rt-res [data-hsel="${gi}"]`));
    console.log('  gender auto', col('Gender').listName, gn('Gender'));
    ok(col('Gender').srcAuto && /sex/i.test(col('Gender').listName || ''), 'Gender sorted into the Sex list automatically');
    console.log('  gender counts', JSON.stringify(count('Gender')));
    approve(); ok(Object.keys(count('Gender')).filter((k) => k).length <= 2, 'gender ends in two groups');
    step(3); click($('#rt-res [data-hkeep]')); ok(JSON.parse(w.localStorage.getItem('tal-harm-recipes') || '[]').some((x) => x.name === 'Gender'), 'recipe kept in browser');
    ok($('#rt-res [data-husesaved]'), 'kept recipe picker shows');
    ok(new TextDecoder().decode(blk().file.data).includes('tal-harmonizer-recipe') && $('#rt-res [data-hsavefile]'), 'recipe file offered in the card');
    ok(out().extras.some((e) => e.name === 'Change log'), 'change log sheet');
    const R = w.RTHarm.recipesToJson([{ column: 'Site', recipe: { groups: [{ name: 'Rochester', values: ['Rochester', 'Mayo'] }, { name: 'Arizona', values: ['Phoenix', 'Scottsdale, AZ'] }] } }]);
    const si = blk().cols.findIndex((c) => c.col === 'Site'); click($(`#rt-res [data-hsel="${si}"]`)); step(3);
    const inp = $('#rt-res [data-hload]'); Object.defineProperty(inp, 'files', { value: [{ text: async () => R }], configurable: true }); change(inp);
    await wait(80);
    console.log('  site', gn('Site'));
    ok(col('Site').groups.some((g) => g.name === 'Arizona') && !count('Site').Arizona, 'loaded recipe shown for Site, column unchanged until approved'); approve(); ok(count('Site').Arizona > 0 && count('Site').Rochester > 0, 'loaded recipe applied to Site after approval');
    step(1); const f = $('#rt-res [data-hfilter]'); if (f) { f.value = 'zzz'; f.dispatchEvent(new w.Event('input', { bubbles: true })); ok($$('#rt-res .rt-hgrp').every((g) => g.hidden), 'filter hides groups'); }
    // kept recipe reused on a fresh run
    click($(`#rt-res [data-hsel="${gi}"]`)); click($('#rt-res [data-hreset]')); ok(!((S.toolState.harmonize.params.recipes || {}).Gender || { groups: [] }).groups.length && count('Gender').M === 20 && col('Gender').state === 'none', 'gender back to the suggestion, column back as written: ' + JSON.stringify(count('Gender')));
    step(3); const sv = $('#rt-res [data-husesaved]'); if (sv) { change(sv, '0'); ok(col('Gender').state === 'none', 'a kept recipe is loaded without its old approval'); approve(); ok(count('Gender').Female === 60 && count('Gender').Male === 60, 'kept recipe reused (Female, Male): ' + JSON.stringify(count('Gender'))); }
  } catch (x) { errs.push('test: ' + x.stack); }
  console.log('errors', errs.length, errs.slice(0, 5)); if (errs.length) fails++;
  console.log('fails', fails);
}, 300);
