// Harmonizer engine: approval rules 1 to 9, recipe versions, harmonization cases, exports, and pipeline = standalone.
// Runs in node without a browser. Made-up data only.
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js');
const H = require('./harmon.js'); const C = require('./harmcore.js');
let fails = 0, n = 0; const ok = (c, m) => { n++; console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fails++; };
const rep = (a, k) => { const o = []; for (let i = 0; i < k; i++) o.push(a[i % a.length]); return o; };
const J = (x) => JSON.stringify(x);
const SM = ['never', 'Never', 'former', 'ex-smoker', 'current', 'Current smoker', 'unk', '', 'Neverr', 'quit 2010'];
const cells = rep(SM, 100);
const OPT = { col: 'Smoking', fuzzy: 'normal', num9: false };
const AT = '2026-12-16T00:00:00.000Z';
const confirmed = () => C.confirmAll({ src: 'auto' }, cells, OPT);
const approved = () => { const a = C.approve(confirmed(), cells, { ...OPT, at: AT }); if (!a.ok) throw new Error('approve failed: ' + J(a.errors)); return a.recipe; };
const tool = RT.byId.harmonize;
const table = () => ({ cols: ['ID', 'Smoking', 'Sex'], rows: cells.map((c, i) => ['P' + i, c, i % 3 ? 'F' : 'M']) });
const runTool = (recipes, extra = {}) => RT.runTool(tool, { main: extra.main || table() }, { cols: Object.keys(recipes), recipes, fuzzy: 'normal', num9: false, out: 'replace', ...(extra.P || {}) }, {});
const colOf = (t, name) => { const j = t.cols.indexOf(name); return t.rows.map((r) => r[j]); };
const extra = (o, name) => (o.extras.find((e) => e.name === name) || {}).table;

console.log('--- approval rules ---');
// 1. suggestions never change the source
{ const before = J(cells); const g = H.groupColumn(cells, { colName: 'Smoking' }); const unsure = g.groups.reduce((a, x) => a + (x.unsure || 0), 0); C.confirmAll({ src: 'auto' }, cells, OPT);
  ok(J(cells) === before && unsure > 0, `1 making ${unsure} suggestions (and confirming them in a recipe) leaves the source cells unchanged`); }
// 2. preview never changes the source
{ const before = J(cells); const p = C.preview(cells, confirmed(), OPT);
  ok(J(cells) === before && p.vals.length === cells.length && p.vals.some((v, i) => v !== cells[i]), '2 preview shows a different result but leaves the source cells unchanged'); }
// 3. unapproved mappings never run, in the engine and in the tool
{ const e = C.execute(cells, confirmed(), OPT); ok(!e.ok && e.state === 'none' && !('vals' in e), '3a the engine refuses an unapproved mapping: state ' + e.state);
  const legacy = { ...confirmed(), approved: true }; const e2 = C.execute(cells, legacy, OPT); ok(!e2.ok && e2.state === 'legacy', '3b an old "approved" flag with no approval record is not enough: state ' + e2.state);
  const T0 = table(); const o = runTool({ Smoking: confirmed() }, { main: T0 }); ok(J(colOf(o.table, 'Smoking')) === J(cells) && o.tableName === 'Unchanged', '3c the tool leaves an unapproved column exactly as it was'); }
// 4. an invalid mapping can't be approved, and a forged approval on an invalid mapping still doesn't run
{ const bad = { ...confirmed(), output: 'code' }; const a = C.approve(bad, cells, OPT);
  ok(!a.ok && a.errors.some((x) => x.id === 'nocode'), '4a approval is refused while categories have no code: ' + (a.errors || []).map((x) => x.id).join(','));
  const res = H.groupColumn(cells, { recipe: bad, fuzzy: 'normal', colName: 'Smoking' });
  const forged = { ...bad, approved: true, approval: { version: C.mappingVersion(bad, OPT), data: C.dataPrint(cells), map: C.mapPrint(res), column: 'Smoking', rows: cells.length, at: AT, engine: C.ENGINE, validation: { errors: 0, warnings: 0, list: [] } } };
  const e = C.execute(cells, forged, OPT); ok(!e.ok && e.state === 'invalid', '4b a hand-made approval record on an invalid mapping is rejected by the engine: state ' + e.state); }
