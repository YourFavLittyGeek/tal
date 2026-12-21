// Pipelines saved before Dec 15, in the interface (jsdom): preview only, approval per column, migration record kept, old pipeline files load. Made-up data only.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const rep = (a, k) => { const o = []; for (let i = 0; i < k; i++) o.push(a[i % a.length]); return o; };
const SMK = rep(['never', 'Never smoker', 'former', 'ex-smoker', 'current', 'quit 2010', 'unknown', ''], 80);
const RACE = rep(['White', 'Black', 'white', 'Asian', 'Declined', 'Caucasian', 'African American', ''], 80);
const SEX = rep(['F', 'M', 'female', 'Male', 'U'], 80);
const T = () => ({ cols: ['ID', 'Smoking', 'Race', 'Sex'], rows: SMK.map((s, i) => ['P' + i, s, RACE[i], SEX[i]]) });
const J = (x) => JSON.stringify(x);
let fails = 0, n = 0; const ok = (c, m) => { n++; console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
setTimeout(() => {
  try {
    const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)], click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    const A = w.RTApp, S = A.S;
    S.ws.order.push('T'); S.ws.tables.T = T();
    const colOf = (t, c) => t.rows.map((r) => r[t.cols.indexOf(c)]);
    const same = (t) => !!t && J(t.cols) === J(T().cols) && J(t.rows) === J(T().rows);

    console.log('--- tool page with settings from the earlier harmonizer ---');
    A.go('tool:harmonize'); change($('[data-inp="main"]'), 'T');
    const OLDP = { cols: ['Smoking', 'Race', 'Sex'], style: 'codes', map: [{ col: 'Smoking', from: 'quit 2010', to: 'Former' }] };
    Object.assign(S.toolState.harmonize.params, JSON.parse(J(OLDP)));
    A.go('tool:harmonize'); // show the saved settings in the form, as when a saved step is opened (choosing a table clears the chosen columns, so it comes first)
    click($('[data-act="runtool"]'));
    const out = () => S.toolOut.harmonize;
    ok(!!out() && same(out().table), 'running the earlier settings changes nothing in the table');
    ok($('#rt-res .rt-note') && /no longer run on their own/.test($('#rt-res .rt-note').textContent), 'the page says the earlier settings no longer run on their own');
    ok($$('#rt-res [data-rtab]').some((b) => b.textContent === 'Migration preview') && $$('#rt-res [data-rtab]').some((b) => b.textContent === 'Migration log'), 'Migration preview and Migration log sheets are shown');
    ok(!S.toolState.harmonize.params.recipes && !S.toolState.harmonize.params.migration, 'looking at the preview saves nothing in the settings');
    const blk = () => out().report.find((b) => b.type === 'groups');
    ok(blk() && J(blk().cols.map((c) => c.col)) === J(['Smoking', 'Race', 'Sex']) && blk().cols.every((c) => !c.applied), 'each affected column is shown, none applied');
    // approve Smoking only: confirm the suggestions, then Approve
    click($('#rt-res [data-hsel="0"]')); click($('#rt-res .rt-hsteps [data-hstep="3"]'));
    const okb = $('#rt-res [data-hok]'); if (okb) click(okb);
    const ab = $('#rt-res [data-happrove]'); ok(!!ab && !ab.disabled, 'Smoking can be approved after its suggestions are confirmed');
    if (ab && !ab.disabled) click(ab);
    const P = S.toolState.harmonize.params;
    ok(P.migration && P.migration.status === 'migrated' && /^\d{4}-\d\d-\d\dT/.test(P.migration.at) && P.migration.settings && P.migration.settings[0] === 's', 'the first edit saved a migration record with time and earlier settings fingerprint');
    const orig = P.migration && P.migration.original;
    ok(orig && J(orig.map) === J(OLDP.map) && orig.style === 'codes' && J(orig.cols) === J(OLDP.cols), 'the record keeps a copy of the original settings');
    ok(P.style === 'codes' && J(P.map) === J(OLDP.map), 'the earlier settings stay in the step, unchanged');
    ok(P.recipes && J(Object.keys(P.recipes).sort()) === J(['Race', 'Sex', 'Smoking']) && P.recipes.Smoking.approval && !(P.recipes.Race.approval) && !(P.recipes.Sex.approval), 'only Smoking carries an approval');
    ok(P.recipes.Smoking.origin && P.recipes.Smoking.origin.settings === P.migration.settings, 'the approved recipe records where it came from');
    const t2 = out().table;
    ok(J(colOf(t2, 'Smoking')) !== J(SMK) && J(colOf(t2, 'Race')) === J(RACE) && J(colOf(t2, 'Sex')) === J(SEX), 'only the approved column changed');
    const ml = out().extras.find((e) => e.name === 'Migration log');
    const row = ml && ml.table.rows.find((r) => r[0] === 'Smoking'); const rowR = ml && ml.table.rows.find((r) => r[0] === 'Race');
    ok(row && row[2] === 'Approved' && row[3] === P.recipes.Smoking.approval.version && row[7] === P.migration.at, 'the migration log shows Smoking approved, with its version and migration time');
    ok(rowR && /^Waiting for approval/.test(rowR[2]), 'Race still waits for approval: ' + (rowR ? rowR[2] : ''));
    // a forged approval (copied onto another column) is not accepted
    P.recipes.Race = { ...P.recipes.Race, approved: true, approval: P.recipes.Smoking.approval };
    click($('[data-act="runtool"]'));
    ok(J(colOf(out().table, 'Race')) === J(RACE), 'an approval copied from another column does not apply Race');

    console.log('--- a pipeline file saved before Dec 15 ---');
    const file = J({ kind: 'research-toolkit-pipeline', name: 'Old cohort pipeline', start: 'T', steps: [
      { tool: 'recode', params: { col: 'Race', preset: 'race' }, inputs: { main: '@prev' } },
      { tool: 'harmonize-v1', params: { cols: ['Sex'], style: 'codes' }, inputs: { main: '@prev' } },
      { tool: 'harmonize', params: { cols: ['Smoking'], raceStd: '2024' }, inputs: { main: '@prev' } }] });
    A.go('pipeline'); A.loadPipeJson(file); A.go('pipeline');
    const st = S.pipe.steps;
    ok(st.length === 3, 'all 3 steps load (earlier versions dropped the Free-text recoder and earlier harmonizer steps): ' + st.length);
    ok(st.every((s) => s.tool === 'harmonize') && st[0].params.legacyTool === 'recode' && st[1].params.legacyTool === 'harmonize-v1' && st[0].params.preset === 'race' && st[1].params.style === 'codes', 'they load as harmonizer steps, with their settings and their earlier tool name kept');
    A.runPipe();
    const R = S.pipe.results;
    ok(R.length === 3 && R.every((r) => r && !r.error && same(r.table)), 'running the old pipeline changes nothing: ' + R.map((r) => (r.error ? 'ERR ' + r.error : same(r.table) ? 'unchanged' : 'CHANGED')).join(', '));
    ok(R.every((r) => r.migration && r.extras.some((e) => e.name === 'Migration preview')), 'every old step shows a migration preview');
    const back = JSON.parse(A.pipeJson());
    ok(back.steps.length === 3 && back.steps[0].params.preset === 'race' && back.steps[1].params.style === 'codes' && back.steps[0].params.legacyTool === 'recode', 'saving the pipeline again keeps every earlier setting');
    console.log('--- a new pipeline ---');
    A.loadPipeJson(J({ kind: 'research-toolkit-pipeline', name: 'New', start: 'T', steps: [{ tool: 'harmonize', params: { cols: ['Sex'] }, inputs: { main: '@prev' } }] })); A.runPipe();
    const r0 = S.pipe.results[0];
    ok(r0 && !r0.error && !r0.migration && same(r0.table) && !r0.extras.some((e) => /^Migration/.test(e.name)), 'a new harmonizer step without approval changes nothing and has no migration');
  } catch (e) { console.log('FAIL exception', e.stack); fails++; }
  console.log('errors', errs.length, errs.slice(0, 3).join(' | '));
  if (errs.length) fails++;
  console.log(`${n - fails} of ${n} checks passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
}, 300);
