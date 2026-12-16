const E = require('./engine.js');
const { makeSample, materialize } = require('./sample.js');
const assert = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
const s = makeSample();
const lab = materialize(s.Labs), anc = materialize(s.Radiology);
const map = E.guessColumns(lab[0], ['mrn', 'lab', 'value', 'unit', 'range', 'date']);
const amap = E.guessColumns(anc[0], ['mrn', 'adate', 'alabel']);
const labs = {};
for (const r of lab.slice(1)) { const n = String(r[map.lab]).trim(); if (!labs[n]) { const a = E.detectAnalyte(n); labs[n] = { include: !!a, analyte: a, out: '' }; } }
for (const cal of [true, false]) for (const multi of ['first', 'each']) {
  const base = { labRows: lab, labHeader: 0, labMap: map, labs, anchorMode: 'sheet', anchorRows: anc, anchorHeader: 0, anchorMap: { mrn: amap.mrn, dates: [{ col: amap.adate, name: 'MRI Date' }] }, multi, before: 0, after: 0, pick: 'nearest', calendar: cal, plausibility: true, dateOrder: 'mdy' };
  const R0 = E.run(base);
  const T = E.windowTester(R0, { maxDays: 400 });
  let bad = 0, n = 0;
  for (const [b, a] of [[0, 0], [7, 7], [30, 30], [90, 0], [0, 90], [90, 90], [180, 30], [365, 365], [45, 10]]) {
    const R = E.run({ ...base, before: b, after: a });
    const t = T.at(b, a);
    for (const p of R.missing.per) { n++; if (t.byLab[p.lab].na !== p.na) { bad++; console.log('  diff', cal, multi, b, a, p.lab, t.byLab[p.lab].na, p.na); } }
    if (t.na !== R.missing.na) bad++;
  }
  assert(!bad, `tester matches a real run at 9 windows (${n} lab checks, calendar=${cal}, multi=${multi})`);
}
const base = { labRows: lab, labHeader: 0, labMap: map, labs, anchorMode: 'sheet', anchorRows: anc, anchorHeader: 0, anchorMap: { mrn: amap.mrn, dates: [{ col: amap.adate, name: 'MRI Date' }] }, multi: 'first', before: 0, after: 0, pick: 'nearest', plausibility: true, dateOrder: 'mdy' };
const R0 = E.run(base); const T = E.windowTester(R0, { maxDays: 365 });
for (const w of [30, 60, 90, 180]) { const r = T.at(w, w); console.log(`  ±${w}: ${r.pct.toFixed(1)}% missing`, Object.entries(r.byLab).map(([l, x]) => l + ' ' + x.pct.toFixed(0)).join(', ')); }
const f = T.find('equal', { overall: 20, labs: {}, use: T.labs });
assert(f.best && T.at(f.best.before, f.best.after).pct <= 20 && T.at(f.best.before - 1, f.best.after - 1).pct > 20, `equal: smallest window with <=20% is ±${f.best && f.best.before}`);
const f2 = T.find('fixB', { overall: 20, labs: {}, use: T.labs }, 90);
assert(!f2.best || (f2.best.before === 90 && T.at(90, f2.best.after).pct <= 20 && (f2.best.after === 0 || T.at(90, f2.best.after - 1).pct > 20)), `fix 90 before: after = ${f2.best && f2.best.after}`);
const f3 = T.find('free', { overall: 20, labs: {}, use: T.labs });
assert(f3.best && f3.best.before + f3.best.after <= 2 * f.best.before, `free: ${f3.best && f3.best.before}/${f3.best && f3.best.after} no wider than equal`);
const lab1 = T.labs[0];
const f4 = T.find('equal', { overall: null, labs: { [lab1]: 0 }, use: [lab1] });
assert(!f4.best && f4.blockers.length === 1 && f4.blockers[0].lab === lab1, `impossible limit: blocked by ${lab1} (${f4.blockers[0] && f4.blockers[0].pct.toFixed(1)}%, none ${f4.blockers[0] && f4.blockers[0].none.toFixed(1)}%)`);
const sub = T.labs.slice(0, 2);
const f5 = T.find('equal', { overall: 30, labs: {}, use: sub });
assert(f5.best && Math.abs(f5.best.pct - T.at(f5.best.before, f5.best.after, sub).pct) < 1e-9, 'overall limit counts only the ticked labs');
// big data speed
const t0 = Date.now(); const T2 = E.windowTester(R0, { maxDays: 730 }); T2.find('free', { overall: 1, labs: {}, use: T2.labs }); console.log('  730-day grid, free search:', Date.now() - t0, 'ms');