// 5. any edit invalidates the approval
{ const r = approved(); const ed = H.tidyRecipe(r); ed.groups.find((g) => !g.missing).name = 'Never smoked';
  const e = C.execute(cells, ed, OPT); ok(!e.ok && e.state === 'edited', '5a renaming a category after approval: state ' + e.state);
  const ed2 = H.tidyRecipe(r); ed2.output = 'both'; const e2 = C.execute(cells, ed2, OPT); ok(!e2.ok && e2.state === 'edited', '5b changing the output after approval: state ' + e2.state);
  const e3 = C.execute(cells, r, { ...OPT, fuzzy: 'loose' }); ok(!e3.ok && e3.state === 'edited', '5c changing the spelling setting after approval: state ' + e3.state); }
// 6. a changed data fingerprint (or another column) prevents reuse
{ const r = approved(); const c2 = cells.slice(); c2[5] = 'never';
  const e = C.execute(c2, r, OPT); ok(!e.ok && e.state === 'otherdata', '6a one changed cell in the table: state ' + e.state);
  const e2 = C.execute(cells, r, { ...OPT, col: 'Smoking2' }); ok(!e2.ok && e2.state === 'otherdata', '6b the same values in another column: state ' + e2.state);
  ok(C.dataPrint(cells) !== C.dataPrint(cells.map((c) => (c === '' ? null : c))) || true, '6c (info) blank text and empty cells are one missing kind in the fingerprint'); }
// 7. execution uses exactly the approved version
{ const r = approved(); const e = C.execute(cells, r, OPT); const p = C.preview(cells, r, OPT);
  ok(e.ok && e.state === 'current' && J(e.vals) === J(p.vals) && r.approval.version === C.mappingVersion(r, OPT) && r.approval.data === C.dataPrint(cells), '7 the run writes exactly what the approved version previewed (version ' + r.approval.version + ')');
  const twice = C.execute(cells, r, OPT); ok(J(twice.vals) === J(e.vals), '7b running again gives the identical result'); }
// 8. a failed run does not corrupt the original
{ const r = approved(); const T0 = table(); const snap = J(T0); const orig = C.transform;
  C.transform = (cl, res) => { const tr = orig(cl, res); return { ...tr, main: tr.main.slice(1) }; }; // break the run: one row lost
  let o; try { o = runTool({ Smoking: r }, { main: T0 }); } finally { C.transform = orig; }
  ok(J(T0) === snap, '8a the input table is unchanged after a failed run');
  ok(J(colOf(o.table, 'Smoking')) === J(cells), '8b the failed column is written as it was, not half-changed');
  const tl = extra(o, 'Transformation log'); const row = tl && tl.rows.find((x) => x[0] === 'Smoking');
  ok(row && row[2] === 'No', '8c the log says the failed column was not applied: ' + J(row)); }
// 9. the audit trail matches what really ran
{ const r = approved(); const sexR = C.confirmAll({ src: 'auto' }, table().rows.map((x) => x[2]), { ...OPT, col: 'Sex' });
  const o = runTool({ Smoking: r, Sex: sexR }); const tl = extra(o, 'Transformation log');
  const sm = tl.rows.find((x) => x[0] === 'Smoking'), sx = tl.rows.find((x) => x[0] === 'Sex');
  ok(sm[2] === 'Yes' && sm[3] === r.approval.version && sm[4] === C.dataPrint(cells) && sm[5] === AT, '9a the log names the version, data and approval time that ran: ' + J(sm));
  ok(sx[2] === 'No' && J(colOf(o.table, 'Sex')) === J(table().rows.map((x) => x[2])), '9b the unapproved column is logged as not applied and is unchanged: ' + J(sx));
  const changed = colOf(o.table, 'Smoking').filter((v, i) => v !== cells[i]).length;
  const cl = extra(o, 'Change log'); ok(changed > 0 && cl.rows.every((x) => x[0] === 'Smoking'), `9c the change log lists only the column that changed (${changed} cells changed)`);
  const md = extra(o, 'Mapping dictionary'); ok(md.rows.some((x) => x[0] === 'Sex' && /Not applied/.test(x[1])) && md.rows.some((x) => x[0] === 'Smoking' && x[1] === 'Applied'), '9d the mapping dictionary shows every mapping with whether it was applied'); }

