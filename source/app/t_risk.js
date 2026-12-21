// Second-pass fixes for Stroke and bleeding risk scores (tool-audits/30 H3, H4, M6, M7, L1, M9; Selim's decisions Dec 16 2026:
// "score plus missing count, with safeguards" and "require column and values"). Made-up data only. Run: node t_risk.js
const RT = require('./core.js'); try { require('./stats.js'); } catch (e) {} require('./tools-a.js'); require('./tools-b.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const H = ['id', 'age', 'sex', 'chf', 'htn', 'dm', 'stroke', 'vasc', 'renal', 'liver', 'bleed', 'inr', 'drugs', 'alc'];
const P = { age: 'age', sex: 'sex', female: 'F', chf: 'chf', htn: 'htn', uhtn: 'htn', dm: 'dm', stroke: 'stroke', vasc: 'vasc', renal: 'renal', liver: 'liver', bleed: 'bleed', inr: 'inr', drugs: 'drugs', alc: 'alc' };
const run = (rows, p = P, cols = H) => RT.runTool(RT.byId.riskscores, { main: { cols, rows } }, p, {});
// a column "not chosen" is one TAL cannot guess from its name (an empty choice means "guess" in every tool)
const Hren = (from, to) => H.map((c) => (c === from ? to : c));
const col = (o, n) => { const j = o.table.cols.indexOf(n); return o.table.rows.map((r) => r[j]); };
const notes = (o) => o.report.filter((r) => r.type === 'note').map((r) => r.text || '').join(' | ');
const tiles = (o) => { const t = o.report.find((r) => r.type === 'tiles'); return new Map((t ? t.items : []).map((x) => [x[1], x[0]])); };
const err = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
const row = (o, i, s) => [col(o, s)[i], col(o, `${s} observed points`)[i], col(o, `${s} highest possible`)[i], col(o, `${s} unknown items`)[i], col(o, `${s} status`)[i]];
const all0 = (id) => [id, 50, 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

console.log('--- complete rows score as before ---');
{ const o = run([['A', 80, 'F', 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], all0('B')]);
  ok(JSON.stringify(row(o, 0, 'CHA2DS2-VASc')) === JSON.stringify([9, 9, 9, 0, 'Complete']) && JSON.stringify(row(o, 0, 'HAS-BLED')) === JSON.stringify([9, 9, 9, 0, 'Complete']), 'A1 all items yes, 80-year-old woman: 9 and 9, complete');
  ok(col(o, 'CHA2DS2-VASc')[1] === 0 && col(o, 'HAS-BLED')[1] === 0 && col(o, 'CHA2DS2-VASc status')[1] === 'Complete', 'A1 all items no: 0 and 0, complete'); }

console.log('--- H3 missing or invalid items are never 0 ---');
{ const o = run([['C', 70, 'M', 1, '', 0, 0, 0, 0, 0, 0, 0, 0, 0], ['C2', 70, 'M', 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['C0', 70, 'M', 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]]);
  const c = row(o, 0, 'CHA2DS2-VASc');
  ok(c[0] === '' && c[1] === 2 && c[2] === 3 && c[3] === 1 && /^Unavailable/.test(c[4]), 'A2 blank hypertension: no score; observed 2, highest possible 3, 1 item missing, unavailable');
  ok(col(o, 'CHA2DS2-VASc')[2] === 2 && col(o, 'CHA2DS2-VASc')[0] !== col(o, 'CHA2DS2-VASc')[2], 'A2 a blank is not the same as "no" (the htn=0 row scores 2, the blank row has no score)');
  const h = row(o, 0, 'HAS-BLED'); ok(h[0] === '' && h[1] === 1 && h[2] === 2 && h[3] === 1, 'A2 the same blank leaves HAS-BLED unavailable: observed 1 to highest 2'); }
{ const o = run([['D', 70, 'M', '', '', '', '', '', 0, 0, 0, 0, 0, 0]]);
  ok(JSON.stringify(row(o, 0, 'CHA2DS2-VASc').slice(0, 4)) === JSON.stringify(['', 1, 7, 5]), 'A3 five items blank: observed 1, highest possible 7 (stroke can add 2), 5 missing'); }
{ const vals = [2, -1, 'unknown', '', 'NA', 'maybe', 'positive', 'Y', 'no', '1.0', 'True'];
  const o = run(vals.map((v, i) => [`E${i}`, 50, 'M', v, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
  const sc = col(o, 'CHA2DS2-VASc');
  ok(JSON.stringify(sc) === JSON.stringify(['', '', '', '', '', '', 1, 1, 0, 1, 1]), 'A2 heart failure values: 2, -1, unknown, blank, NA, maybe give no score; positive, Y, 1.0, True give 1; no gives 0');
  ok(/Heart failure 3 missing, 3 invalid/.test(notes(o)) && /Heart failure: "2"/.test(notes(o)) && /not as "no"/.test(notes(o)), 'A2 missing and invalid are counted apart and the invalid values are listed'); }
{ const a = run([['K', 66, 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]]), b = run([['K', 66, 'M', '', '', '', '', '', '', '', '', '', '', '']]);
  ok(col(a, 'CHA2DS2-VASc')[0] === 1 && col(b, 'CHA2DS2-VASc')[0] === '' && col(b, 'CHA2DS2-VASc highest possible')[0] === 7 && col(b, 'HAS-BLED highest possible')[0] === 9, 'A9 an all-"no" row and an all-blank row now differ in the table (score vs unavailable with range)'); }

console.log('--- M7 age is checked ---');
{ const o = run([['F', '', 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['F3', '80 years', 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['F4', '90+', 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['F5', -5, 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['F6', 200, 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['F7', '>89', 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]]);
  const sc = col(o, 'CHA2DS2-VASc'), hb = col(o, 'HAS-BLED');
  ok(sc[0] === '' && col(o, 'CHA2DS2-VASc highest possible')[0] === 2, 'A4 a blank age is unknown: no score, up to 2 points');
  ok(sc[1] === 2 && hb[1] === 1 && sc[2] === 2 && sc[5] === 2, 'A4 "80 years", "90+" and ">89" are read (2 points; HAS-BLED 1)');
  ok(sc[3] === '' && sc[4] === '' && /Ages that are not a number from 0 to 120 were treated as invalid: "-5", "200"/.test(notes(o)), 'A4 ages of -5 and 200 are invalid, not "under 65" or "75 and over"'); }

console.log('--- H4 and M6 sex column and values are required ---');
{ const Pns = { ...P, sex: '' };
  ok(/Choose the Sex column|Sex \(required\)/.test(err(() => run([all0('H')], Pns, Hren('sex', 'xx')))), 'A6 with no sex column the tool stops and asks for it');
  ok(/Type the values in the Sex column that mean female/.test(err(() => run([all0('H')], { ...P, female: '' }))), 'M6 with no female values typed the tool stops (no more guessing from F or W)');
  ok(/typed as both female and male/.test(err(() => run([all0('H')], { ...P, male: 'F, M' }))), 'a value typed as both female and male is refused');
  const o = run([['G', 70, '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['G2', 70, 'F', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['G3', 70, 'Unknown', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['G4', 70, 'false', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['G5', 70, 'Wife?', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['G6', 70, 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], { ...P, male: 'M' });
  ok(JSON.stringify(col(o, 'CHA2DS2-VASc')) === JSON.stringify(['', 2, '', '', '', 1]), 'A5 with female F and male M: blank and Unknown are missing; "false" and "Wife?" are invalid (not female); F scores the point');
  ok(/Sex values that are in neither list were treated as invalid: "false", "Wife\?"/.test(notes(o)), 'A5 values in neither list are named');
  const o2 = run([['G4', 70, 'false', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ['G5', 70, 'Wife?', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]]);
  ok(JSON.stringify(col(o2, 'CHA2DS2-VASc')) === JSON.stringify([1, 1]) && /Counted as not female \(no sex point\): "false", "Wife\?"/.test(notes(o2)), 'M6 with male values left empty, "false" and "Wife?" are not female and are listed (they used to count as female)');
  const o3 = run([all0('Z')], { ...P, female: 'Female' });
  ok(/None of the female values \(female\) appear in "sex"/.test(notes(o3)), 'a female list that matches nothing in the column is flagged'); }
{ const Pna = { ...P, age: '' };
  const o = run([['I', 80, 'M', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], Pna, Hren('age', 'yrs'));
  ok(col(o, 'CHA2DS2-VASc')[0] === '' && col(o, 'CHA2DS2-VASc highest possible')[0] === 2 && /No column chosen for: Age.*no CHA₂DS₂-VASc and no HAS-BLED score can be complete/.test(notes(o)), 'A7 with no age column, age is unknown for everyone (never 0) and the note says no score can be complete'); }
{ const Pnc = { ...P, chf: '' };
  const o = run([['J', 50, 'M', 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], Pnc, Hren('chf', 'cardiac'));
  ok(col(o, 'CHA2DS2-VASc')[0] === '' && col(o, 'HAS-BLED')[0] === 0 && /No column chosen for: Heart failure.*no CHA₂DS₂-VASc score can be complete/.test(notes(o)), 'A8 heart failure not chosen: CHA₂DS₂-VASc unavailable, HAS-BLED (which has no heart failure item) still complete'); }

console.log('--- L1 each cell counted once; tiles use complete scores only ---');
{ const o = run([['L', 70, 'M', 0, '', 0, 0, 0, 0, 0, 0, 0, 0, 0], all0('L2'), ['L3', 80, 'F', 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]]);
  ok(/Hypertension 1 missing/.test(notes(o)) && !/Hypertension 2/.test(notes(o)), 'L1 one blank hypertension cell is counted once, though both scores use it');
  const tl = tiles(o);
  ok(tl.get('complete CHA₂DS₂-VASc') === 2 && tl.get('CHA₂DS₂-VASc unavailable (missing data)') === 1 && tl.get('median CHA₂DS₂-VASc (complete only)') === 2.5, 'tiles count complete and unavailable scores; the median uses complete scores only (0 and 5)');
  ok(!o.table.cols.some((c) => /category|low risk|high risk/i.test(c)), 'no risk category is assigned (no validated cut-offs chosen)'); }

console.log('--- M9 the flags reach the stats-ready export ---');
{ const o = run([['C', 70, 'M', 1, '', 0, 0, 0, 0, 0, 0, 0, 0, 0], all0('B')]);
  const ex = RT.runTool(RT.byId.statsexport, { main: o.table }, {}, {});
  const names = ex.table.cols.join('|');
  ok(/cha2ds2_vasc_status/.test(names) && /cha2ds2_vasc_unknown_items/.test(names) && /cha2ds2_vasc_highest_possible/.test(names), 'M9 status, missing count and highest possible are columns in the export');
  const j = ex.table.cols.indexOf('cha2ds2_vasc'); ok(j >= 0 && (ex.table.rows[0][j] === '' || ex.table.rows[0][j] == null) && ex.table.rows[1][j] === 0, 'M9 the unavailable score is blank in the export, not 0'); }

console.log(`t_risk: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
