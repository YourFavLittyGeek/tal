/* How many rows each tool can handle. Usage: node --max-old-space-size=4096 fixtures/bench-rows.js <tool> [sizes] [limit seconds]
   Tables are made up: the fixture rows repeated with a new MRN per patient (10 rows per patient for event tables, 1 for cohort tables).
   Prints one JSON line per size: rows of the largest table, seconds, output rows, heap in MB, or the error. */
const RT = require('../core.js'); try { require('../stats.js'); } catch (e) { /* already loaded */ } global.XlsxW = require('../xlsxw.js'); require('../tools-a.js'); require('../tools-b.js'); require('./sample2.js');
const E = require('../engine.js'); const T = RT.sampleWorkspace().tables;
let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const mrn = (k) => String(10000000 + k);
// n rows like table t; per = rows per patient; edit(row, i, cols) changes a copied row
function grow(name, n, per = 1, edit) {
  const t = T[name], jm = t.cols.findIndex((c) => /mrn/i.test(c)), src = t.rows.filter((r) => r[jm] != null && r[jm] !== ''); const rows = new Array(n);
  for (let i = 0; i < n; i++) { const r = src[(i * 7 + (i >> 5)) % src.length].slice(); r[jm] = mrn(Math.floor(i / per)); if (edit) edit(r, i, t.cols); rows[i] = r; }
  return { cols: t.cols.slice(), rows };
}
const col = (t, n) => t.cols.indexOf(n);
const age = (t) => { const j = col(t, 'Age'); for (const r of t.rows) r[j] = 40 + Math.floor(rnd() * 500) / 10; return t; };
const day = (i) => RT.iso(Date.UTC(2015, 0, 1) + ((i * 37) % 3600) * 864e5);
const SY = ['ma', 'ri', 'jo', 'an', 'el', 'ka', 'to', 'be', 'lu', 'sa', 'ne', 'vi', 'ro', 'da', 'mi', 'ch'];
const nm = (k) => { let s = '', x = k * 2654435761 % 4294967296; for (let i = 0; i < 4; i++) { s += SY[x & 15]; x = Math.floor(x / 16); } return s[0].toUpperCase() + s.slice(1); };
const cohort = (n) => age(grow('Cohort', n));
const JOBS = {
  labs: (n) => [{ main: grow('Lab export', n, 20), other: grow('MRI dates', Math.ceil(n / 20)) }, {}],
  merge: (n) => [{ main: cohort(n), other: grow('PHQ-9 survey', n) }, {}],
  diff: (n) => [{ main: cohort(n), other: cohort(n) }, {}],
  tvsplit: (n) => [{ main: cohort(Math.ceil(n / 10)), other: grow('Medications', n, 10) }, { ev: 'ICH at follow-up' }],
  index: (n) => [{ main: grow('Diagnoses', n, 10) }, { terms: 'I61' }],
  lastenc: (n) => [{ main: grow('Encounters', n, 10) }, {}],
  exposure: (n) => [{ main: grow('Stroke events', Math.ceil(n / 10)), other: grow('Medication orders', n, 10), enc: null }, { rules: 'new' }],
  tte: (n) => [{ main: cohort(n), other: grow('Diagnoses', n) }, { edate: 'Diagnosis Date' }],
  pdc: (n) => [{ main: grow('Pharmacy fills', n, 10) }, {}],
  harmonize: (n) => [{ main: cohort(n) }, { cols: ['Smoking status', 'Race'] }],
  logic: (n) => [{ main: cohort(n) }, {}],
  dupes: (n) => { const t = grow('Patient registry', n, 1); t.cols.forEach((c, j) => { if (/first/i.test(c)) t.rows.forEach((r, i) => { r[j] = nm(i + 3); }); else if (/last/i.test(c)) t.rows.forEach((r, i) => { r[j] = nm(i * 13 + 5); }); else if (/^name|full/i.test(c)) t.rows.forEach((r, i) => { r[j] = nm(i + 3) + ' ' + nm(i * 13 + 5); }); else if (/dob|birth/i.test(c)) t.rows.forEach((r, i) => { r[j] = RT.iso(Date.UTC(1930, 0, 1) + ((i * 7919) % 25000) * 864e5); }); }); return [{ main: t }, {}]; },
  medsnorm: (n) => [{ main: grow('Medications', n, 10) }, {}],
  phenotype: (n) => { const D = grow('Diagnoses', n, 10), C = cohort(Math.ceil(n / 10)); return [{ main: C }, { crit: [{ label: 'code', table: 'D', col: 'ICD-10 Code', test: 'code', value: 'I10', n: 1 }], idx: 'Index Date' }, { ws: { tables: { D, C }, order: ['D', 'C'] } }]; },
  comorb: (n) => [{ main: grow('Diagnoses', n, 10), other: cohort(Math.ceil(n / 10)) }, { pidx: 'Index Date' }],
  riskscores: (n) => [{ main: cohort(n) }, { female: 'F, Female', male: 'M, Male' }],
  scales: (n) => [{ main: grow('PHQ-9 survey', n) }, { items: T['PHQ-9 survey'].cols.slice(1, 10), maxMiss: 1 }],
  textmine: (n) => [{ main: grow('MRI reports', n, 2, (r, i, c) => { const j = c.indexOf('Report Text'); r[j] = r[j] + ' Accession ' + i + '.'; }) }, {}],
  testchoose: (n) => [{ main: cohort(n) }, { out: 'Age', grp: 'Anticoagulant' }],
  psm: (n) => [{ main: cohort(n) }, { trt: 'Anticoagulant', covs: ['Age', 'Sex', 'Hypertension', 'Diabetes'] }],
  sens: (n) => [{ main: cohort(n) }, { out: 'ICH at follow-up', exp: 'Anticoagulant', covs: ['Age', 'Hypertension'], vars: [{ label: 'No covariates', kind: 'nocov' }] }],
  redcap: (n) => [{ main: cohort(n) }, {}],
  statsexport: (n) => [{ main: cohort(n) }, {}],
  deid: (n) => [{ main: grow('MRI reports', n, 2, (r, i, c) => { const j = c.indexOf('Report Text'); r[j] = r[j] + ' Accession ' + (1000000 + i) + '.'; }) }, { shift: true, scrub: ['Report Text'] }],
};
const mb = () => Math.round(process.memoryUsage().heapUsed / 1048576);
module.exports = { JOBS, grow, cohort };
if (require.main === module) {
  const id = process.argv[2], sizes = (process.argv[3] || '10000,50000,100000,250000,500000,1000000').split(',').map(Number), lim = +(process.argv[4] || 60);
  let rate = 0;
  for (const n of sizes) {
    if (rate * n > lim * 3) { console.log(JSON.stringify({ id, n, skip: 'over the time limit at the last size' })); break; }
    let out, s = 0; const [inp, par, ctx] = JOBS[id](n); const m0 = mb();
    const t0 = process.hrtime.bigint(); const sec = () => +(Number(process.hrtime.bigint() - t0) / 1e9).toFixed(2);
    try { const o = RT.runTool(RT.byId[id], inp, par, ctx || {}); s = sec(); out = { id, n, s, rowsOut: o.table ? o.table.rows.length : 0, mbIn: m0, mbAfter: mb() }; } catch (e) { s = sec(); out = { id, n, s, error: e.message.slice(0, 160), dateAsk: e.dateAsk ? 1 : undefined }; }
    console.log(JSON.stringify(out)); rate = s / n; if (out.error) break;
  }
}
