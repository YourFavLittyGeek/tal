// Tool 25 Number consistency checker repro checks. Made-up text only. Run: node 25-number-checker-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js'));
const chk = (s) => RT.checkNumbers(s).out.map((r) => `${r[1]}: ${r[2]}`);
const R = {};
const cases = {
  ok_nN: '45/120 (37.5%) and 45 of 120 (38%) had hypertension; 1,234/2,000 (61.7%) were women.',
  bad_nN: '45/120 (36%) had diabetes.',
  ok_ci: 'Anticoagulation was associated with ICH (HR 0.75, 95% CI 0.60-0.94; p = 0.01).',
  bad_ci_outside: 'The adjusted OR was 2.5 (95% CI 1.1 to 2.2).',
  bad_ci_p: 'The OR was 1.8 (95% CI 1.2-2.7), p = 0.08.',
  p_strict_mismatch: 'HR 0.75 (95% CI 0.60-0.94), p < 0.001.',
  // missed: n (x%) with the total given as N = elsewhere
  n_pct_with_N: 'Of all patients (N = 200), 45 (37.5%) had atrial fibrillation.',
  // missed: x% (n/N) order
  pct_first: 'Atrial fibrillation was present in 37.5% (45/200).',
  // false alarm: English "or" read as an odds ratio
  or_word: 'Patients took aspirin or clopidogrel 75 mg (range 100 to 325 mg in the other arm).',
  // false alarm: a relative increase over 100%
  over100: 'Admissions rose by 150% over the decade.',
  // missed: mean difference outside its CI (only ratios are checked)
  md: 'The mean difference was -2.1 (95% CI -1.5 to -0.4).',
  // same measure, different numbers
  consistency: 'Median NIHSS was 8 at admission. In the results, median NIHSS was 9.',
};
for (const [k, s] of Object.entries(cases)) R[k] = (chk(s).join(' || ') || '(nothing flagged)') + '\n      text: ' + s;
{ const src = require('fs').readFileSync(path.join(D, 'tools-b.js'), 'utf8'); R.maxNUsed = 'maxN is computed and returned; uses of ".maxN" in the app: ' + (src.match(/\.maxN|\{ out, maxN \}|maxN\b/g) || []).length + ' mentions, all in checkNumbers itself'; }
{ const big = Array.from({ length: 4000 }, (_, i) => `Group ${i}: ${i % 50}/${50} (${((i % 50) / 50 * 100).toFixed(1)}%), OR 1.${i % 9 + 1} (95% CI 1.0${i % 9}-2.${i % 9}), p = 0.0${i % 9 + 1}.`).join(' '); const t0 = Date.now(); const n = RT.checkNumbers(big).out.length; R.speed = `${(big.length / 1000).toFixed(0)}k characters in ${Date.now() - t0} ms (${n} items)`; }
for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
