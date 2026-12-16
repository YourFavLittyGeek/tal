// Harmonizer core: missing kinds, category and entry tables, code styles, duplicate codes, kept earlier work. jsdom, made-up data only.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const SEX = ['Female', 'male', 'F', 'M', 'Unknown', 'Declined', 'refused', '', 'N/A', 'not documented', 'Male', 'female'];
const SM = ['never', 'former', 'current smoker', 'Never', 'quit 2010', 'Current', 'unk', ''];
const RACE = ['White', 'Asian', 'White; Asian', 'Black', 'Unknown', '', 'declined; refused', 'white'];
const rows = []; for (let i = 0; i < 96; i++) rows.push(['P' + i, SEX[i % SEX.length], SM[i % SM.length], RACE[i % RACE.length], String(20 + (i * 7) % 60)]);
let fails = 0; const ok = (c, m) => { console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
setTimeout(async () => {
  try {
    const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)], click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    const input = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
    const A = w.RTApp, S = A.S;
    S.ws.order.push('T'); S.ws.tables.T = { cols: ['ID', 'Sex', 'Smoking', 'Race', 'Age'], rows };
    A.go('tool:harmonize'); change($('[data-inp="main"]'), 'T'); click($('[data-act="runtool"]'));
    $$('#rt-res [data-hpc]').filter((x) => ['Sex', 'Smoking', 'Race', 'Age'].includes(x.value)).forEach((x) => { x.checked = true; }); click($('#rt-res [data-hpickgo]'));
    const out = () => S.toolOut.harmonize, blk = () => out().report.find((b) => b.type === 'groups'), cur = () => blk().cols[Number($('#rt-res [data-hsel][aria-selected=true]').dataset.hsel)];
    const count = (name) => { const m = {}; const t = out().table; const i = t.cols.indexOf(name); if (i < 0) return null; for (const r of t.rows) { const k = r[i] == null || r[i] === '' ? '(blank)' : r[i]; m[k] = (m[k] || 0) + 1; } return m; };
    const step = (n) => click($(`#rt-res .rt-hsteps [data-hstep="${n}"]`));
    const tab = (n) => click($(`#rt-res [data-hsel="${blk().cols.findIndex((c) => c.col === n)}"]`));
    const gn = (c) => c.groups.map((g) => `${g.name}(${g.n}${g.missing ? ' m' : ''})`).join(' ');
    const G = (name) => cur().groups.find((x) => x.name === name);
    const rec = (col) => (S.toolState.harmonize.params.recipes || {})[col];

    // 1. Missing kinds on Sex
    ok(cur().col === 'Sex' && cur().groups.filter((g) => g.missing).length === 1, 'Sex starts with one Missing group: ' + gn(cur()));
    const ms = $('#rt-res [data-hmsplit]'); ok(!!ms && !ms.checked, 'Categories step offers to keep missing kinds apart');
    ms.checked = true; change(ms);
    console.log('  sex split', gn(cur()));
    ok(cur().missSplit && G('Unknown') && G('Declined') && G('Not recorded') && G('Blank'), 'missing split into Unknown, Declined, Not recorded, Blank');
    ok(G('Declined').n === 16 && G('Blank').n === 8 && G('Not recorded').n === 16 && G('Unknown').n === 8, 'each kind has its rows');
    step(2); change($('#rt-res [data-hout]'), 'code');
    ok($$('#rt-res [data-hmset]').length === 4, 'Codes step offers code sets for the kinds');
    click($$('#rt-res [data-hmset]')[0]);
    ok(G('Unknown').ocode === '9' && G('Declined').ocode === '7' && G('Not recorded').ocode === '8' && G('Blank').ocode === '', 'Unknown 9, Declined 7, Not recorded 8, Blank stays blank');
    // 1 and 0 with Male as 1
    const st = $('#rt-res [data-hcs="style"]'); ok(st && st.value === '10', 'two categories start on the 1 and 0 style');
    change($('#rt-res [data-hcs="one"]'), 'Male'); click($('#rt-res [data-hcsapply]'));
    ok(G('Male').ocode === '1' && G('Female').ocode === '0', 'Male = 1, Female = 0');
    const cs = count('Sex'); console.log('  sex codes', JSON.stringify(cs));
    ok(cs['1'] === 24 && cs['0'] === 24 && cs['9'] === 8 && cs['7'] === 16 && cs['8'] === 16 && cs['(blank)'] === 8, 'output has the kind codes and blank cells');
    // move N/A from Not recorded to Unknown in the entries table
    step(1); click($('#rt-res [data-hview="entries"]'));
    ok($$('#rt-res .rt-hetab tbody tr').length > 0, 'All entries table shows');
    change($('#rt-res [data-hefilter]'), 'miss'); ok($$('#rt-res .rt-hetab tbody tr:not([hidden])').every((tr) => tr.dataset.ek === 'miss'), 'filter shows only missing entries');
    const sel = $$('#rt-res [data-hpickto]').find((x) => x.closest('tr').dataset.q === 'n/a');
    change(sel, String(cur().groups.findIndex((g) => g.name === 'Unknown')));
    ok(G('Unknown').values.some((v) => v[0] === 'N/A') && G('Unknown').n === 16 && G('Not recorded').n === 8, 'N/A moved to Unknown with its rows');
    ok(count('Sex')['9'] === 16, 'output follows: N/A now coded 9');
    // turning the split off keeps one code
    const ms2 = $('#rt-res [data-hmsplit]'); ms2.checked = false; change(ms2);
    ok(!cur().missSplit && cur().groups.filter((g) => g.missing).length === 1 && cur().groups.find((g) => g.missing).ocode === '9', 'kinds merge back into one Missing group with one code');
    ms2.checked = true; change($('#rt-res [data-hmsplit]')); ms2.checked = true; const ms3 = $('#rt-res [data-hmsplit]'); ms3.checked = true; change(ms3);
    ok(cur().missSplit && G('Declined') && G('Declined').ocode === '9', 'split again: every kind starts with the old code until changed');
    // review shows the kinds; approve works
    step(3); ok($$('#rt-res .rt-hrev tr.miss').length >= 4, 'review lists each missing kind');

    // 2. Category table on Smoking: rename, delete, merge, order
    tab('Smoking'); click($('#rt-res [data-hview="cats"]'));
    console.log('  smoking', gn(cur()));
    ok($$('#rt-res .rt-hctab tbody tr').length >= 3, 'Category table shows the categories');
    const nameIn = $$('#rt-res .rt-hctab [data-hgname]').find((x) => x.value === 'Former'); change(nameIn, 'Past smoker');
    ok(G('Past smoker') && G('Past smoker').n > 0, 'rename in the table');
    const before = G('Never').n + G('Past smoker').n;
    const mg = $(`#rt-res [data-hmerge="${cur().groups.findIndex((g) => g.name === 'Past smoker')}"]`);
    change(mg, String(cur().groups.findIndex((g) => g.name === 'Never')));
    ok(!G('Past smoker') && G('Never').n === before, 'merge Past smoker into Never keeps every row');
    const curI = cur().groups.findIndex((g) => g.name === 'Current');
    click($(`#rt-res .rt-hctab [data-hdel="${curI}"]`));
    ok(!G('Current') && (cur().unsortedEntries > 0 || cur().groups.some((g) => g.values.some((v) => v[0] === 'Current'))), 'delete sends its entries back to be sorted: ' + gn(cur()));
    ok(!$$('#rt-res .rt-hctab tr.miss [data-hdel]').length, 'missing rows have no Delete');
    click($('#rt-res [data-hundo]')); click($('#rt-res [data-hundo]'));
    ok(!!(G('Current') && G('Past smoker')), 'undo brings them back: ' + gn(cur()));

    // 3. Code styles on Smoking: numbers start 1 step 1, letters, own
    step(2); change($('#rt-res [data-hout]'), 'both');
    change($('#rt-res [data-hcs="style"]'), 'num');
    input($('#rt-res [data-hcs="start"]'), '1');
    ok(/= <b>1<\/b>/.test($('#rt-res [data-hcsprev]').innerHTML), 'preview updates as you type the start');
    click($('#rt-res [data-hcsapply]'));
    const real = () => cur().groups.filter((g) => !g.missing && !g.unsorted && g.n > 0);
    ok(real().map((g) => g.ocode).join(',') === real().map((g, i) => String(i + 1)).join(','), 'numbers from 1: ' + real().map((g) => `${g.name}=${g.ocode}`).join(' '));
    change($('#rt-res [data-hcs="style"]'), 'abc'); change($('#rt-res [data-hcs="letters"]'), 'firstn'); input($('#rt-res [data-hcs="n"]'), '3'); click($('#rt-res [data-hcsapply]'));
    ok(real().every((g) => g.ocode.length === 3 && g.ocode[0] === g.ocode[0].toUpperCase()), 'first three letters: ' + real().map((g) => `${g.name}=${g.ocode}`).join(' '));
    change($('#rt-res [data-hcs="letters"]'), 'seq'); click($('#rt-res [data-hcsapply]'));
    ok(real().map((g) => g.ocode).join('') === 'ABC'.slice(0, real().length), 'A, B, C in order');
    // own code on one row
    const gi0 = cur().groups.indexOf(real()[0]); change($(`#rt-res [data-hgcode="${gi0}"]`), 'X'); ok(cur().groups[gi0].ocode === 'X', 'override one code by typing');
    // duplicates block approve
    const gi1 = cur().groups.indexOf(real()[1]); change($(`#rt-res [data-hgcode="${gi1}"]`), 'X');
    ok(cur().dup.includes('X') && $$('#rt-res .rt-hcrow.dup').length === 2, 'two rows with the same code are marked');
    step(3); ok($('#rt-res [data-happrove]').disabled, 'Approve is blocked while two categories share a code');
    step(2); change($(`#rt-res [data-hgcode="${gi1}"]`), 'Y'); step(3); ok(!$('#rt-res [data-happrove]').disabled, 'Approve is back once codes differ');
    // sort buttons
    step(2); click($('#rt-res [data-hsort="az"]')); const nm = real().map((g) => g.name); ok(nm.join() === [...nm].sort((a, b) => a.localeCompare(b)).join(), 'A to Z sort: ' + nm.join(','));

    // 4. Safety: changing where categories come from keeps the earlier ones
    step(1); click($('#rt-res [data-hview="cards"]'));
    const had = real().map((g) => g.name).join(',');
    change($('#rt-res [data-hsrc]'), 'mine');
    ok(!!$('#rt-res [data-hrestore]') && rec('Smoking').prev, 'a banner keeps the earlier categories');
    click($('#rt-res [data-hrestore]'));
    ok(real().map((g) => g.name).join(',') === had && cur().srcUsed !== 'mine', 'Bring them back restores them: ' + real().map((g) => g.name).join(','));
    ok(!!$('#rt-res [data-hrestore]'), 'and the replaced ones can be brought back too');
    click($('#rt-res [data-hprevdrop]')); ok(!$('#rt-res [data-hrestore]') && !rec('Smoking').prev, 'Dismiss removes the banner');
    // read as numbers then back
    change($('#rt-res [data-hkind]'), 'numbers'); ok(cur().kind === 'numbers' && !!$('#rt-res [data-hrestore]'), 'changing Read as keeps the earlier work');
    click($('#rt-res [data-hrestore]')); ok(cur().kind === 'words' && real().map((g) => g.name).join(',') === had, 'brought back as words with the same categories');
    // ranges on Age
    tab('Age'); const cutsBefore = (cur().cuts || []).join(','); change($('#rt-res [data-hcuts]'), '30, 50');
    ok(!!$('#rt-res [data-hrestore]'), 'new ranges keep the earlier ranges'); click($('#rt-res [data-hrestore]')); ok((cur().cuts || []).join(',') === cutsBefore || cur().binsAuto, 'earlier ranges back: ' + (cur().cuts || []).join(','));
    // start over keeps the work too
    tab('Smoking'); click($('#rt-res [data-hreset]')); ok(!!$('#rt-res [data-hrestore]'), 'Start over keeps the earlier work to bring back');

    // 5. Multi with missing kinds
    tab('Race'); const rs = $('#rt-res [data-hmsplit]'); rs.checked = true; change(rs);
    console.log('  race', gn(cur()));
    ok(cur().groups.some((g) => g.name === 'Declined' && g.n === 12) && cur().groups.some((g) => g.name === 'Blank' && g.n === 12) && cur().groups.some((g) => g.name === 'Unknown' && g.n === 12), 'several answers per cell: rows counted per missing kind');
    step(2); change($('#rt-res [data-hout]'), 'code'); click($$('#rt-res [data-hmset]')[1]);
    const rc = count('Race'); console.log('  race codes', JSON.stringify(rc)); ok(rc['77'] === 12 && rc['99'] === 12 && rc['(blank)'] === 12, 'declined; refused cells become 77, unknown 99');
    // recipe file keeps the kinds and drops the kept earlier work
    const f = blk().file; const txt = Buffer.from(f.data).toString('utf8'); const js = JSON.parse(txt);
    const sx = js.columns.find((c) => c.column === 'Sex');
    ok(sx.missSplit && sx.groups.filter((g) => g.missing).length >= 4 && js.columns.every((c) => !('prev' in c)), 'recipe file keeps the missing kinds and leaves out kept earlier work');
    const list = w.RTHarm.recipesFromText(txt); const back = w.RTHarm.groupColumn(rows.map((r) => r[1]), { recipe: list.find((x) => x.column === 'Sex').recipe, colName: 'Sex' });
    ok(back.groups.filter((g) => g.missing).map((g) => `${g.name}:${g.ocode}`).join() === blk().cols.find((c) => c.col === 'Sex').groups.filter((g) => g.missing).map((g) => `${g.name}:${g.ocode}`).join(), 'loaded recipe gives the same missing kinds and codes');
  } catch (x) { errs.push(x.stack); }
  console.log('errors', errs.length, errs.slice(0, 3));
  console.log('fails', fails);
  process.exit(0);
}, 300);
