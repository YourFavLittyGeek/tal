/* Tools: lab data, combine and compare, cohort and follow-up, clean and recode. */
(function (root) {
  const RT = root.RT || require('./core.js');
  const REF = root.RTRef || require('./refdata.js');
  const St = root.RTStats || require('./stats.js');
  const E = RT.E;
  const { esc } = RT;
  const MRN = RT.MRN_COL; // the MRN first, a study ID or plain ID only when there is no MRN
  const MRN2 = /^(?!.*(name|date|age|sex|gender|class|type|status|birth|dob|visit|encounter)).*(patient|subject|record)/i;
  const mrnP = (of, label) => ({ key: of === 'other' ? 'mrn2' : 'mrn', label: label || 'Patient ID (MRN)', type: 'col', of, guess: MRN, need: true });
  const guessMrn = (t) => RT.guessCol(t.cols, MRN) || RT.guessCol(t.cols, MRN2);

  /* ================= Lab data ================= */
  const LABP = (of = 'main') => [
    { key: 'lmrn', label: 'Patient ID (MRN)', type: 'col', of, guess: [MRN, MRN2], need: true },
    { key: 'llab', label: 'Lab name', type: 'col', of, guess: /lab|test|component|analyte|name/i, not: /date|unit|range|value/i, help: 'Leave empty if the file holds one lab only.' },
    { key: 'lval', label: 'Result value', type: 'col', of, guess: /value|result|^num/i, not: /date|unit|range|name/i, need: true },
    { key: 'lunit', label: 'Unit', type: 'col', of, guess: /unit/i },
    { key: 'lrange', label: 'Normal range', type: 'col', of, guess: /range|ref/i },
    { key: 'ldate', label: 'Result date', type: 'col', of, guess: /date|time|collect|drawn/i, need: true },
  ];
  const labRun = (t, P, extra) => {
    const map = { mrn: RT.ci(t, P.lmrn), lab: RT.ci(t, P.llab), value: RT.ci(t, P.lval), unit: RT.ci(t, P.lunit), range: RT.ci(t, P.lrange), date: RT.ci(t, P.ldate) };
    return E.run({ labRows: [t.cols, ...t.rows], labHeader: 0, labMap: map, singleLabName: 'Lab', dateOrder: RT.dateOrder, dateOrders: RT.labDateOrders(), plausibility: P.plaus !== false, censored: P.cens || 'keep', censAgg: P.censagg === 'asset' ? 'asset' : 'block', unitFix: parseUnitFix(P.unitfix), unitChoices: parseUnitChoice(P.unitchoice), keepLeftOut: !!P.keepout, restore: parseRestore(P.restore), random: Math.random, deid: { on: false }, ...extra });
  };
  // Labs second pass: unit resolutions and restorations typed one per line, parts separated by "|"
  //   unit:    Lab name | unit in the file (empty for a blank unit) | unit to use | reason
  //   restore: source row number | reason
  const lines = (x) => String(x || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const parseUnitFix = (x) => lines(x).map((l) => { const [lab, from, unit, ...why] = l.split('|').map((p) => p.trim()); return { lab: lab || '', from: from || '', unit: unit || '', reason: why.join(' | ').trim() }; }).filter((f) => f.lab);
  // unit review (Dec 2026): Lab name | unit in the file (empty for blank) | keep, convert or exclude
  const ACT = { keep: 'default', default: 'default', standard: 'default', convert: 'convert', exclude: 'exclude', 'leave out': 'exclude', out: 'exclude' };
  const parseUnitChoice = (x) => {
    const out = {};
    for (const l of lines(x)) {
      const [lab, unit, act] = l.split('|').map((p) => p.trim());
      const a = ACT[String(act || '').toLowerCase()];
      if (!lab || !a) continue;
      (out[lab] || (out[lab] = { units: {} })).units[E.unitGroup(unit || '', null).key] = a;
    }
    return Object.keys(out).length ? out : undefined;
  };
  const parseRestore = (x) => lines(x).map((l) => { const [row, ...why] = l.split('|').map((p) => p.trim()); return { row, reason: why.join(' | ').trim() }; }).filter((f) => f.row);
  const reviewTiles = (res) => { const c = (res.summary || {}).counts || {}; return RT.tiles([[c.accepted ?? 0, 'accepted'], [c.review ?? 0, 'need review'], [c.excluded ?? 0, 'excluded from the numbers'], [(c.missingUnit ?? 0) + (c.unknownUnit ?? 0) + (c.notConv ?? 0) + (c.unitOut ?? 0) + (c.unitNone ?? 0), 'unit problems or units left out']]); };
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
      { key: 'censagg', label: 'Means and medians with values like "<0.2"', type: 'select', def: 'block', options: [['block', 'Do not compute (leave blank with the reason)'], ['asset', 'Compute with the value at the limit (named in the output)']], help: 'A "<" or ">" value is not an exact number.' },
      { key: 'unitfix', label: 'Units you resolve (optional)', type: 'textarea', def: '', help: 'One per line: Lab name | unit in the file (empty if blank) | unit to use | reason. Rows with a missing or unknown unit are left out unless you resolve them here, with a reason.' },
      { key: 'unitchoice', label: 'Your choice for each unit (optional)', type: 'textarea', def: '', help: 'One per line: Lab name | unit in the file (empty if blank) | keep, convert or exclude. Keep = treat the number as the lab\'s standard unit; convert = use the listed conversion factor (only where TAL has one with a source); exclude = leave those rows out. Units not listed are read as before.' },
      { key: 'keepout', label: 'Also save the left-out rows (for checking)', type: 'bool', def: false, help: 'Off: the saved file holds only the rows that were kept; left-out rows are still counted in the Review summary.' },
      { key: 'restore', label: 'Values to restore after a plausibility limit (optional)', type: 'textarea', def: '', help: 'One per line: source row number | reason. Only for values left out by a plausibility limit; they are marked for review.' },
      { key: 'fixdate', label: 'One anchor date for everyone (if no anchor table)', type: 'date', def: '', ifNoIn: 'other', help: 'For example 2024-01-31. Leave empty to clean only.' },
      { key: 'dup', label: 'Repeats (clean only)', type: 'select', def: 'none', ifNoIn: 'other', options: [['none', 'Keep all'], ['exact', 'Remove exact repeats'], ['day', 'One result per patient, lab and day (first)']] },
      { key: 'amrn', label: 'Anchor table: patient ID', type: 'col', of: 'other', guess: [MRN, MRN2], ifIn: 'other' },
      { key: 'adate', label: 'Anchor table: anchor date', type: 'col', of: 'other', guess: /date|index|anchor|start|mri|scan/i, ifIn: 'other' },
      { key: 'before', label: 'Days before', type: 'num', def: 90, ifMatch: true }, { key: 'after', label: 'Days after', type: 'num', def: 90, ifMatch: true },
      { key: 'conflict', label: 'Two different values at the same time', type: 'select', def: 'first', ifMatch: true, options: [['first', 'Keep the first row in the file'], ['mean', 'Use their mean'], ['max', 'Use the highest'], ['min', 'Use the lowest'], ['blank', 'Leave the value empty']] },
      { key: 'pick', label: 'Value to keep', type: 'select', def: 'nearest', ifMatch: true, options: [['nearest', 'Nearest to the anchor date'], ['first', 'First in the window'], ['last', 'Last in the window'], ['min', 'Lowest'], ['max', 'Highest'], ['mean', 'Mean'], ['median', 'Median']] },
      { key: 'multi', label: 'More than one anchor date per patient', type: 'select', def: 'first', ifIn: 'other', options: [['first', 'Use the earliest'], ['last', 'Use the latest'], ['each', 'Use every date']] }],
    run(I, P) {
      const t = withQual(I.main, P), A = I.other;
      const fixed = !A && P.fixdate ? RT.date(String(P.fixdate)) : null; // second pass: 03/04/2024 typed here asks instead of guessing
      if (!A && P.fixdate && !fixed) throw new Error(`"${P.fixdate}" is not a date. Use a date like 2024-01-31.`);
      const win = { before: Math.max(0, +P.before || 0), after: Math.max(0, +P.after || 0), pick: P.pick || 'nearest', prefer: 'before', calendar: true, conflict: P.conflict || 'first' };
      if (!A && !fixed) {
        const res = labRun(t, P, { anchorMode: 'none', dup: { exact: P.dup !== 'none' && !!P.dup, perDay: P.dup === 'day', keep: 'first' } });
        const T = E.tables(res, {});
        const out = sheetOf(T, 'Clean results');
        const left = Object.entries(res.exCounts || {}).sort((x, y) => y[1] - x[1]);
        return {
          table: out, extras: ['All rows cleaned', 'Clean rows detail', 'Flagged rows', 'Plausibility limits', 'Lab names', 'Unit choices', 'Review summary', 'Provenance'].map((n) => ({ name: n, table: sheetOf(T, n) })).filter((x) => x.table),
          report: [RT.tiles([[res.recs.length, 'rows read'], [out.rows.length, 'rows kept'], [res.recs.length - out.rows.length, 'rows left out'], [res.labs.length, 'labs']]), reviewTiles(res), left.length ? RT.bars('Rows left out, by reason', left.map(([k, n]) => [k, n])) : RT.note('No rows were left out.')],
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
      const T = E.tables(res, { keepBlank: true });
      // the wide sheet is "One row per anchor date" when every anchor date is kept (multi = each)
      const out = sheetOf(T, 'One row per patient') || sheetOf(T, 'One row per anchor date');
      const miss = res.missing;
      return {
        table: out, extras: ['Matched values', 'Missing data', 'Coverage by lab', 'Window coverage', 'MRN coverage', 'Plausibility limits', 'All rows cleaned', 'Clean rows detail', 'Lab names', 'Unit choices', 'Review summary', 'Provenance'].map((n) => ({ name: n, table: sheetOf(T, n) })).filter((x) => x.table),
        report: [RT.tiles([[out.rows.length, A ? 'rows (patients or anchor dates)' : 'patients'], [res.labs.length, 'labs'], [miss ? RT.round((miss.na / Math.max(1, miss.cells)) * 100, 1) + '%' : '', 'cells missing'], [`${win.before} / ${win.after}`, 'days before / after']]),
          reviewTiles(res), miss ? RT.bars('% missing per lab', miss.per.map((x) => [x.lab, RT.round((x.na / Math.max(1, x.total)) * 100, 1)]), '%') : RT.note('')],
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
      // Dec 2026 audit fixes (C1, H1-H4, M1-M3, L1-L3) and the project owner's final ID and date rules (Dec 15): see tool-audits/02-sheet-merger-fixes-report.md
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
      const multiKeys = new Set(); const ambRowsA = new Set();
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
        if (!kk) noKeyA++; else if (list) { list.forEach((b) => seenB.add(b)); aFound.add(kk.k); both++; if (list.length > 1) multiKeys.add(kk.k); } else if (amb) { ambA++; ambRowsA.add(r); } else onlyA++;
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
      for (const [k, ra] of aFirst) if (!aFound.has(k) && !ambRowsA.has(ra)) mRows.push(line(ra, null, 'First table only', aCount.get(k)));
      for (const ra of ambRowsA) mRows.push(line(ra, null, 'First table: ' + AMB, 1));
      for (const k of onlyB) { const list = bmap.get(k); const isAmb = list.some((b) => ambB.has(b)); mRows.push(line(null, list[0], isAmb ? 'Second table: ' + AMB : 'Second table only', list.length)); }
      for (const r of A.rows) if (!keyOf(r, a1, a2)) mRows.push(line(r, null, a2 >= 0 ? 'First table, blank key: not matched' : 'First table, no ID: not matched', 1));
      for (const b of bNoKey) mRows.push(line(null, b, b2 >= 0 ? 'Second table, blank key: not matched' : 'Second table, no ID: not matched', 1));
      const missT = RT.table(mCols, mRows);
      // IDs that would match if leading zeros were ignored: reported, never joined
      const noZero = (k) => { const at = k.indexOf('|'), id = at < 0 ? k : k.slice(0, at); return /^0*\d+$/.test(id) ? id.replace(/^0+(?=\d)/, '') + (at < 0 ? '' : k.slice(at)) : null; };
      const zB = new Map(); for (const k of onlyB) { const z = noZero(k); if (z != null) (zB.get(z) || zB.set(z, []).get(z)).push(k); }
      const zeroPairs = []; if (zB.size) for (const [k, ra] of aFirst) { if (aFound.has(k)) continue; const z = noZero(k); for (const kb of (z != null && zB.get(z)) || []) zeroPairs.push([RT.str(ra[a1]), RT.str(bmap.get(kb)[0][b1])]); }
      const repA = [...aCount.values()].filter((n) => n > 1).length;
      const ids = aCount.size, found = aFound.size;
      const pct = ids ? Math.round((found / ids) * 1000) / 10 : 0;
      const dateRule = 'date-only values match by calendar day and date-and-time values match to the minute';
      const notes = [];
      if (I.main === I.other) notes.push('The first and second table are the same table. Check that this is what you want.');
      if (noKeyA || bNoKey.length) notes.push(`${noKeyA} first-table rows and ${bNoKey.length} second-table rows have a blank ${a2 >= 0 ? 'key' : 'ID'}; they were not matched to anything (listed in "Who is missing where").`);
      if (zeroPairs.length) notes.push(`${zeroPairs.length} ID${zeroPairs.length > 1 ? 's' : ''} did not match only because of leading zeros (for example "${zeroPairs[0][0]}" and "${zeroPairs[0][1]}"). TAL did not join them: they are listed in "Differ by leading zeros". If they are the same patients, fix the zeros in one file.`);
      if (ambA) notes.push(`${ambA} first-table rows were not matched because one table had only a date and the other a date and time on that day (listed as ambiguous in "Who is missing where"). Choose "Match them by calendar day" to match them.`);
      if (crossA) notes.push(`${crossA} first-table rows were matched by calendar day between a date-only value and a date and time, as chosen.`);
      if (multiKeys.size && P.many === 'first') notes.push(`${multiKeys.size} keys had more than one row in the second table; the first row in file order was used. Sort the second table first, or change "When the second table has several rows" to keep all.`);
      if (repA) notes.push(`${repA} keys appear on more than one row of the first table${P.many === 'all' && multiKeys.size ? '; with "Keep all", keys repeated in both tables give one row for every pair' : ''}.`);
      if (a2 >= 0) notes.push(asDate ? `The second key was compared as a date: ${dateRule}; date only against date and time: ${policy === 'day' ? 'matched by calendar day (your choice)' : 'not matched, flagged as ambiguous'}.` : 'The second key was compared as text, ignoring letter case.');
      return { table: { cols, rows }, extras: [{ name: 'Who is missing where', table: missT }, ...(zeroPairs.length ? [{ name: 'Differ by leading zeros', table: RT.table(['ID in first table', 'ID in second table'], zeroPairs) }] : [])],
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
      { key: 'mixdate', label: 'Date keys: when one version has only a date and the other a date and time', type: 'select', def: 'flag', options: [['flag', 'Do not match them; flag as ambiguous'], ['day', 'Match them by calendar day']] },
      { key: 'fold', label: 'Ignore spaces and letter case in values ("A " = "a")', type: 'bool', def: false }, { key: 'numtext', label: 'Ignore how a number is written ("1.00" = 1)', type: 'bool', def: false }],
    run(I, P) {
      // Dec 2026 audit fixes D1-D14 with the project owner's ID and date rules: see tool-audits/03-version-diff-fixes-report.md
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
      const txt = (v) => { const x = RT.str(v).trim(); return P.fold ? x.replace(/\s+/g, ' ').toLowerCase() : x; };
      const cmp = (a, b, kind) => {
        const ba = blank(a), bb = blank(b); if (ba && bb) return 'same'; if (ba || bb) return 'changed';
        const sa = txt(a), sb = txt(b); if (sa === sb) return 'same';
        if ((kind === 'num' || P.numtext) && isNumVal(a) && isNumVal(b)) { const d = Math.abs(+sa - +sb); return d === 0 || d < tol - eps ? 'same' : 'changed'; }
        if (kind === 'date') { const da = dt(a), db = dt(b); if (da && db && da.t === db.t && (da.t ? da.min === db.min : da.day === db.day)) return 'samedate'; }
        return 'changed';
      };
      // one text per row that is equal exactly when no cell changed (used to pair repeated keys quickly; not possible with a number tolerance)
      const sigOf = (r, side) => JSON.stringify(shared.map((s) => { const v = r[s[side]]; if (blank(v)) return 0; if ((s.kind === 'num' || P.numtext) && isNumVal(v)) return ['n', String(+RT.str(v).trim() + 0)]; if (s.kind === 'date') { const d = dt(v); if (d) return [d.t ? 't' : 'd', d.t ? d.min : d.day]; } return txt(v); }));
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
        let left = [...oe.rows]; const extraN = []; let pairs = 0;
        if (!tol) {
          const q = new Map(); left.forEach((o, i) => { const g = sigOf(o, 'iO'); (q.get(g) || q.set(g, { at: 0, l: [] }).get(g)).l.push(i); }); const gone = new Set();
          for (const r of e.rows) { const x = q.get(sigOf(r, 'iN')); if (x && x.at < x.l.length) { gone.add(x.l[x.at++]); pairs++; } else extraN.push(r); }
          left = left.filter((_, i) => !gone.has(i));
        } else for (const r of e.rows) { const i = left.findIndex((o) => sameRow(r, o)); if (i >= 0) { left.splice(i, 1); pairs++; } else extraN.push(r); }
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
      if (P.fold) notes.push('Values that differ only in spaces or letter case were not listed, as chosen. Keys are still compared exactly.');
      if (P.numtext) notes.push('Values that are the same number written another way (1.00 and 1) were not listed, as chosen.');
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
      { key: 'end', label: 'Cohort: follow-up end date', type: 'col', guess: /end|last|censor|exit/i, need: true }, { key: 'ev', label: 'Cohort: event column (1/0 or Yes/No)', type: 'col', need: true },
      { key: 'mrn2', label: 'Exposure: patient ID', type: 'col', of: 'other', guess: MRN, need: true }, { key: 'xs', label: 'Exposure: start date', type: 'col', of: 'other', guess: /start|begin|from/i, not: /^days\b/i, need: true }, { key: 'xe', label: 'Exposure: stop date (blank = still on)', type: 'col', of: 'other', guess: /stop|end|to\b/i, not: /^days\b/i },
      { key: 'stopday', label: 'The stop date is', type: 'select', def: 'off', options: [['off', 'The first day off the drug'], ['last', 'The last day the drug was taken (one more exposed day)']] },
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
        if (why) { notUsed.push([i + 2, RT.str(x[xm]), RT.str(x[xs]), xe >= 0 ? RT.str(x[xe]) : '', why]); return; }
        (per.get(m) || per.set(m, []).get(m)).push([x, i]);
      });
      const other = P.keep ? C.cols.map((c, j) => j).filter((j) => ![cm, cs, ce, cv].includes(j)) : [];
      // S5: a patient on two cohort rows would get two full sets of periods and events, so the run stops and names them
      const seen = new Map(); C.rows.forEach((r, i) => { const m = RT.mrn(r[cm]); if (m) (seen.get(m) || seen.set(m, []).get(m)).push(i + 2); });
      const reps = [...seen].filter(([, l]) => l.length > 1);
      if (reps.length) throw new Error(`${reps.length} patient ID${reps.length > 1 ? 's are' : ' is'} on more than one cohort row (${reps.slice(0, 8).map(([m, l]) => `"${m}" rows ${l.join(', ')}`).join('; ')}${reps.length > 8 ? '; ...' : ''}). The cohort needs one row per patient; remove the repeats first (Duplicate patient finder can list them).`);
      const rows = []; const cohortNot = []; let nExp = 0, blankC = 0, nPat = 0, nEv = 0, preClip = 0;
      C.rows.forEach((r, ri) => {
        const s = RT.date(r[cs]), e = RT.date(r[ce]); const ev = RT.ev01(r[cv]);
        const why = s == null ? 'follow-up start missing or unreadable' : e == null ? 'follow-up end missing or unreadable' : e < s ? 'end before start' : RT.days(s, e) === 0 ? 'follow-up shorter than one day (start and end on the same day)' : ev == null ? `event value "${RT.str(r[cv])}" is not 1/0 or yes/no` : '';
        if (why) { cohortNot.push([ri + 2, RT.str(r[cm]), RT.str(r[cs]), RT.str(r[ce]), RT.str(r[cv]), why]); return; }
        const T = RT.days(s, e); nPat++; if (ev) nEv++;
        const m = RT.mrn(r[cm]); if (!m) blankC++;
        const ivs = (m ? per.get(m) || [] : []).map(([x, i]) => { const a = RT.date(x[xs]); const b = xe >= 0 ? RT.date(x[xe]) : null; if (RT.days(s, a) < 0) preClip++; const v = [Math.max(0, RT.days(s, a)), b == null ? T : Math.min(T, RT.days(s, b) + (P.stopday === 'last' ? 1 : 0))]; if (v[1] > v[0]) usedRow.add(i); return v; }).filter((v) => v[1] > v[0]).sort((a, b) => a[0] - b[0]);
        const merged = []; for (const v of ivs) { const l = merged[merged.length - 1]; if (l && v[0] <= l[1]) l[1] = Math.max(l[1], v[1]); else merged.push([...v]); }
        if (merged.length) nExp++;
        const cuts = [0]; for (const [a, b] of merged) cuts.push(a, b); cuts.push(T);
        const pts = [...new Set(cuts)].filter((x) => x >= 0 && x <= T).sort((a, b) => a - b);
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k], b = pts[k + 1]; const on = merged.some(([x, y]) => a >= x && b <= y) ? 1 : 0;
          rows.push([r[cm], a, b, on, b === T ? ev : 0, ...other.map((j) => r[j])]);
        }
      });
      for (const [, list] of per) for (const [x, i] of list) if (!usedRow.has(i)) notUsed.push([i + 2, RT.str(x[xm]), RT.str(x[xs]), xe >= 0 ? RT.str(x[xe]) : '', 'outside follow-up, or the patient was not used']);
      notUsed.sort((a, b) => a[0] - b[0]);
      const why = new Map(); notUsed.forEach((r) => why.set(r[4], (why.get(r[4]) || 0) + 1));
      const cwhy = new Map(); cohortNot.forEach((r) => { const k = r[5].replace(/^event value .*/, 'event value not 1/0 or yes/no'); cwhy.set(k, (cwhy.get(k) || 0) + 1); });
      const tvNotes = [];
      if (cohortNot.length) tvNotes.push(`${cohortNot.length} cohort row${cohortNot.length > 1 ? 's were' : ' was'} left out: ${[...cwhy].map(([k, n]) => `${n} ${k}`).join('; ')}. See "Cohort rows not used". Event values must be 1/0 or yes/no; other codes (for example 2 for a competing event) and blanks are not guessed.`);
      if (notUsed.length) tvNotes.push(`${notUsed.length} exposure row${notUsed.length > 1 ? 's were' : ' was'} not used: ${[...why].map(([k, n]) => `${n} ${k}`).join('; ')}. See "Exposure rows not used".`);
      if (blankC) tvNotes.push(`${blankC} cohort row${blankC > 1 ? 's have' : ' has'} no patient ID; ${blankC > 1 ? 'they get' : 'it gets'} no exposure (a blank ID never matches).`);
      if (preClip) tvNotes.push(`${preClip} exposure row${preClip > 1 ? 's' : ''} started before the follow-up start; exposure was counted from day 0.`);
      tvNotes.push(`Columns used: patient ID "${P.mrn}", follow-up start "${P.start}", end "${P.end}", event "${P.ev}"; exposure ID "${P.mrn2}", start "${P.xs}", stop "${P.xe || '(none: still on)'}". Every exposure row counts; filter the exposure table to your drug first.`);
      tvNotes.push(`${P.stopday === 'last' ? 'The stop date is taken as the last day on the drug, so that day is exposed.' : 'The stop date is taken as the first day off the drug (an exposure that starts and stops on the same day gives no exposed time). If your stop dates mean the last day taken, change "The stop date is".'} An exposure that starts on the event day is not counted as exposed at the event.`);
      const outCols = ['MRN', 'Start (days)', 'Stop (days)', 'Exposed', 'Event']; for (const j of other) outCols.push(RT.uniq(C.cols[j], outCols)); // S10: no clashing names
      const extras = [];
      if (cohortNot.length) extras.push({ name: 'Cohort rows not used', table: RT.table(['Cohort row', 'Patient ID', 'Start', 'End', 'Event', 'Reason'], cohortNot) });
      if (notUsed.length) extras.push({ name: 'Exposure rows not used', table: RT.table(['Exposure row', 'Patient ID', 'Start', 'Stop', 'Reason'], notUsed) });
      return { table: RT.table(outCols, rows), extras,
        report: [RT.tiles([[nPat, 'patients'], [rows.length, 'periods'], [nExp, 'patients ever exposed'], [nEv, 'events'], [cohortNot.length, 'cohort rows not used'], [notUsed.length, 'exposure rows not used']]), ...tvNotes.map((x) => RT.note(x)), RT.note('Times are whole days from the follow-up start. Overlapping exposure periods were merged. The event goes on the last period. In R: coxph(Surv(start, stop, event) ~ exposed, data = ...).')],
        log: [`Time-varying split: ${nPat} patients, ${rows.length} periods, ${nEv} events, ${nExp} ever exposed; ${cohortNot.length} cohort rows and ${notUsed.length} exposure rows not used.`] };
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
      { key: 'which', label: 'Use', type: 'select', def: 'first', options: [['first', 'The first qualifying date'], ['last', 'The last qualifying date (with 2 or more events needed: the first event of the last qualifying run)']] },
      { key: 'minN', label: 'Events needed', type: 'num', def: 1, help: 'A whole number, 1 or more. For example 2 outpatient codes to confirm a diagnosis.' }, { key: 'within', label: '...within this many days', type: 'num', def: 365 },
      { key: 'count', label: 'With 2 or more events needed, count', type: 'select', def: 'days', options: [['days', 'Separate days only'], ['rows', 'Every matching row (two rows on one day count as 2)']] },
      { key: 'neg', label: '"Text contains": negated text ("no stroke")', type: 'select', def: 'skip', options: [['skip', 'Do not count it'], ['count', 'Count it']] },
      { key: 'from', label: 'Only events on or after', type: 'date' }, { key: 'to', label: 'Only events on or before', type: 'date' }],
    run(I, P) {
      const t = I.main, im = RT.ci(t, P.mrn), id = RT.ci(t, P.date), iw = RT.ci(t, P.what);
      const terms = P.how === 'code' ? RT.codeList(P.terms) : RT.lines(String(P.terms).replace(/,/g, '\n'));
      if (P.how === 'code' && terms.bad.length) throw new Error(`TAL could not read ${terms.bad.map((x) => `"${x}"`).join(', ')} as a code or range. Type it another way (for example I60-I69 or A00-B99).`); // shared fix I
      if (!terms.length) throw new Error('Type at least one code or word.');
      if (+P.minN > 1 && (P.within === '' || P.within == null)) throw new Error('Fill in "...within this many days" (0 means the same day).'); // shared fix J
      if (P.minN !== '' && P.minN != null && (!Number.isInteger(+P.minN) || +P.minN < 1)) throw new Error(`"Events needed" must be a whole number, 1 or more (it is ${P.minN}).`);
      if (P.minN === '' || P.minN == null) throw new Error('Fill in "Events needed" (1 or more).');
      const res = P.how === 'regex' ? terms.map((x, k) => { try { return new RegExp(x, 'i'); } catch (e) { throw new Error(`Pattern ${k + 1} ("${x}") is not a valid pattern. Check its brackets and special characters.`); } }) : null;
      const hit = (v) => (P.how === 'code' ? RT.codeHit(v, terms) : P.how === 'text' ? terms.some((x) => RT.lc(v).includes(x.toLowerCase())) : res.some((re) => re.test(RT.str(v))));
      const lo = RT.date(P.from), hi = RT.date(P.to); let badDate = 0;
      const negRows = []; let nNeg = 0; const low = terms.map((x) => String(x).toLowerCase());
      const use = (r, i) => { if (!hit(r[iw])) return false; if (P.how !== 'text' || !RT.negatedText(r[iw], low)) return true; nNeg++; if (negRows.length < 5000) negRows.push([i + 2, RT.mrn(r[im]) || '', RT.str(r[iw]).slice(0, 300)]); return P.neg === 'count'; };
      const ev = t.rows.filter(use).map((r) => ({ m: RT.mrn(r[im]), d: RT.date(r[id]), w: RT.str(r[iw]) })).filter((x) => { if (x.d == null) { badDate++; return false; } return (lo == null || x.d >= lo) && (hi == null || x.d <= hi + RT.DAY - 1); });
      const rows = []; const N = +P.minN, W = +P.within || 0; const blankEv = ev.filter((x) => !x.m).length; // shared fix A: blank IDs never form a patient
      const byDay = P.count === 'days' && W > 0; let sameDayOnly = 0; // within 0 days = the same day, so rows are counted
      const runs = (L) => { const ok = []; for (let i = 0; i + N - 1 < L.length; i++) if (RT.days(L[i].d, L[i + N - 1].d) <= W) ok.push(i); return ok; };
      const oneADay = (L) => { const seen = new Set(); return L.filter((x) => { const k = RT.dayOf(x.d); if (seen.has(k)) return false; seen.add(k); return true; }); };
      for (const [m, all] of RT.groupBy(ev, (x) => x.m)) {
        if (!m) continue; all.sort((a, b) => a.d - b.d);
        const list = byDay && N > 1 ? oneADay(all) : all;
        let pickI = -1;
        if (N === 1) pickI = P.which === 'last' ? list.length - 1 : 0;
        else { const ok = runs(list); if (ok.length) pickI = P.which === 'last' ? ok[ok.length - 1] : ok[0]; if (ok.length && !byDay && !runs(oneADay(all)).length) sameDayOnly++; }
        if (pickI < 0) continue;
        rows.push([m, RT.iso(list[pickI].d), list[pickI].w, list.length, RT.iso(list[0].d), RT.iso(list[list.length - 1].d)]);
      }
      const allM = new Set(t.rows.map((r) => RT.mrn(r[im])).filter(Boolean));
      return { table: RT.table(['MRN', 'Index date', 'Matched on', 'Qualifying events', 'First qualifying', 'Last qualifying'], rows), extras: negRows.length ? [{ name: 'Negated text', table: RT.table(['Row in table', 'Patient ID', 'Text'], negRows) }] : [],
        report: [RT.tiles([[allM.size, 'patients in the table'], [rows.length, 'with an index date'], [ev.length, 'matching events'], [badDate, 'matches with no usable date'], [blankEv, 'matches with a blank patient ID (not used)']]), RT.note(N > 1 ? `Index = the first of ${N} qualifying events within ${W} days, counting ${byDay ? 'separate days only' : 'every matching row'}${P.which === 'last' ? '; "last" gives the first event of the last qualifying run' : ''}. The index is the first event of the pair, not the confirming one.` : ''), RT.note(nNeg ? `${nNeg} matching row${nNeg > 1 ? 's look' : ' looks'} negated ("no", "denies", "without"...) and ${nNeg > 1 ? 'were' : 'was'} ${P.neg === 'count' ? 'still counted, as you chose' : 'not counted'}. See "Negated text".` : ''), RT.note(sameDayOnly ? `${sameDayOnly} patient${sameDayOnly > 1 ? 's' : ''} met the ${N}-event rule only through events on the same day. Choose "Separate days only" if your definition needs separate encounters.` : ''), ...(P.how === 'code' && terms.some((x) => typeof x !== 'string') ? [RT.note(`Code ranges read as: ${RT.codeText(terms.filter((x) => typeof x !== 'string'))} (every code from the first to the last, inclusive).`)] : [])] };
    },
  });
  /* Last encounter finder (Dec 19 2026, the project owner's design): cleans long date-times to short dates (YYYYMMDD or YYYYDDMM),
     removes blank dates first, then unreadable dates, placeholder dates (year 9999, years before 1900) and dates after today,
     and keeps each MRN's latest remaining encounter, on or before today or on or before the MRN's anchor date.
     Dates are compared by calendar day. Audit fixes LE-1 to LE-15 (Dec 19 2026, the project owner's "Fix all 15") are marked LE-n. */
  const LE_WEEKDAY = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i;
  const LE_MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const leYmd = (y, mo, d, h = 0, mi = 0, se = 0) => {
    if (!(y >= 1) || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
    const x = new Date(0); x.setUTCFullYear(y, mo - 1, d); x.setUTCHours(h, mi, se, 0); return x.getUTCDate() === d && x.getUTCMonth() === mo - 1 ? x.getTime() : null;
  };
  // 8 digits: YYYYMMDD, or YYYYDDMM when the file says so (LE-14)
  const leCompact = (s, in8) => { const y = +s.slice(0, 4), a = +s.slice(4, 6), b = +s.slice(6, 8); return in8 === 'ydm' ? leYmd(y, b, a) : leYmd(y, a, b); };
  // a written wall-clock time plus a zone (Z, UTC, GMT, +05, +0530, -05:00) to this computer's local day and time.
  // LF-2: placeholder dates (written year 9999, or up to 1900) are not shifted. LG-1: an offset over 14 hours is not a zone;
  // the date is then read as written and counted (info.badZone), never made unreadable.
  const leZone = (at, tok, opt) => {
    const z = String(tok).toUpperCase().replace(/^(UTC|GMT)\s?(?=[+-])/, ''); let off = 0;
    if (z !== 'Z' && z !== 'UTC' && z !== 'GMT') { const q = /^([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(z); const hh = q ? +q[2] : 99, mm = q ? +(q[3] || 0) : 99; if (!q || mm > 59 || hh * 60 + mm > 14 * 60) { if (opt.info) opt.info.badZone = (opt.info.badZone || 0) + 1; return at; } off = (q[1] === '-' ? -1 : 1) * (hh * 60 + mm); }
    const wy = new Date(at).getUTCFullYear(); if (wy >= 9999 || wy <= 1900) return at;
    const real = new Date(at - off * 60000); if (opt.info) opt.info.tz = (opt.info.tz || 0) + 1;
    return leYmd(real.getFullYear(), real.getMonth() + 1, real.getDate(), real.getHours(), real.getMinutes(), real.getSeconds());
  };
  // LI-1: does "-hh", "-hhmm" or "-hh:mm" read as a time of day later than hh:mm (so it could be the end of a time range)?
  const leLater = (tok, h, mi) => { const q = /^[+-](\d{1,2})(?::?(\d{2}))?$/.exec(tok); if (!q) return false; const eh = +q[1], em = +(q[2] || 0); return eh <= 23 && em <= 59 && eh * 60 + em > h * 60 + mi; };
  // one cell to a naive ms value (wall-clock day and time), or null. opt: { order, in8, info } where info.tz counts converted time zones.
  const leParse = (v, order, opt = {}) => {
    if (v == null) return null;
    if (typeof v === 'object' && !(v instanceof Date) && 'd' in v) return v.d;
    if (v instanceof Date) return E.parseDate(v, order);
    let s;
    if (typeof v === 'number') { if (!isFinite(v)) return null; s = Number.isInteger(v) ? String(v) : null; if (s == null) return v >= 20000 && v <= 2958465.9999 ? E.serialToMs(v) : null; }
    else s = String(v).replace(/\s+/g, ' ').trim().replace(LE_WEEKDAY, ''); // LH-5: runs of spaces collapsed first
    let m;
    // 8 digits, then an optional time (with or without a separator): 20250314, 20250314 1042, 202503141042, 20250314104200 (LE-10)
    if ((m = /^(\d{8})(?:[T\s]*(\d{2}):?(\d{2})(?::?(\d{2}))?)?$/.exec(s))) {
      const base = leCompact(m[1], opt.in8); if (base == null) { if (opt.in8 === 'ydm' && opt.info && leCompact(m[1], 'ymd') != null) opt.info.only8 = (opt.info.only8 || 0) + 1; return null; } if (m[2] == null) return base; // LF-8
      const h = +m[2], mi = +m[3], se = +(m[4] || 0); return h > 23 || mi > 59 || se > 59 ? null : base + ((h * 60 + mi) * 60 + se) * 1000;
    }
    // LG-5: an 8-digit date and compact time with a zone (HL7 style)
    // LH-3: a space or "T" may sit between date and time; hour-only precision (2025031423-0500); a 2-digit offset (-05)
    if ((m = /^(\d{8})[T\s]?(\d{2})(\d{2})?(\d{2})?(?:[.,]\d+)?\s*(Z|[+-]\d{2}(?::?\d{2})?)$/i.exec(s))) {
      const base = leCompact(m[1], opt.in8); const h = +m[2], mi = +(m[3] || 0), se = +(m[4] || 0);
      if (base == null) { if (opt.in8 === 'ydm' && opt.info && leCompact(m[1], 'ymd') != null) opt.info.only8 = (opt.info.only8 || 0) + 1; return null; }
      if (h > 23 || mi > 59 || se > 59) return null;
      const startMs = base + ((h * 60 + mi) * 60 + se) * 1000;
      // LI-1: "20250314 1200-1300" or "20250314 12-13" (a space, then a later "-" time) may be a time range: read as written and counted
      if (/^\d{8}\s/.test(s) && m[4] == null && m[5][0] === '-' && leLater(m[5], h, mi)) /* LJ-2: with seconds it is a zone */ { if (opt.info) opt.info.ambZone = (opt.info.ambZone || 0) + 1; return startMs; }
      // LK-1: the same spaced form with a 4-digit "-hhmm" that can't be a later time ("20250314 2300-0100") is a zone, counted like LJ-3
      const via4h = /^\d{8}\s/.test(s) && m[4] == null && /^-\d{4}$/.test(m[5]);
      const tz0h = opt.info ? opt.info.tz || 0 : 0; const outh = leZone(startMs, m[5], opt);
      if (via4h && opt.info && (opt.info.tz || 0) > tz0h) opt.info.tz4 = (opt.info.tz4 || 0) + 1;
      return outh;
    }
    // other digits only. Number cells: an Excel date number from 20000 (1954) to 2958465 (9999-12-31). Digit text (LF-3): only
    // 5 digits with no leading zero, or exactly 2958465, since 6-digit text is usually MMDDYY or YYMMDD, not an Excel date.
    if (/^\d+(\.\d+)?$/.test(s)) {
      const ip = s.split('.')[0], n = +s;
      if (typeof v === 'number' || /^[1-9]\d{4}$/.test(ip) || ip === '2958465') return n >= 20000 && n <= 2958465.9999 ? E.serialToMs(n) : null;
      if (ip.length === 6 && opt.info) opt.info.six = (opt.info.six || 0) + 1;
      return null;
    }
    // a stated time zone after a time, in every date style (LE-4, LF-6): Z, UTC, GMT, GMT-0400, and a number offset (+05, +05:00, -0400).
    // LG-1: a number offset counts only after a "T" date-time, after seconds, or after a space; "14:00-15:00" is a time range, not a zone.
    if (!opt.noZone && (m = /^(.*\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?\s*(?:[ap]\.?\s?m\.?)?)(\s*)(Z|UTC|GMT|(?:UTC|GMT)\s?[+-]\d{1,2}(?::?\d{2})?|[+-]\d{1,2}(?::?\d{2})?)(?:\s*\([^)]*\))?$/i.exec(s)) && /\d/.test(m[1])) {
      const tok = m[3], bare = /^[+-]/.test(tok);
      // LH-1: "+05:30", "+05" and 4-digit "-0500" can't be the end of a time range, so they are always zones; so is an offset after
      // AM/PM or after a compact "YYYYMMDDT" date. Only "-h", "-hh" or "-hh:mm" straight after hh:mm stays open (a range or a zone).
      // LI-1 (Dec 19, last round): after AM/PM, "-h", "-hh" and "-hh:mm" stay open as well (his rule for "-05:00" after a time);
      // "+h"/"+hh" with no minutes straight after a time stays open too (could be "plus 2 hours"); a 4-digit "-hhmm" straight after
      // hh:mm stays open only when it reads as a later time the same day (09:00-1000), not when it can't be a range end (23:30-0500).
      const st = /(\d{1,2}):(\d{2})(?::\d{2})?(?:[.,]\d+)?\s*([ap])?\.?\s?(m)?\.?$/i.exec(m[1]); let sh = st ? +st[1] : 0; const smi = st ? +st[2] : 0;
      if (st && st[3] && st[4]) { const pm = /p/i.test(st[3]); sh = sh === 12 ? (pm ? 12 : 0) : pm ? sh + 12 : sh; }
      const spaced = m[2].length > 0 || /\s$/.test(m[1]), secs = /:\d{2}:\d{2}(?:[.,]\d+)?\s*(?:[ap]\.?\s?m\.?)?$/i.test(m[1]), isoT = /^\d{4}-\d{1,2}-\d{1,2}T\d/i.test(s) || /^\d{8}T/i.test(s);
      const via4 = bare && !spaced && !secs && !isoT && /^-\d{4}$/.test(tok) && !leLater(tok, sh, smi); // LJ-3: counted, since an overnight range (20:00-0800) looks the same
      const zoneOk = !bare || spaced || secs || isoT || /^\+\d{1,2}:?\d{2}$/.test(tok) || /^\+(0\d|1[0-4])$/.test(tok) || via4; // LJ-1: two-digit +hh (00-14) is a zone; one-digit +h stays open
      const inner = {}; const at = leParse(m[1].trim().replace(/,(\d+)$/, '.$1'), order, { ...opt, noZone: true, info: inner });
      if (opt.info && inner.only8) opt.info.only8 = (opt.info.only8 || 0) + inner.only8; // LI-3: the YYYYDDMM hint on this path too
      if (at == null) return null;
      if (!zoneOk) { if (opt.info) opt.info.ambZone = (opt.info.ambZone || 0) + 1; return at; } // LI-2: counted only once the date reads
      const tz0 = opt.info ? opt.info.tz || 0 : 0; const out = leZone(at, tok, opt);
      if (via4 && opt.info && (opt.info.tz || 0) > tz0) opt.info.tz4 = (opt.info.tz4 || 0) + 1;
      return out;
    }
    // month-name orders the shared reader does not take (LE-10): Mar-14-2025, 2025-Mar-14, 14/Mar/2025
    const rest = s.replace(/[T\s]+\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*([ap]\.?\s?m\.?)?$/i, '');
    const mon = (w) => LE_MON[String(w).slice(0, 3).toLowerCase()];
    if ((m = /^([a-z]{3,9})\.?[-\/.](\d{1,2})[-\/.](\d{4})$/i.exec(rest)) && mon(m[1])) return E.parseDate(`${m[2]} ${m[1].slice(0, 3)} ${m[3]}${s.slice(rest.length)}`, order);
    if ((m = /^(\d{4})[-\/.\s]([a-z]{3,9})\.?[-\/.\s](\d{1,2})$/i.exec(rest)) && mon(m[2])) return E.parseDate(`${m[3]} ${m[2].slice(0, 3)} ${m[1]}${s.slice(rest.length)}`, order);
    if ((m = /^(\d{1,2})[\/.]([a-z]{3,9})\.?[\/.](\d{2,4})$/i.exec(rest)) && mon(m[2])) return E.parseDate(`${m[1]} ${m[2].slice(0, 3)} ${m[3]}${s.slice(rest.length)}`, order);
    return E.parseDate(s, order);
  };
  const le2 = (n) => String(n).padStart(2, '0');
  const leShort = (ms, fmt) => { if (ms == null) return ''; const x = new Date(ms); const y = String(x.getUTCFullYear()).padStart(4, '0'), m = le2(x.getUTCMonth() + 1), d = le2(x.getUTCDate()); return fmt === 'ydm' ? y + d + m : y + m + d; };
  const leToday = (P) => {
    if (P.today != null && String(P.today).trim() !== '') { const ms = leParse(String(P.today).trim(), 'mdy'); if (ms == null) throw new Error(`"${P.today}" is not a date. Use a date like 2026-12-19 for "Today's date", or leave it empty.`); return RT.dayOf(ms); }
    const n = new Date(); return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()); // the computer's own calendar day
  };
  const lePl = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  RT.leParse = leParse; RT.leShort = leShort;
  RT.tool({
    id: 'lastenc', group: 'cohort', name: 'Last encounter finder', icon: 'calendar',
    desc: 'Finds each patient\'s last real encounter. Cleans long dates and times to short dates (YYYYMMDD or YYYYDDMM), removes blank dates, placeholder dates (year 9999, years before 1900) and dates after today (future encounters), then keeps the latest date on or before today, or on or before each patient\'s anchor date.',
    inputs: [{ key: 'main', label: 'Encounters (MRN and encounter date)' }, { key: 'other', label: 'Anchor dates (only for "on or before the anchor date": MRN and date)', need: false }],
    params: [
      { key: 'mrn', label: 'Patient ID (MRN)', type: 'col', guess: [MRN, MRN2], need: true },
      // LE-6: a visit or contact word counts only beside a date word, so "Visit Type" is not taken for the date
      { key: 'edate', label: 'Encounter date', type: 'col', guess: [/encounter.*(date|time|dt)|(date|time|dt).*encounter/i, /(visit|contact|appt|appointment|admi|seen|service).*(date|time|dt)|(date|time|dt).*(visit|contact|appt|appointment|admi|seen|service)/i, /date|time/i], not: /birth|dob|death|died/i, need: true },
      { key: 'fmt', label: 'Short date format', type: 'select', def: 'ymd', options: [['ymd', 'YYYYMMDD (2025-03-14 becomes 20250314)'], ['ydm', 'YYYYDDMM (2025-03-14 becomes 20251403)']] },
      // LE-5: the default follows the Data page setting
      { key: 'order', label: 'Dates like 03/04/2025', type: 'select', def: 'data', options: [['data', 'Use the Data page setting (month first if it is set to work it out)'], ['mdy', 'Month first (US): March 4, 2025'], ['dmy', 'Day first: 3 April 2025'], ['auto', 'Find it from the values (TAL asks when it cannot tell)']], help: 'TAL cannot tell 03/04/2025 apart on its own. Dates written year first (2025-03-04) or with a month name are read the same either way.' },
      { key: 'in8', label: '8-digit dates in the file (like 20250304)', type: 'select', def: 'ymd', options: [['ymd', 'YYYYMMDD (year, month, day)'], ['ydm', 'YYYYDDMM (year, day, month)']], help: 'Only for dates written as 8 digits, for example a file this tool saved earlier in YYYYDDMM.' },
      { key: 'iso', label: 'Also add the date as YYYY-MM-DD (so other TAL tools and pipeline steps can read it)', type: 'bool', def: true },
      { key: 'mode', label: 'Last encounter', type: 'select', def: 'today', options: [['today', 'On or before today'], ['anchor', 'On or before each patient\'s anchor date (needs the anchor table)']] },
      { key: 'today', label: 'Today\'s date (leave empty for this computer\'s date)', type: 'date', def: '', help: 'Dates after this day are future encounters and are removed. Fill it in to repeat a run exactly later.' },
      { key: 'amrn', label: 'Anchor table: patient ID', type: 'col', of: 'other', guess: [MRN, MRN2], ifIn: 'other' },
      { key: 'adate', label: 'Anchor table: anchor date', type: 'col', of: 'other', guess: [/anchor|index/i, /date|mri|scan|start/i], not: /birth|dob|death|died/i, ifIn: 'other' }, // LE-7
      { key: 'aday', label: 'An encounter on the anchor day itself', type: 'select', def: 'counts', ifIn: 'other', options: [['counts', 'Counts (on or before the anchor date)'], ['not', 'Does not count (before the anchor date only)']] },
    ],
    run(I, P) {
      const t = I.main, A = I.other, im = RT.ci(t, P.mrn), id = RT.ci(t, P.edate);
      if (im === id) throw new Error('Patient ID and Encounter date are the same column. Choose two different columns.');
      const anchorMode = P.mode === 'anchor';
      if (anchorMode && !A) throw new Error('Choose the anchor date table, or set "Last encounter" to "On or before today".');
      const today = leToday(P), fmt = P.fmt === 'ydm' ? 'ydm' : 'ymd', FMT = fmt === 'ydm' ? 'YYYYDDMM' : 'YYYYMMDD', in8 = P.in8 === 'ydm' ? 'ydm' : 'ymd';
      const G = RT.dateOrder === 'dmy' || RT.dateOrder === 'mdy' ? RT.dateOrder : null;
      const saved = (tb, j) => { const a = RT.dateAnswers && RT.dateAnswers[tb.cols[j]]; return a === 'dmy' || a === 'mdy' ? a : null; }; // LF-4
      const orderOf = (tb, j) => (P.order === 'dmy' || P.order === 'mdy' ? P.order : P.order === 'auto' ? RT.colDateOrder(tb, j) || 'mdy' : G || saved(tb, j) || 'mdy');
      const howOf = (tb, j) => (P.order === 'dmy' || P.order === 'mdy' ? 'this tool\'s setting' : P.order === 'auto' ? 'found from the values' : G ? 'the Data page setting' : saved(tb, j) ? 'your saved answer for this column' : 'the default, since the Data page is set to work it out');
      const orderHow = howOf(t, id); let aOrdRow = null; // LG-3
      const ord = orderOf(t, id), info = { tz: 0, six: 0, only8: 0, badZone: 0, ambZone: 0, tz4: 0 }, popt = { in8, info }, ainfo = { tz: 0, six: 0, only8: 0, badZone: 0, ambZone: 0, tz4: 0 }, apopt = { in8, info: ainfo };
      const R = { blank: 'Blank date', blankId: 'Blank patient ID', unread: 'Unreadable date', y9999: 'Year 9999 (placeholder date)', pre1900: 'Year before 1900 (placeholder date)', future: 'After today (future encounter)', afterA: 'After the anchor date (not counted)', onA: 'On the anchor day (anchor day does not count)', noA: 'Patient has no anchor date (not counted)' };
      const PH = { blank: (k) => lePl(k, 'blank date'), unread: (k) => lePl(k, 'unreadable date'), y9999: (k) => lePl(k, 'year 9999 date'), pre1900: (k) => lePl(k, 'date before 1900', 'dates before 1900'), future: (k) => lePl(k, 'future date'), afterA: (k) => `${lePl(k, 'date')} after the anchor date`, onA: (k) => `${lePl(k, 'date')} on the anchor day`, noA: (k) => `${lePl(k, 'encounter')} not counted` };
      const n = { blank: 0, blankId: 0, unread: 0, y9999: 0, pre1900: 0, future: 0, afterA: 0, onA: 0, noA: 0, kept: 0 };
      const removed = [], cleaned = [], per = new Map(), seen = [], seenSet = new Set(), why = new Map();
      const mark = (m) => { if (m && !seenSet.has(m)) { seenSet.add(m); seen.push(m); } };
      const yearOf = (ms) => new Date(ms).getUTCFullYear();
      let dayFirstHint = 0;
      // anchors first, so encounter rows can be marked against them
      let anchors = null, aRows = 0, aBad = 0, aSeveral = 0, aPh = 0, aBlankId = 0, aFuture = 0; const aSeen = [], aSet = new Set();
      if (anchorMode) {
        if (!P.amrn) throw new Error('Choose the column for "Anchor table: patient ID".');
        if (!P.adate) throw new Error('Choose the column for "Anchor table: anchor date".');
        const am = RT.ci(A, P.amrn), ad = RT.ci(A, P.adate); if (am < 0 || ad < 0) throw new Error('Choose the anchor table columns again.');
        const aord = orderOf(A, ad); aOrdRow = `${RT.orderWord(aord)} (${howOf(A, ad)})`; anchors = new Map(); const days = new Map();
        for (const r of A.rows) {
          aRows++; const m = RT.mrn(r[am]); if (!m) { aBlankId++; continue; }
          if (!aSet.has(m)) { aSet.add(m); aSeen.push(m); }
          const ms = RT.blank(r[ad]) ? null : leParse(r[ad], aord, apopt); if (ms == null) { aBad++; continue; }
          const y = yearOf(ms); if (y === 9999 || y < 1900) { aPh++; continue; }
          const d = RT.dayOf(ms); (days.get(m) || days.set(m, new Set()).get(m)).add(d);
          if (!anchors.has(m) || d < anchors.get(m)) anchors.set(m, d); // several anchor dates: the earliest is used (as in Labs)
        }
        for (const s of days.values()) if (s.size > 1) aSeveral++; // LE-13: the same day twice is one anchor date
        for (const d of anchors.values()) if (d > today) aFuture++; // LE-9
      }
      const incl = P.aday !== 'not', V4 = ' (time zone from a 4-digit offset: check)';
      t.rows.forEach((r, i) => {
        const row = i + 2, raw = r[id], m = RT.mrn(r[im]), shown = RT.str(raw); let v4 = false; // LK-2: rows read through a 4-digit offset are marked
        const out = (key, short) => { n[key]++; removed.push([row, m, shown, short || '', R[key]]); cleaned.push([row, m, shown, short || '', v4 ? `${R[key]}${V4}` : R[key]]); if (m) { const w = why.get(m) || {}; w[key] = (w[key] || 0) + 1; why.set(m, w); } };
        if (RT.blank(raw)) { mark(m); return out('blank'); } // blank dates come out first, before anything else
        if (!m) return out('blankId');
        mark(m);
        const t4 = info.tz4; const ms = leParse(raw, ord, popt); v4 = info.tz4 > t4;
        if (ms == null) { if (ord === 'mdy' && typeof raw === 'string' && /^\s*(1[3-9]|2\d|3[01])[-\/.](0?[1-9]|1[0-2])[-\/.]\d{2,4}/.test(raw)) dayFirstHint++; return out('unread'); }
        const short = leShort(ms, fmt), d = RT.dayOf(ms), y = yearOf(ms);
        if (y === 9999) return out('y9999', short);
        if (y < 1900) return out('pre1900', short); // LE-3: 0001-01-01 and other years before 1900 are placeholders; 1900-01-01 stays a real date
        if (d > today) return out('future', short);
        if (anchorMode) {
          if (!anchors.has(m)) return out('noA', short);
          const a = anchors.get(m);
          if (d > a) return out('afterA', short);
          if (d === a && !incl) return out('onA', short);
        }
        n.kept++; cleaned.push([row, m, shown, short, v4 ? `Kept${V4}` : 'Kept']);
        // LE-1: a running last date, count and set of days per patient (no spread of a long list)
        const e = per.get(m); if (e) { if (d > e.last) e.last = d; e.n++; e.days.add(d); } else per.set(m, { last: d, n: 1, days: new Set([d]) });
      });
      if (anchorMode) for (const m of aSeen) mark(m);
      // LE-2: the YYYY-MM-DD columns come first, so later TAL tools pick a column they can read; short columns do not start with "Last"
      const cols = ['MRN'];
      if (anchorMode && P.iso) cols.push('Anchor date (YYYY-MM-DD)');
      if (P.iso) cols.push('Last encounter date (YYYY-MM-DD)'); // LF-1: the readable column holds the word "date"; the short ones do not
      if (anchorMode) cols.push(`Anchor, short (${FMT})`);
      cols.push(`Last encounter, short (${FMT})`);
      if (anchorMode) cols.push('Days from last encounter to anchor');
      cols.push(anchorMode ? 'Encounters counted (on or before anchor)' : 'Encounters counted', 'Encounter days', 'Note');
      const rows = [], noDate = []; let withDate = 0, noAnchorM = 0, noRows = 0;
      const reasonText = (m) => Object.entries(why.get(m) || {}).filter(([k]) => PH[k]).map(([k, c]) => PH[k](c)).join(', ');
      for (const m of seen) {
        const e = per.get(m), a = anchors ? anchors.get(m) : null;
        const r = [m];
        if (anchorMode && P.iso) r.push(a == null ? '' : RT.iso(a));
        if (P.iso) r.push(e ? RT.iso(e.last) : '');
        if (anchorMode) r.push(a == null ? '' : leShort(a, fmt));
        r.push(e ? leShort(e.last, fmt) : '');
        if (anchorMode) r.push(e ? RT.days(e.last, a) : '');
        let note = '';
        if (e) withDate++;
        else {
          if (anchorMode && a == null) { noAnchorM++; note = 'No usable anchor date'; }
          else if (anchorMode && !why.has(m)) { noRows++; note = 'No encounter rows'; }
          else note = anchorMode ? `No valid encounter ${incl ? 'on or before' : 'before'} the anchor date` : 'No valid encounter date';
          const rs = reasonText(m); if (rs) note += `: ${rs}`; // LE-12
          noDate.push([m, note]);
        }
        r.push(e ? e.n : 0, e ? e.days.size : 0, note); rows.push(r);
      }
      const nRead = t.rows.length, nMrn = seen.length;
      const summary = [['Rows read', nRead], ['Blank dates (removed first)', n.blank], ['Blank patient ID', n.blankId], ['Unreadable dates', n.unread], ['Year 9999 (placeholder dates)', n.y9999], ['Year before 1900 (placeholder dates)', n.pre1900], ['After today (future encounters)', n.future]];
      if (anchorMode) summary.push(['After the anchor date', n.afterA], ['On the anchor day (not counted)', n.onA], ['Encounters of patients with no anchor date', n.noA]);
      summary.push(['Encounter rows used', n.kept], ['Patients (MRNs)', nMrn], ['Patients with a last encounter', withDate], ['Patients with no valid date', nMrn - withDate - noAnchorM - noRows]);
      if (anchorMode) summary.push(['Patients with no usable anchor date', noAnchorM], ['Patients in the anchor table with no encounter rows', noRows], ['Anchor rows read', aRows], ['Anchor rows with a blank or unreadable date', aBad], ['Anchor rows with a placeholder date (year 9999 or before 1900)', aPh], ['Anchor rows with a blank patient ID', aBlankId], ['Patients with several anchor dates (earliest used)', aSeveral], ['Anchor dates after today (used)', aFuture]);
      const ZONE = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown'; } catch (e) { return 'unknown'; } })(); // LF-8
      summary.push([(anchorMode ? 'Encounter dates' : 'Dates') + ' with a time zone (changed to this computer\'s local day)', info.tz], ...(anchorMode ? [['Anchor dates with a time zone (changed the same way)', ainfo.tz]] : []), [(anchorMode ? 'Encounter dates' : 'Dates') + ' with an offset that is not a real time zone (read as written)', info.badZone], ...(anchorMode ? [['Anchor dates with an offset that is not a real time zone (read as written)', ainfo.badZone]] : []), [(anchorMode ? 'Encounter dates' : 'Dates') + ' with a time then -hh:mm or +h, a range or a zone (read as written)', info.ambZone], ...(anchorMode ? [['Anchor dates with a time then -hh:mm or +h, a range or a zone (read as written)', ainfo.ambZone]] : []), [(anchorMode ? 'Encounter dates' : 'Dates') + ' read as a time zone from a 4-digit offset straight after a time (like 23:30-0500; also in the time zone row)', info.tz4], ...(anchorMode ? [['Anchor dates read as a time zone from a 4-digit offset straight after a time (also in the time zone row)', ainfo.tz4]] : []), ['This computer\'s time zone', ZONE], ['Today\'s date used', RT.iso(today)], ['Short date format', FMT], ['Dates like 03/04/2025 read', `${RT.orderWord(ord)} (${orderHow})`], ...(aOrdRow ? [['Anchor dates like 03/04/2025 read', aOrdRow]] : []), ['8-digit dates in the file read as', in8 === 'ydm' ? 'YYYYDDMM' : 'YYYYMMDD']);
      const byReason = Object.keys(R).filter((k) => n[k]).map((k) => [R[k], n[k]]);
      const notes = [
        `Order of steps: blank dates are removed first; then rows with a blank patient ID, unreadable dates, placeholder dates (year 9999 or a year before 1900; 1900-01-01 is kept as a real date) and dates after today (${RT.iso(today)}); then each patient's latest remaining date is kept${anchorMode ? `, counting only encounters ${incl ? 'on or before' : 'before'} the patient's anchor date` : ', on or before today'}. Dates are compared by calendar day; times are dropped.`,
        `Short dates are written as ${FMT}${fmt === 'ydm' ? ' (year, day, month)' : ''}${P.iso ? ', with a YYYY-MM-DD column for other TAL tools' : ''}. Dates like 03/04/2025 were read ${RT.orderWord(ord)} (${orderHow}). 8-digit dates like ${in8 === 'ydm' ? '20251403' : '20250314'} are read as ${in8 === 'ydm' ? 'YYYYDDMM' : 'YYYYMMDD'}; other numbers from 20000 to 2958465 as Excel dates; two-digit years as 2000 to 2049 or 1950 to 1999.`,
        'Row in table counts the header as row 1 and skips blank rows, so it can differ from the row number in Excel when the sheet has title or blank rows.', // LE-11
      ];
      if (!P.iso) notes.push(`Other TAL tools cannot read ${FMT} dates. Turn on the YYYY-MM-DD column if a later pipeline step needs the date.`); // LE-2
      if (fmt === 'ydm') notes.push('TAL reads 8-digit dates as YYYYMMDD unless you choose otherwise. If you load this YYYYDDMM file again, set "8-digit dates in the file" to YYYYDDMM.'); // LE-14
      const where = (k) => [[info[k], 'encounter'], [ainfo[k], 'anchor']].filter(([c]) => c); // LG-4: say which table the values are in
      const inTables = (k, f) => where(k).map(([c, w]) => f(c, w)).join(' ');
      if (info.tz + ainfo.tz) notes.push(`${inTables('tz', (c, w) => `${lePl(c, `${w} date`)} had a time zone (like Z or -05:00) and ${c === 1 ? 'was' : 'were'} changed to this computer's local day and time (${ZONE}) before the day was taken.`)} Another computer in another time zone can give a different day for these rows.`); // LE-4, LF-8
      if (info.tz4 + ainfo.tz4) notes.push(`${inTables('tz4', (c, w) => `${lePl(c, `${w} date`)} had a time followed straight away by a 4-digit offset (like 23:30-0500) and ${c === 1 ? 'was' : 'were'} read as a time zone.`)} If your file writes overnight time ranges this way (like 20:00-0800), check ${[...(info.tz4 ? [`the ${info.tz4 === 1 ? 'row' : 'rows'} marked "time zone from a 4-digit offset" in the Status column of Cleaned encounters`] : []), ...(ainfo.tz4 ? [`${ainfo.tz4 === 1 ? 'this anchor date' : 'these anchor dates'} in your anchor table`] : [])].join(' and ')}, since the day may have moved.`); // LJ-3, LK-2: each table pointed to where its rows are
      if (info.badZone + ainfo.badZone) notes.push(inTables('badZone', (c, w) => `${lePl(c, `${w} date`)} had an offset that is not a real time zone (over 14 hours, or minutes over 59), so ${c === 1 ? 'it was' : 'they were'} read as written and then checked like any other date.`)); // LG-1, LH-2
      if (info.ambZone + ainfo.ambZone) { const k = info.ambZone + ainfo.ambZone, list = where('ambZone').map(([c, w]) => lePl(c, `${w} date`)).join(' and '); // LI-3: explained once
        notes.push(`${list} ${k === 1 ? 'has' : 'have'} a time followed by a dash or plus sign and another time or offset (like 09:00-10:00, 9:00 AM-05:00 or 22:00+2), which could be a time range or a time zone. TAL took the day as written, then checked ${k === 1 ? 'it' : 'them'} like any other date. Write a time zone as -0500 after a time like 23:30, with seconds (09:00:00-05:00) or after a space if it is one.`); } // LH-1, LI-2
      if (info.only8 + ainfo.only8) notes.push(`${inTables('only8', (c, w) => `${lePl(c, `${w} date`)} written as 8 digits could not be read as YYYYDDMM but would be valid as YYYYMMDD.`)} If the file writes dates as YYYYMMDD, set "8-digit dates in the file" to YYYYMMDD.`); // LF-8, LG-4
      if (info.six + ainfo.six) notes.push(inTables('six', (c, w) => `${lePl(c, `${w} date`)} ${c === 1 ? 'is' : 'are'} written as 6 digits (like 031425) and ${c === 1 ? 'was' : 'were'} not read, since 6 digits could be MMDDYY or YYMMDD. Write ${c === 1 ? 'it' : 'them'} with separators or a 4-digit year.`)); // LF-3, LG-4
      if (A && !anchorMode) notes.push('The anchor table was not used, because "Last encounter" is set to "On or before today". Choose "On or before each patient\'s anchor date" to use it.'); // LE-8
      if (anchorMode) notes.push(`Patients with several anchor dates use the earliest (${lePl(aSeveral, 'patient')}). Days from last encounter to anchor = anchor date minus last encounter date${incl ? ' (0 = same day)' : ''}.`);
      if (aFuture) notes.push(`${lePl(aFuture, 'patient')} ${aFuture === 1 ? 'has an anchor date' : 'have anchor dates'} after today; ${aFuture === 1 ? 'it was' : 'they were'} used as written. Check ${aFuture === 1 ? 'it' : 'them'} if anchors should be in the past.`); // LE-9
      if (dayFirstHint) notes.push(`${dayFirstHint} unreadable date${dayFirstHint > 1 ? 's look' : ' looks'} day first (for example 14/03/2025). If the file writes dates day first, set "Dates like 03/04/2025" to "Day first".`);
      if (n.unread) notes.push(`${lePl(n.unread, 'date')} could not be read; see "Removed rows".`);
      const asWritten = (tb) => { tb.textCols = [2]; return tb; }; // LE-15: "Date as written" stays text in .xlsx
      const extras = [
        { name: 'Removed rows', table: asWritten(RT.table(['Row in table', 'MRN', 'Date as written', `Short date (${FMT})`, 'Reason'], removed)) },
        { name: 'Summary', table: RT.table(['Measure', 'Value'], summary) },
        { name: 'Cleaned encounters', table: asWritten(RT.table(['Row in table', 'MRN', 'Date as written', `Short date (${FMT})`, 'Status'], cleaned.sort((x, y) => x[0] - y[0]))) },
      ];
      if (noDate.length) extras.push({ name: 'Patients with no last encounter', table: RT.table(['MRN', 'Why'], noDate) });
      const tiles = [[nRead, 'rows read'], [n.blank, 'blank dates'], [n.unread, 'unreadable'], [n.y9999 + n.pre1900, 'placeholder dates (year 9999 or before 1900)'], [n.future, 'future'], [withDate, 'patients with a last encounter'], [nMrn - withDate, anchorMode ? 'patients with no date or no anchor' : 'patients with no valid date']];
      return { table: RT.table(cols, rows), extras,
        report: [RT.tiles(tiles), byReason.length ? RT.bars('Rows removed or not counted, by reason', byReason) : RT.note('No rows were removed.'), ...notes.map((x) => RT.note(x))],
        log: [`Read ${nRead} encounter rows; ${n.kept} used; ${removed.length} removed or not counted.`] };
    },
  });
  /* ================= Drug at event (Dec 20 2026; upgrades Exposure windows, keeps the id 'exposure') ================= */
  // Products and brands whose ingredients the shared drug list does not give (combinations, aspirin products, estrogens).
  // name | ingredient + ingredient. A starter list: names not here are still matched by ingredient words in the name.
  const DE_PRODUCTS = `aspirin|aspirin
asa|aspirin
acetylsalicylic acid|aspirin
ecotrin|aspirin
bayer aspirin|aspirin
durlaza|aspirin
vazalore|aspirin
bufferin|aspirin
ascriptin|aspirin
easprin|aspirin
zorprin|aspirin
st joseph aspirin|aspirin
excedrin|aspirin+acetaminophen+caffeine
excedrin pm|acetaminophen+diphenhydramine
excedrin tension headache|acetaminophen+caffeine
excedrin aspirin free|acetaminophen+caffeine
goody s|aspirin+acetaminophen+caffeine
goodys|aspirin+acetaminophen+caffeine
bc powder|aspirin+caffeine
anacin|aspirin+caffeine
anacin aspirin free|acetaminophen
aggrenox|aspirin+dipyridamole
yosprala|aspirin+omeprazole
fiorinal|aspirin+butalbital+caffeine
percodan|aspirin+oxycodone
alka seltzer|aspirin+sodium bicarbonate+citric acid
alka seltzer original|aspirin+sodium bicarbonate+citric acid
alka seltzer plus|alka-seltzer plus (check the product)
alka seltzer heartburn|sodium bicarbonate+citric acid
alka seltzer gold|sodium bicarbonate+citric acid+potassium bicarbonate
5 asa|mesalamine
mesalamine|mesalamine
non aspirin|aspirin-free product
aspirin free|aspirin-free product
no aspirin|aspirin-free product
estradiol|estradiol
estradiol valerate|estradiol
estradiol cypionate|estradiol
estradiol acetate|estradiol
estrace|estradiol
estrogel|estradiol
divigel|estradiol
elestrin|estradiol
evamist|estradiol
vivelle|estradiol
vivelle dot|estradiol
climara|estradiol
alora|estradiol
minivelle|estradiol
menostar|estradiol
dotti|estradiol
lyllana|estradiol
estraderm|estradiol
vagifem|estradiol
yuvafem|estradiol
imvexxy|estradiol
estring|estradiol
femring|estradiol
delestrogen|estradiol
depo estradiol|estradiol
conjugated estrogens|conjugated estrogens
premarin|conjugated estrogens
synthetic conjugated estrogens|conjugated estrogens
estrogens conjugated|conjugated estrogens
estrogens conjugated synthetic|conjugated estrogens
estrogens esterified|esterified estrogens
estrogen conjugated|conjugated estrogens
estrogen esterified|esterified estrogens
conjugated estrogen|conjugated estrogens
esterified estrogen|esterified estrogens
cenestin|conjugated estrogens
enjuvia|conjugated estrogens
esterified estrogens|esterified estrogens
menest|esterified estrogens
estratest|esterified estrogens+methyltestosterone
estropipate|estropipate
ogen|estropipate
estriol|estriol
estetrol|estetrol
mestranol|mestranol
ethinyl estradiol|ethinyl estradiol
prempro|conjugated estrogens+medroxyprogesterone
premphase|conjugated estrogens+medroxyprogesterone
duavee|conjugated estrogens+bazedoxifene
activella|estradiol+norethindrone
mimvey|estradiol+norethindrone
amabelz|estradiol+norethindrone
combipatch|estradiol+norethindrone
climara pro|estradiol+levonorgestrel
angeliq|estradiol+drospirenone
prefest|estradiol+norgestimate
bijuva|estradiol+progesterone
natazia|estradiol+dienogest
femhrt|ethinyl estradiol+norethindrone
jinteli|ethinyl estradiol+norethindrone
fyavolv|ethinyl estradiol+norethindrone
yaz|ethinyl estradiol+drospirenone
yasmin|ethinyl estradiol+drospirenone
ocella|ethinyl estradiol+drospirenone
gianvi|ethinyl estradiol+drospirenone
loryna|ethinyl estradiol+drospirenone
syeda|ethinyl estradiol+drospirenone
beyaz|ethinyl estradiol+drospirenone
safyral|ethinyl estradiol+drospirenone
loestrin|ethinyl estradiol+norethindrone
lo loestrin|ethinyl estradiol+norethindrone
microgestin|ethinyl estradiol+norethindrone
junel|ethinyl estradiol+norethindrone
blisovi|ethinyl estradiol+norethindrone
larin|ethinyl estradiol+norethindrone
taytulla|ethinyl estradiol+norethindrone
minastrin|ethinyl estradiol+norethindrone
sprintec|ethinyl estradiol+norgestimate
tri sprintec|ethinyl estradiol+norgestimate
tri lo sprintec|ethinyl estradiol+norgestimate
ortho tri cyclen|ethinyl estradiol+norgestimate
ortho cyclen|ethinyl estradiol+norgestimate
mononessa|ethinyl estradiol+norgestimate
estarylla|ethinyl estradiol+norgestimate
mili|ethinyl estradiol+norgestimate
seasonique|ethinyl estradiol+levonorgestrel
seasonale|ethinyl estradiol+levonorgestrel
levora|ethinyl estradiol+levonorgestrel
portia|ethinyl estradiol+levonorgestrel
aviane|ethinyl estradiol+levonorgestrel
lutera|ethinyl estradiol+levonorgestrel
alesse|ethinyl estradiol+levonorgestrel
nordette|ethinyl estradiol+levonorgestrel
amethyst|ethinyl estradiol+levonorgestrel
jolessa|ethinyl estradiol+levonorgestrel
quasense|ethinyl estradiol+levonorgestrel
camrese|ethinyl estradiol+levonorgestrel
twirla|ethinyl estradiol+levonorgestrel
apri|ethinyl estradiol+desogestrel
desogen|ethinyl estradiol+desogestrel
kariva|ethinyl estradiol+desogestrel
mircette|ethinyl estradiol+desogestrel
ortho cept|ethinyl estradiol+desogestrel
reclipsen|ethinyl estradiol+desogestrel
enskyce|ethinyl estradiol+desogestrel
nuvaring|ethinyl estradiol+etonogestrel
eluryng|ethinyl estradiol+etonogestrel
annovera|ethinyl estradiol+segesterone
xulane|ethinyl estradiol+norelgestromin
ortho evra|ethinyl estradiol+norelgestromin
zafemy|ethinyl estradiol+norelgestromin
cryselle|ethinyl estradiol+norgestrel
low ogestrel|ethinyl estradiol+norgestrel
nextstellis|estetrol+drospirenone`;
  // a word that stands for a group of ingredients
  const DE_GROUPS = { estrogen: ['estradiol', 'conjugated estrogens', 'esterified estrogens', 'estropipate', 'estriol', 'estetrol', 'mestranol', 'ethinyl estradiol'] };
  DE_GROUPS.estrogens = DE_GROUPS.estrogen;
  const DE_CONTRA = new Set(['ethinyl estradiol', 'mestranol', 'estetrol']); // estrogens used mainly in hormonal contraceptives
  const deNorm = (v) => RT.lc(v).replace(/[®™]/g, ' ').replace(/[^\p{L}0-9]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const deKey = (v) => RT.lc(v).replace(/\s+/g, ' ').trim(); // keys for keep/exclude choices
  const DE_PROD = new Map(); for (const l of DE_PRODUCTS.split('\n')) { const [k, v] = l.split('|'); DE_PROD.set(deNorm(k), v.split('+')); }
  const DE_PKEYS = [...DE_PROD.keys()].sort((a, b) => b.length - a.length);
  const deWord = (hay, w) => (' ' + hay + ' ').includes(' ' + w + ' ');
  // ingredients in a drug name: listed products first (longest first, each piece of text used once), then the shared drug list
  const deLast = (a, f) => { for (let i = a.length - 1; i >= 0; i--) if (f(a[i])) return a[i]; return undefined; };
  const DE_ASPFREE = /\b(aspirin free|non aspirin|no aspirin)\b/;
  const deRead = (raw, norm) => { // one reading of a name: listed products (longest first, each piece of text used once), then the shared drug list
    const out = new Set(); let s = ' ' + deNorm(raw) + ' ', took = false;
    for (const k of DE_PKEYS) { const w = ' ' + k + ' '; let at; while ((at = s.indexOf(w)) >= 0) { took = true; for (const g of DE_PROD.get(k)) out.add(g); s = s.slice(0, at) + ' ' + '\u0001'.repeat(k.length) + ' ' + s.slice(at + w.length); } }
    // DB-1: with no listed product the shared list reads the name as written (it needs the "-" or "/" of a combination);
    // DA-2: after a listed product it reads only the rest ("5 ASA" stays mesalamine)
    const rest = s.replace(/\u0001+/g, ' ').trim(), n = !took ? norm(raw) : rest ? norm(rest) : {};
    const addN = (x) => { if (x && x.generic) { const parts = x.parts || x.generic.split(/\s*[/+]\s*/); for (const p of parts) if (p) out.add(p.trim()); } };
    addN(n);
    // DC-1: three-part and comma-written combinations ("amlodipine-valsartan-hydrochlorothiazide", "Levodopa, Carbidopa"): each piece is read too
    // (pieces of 4 letters or more, so "5-ASA" or "ER" are never read on their own)
    const pieces = !took ? RT.str(raw).split(/\s*(?:[-\/+&,;]|\band\b)\s*/i) : rest.split(/\s+/);
    if (pieces.length > 1) for (const pc of pieces) { const t = pc.trim(); if ((t.match(/\p{L}/gu) || []).length >= 4) addN(norm(t)); }
    return out;
  };
  const deIngredients = (raw, norm) => {
    let out = deRead(raw, norm);
    // DA-1, DB-2: EHR lists often write a generic name inverted ("ESTROGENS, CONJUGATED 0.625 MG"); the swapped reading is used only when
    // the name as written gives nothing, and it takes the whole text after the comma up to the strength
    if (!out.size) { const inv = /^\s*([^,\d]+?)\s*,\s*([^,\d(]+)/.exec(RT.str(raw)); if (inv) out = deRead(`${inv[2].trim()} ${inv[1].trim()}`, norm); }
    if (DE_ASPFREE.test(deNorm(raw))) { out.delete('aspirin'); out.add('aspirin-free product'); } // DB-3: "Aspirin Free Excedrin", "Bayer Aspirin Free"
    return [...out];
  };
  const DE_TESTWORDS = /\b(test|tests|testing|assay|level|levels|receptor|receptors|panel|screen|screening|lab|serum|plasma|urine|measurement|antibody|antibodies|allergy|allergic|intolerance)\b/i;
  const DE_ROUTEWORDS = [['vaginal', /\b(vag|vaginal|vaginally|pv|ovule|pessary|ring|estring|femring|vagifem|yuvafem|imvexxy)\b/i], ['topical', /\b(topical|cream|crm|ointment|lotion)\b/i], ['patch or gel (skin)', /\b(patch|transdermal|td|gel|spray|film|climara|vivelle|alora|minivelle|menostar|estraderm|divigel|estrogel|elestrin|evamist)\b/i], ['injection', /\b(inj|injection|injectable|im|iv|intravenous|intramuscular|depo)\b/i], ['eye, ear or nose', /\b(ophthalmic|ophth|otic|nasal|eye drops?)\b/i], ['inhaled', /\b(inhal\w*|nebul\w*|mdi)\b/i]];
  const DE_STATUS_OUT = /cancel|in error|entered in error|error|not taking|never (taken|started|filled|received|took)|did not take|void|refused|declined|deleted|wrong patient|duplicate/i;
  const DE_ACUTE = /\b(ed|er|emergency|inpatient|in patient|admission|admit|admitted|hospital|hospitalization|observation|obs|icu|acute)\b/i;
  const DE_NOTACUTE = /\b(outpatient|out patient|clinic|office|telephone|video|telehealth)\b/i; // DB-7: whole words, so "Clinical" is not "clinic"
  const DE_FOLLOW = /\b(clinic|office|telephone|phone|video|telehealth|follow ?up|infusion)\b/i; // DC-2: follow-up clinics, calls and infusions are never the event's own visit
  const DE_STRONG = /\b(ed|er|emergency|observation|obs)\b/i; // DB-7: these win over "outpatient" ("Hospital Outpatient Observation") // DA-3: "Hospital Outpatient Visit" is not the event's own stay
  const DE_REASON_OUT = /in error|entered in error|wrong patient|erroneous/i; // DA-5: a discontinue reason says why an order ended, so only errors drop the order
  const deChoices = (x) => { const m = new Map(); for (const l of String(x || '').split(/\r?\n/)) { const s = l.trim(); if (!s || s.startsWith('#')) continue; const k = s.lastIndexOf('|'); if (k < 0) continue; const v = s.slice(0, k), a = s.slice(k + 1).trim().toLowerCase(); const act = /^(keep|yes|k|in|use)$/.test(a) ? 'keep' : /^(exclude|no|x|out|drop|leave out)$/.test(a) ? 'exclude' : null; if (act) m.set(v.trim() === '(blank)' ? '' : /:\s*\(blank\)\s*$/i.test(v) ? deKey(v.replace(/\(blank\)\s*$/i, '')) : deKey(v), act); } return m; }; // DA-7: "Route: (blank)" is the blank route
  const deAnd = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const deNumIn = (v) => { if (typeof v === 'number') return isFinite(v) ? v : null; const m = /^\s*(\d+(?:\.\d+)?)\s*(?:d|days?)?\s*$/i.exec(RT.str(v)); return m ? +m[1] : null; };
  const deIntIn = (v) => { if (typeof v === 'number') return isFinite(v) && v >= 0 && Math.floor(v) === v ? v : null; const m = /^\s*(\d+)(?:\.0+)?\s*$/.exec(RT.str(v)); return m ? +m[1] : null; };

  // the older Exposure windows rules, kept so setups saved before Dec 20 2026 give the same answers
  function legacyExposure(I, P) {
    P = { filter: 'apixaban\nrivaroxaban\ndabigatran\nedoxaban\nwarfarin', by: 'class', nostop: 'ongoing', look: 90, ...Object.fromEntries(Object.entries(P).filter(([, v]) => v !== undefined)) };
    const A = I.main, M = I.other, norm = medNormalizer('');
    if (P.look === '' || P.look == null || !isFinite(+P.look) || +P.look < 0) throw new Error('Fill in the look-back window as a number of days, 0 or more.'); // E14
      const typed = RT.lines(String(P.filter || '').replace(/,/g, '\n'));
      const want = typed.map((w) => (norm(w).generic || w).toLowerCase()); const known = typed.map((w) => !!norm(w).generic);
      const im = RT.ci(M, P.mrn2), idr = RT.ci(M, P.drug), is = RT.ci(M, P.xs), ie = RT.ci(M, P.xe), isu = RT.ci(M, P.supply);
      const supplyDays = (v) => { if (typeof v === 'number') return isFinite(v) ? v : null; const m = /^\s*(\d+(?:\.\d+)?)\s*(?:d|days?)?\s*$/i.exec(RT.str(v)); return m ? +m[1] : null; }; // E8: "30 days" = 30
      const per = new Map(); const notUsed = []; const hitWant = new Set(); let rawKept = 0;
      const wb = (cell, w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(cell);
      M.rows.forEach((r, i) => {
        const n = norm(r[idr]); let g = (n.generic || RT.lc(r[idr])).toLowerCase();
        if (want.length) {
          let k = want.indexOf(g); if (k < 0 && n.parts) k = want.findIndex((w) => n.parts.includes(w)); // Tool 12 M3: a combination matches a filter on either drug
          if (k < 0 && !n.generic) { const cell = RT.lc(r[idr]); k = want.findIndex((w, j) => !known[j] && wb(cell, w)); if (k >= 0) g = want[k]; } // E6: a drug not in the reference list matches by whole word
          if (k < 0) return; hitWant.add(k);
        } else if (!n.generic) rawKept++;
        const bad = (why) => notUsed.push([i + 2, RT.str(r[im]), RT.str(r[idr]), RT.str(r[is]), ie >= 0 ? RT.str(r[ie]) : '', isu >= 0 ? RT.str(r[isu]) : '', why]);
        const k = RT.mrn(r[im]); if (!k) return bad('no patient ID'); // shared fix A: a blank ID never matches
        const s = RT.date(r[is]); if (s == null) return bad('start date missing or unreadable');
        let e = ie >= 0 ? RT.date(r[ie]) : null;
        if (e == null && ie >= 0 && !RT.blank(r[ie])) return bad('stop date unreadable'); // E3: only a blank stop falls through to supply or the "no stop" choice
        if (e != null && RT.dayOf(e) < RT.dayOf(s)) return bad('stop before start'); // E7
        let su = null; if (e == null && isu >= 0 && !RT.blank(r[isu])) { su = supplyDays(r[isu]); if (su == null) return bad('days supply unreadable'); }
        if (e == null && su != null) e = s + su * RT.DAY; if (e == null && P.nostop !== 'ongoing') e = s + +P.nostop * RT.DAY;
        const e0 = e; if (e != null) e += (+P.grace || 0) * RT.DAY;
        const lab = P.by === 'any' ? 'Drug' : P.by === 'class' ? n.cls || g : n.generic || g;
        (per.get(k) || per.set(k, []).get(k)).push({ s: RT.dayOf(s), e: e == null ? null : RT.dayOf(e), e0: e0 == null ? null : RT.dayOf(e0), lab }); // E4: compared by calendar day
      });
      const labs = [...new Set([...per.values()].flat().map((x) => x.lab))].sort();
      const out = RT.copy(A), ia = RT.ci(A, P.anchor), iam = RT.ci(A, P.mrn), L = +P.look * RT.DAY;
      const cnt = {}; let noAnchor = 0; A.rows.forEach((r) => { if (RT.date(r[ia]) == null) noAnchor++; });
      for (const lab of labs) {
        const at = [], inLb = [], since = [], sinceStop = []; const onPat = new Set();
        for (const r of A.rows) {
          const a0 = RT.date(r[ia]); const list = (per.get(RT.mrn(r[iam]) || '\u0000') || []).filter((x) => x.lab === lab);
          if (a0 == null) { at.push(''); inLb.push(''); since.push(''); sinceStop.push(''); continue; }
          const a = RT.dayOf(a0);
          const on = list.filter((x) => x.s <= a && (x.e == null || x.e >= a));
          const lb = list.filter((x) => x.s <= a && (x.e == null || x.e >= a - L));
          at.push(on.length ? 'Yes' : 'No'); inLb.push(lb.length ? 'Yes' : 'No');
          const starts = list.filter((x) => x.s <= a).map((x) => x.s); since.push(starts.length ? RT.days(Math.max(...starts), a) : '');
          const stops = list.filter((x) => x.e0 != null && x.e0 < a).map((x) => x.e0); sinceStop.push(on.length || !stops.length ? '' : RT.days(Math.max(...stops), a)); // E5: from the real stop date, not stop + grace
          if (on.length && RT.mrn(r[iam])) onPat.add(RT.mrn(r[iam]));
        }
        cnt[lab] = onPat.size; // E11: a patient on two rows is counted once
        const nm = P.by === 'any' ? 'Any drug' : lab;
        RT.addCol(out, `${nm} at anchor`, at); RT.addCol(out, `${nm} in ${+P.look} days before`, inLb); RT.addCol(out, `${nm} days since last start`, since); RT.addCol(out, `${nm} days since stop`, sinceStop);
      }
      const why = new Map(); notUsed.forEach((r) => why.set(r[6], (why.get(r[6]) || 0) + 1));
      const missed = typed.filter((w, j) => !hitWant.has(j));
      const nts = [];
      if (notUsed.length) nts.push(`${notUsed.length} medication row${notUsed.length > 1 ? 's were' : ' was'} not used: ${[...why].map(([k, n]) => `${n} ${k}`).join('; ')}. See "Medication rows not used". An unreadable stop date or supply is never read as "still on".`);
      if (missed.length) nts.push(`No rows matched ${missed.map((w) => `"${w}"`).join(', ')}. Check the spelling.`); // E12
      if (rawKept) nts.push(`${rawKept} medication row${rawKept > 1 ? 's have' : ' has'} a drug name not in the reference list; ${rawKept > 1 ? 'they are' : 'it is'} grouped by the text as written.`);
      if (noAnchor) nts.push(`${noAnchor} patient${noAnchor > 1 ? 's have' : ' has'} no usable anchor date; their cells are blank.`); // E15
      nts.push(`Dates are compared by calendar day. Grace days (${+P.grace || 0}) change Yes/No only; "days since stop" counts from the real stop date. Open choices, not yet decided: a drug started on the anchor day counts as on at the anchor; "in ${+P.look} days before" includes the anchor day and uses the grace days; no stop and no supply is "${P.nostop === 'ongoing' ? 'still on' : `${P.nostop} days`}".`);
      return { table: out, extras: notUsed.length ? [{ name: 'Medication rows not used', table: RT.table(['Medication row', 'Patient ID', 'Drug', 'Start', 'Stop', 'Days supply', 'Reason'], notUsed) }] : [],
        report: [labs.length ? RT.bars('Patients on the drug at the anchor date', labs.map((l) => [P.by === 'any' ? 'Any drug' : l, cnt[l] || 0])) : RT.note('No matching drugs were found. Check the drug list and column choices.'), ...nts.map((x) => RT.note(x))] };
  }

  RT.tool({
    id: 'exposure', group: 'cohort', name: 'Drug at event', icon: 'pill',
    desc: 'Says Yes, No or Unknown for whether each patient was on a drug of interest at their event date (for example estrogen at a stroke, or aspirin at a fibroid diagnosis). Cleans the medication rows first (blanks, dates, drug names, route, status), merges refills into periods, and counts every removed or changed row with its reason.',
    inputs: [{ key: 'main', label: 'Event dates (MRN and event date; can be the medication table itself)' }, { key: 'other', label: 'Medications (MRN, drug, start and stop)' }, { key: 'enc', label: 'Encounters (optional: MRN and visit date, to tell No from Unknown)', need: false }],
    params: [
      { key: 'mrn', label: 'Event table: patient ID (MRN)', type: 'col', guess: [MRN, MRN2], need: true },
      { key: 'anchor', label: 'Event table: event date', type: 'col', guess: [/event|stroke|diagnos|index|anchor|onset|admi/i, /date|time/i], not: /birth|dob|death|died|start|stop|end|order/i, need: true },
      { key: 'mrn2', label: 'Medications: patient ID (MRN)', type: 'col', of: 'other', guess: [MRN, MRN2], need: true },
      { key: 'drug', label: 'Medications: drug name', type: 'col', of: 'other', guess: [/^(drug|medication|med|medicine)( name)?$/i, /drug|medic|med.?name|generic|description/i], not: /date|route|form|status|class|reason|dose|suppl|refill/i, need: true },
      { key: 'xs', label: 'Medications: start date', type: 'col', of: 'other', guess: [/start|begin/i, /order.?date|fill|disp/i], not: /review|reconcil/i, need: true },
      { key: 'xe', label: 'Medications: stop date', type: 'col', of: 'other', guess: /stop|end|discontinu/i, not: /reason/i },
      { key: 'drugs', label: 'Drug of interest: ingredients, brands or group words, one per line', type: 'textarea', def: 'aspirin', rows: 3, help: 'For example "aspirin", or "estrogen" for every estrogen (estradiol, conjugated estrogens, ethinyl estradiol and others). Brands and combinations are matched by ingredient, so Excedrin counts as aspirin. All the names you keep count as one drug.' },
      { key: 'label', adv: true, label: 'Name for the result columns (blank = the first line above)', type: 'text', def: '' },
      { key: 'names', label: 'Drug names: keep or exclude (filled in by the Apply button)', type: 'textarea', def: '', rows: 3, help: 'One per line: name as written | keep or exclude. Names not listed use the default shown in "Drug names found".' },
      { key: 'route', adv: true, label: 'Medications: route (optional)', type: 'col', of: 'other', guess: /^route|route$/i },
      { key: 'form', adv: true, label: 'Medications: dose form (optional)', type: 'col', of: 'other', guess: /^(dose.?)?form$|dosage.?form|formulation/i },
      { key: 'status', adv: true, label: 'Medications: order status (optional)', type: 'col', of: 'other', guess: /status/i, not: /date/i },
      { key: 'dcreason', adv: true, label: 'Medications: discontinue reason (optional)', type: 'col', of: 'other', guess: /(discontinu|stop|cancel).*reason|reason/i },
      { key: 'oclass', adv: true, label: 'Medications: order class (optional: outpatient, inpatient, historical)', type: 'col', of: 'other', guess: /order.?class|class.*order|^class$|order.?type/i },
      { key: 'cats', label: 'Route, form, status and class: keep or exclude (filled in by the Apply button)', type: 'textarea', def: '', rows: 3, help: 'One per line: Column: value | keep or exclude. Values not listed use the default shown in "Values found".' },
      { key: 'review', adv: true, label: 'Medications: reconciliation or last reviewed date (optional)', type: 'col', of: 'other', guess: /review|reconcil|verified/i },
      { key: 'odate', adv: true, label: 'Medications: order date and time (optional)', type: 'col', of: 'other', guess: /order.?(date|time|dt)|ordered/i, not: /class|type|status/i },
      { key: 'enctype', adv: true, label: 'Medications: encounter type (optional)', type: 'col', of: 'other', guess: /enc.*type|visit.?type|encounter.?class|patient.?class|setting/i },
      { key: 'encdate', adv: true, label: 'Medications: encounter date (optional)', type: 'col', of: 'other', guess: /(enc|encounter|visit|admi\w*|contact).*(date|time|dt)/i, not: /type|class/i },
      { key: 'supply', adv: true, label: 'Medications: days supply (optional)', type: 'col', of: 'other', guess: /suppl/i },
      { key: 'refills', adv: true, label: 'Medications: number of refills (optional)', type: 'col', of: 'other', guess: /refill/i },
      { key: 'emrn', label: 'Encounters: patient ID (MRN)', type: 'col', of: 'enc', guess: [MRN, MRN2], ifIn: 'enc' },
      { key: 'edate', label: 'Encounters: visit date', type: 'col', of: 'enc', guess: [/encounter.*(date|time)|(date|time).*encounter|visit.*date|contact.*date/i, /date|time/i], not: /birth|dob|death|died/i, ifIn: 'enc' },
      { key: 'order', adv: true, label: 'Dates like 03/04/2025', type: 'select', def: 'data', options: [['data', 'Use the Data page setting (month first if it is set to work it out)'], ['mdy', 'Month first (US): March 4, 2025'], ['dmy', 'Day first: 3 April 2025'], ['auto', 'Find it from the values (TAL asks when it cannot tell)']] },
      { key: 'today', adv: true, label: 'Today\'s date (leave empty for this computer\'s date)', type: 'date', def: '', help: 'A stop date after this day is treated as "no stop yet". Fill it in to repeat a run exactly later.' },
      { key: 'sameday', adv: true, label: 'A drug started on the event day', type: 'select', def: 'not', options: [['not', 'Does not count (it may have been given because of the event)'], ['counts', 'Counts as on the drug']] },
      { key: 'blackout', adv: true, label: 'Also ignore starts in the days just before the event (blackout days)', type: 'num', def: 1, help: '1 = a start the day before the event does not count. 0 = no blackout.' },
      { key: 'acute', adv: true, label: 'Orders from the event\'s own hospital or ED visit: ignore orders from such a visit up to this many days before the event', type: 'num', def: 1, help: 'Needs the encounter type column. Rows whose encounter type is ED, inpatient, admission or observation and whose encounter or order date is from this many days before the event onward are ignored for that event.' },
      { key: 'grace', adv: true, label: 'Grace days after a stop date', type: 'num', def: 0 },
      { key: 'gap', adv: true, label: 'Merge orders of the drug with gaps up to (days)', type: 'num', def: 30 },
      { key: 'openend', adv: true, label: 'Orders with no stop date (blank, year 9999 or after today)', type: 'select', def: 'supply', options: [['supply', 'End at days supply × (refills + 1) when given; otherwise still on'], ['on', 'Still on (ignore days supply)']] },
      { key: 'maxopen', adv: true, label: 'Longest an open order can last (days; blank = no limit)', type: 'num', def: '', help: 'For example 365: an order with no stop date and no supply ends 365 days after it started.' },
      { key: 'loose', adv: true, label: 'Loose version: any order in this many days before the event', type: 'num', def: 90 },
      { key: 'unk', adv: true, label: 'Unknown instead of No when', type: 'select', def: 'auto', options: [['auto', 'No record of any kind in the lookback (no encounter in the Encounters table, if chosen, and no medication row of any drug)'], ['never', 'Never (always Yes or No)']] },
      { key: 'unkdays', adv: true, label: 'Lookback for Unknown (days before the event)', type: 'num', def: 365 },
      { key: 'unkcode', adv: true, label: 'Unknown in the 1/0 columns', type: 'text', def: '', help: 'Blank by default. Type a value such as 9 or NA to use it instead.' },
      { key: 'multi', adv: true, label: 'More than one event date per patient', type: 'select', def: 'first', options: [['first', 'Use the earliest'], ['each', 'Every event as its own row']] },
      { key: 'evcols', adv: true, label: 'Columns of the event table in the result', type: 'select', def: 'auto', options: [['auto', 'All, unless the event table is the medication table (then MRN and event date only)'], ['all', 'All columns'], ['id', 'MRN and event date only']] },
      { key: 'rules', adv: true, label: 'Rules', type: 'select', def: 'auto', options: [['auto', 'Drug at event (setups saved with the older Exposure windows keep the older rules)'], ['new', 'Drug at event, always'], ['old', 'Older Exposure windows rules']] },
      // older Exposure windows settings, read only by the older rules
      { key: 'filter', label: 'Older rules: drugs', type: 'textarea', hide: true }, { key: 'by', label: 'Older rules: columns', type: 'text', hide: true },
      { key: 'look', label: 'Older rules: look-back', type: 'num', hide: true }, { key: 'nostop', label: 'Older rules: no stop', type: 'text', hide: true },
    ],
    run(I, P) {
      if (P.rules === 'old' || (P.rules !== 'new' && P.look !== undefined)) {
        const o = legacyExposure(I, P);
        o.report = [...(o.report || []), RT.note(P.rules === 'old' ? 'Older Exposure windows rules were chosen in "Rules".' : 'This setup was saved with the older Exposure windows tool, so it used the older rules (a drug started on the anchor day counts; one column set per drug or class). Set "Rules" to "Drug at event, always" to use the new rules.')];
        return o;
      }
      return drugAtEvent(I, P);
    },
  });

  function drugAtEvent(I, P) {
    const A = I.main, M = I.other, X = I.enc || null, norm = medNormalizer('');
    const numP = (v, label, min, blankOk) => { if ((v === '' || v == null) && blankOk) return null; const n = +v; if (v === '' || v == null || !isFinite(n) || n < min || Math.floor(n) !== n) throw new Error(`Fill in "${label}" as a whole number of days, ${min} or more${blankOk ? ', or leave it blank' : ''}.`); return n; };
    const B = numP(P.blackout, 'blackout days', 0), AC = numP(P.acute, 'orders from the event\'s own visit', 0), GR = numP(P.grace, 'grace days', 0), GAP = numP(P.gap, 'merge gap', 0), LOOSE = numP(P.loose, 'loose version days', 0), UNKD = numP(P.unkdays, 'lookback for Unknown', 1), MAXO = numP(P.maxopen, 'longest an open order can last', 1, true);
    const sameDay = P.sameday === 'counts';
    const typed = RT.lines(String(P.drugs || '').replace(/[,;]/g, '\n')).map((x) => x.trim()).filter(Boolean);
    if (!typed.length) throw new Error('Type the drug of interest (for example aspirin, or estrogen).');
    const unkMode = P.unk === 'never' ? 'never' : 'any'; // DA-6: Unknown only with no record of any kind
    const col = (t, name, label, opt) => { if (name == null || name === '') return -1; const j = RT.ci(t, name); if (j < 0 && !opt) throw new Error(`Column "${name}" (${label}) is not in the table. Choose it again.`); return j; };
    const im = col(A, P.mrn, 'event table patient ID'), ia = col(A, P.anchor, 'event date');
    if (im === ia) throw new Error('Patient ID and event date are the same column. Choose two different columns.');
    const C = { mrn: col(M, P.mrn2), drug: col(M, P.drug), s: col(M, P.xs), e: col(M, P.xe), route: col(M, P.route), form: col(M, P.form), status: col(M, P.status), reason: col(M, P.dcreason), oclass: col(M, P.oclass), review: col(M, P.review), odate: col(M, P.odate), enctype: col(M, P.enctype), encdate: col(M, P.encdate), supply: col(M, P.supply), refills: col(M, P.refills) };
    if (C.drug === C.s || C.mrn === C.drug || C.mrn === C.s) throw new Error('Medications: patient ID, drug name and start date must be three different columns.');
    if (C.e >= 0 && C.e === C.s) throw new Error('Medications: start and stop date are the same column. Choose two different columns.');
    const today = leToday(P), label = String(P.label || '').trim() || (typed[0].charAt(0).toUpperCase() + typed[0].slice(1));
    // date order per column, as in the Last encounter finder
    const G = RT.dateOrder === 'dmy' || RT.dateOrder === 'mdy' ? RT.dateOrder : null;
    const saved = (tb, j) => { const a = RT.dateAnswers && RT.dateAnswers[tb.cols[j]]; return a === 'dmy' || a === 'mdy' ? a : null; };
    const orderOf = (tb, j) => (j < 0 ? 'mdy' : P.order === 'dmy' || P.order === 'mdy' ? P.order : P.order === 'auto' ? RT.colDateOrder(tb, j) || 'mdy' : G || saved(tb, j) || 'mdy');
    const howOf = (tb, j) => (P.order === 'dmy' || P.order === 'mdy' ? 'this tool\'s setting' : P.order === 'auto' ? 'found from the values' : G ? 'the Data page setting' : saved(tb, j) ? 'your saved answer for this column' : 'the default, since the Data page is set to work it out');
    const info = { tz: 0, six: 0, only8: 0, badZone: 0, ambZone: 0, tz4: 0 }, popt = { in8: 'ymd', info };
    const dateIn = (v, ord) => { if (RT.blank(v)) return { blank: true }; const ms = leParse(v, ord, popt); if (ms == null) return { bad: true }; const y = new Date(ms).getUTCFullYear(); return { ms, d: RT.dayOf(ms), y, ph: y >= 9999 || y < 1900 }; };
    const ordM = {}; for (const k of ['s', 'e', 'review', 'odate', 'encdate']) ordM[k] = orderOf(M, C[k]);
    const ordA = orderOf(A, ia);
    const pl = (n, one, many) => lePl(n, one, many);

    /* ---------- 1. drug names ---------- */
    const tIng = new Set(), tWords = [], explicitContra = new Set(); const typedHit = typed.map(() => 0);
    typed.forEach((w) => { const n = deNorm(w);
      if (DE_GROUPS[n]) { DE_GROUPS[n].forEach((g) => tIng.add(g)); tWords.push(...(n === 'estrogen' || n === 'estrogens' ? ['estrogen', 'estrogens'] : [n])); return; } // DA-1: singular and plural group word
      const ing = deIngredients(w, norm); if (ing.length) { ing.forEach((g) => { tIng.add(g); if (DE_CONTRA.has(g)) explicitContra.add(g); }); return; }
      tWords.push(n); });
    const nameChoice = deChoices(P.names);
    const names = new Map(); // key -> { shown, n, ing, hit, def, note, choice }
    const nameOf = (raw) => {
      const k = deKey(raw); let o = names.get(k); if (o) return o;
      const ing = deIngredients(raw, norm), nn = deNorm(raw), hitIng = ing.filter((g) => tIng.has(g)), hitWord = tWords.filter((w) => deWord(nn, w));
      const hit = !!(hitIng.length || hitWord.length); const notes = []; let def = hit ? 'keep' : 'other';
      if (hit && DE_TESTWORDS.test(nn)) { def = 'exclude'; notes.push('looks like a test or a reaction, not a drug: excluded by default'); }
      if (!hit && ing.includes('aspirin-free product') && tIng.has('aspirin')) notes.push('aspirin-free product: not counted as aspirin');
      if (!hit && ing.includes('mesalamine') && tIng.has('aspirin')) notes.push('5-ASA is mesalamine, not aspirin');
      if (hit && def === 'keep' && hitIng.length && hitIng.every((g) => DE_CONTRA.has(g) && !explicitContra.has(g)) && !hitWord.length) { def = 'exclude'; notes.push('hormonal contraceptive (ethinyl estradiol or similar): excluded by default; choose Keep to count it'); }
      const rw = DE_ROUTEWORDS.filter(([, re]) => re.test(nn)).map(([w]) => w); if (hit && rw.length) notes.push(`route in the name: ${rw.join(', ')}`);
      if (hit && ing.length > 1) notes.push('combination product');
      const ch = nameChoice.get(k); o = { shown: RT.str(raw).trim(), n: 0, ing, hit, def, choice: ch || (def === 'other' ? 'other' : def), set: !!ch, note: notes.join('; ') };
      typed.forEach((w, j) => { const n2 = deNorm(w); if ((DE_GROUPS[n2] && (hitIng.some((g) => DE_GROUPS[n2].includes(g)) || hitWord.some((x) => DE_GROUPS[x] === DE_GROUPS[n2]))) || hitWord.includes(n2) || deIngredients(w, norm).some((g) => hitIng.includes(g))) o.tj = (o.tj || []).concat(j); });
      names.set(k, o); return o;
    };
    // values found in route, form, status, class and discontinue reason columns
    const catChoice0 = deChoices(P.cats), catChoice = new Map(); // DA-12: "Order Status: Active" (the column header) works like "Status: Active"
    { const heads = []; for (const [k, lab] of [['route', 'Route'], ['form', 'Form'], ['status', 'Status'], ['oclass', 'Order class'], ['reason', 'Discontinue reason']]) if (C[k] >= 0) heads.push([deKey(M.cols[C[k]]) + ':', deKey(lab) + ':']);
      for (const [key, act] of catChoice0) { const h = heads.find(([hd]) => key.startsWith(hd)); catChoice.set(h ? h[1] + key.slice(h[0].length) : key, act); } }
    const CATS = [['route', 'Route'], ['form', 'Form'], ['status', 'Status'], ['oclass', 'Order class'], ['reason', 'Discontinue reason']].filter(([k]) => C[k] >= 0);
    const cats = new Map(); // "Column: value" key -> { col, value, n, def, choice, note }
    const catOf = (k, lab, raw) => {
      const v = RT.str(raw).trim(), key = deKey(`${lab}: ${v}`); let o = cats.get(key); if (o) return o;
      let def = 'keep', note = '';
      if (k === 'status' && v && DE_STATUS_OUT.test(v)) { def = 'exclude'; note = 'cancelled, in error or not taken: excluded by default'; }
      if (k === 'reason' && v && DE_REASON_OUT.test(v)) { def = 'exclude'; note = 'entered in error: excluded by default'; }
      if (k === 'reason' && v && def === 'keep' && DE_STATUS_OUT.test(v)) note = 'says why the order ended; the time before it still counts';
      if (k === 'oclass' && /histor/i.test(v)) note = 'historical: start may be the date it was entered; uses the review date when there is one';
      if (k === 'route' && /vag|pv\b/i.test(v)) note = 'vaginal';
      const ch = catChoice.get(key); o = { col: lab, value: v, n: 0, def, choice: ch || def, set: !!ch, note }; cats.set(key, o); return o;
    };

    /* ---------- 2. medication rows: blanks first, then names, categories, dates ---------- */
    const R = { blankDrug: 'Blank drug name', blankId: 'Blank patient ID', blankStart: 'Blank start date', nameOut: 'Drug name excluded in the drug-name step', catOut: 'Excluded by a route, form, status, class or reason choice', badStart: 'Unreadable start date', phStart: 'Placeholder start date (year 9999 or before 1900)', futStart: 'Start date after today', badEnd: 'Unreadable stop date (never read as still on)', endBefore: 'Stop date before start date', badSupply: 'Unreadable days supply', badRefill: 'Unreadable number of refills' };
    const CH = { open: 'No stop date: still on', open9999: 'Year 9999 stop date: read as no stop date', openPh: 'Stop date before 1900 (placeholder): read as no stop date', openFut: 'Stop date after today: read as no stop yet', supply: 'Open order ended by days supply × (refills + 1)', max: 'Open order ended at the longest allowed length', hist: 'Historical order: start moved back to the review date', histNoStart: 'Historical order with no start: review date used as start' };
    const n = { rows: 0, other: 0, otherBlank: 0, used: 0 }; for (const k in R) n[k] = 0; for (const k in CH) n[k] = 0;
    const removed = [], changed = [], per = new Map(), anyMed = new Map();
    const shownRow = (r) => [RT.str(r[C.mrn]), RT.str(r[C.drug]), RT.str(r[C.s]), C.e >= 0 ? RT.str(r[C.e]) : ''];
    const outBy = new Map(); const outM = (r, why) => { const m = RT.mrn(r[C.mrn]); if (m) { const w = outBy.get(m) || outBy.set(m, new Map()).get(m); w.set(why, (w.get(why) || 0) + 1); } };
    const out = (row, r, key) => { n[key]++; removed.push([row, ...shownRow(r), R[key]]); if (key !== 'blankDrug') outM(r, R[key]); }; // DA-11: a blank name is not known to be the drug
    const chg = (row, r, key, extra) => { n[key]++; changed.push([row, ...shownRow(r), CH[key] + (extra ? ` (${extra})` : '')]); };
    // record days for the Unknown check: start, real stop, review and order dates of any medication row, any drug
    const anySpan = new Map();
    const recDays = (m, r) => { const L = anyMed.get(m) || anyMed.set(m, []).get(m); for (const k of ['s', 'e', 'review', 'odate']) if (C[k] >= 0) { const d = dateIn(r[C[k]], ordM[k]); if (d.d != null && !d.ph && d.d <= today) L.push(d.d); }
      // DA-6: an order of any drug that runs through the lookback is a record too (open orders included)
      const sd = dateIn(r[C.s], ordM.s); if (sd.d == null || sd.ph || sd.d > today) return; const ed = C.e >= 0 ? dateIn(r[C.e], ordM.e) : { blank: true };
      if (ed.bad) return; let e = ed.d != null && !ed.ph && ed.d <= today && ed.y < 9999 ? ed.d : null;
      if (e == null) { // DB-5: an open order of any drug ends the same way as in the answer (days supply x (refills + 1), or the longest length)
        let su = null, rf = 0; if (P.openend !== 'on' && C.supply >= 0 && !RT.blank(r[C.supply])) { su = deNumIn(r[C.supply]); if (su != null && C.refills >= 0 && !RT.blank(r[C.refills])) rf = deIntIn(r[C.refills]); }
        if (su === null && P.openend !== 'on' && C.supply >= 0 && !RT.blank(r[C.supply])) e = sd.d; // an unreadable supply is never read as still on: the start day alone is the record
        else if (su != null && rf != null) e = sd.d + (Math.max(1, Math.round(su * (rf + 1))) - 1) * RT.DAY;
        else if (su != null) e = sd.d;
        else if (MAXO != null) e = sd.d + MAXO * RT.DAY; }
      (anySpan.get(m) || anySpan.set(m, []).get(m)).push({ s: sd.d, e }); };
    M.rows.forEach((r, i) => {
      const row = i + 2; n.rows++;
      const rawDrug = r[C.drug];
      if (RT.blank(rawDrug)) { const m0 = RT.mrn(r[C.mrn]); if (m0) recDays(m0, r); return out(row, r, 'blankDrug'); } // blank cells come out first; DB-6: the row is still a record of the patient
      const nm = nameOf(rawDrug); nm.n++;
      const m = RT.mrn(r[C.mrn]);
      if (nm.choice === 'other') { // another drug: not used for the answer; its dates may show the patient had records (Unknown check)
        n.other++; if (!m) return;
        recDays(m, r);
        return;
      }
      if (!m) return out(row, r, 'blankId');
      // the patient has a record even when this row is excluded later
      const sd0 = dateIn(r[C.s], ordM.s); recDays(m, r);
      if (nm.choice === 'exclude') return out(row, r, 'nameOut');
      let catOutWhy = '', hist = false;
      for (const [k, lab] of CATS) { const o = catOf(k, lab, r[C[k]]); o.n++; if (o.choice === 'exclude' && !catOutWhy) catOutWhy = `${lab}: ${o.value || '(blank)'}`; if (k === 'oclass' && /histor/i.test(o.value)) hist = true; }
      if (catOutWhy) { n.catOut++; removed.push([row, ...shownRow(r), `${R.catOut} (${catOutWhy})`]); outM(r, catOutWhy); return; }
      const rv = C.review >= 0 ? dateIn(r[C.review], ordM.review) : { blank: true };
      let sd = sd0, sDay;
      if (sd.blank) { if (hist && rv.d != null && !rv.ph) { sDay = rv.d; chg(row, r, 'histNoStart', RT.iso(rv.d)); } else return out(row, r, 'blankStart'); }
      else if (sd.bad) return out(row, r, 'badStart');
      else if (sd.ph) return out(row, r, 'phStart');
      else sDay = sd.d;
      if (sDay > today) return out(row, r, 'futStart');
      if (hist && !sd.blank && rv.d != null && !rv.ph && rv.d < sDay) { chg(row, r, 'hist', `${RT.iso(sDay)} to ${RT.iso(rv.d)}`); sDay = rv.d; }
      let eDay = null, open = false, endHow = 'stop date', openKind = null, openExtra = '';
      if (C.e >= 0) {
        const ed = dateIn(r[C.e], ordM.e);
        if (ed.blank) { open = true; openKind = 'open'; }
        else if (ed.bad) return out(row, r, 'badEnd');
        else if (ed.y >= 9999) { open = true; openKind = 'open9999'; }
        else if (ed.y < 1900) { open = true; openKind = 'openPh'; }
        else if (ed.d > today) { open = true; openKind = 'openFut'; openExtra = RT.iso(ed.d); }
        else if (ed.d < sDay) return out(row, r, 'endBefore');
        else eDay = ed.d;
      } else open = true;
      if (open) {
        let su = null, rf = 0;
        if (P.openend !== 'on' && C.supply >= 0 && !RT.blank(r[C.supply])) { su = deNumIn(r[C.supply]); if (su == null) return out(row, r, 'badSupply'); if (C.refills >= 0 && !RT.blank(r[C.refills])) { rf = deIntIn(r[C.refills]); if (rf == null) return out(row, r, 'badRefill'); } }
        const was = openKind ? ` (${CH[openKind].split(':')[0].toLowerCase()})` : '';
        // DA-10: a 30-day supply covers the start day and the next 29 days
        if (su != null) { const days = Math.max(1, Math.round(su * (rf + 1))); eDay = sDay + (days - 1) * RT.DAY; open = false; endHow = 'days supply'; chg(row, r, 'supply', `${su} × ${rf + 1} = ${days} days, last day ${RT.iso(eDay)}${was}`); }
        else if (MAXO != null) { eDay = sDay + MAXO * RT.DAY; open = false; endHow = 'longest allowed length'; chg(row, r, 'max', `${pl(MAXO, 'day')}${was}`); }
        else { endHow = 'open'; if (openKind) chg(row, r, openKind, openExtra); else n.open++; } // DA-9: counted as still on only when it stays open
      }
      const od = C.odate >= 0 ? dateIn(r[C.odate], ordM.odate) : {}, en = C.encdate >= 0 ? dateIn(r[C.encdate], ordM.encdate) : {};
      const et = C.enctype >= 0 ? RT.str(r[C.enctype]) : '';
      const acute = !!et && DE_ACUTE.test(et) && !DE_FOLLOW.test(et) && (DE_STRONG.test(et) || !DE_NOTACUTE.test(et)) && !hist; // DC-2: strong words win only over "outpatient" // DA-3: never a historical (home) medicine
      const acuteDay = en.d != null && !en.ph ? en.d : od.d != null && !od.ph ? od.d : sDay;
      n.used++;
      (per.get(m) || per.set(m, []).get(m)).push({ row, s: sDay, e: eDay, open: eDay == null, endHow, hist, acute, acuteDay, name: nm.shown });
    });

    /* ---------- 3. encounters (for Unknown) ---------- */
    let encs = null, encBad = 0, encRows = 0;
    if (X && unkMode !== 'never') {
      if (!P.emrn) throw new Error('Choose the column for "Encounters: patient ID (MRN)".');
      if (!P.edate) throw new Error('Choose the column for "Encounters: visit date".');
      const xm = col(X, P.emrn), xd = col(X, P.edate), ordX = orderOf(X, xd); encs = new Map();
      for (const r of X.rows) { encRows++; const m = RT.mrn(r[xm]); const d = dateIn(r[xd], ordX); if (!m || d.d == null || d.ph || d.d > today) { encBad++; continue; } (encs.get(m) || encs.set(m, []).get(m)).push(d.d); }
    }

    /* ---------- 4. events ---------- */
    const same = A === M || (A.cols.length === M.cols.length && A.cols.every((c, j) => c === M.cols[j]) && A.rows.length === M.rows.length);
    const idOnly = P.evcols === 'id' || (P.evcols !== 'all' && same);
    const ev = new Map(), evOrder = []; let evBlankId = 0, evBlankDate = 0, evBad = 0, evPh = 0, evRepeat = 0, evSeveral = 0, evFuture = 0;
    A.rows.forEach((r, i) => {
      const m = RT.mrn(r[im]); if (!m) { evBlankId++; return; }
      const d = dateIn(r[ia], ordA);
      let e = ev.get(m); if (!e) { e = { m, list: [], firstRow: r, why: '' }; ev.set(m, e); evOrder.push(m); }
      if (d.blank) { evBlankDate++; if (!e.why) e.why = 'Blank event date'; return; }
      if (d.bad) { evBad++; if (!e.why) e.why = 'Unreadable event date'; return; }
      if (d.ph) { evPh++; if (!e.why) e.why = 'Placeholder event date (year 9999 or before 1900)'; return; }
      if (d.d > today) evFuture++;
      if (e.list.some((x) => x.d === d.d)) { evRepeat++; return; }
      e.list.push({ d: d.d, r });
    });
    for (const e of ev.values()) { if (e.list.length > 1) evSeveral++; e.list.sort((x, y) => x.d - y.d); }

    /* ---------- 5. answer for each event ---------- */
    const merge = (list) => { // list sorted by start; gaps up to GAP uncovered days are joined (a start the day after a stop is no gap)
      const out2 = [];
      for (const x of list) {
        const last = out2[out2.length - 1];
        // the gap is the number of days with no order between them
        if (last && (last.e == null || x.s - last.e - RT.DAY <= GAP * RT.DAY)) { last.e = last.e == null || x.e == null ? null : Math.max(last.e, x.e); last.n++; last.rows.push(x.row); last.mem.push(x); last.names.add(x.name); last.hist = last.hist || x.hist; last.how.add(x.endHow); }
        else out2.push({ s: x.s, e: x.e, n: 1, rows: [x.row], mem: [x], names: new Set([x.name]), hist: x.hist, how: new Set([x.endHow]) });
      }
      return out2;
    };
    const cnt = { strict: { Yes: 0, No: 0, Unknown: 0, '': 0 }, loose: { Yes: 0, No: 0, Unknown: 0, '': 0 } }, whyN = new Map(), periodsOut = [], ignoredOut = [];
    const code = (a) => (a === 'Yes' ? 1 : a === 'No' ? 0 : a === 'Unknown' ? (String(P.unkcode ?? '').trim() === '' ? '' : (isFinite(+P.unkcode) && String(P.unkcode).trim() !== '' ? +P.unkcode : String(P.unkcode).trim())) : '');
    let nOldOpen = 0; // Yes only because of an order with no stop date that began more than a year before the event
    const answer = (m, E) => {
      const rows = per.get(m) || [], cut = sameDay ? E : E - (1 + B) * RT.DAY, flags = [];
      // DA-3: an order from an ED or inpatient visit dated within the set days around the event is the event's own; DA-4: orders that start
      // by the event day are merged first, and the event-day and blackout rules apply to the start of each treatment period, not to each renewal
      const ignAcute = [], cand = [];
      for (const x of rows) {
        if (x.s > E) continue;
        if (x.acute && x.acuteDay >= E - AC * RT.DAY && x.acuteDay <= E + AC * RT.DAY) { ignAcute.push(x); continue; }
        cand.push(x);
      }
      // DB-4: orders that start by the cut are merged across gaps; an order that starts later (on the event day or in the blackout) joins a period
      // only back to back: when that period still covered (with grace days) the day before the order starts. Any other late order is a new start.
      cand.sort((a, b) => a.s - b.s);
      const per2 = merge(cand.filter((x) => x.s <= cut)), late = [];
      for (const x of cand.filter((y) => y.s > cut)) {
        const q = deLast(per2, (p) => p.e == null || x.s - RT.DAY <= p.e + GR * RT.DAY); // DC-3: the latest period that reaches it
        if (q) { q.e = q.e == null || x.e == null ? null : Math.max(q.e, x.e); q.n++; q.rows.push(x.row); q.mem.push(x); q.names.add(x.name); q.hist = q.hist || x.hist; q.how.add(x.endHow); }
        else late.push(x);
      }
      const aside = merge(late), all = [...per2, ...aside];
      for (const x of ignAcute) ignoredOut.push([m, RT.iso(E), x.row, x.name, RT.iso(x.s), 'Order from the event\'s own hospital or ED visit']);
      for (const p of aside) for (const x of p.mem) ignoredOut.push([m, RT.iso(E), x.row, x.name, RT.iso(x.s), p.s === E ? 'Treatment started on the event day (does not count)' : `Treatment started in the ${pl(B, 'day')} before the event (blackout)`]);
      for (const p of all) periodsOut.push([m, RT.iso(E), RT.iso(p.s), p.e == null ? 'open' : RT.iso(p.e), p.n, [...p.how].join(', '), [...p.names].join('; '), p.s > cut ? 'not counted: started on the event day or in the blackout' : 'counted']);
      const covers = (p, from) => p.e == null || p.e + GR * RT.DAY >= from;
      const on = deLast(per2, (p) => covers(p, E)), lo = deLast(per2, (p) => covers(p, E - LOOSE * RT.DAY)); // DC-3: the period running at the event is the latest one
      let strict, loose, why = '';
      const asideWhy = aside.length ? (aside.some((p) => p.s === E) && !aside.some((p) => p.s < E) ? 'treatment started on the event day (does not count)' : `treatment started in the ${pl(B, 'day')} before the event (blackout)`) : '';
      if (on) { strict = 'Yes'; if (on.e == null) { const yrs = RT.days(on.s, E); flags.push('open order (no stop date)'); if (yrs > 365) { flags.push('started over a year before the event'); nOldOpen++; } } if (on.how.has('days supply')) flags.push('end set by days supply'); if (on.how.has('longest allowed length')) flags.push('end set by the longest allowed length'); if (on.hist) flags.push('historical order'); if (!(on.e == null || on.e >= E)) flags.push('on only through the grace days'); if (on.mem.some((x) => x.s > cut)) flags.push('renewed on or just before the event (part of the same treatment period)'); }
      else {
        strict = 'No';
        if (!rows.length) { const w = outBy.get(m); why = w ? `No usable rows for the drug: ${[...w].map(([k, c]) => `${c} removed (${k.charAt(0).toLowerCase() + k.slice(1)})`).join(', ')}` : 'No rows for the drug'; }
        else if (!cand.length) why = ignAcute.length ? 'Only orders from the event\'s own hospital or ED visit' : 'Started after the event';
        else if (!per2.length) why = asideWhy.charAt(0).toUpperCase() + asideWhy.slice(1);
        else { const lastStop = Math.max(...per2.map((p) => p.e)); why = `Stopped before the event (last stop ${RT.iso(lastStop)})${asideWhy ? `; a new ${asideWhy}` : ''}`; } // DA-11
      }
      loose = lo ? 'Yes' : 'No';
      if (strict === 'No' && loose === 'No' && unkMode !== 'never') { // DA-6: Unknown only with no record of any kind, and never beside a loose Yes
        const from = E - UNKD * RT.DAY, inLb = (d) => d >= from && d < E, spanLb = (x) => x.s < E && (x.e == null || x.e >= from);
        const has = (encs && (encs.get(m) || []).some(inLb)) || (anyMed.get(m) || []).some(inLb) || (anySpan.get(m) || []).some(spanLb) || rows.some(spanLb);
        if (!has) { strict = 'Unknown'; loose = 'Unknown'; why = `No record in the ${pl(UNKD, 'day')} before the event (no ${encs ? 'encounter and no ' : ''}medication row of any drug)` + (why && why !== 'No rows for the drug' ? ` (also: ${why.charAt(0).toLowerCase() + why.slice(1)})` : ''); }
      }
      if (ignAcute.length) flags.push(`${pl(ignAcute.length, 'order')} from the event's own visit ignored`);
      const sinceStart = on ? RT.days(on.s, E) : '';
      const stops = per2.filter((p) => p.e != null && p.e < E).map((p) => p.e); // the stop as set (stop date, days supply or longest length), without grace days
      const sinceStop = on || !stops.length ? '' : RT.days(Math.max(...stops), E);
      return { strict, loose, why, flags, on, sinceStart, sinceStop };
    };
    const addCols = ['Event date (YYYY-MM-DD)', `${label} at event`, `${label} at event (1/0)`, `${label} in ${LOOSE} days before`, `${label} in ${LOOSE} days before (1/0)`, `${label} period start`, `${label} period stop`, `${label} days since period start`, `${label} days since stop`, `${label} names in period`, `${label} why (No or Unknown)`, `${label} notes`];
    const baseCols = idOnly ? ['MRN'] : A.cols.slice();
    const outRows = []; nOldOpen = 0;
    for (const m of evOrder) {
      const e = ev.get(m), list = !e.list.length ? [null] : P.multi === 'each' ? e.list : [e.list[0]];
      for (const x of list) {
        const base = idOnly ? [m] : (x ? x.r : e.firstRow).slice(0, A.cols.length);
        while (base.length < baseCols.length) base.push('');
        if (!x) { cnt.strict['']++; cnt.loose['']++; whyN.set(e.why || 'No usable event date', (whyN.get(e.why || 'No usable event date') || 0) + 1); outRows.push([...base, '', '', '', '', '', '', '', '', '', '', e.why || 'No usable event date', '']); continue; }
        const a = answer(m, x.d);
        cnt.strict[a.strict]++; cnt.loose[a.loose]++; if (a.why) { const wk = a.why.replace(/ \((last stop|also:) .*\)$/, '').replace(/: \d+ removed .*$/, ''); whyN.set(wk, (whyN.get(wk) || 0) + 1); }
        outRows.push([...base, RT.iso(x.d), a.strict, code(a.strict), a.loose, code(a.loose), a.on ? RT.iso(a.on.s) : '', a.on ? (a.on.e == null ? 'open' : RT.iso(a.on.e)) : '', a.sinceStart, a.sinceStop, a.on ? [...a.on.names].join('; ') : '', a.why, a.flags.join('; ')]);
      }
    }
    // patients with medication rows but no event row are counted, not listed in the result
    let medNoEvent = 0; for (const m of per.keys()) if (!ev.has(m)) medNoEvent++;
    const table = RT.table([...baseCols, ...addCols], outRows);

    /* ---------- 6. Summary, choices, notes ---------- */
    const nameRows = [...names.values()].sort((a, b) => (a.hit === b.hit ? b.n - a.n : a.hit ? -1 : 1));
    const nameTable = RT.table(['Name as written', 'Rows', 'Ingredients found', 'Matches the drug of interest', 'Choice', 'Note'], nameRows.map((o) => [o.shown, o.n, o.ing.join(' + '), o.hit ? 'Yes' : 'No', o.choice === 'other' ? 'Other drug (not used)' : o.choice === 'keep' ? 'Keep' : 'Exclude', [o.set ? 'your choice' : '', o.note].filter(Boolean).join('; ')]));
    const catRows = [...cats.values()].sort((a, b) => (a.col === b.col ? b.n - a.n : a.col < b.col ? -1 : 1));
    const catTable = RT.table(['Column', 'Value', 'Rows', 'Choice', 'Note'], catRows.map((o) => [o.col, o.value || '(blank)', o.n, o.choice === 'keep' ? 'Keep' : 'Exclude', [o.set ? 'your choice' : '', o.note].filter(Boolean).join('; ')]));
    const skipped = [['route', 'Route step'], ['form', 'Form step'], ['status', 'Status filter'], ['reason', 'Discontinue reason filter'], ['oclass', 'Order class and historical orders'], ['review', 'Review date for historical orders'], ['enctype', 'Orders from the event\'s own visit'], ['supply', 'End by days supply'], ['refills', 'Refills']].filter(([k]) => C[k] < 0).map(([, w]) => w);
    const nEv = outRows.length;
    const summary = [['Medication rows read', n.rows], ['Blank drug names (removed first)', n.blankDrug], ['Rows of other drugs (not used for the answer)', n.other], ['Rows of the drug of interest', n.rows - n.blankDrug - n.other],
      ['Blank patient ID', n.blankId], ['Drug names excluded', n.nameOut], ['Excluded by route, form, status, class or reason', n.catOut], ['Blank start date', n.blankStart], ['Unreadable start date', n.badStart], ['Placeholder start date', n.phStart], ['Start date after today', n.futStart], ['Unreadable stop date', n.badEnd], ['Stop date before start date', n.endBefore], ['Unreadable days supply', n.badSupply], ['Unreadable refills', n.badRefill],
      ['Rows used', n.used], ['No stop date (still on)', n.open], ['Year 9999 stop date (no stop date)', n.open9999], ['Stop date before 1900 (no stop date)', n.openPh], ['Stop date after today (no stop yet)', n.openFut], ['Open orders ended by days supply', n.supply], ['Open orders ended at the longest allowed length', n.max], ['Historical orders: start moved to the review date', n.hist], ['Historical orders with no start: review date used', n.histNoStart],
      ['Event rows read', A.rows.length], ['Event rows with a blank patient ID', evBlankId], ['Event rows with a blank event date', evBlankDate], ['Event rows with an unreadable event date', evBad], ['Event rows with a placeholder event date', evPh], ['Same patient and event day repeated (counted once)', evRepeat], ['Patients with several event dates', `${evSeveral} (${P.multi === 'each' ? 'every event is a row' : 'earliest used'})`], ['Event dates after today (used as written)', evFuture],
      ['Patients with medication rows but no event row', medNoEvent], ['Result rows', nEv],
      [`${label} at event: Yes`, cnt.strict.Yes], [`${label} at event: No`, cnt.strict.No], [`${label} at event: Unknown`, cnt.strict.Unknown], [`${label} at event: no usable event date`, cnt.strict['']],
      [`${label} in ${LOOSE} days before: Yes`, cnt.loose.Yes], [`${label} in ${LOOSE} days before: No`, cnt.loose.No], [`${label} in ${LOOSE} days before: Unknown`, cnt.loose.Unknown]];
    if (encs) summary.push(['Encounter rows read', encRows], ['Encounter rows not usable (blank ID, blank, unreadable, placeholder or future date)', encBad]);
    summary.push(['Steps skipped (column not chosen)', skipped.length ? skipped.join('; ') : 'none'],
      ['A start on the event day', sameDay ? 'counts' : 'does not count'], ['Blackout days before the event', sameDay ? 'not used (a start on the event day counts)' : B], ['Grace days after a stop', GR], ['Merge gap (days)', GAP],
      ['Orders with no stop date', P.openend === 'on' ? 'still on' : 'days supply × (refills + 1) when given, otherwise still on'], ['Orders from the event\'s own visit', C.enctype >= 0 ? `ED, inpatient, admission or observation encounters dated from ${pl(AC, 'day')} before to ${pl(AC, 'day')} after the event (not outpatient visits, not historical orders)` : 'skipped (no encounter type column)'], ['Longest an open order can last', MAXO == null ? 'no limit' : pl(MAXO, 'day')], ['A renewal on the event day or in the blackout', sameDay ? 'counts (a start on the event day counts)' : `counts only back to back: the earlier order, with its grace days, still covered the day before the renewal; otherwise it is a new start and does not count, whatever the merge gap`], ['Unknown when', unkMode === 'never' ? 'never' : `no record of any kind in the ${pl(UNKD, 'day')} before the event: ${encs ? 'no encounter, ' : ''}no medication row of any drug dated in it or running through it (open orders of any drug end by days supply or the longest length, as for the drug of interest), and the loose answer is not Yes`], ['Days supply', 'covers the start day and the following days: 30 days from Jan 1 runs to Jan 30'], ['Unknown in the 1/0 columns', String(P.unkcode ?? '').trim() === '' ? '(blank)' : String(P.unkcode).trim()],
      ['Drug of interest (as typed)', typed.join('; ')], ['Ingredients counted', [...tIng].join(', ') || '(none: matched by the words typed)'], ['Today\'s date used', RT.iso(today)],
      ['Event dates like 03/04/2025 read', `${RT.orderWord(ordA)} (${howOf(A, ia)})`], ['Medication dates like 03/04/2025 read', `${RT.orderWord(ordM.s)} (${howOf(M, C.s)})`], ['Dates with a time zone (changed to this computer\'s local day)', info.tz]);
    const typedMiss = typed.filter((w, j) => ![...names.values()].some((o) => (o.tj || []).includes(j)));
    // DA-12: choice lines that matched no name or value are named
    const unusedChoice = [...[...nameChoice.keys()].filter((k) => !names.has(k)).map((k) => `"${k}" (drug names)`), ...[...catChoice.keys()].filter((k) => !cats.has(k)).map((k) => `"${k}" (route, form, status, class)`)];
    const nKeep = nameRows.filter((o) => o.choice === 'keep').length;
    const notes = [
      `Order of steps: blank drug names out first; then the drug-name step (${pl(nKeep, 'name')} kept); then blank patient IDs${CATS.length ? `, the ${deAnd(CATS.map(([, l]) => l.toLowerCase()))} choices` : ''} and blank or unreadable dates. Orders with no stop date (blank, year 9999, before 1900 or after today) are "still on"${P.openend !== 'on' && C.supply >= 0 ? ' unless days supply ends them' : ''}${MAXO != null ? `, for at most ${pl(MAXO, 'day')}` : ''}. Orders are then merged when the gap is ${pl(GAP, 'day')} or less.`,
      `On the drug at the event = a treatment period (orders merged across gaps of ${pl(GAP, 'day')} or less) that started before the event (${sameDay ? 'a start on the event day counts' : `not on the event day${B ? `, and not in the ${pl(B, 'day')} before it` : ''}`}) and had not stopped by the event day${GR ? ` (plus ${pl(GR, 'grace day')})` : ''}. ${sameDay ? '' : 'A renewal on the event day or in the blackout counts only back to back: the earlier order, with its grace days, still covered the day before the renewal; after any day with no order it is a new start and does not count, whatever the merge gap. '}Loose version = any such period still running at some point in the ${pl(LOOSE, 'day')} before the event. Dates are compared by calendar day; a 30-day supply covers the start day and the next 29 days.`,
      unkMode === 'never' ? 'Unknown is not used: every event gets Yes or No.' : `Unknown replaces No only when the patient has no record of any kind in the ${pl(UNKD, 'day')} before the event: ${encs ? 'no encounter, ' : ''}no medication row of any drug dated in that time and no order running through it (an open order of any drug ends by days supply or the longest length, as for the drug of interest). A Yes, or a loose Yes, is never changed to Unknown.${encs ? '' : ' Choose an Encounters table to count visits too.'}`,
      'An order shows that the drug was prescribed, not that it was taken. Report the strict and the loose version, and check a sample of charts.',
    ];
    if (nOldOpen) notes.unshift(`Check these: ${pl(nOldOpen, 'Yes answer')} ${nOldOpen === 1 ? 'rests' : 'rest'} on an order with no stop date that started more than a year before the event (see the notes column). Old orders are often never closed. Set "Longest an open order can last" to end them.`);
    if (skipped.length) notes.push(`Skipped because the column was not chosen: ${skipped.join('; ')}.`);
    if (unusedChoice.length) notes.push(`${pl(unusedChoice.length, 'choice line')} matched nothing and ${unusedChoice.length === 1 ? 'was' : 'were'} not used: ${unusedChoice.slice(0, 10).join(', ')}${unusedChoice.length > 10 ? ', …' : ''}. Check the spelling; route and status lines start with the step name (Route, Form, Status, Order class, Discontinue reason) or the column header.`);
    if (typedMiss.length) notes.push(`No drug name matched ${typedMiss.map((w) => `"${w}"`).join(', ')}. Check the spelling, or type a brand or ingredient.`);
    if (nameRows.some((o) => o.hit && !o.set && o.def === 'exclude')) notes.push('Some matching names are excluded by default (they look like a test, or they are hormonal contraceptives when you asked for a group such as estrogen). See "Drug names found" and choose Keep for any you want counted.');
    if (idOnly && same) notes.push('The event dates come from the medication table, so the result has one row per patient (or per event) with the MRN and event date only.');
    if (evFuture) notes.push(`${pl(evFuture, 'event date')} ${evFuture === 1 ? 'is' : 'are'} after today and ${evFuture === 1 ? 'was' : 'were'} used as written.`);
    if (info.tz) notes.push(`${pl(info.tz, 'date')} had a time zone (like Z or -05:00) and ${info.tz === 1 ? 'was' : 'were'} changed to this computer's local day before the day was taken.`);
    if (info.six) notes.push(`${pl(info.six, 'date')} written as 6 digits (like 031425) could not be read. Write them with separators or a 4-digit year.`);
    const chooseNames = { type: 'choose', title: 'Drug names found: keep or exclude', param: 'names', heads: ['Name as written', 'Rows', 'Ingredients', 'Note'], rows: nameRows.filter((o) => o.hit || o.set).map((o) => ({ key: o.shown, cells: [o.shown, o.n, o.ing.join(' + '), o.note], choice: o.choice === 'other' ? 'exclude' : o.choice, def: o.def === 'other' ? 'exclude' : o.def })), help: 'Only names that match the drug of interest are listed here (or names you chose). Every name, with its row count, is in the "Drug names found" sheet.' };
    const chooseCats = CATS.length ? { type: 'choose', title: 'Route, form, status and class values: keep or exclude', param: 'cats', heads: ['Value', 'Rows', 'Note'], rows: catRows.map((o) => ({ key: `${o.col}: ${o.value || '(blank)'}`, cells: [`${o.col}: ${o.value || '(blank)'}`, o.n, o.note], choice: o.choice, def: o.def })), help: 'Counts are rows of the drug of interest.' } : null;
    const reasons = [...Object.keys(R).filter((k) => n[k]).map((k) => [R[k], n[k]]), ...Object.keys(CH).filter((k) => n[k]).map((k) => [CH[k], n[k]])];
    const extras = [
      { name: 'Summary', table: RT.table(['Measure', 'Value'], summary) },
      { name: 'Drug names found', table: nameTable },
      ...(catRows.length ? [{ name: 'Values found', table: catTable }] : []),
      { name: 'Removed rows', table: RT.table(['Medication row', 'MRN', 'Drug', 'Start', 'Stop', 'Reason'], removed) },
      { name: 'Changed rows', table: RT.table(['Medication row', 'MRN', 'Drug', 'Start', 'Stop', 'What changed'], changed) },
      { name: 'Periods (after merging)', table: RT.table(['MRN', 'Event date', 'Period start', 'Period stop', 'Orders merged', 'How the stop was set', 'Names', 'Counted for the event'], periodsOut) },
      ...(ignoredOut.length ? [{ name: 'Orders not counted for an event', table: RT.table(['MRN', 'Event date', 'Medication row', 'Drug', 'Start', 'Why'], ignoredOut) }] : []),
    ];
    return { table, extras,
      report: [RT.tiles([[nEv, 'events'], [cnt.strict.Yes, `${label} at event: Yes`], [cnt.strict.No, 'No'], [cnt.strict.Unknown, 'Unknown'], [cnt.loose.Yes, `Yes in ${LOOSE} days before`], [n.used, 'medication rows used']]),
        chooseNames, ...(chooseCats ? [chooseCats] : []),
        whyN.size ? RT.bars('Why No or Unknown', [...whyN].sort((a, b) => b[1] - a[1])) : RT.note(''),
        reasons.length ? RT.bars('Medication rows removed or changed, by reason', reasons) : RT.note('No medication rows of the drug were removed or changed.'),
        ...notes.map((x) => RT.note(x))],
      log: [`Read ${n.rows} medication rows; ${n.used} rows of ${label} used; ${removed.length} removed; ${changed.length} changed. ${nEv} result rows.`] };
  }

  RT.tool({
    id: 'tte', group: 'cohort', name: 'Time-to-event builder', icon: 'clock',
    desc: 'Builds follow-up time, event (1/0) and censoring date from index, event, death and last-contact dates, with a Kaplan-Meier curve to check it.',
    inputs: [{ key: 'main', label: 'Cohort (one row per patient)' }, { key: 'other', label: 'Events table (optional: MRN, date)', need: false }],
    params: [{ key: 'mrn', label: 'Patient ID', type: 'col', guess: MRN, need: true }, { key: 'start', label: 'Index date (time zero)', type: 'col', guess: /index|anchor|start|baseline/i, need: true },
      { key: 'evd', label: 'Event date column (in the cohort)', type: 'col', guess: /event.?date|outcome.?date|stroke.?date|seizure.?date/i }, { key: 'death', label: 'Death date', type: 'col', guess: /death|died|dod/i },
      { key: 'last', label: 'Last follow-up date', type: 'col', guess: /^last|last.?(follow|contact|visit|seen)|censor|follow.?up.?date/i },
      { key: 'emrn', label: 'Events table: ID', type: 'col', of: 'other', guess: MRN }, { key: 'edate', label: 'Events table: date', type: 'col', of: 'other', guess: /date/i },
      { key: 'admin', label: 'Study end date (administrative censoring)', type: 'date' }, { key: 'maxd', label: 'Maximum follow-up (days, more than 0; blank = none)', type: 'num' },
      { key: 'death2', label: 'Death', type: 'select', def: 'censor', options: [['censor', 'Censors follow-up (event = 0)'], ['compete', 'Competing event (event = 2)'], ['event', 'Counts as the event']] },
      { key: 'onidx', label: 'An event on the index date', type: 'select', def: 'no', options: [['no', 'Is not counted; follow-up goes on'], ['half', 'Counts, at half a day'], ['drop', 'Leaves the patient out']] },
      { key: 'unit', label: 'Time unit', type: 'select', def: 'days', options: [['days', 'Days'], ['months', 'Months'], ['years', 'Years']] },
      { key: 'group', label: 'Curve by group (optional)', type: 'col' }],
    run(I, P) {
      const C = I.main, cm = RT.ci(C, P.mrn), cs = RT.ci(C, P.start), ce = RT.ci(C, P.evd), cd = RT.ci(C, P.death), cl = RT.ci(C, P.last);
      const maxd = RT.num(P.maxd); if (!RT.blank(P.maxd) && (maxd == null || maxd <= 0)) throw new Error('"Maximum follow-up" must be a number of days more than 0, or blank for none.'); // T13, R4
      const unread = {}; const rd = (v, lab) => { const d = RT.date(v); if (d == null && !RT.blank(v)) unread[lab] = (unread[lab] || 0) + 1; return d; }; // T7
      let evMap = null; let tblBefore = 0;
      if (I.other && P.emrn && P.edate) { const X = I.other, xm = RT.ci(X, P.emrn), xd = RT.ci(X, P.edate); evMap = RT.groupBy(X.rows.map((r) => [RT.mrn(r[xm]), rd(r[xd], 'events table date')]).filter((x) => x[0] && x[1] != null), (x) => x[0]); }
      const adm = RT.date(P.admin), div = P.unit === 'years' ? 365.25 : P.unit === 'months' ? 30.4375 : 1;
      const out = RT.copy(C); const T = [], Ev = [], End = [], Why = []; let bad = 0, onIdx = 0, beforeIdx = 0, afterLast = 0, sameDay = 0;
      const ids = new Map(); C.rows.forEach((r) => { const m = RT.mrn(r[cm]); if (m) ids.set(m, (ids.get(m) || 0) + 1); }); const reps = [...ids].filter(([, n]) => n > 1).map(([m]) => m); // T8
      const blank = (why) => { T.push(''); Ev.push(''); End.push(''); Why.push(why); bad++; };
      for (const r of C.rows) {
        const s = rd(r[cs], 'index date'); if (s == null) { blank('no index date'); continue; }
        const cand = [];
        // T1, T12: the earliest event after the index date from every source; earlier dates are counted, never allowed to hide a later event
        const evs = []; const ce0 = ce >= 0 ? rd(r[ce], 'event date') : null; if (ce0 != null) evs.push(ce0);
        if (evMap) for (const x of evMap.get(RT.mrn(r[cm])) || []) evs.push(x[1]);
        let e = null, day0 = false; for (const d of evs) { const k = RT.days(s, d); if (k < 0) beforeIdx++; else if (k === 0) { onIdx++; day0 = true; } else if (e == null || d < e) e = d; }
        if (e != null) cand.push([e, 1, 'event']);
        const d = cd >= 0 ? rd(r[cd], 'death date') : null;
        if (d != null && RT.days(s, d) < 0) { blank('death before index date (check the dates)'); continue; } // T3
        if (day0 && P.onidx === 'drop') { blank('event on the index date (left out, as chosen)'); continue; }
        if (day0 && P.onidx === 'half') { T.push(RT.round(0.5 / div, 5)); Ev.push(1); End.push(RT.iso(s)); Why.push('event on the index date (half a day)'); continue; }
        if (d != null && RT.days(s, d) === 0) { blank('death on the index date (no follow-up time)'); continue; } // T2
        if (d != null) cand.push([d, P.death2 === 'compete' ? 2 : P.death2 === 'event' ? 1 : 0, 'death']);
        const l = cl >= 0 ? rd(r[cl], 'last follow-up date') : null; if (l != null) cand.push([l, 0, 'last follow-up']);
        if (adm != null) cand.push([adm, 0, 'study end']);
        if (maxd != null) cand.push([s + maxd * RT.DAY, 0, 'maximum follow-up']);
        if (!cand.length) { blank('no end date'); continue; }
        if (l != null && ((e != null && RT.dayOf(e) > RT.dayOf(l)) || (d != null && RT.dayOf(d) > RT.dayOf(l)))) afterLast++; // T6 (open question: counted, not changed)
        if (e != null && d != null && RT.dayOf(e) === RT.dayOf(d)) sameDay++;
        cand.sort((a, b) => a[0] - b[0] || b[1] - a[1]); const [end, evv, why] = cand[0];
        const t = RT.days(s, end); if (t < 0) { blank('end before index'); continue; }
        T.push(RT.round(t / div, 3)); Ev.push(evv); End.push(RT.iso(end)); Why.push(why);
      }
      RT.addCol(out, `Time (${P.unit})`, T); RT.addCol(out, 'Event', Ev); RT.addCol(out, 'End date', End); RT.addCol(out, 'End reason', Why);
      const ok = T.map((t, i) => [t, Ev[i], i]).filter((x) => x[0] !== '');
      const nEv = ok.filter((x) => x[1] === 1).length, py = St.sum(ok.map((x) => (x[0] * div) / 365.25));
      const rkm = ok.length ? St.km(ok.map((x) => x[0]), ok.map((x) => (x[1] === 0 ? 1 : 0))).medianT : null; // T14: reverse Kaplan-Meier median follow-up
      const gi = RT.ci(C, P.group); const groups = gi >= 0 ? RT.groupBy(ok, (x) => RT.str(C.rows[x[2]][gi]) || '(blank)') : new Map([['All patients', ok]]);
      const curves = [...groups].slice(0, 6).map(([g, l]) => ({ name: g, steps: St.km(l.map((x) => x[0]), l.map((x) => (x[1] === 1 ? 1 : 0))) }));
      const nts = [];
      if (ce < 0 && !evMap) nts.push('No event source was chosen (no event date column and no events table), so every patient has Event 0 or a death code. Choose an event source if you need events.'); // T10
      if (bad) nts.push(`${bad} patient${bad > 1 ? 's have' : ' has'} no usable time (see End reason).`);
      if (beforeIdx) nts.push(`${beforeIdx} event date${beforeIdx > 1 ? 's' : ''} before the index date ${beforeIdx > 1 ? 'were' : 'was'} not used; a later event still counts.`);
      if (onIdx) nts.push(`${onIdx} event${onIdx > 1 ? 's' : ''} on the index date ${onIdx > 1 ? 'were' : 'was'} ${P.onidx === 'half' ? 'counted at half a day' : P.onidx === 'drop' ? 'found; those patients were left out' : 'not counted'} (see "An event on the index date").`);
      if (afterLast) nts.push(`${afterLast} patient${afterLast > 1 ? 's have' : ' has'} an event or death after the last follow-up date; follow-up ends at the earliest date, so that event is not counted (open choice, not yet decided).`);
      if (sameDay) nts.push(`${sameDay} patient${sameDay > 1 ? 's have' : ' has'} the event and death on the same day; ${P.death2 === 'compete' ? 'death (2) is kept and the event is not counted' : 'the event (1) is kept'} (open choice, not yet decided).`);
      const ur = Object.entries(unread); if (ur.length) nts.push(`Unreadable dates were treated as missing: ${ur.map(([k, n]) => `${n} ${k}`).join('; ')}.`);
      if (reps.length) nts.push(`${reps.length} patient ID${reps.length > 1 ? 's are' : ' is'} on more than one row (${reps.slice(0, 8).map((m) => `"${m}"`).join(', ')}${reps.length > 8 ? ', ...' : ''}); each row is counted as a patient. The cohort should have one row per patient.`);
      if (groups.size > 6) nts.push(`Only the first 6 of ${groups.size} groups are drawn.`); // T11
      if (P.death2 === 'compete') nts.push('Event = 2 marks death as a competing event; the curve above treats it as censored.');
      nts.push(`Median follow-up is the reverse Kaplan-Meier estimate (events treated as censored). Months = 30.4375 days, years = 365.25 days.`);
      return { table: out, report: [RT.tiles([[ok.length, 'patients with follow-up'], [nEv, 'events'], [rkm == null ? '' : RT.round(rkm, 1), `median follow-up (${P.unit}, reverse Kaplan-Meier)`], [RT.round(St.median(ok.map((x) => x[0])), 1), `median time, all patients (${P.unit})`], [py ? RT.round((nEv / py) * 1000, 1) : '', 'events per 1,000 person-years']]),
        { type: 'km', title: 'Kaplan-Meier: share without the event', curves, unit: P.unit }, ...nts.map((x) => RT.note(x))] };
    },
  });
  // A drug column is never guessed from "name" or "med" alone: "Patient Name", "Medical Record" and "Provider Name" are not drugs
  const DRUGCOL = [/^(drug|medication|medicine|med)s?([ _.-]?name)?$/i, /drug|medication|medicine|(^|[^a-z])meds?([^a-z]|$)|(^|[^a-z])(generic|brand|product|rx)[ _.-]?(name|desc\w*)/i];
  const NOTDRUG = /patient|(^|[^a-z])pt([^a-z]|$)|record|\bmrn\b|mrn|first|last|provider|prescrib|physician|doctor|pharmac|date|time|dose|strength|route|form|status|reason|suppl|refill|quantity|qty|class|allerg|(^|[^a-z_])(id|code|number|no)$|_(id|code|number|no)$/i;
  RT.tool({
    id: 'pdc', group: 'cohort', name: 'Medication adherence', icon: 'calendar',
    desc: 'Proportion of days covered (PDC) and medication possession ratio from refill dates and days supply. Overlapping fills are shifted forward.',
    inputs: [{ key: 'main', label: 'Refills (MRN, drug, fill date, days supply)' }],
    params: [{ key: 'mrn', label: 'Patient ID', type: 'col', guess: MRN, need: true }, { key: 'drug', label: 'Drug name (optional)', type: 'col', guess: DRUGCOL, not: NOTDRUG }, { key: 'date', label: 'Fill date', type: 'col', guess: /fill|disp|date/i, need: true }, { key: 'sup', label: 'Days supply', type: 'col', guess: /suppl/i, need: true },
      { key: 'by', label: 'Measure per', type: 'select', def: 'class', options: [['all', 'Patient (any drug)'], ['class', 'Patient and drug class'], ['drug', 'Patient and drug']] },
      { key: 'days', label: 'Period length from the first fill (days)', type: 'num', def: 365 }, { key: 'shift', label: 'Shift overlapping fills forward', type: 'bool', def: true }, { key: 'cut', label: 'Adherent at PDC of at least (0 to 1, for example 0.8)', type: 'num', def: 0.8 },
      { key: 'endobs', label: 'End of observation date (optional: death, leaving the plan, last data date)', type: 'col' }, { key: 'studyEnd', label: 'Data end date (optional)', type: 'date' },
      { key: 'dupes', label: 'Identical fill rows (same patient, drug, date, supply)', type: 'select', def: 'once', options: [['once', 'Count them once'], ['keep', 'Count each row']], help: 'A repeated export row adds supply that was never dispensed.' },
      { key: 'maxSup', label: 'Largest believable days supply', type: 'num', def: 365 }],
    run(I, P) {
      const t = I.main, im = RT.ci(t, P.mrn), idr = RT.ci(t, P.drug), id = RT.ci(t, P.date), isu = RT.ci(t, P.sup), ie = RT.ci(t, P.endobs), norm = medNormalizer('');
      if (P.days === '' || P.days == null || !(+P.days > 0) || !Number.isInteger(+P.days)) throw new Error('"Period length" must be a whole number of days, more than 0.'); // A7
      if (P.cut === '' || P.cut == null || !isFinite(+P.cut)) throw new Error('Fill in the adherence cut-off, for example 0.8.'); // A4
      if (+P.cut > 1 || +P.cut < 0) throw new Error(`The adherence cut-off is a share between 0 and 1 (for 80% type 0.8; it is ${P.cut}).`);
      const maxSup = P.maxSup === '' || P.maxSup == null ? 365 : +P.maxSup;
      const supplyDays = (v) => { if (typeof v === 'number') return isFinite(v) ? v : null; const m = /^\s*(-?\d+(?:\.\d+)?)\s*(?:d|days?)?\s*$/i.exec(RT.str(v)); return m ? +m[1] : null; };
      const plain = (txt) => RT.lc(txt).replace(/\s*\d+(?:\.\d+)?\s*(?:mg|mcg|µg|ug|g|ml|units?|iu|%)\b.*$/i, '').trim(); // A10: unlisted names grouped without strength
      const notUsed = []; const recs = []; const seenRow = new Map(); let dup = 0, revs = 0, multi = 0;
      t.rows.forEach((r, i) => {
        const n = idr >= 0 ? norm(r[idr]) : {}; const raw = idr >= 0 ? RT.str(r[idr]).trim() : '';
        const k = P.by === 'all' || idr < 0 ? 'All' : !raw ? '(no drug name)' : P.by === 'class' ? n.cls || n.generic || plain(raw) : n.generic || plain(raw);
        const m = RT.mrn(r[im]), d = RT.date(r[id]), su = supplyDays(r[isu]);
        const why = !m ? 'no patient ID' : d == null ? 'fill date missing or unreadable' : su == null ? 'days supply missing or unreadable' : su < 0 ? 'negative days supply (a reversal?)' : su === 0 ? 'zero days supply' : su > maxSup ? `days supply above ${maxSup} (check)` : '';
        if (why) { if (su != null && su < 0) revs++; notUsed.push([i + 2, RT.str(r[im]), raw, RT.str(r[id]), RT.str(r[isu]), why]); return; }
        const sig = [m, RT.lc(raw), RT.dayOf(d), su].join('\u0001'); const isDup = seenRow.has(sig); seenRow.set(sig, 1);
        if (isDup) { dup++; if (P.dupes === 'once') { notUsed.push([i + 2, RT.str(r[im]), raw, RT.str(r[id]), RT.str(r[isu]), 'identical to an earlier row (counted once)']); return; } }
        // a fill row that names two drugs counts as a fill of each one
        const ks = n.multi && P.by !== 'all' ? [...new Set(n.list.map((x) => (P.by === 'class' ? x.cls || x.generic : x.generic)))] : [k]; if (n.multi && P.by !== 'all') multi++;
        for (const kk of ks) recs.push({ m, d, s: Math.ceil(su), k: kk, e: ie >= 0 ? RT.date(r[ie]) : null }); // A11: supply rounded up the same way for PDC and MPR
      });
      const dataEnd = RT.date(P.studyEnd); const lastFill = recs.length ? recs.reduce((m, x) => (x.d > m ? x.d : m), -Infinity) : null;
      const rows = []; const L0 = +P.days; let shortened = 0, pastData = 0;
      for (const [, list] of RT.groupBy(recs, (x) => x.m + '|' + x.k)) {
        list.sort((a, b) => a.d - b.d); const start = RT.dayOf(list[0].d);
        const stops = [dataEnd, ...list.map((f) => f.e)].filter((x) => x != null).map((x) => RT.dayOf(x) + RT.DAY); // A3: the period ends at the end of observation if earlier
        let L = L0; if (stops.length) { const k = Math.round((Math.min(...stops) - start) / RT.DAY); if (k < L) { L = Math.max(1, k); shortened++; } }
        if (!stops.length && lastFill != null && start + L * RT.DAY > RT.dayOf(lastFill) + RT.DAY) pastData++;
        const end = start + L * RT.DAY;
        const cov = new Uint8Array(L); let carry = start, supplied = 0;
        for (const f of list) { if (f.d >= end) break; let from = RT.dayOf(f.d); if (P.shift && carry > from) from = carry; supplied += f.s; for (let k = 0; k < f.s; k++) { const day = Math.round((from - start) / RT.DAY) + k; if (day >= L) break; if (day >= 0) cov[day] = 1; } carry = from + f.s * RT.DAY; }
        const covered = cov.reduce((a, b) => a + b, 0), pdc = covered / L;
        rows.push([list[0].m, list[0].k, list.filter((f) => f.d < end).length, RT.iso(start), L, covered, RT.round(pdc, 3), RT.round(supplied / L, 3), pdc >= +P.cut ? 'Yes' : 'No']);
      }
      const ad = rows.filter((r) => r[8] === 'Yes').length;
      const why = new Map(); notUsed.forEach((r) => why.set(r[5], (why.get(r[5]) || 0) + 1));
      const nts = [];
      if (notUsed.length) nts.push(`${notUsed.length} fill row${notUsed.length > 1 ? 's were' : ' was'} not used: ${[...why].map(([k, n]) => `${n} ${k}`).join('; ')}. See "Fill rows not used".`);
      if (revs) nts.push(`${revs} row${revs > 1 ? 's have' : ' has'} negative supply. The fill ${revs > 1 ? 'they reverse' : 'it reverses'} still counts; remove reversed fills first if they were not dispensed.`);
      if (dup && P.dupes !== 'once') nts.push(`${dup} fill row${dup > 1 ? 's are' : ' is'} identical to an earlier row and ${dup > 1 ? 'were' : 'was'} counted again, as you chose. Choose "Count them once" if these are repeated export rows.`);
      if (idr >= 0) nts.push(`Drug column used: "${t.cols[idr]}".`);
      else if (P.by !== 'all') nts.push('No drug column was found or chosen, so all fills of a patient are counted together as one drug. Choose the drug column to measure each drug.');
      if (multi) nts.push(`${multi} fill row${multi > 1 ? 's name' : ' names'} more than one drug and ${multi > 1 ? 'count' : 'counts'} as a fill of each.`);
      if (shortened) nts.push(`${shortened} period${shortened > 1 ? 's were' : ' was'} shortened to the end of observation.`);
      if (pastData) nts.push(`${pastData} period${pastData > 1 ? 's run' : ' runs'} past the last fill date in the file. If the data end there, days after it count as not covered; add an end of observation date or a data end date.`);
      nts.push('PDC caps each day at one supply; MPR is total days supplied divided by period days and can exceed 1. Days supply is rounded up to whole days. Open choice, not yet decided: the period starts at the first fill (not an index date). Switching drugs within a class carries leftover supply forward.');
      return { table: RT.table(['MRN', 'Drug or class', 'Fills in period', 'Period start', 'Period days', 'Days covered', 'PDC', 'MPR', 'Adherent'], rows), extras: notUsed.length ? [{ name: 'Fill rows not used', table: RT.table(['Fill row', 'Patient ID', 'Drug', 'Fill date', 'Days supply', 'Reason'], notUsed) }] : [],
        report: [RT.tiles([[rows.length, 'patient-drug periods'], [rows.length ? RT.round((ad / rows.length) * 100, 1) + '%' : '', `adherent (PDC ≥ ${P.cut})`], [rows.length ? RT.round(St.median(rows.map((r) => r[6])), 2) : '', 'median PDC'], [notUsed.length, 'fill rows not used']]), ...nts.map((x) => RT.note(x))] };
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
      const goneRec = P.cols && P.cols.length ? [] : Object.keys(recs).filter((c) => RT.ci(t, c) < 0); // Tool 9 H6: name saved columns that are not in this table
      if (!cols.length) {
        const items = t.cols.map((c, j) => ({ col: c, ...HM.profileColumn(t.rows.map((r) => cellStr(r[j])), { num9: P.num9 }) }));
        const rank = (x) => (x.hint === 'text' ? 0 : x.hint === 'codes' ? 1 : 2);
        items.sort((a, b) => rank(a) - rank(b) || ((b.distinct - (b.groups || b.distinct)) - (a.distinct - (a.groups || a.distinct))));
        return { table: t, tableName: 'Unchanged', extras: [], report: [...(goneRec.length ? [RT.note(`Saved settings name ${goneRec.map((c) => `"${c}"`).join(', ')}, which ${goneRec.length > 1 ? 'are' : 'is'} not in this table. Nothing was changed; choose the columns again.`)] : []), { type: 'hpick', cols: items }], log: [goneRec.length ? `Saved columns not in this table: ${goneRec.join(', ')}. Nothing was changed.` : 'No columns chosen yet, so nothing was changed.'] };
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
        if (res.badCuts && res.badCuts.length) notes.push(`${col}: date cut point${res.badCuts.length > 1 ? 's' : ''} ${res.badCuts.map((x) => `"${x}"`).join(', ')} could not be read as a real date and ${res.badCuts.length > 1 ? 'were' : 'was'} not used.`);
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
        report: [...(waiting + blocked > 0 && !applied ? [RT.note('Nothing has been changed yet. Each column waits for your approval: open a column below, check its groups, then press "Approve this version".')] : []), RT.tiles([[applied, 'columns applied'], [waiting, 'waiting for approval'], [blocked, 'with blocking errors'], [changed, 'cells changed'], [unsortedN, 'not sorted'], [checkN, 'to confirm']]),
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
  // Limits for values that cannot be real (or are almost surely a typing or unit error). They are not clinical cut-offs. Users can edit them.
  const RANGES = `systolic, sbp = 40 to 300
diastolic, dbp = 20 to 200
pulse pressure = 5 to 200
heart rate, pulse, hr = 20 to 300
respiratory rate, resp rate = 4 to 80
temperature, temp = 25 to 45 or 77 to 113
spo2, o2 sat, oxygen saturation = 30 to 100 or 0.3 to 1
bmi, body mass index = 8 to 100
weight = 0.3 to 900
weight kg = 0.3 to 400
height = 0.3 to 250
height cm = 20 to 250
nihss = 0 to 42
gcs, glasgow coma scale = 3 to 15
mrs, modified rankin = 0 to 6
moca, mmse = 0 to 30
phq9 = 0 to 27
gad7 = 0 to 21
barthel = 0 to 100
aspects = 0 to 10`;
  const nameWords = (x) => ' ' + String(x).toLowerCase().replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const parseRanges = (text) => RT.lines(text).map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^([^=]+)=(.+)$/), spans = m ? m[2].split(/\bor\b/i).map((x) => x.match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:to|-|–)\s*(-?\d+(?:\.\d+)?)\s*$/i)) : [null];
    const names = m ? m[1].split(',').map((x) => nameWords(x)).filter((x) => x.trim()) : [];
    if (!names.length || spans.some((x) => !x || +x[1] > +x[2])) throw new Error(`Allowed ranges: TAL could not read "${l}". Write it like: systolic, sbp = 40 to 300`);
    return { names, spans: spans.map((x) => [+x[1], +x[2]]) };
  });
  RT.tool({
    id: 'logic', group: 'clean', name: 'Logic checker', icon: 'check',
    desc: 'Catches impossible rows: discharge before admission, death before the index date, age over 110, vital signs and scale scores outside their range, dates in the future, blanks in required columns, and your own rules.',
    inputs: [{ key: 'main', label: 'Table' }],
    params: [{ key: 'id', label: 'Row ID column (for the report)', type: 'col', guess: MRN },
      { key: 'auto', label: 'Built-in checks', type: 'bool', def: true, help: 'Future dates, dates before 1900, ages outside 0–110, negative weights or heights, start after end in columns named like admission/discharge or start/stop.' },
      { key: 'ranges', label: 'Allowed ranges (column words = low to high)', type: 'textarea', def: RANGES, help: 'A value outside its range is flagged. The words are looked for in column names. Edit, add or delete lines; empty the box to turn this off. These are wide limits to catch errors, not clinical cut-offs.' },
      { key: 'rules', label: 'Your rules: a row is wrong if...', type: 'list', def: [], fields: [{ key: 'a', label: 'Column', type: 'col' }, { key: 'op', label: 'is', type: 'select', options: [['<', 'less than'], ['>', 'more than'], ['before', 'a date before'], ['after', 'a date after'], ['=', 'equal to'], ['!=', 'not equal to'], ['blank', 'blank'], ['notblank', 'not blank']] }, { key: 'b', label: 'Column (or leave and type a value)', type: 'col' }, { key: 'v', label: 'Value', type: 'text' }] },
      { key: 'action', label: 'Rows with problems', type: 'select', def: 'flag', options: [['flag', 'Keep and add an Issues column'], ['drop', 'Remove them']] }],
    run(I, P) {
      const t = RT.copy(I.main), now = Date.now(), iid = RT.ci(t, P.id); const issues = t.rows.map(() => []);
      const dcols = t.cols.map((c, j) => j).filter((j) => RT.isDateCol(t, j) || /date|dob|birth/i.test(t.cols[j]));
      const W = (w) => new RegExp(`(^|[^a-z])(${w})`, 'i'); // L3: whole word starts ("admission", not "readmission")
      const planned = /next|planned|due|scheduled|appointment|expected|future/i; let plannedHits = 0;
      const notRun = []; const unreadable = []; const laterDeaths = [];
      if (P.auto) {
        for (const j of dcols) t.rows.forEach((r, i) => { const d = RT.date(r[j]); if (d == null) return; if (d > now + RT.DAY) { issues[i].push(`${t.cols[j]} is in the future`); if (planned.test(t.cols[j])) plannedHits++; } if (d < Date.UTC(1900, 0, 1)) issues[i].push(`${t.cols[j]} is before 1900`); });
        t.cols.forEach((c, j) => {
          if (/^age\b|age.?(at|years)/i.test(c) && !/month|week|day/i.test(c)) t.rows.forEach((r, i) => { const v = RT.num(r[j]); if (v != null && (v < 0 || v > 110)) issues[i].push(`${c} = ${v}`); }); // L6: ages in months, weeks or days are not checked against 110 years
          if (/weight|height|bmi/i.test(c) && !/change|diff|delta|loss|gain|z.?score|percentile/i.test(c)) t.rows.forEach((r, i) => { const v = RT.num(r[j]); if (v != null && v <= 0) issues[i].push(`${c} = ${v}`); }); // L6: a change can be negative
        });
        const pairs = [['admi', 'disch'], ['start|begin', 'stop|end'], ['onset', 'arrival|admi'], ['birth|dob', 'death|died'], ['index|baseline', 'death|died'], ['index|baseline', 'last.?(follow|contact|seen|visit)']];
        const done = new Set();
        for (const [x, y] of pairs) for (const a of dcols.filter((j) => W(x).test(t.cols[j]))) for (const b of dcols.filter((j) => j !== a && W(y).test(t.cols[j]) && !W(x).test(t.cols[j]))) { // L3: every matching pair
          const key = a + '|' + b; if (done.has(key)) continue; done.add(key);
          t.rows.forEach((r, i) => { const da = RT.date(r[a]), db = RT.date(r[b]); if (da == null || db == null) return; const timed = RT.hasTime(r[a]) && RT.hasTime(r[b]); if (timed ? db < da : RT.dayOf(db) < RT.dayOf(da)) issues[i].push(`${t.cols[b]} before ${t.cols[a]}`); }); // L8: times compared when both have them
        }
        // R1: death after last follow-up can be real (a registry death), so it is counted in a note, not listed as an issue
        for (const a of dcols.filter((j) => W('last.?(follow|contact|seen|visit)').test(t.cols[j]))) for (const b of dcols.filter((j) => W('death|died').test(t.cols[j]))) {
          const n = t.rows.filter((r) => { const da = RT.date(r[a]), db = RT.date(r[b]); return da != null && db != null && RT.dayOf(db) > RT.dayOf(da); }).length;
          if (n) laterDeaths.push(`${n} row${n > 1 ? 's have' : ' has'} ${t.cols[b]} after ${t.cols[a]}. This can be correct (a death found later), so these are not listed as issues; check that follow-up was updated.`);
        }
      }
      const ranged = [], unranged = []; const RG = P.ranges ? parseRanges(P.ranges) : [];
      if (RG.length) t.cols.forEach((c, j) => {
        if (j === iid || dcols.includes(j) || /change|diff|delta|loss|gain|z.?score|percentile|variab|date|time|unit|categor|class|method|source/i.test(c)) return;
        const keys = [nameWords(c), nameWords(String(c).replace(/([a-z])([A-Z])/g, '$1 $2'))]; let best = null, len = 0;
        for (const g of RG) for (const n of g.names) if (n.length > len && keys.some((k) => k.includes(n))) { best = g; len = n.length; } // the most specific words win
        const vals = t.rows.map((r) => RT.num(r[j]));
        if (!best) { if (!/^age\b|age.?(at|years)|mrn|\bid\b/i.test(c) && vals.some((v) => v != null)) unranged.push(c); return; }
        const spanText = best.spans.map(([a, b]) => `${a} to ${b}`).join(' or '); ranged.push(`${c} (${spanText})`);
        vals.forEach((v, i) => { if (v == null || best.spans.some(([a, b]) => v >= a && v <= b)) return; const x = `${c} = ${v}`; if (!issues[i].includes(x)) issues[i].push(x); });
      });
      (P.rules || []).forEach((R, k) => {
        const a = RT.ci(t, R.a), b = RT.ci(t, R.b);
        if (a < 0) { notRun.push(`Rule ${k + 1}: column "${R.a || '(none)'}" is not in the table`); return; } // L1
        if (R.b && b < 0) { notRun.push(`Rule ${k + 1}: column "${R.b}" to compare with is not in the table`); return; } // L2
        let cant = 0;
        t.rows.forEach((r, i) => {
          const x = r[a], y = b >= 0 ? r[b] : R.v; let bad = false;
          if (R.op === 'blank') bad = RT.blank(x); else if (R.op === 'notblank') bad = !RT.blank(x);
          else if (R.op === 'before' || R.op === 'after') { const dx = RT.date(x), dy = RT.date(y); if (dx != null && dy != null) bad = R.op === 'before' ? RT.dayOf(dx) < RT.dayOf(dy) : RT.dayOf(dx) > RT.dayOf(dy); else if (!RT.blank(x) && !RT.blank(y)) cant++; }
          else if (R.op === '<' || R.op === '>') { const nx = RT.num(x), ny = RT.num(y); if (nx != null && ny != null) bad = R.op === '<' ? nx < ny : nx > ny; else if (!RT.blank(x) && !RT.blank(y)) cant++; }
          else if (R.op === '=' || R.op === '!=') { const nx = RT.num(x), ny = RT.num(y); const same = nx != null && ny != null ? nx === ny : RT.lc(x).trim() === RT.lc(y).trim(); bad = R.op === '=' ? same : !same; } // L7: 1.0 equals 1
          if (bad) issues[i].push(`${R.a} ${R.op === 'blank' ? 'is blank' : R.op === 'notblank' ? 'is not blank' : R.op + ' ' + (b >= 0 ? R.b : R.v)}`);
        });
        if (cant) unreadable.push(`Rule ${k + 1} (${R.a} ${R.op} ${b >= 0 ? R.b : R.v}): ${cant} row${cant > 1 ? 's' : ''} could not be read and ${cant > 1 ? 'were' : 'was'} not checked`); // L5
      });
      const list = []; issues.forEach((l, i) => l.forEach((x) => list.push([i + 2, iid >= 0 ? RT.str(t.rows[i][iid]) : '', x])));
      const nBad = issues.filter((l) => l.length).length; let out = t;
      if (P.action === 'drop') out = { cols: t.cols, rows: t.rows.filter((_, i) => !issues[i].length) }; else RT.addCol(t, 'Issues', issues.map((l) => l.join('; ')));
      const byRule = RT.groupBy(list, (x) => x[2].replace(/= -?[\d.]+/, '= …'));
      const nts = [];
      if (notRun.length) nts.push(`${notRun.length} rule${notRun.length > 1 ? 's were' : ' was'} not run: ${notRun.join('; ')}. Choose the column again.`);
      if (unreadable.length) nts.push(unreadable.join('. ') + '.');
      nts.push(...laterDeaths);
      const few = (l) => l.slice(0, 15).join(', ') + (l.length > 15 ? ` and ${l.length - 15} more` : '');
      if (ranged.length) nts.push(`Ranges checked: ${few(ranged)}.`);
      if (RG.length && unranged.length) nts.push(`Number columns with no range, so not checked: ${few(unranged)}. Add a line under "Allowed ranges" to check them.`);
      if (plannedHits) nts.push(`${plannedHits} future date${plannedHits > 1 ? 's are' : ' is'} in columns whose name suggests a planned date (next, due, scheduled...). They are listed as issues (open choice, not yet decided).`);
      nts.push('"Row in table" counts the header as row 1 and assumes no earlier step removed rows.');
      return { table: out, extras: [{ name: 'Issues found', table: RT.table(['Row in table', 'ID', 'Issue'], list) }],
        report: [RT.tiles([[t.rows.length, 'rows checked'], [nBad, 'rows with an issue'], [list.length, 'issues'], [notRun.length, 'rules not run']]), list.length ? RT.bars('Issues by kind', [...byRule].map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]).slice(0, 12)) : RT.note(notRun.length ? 'No issues found by the checks that ran. Some rules were not run (see below).' : 'No issues found.'), ...nts.map((x) => RT.note(x))] };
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
      const min = RT.blank(P.min) ? 0.9 : +P.min; // D8: 0 is a real setting
      if (!isFinite(min) || min < 0 || min > 1) throw new Error(`Name similarity needed must be between 0 and 1 (it is ${P.min})`);
      const clean = (s) => RT.str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim(); // D4: letters of any script kept; R2: numbers in names kept
      let blankMrn = 0, noName = 0;
      const ppl = []; t.rows.forEach((r) => { const m = RT.mrn(r[im]); if (!m) { blankMrn++; return; } const f = iff >= 0 ? clean(r[iff]) : ''; let l = clean(r[il]); let ff = f; if (!f && l.includes(' ')) { const p = l.split(' '); ff = p[0]; l = p.slice(1).join(' '); } if (!ff && !l) noName++; const d = RT.date(r[idb]); const dd = d == null ? null : new Date(d); ppl.push({ m, f: ff, l, d, y: dd ? dd.getUTCFullYear() : null, mo: dd ? dd.getUTCMonth() + 1 : null, da: dd ? dd.getUTCDate() : null, sx: isx >= 0 ? RT.lc(r[isx]).slice(0, 1) : '', raw: r }); }); // D7
      const BIG = 400; const blocks = new Map(); const add = (k, i) => { if (!k) return; (blocks.get(k) || blocks.set(k, []).get(k)).push(i); };
      ppl.forEach((p, i) => { if (p.d != null) add('d' + p.d, i); add('s' + soundex(p.l) + p.y, i); add('f' + soundex(p.f) + soundex(p.l), i); });
      // D3: a big block is split again by the sound of either name (so swapped first and last names still meet), never skipped silently
      const bigDates = []; let skipped = 0, exactOnly = 0;
      for (const [k, list] of [...blocks]) if (list.length > BIG) {
        blocks.delete(k); if (k[0] === 'd') bigDates.push([RT.iso(ppl[list[0]].d), list.length]);
        const sub = new Map(); for (const i of list) for (const n of new Set([soundex(ppl[i].f), soundex(ppl[i].l)])) if (n) (sub.get(n) || sub.set(n, []).get(n)).push(i);
        for (const [n, l2] of sub) { if (l2.length <= BIG) { blocks.set(k + '/' + n, l2); continue; }
          // still too big: compare only records with the same full name (in either order)
          exactOnly += l2.length; const same = new Map(); for (const i of l2) { const g = [ppl[i].f, ppl[i].l].sort().join('|'); (same.get(g) || same.set(g, []).get(g)).push(i); }
          for (const [g, l3] of same) { if (l3.length < 2) continue; if (l3.length > BIG) skipped += l3.length; else blocks.set(k + '/' + n + '/' + g, l3); } }
      }
      const digits1 = (x, y) => { const a = String(x), b = String(y); if (a.length !== b.length) return false; let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n === 1; }; // D6
      const placeholder = /\b(baby|infant|newborn|unknown|unk|test|patient|doe|twin)\b/;
      const best = new Map();
      for (const list of blocks.values()) {
        for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
          const a = ppl[list[x]], b = ppl[list[y]]; if (a.m === b.m) continue; // D2: RT.mrn keeps leading zeros, so "00123" and "123" are different MRNs
          if ((!a.f && !a.l) || (!b.f && !b.l)) continue; // D5: a blank name is never "the same name"
          let dob = '', ds = 0;
          if (a.d != null && a.d === b.d) { dob = 'same'; ds = 1; } else if (a.y === b.y && a.mo === b.da && a.da === b.mo) { dob = 'day and month swapped'; ds = 0.85; } else if (a.y === b.y && a.mo === b.mo && Math.abs(a.da - b.da) <= 1) { dob = 'one day apart'; ds = 0.7; } else if (a.mo === b.mo && a.da === b.da && Math.abs(a.y - b.y) === 1) { dob = 'year off by one'; ds = 0.7; } else if (a.y != null && b.y != null && a.mo === b.mo && a.da === b.da && digits1(a.y, b.y)) { dob = 'year differs in one digit'; ds = 0.6; }
          if (!ds) continue; // dates first: they are quick to compare
          const nm = Math.max((jw(a.f, b.f) + jw(a.l, b.l)) / 2, (jw(a.f, b.l) + jw(a.l, b.f)) / 2 - 0.02);
          if (nm < min - (ds === 1 ? 0.05 : 0)) continue;
          const sx = a.sx && b.sx && a.sx !== b.sx ? 'sex differs' : '';
          const twin = dob === 'same' && a.l && a.l === b.l && a.f !== b.f ? 'possible twins (same birth date and last name, different first name)' : ''; // R1, open question Q1: still listed, with this note
          const ph = placeholder.test(`${a.f} ${a.l}`) || placeholder.test(`${b.f} ${b.l}`) ? 'placeholder-like name' : '';
          const score = RT.round(nm * 0.6 + ds * 0.4 - (sx ? 0.15 : 0), 3);
          const key = [a.m, b.m].sort().join('|'); const prev = best.get(key);
          if (!prev || score > prev[8]) best.set(key, [a.m, b.m, `${a.f} ${a.l}`.trim(), `${b.f} ${b.l}`.trim(), RT.iso(a.d), RT.iso(b.d), RT.round(nm, 3), dob, score, [nm === 1 ? 'same name' : 'similar name', sx, twin, ph].filter(Boolean).join('; ')]); // D1: the best row pair per MRN pair
        }
      }
      const out = [...best.values()].sort((a, b) => b[8] - a[8]);
      const nts = [RT.note('Every pair is a suggestion: confirm in the record before merging. Names and birth dates are identifiers; this runs only in your browser.')];
      if (blankMrn) nts.push(RT.note(`${blankMrn} row${blankMrn > 1 ? 's have' : ' has'} no MRN and ${blankMrn > 1 ? 'were' : 'was'} not compared.`));
      if (noName) nts.push(RT.note(`${noName} record${noName > 1 ? 's have' : ' has'} no name and ${noName > 1 ? 'were' : 'was'} not compared (two blank names are never treated as the same name).`));
      if (bigDates.length) nts.push(RT.note(`Many records share these birth dates, which may be placeholders: ${bigDates.map(([d, n]) => `${d} (${n})`).join(', ')}. They were compared within groups of similar names.`));
      if (exactOnly) nts.push(RT.note(`Some groups had more than ${BIG} records that sound alike (${exactOnly} record placements). Inside them only records with the same full name were compared, so spelling slips there can be missed.`));
      { const lat = ppl.some((p) => /\p{Script=Latin}/u.test(p.f + p.l)), non = ppl.filter((p) => /\p{L}/u.test((p.f + p.l).replace(/\p{Script=Latin}/gu, ''))).length; if (lat && non) nts.push(RT.note(`${non} name${non > 1 ? 's are' : ' is'} not in Latin letters. The same person written in two alphabets is not found; check those by birth date.`)); }
      if (skipped) nts.push(RT.note(`${skipped} record placements were in groups too big to compare (more than ${BIG} records with the same full name) and were not compared. Check these by hand.`));
      const tw = out.filter((r) => /possible twins/.test(r[9])).length;
      if (tw) nts.push(RT.note(`${tw} pair${tw > 1 ? 's look' : ' looks'} like possible twins and ${tw > 1 ? 'are' : 'is'} still listed with a note (open choice: list or leave out, not yet decided).`));
      return { table: RT.table(['MRN A', 'MRN B', 'Name A', 'Name B', 'Birth date A', 'Birth date B', 'Name similarity', 'Birth date', 'Score', 'Notes'], out),
        report: [RT.tiles([[ppl.length, 'records'], [out.length, 'likely duplicate pairs'], [blankMrn, 'rows with no MRN']]), ...nts] };
    },
  });
  // medication normalizer shared with exposure and adherence tools
  function medNormalizer(customText) {
    const idx = new Map(); const add = (k, v) => { k = k.toLowerCase().trim(); if (k && !idx.has(k)) idx.set(k, v); };
    for (const l of RT.lines(customText)) { const m = l.match(/^(.*?)\s*=\s*([^|]*)(?:\|([^|]*))?(?:\|(.*))?$/); if (m) add(m[1], { generic: m[2].trim().toLowerCase(), cls: (m[3] || '').trim(), group: (m[4] || m[3] || '').trim() }); } // M8: name = generic | class | group
    for (const l of REF.DRUGS.split('\n')) { const [g, cls, grp, br] = l.split('|'); const v = { generic: g, cls, group: grp }; add(g, v); if (g.includes('/')) add(g.split('/').reverse().join('/'), v); for (const b of (br || '').split(',')) add(b, v); } // M3: a listed combination in either order
    const keys = [...idx.keys()].sort((a, b) => b.length - a.length); const single = keys.filter((k) => !k.includes('/')), combos = keys.filter((k) => k.includes('/'));
    const names = () => [...idx].filter(([k]) => /^\p{L}+$/u.test(k)); const cache = new Map(); const LET = /[\p{L}0-9]/u;
    const findWord = (m, k) => { let at = m.indexOf(k); while (at >= 0) { if (!LET.test(m[at - 1] || ' ') && !LET.test(m[at + k.length] || ' ')) return at; at = m.indexOf(k, at + 1); } return -1; };
    const norm = (raw) => {
      const s = RT.lc(raw); if (!s) return {}; if (cache.has(s)) return cache.get(s);
      let v = idx.get(s), parts = null;
      if (!v) {
        const sc = ' ' + s.replace(/\s*[-+&]\s*/g, '/').replace(/[^\p{L}0-9/ ]/gu, ' ').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ') + ' ';
        const ck = combos.find((x) => sc.includes(' ' + x + ' ')); if (ck) v = idx.get(ck); // M3: "carbidopa-levodopa" = levodopa/carbidopa
        if (!v) { // M3: two different listed drugs joined by / - + or & are a combination, not the longer name alone
          const seg = sc.split('/');
          for (let i = 0; i + 1 < seg.length && !v; i++) {
            const L = ' ' + seg[i].trim() + ' ', R = ' ' + seg[i + 1].trim() + ' ';
            const k1 = single.find((x) => L.endsWith(' ' + x + ' ')), k2 = single.find((x) => R.startsWith(' ' + x + ' '));
            if (k1 && k2) { const a = idx.get(k1), b = idx.get(k2); if (a.generic !== b.generic) { v = { generic: `${a.generic} + ${b.generic}`, cls: a.cls === b.cls ? a.cls : `${a.cls} + ${b.cls}`, group: a.group === b.group ? a.group : `${a.group} + ${b.group}`, combo: true }; parts = [a.generic, b.generic]; } }
          }
        }
        if (!v) { const s2 = ' ' + s.replace(/[^a-z0-9/ ]/g, ' ').replace(/\s+/g, ' ') + ' '; const k = keys.find((x) => s2.includes(' ' + x + ' ')); if (k) v = idx.get(k); }
      }
      // two or more different listed drugs written in one cell ("aspirin 81 mg, clopidogrel 75 mg") are all returned
      let many = null;
      if (v) {
        let m = ' ' + s.replace(/[^\p{L}0-9/]/gu, ' ') + ' '; const hit = [];
        for (const k of keys) { let at; const kk = k.replace(/[^\p{L}0-9/]/gu, ' '); if (!kk.trim()) continue; while ((at = findWord(m, kk)) >= 0) { hit.push([at, kk.length, idx.get(k)]); m = m.slice(0, at) + '\u0001'.repeat(kk.length) + m.slice(at + kk.length); } }
        hit.sort((a, b) => a[0] - b[0]);
        const parts0 = (x) => x.generic.split(/\s*[/+]\s*/); const list = [], have = new Set();
        hit.forEach(([at, len, x], q) => {
          const pre = s.slice(0, Math.max(0, at - 1)); // m starts with one added space
          if (q && /\b(replac\w*|instead of|in place of|(switched|changed) from|allerg\w*( to)?|intoleran\w*( to)?|formerly|previously|not|no|without|stop\w*|discontinue\w*|avoid\w*|hold\w*)[\s:(]*$/i.test(pre)) return;
          if (parts0(x).every((g) => have.has(g))) return; parts0(x).forEach((g) => have.add(g)); list.push({ ...x, at: Math.max(0, at - 1), len });
        });
        const known = new Set(parts0(v)); if (list.length > 1 && [...have].some((g) => !known.has(g))) many = list;
        else if (list.length === 1 && !v.generic.includes('/') && !v.combo && !have.has(v.generic)) { const { at, len, ...only } = list[0]; v = only; } // "aspirin, allergic to clopidogrel" is aspirin
      }
      if (many) {
        const uq = (f) => [...new Set(many.map(f).filter(Boolean))].join(' + '); parts = [...new Set(many.flatMap((x) => x.generic.split(/\s*[/+]\s*/)))];
        const text = many.map((x, q) => { const from = q ? x.at : 0, to = many[q + 1] ? many[q + 1].at : s.length; const d = RT.parseDose(s.slice(from, to)); return x.generic + (d.dose != null ? ` ${d.dose} ${d.unit}` : ''); }).join('; ');
        v = { generic: many.map((x) => x.generic).join(' + '), cls: uq((x) => x.cls), group: uq((x) => x.group), combo: true, multi: true, list: many.map(({ generic, cls, group }) => ({ generic, cls, group })), text };
      }
      const o = v ? { ...v, matched: true, ...(parts ? { parts } : {}), ...(v.combo || v.generic.includes('/') ? { combo: true } : {}) } : { generic: '', cls: '', group: '', matched: false };
      cache.set(s, o); return o;
    };
    norm.names = names; return norm;
  }
  RT.medNormalizer = medNormalizer;
  // M1, M5: "three times daily", "every 8 hours", "every other day"; the more specific wordings come before "daily"
  const FREQ = [[/\b(q ?4h|every 4 hours)\b/, 6], [/\b(qid|four times (a|per) day|four times daily|4 times (a day|daily)|4 ?x ?(daily|a day)|q ?6h|every 6 hours)\b/, 4], [/\b(tid|three times (a|per) day|three times daily|3 times (a day|daily)|3 ?x ?(daily|a day)|q ?8h|every 8 hours)\b/, 3], [/\b(bid|twice (a|per) day|twice daily|two times (a day|daily)|2 times (a day|daily)|2 ?x ?(daily|a day)|q ?12h|every 12 hours)\b/, 2], [/\b(qod|every other day|alternate days)\b/, 0.5], [/\b(qd|daily|once (a|per) day|once daily|every day|qam|qpm|qhs|at bedtime|nightly|q ?24h|every 24 hours|1 ?x ?(daily|a day))\b/, 1], [/\b(weekly|once a week|q ?week|qwk)\b/, 1 / 7], [/\b(monthly|once a month|q ?month|every 4 weeks|q4w)\b/, 1 / 30]];
  RT.parseDose = (sig) => {
    const s = RT.lc(sig); const m = s.match(/(\d+(?:\.\d+)?)\s*(mg|mcg|µg|ug|g|units?|iu|ml|meq)\b/); const tabs = s.match(/\b(take\s+)?(\d+(?:\.\d+)?|one|two|half|1\/2)\s+(tab|tablet|cap|capsule|pill)s?\b/);
    const range = /\b\d+(?:\.\d+)?\s*(-|to|or)\s*\d+(?:\.\d+)?\s*(tab|tablet|cap|capsule|pill|puff|drop)s?\b/.test(s); // R3: "1-2 tablets" has no single count
    const n = tabs ? ({ one: 1, two: 2, half: 0.5, '1/2': 0.5 }[tabs[2]] ?? +tabs[2]) : 1;
    const f = FREQ.find(([re]) => re.test(s));
    const dose = m ? +m[1] : null, unit = m ? m[2].replace(/µg|ug/, 'mcg').replace(/^units?$|^iu$/, 'units') : '';
    const conc = /\d\s*(mg|mcg|g|units?)\s*\/\s*(\d+(?:\.\d+)?\s*)?ml\b/.test(s);
    return { dose, unit, perDay: f ? f[1] : null, prn: /\bprn\b|as needed/.test(s), range, conc, daily: dose != null && f && !range ? RT.round(dose * n * f[1], 3) : null };
  };
  RT.tool({
    id: 'medsnorm', group: 'clean', name: 'Medication normalizer', icon: 'pill',
    desc: 'Maps brand names to generic names (Eliquis → apixaban), adds drug class and group (DOAC, statin, antiplatelet...), and reads dose, frequency and daily dose from text like "5 mg BID".',
    inputs: [{ key: 'main', label: 'Medication list' }],
    params: [{ key: 'col', label: 'Medication name column', type: 'col', guess: [...DRUGCOL, /description/i], not: NOTDRUG, need: true }, { key: 'sig', label: 'Dose or instructions column (optional)', type: 'col', guess: /sig|dose|instruction|strength|direction/i },
      { key: 'custom', label: 'Your own mappings: name = generic | class | group', type: 'textarea', def: '', help: 'Checked first. Example: ASA 81 = aspirin | Antiplatelet | Antithrombotic (the group is optional; without it the class is used)' }],
    run(I, P) {
      const t = RT.copy(I.main), j = RT.ci(t, P.col), js = RT.ci(t, P.sig), norm = medNormalizer(P.custom);
      const G = [], C = [], Gr = [], D = [], U = [], F = [], DD = [], PR = [], NT = [], DN = []; const un = new Map(); const byGroup = new Map();
      // shared fix H (Tool 12 M4), flag only: text that says the drug is not taken is marked; the drug is still mapped as before
      const NOTTAKEN = /\b(allerg\w*|intoleran\w*|stopped|discontinued|d\/c'?d|held|on hold|not taking|no longer|refused|declined|never took)\b|^\s*no\s+\w/i;
      let blanks = 0, matched = 0, nCombo = 0, nDiff = 0, nRange = 0, nLiquid = 0, nMulti = 0;
      for (const r of t.rows) {
        if (RT.blank(r[j])) blanks++;
        const n = norm(r[j]); G.push(n.generic || ''); C.push(n.cls || ''); Gr.push(n.group || ''); if (n.matched) matched++; if (n.multi) nMulti++; else if (n.combo) nCombo++;
        if (!n.matched && !RT.blank(r[j])) un.set(RT.str(r[j]), (un.get(RT.str(r[j])) || 0) + 1);
        for (const g of n.multi ? new Set(n.list.map((x) => x.group).filter(Boolean)) : n.group ? [n.group] : []) byGroup.set(g, (byGroup.get(g) || 0) + 1);
        // M2: the dose in the instructions comes first; the strength in the name is used only when the instructions give none
        const name = RT.str(r[j]), sig = js >= 0 ? RT.str(r[js]) : '';
        const dn = RT.parseDose(name), ds = RT.parseDose(sig), both = RT.parseDose(`${name} ${sig}`);
        let d = both, note = [];
        if (js >= 0 && ds.dose != null) { d = { ...both, dose: ds.dose, unit: ds.unit, daily: ds.dose != null && both.perDay != null && !both.range ? RT.parseDose(`${sig} ${name.replace(/(\d+(?:\.\d+)?)\s*(mg|mcg|µg|ug|g|units?|iu|ml|meq)\b/gi, '')}`).daily : null };
          if (dn.dose != null && (dn.dose !== ds.dose || dn.unit !== ds.unit)) { note.push(`name says ${dn.dose} ${dn.unit}, instructions say ${ds.dose} ${ds.unit}; instructions used`); if (!n.multi) nDiff++; } }
        if (n.multi) { d = { dose: null, unit: '', perDay: null, daily: null, prn: both.prn }; note = [`${n.list.length} drugs in this cell: ${n.text}. Dose and frequency left blank; split the row to use them`]; }
        else if (both.range) { note.push('dose range (for example 1-2 tablets): no daily dose'); nRange++; }
        if (!n.multi && (d.unit === 'ml' || both.conc)) { note.push('liquid: dose in ml or a concentration, not converted to mg'); nLiquid++; } // M6, question Q2 open
        D.push(d.dose ?? ''); U.push(d.unit); F.push(d.perDay != null ? RT.round(d.perDay, 3) : ''); DD.push(d.daily ?? ''); PR.push(d.prn ? 'Yes' : ''); NT.push(n.matched && NOTTAKEN.test(`${name} ${sig}`) ? 'Check' : ''); DN.push(note.join('; '));
      }
      [['Generic name', G], ['Drug class', C], ['Drug group', Gr], ['Dose', D], ['Dose unit', U], ['Times per day', F], ['Daily dose', DD], ['As needed', PR], ['Possibly not taken', NT], ['Dose note', DN]].forEach(([n, v]) => RT.addCol(t, n, v)); const nNT = NT.filter(Boolean).length;
      // close spellings of listed names, offered as ready-made mapping lines; never used without the user
      const sugg = new Map(); { const keys = norm.names(); let k = 0; for (const raw of un.keys()) { if (++k > 2000) break; const w = RT.lc(raw).replace(/[^\p{L} ]/gu, ' ').split(/\s+/).filter((x) => x.length > 3); let best = 0, hit = null, word = ''; for (const x of w) for (const [n, v] of keys) { if (Math.abs(n.length - x.length) > 2 || n.length < 5) continue; const q = jw(x, n); if (q > best) { best = q; hit = v; word = x; } } if (hit && best >= 0.92) sugg.set(raw, `${word} = ${hit.generic} | ${hit.cls} | ${hit.group}`); } }
      const nDrugs = REF.DRUGS.split('\n').filter((l) => l.trim()).length;
      const nts = [];
      if (nNT) nts.push(RT.note(`${nNT} row${nNT > 1 ? 's mention' : ' mentions'} an allergy, a stop or "no" next to the drug. They are still mapped to the drug; "Possibly not taken" marks them for checking.`));
      if (sugg.size) nts.push(RT.note(`${sugg.size} name${sugg.size > 1 ? 's look' : ' looks'} like a spelling slip. "Not recognised" has a mapping line for each; paste the right ones into "Your own mappings" and run again.`));
      if (nMulti) nts.push(RT.note(`${nMulti} row${nMulti > 1 ? 's name' : ' names'} two or more separate drugs in one cell. All of them are in "Generic name", joined with "+". Dose columns are left blank there, and each drug's dose is in "Dose note".`));
      if (nCombo) nts.push(RT.note(`${nCombo} row${nCombo > 1 ? 's are combinations' : ' is a combination'} of two drugs, kept as one row with both generic names (open choice: one row, or a 0/1 column per drug, not yet decided).`));
      if (nDiff) nts.push(RT.note(`${nDiff} row${nDiff > 1 ? 's give' : ' gives'} a different dose in the name and the instructions. The instructions were used; see "Dose note".`));
      if (nRange) nts.push(RT.note(`${nRange} row${nRange > 1 ? 's give' : ' gives'} a dose range, so no daily dose was worked out.`));
      if (nLiquid) nts.push(RT.note(`${nLiquid} row${nLiquid > 1 ? 's are' : ' is'} liquid doses (ml or a concentration). Their daily dose is in ml, not mg, so don't add them to mg doses (open choice, not yet decided).`));
      nts.push(RT.note(`The built-in list has ${nDrugs} drugs common in neurology and vascular research, not a full formulary. Add others as your own mappings.`));
      return { table: t, extras: un.size ? [{ name: 'Not recognised', table: RT.table(['Medication text', 'Rows', 'Close spelling (paste into "Your own mappings" if right)'], [...un].sort((a, b) => b[1] - a[1]).map(([x, n]) => [x, n, sugg.get(x) || ''])) }] : [],
        report: [RT.tiles([[matched, 'rows recognised'], [un.size, 'names not recognised'], [blanks, 'blank rows']]), RT.bars('Rows per drug group', [...byGroup].sort((a, b) => b[1] - a[1])), ...nts] };
    },
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = RT;
})(typeof window !== 'undefined' ? window : globalThis);
