// TAL quantiles against an independent reference (NumPy and Python statistics, see t_quant_ref.py). Made-up numbers only.
// Also checks the cut rules: missing values left out, duplicate cuts dropped and counted, a value on a cut goes up.
const H = require('./harmon.js');
const ref = require('./quant_ref.json');
let fails = 0, n = 0; const ok = (c, m) => { n++; console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
const close = (a, b) => a != null && b != null && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
for (const c of ref.cases) {
  const got = c.ps.map((p) => H.wquantile(c.pairs, p));
  const good = got.every((g, i) => close(g, c.numpy[i]));
  ok(good, `${c.name} (n=${c.n}) vs NumPy: TAL ${got.map((x) => +x.toFixed(6)).join(', ')} | ref ${c.numpy.map((x) => +x.toFixed(6)).join(', ')}`);
  if (c.statistics) ok(got.every((g, i) => close(g, c.statistics[i])), `${c.name} vs statistics.quantiles inclusive`);
}
// the same numbers given one by one give the same answer as counts
const flat = []; for (const [v, k] of ref.cases[4].pairs) for (let i = 0; i < k; i++) flat.push(v);
ok(close(H.wquantile(H.asPairs(flat), 0.5, true), ref.cases[4].numpy[1]), 'a plain list gives the same median as value-count pairs (5005 rows)');
// missing and non-numbers are left out
ok(H.asPairs([1, NaN, 2, null, undefined, 3, Infinity]).length === 3, 'missing and non-finite values are left out of the quantiles');
// cut rules
const sc = H.suggestCuts([1, 1, 1, 1, 1, 1, 2, 3], 'quarters');
console.log('  quarters on mostly 1s:', JSON.stringify(sc));
ok(sc && Array.isArray(sc.cuts) && new Set(sc.cuts).size === sc.cuts.length && !sc.cuts.includes(1) && (sc.collapsed || 0) >= 1, 'duplicate cuts and a cut at the lowest value are dropped and counted');
const const5 = H.suggestCuts([4, 4, 4, 4], 'median');
console.log('  median on a constant column:', JSON.stringify(const5));
ok(const5 && const5.cuts.length === 0, 'a constant column gives no cut');
// a value equal to a cut goes to the upper range
const g = H.groupColumn(['10', '20', '30', '20', '40'], { colName: 'X', recipe: { type: 'numbers', cuts: [20], groups: [] } });
const up = g.groups.find((x) => x.values.some((v) => v[0] === '20'));
console.log('  ranges:', g.groups.map((x) => `${x.name}(${x.n})`).join(' '));
ok(up && up.lo === 20, 'a value equal to a cut goes to the upper range (lower-closed ranges): ' + (up && up.name));
console.log(`${n - fails} of ${n} checks passed, ${fails} failed`);
process.exitCode = fails ? 1 : 0;
