/* Tools: clinical variables, analysis, setup and export, writing. */
(function (root) {
  const RT = root.RT || require('./core.js');
  const REF = root.RTRef || require('./refdata.js');
  const St = root.RTStats || require('./stats.js');
  const E = RT.E;
  const MRN = /^(mrn|patient.?(id|number|no)|pat.?id|clinic.?(no|number)|record.?id|subject.?id|study.?id|id)$/i;
  const yes = (v) => RT.truthy(v) === true || (RT.num(v) != null && RT.num(v) > 0);

  /* ================= Clinical variables ================= */
  RT.tool({
    id: 'phenotype', group: 'clinical', name: 'Phenotype builder', icon: 'layers',
    desc: 'Defines a condition from several sources at once, for example hypertension = an I10 code, or 2 systolic readings of 140 or more, or an antihypertensive. Each patient gets Yes/No and which rules were met.',
    inputs: [{ key: 'main', label: 'Patients (one row per patient)' }],
    params: [{ key: 'mrn', label: 'Patient ID', type: 'col', guess: MRN, need: true }, { key: 'name', label: 'Phenotype name', type: 'text', def: 'Hypertension' },
      { key: 'crit', label: 'Rules', type: 'list', def: [], fields: [{ key: 'label', label: 'Name', type: 'text' }, { key: 'table', label: 'Table', type: 'table' }, { key: 'col', label: 'Column', type: 'tcol' }, { key: 'test', label: 'Test', type: 'select', options: [['code', 'code starts with'], ['text', 'text contains'], ['ge', 'number at least'], ['le', 'number at most'], ['yes', 'is yes / 1']] }, { key: 'value', label: 'Value(s)', type: 'text' }, { key: 'n', label: 'Times needed', type: 'num' }, { key: 'idcol', label: 'Patient ID column (blank = guess)', type: 'tcol' }, { key: 'datecol', label: 'Date column (blank = guess)', type: 'tcol' }] },
      { key: 'combine', label: 'Phenotype is Yes when', type: 'select', def: 'any', options: [['any', 'any rule is met'], ['all', 'all rules are met'], ['k2', 'at least 2 rules are met']] },
      { key: 'idx', label: 'Index date column (optional, limits rules to a window)', type: 'col', guess: /index|anchor/i }, { key: 'before', label: 'Days before index', type: 'num', def: 365 }, { key: 'after', label: 'Days after index', type: 'num', def: 0 }],
    run(I, P, ctx) {
      const t = RT.copy(I.main), im = RT.ci(t, P.mrn), ii = RT.ci(t, P.idx);
      const tables = (ctx.ws && ctx.ws.tables) || {}; const crit = (P.crit || []).filter((c) => c.table && c.col);
      if (!crit.length) throw new Error('Add at least one rule: pick a table, a column and a test.');
      // shared fixes A (exact IDs, blank never matches), C (rule columns can be chosen; better guesses; columns used are reported),
      // H (negated text matches are counted and flagged, still counted as before), I (code ranges, several codes per cell), J (blank values stop)
      const idxOf = new Map(); t.rows.forEach((r) => { const m = RT.mrn(r[im]); if (m) idxOf.set(m, ii >= 0 ? RT.date(r[ii]) : null); });
      if (ii >= 0) { if (P.before === '' || P.before == null || P.after === '' || P.after == null) throw new Error('Fill in "Days before index" and "Days after index" (0 is allowed), or clear the index date column.'); }
      const used = [], notes = [];
      const NEG = /\b(no|not|denies|denied|without|negative for|free of|absence of|ruled out|r\/o)\b[^.;:]{0,40}$/i;
      const hitsPer = crit.map((c, k) => {
        const T = tables[c.table] || (ctx.tableByName ? ctx.tableByName(c.table) : null); if (!T) throw new Error(`Rule ${k + 1}: the table "${c.table}" is not loaded.`);
        const pick = (chosen, guess, what) => { if (chosen) { const j = RT.ci(T, chosen); if (j < 0) throw new Error(`Rule ${k + 1}: ${what} column "${chosen}" is not in ${c.table}. Choose it again.`); return [j, false]; } const g = guess(); return [g ? RT.ci(T, g) : -1, !!g]; };
        const [cm, cmG] = pick(c.idcol, () => RT.guessCol(T.cols, [MRN, /mrn|patient|subject|record/i], /visit|encounter|accession|order|date|name/i), 'patient ID');
        if (cm < 0) throw new Error(`Rule ${k + 1}: TAL can't tell which column of ${c.table} holds the patient ID. Choose it in the rule.`);
        const [cd, cdG] = pick(c.datecol, () => RT.guessCol(T.cols, /date|time/i, /birth|\bdob\b|death|died/i), 'date');
        const cc = RT.ci(T, c.col); if (cc < 0) throw new Error(`Rule ${k + 1}: column "${c.col}" is not in ${c.table}.`);
        if ((c.test === 'ge' || c.test === 'le') && (RT.num(c.value) == null)) throw new Error(`Rule ${k + 1}: type the number to compare with.`);
        const vals = c.test === 'code' ? RT.codeList(c.value || '') : String(c.value || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
        if (c.test === 'code' && vals.bad.length) throw new Error(`Rule ${k + 1}: TAL could not read ${vals.bad.map((x) => `"${x}"`).join(', ')} as a code or range. Type it another way (for example I60-I69).`);
        const test = (v) => c.test === 'code' ? RT.codeHit(v, vals) : c.test === 'text' ? vals.some((x) => RT.lc(v).includes(x)) : c.test === 'ge' ? RT.num(v) != null && RT.num(v) >= +c.value : c.test === 'le' ? RT.num(v) != null && RT.num(v) <= +c.value : yes(v);
        const cnt = new Map(); let negHits = 0, blankIds = 0;
        for (const r of T.rows) {
          if (!test(r[cc])) continue; const m = RT.mrn(r[cm]); if (!m) { blankIds++; continue; } const ix = idxOf.get(m);
          if (ii >= 0 && ix != null && cd >= 0) { const d = RT.date(r[cd]); if (d == null) continue; const dd = RT.days(ix, d); if (dd < -(+P.before) || dd > +P.after) continue; }
          if (c.test === 'text') { const low = RT.lc(r[cc]); if (vals.some((x) => { const at = low.indexOf(x); return at >= 0 && NEG.test(low.slice(0, at)); })) negHits++; }
          cnt.set(m, (cnt.get(m) || 0) + 1);
        }
        const label = c.label || `${c.col} ${c.test} ${c.value || ''}`.trim();
        used.push(`Rule ${k + 1} (${label}): patient ID "${T.cols[cm]}"${cmG ? ' (guessed)' : ''}${ii >= 0 ? `, date ${cd >= 0 ? `"${T.cols[cd]}"${cdG ? ' (guessed)' : ''}` : 'none (window not applied)'}` : ''}`);
        if (negHits) notes.push(`Rule ${k + 1}: ${negHits} matching row${negHits > 1 ? 's look' : ' looks'} negated ("no", "denies", "without"... before the word). "Text contains" still counts ${negHits > 1 ? 'them' : 'it'}; check those rows.`);
        if (blankIds) notes.push(`Rule ${k + 1}: ${blankIds} matching row${blankIds > 1 ? 's have' : ' has'} no patient ID and ${blankIds > 1 ? 'were' : 'was'} not counted.`);
        return { label, n: Math.max(1, +c.n || 1), cnt };
      });
      const blankPts = t.rows.filter((r) => !RT.mrn(r[im])).length; if (blankPts) notes.push(`${blankPts} patient row${blankPts > 1 ? 's have' : ' has'} no patient ID, so no rule can be met for ${blankPts > 1 ? 'them' : 'it'} (shown as No).`);
      const need = P.combine === 'all' ? crit.length : P.combine === 'k2' ? 2 : 1; const R = [], W = []; const per = hitsPer.map(() => 0); let pos = 0;
      for (const r of t.rows) { const m = RT.mrn(r[im]); const met = hitsPer.map((h, k) => { const ok = !!m && (h.cnt.get(m) || 0) >= h.n; if (ok) per[k]++; return ok; }); const y = met.filter(Boolean).length >= need; if (y) pos++; R.push(y ? 'Yes' : 'No'); W.push(hitsPer.filter((_, k) => met[k]).map((h) => h.label).join('; ')); }
      RT.addCol(t, P.name || 'Phenotype', R); RT.addCol(t, `${P.name || 'Phenotype'}: rules met`, W);
      return { table: t, report: [RT.tiles([[t.rows.length, 'patients'], [pos, `${P.name || 'phenotype'} = Yes`], [t.rows.length ? RT.round((pos / t.rows.length) * 100, 1) + '%' : '', 'share']]), RT.bars('Patients meeting each rule', hitsPer.map((h, k) => [h.label, per[k]])), RT.note(`Columns used. ${used.join('. ')}. Choose the ID and date columns in a rule if a guess is wrong.`), ...notes.map((x) => RT.note(x))] };
    },
  });
  RT.tool({
    id: 'comorb', group: 'clinical', name: 'Comorbidity scores', icon: 'heart',
    desc: 'Charlson index (Charlson and updated Quan weights) and Elixhauser categories with the van Walraven score, from ICD-10 diagnosis codes.',
    inputs: [{ key: 'main', label: 'Diagnoses (MRN, ICD-10 code, date)' }, { key: 'other', label: 'Patients with index date (optional)', need: false }],
    params: [{ key: 'mrn', label: 'Diagnoses: patient ID', type: 'col', guess: MRN, need: true }, { key: 'code', label: 'Diagnoses: ICD-10 code', type: 'col', guess: [/icd/i, /code|\bdx\b|diag/i], not: /date|time|desc|name|text/i, need: true }, { key: 'date', label: 'Diagnoses: date', type: 'col', guess: [/(diag|dx|code|encounter|visit|service|admi|event).*(date|time)|(date|time).*(diag|dx|code|encounter|visit|service)/i, /date/i], not: /birth|\bdob\b|death|died/i },
      { key: 'pmrn', label: 'Patients: ID', type: 'col', of: 'other', guess: MRN }, { key: 'pidx', label: 'Patients: index date', type: 'col', of: 'other', guess: [/index|anchor/i, /date/i], not: /birth|\bdob\b|death|died/i },
      { key: 'look', label: 'Use codes from this many days before the index date (blank = all before)', type: 'num', def: 365 },
      { key: 'which', label: 'Scores', type: 'select', def: 'both', options: [['both', 'Charlson and Elixhauser'], ['charlson', 'Charlson only'], ['elix', 'Elixhauser only']] }],
    run(I, P) {
      const D = I.main, dm = RT.ci(D, P.mrn), dc = RT.ci(D, P.code), dd = RT.ci(D, P.date);
      const CH = REF.CHARLSON.map(([k, n, c, w1, w2]) => ({ k, n, pre: RT.codeList(c), w1, w2 })), EL = REF.ELIX.map(([k, n, c, w]) => ({ k, n, pre: RT.codeList(c), w }));
      let pts = null, idx = new Map();
      if (I.other && P.pmrn) { const O = I.other, om = RT.ci(O, P.pmrn), oi = RT.ci(O, P.pidx); pts = O.rows.map((r) => RT.mrn(r[om])); if (oi >= 0) O.rows.forEach((r) => { const m = RT.mrn(r[om]); if (m) idx.set(m, RT.date(r[oi])); }); }
      const per = new Map(); let used = 0, skipped = 0, badD = 0, blankD = 0; // shared fix D: unreadable dates counted apart; A: blank IDs never match
      for (const r of D.rows) {
        const m = RT.mrn(r[dm]); if (!m) { blankD++; continue; } const ix = idx.get(m);
        if (ix != null && dd >= 0) { const d = RT.date(r[dd]); if (d == null) { badD++; continue; } if (d > ix + RT.DAY - 1 || (P.look !== '' && P.look != null && RT.days(d, ix) > +P.look)) { skipped++; continue; } }
        used++; const s = per.get(m) || per.set(m, new Set()).get(m); const code = r[dc];
        for (const c of CH) if (RT.codeHit(code, c.pre)) s.add('c_' + c.k);
        for (const c of EL) if (RT.codeHit(code, c.pre)) s.add('e_' + c.k);
      }
      const ids = pts || [...per.keys()]; const cols = ['MRN'], rows = [];
      const doC = P.which !== 'elix', doE = P.which !== 'charlson';
      if (doC) cols.push(...CH.map((c) => `CCI: ${c.n}`), 'Charlson index', 'Charlson index (Quan 2011 weights)');
      if (doE) cols.push(...EL.map((c) => `Elix: ${c.n}`), 'Elixhauser count', 'Elixhauser van Walraven score');
      const scores = [];
      for (const m of ids) {
        const s = per.get(m) || new Set(); const row = [m];
        if (doC) {
          const has = (k) => s.has('c_' + k);
          const flags = CH.map((c) => { if (c.k === 'mld' && has('msld')) return 0; if (c.k === 'diab' && has('diabwc')) return 0; if (c.k === 'canc' && has('metacanc')) return 0; return has(c.k) ? 1 : 0; });
          row.push(...flags, CH.reduce((t, c, i) => t + flags[i] * c.w1, 0), CH.reduce((t, c, i) => t + flags[i] * c.w2, 0)); scores.push(row[row.length - 2]);
        }
        if (doE) {
          const has = (k) => s.has('e_' + k);
          const flags = EL.map((c) => { if (c.k === 'diabunc' && has('diabc')) return 0; if (c.k === 'solidtum' && has('metacanc')) return 0; if (c.k === 'hypunc' && has('hypc')) return 0; return has(c.k) ? 1 : 0; });
          row.push(...flags, flags.reduce((a, b) => a + b, 0), EL.reduce((t, c, i) => t + flags[i] * c.w, 0));
        }
        rows.push(row);
      }
      const dist = new Map(); scores.forEach((x) => { const k = x >= 5 ? '5 or more' : String(x); dist.set(k, (dist.get(k) || 0) + 1); });
      return { table: { cols, rows }, report: [RT.tiles([[rows.length, 'patients'], [used, 'codes used'], [skipped, 'codes outside the window'], [badD, 'codes with an unreadable date (not used)'], [scores.length ? St.median(scores) : '', 'median Charlson index']]), doC ? RT.bars('Patients by Charlson index', [...dist].sort((a, b) => (a[0] > b[0] ? 1 : -1))) : RT.note(''),
        RT.note(`Columns used: patient ID "${P.mrn}", code "${P.code}"${P.date ? `, date "${P.date}"` : ''}${I.other && P.pidx ? `, index date "${P.pidx}"` : ''}. A cell with several codes is read code by code.${blankD ? ` ${blankD} diagnosis row${blankD > 1 ? 's have' : ' has'} no patient ID and ${blankD > 1 ? 'were' : 'was'} not used.` : ''}`),
        RT.note('ICD-10 only, using the Quan 2005 coding algorithms. Mild liver disease, uncomplicated diabetes and non-metastatic cancer are not counted when the more severe form is present. Check the code lists against your reference before publication.')] };
    },
  });
  RT.tool({
    id: 'riskscores', group: 'clinical', name: 'Stroke and bleeding risk scores', icon: 'heart',
    desc: 'CHA₂DS₂-VASc and HAS-BLED from yes/no and age columns you already have.',
    inputs: [{ key: 'main', label: 'Patients' }],
    params: [{ key: 'age', label: 'Age', type: 'col', guess: /^age/i }, { key: 'sex', label: 'Sex', type: 'col', guess: /^sex|gender/i }, { key: 'chf', label: 'Heart failure', type: 'col', guess: /chf|heart.?fail/i }, { key: 'htn', label: 'Hypertension', type: 'col', guess: /htn|hypertens/i },
      { key: 'dm', label: 'Diabetes', type: 'col', guess: /diab|dm$/i }, { key: 'stroke', label: 'Prior stroke, TIA or thromboembolism', type: 'col', guess: /stroke|\btia\b|thrombo|embol/i, not: /dementia|risk|score|outcome|follow/i }, { key: 'vasc', label: 'Vascular disease (MI, PAD, aortic plaque)', type: 'col', guess: [/^vascular|vascular dis|peripheral art|\bpad\b|\bcad\b|\bmi\b|myocard|aortic plaque/i, /vasc/i], not: /cerebro|risk|score|outcome|follow/i },
      { key: 'renal', label: 'HAS-BLED: abnormal renal function', type: 'col', guess: /renal|ckd|dialysis/i }, { key: 'liver', label: 'HAS-BLED: abnormal liver function', type: 'col', guess: /liver|cirrho/i }, { key: 'bleed', label: 'HAS-BLED: prior major bleeding', type: 'col', guess: /bleed/i, not: /follow|outcome|after|within|post|incident|new|\bat\b|\d+\s*(y|yr|year|mo|month|d|day)/i },
      { key: 'inr', label: 'HAS-BLED: labile INR', type: 'col', guess: /labile/i }, { key: 'drugs', label: 'HAS-BLED: antiplatelet or NSAID use', type: 'col', guess: /antiplatelet|nsaid|aspirin/i }, { key: 'alc', label: 'HAS-BLED: alcohol (8+ drinks a week)', type: 'col', guess: /alcohol|etoh/i }],
    run(I, P) {
      const t = RT.copy(I.main), g = (r, k) => (P[k] ? r[RT.ci(t, P[k])] : null); const A = [], B = []; const miss = new Set();
      for (const r of t.rows) {
        const age = RT.num(g(r, 'age')), fem = /^f|^w|^2$/i.test(RT.str(g(r, 'sex')).trim()); const y = (k) => { if (!P[k]) { miss.add(k); return 0; } return yes(g(r, k)) ? 1 : 0; };
        A.push((age >= 75 ? 2 : age >= 65 ? 1 : 0) + (fem ? 1 : 0) + y('chf') + y('htn') + y('dm') + 2 * y('stroke') + y('vasc'));
        B.push(y('htn') + y('renal') + y('liver') + y('stroke') + y('bleed') + y('inr') + (age > 65 ? 1 : 0) + y('drugs') + y('alc'));
      }
      RT.addCol(t, 'CHA2DS2-VASc', A); RT.addCol(t, 'HAS-BLED', B);
      const usedCols = this.params.filter((p) => P[p.key]).map((p) => `${p.label.replace(/^HAS-BLED: /, '')} = "${P[p.key]}"`); // shared fix C: show which column fed each item
      return { table: t, report: [RT.tiles([[RT.round(St.median(A), 1), 'median CHA₂DS₂-VASc'], [RT.round(St.median(B), 1), 'median HAS-BLED']]), RT.note(`Columns used: ${usedCols.join('; ')}. TAL fills these from column names; check each is a baseline history column, not a lab value or a follow-up outcome.`), RT.note(miss.size ? `No column chosen for: ${[...miss].join(', ')}. Those items counted as 0, so scores may be too low.` : 'HAS-BLED "H" here is any hypertension; the score defines it as uncontrolled (systolic over 160).')] };
    },
  });
  RT.tool({
    id: 'scales', group: 'clinical', name: 'Scale scorer', icon: 'list',
    desc: 'Totals NIHSS, PHQ-9, GAD-7, MoCA, mRS, Barthel and Epworth from item columns, with severity bands, range checks, reverse-scored items and a rule for missing items.',
    inputs: [{ key: 'main', label: 'Table with one column per item' }],
    params: [{ key: 'scale', label: 'Scale', type: 'select', def: 'phq9', options: [...Object.entries(REF.SCALES).map(([k, v]) => [k, v.name]), ['custom', 'My own scale']] },
      { key: 'items', label: 'Item columns, in order', type: 'cols', guess: /^(item|q|phq|gad|moca|nihss|ess)[\s_-]*(q|item)?[\s_-]*\d+$/i, help: 'Tick them in the scale\'s item order.' },
      { key: 'edu', label: 'MoCA: years of education column (adds 1 point if 12 or fewer)', type: 'col', guess: /edu/i },
      { key: 'maxMiss', label: 'Items allowed missing (total prorated)', type: 'num', def: 0 },
      { key: 'min', label: 'My own scale: lowest item value', type: 'num', def: 0 }, { key: 'max', label: 'My own scale: highest item value', type: 'num', def: 4 },
      { key: 'rev', label: 'Reverse-scored items (numbers, e.g. 2, 5)', type: 'text', def: '' }, { key: 'name', label: 'Total column name', type: 'text', def: '' }],
    run(I, P) {
      const t = RT.copy(I.main), S0 = REF.SCALES[P.scale]; const cols = P.items || [];
      if (!cols.length) throw new Error('Tick the item columns, in order.');
      if (!S0 && (RT.num(P.min) == null || RT.num(P.max) == null)) throw new Error('My own scale: fill in the lowest and highest item values.'); // shared fix J
      const spec = S0 ? S0.items : cols.map((c) => [c, +P.min, +P.max]);
      if (S0 && cols.length !== spec.length) throw new Error(`${S0.name} has ${spec.length} items; you ticked ${cols.length} columns.`);
      const rev = new Set(String(P.rev || '').split(/[,\s]+/).map((x) => +x - 1).filter((x) => x >= 0));
      const js = cols.map((c) => RT.ci(t, c)), je = RT.ci(t, P.edu); const tot = [], band = [], n = [], flag = []; let outR = 0;
      for (const r of t.rows) {
        const vals = js.map((j, k) => { const v = RT.num(r[j]); if (v == null) return null; const [, lo, hi] = spec[k]; if (v < lo || v > hi) { outR++; return 'bad'; } return rev.has(k) ? lo + hi - v : v; });
        const bad = vals.includes('bad'), have = vals.filter((v) => typeof v === 'number'); const missN = vals.length - have.length;
        let total = '';
        if (!bad && missN <= (+P.maxMiss || 0) && have.length) { total = missN ? Math.round((St.sum(have) / have.length) * vals.length) : St.sum(have); if (S0 && S0.edu && je >= 0) { const ed = RT.num(r[je]); if (ed != null && ed <= 12 && total < 30) total += 1; } }
        tot.push(total); n.push(have.length);
        const b = S0 && total !== '' ? (S0.bands.find(([lo, hi]) => total >= lo && total <= hi) || [])[2] || '' : ''; band.push(b);
        const f = []; if (bad) f.push('item outside its range'); if (missN > (+P.maxMiss || 0)) f.push(`${missN} items missing`);
        if (S0 && S0.flag && typeof vals[S0.flag.item] === 'number' && vals[S0.flag.item] >= S0.flag.min) f.push(S0.flag.text);
        flag.push(f.join('; '));
      }
      const nm = P.name || `${S0 ? S0.name : 'Scale'} total`;
      RT.addCol(t, nm, tot); if (S0) RT.addCol(t, `${S0.name} category`, band); RT.addCol(t, `${S0 ? S0.name : 'Scale'} items answered`, n); RT.addCol(t, `${S0 ? S0.name : 'Scale'} flags`, flag);
      const bc = new Map(); band.forEach((b) => b && bc.set(b, (bc.get(b) || 0) + 1));
      const scored = tot.filter((x) => x !== '');
      return { table: t, report: [RT.tiles([[scored.length, 'scored'], [t.rows.length - scored.length, 'not scored'], [outR, 'item values out of range'], [scored.length ? RT.round(St.median(scored), 1) : '', 'median total']]), S0 ? RT.bars('Patients per category', S0.bands.map((b) => [b[2], bc.get(b[2]) || 0])) : RT.note(''), RT.note(S0 && S0.note ? S0.note : '')] };
    },
  });
  // ---- report text miner ----
  const NEG_PRE = ['no', 'not', 'without', 'negative for', 'absence of', 'absent', 'free of', 'no evidence of', 'no signs? of', 'no definite', 'no new', 'denies', 'ruled out', 'rules out', 'resolution of', 'resolved', 'no acute'];
  const NEG_POST = ['is absent', 'are absent', 'not seen', 'not identified', 'not present', 'not demonstrated', 'not visualized', 'is excluded', 'ruled out', 'has resolved', 'have resolved', 'resolved'];
  const UNC = ['possible', 'possibly', 'probable', 'probably', 'may represent', 'might', 'suspicious for', 'suspected', 'cannot be excluded', 'can not be excluded', 'not excluded', 'questionable', 'equivocal', 'likely', 'suggestive of', 'concern for', 'versus', 'vs\\.?', 'differential', 'indeterminate', 'borderline'];
  const TERM = ['but', 'however', 'although', 'though', 'except', 'aside from', 'apart from', 'which', 'with the exception of'];
  const rx = (list) => new RegExp(`\\b(${list.join('|')})\\b`, 'i');
  const NEG_PRE_RE = new RegExp(`\\b(${NEG_PRE.join('|')})\\b(?![\\s\\S]*\\b(${TERM.join('|')})\\b)`, 'i'), NEG_POST_RE = new RegExp(`^[^.;]{0,25}\\b(${NEG_POST.join('|')})\\b`, 'i'), UNC_RE = rx(UNC);
  const FINDINGS = {
    cmb: { name: 'Microbleeds', terms: ['microbleeds?', 'micro-bleeds?', 'microhemorrhages?', 'microhaemorrhages?', 'cmbs?', 'cerebral microbleeds?', 'punctate (?:foci|areas?) of (?:susceptibility|blooming|hemosiderin)'], count: true },
    css: { name: 'Cortical superficial siderosis', terms: ['superficial siderosis', 'cortical siderosis', 'css', 'hemosiderin staining (?:along|of) the (?:sulci|cortex|convexity)'] },
    ich: { name: 'Intracerebral hemorrhage', terms: ['intracerebral hemorrhage', 'intracerebral haemorrhage', 'intraparenchymal hemorrhage', 'parenchymal hemorrhage', 'ich', 'hematoma', 'lobar hemorrhage'] },
    sah: { name: 'Subarachnoid hemorrhage', terms: ['subarachnoid hemorrhage', 'subarachnoid haemorrhage', 'sah', 'convexity sah', 'csah'] },
    infarct: { name: 'Infarct', terms: ['infarcts?', 'infarction', 'ischemic stroke', 'restricted diffusion', 'diffusion restriction'] },
    acute: { name: 'Acute infarct', terms: ['acute infarcts?', 'acute ischemi[ac]', 'acute stroke', 'restricted diffusion', 'diffusion restriction'] },
    lacune: { name: 'Lacunes', terms: ['lacunes?', 'lacunar infarcts?', 'lacunar'] },
    wmh: { name: 'White matter hyperintensity', terms: ['white matter hyperintensit(?:y|ies)', 'wmh', 'leukoaraiosis', 'white matter disease', 'small vessel ischemic (?:disease|changes)', 'periventricular hyperintensit(?:y|ies)', 'microangiopathic changes'] },
    fazekas: { name: 'Fazekas grade', terms: ['fazekas'], grade: /fazekas(?:\s+(?:grade|score|scale|scale grade))?\s*(?:of|=|:)?\s*(\d)/i },
    aneurysm: { name: 'Aneurysm', terms: ['aneurysms?'], size: true },
    atrophy: { name: 'Atrophy', terms: ['atrophy', 'volume loss', 'atrophic'] },
    shift: { name: 'Midline shift', terms: ['midline shift', 'mass effect'], size: true },
    edema: { name: 'Edema', terms: ['edema', 'oedema', 'vasogenic'] },
    enh: { name: 'Enhancement', terms: ['enhancement', 'enhancing'] },
  };
  RT.REPORT_FINDINGS = FINDINGS;
  // shared fix H (Tool 17 X1-X3). A negation word covers the rest of its clause (no 7-word limit), and stops where a new,
  // affirmed finding starts: a comma, "and" or "with" followed by a count or describing word ("No hemorrhage, scattered
  // microbleeds"), or a "there is" / "is seen" phrase. Plain list items keep the negation ("No infarct, hemorrhage or microbleeds").
  const POSCUE = '(?:\\d+|one|single|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|few|a few|multiple|numerous|innumerable|countless|scattered|a|an|mild|moderate|severe|small|large|tiny|extensive|chronic|old|subacute|punctate|focal|bilateral|lobar|deep|right|left|there)\\b';
  const NEG_BREAK_RE = new RegExp(`(?:,\\s*(?:and\\s+|with\\s+)?|\\b(?:and|with|plus)\\s+)(?=${POSCUE})|\\b(?:is|are|was|were)\\s+(?:seen|noted|present|identified|demonstrated|visualized|evident)\\b|\\bthere\\s+(?:is|are)\\b`, 'gi');
  const clauseHead = (head) => { let cut = 0, b; NEG_BREAK_RE.lastIndex = 0; while ((b = NEG_BREAK_RE.exec(head))) { cut = b.index + b[0].length; if (!b[0].length) NEG_BREAK_RE.lastIndex++; } return head.slice(cut); };
  // "Microbleeds: none", "Microbleeds: 0", "Microbleeds - absent" (structured templates) read as Absent; "Microbleeds: 3" gives the count
  const COLON_NEG_RE = /^\s*[:=\-–]\s*(?:none|no|nil|absent|negative|not seen|not identified|0)\b(?![.,]\d)/i, COLON_NUM_RE = /^\s*[:=]\s*(\d+)\b(?![.,]\d)/;
  const WORDNUM = { one: 1, single: 1, a: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  RT.mineText = (text, finding) => {
    const sents = RT.str(text).replace(/\r/g, '').split(/(?<=[.;!?])\s+|\n+/); let status = '', count = null, grade = null, size = null, snip = '';
    const termRe = new RegExp(`\\b(${finding.terms.join('|')})\\b`, 'gi'); const rank = { present: 3, uncertain: 2, absent: 1, '': 0 };
    for (const s of sents) {
      termRe.lastIndex = 0; let m;
      while ((m = termRe.exec(s))) {
        const pre = s.slice(Math.max(0, m.index - 60), m.index).replace(/[()]/g, ' '), post = s.slice(m.index + m[0].length);
        const head = clauseHead(s.slice(0, m.index).replace(/[()]/g, ' '));
        const preWords = head.split(/\s+/).slice(-7).join(' ');
        let st = 'present';
        if (NEG_PRE_RE.test(head) || NEG_POST_RE.test(post) || COLON_NEG_RE.test(post)) st = 'absent'; else if (UNC_RE.test(preWords) || /^[^.;]{0,20}\b(cannot be excluded|not excluded|is possible|is suspected|versus)\b/i.test(post)) st = 'uncertain';
        if (rank[st] > rank[status]) { status = st; snip = s.trim().slice(0, 160); }
        if (st === 'present') {
          if (finding.count && COLON_NUM_RE.test(post)) count = Math.max(typeof count === 'number' ? count : 0, +post.match(COLON_NUM_RE)[1]);
          else if (finding.count) { const c = (pre.split(/\s+/).slice(-4).join(' ').match(/(\d+|one|single|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|few|multiple|numerous|innumerable|scattered|countless)\s*(?:\w+\s+){0,3}$/i)); if (c) { const w = c[1].toLowerCase(); const v = /^\d+$/.test(w) ? +w : WORDNUM[w] ?? w; if (typeof v === 'number') count = Math.max(count || 0, v); else if (count == null) count = w; } }
          if (finding.size) { const z = s.slice(m.index).match(/(\d+(?:\.\d+)?)\s*(mm|cm)\b/i) || pre.match(/(\d+(?:\.\d+)?)\s*(mm|cm)\b(?!.*\d\s*(mm|cm))/i); if (z) { const v = +z[1] * (z[2].toLowerCase() === 'cm' ? 10 : 1); size = Math.max(size || 0, v); } }
        }
      }
      if (finding.grade) { const g = s.match(finding.grade); if (g) { grade = Math.max(grade ?? 0, +g[1]); if (rank.present > rank[status]) { status = 'present'; snip = s.trim().slice(0, 160); } } }
    }
    if (finding.grade && grade === 0) status = 'absent';
    return { status, count, grade, size, snip };
  };
  RT.tool({
    id: 'textmine', group: 'clinical', name: 'Report text miner', icon: 'search',
    desc: 'Reads radiology or clinical report text and pulls findings such as microbleed count, Fazekas grade, siderosis, hemorrhage, infarcts and aneurysm size. "No microbleeds" counts as absent; "possible microbleed" as uncertain.',
    inputs: [{ key: 'main', label: 'Reports (one row per report)' }],
    params: [{ key: 'text', label: 'Report text column', type: 'col', guess: /text|impression|finding|narrative|note|report/i, not: /date|time|mrn|\bid\b|number/i, need: true },
      { key: 'find', label: 'Findings to look for', type: 'multi', def: ['cmb', 'css', 'ich', 'fazekas', 'lacune', 'aneurysm'], options: Object.entries(FINDINGS).map(([k, v]) => [k, v.name]) },
      { key: 'custom', label: 'Your own findings: Name: term, term', type: 'textarea', def: '', help: 'Example  Cavernoma: cavernoma, cavernous malformation' },
      { key: 'snip', label: 'Add the sentence each finding came from', type: 'bool', def: true }],
    run(I, P) {
      const t = RT.copy(I.main), j = RT.ci(t, P.text);
      const list = (P.find || []).map((k) => FINDINGS[k]).filter(Boolean);
      for (const l of RT.lines(P.custom)) { const m = l.match(/^([^:]+):(.*)$/); if (m) list.push({ name: m[1].trim(), terms: m[2].split(',').map((x) => x.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean) }); }
      if (!list.length) throw new Error('Pick at least one finding.');
      const summary = [];
      for (const f of list) {
        const res = t.rows.map((r) => RT.mineText(r[j], f));
        RT.addCol(t, f.name, res.map((x) => x.status === 'present' ? 'Present' : x.status === 'absent' ? 'Absent' : x.status === 'uncertain' ? 'Uncertain' : 'Not mentioned'));
        if (f.count) RT.addCol(t, `${f.name} count`, res.map((x) => x.count ?? ''));
        if (f.grade) RT.addCol(t, `${f.name} (number)`, res.map((x) => x.grade ?? ''));
        if (f.size) RT.addCol(t, `${f.name} size (mm)`, res.map((x) => x.size ?? ''));
        if (P.snip) RT.addCol(t, `${f.name} source sentence`, res.map((x) => x.snip));
        summary.push([f.name, ...['present', 'uncertain', 'absent', ''].map((s) => res.filter((x) => x.status === s).length)]);
      }
      return { table: t, extras: [{ name: 'Findings summary', table: RT.table(['Finding', 'Present', 'Uncertain', 'Absent', 'Not mentioned'], summary) }],
        report: [{ type: 'stack', title: 'Reports by result', rows: summary, keys: ['Present', 'Uncertain', 'Absent', 'Not mentioned'] }, RT.note('Rule-based reading, not a trained model. Check a random sample by hand (the chart review sampler is on the list) and report its agreement before using the columns in a paper.')] };
    },
  });

  /* ================= Analysis ================= */
  const describeNum = (a) => `${RT.fmt(St.mean(a))} ± ${RT.fmt(St.sd(a))}; median ${RT.fmt(St.median(a))} [${RT.fmt(St.quantile(a, 0.25))}–${RT.fmt(St.quantile(a, 0.75))}]`;
  RT.tool({
    id: 'testchoose', group: 'analysis', name: 'Test chooser', icon: 'compass',
    desc: 'Tells you which statistical test fits your question and, if you give it your table, runs it: t-test, Mann-Whitney, ANOVA, Kruskal-Wallis, chi-square, Fisher, paired tests and correlations.',
    inputs: [{ key: 'main', label: 'Table (optional: to run the test)', need: false }],
    params: [{ key: 'goal', label: 'What do you want to know?', type: 'select', def: 'compare', options: [['compare', 'Does an outcome differ between groups?'], ['paired', 'Did a value change in the same patients (before vs after)?'], ['relate', 'Are two measurements related?']] },
      { key: 'out', label: 'Outcome column', type: 'col' }, { key: 'grp', label: 'Group column (or the "after" / second measurement)', type: 'col' },
      { key: 'otype', label: 'Outcome type', type: 'select', def: 'auto', options: [['auto', 'Work it out from the data'], ['num', 'Numbers'], ['ord', 'Ordered categories or scores (e.g. mRS)'], ['cat', 'Categories (yes/no, type)']] },
      { key: 'ng', label: 'Without data: number of groups', type: 'select', def: '2', options: [['2', 'Two'], ['3', 'Three or more']] }, { key: 'normal', label: 'Without data: is the outcome roughly normal?', type: 'select', def: 'unsure', options: [['yes', 'Yes'], ['no', 'No or skewed'], ['unsure', 'Not sure']] }],
    pipe: false,
    run(I, P) {
      const t = I.main, rep = [], rows = [];
      const advise = (kind, ng, paired, normal) => {
        if (P.goal === 'relate') return kind === 'num' && normal ? ['Pearson correlation', 'Spearman correlation if skewed or with outliers'] : ['Spearman correlation', 'Kendall tau for small samples with many ties'];
        if (kind === 'cat') return paired ? ['McNemar test', 'for 2 categories measured twice'] : ['Chi-square test', "Fisher's exact test when an expected count is under 5"];
        if (paired) return kind === 'num' && normal ? ['Paired t-test', 'Wilcoxon signed-rank if the differences are skewed'] : ['Wilcoxon signed-rank test', 'paired t-test if the differences look normal'];
        if (ng === 2) return kind === 'num' && normal ? ["Welch's t-test", 'Mann-Whitney U if skewed; Welch does not assume equal variances'] : ['Mann-Whitney U test', "Welch's t-test if roughly normal"];
        return kind === 'num' && normal ? ['One-way ANOVA', 'Kruskal-Wallis if skewed; follow with pairwise tests corrected for multiple comparisons'] : ['Kruskal-Wallis test', 'then pairwise Mann-Whitney with a multiple-comparison correction'];
      };
      if (!t || !P.out) {
        const [main, alt] = advise(P.otype === 'auto' ? 'num' : P.otype, P.ng === '3' ? 3 : 2, P.goal === 'paired', P.normal === 'yes');
        rep.push({ type: 'pick', main, alt, why: 'Based on your answers above. Load a table and pick the columns to run it on your data.' });
        return { table: RT.table(['Recommended test', 'Alternative'], [[main, alt]]), report: rep };
      }
      const jo = RT.ci(t, P.out), jg = RT.ci(t, P.grp); if (jg < 0) throw new Error('Choose the group column (or the second measurement).');
      const ov = t.rows.map((r) => r[jo]), gv = t.rows.map((r) => r[jg]);
      const numShare = ov.filter((v) => !RT.blank(v)).filter((v) => RT.num(v) != null).length / Math.max(1, ov.filter((v) => !RT.blank(v)).length);
      const distinctN = new Set(ov.filter((v) => !RT.blank(v)).map(RT.lc)).size;
      // shared fix C (Tool 18 S1): an outcome holding only 0 and 1 is yes/no, so it gets the same test as Yes/No text
      const only01 = ov.filter((v) => !RT.blank(v)).every((v) => RT.num(v) === 0 || RT.num(v) === 1);
      const kind = P.otype !== 'auto' ? P.otype : numShare > 0.95 ? (only01 && P.goal !== 'relate' && P.goal !== 'paired' ? 'cat' : distinctN <= 7 ? 'ord' : 'num') : 'cat';
      const tnotes = []; if (P.otype === 'auto' && kind === 'cat' && only01 && numShare > 0.95) tnotes.push('The outcome holds only 0 and 1, so it is treated as yes/no categories.');
      let res, main, alt, why = '';
      if (P.goal === 'relate' || P.goal === 'paired') {
        const pairs = t.rows.map((r) => [RT.num(r[jo]), RT.num(r[jg])]).filter(([a, b]) => a != null && b != null); const x = pairs.map((p) => p[0]), y = pairs.map((p) => p[1]);
        if (pairs.length < 4) throw new Error('Fewer than 4 rows have both values.');
        if (P.goal === 'relate') { const normal = kind === 'num' && Math.abs(St.skew(x)) < 1 && Math.abs(St.skew(y)) < 1; [main, alt] = advise(kind, 2, false, normal); res = normal ? St.pearson(x, y) : St.spearman(x, y); why = normal ? 'Both variables look roughly symmetric.' : 'At least one variable is skewed or ordinal.'; }
        else { const d = x.map((v, i) => y[i] - v); const normal = kind === 'num' && Math.abs(St.skew(d)) < 1 && d.length >= 10; [main, alt] = advise(kind, 2, true, normal); res = normal ? St.pairedT(y, x) : St.wilcoxon(y, x); why = `${pairs.length} pairs; the differences ${normal ? 'look roughly symmetric' : 'are skewed, the sample is small, or the outcome is ordinal'}.`; rows.push(['Before (outcome column)', pairs.length, describeNum(x)], ['After (second column)', pairs.length, describeNum(y)]); }
      } else {
        const groups = RT.groupBy(t.rows.map((r, i) => [RT.str(gv[i]).trim(), ov[i]]).filter(([g, v]) => g && !RT.blank(v)), (x) => x[0]);
        const names = [...groups.keys()]; { const vg = RT.variantNote('Group column', RT.variants(names)); if (vg) tnotes.push(vg); } if (names.length < 2) throw new Error('The group column needs at least two groups.'); if (names.length > 12) throw new Error('The group column has more than 12 values; is it the right column?');
        if (kind === 'cat') {
          const cats = [...new Set([...groups.values()].flat().map((x) => RT.str(x[1]).trim()))]; { const vo = RT.variantNote('Outcome', RT.variants(cats)); if (vo) tnotes.push(vo); }
          const tab = names.map((g) => cats.map((c) => groups.get(g).filter((x) => RT.str(x[1]).trim() === c).length));
          const cs = St.chisq(tab);
          if (names.length === 2 && cats.length === 2 && cs.minE < 5) { res = St.fisher2(tab[0][0], tab[0][1], tab[1][0], tab[1][1]); main = "Fisher's exact test"; alt = 'chi-square is unreliable here'; why = `An expected count is ${RT.fmt(cs.minE, 1)}, under 5.`; }
          else { res = cs; main = 'Chi-square test'; alt = cs.smallShare > 0.2 ? "Fisher's exact test (more than 20% of expected counts are under 5)" : "Fisher's exact test for small samples"; why = `${names.length} groups × ${cats.length} categories; smallest expected count ${RT.fmt(cs.minE, 1)}.`; }
          names.forEach((g, i) => rows.push([g, St.sum(tab[i]), cats.map((c, k) => `${c}: ${tab[i][k]} (${RT.fmt((tab[i][k] / St.sum(tab[i])) * 100, 1)}%)`).join('; ')]));
        } else {
          const G = names.map((g) => groups.get(g).map((x) => RT.num(x[1])).filter((v) => v != null));
          { const drop = [...groups.values()].flat().filter((x) => RT.num(x[1]) == null).map((x) => RT.str(x[1]).trim()); if (drop.length) { const m = new Map(); drop.forEach((k) => m.set(k, (m.get(k) || 0) + 1)); tnotes.push(`${drop.length} outcome value${drop.length > 1 ? 's are' : ' is'} not a number and ${drop.length > 1 ? 'were' : 'was'} left out: ${RT.listCounts([...m])}.`); } } // shared fix D
          const normal = kind === 'num' && G.every((a) => a.length >= 3 && Math.abs(St.skew(a)) < 1) && G.every((a) => a.length >= 15);
          [main, alt] = advise(kind, names.length, false, normal);
          res = names.length === 2 ? (normal ? St.ttest(G[0], G[1]) : St.mannWhitney(G[0], G[1])) : normal ? St.anova(G) : St.kruskal(G);
          why = normal ? 'Each group has 15 or more values and looks roughly symmetric.' : kind === 'ord' ? 'The outcome has few distinct values, so it is treated as ordinal.' : 'At least one group is skewed or has fewer than 15 values.';
          names.forEach((g, i) => rows.push([g, G[i].length, describeNum(G[i])]));
        }
      }
      rep.push({ type: 'pick', main, alt, why });
      rep.push(RT.tiles([[res.statName ? `${res.statName} = ${RT.fmt(res.stat)}` : '—', res.df != null ? `df ${typeof res.df === 'number' ? RT.fmt(res.df, 1) : res.df}` : 'test statistic'], [St.fmtP(res.p), 'p-value'], [res.lo != null ? `${RT.fmt(res.diff ?? res.stat)} (${RT.fmt(res.lo)} to ${RT.fmt(res.hi)})` : '', res.lo != null ? (res.diff != null ? 'difference, 95% CI' : 'estimate, 95% CI') : '']]));
      tnotes.forEach((x) => rep.push(RT.note(x)));
      rep.push(RT.note(`Ran the ${res.name}. The test assumes independent rows (one per patient) unless it is a paired test. Normal-approximation p-values are used for rank tests.`));
      return { table: RT.table(['Group', 'n', 'Summary'], rows), report: rep };
    },
  });
  const designMatrix = (t, covs, rowsIdx) => {
    const spec = []; for (const c of covs) {
      const j = RT.ci(t, c); if (j < 0) throw new Error(`Column "${c}" is not in the table. Choose it again.`); const vals = rowsIdx.map((i) => t.rows[i][j]); const numOk = vals.filter((v) => !RT.blank(v)).every((v) => RT.num(v) != null);
      const tx = RT.textInNumbers(vals); if (tx) throw new Error(`"${c}" is mostly numbers but has text: ${RT.listCounts(tx)}. TAL won't turn a number column into categories. Fix or clear those values, or leave the column out.`); // shared fix F
      const lv = [...new Set(vals.filter((v) => !RT.blank(v)).map((v) => RT.str(v).trim()))].sort();
      if (numOk && lv.length > 2) spec.push({ name: c, j, kind: 'num' });
      else if (numOk && lv.length === 2 && lv.every((x) => x === '0' || x === '1')) spec.push({ name: c, j, kind: 'num' });
      else for (const l of lv.slice(1)) spec.push({ name: `${c} = ${l}`, j, kind: 'lvl', l, ref: lv[0] });
    }
    const X = [], keep = [];
    for (const i of rowsIdx) { const r = t.rows[i]; const row = spec.map((s) => (s.kind === 'num' ? RT.num(r[s.j]) : RT.blank(r[s.j]) ? null : RT.str(r[s.j]).trim() === s.l ? 1 : 0)); if (row.every((v) => v != null)) { X.push(row); keep.push(i); } }
    return { X, keep, spec };
  };
  const treat01 = (v) => { const tr = RT.truthy(v); if (tr != null) return tr ? 1 : 0; const n = RT.num(v); return n == null ? null : n > 0 ? 1 : 0; };
  RT.tool({
    id: 'psm', group: 'analysis', name: 'Propensity matcher', icon: 'scale',
    desc: 'Estimates propensity scores with logistic regression, matches treated to untreated patients (1:1 to 1:4, nearest neighbour within a caliper) and shows covariate balance before and after.',
    inputs: [{ key: 'main', label: 'Patients (one row each)' }],
    params: [{ key: 'trt', label: 'Treatment or exposure column (1/0 or Yes/No)', type: 'col', guess: /treat|expos|anticoag|statin|^group|case/i, need: true }, { key: 'covs', label: 'Covariates', type: 'cols', guess: /^age|sex|htn|hypert|diab|smok|bmi|afib|chf|ckd/i },
      { key: 'ratio', label: 'Controls per treated patient', type: 'select', def: '1', options: [['1', '1:1'], ['2', '1:2'], ['3', '1:3'], ['4', '1:4']] }, { key: 'cal', label: 'Caliper (SD of the logit of the score)', type: 'num', def: 0.2 },
      { key: 'exact', label: 'Match exactly on (optional)', type: 'col' }, { key: 'seed', label: 'Random seed for ties and order', type: 'num', def: 2026 }],
    run(I, P) {
      const t = I.main, jt = RT.ci(t, P.trt); if (!P.covs || !P.covs.length) throw new Error('Pick at least one covariate.');
      const idx = t.rows.map((_, i) => i).filter((i) => treat01(t.rows[i][jt]) != null); const noTrt = t.rows.length - idx.length; // shared fix D
      let calIn = 0.2; if (P.cal !== '' && P.cal != null) { calIn = +P.cal; if (!(calIn > 0)) throw new Error('The caliper must be a number above 0 (blank means 0.2).'); } // shared fix J
      const { X, keep, spec } = designMatrix(t, P.covs, idx); const y = keep.map((i) => treat01(t.rows[i][jt]));
      if (y.filter((v) => v === 1).length < 2 || y.filter((v) => v === 0).length < 2) throw new Error('Need at least two treated and two untreated patients with complete covariates.');
      const fit = St.logistic(X, y); const ps = fit.pred; const lg = ps.map((p) => Math.log(Math.max(p, 1e-9) / Math.max(1 - p, 1e-9)));
      const cal = calIn * St.sd(lg); const je = RT.ci(t, P.exact);
      let seed = +P.seed || 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const T = keep.map((_, k) => k).filter((k) => y[k] === 1).sort(() => rnd() - 0.5), C = keep.map((_, k) => k).filter((k) => y[k] === 0);
      const used = new Set(), pairs = []; const R = +P.ratio || 1;
      for (let round = 0; round < R; round++) for (const a of T) {
        let best = -1, bd = Infinity;
        for (const c of C) { if (used.has(c)) continue; if (je >= 0 && RT.lc(t.rows[keep[c]][je]) !== RT.lc(t.rows[keep[a]][je])) continue; const d = Math.abs(lg[a] - lg[c]); if (d < bd) { bd = d; best = c; } }
        if (best >= 0 && bd <= cal) { used.add(best); pairs.push([a, best]); }
      }
      const matchedT = new Set(pairs.map((p) => p[0])); const out = { cols: [...t.cols, 'Propensity score', 'Match ID', 'Matched role'], rows: [] };
      [...matchedT].forEach((a, m) => { out.rows.push([...t.rows[keep[a]], RT.round(ps[a], 4), m + 1, 'Treated']); for (const p of pairs.filter((q) => q[0] === a)) out.rows.push([...t.rows[keep[p[1]]], RT.round(ps[p[1]], 4), m + 1, 'Control']); });
      const bal = spec.map((s, k) => { const col = (set) => set.map((i) => X[i][k]); const tb = T, cb = C, ta = [...matchedT], ca = pairs.map((p) => p[1]); const sm = (a, b) => (s.kind === 'lvl' || spec[k].kind === 'num' && new Set(col(a).concat(col(b))).size <= 2 ? St.smdBin(St.mean(col(a)), St.mean(col(b))) : St.smdCont(col(a), col(b))); return [s.name, RT.round(sm(tb, cb), 3), ta.length && ca.length ? RT.round(sm(ta, ca), 3) : '']; });
      const hist = (set) => { const b = new Array(20).fill(0); set.forEach((k) => b[Math.min(19, Math.floor(ps[k] * 20))]++); return b; };
      return { table: out, extras: [{ name: 'Balance', table: RT.table(['Covariate', 'SMD before', 'SMD after'], bal) }, { name: 'Model', table: RT.table(['Term', 'Coefficient', 'SE', 'p'], ['Intercept', ...spec.map((s) => s.name)].map((n, k) => [n, RT.round(fit.coef[k], 4), RT.round(fit.se[k], 4), St.fmtP(fit.p[k])])) }],
        report: [RT.tiles([[T.length, 'treated'], [C.length, 'untreated'], [matchedT.size, 'treated matched'], [pairs.length, 'controls matched'], [idx.length - keep.length, 'left out (missing covariates)'], [noTrt, 'left out (treatment not readable)']]),
          { type: 'love', title: 'Balance: standardized mean differences (aim for under 0.1)', rows: bal },
          { type: 'hist2', title: 'Propensity scores: treated above, untreated below', a: hist(T), b: hist(C) },
          ...P.covs.map((c) => { const j = RT.ci(t, c); const nb = t.rows.map((r) => r[j]).filter((v) => !RT.blank(v)); return nb.some((v) => RT.num(v) == null) ? RT.variantNote(`"${c}"`, RT.variants(nb)) : ''; }).filter(Boolean).map((x) => RT.note(x)),
          ...(noTrt ? [RT.note(`${noTrt} row${noTrt > 1 ? 's have' : ' has'} a treatment value that is not 1/0 or Yes/No and ${noTrt > 1 ? 'were' : 'was'} left out.`)] : []),
          RT.note(`${fit.separation ? 'Warning: some covariates almost perfectly predict treatment; scores near 0 or 1 cannot match well. ' : ''}Caliper ${RT.fmt(cal, 3)} on the logit scale. Matching without replacement, greedy nearest neighbour in random order. Analyse the matched set with methods that account for matching.`)] };
    },
  });
  const estimate = (t, P, rowsIdx, over = {}) => {
    const jo = RT.ci(t, over.out || P.out), je = RT.ci(t, P.exp); const cut = over.ecut ?? P.ecut, ocut = over.ocut ?? P.ocut;
    const ex = (v) => (cut !== '' && cut != null ? (RT.num(v) == null ? null : RT.num(v) >= +cut ? 1 : 0) : treat01(v));
    const ov = (v) => (ocut !== '' && ocut != null ? (RT.num(v) == null ? null : RT.num(v) >= +ocut ? 1 : 0) : P.otype === 'bin' ? treat01(v) : RT.num(v));
    const covs = over.covs || P.covs || []; const gone = covs.filter((c) => RT.ci(t, c) < 0); if (gone.length) return { n: '', err: `column ${gone.map((c) => `"${c}"`).join(', ')} is not in the table, so this analysis was not run` }; // shared fix D: never dropped silently
    const idx = rowsIdx.filter((i) => ex(t.rows[i][je]) != null && ov(t.rows[i][jo]) != null);
    const { X, keep } = designMatrix(t, covs, idx); const xs = keep.map((i) => ex(t.rows[i][je])), ys = keep.map((i) => ov(t.rows[i][jo]));
    const bin = P.otype === 'bin' || (ocut !== '' && ocut != null);
    if (keep.length < 10 || new Set(xs).size < 2) return { n: keep.length, err: 'too few patients or only one exposure group' };
    const Xf = X.map((r, k) => [xs[k], ...r]);
    if (bin) { const ev = ys.filter((v) => v === 1).length; const f = St.logistic(Xf, ys); const b = f.coef[1], se = f.se[1]; return { n: keep.length, ev, est: Math.exp(b), lo: Math.exp(b - 1.96 * se), hi: Math.exp(b + 1.96 * se), p: f.p[1], kind: 'OR', warn: f.separation ? 'separation' : '' }; }
    const f = St.ols(Xf, ys); if (!f) return { n: keep.length, err: 'model could not be fitted' }; const b = f.coef[1], se = f.se[1]; return { n: keep.length, est: b, lo: b - f.tq * se, hi: b + f.tq * se, p: f.p[1], kind: 'Difference' };
  };
  RT.tool({
    id: 'sens', group: 'analysis', name: 'Sensitivity runner', icon: 'sliders',
    desc: 'Reruns your main result under other choices (exclusions, cut-offs, covariates and, inside a pipeline, other settings of earlier steps such as the lab window) and shows how stable it is.',
    inputs: [{ key: 'main', label: 'Analysis table (one row per patient)' }],
    params: [{ key: 'out', label: 'Outcome column', type: 'col', need: true, guess: /outcome|event|^ich|death|died|stroke|recurr/i, not: /date|time/i }, { key: 'otype', label: 'Outcome is', type: 'select', def: 'bin', options: [['bin', 'Yes/No (odds ratio, logistic regression)'], ['num', 'A number (mean difference, linear regression)']] },
      { key: 'ocut', label: 'Or: outcome = Yes when the number is at least', type: 'text', def: '' },
      { key: 'exp', label: 'Exposure column', type: 'col', need: true, guess: /expos|treat|anticoag|statin|drug/i, not: /date|time/i }, { key: 'ecut', label: 'Exposure is Yes when the number is at least (blank = 1/0 or Yes/No)', type: 'text', def: '' },
      { key: 'covs', label: 'Adjust for (main analysis)', type: 'cols' },
      { key: 'vars', label: 'Other analyses', type: 'list', def: [], fields: [{ key: 'label', label: 'Name', type: 'text' }, { key: 'kind', label: 'Change', type: 'select', options: [['excl', 'Exclude rows where column = value'], ['exclge', 'Exclude rows where column ≥ value'], ['ocut', 'Outcome cut-off'], ['ecut', 'Exposure cut-off'], ['nocov', 'Unadjusted'], ['addcov', 'Also adjust for column'], ['step', 'Pipeline: set a step\'s setting']] }, { key: 'col', label: 'Column', type: 'col' }, { key: 'value', label: 'Value', type: 'text' }, { key: 'step', label: 'Step number', type: 'num' }, { key: 'setting', label: 'Setting key (e.g. before)', type: 'text' }] }],
    run(I, P, ctx) {
      const t = I.main, all = t.rows.map((_, i) => i); const res = [];
      const main = estimate(t, P, all); res.push(['Main analysis', main]);
      for (const v of P.vars || []) {
        const label = v.label || `${v.kind} ${v.col || ''} ${v.value || ''}`.trim();
        try {
          if (v.kind === 'step') {
            if (!ctx.rerun) { res.push([label, { err: 'only works inside a pipeline' }]); continue; }
            const tt = ctx.rerun((+v.step || 1) - 1, v.setting, isFinite(+v.value) && v.value !== '' ? +v.value : v.value); res.push([label, estimate(tt, P, tt.rows.map((_, i) => i))]); continue;
          }
          const j = RT.ci(t, v.col); let rows = all, over = {};
          if (v.kind === 'excl') rows = all.filter((i) => RT.lc(t.rows[i][j]) !== RT.lc(v.value));
          if (v.kind === 'exclge') rows = all.filter((i) => !(RT.num(t.rows[i][j]) >= +v.value));
          if (v.kind === 'ocut') over = { ocut: v.value, out: v.col || P.out };
          if (v.kind === 'ecut') over = { ecut: v.value };
          if (v.kind === 'nocov') over = { covs: [] };
          if (v.kind === 'addcov') over = { covs: [...(P.covs || []), v.col] };
          res.push([label, estimate(t, P, rows, over)]);
        } catch (e) { res.push([label, { err: e.message }]); }
      }
      const kind = main.kind || 'Estimate';
      const rows = res.map(([l, r]) => [l, r.n ?? '', r.ev ?? '', r.err ? '' : RT.round(r.est, 3), r.err ? '' : RT.round(r.lo, 3), r.err ? '' : RT.round(r.hi, 3), r.err ? '' : St.fmtP(r.p), r.err || r.warn || '']);
      return { table: RT.table(['Analysis', 'n', 'Events', kind, '95% CI low', '95% CI high', 'p', 'Note'], rows),
        report: [{ type: 'forest', title: `${kind === 'OR' ? 'Odds ratio' : 'Difference'} with 95% CI across analyses`, rows: res.filter(([, r]) => !r.err).map(([l, r]) => [l, r.est, r.lo, r.hi]), log: kind === 'OR' },
          RT.note(`${main.err ? 'Main analysis: ' + main.err + '. ' : ''}A result is stable when the estimates stay on the same side of ${kind === 'OR' ? '1' : '0'} with similar size. Pipeline settings use the step number and the setting's key, shown under each setting in the step.`)] };
    },
  });

  /* ================= Setup and export ================= */
  const safeName = (s, taken, max = 26) => { let n = RT.str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); if (!/^[a-z]/.test(n)) n = 'v_' + n; n = n.slice(0, max).replace(/_+$/, '') || 'var'; let k = n, i = 2; while (taken.has(k)) k = `${n.slice(0, max - 3)}_${i++}`; taken.add(k); return k; };
  const IDENT = /mrn|name|dob|birth|address|street|zip|postal|phone|email|ssn|social|accession|medical.?record/i;
  // shared fix K (Dec 2026): ID columns (by name) are text, so leading zeros and long numbers survive exports
  const IDCOL = /^(mrn|id)$|\bmrn\b|medical.?record|record.?(id|no|number)|patient.?(id|no|number)|subject.?id|study.?id|\bcsn\b|accession|encounter.?(id|no|number)|(^|[\s_])id$/i;
  RT.isIdCol = (name) => IDCOL.test(RT.str(name).trim());
  const inferType = (t, j, opt) => {
    const vals = t.rows.map((r) => r[j]).filter((v) => !RT.blank(v)); const d = new Set(vals.map((v) => RT.str(v).trim()));
    if (!vals.length) return { type: 'text' };
    if (RT.isIdCol(t.cols[j])) return { type: 'text', id: true };
    // shared fix E: the shared date reader decides (US dates and date-times count); unreadable entries are counted
    if (RT.isDateCol(t, j)) { const bad = vals.filter((v) => !RT.dateText(v)); return { type: 'date', time: vals.some((v) => RT.hasTime(v)), bad: bad.length, badVals: [...new Set(bad.map((v) => RT.str(v).trim()))].slice(0, 10) }; }
    const maxcat = opt && opt.maxcat != null ? opt.maxcat : 12;
    const nums = vals.map(RT.num);
    if (nums.every((x) => x != null)) { if (d.size <= 2 && [...d].every((x) => x === '0' || x === '1')) return { type: 'yesno' }; return { type: 'number', int: nums.every((x) => Number.isInteger(x)), min: Math.min(...nums), max: Math.max(...nums) }; }
    if ([...d].every((x) => RT.truthy(x) != null) && d.size <= 4) return { type: 'yesno' };
    if (d.size <= maxcat && d.size < vals.length / 2) return { type: 'cat', levels: [...d].sort() };
    return { type: 'text' };
  };
  RT.inferType = inferType;
  const REDCAP_HEAD = ['Variable / Field Name', 'Form Name', 'Section Header', 'Field Type', 'Field Label', 'Choices, Calculations, OR Slider Labels', 'Field Note', 'Text Validation Type OR Show Slider Number', 'Text Validation Min', 'Text Validation Max', 'Identifier?', 'Branching Logic (Show field only if...)', 'Required Field?', 'Custom Alignment', 'Question Number (surveys only)', 'Matrix Group Name', 'Matrix Ranking?', 'Field Annotation'];
  RT.tool({
    id: 'redcap', group: 'setup', name: 'REDCap builder', icon: 'form',
    desc: 'Turns your variables into a REDCap data dictionary you can upload: field types, choices, validation, and identifiers marked. Start from a data table or from a variable list.',
    inputs: [{ key: 'main', label: 'Data table, or a variable list' }],
    params: [{ key: 'mode', label: 'The table is', type: 'select', def: 'data', options: [['data', 'Data (columns become fields)'], ['list', 'A variable list (one row per variable)']] },
      { key: 'form', label: 'Form (instrument) name', type: 'text', def: 'baseline' },
      { key: 'lname', label: 'Variable list: name column', type: 'col', guess: /name|variable/i }, { key: 'llabel', label: 'Variable list: label column', type: 'col', guess: /label|desc/i }, { key: 'ltype', label: 'Variable list: type column', type: 'col', guess: /type/i }, { key: 'lchoice', label: 'Variable list: choices column', type: 'col', guess: /choice|option|value|level/i }],
    run(I, P) {
      const t = I.main, taken = new Set(['record_id']), form = safeName(P.form || 'baseline', new Set(), 50); const rows = [[ 'record_id', form, '', 'text', 'Record ID', '', '', '', '', '', '', '', '', '', '', '', '', '']];
      const add = (name, label, type, info) => {
        const fn = safeName(name, taken); const r = new Array(18).fill(''); r[0] = fn; r[1] = form; r[4] = label || name; r[10] = IDENT.test(name) ? 'y' : '';
        if (type === 'yesno') r[3] = 'yesno';
        else if (type === 'cat') { r[3] = 'radio'; r[5] = info.levels.map((l, k) => `${k + 1}, ${l.replace(/[|,]/g, ' ')}`).join(' | '); }
        else if (type === 'date') { r[3] = 'text'; r[7] = info && info.time ? 'datetime_ymd' : 'date_ymd'; }
        else if (type === 'number') { r[3] = 'text'; r[7] = info && info.int ? 'integer' : 'number'; if (info && info.min != null) { r[8] = info.min; r[9] = info.max; } }
        else if (type === 'notes') r[3] = 'notes';
        else r[3] = 'text';
        rows.push(r); return fn;
      };
      const map = [];
      if (P.mode === 'list') {
        const jn = RT.ci(t, P.lname), jl = RT.ci(t, P.llabel), jt = RT.ci(t, P.ltype), jc = RT.ci(t, P.lchoice); if (jn < 0) throw new Error('Choose the name column of the variable list.');
        for (const r of t.rows) { if (RT.blank(r[jn])) continue; const ty = RT.lc(r[jt]); const ch = RT.str(r[jc]); let type = /date/.test(ty) ? 'date' : /int|num|cont|float|dec/.test(ty) ? 'number' : /yes|bool|bin/.test(ty) ? 'yesno' : /note|long|free/.test(ty) ? 'notes' : ch ? 'cat' : 'text'; const info = type === 'cat' ? { levels: ch.split(/[|;,]/).map((x) => x.replace(/^\s*\d+\s*[=,:]\s*/, '').trim()).filter(Boolean) } : { int: /int/.test(ty) }; map.push([RT.str(r[jn]), add(RT.str(r[jn]), RT.str(r[jl]) || RT.str(r[jn]), type, info), type]); }
      } else t.cols.forEach((c, j) => { const inf = inferType(t, j); map.push([c, add(c, c, inf.type, inf), inf.id ? 'text (ID)' : inf.type]); });
      const vnotes = P.mode === 'list' ? [] : t.cols.map((c, j) => { const inf = inferType(t, j); return inf.type === 'cat' ? RT.variantNote(`"${c}"`, RT.variants(t.rows.map((r) => r[j]))) : ''; }).filter(Boolean); // shared fix G
      const csv = RT.toCsv({ cols: REDCAP_HEAD, rows }).replace(/^﻿/, '');
      return { table: RT.table(REDCAP_HEAD, rows), extras: [{ name: 'Name changes', table: RT.table(['Original', 'REDCap field', 'Type'], map) }],
        report: [RT.tiles([[rows.length, 'fields (with record_id)'], [rows.filter((r) => r[10] === 'y').length, 'marked as identifiers'], [rows.filter((r) => r[3] === 'radio').length, 'multiple choice']]), { type: 'files', files: [{ name: `${form}_data_dictionary.csv`, data: csv, mime: 'text/csv', label: 'Save the REDCap dictionary (.csv)' }] },
          ...vnotes.map((x) => RT.note(x)), RT.note('Field names are lowercase with underscores, at most 26 characters. ID columns are text fields, so leading zeros are kept. Check choices and validation in REDCap\'s Data Dictionary page before you upload into a project in production.')] };
    },
  });
  RT.tool({
    id: 'statsexport', group: 'setup', name: 'Stats-ready export', icon: 'export',
    desc: 'Makes analysis-safe variable names, codes categories as numbers, and writes the data with SPSS, Stata and R scripts that apply variable and value labels.',
    inputs: [{ key: 'main', label: 'Final analysis table' }],
    params: [{ key: 'maxcat', label: 'Text columns with at most this many values become coded categories', type: 'num', def: 12 }, { key: 'base', label: 'File name', type: 'text', def: 'analysis' }],
    run(I, P) {
      // shared fixes J (blank = 12; 0 = no coded categories; more than 12 now works), K (ID columns as text), E (date-times keep their time),
      // D (unreadable dates counted and listed), F ("90+" in a number column is reported), G (spelling variants reported)
      const mc = P.maxcat === '' || P.maxcat == null ? 12 : +P.maxcat; if (!(mc >= 0) || !Number.isInteger(mc)) throw new Error('"At most this many values" must be a whole number (0 means no coded categories).');
      const t = I.main, taken = new Set(), base = safeName(P.base || 'analysis', new Set(), 40); const vars = t.cols.map((c, j) => { const inf = inferType(t, j, { maxcat: Math.max(mc, 1) }); let levels = null; if (inf.type === 'cat' && mc > 0 && inf.levels.length <= mc) levels = inf.levels; if (inf.type === 'yesno') levels = null; return { orig: c, name: safeName(c, taken, 32), j, inf, levels }; });
      const badDates = []; const notes = [];
      const out = { cols: vars.map((v) => v.name), rows: t.rows.map((r, i) => vars.map((v) => { const x = r[v.j]; if (RT.blank(x)) return ''; if (v.levels) return v.levels.indexOf(RT.str(x).trim()) + 1; if (v.inf.type === 'yesno') { const tr = RT.truthy(x); return tr == null ? RT.num(x) : tr ? 1 : 0; } if (v.inf.type === 'date') { const d = RT.date(x); if (d == null) { if (badDates.length < 5000) badDates.push([i + 1, v.orig, RT.str(x)]); return ''; } return RT.iso(d, v.inf.time); } return x; })) };
      if (badDates.length) notes.push(`${badDates.length} date entr${badDates.length > 1 ? 'ies' : 'y'} could not be read and ${badDates.length > 1 ? 'were' : 'was'} written blank; see "Dates not written".`);
      for (const v of vars) {
        if (v.inf.type === 'text' && !v.inf.id) { const tx = RT.textInNumbers(t.rows.map((r) => r[v.j])); if (tx) notes.push(`"${v.orig}" is mostly numbers but has text (${RT.listCounts(tx)}), so it was written as text. Fix those values to export it as a number.`); }
        if (v.inf.type === 'cat') { const vn = RT.variantNote(`"${v.orig}"`, RT.variants(t.rows.map((r) => r[v.j]))); if (vn) notes.push(vn); }
      }
      const idVars = vars.filter((v) => v.inf.id);
      if (idVars.length) notes.push(`Kept as text so leading zeros stay: ${idVars.map((v) => v.orig).join(', ')}.`);
      if (vars.some((v) => v.inf.type === 'date' && v.inf.time)) notes.push('Date-and-time columns are written as yyyy-mm-dd hh:mm. SPSS reads them as text; Stata and R convert them.');
      const q = (s) => String(s).replace(/"/g, "'");
      const dateVars = vars.filter((v) => v.inf.type === 'date');
      const sps = [`* SPSS syntax: run from the folder that holds ${base}.csv.`, `GET DATA /TYPE=TXT /FILE="${base}.csv" /DELCASE=LINE /DELIMITERS="," /QUALIFIER='"' /ARRANGEMENT=DELIMITED /FIRSTCASE=2 /VARIABLES=`, ...vars.map((v) => `  ${v.name} ${v.inf.type === 'number' || v.levels || v.inf.type === 'yesno' ? 'F8.2' : v.inf.type === 'date' ? (v.inf.time ? 'A16' : 'SDATE10') : 'A255'}`), '.', 'VARIABLE LABELS', ...vars.map((v, i) => `  ${v.name} "${q(v.orig)}"${i === vars.length - 1 ? '.' : ''}`), ...vars.filter((v) => v.levels || v.inf.type === 'yesno').map((v) => `VALUE LABELS ${v.name} ${v.levels ? v.levels.map((l, k) => `${k + 1} "${q(l)}"`).join(' ') : '1 "Yes" 0 "No"'}.`), 'EXECUTE.'].join('\n');
      const doF = [`* Stata do-file: run from the folder that holds ${base}.csv.`, `import delimited using "${base}.csv", clear varnames(1) encoding("utf-8")${idVars.length ? ` stringcols(${idVars.map((v) => vars.indexOf(v) + 1).join(' ')})` : ''}`, ...vars.map((v) => `label variable ${v.name} "${q(v.orig).slice(0, 80)}"`), ...vars.filter((v) => v.levels || v.inf.type === 'yesno').map((v) => `label define ${v.name.slice(0, 28)}_l ${v.levels ? v.levels.map((l, k) => `${k + 1} "${q(l)}"`).join(' ') : '1 "Yes" 0 "No"'}\nlabel values ${v.name} ${v.name.slice(0, 28)}_l`), ...dateVars.map((v) => (v.inf.time ? `gen double ${v.name.slice(0, 26)}_t = clock(${v.name}, "YMDhm")\nformat ${v.name.slice(0, 26)}_t %tc` : `gen ${v.name.slice(0, 26)}_d = date(${v.name}, "YMD")\nformat ${v.name.slice(0, 26)}_d %td`))].join('\n');
      const R = [`# R script: run from the folder that holds ${base}.csv.`, `d <- read.csv("${base}.csv", stringsAsFactors = FALSE, check.names = FALSE${idVars.length ? `, colClasses = c(${idVars.map((v) => `${v.name} = "character"`).join(', ')})` : ''})`, ...vars.filter((v) => v.levels).map((v) => `d$${v.name} <- factor(d$${v.name}, levels = ${'c(' + v.levels.map((_, k) => k + 1).join(', ') + ')'}, labels = c(${v.levels.map((l) => `"${q(l)}"`).join(', ')}))`), ...dateVars.map((v) => (v.inf.time ? `d$${v.name} <- as.POSIXct(d$${v.name}, format = "%Y-%m-%d %H:%M", tz = "UTC")` : `d$${v.name} <- as.Date(d$${v.name})`)), `labels <- c(${vars.map((v) => `${v.name} = "${q(v.orig)}"`).join(', ')})`, 'for (n in names(labels)) attr(d[[n]], "label") <- labels[[n]]', 'str(d)'].join('\n');
      const dict = RT.table(['Variable', 'Original column', 'Type', 'Codes'], vars.map((v) => [v.name, v.orig, v.levels ? 'coded category' : v.inf.id ? 'text (ID)' : v.inf.type === 'date' && v.inf.time ? 'date and time' : v.inf.type, v.levels ? v.levels.map((l, k) => `${k + 1} = ${l}`).join('; ') : v.inf.type === 'yesno' ? '1 = Yes; 0 = No' : '']));
      return { table: out, extras: [{ name: 'Variable dictionary', table: dict }, ...(badDates.length ? [{ name: 'Dates not written', table: RT.table(['Row', 'Column', 'Value'], badDates) }] : [])],
        report: [RT.tiles([[vars.length, 'variables'], [vars.filter((v) => v.levels).length, 'coded categories'], [vars.filter((v) => v.name !== v.orig).length, 'renamed']]),
          { type: 'files', files: [{ name: `${base}.csv`, data: RT.toCsv(out), mime: 'text/csv', label: 'Data (.csv)' }, { name: `${base}.sps`, data: sps, mime: 'text/plain', label: 'SPSS syntax (.sps)' }, { name: `${base}.do`, data: doF, mime: 'text/plain', label: 'Stata do-file (.do)' }, { name: `${base}.R`, data: R, mime: 'text/plain', label: 'R script (.R)' }] },
          ...notes.map((x) => RT.note(x)), RT.note('Save the data file and the script into the same folder, then run the script.')] };
    },
  });
  RT.tool({
    id: 'deid', group: 'setup', name: 'De-identifier', icon: 'shield',
    desc: 'Replaces MRNs with study IDs, shifts dates by a fixed random number of days per patient, drops identifier columns and scrubs names, numbers and emails from free text. The key is kept as a separate table.',
    inputs: [{ key: 'main', label: 'Table' }, { key: 'other', label: 'Earlier key (optional, keeps the same study IDs)', need: false }],
    // Dec 2026 audit fixes I1-I10: see tool-audits/23-deidentifier-and-shared-fixes-report.md
    params: [{ key: 'mrn', label: 'Patient ID column', type: 'col', guess: MRN, need: true }, { key: 'prefix', label: 'Study ID prefix', type: 'text', def: 'S' },
      { key: 'drop', label: 'Columns to remove', type: 'cols', emptyOk: true, guess: /name|address|street|city|phone|fax|email|ssn|social|zip|postal|accession|contact|birth|\bdob\b|insurance|member|account|acct|encounter|\bcsn\b|\bfin\b|visit.?(id|no|number)|license|licence|passport|device|serial|\bip\b|url|photo/i, not: /\blab|test|drug|medication|site|scale/i },
      { key: 'shift', label: 'Shift dates by a random number of days per patient', type: 'bool', def: true }, { key: 'maxShift', label: 'Largest shift (days, either way)', type: 'num', def: 30 },
      { key: 'keyShift', label: 'Earlier key: patients with no date shift in it', type: 'select', def: 'stop', options: [['stop', 'Stop and tell me'], ['new', 'Give them a new shift (their dates will differ from earlier exports)']] },
      { key: 'scrub', label: 'Free-text columns to scrub', type: 'cols', emptyOk: true, guess: /note|comment|text|report|impression|narrative/i },
      { key: 'keepUnits', label: 'Free text: keep numbers followed by a clinical unit (15 mL, 7 mm) and blood pressures', type: 'bool', def: false }],
    run(I, P) {
      const t = I.main, jm = RT.ci(t, P.mrn); const key = new Map();
      let mx = 30;
      if (P.shift) { if (P.maxShift !== '' && P.maxShift != null) { mx = +P.maxShift; if (!Number.isInteger(mx) || mx < 1) throw new Error('Largest shift must be a whole number of days, 1 or more.'); } }
      const rng = (n) => { const lim = Math.floor(4294967296 / n) * n; const a = new Uint32Array(1); const c = root.crypto || require('crypto').webcrypto; do c.getRandomValues(a); while (a[0] >= lim); return a[0] % n; };
      const drawShift = () => { let sh; do sh = rng(2 * mx + 1) - mx; while (sh === 0); return sh; }; // I10: draw again on 0, every other shift equally likely
      let noShift = 0;
      if (I.other) {
        const K = I.other, km = RT.ci(K, RT.guessCol(K.cols, [/^mrn$/i, /mrn|patient/i]) || K.cols[0]), ks = RT.ci(K, RT.guessCol(K.cols, /study/i) || K.cols[1]), kd = RT.ci(K, RT.guessCol(K.cols, /shift/i));
        K.rows.forEach((r) => { const m = RT.mrn(r[km]); if (!m) return; const sh = kd >= 0 ? RT.num(r[kd]) : null; key.set(m, { id: RT.str(r[ks]).trim(), sh: sh == null || sh === 0 ? null : Math.round(sh) }); }); // I6: key MRNs are read exactly as written
        if (P.shift) { const miss = [...key.values()].filter((v) => v.sh == null); noShift = miss.length; if (miss.length && P.keyShift !== 'new') throw new Error(`The earlier key has ${miss.length} patient${miss.length > 1 ? 's' : ''} with no date shift (or a shift of 0), so their dates would stay real. Choose "Give them a new shift" under "Earlier key", or turn date shifting off.`); miss.forEach((v) => { v.sh = drawShift(); v.newShift = true; }); }
      }
      // I3: blank patient IDs never share a study ID; those rows are left out and counted. IDs keep their leading zeros (shared fix A).
      const blankRows = []; t.rows.forEach((r, i) => { if (!RT.mrn(r[jm])) blankRows.push(i + 1); });
      // I8: new patients get study IDs in random order, not in row order
      const fresh = [...new Set(t.rows.map((r) => RT.mrn(r[jm])).filter((m) => m && !key.has(m)))];
      for (let i = fresh.length - 1; i > 0; i--) { const k = rng(i + 1); [fresh[i], fresh[k]] = [fresh[k], fresh[i]]; }
      let n = key.size; const used = new Set([...key.values()].map((v) => v.id));
      for (const m of fresh) { let id; do { id = `${P.prefix || 'S'}${String(++n).padStart(4, '0')}`; } while (used.has(id)); used.add(id); key.set(m, { id, sh: P.shift ? drawShift() : null, isNew: true }); }
      const drop = new Set((P.drop || []).map((c) => RT.ci(t, c)).filter((j) => j >= 0 && j !== jm)); const scrub = new Set((P.scrub || []).map((c) => RT.ci(t, c)).filter((j) => j >= 0));
      // I1: a date column is any column where TAL's date reader can read at least half of the filled cells (US, day-first, ISO,
      // month names, date-times, Excel dates), or a column named like a date with at least one readable date. Day/month order is
      // worked out per column; every readable date is shifted, the rest are listed.
      const keepJ = t.cols.map((_, j) => j).filter((j) => !drop.has(j));
      const dinfo = new Map(); const ambig = [];
      for (const j of keepJ) {
        if (j === jm || scrub.has(j)) continue;
        const named = /date|\bdob\b|birth|admi|discharge|death|died|dt$|_dt\b|time/i.test(t.cols[j]);
        let nb = 0, ok = 0; const txt = [];
        for (const r of t.rows) { const v = r[j]; if (RT.blank(v)) continue; nb++; if (RT.dateText(v)) { ok++; if (typeof v === 'string' && txt.length < 500) txt.push(v.trim()); } }
        if (!nb || !(ok / nb >= 0.5 || (named && ok > 0))) continue;
        const det = E.detectDateOrder ? E.detectDateOrder(txt) : { order: 'unknown', amb: 0 };
        const order = det.order === 'dmy' || det.order === 'mdy' ? det.order : RT.dateOrder;
        if (det.order !== 'dmy' && det.order !== 'mdy' && det.amb > 0) ambig.push(t.cols[j]);
        dinfo.set(j, { order, shifted: 0, notShifted: 0 });
      }
      const readD = (v, order) => { if (v == null || v === '') return null; if (typeof v === 'object' && 'd' in v) return v.d; if (v instanceof Date) return RT.date(v); if (typeof v === 'number') return null; const s = String(v).trim(); if (!/\D/.test(s)) return null; return E.parseDate(s, order); };
      const notShifted = []; const blankSet = new Set(blankRows);
      const rows = [];
      t.rows.forEach((r, i) => {
        if (blankSet.has(i + 1)) return;
        const k = key.get(RT.mrn(r[jm]));
        rows.push(keepJ.map((j) => {
          if (j === jm) return k.id; const v = r[j];
          if (P.shift && dinfo.has(j)) { const di = dinfo.get(j); if (RT.blank(v)) return v; const d = readD(v, di.order); if (d == null) { di.notShifted++; if (notShifted.length < 5000) notShifted.push([i + 1, t.cols[j], RT.str(v)]); return v; } di.shifted++; return RT.iso(d + k.sh * RT.DAY, RT.hasTime(v)); }
          if (scrub.has(j)) return E.scrubText(v, { keepUnits: !!P.keepUnits });
          return v;
        }));
      });
      const cols = keepJ.map((j) => (j === jm ? 'Study ID' : t.cols[j]));
      // I6: the key keeps each MRN exactly as written (leading zeros kept); a blank shift means no shift was given
      const keyT = RT.table(['MRN', 'Study ID', 'Date shift (days)'], [...key].map(([m, v]) => [m, v.id, v.sh == null ? '' : v.sh]));
      const extras = [{ name: 'ID key (keep separately)', table: keyT }];
      if (notShifted.length) extras.push({ name: 'Dates not shifted', table: RT.table(['Row', 'Column', 'Value'], notShifted) });
      if (blankRows.length) extras.push({ name: 'Rows left out (no patient ID)', table: RT.table(['Row'], blankRows.map((x) => [x])) });
      const nNot = [...dinfo.values()].reduce((a, d) => a + d.notShifted, 0);
      const notes = [];
      if (!P.shift && dinfo.size) notes.push(`Dates were not shifted: ${dinfo.size} date column${dinfo.size > 1 ? 's keep' : ' keeps'} real dates (${[...dinfo.keys()].map((j) => t.cols[j]).join(', ')}). Turn on date shifting to change this.`);
      if (P.shift && nNot) notes.push(`${nNot} cell${nNot > 1 ? 's' : ''} in date columns could not be read as dates and ${nNot > 1 ? 'were' : 'was'} left as written; see "Dates not shifted" and check them before sharing.`);
      if (P.shift && ambig.length) notes.push(`Day and month order could not be worked out from the values in ${ambig.map((c) => `"${c}"`).join(', ')}, so TAL's date setting (${RT.dateOrder}) was used. Check one known date.`);
      if (blankRows.length) notes.push(`${blankRows.length} row${blankRows.length > 1 ? 's have' : ' has'} no patient ID and ${blankRows.length > 1 ? 'were' : 'was'} left out, so different patients are never merged under one study ID (row numbers in "Rows left out").`);
      if (noShift && P.shift) notes.push(`${noShift} patient${noShift > 1 ? 's' : ''} from the earlier key had no date shift and got a new one; their dates differ from earlier exports. The new shifts are in the key.`);
      if (drop.size) notes.push(`Columns removed: ${[...drop].map((j) => t.cols[j]).join(', ')}.`);
      const maybe = keepJ.filter((j) => j !== jm && /name|address|phone|email|zip|birth|dob|insurance|account|ssn|mrn|record/i.test(t.cols[j])); if (maybe.length) notes.push(`Kept, but the name suggests an identifier: ${maybe.map((j) => t.cols[j]).join(', ')}. Remove them if they identify patients.`);
      notes.push('The key links study IDs back to MRNs: save it separately, store it where your IRB says, and never send it with the data. Text scrubbing catches common patterns only (names after a title or "Patient", emails, phone and long numbers, dates, street addresses, ages over 89); it misses most plain names and towns. Read free text before sharing it.');
      return { table: { cols, rows }, extras,
        report: [RT.tiles([[key.size, 'study IDs'], [drop.size, 'columns removed'], [P.shift ? dinfo.size : 0, 'date columns shifted'], [nNot, 'date cells not shifted'], [blankRows.length, 'rows left out (no ID)'], [scrub.size, 'text columns scrubbed']]), ...notes.map((x) => RT.note(x))],
        log: [`Study ID column replaces "${t.cols[jm]}". ${P.shift ? `Dates shifted by a random whole number of days per patient between -${mx} and ${mx} (never 0).` : 'Dates not shifted.'}`] };
    },
  });
  RT.tool({
    id: 'search', group: 'setup', name: 'Search builder', icon: 'book',
    desc: 'Turns your concepts into search strings for PubMed, Embase and Scopus, with subject headings (MeSH and Emtree) for common neurology terms plus your synonyms.',
    inputs: [],
    params: [{ key: 'concepts', label: 'Concepts (joined with AND); terms inside each are joined with OR', type: 'list', def: [{ name: 'cerebral amyloid angiopathy', terms: '' }, { name: 'anticoagulants', terms: '' }, { name: 'intracerebral hemorrhage', terms: '' }], fields: [{ key: 'name', label: 'Concept', type: 'text' }, { key: 'terms', label: 'Extra synonyms, comma-separated', type: 'text' }] },
      { key: 'humans', label: 'Humans only', type: 'bool', def: false }, { key: 'english', label: 'English only', type: 'bool', def: false },
      { key: 'from', label: 'From year', type: 'num' }, { key: 'to', label: 'To year', type: 'num' },
      { key: 'design', label: 'Study design filter', type: 'select', def: 'none', options: [['none', 'None'], ['obs', 'Observational studies'], ['rct', 'Randomized trials']] }],
    run(I, P) {
      const rows = [], pm = [], em = [], sc = [];
      const tq = (s) => { s = s.trim(); return /\s/.test(s) && !/^".*"$/.test(s) ? `"${s}"` : s; };
      for (const c of P.concepts || []) {
        const name = RT.str(c.name).trim(); if (!name) continue; const k = Object.keys(REF.MESH).find((x) => x === name.toLowerCase()) || Object.keys(REF.MESH).find((x) => name.toLowerCase().includes(x) || x.includes(name.toLowerCase()));
        const ref = k ? REF.MESH[k] : null; const syn = [...new Set([name, ...(ref ? ref[2].split(',') : []), ...RT.str(c.terms).split(',')].map((x) => x.trim()).filter(Boolean))];
        const p = [ref && ref[0] ? `"${ref[0]}"[Mesh]` : '', ...syn.map((s) => `${tq(s)}[tiab]`)].filter(Boolean);
        const e = [ref ? `'${ref[1]}'/exp` : '', ...syn.map((s) => `${tq(s).replace(/"/g, "'")}:ti,ab,kw`)].filter(Boolean);
        const s = syn.map((x) => tq(x));
        pm.push(`(${p.join(' OR ')})`); em.push(`(${e.join(' OR ')})`); sc.push(`TITLE-ABS-KEY(${s.join(' OR ')})`);
        rows.push([name, ref && ref[0] ? ref[0] : '(no heading in the built-in list)', ref ? ref[1] : '', syn.join('; ')]);
      }
      if (!rows.length) throw new Error('Add at least one concept.');
      const D = { obs: ['("Cohort Studies"[Mesh] OR "Case-Control Studies"[Mesh] OR "Cross-Sectional Studies"[Mesh] OR cohort[tiab] OR "case-control"[tiab] OR "cross-sectional"[tiab] OR retrospective[tiab] OR registry[tiab])', "('cohort analysis'/exp OR 'case control study'/exp OR 'cross-sectional study'/exp OR cohort:ti,ab OR 'case control':ti,ab OR retrospective:ti,ab)"], rct: ['(randomized controlled trial[pt] OR randomized[tiab] OR randomised[tiab] OR placebo[tiab] OR randomly[tiab] OR trial[ti])', "('randomized controlled trial'/exp OR random*:ti,ab OR placebo:ti,ab)"] }[P.design];
      let PM = pm.join('\nAND '), EM = em.join('\nAND '), SC = sc.join('\nAND ');
      if (D) { PM += `\nAND ${D[0]}`; EM += `\nAND ${D[1]}`; }
      if (P.humans) { PM += '\nNOT ("Animals"[Mesh] NOT "Humans"[Mesh])'; EM += "\nNOT ('animal'/exp NOT 'human'/exp)"; }
      if (P.english) { PM += '\nAND english[la]'; EM += '\nAND [english]/lim'; SC += '\nAND LANGUAGE(english)'; }
      if (P.from || P.to) { PM += `\nAND ("${P.from || 1800}"[dp] : "${P.to || 3000}"[dp])`; EM += `\nAND [${P.from || 1800}-${P.to || new Date().getFullYear()}]/py`; SC += `${P.from ? `\nAND PUBYEAR > ${+P.from - 1}` : ''}${P.to ? `\nAND PUBYEAR < ${+P.to + 1}` : ''}`; }
      return { table: RT.table(['Concept', 'MeSH heading', 'Emtree heading', 'Text words'], rows),
        report: [RT.copyBlock('PubMed', PM), RT.copyBlock('Embase (embase.com)', EM), RT.copyBlock('Scopus', SC), RT.note('The built-in heading list covers about 40 common neurology and research terms. Check every heading in the MeSH and Emtree browsers, and have a librarian review the strategy for a systematic review (PRESS checklist).')] };
    },
  });

  /* ================= Writing ================= */
  const numRe = '(\\d+(?:\\.\\d+)?)';
  RT.checkNumbers = (text) => {
    const T = RT.str(text).replace(/−/g, '-').replace(/·/g, '.'); const out = [];
    const TC = T.replace(/\b(9[05])\s*%\s*(CI|confidence interval|CrI)\b/gi, ' $2').replace(/\b(9[05])\s*%\s*(?=[\d(])/g, ' CI ');
    const ctx = (i, len) => T.slice(Math.max(0, i - 40), i + len + 40).replace(/\s+/g, ' ').trim();
    // n/N (x%)
    const re1 = /(\d[\d,]*)\s*(?:\/|of)\s*(\d[\d,]*)\s*\(\s*(\d+(?:\.\d+)?)\s*%\s*\)/g; let m;
    while ((m = re1.exec(T))) { const a = +m[1].replace(/,/g, ''), b = +m[2].replace(/,/g, ''), pc = +m[3]; if (!b) continue; const dec = (m[3].split('.')[1] || '').length; const true_ = (a / b) * 100; if (Math.abs(true_ - pc) > 0.5 * 10 ** -dec + 1e-9) out.push(['Percentage', 'Problem', `${a}/${b} is ${RT.fmt(true_, Math.max(1, dec))}%, not ${pc}%`, ctx(m.index, m[0].length)]); if (a > b) out.push(['Percentage', 'Problem', `${a} is larger than ${b}`, ctx(m.index, m[0].length)]); }
    // n (x%) with a denominator stated as N = ...
    const re2 = /\b(\d+(?:\.\d+)?)\s*%/g; while ((m = re2.exec(T))) if (+m[1] > 100) out.push(['Percentage', 'Problem', `${m[1]}% is over 100`, ctx(m.index, m[0].length)]);
    // ratio estimates with CI and p
    const re3 = new RegExp(`\\b(a?OR|a?HR|a?RR|IRR|sHR|odds ratio|hazard ratio|risk ratio|rate ratio)\\b[^0-9]{0,20}?${numRe}[^0-9]{1,40}?${numRe}\\s*(?:-|–|to|,)\\s*${numRe}((?:[^.;]|\\.(?=\\d)){0,60})`, 'gi');
    while ((m = re3.exec(TC))) {
      const est = +m[2], lo = +m[3], hi = +m[4]; const tail = m[5] || ''; const where = TC.slice(Math.max(0, m.index - 40), m.index + m[0].length + 20).replace(/\s+/g, ' ').trim();
      if (!(lo <= est && est <= hi)) { out.push(['Confidence interval', 'Problem', `estimate ${est} is outside its CI ${lo} to ${hi}`, where]); continue; }
      if (lo <= 0) { out.push(['Confidence interval', 'Problem', `a ratio cannot have a CI limit of ${lo}`, where]); continue; }
      const mid = Math.exp((Math.log(lo) + Math.log(hi)) / 2); const dec = Math.max((String(m[3]).split('.')[1] || '').length, (String(m[4]).split('.')[1] || '').length);
      if (Math.abs(Math.log(est) - Math.log(mid)) > Math.log(1 + 0.5 * 10 ** -dec / Math.max(lo, 0.01)) + 0.05) out.push(['Confidence interval', 'Check', `${est} is not centred in its CI on the log scale (expected about ${RT.fmt(mid, dec)})`, where]);
      const se = (Math.log(hi) - Math.log(lo)) / (2 * 1.96), z = Math.abs(Math.log(est) / se), pc = 2 * (1 - St.pnorm(z));
      const pm = tail.match(/\bp\s*([<=>≤≥])\s*(0?\.\d+|\d(?:\.\d+)?(?:e-?\d+)?)/i);
      const excl1 = lo > 1 || hi < 1;
      if (pm) { const op = pm[1], pv = +pm[2]; if (excl1 && (op === '=' && pv > 0.05 || op === '>' && pv >= 0.05)) out.push(['p-value', 'Problem', `the CI excludes 1 but p ${op} ${pm[2]} (from the CI, p ≈ ${St.fmtP(pc)})`, where]); else if (!excl1 && ((op === '<' || op === '≤') && pv <= 0.05 || op === '=' && pv < 0.05)) out.push(['p-value', 'Problem', `the CI includes 1 but p ${op} ${pm[2]} (from the CI, p ≈ ${St.fmtP(pc)})`, where]); else if (op === '=' && pv > 0 && (pc / pv > 3 || pv / pc > 3) && Math.abs(pc - pv) > 0.02) out.push(['p-value', 'Check', `p = ${pm[2]} differs from the p of about ${St.fmtP(pc)} implied by the CI`, where]); }
    }
    // p-value formats
    const re4 = /\bp\s*([<=>≤≥])\s*(\d*\.?\d+)/gi;
    while ((m = re4.exec(T))) { const v = +m[2]; if (m[1] === '=' && v === 0) out.push(['p-value', 'Style', 'p = 0 or 0.000: write p < 0.001', ctx(m.index, m[0].length)]); if (v > 1) out.push(['p-value', 'Problem', `p cannot be ${m[2]}`, ctx(m.index, m[0].length)]); if (m[1] === '<' && v === 0) out.push(['p-value', 'Style', 'p < 0.000 is not possible: write p < 0.001', ctx(m.index, m[0].length)]); }
    // same phrase, different number
    const STOP = new Set(['the', 'a', 'an', 'of', 'was', 'were', 'is', 'and', 'in', 'with', 'had', 'at', 'to', 'for', 'on', 'by', 'from', 'total', 'overall', 'our', 'this', 'that']);
    const re5 = /([A-Za-z][A-Za-z -]{3,40}?)\s*(?:was|were|of|=|:)?\s*(\d[\d,]*(?:\.\d+)?)(?!\s*(?:%|\/|-|–|to\s+\d))/g; const seen = new Map();
    while ((m = re5.exec(T))) { const words = m[1].toLowerCase().split(/[\s-]+/).filter((w) => w && !STOP.has(w)).slice(-3); if (words.length < 2) continue; const k = words.join(' '); const v = m[2].replace(/,/g, ''); if (/^(19|20)\d\d$/.test(v)) continue; (seen.get(k) || seen.set(k, []).get(k)).push([v, ctx(m.index, m[0].length)]); }
    for (const [k, list] of seen) { const vals = [...new Set(list.map((x) => x[0]))]; if (vals.length > 1 && list.length <= 6) out.push(['Consistency', 'Check', `"${k}" is followed by different numbers: ${vals.join(', ')}`, list.map((x) => x[1]).join('  |  ')]); }
    // N = ... totals
    const ns = [...T.matchAll(/\b[nN]\s*=\s*(\d[\d,]*)/g)].map((x) => +x[1].replace(/,/g, '')); const maxN = ns.length ? Math.max(...ns) : null;
    return { out, maxN };
  };
  RT.tool({
    id: 'numcheck', group: 'writing', name: 'Number consistency checker', icon: 'hash',
    desc: 'Finds numbers that don\'t add up in a manuscript: n/N and percentages, estimates outside their CI, CIs that disagree with their p-value, impossible p-values, and the same measure reported with different numbers in different places.',
    inputs: [], pipe: false,
    params: [{ key: 'text', label: 'Paste the abstract, results and table text', type: 'textarea', def: '', rows: 12, help: 'Plain text is fine. Paste tables as text (copy from Word).' }],
    run(I, P) {
      if (!RT.str(P.text).trim()) throw new Error('Paste some text first.');
      const { out } = RT.checkNumbers(P.text); const by = RT.groupBy(out, (x) => x[1]);
      return { table: RT.table(['Kind', 'Level', 'What', 'Where'], out), report: [RT.tiles([[(by.get('Problem') || []).length, 'problems'], [(by.get('Check') || []).length, 'worth checking'], [(by.get('Style') || []).length, 'style']]), RT.note('Rule-based checks on the text. "Check" items can be fine (for example rounding or a different subgroup); read each one in context.')] };
    },
  });
  RT.checkRefs = (body, refs) => {
    const out = []; const B = RT.str(body), R = RT.str(refs);
    // acronyms
    const defRe = /([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*){0,7})\s*\(\s*([A-Za-z]*[A-Z][A-Za-z0-9-]*[A-Z0-9][A-Za-z0-9-]*s?)\s*\)/g; const defs = new Map(); let m;
    while ((m = defRe.exec(B))) { const ab = m[2].replace(/s$/, ''); const caps = ab.replace(/[^A-Z]/g, ''); const words = m[1].split(/\s+/); const initials = words.map((w) => w[0].toUpperCase()).join(''); if (caps.length >= 2 && initials.includes(caps[0])) { if (!defs.has(ab)) defs.set(ab, m.index); else out.push(['Acronym', 'Check', `${ab} is defined more than once`, B.slice(Math.max(0, m.index - 30), m.index + m[0].length + 10).replace(/\s+/g, ' ')]); } }
    const useRe = /\b([A-Za-z]*[A-Z][A-Za-z0-9]*[A-Z][A-Za-z0-9-]*)s?\b/g; const uses = new Map();
    while ((m = useRe.exec(B))) { const w = m[1].replace(/s$/, ''); if (/^[IVXLC]+$/.test(w) || w.length < 2) continue; if (B[m.index - 1] === '(' && defs.get(w) != null && B.slice(m.index - 1, m.index + w.length + 2).includes(')')) continue; (uses.get(w) || uses.set(w, []).get(w)).push(m.index); }
    for (const [w, pos] of uses) {
      const d = defs.get(w); const known = REF.KNOWN_ACRONYMS.includes(w);
      if (d == null) { if (!known) out.push(['Acronym', 'Problem', `${w} is used ${pos.length} time${pos.length > 1 ? 's' : ''} but never defined`, B.slice(Math.max(0, pos[0] - 30), pos[0] + 30).replace(/\s+/g, ' ')]); else out.push(['Acronym', 'Style', `${w} is not defined (common abbreviation; check the journal's list)`, '']); }
      else if (pos[0] < d) out.push(['Acronym', 'Problem', `${w} is used before it is defined`, B.slice(Math.max(0, pos[0] - 30), pos[0] + 30).replace(/\s+/g, ' ')]);
    }
    for (const [w] of defs) { const n = (uses.get(w) || []).length; if (n === 0) out.push(['Acronym', 'Style', `${w} is defined but never used again: spell it out instead`, '']); }
    // references
    const lines = R.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); const list = [];
    for (const l of lines) { const mm = l.match(/^\[?(\d{1,4})[\].)]?\s+(.*)$/); if (mm) list.push({ n: +mm[1], text: mm[2] }); else if (list.length) list[list.length - 1].text += ' ' + l; else list.push({ n: null, text: l }); }
    const numbered = list.filter((x) => x.n != null).length > list.length / 2;
    if (list.length) {
      if (numbered) {
        const cites = []; const cre = /\[(\d+(?:\s*[-–,]\s*\d+)*)\]|(?<![\w.])\((\d+(?:\s*[-–,]\s*\d+)*)\)/g;
        while ((m = cre.exec(B))) { const s = m[1] || m[2]; for (const part of s.split(',')) { const r = part.split(/[-–]/).map((x) => +x.trim()); if (r.length === 2 && r[1] >= r[0] && r[1] - r[0] < 50) for (let k = r[0]; k <= r[1]; k++) cites.push(k); else if (!isNaN(r[0])) cites.push(r[0]); } }
        const N = Math.max(...list.map((x) => x.n || 0)); const citedSet = new Set(cites);
        for (const c of citedSet) if (c > N || c < 1) out.push(['Reference', 'Problem', `[${c}] is cited but the list has ${N} references`, '']);
        for (const x of list) if (x.n && !citedSet.has(x.n)) out.push(['Reference', 'Problem', `reference ${x.n} is in the list but never cited`, x.text.slice(0, 90)]);
        const order = []; for (const c of cites) if (!order.includes(c)) order.push(c); const bad = order.findIndex((c, i) => c !== i + 1);
        if (bad >= 0 && order.length) out.push(['Reference', 'Check', `citations are not in order of first appearance: reference ${order[bad]} appears where ${bad + 1} was expected (Vancouver style needs first-appearance order)`, '']);
        for (let k = 1; k <= N; k++) if (!list.some((x) => x.n === k)) out.push(['Reference', 'Problem', `number ${k} is missing from the list`, '']);
      } else {
        const cites = [...B.matchAll(/([A-Z][A-Za-z'-]+)(?:\s+et al\.?|\s+(?:and|&)\s+[A-Z][A-Za-z'-]+)?,?\s*\(?((?:19|20)\d{2})[a-z]?\)?/g)].map((x) => [x[1].toLowerCase(), x[2]]);
        const keyOf = (txt) => { const a = (txt.match(/^([A-Z][A-Za-z'-]+)/) || [])[1]; const y = (txt.match(/\b((?:19|20)\d{2})\b/) || [])[1]; return a && y ? `${a.toLowerCase()} ${y}` : null; };
        const keys = list.map((x) => keyOf(x.text)); const cset = new Set(cites.map((c) => c.join(' ')));
        list.forEach((x, i) => { if (keys[i] && !cset.has(keys[i])) out.push(['Reference', 'Problem', `not cited in the text: ${keys[i]}`, x.text.slice(0, 90)]); });
        for (const c of cset) if (!keys.includes(c) && cites.length) out.push(['Reference', 'Check', `cited in the text but not found in the list: ${c}`, '']);
      }
      const seenT = new Map();
      list.forEach((x) => {
        const dois = x.text.match(/10\.\d{4,9}\/[^\s]+/g) || []; for (const d of dois) if (/[,;]$|\.$/.test(d) && !/\.\d+$/.test(d)) out.push(['DOI', 'Check', `DOI ends with punctuation: ${d}`, x.text.slice(0, 90)]);
        if (/doi\s*:?\s*$|doi\s*:?\s*10\.\s/i.test(x.text)) out.push(['DOI', 'Problem', 'DOI looks cut off', x.text.slice(0, 90)]);
        const k = (dois[0] || x.text.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 70)); if (seenT.has(k)) out.push(['Reference', 'Problem', `possible duplicate of reference ${seenT.get(k) ?? ''}`, x.text.slice(0, 90)]); else seenT.set(k, x.n);
      });
    }
    return { out, nRefs: list.length, nAcr: defs.size };
  };
  RT.tool({
    id: 'refcheck', group: 'writing', name: 'Acronym and reference checker', icon: 'quote',
    desc: 'Checks that each acronym is defined once at first use, and that every reference is cited, numbered in order, not duplicated and has a well-formed DOI.',
    inputs: [], pipe: false,
    params: [{ key: 'body', label: 'Manuscript text (without the reference list)', type: 'textarea', def: '', rows: 10 }, { key: 'refs', label: 'Reference list', type: 'textarea', def: '', rows: 8, help: 'Numbered (1. Smith J...) or author-year lists both work.' }],
    run(I, P) {
      if (!RT.str(P.body).trim()) throw new Error('Paste the manuscript text first.');
      const { out, nRefs, nAcr } = RT.checkRefs(P.body, P.refs); const by = RT.groupBy(out, (x) => x[1]);
      return { table: RT.table(['Kind', 'Level', 'What', 'Where'], out), report: [RT.tiles([[nAcr, 'acronyms defined'], [nRefs, 'references in the list'], [(by.get('Problem') || []).length, 'problems'], [(by.get('Check') || []).length + (by.get('Style') || []).length, 'to check']]), RT.note('This page works offline, so it cannot look DOIs up or check retraction databases. Run the final list through your reference manager\'s retraction alerts (Zotero and EndNote have them) or Retraction Watch.')] };
    },
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = RT;
})(typeof window !== 'undefined' ? window : globalThis);
