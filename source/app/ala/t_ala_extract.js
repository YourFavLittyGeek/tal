// ALA Phase 2 extraction tests. Made-up sentences only (fixtures/extraction-cases.json and the lines below).
// Run from the source folder: node ala/t_ala_extract.js   (no packages needed)
'use strict';
const fs = require('fs'); const path = require('path');
global.window = global;
for (const f of ['schema', 'text', 'anatomy', 'context', 'entities', 'measure', 'statements', 'extract']) require(path.join(__dirname, f + '.js'));
const ALA = global.ALA; const EX = ALA.extract;
let pass = 0, fail = 0; const ok = (c, m, extra) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}${!c && extra ? '\n     ' + extra : ''}`); };
const read = (text, id) => EX.report({ reportId: id || 'SYN-T', text });

console.log('--- Hand-checked synthetic cases (fixtures/extraction-cases.json) ---');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'extraction-cases.json'), 'utf8'));
for (const c of FIX.cases) {
  const r = read(c.text, 'SYN-' + c.id); const e = c.expect; const diffs = [];
  if (r.state !== e.state) diffs.push(`state ${r.state} (expected ${e.state})`);
  const les = r.lesions.map((L) => ({ id: L.lesionId, kind: L.kind, where: ALA.anatomy.label(L.location), status: L.status, certainty: L.certainty, counted: L.counted }));
  if (JSON.stringify(les) !== JSON.stringify(e.lesions)) diffs.push(`aneurysms ${JSON.stringify(les)}\n     expected ${JSON.stringify(e.lesions)}`);
  const sz = r.measurements.map((m) => Object.assign({ raw: m.raw, mm: m.valuesMm, dim: m.dimType, time: m.time, use: m.status, lesion: m.lesionId || null }, m.range ? { toMm: m.range.toMm } : {}, m.excludeRule ? { exclude: m.excludeRule } : {}));
  if (JSON.stringify(sz) !== JSON.stringify(e.sizes)) diffs.push(`sizes ${JSON.stringify(sz)}\n     expected ${JSON.stringify(e.sizes)}`);
  const st = r.statements.map((s) => ({ kind: s.kind, scope: s.scope, lesion: s.lesionId || null }));
  if (JSON.stringify(st) !== JSON.stringify(e.statements)) diffs.push(`statements ${JSON.stringify(st)}\n     expected ${JSON.stringify(e.statements)}`);
  if (JSON.stringify(r.flags) !== JSON.stringify(e.reportFlags)) diffs.push(`flags ${r.flags} (expected ${e.reportFlags})`);
  ok(!diffs.length, `${c.id} ${c.group}: "${c.text.replace(/\n/g, ' / ')}"`, diffs.join('\n     '));
}

console.log('--- Spec rules checked directly (not only through the fixture) ---');
{
  const by = (r, lab) => r.lesions.find((L) => ALA.anatomy.label(L.location) === lab);
  let r = read('Right MCA aneurysm 4 mm. Slice thickness 0.625 mm. The basilar artery measures 3 mm. Left frontal hematoma measures 2.5 cm. Series 5 image 120.');
  ok(r.measurements.filter((m) => m.status === 'kept').map((m) => m.valuesMm[0]).join() === '4', 'the largest number is never taken as the aneurysm: only 4 mm is kept; 25 mm hematoma, vessel and slice sizes are left out');
  ok(r.measurements.filter((m) => m.status === 'excluded').map((m) => m.excludeRule).join() === 'MS-EX-TECHNIQUE,MS-EX-VESSEL,MS-EX-HEMORRHAGE', 'each left-out number names why (technique, vessel, hematoma)');
  ok(!r.measurements.some((m) => m.raw === '120' || m.raw === '5'), 'numbers with no mm or cm (series, image) are not read as sizes');
  r = read('Right PCOM aneurysm with dome 6 mm and neck 3 mm.');
  ok(r.measurements.map((m) => m.dimType).join() === 'dome,neck', 'neck and dome are typed apart, so a neck is never compared with a sac');
  r = read('Right MCA aneurysm measures 5 x 4 mm.');
  ok(r.measurements[0].dimType === '2D unlabelled' && !r.measurements[0].dims, 'the first of two numbers is not assumed to be the maximum');
  r = read('Left PCOM aneurysm measures 4 x 3 x 2 mm (height x width x depth).');
  ok(JSON.stringify(r.measurements[0].dims) === '["height","width","depth"]', 'a written order "(height x width x depth)" is kept per number');
  r = read('Basilar tip aneurysm measuring 1.2 cm.');
  ok(r.measurements[0].valuesMm[0] === 12 && r.measurements[0].unit === 'cm' && r.measurements[0].values[0] === 1.2, 'cm is converted to mm and the written value and unit are kept');
  r = read('There is a right MCA aneurysm.');
  ok(r.flags.includes('measurement_unavailable') && !r.measurements.length, 'an aneurysm with no size is flagged "no size linked", not given a size');
  r = read('No aneurysm larger than 3 mm.');
  ok(r.measurements[0].status === 'context' && r.state === 'negatedOnly' && !r.statements.length, 'a size in "no aneurysm larger than 3 mm" is kept for review, not used, and not read as growth');
  r = read('Bilateral MCA aneurysms measuring 3 mm.');
  ok(r.lesions.length === 2 && r.measurements[0].status === 'unlinked' && r.measurements[0].flags.includes('two_aneurysms_one_phrase'), 'one size written for two aneurysms is not given to either');
  r = read('Bilateral MCA bifurcation aneurysms, right 4 mm and left 3 mm.');
  ok(by(r, 'right MCA bifurcation') && r.measurements[0].lesionId === by(r, 'right MCA bifurcation').lesionId && r.measurements[1].lesionId === by(r, 'left MCA bifurcation').lesionId, '"right 4 mm and left 3 mm" gives each size to its own side');
  r = read('There is a 4 mm right MCA bifurcation aneurysm and a 3 mm left PCOM aneurysm.');
  ok(r.measurements[1].lesionId === by(r, 'left ICA (PCOM segment)').lesionId, 'a size goes to the aneurysm phrase it is written in, not to the nearest earlier aneurysm word');
  r = read('Cannot exclude a tiny aneurysm.');
  ok(r.state === 'uncertainOnly' && r.lesions[0].status === 'uncertain' && !r.lesions[0].counted, 'an uncertain finding is kept and shown as uncertain, not dropped and not counted as present');
  r = read('Family history of intracranial aneurysm. Evaluate for aneurysm.');
  ok(!r.lesions.length && r.mentions.map((m) => m.status).join() === 'family,hypothetical', 'family history and rule-out wording never become aneurysms');
  r = read('No hemorrhage. Right MCA aneurysm measures 3 mm.');
  ok(r.lesions[0].status === 'present', '"No" in one sentence does not negate the next sentence');
  r = read('Normal CT head without contrast.');
  ok(r.state === 'none' && EX.STATE.none === 'no aneurysm wording found', 'a report with no aneurysm words is "no aneurysm wording found", never "negative"');
  ok(!Object.values(EX.STATE).some((v) => /negative/i.test(v)), 'no reading state is called negative');
  r = read('   ');
  ok(r.state === 'noText', 'blank text is "no report text"');
  r = read('Right MCA aneurysm has slightly increased in size, now 5 mm.');
  ok(r.statements[0].kind === 'enlarged' && r.statements[0].degree === 'slightly' && !('valuesMm' in r.statements[0]), 'a stated change is kept with its own words and no size, apart from the sizes');
  r = read('Right MCA aneurysm 4 mm and left MCA aneurysm 3 mm, unchanged.');
  ok(r.statements[0].scope === 'unclear', '"..., unchanged" after a list of aneurysms is not given to one of them');
  r = read('Findings: 4 mm right PCOM aneurysm. Impression: 4 mm left PCOM aneurysm.');
  ok(r.flags.includes('sides_disagree'), 'right in the findings and left in the impression is flagged');
  r = read('Right MCA aneurysm 4 mm and left MCA aneurysm 3 mm.');
  ok(!r.flags.includes('sides_disagree') && r.lesions.length === 2, 'right and left aneurysms of the same artery in one sentence are two aneurysms, not a disagreement');
  r = read('Findings: Both aneurysms are unchanged.');
  ok(r.flags.includes('count_unclear') && r.flags.includes('location_unknown'), '"both aneurysms" with no aneurysm named elsewhere is flagged: number of aneurysms not clear');
  r = read('Right MCA aneurysm 3 mm. Both aneurysms are unchanged.');
  ok(r.flags.includes('count_unclear') && r.flags.includes('which_aneurysm_unclear') && r.statements.every((s) => s.scope !== 'one'), '"both aneurysms" when only one is named is not given to that one aneurysm');
}

console.log('--- Provenance: every finding points at its own words in the original text ---');
const corpus = FIX.cases.map((c) => c.text).concat([
  'Findings:\n\n- Right MCA aneurysm approx. 3 mm.\n- Left ICA aneurysm 2 x 1.5 mm (previously 1 mm).\n\nImpression: Stable. Dr. Smith was called at 3 p.m.',
  'ADDENDUM: The 4 mm right PCOM aneurysm was previously 3 mm; recommend follow-up.',
  'Right MCA aneurysm <b>4 mm</b> &amp; left PCOM aneurysm 2 mm.',
  'Aneurysm ' + 'x'.repeat(3000) + ' 4 mm.',
  'Anévrisme? Right MCA aneurysm 4 mm — stable. 右 aneurysm 2 mm.',
]);
{
  let bad = [], spans = 0;
  for (const [i, t] of corpus.entries()) {
    const before = String(t); const r = read(t, 'SYN-P' + i);
    for (const x of [].concat(r.mentions, r.measurements, r.statements)) { spans++; if (t.slice(x.span.start, x.span.end) !== x.raw) bad.push(`${x.mentionId || x.measId || x.stmtId}`); }
    for (const m of r.mentions) for (const c of m.cues || []) { spans++; if (t.slice(c.start, c.end) !== c.text) bad.push('cue in ' + m.mentionId); }
    for (const m of r.mentions) if (m.location) { spans++; if (t.slice(m.location.start, m.location.end) !== m.location.raw) bad.push('location in ' + m.mentionId); }
    for (const s of r.sentences) { spans++; if (t.slice(s.start, s.end) !== s.text) bad.push('sentence ' + s.idx); }
    if (t !== before) bad.push('text changed in case ' + i);
  }
  ok(!bad.length, `all ${spans} offsets (mentions, cue words, locations, sizes, statements, sentences) match the original text exactly`, bad.slice(0, 5).join(', '));
  const a = corpus.map((t, i) => JSON.stringify(read(t, 'SYN-D' + i))); const b = corpus.map((t, i) => JSON.stringify(read(t, 'SYN-D' + i)));
  ok(a.every((x, i) => x === b[i]), 'reading the same text twice gives exactly the same result');
  const sp = ALA.text.split('Right MCA aneurysm approx. 3 mm. Dr. Smith reviewed it. 1. Left PCOM aneurysm 2 mm.');
  ok(sp.sentences.length === 3, '"approx." and "Dr." do not end a sentence', JSON.stringify(sp.sentences.map((s) => s.text)));
  const fx = read('Right MCA aneurysm 4 mm.'); fx.measurements[0].raw = 'changed';
  ok(read('Right MCA aneurysm 4 mm.').measurements[0].raw === '4 mm', 'results are fresh objects each run (changing one does not change the next)');
}

console.log('--- Odd input does not break the reader ---');
{
  const odd = ['', '.', ';;;', 'aneurysm', 'mm mm mm', '4 mm', 'x'.repeat(200000), 'Aneurysm. '.repeat(500), '1. 2. 3. 4.', 'Right Right Right MCA MCA aneurysm aneurysm', '(((aneurysm)))', 'No no no aneurysm.', '\u0000\u0001 aneurysm 3 mm', 'ANEURYSM MEASURING 4MM AT THE R MCA'];
  let threw = '';
  for (const t of odd) { try { read(t); } catch (e) { threw = `${JSON.stringify(t.slice(0, 30))}: ${e.message}`; break; } }
  ok(!threw, `${odd.length} odd inputs read without an error`, threw);
  const r = read('ANEURYSM MEASURING 4MM AT THE R MCA');
  ok(r.lesions.length === 1 && r.measurements[0] && r.measurements[0].valuesMm[0] === 4, 'capitals and "4MM" with no space are read');
}

console.log('--- Cohort summary and speed (made-up reports) ---');
{
  const base = 'Findings: There is a 4 x 3 mm saccular aneurysm arising from the right MCA bifurcation, previously 3 mm. A 2 mm left PCOM infundibulum. The basilar artery measures 3 mm. Impression: Slight interval enlargement of the right MCA aneurysm. Stable 2 mm left ophthalmic aneurysm.';
  const reps = []; for (let i = 0; i < 5000; i++) reps.push({ reportId: 'SYN-C' + i, text: base + ' '.repeat(i % 7), duplicateOf: i === 1 ? 'SYN-C0' : null });
  const t0 = Date.now(); const out = EX.cohort(reps); const ms = Date.now() - t0;
  ok(out.byId.size === 5000 && out.summary.reportsWithText === 4999 && out.summary.reportsDuplicates === 1, 'an exact duplicate is read but counted once');
  ok(out.summary.lesions.counted === 4999 * 2 && out.summary.lesions.infundibulum === 4999, 'counts: 2 aneurysms and 1 infundibulum per report');
  ok(out.summary.measurements.excludedBy.VESSEL === 4999 && out.summary.measurements.prior === 4999, 'counts: vessel sizes left out and prior sizes counted');
  ok(ms < 30000, `5,000 reports read in ${ms} ms (limit for this test 30,000 ms)`);
  console.log(`     (timing only, not a pass mark: ${ms} ms for 5,000 reports)`);
}

console.log('--- Static checks of the Phase 2 files ---');
{
  const files = ['text.js', 'anatomy.js', 'context.js', 'entities.js', 'measure.js', 'statements.js', 'extract.js'];
  const src = files.map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  ok(!/localStorage|sessionStorage|indexedDB|document\.cookie|\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/.test(src), 'the reader uses no browser storage and no network');
  ok(!/console\.(log|info|warn|error)/.test(src), 'the reader logs nothing (no report text in logs)');
  ok(!/Math\.random|Date\.now\(\)\s*[%*]/.test(src.replace(/const t0 = Date\.now\(\)[^\n]*/g, '')), 'the reader uses no randomness');
  ok(!/REPORT_FINDINGS|mineText|tools-b|textmine|Accio/i.test(src), 'the reader uses nothing from the Report text miner or Accio');
  ok(Object.keys(EX.VERSION).length === 7 && Object.values(EX.VERSION).every((v) => /-\d+\.\d+\.\d+$/.test(v)), 'every part of the reader carries a version: ' + Object.values(EX.VERSION).join(', '));
  ok(!/\b0\.\d+\s*\*\s*|score\s*[:=]\s*\d/.test(src.replace(/['"`][^'"`\n]*['"`]/g, '')), 'certainty is a named level, never a numeric score');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
