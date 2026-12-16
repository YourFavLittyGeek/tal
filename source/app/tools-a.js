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
      // the wide sheet is "One row per anchor date" when every anchor date is kept (multi = each)
      const out = sheetOf(T, 'One row per patient') || sheetOf(T, 'One row per anchor date');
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
    id: 'merge', group: 'combine', name: 'Sheet merger', icon: 'merge', strictCols: true,
    desc: 'Joins two tables by patient ID (or any key columns) and reports who is missing from which table. Handles repeated keys and clashing column names.',
    inputs: [{ key: 'main', label: 'First table' }, { key: 'other', label: 'Second table' }],
    params: [{ key: 'k1', label: 'Key in the first table', type: 'col', guess: MRN, need: true }, { key: 'k2', label: 'Key in the second table', type: 'col', of: 'other', guess: MRN, need: true },
      { key: 'k1b', label: 'Second key in the first table (optional, e.g. date)', type: 'col' }, { key: 'k2b', label: 'Second key in the second table', type: 'col', of: 'other' },
      { key: 'how', label: 'Keep', type: 'select', def: 'left', options: [['left', 'All rows of the first table'], ['inner', 'Only patients in both'], ['outer', 'Everyone in either table']] },
      { key: 'many', label: 'When the second table has several rows per key', type: 'select', def: 'first', options: [['first', 'Use the first row'], ['all', 'Keep all (rows repeat)'], ['count', 'Use the first row and add a count']] },
      { key: 'mixdate', label: 'Second key: when one table has only a date and the other a date and time', type: 'select', def: 'flag', options: [['flag', 'Do not match them; flag as ambiguous'], ['day', 'Match them by calendar day']] }],
    run(I, P) {
      const A = I.main, B = I.other;
      // Dec 2026 audit fixes (C1, H1-H4, M1-M3, L1-L3) and Selim's final ID and date rules (Dec 15): see tool-audits/02-sheet-merger-fixes-report.md
      const colOf = (t, name, label, which) => { if (name == null || name === '') return -1; const j = RT.ci(t, name); if (j < 0) throw new Error(`Column "${name}" (${label}) is not in the ${which} table. Choose it again.`); return j; };
      const a1 = colOf(A, P.k1, 'key', 'first'), b1 = colOf(B, P.k2, 'key', 'second'), a2 = colOf(A, P.k1b, 'second key', 'first'), b2 = colOf(B, P.k2b, 'second key', 'second');
      if ((a2 >= 0) !== (b2 >= 0)) throw new Error('A second key was chosen for only one table. Choose it for both tables, or for neither.');
      const policy = P.mixdate === 'day' ? 'day' : 'flag';
      // IDs: trimmed only; leading zeros kept ("00123" is not "123"); letter case kept ("ab12" is not "AB12"); numbers never rounded; a trailing ".0" on an all-digit text ID is dropped
      const idOf = (v) => {
        if (v == null) return '';
        if (typeof v === 'number') return isFinite(v) ? String(v) : '';
        return RT.str(v).trim().replace(/^(\d+)\.0+$/, '$1');
      };
      // second key: when both columns hold dates, date-only values match by calendar day and date-and-time values to the minute;
      // a date-only value against a date and time is ambiguous: flagged (default) or matched by calendar day if chosen. Otherwise compared as text ignoring case.
      const dateCol = (t, j) => { let n = 0, d = 0; for (const r of t.rows) { const v = r[j]; if (RT.blank(v)) continue; if (++n > 500) break; if (typeof v !== 'number' && typeof v !== 'boolean' && RT.date(v) != null) d++; } return n > 0 && d / Math.min(n, 500) >= 0.8; };
      const asDate = a2 >= 0 && dateCol(A, a2) && dateCol(B, b2);
      const dt = (v) => { if (typeof v === 'number' || typeof v === 'boolean') return null; const ms = RT.date(v); if (ms == null) return null; const hasT = typeof v === 'object' && v && 'd' in v ? !!v.t : /\d{1,2}:\d{2}/.test(String(v)); return { day: Math.floor(ms / RT.DAY), min: Math.floor(ms / 60000), t: hasT }; };
      const k2of = (v) => { if (RT.blank(v)) return null; if (asDate) { const d = dt(v); if (d) return { k: d.t ? 'T' + d.min : 'D' + d.day, day: d.day, t: d.t }; return { k: '\u0000' + RT.str(v).trim().toLowerCase() }; } return { k: RT.str(v).trim().toLowerCase() }; };
      // a blank ID (or a blank second key) never matches anything
      const keyOf = (r, i, j) => { const id = idOf(r[i]); if (!id) return null; if (j < 0) return { k: id, id }; const p = k2of(r[j]); return p ? { k: id + '|' + p.k, id, day: p.day, t: p.t } : null; };
      const bmap = new Map(); const bNoKey = []; const bDay = new Map(); const bKeyOf = new Map();
      for (const r of B.rows) { const kk = keyOf(r, b1, b2); if (!kk) { bNoKey.push(r); continue; } bKeyOf.set(r, kk.k); (bmap.get(kk.k) || bmap.set(kk.k, []).get(kk.k)).push(r);
        if (kk.day != null) { const dk = kk.id + '|' + kk.day; const e = bDay.get(dk) || bDay.set(dk, { D: [], T: [] }).get(dk); e[kk.t ? 'T' : 'D'].push(r); } }
      const cols = [...A.cols]; const bIdx = [];
      B.cols.forEach((c, j) => { if (j === b1 || j === b2) return; bIdx.push(j); cols.push(RT.uniq(String(c), cols)); });
      if (P.many === 'count') cols.push(RT.uniq('Rows in second table', cols));
      const pick = (r) => bIdx.map((j) => (r ? r[j] : null));
      const rows = []; const seenB = new Set(); const ambB = new Set(); const aCount = new Map(); const aFirst = new Map(); const aFound = new Set();
      let both = 0, onlyA = 0, noKeyA = 0, ambA = 0, crossA = 0;
      const multiKeys = new Set(); const ambRowsA = [];
      for (const r of A.rows) {
        const kk = keyOf(r, a1, a2);
        let list = null, amb = false;
        if (kk) {
          aCount.set(kk.k, (aCount.get(kk.k) || 0) + 1); if (!aFirst.has(kk.k)) aFirst.set(kk.k, r);
          const exact = bmap.get(kk.k) || [];
          const e = kk.day != null ? bDay.get(kk.id + '|' + kk.day) : null; const other = e ? e[kk.t ? 'D' : 'T'] : [];
          if (exact.length) list = policy === 'day' && other.length ? [...exact, ...other] : exact;
          else if (other.length) { if (policy === 'day') { list = other; crossA++; } else { amb = true; other.forEach((b) => ambB.add(b)); } }
        }
        if (!kk) noKeyA++; else if (list) { list.forEach((b) => seenB.add(b)); aFound.add(kk.k); both++; if (list.length > 1) multiKeys.add(kk.k); } else if (amb) { ambA++; ambRowsA.push(r); } else onlyA++;
        if (!list && P.how === 'inner') continue;
        const use = !list ? [null] : P.many === 'all' ? list : [list[0]];
        for (const b of use) { const row = [...r, ...pick(b)]; if (P.many === 'count') row.push(list ? list.length : 0); rows.push(row); }
      }
      const onlyB = [...bmap.keys()].filter((k) => !bmap.get(k).some((b) => seenB.has(b)));
      const bRow = (b, n) => { const row = A.cols.map((_, j) => (j === a1 ? b[b1] : j === a2 ? b[b2] : null)); row.push(...pick(b)); if (P.many === 'count') row.push(n); return row; };
      if (P.how === 'outer') {
        for (const k of onlyB) { const list = bmap.get(k); for (const b of (P.many === 'all' ? list : [list[0]])) rows.push(bRow(b, list.length)); }
        for (const b of bNoKey) rows.push(bRow(b, 1));
      }
      // who is missing where: one line per key, with the original values
      const mCols = ['Key in first table', ...(a2 >= 0 ? ['Second key in first table'] : []), 'Key in second table', ...(b2 >= 0 ? ['Second key in second table'] : []), 'Found in', 'Rows'];
      const mRows = [];
      const AMB = 'Ambiguous: date only vs date and time, not matched';
      const line = (ra, rb, found, n) => [ra ? ra[a1] : null, ...(a2 >= 0 ? [ra ? ra[a2] : null] : []), rb ? rb[b1] : null, ...(b2 >= 0 ? [rb ? rb[b2] : null] : []), found, n];
      for (const [k, ra] of aFirst) if (!aFound.has(k) && !ambRowsA.includes(ra)) mRows.push(line(ra, null, 'First table only', aCount.get(k)));
      for (const ra of ambRowsA) mRows.push(line(ra, null, 'First table: ' + AMB, 1));
      for (const k of onlyB) { const list = bmap.get(k); const isAmb = list.some((b) => ambB.has(b)); mRows.push(line(null, list[0], isAmb ? 'Second table: ' + AMB : 'Second table only', list.length)); }
      for (const r of A.rows) if (!keyOf(r, a1, a2)) mRows.push(line(r, null, a2 >= 0 ? 'First table, blank key: not matched' : 'First table, no ID: not matched', 1));
      for (const b of bNoKey) mRows.push(line(null, b, b2 >= 0 ? 'Second table, blank key: not matched' : 'Second table, no ID: not matched', 1));
      const missT = RT.table(mCols, mRows);
      const repA = [...aCount.values()].filter((n) => n > 1).length;
      const ids = aCount.size, found = aFound.size;
      const pct = ids ? Math.round((found / ids) * 1000) / 10 : 0;
      const dateRule = 'date-only values match by calendar day and date-and-time values match to the minute';
      const notes = [];
      if (I.main === I.other) notes.push('The first and second table are the same table. Check that this is what you want.');
      if (noKeyA || bNoKey.length) notes.push(`${noKeyA} first-table rows and ${bNoKey.length} second-table rows have a blank ${a2 >= 0 ? 'key' : 'ID'}; they were not matched to anything (listed in "Who is missing where").`);
      if (ambA) notes.push(`${ambA} first-table rows were not matched because one table had only a date and the other a date and time on that day (listed as ambiguous in "Who is missing where"). Choose "Match them by calendar day" to match them.`);
      if (crossA) notes.push(`${crossA} first-table rows were matched by calendar day between a date-only value and a date and time, as chosen.`);
      if (multiKeys.size && P.many === 'first') notes.push(`${multiKeys.size} keys had more than one row in the second table; the first row in file order was used. Sort the second table first, or change "When the second table has several rows" to keep all.`);
      if (repA) notes.push(`${repA} keys appear on more than one row of the first table${P.many === 'all' && multiKeys.size ? '; with "Keep all", keys repeated in both tables give one row for every pair' : ''}.`);
      if (a2 >= 0) notes.push(asDate ? `The second key was compared as a date: ${dateRule}; date only against date and time: ${policy === 'day' ? 'matched by calendar day (your choice)' : 'not matched, flagged as ambiguous'}.` : 'The second key was compared as text, ignoring letter case.');
      return { table: { cols, rows }, extras: [{ name: 'Who is missing where', table: missT }],
        report: [RT.tiles([[both, 'first-table rows matched'], [onlyA, 'first-table rows not found'], [noKeyA, 'first-table rows with a blank key'], ...(asDate ? [[ambA, 'first-table rows ambiguous (date vs date and time)']] : []), [onlyB.length, 'keys only in the second table'], [multiKeys.size, 'keys with several rows in the second table']]), ...notes.map((n) => RT.note(n))],
        log: [`Joined on ${P.k1}${a2 >= 0 ? ' + ' + P.k1b : ''} = ${P.k2}${b2 >= 0 ? ' + ' + P.k2b : ''}. IDs compared exactly after trimming spaces: leading zeros and letter case count, numbers are not rounded, a blank ID never matches.${a2 >= 0 ? (asDate ? ` Second key compared as a date: ${dateRule}; date only against date and time ${policy === 'day' ? 'matched by calendar day (chosen)' : 'not matched and flagged as ambiguous'}.` : ' Second key compared as text, ignoring letter case.') : ''}`,
          `Kept: ${P.how}. ${found} of ${ids} first-table keys (${pct}%) were found in the second table.${P.many === 'first' && multiKeys.size ? ' Where the second table had several rows, the first row in file order was used.' : ''}`] };
    },
  });
  RT.tool({
    id: 'diff', group: 'combine', name: 'Version diff', icon: 'diff', strictCols: true,
    desc: 'Compares two pulls of the same export and lists every added row, removed row and changed cell.',
    inputs: [{ key: 'main', label: 'New version' }, { key: 'other', label: 'Old version' }],
    params: [{ key: 'keys', label: 'Columns that identify a row', type: 'cols', guess: MRN, help: 'For one row per patient, the MRN. For long data, add the date and lab or code.' }, { key: 'tol', label: 'Ignore number differences smaller than', type: 'num', def: 0 },
      { key: 'mixdate', label: 'Date keys: when one version has only a date and the other a date and time', type: 'select', def: 'flag', options: [['flag', 'Do not match them; flag as ambiguous'], ['day', 'Match them by calendar day']] }],
    run(I, P) {
      // Dec 2026 audit fixes D1-D14 with Selim's ID and date rules: see tool-audits/03-version-diff-fixes-report.md
      const N = I.main, O = I.other;
      const keys = (P.keys || []).filter((k) => k != null && k !== '');
      if (!keys.length) throw new Error('Choose the columns that identify a row (for example the MRN).');
      const colIn = (t, k, which) => { const j = RT.ci(t, k); if (j < 0) throw new Error(`Column "${k}" (key) is not in the ${which} version. Choose it again.`); return j; };
      const kN = keys.map((k) => colIn(N, k, 'new')), kO = keys.map((k) => colIn(O, k, 'old'));
      const tol = P.tol === '' || P.tol == null ? 0 : +P.tol;
      if (!isFinite(tol) || tol < 0) throw new Error('"Ignore number differences smaller than" must be 0 or a positive number.');
      const policy = P.mixdate === 'day' ? 'day' : 'flag';
      const blank = (v) => RT.blank(v);
      // IDs and other keys: trimmed only; leading zeros and letter case kept; numbers never rounded; a trailing ".0" on an all-digit text value is dropped
      const idOf = (v) => (typeof v === 'number' ? (isFinite(v) ? String(v) : '') : RT.str(v).trim().replace(/^(\d+)\.0+$/, '$1'));
      const sample = (t, j, f) => { let n = 0, d = 0; for (const r of t.rows) { const v = r[j]; if (blank(v)) continue; if (++n > 500) break; if (f(v)) d++; } return n > 0 && d / Math.min(n, 500) >= 0.8; };
      const isDateVal = (v) => typeof v !== 'number' && typeof v !== 'boolean' && RT.date(v) != null;
      const NUMTXT = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
      const isNumVal = (v) => (typeof v === 'number' ? isFinite(v) : typeof v === 'string' && NUMTXT.test(v.trim()) && !/^[+-]?0\d/.test(v.trim()));
      const dt = (v) => { if (typeof v === 'number' || typeof v === 'boolean') return null; const ms = RT.date(v); if (ms == null) return null; const hasT = typeof v === 'object' && v && 'd' in v ? !!v.t : /\d{1,2}:\d{2}/.test(String(v)); return { day: Math.floor(ms / RT.DAY), min: Math.floor(ms / 60000), t: hasT }; };
      const keyDate = kN.map((j, i) => sample(N, j, isDateVal) && sample(O, kO[i], isDateVal));
      // a key is a list of parts; JSON keeps "p | q" + "r" apart from "p" + "q | r"
      const keyOf = (r, ix) => { const parts = []; for (let i = 0; i < ix.length; i++) { const v = r[ix[i]]; if (blank(v)) return null;
        if (keyDate[i]) { const d = dt(v); parts.push(d ? { s: d.t ? 'T' + d.min : 'D' + d.day, day: d.day, t: d.t } : { s: 'X' + RT.str(v).trim() }); } else parts.push({ s: 'S' + idOf(v) }); }
        return { k: JSON.stringify(parts.map((p) => p.s)), day: JSON.stringify(parts.map((p) => (p.day != null ? 'd' + p.day : p.s))), parts }; };
      const group = (t, ix) => { const m = new Map(), blanks = []; for (const r of t.rows) { const kk = keyOf(r, ix); if (!kk) { blanks.push(r); continue; } const e = m.get(kk.k) || m.set(kk.k, { kk, rows: [] }).get(kk.k); e.rows.push(r); } return { m, blanks }; };
      const GN = group(N, kN), GO = group(O, kO);
      // shared value columns, positions looked up once
      const keySetN = new Set(kN);
      const shared = []; N.cols.forEach((c, iN) => { if (keySetN.has(iN)) return; const iO = RT.ci(O, c); if (iO < 0 || kO.includes(iO)) return;
        const kind = sample(N, iN, isDateVal) && sample(O, iO, isDateVal) ? 'date' : sample(N, iN, isNumVal) && sample(O, iO, isNumVal) ? 'num' : 'text'; shared.push({ c, iN, iO, kind }); });
      const eps = 1e-9 * Math.max(1, tol);
      const cmp = (a, b, kind) => {
        const ba = blank(a), bb = blank(b); if (ba && bb) return 'same'; if (ba || bb) return 'changed';
        const sa = RT.str(a).trim(), sb = RT.str(b).trim(); if (sa === sb) return 'same';
        if (kind === 'num' && isNumVal(a) && isNumVal(b)) { const d = Math.abs(+sa - +sb); return d === 0 || d < tol - eps ? 'same' : 'changed'; }
        if (kind === 'date') { const da = dt(a), db = dt(b); if (da && db && da.t === db.t && (da.t ? da.min === db.min : da.day === db.day)) return 'samedate'; }
        return 'changed';
      };
      const sameRow = (r, o) => shared.every((s) => cmp(r[s.iN], o[s.iO], s.kind) !== 'changed');
      // pair keys that differ only by a date-only value against a date and time on the same day
      const onlyN = [...GN.m.keys()].filter((k) => !GO.m.has(k)), onlyO = [...GO.m.keys()].filter((k) => !GN.m.has(k));
      const cross = (pa, pb) => pa.every((p, i) => p.s === pb[i].s || (p.day != null && pb[i].day != null && p.day === pb[i].day && p.t !== pb[i].t));
      const pairN = new Map(), ambN = new Set(), ambO = new Set();
      if (keyDate.some(Boolean) && onlyN.length && onlyO.length) {
        const byDay = new Map(); for (const k of onlyO) { const e = GO.m.get(k); (byDay.get(e.kk.day) || byDay.set(e.kk.day, []).get(e.kk.day)).push(k); }
        const candO = new Map();
        for (const k of onlyN) { const e = GN.m.get(k); const c = (byDay.get(e.kk.day) || []).filter((ko) => cross(e.kk.parts, GO.m.get(ko).kk.parts)); if (c.length) { candO.set(k, c); } }
        const usedO = new Map(); for (const c of candO.values()) for (const ko of c) usedO.set(ko, (usedO.get(ko) || 0) + 1);
        for (const [k, c] of candO) { if (policy === 'day' && c.length === 1 && usedO.get(c[0]) === 1) pairN.set(k, c[0]); else { ambN.add(k); c.forEach((ko) => ambO.add(ko)); } }
      }
      const pairedO = new Set(pairN.values());
      // output
      const outCols = []; keys.forEach((k) => outCols.push(RT.uniq(String(N.cols[RT.ci(N, k)]), outCols)));
      ['Change', 'Column', 'Old value', 'New value'].forEach((c) => outCols.push(RT.uniq(c, outCols)));
      const out = []; const perCol = {}; let changedRows = 0, sameDateCells = 0, added = 0, removed = 0, addedRep = 0, removedRep = 0, crossN = 0;
      const kvN = (r) => kN.map((j) => r[j]), kvO = (r) => kO.map((j) => r[j]);
      const allCols = [...N.cols]; const goneIdx = []; O.cols.forEach((c, j) => { if (RT.ci(N, c) < 0) { goneIdx.push(j); allCols.push(RT.uniq(String(c), allCols)); } });
      const arCols = []; ['Change', ...allCols].forEach((c) => arCols.push(RT.uniq(String(c), arCols)));
      const arRows = [];
      const rowN = (r) => [...r, ...goneIdx.map(() => null)];
      const rowO = (o) => [...N.cols.map((c) => { const j = RT.ci(O, c); return j < 0 ? null : o[j]; }), ...goneIdx.map((j) => o[j])];
      const addRow = (r, label) => { out.push([...kvN(r), label, '', '', '']); arRows.push([label, ...rowN(r)]); };
      const remRow = (o, label) => { out.push([...kvO(o), label, '', '', '']); arRows.push([label, ...rowO(o)]); };
      const compare = (r, o) => { let ch = false; for (const s of shared) { const a = r[s.iN], b = o[s.iO]; const v = cmp(a, b, s.kind); if (v === 'same') continue;
        if (v === 'samedate') { sameDateCells++; out.push([...kvN(r), 'Same date, other format', s.c, RT.str(b), RT.str(a)]); continue; }
        ch = true; out.push([...kvN(r), 'Changed', s.c, RT.str(b), RT.str(a)]); perCol[s.c] = (perCol[s.c] || 0) + 1; } if (ch) changedRows++; };
      const repRows = [];
      for (const [k, e] of GN.m) {
        let oe = GO.m.get(k); if (!oe && pairN.has(k)) { oe = GO.m.get(pairN.get(k)); crossN++; }
        if (!oe) { if (ambN.has(k)) { for (const r of e.rows) { out.push([...kvN(r), 'Ambiguous: date only vs date and time, not compared', '', '', '']); arRows.push(['Ambiguous (new version)', ...rowN(r)]); } } else for (const r of e.rows) { addRow(r, 'Added'); added++; } continue; }
        if (e.rows.length === 1 && oe.rows.length === 1) { compare(e.rows[0], oe.rows[0]); continue; }
        // repeated key: identical rows are paired first; the rest are listed as added or removed
        const left = [...oe.rows]; const extraN = []; let pairs = 0;
        for (const r of e.rows) { const i = left.findIndex((o) => sameRow(r, o)); if (i >= 0) { left.splice(i, 1); pairs++; } else extraN.push(r); }
        extraN.forEach((r) => { addRow(r, 'Added (repeated key)'); addedRep++; }); left.forEach((o) => { remRow(o, 'Removed (repeated key)'); removedRep++; });
        repRows.push([...kvN(e.rows[0]), oe.rows.length, e.rows.length, pairs, extraN.length, left.length]);
      }
      for (const [k, oe] of GO.m) { if (GN.m.has(k) || pairedO.has(k)) continue; if (ambO.has(k)) { for (const o of oe.rows) { out.push([...kvO(o), 'Ambiguous: date only vs date and time, not compared', '', '', '']); arRows.push(['Ambiguous (old version)', ...rowO(o)]); } } else for (const o of oe.rows) { remRow(o, 'Removed'); removed++; } }
      for (const r of GN.blanks) { out.push([...kvN(r), 'Not compared: blank key (new version)', '', '', '']); arRows.push(['Blank key (new version)', ...rowN(r)]); }
      for (const o of GO.blanks) { out.push([...kvO(o), 'Not compared: blank key (old version)', '', '', '']); arRows.push(['Blank key (old version)', ...rowO(o)]); }
      const repKeys = repRows.length;
      const newCols = N.cols.filter((c) => RT.ci(O, c) < 0), goneCols = O.cols.filter((c) => RT.ci(N, c) < 0);
      const dateKeys = keys.filter((_, i) => keyDate[i]); const dateVals = shared.filter((s) => s.kind === 'date').map((s) => s.c);
      const notes = [];
      if (I.main === I.other) notes.push('The new and old version are the same table. Check that this is what you want.');
      notes.push(`Rows matched by ${keys.join(' + ')}. Keys are compared exactly after trimming spaces: leading zeros and letter case count, numbers are not rounded, a blank key is never matched.`);
      if (newCols.length) notes.push(`New columns: ${newCols.join(', ')}.`);
      if (goneCols.length) notes.push(`Columns no longer there: ${goneCols.join(', ')}.`);
      if (repKeys) notes.push(`${repKeys} keys appear on more than one row in at least one version. Identical rows were paired; the rest are listed as added or removed (see "Repeated keys"). Add a key column (such as the date or lab) so each row is unique.`);
      if (GN.blanks.length || GO.blanks.length) notes.push(`${GN.blanks.length} new-version rows and ${GO.blanks.length} old-version rows have a blank key and were not compared.`);
      if (dateKeys.length) notes.push(`Compared as dates: ${dateKeys.join(', ')}. Date-only values match by calendar day and date-and-time values to the minute; date only against date and time: ${policy === 'day' ? 'matched by calendar day (your choice)' : 'not matched, flagged as ambiguous'}.`);
      if (ambN.size || ambO.size) notes.push(`${ambN.size} new-version keys and ${ambO.size} old-version keys were not compared because one version had only a date and the other a date and time on that day. Choose "Match them by calendar day" to compare them.`);
      if (crossN) notes.push(`${crossN} keys were matched by calendar day between a date-only value and a date and time, as chosen.`);
      if (sameDateCells) notes.push(`${sameDateCells} cells hold the same date written another way; they are listed as "Same date, other format" and not counted as changes.`);
      if (dateVals.length) notes.push(`Value columns compared as dates: ${dateVals.join(', ')}.`);
      notes.push(`Numbers are compared as numbers only in number columns${tol ? `, ignoring differences smaller than ${tol}` : ''}; text with a leading zero (such as a ZIP code) and code columns are compared as text, so "02134" and "2134" differ.`);
      notes.push('In a pipeline, the next step receives this change list, not the data.');
      const nChanged = Object.values(perCol).reduce((a, b) => a + b, 0);
      return { table: RT.table(outCols, out),
        extras: [{ name: 'Added and removed rows', table: RT.table(arCols, arRows) }, ...(repKeys ? [{ name: 'Repeated keys', table: RT.table([...outCols.slice(0, keys.length), 'Rows in old version', 'Rows in new version', 'Identical pairs', 'Added', 'Removed'], repRows) }] : [])],
        report: [RT.tiles([[added + addedRep, 'rows added'], [removed + removedRep, 'rows removed'], [changedRows, 'rows changed'], [nChanged, 'cells changed'], [repKeys, 'keys on several rows'], [GN.blanks.length + GO.blanks.length, 'rows with a blank key'], ...(dateKeys.length ? [[ambN.size + ambO.size, 'keys ambiguous (date vs date and time)']] : [])]),
          Object.keys(perCol).length ? RT.bars('Changed cells per column', Object.entries(perCol).sort((a, b) => b[1] - a[1])) : RT.note('No cell changed in rows found in both versions.'),
          ...notes.map((n) => RT.note(n))],
        log: [`Compared on ${keys.join(' + ')}: ${added + addedRep} rows added, ${removed + removedRep} removed, ${changedRows} changed (${nChanged} cells).`] };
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
      // shared fixes A (exact IDs; a blank ID never matches) and D (exposure rows not used are counted and listed with the reason;
      // only a blank stop date means "still on"; an unreadable stop date leaves that row out)
      const xm = RT.ci(X, P.mrn2), xs = RT.ci(X, P.xs), xe = RT.ci(X, P.xe); const notUsed = []; const usedRow = new Set();
      const cohortIds = new Set(C.rows.map((r) => RT.mrn(r[cm])).filter(Boolean));
      const per = new Map();
      X.rows.forEach((x, i) => {
        const m = RT.mrn(x[xm]); const why = !m ? 'no patient ID' : !cohortIds.has(m) ? 'patient not in the cohort' : RT.date(x[xs]) == null ? 'start date missing or unreadable' : xe >= 0 && !RT.blank(x[xe]) && RT.date(x[xe]) == null ? 'stop date unreadable' : xe >= 0 && RT.date(x[xe]) != null && RT.date(x[xe]) < RT.date(x[xs]) ? 'stop before start' : '';
        if (why) { notUsed.push([i + 1, RT.str(x[xm]), RT.str(x[xs]), xe >= 0 ? RT.str(x[xe]) : '', why]); return; }
        (per.get(m) || per.set(m, []).get(m)).push([x, i]);
      });
      const other = P.keep ? C.cols.map((c, j) => j).filter((j) => ![cm, cs, ce, cv].includes(j)) : [];
      const rows = []; let skipped = 0, nExp = 0, blankC = 0;
      for (const r of C.rows) {
        const s = RT.date(r[cs]), e = RT.date(r[ce]); if (s == null || e == null || e <= s) { skipped++; continue; }
        const T = RT.days(s, e), ev = RT.truthy(r[cv]) === true || RT.num(r[cv]) === 1 ? 1 : 0;
        const m = RT.mrn(r[cm]); if (!m) blankC++;
        const ivs = (m ? per.get(m) || [] : []).map(([x, i]) => { const a = RT.date(x[xs]); const b = xe >= 0 ? RT.date(x[xe]) : null; const v = [Math.max(0, RT.days(s, a)), b == null ? T : Math.min(T, RT.days(s, b))]; if (v[1] > v[0]) usedRow.add(i); return v; }).filter((v) => v[1] > v[0]).sort((a, b) => a[0] - b[0]);
        const merged = []; for (const v of ivs) { const l = merged[merged.length - 1]; if (l && v[0] <= l[1]) l[1] = Math.max(l[1], v[1]); else merged.push([...v]); }
        if (merged.length) nExp++;
        const cuts = [0]; for (const [a, b] of merged) cuts.push(a, b); cuts.push(T);
        const pts = [...new Set(cuts)].filter((x) => x >= 0 && x <= T).sort((a, b) => a - b);
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k], b = pts[k + 1]; const on = merged.some(([x, y]) => a >= x && b <= y) ? 1 : 0;
          rows.push([r[cm], a, b, on, b === T ? ev : 0, ...other.map((j) => r[j])]);
        }
      }
      for (const [, list] of per) for (const [x, i] of list) if (!usedRow.has(i)) notUsed.push([i + 1, RT.str(x[xm]), RT.str(x[xs]), xe >= 0 ? RT.str(x[xe]) : '', 'outside follow-up, or the patient was skipped']);
      notUsed.sort((a, b) => a[0] - b[0]);
      const why = new Map(); notUsed.forEach((r) => why.set(r[4], (why.get(r[4]) || 0) + 1));
      const tvNotes = [];
      if (notUsed.length) tvNotes.push(`${notUsed.length} exposure row${notUsed.length > 1 ? 's were' : ' was'} not used: ${[...why].map(([k, n]) => `${n} ${k}`).join('; ')}. See "Exposure rows not used".`);
      if (blankC) tvNotes.push(`${blankC} cohort row${blankC > 1 ? 's have' : ' has'} no patient ID; ${blankC > 1 ? 'they get' : 'it gets'} no exposure (a blank ID never matches).`);
      return { table: RT.table(['MRN', 'Start (days)', 'Stop (days)', 'Exposed', 'Event', ...other.map((j) => C.cols[j])], rows), extras: notUsed.length ? [{ name: 'Exposure rows not used', table: RT.table(['Exposure row', 'Patient ID', 'Start', 'Stop', 'Reason'], notUsed) }] : [],
        report: [RT.tiles([[C.rows.length - skipped, 'patients'], [rows.length, 'periods'], [nExp, 'patients ever exposed'], [skipped, 'skipped (dates missing or end before start)'], [notUsed.length, 'exposure rows not used']]), ...tvNotes.map((x) => RT.note(x)), RT.note('Times are days from the follow-up start. Overlapping exposure periods were merged. In R: coxph(Surv(start, stop, event) ~ exposed, data = ...).')] };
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
      if (P.how === 'code' && terms.bad.length) throw new Error(`TAL could not read ${terms.bad.map((x) => `"${x}"`).join(', ')} as a code or range. Type it another way (for example I60-I69 or A00-B99).`); // shared fix I
      if (!terms.length) throw new Error('Type at least one code or word.');
      if (+P.minN > 1 && (P.within === '' || P.within == null)) throw new Error('Fill in "...within this many days" (0 means the same day).'); // shared fix J
      const res = P.how === 'regex' ? terms.map((x) => new RegExp(x, 'i')) : null;
      const hit = (v) => (P.how === 'code' ? RT.codeHit(v, terms) : P.how === 'text' ? terms.some((x) => RT.lc(v).includes(x.toLowerCase())) : res.some((re) => re.test(RT.str(v))));
      const lo = RT.date(P.from), hi = RT.date(P.to); let badDate = 0;
      const ev = t.rows.filter((r) => hit(r[iw])).map((r) => ({ m: RT.mrn(r[im]), d: RT.date(r[id]), w: RT.str(r[iw]) })).filter((x) => { if (x.d == null) { badDate++; return false; } return (lo == null || x.d >= lo) && (hi == null || x.d <= hi + RT.DAY - 1); });
      const rows = []; const N = Math.max(1, +P.minN || 1), W = +P.within || 0; const blankEv = ev.filter((x) => !x.m).length; // shared fix A: blank IDs never form a patient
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
        report: [RT.tiles([[allM.size, 'patients in the table'], [rows.length, 'with an index date'], [ev.length, 'matching events'], [badDate, 'matches with no usable date'], [blankEv, 'matches with a blank patient ID (not used)']]), RT.note(N > 1 ? `Index = the first of ${N} qualifying events within ${W} days.` : ''), ...(P.how === 'code' && terms.some((x) => typeof x !== 'string') ? [RT.note(`Code ranges read as: ${RT.codeText(terms.filter((x) => typeof x !== 'string'))} (every code from the first to the last, inclusive).`)] : [])] };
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
        const k = RT.mrn(r[im]); if (!k) continue; (per.get(k) || per.set(k, []).get(k)).push({ s, e, lab }); // shared fix A: a blank ID never matches
      }
      const labs = [...new Set([...per.values()].flat().map((x) => x.lab))].sort();
      const out = RT.copy(A), ia = RT.ci(A, P.anchor), iam = RT.ci(A, P.mrn), L = (+P.look || 0) * RT.DAY;
      const cnt = {};
      for (const lab of labs) {
        const at = [], inLb = [], since = [], sinceStop = [];
        for (const r of A.rows) {
          const a = RT.date(r[ia]); const list = (per.get(RT.mrn(r[iam]) || '\u0000') || []).filter((x) => x.lab === lab);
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
      if (I.other && P.emrn && P.edate) { const X = I.other, xm = RT.ci(X, P.emrn), xd = RT.ci(X, P.edate); evMap = RT.groupBy(X.rows.map((r) => [RT.mrn(r[xm]), RT.date(r[xd])]).filter((x) => x[0] && x[1] != null), (x) => x[0]); }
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
  const Core = root.RTHarmCore || require('./harmcore.js');
  RT.HARM_CORE = Core;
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
  // Dec 16: settings saved before Dec 15 must not run around approval. The earlier engine is kept only to read, on a copy of the table,
  // what it would have written (for the migration preview); its result is never returned. Every call by its old names
  // ("harmonize-v1", "recode") goes through the approval-controlled harmonizer.
  const legacyRun = harmTool.run;
  harmTool.params.push({ key: 'recipes', type: 'obj', hide: true, def: null, label: 'recipes' }, { key: 'migration', type: 'obj', hide: true, def: null, label: 'migration' });
  harmTool.run = (I, P, ctx) => RT.byId.harmonize.run(I, { ...P, legacyTool: P.legacyTool || true }, ctx);
  RT.RECODE_PRESETS = HM.KINDS;
  /* The harmonizer: one flow for every column, no column types (Dec 15 redesign).
     1 pick columns, 2 see the groups, 3 edit them, 4 name number codes, 5 optional name suggestions, 6 recipe, 7 output and log. */
  const GHOW = { recipe: 'Your recipe', spelling: 'Same words', same: 'Same name', typo: 'Close spelling (check)', abbrev: 'Short form (check)', contains: 'Contains the name (check)', rule: 'Ready-made list (check)', wordorder: 'Same words, other order (check)', ambiguous: 'Fits more than one category', origin: 'A nationality or place, not a race', censored: 'A limit such as <5 (check)', range: 'In this range', unsorted: 'Not sorted yet', blank: 'Missing', notstated: 'Not stated', misscode: 'Missing code', code: 'Number code' };
  RT.HARM_GHOW = GHOW;
  const LEG_DEF = Object.fromEntries(harmTool.params.map((p) => [p.key, p.def]));
  const legacy = (P) => !P.recipes && !!(P.col || P.preset || P.rules || P.custom || P.split || (P.tpl && Object.keys(P.tpl).length) || (P.kinds && Object.keys(P.kinds).length) || (Array.isArray(P.map) && P.map.length)
    || (P.style && P.style !== 'words') || (P.raceStd && P.raceStd !== '1997') || P.unk === 'blank' || (P.case && P.case !== 'keep') || +P.minn > 0 || (P.unmatched && P.unmatched !== 'keep'));
  const hid = (key, type, def) => ({ key, type, hide: true, def, label: key });
  const cellStr = (v) => (v == null ? null : RT.str(v));
  // ---------- migration of settings saved before Dec 15 ----------
  const MIG_COLS = ['Column', 'Migration status', 'Approval status', 'Mapping version', 'Data fingerprint', 'Earlier settings fingerprint', 'Flags for manual review', 'Migrated at', 'Approved at'];
  const MISS_CAT = /^(unknown|unknown or not reported|not reported|not stated|not recorded|declined|refused|missing|prefer not to say|unknown or declined)$/i;
  const NOT_LEG = ['recipes', 'migration', 'legacyTool'];
  const migratePreview = (I, P) => {
    const T0 = I.main; const t = RT.copy(T0);
    const Q = { ...LEG_DEF }; for (const [k, v] of Object.entries(P)) if (v != null && v !== '') Q[k] = v;
    for (const k of NOT_LEG) delete Q[k];
    const settingsPrint = 's' + Core.hash(Core.stable(Q));
    const tool = typeof P.legacyTool === 'string' && P.legacyTool ? P.legacyTool : (Q.col || Q.preset) && !(Q.cols && Q.cols.length) ? 'recode' : 'harmonize';
    const from = tool === 'recode' ? 'Free-text recoder' : 'earlier harmonizer';
    // what the earlier engine would write, read on a copy and never returned
    let L = null, lerr = '';
    try { L = legacyRun({ ...I, main: RT.copy(T0) }, { ...Q }); } catch (e) { lerr = e.message || String(e); }
    const vm = L && Array.isArray(L.extras) ? L.extras.find((e) => e.name === 'Value map') : null;
    const VC = vm ? vm.table.cols : []; const vi = (n) => VC.indexOf(n);
    const vrows = vm ? vm.table.rows : [];
    const cols = [];
    for (const r of vrows) { const j = RT.ci(t, RT.str(r[vi('Column')])); if (j >= 0 && !cols.includes(t.cols[j])) cols.push(t.cols[j]); }
    if (!vm) for (const c of [...(Array.isArray(Q.cols) ? Q.cols : []), Q.col].filter(Boolean)) { const j = RT.ci(t, c); if (j >= 0 && !cols.includes(t.cols[j])) cols.push(t.cols[j]); }
    const okRows = !!(L && L.table && L.table.rows.length === T0.rows.length);
    const added = okRows ? L.table.cols.filter((c) => RT.ci(T0, c) < 0) : [];
    const key = (v) => (v == null ? '' : HM.clean(String(v)));
    const recipes = {}, columns = [], prevRows = [];
    for (const col of cols) {
      const j = RT.ci(t, col); const cells = t.rows.map((r) => cellStr(r[j]));
      const flags = [];
      const mine = vrows.filter((r) => RT.lc(RT.str(r[vi('Column')])) === RT.lc(col));
      // where the earlier engine wrote this column: in place, under its own new name, or next to it
      let wcol = col;
      if (Q.name && RT.lc(Q.col) === RT.lc(col)) { wcol = added.find((c) => RT.lc(c) === RT.lc(Q.name)) || null; flags.push(`The ${from} wrote this column into a new column named "${Q.name}". The new harmonizer writes in place of the column or as "${col} (harmonized)".`); }
      else if (Q.out === 'add') { wcol = added.find((c) => RT.lc(c).startsWith(RT.lc(col)) && !/[:_]/.test(c.slice(col.length))) || null; flags.push(`The ${from} wrote the result as a new column next to "${col}". Choose "As a new column next to it" again if you want that.`); }
      const wj = okRows && wcol ? RT.ci(L.table, wcol) : -1;
      const wrote = new Map();
      if (wj >= 0) T0.rows.forEach((r, i) => { const k = key(r[j]); if (k && !wrote.has(k)) { const v = L.table.rows[i][wj]; wrote.set(k, v == null ? '' : RT.str(v)); } });
      if (!okRows) flags.push(lerr ? `The earlier settings could not be read (${lerr}), so the preview cannot show what they wrote.` : 'The earlier settings changed the number of rows, so the preview cannot line them up.');
      // categories named by what the earlier engine wrote; only spellings you wrote yourself are kept as yours
      const cats = [], byName = new Map(), toOf = new Map(), multiEx = [], blanked = [], missWords = new Set();
      const tplMine = Q.tpl && typeof Q.tpl === 'object' && Object.keys(Q.tpl).some((k) => RT.lc(k) === RT.lc(col));
      for (const r of mine) {
        const raw = key(r[vi('Value as written')]); const to = String(r[vi('Becomes')] == null ? '' : r[vi('Becomes')]).trim(); const how = RT.str(r[vi('How')] || '');
        if (!raw) continue;
        if (how === HOW.multi) { multiEx.push(raw); continue; }
        if (!to || to === '(blank)') { if (how !== HOW.notstated && how !== HOW.blank) blanked.push(raw); continue; }
        if (how === HOW.notstated || MISS_CAT.test(to)) { if (wrote.get(raw)) missWords.add(wrote.get(raw)); continue; }
        if (!byName.has(RT.lc(to))) { const c = { name: to, values: [], code: '' }; byName.set(RT.lc(to), c); cats.push(c); }
        if (how === HOW.yours || (how === HOW.template && tplMine)) byName.get(RT.lc(to)).values.push(raw);
        toOf.set(raw, to);
      }
      // earlier codes (such as 1 and 0) are carried over as codes, read from what the earlier engine actually wrote
      let output = 'name';
      if (Q.style && Q.style !== 'words') {
        for (const c of cats) { const ws = new Set([...toOf].filter(([, to]) => to === c.name).map(([raw]) => wrote.get(raw)).filter((v) => v != null)); if (ws.size === 1) { const v = [...ws][0]; if (v !== '' && v !== c.name) c.code = v; } }
        if (cats.some((c) => c.code)) { output = 'code'; const no = cats.filter((c) => !c.code).map((c) => c.name); if (no.length) flags.push(`The earlier settings wrote codes for some categories but none for ${no.join(', ')}. Choose their codes.`); }
      }
      if (+Q.minn > 0) flags.push(`The earlier settings put answers seen fewer than ${+Q.minn} times into "Other". The new harmonizer never merges answers by how often they occur: decide where they go.`);
      if (Q.unmatched && Q.unmatched !== 'keep') flags.push(`The earlier settings made answers that matched nothing ${Q.unmatched === 'blank' ? 'blank' : `"${Q.other || 'Other'}"`}. The new harmonizer keeps them in "Not sorted yet" until you decide.`);
      if (Q.split && /race|ethnic/i.test(col)) flags.push('The earlier settings added a yes/no (0/1) column for each race. In the new harmonizer you choose 0/1 columns in Codes; check how several races in one cell should count.');
      if (Q.case && Q.case !== 'keep') flags.push(`The earlier settings changed letter case (${Q.case}). Category names are now written exactly as you name them.`);
      if (blanked.length) flags.push(`The earlier settings made ${blanked.length} ${blanked.length === 1 ? 'answer' : 'answers'} blank that are not missing answers (for example "${blanked[0]}"). Decide whether they are missing or belong to a category.`);
      if (multiEx.length) flags.push(`Cells with several answers (for example "${multiEx[0]}") were written as one category. Choose how several answers in one cell are read.`);
      if (missWords.size) flags.push(`The earlier settings wrote missing answers as words (${[...missWords].slice(0, 3).map((x) => `"${x}"`).join(', ')}). The proposal leaves them blank until you choose how missing answers are written.`);
      const recipe = HM.tidyRecipe({ src: 'mine', groups: cats.map((c) => ({ name: c.name, values: c.values, code: c.code })), output, missingOut: 'blank', origin: { from, tool, settings: settingsPrint, engine: 'harmonize-v1' } });
      recipes[col] = recipe;
      // the new proposal next to the earlier result, entry by entry
      const res = HM.groupColumn(cells, { recipe, fuzzy: P.fuzzy, num9: !!P.num9, colName: col, parseDate: (s) => RT.date(s) });
      const prop = new Map(); for (const g of res.groups || []) for (const v of g.values) prop.set(v[0], { g, how: v[2] });
      const counts = new Map(); for (const c of cells) { const k = key(c); if (k) counts.set(k, (counts.get(k) || 0) + 1); }
      let diff = 0, review = 0;
      for (const [raw, n] of [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
        const pr = prop.get(raw); const lw = wj >= 0 ? (wrote.has(raw) ? wrote.get(raw) : '') : null;
        let np = 'Not sorted yet', nv = null, why = '';
        if (pr && !pr.g.unsorted) {
          if (pr.g.missing) { nv = res.missingOut === 'name' ? pr.g.name : ''; np = `${pr.g.name} (missing, written ${nv === '' ? 'blank' : `"${nv}"`})`; }
          else { const cd = Core.codeOf(pr.g); const useCode = res.output === 'code' && cd != null && cd !== ''; nv = useCode ? String(cd) : pr.g.name; np = useCode ? `${cd} = ${pr.g.name}` : pr.g.name; }
          if (HM.CHECK_HOWS.has(pr.how) || pr.how === 'ambiguous' || pr.how === 'origin') why = `a suggestion to confirm (${String(GHOW[pr.how] || pr.how).replace(/ \(check\)$/, '').toLowerCase()})`;
        } else why = pr && pr.how === 'origin' ? 'not sorted yet: a nationality or place, not a race' : pr && pr.how === 'ambiguous' ? 'not sorted yet: fits more than one category' : 'not sorted yet';
        const same = lw != null && nv != null && nv === lw;
        if (!same) { diff++; if (!why) why = 'differs from the earlier result'; }
        if (why) review++;
        prevRows.push([col, raw, n, lw == null ? '(could not be read)' : lw === '' ? '(blank)' : lw, np, same ? 'Yes' : 'No', why ? `Yes: ${why}` : 'No']);
      }
      columns.push({ col, flags, status: flags.length ? 'Needs manual review' : 'Migrated, waiting for approval', differ: diff, review, wroteTo: wcol || '' });
    }
    const record = { from, tool, settings: settingsPrint, engine: Core.ENGINE, status: 'migrated', columns: columns.map((c) => ({ col: c.col, status: c.status, flags: c.flags.slice() })) };
    const migration = { from, tool, settingsPrint, recipes, columns, record };
    const intro = `These settings were saved by the ${from} before Dec 15. They no longer run on their own, and nothing in this table was changed.`;
    if (!cols.length) return { table: t, tableName: 'Unchanged', extras: [], migration, report: [RT.note(`${intro} They change no column of this table, so there is nothing to migrate.`)], log: [`Settings from the ${from}: they change no column of this table. Nothing was changed.`] };
    const out = RT.byId.harmonize.run(I, { ...P, cols, recipes, migration: null, legacyTool: '', out: 'replace' });
    const tl = (out.extras.find((e) => e.name === 'Transformation log') || { table: { rows: [] } }).table.rows;
    const logRows = columns.map((c) => { const r = tl.find((x) => x[0] === c.col) || []; return [c.col, c.status, 'Waiting for approval', r[3] || '', r[4] || '', settingsPrint, c.flags.join(' | ') || 'None', 'Not yet: saved when you first edit or approve', '']; });
    out.extras.unshift({ name: 'Migration preview', table: RT.table(['Column', 'Value as written', 'Rows', 'Earlier harmonizer wrote', 'New proposal', 'Same?', 'Needs review'], prevRows) },
      { name: 'Migration log', table: RT.table(MIG_COLS, logRows) });
    out.table = t; out.tableName = 'Unchanged'; out.migration = migration;
    const nFlag = columns.filter((c) => c.flags.length).length;
    out.report = [RT.note(`${intro} Each column below shows the new proposal; the "Migration preview" sheet puts it next to what the earlier settings wrote. Check and approve each column to apply it.${nFlag ? ` ${nFlag} ${nFlag === 1 ? 'column is' : 'columns are'} flagged for manual review (see "Migration log").` : ''}`), ...out.report];
    out.log = [`Settings from the ${from} (fingerprint ${settingsPrint}) were not run. Nothing was changed; ${cols.length} ${cols.length === 1 ? 'column waits' : 'columns wait'} for approval.`, ...columns.flatMap((c) => c.flags.map((f) => `${c.col}: ${f}`)), ...out.log];
    return out;
  };
  RT.tool({
    id: 'harmonize', group: 'clean', name: 'Category harmonizer', icon: 'equal',
    desc: 'Turns any column into clean categories, then into the codes you choose: words, several answers per cell, numbers into ranges and dates into periods.',
    inputs: [{ key: 'main', label: 'Table' }],
    params: [{ key: 'cols', label: 'Columns to tidy (leave empty to see every column first)', type: 'cols' },
      { key: 'fuzzy', label: 'Group close spellings and short forms', type: 'select', def: 'normal', options: [['normal', 'Yes (1 to 2 letters off)'], ['loose', 'Yes, more loosely'], ['off', 'No, same words only']] },
      { key: 'num9', label: 'Treat 99, 999, -999 and 9999 as missing', type: 'bool', def: false },
      { key: 'out', label: 'Write the result', type: 'select', def: 'replace', options: [['replace', 'In place of the column'], ['add', 'As a new column next to it']] },
      hid('recipes', 'obj', null), hid('migration', 'obj', null), hid('legacyTool', 'text', ''),
      // settings of the earlier harmonizer and the Free-text recoder, so their saved pipelines still run
      hid('col', 'text', ''), hid('preset', 'text', ''), hid('rules', 'text', ''), hid('other', 'text', ''), hid('name', 'text', ''), hid('custom', 'text', ''), hid('missing', 'bool', true),
      hid('tpl', 'obj', null), hid('kinds', 'obj', null), hid('map', 'list', []), hid('split', 'bool', false), hid('style', 'text', ''), hid('raceStd', 'text', ''), hid('multi', 'text', ''), hid('smk', 'text', ''),
      hid('unk', 'text', ''), hid('blanks', 'bool', true), hid('unmatched', 'text', ''), hid('case', 'text', ''), hid('minn', 'num', 0)],
    run(I, P) {
      if (!['normal', 'loose', 'off'].includes(P.fuzzy)) P = { ...P, fuzzy: 'normal' };
      // settings saved by the earlier harmonizer or the Free-text recoder: never run, only previewed next to the new proposal
      if (!P.recipes && (legacy(P) || P.legacyTool)) return migratePreview(I, P);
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
      const blocks = [], logRows = [], mapRows = [], addCols = [], recOut = [], bookRows = [], notes = [], valRows = [], missRows0 = [], trRows = [], dictRows = []; const allCols = t.cols.slice();
      let changed = 0, missRows = 0, checkN = 0, unsortedN = 0, applied = 0, waiting = 0, blocked = 0;
      const gopt = { fuzzy: P.fuzzy, num9: !!P.num9 };
      const STATE = { current: 'Approved and applied', none: 'Not approved: column unchanged', legacy: 'Approved in an earlier version: approve again', edited: 'Changed since approval: column unchanged', otherdata: 'Approved on other data: column unchanged', changed: 'Result changed since approval: column unchanged', invalid: 'Fails validation: column unchanged', failed: 'Integrity check failed: column unchanged', keep: 'Left as it is' };
      const PILE = { block: 'Not written (blocks approval)', blank: 'Left blank', separate: 'Left blank, text kept in a separate column' };
      for (const col of cols) {
        const j = RT.ci(t, col); const cells = t.rows.map((r) => cellStr(r[j]));
        const recipe = recs[col] || recs[Object.keys(recs).find((k) => k.toLowerCase() === col.toLowerCase())] || null;
        const opt = { ...gopt, col, parseDate: (s) => RT.date(s) };
        const res = HM.groupColumn(cells, { recipe, fuzzy: P.fuzzy, num9: !!P.num9, colName: col, parseDate: opt.parseDate });
        if (res.kind === 'keep') {
          blocks.push({ col, ...res, allCols, recipe, state: 'keep', why: res.typeAdvice ? res.typeAdvice.why : '' });
          recOut.push({ column: col, recipe: HM.recipeFrom({ ...res, recipe }) });
          trRows.push([col, STATE.keep, 'No', '', '', '', cells.length]); dictRows.push([col, col, 'Unchanged', '', res.typeAdvice ? res.typeAdvice.why : '']);
          continue;
        }
        const run = Core.run(cells, recipe, { ...opt, res });
        const tr = run.exec || Core.transform(cells, res);
        const G = res.groups; const out = res.output || 'name';
        const real = G.filter((g) => !g.missing && !g.unsorted && !g.multi);
        const codeOf = Core.codeOf;
        // the recipe as it stands now, and the approval record it would get (only when it passes validation)
        const proposed = HM.recipeFrom({ ...res, recipe });
        const rec = run.ok ? null : Core.approvalRecord(cells, proposed, opt);
        if (run.ok) {
          applied++;
          const vals = tr.main;
          if (P.out === 'add') addCols.push([`${col} (harmonized)`, j, vals]); else t.rows.forEach((r, i) => { r[j] = vals[i]; });
          vals.forEach((v, i) => { if (v !== cells[i] && !(v == null && cells[i] == null)) changed++; });
          if (tr.extra) addCols.push([`${col} code`, j + (P.out === 'add' ? 0.5 : 0), tr.extra]);
          tr.dummies.forEach(([name, v], k) => addCols.push([`${col}_${name.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')}`, j + 0.5 + k * 1e-3, v]));
          if (tr.separate) addCols.push([`${col} not mapped`, j + 0.9, tr.separate]);
          const typ = out === 'code' ? (tr.codes.some((v) => typeof v === 'number') ? 'Number codes' : 'Letter codes') : out === 'dummies' ? 'Unchanged (0/1 columns added)' : 'Category names';
          dictRows.push([P.out === 'add' ? `${col} (harmonized)` : col, col, typ, (out === 'code' ? G.filter((g) => !g.unsorted).map((g) => { const c = g.missing ? (g.ocode !== '' ? g.ocode : '') : codeOf(g); return `${c == null ? '' : c} = ${g.name}${g.missing ? ' (missing)' : ''}`; }) : real.map((g) => g.name)).join('; '), `Mapping version ${run.version}`]);
          if (tr.extra) dictRows.push([`${col} code`, col, tr.extra.some((v) => typeof v === 'number') ? 'Number codes' : 'Letter codes', G.filter((g) => !g.unsorted).map((g) => { const c = g.missing ? (g.ocode !== '' ? g.ocode : '') : codeOf(g); return `${c == null ? '' : c} = ${g.name}`; }).join('; '), '']);
          tr.dummies.forEach(([name]) => dictRows.push([`${col}_${name.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')}`, col, '0/1', `1 = ${name}, 0 = another category, blank = missing or not sorted`, res.ref ? `Reference: ${res.ref}` : '']));
          if (tr.separate) dictRows.push([`${col} not mapped`, col, 'Text as written', 'Entries that were not sorted into a category', res.pileWhy || '']);
        } else {
          if (run.validation.errors.length) blocked++; else waiting++;
          dictRows.push([col, col, 'Unchanged', '', STATE[run.state] || run.state]);
        }
        trRows.push([col, STATE[run.state] || run.state, run.ok ? 'Yes' : 'No', run.version, run.data, recipe && recipe.approval ? recipe.approval.at : '', cells.length]);
        checkN += res.unsure; unsortedN += res.unsorted; for (const m of G.filter((g) => g.missing)) missRows += m.n;
        for (const e of run.validation.errors) valRows.push([col, 'Blocking error', e.msg]);
        for (const w of run.validation.warnings) valRows.push([col, 'Warning', w.msg]);
        for (const p of run.validation.passed) valRows.push([col, 'Passed', p.msg]);
        const ex = (g) => (g.lo != null && res.kind === 'numbers' ? `lowest ${+g.lo.toFixed(4)}, highest ${+g.hi.toFixed(4)}` : g.values.slice(0, 6).map((v) => v[0]).join('; '));
        for (const g of G) if (!g.unsorted) bookRows.push([col, g.missing ? (g.ocode !== '' ? HM.codeValue(g.ocode) : '') : (() => { const c = codeOf(g); return c == null ? '' : c; })(), g.missing ? `${g.name} (missing)` : g.name, g.n, ex(g)]);
        for (const g of G) for (const [raw, n, how, note] of g.values) (run.ok ? logRows : mapRows).push([col, raw, n, g.unsorted ? PILE[res.pileRule] || PILE.block : g.missing ? (res.missingOut === 'name' ? g.name : '(blank)') : g.name, g.unsorted ? '' : g.missing ? (g.ocode !== '' ? g.ocode : '') : (() => { const c = codeOf(g); return c == null ? '' : c; })(), GHOW[how] || how, HM.CHECK_HOWS.has(how) ? 'Yes' : 'No', note || '']);
        for (const g of G.filter((x) => x.missing)) for (const [raw, n] of g.values) missRows0.push([col, g.name, raw === '' ? '(empty cell)' : raw, n, cells.length ? RT.round((n / cells.length) * 100, 1) : 0, HM.missTypeWhy(raw)[1], res.missingOut === 'name' ? g.name : g.ocode !== '' ? g.ocode : '(blank)']);
        if (run.ok) notes.push(`${col}: applied mapping version ${run.version}.`);
        else notes.push(`${col}: ${STATE[run.state] || run.state}.${run.validation.errors.length ? ` ${run.validation.errors.length} blocking ${run.validation.errors.length === 1 ? 'error' : 'errors'}.` : ''}`);
        const noCode = run.validation.errors.find((e) => e.id === 'nocode') ? 1 : 0; const dupE = run.validation.errors.find((e) => e.id === 'dupcode');
        const used = res.kind === 'words' || res.kind === 'multi' ? real.filter((g) => g.n > 0) : real; const schemes = HM.schemes(used, { ordered: res.ordered, counts: used.map((g) => g.n) });
        const preview = { rows: cells.length, sorted: tr.X.filter((x) => x.cats).length, missing: tr.X.filter((x) => x.miss).length, pile: tr.X.filter((x) => x.pile).length };
        blocks.push({ col, ...res, recipe, noCode, dup: dupE ? dupE.codes || [] : [], schemes, allCols, libs: HM.LISTS.map((L) => [L.id, L.name]),
          state: run.state, why: run.why, applied: run.ok, validation: run.validation, version: run.version, dataPrint: run.data, preview,
          proposed, proposal: rec && rec.ok ? rec.approval : null, approvedAt: recipe && recipe.approval ? recipe.approval.at : '' });
        recOut.push({ column: col, recipe: proposed });
      }
      addCols.sort((a, b) => b[1] - a[1]);
      for (const [name, j, vals] of addCols) { const at = Math.floor(j) + 1; t.cols.splice(at, 0, name); t.rows.forEach((r, i) => r.splice(at, 0, vals[i])); }
      const enc = new TextEncoder();
      const KW = { words: 'categories', multi: 'categories', numbers: 'ranges', dates: 'periods' };
      const meta = [['Engine', Core.ENGINE], ['Tool', 'TAL Category harmonizer'], ['Group close spellings', P.fuzzy || 'normal'], ['99, 999, -999, 9999 as missing', P.num9 ? 'Yes' : 'No'], ['Write the result', P.out === 'add' ? 'As a new column' : 'In place of the column'], ['Rows in the table', t.rows.length],
        ['Quantile rule', 'Hyndman and Fan type 7 over every row, rounded to 10 decimals; a value equal to a limit goes into the higher range'], ['Where the data was processed', 'In this browser only']];
      for (const b of blocks) meta.push([`Column "${b.col}"`, b.state === 'keep' ? 'Left as it is' : `mapping ${b.version}, data ${b.dataPrint}, ${STATE[b.state] || b.state}`]);
      const RES = { table: t, tableName: applied ? 'Harmonized' : 'Unchanged',
        extras: [{ name: 'Validation report', table: RT.table(['Column', 'Result', 'Check'], valRows) },
          { name: 'Code book', table: RT.table(['Column', 'Code', 'Category', 'Rows', 'Entries'], bookRows) },
          { name: 'Change log', table: RT.table(['Column', 'Value as written', 'Rows', 'Becomes', 'Code', 'How', 'Suggestion to confirm', 'Note'], logRows) },
          { name: 'Mapping dictionary', table: RT.table(['Column', 'Status', 'Value as written', 'Rows', 'Would become', 'Code', 'How', 'Suggestion to confirm', 'Note'], [...logRows.map((r) => [r[0], 'Applied', ...r.slice(1)]), ...mapRows.map((r) => [r[0], 'Not applied (waiting for approval)', ...r.slice(1)])]) },
          { name: 'Missingness report', table: RT.table(['Column', 'Missing kind', 'Value as written', 'Rows', '% of rows', 'Why this kind', 'Written as'], missRows0) },
          { name: 'Data dictionary', table: RT.table(['Column', 'From', 'Type', 'Values', 'Note'], dictRows) },
          { name: 'Transformation log', table: RT.table(['Column', 'Status', 'Applied', 'Mapping version', 'Data fingerprint', 'Approved at', 'Rows'], trRows) },
          { name: 'Reproducibility', table: RT.table(['Item', 'Value'], meta) }],
        report: [RT.tiles([[applied, 'columns applied'], [waiting, 'waiting for approval'], [blocked, 'with blocking errors'], [changed, 'cells changed'], [unsortedN, 'not sorted'], [checkN, 'to confirm']]),
          { type: 'groups', cols: blocks, file: { name: 'harmonizer-recipe.json', mime: 'application/json', data: enc.encode(HM.recipesToJson(recOut)) } }],
        log: [...notes, ...blocks.map((b) => b.kind === 'keep' ? `${b.col}: left unchanged.` : `${b.col}: ${b.distinct} entries became ${b.groups.filter((g) => !g.missing && !g.unsorted && !g.multi).length} ${KW[b.kind] || 'categories'}${b.groups.some((g) => g.missing) ? ' and missing kinds' : ''}.`)] };
      if (P.migration && typeof P.migration === 'object' && Array.isArray(P.migration.columns)) {
        const M = P.migration;
        const rows = M.columns.map((c) => { const r = trRows.find((x) => x[0] === c.col) || [];
          return [c.col, M.status === 'migrated' ? (c.flags && c.flags.length ? 'Migrated, flagged for manual review' : 'Migrated') : String(M.status || ''), r[2] === 'Yes' ? 'Approved' : r.length ? `Waiting for approval (${r[1]})` : 'Not in this step', r[3] || '', r[4] || '', M.settings || '', (c.flags || []).join(' | ') || 'None', M.at || '', r[2] === 'Yes' ? r[5] || '' : '']; });
        RES.extras.push({ name: 'Migration log', table: RT.table(MIG_COLS, rows) });
        RES.log.push(`Migrated from the ${M.from || 'earlier harmonizer'} on ${M.at || 'an earlier date'}; earlier settings ${M.settings || ''}. Only approved columns are applied.`);
      }
      return RES;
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
      const G = [], C = [], Gr = [], D = [], U = [], F = [], DD = [], PR = [], NT = []; const un = new Map(); const byGroup = new Map();
      // shared fix H (Tool 12 M4), flag only: text that says the drug is not taken is marked; the drug is still mapped as before
      const NOTTAKEN = /\b(allerg\w*|intoleran\w*|stopped|discontinued|d\/c'?d|held|on hold|not taking|no longer|refused|declined|never took)\b|^\s*no\s+\w/i;
      for (const r of t.rows) {
        const n = norm(r[j]); G.push(n.generic || ''); C.push(n.cls || ''); Gr.push(n.group || '');
        if (!n.matched && !RT.blank(r[j])) un.set(RT.str(r[j]), (un.get(RT.str(r[j])) || 0) + 1);
        if (n.group) byGroup.set(n.group, (byGroup.get(n.group) || 0) + 1);
        const d = RT.parseDose(js >= 0 ? `${RT.str(r[j])} ${RT.str(r[js])}` : r[j]); D.push(d.dose ?? ''); U.push(d.unit); F.push(d.perDay != null ? RT.round(d.perDay, 3) : ''); DD.push(d.daily ?? ''); PR.push(d.prn ? 'Yes' : ''); NT.push(n.matched && NOTTAKEN.test(`${RT.str(r[j])} ${js >= 0 ? RT.str(r[js]) : ''}`) ? 'Check' : '');
      }
      [['Generic name', G], ['Drug class', C], ['Drug group', Gr], ['Dose', D], ['Dose unit', U], ['Times per day', F], ['Daily dose', DD], ['As needed', PR], ['Possibly not taken', NT]].forEach(([n, v]) => RT.addCol(t, n, v)); const nNT = NT.filter(Boolean).length;
      return { table: t, extras: un.size ? [{ name: 'Not recognised', table: RT.table(['Medication text', 'Rows'], [...un].sort((a, b) => b[1] - a[1])) }] : [],
        report: [RT.tiles([[t.rows.length - [...un.values()].reduce((a, b) => a + b, 0), 'rows recognised'], [un.size, 'names not recognised']]), RT.bars('Rows per drug group', [...byGroup].sort((a, b) => b[1] - a[1])), ...(nNT ? [RT.note(`${nNT} row${nNT > 1 ? 's mention' : ' mentions'} an allergy, a stop or "no" next to the drug. They are still mapped to the drug; "Possibly not taken" marks them for checking.`)] : []), RT.note('The built-in list has about 190 drugs common in neurology and vascular research, not a full formulary. Add others as your own mappings.')] };
    },
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = RT;
})(typeof window !== 'undefined' ? window : globalThis);
