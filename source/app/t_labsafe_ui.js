// Labs second pass: the Labs page in a simulated browser (jsdom), with made-up data only.
// Checks the "Check before saving" summary, its drill-down, restore with a required reason, unit resolution on step 2,
// the review columns in the saved workbook, and that a version 4 setup file round-trips. Run from the built app folder: node t_labsafe_ui.js
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const errs = [];
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const saved = [];
const ser = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5;
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) {
    w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} };
    w.TextEncoder = TextEncoder;
    // jsdom has no Blob.text(); real browsers do
    if (!w.Blob.prototype.text) w.Blob.prototype.text = function () { return new Promise((res) => { const fr = new w.FileReader(); fr.onload = () => res(fr.result); fr.readAsText(this); }); }; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m));
    w.claude = { use: async (k) => (k === 'downloads' ? { save: async (f) => { saved.push(f); } } : null) };
  } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
setTimeout(async () => {
  const $ = (s) => d.querySelector(s), click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fire = (el, t) => el.dispatchEvent(new w.Event(t, { bubbles: true }));
  // made-up rows: one missing unit, one impossible potassium, one censored CRP, two normal
  w.makeSample = () => ({ Labs: [['MRN', 'Lab Name', 'Result Value', 'Reference Range', 'Units', 'Result Date'],
    ['0042', 'Glucose', 5.5, '', '', { d: Date.UTC(2024, 2, 1) }],
    ['0042', 'Potassium', 22, '3.5-5.1', 'mmol/L', { d: Date.UTC(2024, 2, 1) }],
    ['0042', 'Sodium', 140, '135-145', 'mmol/L', { d: Date.UTC(2024, 2, 1) }],
    ['0077', 'CRP', '<0.5', '', 'mg/L', { d: Date.UTC(2024, 2, 2) }],
    ['0077', 'Sodium', 138, '135-145', 'mmol/L', { d: Date.UTC(2024, 2, 2) }]] });
  void ser;
  w.RTApp.go('lab');
  click($('#useSample')); await sleep(900);
  click($('#next2')); await sleep(100);
  const lab = $('#labList');
  ok(/blank, not assumed, left out/.test(lab.textContent) && !!lab.querySelector('[data-f="ufu"]') && !!lab.querySelector('[data-f="ufr"]'), 'UI step 2 shows the missing unit with a resolve control and a reason box');
  ok(/Plausibility limits/.test(d.body.textContent), 'UI step 2 calls the limits plausibility limits');
  click($('#next3')); await sleep(50);
  const none = d.querySelector('input[name=amode][value=none]'); none.checked = true; fire(none, 'change');
  click(d.querySelector('section.step[data-page="3"] [data-step="4"]')); await sleep(50);
  click($('#runBtn')); await sleep(1500);
  const box = $('#revBox');
  ok(!$('#results').hidden && box && /Check before saving/.test(box.textContent), 'UI results show "Check before saving"');
  const btn = (k) => box.querySelector(`[data-rk="${k}"]`);
  const num = (k) => (btn(k) ? Number(btn(k).querySelector('b').textContent) : null);
  ok(num('imported') === 5 && num('accepted') + num('review') + num('excluded') === 5, 'UI the summary numbers add up to the rows imported');
  ok(num('missingUnit') === 1 && num('plaus') === 1 && num('censored') === 1, 'UI missing unit, plausibility and censored counts shown');
  click(btn('missingUnit')); await sleep(50);
  ok(/Glucose/.test($('#revRows').textContent) && $('#revRows').querySelectorAll('tbody tr').length === 1, 'UI pressing a number shows the rows behind it');
  click(box.querySelector('[data-rk="plaus"]')); await sleep(50);
  const rb = $('#revRows [data-restore]');
  ok(!!rb, 'UI an excluded impossible value has a Restore button');
  click(rb); await sleep(300);
  ok(/Type a reason/.test($('#runMsg').textContent) && Number($('#revBox [data-rk="plaus"] b').textContent) === 1, 'UI Restore without a reason does nothing and asks for one');
  $('#revRows [data-rr]').value = 'confirmed on the lab report'; click($('#revRows [data-restore]')); await sleep(1500);
  ok(Number($('#revBox [data-rk="restored"] b') ? $('#revBox [data-rk="restored"] b').textContent : 0) === 1, 'UI Restore with a reason reruns and counts the row as restored');
  // resolve the missing unit on step 2 and rerun
  click(d.querySelector('.chip[data-step="2"]')); await sleep(50);
  const sel = d.querySelector('#labList [data-f="ufu"]');
  const opt = sel.tagName === 'SELECT' ? [...sel.options].find((o) => o.value === 'mmol/L') : null;
  if (opt) sel.value = 'mmol/L'; else sel.value = 'mmol/L'; fire(sel, 'change'); await sleep(50);
  const why = d.querySelector('#labList [data-f="ufr"]'); why.value = 'lab manual says mmol/L'; fire(why, 'change'); await sleep(50);
  click(d.querySelector('.chip[data-step="4"]')); click($('#runBtn')); await sleep(1500);
  ok(!$('#revBox [data-rk="missingUnit"]') && Number(($('#revBox [data-rk="resolved"] b') || {}).textContent) === 1, 'UI a resolved unit with a reason is used on the next run');
  // workbook
  saved.length = 0;
  const saveBtn = $('#saveData');
  if (saveBtn) { click(saveBtn); await sleep(2500); }
  const xf = saved.find((f) => /\.xlsx$/.test(f.filename));
  if (xf) {
    const tmp = require('os').tmpdir() + '/t_labsafe_ui_' + process.pid + '.xlsx'; fs.writeFileSync(tmp, Buffer.from(xf.data));
    const txt = require('child_process').execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print("\\n".join(z.read(n).decode() for n in z.namelist() if n.startswith("xl/")))', tmp]).toString();
    fs.unlinkSync(tmp);
    ok(/Review summary/.test(txt) && /Provenance/.test(txt) && /Needs review/.test(txt) && /lab manual says mmol\/L/.test(txt) && /confirmed on the lab report/.test(txt), 'UI the saved workbook has the review sheets, statuses and both reasons');
  } else ok(false, 'UI workbook was not saved (save button ' + (saveBtn ? 'found' : 'not found') + ')');
  // setup file round trip (version 4)
  $('#censAgg').value = 'asset'; fire($('#censAgg'), 'change');
  saved.length = 0; click($('#saveRecipe')); await sleep(300);
  const rf = saved.find((f) => /\.json$/.test(f.filename));
  const rec = rf ? JSON.parse(Buffer.from(rf.data).toString()) : null;
  ok(rec && rec.version >= 4 && rec.cleaning.censAgg === 'asset' && rec.cleaning.restore.length === 1 && Object.values(rec.labs).some((c) => c.unitFix && c.unitFix[''] && c.unitFix[''].reason), 'UI the setup file keeps censored handling, restorations and unit resolutions');
  if (rec) {
    $('#censAgg').value = 'block'; fire($('#censAgg'), 'change');
    const f = new w.File([JSON.stringify(rec)], 'setup.json', { type: 'application/json' });
    Object.defineProperty($('#recipeFile'), 'files', { value: [f], configurable: true }); fire($('#recipeFile'), 'change'); await sleep(300);
    ok($('#censAgg').value === 'asset', 'UI loading the setup file brings the settings back');
    const old = { ...rec, version: 3, cleaning: { ...rec.cleaning } }; delete old.cleaning.censAgg; delete old.cleaning.restore;
    Object.defineProperty($('#recipeFile'), 'files', { value: [new w.File([JSON.stringify(old)], 'old.json')], configurable: true }); fire($('#recipeFile'), 'change'); await sleep(300);
    ok($('#censAgg').value === 'block', 'UI an older setup file gets the safe default (no means over censored values)');
  }
  ok(errs.length === 0, 'UI no script errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  console.log(`t_labsafe_ui: ${n - fails} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
}, 500);
