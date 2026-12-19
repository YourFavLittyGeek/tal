// Labs step 2 (lab names and units) page logic, Dec 18 2026. Runs without a browser or jsdom:
// it takes the step 2 code out of ui.js and runs it with small stand-ins for the page. Made-up data only.
// Run: node t_labunits_step2.js (exit code 1 on any failure). The full page tests (jsdom) are in t_labsafe_ui.js.
const fs = require('fs');
const E = require('./engine.js');
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const src = fs.readFileSync(__dirname + '/ui.js', 'utf8');
const a = src.indexOf('  /* ---------- step 2: cleaning');
const b = src.indexOf("  $('plaus').addEventListener('change'");
ok(a > 0 && b > a, 'the step 2 code is found in ui.js');
const els = {};
const el = (id) => els[id] || (els[id] = { id, innerHTML: '', textContent: '', value: '', checked: id === 'plaus', hidden: false, handlers: {}, addEventListener(t, f) { this.handlers[t] = f; } });
const H = ['MRN', 'Test', 'Result', 'Unit', 'Date'];
const rows = [H,
  ['A1', 'Hemoglobin', 13, 'g/dL', '2024-01-01'], ['A1b', 'Hemoglobin', 13.4, 'g/dL', '2024-01-01'],
  ['A2', 'Hb', 12, 'gm/dl', '2024-01-02'],
  ['A3', 'Hgb external', 135, 'g/L', '2024-01-03'],
  ['A4', 'Hemoglobin', 12000, 'mg/dL', '2024-01-04'],
  ['A5', 'Hemoglobin', 11, '', '2024-01-05'],
  ['A6', 'Hb%', 40, '%', '2024-01-06'],
  ['A7', 'MCV', 90, 'fL', '2024-01-07'],
  ['A8', 'Hemoglobin', 14, 'g/dk', '2024-01-08'],
  ['A9', 'Hemoglobin', '', 'g/dL', '2024-01-09'], ['A10', 'Hb%', ' ', '%', '2024-01-10'],
];
const S = { lab: { header: 0, map: { mrn: 0, lab: 1, value: 2, unit: 3, range: -1, date: 4 } }, labCfg: {}, rules: {}, labWin: {} };
el('singleName').value = '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nonEmpty = (r) => r && r.some((c) => c != null && String(c).trim() !== '');
const body = src.slice(a, b) + '\nreturn { buildLabList, renderUnits, unitGroups, unitChoicesCfg, nameChange, nameSuggest };';
const F = new Function('S', '$', 'E', 'esc', 'nonEmpty', 'labRows', 'setChip', 'renderLabWin', 'changed', body);
const chips = [];
const U = F(S, el, E, esc, nonEmpty, () => rows, (k, s) => chips.push(s), () => {}, () => {});
U.buildLabList();
const L0g = () => U.unitGroups()[0].list.find((g) => g.key === 'g/dL').rows;
ok(S.labNames.length === 5, '5 lab names found');
ok(S.labCfg.Hemoglobin.include && S.labCfg.Hb.include && S.labCfg['Hgb external'].include, 'Hemoglobin, Hb and Hgb external are suggested Keep');
ok(!S.labCfg['Hb%'].include && !S.labCfg.MCV.include, 'Hb% and MCV are suggested Leave out');
ok(S.blankVal === 2 && /^2 rows with a blank value were removed first\. /.test(els.nameSum.textContent) && L0g() === 3, 'blank-value rows are removed first: not in the name or unit counts');
ok(/5 lab names found; keeping 3, leaving out 2 \(2 rows\)/.test(els.nameSum.textContent), 'name summary: 5 found, keeping 3, leaving out 2 (2 rows)');
ok(/&quot;%&quot; in the name/.test(els.nameList.innerHTML) && /reads as MCV|while most rows are Hemoglobin/.test(els.nameList.innerHTML), 'the reasons for leaving out Hb% and MCV are shown');
const L = U.unitGroups();
ok(L.length === 1 && L[0].lab === 'Hemoglobin' && L[0].names.length === 3, 'units are grouped under one lab, Hemoglobin, from 3 names');
const keys = L[0].list.map((g) => g.key);
ok(keys.includes('g/dL') && keys.includes('g/L') && keys.includes('mg/dL') && keys.includes('') && keys.some((k) => k.startsWith('~')), 'unit groups: g/dL, g/L, mg/dL, blank and the unknown spelling');
ok(L[0].list.find((g) => g.key === 'g/dL').rows === 3, 'g/dL group has 3 rows (2 g/dL + 1 gm/dl)');
ok(/135 g\/L → 13\.5 g\/dL/.test(els.unitList.innerHTML) && /Source:/.test(els.unitList.innerHTML), 'the convert row shows an example (135 g/L → 13.5 g/dL) and its source');
const mgRow = /data-key="mg\/dL"[^]*?<\/tr>/.exec(els.unitList.innerHTML)[0];
ok(mgRow.includes('value="convert"') && /plasma free hemoglobin/.test(mgRow), 'mg/dL now offers Convert (exact, metric prefixes), with a note to check it is the same test');
ok(S.unitOpen === 3 && /3 units still need your choice/.test(els.unitSum.innerHTML), 'blank, the unknown spelling and mg/dL wait for your choice (3 open)');
ok(chips[chips.length - 1] === 'warn', 'step 2 is marked as not done while units are open');
// choose: blank -> keep, unknown spelling -> leave out
const ev = (lab, key, v) => ({ target: { dataset: { f: 'uact' }, value: v, closest: () => ({ dataset: { lab, key } }) } });
const unk = keys.find((k) => k.startsWith('~'));
els.unitList.handlers.change(ev('Hemoglobin', '', 'default'));
els.unitList.handlers.change(ev('Hemoglobin', unk, 'exclude'));
els.unitList.handlers.change(ev('Hemoglobin', 'mg/dL', 'exclude'));
ok(S.unitOpen === 0 && /Every unit has a choice/.test(els.unitSum.innerHTML) && chips[chips.length - 1] === 'done', 'after both choices, every unit has a choice and step 2 is done');
const cfg = U.unitChoicesCfg();
ok(cfg.Hemoglobin.units['g/dL'] === 'default' && cfg.Hemoglobin.units['g/L'] === 'convert' && cfg.Hemoglobin.units['mg/dL'] === 'exclude' && cfg.Hemoglobin.units[''] === 'default' && cfg.Hemoglobin.units[unk] === 'exclude', 'the choices passed to cleaning match the page');
// the page's choices give the expected clean result
const labs = {}; for (const nm of S.labNames) labs[nm] = { ...S.labCfg[nm] };
const r = E.run({ labRows: rows, labHeader: 0, labMap: S.lab.map, labs, unitReview: true, nameReview: true, unitChoices: cfg, anchorMode: 'none', dateOrder: 'auto', censored: 'keep', dup: { exact: true }, random: () => 0.5 });
const kept = r.recs.filter((x) => !x.excluded).map((x) => x.mrn).sort();
ok(JSON.stringify(kept) === JSON.stringify(['A1', 'A1b', 'A2', 'A3', 'A5']), 'cleaning with the page choices keeps A1, A1b, A2, A3 (converted), A5 (blank kept)');
// leaving out a name removes its units from the unit step
U.nameChange({ target: { dataset: { f: 'keep' }, value: '0', closest: () => ({ dataset: { i: String(S.labNames.indexOf('Hgb external')) } }) } });
ok(!U.unitGroups()[0].groups.has('g/L'), 'leaving out "Hgb external" removes its g/L unit from the unit step');
// renaming the output keeps the unit choices
U.nameChange({ target: { dataset: { f: 'keep' }, value: '1', closest: () => ({ dataset: { i: String(S.labNames.indexOf('Hgb external')) } }) } });
for (const nm of ['Hemoglobin', 'Hb', 'Hgb external']) U.nameChange({ target: { dataset: { f: 'out' }, value: 'Hgb', closest: () => ({ dataset: { i: String(S.labNames.indexOf(nm)) } }) } });
ok(S.unitCh.Hgb && S.unitCh.Hgb[''] === 'default' && !S.unitCh.Hemoglobin && S.unitOpen === 0, 'renaming the output lab to "Hgb" keeps your unit choices');
// a lab TAL doesn't know: you choose the standard unit
const S2 = { lab: { header: 0, map: S.lab.map }, labCfg: {}, rules: {}, labWin: {} };
const rows2 = [H, ['B1', 'Zonulin', 5, 'ng/mL', '2024-02-01'], ['B2', 'Zonulin', 6, 'ng/mL', '2024-02-02'], ['B3', 'Zonulin', 7, 'pg/mL', '2024-02-03']];
const U2 = F(S2, el, E, esc, nonEmpty, () => rows2, () => {}, () => {}, () => {});
U2.buildLabList();
ok(S2.labCfg.Zonulin.include, 'a single unrecognised lab is kept');
const L2 = U2.unitGroups()[0];
ok(L2.std === 'ng/mL' && /Standard unit:/.test(els.unitList.innerHTML), 'unknown lab: the most common unit is the standard unit, and you can change it');
const c2 = U2.unitChoicesCfg();
const kp = E.unitGroup('pg/mL', null).key;
ok(c2.Zonulin.defaultUnit === 'ng/mL' && c2.Zonulin.units[kp] == null && S2.unitOpen === 1, 'unknown lab: pg/mL is the same kind of unit as ng/mL, so it waits for your choice');
const L2b = U2.unitGroups()[0].list.find((g) => g.key === kp);
ok(L2b.convert && L2b.convert.factor === 0.001, 'unknown lab: pg/mL offers an exact conversion to ng/mL (×0.001)');
const labs2 = { Zonulin: { ...S2.labCfg.Zonulin } };
const r2 = E.run({ labRows: rows2, labHeader: 0, labMap: S2.lab.map, labs: labs2, unitReview: true, nameReview: true, unitChoices: { Zonulin: { units: { ...c2.Zonulin.units, [kp]: 'convert' }, defaultUnit: 'ng/mL' } }, anchorMode: 'none', dateOrder: 'auto', censored: 'keep', dup: { exact: true }, random: () => 0.5 });
const b3 = r2.recs.find((x) => x.mrn === 'B3');
ok(!b3.excluded && b3.num === 0.007 && b3.unit === 'ng/mL' && /metric prefixes/.test(b3.factorSrc), 'unknown lab: 7 pg/mL converted by your choice to 0.007 ng/mL, with its source');
console.log(`\n${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
