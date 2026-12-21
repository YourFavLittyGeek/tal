// Import inside a tool, one sheet per file, MRN first, no premade data (Dec 21 2026). Opens the PRODUCT page (index.html), not the test page.
const fs = require('fs'); const { JSDOM, VirtualConsole } = require('jsdom'); const { TextEncoder, TextDecoder } = require('util'); const SV = require('./fixtures/saved.js');
const html = fs.readFileSync('index.html', 'utf8'); let pass = 0, fail = 0; const errs = [], saved = [];
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
const vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errs.push(e.message); });
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/', virtualConsole: vc, beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.claude = { use: async () => ({ save: async (f) => { saved.push(f); } }) }; } });
const w = dom.window, d = w.document, $ = (s) => d.querySelector(s), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); const fire = (el, t) => el.dispatchEvent(new w.Event(t, { bubbles: true }));
const csv = (name, rows) => { const b = Buffer.from(rows.map((r) => r.join(',')).join('\n')); return { name, size: b.length, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), text: async () => b.toString() }; };
const xlsx = (name, sheets) => { const X = w.XLSX, wb = X.utils.book_new(); for (const [n, a] of Object.entries(sheets)) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(a), n); const b = new Uint8Array(X.write(wb, { type: 'array', bookType: 'xlsx' })); return { name, size: b.length, arrayBuffer: async () => b.buffer }; };
const feed = async (el, ...files) => { Object.defineProperty(el, 'files', { value: files, configurable: true }); fire(el, 'change'); await sleep(350); };
const wait1 = async () => { for (let i = 0; i < 100 && !saved.length; i++) await sleep(30); await sleep(30); };
const book = (data) => SV.book(data, (b) => w.TalRead.readBuffer(w.XLSX, b, { mode: 'iso' }));
setTimeout(async () => {
  const A = w.RTApp, S = A.S, RT = w.RT;
  // no premade data
  ok(!w.makeSample && !RT.sampleWorkspace && !A.loadSample && !(w.ALA && w.ALA.sample), 'the page holds no sample tables');
  for (const v of ['home', 'data', 'pipeline', 'lab', 'view:ala', 'view:figdata', ...RT.tools.map((t) => 'tool:' + t.id)]) { A.go(v); const t = (v === 'lab' ? $('#labView') : $('#rt-main')).textContent; if (/made-up|sample data|prototype/i.test(t)) ok(false, `${v} still mentions sample data`); }
  ok(!$('#useSample') && !$('[data-act=sample]'), 'no sample buttons');
  ok(A.templates.every((t) => !t.start && t.steps.every((s) => !s.inputs)), 'pipeline templates name no tables');
  // every table picker of every tool has its own import button
  const bad = []; for (const t of RT.tools) { A.go('tool:' + t.id); for (const i of t.inputs) if (!$(`input[data-import="inp:${i.key}"]`)) bad.push(t.id + ':' + i.key); }
  ok(!bad.length, 'every tool input has an Import file button' + (bad.length ? ': missing ' + bad.join(', ') : ''));
  // import in the tool: chosen there and listed in Data
  A.go('tool:logic'); await feed($('input[data-import="inp:main"]'), csv('first.csv', [['ID', 'Patient Name', 'MRN', 'Age'], ['1', 'x', '0012', '50'], ['2', 'y', '0013', '61']]));
  const n1 = S.ws.order[0]; ok(S.ws.order.length === 1 && $('select[data-inp=main]').value === n1, 'a CSV imported in a tool is chosen in that tool');
  A.go('data'); ok($(`[data-dsel="${n1}"]`), 'and is in the Data list');
  // import on the Data page is offered in tools
  await feed($('#rt-file'), csv('second.csv', [['MRN', 'Score'], ['0012', '5'], ['0013', '6']])); A.go('tool:merge');
  ok([...$('select[data-inp=other]').options].length >= 2, 'a file imported on the Data page can be picked in a tool');
  // several sheets: all added, first chosen
  A.go('tool:lastenc'); await feed($('input[data-import="inp:main"]'), xlsx('two.xlsx', { Visits: [['MRN', 'Encounter Date'], ['0012', '2024-01-02'], ['0012', '2024-03-02']], Other: [['MRN', 'X'], ['0012', '1']] }));
  ok(S.ws.order.length === 4 && /Visits/.test($('select[data-inp=main]').value), 'a file with two sheets adds two tables and chooses the first');
  // drop on the table box
  A.go('tool:logic'); { const box = $('[data-dropto="inp:main"]'); const e = new w.Event('drop', { bubbles: true, cancelable: true }); e.dataTransfer = { files: [csv('dropped.csv', [['MRN', 'Age'], ['7', '70']])] }; box.dispatchEvent(e); await sleep(300); ok(/dropped/.test($('select[data-inp=main]').value), 'a file dropped on a table box is chosen there'); }
  // a bad file changes nothing
  { const k = S.ws.order.length, v = $('select[data-inp=main]').value; await feed($('input[data-import="inp:main"]'), csv('empty.csv', [['']])); ok(S.ws.order.length === k && $('select[data-inp=main]').value === v, 'an empty file adds nothing and keeps the chosen table'); }
  // phenotype rule rows, pipeline start and pipeline steps
  A.go('tool:phenotype'); click($('[data-listadd=crit]')); await feed($('.rt-li input[data-import=list]'), csv('dx.csv', [['MRN', 'Code'], ['0012', 'I10']]));
  ok(/dx/.test(($('.rt-li [data-lf=table]') || {}).value), 'a file imported in a Phenotype rule is chosen in that rule');
  A.go('pipeline'); await feed($('input[data-import=start]'), csv('start.csv', [['MRN', 'Age'], ['0012', '50']])); ok(/start/.test(S.ws.start) && /start/.test($('#rt-start').value), 'pipeline: imported start table is chosen');
  A.addStep('merge'); A.render(); await feed($('input[data-import="sinp:other"]'), csv('join.csv', [['MRN', 'Z'], ['0012', '9']])); ok(/join/.test(S.pipe.steps[0].inputs.other), 'pipeline: a file imported in a step is chosen in that step');
  A.go('view:figdata'); ok($('input[data-import=fig]'), 'Figure data check has an Import file button');
  // templates load with own tables
  for (let k = 0; k < A.templates.length; k++) { A.go('pipeline'); A.loadTemplate(k); } ok(S.pipe.steps.length > 0, 'templates load without named tables');
  // MRN first
  const g = (cols) => RT.guessCol(cols, RT.MRN_COL);
  ok(g(['ID', 'Study ID', 'MRN']) === 'MRN' && g(['Study ID', 'PAT_MRN_ID']) === 'PAT_MRN_ID' && g(['Patient Name', 'Patient MRN']) === 'Patient MRN' && g(['Medical Record Number', 'ID']) === 'Medical Record Number' && g(['Study ID', 'Age']) === 'Study ID' && g(['Patient Name', 'Age']) === '', 'MRN is guessed before a study ID or plain ID; a name is never guessed');
  { const E = RT.E || w.LabEngine; if (E && E.guessColumns) { const m = E.guessColumns(['Study ID', 'PAT_MRN_ID', 'Lab'], ['mrn']); ok(m.mrn === 1, 'Labs guesses PAT_MRN_ID before Study ID'); } }
  const wrong = []; for (const t of RT.tools) for (const p of t.params) if (p.type === 'col' && p.guess && /mrn|patient id/i.test(p.label)) { const c = RT.guessCol(['ID', 'Study ID', 'Patient Name', 'MRN'], p.guess, p.not); if (c !== 'MRN') wrong.push(`${t.id}.${p.key}=${c}`); }
  ok(!wrong.length, 'every tool picks the MRN column by default' + (wrong.length ? ': ' + wrong.join(', ') : ''));
  // one sheet per file
  A.go('tool:logic'); S.toolState.logic.inputs.main = n1; A.render(); click($('[data-act=runtool]')); await sleep(150);
  saved.length = 0; click($('[data-act=savexlsx]')); await wait1(); ok(saved.length === 1 && /\.xlsx$/.test(saved[0].filename) && book(saved[0].data).perFile.join() === '1', 'Save shown table: one .xlsx, one sheet');
  saved.length = 0; click($('[data-act=saveout]')); await wait1(); { const b = book(saved[0].data); ok(/\.zip$/.test(saved[0].filename) && b.perFile.length > 1 && b.perFile.every((x) => x === 1), `Save all tables: ${b.perFile.length} files, one sheet each`); }
  let threw = ''; try { await RT.toXlsx([{ name: 'a', table: { cols: ['x'], rows: [] } }, { name: 'b', table: { cols: ['x'], rows: [] } }]); } catch (e) { threw = e.message; } ok(/One sheet per file/.test(threw), 'the writer refuses two sheets in one file');
  // the ID key is never packed with de-identified data
  A.go('tool:deid'); S.toolState.deid.inputs.main = n1; A.render(); click($('[data-act=runtool]')); await sleep(150);
  saved.length = 0; click($('[data-act=saveout]')); await wait1(); { const b = book(saved[0].data); ok(!b.order.some((n) => /key/i.test(n)) && !/0012/.test(SV.xml(saved[0].data)), 'De-identifier: the saved set holds no ID key and no MRN'); }
  // Labs: by MRN unless a key is asked for
  A.go('lab'); ok(!$('#deid').checked && $('#labTal').options.length > 1, 'Labs: study IDs are off by default, and tables in Data are offered');
  await feed($('#labFile'), csv('labs.csv', [['MRN', 'Lab', 'Value', 'Unit', 'Result Date'], ['0012', 'Sodium', '140', 'mmol/L', '2024-01-02'], ['0013', 'Sodium', '138', 'mmol/L', '2024-01-03']]));
  const none = $('input[name=amode][value=none]'); none.checked = true; fire(none, 'change'); click($('#runTop')); await sleep(1200);
  ok($('#saveKey').hidden, 'Labs: no key button when study IDs are off');
  saved.length = 0; click($('#saveData')); await wait1(); { const b = saved[0] && book(saved[0].data); const r = b && b.sheets[b.order[0]].rows; ok(b && /\.xlsx$/.test(saved[0].filename) && b.perFile.join() === '1' && r[0][0] === 'MRN' && r.some((x) => String(x[0]) === '0012'), 'Labs: the main table is one sheet, by MRN with leading zeros'); }
  saved.length = 0; click($('#saveAll')); await wait1(); { const b = saved[0] && book(saved[0].data); ok(b && b.perFile.length > 3 && b.perFile.every((x) => x === 1), 'Labs: Save all tables is one file per table'); }
  $('#deid').checked = true; fire($('#deid'), 'change'); click($('#runTop')); await sleep(1200); ok(!$('#saveKey').hidden, 'Labs: the key button comes back when study IDs are turned on');
  saved.length = 0; click($('#saveKey')); await wait1(); ok(saved[0] && book(saved[0].data).perFile.join() === '1', 'Labs: the key is one sheet');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  // large tables: part files, each with the header (checked on the file list, not by writing a million rows)
  { const X = require('./xlsxw.js'); const rows = Array.from({ length: X.MAX_ROWS + 5 }, () => [1]); const f = await X.files([{ name: 'big', head: ['n'], rows }], 'big'); ok(f.length === 2 && f[0].name === 'big-part-1-of-2.xlsx' && f[1].data.length < 3000, 'a table over 1,048,575 rows becomes two files'); }
  console.log(`t_import: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}, 400);
