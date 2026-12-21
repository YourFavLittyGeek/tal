// The rest of the plan in tool-audits/32-per-tool-audit.md. Made-up data only. Run: node t_plan.js
const E = require('./engine.js'); const RT = require('./core.js'); require('./stats.js'); require('./tools-a.js'); require('./tools-b.js');
let pass = 0, fail = 0; const eq = (a, b, m) => { const A = JSON.stringify(a), B = JSON.stringify(b), c = A === B; if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}${c ? '' : `\n     got  ${A}\n     want ${B}`}`); };
const ok = (c, m) => eq(!!c, true, m); const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const T = (c, ...rows) => ({ cols: c.split('|'), rows }); const outs = []; const run = (id, main, P, other, more) => { const o = RT.runTool(RT.byId[id], { main, other, ...more }, P || {}, {}); outs.push([id, o]); return o; };
const col = (o, n) => o.table.rows.map((r) => r[o.table.cols.indexOf(n)]); const notes = (o) => o.report.filter((r) => r.type === 'note').map((r) => r.text).join(' | '); const ex = (o, n) => ((o.extras.find((x) => x.name === n) || {}).table || { rows: [] }).rows;

console.log('--- Sheet merger: leading zeros');
{ const o = run('merge', T('MRN|A', ['00123', 1], ['5', 2], ['7', 3]), { k1: 'MRN', k2: 'MRN', how: 'left' }, T('MRN|B', ['123', 'x'], ['5', 'y'], ['9', 'z']));
  eq(ex(o, 'Differ by leading zeros'), [['00123', '123']], 'the pair is listed'); eq(col(o, 'B').map((x) => x || ''), ['', 'y', ''], 'and not joined'); ok(/leading zeros/.test(notes(o)), 'and noted'); }

console.log('--- Version diff');
{ const a = T('ID|City|N', ['1', 'Boston', '1.00'], ['2', 'New  York', '5'], ['3', 'Rome', 'x1']), b = T('ID|City|N', ['1', ' boston', '1'], ['2', 'new york', '6'], ['3', 'Rome', 'x1']); const P = { keys: ['ID'] };
  const n = (P2) => run('diff', b, { ...P, ...P2 }, a).table.rows.length; ok(n({}) >= 3, 'off: case, spaces and format are listed'); eq(n({ fold: true, numtext: true }), 1, 'on: only the real change (5 to 6) is left');
  // repeated keys: the quick pairing gives the same answer as comparing every pair (a tiny tolerance forces the slow way)
  let bad = 0; for (let s = 1; s <= 40; s++) { const R = RT.rng(s), mk = () => T('ID|V|D', ...Array.from({ length: 30 }, () => [String(Math.floor(R() * 4)), ['1', '1.0', 'a', ' a', ''][Math.floor(R() * 5)], ['2024-01-02', '01/22/2024', '2024-01-22 10:00', '2024-01-22'][Math.floor(R() * 4)]])); const x = mk(), y = mk(); if (JSON.stringify(run('diff', x, { ...P, tol: 0 }, y).table.rows) !== JSON.stringify(run('diff', x, { ...P, tol: 1e-12 }, y).table.rows)) bad++; } eq(bad, 0, 'repeated keys: 40 random tables pair the same way'); }

console.log('--- Time-varying splitter');
{ const g = (P) => run('tvsplit', T('MRN|Start|End|Event', ['1', '2024-01-01', '2024-01-31', 0]), { mrn: 'MRN', start: 'Start', end: 'End', ev: 'Event', mrn2: 'MRN', xs: 'Begin', xe: 'Stop', ...P }, T('MRN|Begin|Stop', ['1', '2024-01-05', '2024-01-05'], ['1', 'bad', '']));
  eq(g({}).table.rows.length, 1, 'stop date = first day off: a one-day exposure has no time'); eq(g({ stopday: 'last' }).table.rows.length, 3, 'stop date = last day on: one exposed day'); ok(JSON.stringify(g({}).extras).includes('[3,"1","bad"'), 'row numbers match the sheet (header is row 1)'); }

console.log('--- Index event finder: negation');
{ const t = T('MRN|Date|Note', ['1', '2024-01-01', 'No stroke seen'], ['1', '2024-02-01', 'Acute stroke']), P = { mrn: 'MRN', date: 'Date', what: 'Note', how: 'text', terms: 'stroke', minN: 1 };
  const o = run('index', t, P); eq(o.table.rows[0][1], '2024-02-01', 'negated text is not the index event'); eq(ex(o, 'Negated text').length, 1, 'and is listed'); eq(run('index', t, { ...P, neg: 'count' }).table.rows[0][1], '2024-01-01', 'unless chosen'); }

console.log('--- Drug at event: old open orders');
{ const g = (d) => notes(run('exposure', T('MRN|Event date', ['1', '2024-06-01']), { mrn: 'MRN', idx: 'Event date', mrn2: 'MRN', drug: 'Drug', xs: 'Start', xe: 'Stop', drugs: 'aspirin', order: 'mdy' }, T('MRN|Drug|Start|Stop', ['1', 'aspirin', d, '']))); ok(/started more than a year before the event/.test(g('2020-01-01')), 'an open order from 2020 is flagged'); ok(!/more than a year/.test(g('2024-03-01')), 'a recent one is not'); }

console.log('--- Time-to-event: event on the index date');
{ const g = (v) => { const o = run('tte', T('MRN|Index|Event|Last', ['1', '2024-01-01', '2024-01-01', '2024-02-01']), { start: 'Index', evd: 'Event', last: 'Last', onidx: v }); return o.table.rows[0].slice(4); };
  ok(new Set([g('no'), g('half'), g('drop')].map((x) => JSON.stringify(x))).size === 3, 'three choices, three answers'); ok(g('half').includes(0.5), 'half a day'); }

console.log('--- Adherence: repeated rows');
{ const r = ['1', 'a', '2024-01-01', 30]; const g = (...rows) => JSON.stringify(run('pdc', T('MRN|Drug|Fill|Supply', ...rows), { mrn: 'MRN', drug: 'Drug', date: 'Fill', sup: 'Supply', days: 90 }).table.rows); eq(g(r, r), g(r), 'an identical row adds no supply'); }

console.log('--- Duplicate finder');
{ const P = { first: 'First', last: 'Last', dob: 'DOB' }; const rows = []; for (let i = 0; i < 900; i++) rows.push([String(i), i % 3 ? 'John' : 'Jon', i % 2 ? 'Smith' : 'Smyth', `19${30 + (i % 60)}-01-0${1 + (i % 9)}`]); rows.push(['a', 'Mary', 'Jones', '1950-05-05'], ['b', 'Mary', 'Jones', '1950-05-05']);
  const o = run('dupes', T('MRN|First|Last|DOB', ...rows), P); ok(/"a".*"b"/.test(JSON.stringify(o.table.rows)), 'a plain duplicate is found'); ok(!/too big/.test(notes(o)), 'no group is skipped');
  ok(/not in Latin letters/.test(notes(run('dupes', T('MRN|First|Last|DOB', ['1', 'Omar', 'Ali', '1950-01-01'], ['2', 'عمر', 'علي', '1950-01-01']), P))), 'two alphabets are noted'); }

console.log('--- Medication normalizer: spelling suggestions');
{ const o = run('medsnorm', T('Med', ['metformine 500 mg'], ['asprin 81 mg'], ['asprin'], ['zzqx']), { col: 'Med' }); const u = ex(o, 'Not recognised'); console.log('     ', JSON.stringify(u)); ok(u.some((r) => /= metformin \|/.test(r[2])) || !u.some((r) => /metformine/.test(r[0])), 'metformine: known already or suggested'); ok(u.some((r) => r[0] === 'zzqx' && r[2] === ''), 'nonsense gets no suggestion');
  const line = (u.find((r) => r[2]) || [])[2]; if (line) { const key = RT.byId.medsnorm.params.find((p) => p.type === 'textarea').key; eq(ex(run('medsnorm', T('Med', [u.find((r) => r[2])[0]]), { col: 'Med', [key]: line }), 'Not recognised').length, 0, 'the suggested line works when pasted'); } }

console.log('--- Comorbidity scores');
{ const P = { mrn: 'MRN', code: 'ICD', date: 'Dx', pmrn: 'MRN', pidx: 'Index', look: '', which: 'charlson' }; const c = (o) => col(o, 'Charlson index'); const dx = T('MRN|ICD|Dx', ['1', 'I63.9', '2024-01-01'], ['1', 'I50.9', '2023-01-01']), pt = T('MRN|Index', ['1', '2024-01-01'], ['1', '2023-06-01']);
  eq(c(run('comorb', dx, P, pt)), [2, 1], 'each row uses its own index date; the index-day stroke counts'); eq(c(run('comorb', dx, { ...P, onday: 'skip' }, pt)), [1, 1], 'index-day codes left out when chosen');
  const o = run('comorb', T('MRN|ICD|Dx', ['1', 'I21.9', '2023-01-01'], ['1', 'I50', '2023-01-01'], ['1', 'C78XYZ', '2023-01-01']), P, T('MRN|Index', ['1', '2024-01-01']), { icd: T('Code|Description', ['I21.9', 'x'], ['I50.9', 'y'], ['C78.0', 'z']) }); eq(c(o), [2], 'a code not in the list is not scored; a shortened code is'); ok(/1 code is not in your ICD-10-CM list/.test(notes(o)), 'and is counted'); }

console.log('--- HAS-BLED');
{ const r = T('age|sex|chf|htn|uncontrolled htn|dm|stroke|vascular|renal|liver|bleeding|inr|antiplatelet|alcohol', [50, 'M', 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); const o = run('riskscores', r, { female: 'F', male: 'M' }); console.log('     ', JSON.stringify(o.params)); eq(o.params.uhtn, 'uncontrolled htn', 'the uncontrolled column is found'); eq(o.params.htn, 'htn', 'and hypertension stays its own column'); }

console.log('--- Report findings: history');
{ const F = RT.REPORT_FINDINGS, s = (x, k) => RT.mineText(x, F[k]).status; eq([s('Family history of aneurysm.', 'aneurysm'), s('Mother had an aneurysm.', 'aneurysm'), s('History of ICH.', 'ich'), s('Status post aneurysm clipping.', 'aneurysm'), s('Compared with the prior study, aneurysm is unchanged.', 'aneurysm'), s('Known history of aneurysm. Aneurysm measures 5 mm.', 'aneurysm'), s('No history of ICH.', 'ich'), s('Prior MRI showed an aneurysm.', 'aneurysm')], ['absent', 'absent', 'history', 'history', 'present', 'present', 'absent', 'present'], 'family history, own history and present findings'); }

console.log('--- Test chooser');
{ const rows = []; for (let i = 0; i < 40; i++) rows.push([i % 2 ? 'A' : 'B', 10 + ((i * 7) % 13)]); const o = run('testchoose', T('G|V', ...rows), { out: 'V', grp: 'G' }); const q = o.report.find((r) => r.type === 'qq'); eq(q.groups.map((g) => g.pts.length), [20, 20], 'normality plot points'); ok(q.groups[0].pts.every((p) => p.every(isFinite)), 'all finite'); ok(Array.isArray(o.report), 'report is clean');
  ok(/Use R/.test(notes(run('testchoose', T('G|V', ['A', 'x'], ['A', 'y'], ['B', 'x'], ['B', 'z'], ['C', 'y'], ['C', 'z']), { out: 'V', grp: 'G' }))), 'a bigger table with small counts points to R or SPSS'); }

console.log('--- Propensity matching: the quick search picks the same controls as checking every one');
{ const slow = (T, C, lg, cal, ratio, g) => { const used = new Set(), pairs = []; for (let k = 0; k < ratio; k++) for (const a of T) { let best = -1, bd = Infinity; for (const c of C) { if (used.has(c) || (g && g(c) !== g(a))) continue; const d = Math.abs(lg[a] - lg[c]); if (d < bd) { bd = d; best = c; } } if (best >= 0 && bd <= cal) { used.add(best); pairs.push([a, best]); } } return pairs; };
  let bad = 0, made = 0; for (let s = 1; s <= 400; s++) { const R = RT.rng(s), n = 20 + Math.floor(R() * 120), lg = Array.from({ length: n }, () => (s % 2 ? Math.floor(R() * 12) / 4 : R() * 4)), T = [], C = []; for (let i = 0; i < n; i++) (R() < 0.3 ? T : C).push(i); T.sort(() => 0); T.reverse(); const g = s % 3 ? null : (k) => String(k % 3), cal = [0.1, 0.25, 5][s % 3], ratio = 1 + (s % 4); const a = RT.greedyMatch(T, C, lg, cal, ratio, g), b = slow(T, C, lg, cal, ratio, g); made += b.length; if (JSON.stringify(a) !== JSON.stringify(b)) bad++; }
  eq(bad, 0, `same pairs in 400 random sets (${made} pairs; ties, calipers, 1:1 to 1:4, exact groups)`); }

console.log('--- Sensitivity runner: which value means yes');
{ const rows = []; for (let i = 0; i < 80; i++) rows.push([i % 2 ? 2 : 1, (i % 4 < 2 ? i % 8 === 0 : i % 3 === 0) ? 2 : 1]); const t = T('X|Y', ...rows), z = T('X|Y', ...rows.map((r) => r.map((v) => v - 1))); const P = { exp: 'X', out: 'Y', otype: 'bin' }; const a = run('sens', t, { ...P, oyes: '2', eyes: '2' }).table.rows, b = run('sens', z, P).table.rows; eq(a[0].slice(1, 6), b[0].slice(1, 6), '1/2 coding with "2 = yes" gives the 0/1 answer'); ok(/not a value/.test(JSON.stringify(run('sens', t, { ...P, oyes: '9', eyes: '2' }).table.rows)), 'a value that is not there is refused'); }

console.log('--- REDCap and statistics export');
{ const t = T('Smoker|Score|Note', ...Array.from({ length: 12 }, (_, i) => [['Never', 'Former', 'Unknown'][i % 3], +(1.2345 + i).toFixed(4), i ? 'n' + i : 'é'.repeat(300)])); const ch = (P) => run('redcap', t, P).table.rows.find((r) => r[0] === 'smoker')[5]; eq([ch({}), ch({ unk: 'drop' })], ['1, Never | 2, Former | 3, Unknown', '1, Never | 2, Former'], 'Unknown kept or dropped');
  const o = run('statsexport', t, { base: 'x' }); const all = JSON.stringify(o); ok(/ A600/.test(all), 'SPSS text is as wide as the data (600 bytes)'); ok(/F9\.4|F\d+\.4/.test(all), 'and numbers keep 4 decimals'); }

console.log('--- Search builder and number checker');
{ const o = run('search', null, { concepts: [{ name: 'widgetitis', terms: '', mesh: 'Widget Disease', emtree: 'widget disease' }] }); const a = JSON.stringify(o); ok(/"?Widget Disease\\?"?\[Mesh/i.test(a), 'your MeSH heading is used'); ok(/'widget disease'\/exp/.test(a), 'and your Emtree heading');
  const n = (x) => run('numcheck', null, { text: x }).table.rows.filter((r) => r[0] === 'Group total').map((r) => r[2]); eq(n('We studied 100 patients: 45 men and 50 women.'), ['45 + 50 = 95, not 100'], 'groups that do not add up'); eq(n('We studied 100 patients: 45 (45%) men and 55 (55%) women.'), [], 'groups that do'); eq(n('There were 45 men and 50 women.'), [], 'no total, no claim'); eq(n('Of 200 patients, 120 were included: 60 men and 60 women.'), [], 'a stated subtotal is accepted'); eq(n('Of 1,000 adults, 400 women and 500 men took part.'), ['400 + 500 = 900, not 1000'], 'either order, commas'); }

console.log('--- Labs: two values at the same time');
{ const L = T('MRN|Lab|Value|Unit|Date', ['1', 'Sodium', 140, 'mmol/L', '2024-01-01 08:00'], ['1', 'Sodium', 146, 'mmol/L', '2024-01-01 08:00']); const v = (c) => { const o = run('labs', L, { conflict: c, before: 5, after: 5 }, T('MRN|Anchor date', ['1', '2024-01-01'])); return o.table.rows[0].find((x, i) => i > 1 && typeof x === 'number' && x > 100); }; eq([v('first'), v('mean'), v('max'), v('min')], [140, 143, 146, 140], 'first, mean, highest, lowest'); eq(v('blank') || '', '', 'or empty'); }

{ const bad = [...new Set(outs.filter(([, o]) => { try { structuredClone(o); return false; } catch (e) { return true; } }).map((x) => x[0]))]; eq(bad, [], 'every result can be sent back from the background worker'); }
console.log(`\nt_plan: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
