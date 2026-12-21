// Tool 20 Sensitivity runner repro checks. Made-up patients only. Run: node 20-sensitivity-runner-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
let s = 3; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const show = (o) => o.table.rows.map((r) => `${r[0]}: n ${r[1]}, est ${r[3]} (${r[4]}-${r[5]})${r[7] ? ' [' + r[7] + ']' : ''}`).join(' | ');
const R = {};
const rows = Array.from({ length: 300 }, (_, i) => { const age = 50 + Math.floor(rnd() * 40), ex = rnd() < 0.4 ? 1 : 0; const mrs = Math.min(6, Math.max(0, Math.round(1 + 0.04 * (age - 50) + ex + 1.5 * (rnd() - 0.5)))); return ['P' + i, ex, age, rnd() < 0.5 ? 'F' : 'M', mrs, mrs >= 3 ? 1 : 0, i % 10 === 0 ? 'Site B' : 'Site A']; });
const tb = T(['ID', 'Statin', 'Age', 'Sex', 'mRS 90 days', 'Poor outcome', 'Site'], rows);
// 1 hand check: main, unadjusted, exclusion and outcome cut-off run
{ const o = RT.runTool(RT.byId.sens, { main: tb }, { out: 'Poor outcome', otype: 'bin', exp: 'Statin', covs: ['Age', 'Sex'], vars: [{ label: 'Unadjusted', kind: 'nocov' }, { label: 'Without Site B', kind: 'excl', col: 'Site', value: 'Site B' }, { label: 'mRS 2 or more', kind: 'ocut', col: 'mRS 90 days', value: '2' }] }, {}); R.basic = show(o); }
// 2 "Yes/No" outcome given an mRS column: any mRS above 0 counts as the event, no warning
{ const o = RT.runTool(RT.byId.sens, { main: tb }, { out: 'mRS 90 days', otype: 'bin', exp: 'Statin', covs: ['Age'] }, {}); const ev = rows.filter((r) => r[4] > 0).length; R.binaryFromScore = show(o) + ' | events ' + o.table.rows[0][2] + ' = patients with mRS above 0 (' + ev + ')'; }
// 3 "Also adjust for" a column that isn't there (typo) runs as the main analysis with no note
{ const o = RT.runTool(RT.byId.sens, { main: tb }, { out: 'Poor outcome', otype: 'bin', exp: 'Statin', covs: ['Age'], vars: [{ label: 'Also adjust for sex (typo)', kind: 'addcov', col: 'Sexx' }] }, {}); R.addcovMissing = show(o); }
// 4 exclusion with a blank value: "Exclude rows where column >= (blank)" removes every row with a number
{ const o = RT.runTool(RT.byId.sens, { main: tb }, { out: 'Poor outcome', otype: 'bin', exp: 'Statin', covs: ['Age'], vars: [{ label: 'Exclude age >= (blank)', kind: 'exclge', col: 'Age', value: '' }] }, {}); R.exclBlank = show(o); }
// 5 exclusion value "1" doesn't remove "1.0"
{ const t2 = T(['ID', 'Statin', 'Age', 'Poor outcome', 'Flag'], rows.map((r, i) => [r[0], r[1], r[2], r[5], i % 5 === 0 ? '1.0' : '0'])); const o = RT.runTool(RT.byId.sens, { main: t2 }, { out: 'Poor outcome', otype: 'bin', exp: 'Statin', covs: ['Age'], vars: [{ label: 'Exclude Flag = 1', kind: 'excl', col: 'Flag', value: '1' }] }, {}); R.exclNumberText = show(o) + '   (60 rows have Flag 1.0)'; }
// 6 pipeline: a setting key typed wrong, or a step number that doesn't exist, reruns unchanged with no note
{ const ws = RT.sampleWorkspace(); const steps = [
    { id: 's1', tool: 'phenotype', inputs: { main: 'Cohort' }, params: { mrn: 'MRN', name: 'HTN', combine: 'any', idx: 'Index Date', before: 365, after: 0, crit: [{ label: 'code', table: 'Diagnoses', col: 'ICD-10 Code', test: 'code', value: 'I10' }] } },
    { id: 's2', tool: 'sens', inputs: { main: '@prev' }, params: { out: 'HTN', otype: 'bin', exp: 'Anticoagulant', covs: [], vars: [{ label: 'before 3650', kind: 'step', step: 1, setting: 'before', value: '3650' }, { label: 'befor 3650 (typo)', kind: 'step', step: 1, setting: 'befor', value: '3650' }, { label: 'step 9 (no such step)', kind: 'step', step: 9, setting: 'before', value: '3650' }] } }];
  const r = RT.runPipeline(ws, steps); const o = r[1]; R.pipelineOverride = o.error ? 'error: ' + o.error : show(o); }
// 7 speed: main + 5 analyses on 100k patients
{ const big = T(tb.cols, Array.from({ length: 100000 }, (_, i) => rows[i % 300])); const t0 = Date.now(); RT.runTool(RT.byId.sens, { main: big }, { out: 'Poor outcome', otype: 'bin', exp: 'Statin', covs: ['Age', 'Sex'], vars: [{ kind: 'nocov' }, { kind: 'excl', col: 'Site', value: 'Site B' }, { kind: 'ocut', col: 'mRS 90 days', value: '2' }, { kind: 'addcov', col: 'Site' }, { kind: 'exclge', col: 'Age', value: '85' }] }, {}); R.speed = (Date.now() - t0) + ' ms for 100k patients, main + 5 analyses'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
