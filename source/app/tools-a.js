/* Tools: lab data, combine and compare, cohort and follow-up, clean and recode. */
(function (root) {
  const RT = root.RT || require('./core.js');
  const REF = root.RTRef || require('./refdata.js');
  const St = root.RTStats || require('./stats.js');
  const E = RT.E;
  const { esc } = RT;
  const MRN = /^(mrn|patient.?(id|number|no)|pat.?id|clinic.?(no|number)|record.?id|subject.?id|study.?id|id)$/i;
  const MRN2 = /mrn|patient|subject|record/i;
  const mrnP = (of, label) => ({ key: of === 'other' ? 'mrn2' : 'mrn', label: label || 'Patient ID (MRN)', type: 'col', of, guess: MRN, need: true });
  const guessMrn = (t) => RT.guessCol(t.cols, MRN) || RT.guessCol(t.cols, MRN2);

  /* ================= Lab data ================= */
  const LABP = (of = 'main') => [
    { key: 'lmrn', label: 'Patient ID (MRN)', type: 'col', of, guess: /mrn|patient|subject/i, need: true },
    { key: 'llab', label: 'Lab name', type: 'col', of, guess: /lab|test|component|analyte|name/i, not: /date|unit|range|value/i, help: 'Leave empty if the file holds one lab only.' },
    { key: 'lval', label: 'Result value', type: 'col', of, guess: /value|result|^num/i, not: /date|unit|range|name/i, need: true },
    { key: 'lunit', label: 'Unit', type: 'col', of, guess: /unit/i },
    { key: 'lrange', label: 'Normal range', type: 'col', of, guess: /range|ref/i },
    { key: 'ldate', label: 'Result date', type: 'col', of, guess: /date|time|collect|drawn/i, need: true },
  ];
  const labRun = (t, P, extra) => {
    const map = { mrn: RT.ci(t, P.lmrn), lab: RT.ci(t, P.llab), value: RT.ci(t, P.lval), unit: RT.ci(t, P.lunit), range: RT.ci(t, P.lrange), date: RT.ci(t, P.ldate) };
    return E.run({ labRows: [t.cols, ...t.rows], labHeader: 0, labMap: map, singleLabName: 'Lab', dateOrder: RT.dateOrder, plausibility: P.plaus !== false, censored: P.cens || 'keep', random: Math.random, deid: { on: false }, ...extra });
  };
  const sheetOf = (T, name) => { const s = T.find((x) => x.name === name); return s ? RT.fromAoa([s.head, ...s.rows]) : null; };
  // joins a separate "<" / ">" column back onto the value so the engine reads it (keeps chained Labs steps from losing it)
  const withQual = (t, P) => {
    const qi = RT.ci(t, P.lqual), vi = RT.ci(t, P.lval);
    if (qi < 0 || vi < 0) return t;
    return { cols: t.cols, rows: t.rows.map((r) => { const q = r[qi] == null ? '' : String(r[qi]).trim(); if (!q || !/^[<>≤≥]=?$/.test(q) || r[vi] == null || /^[<>≤≥]/.test(String(r[vi]).trim())) return r; const c = r.slice(); c[vi] = q + String(r[vi]).trim(); return c; }) };
  };
  const labsTool = RT.tool({
    id: 'labs', group: 'lab', name: 'Labs: clean and match', icon: 'drop', nav: false,
    desc: 'Cleans lab results (impossible values, units, values like "<0.2"). Add an anchor date table, or one date for everyone, to keep one value per patient and lab inside the days before and after that you set.',
    inputs: [{ key: 'main', label: 'Lab results (one row per result)' }, { key: 'other', label: 'Anchor dates (optional: MRN and date)', need: false }],
    params: [...LABP(),
      { key: 'lqual', label: 'Qualifier column (< or >)', type: 'col', guess: /^(qualifier|comparator|operator)$/i, help: 'Only if "<" or ">" sits in its own column.' },
      { key: 'plaus', label: 'Use the built-in plausible ranges', type: 'bool', def: true },
      { key: 'cens', label: 'Values like "<0.2"', type: 'select', def: 'keep', options: [['keep', 'Keep the number'], ['half', 'Use half the limit'], ['exclude', 'Leave them out']] },
      { key: 'fixdate', label: 'One anchor date for everyone (if no anchor table)', type: 'date', def: '', ifNoIn: 'other', help: 'For example 2024-01-31. Leave empty to clean only.' },
      { key: 'dup', label: 'Repeats (clean only)', type: 'select', def: 'none', ifNoIn: 'other', options: [['none', 'Keep all'], ['exact', 'Remove exact repeats'], ['day', 'One result per patient, lab and day (first)']] },
      { key: 'amrn', label: 'Anchor table: patient ID', type: 'col', of: 'other', guess: /mrn|patient|subject|id/i, ifIn: 'other' },
      { key: 'adate', label: 'Anchor table: anchor date', type: 'col', of: 'other', guess: /date|index|anchor|start|mri|scan/i, ifIn: 'other' },
      { key: 'before', label: 'Days before', type: 'num', def: 90, ifMatch: true }, { key: 'after', label: 'Days after', type: 'num', def: 90, ifMatch: true },
      { key: 'pick', label: 'Value to keep', type: 'select', def: 'nearest', ifMatch: true, options: [['nearest', 'Nearest to the anchor date'], ['first', 'First in the window'], ['last', 'Last in the window'], ['min', 'Lowest'], ['max', 'Highest'], ['mean', 'Mean'], ['median', 'Median']] },
      { key: 'multi', label: 'More than one anchor date per patient', type: 'select', def: 'first', ifIn: 'other', options: [['first', 'Use the earliest'], ['last', 'Use the latest'], ['each', 'Use every date']] }],
    run(I, P) {
      const t = withQual(I.main, P), A = I.other;
      const fixed = !A && P.fixdate ? E.parseDate(String(P.fixdate), RT.dateOrder) : null;
      if (!A && P.fixdate && !fixed) throw new Error(`"${P.fixdate}" is not a date. Use a date like 2024-01-31.`);
      const win = { before: Math.max(0, +P.before || 0), after: Math.max(0, +P.after || 0), pick: P.pick || 'nearest', prefer: 'before', calendar: true, conflict: 'first' };
      if (!A && !fixed) {
        const res = labRun(t, P, { anchorMode: 'none', dup: { exact: P.dup !== 'none' && !!P.dup, perDay: P.dup === 'day', keep: 'first' } });
        const T = E.tables(res, {});
        const out = sheetOf(T, 'Clean results');
        const left = Object.entries(res.exCounts || {}).sort((x, y) => y[1] - x[1]);
        return {
          table: out, extras: [{ name: 'All rows cleaned', table: sheetOf(T, 'All rows cleaned') }, { name: 'Flagged rows', table: sheetOf(T, 'Flagged rows') }].filter((x) => x.table),
          report: [RT.tiles([[res.recs.length, 'rows read'], [out.rows.length, 'rows kept'], [res.recs.length - out.rows.length, 'rows left out'], [res.labs.length, 'labs']]), left.length ? RT.bars('Rows left out, by reason', left.map(([k, n]) => [k, n])) : RT.note('No rows were left out.')],
          log: res.log,
        };
      }
      let extra;
      if (A) {
        if (!P.amrn) throw new Error('Choose the column for "Anchor table: patient ID".');
        if (!P.adate) throw new Error('Choose the column for "Anchor table: anchor date".');
        extra = { anchorMode: 'sheet', anchorRows: [A.cols, ...A.rows], anchorHeader: 0, anchorMap: { mrn: RT.ci(A, P.amrn), dates: [{ col: RT.ci(A, P.adate), name: P.adate }], label: -1 }, multi: P.multi || 'first', ...win };
      } else extra = { anchorMode: 'fixed', fixedDate: fixed, fixedLabel: 'Fixed date', ...win };
      const res = labRun(t, P, extra);
      const T = E.tables(res, {});
      const out = sheetOf(T, 'One row per patient');
      const miss = res.missing;
      return {
        table: out, extras: ['Matched values', 'Missing data', 'Coverage by lab', 'All rows cleaned'].map((n) => ({ name: n, table: sheetOf(T, n) })).filter((x) => x.table),
        report: [RT.tiles([[out.rows.length, A ? 'rows (patients or anchor dates)' : 'patients'], [res.labs.length, 'labs'], [miss ? RT.round((miss.na / Math.max(1, miss.cells)) * 100, 1) + '%' : '', 'cells missing'], [`${win.before} / ${win.after}`, 'days before / after']]),
          miss ? RT.bars('% missing per lab', miss.per.map((x) => [x.lab, RT.round((x.na / Math.max(1, x.total)) * 100, 1)]), '%') : RT.note('')],
        log: res.log,
      };
    },
  });
  // older saved pipelines used two separate tools; both now open the one Labs tool
  RT.byId.labclean = labsTool; RT.byId.labmatch = labsTool;

  /* ================= Combine and compare ================= */
  RT.tool({
    id: 'merge', group: 'combine', name: 'Sheet merger', icon: 'merge',
    desc: 'Joins two tables by patient ID (or any key columns) and reports who is missing from which table. Handles repeated keys and clashing column names.',
    inputs: [{ key: 'main', label: 'First table' }, { key: 'other', label: 'Second table' }],
    params: [{ key: 'k1', label: 'Key in the first table', type: 'col', guess: MRN, need: true }, { key: 'k2', label: 'Key in the second table', type: 'col', of: 'other', guess: MRN, need: true },
      { key: 'k1b', label: 'Second key in the first table (optional, e.g. date)', type: 'col' }, { key: 'k2b', label: 'Second key in the second table', type: 'col', of: 'other' },
      { key: 'how', label: 'Keep', type: 'select', def: 'left', options: [['left', 'All rows of the first table'], ['inner', 'Only patients in both'], ['outer', 'Everyone in either table']] },
      { key: 'many', label: 'When the second table has several rows per key', type: 'select', def: 'first', options: [['first', 'Use the first row'], ['all', 'Keep all (rows repeat)'], ['count', 'Use the first row and add a count']] }],
    run(I, P) {
      const A = I.main, B = I.other, a1 = RT.ci(A, P.k1), b1 = RT.ci(B, P.k2), a2 = RT.ci(A, P.k1b), b2 = RT.ci(B, P.k2b);
      const key = (r, i, j) => RT.mrn(r[i]) + (j >= 0 ? '|' + RT.str(r[j]).trim().toLowerCase() : '');
      const bmap = RT.groupBy(B.rows, (r) => key(r, b1, b2));
      const bCols = B.cols.map((c, j) => (j === b1 || j === b2 ? null : RT.uniq(c, A.cols)));
      const cols = [...A.cols, ...bCols.filter((c) => c != null)]; if (P.many === 'count') cols.push(RT.uniq('Rows in second table', cols));
      const pick = (r) => r ? B.cols.map((_, j) => (j === b1 || j === b2 ? undefined : r[j])).filter((_, j) => bCols[j] != null) : bCols.filter((c) => c != null).map(() => null);
      const rows = []; const seenB = new Set(); let onlyA = 0, both = 0, multi = 0;
      for (const r of A.rows) {
        const k = key(r, a1, a2), list = bmap.get(k);
        if (list) { seenB.add(k); both++; if (list.length > 1) multi++; }
        else onlyA++;
        if (!list && P.how === 'inner') continue;
        const use = !list ? [null] : P.many === 'all' ? list : [list[0]];
        for (const b of use) { const row = [...r, ...pick(b)]; if (P.many === 'count') row.push(list ? list.length : 0); rows.push(row); }
      }
      const onlyB = [...bmap.keys()].filter((k) => !seenB.has(k));
      if (P.how === 'outer') for (const k of onlyB) { const b = bmap.get(k)[0]; const row = A.cols.map((_, j) => (j === a1 ? b[b1] : j === a2 ? b[b2] : null)); row.push(...pick(b)); if (P.many === 'count') row.push(bmap.get(k).length); rows.push(row); }
      const missT = RT.table(['Key', 'Found in'], [...A.rows.filter((r) => !bmap.has(key(r, a1, a2))).map((r) => [key(r, a1, a2), 'First table only']), ...onlyB.map((k) => [k, 'Second table only'])]);
      return { table: { cols, rows }, extras: [{ name: 'Who is missing where', table: missT }],
        report: [RT.tiles([[both, 'rows matched'], [onlyA, 'first table only'], [onlyB.length, 'keys in second table only'], [multi, 'keys with several rows in the second table']]), multi && P.many === 'first' ? RT.note(`${multi} keys had more than one row in the second table; the first row was used. Change "When the second table has several rows" to keep all.`) : RT.note('')],
        log: [`Joined on ${P.k1}${a2 >= 0 ? ' + ' + P.k1b : ''} = ${P.k2}${b2 >= 0 ? ' + ' + P.k2b : ''} (IDs compared after trimming and removing leading zeros).`, `Kept: ${P.how}.`] };
    },
  });
  RT.tool({
    id: 'diff', group: 'combine', name: 'Version diff', icon: 'diff',
    desc: 'Compares two pulls of the same export and lists every added row, removed row and changed cell.',
    inputs: [{ key: 'main', label: 'New version' }, { key: 'other', label: 'Old version' }],
    params: [{ key: 'keys', label: 'Columns that identify a row', type: 'cols', guess: MRN, help: 'For one row per patient, the MRN. For long data, add the date and lab or code.' }, { key: 'tol', label: 'Ignore number differences smaller than', type: 'num', def: 0 }],
    run(I, P) {
      const N = I.main, O = I.other, keys = P.keys.length ? P.keys : [N.cols[0]];
      const kN = keys.map((k) => RT.ci(N, k)), kO = keys.map((k) => RT.ci(O, k));
      if (kO.some((x) => x < 0)) throw new Error('The old version lacks one of the key columns.');
      const key = (r, ix) => ix.map((i) => RT.lc(r[i])).join(' | ');
      const mO = new Map(), mN = new Map(), dupN = [];
      O.rows.forEach((r) => mO.set(key(r, kO), r)); N.rows.forEach((r) => { const k = key(r, kN); if (mN.has(k)) dupN.push(k); mN.set(k, r); });
      const shared = N.cols.filter((c) => RT.ci(O, c) >= 0 && !keys.includes(c)); const out = []; const perCol = {}; let changedRows = 0;
      for (const [k, r] of mN) {
        const o = mO.get(k); if (!o) { out.push([k, 'Added', '', '', '']); continue; }
        let ch = false;
        for (const c of shared) {
          const a = r[RT.ci(N, c)], b = o[RT.ci(O, c)]; const na = RT.num(a), nb = RT.num(b);
          const same = na != null && nb != null ? Math.abs(na - nb) <= (+P.tol || 0) : RT.str(a).trim() === RT.str(b).trim();
          if (!same) { ch = true; out.push([k, 'Changed', c, RT.str(b), RT.str(a)]); perCol[c] = (perCol[c] || 0) + 1; }
        }
        if (ch) changedRows++;
      }
      for (const k of mO.keys()) if (!mN.has(k)) out.push([k, 'Removed', '', '', '']);
      const added = out.filter((x) => x[1] === 'Added').length, removed = out.filter((x) => x[1] === 'Removed').length;
      const newCols = N.cols.filter((c) => RT.ci(O, c) < 0), goneCols = O.cols.filter((c) => RT.ci(N, c) < 0);
      return { table: RT.table(['Row key', 'Change', 'Column', 'Old value', 'New value'], out),
        report: [RT.tiles([[added, 'rows added'], [removed, 'rows removed'], [changedRows, 'rows changed'], [Object.values(perCol).reduce((a, b) => a + b, 0), 'cells changed']]),
          Object.keys(perCol).length ? RT.bars('Changed cells per column', Object.entries(perCol).sort((a, b) => b[1] - a[1])) : RT.note('No cell changed in rows found in both versions.'),
          RT.note([newCols.length ? `New columns: ${newCols.join(', ')}.` : '', goneCols.length ? `Columns no longer there: ${goneCols.join(', ')}.` : '', dupN.length ? `${dupN.length} keys repeat in the new version; add a key column so each row is unique.` : ''].filter(Boolean).join(' '))] };
    },
  });
  RT.tool({
    id: 'tvsplit', group: 'combine', name: 'Time-varying splitter', icon: 'split',
    desc: 'Splits each patient\'s follow-up into periods with and without an exposure (start, stop, exposed, event), ready for a Cox model with a time-varying exposure.',
    inputs: [{ key: 'main', label: 'Cohort (one row per patient)' }, { key: 'other', label: 'Exposure periods (MRN, start, stop)' }],
    params: [{ key: 'mrn', label: 'Cohort: patient ID', type: 'col', guess: MRN, need: true }, { key: 'start', label: 'Cohort: follow-up start (index date)', type: 'col', guess: /index|start|baseline|anchor/i, need: true },
      { key: 'end', label: 'Cohort: follow-up end date', type: 'col', guess: /end|last|censor|exit/i, need: true }, { key: 'ev', label: 'Cohort: event (1/0 or Yes/No)', type: 'col', guess: /^event|outcome|status/i, need: true },
      { key: 'mrn2', label: 'Exposure: patient ID', type: 'col', of: 'other', guess: MRN, need: true }, { key: 'xs', label: 'Exposure: start date', type: 'col', of: 'other', guess: /start|begin|from/i, need: true }, { key: 'xe', label: 'Exposure: stop date (blank = still on)', type: 'col', of: 'other', guess: /stop|end|to\b/i },
      { key: 'keep', label: 'Copy the other cohort columns to every period', type: 'bool', def: true }],
    run(I, P) {
      const C = I.main, X = I.other, cm = RT.ci(C, P.mrn), cs = RT.ci(C, P.start), ce = RT.ci(C, P.end), cv = RT.ci(C, P.ev);
      const per = RT.groupBy(X.rows, (r) => RT.mrn(r[RT.ci(X, P.mrn2)]));
      const xs = RT.ci(X, P.xs), xe = RT.ci(X, P.xe);
      const other = P.keep ? C.cols.map((c, j) => j).filter((j) => ![cm, cs, ce, cv].includes(j)) : [];
      const rows = []; let skipped = 0, nExp = 0;
      for (const r of C.rows) {
        const s = RT.date(r[cs]), e = RT.date(r[ce]); if (s == null || e == null || e <= s) { skipped++; continue; }
        const T = RT.days(s, e), ev = RT.truthy(r[cv]) === true || RT.num(r[cv]) === 1 ? 1 : 0;
        const ivs = (per.get(RT.mrn(r[cm])) || []).map((x) => { const a = RT.date(x[xs]); const b = xe >= 0 ? RT.date(x[xe]) : null; return a == null ? null : [Math.max(0, RT.days(s, a)), b == null ? T : Math.min(T, RT.days(s, b))]; }).filter((v) => v && v[1] > v[0]).sort((a, b) => a[0] - b[0]);
        const merged = []; for (const v of ivs) { const l = merged[merged.length - 1]; if (l && v[0] <= l[1]) l[1] = Math.max(l[1], v[1]); else merged.push([...v]); }
        if (merged.length) nExp++;
        const cuts = [0]; for (const [a, b] of merged) cuts.push(a, b); cuts.push(T);
        const pts = [...new Set(cuts)].filter((x) => x >= 0 && x <= T).sort((a, b) => a - b);
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k], b = pts[k + 1]; const on = merged.some(([x, y]) => a >= x && b <= y) ? 1 : 0;
          rows.push([r[cm], a, b, on, b === T ? ev : 0, ...other.map((j) => r[j])]);
        }
      }
      return { table: RT.table(['MRN', 'Start (days)', 'Stop (days)', 'Exposed', 'Event', ...other.map((j) => C.cols[j])], rows),
        report: [RT.tiles([[C.rows.length - skipped, 'patients'], [rows.length, 'periods'], [nExp, 'patients ever exposed'], [skipped, 'skipped (dates missing or end before start)']]), RT.note('Times are days from the follow-up start. Overlapping exposure periods were merged. In R: coxph(Surv(start, stop, event) ~ exposed, data = ...).')] };
    },
  });

  /* ================= Cohort and follow-up ================= */
  RT.tool({
    id: 'index', group: 'cohort', name: 'Index event finder', icon: 'flag',
    desc: 'Finds each patient\'s first (or last) qualifying event, like the first stroke code or the first DOAC fill, optionally requiring two events within a set number of days. The result can be the anchor date for the next step.',
    inputs: [{ key: 'main', label: 'Events (diagnoses, orders, fills...)' }],
    params: [{ key: 'mrn', label: 'Patient ID', type: 'col', guess: MRN, need: true }, { key: 'date', label: 'Event date', type: 'col', guess: /date|time/i, need: true },
      { key: 'what', label: 'Column to match', type: 'col', guess: /code|icd|dx|diag|drug|med|name|desc/i, need: true },
      { key: 'how', label: 'Match by', type: 'select', def: 'code', options: [['code', 'Code starts with (ICD, ATC...)'], ['text', 'Text contains'], ['regex', 'Pattern (regular expression)']] },
      { key: 'terms', label: 'Codes or words, one per line or comma-separated', type: 'textarea', def: 'I63\nI61\nI60', help: 'Codes: I63 matches I63.0, I63.512... Ranges like I60-I69 work.' },
      { key: 'which', label: 'Use', type: 'select', def: 'first', options: [['first', 'The first qualifying date'], ['last', 'The last qualifying date']] },
      { key: 'minN', label: 'Events needed', type: 'num', def: 1, help: 'For example 2 outpatient codes to confirm a diagnosis.' }, { key: 'within', label: '...within this many days', type: 'num', def: 365 },
      { key: 'from', label: 'Only events on or after', type: 'date' }, { key: 'to', label: 'Only events on or before', type: 'date' }],
    run(I, P) {
      const t = I.main, im = RT.ci(t, P.mrn), id = RT.ci(t, P.date), iw = RT.ci(t, P.what);
      const terms = P.how === 'code' ? RT.codeList(P.terms) : RT.lines(String(P.terms).replace(/,/g, '\n'));
      if (!terms.length) throw new Error('Type at least one code or word.');
      const res = P.how === 'regex' ? terms.map((x) => new RegExp(x, 'i')) : null;
      const hit = (v) => (P.how === 'code' ? RT.codeHit(v, terms) : P.how === 'text' ? terms.some((x) => RT.lc(v).includes(x.toLowerCase())) : res.some((re) => re.test(RT.str(v))));
      const lo = RT.date(P.from), hi = RT.date(P.to); let badDate = 0;
      const ev = t.rows.filter((r) => hit(r[iw])).map((r) => ({ m: RT.mrn(r[im]), d: RT.date(r[id]), w: RT.str(r[iw]) })).filter((x) => { if (x.d == null) { badDate++; return false; } return (lo == null || x.d >= lo) && (hi == null || x.d <= hi + RT.DAY - 1); });
      const rows = []; const N = Math.max(1, +P.minN || 1), W = +P.within || 0;
      for (const [m, list] of RT.groupBy(ev, (x) => x.m)) {
        if (!m) continue; list.sort((a, b) => a.d - b.d);
        let pickI = -1;
        if (N === 1) pickI = P.which === 'last' ? list.length - 1 : 0;
        else { const ok = []; for (let i = 0; i + N - 1 < list.length; i++) if (RT.days(list[i].d, list[i + N - 1].d) <= W) ok.push(i); if (ok.length) pickI = P.which === 'last' ? ok[ok.length - 1] : ok[0]; }
        if (pickI < 0) continue;
        rows.push([m, RT.iso(list[pickI].d), list[pickI].w, list.length, RT.iso(list[0].d), RT.iso(list[list.length - 1].d)]);
      }
      const allM = new Set(t.rows.map((r) => RT.mrn(r[im])).filter(Boolean));
      return { table: RT.table(['MRN', 'Index date', 'Matched on', 'Qualifying events', 'First qualifying', 'Last qualifying'], rows),
        report: [RT.tiles([[allM.size, 'patients in the table'], [rows.length, 'with an index date'], [ev.length, 'matching events'], [badDate, 'matches with no usable date']]), RT.note(N > 1 ? `Index = the first of ${N} qualifying events within ${W} days.` : '')] };
    },
  });
  RT.tool({
    id: 'exposure', group: 'cohort', name: 'Exposure windows', icon: 'pill',
    desc: 'Says whether each patient was on a drug at the anchor date, or at any time in a look-back window before it, with days since start and since stop.',
    inputs: [{ key: 'main', label: 'Patients with anchor dates' }, { key: 'other', label: 'Medications (MRN, drug, start, stop)' }],
    params: [{ key: 'mrn', label: 'Patients: ID', type: 'col', guess: MRN, need: true }, { key: 'anchor', label: 'Patients: anchor date', type: 'col', guess: /index|anchor|date|start|mri|scan/i, need: true },
      { key: 'mrn2', label: 'Medications: ID', type: 'col', of: 'other', guess: MRN, need: true }, { key: 'drug', label: 'Medications: drug name', type: 'col', of: 'other', guess: /drug|med|name|generic/i, need: true },
      { key: 'xs', label: 'Medications: start date', type: 'col', of: 'other', guess: /start|begin|order|fill|disp/i, need: true }, { key: 'xe', label: 'Medications: stop date', type: 'col', of: 'other', guess: /stop|end|discontinu/i },
      { key: 'supply', label: 'Medications: days supply (if no stop date)', type: 'col', of: 'other', guess: /supply|days/i },
      { key: 'filter', label: 'Drugs to look for (blank = all), one per line', type: 'textarea', def: 'apixaban\nrivaroxaban\ndabigatran\nedoxaban\nwarfarin', help: 'Brand names are matched too (Eliquis = apixaban).' },
      { key: 'by', label: 'Columns', type: 'select', def: 'class', options: [['any', 'One: any of these drugs'], ['class', 'One per drug class'], ['drug', 'One per drug']] },
      { key: 'look', label: 'Look-back window (days before anchor)', type: 'num', def: 90 }, { key: 'grace', label: 'Grace days after a stop date', type: 'num', def: 0 },
      { key: 'nostop', label: 'No stop date and no supply', type: 'select', def: 'ongoing', options: [['ongoing', 'Treat as still on'], ['30', 'Assume 30 days'], ['90', 'Assume 90 days']] }],
    run(I, P) {
      const A = I.main, M = I.other, norm = medNormalizer('');
      const want = RT.lines(String(P.filter || '').replace(/,/g, '\n')).map((w) => (norm(w).generic || w).toLowerCase());
      const im = RT.ci(M, P.mrn2), idr = RT.ci(M, P.drug), is = RT.ci(M, P.xs), ie = RT.ci(M, P.xe), isu = RT.ci(M, P.supply);
      const per = new Map(); let unknown = 0;
      for (const r of M.rows) {
        const n = norm(r[idr]); const g = (n.generic || RT.lc(r[idr])).toLowerCase();
        if (want.length && !want.includes(g)) continue;
        const s = RT.date(r[is]); if (s == null) { unknown++; continue; }
        let e = ie >= 0 ? RT.date(r[ie]) : null; const su = isu >= 0 ? RT.num(r[isu]) : null;
        if (e == null && su != null) e = s + su * RT.DAY; if (e == null && P.nostop !== 'ongoing') e = s + +P.nostop * RT.DAY;
        if (e != null) e += (+P.grace || 0) * RT.DAY;
        const lab = P.by === 'any' ? 'Drug' : P.by === 'class' ? n.cls || g : n.generic || g;
        const k = RT.mrn(r[im]); (per.get(k) || per.set(k, []).get(k)).push({ s, e, lab });
      }
      const labs = [...new Set([...per.values()].flat().map((x) => x.lab))].sort();
      const out = RT.copy(A), ia = RT.ci(A, P.anchor), iam = RT.ci(A, P.mrn), L = (+P.look || 0) * RT.DAY;
      const cnt = {};
      for (const lab of labs) {
        const at = [], inLb = [], since = [], sinceStop = [];
        for (const r of A.rows) {
          const a = RT.date(r[ia]); const list = (per.get(RT.mrn(r[iam])) || []).filter((x) => x.lab === lab);
          if (a == null) { at.push(''); inLb.push(''); since.push(''); sinceStop.push(''); continue; }
          const on = list.filter((x) => x.s <= a && (x.e == null || x.e >= a));
          const lb = list.filter((x) => x.s <= a && (x.e == null || x.e >= a - L));
          at.push(on.length ? 'Yes' : 'No'); inLb.push(lb.length ? 'Yes' : 'No');
          const starts = list.filter((x) => x.s <= a).map((x) => x.s); since.push(starts.length ? RT.days(Math.max(...starts), a) : '');
          const stops = list.filter((x) => x.e != null && x.e < a).map((x) => x.e); sinceStop.push(on.length || !stops.length ? '' : RT.days(Math.max(...stops), a));
          if (on.length) cnt[lab] = (cnt[lab] || 0) + 1;
        }
        const nm = P.by === 'any' ? 'Any drug' : lab;
        RT.addCol(out, `${nm} at anchor`, at); RT.addCol(out, `${nm} in ${P.look} days before`, inLb); RT.addCol(out, `${nm} days since last start`, since); RT.addCol(out, `${nm} days since stop`, sinceStop);
      }
      return { table: out, report: [labs.length ? RT.bars('Patients on the drug at the anchor date', labs.map((l) => [P.by === 'any' ? 'Any drug' : l, cnt[l] || 0])) : RT.note('No matching drugs were found. Check the drug list and column choices.'), RT.note(unknown ? `${unknown} medication rows had no usable start date and were skipped.` : '')] };
    },
  });
  RT.tool({
    id: 'tte', group: 'cohort', name: 'Time-to-event builder', icon: 'clock',
    desc: 'Builds follow-up time, event (1/0) and censoring date from index, event, death and last-contact dates, with a Kaplan-Meier curve to check it.',
    inputs: [{ key: 'main', label: 'Cohort (one row per patient)' }, { key: 'other', label: 'Events table (optional: MRN, date)', need: false }],
    params: [{ key: 'mrn', label: 'Patient ID', type: 'col', guess: MRN, need: true }, { key: 'start', label: 'Index date (time zero)', type: 'col', guess: /index|anchor|start|baseline/i, need: true },
      { key: 'evd', label: 'Event date column (in the cohort)', type: 'col', guess: /event.?date|outcome.?date|stroke.?date|seizure.?date/i }, { key: 'death', label: 'Death date', type: 'col', guess: /death|died|dod/i },
      { key: 'last', label: 'Last follow-up date', type: 'col', guess: /^last|last.?(follow|contact|visit|seen)|censor|follow.?up.?date/i },
      { key: 'emrn', label: 'Events table: ID', type: 'col', of: 'other', guess: MRN }, { key: 'edate', label: 'Events table: date', type: 'col', of: 'other', guess: /date/i },
      { key: 'admin', label: 'Study end date (administrative censoring)', type: 'date' }, { key: 'maxd', label: 'Maximum follow-up (days, blank = none)', type: 'num' },
      { key: 'death2', label: 'Death', type: 'select', def: 'censor', options: [['censor', 'Censors follow-up (event = 0)'], ['compete', 'Competing event (event = 2)'], ['event', 'Counts as the event']] },
      { key: 'unit', label: 'Time unit', type: 'select', def: 'days', options: [['days', 'Days'], ['months', 'Months'], ['years', 'Years']] },
      { key: 'group', label: 'Curve by group (optional)', type: 'col' }],
    run(I, P) {
      const C = I.main, cm = RT.ci(C, P.mrn), cs = RT.ci(C, P.start), ce = RT.ci(C, P.evd), cd = RT.ci(C, P.death), cl = RT.ci(C, P.last);
      let evMap = null;
      if (I.other && P.emrn && P.edate) { const X = I.other, xm = RT.ci(X, P.emrn), xd = RT.ci(X, P.edate); evMap = RT.groupBy(X.rows.map((r) => [RT.mrn(r[xm]), RT.date(r[xd])]).filter((x) => x[1] != null), (x) => x[0]); }
      const adm = RT.date(P.admin), maxd = RT.num(P.maxd), div = P.unit === 'years' ? 365.25 : P.unit === 'months' ? 30.4375 : 1;
      const out = RT.copy(C); const T = [], Ev = [], End = [], Why = []; let bad = 0, onIdx = 0;
      for (const r of C.rows) {
        const s = RT.date(r[cs]); if (s == null) { T.push(''); Ev.push(''); End.push(''); Why.push('no index date'); bad++; continue; }
        const cand = [];
        let e = ce >= 0 ? RT.date(r[ce]) : null;
        if (evMap) { const l = (evMap.get(RT.mrn(r[cm])) || []).map((x) => x[1]).filter((d) => d > s).sort((a, b) => a - b); if (l.length && (e == null || l[0] < e)) e = l[0]; }
        if (e != null && RT.days(s, e) <= 0) { onIdx++; e = null; }
        if (e != null) cand.push([e, 1, 'event']);
        const d = cd >= 0 ? RT.date(r[cd]) : null; if (d != null && d > s) cand.push([d, P.death2 === 'compete' ? 2 : P.death2 === 'event' ? 1 : 0, 'death']);
        const l = cl >= 0 ? RT.date(r[cl]) : null; if (l != null) cand.push([l, 0, 'last follow-up']);
        if (adm != null) cand.push([adm, 0, 'study end']);
        if (maxd != null) cand.push([s + maxd * RT.DAY, 0, 'maximum follow-up']);
        if (!cand.length) { T.push(''); Ev.push(''); End.push(''); Why.push('no end date'); bad++; continue; }
        cand.sort((a, b) => a[0] - b[0] || b[1] - a[1]); const [end, evv, why] = cand[0];
        const t = RT.days(s, end); if (t < 0) { T.push(''); Ev.push(''); End.push(''); Why.push('end before index'); bad++; continue; }
        T.push(RT.round(t / div, 3)); Ev.push(evv); End.push(RT.iso(end)); Why.push(why);
      }
      RT.addCol(out, `Time (${P.unit})`, T); RT.addCol(out, 'Event', Ev); RT.addCol(out, 'End date', End); RT.addCol(out, 'End reason', Why);
      const ok = T.map((t, i) => [t, Ev[i], i]).filter((x) => x[0] !== '');
      const nEv = ok.filter((x) => x[1] === 1).length, py = St.sum(ok.map((x) => (x[0] * div) / 365.25));
      const gi = RT.ci(C, P.group); const groups = gi >= 0 ? RT.groupBy(ok, (x) => RT.str(C.rows[x[2]][gi]) || '(blank)') : new Map([['All patients', ok]]);
      const curves = [...groups].slice(0, 6).map(([g, l]) => ({ name: g, steps: St.km(l.map((x) => x[0]), l.map((x) => (x[1] === 1 ? 1 : 0))) }));
      return { table: out, report: [RT.tiles([[ok.length, 'patients with follow-up'], [nEv, 'events'], [RT.round(St.median(ok.map((x) => x[0])), 1), `median follow-up (${P.unit})`], [py ? RT.round((nEv / py) * 1000, 1) : '', 'events per 1,000 person-years']]),
        { type: 'km', title: 'Kaplan-Meier: share without the event', curves, unit: P.unit },
        RT.note([bad ? `${bad} patients have no usable time (see End reason).` : '', onIdx ? `${onIdx} events on or before the index date were ignored.` : '', P.death2 === 'compete' ? 'Event = 2 marks death as a competing event; the curve above treats it as censored.' : ''].filter(Boolean).join(' '))] };
    },
  });
  RT.tool({
    id: 'pdc', group: 'cohort', name: 'Medication adherence', icon: 'calendar',
    desc: 'Proportion of days covered (PDC) and medication possession ratio from refill dates and days supply. Overlapping fills are shifted forward.',
    inputs: [{ key: 'main', label: 'Refills (MRN, drug, fill date, days supply)' }],
    params: [{ key: 'mrn', label: 'Patient ID', type: 'col', guess: MRN, need: true }, { key: 'drug', label: 'Drug name (optional)', type: 'col', guess: /drug|med|name/i }, { key: 'date', label: 'Fill date', type: 'col', guess: /fill|disp|date/i, need: true }, { key: 'sup', label: 'Days supply', type: 'col', guess: /supply|days/i, need: true },
      { key: 'by', label: 'Measure per', type: 'select', def: 'class', options: [['all', 'Patient (any drug)'], ['class', 'Patient and drug class'], ['drug', 'Patient and drug']] },
      { key: 'days', label: 'Period length from the first fill (days)', type: 'num', def: 365 }, { key: 'shift', label: 'Shift overlapping fills forward', type: 'bool', def: true }, { key: 'cut', label: 'Adherent at PDC of at least', type: 'num', def: 0.8 }],
    run(I, P) {
      const t = I.main, im = RT.ci(t, P.mrn), idr = RT.ci(t, P.drug), id = RT.ci(t, P.date), isu = RT.ci(t, P.sup), norm = medNormalizer('');
      const recs = t.rows.map((r) => { const n = idr >= 0 ? norm(r[idr]) : {}; return { m: RT.mrn(r[im]), d: RT.date(r[id]), s: RT.num(r[isu]), k: P.by === 'all' || idr < 0 ? 'All' : P.by === 'class' ? n.cls || RT.str(r[idr]) : n.generic || RT.str(r[idr]) }; }).filter((x) => x.m && x.d != null && x.s > 0);
      const rows = []; const L = Math.max(1, +P.days || 365);
      for (const [key, list] of RT.groupBy(recs, (x) => x.m + '|' + x.k)) {
        list.sort((a, b) => a.d - b.d); const start = RT.dayOf(list[0].d), end = start + L * RT.DAY;
        const cov = new Uint8Array(L); let carry = start, supplied = 0;
        for (const f of list) { if (f.d >= end) break; let from = RT.dayOf(f.d); if (P.shift && carry > from) from = carry; supplied += f.s; for (let k = 0; k < f.s; k++) { const day = Math.round((from - start) / RT.DAY) + k; if (day >= 0 && day < L) cov[day] = 1; } carry = from + f.s * RT.DAY; }
        const covered = cov.reduce((a, b) => a + b, 0), pdc = covered / L;
        rows.push([list[0].m, list[0].k, list.filter((f) => f.d < end).length, RT.iso(start), L, covered, RT.round(pdc, 3), RT.round(supplied / L, 3), pdc >= +P.cut ? 'Yes' : 'No']);
      }
      const ad = rows.filter((r) => r[8] === 'Yes').length;
      return { table: RT.table(['MRN', 'Drug or class', 'Fills in period', 'Period start', 'Period days', 'Days covered', 'PDC', 'MPR', 'Adherent'], rows),
        report: [RT.tiles([[rows.length, 'patient-drug periods'], [rows.length ? RT.round((ad / rows.length) * 100, 1) + '%' : '', `adherent (PDC ≥ ${P.cut})`], [rows.length ? RT.round(St.median(rows.map((r) => r[6])), 2) : '', 'median PDC']]), RT.note('PDC caps each day at one supply; MPR is total days supplied divided by period days and can exceed 1. The period starts at the first fill.')] };
    },
  });

  /* ================= Clean and recode ================= */
  const HM = root.RTHarm || require('./harmon.js');
  RT.HARM = HM;
  const HOW = { template: 'Your template', rest: 'Not in template', rule: 'Built-in rule', typo: 'Typo fixed', spelling: 'Same words', multi: 'Several groups', notstated: 'Not stated', blank: 'Made blank', yours: 'Your mapping', unmatched: 'No match', check: 'Check this', rare: 'Rare value', same: 'Kept' };
  RT.HARM_HOW = HOW;
  const KIND_NAME = Object.fromEntries(HM.KIND_LIST.map(([k, l]) => [k, l]));
  const harmTool = RT.tool({
    id: 'harmonize-v1', group: 'clean', name: 'Category harmonizer (earlier version)', icon: 'equal', nav: false, pipe: false,
    desc: 'Works on any column. It reads each column first, then sorts its values into categories using a template: ready-made ones for smoking, race, ethnicity, sex, yes/no and alcohol, or your own. Edit any template (rename, merge, add categories and spellings), build one from a column, save it and reuse it.',
    inputs: [{ key: 'main', label: 'Table' }],
    params: [{ key: 'cols', label: 'Columns (blank = every column that holds categories)', type: 'cols' },
      { key: 'unk', label: 'Unknown, declined, not stated', type: 'select', def: 'cat', options: [['cat', 'Keep as their own category'], ['blank', 'Make them blank']] },
      { key: 'blanks', label: 'Turn NA, N/A, ".", "-" and null into blanks', type: 'bool', def: true },
      { key: 'num9', label: 'Also treat 99, 999, -999, 9999 as missing', type: 'bool', def: false },
      { key: 'unmatched', label: 'Values no rule matched', type: 'select', def: 'keep', options: [['keep', 'Keep them as written (listed for review)'], ['blank', 'Make them blank'], ['Other', 'Call them Other']] },
      { key: 'fuzzy', label: 'Fix typos and group close spellings', type: 'select', def: 'normal', options: [['normal', 'Yes (1 to 2 letters off)'], ['loose', 'Yes, more loosely'], ['off', 'No, exact spelling only (case and spacing still ignored)']] },
      { key: 'raceStd', hide: true, label: 'Race categories', type: 'select', def: '1997', options: [['1997', '1997 federal standard (5 races; Hispanic is an ethnicity)'], ['2024', '2024 federal standard (adds Hispanic or Latino, and Middle Eastern or North African)']] },
      { key: 'multi', hide: true, label: 'Cells naming several races', type: 'select', def: 'more', options: [['more', 'More than one race'], ['list', 'Keep the list, e.g. Asian; White']] },
      { key: 'split', label: 'Also add a yes/no column for each race named', type: 'bool', def: false },
      { key: 'smk', hide: true, label: 'Smoking groups', type: 'select', def: '3', options: [['3', 'Never, Former, Current, Unknown'], ['ever', 'Never, Ever, Unknown']] },
      { key: 'style', label: 'Yes/no and sex columns', type: 'select', def: 'words', options: [['words', 'Words: Yes / No, Female / Male'], ['codes', 'Numbers: Yes = 1, No = 0, Female = 1, Male = 0']] },
      { key: 'case', label: 'Other columns: how to write each group', type: 'select', def: 'keep', options: [['keep', 'As most rows write it'], ['title', 'Title Case'], ['lower', 'lower case'], ['upper', 'UPPER CASE']] },
      { key: 'minn', label: 'Other columns: group values with fewer rows than this as Other (0 = off)', type: 'num', def: 0 },
      { key: 'out', label: 'Write the result', type: 'select', def: 'replace', options: [['replace', 'In place of the column'], ['add', 'As a new column next to it']] },
      { key: 'custom', label: 'Quick replacements, one per line: from = to', type: 'textarea', def: '', help: 'Applies to every chosen column. Use "Column: from = to" for one column. Leave "to" empty to make a value blank. Changes you make in the table under the results are kept too.' },
      { key: 'map', label: 'Your mapping', type: 'list', hide: true, def: [] }, { key: 'kinds', label: 'Column kinds', type: 'obj', hide: true, def: null }, { key: 'tpl', label: 'Templates', type: 'obj', hide: true, def: null },
      // settings of the old Free-text recoder, so its saved pipelines still run
      { key: 'col', type: 'text', hide: true, def: '' }, { key: 'preset', type: 'text', hide: true, def: '' }, { key: 'rules', type: 'text', hide: true, def: '' }, { key: 'other', type: 'text', hide: true, def: '' }, { key: 'name', type: 'text', hide: true, def: '' }, { key: 'missing', type: 'bool', hide: true, def: true }],
    run(I, P) {
      const t = RT.copy(I.main);
      const kinds = { ...(P.kinds || {}) }; const tpls = P.tpl && typeof P.tpl === 'object' ? P.tpl : {};
      let cols = P.cols && P.cols.length ? P.cols.slice() : [];
      let outMode = P.out, unmatched = P.unmatched;
      if (P.col) { // old recoder step
        if (!cols.length) cols = [P.col];
        if (P.preset) kinds[P.col] = P.preset === 'custom' ? 'generic' : P.preset;
        if (P.name) outMode = 'add';
        if (P.other) unmatched = P.other === 'flag' ? 'blank' : P.other;
      }
      const kw = []; for (const line of RT.lines(P.rules)) { const m = line.match(/^([^:=]+)[:=](.*)$/); if (m) kw.push([m[1].trim(), m[2].split(',').map((w) => HM.norm(w)).filter(Boolean)]); }
      // your mapping: rows from the table under the results, then quick replacements
      const maps = new Map(); const mapFor = (c) => { const k = c.toLowerCase(); if (!maps.has(k)) maps.set(k, new Map()); return maps.get(k); };
      for (const r of (Array.isArray(P.map) ? P.map : [])) if (r && r.from != null) mapFor(String(r.col || '*')).set(HM.norm(r.from), r.to == null ? '' : String(r.to));
      for (const l of RT.lines(P.custom)) { const m = l.match(/^(?:([^:=]+):\s*)?(.*?)\s*=\s*(.*)$/); if (m) mapFor(m[1] ? m[1].trim() : '*').set(HM.norm(m[2]), m[3].trim()); }
      const auto = !cols.length;
      if (auto) cols = t.cols.slice();
      const opt = { unk: P.unk, blanks: P.blanks !== false && P.missing !== false, num9: !!P.num9, fuzzy: P.fuzzy || 'normal', raceStd: P.raceStd, multi: P.multi, smk: P.smk, case: P.case === 'keep' ? '' : P.case, minn: +P.minn || 0, kw };
      const results = [], clean = [];
      for (const c of cols) {
        const j = RT.ci(t, c); if (j < 0) continue;
        const um = new Map([...(maps.get('*') || new Map()), ...(maps.get(c.toLowerCase()) || new Map())]);
        const tp = tpls[c] || tpls[t.cols[j]] || null; const chosen = !!(tp || kinds[c]);
        const res = HM.column(c, t.rows.map((r) => r[j]), { ...opt, kind: kinds[c] || 'auto', tpl: tp, map: um });
        if (auto && res.kind === 'skip' && !chosen) continue;
        if (auto && !chosen && res.kind === 'yesno' && res.rows.every((r) => r.raw === '0' || r.raw === '1')) { clean.push(c + ' (coded 1/0)'); continue; } // already coded, keep numbers for analysis
        if (auto && !chosen && !res.profile.changed && !res.profile.unmatched && !res.profile.notStated && !res.profile.blankCodes) { clean.push(c); continue; } // already tidy
        results.push({ col: t.cols[j], j, res });
      }
      const valueRows = [], profRows = [], unRows = [], blocks = [], mapOut = [];
      let changedRows = 0, unmatchedRows = 0, notStated = 0, before = 0, after = 0;
      const addCols = [];
      for (const { col, j, res } of results) {
        const lookup = new Map(res.rows.map((r) => [r.raw, r]));
        const codes = P.style === 'codes' && (res.kind === 'sex' || res.kind === 'yesno');
        const conv = (v) => { if (!codes) return v; if (res.kind === 'yesno') return v === 'Yes' ? 1 : v === 'No' ? 0 : v; return v === 'Female' ? 1 : v === 'Male' ? 0 : v; };
        const vals = t.rows.map((r) => {
          const cell = r[j]; if (cell == null || String(cell).trim() === '') return null;
          const x = lookup.get(RT.str(cell).replace(/\s+/g, ' ').trim()); if (!x) return cell;
          if (x.to === undefined) return unmatched === 'blank' ? null : unmatched === 'Other' ? 'Other' : x.raw;
          return x.to == null ? null : conv(x.to);
        });
        if (outMode === 'add' || P.name) addCols.push([P.name && P.col === col ? P.name : `${col} (harmonized)`, j, vals]); else t.rows.forEach((r, i) => { r[j] = vals[i]; });
        if (P.split && res.kind === 'race') {
          const seen = new Set(); for (const x of res.rows) for (const c of (x.parts && x.parts.length ? x.parts : [x.to])) if (c) seen.add(c);
          const cats = res.cats.filter((x) => seen.has(x) && !/^(More than one|Unknown)/.test(x));
          for (const cat of cats) addCols.push([`${col}: ${cat}`, j, t.rows.map((r, i) => { const x = lookup.get(RT.str(I.main.rows[i][j]).replace(/\s+/g, ' ').trim()); if (!x || x.to == null || x.how === 'notstated') return null; const parts = x.parts && x.parts.length ? x.parts : [x.to]; return parts.includes(cat) ? 'Yes' : 'No'; })]);
        }
        const p = res.profile; before += p.distinctBefore; after += p.distinctAfter; unmatchedRows += p.unmatched; notStated += p.notStated; changedRows += p.changed;
        for (const r of res.rows) {
          if (res.kind === 'skip' && r.how === 'same') continue;
          valueRows.push([col, res.tpl.name, r.raw, r.n, r.to === undefined ? (unmatched === 'blank' ? '(blank)' : unmatched === 'Other' ? 'Other' : `${r.raw} (no match)`) : r.to == null ? '(blank)' : r.to, HOW[r.how] || r.how, r.why]);
          if (r.to === undefined) unRows.push([col, r.raw, r.n, r.why]);
          if (r.to !== undefined && r.how !== 'same') mapOut.push({ col, from: r.raw, to: r.to == null ? '' : r.to });
        }
        profRows.push([col, res.tpl.name, res.kindWhy, p.rows, p.empty, p.blankCodes, p.notStated, p.distinctBefore, p.distinctAfter, p.unmatched]);
        blocks.push({ col, kind: res.kind, tpl: res.tpl, chosen: !!(tpls[col]), kindName: res.tpl.name, kindWhy: res.kindWhy, cats: res.cats, profile: p,
          rows: res.rows.slice(0, 300).map((r) => [r.raw, r.n, r.to === undefined ? null : r.to == null ? '' : r.to, r.how, r.why, r.to === undefined]), more: Math.max(0, res.rows.length - 300),
          counts: (() => { const m = new Map(); for (const r of res.rows) { const k = r.to === undefined ? '(no match)' : r.to == null ? '(blank)' : r.to; m.set(k, (m.get(k) || 0) + r.n); } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 12); })() });
      }
      // add new columns right after their source, last first so positions hold
      addCols.sort((a, b) => b[1] - a[1]);
      const byPos = new Map(); for (const [name, j, vals] of addCols) { if (!byPos.has(j)) byPos.set(j, []); byPos.get(j).push([name, vals]); }
      for (const [j, list] of [...byPos].sort((a, b) => b[0] - a[0])) {
        const names = list.map((x) => x[0]), valsets = list.map((x) => x[1]);
        t.cols.splice(j + 1, 0, ...names); t.rows.forEach((r, i) => r.splice(j + 1, 0, ...valsets.map((v) => v[i])));
      }
      const extras = [{ name: 'Value map', table: RT.table(['Column', 'Template', 'Value as written', 'Rows', 'Becomes', 'How', 'Why'], valueRows) },
        { name: 'Column profile', table: RT.table(['Column', 'Template', 'Why this template', 'Rows', 'Empty cells', 'Missing codes made blank', 'Not stated', 'Different values before', 'Different values after', 'Rows with no match'], profRows) }];
      if (unRows.length) extras.push({ name: 'Values with no match', table: RT.table(['Column', 'Value as written', 'Rows', 'Why'], unRows) });
      const enc = new TextEncoder();
      return { table: t, extras,
        report: [RT.tiles([[results.length, 'columns'], [`${before} → ${after}`, 'different values, before → after'], [changedRows, 'rows changed'], [notStated, 'rows not stated'], [unmatchedRows, 'rows with no match']]),
          results.length ? { type: 'mapedit', cols: blocks, premade: HM.PREMADE } : RT.note('No columns with categories were found. Choose columns above.'),
          results.length ? { type: 'files', files: [{ label: 'Save this mapping (.json)', name: 'harmonizer-mapping.json', mime: 'application/json', data: enc.encode(HM.mapToJson(mapOut)) }, { label: 'Save the templates used (.json)', name: 'harmonizer-templates.json', mime: 'application/json', data: enc.encode(JSON.stringify({ kind: 'tal-harmonizer-templates', version: 1, note: 'Category names and the spellings each one takes. Check that no spelling identifies a person before sharing this file.', templates: results.map((x) => ({ ...HM.tidyTemplate(x.res.tpl), column: x.col })) }, null, 1)) }] } : RT.note(''),
          RT.note(`${unRows.length ? `${unmatchedRows} rows (${unRows.length} different values) matched no rule; they are marked in the table above and listed in "Values with no match". ` : ''}The mapping file lists each value as written and what it becomes, so it can be loaded for the next export. It holds the values from this table: check that none identifies a person before sharing it.`)],
        log: [...(clean.length ? [`Already tidy, left as they are: ${clean.join(', ')}.`] : [])].concat(results.map(({ col, res }) => `${col}: ${res.kindWhy}; ${res.profile.distinctBefore} different values became ${res.profile.distinctAfter}.`)) };
    },
  });
  // the Free-text recoder is now part of the harmonizer; old saved pipelines and links still work
  RT.byId.recode = harmTool;
  RT.RECODE_PRESETS = HM.KINDS;
  /* The harmonizer: one flow for every column, no column types (Dec 15 redesign).
     1 pick columns, 2 see the groups, 3 edit them, 4 name number codes, 5 optional name suggestions, 6 recipe, 7 output and log. */
  const GHOW = { recipe: 'Your recipe', spelling: 'Same words', same: 'Same name', typo: 'Close spelling (check)', abbrev: 'Short form (check)', contains: 'Contains the name (check)', rule: 'Ready-made list', range: 'In this range', unsorted: 'Not sorted yet', blank: 'Missing', notstated: 'Not stated', misscode: 'Missing code', code: 'Number code' };
  RT.HARM_GHOW = GHOW;
  const LEG_DEF = Object.fromEntries(harmTool.params.map((p) => [p.key, p.def]));
  const legacy = (P) => !P.recipes && !!(P.col || P.preset || P.rules || P.custom || P.split || (P.tpl && Object.keys(P.tpl).length) || (P.kinds && Object.keys(P.kinds).length) || (Array.isArray(P.map) && P.map.length)
    || (P.style && P.style !== 'words') || (P.raceStd && P.raceStd !== '1997') || P.unk === 'blank' || (P.case && P.case !== 'keep') || +P.minn > 0 || (P.unmatched && P.unmatched !== 'keep'));
  const hid = (key, type, def) => ({ key, type, hide: true, def, label: key });
  const cellStr = (v) => (v == null ? null : RT.str(v));
  RT.tool({
    id: 'harmonize', group: 'clean', name: 'Category harmonizer', icon: 'equal',
    desc: 'Turns any column into clean categories, then into the codes you choose: words, several answers per cell, numbers into ranges and dates into periods.',
    inputs: [{ key: 'main', label: 'Table' }],
    params: [{ key: 'cols', label: 'Columns to tidy (leave empty to see every column first)', type: 'cols' },
      { key: 'fuzzy', label: 'Group close spellings and short forms', type: 'select', def: 'normal', options: [['normal', 'Yes (1 to 2 letters off)'], ['loose', 'Yes, more loosely'], ['off', 'No, same words only']] },
      { key: 'num9', label: 'Treat 99, 999, -999 and 9999 as missing', type: 'bool', def: false },
      { key: 'out', label: 'Write the result', type: 'select', def: 'replace', options: [['replace', 'In place of the column'], ['add', 'As a new column next to it']] },
      hid('recipes', 'obj', null),
      // settings of the earlier harmonizer and the Free-text recoder, so their saved pipelines still run
      hid('col', 'text', ''), hid('preset', 'text', ''), hid('rules', 'text', ''), hid('other', 'text', ''), hid('name', 'text', ''), hid('custom', 'text', ''), hid('missing', 'bool', true),
      hid('tpl', 'obj', null), hid('kinds', 'obj', null), hid('map', 'list', []), hid('split', 'bool', false), hid('style', 'text', ''), hid('raceStd', 'text', ''), hid('multi', 'text', ''), hid('smk', 'text', ''),
      hid('unk', 'text', ''), hid('blanks', 'bool', true), hid('unmatched', 'text', ''), hid('case', 'text', ''), hid('minn', 'num', 0)],
    run(I, P) {
      if (legacy(P)) {
        const Q = { ...LEG_DEF }; for (const [k, v] of Object.entries(P)) if (v != null && v !== '') Q[k] = v;
        const out = harmTool.run(I, Q); out.log = ['Ran with settings from the earlier harmonizer, saved in this step.', ...(out.log || [])]; return out;
      }
      const t = RT.copy(I.main);
      const recs = P.recipes && typeof P.recipes === 'object' ? P.recipes : {};
      const want = (P.cols && P.cols.length ? P.cols : Object.keys(recs)).map((c) => { const j = RT.ci(t, c); return j < 0 ? null : t.cols[j]; }).filter(Boolean);
      const cols = [...new Set(want)];
      if (!cols.length) {
        const items = t.cols.map((c, j) => ({ col: c, ...HM.profileColumn(t.rows.map((r) => cellStr(r[j])), { num9: P.num9 }) }));
        const rank = (x) => (x.hint === 'text' ? 0 : x.hint === 'codes' ? 1 : 2);
        items.sort((a, b) => rank(a) - rank(b) || ((b.distinct - (b.groups || b.distinct)) - (a.distinct - (a.groups || a.distinct))));
        return { table: t, tableName: 'Unchanged', extras: [], report: [{ type: 'hpick', cols: items }], log: ['No columns chosen yet, so nothing was changed.'] };
      }
      const blocks = [], logRows = [], addCols = [], recOut = [], bookRows = [], notes = []; const allCols = t.cols.slice();
      let changed = 0, missRows = 0, checkN = 0, unsortedN = 0;
      for (const col of cols) {
        const j = RT.ci(t, col); const cells = t.rows.map((r) => cellStr(r[j]));
        const recipe = recs[col] || recs[Object.keys(recs).find((k) => k.toLowerCase() === col.toLowerCase())] || null;
        const res = HM.groupColumn(cells, { recipe, fuzzy: P.fuzzy, num9: !!P.num9, colName: col, parseDate: (s) => RT.date(s) });
        const G = res.groups; const out = res.output || 'name';
        const real = G.filter((g) => !g.missing && !g.unsorted && !g.multi);
        const codeOf = (g) => (g.ocode !== '' ? HM.codeValue(g.ocode) : g.code ? HM.codeValue(g.values[0][0]) : null);
        const MG = G.filter((g) => g.missing); const mg = MG[0] || null; const blankG = MG.find((g) => g.empty) || mg;
        const gOf = new Map(res.rows.map((x) => [x.raw, G[x.gi]]));
        const multiG = G.find((g) => g.multi) || (res.multiTarget ? G.find((g) => g.name === res.multiTarget) : null);
        // which categories one cell belongs to
        const cellCats = (s) => {
          if (s == null || !HM.clean(s)) return { miss: true, g: blankG };
          if (res.kind !== 'multi') { const g = gOf.get(HM.clean(s)); if (!g) return { keep: true }; if (g.unsorted) return { keep: true }; if (g.missing) return { miss: true, g }; return { cats: [g] }; }
          const parts = HM.splitCell(s, res.seps); const set = []; let keep = false, miss = 0;
          let firstMiss = null;
          for (const p of parts) { const g = gOf.get(HM.clean(p)); if (!g || g.unsorted) keep = true; else if (g.missing) { miss++; if (!firstMiss) firstMiss = g; } else if (!set.includes(g)) set.push(g); }
          if (keep) return { keep: true }; if (!set.length) return { miss: true, g: firstMiss || blankG };
          set.sort((a, b) => G.indexOf(a) - G.indexOf(b)); return { cats: set };
        };
        const nameOut = (x, raw) => { if (x.keep) return raw; if (x.miss) { const m = x.g || mg; return res.missingOut === 'name' && m ? m.name : null; } if (x.cats.length === 1) return x.cats[0].name; return res.multiOut === 'list' || !multiG ? x.cats.map((g) => g.name).join('; ') : multiG.name; };
        const codeOut = (x, raw) => { if (x.keep) return raw; if (x.miss) { const m = x.g || mg; return m && m.ocode !== '' ? HM.codeValue(m.ocode) : null; } const one = (g) => { const c = codeOf(g); return c == null ? g.name : c; }; if (x.cats.length === 1) return one(x.cats[0]); return res.multiOut === 'list' || !multiG ? x.cats.map((g) => String(one(g))).join('; ') : one(multiG); };
        if (res.kind === 'keep') { blocks.push({ col, ...res, allCols, recipe }); recOut.push({ column: col, recipe: HM.recipeFrom({ ...res, recipe }) }); continue; }
        const X = cells.map((s) => cellCats(s));
        let vals = t.rows.map((r, i) => { const x = X[i]; if (x.keep || (x.miss && !(cells[i] != null && HM.clean(cells[i])) && res.missingOut !== 'name')) return r[j]; return nameOut(x, r[j]); });
        let codeVals = null; const noCode = out !== 'name' && out !== 'dummies' ? real.filter((g) => codeOf(g) == null && g.n > 0).length + (multiG && multiG.multi && multiG.n && multiG.ocode === '' ? 1 : 0) : 0;
        const seen = new Map(); const dup = []; if (out === 'code' || out === 'both') for (const g of G) { if (g.unsorted || (!g.n && !g.missing && (res.kind === 'words' || res.kind === 'multi'))) continue; const c = g.missing ? (g.ocode !== '' ? g.ocode : null) : codeOf(g); if (c == null) continue; const k = String(c); const was = seen.get(k); if (was && !(was.missing && g.missing) && !dup.includes(k)) dup.push(k); if (!was) seen.set(k, g); } // missing types may share a code
        if (out === 'code' || out === 'both') codeVals = t.rows.map((r, i) => codeOut(X[i], r[j]));
        if (out === 'code') { vals = codeVals; codeVals = null; }
        vals.forEach((v, i) => { if (v !== t.rows[i][j]) changed++; });
        if (P.out === 'add') addCols.push([`${col} (harmonized)`, j, vals]); else t.rows.forEach((r, i) => { r[j] = vals[i]; });
        if (codeVals) addCols.push([`${col} code`, j + (P.out === 'add' ? 0.5 : 0), codeVals]);
        if (out === 'dummies') {
          const ref = res.ref && real.some((g) => g.name === res.ref) ? res.ref : null;
          real.filter((g) => g.name !== ref && (g.n > 0 || res.kind !== 'words')).forEach((g, k) => { const nm = `${col}_${g.name.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')}`; addCols.push([nm, j + 0.5 + k * 1e-3, X.map((x) => (x.keep || x.miss ? null : x.cats.includes(g) ? 1 : 0))]); });
        }
        checkN += res.unsure; unsortedN += res.unsorted; for (const m of MG) missRows += m.n;
        const ex = (g) => (g.lo != null && res.kind === 'numbers' ? `lowest ${+g.lo.toFixed(4)}, highest ${+g.hi.toFixed(4)}` : g.values.slice(0, 6).map((v) => v[0]).join('; '));
        for (const g of G) if (!g.unsorted) bookRows.push([col, g.missing ? (g.ocode !== '' ? HM.codeValue(g.ocode) : '') : (() => { const c = codeOf(g); return c == null ? '' : c; })(), g.missing ? `${g.name} (missing)` : g.name, g.n, ex(g)]);
        for (const g of G) for (const [raw, n, how] of g.values) logRows.push([col, raw, n, g.unsorted ? raw : g.missing ? (res.missingOut === 'name' ? g.name : '(blank)') : g.name, g.unsorted ? '' : g.missing ? (g.ocode !== '' ? g.ocode : '') : (() => { const c = codeOf(g); return c == null ? '' : c; })(), GHOW[how] || how]);
        if (res.unsorted) notes.push(`${col}: ${res.unsortedEntries} ${res.unsortedEntries === 1 ? 'entry is' : 'entries are'} not sorted into a category yet, so ${res.unsortedEntries === 1 ? 'it stays' : 'they stay'} as written.`);
        if (noCode) notes.push(`${col}: ${noCode} ${noCode === 1 ? 'category has' : 'categories have'} no code yet, so the name is written there.`);
        if (dup.length) notes.push(`${col}: two categories share the code ${dup.join(', ')}.`);
        const used = res.kind === 'words' || res.kind === 'multi' ? real.filter((g) => g.n > 0) : real; const schemes = HM.schemes(used, { ordered: res.ordered, counts: used.map((g) => g.n) });
        blocks.push({ col, ...res, recipe, noCode, dup, schemes, allCols, libs: HM.LISTS.map((L) => [L.id, L.name]) });
        recOut.push({ column: col, recipe: HM.recipeFrom({ ...res, recipe }) });
      }
      addCols.sort((a, b) => b[1] - a[1]);
      for (const [name, j, vals] of addCols) { const at = Math.floor(j) + 1; t.cols.splice(at, 0, name); t.rows.forEach((r, i) => r.splice(at, 0, vals[i])); }
      const enc = new TextEncoder();
      const KW = { words: 'categories', multi: 'categories', numbers: 'ranges', dates: 'periods' };
      return { table: t,
        extras: [{ name: 'Code book', table: RT.table(['Column', 'Code', 'Category', 'Rows', 'Entries'], bookRows) }, { name: 'Change log', table: RT.table(['Column', 'Value as written', 'Rows', 'Becomes', 'Code', 'How'], logRows) }],
        report: [RT.tiles([[changed, 'cells changed'], [unsortedN, 'not sorted'], [checkN, 'to check']]),
          { type: 'groups', cols: blocks, file: { name: 'harmonizer-recipe.json', mime: 'application/json', data: enc.encode(HM.recipesToJson(recOut)) } }],
        log: [...notes, ...blocks.map((b) => b.kind === 'keep' ? `${b.col}: left unchanged.` : `${b.col}: ${b.distinct} entries became ${b.groups.filter((g) => !g.missing && !g.unsorted && !g.multi).length} ${KW[b.kind] || 'categories'}${b.groups.some((g) => g.missing) ? ' and Missing' : ''}${b.approved ? ' (approved)' : ''}.`)] };
    },
  });
  RT.tool({
    id: 'logic', group: 'clean', name: 'Logic checker', icon: 'check',
    desc: 'Catches impossible rows: discharge before admission, death before the index date, age over 110, dates in the future, blanks in required columns, and your own rules.',
    inputs: [{ key: 'main', label: 'Table' }],
    params: [{ key: 'id', label: 'Row ID column (for the report)', type: 'col', guess: MRN },
      { key: 'auto', label: 'Built-in checks', type: 'bool', def: true, help: 'Future dates, dates before 1900, ages outside 0–110, negative weights or heights, start after end in columns named like admission/discharge or start/stop.' },
      { key: 'rules', label: 'Your rules: a row is wrong if...', type: 'list', def: [], fields: [{ key: 'a', label: 'Column', type: 'col' }, { key: 'op', label: 'is', type: 'select', options: [['<', 'less than'], ['>', 'more than'], ['before', 'a date before'], ['after', 'a date after'], ['=', 'equal to'], ['!=', 'not equal to'], ['blank', 'blank'], ['notblank', 'not blank']] }, { key: 'b', label: 'Column (or leave and type a value)', type: 'col' }, { key: 'v', label: 'Value', type: 'text' }] },
      { key: 'action', label: 'Rows with problems', type: 'select', def: 'flag', options: [['flag', 'Keep and add an Issues column'], ['drop', 'Remove them']] }],
    run(I, P) {
      const t = RT.copy(I.main), now = Date.now(), iid = RT.ci(t, P.id); const issues = t.rows.map(() => []);
      const dcols = t.cols.map((c, j) => j).filter((j) => RT.isDateCol(t, j) || /date|dob|birth/i.test(t.cols[j]));
      if (P.auto) {
        for (const j of dcols) t.rows.forEach((r, i) => { const d = RT.date(r[j]); if (d == null) return; if (d > now + RT.DAY) issues[i].push(`${t.cols[j]} is in the future`); if (d < Date.UTC(1900, 0, 1)) issues[i].push(`${t.cols[j]} is before 1900`); });
        t.cols.forEach((c, j) => { if (/^age\b|age.?(at|years)/i.test(c)) t.rows.forEach((r, i) => { const v = RT.num(r[j]); if (v != null && (v < 0 || v > 110)) issues[i].push(`${c} = ${v}`); }); if (/weight|height|bmi/i.test(c)) t.rows.forEach((r, i) => { const v = RT.num(r[j]); if (v != null && v <= 0) issues[i].push(`${c} = ${v}`); }); });
        const pairs = [[/admi/i, /disch/i], [/start|begin/i, /stop|end/i], [/onset/i, /arrival|admi/i], [/birth|dob/i, /death|died/i], [/index|baseline/i, /death|died/i]];
        for (const [x, y] of pairs) { const a = dcols.find((j) => x.test(t.cols[j])), b = dcols.find((j) => y.test(t.cols[j]) && j !== a); if (a != null && b != null) t.rows.forEach((r, i) => { const da = RT.date(r[a]), db = RT.date(r[b]); if (da != null && db != null && db < RT.dayOf(da)) issues[i].push(`${t.cols[b]} before ${t.cols[a]}`); }); }
      }
      for (const R of P.rules || []) {
        const a = RT.ci(t, R.a), b = RT.ci(t, R.b); if (a < 0) continue;
        t.rows.forEach((r, i) => {
          const x = r[a], y = b >= 0 ? r[b] : R.v; let bad = false;
          if (R.op === 'blank') bad = RT.blank(x); else if (R.op === 'notblank') bad = !RT.blank(x);
          else if (R.op === 'before' || R.op === 'after') { const dx = RT.date(x), dy = RT.date(y); if (dx != null && dy != null) bad = R.op === 'before' ? RT.dayOf(dx) < RT.dayOf(dy) : RT.dayOf(dx) > RT.dayOf(dy); }
          else if (R.op === '<' || R.op === '>') { const nx = RT.num(x), ny = RT.num(y); if (nx != null && ny != null) bad = R.op === '<' ? nx < ny : nx > ny; }
          else if (R.op === '=') bad = RT.lc(x) === RT.lc(y); else if (R.op === '!=') bad = RT.lc(x) !== RT.lc(y);
          if (bad) issues[i].push(`${R.a} ${R.op === 'blank' ? 'is blank' : R.op === 'notblank' ? 'is not blank' : R.op + ' ' + (b >= 0 ? R.b : R.v)}`);
        });
      }
      const list = []; issues.forEach((l, i) => l.forEach((x) => list.push([i + 2, iid >= 0 ? RT.str(t.rows[i][iid]) : '', x])));
      const nBad = issues.filter((l) => l.length).length; let out = t;
      if (P.action === 'drop') out = { cols: t.cols, rows: t.rows.filter((_, i) => !issues[i].length) }; else RT.addCol(t, 'Issues', issues.map((l) => l.join('; ')));
      const byRule = RT.groupBy(list, (x) => x[2].replace(/= -?[\d.]+/, '= …'));
      return { table: out, extras: [{ name: 'Issues found', table: RT.table(['Row in table', 'ID', 'Issue'], list) }],
        report: [RT.tiles([[t.rows.length, 'rows checked'], [nBad, 'rows with an issue'], [list.length, 'issues']]), list.length ? RT.bars('Issues by kind', [...byRule].map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]).slice(0, 12)) : RT.note('No issues found.')] };
    },
  });
  // Jaro-Winkler similarity
  function jw(a, b) {
    if (a === b) return 1; const la = a.length, lb = b.length; if (!la || !lb) return 0;
    const md = Math.max(0, Math.floor(Math.max(la, lb) / 2) - 1), ma = new Array(la).fill(false), mb = new Array(lb).fill(false); let m = 0;
    for (let i = 0; i < la; i++) for (let j = Math.max(0, i - md); j < Math.min(lb, i + md + 1); j++) if (!mb[j] && a[i] === b[j]) { ma[i] = mb[j] = true; m++; break; }
    if (!m) return 0; let k = 0, tr = 0; for (let i = 0; i < la; i++) if (ma[i]) { while (!mb[k]) k++; if (a[i] !== b[k]) tr++; k++; }
    const j0 = (m / la + m / lb + (m - tr / 2) / m) / 3; let p = 0; while (p < 4 && a[p] === b[p]) p++; return j0 + p * 0.1 * (1 - j0);
  }
  const soundex = (s) => { s = s.toUpperCase().replace(/[^A-Z]/g, ''); if (!s) return ''; const c = { B: 1, F: 1, P: 1, V: 1, C: 2, G: 2, J: 2, K: 2, Q: 2, S: 2, X: 2, Z: 2, D: 3, T: 3, L: 4, M: 5, N: 5, R: 6 }; let o = s[0], last = c[s[0]] || 0; for (const ch of s.slice(1)) { const d = c[ch] || 0; if (d && d !== last) o += d; if (ch !== 'H' && ch !== 'W') last = d; } return (o + '000').slice(0, 4); };
  RT.jw = jw;
  RT.tool({
    id: 'dupes', group: 'clean', name: 'Duplicate patient finder', icon: 'twins',
    desc: 'Finds the same person under two MRNs, matching names (spelling slips, swapped first and last name) and dates of birth (including day and month swapped).',
    inputs: [{ key: 'main', label: 'Patient list' }],
    params: [{ key: 'mrn', label: 'MRN', type: 'col', guess: MRN, need: true }, { key: 'first', label: 'First name', type: 'col', guess: /first|given/i }, { key: 'last', label: 'Last name (or full name)', type: 'col', guess: /last|surname|family|^name|full.?name/i, need: true },
      { key: 'dob', label: 'Date of birth', type: 'col', guess: /dob|birth/i, need: true }, { key: 'sex', label: 'Sex (optional)', type: 'col', guess: /^sex|gender/i }, { key: 'min', label: 'Name similarity needed (0–1)', type: 'num', def: 0.9 }],
    run(I, P) {
      const t = I.main, im = RT.ci(t, P.mrn), iff = RT.ci(t, P.first), il = RT.ci(t, P.last), idb = RT.ci(t, P.dob), isx = RT.ci(t, P.sex);
      const clean = (s) => RT.str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
      const ppl = t.rows.map((r) => { const f = iff >= 0 ? clean(r[iff]) : ''; let l = clean(r[il]); let ff = f; if (!f && l.includes(' ')) { const p = l.split(' '); ff = p[0]; l = p.slice(1).join(' '); } const d = RT.date(r[idb]); const dd = d == null ? null : new Date(d); return { m: RT.mrn(r[im]), f: ff, l, d, y: dd ? dd.getUTCFullYear() : null, mo: dd ? dd.getUTCMonth() + 1 : null, da: dd ? dd.getUTCDate() : null, sx: isx >= 0 ? RT.lc(r[isx]).slice(0, 1) : '', raw: r }; }).filter((p) => p.m);
      const blocks = new Map(); const add = (k, i) => { if (!k) return; (blocks.get(k) || blocks.set(k, []).get(k)).push(i); };
      ppl.forEach((p, i) => { if (p.d != null) add('d' + p.d, i); add('s' + soundex(p.l) + p.y, i); add('f' + soundex(p.f) + soundex(p.l), i); });
      const seen = new Set(), out = [], min = +P.min || 0.9;
      for (const list of blocks.values()) {
        if (list.length > 400) continue;
        for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
          const a = ppl[list[x]], b = ppl[list[y]]; if (a.m === b.m) continue; const key = [a.m, b.m].sort().join('|'); if (seen.has(key)) continue; seen.add(key);
          const nm = Math.max((jw(a.f, b.f) + jw(a.l, b.l)) / 2, (jw(a.f, b.l) + jw(a.l, b.f)) / 2 - 0.02);
          let dob = '', ds = 0;
          if (a.d != null && a.d === b.d) { dob = 'same'; ds = 1; } else if (a.y === b.y && a.mo === b.da && a.da === b.mo) { dob = 'day and month swapped'; ds = 0.85; } else if (a.y === b.y && a.mo === b.mo && Math.abs(a.da - b.da) <= 1) { dob = 'one day apart'; ds = 0.7; } else if (a.mo === b.mo && a.da === b.da && Math.abs(a.y - b.y) === 1) { dob = 'year off by one'; ds = 0.7; } else if (a.mo === b.mo && a.da === b.da && Math.abs(a.y - b.y) % 10 === 0 && a.y !== b.y) { dob = 'year differs in one digit'; ds = 0.6; }
          if (!ds || nm < min - (ds === 1 ? 0.05 : 0)) continue;
          const sx = a.sx && b.sx && a.sx !== b.sx ? 'sex differs' : '';
          out.push([a.m, b.m, `${a.f} ${a.l}`.trim(), `${b.f} ${b.l}`.trim(), RT.iso(a.d), RT.iso(b.d), RT.round(nm, 3), dob, RT.round(nm * 0.6 + ds * 0.4 - (sx ? 0.15 : 0), 3), [nm === 1 ? 'same name' : 'similar name', sx].filter(Boolean).join('; ')]);
        }
      }
      out.sort((a, b) => b[8] - a[8]);
      return { table: RT.table(['MRN A', 'MRN B', 'Name A', 'Name B', 'Birth date A', 'Birth date B', 'Name similarity', 'Birth date', 'Score', 'Notes'], out),
        report: [RT.tiles([[ppl.length, 'records'], [out.length, 'likely duplicate pairs']]), RT.note('Every pair is a suggestion: confirm in the record before merging. Names and birth dates are identifiers; this runs only in your browser.')] };
    },
  });
  // medication normalizer shared with exposure and adherence tools
  function medNormalizer(customText) {
    const idx = new Map(); const add = (k, v) => { k = k.toLowerCase().trim(); if (k && !idx.has(k)) idx.set(k, v); };
    for (const l of RT.lines(customText)) { const m = l.match(/^(.*?)\s*=\s*([^|]*)(?:\|(.*))?$/); if (m) add(m[1], { generic: m[2].trim().toLowerCase(), cls: (m[3] || '').trim(), group: (m[3] || '').trim() }); }
    for (const l of REF.DRUGS.split('\n')) { const [g, cls, grp, br] = l.split('|'); const v = { generic: g, cls, group: grp }; add(g, v); for (const b of (br || '').split(',')) add(b, v); }
    const keys = [...idx.keys()].sort((a, b) => b.length - a.length);
    const cache = new Map();
    return (raw) => {
      const s = RT.lc(raw); if (!s) return {}; if (cache.has(s)) return cache.get(s);
      let v = idx.get(s);
      if (!v) { const s2 = ' ' + s.replace(/[^a-z0-9/ ]/g, ' ').replace(/\s+/g, ' ') + ' '; const k = keys.find((x) => s2.includes(' ' + x + ' ')); if (k) v = idx.get(k); }
      const o = v ? { ...v, matched: true } : { generic: '', cls: '', group: '', matched: false };
      cache.set(s, o); return o;
    };
  }
  RT.medNormalizer = medNormalizer;
  const FREQ = [[/\b(qid|four times (a|per) day|4 ?x ?(daily|a day)|q6h)\b/, 4], [/\b(tid|three times (a|per) day|3 ?x ?(daily|a day)|q8h)\b/, 3], [/\b(bid|twice (a|per) day|twice daily|2 ?x ?(daily|a day)|q12h|every 12 hours)\b/, 2], [/\b(qd|daily|once (a|per) day|once daily|every day|qam|qpm|qhs|at bedtime|nightly|q24h|1 ?x ?(daily|a day))\b/, 1], [/\b(weekly|once a week|q ?week|qwk)\b/, 1 / 7], [/\b(monthly|once a month|q ?month|every 4 weeks|q4w)\b/, 1 / 30]];
  RT.parseDose = (sig) => {
    const s = RT.lc(sig); const m = s.match(/(\d+(?:\.\d+)?)\s*(mg|mcg|µg|ug|g|units?|iu|ml|meq)\b/); const tabs = s.match(/\b(take\s+)?(\d+(?:\.\d+)?|one|two|half|1\/2)\s+(tab|tablet|cap|capsule|pill)s?\b/);
    const n = tabs ? ({ one: 1, two: 2, half: 0.5, '1/2': 0.5 }[tabs[2]] ?? +tabs[2]) : 1;
    const f = FREQ.find(([re]) => re.test(s));
    const dose = m ? +m[1] : null, unit = m ? m[2].replace(/µg|ug/, 'mcg').replace(/^units?$|^iu$/, 'units') : '';
    return { dose, unit, perDay: f ? f[1] : null, prn: /\bprn\b|as needed/.test(s), daily: dose != null && f ? RT.round(dose * n * f[1], 3) : null };
  };
  RT.tool({
    id: 'medsnorm', group: 'clean', name: 'Medication normalizer', icon: 'pill',
    desc: 'Maps brand names to generic names (Eliquis → apixaban), adds drug class and group (DOAC, statin, antiplatelet...), and reads dose, frequency and daily dose from text like "5 mg BID".',
    inputs: [{ key: 'main', label: 'Medication list' }],
    params: [{ key: 'col', label: 'Medication name column', type: 'col', guess: /drug|med|name|description/i, need: true }, { key: 'sig', label: 'Dose or instructions column (optional)', type: 'col', guess: /sig|dose|instruction|strength|direction/i },
      { key: 'custom', label: 'Your own mappings: name = generic | class', type: 'textarea', def: '', help: 'Checked first. Example: ASA 81 = aspirin | Antiplatelet' }],
    run(I, P) {
      const t = RT.copy(I.main), j = RT.ci(t, P.col), js = RT.ci(t, P.sig), norm = medNormalizer(P.custom);
      const G = [], C = [], Gr = [], D = [], U = [], F = [], DD = [], PR = []; const un = new Map(); const byGroup = new Map();
      for (const r of t.rows) {
        const n = norm(r[j]); G.push(n.generic || ''); C.push(n.cls || ''); Gr.push(n.group || '');
        if (!n.matched && !RT.blank(r[j])) un.set(RT.str(r[j]), (un.get(RT.str(r[j])) || 0) + 1);
        if (n.group) byGroup.set(n.group, (byGroup.get(n.group) || 0) + 1);
        const d = RT.parseDose(js >= 0 ? `${RT.str(r[j])} ${RT.str(r[js])}` : r[j]); D.push(d.dose ?? ''); U.push(d.unit); F.push(d.perDay != null ? RT.round(d.perDay, 3) : ''); DD.push(d.daily ?? ''); PR.push(d.prn ? 'Yes' : '');
      }
      [['Generic name', G], ['Drug class', C], ['Drug group', Gr], ['Dose', D], ['Dose unit', U], ['Times per day', F], ['Daily dose', DD], ['As needed', PR]].forEach(([n, v]) => RT.addCol(t, n, v));
      return { table: t, extras: un.size ? [{ name: 'Not recognised', table: RT.table(['Medication text', 'Rows'], [...un].sort((a, b) => b[1] - a[1])) }] : [],
        report: [RT.tiles([[t.rows.length - [...un.values()].reduce((a, b) => a + b, 0), 'rows recognised'], [un.size, 'names not recognised']]), RT.bars('Rows per drug group', [...byGroup].sort((a, b) => b[1] - a[1])), RT.note('The built-in list has about 190 drugs common in neurology and vascular research, not a full formulary. Add others as your own mappings.')] };
    },
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = RT;
})(typeof window !== 'undefined' ? window : globalThis);
