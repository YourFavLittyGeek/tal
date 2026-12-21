// The earlier harmonizer and the Free-text recoder are gone (Dec 21 2026). A pipeline file that still names them loads, keeps its columns,
// changes nothing and says so; nothing is dropped in silence. Runs on the product page (index.html). Made-up data only.
const { JSDOM } = require('jsdom'); const fs = require('fs');
const dom = new JSDOM(fs.readFileSync('index.html', 'utf8'), { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; } });
const w = dom.window, d = w.document, J = JSON.stringify; const errs = []; dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
let fails = 0, n = 0; const ok = (c, m) => { n++; console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
setTimeout(() => {
  try {
    const A = w.RTApp, S = A.S, RT = w.RT; const T = () => ({ cols: ['ID', 'Smoking', 'Race', 'Sex'], rows: ['never', 'former', 'quit 2010', 'Never smoker'].map((s, i) => ['P' + i, s, ['White', 'Black'][i % 2], 'FM'[i % 2]]) });
    S.ws.order.push('T'); S.ws.tables.T = T(); S.ws.start = 'T';
    ok(!RT.byId.recode && !RT.byId['harmonize-v1'], 'the old tools are not in the product');
    const file = { kind: 'research-toolkit-pipeline', version: 1, name: 'old', start: 'T', steps: [
      { tool: 'recode', params: { col: 'Race', preset: 'race' }, inputs: { main: '@prev' } },
      { tool: 'harmonize-v1', params: { cols: ['Sex'], style: 'codes', recipes: { Sex: { groups: [] } } }, inputs: { main: '@prev' } },
      { tool: 'harmonize', params: { cols: ['Smoking'], map: [{ col: 'Smoking', from: 'quit 2010', to: 'Former' }] }, inputs: { main: '@prev' } },
      { tool: 'harmonize', params: { cols: ['Smoking'], fuzzy: 'loose' }, inputs: { main: '@prev' } }] };
    A.loadPipeJson(J(file)); const back = JSON.parse(A.pipeJson()).steps;
    ok(back.length === 4 && back.every((s) => s.tool === 'harmonize'), 'all four steps load');
    ok(back[0].params.oldset === true && J(back[0].params.cols) === '["Race"]' && back[0].params.preset === undefined, 'recoder step: the column is kept, the old settings are not');
    ok(back[1].params.oldset === true && !back[1].params.recipes && back[2].params.oldset === true && !back[2].params.map, 'earlier harmonizer steps are marked too');
    ok(!back[3].params.oldset && back[3].params.fuzzy === 'loose', 'a present-day step is left alone');
    for (const [i, s] of back.entries()) { const o = RT.runTool(RT.byId.harmonize, { main: T() }, s.params, {}); const said = o.report.some((r) => /saved with an earlier version/.test(J(r)));
      ok(J(o.table.rows) === J(T().rows) && said === (i < 3), `step ${i + 1}: nothing is changed${i < 3 ? ' and the page says why' : ''}`); }
    A.loadPipeJson(A.pipeJson()); ok(JSON.parse(A.pipeJson()).steps[0].params.oldset === true, 'saving and loading again keeps the note');
    const rec = { Smoking: { groups: [{ name: 'Never', values: ['never'] }] } }; A.loadPipeJson(J({ ...file, steps: [{ tool: 'harmonize', params: { cols: ['Smoking'], recipes: rec, preset: 'x' } }] }));
    const p = JSON.parse(A.pipeJson()).steps[0].params; ok(J(p.recipes) === J(rec) && !p.oldset, 'a step with a present-day recipe keeps it');
    ok(!errs.length, 'no page errors: ' + errs.join('; '));
  } catch (e) { ok(false, e.stack); }
  console.log(`${n - fails} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
}, 300);