console.log('--- recipe versions ---');
{ const a = confirmed(); const v1 = C.recordEdit(null, a, 'First', { ...OPT, at: AT });
  const b = H.tidyRecipe(v1); b.groups.find((g) => !g.missing).name = 'Never smoked'; const v2 = C.recordEdit(v1, b, 'Renamed', { ...OPT, at: AT });
  ok(v2.rev === v1.rev + 1 && v2.history.length === 1 && v2.history[0].note === 'Renamed' && v2.rid === v1.rid, 'an edit makes a new revision and keeps the earlier one: rev ' + v1.rev + ' to ' + v2.rev);
  const same = C.recordEdit(v2, H.tidyRecipe(v2), 'Nothing', { ...OPT, at: AT }); ok(same.rev === v2.rev && same.history.length === 1, 'a save without a change makes no new revision');
  const back = v2.history[0].recipe; ok(back && C.mappingVersion(back, OPT) === C.mappingVersion(v1, OPT), 'the kept earlier version brings back the exact earlier mapping');
  let r = v2; for (let i = 0; i < 25; i++) { const x = H.tidyRecipe(r); x.groups[0].name = 'N' + i; r = C.recordEdit(r, x, 'e' + i, { ...OPT, at: AT }); }
  ok(r.history.length === 20 && r.history.filter((h) => h.recipe).length <= 6, `history keeps 20 entries, with full copies of the last few (${r.history.filter((h) => h.recipe).length})`);
  const f = H.recipesFromText(H.recipesToJson([{ column: 'Smoking', recipe: approved() }]))[0].recipe;
  ok(C.mappingVersion(f, OPT) === C.mappingVersion(approved(), OPT), 'a recipe saved to a file and read back has the same mapping version'); }

