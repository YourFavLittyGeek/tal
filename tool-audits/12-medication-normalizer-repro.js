// Tool 12 Medication normalizer repro checks. Made-up medication text only. Run: node 12-medication-normalizer-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'fixtures/sample2.js'));
const run = (meds, P = {}, sig) => RT.runTool(RT.byId.medsnorm, { main: { cols: sig ? ['Medication', 'Sig'] : ['Medication'], rows: meds.map((m, i) => (sig ? [m, sig[i]] : [m])) } }, { col: 'Medication', sig: sig ? 'Sig' : '', custom: '', ...P }, {});
const cols = (o) => { const c = o.table.cols; const ix = (n) => c.indexOf(n); return o.table.rows.map((r) => `"${r[0]}"${c.includes('Sig') ? ' + "' + r[1] + '"' : ''} -> ${r[ix('Generic name')] || '(none)'} [${r[ix('Drug class')] || ''}] dose ${r[ix('Dose')]} ${r[ix('Dose unit')]} x${r[ix('Times per day')]} = ${r[ix('Daily dose')]}${r[ix('As needed')] ? ' PRN' : ''}`).join('\n   '); };
const R = {};
{ const S = RT.sampleWorkspace().tables; const o = RT.runTool(RT.byId.medsnorm, { main: S.Medications }, {}, {}); R.sample = o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', '); }
// 1 frequency written as "three/four times daily" read as once a day
R.freqWords = cols(run(['metoprolol 25 mg three times daily', 'gabapentin 300 mg four times daily', 'metoprolol 25 mg TID', 'gabapentin 300 mg every 8 hours', 'warfarin 5 mg every other day', 'aspirin 81 mg three times a day']));
// 2 combination products in the usual order or with a hyphen
R.combos = cols(run(['carbidopa/levodopa 25/100 mg TID', 'carbidopa-levodopa 25/100', 'levodopa/carbidopa 25/100', 'sacubitril-valsartan 24/26 mg BID', 'amlodipine-benazepril 5/10 mg daily']));
// 3 hyphenated brand only matches when it is the whole cell
R.hyphenBrand = cols(run(['Solu-Medrol', 'Solu-Medrol 125 mg IV']));
// 4 text that names a drug without saying it is taken
R.negation = cols(run(['allergic to aspirin', 'warfarin stopped', 'no ASA', 'ASA allergy']));
// 5 liquid: the volume is read as the dose
R.liquid = cols(run(['levetiracetam'], {}, ['10 ml of 100 mg/ml twice daily']));
// 6 strength in the name and a different dose in the sig: the first number wins
R.strengthVsDose = cols(run(['Eliquis 5 mg tablet'], {}, ['take 2.5 mg BID']));
// 7 blank cells counted as "recognised"
{ const o = run(['', '', 'apixaban', 'zzz unknown']); R.blankRecognised = o.report[0].items.map((x) => x[0] + ' ' + x[1]).join(', ') + ' (4 rows: 2 blank, 1 known, 1 unknown)'; }
// 8 your own mapping: the class is also written as the group
R.customGroup = (() => { const o = run(['ASA 81'], { custom: 'ASA 81 = aspirin | Antiplatelet' }); const c = o.table.cols; return o.table.rows[0][c.indexOf('Drug class')] + ' / group: ' + o.table.rows[0][c.indexOf('Drug group')]; })();
// 9 a tablet range takes the higher count
R.tabRange = cols(run(['oxycodone 5 mg take 1-2 tablets every 6 hours as needed']));
// 10 speed
{ const base = ['apixaban 5 mg BID', 'Lipitor 40 mg daily', 'metformin 500 mg twice daily', 'unknown thing', 'Keppra 500 mg q12h']; const meds = []; for (let i = 0; i < 300000; i++) meds.push(base[i % 5] + ' ' + (i % 7)); const t = Date.now(); run(meds); R.speed = (Date.now() - t) + ' ms for 300k rows'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
