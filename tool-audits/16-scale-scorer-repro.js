// Tool 16 Scale scorer repro checks. Made-up answers only. Run: node 16-scale-scorer-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
const run = (t, P) => { const o = RT.runTool(RT.byId.scales, { main: t }, P, {}); const c = o.table.cols; const k = c.length; return o.table.rows.map((r) => `${r[0]}: total ${r[k - 4 + (P.scale === 'custom' ? 1 : 0)]}${P.scale !== 'custom' ? ' (' + r[k - 3] + ')' : ''}, flags "${r[k - 1]}"`).join('; ') + ' | ' + o.report[0].items.map((x) => x.join(' ')).join(', '); };
const R = {};
{ const S = RT.sampleWorkspace().tables; const name = Object.keys(S).find((n) => /phq/i.test(n)); const t = S[name]; const items = t.cols.filter((c) => /^(item|q|phq)[\s_-]*\d+$/i.test(c));
  const o = RT.runTool(RT.byId.scales, { main: t }, { scale: 'phq9', items }, {}); R.sample = name + ' | ' + o.report[0].items.map((x) => x.join(' ')).join(', '); }
const phq = (rows) => T(['ID', ...Array.from({ length: 9 }, (_, i) => 'Q' + (i + 1))], rows);
const Q = Array.from({ length: 9 }, (_, i) => 'Q' + (i + 1));
// 1 hand check PHQ-9 total and item-9 flag
R.handCheck = run(phq([['P1', 3, 3, 3, 3, 3, 3, 3, 3, 1], ['P2', 0, 0, 0, 0, 0, 0, 0, 0, 0]]), { scale: 'phq9', items: Q }) + '   (expected 25 Severe + flag; 0 Minimal)';
// 2 values that are inside the range but not allowed: 1.5 on PHQ-9, 7 on Barthel
R.nonInteger = run(phq([['P1', 1.5, 0, 0, 0, 0, 0, 0, 0, 0]]), { scale: 'phq9', items: Q });
{ const B = ['Feeding', 'Bathing', 'Grooming', 'Dressing', 'Bowels', 'Bladder', 'Toilet', 'Transfers', 'Mobility', 'Stairs']; R.barthel7 = run(T(['ID', ...B], [['P1', 7, 5, 5, 10, 10, 10, 10, 15, 15, 10]]), { scale: 'barthel', items: B }) + '   (Barthel feeding only takes 0, 5 or 10)'; }
// 3 NIHSS with one untestable item and 1 missing allowed: total is prorated up
{ const N = Array.from({ length: 15 }, (_, i) => 'NIHSS ' + (i + 1)); const row = ['P1', 1, 0, 0, 0, 0, 1, 4, 0, 4, 0, 'UN', 0, 0, 0, 0];
  R.nihssProrate = run(T(['ID', ...N], [row]), { scale: 'nihss', items: N, maxMiss: 1 }) + '   (items sum to 10 with ataxia UN; prorated to 11)'; }
// 4 item order follows the ticked columns: an export sorted as 1,10,11,...,2,3 puts items under the wrong ranges
{ const N = Array.from({ length: 15 }, (_, i) => 'NIHSS ' + (i + 1)); const sorted = [...N].sort(); const vals = { 'NIHSS 1': 0, 'NIHSS 2': 0, 'NIHSS 3': 0, 'NIHSS 4': 0, 'NIHSS 5': 0, 'NIHSS 6': 0, 'NIHSS 7': 4, 'NIHSS 8': 4, 'NIHSS 9': 4, 'NIHSS 10': 4, 'NIHSS 11': 0, 'NIHSS 12': 0, 'NIHSS 13': 0, 'NIHSS 14': 0, 'NIHSS 15': 0 };
  R.order = 'ticked as ' + sorted.slice(0, 4).join(', ') + '... -> ' + run(T(['ID', ...sorted], [['P1', ...sorted.map((c) => vals[c])]]), { scale: 'nihss', items: sorted }) + '   (true total 16, all values valid)'; }
// 5 reverse items written as a range are ignored without a message
R.revRange = run(T(['ID', 'A', 'B', 'C'], [['P1', 0, 0, 0]]), { scale: 'custom', items: ['A', 'B', 'C'], min: 0, max: 4, rev: '1-3' }) + '   (reverse 1-3 asked; reversed total would be 12)';
// 6 own scale with highest value left blank: every answer above 0 is out of range
R.customBlankMax = run(T(['ID', 'A', 'B'], [['P1', 2, 3]]), { scale: 'custom', items: ['A', 'B'], min: 0, max: '' });
// 7 MoCA education point: blank education gets no point and no flag
{ const M = ['V', 'N', 'A', 'L', 'Ab', 'R', 'O']; R.mocaEdu = run(T(['ID', ...M, 'Education years'], [['P1', 5, 3, 6, 3, 2, 3, 3, 12], ['P2', 5, 3, 6, 3, 2, 3, 3, '']]), { scale: 'moca', items: M, edu: 'Education years' }) + '   (both 25; P1 12 years gets +1)'; }
// 8 speed
{ const n = 300000; const t = phq(Array.from({ length: n }, (_, i) => ['P' + i, ...Array.from({ length: 9 }, (_, k) => (i + k) % 4)])); const t0 = Date.now(); RT.runTool(RT.byId.scales, { main: t }, { scale: 'phq9', items: Q }, {}); R.speed = (Date.now() - t0) + ' ms for 300k PHQ-9 rows'; }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