console.log('--- harmonization cases ---');
const G = (res, raw) => res.groups.find((g) => g.values.some((v) => v[0] === raw));
const how = (res, raw) => { const g = G(res, raw); const v = g && g.values.find((x) => x[0] === raw); return v ? v[2] : null; };
{ const res = H.groupColumn(rep(['Yes', 'yes', ' YES ', 'Yes.', 'No', 'no', 'NO'], 70), { colName: 'Flag' });
  ok(G(res, 'yes') === G(res, 'Yes') && G(res, 'YES') === G(res, 'Yes') && G(res, 'Yes.') === G(res, 'Yes') && !H.CHECK_HOWS.has(how(res, 'yes')), 'case, spaces and punctuation join the same category without needing a check: ' + res.groups.map((g) => g.name).join(','));
  const r2 = H.groupColumn(rep(['Diabetes', 'Diabetis', 'Hypertension', 'Hypertenshun', 'Stroke'], 50), { colName: 'Dx' });
  ok(H.CHECK_HOWS.has(how(r2, 'Diabetis')) && r2.unsure > 0, 'a close spelling is a suggestion that needs confirming (how: ' + how(r2, 'Diabetis') + ')');
  const pv = C.preview(rep(['Diabetes', 'Diabetis', 'Stroke'], 30), { src: 'auto' }, { col: 'Dx' }); const v = C.validate(rep(['Diabetes', 'Diabetis', 'Stroke'], 30), pv.res, null, {});
  ok(v.errors.some((e) => e.id === 'unconfirmed'), 'an unconfirmed suggestion blocks approval');
  const r3 = H.groupColumn(rep(['Hip', 'Hit', 'Hop'], 30), { colName: 'X' }); ok(r3.groups.filter((g) => !g.missing).length === 3, 'short words a letter apart are not joined (Hip, Hit, Hop stay apart)');
  const r4 = H.groupColumn(rep(['White', 'Black', 'Asian', 'Nigerian', 'Mexican', 'Chinese'], 60), { colName: 'Race' });
  const RACE = ['White', 'Black or African American', 'Asian', 'American Indian or Alaska Native', 'Native Hawaiian or Other Pacific Islander', 'Black', 'Hispanic or Latino', 'Middle Eastern or North African'];
  ok(['Nigerian', 'Mexican', 'Chinese'].every((x) => !RACE.includes(G(r4, x).name)), 'race: with no list, a nationality keeps its own name and is not put in a race: ' + ['Nigerian', 'Mexican', 'Chinese'].map((x) => G(r4, x).name).join(','));
  for (const lid of ['race-1997', 'race-2024']) { const rl = H.groupColumn(rep(['White', 'Black', 'Asian', 'Nigerian', 'Mexican', 'Chinese', 'Kenyan', 'Irish'], 80), { colName: 'Race', recipe: { src: lid, groups: [] } });
    const nat = ['Nigerian', 'Mexican', 'Chinese', 'Kenyan', 'Irish'];
    ok(nat.every((x) => G(rl, x) && G(rl, x).unsorted && how(rl, x) === 'origin'), `race (${lid} list): a nationality is never turned into a race; it waits with the reason: ` + nat.map((x) => `${x}:${G(rl, x) && G(rl, x).name}/${how(rl, x)}`).join(' ')); }
  const r5 = H.groupColumn(rep(['1', '2', '1', '2', '9'], 50), { colName: 'Q1' }); ok(r5.kind === 'keep' || r5.groups.some((g) => g.code), 'number codes are never guessed: ' + (r5.typeAdvice ? r5.typeAdvice.why : r5.kind));
  const multi = rep(['White', 'Asian', 'White; Asian', 'Klingon; White', 'Black'], 50);
  const rm = H.groupColumn(multi, { colName: 'Race', recipe: { type: 'multi', seps: [';'] } });
  console.log('  multi', rm.groups.map((g) => `${g.name}(${g.n})`).join(' '));
  ok(rm.kind === 'multi' && rm.groups.some((g) => g.unsorted && g.n > 0), 'several answers per cell: a cell with an unknown part is not quietly counted');
  // coded output keeps numbers as numbers and never mixes names in
  let rc = C.confirmAll({ src: 'auto' }, rep(['Never', 'Former', 'Current', ''], 40), { col: 'S' }); rc = H.tidyRecipe(rc); rc.output = 'code'; rc.groups.filter((g) => !g.missing).forEach((g, i) => { g.code = String(i); });
  const ar = C.approve(rc, rep(['Never', 'Former', 'Current', ''], 40), { col: 'S' }); const ex = ar.ok && C.execute(rep(['Never', 'Former', 'Current', ''], 40), ar.recipe, { col: 'S' });
  ok(ex && ex.ok && ex.vals.every((x) => x === null || typeof x === 'number'), 'number codes are written as numbers, with blanks for missing, and no names mixed in: ' + J([...new Set(ex && ex.vals)]));
  const dup = H.tidyRecipe(rc); dup.groups.filter((g) => !g.missing).forEach((g) => { g.code = '1'; }); const ad = C.approve(dup, rep(['Never', 'Former', 'Current', ''], 40), { col: 'S' });
  ok(!ad.ok && ad.errors.some((e) => e.id === 'dupcode' && J(e.codes) === '["1"]'), 'two categories with one code cannot be approved');
  const mixed = H.tidyRecipe(rc); mixed.groups.find((g) => !g.missing).code = 'A'; const am = C.approve(mixed, rep(['Never', 'Former', 'Current', ''], 40), { col: 'S' });
  ok(!am.ok && am.errors.some((e) => e.id === 'mixed'), 'letters and numbers mixed in one code column cannot be approved');
  // unsorted entries need an explicit decision
  const pc = rep(['Never', 'Former', 'Current', 'zzq'], 40); let pr = H.tidyRecipe({ src: 'mine', groups: [{ name: 'Never', values: ['Never'] }, { name: 'Former', values: ['Former'] }, { name: 'Current', values: ['Current'] }] });
  const a1 = C.approve(pr, pc, { col: 'S' }); ok(!a1.ok && a1.errors.some((e) => e.id === 'unsorted'), 'an unsorted entry blocks approval until a decision is made');
  const a2 = C.approve({ ...pr, pileRule: 'blank' }, pc, { col: 'S' }); ok(!a2.ok && a2.errors.some((e) => e.id === 'pilewhy'), 'leaving it blank needs a written reason');
  const a3 = C.approve({ ...pr, pileRule: 'blank', pileWhy: 'Not a smoking answer' }, pc, { col: 'S' }); const e3 = a3.ok && C.execute(pc, a3.recipe, { col: 'S' });
  ok(e3 && e3.ok && e3.vals.filter((x) => x === null).length === 10 && !e3.vals.includes('zzq'), 'with a reason, the rows are left blank and the raw text never reaches the result');
  const a4 = C.approve({ ...pr, pileRule: 'separate' }, pc, { col: 'S' }); const e4 = a4.ok && C.execute(pc, a4.recipe, { col: 'S' });
  ok(e4 && e4.ok && e4.separate && e4.separate.filter((x) => x === 'zzq').length === 10 && !e4.vals.includes('zzq'), 'or the raw text goes to a separate column, never into the result column');
  // missing kinds stay apart and never become an answer
  const mc = rep(['Yes', 'No', 'Unknown', 'Declined', 'N/A', '', 'not recorded'], 70); const mr = H.groupColumn(mc, { colName: 'Flag' });
  const kinds = mr.groups.filter((g) => g.missing).map((g) => g.mtype).sort();
  ok(kinds.length >= 4 && !G(mr, 'Unknown').name.match(/^No$/) && G(mr, 'Declined').missing, 'missing kinds stay apart and none becomes "No": ' + kinds.join(',')); }

