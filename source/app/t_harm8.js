// Harmonizer defect reproduction and engine checks (node, made-up data only).
// Written before the fixes: run it on the audited build to see the defects, and on the new build to see them fixed.
//   node t_harm8.js
const RT = require('./core.js'); require('./tools-a.js'); const HM = require('./harmon.js');
let Core = null; try { Core = require('./harmcore.js'); } catch (e) { /* not in the audited build */ }
let fails = 0, n = 0; const ok = (c, m) => { n++; console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
const tool = RT.byId.harmonize;
const deep = (x) => JSON.parse(JSON.stringify(x));
const colOf = (t, name) => { const j = t.cols.indexOf(name); return t.rows.map((r) => r[j]); };
const blockOf = (out, col) => { const g = (out.report || []).find((b) => b.type === 'groups'); return g ? g.cols.find((c) => c.col === col) : null; };
const approveIn = (cells, recipe, col, extra = {}) => { if (!Core) return recipe; const r = Core.approve(recipe, cells, { col, ...extra }); return r.ok ? r.recipe : recipe; };

// made-up smoking column
const SMK = ['current smoker', 'never', 'Never', 'former', 'Current', 'never ', 'Former', 'never', '', 'unknown'];
const T1 = { cols: ['ID', 'Smoking'], rows: SMK.map((v, i) => ['P' + i, v]) };
const cells1 = colOf(T1, 'Smoking');

console.log('-- A. approval gates execution');
{
  const before = deep(T1);
  const out = tool.run({ main: T1 }, { cols: ['Smoking'] });
  ok(JSON.stringify(T1) === JSON.stringify(before), 'A1 the source table is not modified by a run');
  ok(JSON.stringify(colOf(out.table, 'Smoking')) === JSON.stringify(cells1), 'A2 a column with no approval is left unchanged in the result');
  const legacy = { groups: [{ name: 'Current', values: ['current smoker', 'Current'] }, { name: 'Never', values: ['never', 'Never', 'never'] }, { name: 'Former', values: ['former', 'Former'] }], output: 'name', approved: true };
  const out2 = tool.run({ main: T1 }, { cols: ['Smoking'], recipes: { Smoking: legacy } });
  ok(JSON.stringify(colOf(out2.table, 'Smoking')) === JSON.stringify(cells1), 'A3 an old "approved: true" flag without an approval record does not execute');
  ok(!!Core, 'A4 the engine has an approval controller');
  if (Core) {
    const res0 = tool.run({ main: T1 }, { cols: ['Smoking'] });
    const R = HM.recipeFrom({ ...blockOf(res0, 'Smoking'), recipe: null });
    // confirm every suggestion, then approve
    const pinned = Core.confirmAll(R, cells1, { col: 'Smoking' });
    const ap = Core.approve(pinned, cells1, { col: 'Smoking' });
    ok(ap.ok, 'A5 a complete, valid mapping can be approved' + (ap.ok ? '' : ': ' + (ap.errors || []).map((e) => e.msg).join('; ')));
    const out3 = tool.run({ main: T1 }, { cols: ['Smoking'], recipes: { Smoking: ap.recipe } });
    const got = colOf(out3.table, 'Smoking');
    ok(got[0] === 'Current' && got[1] === 'Never' && got[5] === 'Never', 'A6 an approved mapping executes');
    const pre = Core.preview(cells1, ap.recipe, { col: 'Smoking' });
    ok(JSON.stringify(pre.vals) === JSON.stringify(got), 'A7 execution writes exactly what the approved mapping previewed');
    const edited = deep(ap.recipe); edited.groups[0].name = 'Smoker now';
    const out4 = tool.run({ main: T1 }, { cols: ['Smoking'], recipes: { Smoking: edited } });
    ok(JSON.stringify(colOf(out4.table, 'Smoking')) === JSON.stringify(cells1), 'A8 an edit after approval stops execution (approval is stale)');
    ok(Core.approvalState(edited, cells1, { col: 'Smoking' }).state === 'edited', 'A9 the engine reports the approval as stale after an edit');
    const T2 = { cols: ['ID', 'Smoking'], rows: [['Q1', 'never'], ['Q2', 'quit 2001'], ['Q3', 'Current']] };
    const out5 = tool.run({ main: T2 }, { cols: ['Smoking'], recipes: { Smoking: ap.recipe } });
    ok(JSON.stringify(colOf(out5.table, 'Smoking')) === JSON.stringify(colOf(T2, 'Smoking')), 'A10 an approval does not carry over to a different table with the same column name');
    ok(Core.approvalState(ap.recipe, colOf(T2, 'Smoking'), { col: 'Smoking' }).state === 'otherdata', 'A11 the engine reports other data');
    let threw = false; try { Core.execute(cells1, edited, { col: 'Smoking' }); } catch (e) { threw = true; }
    const ex = Core.execute(cells1, edited, { col: 'Smoking' });
    ok(!threw && ex.ok === false && !ex.vals, 'A12 the engine itself refuses to execute a stale approval (no output values)');
    const ex2 = Core.execute(cells1, ap.recipe, { col: 'Smoking', fuzzy: 'loose' });
    ok(ex2.ok === false, 'A13 changing a grouping setting after approval stops execution');
  }
}

console.log('-- B. quantiles');
{
  const cells = []; const add = (v, k) => { for (let i = 0; i < k; i++) cells.push(String(v)); };
  add(1, 3000); add(2, 1); add(3, 1); add(4, 1); add(5, 2500);
  // independent reference: every observation, sorted, R type 7 (linear between order statistics)
  const ref = (xs, p) => { const s = xs.map(Number).sort((a, b) => a - b); const h = (s.length - 1) * p; const lo = Math.floor(h); return s[lo] + (h - lo) * (s[Math.min(lo + 1, s.length - 1)] - s[lo]); };
  const want = [...new Set([0.25, 0.5, 0.75].map((p) => ref(cells, p)))].filter((c) => c > 1 && c <= 5);
  const res = HM.groupColumn(cells, { recipe: { type: 'numbers', binPreset: 'quarters', groups: [] }, colName: 'x' });
  ok(JSON.stringify(res.cuts) === JSON.stringify(want), `B1 quarter cuts use every row: got ${JSON.stringify(res.cuts)}, reference ${JSON.stringify(want)}`);
  const big = []; for (let i = 1; i <= 150000; i++) big.push(String(i));
  const res2 = HM.groupColumn(big, { recipe: { type: 'numbers', binPreset: 'quarters', groups: [] }, colName: 'x' });
  ok(res2.range && res2.range[0] === 1 && res2.range[1] === 150000, `B2 the range covers every row: got ${JSON.stringify(res2.range)}`);
  ok(Core && typeof Core.wquantile === 'function', 'B3 the engine has a weighted quantile function');
}

console.log('-- C. coded output');
{
  const rec = { groups: [{ name: 'Current', code: '1', values: ['current smoker', 'Current'] }, { name: 'Never', values: ['never', 'Never', 'never'] }, { name: 'Former', code: '3', values: ['former', 'Former'] }], output: 'code' };
  const R = approveIn(cells1, rec, 'Smoking');
  const out = tool.run({ main: T1 }, { cols: ['Smoking'], recipes: { Smoking: R } });
  const vals = colOf(out.table, 'Smoking').filter((v) => v != null);
  const types = new Set(vals.map((v) => typeof v));
  ok(!(types.has('number') && types.has('string')), 'C1 a code column never mixes numbers and words: ' + JSON.stringify(vals.slice(0, 6)));
  const b = blockOf(out, 'Smoking');
  ok(!!(b && b.validation && b.validation.errors.some((e) => e.id === 'nocode')), 'C2 a category with no code is a blocking validation error');
  const rec2 = { src: 'mine', groups: [{ name: 'Smoker', values: ['current smoker', 'Current'] }, { name: 'Non-smoker', values: ['never', 'Never'] }], output: 'name' };
  const R2 = approveIn(cells1, rec2, 'Smoking');
  const out2 = tool.run({ main: T1 }, { cols: ['Smoking'], recipes: { Smoking: R2 } });
  const v2 = colOf(out2.table, 'Smoking');
  const changed = v2.some((v, i) => v !== cells1[i]);
  ok(!changed || v2.every((v) => v == null || v === 'Smoker' || v === 'Non-smoker'), 'C3 unsorted entries are never written as typed next to categories');
  const b2 = blockOf(out2, 'Smoking');
  ok(!!(b2 && b2.validation && b2.validation.errors.some((e) => e.id === 'unsorted')), 'C4 unsorted entries block approval until a decision is made');
}

console.log('-- D. matching levels');
{
  const res = HM.groupColumn(['not current', 'current not', 'not current', 'Yes'], { colName: 'x', recipe: null });
  const all = res.groups.flatMap((g) => g.values.map((v) => [v[0], v[2], g.name]));
  const wo = all.find((x) => x[0] === 'current not');
  ok(!!wo && wo[1] === 'wordorder', 'D1 a match that only reorders words is a suggestion, not "same words": ' + JSON.stringify(wo));
  const yn = HM.groupColumn(['present', 'Yes', 'absent', 'No', 'yes'], { colName: 'Diabetes', recipe: { src: 'yesno', groups: [] } });
  const y = yn.groups.flatMap((g) => g.values).find((v) => v[0] === 'present');
  ok(!!y && HM.CHECK_HOWS.has(y[2]), 'D2 a ready-made list match needs confirmation: ' + JSON.stringify(y));
}

console.log('-- E. missing values');
{
  const res = HM.groupColumn(['Yes', 'No', '', '   ', 'N/A', 'not applicable', 'refused', 'not assessed', 'unknown', 'Yes'], { colName: 'x', recipe: null });
  const miss = res.groups.filter((g) => g.missing).map((g) => `${g.mtype}:${g.n}`);
  ok(res.missSplit === true, 'E1 missing kinds are kept apart by default for a new column');
  ok(['blank:1', 'space:1', 'na:1', 'notappl:1', 'declined:1', 'notassess:1', 'unknown:1'].every((x) => miss.includes(x)), 'E2 empty, spaces only, N/A, not applicable, refused, not assessed and unknown stay apart: ' + miss.join(' '));
}

console.log('-- F. whole numbers');
{
  const res = HM.groupColumn(['0', '1', '2', '3', '1', '2', '0'], { colName: 'Children', recipe: null });
  ok(res.kind === 'keep' && !!res.typeAdvice, 'F1 a few whole numbers are not assumed to be categories; TAL recommends and asks: ' + res.kind);
}

console.log('-- G. several answers');
{
  const cells = ['White; Asian', 'White; Martian', 'Asian', 'White; White', 'White;;Asian', ''];
  const res = HM.groupColumn(cells, { colName: 'Race', recipe: { type: 'multi', seps: [';'], src: 'mine', groups: [{ name: 'White', values: ['White'] }, { name: 'Asian', values: ['Asian'] }] } });
  ok(res.multiPartial === 'cell' && res.partialCells === 1, 'G1 a cell with a known and an unknown part is counted and has an explicit policy: ' + res.partialCells);
}

console.log('-- H. race and ethnicity');
{
  const res = HM.groupColumn(['Nigerian', 'Irish', 'Chinese', 'Black', 'White', 'Asian'], { colName: 'Race', recipe: { src: 'race-1997', groups: [] } });
  const pile = res.groups.find((g) => g.unsorted);
  const inPile = pile ? pile.values.map((v) => v[0]) : [];
  ok(['Nigerian', 'Irish', 'Chinese'].every((x) => inPile.includes(x)), 'H1 nationality is never turned into a race: not sorted = ' + inPile.join(', '));
}

console.log('-- T. test files');
{
  const fs = require('fs');
  const bad = ['t_harm3.js', 't_harm5.js', 't_harm6.js', 't_harm7.js'].filter((f) => { const s = fs.readFileSync(f, 'utf8'); return /ok\(true\b/.test(s) || /\|\|\s*true\s*,/.test(s); });
  ok(!bad.length, 'T1 no assertion that cannot fail: ' + (bad.join(', ') || 'none'));
}

console.log(`${n - fails} of ${n} checks passed, ${fails} failed`);
process.exitCode = fails ? 1 : 0;
