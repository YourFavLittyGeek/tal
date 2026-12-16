// Pipelines saved before Dec 15 (earlier harmonizer and Free-text recoder settings): every way they can run must respect approval,
// and the migration must be non-destructive. Node, no browser. Made-up data only.
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js');
const H = require('./harmon.js'); const C = require('./harmcore.js');
let fails = 0, n = 0; const ok = (c, m) => { n++; console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
const J = (x) => JSON.stringify(x);
const rep = (a, k) => { const o = []; for (let i = 0; i < k; i++) o.push(a[i % a.length]); return o; };
const SMK = rep(['never', 'Never smoker', 'former', 'ex-smoker', 'current', 'Current every day', 'quit 2010', 'unknown', ''], 90);
const RACE = rep(['White', 'Black', 'white', 'Asian', 'Declined', 'Caucasian', 'African American', ''], 90);
const SEX = rep(['F', 'M', 'female', 'Male', 'U'], 90);
const table = () => ({ cols: ['MRN', 'Smoking', 'Race', 'Sex'], rows: SMK.map((s, i) => ['P' + i, s, RACE[i], SEX[i]]) });
const colOf = (t, c) => { const j = t.cols.indexOf(c); return j < 0 ? null : t.rows.map((r) => r[j]); };
const unchanged = (o, T0) => o && o.table && T0.cols.every((c) => J(colOf(o.table, c)) === J(colOf(T0, c))) && o.table.cols.length === T0.cols.length;
const ex = (o, name) => (o && o.extras ? o.extras.find((e) => e.name === name) : null);

// Settings exactly as the earlier tools saved them (made up)
const OLD = {
  'earlier harmonizer, chosen columns': { tool: 'harmonize', params: { cols: ['Smoking', 'Race', 'Sex'], raceStd: '1997', style: 'codes' } },
  'earlier harmonizer, your mapping': { tool: 'harmonize', params: { cols: ['Smoking'], map: [{ col: 'Smoking', from: 'quit 2010', to: 'Former' }], unmatched: 'blank' } },
  'earlier harmonizer, quick replacements': { tool: 'harmonize', params: { custom: 'Race: Caucasian = White\nSex: U =', cols: ['Race', 'Sex'] } },
  'Free-text recoder step': { tool: 'recode', params: { col: 'Race', preset: 'race' } },
  'Free-text recoder, new column': { tool: 'recode', params: { col: 'Smoking', preset: 'smoking', name: 'Smoking group' } },
  'step saved as harmonize-v1': { tool: 'harmonize-v1', params: { cols: ['Sex'], style: 'codes' } },
  'earlier harmonizer, rare values as Other': { tool: 'harmonize', params: { cols: ['Race'], minn: 15, split: true } },
};

console.log('--- 1. no earlier setting runs without approval ---');
for (const [name, s] of Object.entries(OLD)) {
  const T0 = table(); const snap = J(T0);
  let o = null, err = null; try { o = RT.runPipeline({ tables: { T: T0 }, order: ['T'], start: 'T' }, [{ id: 'a', tool: s.tool, params: JSON.parse(J(s.params)), inputs: { main: 'T' } }])[0]; } catch (e) { err = e; }
  ok(!err && o && !o.error && unchanged(o, T0) && J(T0) === snap, `pipeline step "${name}" (${s.tool}): table unchanged, input untouched${o && o.error ? ' | error ' + o.error : ''}`);
  let d = null; try { d = RT.runTool(RT.byId[s.tool], { main: table() }, JSON.parse(J(s.params)), {}); } catch (e) { d = { error: e.message }; }
  ok(d && !d.error && unchanged(d, table()), `the tool "${s.tool}" called on its own with "${name}": table unchanged`);
}
// the sensitivity runner can change one setting of an earlier step; that must not open a way around approval either
{ const ws = { tables: { T: table() }, order: ['T'], start: 'T' }; const steps = [{ id: 'a', tool: 'harmonize', params: { cols: ['Smoking'] }, inputs: { main: 'T' } }];
  const r = RT.runPipeline(ws, steps, 0, null, { step: 0, key: 'preset', value: 'smoking' })[0];
  ok(!r.error && unchanged(r, table()), 'a sensitivity override that turns on an earlier setting does not run it');
  const r2 = RT.runPipeline(ws, steps, 0, null, { step: 0, key: 'recipes', value: 'x' })[0];
  ok(!r2.error && unchanged(r2, table()), 'a sensitivity override of the recipes does not run anything'); }

console.log('--- 2. the migration preview ---');
{ const s = OLD['earlier harmonizer, chosen columns']; const o = RT.runTool(RT.byId.harmonize, { main: table() }, s.params, {});
  const m = o.migration; ok(!!m && J(m.columns.map((c) => c.col).sort()) === J(['Race', 'Sex', 'Smoking']), 'every affected column is listed: ' + (m ? m.columns.map((c) => c.col).join(', ') : 'none'));
  const pv = ex(o, 'Migration preview'); ok(!!pv && pv.table.rows.length > 0 && pv.table.cols.includes('Earlier harmonizer wrote') && pv.table.cols.includes('New proposal'), 'a preview compares what the earlier harmonizer wrote with the new proposal' + (pv ? ` (${pv.table.rows.length} rows)` : ''));
  const lg = ex(o, 'Migration log'); ok(!!lg && lg.table.rows.every((r) => /waiting for approval/i.test(r[lg.table.cols.indexOf('Approval status')])), 'the migration log says each column waits for approval');
  ok(lg && lg.table.cols.includes('Earlier settings fingerprint') && lg.table.cols.includes('Mapping version') && lg.table.cols.includes('Data fingerprint'), 'the log records the earlier settings fingerprint, mapping version and data fingerprint');
  ok(m && m.columns.every((c) => C.stateOf(colOf(table(), c.col), m.recipes[c.col], H.groupColumn(colOf(table(), c.col), { recipe: m.recipes[c.col], colName: c.col }), { col: c.col }).state !== 'current'), 'no migrated recipe arrives approved');
  ok(m && m.recipes.Smoking.origin && m.recipes.Smoking.origin.from === 'earlier harmonizer' && m.recipes.Smoking.origin.settings === m.settingsPrint, 'each migrated recipe records where it came from');
  ok(!o.extras.some((e) => /output/i.test(e.name) && e.table && e.table.cols.length === table().cols.length && J(colOf(e.table, 'Smoking')) !== J(SMK)), 'the earlier result is never offered as a table to use'); }
{ const o = RT.runTool(RT.byId.harmonize, { main: table() }, OLD['earlier harmonizer, your mapping'].params, {}); const r = o.migration && o.migration.recipes.Smoking;
  const g = r && r.groups.find((x) => x.values.includes('quit 2010'));
  ok(g && g.name === 'Former', 'an entry from your own earlier mapping is kept as yours (quit 2010 in Former)');
  ok(o.migration.columns.find((c) => c.col === 'Smoking').flags.some((f) => /blank/i.test(f)), 'an earlier "make unmatched values blank" is flagged for review: ' + J(o.migration.columns[0].flags)); }
{ const o = RT.runTool(RT.byId.harmonize, { main: table() }, OLD['earlier harmonizer, rare values as Other'].params, {}); const fl = o.migration.columns.find((c) => c.col === 'Race').flags;
  ok(fl.some((f) => /Other/.test(f)) && fl.some((f) => /yes\/no|0\/1/i.test(f)), 'settings with no safe equivalent are flagged for manual review: ' + J(fl)); }
{ const o = RT.runTool(RT.byId.harmonize, { main: table() }, OLD['earlier harmonizer, chosen columns'].params, {}); const r = o.migration.recipes.Sex;
  ok(r.output === 'code' && r.groups.find((g) => g.name === 'Female').code === '1' && r.groups.find((g) => g.name === 'Male').code === '0', 'earlier 1/0 codes for sex are carried over as codes, waiting for approval');
  ok(!o.migration.recipes.Race.groups.some((g) => !g.missing && /^(declined|unknown|not stated)$/i.test(g.name)), 'an earlier "Unknown" or "Declined" category is not turned into an ordinary category'); }

console.log('--- 3. approving a migrated column ---');
{ const s = OLD['earlier harmonizer, chosen columns']; const P0 = JSON.parse(J(s.params)); const o = RT.runTool(RT.byId.harmonize, { main: table() }, P0, {});
  const m = o.migration; const cells = colOf(table(), 'Smoking');
  // what the interface does on the first edit: keep every earlier setting, add the migrated recipes and the migration record
  const P1 = { ...P0, recipes: JSON.parse(J(m.recipes)), migration: { ...m.record, at: '2026-12-16T02:00:00.000Z' } };
  const conf = C.confirmAll(P1.recipes.Smoking, cells, { col: 'Smoking', fuzzy: 'normal', num9: false });
  const ap = C.approve(conf, cells, { col: 'Smoking', fuzzy: 'normal', num9: false, at: '2026-12-16T02:01:00.000Z' });
  ok(ap.ok, 'a migrated column can be confirmed and approved' + (ap.ok ? '' : ': ' + J(ap.errors)));
  P1.recipes.Smoking = ap.recipe;
  const o2 = RT.runTool(RT.byId.harmonize, { main: table() }, P1, {});
  const tl = ex(o2, 'Transformation log').table.rows; const st = Object.fromEntries(tl.map((r) => [r[0], r[2]]));
  ok(st.Smoking === 'Yes' && st.Race === 'No' && st.Sex === 'No', 'only the approved column runs: ' + J(st));
  ok(J(colOf(o2.table, 'Race')) === J(RACE) && J(colOf(o2.table, 'Sex')) === J(SEX), 'the columns not yet approved are unchanged');
  ok(['cols', 'raceStd', 'style'].every((k) => J(P1[k]) === J(P0[k])), 'the earlier settings are kept in the step, untouched');
  const lg = ex(o2, 'Migration log'); const row = lg && lg.table.rows.find((r) => r[0] === 'Smoking');
  ok(row && /approved/i.test(row[lg.table.cols.indexOf('Approval status')]) && row.includes(ap.recipe.approval.version) && row.includes('2026-12-16T02:00:00.000Z'), 'the migration log shows the approval, version and migration time: ' + J(row)); }

console.log('--- 4. new pipelines still work ---');
{ const cells = colOf(table(), 'Smoking'); const OPT = { col: 'Smoking', fuzzy: 'normal', num9: false };
  const a = C.approve(C.confirmAll({ src: 'auto' }, cells, OPT), cells, OPT);
  const o = RT.runPipeline({ tables: { T: table() }, order: ['T'], start: 'T' }, [{ id: 'a', tool: 'harmonize', params: { cols: ['Smoking'], recipes: { Smoking: a.recipe } }, inputs: { main: 'T' } }])[0];
  ok(!o.error && J(colOf(o.table, 'Smoking')) !== J(cells) && !o.migration && !ex(o, 'Migration log'), 'a new approved step runs as before, with no migration'); }

console.log(`${n - fails} of ${n} checks passed, ${fails} failed`);
process.exitCode = fails ? 1 : 0;
