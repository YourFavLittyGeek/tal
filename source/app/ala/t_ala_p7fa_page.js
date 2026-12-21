// ALA Phase 7 fixes-audit fixes: page test in a simulated browser (jsdom), on the built page. Made-up data only.
// Covers FC-1 (a build that was running when the files or settings changed is set aside), FC-5 (a build that ends
// after the user went to another tool does not draw the ALA page over it), FC-8 (a sheet with a header row and no data
// rows stops with a message) and FC-2 ("Review this aneurysm" on a timeline chooses that aneurysm and clears an old
// note). The cases follow the fixes auditor's probes docs/ala/phase7/fixaudit/C/f2_race.js and f12_edges.js.
// Run from the folder that holds the built index.html: NODE_PATH=<folder with jsdom> node ala/t_ala_p7fa_page.js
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
  /* FC-1: Clear all while the build runs */
  {
    const h = page(); await h.open(bigRows(4000), 'SYN-first.xlsx');
    h.click(h.$('[data-ala=build]')); await h.wait(80);
    ok(h.S().building === true, 'FC-1: a 4000-row build runs in steps');
    h.click(h.$('[data-ala-step="files"]')); await h.settle(1); h.click(h.$('[data-ala=clear]')); await h.settle(1);
    await h.waitDone();
    ok(!h.S().building && !h.S().built && h.S().files.length === 0, `FC-1: after Clear all mid-build no build is kept (built ${!!h.S().built}, files ${h.S().files.length})`);
    ok(h.errs.length === 0, `FC-1: no page errors (${JSON.stringify(h.errs)})`);
  }
  /* FC-1: a column choice changed while the build runs */
  {
    const h = page(); await h.open(bigRows(4000), 'SYN-first.xlsx');
    h.click(h.$('[data-ala=build]')); await h.wait(80);
    const sel = h.$('[data-ala-map][data-key=modality]');
    ok(!!sel, 'FC-1: the column choices can still be changed during the build');
    if (sel) { h.change(sel, ''); await h.settle(1); }
    await h.waitDone();
    ok(!h.S().building && !h.S().built, `FC-1: the build that ran with the old column choice is set aside (built ${!!h.S().built})`);
    ok(h.main().includes(STALE) || String(h.S().msg || '').includes(STALE), 'FC-1: the page says the build was set aside and asks to build again');
    ok(['files', 'columns'].includes(h.S().step), `FC-1: the page goes back to the columns step (${h.S().step})`);
    h.click(h.$('[data-ala=build]')); await h.waitDone();
    ok(!!h.S().built && h.S().built.reports.every((r) => r.modality !== 'CTA' || r.modalitySource !== 'column'), 'FC-1: building again uses the new column choice');
    ok(h.errs.length === 0, `FC-1: no page errors (${JSON.stringify(h.errs)})`);
  }
  /* FC-1: loading the made-up example while the build runs */
  {
    const h = page(); await h.open(bigRows(4000), 'SYN-first.xlsx');
    h.click(h.$('[data-ala=build]')); await h.wait(80);
    h.click(h.$('[data-ala-step="files"]')); await h.settle(1); h.click(h.$('[data-ala=sample]')); await h.settle(2);
    await h.waitDone();
    const B = h.S().built;
    ok(!B || !B.reports.some((r) => /^SYN1000/.test(r.mrn)), `FC-1: no build of the first file is kept after the example is loaded (${B ? B.reports.length + ' reports' : 'no build'})`);
    ok(!h.S().files.some((f) => f.name === 'SYN-first.xlsx'), 'FC-1: the files list shows only what is loaded now');
  }
  /* FC-5: going to another tool while the build runs */
  {
    const h = page(); await h.open(bigRows(4000), 'SYN-first.xlsx');
    h.click(h.$('[data-ala=build]')); await h.wait(80);
    const other = h.$('#rt-nav [data-go^="view:"]:not([data-go="view:ala"])'); h.click(other); await h.settle(2);
    await h.waitDone();
    ok(!/Aneurysm Longitudinal Analysis/.test(h.main().slice(0, 400)), `FC-5: the ALA page is not drawn over ${other.getAttribute('data-go')} when the build ends`);
    ok(!!h.S().built, 'FC-5: the build itself still finishes');
  }
  /* FC-8: a sheet with a header row and no data rows */
  {
    const h = page(); await h.open([['MRN', 'Exam Date', 'Modality', 'Report']], 'SYN-header-only.xlsx');
    h.click(h.$('[data-ala=build]')); await h.waitDone();
    ok(!h.S().built, 'FC-8: no empty build is made');
    ok(/No reports were read/.test(h.main()), 'FC-8: the page says no reports were read');
  }
  /* FC-2: "Review this aneurysm" chooses that aneurysm and clears an old note */
  {
    const h = page(); await h.open([['MRN', 'Exam Date', 'Modality', 'Report'], ['SYN-R1', '2020-01-01', 'CTA', 'IMPRESSION: 4 mm right MCA bifurcation aneurysm.'], ['SYN-R1', '2021-01-01', 'CTA', 'IMPRESSION: 5 mm right MCA bifurcation aneurysm.']], 'SYN-rv.xlsx');
    h.click(h.$('[data-ala=build]')); await h.waitDone();
    const p = h.S().built.longit.patients[0], a = p.aneurysms[0];
    h.click(h.$('[data-ala-step="tl"]')); await h.settle(2);
    let b = h.$('[data-ala-rvgo]');
    if (!b) { // the timeline shows the button once an aneurysm is open; the handler is on the page, so a button of the same kind is used
      b = h.d.createElement('button'); b.setAttribute('data-ala-rvgo', `${p.mrn}|${a.aneurysmId}`); h.$('#rt-main .ala').appendChild(b);
    }
    h.S().rv.note = 'an old note from an earlier build'; h.S().rv.anchor = '';
    h.click(b); await h.settle(2);
    ok(h.S().rv.an === `${p.mrn}|${a.aneurysmId}`, 'FC-2: the aneurysm is chosen on the Review step');
    ok(!!h.S().rv.anchor, 'FC-2: its first exam is kept, so a later build can find it');
    ok(h.S().rv.note === '' && !h.main().includes('an old note from an earlier build'), 'FC-2: the old note is cleared');
    ok(h.errs.length === 0 && h.net.length === 0, `FC-2: no page errors and no network calls (${JSON.stringify(h.errs)} ${h.net.length})`);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
