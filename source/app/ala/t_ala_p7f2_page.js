// ALA Phase 7 fix2-audit fixes: page test in a simulated browser (jsdom), on the built page. Made-up data only.
// Covers C N1 (no build while a file is still being read; timelines built before a file came in are set aside) and
// C N4 (after Clear all during a build, the message asks for files, not for a new build). The cases follow the
// fix2 auditor's probes docs/ala/phase7/fix2audit/C/g1_sync_file_race.js and g3_page_msgs.js.
// Run from the folder that holds the built index.html: NODE_PATH=<folder with jsdom> node ala/t_ala_p7f2_page.js
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const STALE = 'that build was set aside';
const FILL = 'The ventricles are normal in size. No acute territorial infarct. The dural venous sinuses are patent.';
function bigRows(n) {
  const rows = [['MRN', 'Exam Date', 'Modality', 'Report']];
  for (let i = 0; i < n; i++) { const p = Math.floor(i / 4), k = i % 4; rows.push([`SYN${100000 + p}`, `${2012 + k}-03-0${1 + k}`, 'CTA', `FINDINGS: ${FILL} The right MCA bifurcation aneurysm measures ${3 + k} mm. IMPRESSION: Right MCA bifurcation aneurysm.`]); }
  return rows;
}
function page() {
  const errs = [], net = [];
  const okBridge = { use: async () => null };
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
    beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.TalBridge = okBridge;
      w.fetch = (...a) => { net.push(String(a[0])); return Promise.reject(new Error('no network')); }; } });
  const w = dom.window, d = w.document;
  dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
  const $ = (s) => d.querySelector(s);
  const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const settle = async (n) => { for (let i = 0; i < (n || 10); i++) await wait(20); };
  const S = () => w.ALA._state;
  async function open(rows, name) {
    await wait(150); click($('#rt-nav [data-go="view:ala"]')); await settle();
    w.ALA.ui.addBook({ order: ['S'], sheets: { S: { rows, offset: 0 } } }, { name, size: 1, sha256: 'd'.repeat(64) });
    S().step = 'columns'; w.RTApp.go('home'); w.RTApp.go('view:ala'); await settle(2);
  }
  async function waitDone() { for (let i = 0; i < 3000 && S().building; i++) await wait(20); await settle(5); }
  return { w, d, $, click, change, wait, settle, S, open, waitDone, errs, net, main: () => $('#rt-main').textContent };
}

(async () => {
  const small = [['MRN', 'Exam Date', 'Modality', 'Report'], ['SYN-P1', '2020-01-01', 'CTA', 'IMPRESSION: 4 mm right MCA bifurcation aneurysm.'], ['SYN-P1', '2021-01-01', 'CTA', 'IMPRESSION: 5 mm right MCA bifurcation aneurysm.']];
  const small2 = [['MRN', 'Exam Date', 'Modality', 'Report'], ['SYN-P2', '2020-02-01', 'CTA', 'IMPRESSION: 3 mm left PCOM aneurysm.']];
  /* C N1: the Build button while a file is being read */
  {
    const h = page(); await h.open(small, 'SYN-a.xlsx');
    h.S().busy = 'Reading SYN-b.xlsx… 10%'; h.w.RTApp.go('home'); h.w.RTApp.go('view:ala'); await h.settle(2);
    const btn = h.$('[data-ala=build]');
    ok(!!btn && btn.disabled, `C N1: the build button is turned off while a file is read (${btn && btn.disabled})`);
    if (btn) { btn.disabled = false; h.click(btn); await h.settle(3); }
    ok(!h.S().built && !h.S().building, 'C N1: a press during the read builds nothing');
    ok(/still being read/.test(String(h.S().msg || '')), `C N1: the page says a file is still being read (${h.S().msg})`);
    h.S().busy = ''; h.w.RTApp.go('home'); h.w.RTApp.go('view:ala'); await h.settle(2);
    ok(!h.$('[data-ala=build]').disabled, 'C N1: the button comes back once the file has been read');
    ok(h.errs.length === 0, `C N1: no page errors (${JSON.stringify(h.errs)})`);
  }
  /* C N1: a file that comes in after the timelines were built */
  {
    const h = page(); await h.open(small, 'SYN-a.xlsx');
    h.click(h.$('[data-ala=build]')); await h.waitDone();
    ok(!!h.S().built, 'C N1: the first file builds');
    h.w.ALA.ui.addBook({ order: ['S'], sheets: { S: { rows: small2, offset: 0 } } }, { name: 'SYN-b.xlsx', size: 1, sha256: 'e'.repeat(64) }); await h.settle(2);
    ok(!h.S().built, 'C N1: timelines built without the new file are set aside');
    ok(/SYN-b\.xlsx came in after the timelines were built/.test(String(h.S().msg || '')), `C N1: the page says why (${h.S().msg})`);
    h.w.RTApp.go('home'); h.w.RTApp.go('view:ala'); await h.settle(2);
    h.click(h.$('[data-ala=build]')); await h.waitDone();
    ok(!!h.S().built && h.S().built.reports.length === 3, `C N1: building again uses both files (${h.S().built && h.S().built.reports.length} reports)`);
  }
  /* C N4: Clear all while the build runs */
  {
    const h = page(); await h.open(bigRows(4000), 'SYN-first.xlsx');
    h.click(h.$('[data-ala=build]')); await h.wait(80);
    ok(h.S().building === true, 'C N4: a 4000-row build runs in steps');
    h.click(h.$('[data-ala-step="files"]')); await h.settle(1); h.click(h.$('[data-ala=clear]')); await h.settle(1);
    await h.waitDone();
    const m = String(h.S().msg || '');
    ok(/Add files to start again/.test(m) && !/from what is loaded now/.test(m), `C N4: the message asks for files, not for a new build (${m})`);
    ok(h.S().step === 'files', `C N4: the page is on the files step (${h.S().step})`);
  }
  /* C N4 guard: a column change mid-build keeps the old message */
  {
    const h = page(); await h.open(bigRows(4000), 'SYN-first.xlsx');
    h.click(h.$('[data-ala=build]')); await h.wait(80);
    const sel = h.$('[data-ala-map][data-key=modality]'); if (sel) { h.change(sel, ''); await h.settle(1); }
    await h.waitDone();
    ok(/from what is loaded now/.test(String(h.S().msg || '')), 'C N4 guard: a change of a column choice still asks to build again');
    ok(h.errs.length === 0 && h.net.length === 0, `no page errors and no network calls (${JSON.stringify(h.errs)} ${h.net.length})`);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
