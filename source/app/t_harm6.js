// Harmonizer: categories first, then codes, then review. jsdom, made-up data only.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const SM = ['current smoker', 'never', 'N', 'Y', 'former', 'quit 2010', '', 'Current', 'Never'];
const RACE = ['White', 'Asian', 'White; Asian', 'Black', 'White', 'Asian', 'Black; White', 'Unknown', 'white'];
const rows = []; for (let i = 0; i < 90; i++) rows.push(['P' + i, SM[i % SM.length], RACE[i % RACE.length], i === 5 ? 'abc' : String(18 + (i * 7) % 70), `202${3 + (i % 3)}-0${1 + (i % 9)}-15`, SM[(i + 3) % SM.length]]);
let fails = 0; const ok = (c, m) => { console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
setTimeout(async () => {
  try {
    const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)], click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    const A = w.RTApp, S = A.S;
    S.ws.order.push('T'); S.ws.tables.T = { cols: ['ID', 'Smoking', 'Race', 'Age', 'Visit', 'Smoking 2'], rows };
    A.go('tool:harmonize'); change($('[data-inp="main"]'), 'T'); click($('[data-act="runtool"]'));
    const main = $$('#rt-res .rt-hpick > .rt-hpcs [data-hpc]').map((x) => x.value);
    ok(['Smoking', 'Race', 'Age', 'Visit'].every((x) => main.includes(x)), 'picker lists words, numbers and dates: ' + main.join(','));
    ok(/several answers/.test($$('#rt-res [data-hpc]').find((x) => x.value === 'Race').closest('label').textContent), 'picker notes several answers per cell for Race');
    $$('#rt-res [data-hpc]').filter((x) => ['Smoking', 'Race', 'Age', 'Visit'].includes(x.value)).forEach((x) => { x.checked = true; }); click($('#rt-res [data-hpickgo]'));
    const out = () => S.toolOut.harmonize, blk = () => out().report.find((b) => b.type === 'groups'), cur = () => blk().cols[Number($('#rt-res [data-hsel][aria-selected=true]').dataset.hsel)];
    const col = (n) => blk().cols.find((c) => c.col === n);
    const count = (name) => { const m = {}; const t = out().table; const i = t.cols.indexOf(name); if (i < 0) return null; for (const r of t.rows) { const k = r[i] == null ? '(blank)' : r[i]; m[k] = (m[k] || 0) + 1; } return m; };
    const step = (n) => click($(`#rt-res .rt-hsteps [data-hstep="${n}"]`));
    const tab = (n) => click($(`#rt-res [data-hsel="${blk().cols.findIndex((c) => c.col === n)}"]`));
    // approve the column on screen (confirming suggestions first) and come back to it
    const ap = () => { const si = Number($('#rt-res [data-hsel][aria-selected=true]').dataset.hsel); step(3); const okb = $('#rt-res [data-hok]'); if (okb) click(okb); const ab = $('#rt-res [data-happrove]'); const can = !!ab && !ab.disabled; if (can) click(ab); click($('#rt-res [data-hsel="' + si + '"]')); return can; };
    const gn = (c) => c.groups.map((g) => `${g.name}(${g.n}${g.unsure ? '?' : ''})`).join(' ');
    // 1. Smoking: TAL suggests the smoking list
    console.log('  smoking auto', cur().listName, gn(cur()));
    ok(cur().kind === 'words' && cur().srcAuto && /smok/i.test(cur().listName), 'Smoking sorted into a ready-made smoking list');
    // his own categories
    change($('#rt-res [data-hsrc]'), 'mine');
    ok(cur().srcUsed === 'mine' && cur().groups.find((g) => g.unsorted) && cur().unsortedEntries > 0, 'own categories: everything starts in Not sorted yet');
    $('#rt-res [data-hcatadd]').value = 'Smoker, Non-smoker'; click($('#rt-res [data-hcataddgo]'));
    console.log('  smoking mine', gn(cur()));
    const g = (name) => cur().groups.find((x) => x.name === name);
    ok(g('Smoker') && g('Non-smoker') && g('Smoker').n > 0, 'TAL sorts entries into his categories');
    const pile = cur().groups.find((x) => x.unsorted);
    ok(!!pile, 'entries that fit neither wait in Not sorted yet: ' + (pile ? pile.values.map((v) => v[0]).join(', ') : ''));
    // move one pile entry to Non-smoker, put the rest in Other
    const pi = cur().groups.indexOf(pile); click($(`#rt-res [data-hchip="${pi}:0"]`)); const moved = pile.values[0][0];
    change($('#rt-res [data-hmoveto]'), String(cur().groups.findIndex((x) => x.name === 'Non-smoker')));
    ok(g('Non-smoker').values.some((v) => v[0] === moved), `moved "${moved}" from the pile into Non-smoker`);
    if (cur().groups.find((x) => x.unsorted)) { click($(`#rt-res [data-hpileother="${cur().groups.findIndex((x) => x.unsorted)}"]`)); ok(!cur().groups.find((x) => x.unsorted) && g('Other'), 'Put all in Other empties the pile'); }
    ok(cur().unsortedEntries === 0, 'every entry is in a category');
    // codes: dummies with a reference
    step(2); change($('#rt-res [data-hout]'), 'dummies'); change($('#rt-res [data-href]'), 'Non-smoker');
    ok(!out().table.cols.includes('Smoking_Smoker'), 'no 0/1 columns are written before approval');
    ok(ap(), 'Smoking can be approved');
    ok(out().table.cols.includes('Smoking_Smoker') && out().table.cols.includes('Smoking_Other') && !out().table.cols.includes('Smoking_Non_smoker'), 'one 0/1 column per category, reference left out: ' + out().table.cols.join('|'));
    const ds = count('Smoking_Smoker'); ok(ds['1'] > 0 && ds['0'] > 0 && ds['(blank)'] === 10, 'dummy has 1, 0 and blank for missing: ' + JSON.stringify(ds));
    // review, approve, copy to another column
    step(3); ok(cur().validation && !cur().validation.errors.length && $('#rt-res .rt-hstate.ok'), 'review shows no blocking errors and the approved state');
    ok(col('Smoking').state === 'current' && col('Smoking').approval && col('Smoking').approval.data === col('Smoking').dataPrint, 'Smoking approved for this exact table'); tab('Smoking'); ok($('#rt-res .rt-hsteps [aria-selected=true]').dataset.hstep === '3', 'an approved column opens on Review');
    const cp = $$('#rt-res [data-hcopy]').find((x) => x.value === 'Smoking 2'); ok(!!cp, 'copy list offers Smoking 2');
    cp.checked = true; click($('#rt-res [data-hcopygo]'));
    ok(blk().cols.some((c) => c.col === 'Smoking 2'), 'Smoking 2 added to the chosen columns');
    console.log('  smoking 2', gn(col('Smoking 2')));
    ok(col('Smoking 2').output === 'dummies' && col('Smoking 2').groups.some((x) => x.name === 'Smoker' && x.n > 0), 'Smoking 2 uses the same categories and output');
    ok(col('Smoking 2').state === 'none' && !out().table.cols.includes('Smoking 2_Smoker'), 'copied column still needs its own approval and is not written');
    // 2. Race: several answers per cell
    tab('Race'); console.log('  race', cur().kind, cur().listName, JSON.stringify(cur().seps), gn(cur()), 'multi', cur().multiN);
    ok(cur().kind === 'multi' && cur().seps.includes(';'), 'Race read as several answers split at ;');
    ok(cur().multiN === 20, 'rows with two races counted: ' + cur().multiN);
    ok(ap(), 'Race can be approved after confirming its suggestions');
    ok(count('Race')['More than one race'] === 20, 'two races become More than one race: ' + JSON.stringify(count('Race')));
    step(1); change($('#rt-res [data-hmultiout]'), 'list'); ok(cur().state === 'edited', 'changing the output clears the approval'); ap();
    ok(count('Race')['Asian; White'] === 10 || count('Race')['White; Asian'] === 10, 'or every category listed: ' + JSON.stringify(count('Race')));
    step(2); change($('#rt-res [data-hout]'), 'dummies');
    ap(); const ra = count('Race_Asian'), rw = count('Race_White');
    ok(ra && rw && ra['1'] === 30 && rw['1'] === 50, 'dummies give each race its own 0/1 column, two-race rows count in both: ' + JSON.stringify({ ra, rw }));
    // read as plain words instead
    step(1); change($('#rt-res [data-hkind]'), 'words'); ok(cur().kind === 'words' && cur().kindSet, 'Read as can be changed by hand');
    change($('#rt-res [data-hkind]'), 'multi');
    // 3. Age: ranges
    tab('Age'); console.log('  age', cur().kind, cur().binPreset, JSON.stringify(cur().cuts), gn(cur()));
    ok(cur().kind === 'numbers' && cur().binPreset === 'age', 'Age read as numbers with age bands suggested');
    ok(cur().groups.some((x) => x.unsorted && x.name === 'Not a number'), '"abc" waits in Not a number');
    click($('#rt-res [data-hpilemiss]')); ok(!cur().groups.some((x) => x.unsorted) && cur().groups.find((x) => x.missing).values.some((v) => v[0] === 'abc'), 'Make them Missing moves abc');
    change($('#rt-res [data-hcuts]'), '40, 65'); console.log('  age cuts', gn(cur()));
    ok(cur().groups.filter((x) => !x.missing).map((x) => x.name).join('|') === 'Under 40|40 to 64|65 and over', 'typed cut points make three ranges');
    click($('#rt-res [data-hbin="median"]')); ok(cur().groups.filter((x) => !x.missing).length === 2, 'split at the middle gives two ranges');
    change($('#rt-res [data-hgname="0"]'), 'Younger'); ok(cur().groups[0].name === 'Younger', 'a range can be renamed');
    step(2); change($('#rt-res [data-hout]'), 'code'); click($$('#rt-res [data-hscheme]').find((x) => x.textContent.startsWith('0 = ')));
    ap(); const ac = count('Age'); ok(ac['0'] > 0 && ac['1'] > 0, 'ranges coded 0 and 1: ' + JSON.stringify(ac));
    // 4. Visit: dates into periods
    tab('Visit'); console.log('  visit', cur().kind, cur().period, gn(cur()));
    ok(cur().kind === 'dates' && cur().groups.filter((x) => !x.missing).map((x) => x.name).join() === '2023,2024,2025', 'Visit grouped by year');
    change($('#rt-res [data-hperiod]'), 'quarter'); ok(cur().groups.some((x) => x.name === '2024 Q2'), 'by quarter');
    change($('#rt-res [data-hdcuts]'), '2024-01-01'); console.log('  visit cuts', gn(cur()));
    ok(cur().groups.filter((x) => !x.missing).map((x) => x.name).join('|') === 'Before 2024-01-01|2024-01-01 and after', 'before and after a chosen date');
    // code book and change log
    const book = out().extras.find((e) => e.name === 'Code book'); ok(book && book.table.cols.join() === 'Column,Code,Category,Rows,Entries', 'code book sheet');
    ok(out().extras.some((e) => e.name === 'Change log'), 'change log sheet');
    // recipe round trip keeps kinds
    const rec = JSON.parse(new TextDecoder().decode(blk().file.data));
    const rv = rec.columns.find((x) => x.column === 'Visit'), ra2 = rec.columns.find((x) => x.column === 'Age'), rs = rec.columns.find((x) => x.column === 'Smoking');
    console.log('  rec', JSON.stringify({ v: rec.version, p: rv.period, d: rv.dcuts, b: ra2.binPreset, s: rs.src, a: rs.approved })); ok(rec.version === 3 && rv.period === 'cuts' && rv.dcuts[0] === '2024-01-01' && ra2.binPreset === 'median' && rs.src === 'mine' && rs.approved && rs.approval && /^m/.test(rs.approval.version), 'recipe keeps period, ranges, own list and the approval record');
    const before = JSON.stringify(out().table.rows.slice(0, 20));
    S.toolState.harmonize.params.recipes = {}; click($('[data-act="runtool"]'));
    const list = w.RTHarm.recipesFromText(JSON.stringify(rec)); const R = {}; for (const x of list) R[x.column] = x.recipe; S.toolState.harmonize.params.recipes = R; A.render(); click($('[data-act="runtool"]'));
    ok(JSON.stringify(out().table.rows.slice(0, 20)) === before, 'loading the recipe file gives the same table');
    // undo and start over
    tab('Visit'); const r0 = JSON.stringify(S.toolState.harmonize.params.recipes || null);
    click($('#rt-res [data-hreset]')); ok(cur().period === 'year', 'start over goes back to the suggestion');
    click($('#rt-res [data-hundo]')); ok(JSON.stringify(S.toolState.harmonize.params.recipes || null) === r0, 'undo restores the exact earlier recipes');
    ok(JSON.stringify(out().table.rows.slice(0, 20)) === before, 'undo gives back the exact earlier table');
    click($('#rt-res [data-hredo]')); ok(cur().period === 'year', 'redo applies Start over again');
    // keep: column left alone
    tab('Age'); step(1); change($('#rt-res [data-hkind]'), 'keep'); ok(cur().kind === 'keep' && count('Age')['abc'] === 1, 'Leave as it is keeps Age untouched');
  } catch (x) { errs.push('test: ' + x.stack); }
  console.log('errors', errs.length, errs.slice(0, 5)); if (errs.length) fails++;
  console.log('fails', fails);
}, 300);
