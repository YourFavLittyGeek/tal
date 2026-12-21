// Harmonizer page in jsdom, with made-up messy data only.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const SM = ['never', 'Never smoker', 'non-smoker', 'Former', 'ex smoker', 'Formr smoker', 'quit 2012', 'current', 'Current every day', '1 ppd', 'vapes', 'patient declined', 'not asked', 'Unknown', '', 'N/A'];
const RC = ['White', 'white', 'Caucasian', 'Caucasain', 'Black', 'AA', 'African American', 'Black or African American', 'Asian', 'Chinese', 'Asian Indian', 'White, Black', 'White/Asian', 'Hispanic', 'Egyptian', 'Declined', 'Pacific Islander', 'Native American', 'Other', 'unknown'];
const ET = ['Not Hispanic or Latino', 'Non-Hispanic', 'Hispanic', 'Hispanc', 'Puerto Rican', 'Latina', 'Declined', '', 'Unknown'];
const SITE = ['Rochester', 'Rochester', 'Rochester', 'ROCHESTER', 'Rochster', 'Phoenix', 'Phoenix', 'Pheonix', 'Jacksonville', 'Jacksonville', 'Jacksonvile', 'Scottsdale, AZ', 'Scottsdale, AZ', 'AZ, Scottsdale', 'Mayo', 'N/A'];
const rows = []; for (let i = 0; i < 160; i++) rows.push(['P' + (1000 + i), 20 + (i % 60), SM[i % SM.length], RC[i % RC.length], ET[i % ET.length], SITE[i % SITE.length], i % 3 ? 'Y' : 'n']);
setTimeout(async () => {
  const $ = (s) => d.querySelector(s), click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const log = (...a) => console.log(...a);
  const A = w.RTApp, S = A.S;
  S.ws.order.push('Messy cohort'); S.ws.tables['Messy cohort'] = { cols: ['ID', 'Age', 'Tobacco use', 'Race', 'Ethnicity', 'Site', 'Diabetic'], rows };
  A.go('tool:harmonize');
  const sel = $('[data-inp="main"]'); log('option there', [...sel.options].some((o) => o.value === 'Messy cohort')); change(sel, 'Messy cohort');
  click($('[data-act="runtool"]'));
  const out = S.toolOut.harmonize;
  log('status', $('#rt-tstatus').textContent);
  log('log', out.log.join(' / '));
  const prof = out.extras.find((e) => e.name === 'Column profile').table; prof.rows.forEach((r) => log('  ', r[0], '|', r[1], '|', r[7], '->', r[8], '| no match', r[9]));
  const maps = d.querySelectorAll('#rt-res details.rt-map'); log('column cards', maps.length, 'inputs', d.querySelectorAll('#rt-res [data-mapto]').length);
  const col = (name) => out.table.cols.indexOf(name);
  const count = (name) => { const m = {}; for (const r of S.toolOut.harmonize.table.rows) { const k = r[S.toolOut.harmonize.table.cols.indexOf(name)]; m[k] = (m[k] || 0) + 1; } return m; };
  log('smoking', JSON.stringify(count('Tobacco use')));
  log('race', JSON.stringify(count('Race')));
  log('ethnicity', JSON.stringify(count('Ethnicity')));
  log('site', JSON.stringify(count('Site')));
  log('diabetic', JSON.stringify(count('Diabetic')));
  // edit: Site "Mayo" becomes Rochester
  const blk = out.report.find((b) => b.type === 'mapedit'); const bi = blk.cols.findIndex((c) => c.col === 'Site'); const ri = blk.cols[bi].rows.findIndex((r) => r[0] === 'Mayo');
  const inp = $(`#rt-res [data-mapto="${bi}:${ri}"]`); change(inp, 'Rochester');
  log('after edit site', JSON.stringify(count('Site')), 'map saved', JSON.stringify(S.toolState.harmonize.params.map));
  const cardOf = (name) => { const o = S.toolOut.harmonize; const bk = o.report.find((x) => x.type === 'mapedit'); const i = bk.cols.findIndex((c) => c.col === name); return [i, d.querySelector(`#rt-res [data-tpled="${i}"]`)]; };
  const pickTpl = (name, v) => { const [i] = cardOf(name); change($(`#rt-res [data-maptpl="${i}"]`), v); };
  // race: ready-made 2024 template
  pickTpl('Race', 'pre:race-2024'); log('race 2024 template', JSON.stringify(count('Race')));
  // smoking: rename Former, add "vape" spelling to Current, remove Unknown, rest Other
  pickTpl('Tobacco use', 'pre:smoking');
  let [si, ed] = cardOf('Tobacco use'); log('smoking editor rows', ed.querySelectorAll('[data-tcat]').length, 'example', (ed.querySelector('.rt-tex') || {}).textContent);
  const rowsOf = (ed) => [...ed.querySelectorAll('[data-tcat]')];
  rowsOf(ed).find((r) => r.querySelector('[data-tc-name]').value === 'Former').querySelector('[data-tc-name]').value = 'Ex-smoker';
  click(rowsOf(ed).find((r) => r.querySelector('[data-tc-name]').value === 'Unknown').querySelector('[data-tcdel]'));
  ed.querySelector('[data-trest]').value = 'Other';
  click(ed.querySelector('[data-tapply]'));
  log('smoking edited', JSON.stringify(count('Tobacco use')));
  // site: new template from the column's groups, merge Mayo into Rochester by name, add a new category
  S.toolState.harmonize.params.map = [];
  pickTpl('Site', 'new:groups'); [si, ed] = cardOf('Site'); log('site template cats', rowsOf(ed).map((r) => r.querySelector('[data-tc-name]').value).join(' / '));
  for (const r of rowsOf(ed)) if (/Phoenix|Scottsdale/.test(r.querySelector('[data-tc-name]').value)) r.querySelector('[data-tc-name]').value = 'Arizona';
  rowsOf(ed).find((r) => r.querySelector('[data-tc-name]').value === 'Rochester').querySelector('[data-tc-words]').value += ', Mayo, RST';
  click(ed.querySelector('[data-tcadd]')); const nr = rowsOf(ed).pop(); nr.querySelector('[data-tc-name]').value = 'Florida'; nr.querySelector('[data-tc-words]').value = 'Jax, Jacksonville FL';
  ed.querySelector('[data-tname]').value = 'Mayo sites';
  click(ed.querySelector('[data-tsave]'));
  log('site with template', JSON.stringify(count('Site')), 'my templates', JSON.parse(w.localStorage.getItem('tal-harm-templates')).map((t) => t.name).join(','));
  // reuse: a second table with a differently named column uses the saved template
  S.ws.order.push('Other export'); S.ws.tables['Other export'] = { cols: ['Campus'], rows: [['rochester'], ['Rochestr'], ['Scottsdale'], ['Phoenix AZ'], ['Mayo'], ['Jax'], ['Jacksonville FL']] };
  A.go('tool:home'); A.go('tool:harmonize'); change($('[data-inp="main"]'), 'Other export'); click($('[data-act="runtool"]'));
  const myIdx = JSON.parse(w.localStorage.getItem('tal-harm-templates')).findIndex((t) => t.name === 'Mayo sites');
  pickTpl('Campus', 'my:' + myIdx); log('campus with my template', JSON.stringify(count('Campus')));
  // template file round trip
  const tj = w.RTHarm.templateToJson({ name: 'Campus short', cats: [{ name: 'Jacksonville', words: ['jax', 'jacksonville fl'] }, { name: 'Rochester', words: ['mayo'] }], rest: 'group' });
  const [ci] = cardOf('Campus'); const tl = $(`#rt-res [data-tload="${ci}"]`); Object.defineProperty(tl, 'files', { value: [{ text: async () => tj }], configurable: true }); change(tl); await new Promise((r) => setTimeout(r, 50));
  log('campus after loading file', JSON.stringify(count('Campus')));
  A.go('tool:home'); A.go('tool:harmonize'); change($('[data-inp="main"]'), 'Messy cohort'); click($('[data-act="runtool"]'));
  const rbi = cardOf('Race')[0];
  click($('[data-mapreset]')); log('after undo', JSON.stringify(S.toolState.harmonize.params.map), 'tpl', S.toolState.harmonize.params.tpl);
  // filter box
  const f = $(`#rt-res [data-mapfilter="${rbi}"]`); if (f) { f.value = 'whi'; f.dispatchEvent(new w.Event('input', { bubbles: true })); log('filter shown', [...f.closest('.rt-map').querySelectorAll('tr[data-mr]')].filter((t) => !t.hidden).length); }
  // load a mapping file
  const json = JSON.stringify({ kind: 'tal-harmonizer-mapping', version: 1, rows: [{ column: 'Site', from: 'Mayo', to: 'Rochester' }] });
  const load = $('#rt-res [data-mapload]'); Object.defineProperty(load, 'files', { value: [{ text: async () => json }], configurable: true }); change(load); await new Promise((r) => setTimeout(r, 50));
  log('after load', JSON.stringify(count('Site')));
  // pipeline step with old recode params
  A.loadPipeJson(JSON.stringify({ kind: 'research-toolkit-pipeline', version: 1, start: 'Messy cohort', steps: [{ tool: 'recode', params: { col: 'Tobacco use', preset: 'smoking', name: 'Smoking clean' } }, { tool: 'harmonize', params: { cols: ['Site'] } }] }));
  S.ws.start = 'Messy cohort'; A.go('pipeline'); A.runPipe(1);
  const P = A.S.pipe || null;
  const nodes = d.querySelectorAll('[data-sel]'); log('step cards', nodes.length); click(nodes[nodes.length - 1]);
  const pres = $('#rt-pres'); log('pipeline step output', !!pres, 'mapedit in step', !!(pres && pres.querySelector('[data-mapto]')));
  if (pres) { const bk = pres._out.report.find((b) => b.type === 'mapedit'); const ri2 = bk.cols[0].rows.findIndex((r) => r[0] === 'Mayo'); change(pres.querySelector(`[data-mapto="0:${ri2}"]`), 'Rochester'); const p2 = $('#rt-pres'); const t2 = p2._out.table; const j = t2.cols.indexOf('Site'); log('step edit kept', t2.rows.filter((r) => r[j] === 'Rochester').length, 'Rochester rows'); }
  log('errors', errs.length, errs.slice(0, 3));
}, 400);
