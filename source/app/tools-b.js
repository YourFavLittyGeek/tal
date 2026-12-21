/* Tools: clinical variables, analysis, setup and export, writing. */
(function (root) {
  const RT = root.RT || require('./core.js');
  const REF = root.RTRef || require('./refdata.js');
  const St = root.RTStats || require('./stats.js');
  const E = RT.E;
  const MRN = RT.MRN_COL; // the MRN first, a study ID or plain ID only when there is no MRN
  const yes = (v) => RT.truthy(v) === true || (RT.num(v) != null && RT.num(v) > 0);

  /* ================= Clinical variables ================= */
  RT.tool({
    id: 'phenotype', group: 'clinical', name: 'Phenotype builder', icon: 'layers',
    desc: 'Defines a condition from several sources at once, for example hypertension = an I10 code, or 2 systolic readings of 140 or more, or an antihypertensive. Each patient gets Yes/No and which rules were met.',
    inputs: [{ key: 'main', label: 'Patients (one row per patient)' }],
    params: [{ key: 'mrn', label: 'Patient ID', type: 'col', guess: MRN, need: true }, { key: 'name', label: 'Phenotype name', type: 'text', def: 'Hypertension' },
      { key: 'crit', label: 'Rules', type: 'list', def: [], fields: [{ key: 'label', label: 'Name', type: 'text' }, { key: 'table', label: 'Table', type: 'table' }, { key: 'col', label: 'Column', type: 'tcol' }, { key: 'test', label: 'Test', type: 'select', options: [['code', 'code starts with'], ['text', 'text contains'], ['ge', 'number at least'], ['le', 'number at most'], ['yes', 'is yes / 1']] }, { key: 'value', label: 'Value(s)', type: 'text' }, { key: 'n', label: 'Times needed', type: 'num' }, { key: 'count', label: 'Count times as', type: 'select', options: [['rows', 'Every matching row (as before)'], ['days', 'Separate days only']] }, { key: 'idcol', label: 'Patient ID column (blank = guess)', type: 'tcol' }, { key: 'datecol', label: 'Date column (blank = guess)', type: 'tcol' }] },
      { key: 'combine', label: 'Phenotype is Yes when', type: 'select', def: 'any', options: [['any', 'any rule is met'], ['all', 'all rules are met'], ['k2', 'at least 2 rules are met']] },
      { key: 'idx', label: 'Index date column (optional, limits rules to a window)', type: 'col', guess: /index|anchor/i }, { key: 'before', label: 'Days before index', type: 'num', def: 365 }, { key: 'after', label: 'Days after index', type: 'num', def: 0 },
      { key: 'noidx', label: 'A patient with no readable index date', type: 'select', def: 'unknown', options: [['unknown', 'Unknown, when the answer depends on the window'], ['any', 'Count records from any date']] },
      { key: 'neg', label: '"Text contains" rules: negated text ("no hypertension")', type: 'select', def: 'skip', options: [['skip', 'Do not count it'], ['count', 'Count it']] }],
    run(I, P, ctx) {
      const t = RT.copy(I.main), im = RT.ci(t, P.mrn), ii = RT.ci(t, P.idx);
      const tables = (ctx.ws && ctx.ws.tables) || {}; const crit = (P.crit || []).filter((c) => c.table && c.col);
      if (!crit.length) throw new Error('Add at least one rule: pick a table, a column and a test.');
      // shared fixes A (exact IDs, blank never matches), C (rule columns can be chosen; better guesses; columns used are reported),
      // H (negated text matches are counted and flagged, still counted as before), I (code ranges, several codes per cell), J (blank values stop)
      // each patient row is judged on its own index date; listOf holds every index date a patient has
      const listOf = new Map(); t.rows.forEach((r) => { const m = RT.mrn(r[im]); if (!m) return; const d = ii >= 0 ? RT.date(r[ii]) : null; (listOf.get(m) || listOf.set(m, new Set()).get(m)).add(d); });
      let dupPts = 0, noIdx = 0; if (ii >= 0) for (const ds of listOf.values()) { if (ds.size > 1) dupPts++; if (ds.has(null)) noIdx++; }
      if (ii >= 0) { if (P.before === '' || P.before == null || P.after === '' || P.after == null) throw new Error('Fill in "Days before index" and "Days after index" (0 is allowed), or clear the index date column.'); }
      const used = [], notes = [];
      const negRows = [];
      const hitsPer = crit.map((c, k) => {
        const T = tables[c.table] || (ctx.tableByName ? ctx.tableByName(c.table) : null); if (!T) throw new Error(`Rule ${k + 1}: the table "${c.table}" is not loaded.`);
        const pick = (chosen, guess, what) => { if (chosen) { const j = RT.ci(T, chosen); if (j < 0) throw new Error(`Rule ${k + 1}: ${what} column "${chosen}" is not in ${c.table}. Choose it again.`); return [j, false]; } const g = guess(); return [g ? RT.ci(T, g) : -1, !!g]; };
        const [cm, cmG] = pick(c.idcol, () => RT.guessCol(T.cols, [MRN, /patient|subject|record/i], /visit|encounter|accession|order|date|name/i), 'patient ID');
        if (cm < 0) throw new Error(`Rule ${k + 1}: TAL can't tell which column of ${c.table} holds the patient ID. Choose it in the rule.`);
        const [cd, cdG] = pick(c.datecol, () => RT.guessCol(T.cols, /date|time/i, /birth|\bdob\b|death|died/i), 'date');
        const cc = RT.ci(T, c.col); if (cc < 0) throw new Error(`Rule ${k + 1}: column "${c.col}" is not in ${c.table}.`);
        if ((c.test === 'ge' || c.test === 'le') && (RT.num(c.value) == null)) throw new Error(`Rule ${k + 1}: type the number to compare with.`);
        const vals = c.test === 'code' ? RT.codeList(c.value || '') : String(c.value || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
        if (c.test === 'code' && vals.bad.length) throw new Error(`Rule ${k + 1}: TAL could not read ${vals.bad.map((x) => `"${x}"`).join(', ')} as a code or range. Type it another way (for example I60-I69).`);
        const test = (v) => c.test === 'code' ? RT.codeHit(v, vals) : c.test === 'text' ? vals.some((x) => RT.lc(v).includes(x)) : c.test === 'ge' ? RT.num(v) != null && RT.num(v) >= +c.value : c.test === 'le' ? RT.num(v) != null && RT.num(v) <= +c.value : yes(v);
        const hits = new Map(); let negHits = 0, blankIds = 0, noIdxHits = 0; const byDays = c.count === 'days', windowed = ii >= 0 && cd >= 0;
        if (byDays && cd < 0) throw new Error(`Rule ${k + 1}: "Separate days only" needs a date column in ${c.table}. Choose it in the rule.`);
        const ruleName = c.label || `${c.col} ${c.test} ${c.value || ''}`.trim();
        T.rows.forEach((r, i) => {
          if (!test(r[cc])) return; const m = RT.mrn(r[cm]); if (!m) { blankIds++; return; } const own = listOf.get(m); if (!own) return;
          if (c.test === 'text' && RT.negatedText(r[cc], vals)) { negHits++; if (negRows.length < 5000) negRows.push([ruleName, m, i + 2, RT.str(r[cc]).slice(0, 300)]); if (P.neg !== 'count') return; }
          const d = windowed || byDays ? RT.date(r[cd]) : null; if (byDays && d == null) return;
          if (windowed && own.has(null)) noIdxHits++; // P3, open question Q1: still counted with any date, as before, and flagged
          if (windowed && d == null && !own.has(null)) return;
          (hits.get(m) || hits.set(m, []).get(m)).push(d);
        });
        const count = (m, ix) => { let l = hits.get(m); if (!l) return 0; if (windowed && ix != null) l = l.filter((d) => { if (d == null) return false; const dd = RT.days(ix, d); return dd >= -(+P.before) && dd <= +P.after; }); return byDays ? new Set(l.map((d) => RT.dayOf(d))).size : l.length; }; // P5
        const label = c.label || `${c.col} ${c.test} ${c.value || ''}`.trim();
        used.push(`Rule ${k + 1} (${label}): patient ID "${T.cols[cm]}"${cmG ? ' (guessed)' : ''}${ii >= 0 ? `, date ${cd >= 0 ? `"${T.cols[cd]}"${cdG ? ' (guessed)' : ''}` : 'none (window not applied)'}` : ''}`);
if (negHits) notes.push(`Rule ${k + 1}: ${negHits} matching row${negHits > 1 ? 's look' : ' looks'} negated ("no", "denies", "without"... before the word) and ${negHits > 1 ? 'were' : 'was'} ${P.neg === 'count' ? 'still counted, as you chose' : 'not counted'}. They are listed in "Negated text"; check a few.`);
        if (blankIds) notes.push(`Rule ${k + 1}: ${blankIds} matching row${blankIds > 1 ? 's have' : ' has'} no patient ID and ${blankIds > 1 ? 'were' : 'was'} not counted.`);
        if (noIdxHits) notes.push(`Rule ${k + 1}: ${noIdxHits} matching row${noIdxHits > 1 ? 's belong' : ' belongs'} to patients with no readable index date, so the window could not be applied and ${P.noidx === 'any' ? `${noIdxHits > 1 ? 'they were' : 'it was'} counted with any date, as you chose` : 'the answer is Unknown where it depends on them'}.`);
        if (ii >= 0 && cd < 0) notes.push(`Rule ${k + 1}: ${c.table} has no date column, so the window was not applied to this rule.`); // P4
        if ((+c.n || 1) > 1 && !byDays) notes.push(`Rule ${k + 1} needs ${+c.n} times and counts every matching row, so one reading entered twice, or two readings on the same day, count as 2. Choose "Separate days only" if your definition needs separate days (open choice, not yet decided).`);
        return { label, n: Math.max(1, +c.n || 1), count, windowed };
      });
      const blankPts = t.rows.filter((r) => !RT.mrn(r[im])).length; if (blankPts) notes.push(`${blankPts} patient row${blankPts > 1 ? 's have' : ' has'} no patient ID, so no rule can be met for ${blankPts > 1 ? 'them' : 'it'} (shown as No).`);
      if (noIdx) notes.push(`${noIdx} patient${noIdx > 1 ? 's have' : ' has'} no readable index date, so ${P.noidx === 'any' ? 'their rules are not limited to the window' : 'they are Unknown when the answer depends on the window'}.`);
      if (dupPts) notes.push(`${dupPts} patient ID${dupPts > 1 ? 's are' : ' is'} on more than one patient row with different index dates; each row was judged on its own index date.`);
      if (P.combine === 'k2' && crit.length < 2) notes.push('"At least 2 rules" is chosen but there is only one rule, so no patient can be Yes.'); // P9
      const need = P.combine === 'all' ? crit.length : P.combine === 'k2' ? 2 : 1; const R = [], W = []; const per = hitsPer.map(() => 0); let pos = 0, nUnk = 0;
      for (const r of t.rows) { const m = RT.mrn(r[im]), ix = ii >= 0 ? RT.date(r[ii]) : null; const unsure = []; const met = hitsPer.map((h, k) => { let ok = !!m && h.count(m, ix) >= h.n; if (ok && ii >= 0 && ix == null && h.windowed && P.noidx !== 'any') { unsure.push(k); ok = false; } if (ok) per[k]++; return ok; }); const nMet = met.filter(Boolean).length, y = nMet >= need, u = !y && nMet + unsure.length >= need; if (y) pos++; if (u) nUnk++; R.push(y ? 'Yes' : u ? 'Unknown' : 'No'); W.push(hitsPer.filter((_, k) => met[k]).map((h) => h.label).join('; ')); }
      RT.addCol(t, P.name || 'Phenotype', R); RT.addCol(t, `${P.name || 'Phenotype'}: rules met`, W);
      return { table: t, extras: negRows.length ? [{ name: 'Negated text', table: RT.table(['Rule', 'Patient ID', 'Row in table', 'Text'], negRows) }] : [], report: [RT.tiles([[t.rows.length, dupPts ? 'patient rows' : 'patients'], [pos, `${P.name || 'phenotype'} = Yes`], [t.rows.length - nUnk ? RT.round((pos / (t.rows.length - nUnk)) * 100, 1) + '%' : '', nUnk ? 'share of those known' : 'share'], ...(nUnk ? [[nUnk, 'Unknown']] : [])]), RT.bars('Patients meeting each rule', hitsPer.map((h, k) => [h.label, per[k]])), RT.note(`Columns used. ${used.join('. ')}. Choose the ID and date columns in a rule if a guess is wrong.`), ...notes.map((x) => RT.note(x))] };
    },
  });
  RT.tool({
    id: 'comorb', group: 'clinical', name: 'Comorbidity scores', icon: 'heart',
    desc: 'Charlson index (Charlson and updated Quan weights) and Elixhauser categories with the van Walraven score, from ICD-10 diagnosis codes.',
    inputs: [{ key: 'main', label: 'Diagnoses (MRN, ICD-10 code, date)' }, { key: 'other', label: 'Patients with index date (optional)', need: false }, { key: 'icd', label: 'ICD-10-CM code list (optional, to find codes that are not real)', need: false }],
    params: [{ key: 'mrn', label: 'Diagnoses: patient ID', type: 'col', guess: MRN, need: true }, { key: 'code', label: 'Diagnoses: ICD-10 code', type: 'col', guess: [/icd/i, /code|\bdx\b|diag/i], not: /date|time|desc|name|text/i, need: true }, { key: 'date', label: 'Diagnoses: date', type: 'col', guess: [/(diag|dx|code|encounter|visit|service|admi|event).*(date|time)|(date|time).*(diag|dx|code|encounter|visit|service)/i, /date/i], not: /birth|\bdob\b|death|died/i },
      { key: 'pmrn', label: 'Patients: ID', type: 'col', of: 'other', guess: MRN }, { key: 'pidx', label: 'Patients: index date', type: 'col', of: 'other', guess: [/index|anchor/i, /date/i], not: /birth|\bdob\b|death|died/i },
      { key: 'look', label: 'Use codes from this many days before the index date (blank = all before)', type: 'num', def: 365 },
      { key: 'onday', label: 'Codes dated on the index day', type: 'select', def: 'count', ifIn: 'other', options: [['count', 'Count them'], ['skip', 'Leave them out (only codes before the index day)']], help: 'If the index event is a diagnosis (such as a stroke), its own code on that day also scores as a comorbidity. Leave them out to avoid that.' },
      { key: 'noidx', label: 'A patient with no readable index date', type: 'select', def: 'skip', ifIn: 'other', options: [['skip', 'Not scored'], ['all', 'Scored from all codes, any date']] },
      { key: 'icol', label: 'Code list: code column', type: 'col', of: 'icd', guess: [/^(icd.?10.?cm.?)?codes?$/i, /icd|code/i], not: /desc|name|order|valid/i, ifIn: 'icd' },
      { key: 'which', label: 'Scores', type: 'select', def: 'both', options: [['both', 'Charlson and Elixhauser'], ['charlson', 'Charlson only'], ['elix', 'Elixhauser only']] }],
    /* Second-pass fixes (tool-audits/30 H5, H6, M5; the project owner's decision "ICD-10 only, report ICD-9", Dec 16 2026):
       - each code in a cell is sorted by its shape into ICD-10, ICD-9 or unreadable; only ICD-10-shaped codes are matched
         against the ICD-10 lists, so ICD-9 E860-E879 no longer count as Elixhauser fluid disorders, nor E890 as hypothyroidism;
       - a code written E8xx or E9xx with no dot could be either system: when the file has any code that can only be ICD-9,
         these are taken as ICD-9 (not scored); otherwise they are read as ICD-10. Either way they are counted in a note;
       - every patient gets the counts of codes scored, ICD-9 codes not scored, unreadable codes and codes with an unreadable
         date, and a Coverage column; a patient with ICD-9 or unreadable codes is marked incomplete, never scored as if complete;
       - the shape check is not a full code check (that needs the ICD-10-CM code set): I21XYZ still has an ICD-10 shape. */
    run(I, P) {
      const D = I.main, dm = RT.ci(D, P.mrn), dc = RT.ci(D, P.code), dd = RT.ci(D, P.date);
      const CH = REF.CHARLSON.map(([k, n, c, w1, w2]) => ({ k, n, pre: RT.codeList(c), w1, w2 })), EL = REF.ELIX.map(([k, n, c, w]) => ({ k, n, pre: RT.codeList(c), w }));
      // every patient row is scored with its own index date: a unit is one patient ID with one index date
      let pts = null; const unitsOf = new Map(), hasIdx = !!(I.other && P.pmrn && P.pidx && RT.ci(I.other, P.pidx) >= 0); const ukey = (m, ix) => m + '\u0001' + (ix == null ? '' : ix);
      if (I.other && P.pmrn) { const O = I.other, om = RT.ci(O, P.pmrn), oi = RT.ci(O, P.pidx); pts = O.rows.map((r) => ({ m: RT.mrn(r[om]), ix: hasIdx ? RT.date(r[oi]) : null })); for (const u of pts) { if (!u.m) continue; const l = unitsOf.get(u.m) || unitsOf.set(u.m, []).get(u.m); if (!l.some((x) => x.ix === u.ix)) l.push({ ix: u.ix, key: ukey(u.m, u.ix) }); } }
      const ptRows = pts ? pts.map((u) => u.m).filter(Boolean) : []; const dupPts = ptRows.length - new Set(ptRows).size; const noIdx = hasIdx ? [...unitsOf.values()].filter((l) => l.some((u) => u.ix == null)).length : 0; let noIdxCodes = 0;
      if (hasIdx && dd < 0) throw new Error('Choose the diagnosis date column, or clear the index date column. Without a date, TAL cannot tell which codes come before the index date.');
      // an optional list of real codes; a shortened code (I50 for I50.9) is accepted
      let real = null; if (I.icd) { const jc = RT.ci(I.icd, P.icol); if (jc < 0) throw new Error('Choose the code column of the ICD-10-CM code list.'); real = new Set(); for (const r of I.icd.rows) { const c = RT.codeNorm(r[jc]); if (c.length < 3) continue; for (let k = 3; k <= c.length; k++) real.add(c.slice(0, k)); } if (!real.size) throw new Error('The ICD-10-CM code list has no codes in the chosen column.'); }
      // sort one code by shape: 'i10', 'i9', 'amb' (E8xx/E9xx with no dot) or 'bad'
      const I10 = /^[A-Z][0-9][0-9A-Z](\.?[0-9A-Z]{1,4})?$/, I9 = /^(\d{3}(\.\d{1,2})?|\d{4,5}|V\d{2}(\.\d{1,2})?|E\d{3}\.\d)$/;
      const kindOf = (raw) => {
        let x = raw.trim().toUpperCase(); let sys = '';
        const pm = x.match(/^ICD[-\s]?(9|10)(?:[-\s]?CM)?\s*[:=]?\s*/); if (pm) { sys = pm[1]; x = x.slice(pm[0].length); }
        if (!x) return { k: 'bad', c: raw.trim() };
        if (sys === '9') return { k: I9.test(x) || /^E\d{3,4}$/.test(x) ? 'i9' : 'bad', c: x };
        if (/^E[89]\d{2,3}$/.test(x)) return { k: sys === '10' ? 'i10' : 'amb', c: x };
        if (/^V\d{2}(\.\d{1,2})?$/.test(x) && sys !== '10') return { k: 'amb', c: x };
        if (I10.test(x) && !(/^\d/.test(x))) return { k: 'i10', c: x };
        if (I9.test(x)) return { k: 'i9', c: x };
        return { k: 'bad', c: x };
      };
      // a cell may hold several codes ("I10; C78.0"); free text like "heart failure" is one unreadable entry
      const cellCache = new Map();
      const cellOf = (v) => {
        const key = RT.str(v); let c = cellCache.get(key); if (c) return c; c = [];
        for (const part of key.split(/[,;|]+/).map((x) => x.trim()).filter(Boolean)) {
          const subs = part.split(/\s+/); const ks = subs.map(kindOf);
          if (subs.length > 1 && ks.some((k) => k.k === 'bad') && !/^ICD/i.test(part)) c.push({ k: 'bad', c: part }); else c.push(...(subs.length > 1 && /^ICD/i.test(part) ? [kindOf(part)] : ks));
        }
        cellCache.set(key, c); return c;
      };
      const hitCache = new Map(); // C8: each distinct code is matched once
      const hitsOf = (code) => { let h = hitCache.get(code); if (h) return h; const n = RT.codeNorm(code); h = []; for (const c of CH) if (RT.codeHit(n, c.pre)) h.push('c_' + c.k); for (const c of EL) if (RT.codeHit(n, c.pre)) h.push('e_' + c.k); hitCache.set(code, h); return h; };
      // file-level rule for E8xx/E9xx with no dot
      let fileIcd9 = false; for (const r of D.rows) { if (cellOf(r[dc]).some((x) => x.k === 'i9')) { fileIcd9 = true; break; } }
      const per = new Map(); let used = 0, skipped = 0, badD = 0, blankD = 0, n10 = 0, n9 = 0, nBad = 0, nAmb = 0, nFake = 0, onDay = 0; const fakeSeen = new Map(); const ambSeen = new Map(), badSeen = new Map(), i9Seen = new Map();
      const ptOf = (m) => per.get(m) || per.set(m, { s: new Set(), rows: 0, i10: 0, i9: 0, bad: 0, badDate: 0 }).get(m);
      const seen = (mp, k) => mp.set(k, (mp.get(k) || 0) + 1);
      for (const r of D.rows) {
        const m = RT.mrn(r[dm]); if (!m) { blankD++; continue; }
        const cell = cellOf(r[dc]); let took = false;
        for (const u of pts ? unitsOf.get(m) || [] : [{ ix: null, key: m }]) {
          const pt = ptOf(u.key);
          if (hasIdx && u.ix == null) { noIdxCodes++; if (P.noidx !== 'all') continue; }
          if (u.ix != null) { const d = RT.date(r[dd]); if (d == null) { badD++; pt.badDate++; continue; } const same = RT.dayOf(d) === RT.dayOf(u.ix); if (same) onDay++; if (d > u.ix + RT.DAY - 1 && !same || (same && P.onday === 'skip') || (P.look !== '' && P.look != null && RT.days(d, u.ix) > +P.look)) { skipped++; continue; } }
          used++; pt.rows++; const tally = !took; took = true; // file-level counts once per code, also when a patient has two index dates
          for (const x of cell) {
            let k = x.k; if (k === 'amb') { if (tally) { nAmb++; seen(ambSeen, x.c); } k = fileIcd9 ? 'i9' : 'i10'; }
            if (k === 'i10' && real && !real.has(RT.codeNorm(x.c))) { pt.fake = (pt.fake || 0) + 1; if (tally) { nFake++; seen(fakeSeen, x.c); } }
            else if (k === 'i10') { if (tally) n10++; pt.i10++; for (const h of hitsOf(x.c)) pt.s.add(h); }
            else if (k === 'i9') { if (tally) { n9++; seen(i9Seen, x.c); } pt.i9++; }
            else { if (tally) { nBad++; seen(badSeen, x.c); } pt.bad++; }
          }
        }
      }
      const ids = pts ? pts.map((u) => [u.m, u.m ? ukey(u.m, u.ix) : null, u.ix]) : [...per.keys()].map((m) => [m, m, null]); const cols = ['MRN'], rows = [];
      const doC = P.which !== 'elix', doE = P.which !== 'charlson';
      if (doC) cols.push(...CH.map((c) => `CCI: ${c.n}`), 'Charlson index', 'Charlson index (Quan 2011 weights)');
      if (doE) cols.push(...EL.map((c) => `Elix: ${c.n}`), 'Elixhauser count', 'Elixhauser van Walraven score');
      cols.push('ICD-10 codes scored', 'ICD-9 codes (not scored)', 'Unreadable codes (not scored)', 'Codes with an unreadable date (not used)', 'Coverage');
      const scores = [], cScores = []; let nComplete = 0;
      const width = cols.length; let nUnscored = 0;
      for (const [m, uk, ix] of ids) {
        if (hasIdx && m && ix == null && P.noidx !== 'all') { const row = new Array(width).fill(''); row[0] = m; row[width - 1] = 'Not scored: no index date'; rows.push(row); nUnscored++; continue; }
        const pt = per.get(uk) || { s: new Set(), rows: 0, i10: 0, i9: 0, bad: 0, badDate: 0 }; const s = pt.s; const row = [m]; let cci = null;
        if (doC) {
          const has = (k) => s.has('c_' + k);
          const flags = CH.map((c) => { if (c.k === 'mld' && has('msld')) return 0; if (c.k === 'diab' && has('diabwc')) return 0; if (c.k === 'canc' && has('metacanc')) return 0; return has(c.k) ? 1 : 0; });
          row.push(...flags, CH.reduce((t, c, i) => t + flags[i] * c.w1, 0), CH.reduce((t, c, i) => t + flags[i] * c.w2, 0)); scores.push(row[row.length - 2]); cci = row[row.length - 2];
        }
        if (doE) {
          const has = (k) => s.has('e_' + k);
          const flags = EL.map((c) => { if (c.k === 'diabunc' && has('diabc')) return 0; if (c.k === 'solidtum' && has('metacanc')) return 0; if (c.k === 'hypunc' && has('hypc')) return 0; return has(c.k) ? 1 : 0; });
          row.push(...flags, flags.reduce((a, b) => a + b, 0), EL.reduce((t, c, i) => t + flags[i] * c.w, 0));
        }
        const why = [pt.i9 ? 'ICD-9 codes not scored' : '', pt.bad ? 'unreadable codes not scored' : '', pt.badDate ? 'codes with an unreadable date not used' : '', pt.fake ? 'codes not in your code list not scored' : ''].filter(Boolean);
        const cov = why.length ? `Incomplete: ${why.join('; ')}` : !pt.rows ? (per.has(uk) ? 'No codes in the window' : 'No diagnosis codes') : 'Complete';
        if (cov === 'Complete') { nComplete++; if (cci != null) cScores.push(cci); }
        row.push(pt.i10, pt.i9, pt.bad, pt.badDate, cov); rows.push(row);
      }
      const dist = new Map(); scores.forEach((x) => { const k = x >= 5 ? '5 or more' : String(x); dist.set(k, (dist.get(k) || 0) + 1); });
      const top = (mp) => RT.listCounts([...mp].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, n]), 6).replace(/ rows\)/g, ')');
      return { table: { cols, rows }, report: [RT.tiles([[rows.length, 'patients'], [nComplete, 'patients with complete coverage'], [n10, 'ICD-10 codes scored'], [n9, 'ICD-9 codes not scored'], [nBad, 'unreadable codes not scored'], [skipped, 'codes outside the window'], [badD, 'codes with an unreadable date (not used)'], [cScores.length ? St.median(cScores) : '', 'median Charlson index (complete coverage only)']]), doC ? RT.bars('Patients by Charlson index', [...dist].sort((a, b) => (a[0] > b[0] ? 1 : -1))) : RT.note(''),
        RT.note(`Columns used: patient ID "${P.mrn}", code "${P.code}"${P.date ? `, date "${P.date}"` : ''}${I.other && P.pidx ? `, index date "${P.pidx}"` : ''}. A cell with several codes is read code by code.${blankD ? ` ${blankD} diagnosis row${blankD > 1 ? 's have' : ' has'} no patient ID and ${blankD > 1 ? 'were' : 'was'} not used.` : ''}`),
        RT.note('Coverage: "Complete" means every code used for the patient was an ICD-10 code. A patient marked incomplete or with no codes may have conditions that are not scored, so their scores of 0 are not evidence of no disease.'),
...(noIdx ? [RT.note(`${noIdx} patient${noIdx > 1 ? 's have' : ' has'} no readable index date. ${P.noidx === 'all' ? `${noIdx > 1 ? 'They were' : 'It was'} scored from all codes with any date (${noIdxCodes} rows), as you chose.` : `${noIdx > 1 ? 'They were' : 'It was'} not scored: the columns are blank and Coverage says why.`}`)] : []),
        ...(nFake ? [RT.note(`${nFake} code${nFake > 1 ? 's are' : ' is'} not in your ICD-10-CM list (for example ${top(fakeSeen)}) and ${nFake > 1 ? 'were' : 'was'} not scored.`)] : []),
        ...(n9 ? [RT.note(`${n9} code${n9 > 1 ? 's look' : ' looks'} like ICD-9 (for example ${top(i9Seen)}). Only ICD-10 lists are built in, so they are not scored and those patients are marked incomplete.`)] : []),
        ...(nBad ? [RT.note(`${nBad} code${nBad > 1 ? 's are' : ' is'} not readable as ICD-10 or ICD-9 (for example ${top(badSeen)}). They are not scored and those patients are marked incomplete.`)] : []),
        ...(nAmb ? [RT.note(`${nAmb} code${nAmb > 1 ? 's' : ''} written like ${top(ambSeen)} could be ICD-10 or ICD-9. ${fileIcd9 ? 'This file has ICD-9 codes, so they were taken as ICD-9 and not scored.' : 'This file has no code that can only be ICD-9, so they were read as ICD-10. Check them if the file may hold ICD-9 codes.'}`)] : []),
        ...(dupPts ? [RT.note(`${dupPts} patient row${dupPts > 1 ? 's repeat' : ' repeats'} an ID already in the patients table, so ${dupPts > 1 ? 'those patients appear' : 'that patient appears'} more than once in the output, each time scored with the index date on that row.`)] : []),
...(hasIdx ? [RT.note(P.onday === 'skip' ? `Codes dated on the index day were left out, as you chose (${onDay} row${onDay === 1 ? '' : 's'}).` : `${onDay} row${onDay === 1 ? '' : 's'} dated on the index day ${onDay === 1 ? 'was' : 'were'} counted. If the index event is itself a diagnosis, its own code scores as a comorbidity; choose "Leave them out" to avoid that.`)] : []),
        RT.note('ICD-10 only, using the Quan 2005 coding algorithms. ' + (real ? '' : 'Codes are sorted by their shape, which is not a full code check: a code with an ICD-10 shape that is not a real code (for example I21XYZ) can still match. Add a code list to check them.') + ' Mild liver disease, uncomplicated diabetes and non-metastatic cancer are not counted when the more severe form is present. Check the code lists against your reference before publication.')] };
    },
  });
  RT.tool({
    id: 'riskscores', group: 'clinical', name: 'Stroke and bleeding risk scores', icon: 'heart',
    desc: 'CHA₂DS₂-VASc and HAS-BLED from yes/no and age columns you already have. Missing or unreadable items are never counted as "no": the score is given only when every item is known, with the observed points, the highest possible score and the missing count alongside.',
    inputs: [{ key: 'main', label: 'Patients' }],
    params: [{ key: 'age', label: 'Age', type: 'col', guess: /^age/i }, { key: 'sex', label: 'Sex (required)', type: 'col', guess: /^sex|gender/i, need: true }, { key: 'female', label: 'Sex values that mean female (required, comma-separated)', type: 'text', def: '', help: 'For example F, Female. TAL no longer guesses which values mean female.' }, { key: 'male', label: 'Sex values that mean male (optional, comma-separated)', type: 'text', def: '', help: 'If you type these, any other value counts as missing. If you leave this empty, values that are not female count as not female and are listed.' }, { key: 'chf', label: 'Heart failure', type: 'col', guess: /chf|heart.?fail/i }, { key: 'htn', label: 'Hypertension', type: 'col', guess: /htn|hypertens/i, not: /uncontrol|poorly/i },
      { key: 'dm', label: 'Diabetes', type: 'col', guess: /diab|dm$/i }, { key: 'stroke', label: 'Prior stroke, TIA or thromboembolism', type: 'col', guess: /stroke|\btia\b|thrombo|embol/i, not: /dementia|risk|score|outcome|follow/i }, { key: 'vasc', label: 'Vascular disease (MI, PAD, aortic plaque)', type: 'col', guess: [/^vascular|vascular dis|peripheral art|\bpad\b|\bcad\b|\bmi\b|myocard|aortic plaque/i, /vasc/i], not: /cerebro|risk|score|outcome|follow/i },
      { key: 'uhtn', label: 'HAS-BLED: uncontrolled hypertension (systolic over 160)', type: 'col', guess: /uncontrol|poorly.?control|sbp.?(>|over|above).?160/i, help: 'HAS-BLED counts only uncontrolled hypertension. If you have no such column, you can choose the hypertension column, but say so in your methods.' },
      { key: 'renal', label: 'HAS-BLED: abnormal renal function', type: 'col', guess: /renal|ckd|dialysis/i }, { key: 'liver', label: 'HAS-BLED: abnormal liver function', type: 'col', guess: /liver|cirrho/i }, { key: 'bleed', label: 'HAS-BLED: prior major bleeding', type: 'col', guess: /bleed/i, not: /follow|outcome|after|within|post|incident|new|\bat\b|\d+\s*(y|yr|year|mo|month|d|day)/i },
      { key: 'inr', label: 'HAS-BLED: labile INR', type: 'col', guess: /labile/i }, { key: 'drugs', label: 'HAS-BLED: antiplatelet or NSAID use', type: 'col', guess: /antiplatelet|nsaid|aspirin/i }, { key: 'alc', label: 'HAS-BLED: alcohol (8+ drinks a week)', type: 'col', guess: /alcohol|etoh/i }],
    /* Second-pass fixes (tool-audits/30 H3, H4, M6, M7, L1; the project owner's decisions of Dec 16 2026):
       - every item is 1, 0, missing (blank or a missing word) or invalid (any other value); missing and invalid are never 0;
       - the sex column and the values that mean female are required (no guessing);
       - per score: the observed points from known items, the highest possible score (observed plus the most each unknown item
         could add, from the published item weights), the count of missing or invalid items, and a status;
       - the score itself (columns "CHA2DS2-VASc" and "HAS-BLED") is filled only when every item is known. Neither instrument
         publishes a rule for scoring with missing items, so a partial sum is marked unavailable, never shown as the score;
       - no risk category is assigned (TAL had none; categories need validated cut-offs chosen by the researcher). */
    run(I, P) {
      const t = RT.copy(I.main);
      if (!P.sex || RT.ci(t, P.sex) < 0) throw new Error('Choose the Sex column. CHA₂DS₂-VASc gives a point for female sex, and TAL does not guess it.');
      const list = (x) => RT.str(x).split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
      const femList = list(P.female), maleList = list(P.male);
      if (!femList.length) throw new Error('Type the values in the Sex column that mean female (for example F, Female). TAL no longer guesses them.');
      const both = femList.filter((v) => maleList.includes(v)); if (both.length) throw new Error(`"${both.join('", "')}" is typed as both female and male. Fix one of the two lists.`);
      const g = (r, k) => (P[k] ? r[RT.ci(t, P[k])] : null);
      const label = (k) => this.params.find((p) => p.key === k).label.replace(/^HAS-BLED: /, '').replace(/ \(required.*\)$/, '');
      const MISSW = /^(unknown|unk|not known|not recorded|not documented|missing|n\/?a|na|none recorded|declined|refused|not stated|\.|-|\?|\*)$/i;
      // item value: 1, 0, 'miss' or 'bad'
      const item = (v) => { if (RT.blank(v)) return 'miss'; if (typeof v === 'string' && MISSW.test(v.trim())) return 'miss'; const e = RT.ev01(v); return e == null ? 'bad' : e; };
      // age: a number from 0 to 120; "80 years", "80 y", "80yo" read as 80; "90+", ">89", ">=90" read as at least 90
      const ageOf = (v) => {
        if (RT.blank(v)) return { st: 'miss' }; if (typeof v === 'string' && MISSW.test(v.trim())) return { st: 'miss' };
        let n = RT.num(v); let m;
        if (n == null && typeof v === 'string') { const s = v.trim().toLowerCase(); if ((m = s.match(/^(\d{1,3}(?:\.\d+)?)\s*(y|yr|yrs|yo|years?|years? old)\.?$/))) n = +m[1]; else if ((m = s.match(/^(\d{2,3})\s*\+$|^>\s*=?\s*(\d{2,3})$|^≥\s*(\d{2,3})$/))) { const k = +(m[1] || m[2] || m[3]); n = /^>\s*(?!=)/.test(s) ? k + 1 : k; } }
        if (n == null) return { st: 'bad' }; if (n < 0 || n > 120) return { st: 'bad' }; return { st: 'ok', n };
      };
      const sexOf = (v) => { if (RT.blank(v)) return 'miss'; const x = RT.str(v).trim().toLowerCase(); if (femList.includes(x)) return 1; if (maleList.length) return maleList.includes(x) ? 0 : MISSW.test(x) ? 'miss' : 'bad'; return MISSW.test(x) ? 'miss' : 0; };
      const ITEMS = ['chf', 'htn', 'dm', 'stroke', 'vasc', 'uhtn', 'renal', 'liver', 'bleed', 'inr', 'drugs', 'alc'];
      const notChosen = [...(P.age ? [] : ['age']), ...ITEMS.filter((k) => !P[k])];
      const cnt = { age: { miss: 0, bad: 0 }, sex: { miss: 0, bad: 0 } }; ITEMS.forEach((k) => { cnt[k] = { miss: 0, bad: 0 }; });
      const badAge = new Map(), badSex = new Map(), notFem = new Map(), badItem = new Map();
      const out = { A: [], Ao: [], Ah: [], Am: [], As: [], B: [], Bo: [], Bh: [], Bm: [], Bs: [] };
      const STAT_OK = 'Complete', STAT_NO = 'Unavailable: missing or invalid items (the observed points are a partial sum, not a validated score)';
      for (const r of t.rows) {
        // each cell is read once per row and counted once (L1)
        const age = P.age ? ageOf(g(r, 'age')) : { st: 'miss' };
        if (P.age && age.st !== 'ok') { cnt.age[age.st]++; if (age.st === 'bad') { const k = RT.str(g(r, 'age')).trim(); badAge.set(k, (badAge.get(k) || 0) + 1); } }
        const sv = g(r, 'sex'), sx = sexOf(sv);
        if (sx === 'miss' || sx === 'bad') { cnt.sex[sx]++; if (sx === 'bad') { const k = RT.str(sv).trim(); badSex.set(k, (badSex.get(k) || 0) + 1); } }
        else if (sx === 0 && !maleList.length) { const k = RT.str(sv).trim(); notFem.set(k, (notFem.get(k) || 0) + 1); }
        const it = {};
        for (const k of ITEMS) { if (!P[k]) { it[k] = 'miss'; continue; } const v = g(r, k); it[k] = item(v); if (it[k] === 'miss' || it[k] === 'bad') { cnt[k][it[k]]++; if (it[k] === 'bad') { const key = `${label(k)}: "${RT.str(v).trim()}"`; badItem.set(key, (badItem.get(key) || 0) + 1); } } }
        // [points if known, highest it could add if unknown]
        const known = (x) => x === 0 || x === 1;
        const score = (parts) => { let obs = 0, hi = 0, m = 0; for (const [ok, pts, max] of parts) { if (ok) { obs += pts; hi += pts; } else { hi += max; m++; } } return { obs, hi, m }; };
        const aOK = age.st === 'ok';
        const cha = score([[aOK, aOK ? (age.n >= 75 ? 2 : age.n >= 65 ? 1 : 0) : 0, 2], [known(sx), sx === 1 ? 1 : 0, 1], [known(it.chf), it.chf, 1], [known(it.htn), it.htn, 1], [known(it.dm), it.dm, 1], [known(it.stroke), 2 * it.stroke, 2], [known(it.vasc), it.vasc, 1]]);
        const hb = score([[known(it.uhtn), it.uhtn, 1], [known(it.renal), it.renal, 1], [known(it.liver), it.liver, 1], [known(it.stroke), it.stroke, 1], [known(it.bleed), it.bleed, 1], [known(it.inr), it.inr, 1], [aOK, aOK && age.n > 65 ? 1 : 0, 1], [known(it.drugs), it.drugs, 1], [known(it.alc), it.alc, 1]]);
        out.A.push(cha.m ? '' : cha.obs); out.Ao.push(cha.obs); out.Ah.push(cha.hi); out.Am.push(cha.m); out.As.push(cha.m ? STAT_NO : STAT_OK);
        out.B.push(hb.m ? '' : hb.obs); out.Bo.push(hb.obs); out.Bh.push(hb.hi); out.Bm.push(hb.m); out.Bs.push(hb.m ? STAT_NO : STAT_OK);
      }
      RT.addCol(t, 'CHA2DS2-VASc', out.A); RT.addCol(t, 'CHA2DS2-VASc observed points', out.Ao); RT.addCol(t, 'CHA2DS2-VASc highest possible', out.Ah); RT.addCol(t, 'CHA2DS2-VASc unknown items', out.Am); RT.addCol(t, 'CHA2DS2-VASc status', out.As);
      RT.addCol(t, 'HAS-BLED', out.B); RT.addCol(t, 'HAS-BLED observed points', out.Bo); RT.addCol(t, 'HAS-BLED highest possible', out.Bh); RT.addCol(t, 'HAS-BLED unknown items', out.Bm); RT.addCol(t, 'HAS-BLED status', out.Bs);
      const usedCols = this.params.filter((p) => P[p.key] && p.type === 'col').map((p) => `${label(p.key)} = "${P[p.key]}"`); // shared fix C
      const nts = [RT.note(`Columns used: ${usedCols.join('; ')}. Female values: ${femList.join(', ')}${maleList.length ? `; male values: ${maleList.join(', ')}` : ''}. TAL fills the columns from their names; check each is a baseline history column, not a lab value or a follow-up outcome.`)];
      nts.push(RT.note('A score is given only when every item is known. When any item is blank, a missing word (unknown, NA, not recorded) or not 1/0 or yes/no, the score is left blank and marked unavailable; "observed points" to "highest possible" is the range the score could be in. Neither score publishes a rule for missing items, so a partial sum is not a validated score. No risk category is assigned.'));
      const chaOff = notChosen.filter((k) => ['age', 'chf', 'htn', 'dm', 'stroke', 'vasc'].includes(k)).length > 0, hbOff = notChosen.filter((k) => !['chf', 'htn', 'dm', 'vasc'].includes(k)).length > 0;
      if (notChosen.length) nts.push(RT.note(`No column chosen for: ${notChosen.map((k) => (k === 'age' ? 'Age' : label(k))).join(', ')}. Those items are unknown for every patient, not counted as "no", so ${[chaOff ? 'no CHA₂DS₂-VASc' : '', hbOff ? 'no HAS-BLED' : ''].filter(Boolean).join(' and ')} score can be complete.`));
      const per = [['age', 'Age'], ['sex', 'Sex'], ...ITEMS.filter((k) => P[k]).map((k) => [k, label(k)])].filter(([k]) => cnt[k].miss || cnt[k].bad).map(([k, n]) => `${n} ${cnt[k].miss ? `${cnt[k].miss} missing` : ''}${cnt[k].miss && cnt[k].bad ? ', ' : ''}${cnt[k].bad ? `${cnt[k].bad} invalid` : ''}`);
      if (per.length) nts.push(RT.note(`Unknown items, by column (each cell counted once): ${per.join('; ')}.`));
      if (badAge.size) nts.push(RT.note(`Ages that are not a number from 0 to 120 were treated as invalid: ${RT.listCounts([...badAge])}. "80 years" and "90+" are read (90+ as at least 90).`));
      if (badSex.size) nts.push(RT.note(`Sex values that are in neither list were treated as invalid: ${RT.listCounts([...badSex])}.`));
      if (notFem.size) nts.push(RT.note(`Counted as not female (no sex point): ${RT.listCounts([...notFem].sort((x, y) => y[1] - x[1]), 8)}. Type male values too if any other value should count as missing.`));
      if (badItem.size) nts.push(RT.note(`Values that are not 1/0 or yes/no were treated as invalid, not as "no": ${RT.listCounts([...badItem].sort((x, y) => y[1] - x[1]), 8)}. A number like an eGFR or an INR value is not read as yes.`));
      const seen = new Set(t.rows.map((r) => RT.str(g(r, 'sex')).trim().toLowerCase())); const unseen = femList.filter((v) => !seen.has(v));
      if (unseen.length === femList.length && t.rows.length) nts.push(RT.note(`None of the female values (${femList.join(', ')}) appear in "${P.sex}". Check the list.`));
      if (P.uhtn && RT.lc(P.uhtn) === RT.lc(P.htn)) nts.push(RT.note('HAS-BLED "H" here is any hypertension, because the same column was chosen for both; the score defines it as uncontrolled (systolic over 160), so HAS-BLED may be too high.'));
      const cA = out.A.filter((x) => x !== ''), cB = out.B.filter((x) => x !== '');
      return { table: t, report: [RT.tiles([[cA.length, 'complete CHA₂DS₂-VASc'], [out.A.length - cA.length, 'CHA₂DS₂-VASc unavailable (missing data)'], [cB.length, 'complete HAS-BLED'], [out.B.length - cB.length, 'HAS-BLED unavailable (missing data)'], [cA.length ? RT.round(St.median(cA), 1) : '', 'median CHA₂DS₂-VASc (complete only)'], [cB.length ? RT.round(St.median(cB), 1) : '', 'median HAS-BLED (complete only)']]), ...nts] };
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
      const t = RT.copy(I.main), S0 = REF.SCALES[P.scale]; let cols = P.items || []; const nts = [];
      // K2: when every ticked column has an item number at the end of its name, items follow those numbers, not the order ticked
      const tok = (c) => { const m = RT.str(c).match(/(\d+)\s*([a-c])?\s*$/i); return m ? [+m[1], (m[2] || '').toLowerCase()] : null; };
      if (cols.length > 1 && cols.every(tok)) { const keys = cols.map((c) => tok(c).join('')); if (new Set(keys).size === cols.length) { const sorted = [...cols].sort((x, y) => { const a = tok(x), b = tok(y); return a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0); }); if (sorted.some((c, i) => c !== cols[i])) { nts.push(`The columns were ticked in another order; items were put in the order of the numbers in their names (${sorted.join(', ')}).`); cols = sorted; } } }
      if (!cols.length) throw new Error('Tick the item columns, in order.');
      if (!S0 && (RT.num(P.min) == null || RT.num(P.max) == null)) throw new Error('My own scale: fill in the lowest and highest item values.'); // shared fix J
      const spec = S0 ? S0.items : cols.map((c) => [c, +P.min, +P.max]);
      if (S0 && cols.length !== spec.length) throw new Error(`${S0.name} has ${spec.length} items; you ticked ${cols.length} columns.`);
      const rev = new Set(); for (const p of String(P.rev || '').split(/[,\s]+/).filter(Boolean)) { const m = p.match(/^(\d+)\s*[-–]\s*(\d+)$/); if (m) { for (let i = +m[1]; i <= +m[2]; i++) rev.add(i - 1); } else if (/^\d+$/.test(p)) rev.add(+p - 1); else throw new Error(`Reverse-scored items: TAL could not read "${p}". Type item numbers like 2, 5 or a range like 1-3.`); } // K4
      const step = S0 ? (P.scale === 'barthel' ? 5 : 1) : 0; // K1: built-in items take whole numbers (Barthel in steps of 5)
      const noProrate = S0 && (P.scale === 'nihss' || P.scale === 'moca'); let notProrated = 0, noEdu = 0; // K3
      const js = cols.map((c) => RT.ci(t, c)), je = RT.ci(t, P.edu); const tot = [], band = [], n = [], flag = []; let outR = 0;
      for (const r of t.rows) {
        const vals = js.map((j, k) => { const v = RT.num(r[j]); if (v == null) return null; const [, lo, hi] = spec[k]; if (v < lo || v > hi || (step && (v - lo) % step !== 0)) { outR++; return 'bad'; } return rev.has(k) ? lo + hi - v : v; });
        const bad = vals.includes('bad'), have = vals.filter((v) => typeof v === 'number'); const missN = vals.filter((v) => v == null).length; // K6: an out-of-range item is not also counted as missing
        let total = '';
        let eduMiss = false;
        if (!bad && missN <= (+P.maxMiss || 0) && have.length && !(missN && noProrate)) { total = missN ? Math.round((St.sum(have) / have.length) * vals.length) : St.sum(have); if (S0 && S0.edu && je >= 0) { const ed = RT.num(r[je]); if (ed != null && ed <= 12 && total < 30) total += 1; if (ed == null) { eduMiss = true; noEdu++; } } }
        else if (!bad && missN && noProrate && missN <= (+P.maxMiss || 0)) notProrated++;
        tot.push(total); n.push(have.length);
        const b = S0 && total !== '' ? (S0.bands.find(([lo, hi]) => total >= lo && total <= hi) || [])[2] || '' : ''; band.push(b);
        const f = []; if (bad) f.push(step ? 'item outside its range or not an allowed value' : 'item outside its range'); if (missN > (+P.maxMiss || 0)) f.push(`${missN} item${missN > 1 ? 's' : ''} missing`); if (missN && noProrate && missN <= (+P.maxMiss || 0)) f.push(`${missN} item${missN > 1 ? 's' : ''} missing: ${S0.name} is not prorated, total left blank`); if (eduMiss) f.push('education missing: no point added');
        if (S0 && S0.flag && typeof vals[S0.flag.item] === 'number' && vals[S0.flag.item] >= S0.flag.min) f.push(S0.flag.text);
        flag.push(f.join('; '));
      }
      const nm = P.name || `${S0 ? S0.name : 'Scale'} total`;
      RT.addCol(t, nm, tot); if (S0) RT.addCol(t, `${S0.name} category`, band); RT.addCol(t, `${S0 ? S0.name : 'Scale'} items answered`, n); RT.addCol(t, `${S0 ? S0.name : 'Scale'} flags`, flag);
      const bc = new Map(); band.forEach((b) => b && bc.set(b, (bc.get(b) || 0) + 1));
      const scored = tot.filter((x) => x !== '');
      return { table: t, report: [RT.tiles([[scored.length, 'scored'], [t.rows.length - scored.length, 'not scored'], [outR, step ? 'item values out of range or not allowed' : 'item values out of range'], [scored.length ? RT.round(St.median(scored), 1) : '', 'median total']]), S0 ? RT.bars('Patients per category', S0.bands.map((b) => [b[2], bc.get(b[2]) || 0])) : RT.note(''), RT.note(S0 && S0.note ? S0.note : ''),
        RT.note(`Items used, in order: ${cols.map((c, k) => `${spec[k][0]} = "${c}"`).join('; ')}.`), ...nts.map((x) => RT.note(x)),
        ...(notProrated ? [RT.note(`${notProrated} row${notProrated > 1 ? 's have' : ' has'} missing items. ${S0.name} totals are not prorated, so these totals were left blank (open choice${P.scale === 'nihss' ? ': total of the tested items, or blank' : ''}, not yet decided).`)] : []),
        ...(noEdu ? [RT.note(`${noEdu} row${noEdu > 1 ? 's have' : ' has'} no education value, so no education point was added.`)] : [])] };
    },
  });
  // ---- report text miner ----
  const NEG_PRE = ['no', 'not', 'without', 'negative for', 'absence of', 'absent', 'free of', 'no evidence of', 'no signs? of', 'no definite', 'no new', 'denies', 'ruled out', 'rules out', 'resolution of', 'resolved', 'no acute'];
  const NEG_POST = ['is absent', 'are absent', 'not seen', 'not identified', 'not present', 'not demonstrated', 'not visualized', 'is excluded', 'ruled out', 'has resolved', 'have resolved', 'resolved'];
  const UNC = ['possible', 'possibly', 'probable', 'probably', 'may represent', 'might', 'questions? of', 'query', 'concerning for', 'rule out', 'r\\/o', 'suspicious for', 'suspected', 'cannot be excluded', 'can not be excluded', 'not excluded', 'questionable', 'equivocal', 'likely', 'suggestive of', 'concern for', 'versus', 'vs\\.?', 'differential', 'indeterminate', 'borderline'];
  // "cannot exclude X", "X is not ruled out": the "not" here means unsure, so these are read before the negation words
  const NOTEXCL = "(?:can\\s?not|can['’]?t|could\\s+not|couldn['’]?t|unable\\s+to|not\\s+possible\\s+to|difficult\\s+to|does\\s+not|do\\s+not|did\\s+not)\\s+(?:\\w+\\s+){0,3}?(?:exclude|rule\\s+out)";
  const NOTEXCL_RE = new RegExp(`\\b${NOTEXCL}\\b|\\bnot\\s+(?:\\w+\\s+){0,2}?exclud(?:e|ing)\\b`, 'gi'), NOTEXCL_POST_RE = /^[^.;]{0,30}\b(?:can\s?not|can['’]?t|could\s+not|couldn['’]?t|not)\s+(?:be\s+)?(?:\w+\s+){0,2}?(?:excluded|ruled\s+out)\b/i;
  const TERM = ['but', 'however', 'although', 'though', 'except', 'aside from', 'apart from', 'which', 'with the exception of'];
  const rx = (list) => new RegExp(`\\b(${list.join('|')})\\b`, 'i');
  const NEG_PRE_RE = new RegExp(`\\b(${NEG_PRE.join('|')})\\b(?![\\s\\S]*\\b(${TERM.join('|')})\\b)`, 'i'), NEG_POST_RE = new RegExp(`^[^.;]{0,25}\\b(${NEG_POST.join('|')})\\b`, 'i'), UNC_RE = rx(UNC);
  const FINDINGS = {
    cmb: { name: 'Microbleeds', terms: ['microbleeds?', 'micro-bleeds?', 'microhemorrhages?', 'microhaemorrhages?', 'cmbs?', 'cerebral microbleeds?', 'punctate (?:foci|areas?) of (?:susceptibility|blooming|hemosiderin)'], count: true },
    css: { name: 'Cortical superficial siderosis', terms: ['superficial siderosis', 'cortical siderosis', 'css', 'hemosiderin staining (?:along|of) the (?:sulci|cortex|convexity)'] },
    ich: { name: 'Intracerebral hemorrhage', terms: ['intracerebral hemorrhage', 'intracerebral haemorrhage', 'intraparenchymal hemorrhage', 'parenchymal hemorrhage', 'ich', '(?:intracerebral|intraparenchymal|parenchymal|lobar|basal ganglia|thalamic|cerebellar|pontine|putaminal) hematoma', 'lobar hemorrhage'] }, // X4: a scalp or subdural hematoma is not ICH
    sah: { name: 'Subarachnoid hemorrhage', terms: ['subarachnoid hemorrhage', 'subarachnoid haemorrhage', 'sah', 'convexity sah', 'csah'] },
    infarct: { name: 'Infarct', terms: ['infarcts?', 'infarction', 'ischemic stroke', 'restricted diffusion', 'diffusion restriction'] },
    acute: { name: 'Acute infarct', terms: ['acute infarcts?', 'acute ischemi[ac]', 'acute stroke', 'restricted diffusion', 'diffusion restriction'] },
    lacune: { name: 'Lacunes', terms: ['lacunes?', 'lacunar infarcts?', 'lacunar'] },
    wmh: { name: 'White matter hyperintensity', terms: ['white matter hyperintensit(?:y|ies)', 'wmh', 'leukoaraiosis', 'white matter disease', 'small vessel ischemic (?:disease|changes)', 'periventricular hyperintensit(?:y|ies)', 'microangiopathic changes'] },
    fazekas: { name: 'Fazekas grade', terms: ['fazekas'], grade: /fazekas(?:\s+(?:grade|score|scale|scale grade))?\s*(?:of|=|:)?\s*(\d|iii|ii|i)\b(?:\s*(?:-|–|to|or)\s*(\d|iii|ii|i)\b)?/i },
    aneurysm: { name: 'Aneurysm', terms: ['aneurysms?'], size: true },
    atrophy: { name: 'Atrophy', terms: ['atrophy', 'volume loss', 'atrophic'] },
    shift: { name: 'Midline shift', terms: ['midline shift'], size: true }, // X5: mass effect is its own finding
    mass: { name: 'Mass effect', terms: ['mass effect'] },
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
  // "history of X", "prior X": its own answer. "family history of X" says nothing about the patient, so it is Absent
  const FAMILY_RE = /\b(family history|family hx|fhx?|mother|father|brother|sister|sibling|parent)\b[^.;]*$/i;
  const HIST_RE = /\b(history of|hx of|h\/o|status post|s\/p|prior|previous|past)\s+(?:(?!(?:study|exam|examination|mri|ct|cta|mra|scan|imaging|report)\b)[\w-]+\s+){0,3}$/i, STILL_RE = /\b(unchanged|stable|again|residual|persistent|redemonstrat\w*|known|new|acute|increas\w*|enlarg\w*)\b/i;
  RT.mineText = (text, finding, opt = {}) => {
    const sents = RT.str(text).replace(/\r/g, '').split(/(?<=[.;!?])\s+|\n+/); let status = '', count = null, grade = null, size = null, snip = ''; const flags = new Set();
    const termRe = new RegExp(`\\b(${finding.terms.join('|')})\\b`, 'gi'); const rank = { present: 4, uncertain: 3, history: 2, absent: 1, '': 0 };
    for (const s of sents) {
      termRe.lastIndex = 0; let m;
      while ((m = termRe.exec(s))) {
        const pre = s.slice(Math.max(0, m.index - 60), m.index).replace(/[()]/g, ' '), post = s.slice(m.index + m[0].length);
        const head = clauseHead(s.slice(0, m.index).replace(/[()]/g, ' '));
        const preWords = head.split(/\s+/).slice(-7).join(' ');
        let st = 'present'; let after = head, unsure = false, q; NOTEXCL_RE.lastIndex = 0; while ((q = NOTEXCL_RE.exec(head))) { after = head.slice(q.index + q[0].length); unsure = true; }
        const unsurePost = NOTEXCL_POST_RE.test(post);
        if (!NEG_PRE_RE.test(after) && (unsure || unsurePost) && !/\b(but|however|although|though|which)\b/i.test(after === head ? '' : after)) st = 'uncertain';
        else if (NEG_PRE_RE.test(after) || NEG_POST_RE.test(post) || COLON_NEG_RE.test(post)) st = 'absent'; else if (UNC_RE.test(preWords) || /^[^.;]{0,20}\b(cannot be excluded|not excluded|is possible|is suspected|versus)\b/i.test(post)) st = 'uncertain';
        if (st !== 'absent' && FAMILY_RE.test(head)) { st = 'absent'; flags.add('family history only: counted as Absent'); }
        else if (st === 'present' && HIST_RE.test(head) && !STILL_RE.test(head) && opt.hist !== 'present') st = 'history';
        if (rank[st] > rank[status]) { status = st; snip = s.trim().slice(0, 160); }
        if (st === 'present') {
          if (finding.count && COLON_NUM_RE.test(post)) count = Math.max(typeof count === 'number' ? count : 0, +post.match(COLON_NUM_RE)[1]);
          else if (finding.count && /^\s*\(\s*(?:n\s*=\s*)?\d+\s*\)/i.test(post)) { const v = +post.match(/\d+/)[0]; if (typeof count === 'number' && count !== v) flags.add('more than one count'); count = Math.max(typeof count === 'number' ? count : 0, v); } // X6: "microbleeds (n=5)"
          else if (finding.count) { const ws = pre.trim().split(/\s+/).filter(Boolean), from = Math.max(0, ws.length - 4); const NUMW = /^(\d+|one|single|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|few|multiple|numerous|innumerable|scattered|countless)$/i;
            for (let i = from; i < ws.length; i++) { const w = ws[i].toLowerCase().replace(/[,:]$/, ''); if (!NUMW.test(w)) continue; const before = (ws[i - 1] || '').toLowerCase(); const v = /^\d+$/.test(w) ? +w : WORDNUM[w] ?? w;
              if (typeof v === 'number' && (/^(series|image|images|img|im|se|slice|sequence|since|in|from|year|on|#|no\.?)$/.test(before) || (v >= 1900 && v <= 2100))) { flags.add('number near the term not read as a count'); continue; } // X6: "Series 7 image 22", "since 2019"
              if (typeof v === 'number') { if (typeof count === 'number' && count !== v) flags.add('more than one count'); count = Math.max(count || 0, v); } else if (count == null) count = w; break; } }
          if (finding.size) { // X7: the largest side of "4 x 3 mm"; the value after "now" or "currently" when an earlier size is also given
            const DIM = /(\d+(?:\.\d+)?)((?:\s*[x×]\s*\d+(?:\.\d+)?)*)\s*(mm|cm)\b/gi; const after = s.slice(m.index); const all = [...after.matchAll(DIM)];
            const val = (z) => Math.max(+z[1], ...(z[2] ? z[2].split(/[x×]/i).map((x) => +x).filter((x) => isFinite(x) && x > 0) : [])) * (z[3].toLowerCase() === 'cm' ? 10 : 1);
            const nowM = after.match(/\b(now|currently|today|presently)\b/i); let z = null;
            if (nowM && all.length > 1) { z = all.find((x) => x.index > nowM.index) || all[0]; flags.add('earlier size also given; latest used'); } else z = all[0] || pre.match(/(\d+(?:\.\d+)?)((?:\s*[x×]\s*\d+(?:\.\d+)?)*)\s*(mm|cm)\b(?!.*\d\s*(mm|cm))/i);
            if (z) { const v = val(z); size = Math.max(size || 0, v); } }
        }
      }
      if (finding.grade) { const ROM = { i: 1, ii: 2, iii: 3 }; const gv = (x) => (/^\d$/.test(x) ? +x : ROM[x.toLowerCase()]); const g = s.match(finding.grade);
        if (g) { if (g[2]) flags.add(`range ${g[1]}-${g[2]}: no single grade`); else grade = Math.max(grade ?? 0, gv(g[1])); if (rank.present > rank[status]) { status = 'present'; snip = s.trim().slice(0, 160); } } // X8: Roman numerals; a range is flagged, not cut to its lower end
        else if (/fazekas/i.test(s)) { const pv = s.match(/periventricular[^.;\d]{0,20}(\d)/i), dp = s.match(/deep(?: white matter)?[^.;\d]{0,20}(\d)/i); if (pv || dp) { flags.add(`regional grades: periventricular ${pv ? pv[1] : '?'}, deep ${dp ? dp[1] : '?'}`); if (rank.present > rank[status]) { status = 'present'; snip = s.trim().slice(0, 160); } } } } // X8: regional grades kept as written
    }
    if (finding.grade && grade === 0) status = 'absent';
    if (status === 'present' && /\b(history of|prior|previous|known)\b/i.test(snip)) flags.add('history or prior wording: counted as Present');
    return { status, count, grade, size, snip, flags: [...flags] };
  };
  // true when every place a word of `terms` is found in the text is negated ("no hypertension"); used by the phenotype builder
  const NOTNEG = /\b(?:no|without|not)\s+(?:\w+\s+){0,2}?(?:change|worsening|improvement|increase|decrease)\b|\bnot\s+(?:\w+\s+){0,2}?(?:controlled|managed|only|compliant|adherent|resolved)\b|\bno\s+longer\s+controlled\b/gi;
  const AFFIRM = /(?:[,;]|\b(?:and|but))\s*(?:(?:he|she|they|patient|pt)\s+)?(?:has|had|have|reports?|positive\s+for|known|is|with)\b/gi;
  RT.negatedText = (text, terms) => {
    let seen = false;
    for (const s of RT.str(text).toLowerCase().split(/(?<=[.;!?])\s+|\n+/)) for (const w of terms) for (let at = s.indexOf(w); at >= 0; at = s.indexOf(w, at + 1)) {
      seen = true; let head = clauseHead(s.slice(0, at).replace(/[()]/g, ' ').replace(NOTEXCL_RE, ' ')); const post = s.slice(at + w.length).replace(/^[\p{L}]*/u, '');
      let m, cut = 0; AFFIRM.lastIndex = 0; while ((m = AFFIRM.exec(head))) cut = m.index + m[0].length; head = head.slice(cut).replace(NOTNEG, ' ');
      if (!(NEG_PRE_RE.test(head) || (!NOTEXCL_POST_RE.test(post) && NEG_POST_RE.test(post)) || COLON_NEG_RE.test(post))) return false;
    }
    return seen;
  };
  RT.tool({
    id: 'textmine', group: 'clinical', name: 'Report text miner', icon: 'search',
    desc: 'Reads radiology or clinical report text and pulls findings such as microbleed count, Fazekas grade, siderosis, hemorrhage, infarcts and aneurysm size. "No microbleeds" counts as absent; "possible microbleed" and "cannot exclude microbleeds" as uncertain.',
    inputs: [{ key: 'main', label: 'Reports (one row per report)' }, { key: 'list', label: 'Your findings list (optional: finding, words to look for)', need: false }],
    params: [{ key: 'text', label: 'Report text column', type: 'col', guess: /text|impression|finding|narrative|note|report/i, not: /date|time|mrn|\bid\b|number/i, need: true },
      { key: 'find', label: 'Findings to look for', type: 'multi', def: ['cmb', 'css', 'ich', 'fazekas', 'lacune', 'aneurysm'], options: Object.entries(FINDINGS).map(([k, v]) => [k, v.name]) },
      { key: 'custom', label: 'Your own findings: Name: term, term', type: 'textarea', def: '', help: 'Example  Cavernoma: cavernoma, cavernous malformation' },
      { key: 'lname', label: 'Findings list: finding', type: 'col', of: 'list', ifIn: 'list', guess: /finding|name|label|concept/i }, { key: 'lterms', label: 'Findings list: words to look for', type: 'col', of: 'list', ifIn: 'list', guess: /term|word|synonym|keyword|phrase/i, help: 'Separate words with commas, or give one word per row. Leave empty to look for the finding name itself.' },
      { key: 'hist', label: '"History of" or "prior" findings', type: 'select', def: 'own', options: [['own', 'Their own answer: History'], ['present', 'Count as Present']] },
      { key: 'snip', label: 'Add the sentence each finding came from', type: 'bool', def: true }],
    run(I, P) {
      const t = RT.copy(I.main), j = RT.ci(t, P.text);
      const list = (P.find || []).map((k) => FINDINGS[k]).filter(Boolean);
      for (const l of RT.lines(P.custom)) { const m = l.match(/^([^:]+):(.*)$/); if (m) list.push({ name: m[1].trim(), terms: m[2].split(',').map((x) => x.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean) }); }
      let ownNote = '';
      if (I.list) {
        const jn = RT.ci(I.list, P.lname), jw = P.lterms ? RT.ci(I.list, P.lterms) : -1; if (jn < 0) throw new Error('Choose the finding column of your findings list.');
        const by = new Map(); let last = ''; // a blank finding under a filled one belongs to it (one word per row)
        for (const r of I.list.rows) { const nm = RT.blank(r[jn]) ? last : RT.str(r[jn]).trim(); if (!nm) continue; last = nm; const f = by.get(nm.toLowerCase()) || by.set(nm.toLowerCase(), { name: nm, w: new Set() }).get(nm.toLowerCase()); if (jw >= 0) RT.str(r[jw]).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).forEach((x) => f.w.add(x)); }
        if (!by.size) throw new Error('Your findings list has no findings in the chosen column.');
        for (const f of by.values()) list.push({ name: f.name, terms: (f.w.size ? [...f.w] : [f.name]).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) });
        ownNote = `Your findings list: ${by.size} finding${by.size > 1 ? 's' : ''} read.`;
      }
      if (!list.length) throw new Error('Pick at least one finding.');
      const summary = [];
      for (const f of list) {
        const res = t.rows.map((r) => RT.mineText(r[j], f, { hist: P.hist }));
        RT.addCol(t, f.name, res.map((x) => x.status === 'present' ? 'Present' : x.status === 'absent' ? 'Absent' : x.status === 'uncertain' ? 'Uncertain' : x.status === 'history' ? 'History' : 'Not mentioned'));
        if (f.count) RT.addCol(t, `${f.name} count`, res.map((x) => x.count ?? ''));
        if (f.grade) RT.addCol(t, `${f.name} (number)`, res.map((x) => x.grade ?? ''));
        if (f.size) RT.addCol(t, `${f.name} size (mm)`, res.map((x) => x.size ?? ''));
        if (P.snip) RT.addCol(t, `${f.name} source sentence`, res.map((x) => x.snip));
        if (res.some((x) => x.flags && x.flags.length)) RT.addCol(t, `${f.name} check`, res.map((x) => (x.flags || []).join('; ')));
        summary.push([f.name, ...['present', 'uncertain', 'history', 'absent', ''].map((s) => res.filter((x) => x.status === s).length)]);
      }
      return { table: t, extras: [{ name: 'Findings summary', table: RT.table(['Finding', 'Present', 'Uncertain', 'History', 'Absent', 'Not mentioned'], summary) }],
        report: [{ type: 'stack', title: 'Reports by result', rows: summary, keys: ['Present', 'Uncertain', 'History', 'Absent', 'Not mentioned'] }, ...(ownNote ? [RT.note(ownNote)] : []), RT.note((P.hist === 'present' ? '"History of" or "prior" findings count as Present, as you chose. ' : '"History of" or "prior" findings are marked History, not Present. ') + 'A family history counts as Absent. "Likely" and "probable" count as Uncertain; when a sentence gives more than one microbleed count, the largest is kept (marked).'), RT.note('Rule-based reading, not a trained model. Check a random sample by hand (the chart review sampler is on the list) and report its agreement before using the columns in a paper.')] };
    },
  });

  /* ================= Analysis ================= */
  // Tool 18 S7: exact two-sided p-values for small samples with no ties (otherwise null, and the normal approximation stays)
  function exactMW(x, y) {
    const n1 = x.length, n2 = y.length, all = [...x, ...y]; if (n1 + n2 > 20 || !n1 || !n2 || new Set(all).size !== all.length) return null;
    let U = 0; for (const a of x) for (const b of y) if (a > b) U++;
    const f = Array.from({ length: n1 + 1 }, () => Array.from({ length: n2 + 1 }, () => null)); // f[i][j] = counts of U for i, j
    const cnt = (i, j) => { if (f[i][j]) return f[i][j]; let out; if (!i || !j) out = [1]; else { const A = cnt(i - 1, j), B = cnt(i, j - 1); out = new Array(i * j + 1).fill(0); A.forEach((v, k) => { out[k + j] += v; }); B.forEach((v, k) => { out[k] += v; }); } return (f[i][j] = out); };
    const d = cnt(n1, n2), tot = d.reduce((a, b) => a + b, 0); let lo = 0, hi = 0; d.forEach((v, k) => { if (k <= U) lo += v; if (k >= U) hi += v; });
    return Math.min(1, (2 * Math.min(lo, hi)) / tot);
  }
  RT.exactMW = exactMW;
  function exactWilcoxon(x, y) {
    const d = x.map((v, i) => v - y[i]); if (d.some((v) => v === 0)) return null; const n = d.length, ab = d.map(Math.abs); if (n > 20 || !n || new Set(ab).size !== n) return null;
    const order = [...ab].sort((a, b) => a - b); const W = d.reduce((s, v) => s + (v > 0 ? order.indexOf(Math.abs(v)) + 1 : 0), 0);
    let dist = [1]; for (let k = 1; k <= n; k++) { const nd = new Array(dist.length + k).fill(0); dist.forEach((v, i) => { nd[i] += v; nd[i + k] += v; }); dist = nd; }
    const tot = 2 ** n; let lo = 0, hi = 0; dist.forEach((v, k) => { if (k <= W) lo += v; if (k >= W) hi += v; });
    return Math.min(1, (2 * Math.min(lo, hi)) / tot);
  }
  RT.exactWilcoxon = exactWilcoxon;
  const describeNum = (a) => `${RT.fmt(St.mean(a))} ± ${RT.fmt(St.sd(a))}; median ${RT.fmt(St.median(a))} [${RT.fmt(St.quantile(a, 0.25))}–${RT.fmt(St.quantile(a, 0.75))}]`;
  // points of a normal Q-Q plot, in SD units, at most 200 per group. Normal quantile: Acklam's approximation
  const qnorm = (p) => { const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]; if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); } if (p > 1 - 0.02425) return -qnorm(1 - p); const q = p - 0.5, r = q * q; return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); };
  const qqPts = (v) => { const s = [...v].sort((x, y) => x - y), n = s.length; if (n < 3) return []; const m = St.mean(s), sd = St.sd(s); if (!(sd > 0)) return []; const step = Math.max(1, n / 200), out = []; for (let k = 0; k < n; k += step) { const i = Math.floor(k); out.push([RT.round(qnorm((i + 0.5) / n), 3), RT.round((s[i] - m) / sd, 3)]); } return out; };
  RT.tool({
    id: 'testchoose', group: 'analysis', name: 'Test chooser', icon: 'compass',
    desc: 'Tells you which statistical test fits your question and, if you give it your table, runs it: t-test, Mann-Whitney, ANOVA, Kruskal-Wallis, chi-square, Fisher, paired tests and correlations.',
    inputs: [{ key: 'main', label: 'Table (optional: to run the test)', need: false }],
    params: [{ key: 'goal', label: 'What do you want to know?', type: 'select', def: 'compare', options: [['compare', 'Does an outcome differ between groups?'], ['paired', 'Did a value change in the same patients (before vs after)?'], ['relate', 'Are two measurements related?']] },
      { key: 'out', label: 'Outcome column', type: 'col' }, { key: 'grp', label: 'Group column (or the "after" / second measurement)', type: 'col' },
      { key: 'otype', label: 'Outcome type', type: 'select', def: 'auto', options: [['auto', 'Work it out from the data'], ['num', 'Numbers'], ['ord', 'Ordered categories or scores (e.g. mRS)'], ['cat', 'Categories (yes/no, type)']] }, { key: 'unk', label: '"Unknown", "NA" or "missing" in the group column', type: 'select', def: 'drop', ifIn: 'main', options: [['drop', 'Leave those rows out'], ['keep', 'Compare them as a group']] },
      { key: 'ng', label: 'Without data: number of groups', ifNoIn: 'main', type: 'select', def: '2', options: [['2', 'Two'], ['3', 'Three or more']] }, { key: 'normal', label: 'Without data: is the outcome roughly normal?', ifNoIn: 'main', type: 'select', def: 'unsure', options: [['yes', 'Yes'], ['no', 'No or skewed'], ['unsure', 'Not sure']] }],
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
        if (P.otype === 'auto') { // S6: without data TAL can't work out the outcome type, so it gives the advice for each type
          const kinds = [['num', 'Numbers'], ['ord', 'Ordered categories or scores'], ['cat', 'Categories (yes/no, type)']]; const ar = kinds.map(([k, l]) => [l, ...advise(k, P.ng === '3' ? 3 : 2, P.goal === 'paired', P.normal === 'yes')]);
          rep.push(RT.note('Without a table TAL can\'t tell what kind of outcome you have, so here is the test for each kind. Choose the outcome type above for one answer.'));
          return { table: RT.table(['If the outcome is', 'Recommended test', 'Alternative'], ar), report: rep };
        }
        const [main, alt] = advise(P.otype, P.ng === '3' ? 3 : 2, P.goal === 'paired', P.normal === 'yes');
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
      let res, main, alt, why = '', exactUsed = false;
      const ck = (v) => RT.str(v).trim().replace(/\s+/g, ' ').toLowerCase(); const shown = new Map(), merged = new Map(); // S2: "Yes" and "yes " are one category
      const cat = (v) => { const k = ck(v), sv = RT.str(v).trim().replace(/\s+/g, ' '); if (!shown.has(k)) shown.set(k, sv); else if (shown.get(k) !== sv) (merged.get(k) || merged.set(k, new Set([shown.get(k)])).get(k)).add(sv); return shown.get(k); };
      const mergedNote = (what) => { if (merged.size) tnotes.push(`${what}: values that differ only in case (capital letters) or spaces were treated as one: ${[...merged.values()].slice(0, 6).map((x) => [...x].map((y) => `"${y}"`).join(' / ')).join('; ')}.`); merged.clear(); };
      if (P.goal === 'paired' && kind === 'cat') { // S3: the paired yes/no test is McNemar, as the card says
        const pr = t.rows.map((r) => [r[jo], r[jg]]).filter(([a, b]) => !RT.blank(a) && !RT.blank(b)).map(([a, b]) => [cat(a), cat(b)]);
        const cs = [...new Set(pr.flat())]; mergedNote('Paired values'); if (cs.length !== 2) throw new Error(`McNemar's test needs exactly two categories in the two columns; they hold ${cs.length} (${cs.slice(0, 6).map((x) => `"${x}"`).join(', ')}).`);
        const [c0, c1] = cs.sort(); const n = (x, y) => pr.filter(([a, b]) => a === x && b === y).length; const b01 = n(c0, c1), b10 = n(c1, c0), nd = b01 + b10;
        let p, stat = null, how;
        if (nd < 25) { let tail = 0; const k = Math.min(b01, b10); for (let i = 0; i <= k; i++) tail += Math.exp(St.lgamma(nd + 1) - St.lgamma(i + 1) - St.lgamma(nd - i + 1) - nd * Math.LN2); p = nd ? Math.min(1, 2 * tail) : 1; how = 'exact (binomial), because fewer than 25 pairs changed'; }
        else { stat = (b01 - b10) ** 2 / nd; p = St.pchisqU(stat, 1); how = 'chi-square without continuity correction'; }
        res = { stat, p, df: stat != null ? 1 : null, name: `McNemar test (${how})`, statName: stat != null ? 'χ²' : '' }; main = 'McNemar test'; alt = 'for 2 categories measured twice in the same patients'; why = `${pr.length} pairs; ${b01} changed from "${c0}" to "${c1}" and ${b10} from "${c1}" to "${c0}".`;
        rows.push([`${c0} → ${c0}`, n(c0, c0), ''], [`${c0} → ${c1}`, b01, ''], [`${c1} → ${c0}`, b10, ''], [`${c1} → ${c1}`, n(c1, c1), '']);
      } else if (P.goal === 'relate' || P.goal === 'paired') {
        const pairs = t.rows.map((r) => [RT.num(r[jo]), RT.num(r[jg])]).filter(([a, b]) => a != null && b != null); const x = pairs.map((p) => p[0]), y = pairs.map((p) => p[1]);
        if (pairs.length < 4) throw new Error('Fewer than 4 rows have both values.');
        if (P.goal === 'relate') { const normal = kind === 'num' && Math.abs(St.skew(x)) < 1 && Math.abs(St.skew(y)) < 1; [main, alt] = advise(kind, 2, false, normal); res = normal ? St.pearson(x, y) : St.spearman(x, y); why = normal ? 'Both variables look roughly symmetric.' : 'At least one variable is skewed or ordinal.'; }
        else { const d = x.map((v, i) => y[i] - v); const normal = kind === 'num' && Math.abs(St.skew(d)) < 1 && d.length >= 10; [main, alt] = advise(kind, 2, true, normal); res = normal ? St.pairedT(y, x) : St.wilcoxon(y, x); if (!normal) { const ex = exactWilcoxon(y, x); if (ex != null) { res = { ...res, p: ex, name: 'Wilcoxon signed-rank test (exact p-value)' }; exactUsed = true; } } why = `${pairs.length} pairs; the differences ${normal ? 'look roughly symmetric' : 'are skewed, the sample is small, or the outcome is ordinal'}.`; rows.push(['Before (outcome column)', pairs.length, describeNum(x)], ['After (second column)', pairs.length, describeNum(y)]); }
      } else {
        const blankG = t.rows.filter((r, i) => RT.blank(gv[i]) && !RT.blank(ov[i])).length; if (blankG) tnotes.push(`${blankG} row${blankG > 1 ? 's have' : ' has'} no group and ${blankG > 1 ? 'were' : 'was'} left out.`); // S4
        const groups = RT.groupBy(t.rows.map((r, i) => [RT.blank(gv[i]) ? '' : cat(gv[i]), ov[i]]).filter(([g, v]) => g && !RT.blank(v)), (x) => x[0]); mergedNote('Group column');
        { const unk = [...groups.keys()].filter((g) => /^(unknown|unk|n\/?a|missing|not recorded|not known|\?)$/i.test(g)); if (unk.length && P.unk !== 'keep') { const n = unk.reduce((a, g) => a + groups.get(g).length, 0); unk.forEach((g) => groups.delete(g)); tnotes.push(`${n} row${n > 1 ? 's' : ''} with ${unk.map((g) => `"${g}"`).join(', ')} in the group column ${n > 1 ? 'were' : 'was'} left out as missing.`); } else if (unk.length) tnotes.push(`${unk.map((g) => `"${g}"`).join(', ')} in the group column ${unk.length > 1 ? 'are' : 'is'} compared as ${unk.length > 1 ? 'groups' : 'a group'} of ${unk.length > 1 ? 'their' : 'its'} own, as you chose.`); } // S5, question Q1
        const names = [...groups.keys()]; { const vg = RT.variantNote('Group column', RT.variants(names)); if (vg) tnotes.push(vg); } if (names.length < 2) throw new Error('The group column needs at least two groups.'); if (names.length > 12) throw new Error('The group column has more than 12 values; is it the right column?');
        if (kind === 'cat') {
          const cats = [...new Set([...groups.values()].flat().map((x) => cat(x[1])))]; mergedNote('Outcome'); { const vo = RT.variantNote('Outcome', RT.variants(cats)); if (vo) tnotes.push(vo); }
          const tab = names.map((g) => cats.map((c) => groups.get(g).filter((x) => cat(x[1]) === c).length));
          const cs = St.chisq(tab);
          if (names.length === 2 && cats.length === 2 && cs.minE < 5) { res = St.fisher2(tab[0][0], tab[0][1], tab[1][0], tab[1][1]); main = "Fisher's exact test"; alt = 'chi-square is unreliable here'; why = `An expected count is ${RT.fmt(cs.minE, 1)}, under 5.`; }
          else { res = cs; main = 'Chi-square test'; alt = cs.smallShare > 0.2 ? "Fisher's exact test (more than 20% of expected counts are under 5)" : "Fisher's exact test for small samples"; why = `${names.length} groups × ${cats.length} categories; smallest expected count ${RT.fmt(cs.minE, 1)}.`; }
          if (!(names.length === 2 && cats.length === 2) && cs.smallShare > 0.2) tnotes.push('TAL runs Fisher\'s exact test only for 2 by 2 tables. This table is bigger and has small counts, so the chi-square p-value may be wrong. Use R (fisher.test) or SPSS (Exact Tests) for this one.');
          names.forEach((g, i) => rows.push([g, St.sum(tab[i]), cats.map((c, k) => `${c}: ${tab[i][k]} (${RT.fmt((tab[i][k] / St.sum(tab[i])) * 100, 1)}%)`).join('; ')]));
        } else {
          const G = names.map((g) => groups.get(g).map((x) => RT.num(x[1])).filter((v) => v != null));
          { const drop = [...groups.values()].flat().filter((x) => RT.num(x[1]) == null).map((x) => RT.str(x[1]).trim()); if (drop.length) { const m = new Map(); drop.forEach((k) => m.set(k, (m.get(k) || 0) + 1)); tnotes.push(`${drop.length} outcome value${drop.length > 1 ? 's are' : ' is'} not a number and ${drop.length > 1 ? 'were' : 'was'} left out: ${RT.listCounts([...m])}.`); } } // shared fix D
          const normal = kind === 'num' && G.every((a) => a.length >= 3 && Math.abs(St.skew(a)) < 1) && G.every((a) => a.length >= 15);
          [main, alt] = advise(kind, names.length, false, normal);
          res = names.length === 2 ? (normal ? St.ttest(G[0], G[1]) : St.mannWhitney(G[0], G[1])) : normal ? St.anova(G) : St.kruskal(G);
          if (names.length === 2 && !normal) { const ex = exactMW(G[0], G[1]); if (ex != null) { res = { ...res, p: ex, name: 'Mann-Whitney U test (exact p-value)' }; exactUsed = true; } } // S7
          why = normal ? 'Each group has 15 or more values and looks roughly symmetric.' : kind === 'ord' ? 'The outcome has few distinct values, so it is treated as ordinal.' : 'At least one group is skewed or has fewer than 15 values.';
          names.forEach((g, i) => rows.push([g, G[i].length, describeNum(G[i])]));
          if (kind === 'num') rep.qq = names.slice(0, 6).map((g, i) => ({ name: g, pts: qqPts(G[i]) })).filter((x) => x.pts.length > 2);
        }
      }
      rep.push({ type: 'pick', main, alt, why });
      const qq = rep.qq; delete rep.qq;
      rep.push(RT.tiles([[res.statName ? `${res.statName} = ${RT.fmt(res.stat)}` : '—', res.df != null ? `df ${typeof res.df === 'number' ? RT.fmt(res.df, 1) : res.df}` : 'test statistic'], [St.fmtP(res.p), 'p-value'], [res.lo != null ? `${RT.fmt(res.diff ?? res.stat)} (${RT.fmt(res.lo)} to ${RT.fmt(res.hi)})` : '', res.lo != null ? (res.diff != null ? 'difference, 95% CI' : 'estimate, 95% CI') : '']]));
      if (qq && qq.length) { rep.push({ type: 'qq', title: 'Normality plot: points near the line mean roughly normal', groups: qq }); tnotes.push('TAL picks the test from skew and sample size. Check the normality plot too: a clear curve or far-off points favour the rank test.'); }
      tnotes.forEach((x) => rep.push(RT.note(x)));
      rep.push(RT.note(`Ran the ${res.name}. The test assumes independent rows (one per patient) unless it is a paired test. ${exactUsed ? 'The p-value is exact (small sample with no ties).' : res.name && /Mann-Whitney|Wilcoxon|Kruskal/.test(res.name) ? 'Normal-approximation p-values are used for rank tests (exact p-values are used only for 20 or fewer values with no ties).' : ''}`.trim()));
      return { table: RT.table(['Group', 'n', 'Summary'], rows), report: rep };
    },
  });
  RT.rng = (seed0) => { let seed = seed0 >>> 0; return () => { seed = (seed + 0x6d2b79f5) >>> 0; let z = seed; z = Math.imul(z ^ (z >>> 15), z | 1); z ^= z + Math.imul(z ^ (z >>> 7), z | 61); return ((z ^ (z >>> 14)) >>> 0) / 4294967296; }; }; // Tool 19 M3: mulberry32, well mixed even for small seeds
  const lvKey = (v) => RT.str(v).trim().replace(/\s+/g, ' ').toLowerCase();
  const designMatrix = (t, covs, rowsIdx) => {
    const spec = [], merged = []; for (const c of covs) {
      const j = RT.ci(t, c); if (j < 0) throw new Error(`Column "${c}" is not in the table. Choose it again.`); const vals = rowsIdx.map((i) => t.rows[i][j]); const numOk = vals.filter((v) => !RT.blank(v)).every((v) => RT.num(v) != null);
      const tx = RT.textInNumbers(vals); if (tx) throw new Error(`"${c}" is mostly numbers but has text: ${RT.listCounts(tx)}. TAL won't turn a number column into categories. Fix or clear those values, or leave the column out.`); // shared fix F
      const disp = new Map(), mg = new Map(); // Tool 19 M2: categories that differ only in capital letters or spaces are one category
      for (const v of vals) { if (RT.blank(v)) continue; const k = lvKey(v), sv = RT.str(v).trim(); if (!disp.has(k)) disp.set(k, sv); else if (disp.get(k) !== sv) (mg.get(k) || mg.set(k, new Set([disp.get(k)])).get(k)).add(sv); }
      if (!numOk && mg.size) merged.push([c, [...mg.values()].map((x) => [...x])]);
      const lv = [...disp.keys()].sort();
      if (numOk && lv.length > 2) spec.push({ name: c, j, kind: 'num' });
      else if (numOk && lv.length === 2 && lv.every((x) => x === '0' || x === '1')) spec.push({ name: c, j, kind: 'num' });
      else for (const l of lv.slice(1)) spec.push({ name: `${c} = ${disp.get(l)}`, j, kind: 'lvl', l, ref: lv[0] });
    }
    const X = [], keep = [];
    for (const i of rowsIdx) { const r = t.rows[i]; const row = spec.map((s) => (s.kind === 'num' ? RT.num(r[s.j]) : RT.blank(r[s.j]) ? null : lvKey(r[s.j]) === s.l ? 1 : 0)); if (row.every((v) => v != null)) { X.push(row); keep.push(i); } }
    return { X, keep, spec, merged };
  };
  const treat01 = (v) => { const tr = RT.truthy(v); if (tr != null) return tr ? 1 : 0; const n = RT.num(v); return n == null ? null : n > 0 ? 1 : 0; };
  // Greedy nearest-neighbour matching: each treated patient in turn takes the unused control with the closest score within the caliper
  // (ties: the first in the table). The nearest is found from sorted scores, so time does not grow with treated x controls.
  RT.greedyMatch = (T, C, lg, cal, ratio, groupOf) => {
    const pairs = [], strata = new Map(), gOf = groupOf || (() => '');
    for (const c of C) { const g = gOf(c); (strata.get(g) || strata.set(g, []).get(g)).push(c); }
    for (const [g, l] of strata) {
      l.sort((x, y) => lg[x] - lg[y] || x - y); const n = l.length, left = new Int32Array(n + 2), right = new Int32Array(n + 2), run = new Int32Array(n);
      for (let i = 0; i < n + 2; i++) { left[i] = i; right[i] = i; } for (let i = 1; i < n; i++) run[i] = lg[l[i]] === lg[l[i - 1]] ? run[i - 1] : i; // run: where equal scores begin
      strata.set(g, { l, left, right, run, n });
    }
    const find = (A, i) => { let r = i; while (A[r] !== r) r = A[r]; while (A[i] !== r) { const x = A[i]; A[i] = r; i = x; } return r; }; // positions 1..n are controls; 0 and n + 1 mean none left
    for (let round = 0; round < ratio; round++) for (const a of T) {
      const s = strata.get(gOf(a)); if (!s) continue; const x = lg[a]; let lo = 0, hi = s.n; while (lo < hi) { const mid = (lo + hi) >> 1; if (lg[s.l[mid]] < x) lo = mid + 1; else hi = mid; }
      const r = find(s.right, lo + 1); let q = find(s.left, lo); if (q >= 1) q = find(s.right, s.run[q - 1] + 1);
      const dr = r <= s.n ? Math.abs(x - lg[s.l[r - 1]]) : Infinity, dq = q >= 1 ? Math.abs(x - lg[s.l[q - 1]]) : Infinity;
      const at = dq < dr || (dq === dr && q >= 1 && r <= s.n && s.l[q - 1] < s.l[r - 1]) ? q : r; if (!(Math.min(dq, dr) <= cal)) continue;
      s.left[at] = at - 1; s.right[at] = at + 1; pairs.push([a, s.l[at - 1]]);
    }
    return pairs;
  };
  RT.tool({
    id: 'psm', group: 'analysis', name: 'Propensity matcher', icon: 'scale',
    desc: 'Estimates propensity scores with logistic regression, matches treated to untreated patients (1:1 to 1:4, nearest neighbour within a caliper) and shows covariate balance before and after.',
    inputs: [{ key: 'main', label: 'Patients (one row each)' }],
    params: [{ key: 'trt', label: 'Treatment or exposure column', type: 'col', guess: /treat|expos|anticoag|statin|^group|case/i, need: true },
      { key: 'treated', label: 'Value that means treated (blank for Yes/No or 1/0)', type: 'text', def: '', help: 'Needed when the column holds other values, for example 2, or Drug A.' }, { key: 'untreated', label: 'Value that means untreated (only when there are more than two values)', type: 'text', def: '' }, { key: 'covs', label: 'Covariates', type: 'cols', guess: /^age|sex|htn|hypert|diab|smok|bmi|afib|chf|ckd/i },
      { key: 'ratio', label: 'Controls per treated patient', type: 'select', def: '1', options: [['1', '1:1'], ['2', '1:2'], ['3', '1:3'], ['4', '1:4']] }, { key: 'cal', label: 'Caliper (SD of the logit of the score)', type: 'num', def: 0.2 },
      { key: 'exact', label: 'Match exactly on (optional)', type: 'col' }, { key: 'seed', label: 'Random seed for ties and order', type: 'num', def: 2026 }],
    run(I, P) {
      const t = I.main, jt = RT.ci(t, P.trt); if (!P.covs || !P.covs.length) throw new Error('Pick at least one covariate.');
      // a number is never taken as "treated" just because it is above 0: the column must be Yes/No or 1/0, or the user names the value
      const vKey = (v) => { const n = RT.num(v); return n != null ? String(n) : lvKey(v); }; const tv = RT.blank(P.treated) ? null : vKey(P.treated), uv = RT.blank(P.untreated) ? null : vKey(P.untreated);
      const seenV = new Map(); for (const r of t.rows) if (!RT.blank(r[jt])) { const k = vKey(r[jt]); if (!seenV.has(k)) seenV.set(k, RT.str(r[jt]).trim()); }
      const shown = (ks) => ks.slice(0, 8).map((k) => `"${seenV.get(k)}"`).join(', ') + (ks.length > 8 ? ` and ${ks.length - 8} more` : ''); const all = [...seenV.keys()]; let arm;
      if (tv == null) {
        if (uv != null) throw new Error('Type the value that means treated as well.');
        const odd = all.filter((k) => k !== '0' && k !== '1' && RT.num(seenV.get(k)) != null), read = all.filter((k) => RT.truthy(k) != null);
        if (odd.length || (all.length && !read.length)) throw new Error(`"${P.trt}" is not Yes/No or 1/0. It holds ${shown(all)}. Type which one means treated under "Value that means treated". For a dose or other amount, first make a Yes/No column.`);
        arm = (v) => { const x = RT.blank(v) ? null : RT.truthy(vKey(v)); return x == null ? null : x ? 1 : 0; };
      } else {
        for (const [k, raw] of [[tv, P.treated], [uv, P.untreated]]) if (k != null && !seenV.has(k)) throw new Error(`"${raw}" is not a value in "${P.trt}". It holds ${shown(all)}.`);
        if (tv === uv) throw new Error('The treated and untreated values are the same. Type two different values.');
        const rest = all.filter((k) => k !== tv); if (uv == null && rest.length > 1) throw new Error(`"${P.trt}" holds more than two values: ${shown(all)}. Type which one means untreated too; rows with any other value are left out.`);
        const u = uv != null ? uv : rest[0]; arm = (v) => { if (RT.blank(v)) return null; const k = vKey(v); return k === tv ? 1 : k === u ? 0 : null; };
      }
      const armOf = t.rows.map((r) => arm(r[jt])); const idx = t.rows.map((_, i) => i).filter((i) => armOf[i] != null); const noTrt = t.rows.length - idx.length; // shared fix D
      let calIn = 0.2; if (P.cal !== '' && P.cal != null) { calIn = +P.cal; if (!(calIn > 0)) throw new Error('The caliper must be a number above 0 (blank means 0.2).'); } // shared fix J
      const { X, keep, spec, merged } = designMatrix(t, P.covs, idx); const y = keep.map((i) => armOf[i]);
      if (y.filter((v) => v === 1).length < 2 || y.filter((v) => v === 0).length < 2) throw new Error('Need at least two treated and two untreated patients with complete covariates.');
      const fit = St.logistic(X, y); const ps = fit.pred; const lg = ps.map((p) => Math.log(Math.max(p, 1e-9) / Math.max(1 - p, 1e-9)));
      const cal = calIn * St.sd(lg); const je = RT.ci(t, P.exact);
      const seed0 = RT.blank(P.seed) ? 2026 : Math.floor(Math.abs(+P.seed)); if (!isFinite(seed0)) throw new Error('The random seed must be a whole number.');
      const rnd = RT.rng(seed0);
      const T = keep.map((_, k) => k).filter((k) => y[k] === 1), C = keep.map((_, k) => k).filter((k) => y[k] === 0);
      for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [T[i], T[j]] = [T[j], T[i]]; } // M3: Fisher-Yates shuffle, the same order in every browser
      const exBlank = (k) => je >= 0 && RT.blank(t.rows[keep[k]][je]); const tBlankEx = je >= 0 ? T.filter(exBlank).length : 0, cBlankEx = je >= 0 ? C.filter(exBlank).length : 0; // M6
      const R = +P.ratio || 1;
      const pairs = RT.greedyMatch(T.filter((k) => !exBlank(k)), C.filter((k) => !exBlank(k)), lg, cal, R, je >= 0 ? (k) => lvKey(t.rows[keep[k]][je]) : null);
      const matchedT = new Set(pairs.map((p) => p[0])); const out = { cols: [...t.cols, 'Propensity score', 'Match ID', 'Matched role'], rows: [] };
      const byT = RT.groupBy(pairs, (p) => p[0]);
      [...matchedT].forEach((a, m) => { out.rows.push([...t.rows[keep[a]], RT.round(ps[a], 4), m + 1, 'Treated']); for (const p of byT.get(a)) out.rows.push([...t.rows[keep[p[1]]], RT.round(ps[p[1]], 4), m + 1, 'Control']); });
      // R1: with 1:2 to 1:4, each control counts 1/k, where k is the number of controls its treated patient got
      const kOf = new Map(); pairs.forEach(([a]) => kOf.set(a, (kOf.get(a) || 0) + 1)); const wC = pairs.map(([a]) => 1 / kOf.get(a));
      const wm = (v, w) => { const sw = St.sum(w); return St.sum(v.map((x, i) => x * w[i])) / sw; }, wv = (v, w) => { const m = wm(v, w), sw = St.sum(w), sw2 = St.sum(w.map((x) => x * x)); return (St.sum(v.map((x, i) => w[i] * (x - m) ** 2)) / sw) * (sw * sw / (sw * sw - sw2 || 1)); };
      const bal = spec.map((s, k) => { const col = (set) => set.map((i) => X[i][k]); const ta = [...matchedT], ca = pairs.map((p) => p[1]); const binary = s.kind === 'lvl' || new Set(col(T).concat(col(C))).size <= 2;
        const before = binary ? St.smdBin(St.mean(col(T)), St.mean(col(C))) : St.smdCont(col(T), col(C));
        let after = ''; if (ta.length && ca.length) { const xt = col(ta), xc = col(ca), w1 = xt.map(() => 1); const mt = wm(xt, w1), mc = wm(xc, wC); if (binary) after = St.smdBin(mt, mc); else { const sd = Math.sqrt((wv(xt, w1) + wv(xc, wC)) / 2); after = sd ? (mt - mc) / sd : 0; } after = RT.round(after, 3); }
        return [s.name, RT.round(before, 3), after]; });
      const hist = (set) => { const b = new Array(20).fill(0); set.forEach((k) => b[Math.min(19, Math.floor(ps[k] * 20))]++); return b; };
      return { table: out, extras: [{ name: 'Balance', table: RT.table(['Covariate', 'SMD before', 'SMD after'], bal) }, { name: 'Model', table: RT.table(['Term', 'Coefficient', 'SE', 'p'], ['Intercept', ...spec.map((s) => s.name)].map((n, k) => [n, RT.round(fit.coef[k], 4), RT.round(fit.se[k], 4), St.fmtP(fit.p[k])])) }],
        report: [RT.tiles([[T.length, 'treated'], [C.length, 'untreated'], [matchedT.size, 'treated matched'], [pairs.length, 'controls matched'], [idx.length - keep.length, 'left out (missing covariates)'], [noTrt, 'left out (treatment not readable)']]),
          { type: 'love', title: 'Balance: standardized mean differences (aim for under 0.1)', rows: bal },
          { type: 'hist2', title: 'Propensity scores: treated above, untreated below', a: hist(T), b: hist(C) },
          ...P.covs.map((c) => { const j = RT.ci(t, c); const nb = t.rows.map((r) => r[j]).filter((v) => !RT.blank(v)); return nb.some((v) => RT.num(v) == null) ? RT.variantNote(`"${c}"`, RT.variants(nb)) : ''; }).filter(Boolean).map((x) => RT.note(x)),
          ...(noTrt ? [RT.note(`${noTrt} row${noTrt > 1 ? 's have' : ' has'} a treatment value that is blank or not one of the two groups and ${noTrt > 1 ? 'were' : 'was'} left out.`)] : []),
          ...merged.map(([c, g]) => RT.note(`"${c}": values that differ only in case (capital letters) or spaces were treated as one: ${g.slice(0, 6).map((x) => x.map((y) => `"${y}"`).join(' / ')).join('; ')}.`)),
          ...(tBlankEx || cBlankEx ? [RT.note(`Exact matching: ${tBlankEx} treated and ${cBlankEx} untreated patient${tBlankEx + cBlankEx > 1 ? 's have' : ' has'} no value in "${P.exact}" and ${tBlankEx + cBlankEx > 1 ? 'were' : 'was'} not matched (a blank is not a value to match on).`)] : []),
          ...(!fit.converged && !fit.separation ? [RT.note('Warning: the propensity model did not converge, so the scores may be unreliable. Try fewer covariates.')] : []), // R2
          ...(R > 1 ? [RT.note('Balance after matching counts each control as 1/k when its treated patient got k controls.')] : []),
          ...(tv != null ? [RT.note(`Treated = "${seenV.get(tv)}" in "${P.trt}"; untreated = "${uv != null ? seenV.get(uv) : seenV.get(all.find((k) => k !== tv))}".`)] : []),
          RT.note(`Random seed ${seed0}: the same seed gives the same matched set.`),
          RT.note(`${fit.separation ? 'Warning: some covariates almost perfectly predict treatment; scores near 0 or 1 cannot match well. ' : ''}Caliper ${RT.fmt(cal, 3)} on the logit scale. Matching without replacement, greedy nearest neighbour in random order. Analyse the matched set with methods that account for matching.`)] };
    },
  });
  const estimate = (t, P, rowsIdx, over = {}) => {
    const jo = RT.ci(t, over.out || P.out), je = RT.ci(t, P.exp); const cut = over.ecut ?? P.ecut, ocut = over.ocut ?? P.ocut;
    const has = (x) => x !== '' && x != null; const vk = (v) => { const n = RT.num(v); return n != null ? String(n) : lvKey(v); };
    const pick = (j, val, name) => { const y = vk(val), seen = new Set(); for (const i of rowsIdx) if (j >= 0 && !RT.blank(t.rows[i][j])) seen.add(vk(t.rows[i][j])); const other = [...seen].filter((k) => k !== y); if (!seen.has(y)) return { err: `"${val}" is not a value in "${name}"` }; if (other.length > 1) return { err: `"${name}" holds more than two values (${[...seen].slice(0, 6).map((k) => `"${k}"`).join(', ')}), so "${val}" against the rest was not run. Make a two-value column first` }; return { f: (v) => (RT.blank(v) ? null : vk(v) === y ? 1 : 0) }; };
    const oy = P.otype === 'bin' && has(P.oyes) && !has(ocut) && !over.out ? pick(jo, P.oyes, P.out) : null, ey = has(P.eyes) && !has(cut) ? pick(je, P.eyes, P.exp) : null; if (oy && oy.err) return { n: '', err: oy.err }; if (ey && ey.err) return { n: '', err: ey.err };
    const ex = (v) => ey ? ey.f(v) : (cut !== '' && cut != null ? (RT.num(v) == null ? null : RT.num(v) >= +cut ? 1 : 0) : treat01(v));
    const ov = (v) => oy ? oy.f(v) : (ocut !== '' && ocut != null ? (RT.num(v) == null ? null : RT.num(v) >= +ocut ? 1 : 0) : P.otype === 'bin' ? treat01(v) : RT.num(v));
    const covs = over.covs || P.covs || []; const gone = covs.filter((c) => RT.ci(t, c) < 0); if (gone.length) return { n: '', err: `column ${gone.map((c) => `"${c}"`).join(', ')} is not in the table, so this analysis was not run` }; // shared fix D: never dropped silently
    if (jo < 0) return { n: '', err: `outcome column "${over.out || P.out}" is not in the table` };
    // Tool 20 V1: "Yes/No" read of a score (any number above 0 = yes) is never silent; numbers other than 0 and 1 need a cut-off
    const odd = (j, useCut) => { if (useCut) return []; const s = new Set(); for (const i of rowsIdx) { const v = t.rows[i][j]; if (RT.blank(v)) continue; const n = RT.num(v); if (n != null && n !== 0 && n !== 1) s.add(n); } return [...s].sort((a, b) => a - b); };
    const oOdd = P.otype === 'bin' && !oy ? odd(jo, ocut !== '' && ocut != null) : [], eOdd = ey ? [] : odd(je, cut !== '' && cut != null);
    if (oOdd.length) return { n: '', err: `the outcome "${over.out || P.out}" is read as Yes/No but holds other numbers (${oOdd.slice(0, 6).join(', ')}${oOdd.length > 6 ? ', …' : ''}), so this analysis was not run. Type the value that means Yes, set "Outcome = Yes when the number is at least", or choose "A number"` };
    if (eOdd.length) return { n: '', err: `the exposure "${P.exp}" is read as Yes/No but holds other numbers (${eOdd.slice(0, 6).join(', ')}${eOdd.length > 6 ? ', …' : ''}), so this analysis was not run. Set "Exposure is Yes when the number is at least"` };
    let noE = 0, noO = 0; const idx = rowsIdx.filter((i) => { if (ex(t.rows[i][je]) == null) { noE++; return false; } if (ov(t.rows[i][jo]) == null) { noO++; return false; } return true; });
    const { X, keep } = designMatrix(t, covs, idx); const drop = { noE, noO, noC: idx.length - keep.length }; /* fix 5: why rows were left out */ const xs = keep.map((i) => ex(t.rows[i][je])), ys = keep.map((i) => ov(t.rows[i][jo]));
    const bin = P.otype === 'bin' || (ocut !== '' && ocut != null);
    if (keep.length < 10 || new Set(xs).size < 2) return { n: keep.length, drop, err: 'too few patients or only one exposure group' };
    const Xf = X.map((r, k) => [xs[k], ...r]);
    if (bin) { const ev = ys.filter((v) => v === 1).length; const f = St.logistic(Xf, ys); const b = f.coef[1], se = f.se[1]; return { n: keep.length, drop, ev, est: Math.exp(b), lo: Math.exp(b - 1.96 * se), hi: Math.exp(b + 1.96 * se), p: f.p[1], kind: 'OR', warn: f.separation ? 'separation: some groups have no events or all events, so this odds ratio is not reliable' : (!f.converged ? 'the model did not converge' : '') }; }
    const f = St.ols(Xf, ys); if (!f) return { n: keep.length, drop, err: 'model could not be fitted' }; const b = f.coef[1], se = f.se[1]; return { n: keep.length, drop, est: b, lo: b - f.tq * se, hi: b + f.tq * se, p: f.p[1], kind: 'Difference' };
  };
  RT.tool({
    id: 'sens', group: 'analysis', name: 'Sensitivity runner', icon: 'sliders',
    desc: 'Reruns your main result under other choices (exclusions, cut-offs, covariates and, inside a pipeline, other settings of earlier steps such as the lab window) and shows how stable it is.',
    inputs: [{ key: 'main', label: 'Analysis table (one row per patient)' }],
    params: [{ key: 'out', label: 'Outcome column', type: 'col', need: true, guess: /outcome|event|^ich|death|died|stroke|recurr/i, not: /date|time/i }, { key: 'otype', label: 'Outcome is', type: 'select', def: 'bin', options: [['bin', 'Yes/No (odds ratio, logistic regression)'], ['num', 'A number (mean difference, linear regression)']] },
      { key: 'oyes', label: 'Outcome value that means Yes (blank for Yes/No or 1/0)', type: 'text', def: '', help: 'For example 2 when the column is coded 1 = no, 2 = yes.' }, { key: 'eyes', label: 'Exposure value that means Yes (blank for Yes/No or 1/0)', type: 'text', def: '' },
      { key: 'ocut', label: 'Or: outcome = Yes when the number is at least', type: 'text', def: '' },
      { key: 'exp', label: 'Exposure column', type: 'col', need: true, guess: /expos|treat|anticoag|statin|drug/i, not: /date|time/i }, { key: 'ecut', label: 'Exposure is Yes when the number is at least (blank = 1/0 or Yes/No)', type: 'text', def: '' },
      { key: 'covs', label: 'Adjust for (main analysis)', type: 'cols' },
      { key: 'vars', label: 'Other analyses', type: 'list', def: [], fields: [{ key: 'label', label: 'Name', type: 'text' }, { key: 'kind', label: 'Change', type: 'select', options: [['excl', 'Exclude rows where column = value'], ['exclge', 'Exclude rows where column ≥ value'], ['ocut', 'Outcome cut-off'], ['ecut', 'Exposure cut-off'], ['nocov', 'Unadjusted'], ['addcov', 'Also adjust for column'], ['step', 'Pipeline: set a step\'s setting']] }, { key: 'col', label: 'Column', type: 'col' }, { key: 'value', label: 'Value', type: 'text' }, { key: 'step', label: 'Step number', type: 'num' }, { key: 'setting', label: 'Setting key (e.g. before)', type: 'text' }] }],
    run(I, P, ctx) {
      const t = I.main, all = t.rows.map((_, i) => i); const res = [];
      const main = estimate(t, P, all); res.push(['Main analysis', main]);
      for (let v of P.vars || []) {
        const label = v.label || `${v.kind} ${v.col || ''} ${v.value || ''}`.trim();
        try {
          if (v.kind === 'step') {
            if (!ctx.rerun) { res.push([label, { err: 'only works inside a pipeline' }]); continue; }
            // Tool 20 V3: a wrong step number or setting key never reruns unchanged under a new name
            const sn = +v.step, here = ctx.index ?? 0;
            if (!Number.isInteger(sn) || sn < 1 || sn > here) { res.push([label, { err: `step ${RT.str(v.step) || '(blank)'} is not an earlier step; use a number from 1 to ${here}` }]); continue; }
            const st = (ctx.steps || [])[sn - 1], stTool = st && RT.byId[st.tool];
            const keys = stTool ? stTool.params.map((p) => p.key) : [];
            if (!keys.includes(RT.str(v.setting).trim())) { res.push([label, { err: `step ${sn} (${stTool ? stTool.name : '?'}) has no setting "${RT.str(v.setting)}"; its settings are ${keys.join(', ') || 'none'}` }]); continue; }
            if (st.off) { res.push([label, { err: `step ${sn} is turned off, so changing its setting changes nothing` }]); continue; }
            v = { ...v, setting: RT.str(v.setting).trim() };
            const tt = ctx.rerun((+v.step || 1) - 1, v.setting, isFinite(+v.value) && v.value !== '' ? +v.value : v.value); res.push([label, estimate(tt, P, tt.rows.map((_, i) => i))]); continue;
          }
          const j = RT.ci(t, v.col); let rows = all, over = {};
          const needCol = ['excl', 'exclge', 'addcov'].includes(v.kind) || (v.kind === 'ocut' && v.col);
          if (needCol && j < 0) { res.push([label, { err: `column "${RT.str(v.col)}" is not in the table, so this analysis was not run` }]); continue; }
          // Tool 20 V4: an exclusion or cut-off needs a value
          if (['excl', 'exclge', 'ocut', 'ecut'].includes(v.kind) && RT.blank(v.value)) { res.push([label, { err: 'no value was given, so this analysis was not run' }]); continue; }
          if (['exclge', 'ocut', 'ecut'].includes(v.kind) && RT.num(v.value) == null) { res.push([label, { err: `"${v.value}" is not a number, so this analysis was not run` }]); continue; }
          let removed = 0;
          // Tool 20 V5: numbers compare as numbers ("1.0" = 1), text compares ignoring case and spaces
          const vn = RT.num(v.value), same = (x) => (vn != null && RT.num(x) != null ? RT.num(x) === vn : RT.lc(RT.str(x).trim()) === RT.lc(RT.str(v.value).trim()));
          if (v.kind === 'excl') rows = all.filter((i) => !same(t.rows[i][j]));
          if (v.kind === 'exclge') rows = all.filter((i) => !(RT.num(t.rows[i][j]) >= vn));
          removed = all.length - rows.length;
          if (v.kind === 'ocut') over = { ocut: v.value, out: v.col || P.out };
          if (v.kind === 'ecut') over = { ecut: v.value };
          if (v.kind === 'nocov') over = { covs: [] };
          if (v.kind === 'addcov') over = { covs: [...(P.covs || []), v.col] };
          const r1 = estimate(t, P, rows, over); if (removed) r1.excl = removed; res.push([label, r1]);
        } catch (e) { res.push([label, { err: e.message }]); }
      }
      const kind = main.kind || 'Estimate';
      const why = (r) => { const d = r.drop || {}; const a = []; if (r.excl) a.push(`${r.excl} by the exclusion`); if (d.noE) a.push(`${d.noE} exposure not readable`); if (d.noO) a.push(`${d.noO} outcome not readable`); if (d.noC) a.push(`${d.noC} a covariate missing`); return a.join('; '); };
      const rows = res.map(([l, r]) => [l, r.n ?? '', r.ev ?? '', r.err ? '' : RT.round(r.est, 3), r.err ? '' : RT.round(r.lo, 3), r.err ? '' : RT.round(r.hi, 3), r.err ? '' : St.fmtP(r.p), r.err || r.warn || '', why(r)]);
      const fin = (r) => !r.err && [r.est, r.lo, r.hi].every((x) => Number.isFinite(x)) && (kind !== 'OR' || (r.lo > 0 && r.est > 0));
      const unplot = res.filter(([, r]) => !r.err && !fin(r)).map(([l]) => l);
      const failed = res.filter(([, r]) => r.err).length;
      return { table: RT.table(['Analysis', 'n', 'Events', kind, '95% CI low', '95% CI high', 'p', 'Note', 'Rows left out'], rows),
        report: [...(failed ? [RT.tiles([[failed, `analys${failed > 1 ? 'es' : 'is'} not run`]])] : []), { type: 'forest', title: `${kind === 'OR' ? 'Odds ratio' : 'Difference'} with 95% CI across analyses`, rows: res.filter(([, r]) => fin(r)).map(([l, r]) => [l, r.est, r.lo, r.hi]), log: kind === 'OR' },
          ...(failed ? [RT.note(`Not run: ${res.filter(([, r]) => r.err).map(([l, r]) => `${l} (${r.err})`).join('; ')}.`)] : []),
          ...(unplot.length ? [RT.note(`Left off the plot because the estimate or interval is 0 or infinite: ${unplot.join(', ')}. See the table.`)] : []),
          RT.note(`${main.err ? 'Main analysis: ' + main.err + '. ' : ''}A result is stable when the estimates stay on the same side of ${kind === 'OR' ? '1' : '0'} with similar size. Pipeline settings use the step number and the setting's key, shown under each setting in the step.`)] };
    },
  });

  /* ================= Setup and export ================= */
  const safeName = (s, taken, max = 26) => { let n = RT.str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); if (!/^[a-z]/.test(n)) n = 'v_' + n; n = n.slice(0, max).replace(/_+$/, '') || 'var'; let k = n, i = 2; while (taken.has(k)) k = `${n.slice(0, max - 3)}_${i++}`; taken.add(k); return k; };
  // Tool 21 R7: "name" only when it names a person (not "Drug name"); places smaller than a state added
  const IDENT = /mrn|^name$|(patient|first|last|full|given|family|middle|maiden|sur|mother'?s?|father'?s?|contact|provider|physician|doctor)[\s_.-]*name|^(f|l)name$|surname|dob|birth|address|street|zip|postal|phone|fax|email|e-mail|ssn|social|accession|medical.?record|\bcity\b|county|\btown\b|village|licen[cs]e|vehicle|\bip\b|url|device.?serial|insurance.?(id|no|number)|account.?(no|number)/i;
  // Tool 21 R1/R2: read choice lists as written. "0=No|1=Yes", "0, No | 1, Yes" and "0: No; 1: Yes" keep their codes.
  const parseChoices = (txt) => {
    const s0 = RT.str(txt).trim(); if (!s0) return { list: [] };
    let parts; if (s0.includes('|')) parts = s0.split('|'); else if (s0.includes(';')) parts = s0.split(';'); else if (/^\s*-?\d+\s*[=:]/.test(s0) && s0.split(',').every((p) => /^\s*-?\d+\s*[=:]/.test(p))) parts = s0.split(','); else if (/^\s*-?\d+\s*,/.test(s0)) parts = [s0]; else parts = s0.split(',');
    const list = parts.map((p) => p.trim()).filter(Boolean).map((p) => { const m = p.match(/^(-?\d+(?:\.\d+)?)\s*[=:,]\s*(.+)$/) || p.match(/^([A-Za-z][A-Za-z0-9_]{0,9})\s*[=:]\s*(.+)$/); return m ? { code: m[1], label: m[2].trim() } : { code: null, label: p }; });
    const coded = list.filter((x) => x.code != null).length;
    if (coded && coded < list.length) return { list, err: `some choices have a code and some do not (${list.filter((x) => x.code == null).map((x) => `"${x.label}"`).slice(0, 4).join(', ')})` };
    if (!coded) list.forEach((x, k) => { x.code = String(k + 1); });
    const seen = new Map(); for (const x of list) { if (seen.has(x.code)) return { list, err: `code ${x.code} is used twice ("${seen.get(x.code)}" and "${x.label}")` }; seen.set(x.code, x.label); }
    return { list, numbered: !coded };
  };
  RT.redcapChoices = parseChoices;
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
    if (nums.every((x) => x != null)) { if (d.size <= 2 && [...d].every((x) => x === '0' || x === '1')) return { type: 'yesno' }; return { type: 'number', int: nums.every((x) => Number.isInteger(x)), min: nums.reduce((m, x) => (x < m ? x : m), Infinity), max: nums.reduce((m, x) => (x > m ? x : m), -Infinity) }; }
    if ([...d].every((x) => RT.truthy(x) != null) && d.size <= 4) return { type: 'yesno' };
    if (d.size <= maxcat && d.size < vals.length / 2) return { type: 'cat', levels: [...d].sort(), firstSeen: [...d] }; // firstSeen: order of first appearance (Tool 21 R6)
    return { type: 'text' };
  };
  RT.inferType = inferType;
  const utf8Len = (x) => { let n = 0; for (const c of x) { const p = c.codePointAt(0); n += p < 128 ? 1 : p < 2048 ? 2 : p < 65536 ? 3 : 4; } return n; };
  const REDCAP_HEAD = ['Variable / Field Name', 'Form Name', 'Section Header', 'Field Type', 'Field Label', 'Choices, Calculations, OR Slider Labels', 'Field Note', 'Text Validation Type OR Show Slider Number', 'Text Validation Min', 'Text Validation Max', 'Identifier?', 'Branching Logic (Show field only if...)', 'Required Field?', 'Custom Alignment', 'Question Number (surveys only)', 'Matrix Group Name', 'Matrix Ranking?', 'Field Annotation'];
  RT.tool({
    id: 'redcap', group: 'setup', name: 'REDCap builder', icon: 'form',
    desc: 'Turns your variables into a REDCap data dictionary you can upload: field types, choices, validation, and identifiers marked. Start from a data table or from a variable list.',
    inputs: [{ key: 'main', label: 'Data table, or a variable list' }],
    params: [{ key: 'mode', label: 'The table is', type: 'select', def: 'data', options: [['data', 'Data (columns become fields)'], ['list', 'A variable list (one row per variable)']] },
      { key: 'form', label: 'Form (instrument) name', type: 'text', def: 'baseline' },
      { key: 'order', label: 'Data: choice codes follow', type: 'select', def: 'first', options: [['first', 'The order values first appear'], ['alpha', 'Alphabetical order']] },
      { key: 'unk', label: 'Data: "Unknown", "NA" or "missing" values', type: 'select', def: 'keep', options: [['keep', 'Keep as a choice'], ['drop', 'Leave out of the choices (blank in REDCap)']] },
      { key: 'limits', label: 'Data: number limits (min and max)', type: 'select', def: 'none', options: [['none', 'Leave blank'], ['data', 'Lowest and highest value in this table']] },
      { key: 'dateid', label: 'Mark full dates as identifiers', type: 'select', def: 'yes', options: [['yes', 'Yes (a REDCap de-identified export leaves them out)'], ['no', 'No']] },
      { key: 'lname', label: 'Variable list: name column', type: 'col', guess: /name|variable/i }, { key: 'llabel', label: 'Variable list: label column', type: 'col', guess: /label|desc/i }, { key: 'ltype', label: 'Variable list: type column', type: 'col', guess: /type/i }, { key: 'lchoice', label: 'Variable list: choices column', type: 'col', guess: /choice|option|value|level/i }],
    run(I, P) {
      const t = I.main, taken = new Set(['record_id']), form = safeName(P.form || 'baseline', new Set(), 50); const rows = [[ 'record_id', form, '', 'text', 'Record ID', '', '', '', '', '', '', '', '', '', '', '', '', '']];
      const clash = [], ynNotes = [], whyId = [];
      const add = (name, label, type, info) => {
        const fn = safeName(name, taken); const r = new Array(18).fill(''); r[0] = fn; r[1] = form; r[4] = label || name;
        const idName = IDENT.test(name), idDate = type === 'date' && P.dateid !== 'no'; r[10] = idName || idDate ? 'y' : ''; if (r[10]) whyId.push(`${fn} (${idName ? 'name' : 'full date'})`);
        if (type === 'yesno') r[3] = 'yesno';
        else if (type === 'cat' || type === 'checkbox' || type === 'dropdown') {
          r[3] = type === 'cat' ? 'radio' : type;
          if (info.choices) r[5] = info.choices.map((x) => `${x.code}, ${x.label.replace(/\|/g, '/')}`).join(' | ');
          else { // Tool 21 R8: commas are allowed in a REDCap choice label (REDCap splits on the first comma); a bar becomes "/"
            const lv = P.order === 'alpha' ? info.levels : info.firstSeen || info.levels; const shown = lv.map((l) => l.replace(/\|/g, '/'));
            const dup = shown.filter((x, k) => shown.findIndex((y) => RT.lc(y.replace(/[\s,]+/g, ' ').trim()) === RT.lc(x.replace(/[\s,]+/g, ' ').trim())) !== k); if (dup.length) clash.push(`${fn}: ${dup.map((x) => `"${x}"`).join(', ')}`);
            r[5] = shown.map((l, k) => `${k + 1}, ${l}`).join(' | '); }
        }
        else if (type === 'date') { r[3] = 'text'; r[7] = info && info.time ? 'datetime_ymd' : 'date_ymd'; }
        else if (type === 'number') { r[3] = 'text'; r[7] = info && info.int ? 'integer' : 'number'; if (P.limits === 'data' && info && info.min != null) { r[8] = info.min; r[9] = info.max; } } // Tool 21 R4: blank unless asked
        else if (type === 'notes') r[3] = 'notes';
        else r[3] = 'text';
        rows.push(r); return fn;
      };
      const map = [], infs = []; const UNKV = /^(unknown|unk|n\/?a|missing|not recorded|not known|\?)$/i;
      if (P.mode === 'list') {
        const jn = RT.ci(t, P.lname), jl = RT.ci(t, P.llabel), jt = RT.ci(t, P.ltype), jc = RT.ci(t, P.lchoice); if (jn < 0) throw new Error('Choose the name column of the variable list.');
        const bad = [], renum = [];
        for (const r of t.rows) { if (RT.blank(r[jn])) continue; const ty = jt < 0 ? '' : RT.lc(r[jt]); const ch = jc < 0 ? '' : RT.str(r[jc]);
          // Tool 21 R3: tick-all-that-apply types become checkbox; dropdown stays dropdown
          let type = /check|tick|all that apply|select all|multi(ple)?[\s_-]*(answer|select|response)/.test(ty) ? 'checkbox' : /drop/.test(ty) ? 'dropdown' : /date/.test(ty) ? 'date' : /int|num|cont|float|dec/.test(ty) ? 'number' : /yes|bool|bin/.test(ty) ? 'yesno' : /note|long|free/.test(ty) ? 'notes' : ch ? 'cat' : 'text';
          let info = { int: /int/.test(ty) };
          if (['cat', 'checkbox', 'dropdown'].includes(type)) { const pc = parseChoices(ch); if (pc.err || !pc.list.length) { bad.push(`${RT.str(r[jn])}: ${pc.err || 'no choices given'}`); continue; } if (pc.numbered) renum.push(RT.str(r[jn])); info = { choices: pc.list }; }
          map.push([RT.str(r[jn]), add(RT.str(r[jn]), RT.str(r[jl]) || RT.str(r[jn]), type, info), type]); }
        if (bad.length) throw new Error(`These choice lists could not be read, so no dictionary was made: ${bad.slice(0, 8).join('; ')}${bad.length > 8 ? ` and ${bad.length - 8} more` : ''}. Write each choice as code=label (or REDCap's "code, label") separated by |.`);
        if (renum.length) ynNotes.push(`Choices with no codes were numbered from 1 in the order written: ${renum.slice(0, 10).join(', ')}${renum.length > 10 ? ' and more' : ''}.`);
      } else t.cols.forEach((c, j) => { let inf = inferType(t, j); infs[j] = inf;
        if (inf.type === 'cat') { const u = inf.levels.filter((l) => UNKV.test(l)); if (u.length) { if (P.unk === 'drop' && u.length < inf.levels.length) { inf = { ...inf, levels: inf.levels.filter((l) => !u.includes(l)), firstSeen: inf.firstSeen.filter((l) => !u.includes(l)) }; ynNotes.push(`"${c}": ${u.map((x) => `"${x}"`).join(', ')} left out of the choices; make those cells blank before you import data.`); } else ynNotes.push(`"${c}": ${u.map((x) => `"${x}"`).join(', ')} ${u.length > 1 ? 'are' : 'is'} a choice like any other. Change "Unknown" above to leave ${u.length > 1 ? 'them' : 'it'} out.`); } } if (inf.type === 'number' && /zip|postal|phone|fax|ssn|social.?sec/i.test(c)) inf = { type: 'text', id: true }; /* ZIP and phone numbers keep leading zeros */ map.push([c, add(c, c, inf.type, inf), inf.id ? 'text (ID)' : inf.type]);
        // Tool 21 R9: REDCap yesno stores 1/0
        if (inf.type === 'yesno') { const vs = [...new Set(t.rows.map((r) => RT.str(r[j]).trim()).filter((v) => v !== ''))]; if (vs.some((v) => v !== '0' && v !== '1')) ynNotes.push(`"${c}" became a REDCap yes/no field, which stores 1 for yes and 0 for no; this table holds ${vs.slice(0, 6).map((v) => `"${v}"`).join(', ')}, so recode it before you import data.`); }
        if (inf.type === 'date' && inf.bad) ynNotes.push(`"${c}": ${inf.bad} entr${inf.bad > 1 ? 'ies are' : 'y is'} not a readable date (${inf.badVals.slice(0, 4).map((v) => `"${v}"`).join(', ')}).`); });
      const vnotes = P.mode === 'list' ? [] : t.cols.map((c, j) => { const inf = infs[j]; return inf.type === 'cat' ? RT.variantNote(`"${c}"`, RT.variants(t.rows.map((r) => r[j]))) : ''; }).filter(Boolean); // shared fix G
      const csv = RT.toCsv({ cols: REDCAP_HEAD, rows }).replace(/^﻿/, '');
      return { table: RT.table(REDCAP_HEAD, rows), extras: [{ name: 'Name changes', table: RT.table(['Original', 'REDCap field', 'Type'], map) }],
        report: [RT.tiles([[rows.length, 'fields (with record_id)'], [rows.filter((r) => r[10] === 'y').length, 'marked as identifiers'], [rows.filter((r) => r[3] === 'radio').length, 'multiple choice']]), { type: 'files', files: [{ name: `${form}_data_dictionary.csv`, data: csv, mime: 'text/csv', label: 'Save the REDCap dictionary (.csv)' }] },
          ...vnotes.map((x) => RT.note(x)), ...ynNotes.map((x) => RT.note(x)),
          ...(clash.length ? [RT.note(`Choices that read the same apart from commas, spaces or case: ${clash.join('; ')}. Merge them first (Category harmonizer) or rename one.`)] : []),
          ...(P.mode !== 'list' && rows.some((r) => r[3] === 'radio') ? [RT.note(P.order === 'alpha' ? 'Choice codes follow alphabetical order. For an ordered scale, check that the codes run in the right order.' : 'Choice codes follow the order values first appear in the table. For an ordered scale (for example Low, Medium, High), check that the codes run in the right order.')] : []),
          RT.note(whyId.length ? `Marked as identifiers (untick any that are not before upload): ${whyId.join(', ')}. The check goes by column names and date fields, so look for other identifiers too.` : 'No column was marked as an identifier. The check goes by column names and date fields, so look for identifiers it may have missed.'),
          RT.note('Field names are lowercase with underscores, at most 26 characters. ID columns are text fields, so leading zeros are kept. Check choices and validation in REDCap\'s Data Dictionary page before you upload into a project in production.')] };
    },
  });
  RT.tool({
    id: 'statsexport', group: 'setup', name: 'Stats-ready export', icon: 'export',
    desc: 'Makes analysis-safe variable names, codes categories as numbers, and writes the data with SPSS, Stata and R scripts that apply variable and value labels.',
    inputs: [{ key: 'main', label: 'Final analysis table' }],
    params: [{ key: 'maxcat', label: 'Text columns with at most this many values become coded categories', type: 'num', def: 12 }, { key: 'base', label: 'File name', type: 'text', def: 'analysis' },
      { key: 'order', label: 'Category codes follow', type: 'select', def: 'first', options: [['first', 'The order values first appear'], ['alpha', 'Alphabetical order']] },
      { key: 'zol', label: 'Columns holding only 0 and 1', type: 'select', def: 'none', options: [['none', 'No value labels (0 and 1 can mean anything)'], ['yesno', 'Label 1 = Yes, 0 = No']] },
      { key: 'miss', label: 'Write these category values as missing (separate with ;)', type: 'text', def: '' }],
    run(I, P) {
      // shared fixes J (blank = 12; 0 = no coded categories; more than 12 now works), K (ID columns as text), E (date-times keep their time),
      // D (unreadable dates counted and listed), F ("90+" in a number column is reported), G (spelling variants reported)
      const mc = P.maxcat === '' || P.maxcat == null ? 12 : +P.maxcat; if (!(mc >= 0) || !Number.isInteger(mc)) throw new Error('"At most this many values" must be a whole number (0 means no coded categories).');
      // Tool 22 E3: missing values only where the researcher lists them (Q2); matched ignoring case and spaces
      const missSet = new Set(RT.str(P.miss).split(';').map((x) => RT.lc(x.trim())).filter(Boolean)); const missN = {};
      const t = I.main, taken = new Set(), base = safeName(P.base || 'analysis', new Set(), 40); const vars = t.cols.map((c, j) => { const inf = inferType(t, j, { maxcat: Math.max(mc, 1) }); let levels = null; if (inf.type === 'cat' && mc > 0 && inf.levels.length <= mc) levels = (P.order === 'alpha' ? inf.levels : inf.firstSeen || inf.levels).filter((l) => !missSet.has(RT.lc(l.trim()))); if (inf.type === 'yesno') levels = null;
        // Tool 22 E1: a column of only 0 and 1 gets Yes/No labels only when asked; yes/no words still get them
        const zo = inf.type === 'yesno' && t.rows.every((r) => RT.blank(r[j]) || ['0', '1'].includes(RT.str(r[j]).trim()) || RT.num(r[j]) === 0 || RT.num(r[j]) === 1);
        if (inf.type === 'text') { let w = 1; for (const r of t.rows) { const x = RT.str(r[j]); if (x.length * 3 > w) { const b = utf8Len(x); if (b > w) w = b; } } inf.width = w; }
        if (inf.type === 'number') { let dec = 0, w = 1; for (const r of t.rows) { const x = RT.num(r[j]); if (x == null) continue; const q = String(x); w = Math.max(w, q.length); const m = q.match(/\.(\d+)$/); if (m) dec = Math.max(dec, m[1].length); } inf.dec = Math.min(dec, 10); inf.w = Math.min(40, Math.max(8, w + 2, inf.dec + 3)); }
        return { orig: c, name: safeName(c, taken, 32), j, inf, levels, yn: inf.type === 'yesno' && (!zo || P.zol === 'yesno'), zo }; });
      // Tool 22 E2: Stata label names and new date variables get the same clash check as variable names
      const labTaken = new Set(), varTaken = new Set(vars.map((v) => v.name)); vars.forEach((v) => { if (v.levels || v.yn) v.lab = safeName(v.name.slice(0, 28) + '_l', labTaken, 32); if (v.inf.type === 'date') v.dv = safeName(v.name.slice(0, 29) + (v.inf.time ? '_t' : '_d'), varTaken, 32); });
      const badDates = []; const notes = [];
      const out = { cols: vars.map((v) => v.name), rows: t.rows.map((r, i) => vars.map((v) => { const x = r[v.j]; if (RT.blank(x)) return ''; if (v.levels) { const k = v.levels.indexOf(RT.str(x).trim()); if (k < 0 && missSet.has(RT.lc(RT.str(x).trim()))) { missN[v.orig] = (missN[v.orig] || 0) + 1; return ''; } return k + 1; } if (v.inf.type === 'yesno') { const tr = RT.truthy(x); return tr == null ? RT.num(x) : tr ? 1 : 0; } if (v.inf.type === 'date') { const d = RT.date(x); if (d == null) { if (badDates.length < 5000) badDates.push([i + 1, v.orig, RT.str(x)]); return ''; } return RT.iso(d, v.inf.time); } return x; })) };
      if (badDates.length) notes.push(`${badDates.length} date entr${badDates.length > 1 ? 'ies' : 'y'} could not be read and ${badDates.length > 1 ? 'were' : 'was'} written blank; see "Dates not written".`);
      for (const v of vars) {
        if (v.inf.type === 'text' && !v.inf.id) { const tx = RT.textInNumbers(t.rows.map((r) => r[v.j])); if (tx) notes.push(`"${v.orig}" is mostly numbers but has text (${RT.listCounts(tx)}), so it was written as text. Fix those values to export it as a number.`); }
        if (v.inf.type === 'cat') { const vn = RT.variantNote(`"${v.orig}"`, RT.variants(t.rows.map((r) => r[v.j]))); if (vn) notes.push(vn); }
      }
      const zoVars = vars.filter((v) => v.zo && !v.yn); if (zoVars.length) notes.push(`Written as plain 0/1 numbers with no value labels: ${zoVars.map((v) => v.orig).join(', ')}. 0 and 1 can mean anything (for example sex), so add labels in the script, or choose "Label 1 = Yes, 0 = No".`);
      if (Object.keys(missN).length) notes.push(`Written as missing (blank): ${Object.entries(missN).map(([c, n]) => `${n} in "${c}"`).join(', ')}.`);
      { const cut = vars.filter((v) => (v.inf.width || 0) > 32767); if (cut.length) notes.push(`SPSS text holds at most 32,767 bytes, so longer text will be cut there in: ${cut.map((v) => v.orig).join(', ')}. The CSV keeps all of it.`); }
      const MISSY = /^(unknown|unk|na|n\/a|n\.a\.|not (recorded|known|available|documented|reported|applicable)|missing|declined|refused|none recorded|\?)$/i;
      const missy = vars.filter((v) => v.levels).map((v) => [v.orig, v.levels.filter((l) => MISSY.test(l.trim()))]).filter(([, l]) => l.length);
      if (missy.length) notes.push(`These look like missing-value answers but are coded as real categories: ${missy.map(([c, l]) => `"${c}" (${l.map((x) => `"${x}"`).join(', ')})`).join('; ')}. To write them as missing, list them in "Write these category values as missing".`);
      if (vars.some((v) => v.levels)) notes.push(P.order === 'alpha' ? 'Category codes follow alphabetical order. For an ordered scale, check that the codes run in the right order.' : 'Category codes follow the order values first appear in the table. For an ordered scale (for example Low, Medium, High), check that the codes run in the right order.');
      const idVars = vars.filter((v) => v.inf.id);
      if (idVars.length) notes.push(`Kept as text so leading zeros stay: ${idVars.map((v) => v.orig).join(', ')}.`);
      if (vars.some((v) => v.inf.type === 'date' && v.inf.time)) notes.push('Date-and-time columns are written as yyyy-mm-dd hh:mm. SPSS reads them as text; Stata and R convert them.');
      const q = (s) => String(s).replace(/"/g, "'");
      const dateVars = vars.filter((v) => v.inf.type === 'date');
      const sps = [`* SPSS syntax: run from the folder that holds ${base}.csv.`, `GET DATA /TYPE=TXT /FILE="${base}.csv" /DELCASE=LINE /DELIMITERS="," /QUALIFIER='"' /ARRANGEMENT=DELIMITED /FIRSTCASE=2 /VARIABLES=`, ...vars.map((v) => `  ${v.name} ${v.levels || v.inf.type === 'yesno' ? 'F8.0' : v.inf.type === 'number' ? `F${v.inf.w}.${v.inf.dec}` : v.inf.type === 'date' ? (v.inf.time ? 'A16' : 'SDATE10') : `A${Math.min(32767, Math.max(8, v.inf.width || 1))}`}`), '.', 'VARIABLE LABELS', ...vars.map((v, i) => `  ${v.name} "${q(v.orig)}"${i === vars.length - 1 ? '.' : ''}`), ...vars.filter((v) => v.levels || v.yn).map((v) => `VALUE LABELS ${v.name} ${v.levels ? v.levels.map((l, k) => `${k + 1} "${q(l)}"`).join(' ') : '1 "Yes" 0 "No"'}.`), 'EXECUTE.'].join('\n');
      const doF = [`* Stata do-file: run from the folder that holds ${base}.csv.`, `import delimited using "${base}.csv", clear varnames(1) encoding("utf-8")${idVars.length ? ` stringcols(${idVars.map((v) => vars.indexOf(v) + 1).join(' ')})` : ''}`, ...vars.map((v) => `label variable ${v.name} "${q(v.orig).slice(0, 80)}"`), ...vars.filter((v) => v.levels || v.yn).map((v) => `label define ${v.lab} ${v.levels ? v.levels.map((l, k) => `${k + 1} "${q(l)}"`).join(' ') : '1 "Yes" 0 "No"'}\nlabel values ${v.name} ${v.lab}`), ...dateVars.map((v) => (v.inf.time ? `gen double ${v.dv} = clock(${v.name}, "YMDhm")\nformat ${v.dv} %tc` : `gen ${v.dv} = date(${v.name}, "YMD")\nformat ${v.dv} %td`))].join('\n');
      const R = [`# R script: run from the folder that holds ${base}.csv.`, `d <- read.csv("${base}.csv", stringsAsFactors = FALSE, check.names = FALSE${idVars.length ? `, colClasses = c(${idVars.map((v) => `\`${v.name}\` = "character"`).join(', ')})` : ''})`, ...vars.filter((v) => v.levels).map((v) => `d$\`${v.name}\` <- factor(d$\`${v.name}\`, levels = ${'c(' + v.levels.map((_, k) => k + 1).join(', ') + ')'}, labels = c(${v.levels.map((l) => `"${q(l)}"`).join(', ')}))`), ...dateVars.map((v) => (v.inf.time ? `d$\`${v.name}\` <- as.POSIXct(d$\`${v.name}\`, format = "%Y-%m-%d %H:%M", tz = "UTC")` : `d$\`${v.name}\` <- as.Date(d$\`${v.name}\`)`)), `labels <- c(${vars.map((v) => `\`${v.name}\` = "${q(v.orig)}"`).join(', ')})`, 'for (n in names(labels)) attr(d[[n]], "label") <- labels[[n]]', 'str(d)'].join('\n');
      const dict = RT.table(['Variable', 'Original column', 'Type', 'Codes'], vars.map((v) => [v.name, v.orig, v.levels ? 'coded category' : v.inf.id ? 'text (ID)' : v.inf.type === 'date' && v.inf.time ? 'date and time' : v.inf.type, v.levels ? v.levels.map((l, k) => `${k + 1} = ${l}`).join('; ') : v.yn ? '1 = Yes; 0 = No' : v.zo ? '0 and 1, no labels' : '']));
      return { table: out, extras: [{ name: 'Variable dictionary', table: dict }, ...(badDates.length ? [{ name: 'Dates not written', table: RT.table(['Row', 'Column', 'Value'], badDates) }] : [])],
        report: [RT.tiles([[vars.length, 'variables'], [vars.filter((v) => v.levels).length, 'coded categories'], [vars.filter((v) => v.name !== v.orig).length, 'renamed']]),
          { type: 'files', files: [{ name: `${base}.csv`, data: RT.toCsv(out), mime: 'text/csv', label: 'Data (.csv)' }, { name: `${base}.sps`, data: sps, mime: 'text/plain', label: 'SPSS syntax (.sps)' }, { name: `${base}.do`, data: doF, mime: 'text/plain', label: 'Stata do-file (.do)' }, { name: `${base}.R`, data: R, mime: 'text/plain', label: 'R script (.R)' }] },
          ...notes.map((x) => RT.note(x)), RT.note('Save the data file and the script into the same folder, then run the script.')] };
    },
  });
  // Ages 90 and over become "90+" (HIPAA Safe Harbor groups all ages over 89). Returns how many of the unit make a year, or 0 when the column is not an age.
  const ageUnit = (c) => { const w = String(c).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean); if (!w.some((x) => /^ages?$|^age(at|yr|yrs|year|years|in|mo|months|days|dx)/.test(x))) return 0; const s = w.join(' '); return /month|\bmos?\b/.test(s) ? 12 : /week/.test(s) ? 52.1775 : /\bdays?\b/.test(s) ? 365.25 : 1; };
  const over89 = (v, per) => { if (RT.blank(v) || (typeof v === 'object' && v)) return 0; const m = typeof v === 'number' ? [v] : (String(v).match(/^\D{0,4}\d+(?:\.\d+)?(?:\s*(?:-|–|to)\s*\d+(?:\.\d+)?)?/) || [''])[0].match(/\d+(?:\.\d+)?/g); if (!m) return 0; const y = Math.max(...m.map(Number)) / per; return y >= 90 ? (y <= 130 ? 1 : 2) : 0; };
  // Names: a patient's own names (every part) and the full names of other people in the table are taken out of free text
  const PERSON = /(^|[^a-z])(first|last|middle|maiden|full|preferred|given|family|patient|pat|pt|subject|mother|father|guardian|spouse|contact|provider|physician|doctor|surgeon|attending)s?[ _.-]*names?([^a-z]|$)|^names?$|surname|(^|[^a-z])[fl]name([^a-z]|$)|^(patient|pt)$/i;
  const NOTPERSON = /drug|medic|\blab|test|site|scale|file|sheet|hospital|clinic\b|facility|department|date|\bid\b|mrn/i;
  const TITLES = new Set('dr mr mrs ms miss mx md do phd rn np pa jr sr ii iii iv the of and de del la van von der den al el bin baby boy girl unknown unk test patient name none na nan null deceased'.split(' '));
  // names that are also ordinary or medical words: on their own they are removed only when written with a capital letter
  const WORDY = new Set('white black brown gray grey green long short young old may april june august hand foot head heart rice stone small little rose grace faith hope joy will mark bill frank art grant drew chase chance pace banks bush cross field fields fish flowers ford forest fox gold hall hill hunter king knight lake lane law love major marsh mason moon north west east south page park parks parker price ray rich rivers rod rush sharp shell singer snow star starr stern strong summer summers swift underwood wall ward waters weeks wood woods word case cook cotton day dean early english french german best bright brush cash church close crow daily dale downs dove fall fine freeze good goodman hale hardy holder hood house joint lung mercy miles mills moody noble nurse pain person pick poor power powers prior post reading ring savage scales skinner spine story street temple tubes twin valve vein walker washington wise bishop carver christian constant dawn eve gene ivy jade lily major max melody norm pat penny pearl ruby sandy skip sterling sunny victor violet angel'.split(' '));
  const foldName = (x) => x.replace(/['’]s?$/i, '').normalize('NFD').replace(/\p{M}/gu, '').replace(/['’]/g, '').toLowerCase();
  const WORDRE = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*['’]?/gu;
  const nameParts = (v) => (RT.str(v).match(WORDRE) || []).map(foldName).filter((x) => (x.length > 1 || /[^\u0000-\u024f]/.test(x)) && !TITLES.has(x));
  const scrubNames = (text, own, pairs) => {
    const s = String(text), w = []; let m; WORDRE.lastIndex = 0;
    while ((m = WORDRE.exec(s))) { const tag = s[m.index - 1] === '[' || (s.lastIndexOf('[', m.index) > s.lastIndexOf(']', m.index) && /^\[(name|date|number|email|address|over 89|age over 89)\]/.test(s.slice(s.lastIndexOf('[', m.index)))); w.push({ a: m.index, b: m.index + m[0].length, k: tag ? '' : foldName(m[0]), cap: /^\p{Lu}/u.test(m[0]) || !/\p{Ll}/u.test(m[0]), t: m[0] }); }
    const cut = new Set(), gap = (x, y) => /^[\s,.\-]{1,3}$/.test(s.slice(x.b, y.a));
    w.forEach((x, i) => {
      if (!x.k) return;
      if (own.has(x.k) && (x.cap || (x.k.length > 2 && !WORDY.has(x.k)))) cut.add(i);
      for (const j of [i + 1, i + 2]) { const y = w[j]; if (!y || !y.k || (j === i + 2 && (w[i + 1].k.length !== 1 || !gap(w[i + 1], y))) || !gap(x, w[i + 1])) continue; if (!pairs.has(x.k + ' ' + y.k) && !pairs.has(y.k + ' ' + x.k)) continue; if (WORDY.has(x.k) && WORDY.has(y.k) && !(x.cap && y.cap)) continue; for (let q = i; q <= j; q++) cut.add(q); }
    });
    if (!cut.size) return [text, 0];
    w.forEach((x, i) => { if (!cut.has(i) && x.k.length === 1 && x.cap && cut.has(i - 1) && cut.has(i + 1)) cut.add(i); }); // a middle initial between two names
    let out = '', at = 0, prev = -9, n = 0; [...cut].sort((a, b) => a - b).forEach((i) => { const x = w[i]; if (prev === i - 1 && gap(w[prev], x)) { at = x.b; prev = i; return; } out += s.slice(at, x.a) + '[name]'; at = x.b; prev = i; n++; });
    return [(out + s.slice(at)).replace(/\[name\](?:[\s,]+(?:\p{Lu}\.?\s+)?\[name\])+/gu, '[name]'), n];
  };
  RT.tool({
    id: 'deid', group: 'setup', name: 'De-identifier', icon: 'shield',
    desc: 'Replaces MRNs with study IDs, shifts dates by a fixed random number of days per patient, drops identifier columns, groups ages over 89 as "90+" and scrubs names, numbers and emails from free text. The key is kept as a separate table.',
    inputs: [{ key: 'main', label: 'Table' }, { key: 'other', label: 'Earlier key (optional, keeps the same study IDs)', need: false }, { key: 'list', label: 'Your list of names to remove (optional: staff, relatives, places)', need: false }],
    // Dec 2026 audit fixes I1-I10: see tool-audits/23-deidentifier-and-shared-fixes-report.md
    params: [{ key: 'mrn', label: 'Patient ID column', type: 'col', guess: MRN, need: true }, { key: 'prefix', label: 'Study ID prefix', type: 'text', def: 'S' },
      { key: 'drop', label: 'Columns to remove', type: 'cols', emptyOk: true, guess: /name|address|street|city|phone|fax|email|ssn|social|zip|postal|accession|contact|birth|\bdob\b|insurance|member|account|acct|encounter|\bcsn\b|\bfin\b|visit.?(id|no|number)|license|licence|passport|device|serial|\bip\b|url|photo/i, not: /\blab|test|drug|medication|site|scale/i },
      { key: 'shift', label: 'Shift dates by a random number of days per patient', type: 'bool', def: true }, { key: 'maxShift', label: 'Largest shift (days, either way)', type: 'num', def: 30 },
      { key: 'keyShift', label: 'Earlier key: patients with no date shift in it', type: 'select', def: 'stop', options: [['stop', 'Stop and tell me'], ['new', 'Give them a new shift (their dates will differ from earlier exports)']] },
      { key: 'scrub', label: 'Free-text columns to scrub', type: 'cols', emptyOk: true, guess: /note|comment|text|report|impression|narrative/i },
      { key: 'names', label: 'Name columns (these names are removed from the free text)', type: 'cols', emptyOk: true, guess: PERSON, not: NOTPERSON },
      { key: 'lname', label: 'Names to remove: columns', type: 'cols', of: 'list', ifIn: 'list', guess: /name|person|staff|doctor|physician|provider|place|clinic|hospital/i, help: 'Removed from the free text of every patient. A row with one word (Patel) removes that word anywhere; a row with two or more (Ana Patel) removes them only where they stand together.' },
      { key: 'keepUnits', label: 'Free text: keep numbers followed by a clinical unit (15 mL, 7 mm) and blood pressures', type: 'bool', def: false }],
    run(I, P) {
      const t = I.main, jm = RT.ci(t, P.mrn); const key = new Map();
      let mx = 30;
      if (P.shift) { if (P.maxShift !== '' && P.maxShift != null) { mx = +P.maxShift; if (!Number.isInteger(mx) || mx < 1) throw new Error('Largest shift must be a whole number of days, 1 or more.'); } }
      const rng = (n) => { const lim = Math.floor(4294967296 / n) * n; const a = new Uint32Array(1); const c = root.crypto || require('crypto').webcrypto; do c.getRandomValues(a); while (a[0] >= lim); return a[0] % n; };
      const drawShift = () => { let sh; do sh = rng(2 * mx + 1) - mx; while (sh === 0); return sh; }; // I10: draw again on 0, every other shift equally likely
      let noShift = 0;
      if (I.other) {
        const K = I.other, km = RT.ci(K, RT.guessCol(K.cols, MRN.slice(0, 5)) || K.cols[0]), ks = RT.ci(K, RT.guessCol(K.cols, /study/i) || K.cols[1]), kd = RT.ci(K, RT.guessCol(K.cols, /shift/i));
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
      const dinfo = new Map();
      for (const j of keepJ) {
        if (j === jm || scrub.has(j)) continue;
        const named = /date|\bdob\b|birth|admi|discharge|death|died|dt$|_dt\b|time/i.test(t.cols[j]);
        let nb = 0, ok = 0; const txt = [];
        for (const r of t.rows) { const v = r[j]; if (RT.blank(v)) continue; nb++; if (RT.dateText(v)) { ok++; if (typeof v === 'string' && txt.length < 500) txt.push(v.trim()); } }
        if (!nb || !(ok / nb >= 0.5 || (named && ok > 0))) continue;
        const det = E.detectDateOrder ? E.detectDateOrder(txt) : { order: 'unknown', amb: 0 };
        // second pass (H1): the column's one order comes from the shared per-column rule; an undecided column asks
        const order = P.shift ? RT.colDateOrder(t, j) || (det.order === 'dmy' || det.order === 'mdy' ? det.order : 'mdy') : det.order === 'dmy' || det.order === 'mdy' ? det.order : 'mdy';
        dinfo.set(j, { order, shifted: 0, notShifted: 0 });
      }
      const readD = (v, order) => { if (v == null || v === '') return null; if (typeof v === 'object' && 'd' in v) return v.d; if (v instanceof Date) return RT.date(v); if (typeof v === 'number') return null; const s = String(v).trim(); if (!/\D/.test(s)) return null; return E.parseDate(s, order); };
      const ageJ = new Map(keepJ.filter((j) => j !== jm && !dinfo.has(j)).map((j) => [j, ageUnit(t.cols[j])]).filter(([, u]) => u)); let nAge = 0, nOdd = 0;
      const nameJ = scrub.size ? (P.names || []).map((c) => RT.ci(t, c)).filter((j) => j >= 0) : []; const ownOf = new Map(), pairs = new Set(); let nNames = 0;
      if (nameJ.length) for (const r of t.rows) {
        const m = RT.mrn(r[jm]), cells = nameJ.map((j) => nameParts(r[j])), ps = [...new Set(cells.flat())].slice(0, 12); if (!ps.length) continue;
        if (m) { const o = ownOf.get(m) || ownOf.set(m, new Set()).get(m); ps.forEach((x) => o.add(x)); }
        for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) pairs.add(ps[a] + ' ' + ps[b]);
      }
      const NONE = new Set(), listed = new Set(); let nListed = 0;
      if (I.list) {
        const js = (P.lname || []).map((c) => RT.ci(I.list, c)).filter((j) => j >= 0); if (!js.length) throw new Error('Choose the column that holds the names in your list of names to remove.');
        if (!scrub.size) throw new Error('A list of names to remove is loaded, but no free-text column is chosen to remove them from.');
        for (const r of I.list.rows) { const ps = [...new Set(js.flatMap((j) => nameParts(r[j])))].slice(0, 12); if (!ps.length) continue; nListed++; if (ps.length === 1) listed.add(ps[0]); for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) pairs.add(ps[a] + ' ' + ps[b]); }
        if (!nListed) throw new Error('Your list of names to remove has no names in the chosen column.');
      }
      const ownSet = (m) => { const o = ownOf.get(m) || NONE; return listed.size ? { has: (k) => o.has(k) || listed.has(k) } : o; };
      const notShifted = []; const blankSet = new Set(blankRows);
      const rows = [];
      t.rows.forEach((r, i) => {
        if (blankSet.has(i + 1)) return;
        const k = key.get(RT.mrn(r[jm]));
        rows.push(keepJ.map((j) => {
          if (j === jm) return k.id; const v = r[j];
          if (P.shift && dinfo.has(j)) { const di = dinfo.get(j); if (RT.blank(v)) return v; const d = readD(v, di.order); if (d == null) { di.notShifted++; if (notShifted.length < 5000) notShifted.push([i + 1, t.cols[j], RT.str(v)]); return v; } di.shifted++; return RT.iso(d + k.sh * RT.DAY, RT.hasTime(v)); }
          if (ageJ.has(j)) { const o = over89(v, ageJ.get(j)); if (o === 1) { nAge++; return '90+'; } if (o === 2) nOdd++; }
          if (scrub.has(j)) { const x = E.scrubText(v, { keepUnits: !!P.keepUnits }); if (!pairs.size && !ownOf.size && !listed.size || RT.blank(x)) return x; const [y, n] = scrubNames(x, ownSet(RT.mrn(r[jm])), pairs); nNames += n; return y; }
          return v;
        }));
      });
      const cols = keepJ.map((j) => (j === jm ? 'Study ID' : t.cols[j]));
      // I6: the key keeps each MRN exactly as written (leading zeros kept); a blank shift means no shift was given
      const keyT = RT.table(['MRN', 'Study ID', 'Date shift (days)'], [...key].map(([m, v]) => [m, v.id, v.sh == null ? '' : v.sh]));
      const extras = [{ name: 'ID key (keep separately)', table: keyT, sep: true }];
      if (notShifted.length) extras.push({ name: 'Dates not shifted', table: RT.table(['Row', 'Column', 'Value'], notShifted) });
      if (blankRows.length) extras.push({ name: 'Rows left out (no patient ID)', table: RT.table(['Row'], blankRows.map((x) => [x])) });
      const nNot = [...dinfo.values()].reduce((a, d) => a + d.notShifted, 0);
      const notes = [];
      if (!P.shift && dinfo.size) notes.push(`Dates were not shifted: ${dinfo.size} date column${dinfo.size > 1 ? 's keep' : ' keeps'} real dates (${[...dinfo.keys()].map((j) => t.cols[j]).join(', ')}). Turn on date shifting to change this.`);
      if (P.shift && nNot) notes.push(`${nNot} cell${nNot > 1 ? 's' : ''} in date columns could not be read as dates and ${nNot > 1 ? 'were' : 'was'} left as written; see "Dates not shifted" and check them before sharing.`);
      // (second pass: the old "could not be worked out, the setting was used" note is gone; an undecided column now asks, and the order used is named in the run notes)
      if (blankRows.length) notes.push(`${blankRows.length} row${blankRows.length > 1 ? 's have' : ' has'} no patient ID and ${blankRows.length > 1 ? 'were' : 'was'} left out, so different patients are never merged under one study ID (row numbers in "Rows left out").`);
      if (noShift && P.shift) notes.push(`${noShift} patient${noShift > 1 ? 's' : ''} from the earlier key had no date shift and got a new one; their dates differ from earlier exports. The new shifts are in the key.`);
      if (nAge) notes.push(`${nAge} age${nAge > 1 ? 's' : ''} over 89 ${nAge > 1 ? 'were' : 'was'} changed to "90+" in ${[...ageJ.keys()].map((j) => t.cols[j]).join(', ')}. HIPAA Safe Harbor does not allow exact ages over 89.`);
      if (nOdd) notes.push(`${nOdd} age value${nOdd > 1 ? 's are' : ' is'} above 130 years, so ${nOdd > 1 ? 'they look' : 'it looks'} like a missing-value code or an error and ${nOdd > 1 ? 'were' : 'was'} left as written. Check ${nOdd > 1 ? 'them' : 'it'} before sharing.`);
      if (nListed) notes.push(`Your list of names to remove: ${nListed} rows read. ${nNames} name${nNames === 1 ? '' : 's'} in all ${nNames === 1 ? 'was' : 'were'} replaced with [name].`);
      if (nameJ.length) notes.push(`${nNames} name${nNames === 1 ? '' : 's'} from ${nameJ.map((j) => t.cols[j]).join(', ')}${nListed ? ' and your list' : ''} ${nNames === 1 ? 'was' : 'were'} replaced with [name] in the free text. Misspelled names, nicknames and people not in those columns can remain.`);
      else if (scrub.size) notes.push('No name column was chosen, so patient names could not be looked for in the free text. Choose one under "Name columns" if the table has it.');
      if (drop.size) notes.push(`Columns removed: ${[...drop].map((j) => t.cols[j]).join(', ')}.`);
      const maybe = keepJ.filter((j) => j !== jm && /name|address|phone|email|zip|birth|dob|insurance|account|ssn|mrn|record/i.test(t.cols[j])); if (maybe.length) notes.push(`Kept, but the name suggests an identifier: ${maybe.map((j) => t.cols[j]).join(', ')}. Remove them if they identify patients.`);
      if (P.shift && dinfo.size) notes.push('Shifted dates are still full dates (only the day moves). HIPAA Safe Harbor removes every date part except the year, so a file with shifted dates is usually handled as a limited data set or under expert determination. Check which one your IRB expects.'); /* Tool 23 risk note */ notes.push('The key links study IDs back to MRNs: save it separately, store it where your IRB says, and never send it with the data. Text scrubbing catches common patterns only (names after a title or "Patient", emails, phone and long numbers, dates, street addresses, ages over 89); names that are not in a chosen name column, and most towns, are missed. Read free text before sharing it.');
      return { table: { cols, rows }, extras,
        report: [RT.tiles([[key.size, 'study IDs'], [drop.size, 'columns removed'], [P.shift ? dinfo.size : 0, 'date columns shifted'], [nNot, 'date cells not shifted'], [blankRows.length, 'rows left out (no ID)'], [scrub.size, 'text columns scrubbed']]), ...notes.map((x) => RT.note(x))],
        log: [`Study ID column replaces "${t.cols[jm]}". ${P.shift ? `Dates shifted by a random whole number of days per patient between -${mx} and ${mx} (never 0).` : 'Dates not shifted.'}`] };
    },
  });
  RT.tool({
    id: 'search', group: 'setup', name: 'Search builder', icon: 'book',
    desc: 'Turns your concepts into search strings for PubMed, Embase and Scopus, with subject headings (MeSH and Emtree) for common neurology terms plus your synonyms.',
    inputs: [],
    params: [{ key: 'concepts', label: 'Concepts (joined with AND); terms inside each are joined with OR', type: 'list', def: [{ name: 'cerebral amyloid angiopathy', terms: '' }, { name: 'anticoagulants', terms: '' }, { name: 'intracerebral hemorrhage', terms: '' }], fields: [{ key: 'name', label: 'Concept', type: 'text' }, { key: 'terms', label: 'Extra synonyms, comma-separated', type: 'text' }, { key: 'mesh', label: 'Your MeSH heading (optional)', type: 'text' }, { key: 'emtree', label: 'Your Emtree heading (optional)', type: 'text' }] },
      { key: 'humans', label: 'Humans only', type: 'bool', def: false }, { key: 'english', label: 'English only', type: 'bool', def: false },
      { key: 'from', label: 'From year', type: 'num' }, { key: 'to', label: 'To year', type: 'num' },
      { key: 'design', label: 'Study design filter', type: 'select', def: 'none', options: [['none', 'None'], ['obs', 'Observational studies'], ['rct', 'Randomized trials']] },
      { key: 'broad', label: 'Also search built-in two-letter abbreviations and broad words (AD, AF, frequency…)', type: 'bool', def: false }],
    run(I, P) {
      const rows = [], pm = [], em = [], sc = [], loose = [], skipped = new Set(), apos = new Set(), checkH = new Set();
      // Tool 24 B5
      if (P.from && P.to && +P.from > +P.to) throw new Error(`The start year (${P.from}) is after the end year (${P.to}).`);
      // Tool 24 B6 (Q2): two-letter abbreviations and very broad words from the built-in list are left out unless asked
      const BROAD = new Set(['association*', 'frequency', 'proportion', 'predictor*']);
      const keepBuiltin = (x) => P.broad || !(/^[A-Z]{1,2}$/.test(x) || BROAD.has(x.toLowerCase())) || (skipped.add(x), false);
      // Tool 24 B1 (Q1): a heading is used for an exact concept name, or when its whole words appear in the concept; never for a fragment
      const wordsIn = (key, nm) => key.length >= 4 && new RegExp(`(^|[^a-z0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(nm);
      const RISKY = new Set(['Hemosiderosis', 'Tryptamines', 'Cerebral Cortex']);
      const tq = (s) => { s = s.trim(); return /\s/.test(s) && !/^".*"$/.test(s) ? `"${s}"` : s; };
      for (const c of P.concepts || []) {
        const name = RT.str(c.name).trim(); if (!name) continue; const nl = name.toLowerCase(); const exact = Object.keys(REF.MESH).find((x) => x === nl);
        const k = exact || Object.keys(REF.MESH).filter((x) => wordsIn(x, nl)).sort((a, b) => b.length - a.length)[0]; const myM = RT.str(c.mesh).trim().replace(/^"|"?(\[mesh.*\])?$/gi, ''), myE = RT.str(c.emtree).trim().replace(/^'|'?(\/exp)?$/gi, '').replace(/'/g, ''); if (k && !exact && !(myM && myE)) loose.push(`"${name}" got the heading for "${k}"`);
        const ref0 = k ? REF.MESH[k] : null, ref = myM || myE ? [myM || (ref0 ? ref0[0] : ''), myE || (ref0 ? ref0[1] : ''), ref0 ? ref0[2] : ''] : ref0; if (ref && RISKY.has(ref[0])) checkH.add(`${ref[0]} (for "${name}")`);
        const syn = [...new Set([name, ...(ref ? ref[2].split(',').map((x) => x.trim()).filter(keepBuiltin) : []), ...RT.str(c.terms).split(',')].map((x) => x.trim()).filter(Boolean))];
        const p = [ref && ref[0] ? `"${ref[0]}"[Mesh]` : '', ...syn.map((s) => `${tq(s)}[tiab]`)].filter(Boolean);
        // Tool 24 B3: Embase phrases are in single quotes, so an apostrophe inside one is removed ("Alzheimer's disease" -> 'Alzheimer disease')
        const emT = (s0) => { let x = s0; if (/'/.test(x)) { apos.add(s0); x = x.replace(/'s\b/g, '').replace(/'/g, ''); } return tq(x).replace(/"/g, "'"); };
        const e = [ref && ref[1] ? `'${ref[1]}'/exp` : '', ...syn.map((s) => `${emT(s)}:ti,ab,kw`)].filter(Boolean);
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
        report: [RT.copyBlock('PubMed', PM), RT.copyBlock('Embase (embase.com)', EM), RT.copyBlock('Scopus', SC),
          ...(loose.length ? [RT.note(`Not an exact match to the built-in list, so check these headings: ${loose.join('; ')}.`)] : []),
          ...(checkH.size ? [RT.note(`Headings that may be broader or narrower than the concept, worth checking in the MeSH browser: ${[...checkH].join(', ')}.`)] : []),
          ...(skipped.size ? [RT.note(`Left out of the text words (short or very broad, they make the search much larger): ${[...skipped].join(', ')}. Turn on "Also search … abbreviations and broad words" or type them as extra synonyms to include them.`)] : []),
          ...(apos.size ? [RT.note(`Embase: the apostrophe was taken out of ${[...apos].map((x) => `"${x}"`).join(', ')}, because Embase phrases sit in single quotes.`)] : []),
          ...((P.humans || D) ? [RT.note(`The Scopus string has no ${[P.humans ? 'humans-only limit' : '', D ? 'study design filter' : ''].filter(Boolean).join(' and ')}, so it is a wider search than the PubMed and Embase strings. ${D ? 'The design filters are short versions, not a validated filter such as the Cochrane highly sensitive search strategy.' : ''}`.trim())] : []),
          RT.note('The built-in heading list covers about 40 common neurology and research terms; for others, type your own MeSH and Emtree headings. Check every heading in the MeSH and Emtree browsers, and have a librarian review the strategy for a systematic review (PRESS checklist).')] };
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
    // two groups that should add up to everyone ("45 men, 50 women" of "100 patients"). A Check: some people may be unrecorded
    { const N = '(\\d[\\d,]*)', P0 = '\\s*(?:\\(\\s*\\d+(?:\\.\\d+)?\\s*%\\s*\\)\\s*)?', num = (x) => +x.replace(/,/g, ''), tot = [...T.matchAll(/(?<![\d.,])(\d[\d,]*)\s+(?:[a-z-]+\s+){0,2}?(?:patients|participants|subjects|individuals|adults|people|children)\b/gi)].map((x) => ({ v: num(x[1]), at: x.index })).concat([...T.matchAll(/\b[nN]\s*=\s*(\d[\d,]*)/g)].map((x) => ({ v: num(x[1]), at: x.index })));
      for (const [a, b] of [['(?:men|males?)', '(?:women|females?)'], ['boys', 'girls'], ['cases', 'controls'], ['treated', 'untreated'], ['exposed', 'unexposed']]) for (const [x, y] of [[a, b], [b, a]]) {
        const re = new RegExp(`(?<![\\d.,])${N}${P0}(?:were\\s+|patients\\s+)?${x}\\b[^.;\\d]{0,40}?(?<![\\d.,])${N}${P0}(?:were\\s+|patients\\s+)?${y}\\b`, 'gi'); let q;
        while ((q = re.exec(T))) { const sum = num(q[1]) + num(q[2]), near = tot.filter((z) => z.at < q.index && z.v !== num(q[1]) && z.v !== num(q[2])); if (!near.length || new RegExp(`(?<![\\d.,])${String(sum).replace(/\B(?=(\d{3})+$)/g, ',?')}(?![\\d%]|[.,]\\d)`).test(T)) /* the sum is stated somewhere: it is a subgroup */ continue; const total = near[near.length - 1].v; if (total >= Math.max(num(q[1]), num(q[2]))) out.push(['Group total', 'Check', `${q[1]} + ${q[2]} = ${sum}, not ${total}`, ctx(q.index, q[0].length)]); }
      } }
    // Tool 25 N5: x% (n/N)
    const re1b = /(\d+(?:\.\d+)?)\s*%\s*\(\s*(\d[\d,]*)\s*(?:\/|of)\s*(\d[\d,]*)\s*\)/g;
    while ((m = re1b.exec(T))) { const pc = +m[1], a = +m[2].replace(/,/g, ''), b = +m[3].replace(/,/g, ''); if (!b) continue; const dec = (m[1].split('.')[1] || '').length; const true_ = (a / b) * 100; if (Math.abs(true_ - pc) > 0.5 * 10 ** -dec + 1e-9) out.push(['Percentage', 'Problem', `${a}/${b} is ${RT.fmt(true_, Math.max(1, dec))}%, not ${pc}%`, ctx(m.index, m[0].length)]); if (a > b) out.push(['Percentage', 'Problem', `${a} is larger than ${b}`, ctx(m.index, m[0].length)]); }
    // Tool 25 N1: n (x%) checked against the totals stated as N = ...; a Check, since a subgroup may use another total
    const ns0 = [...new Set([...T.matchAll(/\b[nN]\s*=\s*(\d[\d,]*)/g)].map((x) => +x[1].replace(/,/g, '')).filter((x) => x > 0))];
    if (ns0.length) { const re1c = /(\d[\d,]*)\s*\(\s*(\d+(?:\.\d+)?)\s*%\s*\)/g;
      while ((m = re1c.exec(T))) { const before = T.slice(Math.max(0, m.index - 6), m.index); if (/(\/|\bof)\s*$/.test(before) || /\d[.,]?$/.test(before)) continue; if (/[nN]\s*=\s*$/.test(before) && ns0.includes(+m[1].replace(/,/g, ''))) continue;
        const a = +m[1].replace(/,/g, ''), pc = +m[2]; const dec = (m[2].split('.')[1] || '').length; const fits = (b) => Math.abs((a / b) * 100 - pc) <= 0.5 * 10 ** -dec + 1e-9;
        if (!ns0.some(fits)) { const big = Math.max(...ns0); out.push(['Percentage', 'Check', `${a} is ${RT.fmt((a / big) * 100, Math.max(1, dec))}% of N = ${big}, not ${pc}%${ns0.length > 1 ? ` (no stated N gives ${pc}%: ${ns0.join(', ')})` : ''}; fine if this row uses another total`, ctx(m.index, m[0].length)]); } } }
    // percentages over 100 (Tool 25 N4: not when the words around say it is a change or increase)
    const re2 = /\b(\d+(?:\.\d+)?)\s*%/g; while ((m = re2.exec(T))) if (+m[1] > 100) { const near = T.slice(Math.max(0, m.index - 40), m.index + m[0].length + 25); if (/increas|\brise|\brose|risen|higher|chang|\bmore\b|greater|\bgrow|\bgrew|\bgain|\bup\b|relative|fold|excess|above|over (the )?(baseline|control|previous)/i.test(near)) continue; out.push(['Percentage', 'Problem', `${m[1]}% is over 100`, ctx(m.index, m[0].length)]); }
    // ratio estimates with CI and p
    // Tool 25 N3: OR, HR and RR in capitals only, so the word "or" is not read as an odds ratio
    const re3 = new RegExp(`\\b(a?OR|a?HR|a?RR|IRR|sHR|[Oo]dds [Rr]atio|[Hh]azard [Rr]atio|[Rr]isk [Rr]atio|[Rr]ate [Rr]atio)s?\\b[^0-9]{0,20}?${numRe}[^0-9]{1,40}?${numRe}\\s*(?:-|–|to|,)\\s*${numRe}((?:[^.;]|\\.(?=\\d)){0,60})`, 'g');
    while ((m = re3.exec(TC))) {
      const est = +m[2], lo = +m[3], hi = +m[4]; const tail = m[5] || ''; const where = TC.slice(Math.max(0, m.index - 40), m.index + m[0].length + 20).replace(/\s+/g, ' ').trim();
      if (!(lo <= est && est <= hi)) { out.push(['Confidence interval', 'Problem', `estimate ${est} is outside its CI ${lo} to ${hi}`, where]); continue; }
      if (lo <= 0) { out.push(['Confidence interval', 'Problem', `a ratio cannot have a CI limit of ${lo}`, where]); continue; }
      const mid = Math.exp((Math.log(lo) + Math.log(hi)) / 2); const dec = Math.max((String(m[3]).split('.')[1] || '').length, (String(m[4]).split('.')[1] || '').length);
      if (Math.abs(Math.log(est) - Math.log(mid)) > Math.log(1 + 0.5 * 10 ** -dec / Math.max(lo, 0.01)) + 0.05) out.push(['Confidence interval', 'Check', `${est} is not centred in its CI on the log scale (expected about ${RT.fmt(mid, dec)})`, where]);
      const se = (Math.log(hi) - Math.log(lo)) / (2 * 1.96), z = Math.abs(Math.log(est) / se), pc = 2 * (1 - St.pnorm(z));
      const pm = tail.match(/\bp\s*([<=>≤≥])\s*(0?\.\d+|\d(?:\.\d+)?(?:e-?\d+)?)/i);
      const excl1 = lo > 1 || hi < 1;
      if (pm) { const op = pm[1], pv = +pm[2]; if (excl1 && (op === '<' || op === '≤') && pv > 0 && pc > 3 * pv && pc - pv > 0.002) out.push(['p-value', 'Check', `p ${op} ${pm[2]} but the CI implies p of about ${St.fmtP(pc)}`, where]); /* Tool 25 N2 */ else if (excl1 && (op === '=' && pv > 0.05 || op === '>' && pv >= 0.05)) out.push(['p-value', 'Problem', `the CI excludes 1 but p ${op} ${pm[2]} (from the CI, p ≈ ${St.fmtP(pc)})`, where]); else if (!excl1 && ((op === '<' || op === '≤') && pv <= 0.05 || op === '=' && pv < 0.05)) out.push(['p-value', 'Problem', `the CI includes 1 but p ${op} ${pm[2]} (from the CI, p ≈ ${St.fmtP(pc)})`, where]); else if (op === '=' && pv > 0 && (pc / pv > 3 || pv / pc > 3) && Math.abs(pc - pv) > 0.02) out.push(['p-value', 'Check', `p = ${pm[2]} differs from the p of about ${St.fmtP(pc)} implied by the CI`, where]); }
    }
    // Tool 25 N6: differences and coefficients: the estimate must lie inside its CI (no log-scale test)
    const sn = '(-?\\d+(?:\\.\\d+)?)';
    const re3b = new RegExp(`\\b(MD|SMD|WMD|[Mm]ean [Dd]ifference|[Dd]ifference|[Bb]eta|β|[Cc]oefficient|[Rr]egression coefficient)\\b[^0-9-]{0,20}?${sn}[^0-9-]{1,40}?${sn}(?:\\s+to\\s+|\\s*[,;]\\s*|\\s*–\\s*|\\s+-\\s+)${sn}`, 'g');
    while ((m = re3b.exec(TC))) { const est = +m[2], lo = +m[3], hi = +m[4]; const where = TC.slice(Math.max(0, m.index - 40), m.index + m[0].length + 20).replace(/\s+/g, ' ').trim(); if (lo > hi) out.push(['Confidence interval', 'Problem', `the CI runs the wrong way (${lo} to ${hi})`, where]); else if (!(lo <= est && est <= hi)) out.push(['Confidence interval', 'Problem', `estimate ${est} is outside its CI ${lo} to ${hi}`, where]); }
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
      return { table: RT.table(['Kind', 'Level', 'What', 'Where'], out), report: [RT.tiles([[(by.get('Problem') || []).length, 'problems'], [(by.get('Check') || []).length, 'worth checking'], [(by.get('Style') || []).length, 'style']]), RT.note('Rule-based checks on the text. "Check" items can be fine (for example rounding or a different subgroup); read each one in context. Ratios (OR, HR, RR) are also checked for centring and p-value on the log scale; differences and coefficients only for lying inside their CI.')] };
    },
  });
  RT.checkRefs = (body, refs, opt = {}) => {
    const out = []; const B = RT.str(body), R = RT.str(refs);
    // acronyms
    const defRe = /([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*){0,7})\s*\(\s*([A-Za-z]*[A-Z][A-Za-z0-9-]*[A-Z0-9][A-Za-z0-9-]*s?)\s*\)/g; const defs = new Map(); let m;
    while ((m = defRe.exec(B))) { const ab = m[2].replace(/s$/, ''); const caps = ab.replace(/[^A-Z]/g, ''); const words = m[1].split(/\s+/); const initials = words.map((w) => w[0].toUpperCase()).join(''); if (caps.length >= 2 && initials.includes(caps[0])) { if (!defs.has(ab)) defs.set(ab, m.index); else out.push(['Acronym', 'Check', `${ab} is defined more than once`, B.slice(Math.max(0, m.index - 30), m.index + m[0].length + 10).replace(/\s+/g, ' ')]); } }
    // Tool 26 F4: "ICH (intracerebral hemorrhage)" also defines ICH
    const revRe = /\b([A-Za-z]*[A-Z][A-Za-z0-9-]*[A-Z0-9][A-Za-z0-9-]*)s?\s*\(\s*([a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){1,7})\s*\)/g; const revAt = new Set();
    while ((m = revRe.exec(B))) { const ab = m[1].replace(/s$/, ''); const caps = ab.replace(/[^A-Z]/g, ''); const initials = m[2].split(/\s+/).map((w) => w[0].toUpperCase()).join(''); if (caps.length >= 2 && initials.includes(caps[0]) && initials.includes(caps[caps.length - 1])) { revAt.add(m.index); if (!defs.has(ab)) defs.set(ab, m.index); else if (defs.get(ab) !== m.index) out.push(['Acronym', 'Check', `${ab} is defined more than once`, B.slice(Math.max(0, m.index - 30), m.index + m[0].length + 10).replace(/\s+/g, ' ')]); } }
    const useRe = /\b([A-Za-z]*[A-Z][A-Za-z0-9]*[A-Z][A-Za-z0-9-]*)s?\b/g; const uses = new Map();
    while ((m = useRe.exec(B))) { const w = m[1].replace(/s$/, ''); if (/^[IVXLC]+$/.test(w) || w.length < 2) continue; if (revAt.has(m.index)) continue;
      if (/^[A-Z][a-z]{1,2}[A-Z][a-z]{2,}$/.test(w)) continue; /* Tool 26 F5: surnames such as McDonald, DeLong */ if (B[m.index - 1] === '(' && defs.get(w) != null && B.slice(m.index - 1, m.index + w.length + 2).includes(')')) continue; (uses.get(w) || uses.set(w, []).get(w)).push(m.index); }
    for (const [w, pos] of uses) {
      const d = defs.get(w); const known = REF.KNOWN_ACRONYMS.includes(w) || REF.KNOWN_ACRONYMS.includes(w.replace(/-\d+$/, '')); /* COVID-19 counts as COVID */
      if (d == null) { if (!known) out.push(['Acronym', 'Problem', `${w} is used ${pos.length} time${pos.length > 1 ? 's' : ''} but never defined`, B.slice(Math.max(0, pos[0] - 30), pos[0] + 30).replace(/\s+/g, ' ')]); else out.push(['Acronym', 'Style', `${w} is not defined (common abbreviation; check the journal's list)`, '']); }
      else if (pos[0] < d) out.push(['Acronym', 'Problem', `${w} is used before it is defined`, B.slice(Math.max(0, pos[0] - 30), pos[0] + 30).replace(/\s+/g, ' ')]);
    }
    for (const [w] of defs) { const n = (uses.get(w) || []).length; if (n === 0) out.push(['Acronym', 'Style', `${w} is defined but never used again: spell it out instead`, '']); }
    // references
    const lines = R.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); const list = [];
    // Tool 26 F1: a line is a new reference only when its number follows the one before (gaps up to 10 allowed, so missing numbers are still found);
    // otherwise (for example a wrapped line starting "2021.") it joins the reference above
    let prevN = null; const anyNum = lines.some((l) => /^\[?\d{1,4}[\].)]?\s+/.test(l));
    for (const l of lines) { const mm = l.match(/^\[?(\d{1,4})[\].)]?\s+(.*)$/); const n = mm ? +mm[1] : null; const isNew = mm && (prevN == null ? !list.length || n <= 10 : n > prevN && n - prevN <= 10 || n === prevN);
      if (isNew) { list.push({ n, text: mm[2] }); prevN = n; } else if (list.length && (anyNum || /^(\d|doi|https?:|[a-z(])/i.test(l) && !/^\p{Lu}/u.test(l) || /^(doi|https?:)/i.test(l))) list[list.length - 1].text += ' ' + l; else list.push({ n: null, text: l }); } // author-year lists: one reference per line unless the line continues the one above
    const numbered = list.filter((x) => x.n != null).length > list.length / 2;
    if (list.length) {
      if (numbered) {
        const N = Math.max(...list.map((x) => x.n || 0)); const cites = [];
        // Tool 26 F2: numbers in round brackets count as citations only when the text has no square-bracket citations, and only within the list
        // Tool 26 F3: superscript numbers pasted as text ("risk.1,2") when that style is chosen
        const sq = /\[\d+(?:\s*[-–,]\s*\d+)*\]/.test(B);
        const cre = opt.cite === 'super' ? /(?<=[a-z)\].,;:])(\d{1,3}(?:[,–-]\d{1,3})*)(?=\s|$|[.,;:)])/g : sq ? /\[(\d+(?:\s*[-–,]\s*\d+)*)\]/g : /(?<![\w.])\((\d+(?:\s*[-–,]\s*\d+)*)\)/g;
        let parenSkipped = 0;
        while ((m = cre.exec(B))) { const s = m[1]; const got = []; for (const part of s.split(',')) { const r = part.split(/[-–]/).map((x) => +x.trim()); if (r.length === 2 && r[1] >= r[0] && r[1] <= Math.max(N, r[0])) for (let k = r[0]; k <= r[1]; k++) got.push(k); /* Tool 26 F6: ranges of any length within the list */ else if (r.length === 2) got.push(r[0], r[1]); else if (!isNaN(r[0])) got.push(r[0]); }
          if (!sq && opt.cite !== 'super' && got.some((k) => k > N || k < 1)) { parenSkipped++; continue; } cites.push(...got); }
        if (parenSkipped) out.push(['Reference', 'Check', `${parenSkipped} number${parenSkipped > 1 ? 's' : ''} in round brackets ${parenSkipped > 1 ? 'are' : 'is'} beyond the list, so ${parenSkipped > 1 ? 'they were' : 'it was'} read as counts, not citations`, '']);
        const citedSet = new Set(cites);
        for (const c of citedSet) if (c > N || c < 1) out.push(['Reference', 'Problem', `[${c}] is cited but the list has ${N} references`, '']);
        for (const x of list) if (x.n && !citedSet.has(x.n)) out.push(['Reference', 'Problem', `reference ${x.n} is in the list but never cited`, x.text.slice(0, 90)]);
        const order = []; for (const c of cites) if (!order.includes(c)) order.push(c); const bad = order.findIndex((c, i) => c !== i + 1);
        if (bad >= 0 && order.length) out.push(['Reference', 'Check', `citations are not in order of first appearance: reference ${order[bad]} appears where ${bad + 1} was expected (Vancouver style needs first-appearance order)`, '']);
        for (let k = 1; k <= N; k++) if (!list.some((x) => x.n === k)) out.push(['Reference', 'Problem', `number ${k} is missing from the list`, '']);
      } else {
        // Tool 26 F7: "In 2019" is not a citation; names with accents (Müller) are read
        const NOTNAME = new Set(['in', 'since', 'from', 'by', 'until', 'after', 'before', 'during', 'between', 'of', 'the', 'through', 'to', 'and', 'or', 'as', 'at', 'on', 'for', 'year', 'years', 'early', 'late', 'mid', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'spring', 'summer', 'autumn', 'fall', 'winter', 'version', 'guideline', 'guidelines']);
        const cites = [...B.matchAll(/(\p{Lu}[\p{L}'-]+)(?:\s+et al\.?|\s+(?:and|&)\s+\p{Lu}[\p{L}'-]+)?,?\s*\(?((?:19|20)\d{2})[a-z]?\)?/gu)].filter((x) => !NOTNAME.has(x[1].toLowerCase())).map((x) => [x[1].toLowerCase(), x[2]]);
        const keyOf = (txt) => { const a = (txt.match(/^(\p{Lu}[\p{L}'-]+)/u) || [])[1]; const y = (txt.match(/\b((?:19|20)\d{2})\b/) || [])[1]; return a && y ? `${a.toLowerCase()} ${y}` : null; };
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
    params: [{ key: 'body', label: 'Manuscript text (without the reference list)', type: 'textarea', def: '', rows: 10 }, { key: 'refs', label: 'Reference list', type: 'textarea', def: '', rows: 8, help: 'Numbered (1. Smith J...) or author-year lists both work.' },
      { key: 'cite', label: 'Numbered citations are written as', type: 'select', def: 'brackets', options: [['brackets', 'Numbers in brackets: [1] or (1)'], ['super', 'Superscript numbers pasted as text (risk.1,2)']] }],
    run(I, P) {
      if (!RT.str(P.body).trim()) throw new Error('Paste the manuscript text first.');
      const { out, nRefs, nAcr } = RT.checkRefs(P.body, P.refs, { cite: P.cite }); const by = RT.groupBy(out, (x) => x[1]);
      return { table: RT.table(['Kind', 'Level', 'What', 'Where'], out), report: [RT.tiles([[nAcr, 'acronyms defined'], [nRefs, 'references in the list'], [(by.get('Problem') || []).length, 'problems'], [(by.get('Check') || []).length + (by.get('Style') || []).length, 'to check']]), RT.note('This page works offline, so it cannot look DOIs up or check retraction databases. Run the final list through your reference manager\'s retraction alerts (Zotero and EndNote have them) or Retraction Watch.')] };
    },
  });
  // Figure data check: the figure engine reads a table through this reader, so figures and tools agree on what is missing, a number, a date or an ID.
  RT.figReader = {
    isMissing: (v) => RT.blank(v) || (typeof v === 'number' && isNaN(v)) || (typeof v === 'string' && /^(\.|na|n\/a|nan|null)$/i.test(v.trim())),
    toNumber: RT.num, isId: RT.isIdCol, hasTime: (v) => RT.hasTime(v), isDateColumn: (vals) => RT.isDateCol({ rows: vals.map((v) => [v]) }, 0),
  };
  RT.natSort = (a) => [...a].sort((x, y) => String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' }));
  // what to look at before plotting: text left out of a number column, "Unknown" levels, repeated IDs, unreadable dates
  RT.figFlags = (t, ref) => (ref.columns || []).map((c) => {
    const j = t.cols.indexOf(c.name); if (j < 0) return ''; const vals = t.rows.map((r) => r[j]).filter((v) => !RT.figReader.isMissing(v)), f = [];
    if (c.repeats) f.push('IDs repeat: more than one row per patient, so count patients, not rows');
    if (c.nNonNumeric) { const m = new Map(); vals.filter((v) => RT.num(v) == null).forEach((v) => { const k = RT.str(v).trim(); m.set(k, (m.get(k) || 0) + 1); }); f.push(`text left out of the numbers: ${RT.listCounts([...m])}`); }
    if (c.role === 'date') { const bad = vals.filter((v) => !RT.dateText(v)); if (bad.length) f.push(`${bad.length} entr${bad.length > 1 ? 'ies are' : 'y is'} not a readable date (${[...new Set(bad.map((v) => `"${RT.str(v).trim()}"`))].slice(0, 4).join(', ')})`); }
    const unk = (c.levels || []).filter((l) => /^(unknown|unk|not recorded|not known|missing|declined)$/i.test(String(l).trim())); if (unk.length) f.push(`level${unk.length > 1 ? 's' : ''} ${unk.map((l) => `"${l}"`).join(', ')} ${unk.length > 1 ? 'are' : 'is'} kept as a category`);
    if (c.role === 'categorical' && c.levels.length > 30) f.push(`${c.levels.length} different values: probably free text, not a category`);
    return f.join('; ');
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = RT;
})(typeof window !== 'undefined' ? window : globalThis);
