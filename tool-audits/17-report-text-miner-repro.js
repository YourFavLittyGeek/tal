// Tool 17 Report text miner repro checks. Made-up report sentences only. Run: node 17-report-text-miner-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const F = RT.REPORT_FINDINGS;
const m = (text, k) => { const r = RT.mineText(text, F[k]); return `${r.status || 'not mentioned'}${r.count != null ? ' count ' + r.count : ''}${r.grade != null ? ' grade ' + r.grade : ''}${r.size != null ? ' size ' + r.size + ' mm' : ''}`; };
const cases = [
  ['works', 'No microbleeds.', 'cmb', 'absent'],
  ['works', 'Possible microbleed in the left occipital lobe.', 'cmb', 'uncertain'],
  ['works', 'Three lobar microbleeds.', 'cmb', 'present count 3'],
  ['works', 'Fazekas grade 2 white matter change.', 'fazekas', 'present grade 2'],
  ['works', 'A 4 mm aneurysm of the left MCA.', 'aneurysm', 'present size 4 mm'],
  ['works', 'No hemorrhage, but scattered chronic microbleeds.', 'cmb', 'present'],
  ['negation reaches across a comma', 'No hemorrhage, scattered chronic microbleeds.', 'cmb', 'present'],
  ['long negated list: 7-word window', 'No acute infarct, hemorrhage, hydrocephalus, extra-axial collection, mass effect or microbleeds.', 'cmb', 'absent'],
  ['structured template', 'Microbleeds: none.', 'cmb', 'absent'],
  ['structured template', 'Microbleeds: 0', 'cmb', 'absent'],
  ['count after the term', 'Microbleeds (n=5) in both hemispheres.', 'cmb', 'present count 5'],
  ['two counts in one sentence', 'There are 12 lobar microbleeds and 3 deep microbleeds.', 'cmb', 'present count 15'],
  ['unrelated number taken as count', 'Series 7 image 22 shows a microbleed.', 'cmb', 'present count 1'],
  ['year taken as count', 'Since 2019 two new microbleeds.', 'cmb', 'present count 2'],
  ['size: two dimensions', 'Aneurysm of the basilar tip measuring 4 x 3 mm.', 'aneurysm', 'present size 4 mm'],
  ['size: prior and current', 'Aneurysm previously 5 mm, now 7 mm.', 'aneurysm', 'present size 7 mm'],
  ['mass effect counted as midline shift', 'Mild mass effect without midline shift.', 'shift', 'absent (midline shift)'],
  ['scalp hematoma counted as ICH', 'Small left frontal scalp hematoma.', 'ich', 'not mentioned'],
  ['subdural hematoma counted as ICH', 'Thin right subdural hematoma.', 'ich', 'not mentioned'],
  ['Fazekas by region', 'Fazekas periventricular 2, deep 1.', 'fazekas', 'present grade 2'],
  ['Fazekas Roman numeral', 'Fazekas grade II.', 'fazekas', 'present grade 2'],
  ['Fazekas range', 'Fazekas 1-2.', 'fazekas', 'present grade 2 (or flag)'],
  ['history counted as present', 'History of ICH in 2019; no acute hemorrhage today.', 'ich', 'history (question)'],
  ['"likely" read as uncertain', 'Likely chronic microbleed.', 'cmb', 'question'],
];
console.log('=== RESULTS');
for (const [why, text, k, want] of cases) console.log(`[${why}] "${text}" -> ${F[k].name}: ${m(text, k)}   (expected: ${want})`);
{ const S = RT.sampleWorkspace().tables; const name = 'MRI reports'; if (name) { const o = RT.runTool(RT.byId.textmine, { main: S[name] }, {}, {}); console.log('sample (' + name + '): ' + o.extras[0].table.rows.map((r) => r.join(' ')).join(' | ')); } else console.log('sample: no report table in the sample'); }
{ const base = ['No microbleeds. Fazekas 1.', 'Three lobar microbleeds and cortical superficial siderosis. Fazekas grade 2.', 'Possible microbleed. A 4 mm aneurysm.', 'No acute intracranial hemorrhage. Chronic lacunar infarct in the left thalamus.'];
  const t = { cols: ['ID', 'Report text'], rows: Array.from({ length: 50000 }, (_, i) => ['R' + i, base[i % 4] + ' Study ' + i + '.']) }; const t0 = Date.now(); RT.runTool(RT.byId.textmine, { main: t }, { text: 'Report text' }, {}); console.log('speed: ' + (Date.now() - t0) + ' ms for 50k reports, 6 findings'); }
