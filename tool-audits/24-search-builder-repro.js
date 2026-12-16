// Tool 24 Search builder repro checks. Run: node 24-search-builder-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js'));
const run = (concepts, p = {}) => RT.runTool(RT.byId.search, {}, { concepts, ...p }, {});
const blocks = (o) => Object.fromEntries(o.report.filter((x) => x.type === 'copy' || x.text || x.code).map((x) => [x.title || x.label, x.text || x.code]));
const R = {};
{ const o = run([{ name: 'cerebral amyloid angiopathy', terms: '' }, { name: 'anticoagulants', terms: '' }, { name: 'intracerebral hemorrhage', terms: '' }]); R.defaultTable = o.table.rows.map((r) => r.slice(0, 3).join(' / ')).join(' | '); R.reportShape = JSON.stringify(o.report.map((x) => Object.keys(x))); }
// 1 short or general concepts pick an unrelated heading by substring
for (const name of ['CT', 'AI', 'hemorrhage', 'seizure']) R['match_' + name] = name + ' -> ' + run([{ name, terms: '' }]).table.rows[0].slice(1, 3).join(' / ');
// 2 "T2*" in a synonym list is a truncation in PubMed, Embase and Scopus
{ const o = run([{ name: 'susceptibility weighted imaging', terms: '' }]); R.t2star = JSON.stringify(o.report).match(/T2\*[^ ]*/g).join(' , '); }
// 3 an apostrophe inside an Embase phrase
{ const o = run([{ name: 'alzheimer disease', terms: '' }]); R.apostrophe = JSON.stringify(o.report).match(/'Alzheimer's disease'[^ ]*/g).join(' , '); }
// 4 filters: Scopus gets no study design or humans filter
{ const o = run([{ name: 'migraine', terms: '' }], { humans: true, design: 'rct', english: true, from: 2015, to: 2024 }); const s = JSON.stringify(o.report); const sc = s.slice(s.indexOf('TITLE-ABS-KEY')); R.filters = 'Scopus string: ' + sc.slice(0, sc.indexOf('"', 30)).replace(/\\n/g, ' ') + '\n   Scopus has random/placebo: ' + /random|placebo/.test(sc.slice(0, sc.indexOf('"', 30))); }
// 5 year range the wrong way round is accepted
{ const s = JSON.stringify(run([{ name: 'migraine', terms: '' }], { from: 2024, to: 2015 }).report); R.yearsReversed = (s.match(/\(\\"2024\\"\[dp\][^)]*\)/) || ['none'])[0]; }
// 6 broad built-in synonyms: two-letter abbreviations searched as text words
{ const s = JSON.stringify(run([{ name: 'alzheimer disease', terms: '' }, { name: 'atrial fibrillation', terms: '' }]).report); R.shortSyn = (s.match(/\b(AD|AF)\[tiab\]/g) || []).join(', '); }
// 7 the tool makes no network call
{ const src = require('fs').readFileSync(path.join(D, 'tools-b.js'), 'utf8'); const a = src.indexOf("id: 'search'"), b = src.indexOf('/* ================= Writing'); R.noNetwork = 'fetch or XMLHttpRequest in the tool: ' + /fetch\(|XMLHttpRequest/.test(src.slice(a, b)); }
for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
