// Labs lab-name and unit review (Dec 18 2026) on the built page in a simulated browser (jsdom). Made-up data only.
// Run from the built app folder: node t_labunits_ui.js (exit code 1 on any failure).
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const errs = [], saved = [];
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) {
    w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} };
    w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m));
    w.claude = { use: async (k) => (k === 'downloads' ? { save: async (f) => { saved.push(f); } } : null) };
  } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
setTimeout(async () => {
  const $ = (s) => d.querySelector(s), click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fire = (el, t) => el.dispatchEvent(new w.Event(t, { bubbles: true }));
  const D = (dd) => ({ d: Date.UTC(2024, 0, dd) });
  w.makeSample = () => ({ Labs: [['MRN', 'Lab Name', 'Result Value', 'Units', 'Result Date'],
    ['T01', 'Hemoglobin', 13, 'g/dL', D(1)], ['T02', 'Hemoglobin', 12.5, 'g/dL', D(2)], ['T03', 'Hb', 12, 'gm/dl', D(3)],
    ['T04', 'Hgb external', 135, 'g/L', D(4)], ['T05', 'Hemoglobin', 12000, 'mg/dL', D(5)], ['T06', 'Hemoglobin', 11, '', D(6)],
    ['T07', 'Hb%', 40, '%', D(7)], ['T08', 'MCV', 90, 'fL', D(8)]] });
  w.RTApp.go('lab');
  click($('#useSample')); await sleep(900);
  click($('#next2')); await sleep(100);
  const nameRow = (nm) => [...d.querySelectorAll('#nameList tbody tr')].find((tr) => tr.cells[0].textContent.startsWith(nm));
  ok(d.querySelectorAll('#nameList tbody tr').length === 5, 'UI 5 lab names listed');
  ok(nameRow('Hb%').querySelector('[data-f="keep"]').value === '0' && nameRow('MCV').querySelector('[data-f="keep"]').value === '0', 'UI Hb% and MCV suggested Leave out');
  ok(nameRow('Hgb external').querySelector('[data-f="keep"]').value === '1', 'UI Hgb external suggested Keep');
  ok(/keeping 3, leaving out 2 \(2 rows\)/.test($('#nameSum').textContent), 'UI name summary counts the left-out rows');
  const urow = (key) => d.querySelector(`#unitList tr[data-lab="Hemoglobin"][data-key="${key}"]`);
  ok(d.querySelectorAll('#unitList .ulab').length === 1, 'UI one unit table, for Hemoglobin');
  ok($('#convTable').querySelectorAll('tbody tr').length > 70 && /sundhed\.dk/.test($('#convTable').textContent) && /millimetre of mercury/.test($('#convTable').textContent), 'UI step 2 lists every unit and conversion factor with its source');
  ok(urow('g/L') && urow('g/L').querySelector('[data-f="uact"]').value === 'convert' && /135 g\/L → 13\.5 g\/dL/.test(urow('g/L').textContent), 'UI g/L suggested Convert with the example');
  ok(urow('mg/dL') && !!urow('mg/dL').querySelector('option[value="convert"]') && urow('mg/dL').querySelector('[data-f="uact"]').value === '', 'UI mg/dL offers Convert (same kind of unit) and waits for your choice');
  { const m = urow('mg/dL').querySelector('[data-f="uact"]'); m.value = 'exclude'; fire(m, 'change'); await sleep(50); }
  ok(urow('') && urow('').querySelector('[data-f="uact"]').value === '', 'UI the blank unit waits for your choice');
  // leave out Hgb external: its g/L disappears from the unit table
  const k = nameRow('Hgb external').querySelector('[data-f="keep"]'); k.value = '0'; fire(k, 'change'); await sleep(50);
  ok(!urow('g/L'), 'UI leaving out a name removes its units from the unit step');
  const k2 = nameRow('Hgb external').querySelector('[data-f="keep"]'); k2.value = '1'; fire(k2, 'change'); await sleep(50);
  const s = urow('').querySelector('[data-f="uact"]'); s.value = 'default'; fire(s, 'change'); await sleep(50);
  click($('#next3')); await sleep(50);
  const none = d.querySelector('input[name=amode][value=none]'); none.checked = true; fire(none, 'change');
  click(d.querySelector('section.step[data-page="3"] [data-step="4"]')); await sleep(50);
  click($('#runBtn')); await sleep(1500);
  const num = (key) => { const b = d.querySelector(`#revBox [data-rk="${key}"] b`); return b ? Number(b.textContent) : 0; };
  ok(num('imported') === 6 && num('unitConv') === 1 && num('unitOut') === 1 && num('unitKept') === 1, 'UI results: 6 rows kept by name, 1 converted, 1 left out by unit, 1 blank kept');
  saved.length = 0; click($('#saveData')); await sleep(2500);
  const xf = saved.find((f) => /\.xlsx$/.test(f.filename));
  if (xf) {
    const tmp = require('os').tmpdir() + '/t_labunits_ui_' + process.pid + '.xlsx'; fs.writeFileSync(tmp, Buffer.from(xf.data));
    const txt = require('child_process').execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print("\\n".join(z.read(n).decode() for n in z.namelist() if n.startswith("xl/")))', tmp]).toString();
    fs.unlinkSync(tmp);
    ok(/Lab names/.test(txt) && /Unit choices/.test(txt) && /from the definition of the units/.test(txt), 'UI the workbook has Lab names and Unit choices with the factor source');
    ok(!/T07|T08|T05/.test(txt), 'UI left-out rows (Hb%, MCV, mg/dL) are not in the saved workbook');
  } else ok(false, 'UI workbook saved');
  // round 2 (Selim, Dec 18 2026): with an anchor date, the page shows results per MRN, window coverage and the plausibility limits
  click(d.querySelector('.chip[data-step="3"]')); await sleep(50);
  const fx = d.querySelector('input[name=amode][value=fixed]'); fx.checked = true; fire(fx, 'change');
  $('#fixedDate').value = '2024-01-04'; fire($('#fixedDate'), 'change');
  $('#before').value = '2'; fire($('#before'), 'change'); $('#after').value = '2'; fire($('#after'), 'change');
  click(d.querySelector('.chip[data-step="4"]')); click($('#runBtn')); await sleep(1500);
  // one fixed date: every MRN in the lab file is an anchor (6, shown as study IDs because de-identifying is on by default)
  const mrows = () => [...$('#mrnTable').querySelectorAll('tbody tr')];
  ok(!$('#mrnWrap').hidden && mrows().length === 6 && /6 MRNs in the anchor dates\. 6 have a result in the lab file, 5 after cleaning, 4 inside the window/.test($('#mrnNote').textContent), 'UI results per MRN: 6 MRNs; 6 with a result, 5 after cleaning (mg/dL left out), 4 inside the 2-day window');
  ok(mrows().filter((tr) => tr.cells[5].textContent === '0').length === 2 && mrows().every((tr) => tr.cells[0].textContent.startsWith('S')), 'UI 2 MRNs have no result inside the window (Jan 1, and the left-out mg/dL row); IDs are study IDs');
  $('#mrnZero').checked = true; fire($('#mrnZero'), 'change'); await sleep(50);
  ok(mrows().length === 2, 'UI "only MRNs with no result inside the window" shows those 2');
  ok([...$('#winTable').querySelectorAll('tbody tr')].some((tr) => /Your window: 2 days before, 2 after/.test(tr.textContent)) && /7 days each side/.test($('#winTable').textContent), 'UI the window coverage table shows each window size and yours');
  ok(/1 to 25 g\/dL/.test($('#plTable').textContent) && /Yes/.test($('#plTable').textContent), 'UI the plausibility limits used are shown (1 to 25 g/dL, used)');
  saved.length = 0; click($('#saveData')); await sleep(2500);
  const xf2 = saved.find((f) => /\.xlsx$/.test(f.filename));
  if (xf2) {
    const tmp = require('os').tmpdir() + '/t_labunits_ui2_' + process.pid + '.xlsx'; fs.writeFileSync(tmp, Buffer.from(xf2.data));
    const out = require('child_process').execFileSync('python3', ['-c', `
import sys,zipfile,re
z=zipfile.ZipFile(sys.argv[1]); wb=z.read('xl/workbook.xml').decode()
print('|'.join(re.findall(r'<sheet [^>]*name="([^"]+)"',wb)))`, tmp]).toString();
    fs.unlinkSync(tmp);
    ok(/MRN coverage/.test(out) && /Window coverage/.test(out) && /Plausibility limits/.test(out), 'UI the workbook has the MRN coverage, Window coverage and Plausibility limits sheets');
  } else ok(false, 'UI workbook saved (anchor run)');
  ok(errs.length === 0, 'UI no script errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  console.log(`t_labunits_ui: ${n - fails} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
}, 500);