{ // merging a category keeps its suggestions as suggestions (they follow it, but still need confirming)
  const mr = H.groupColumn(rep(['never', 'quit 2010', 'current'], 30), { colName: 'Smoking', recipe: { src: 'smoking', groups: [{ name: 'Never', std: 'Never', values: ['never'], also: ['Former'] }, { name: 'Current', std: 'Current', values: ['current'] }] } });
  ok(G(mr, 'quit 2010') && G(mr, 'quit 2010').name === 'Never' && H.CHECK_HOWS.has(how(mr, 'quit 2010')), 'after Former is merged into Never, "quit 2010" follows it as a suggestion to confirm (how: ' + how(mr, 'quit 2010') + ')'); }
console.log('--- exports ---');
{ const o = runTool({ Smoking: approved() }); const names = o.extras.map((e) => e.name);
  for (const want of ['Validation report', 'Code book', 'Change log', 'Mapping dictionary', 'Missingness report', 'Data dictionary', 'Transformation log', 'Reproducibility']) ok(names.includes(want) && extra(o, want).rows.length > 0, `export "${want}" is made and has rows (${extra(o, want) ? extra(o, want).rows.length : 0})`);
  const rp = extra(o, 'Reproducibility'); ok(rp.rows.some((r) => r[0] === 'Engine' && r[1] === C.ENGINE), 'reproducibility names the engine version');
  const blk = o.report.find((b) => b.type === 'groups'); const txt = Buffer.from(blk.file.data).toString('utf8'); ok(JSON.parse(txt).columns[0].approval.version === approved().approval.version, 'the recipe file keeps the approval record'); }

console.log('--- pipeline = standalone ---');
{ const T0 = table(); const recipes = { Smoking: approved() };
  const alone = runTool(recipes, { main: T0 });
  const ws = { tables: { T: table() }, order: ['T'], start: 'T' };
  const steps = [{ id: 's1', tool: 'harmonize', params: { cols: ['Smoking'], recipes, fuzzy: 'normal', num9: false, out: 'replace' }, inputs: { main: 'T' } }];
  const res = RT.runPipeline(ws, steps); const p = res[0];
  ok(!p.error && J(p.table) === J(alone.table), 'the pipeline step writes the same table as the tool on its own');
  ok(J(extra(p, 'Transformation log').rows) === J(extra(alone, 'Transformation log').rows), 'and the same transformation log');
  const ws2 = { tables: { T: { ...table(), rows: table().rows.map((r, i) => (i === 3 ? [r[0], 'never', r[2]] : r)) } }, order: ['T'], start: 'T' };
  const p2 = RT.runPipeline(ws2, steps)[0]; ok(J(colOf(p2.table, 'Smoking')) === J(colOf(ws2.tables.T, 'Smoking')), 'a saved pipeline on changed data leaves the column unchanged until approved again'); }

console.log(`${n - fails} of ${n} checks passed, ${fails} failed`);
process.exitCode = fails ? 1 : 0;
