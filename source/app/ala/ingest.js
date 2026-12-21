/* ALA ingest: workbooks -> sources (one per sheet) -> column mapping -> reports with provenance.
   Report text is kept exactly as read (never trimmed or changed). Every report keeps its file, its file's SHA-256,
   its sheet and its spreadsheet row number. MRNs follow TAL's rule (RT.mrn: trimmed, leading zeros and case kept,
   a trailing ".0" on digits dropped, never rounded). Text dates whose day/month order is unclear stop and ask,
   one answer per sheet column (TAL's "stop, ask, save the answer" rule), and the answer is named on each report. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const RT = root.RT || (isNode ? require('../core.js') : null);
  const E = root.LabEngine || (RT && RT.E) || (isNode ? require('../engine.js') : null);
  const SCH = ALA.schema || (isNode ? require('./schema.js') : null);
  if (isNode && !(root.SGS && root.SGS.util && root.SGS.util.sha256)) { require('../sgs/src/sgs.js'); require('../sgs/src/util/sha256.js'); }
  const sha256 = (s) => root.SGS.util.sha256(String(s));
  const DAY = 86400000;
  const blank = (v) => v == null || (typeof v === 'string' && v.trim() === '');
  const pad = (n) => String(n).padStart(2, '0');

  /* ---------- workbooks to sources ---------- */
  // book: { order: [sheet names], sheets: { name: { rows: [[cells]], offset } } } as TalRead.readFile gives it (mode 'iso').
  // file: { name, size, sha256 } (sha256 of the file's bytes, worked out by the caller). Rows keep their spreadsheet row number.
  // A sheet with no header row: the row TAL would take as the header holds a value that looks like data
  // (a number, a date, or a long text), so taking it as the header would lose a report.
  const DIGITS = /^\s*[-+]?\d+([.,]\d+)?\s*$/;
  function looksLikeData(c) {
    if (blank(c)) return false;
    if (typeof c === 'number') return true;
    const s = String(c);
    if (s.length >= 80 || DIGITS.test(s)) return true;
    return /\d/.test(s) && (E.parseDate(s.trim(), 'mdy') != null || E.parseDate(s.trim(), 'dmy') != null);
  }
  function sourcesFromBook(book, file) {
    const out = [];
    for (const sheet of book.order) {
      const sh = book.sheets[sheet]; if (!sh) continue;
      const aoa = sh.rows || [], offset = sh.offset || 0;
      let last = aoa.length - 1; while (last >= 0 && !(aoa[last] || []).some((c) => !blank(c))) last--;
      if (last < 0) continue;
      let h = E.guessHeaderRow(aoa.slice(0, last + 1));
      const headerless = (aoa[h] || []).some(looksLikeData);
      const cols = [];
      if (headerless) {
        let width = 0; for (let i = 0; i <= last; i++) width = Math.max(width, (aoa[i] || []).length);
        for (let j = 0; j < width; j++) cols.push(`Column ${j + 1}`);
        h = -1;
      } else (aoa[h] || []).forEach((c, j) => cols.push(RT.uniq(blank(c) ? `Column ${j + 1}` : String(c).trim(), cols)));
      if (!cols.length) continue;
      const rows = []; let blankRows = 0;
      for (let i = h + 1; i <= last; i++) {
        const r = aoa[i] || [];
        if (!r.some((c) => !blank(c))) { blankRows++; continue; }
        const cells = new Array(cols.length); for (let j = 0; j < cols.length; j++) cells[j] = r[j] === undefined ? null : r[j];
        rows.push({ excelRow: offset + i + 1, cells });
      }
      const contentHash = sha256(JSON.stringify([cols, rows.map((r) => r.cells)]));
      // with no file fingerprint, the sheet's content tells apart two files that share a name and size
      const basis = (file.sha256 || `name:${file.name}:${file.size || ''}:${contentHash}`) + '|' + sheet;
      out.push({
        sourceId: 'S' + sha256(basis).slice(0, 10), fileName: file.name, fileSize: file.size || null, fileSha256: file.sha256 || null,
        sheet, label: book.order.length > 1 ? `${file.name} · ${sheet}` : file.name, headerRow: headerless ? null : offset + h + 1, headerless, cols, rows, blankRows,
        encoding: book.encoding || null, contentHash,
      });
    }
    return out;
  }

  /* ---------- column mapping ---------- */
  const NAME_GUESS = {
    mrn: { re: [/^\s*mrn\s*$/i, /(^|[^a-z])mrn([^a-z]|$)/i, /medical\s*record/i, /clinic\s*(no|num|number)\b/i, /patient\s*(id|number|no)\b/i, /^\s*id\s*$/i], not: /date|dob|birth/i },
    date: { re: [/(exam|study|scan|imaging|service|procedure)\s*date|date\s*of\s*(exam|study|scan|service|procedure)/i, /^\s*date\s*$/i, /date/i], not: /birth|\bdob\b|sign|dictat|transcri|final/i },
    report: { re: [/^\s*report\s*$/i, /report\s*text|full\s*report|narrative|report\s*body/i, /\breport\b|impression|findings|\btext\b/i], not: /date|\bid\b|status|type|number|\bno\b/i },
    modality: { re: [/^\s*modality\s*$/i, /modality|exam\s*(type|name|desc)|study\s*(type|name|desc)|procedure\s*(type|name|desc)/i], not: /date/i },
  };
  function guessMapping(cols, rows) {
    const m = { mrn: '', date: '', report: '', modality: '' }; const taken = new Set();
    for (const k of ['mrn', 'date', 'report', 'modality']) {
      const g = NAME_GUESS[k]; outer: for (const re of g.re) for (const c of cols) if (!taken.has(c) && re.test(c) && !g.not.test(c)) { m[k] = c; taken.add(c); break outer; }
    }
    // no report-like name: the column with the longest text on average, if it reads like prose
    if (!m.report && rows && rows.length) {
      let best = '', bestLen = 0;
      cols.forEach((c, j) => { if (taken.has(c)) return; let n = 0, len = 0; for (const r of rows.slice(0, 200)) { const v = r.cells[j]; if (typeof v === 'string' && v.trim()) { n++; len += v.length; } } const avg = n ? len / n : 0; if (avg > bestLen) { bestLen = avg; best = c; } });
      if (bestLen >= 80) m.report = best;
    }
    return m;
  }
  function preview(src, mapping, n) {
    const idx = (k) => (mapping[k] ? src.cols.indexOf(mapping[k]) : -1);
    const j = { mrn: idx('mrn'), date: idx('date'), report: idx('report'), modality: idx('modality') };
    return src.rows.slice(0, n || 5).map((r) => ({ excelRow: r.excelRow, mrn: j.mrn >= 0 ? r.cells[j.mrn] : null, date: j.date >= 0 ? r.cells[j.date] : null, report: j.report >= 0 ? r.cells[j.report] : null, modality: j.modality >= 0 ? r.cells[j.modality] : null }));
  }

  /* ---------- dates ---------- */
  const SLASH_D = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/;
  const isoDay = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  const hhmm = (ms) => { const d = new Date(ms); return ms % DAY ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : ''; };
  const dateKey = (sourceId, col) => `${sourceId}|${col}`;
  // Looks at one date column and decides its day/month order, or says it must be asked.
  function planDateColumn(src, col, opts) {
    const j = src.cols.indexOf(col); const o = opts || {};
    let dmy = 0, mdy = 0, amb = 0, example = '', anySlash = false;
    for (const r of src.rows) {
      const v = r.cells[j]; if (typeof v !== 'string') continue; const m = SLASH_D.exec(v.trim()); if (!m) continue;
      anySlash = true; const a = +m[1], b = +m[2]; if (a === b) continue;
      if (a > 12 && b <= 12) dmy++; else if (b > 12 && a <= 12) mdy++; else if (a <= 12 && b <= 12) { amb++; if (!example) example = v.trim(); }
    }
    const key = dateKey(src.sourceId, col); const ans = (o.dateAnswers || {})[key];
    const plan = { key, sourceId: src.sourceId, sourceLabel: src.label, column: col, counts: { dmy, mdy, amb }, order: null, how: '' };
    if (o.dateOrder === 'dmy' || o.dateOrder === 'mdy') { plan.order = o.dateOrder; plan.how = 'date setting'; }
    else if (ans === 'dmy' || ans === 'mdy') { plan.order = ans; plan.how = 'your answer for this column'; }
    else if (!anySlash || (!dmy && !mdy && !amb)) { plan.order = 'mdy'; plan.how = 'no day/month dates in this column'; }
    else if (dmy && !mdy) { plan.order = 'dmy'; plan.how = 'found from the values (a day over 12 comes first)'; }
    else if (mdy && !dmy) { plan.order = 'mdy'; plan.how = 'found from the values (a day over 12 comes second)'; }
    if (!plan.order) {
      if (!example) { for (const r of src.rows) { const v = r.cells[j]; if (typeof v === 'string' && SLASH_D.test(v.trim())) { example = v.trim(); break; } } }
      plan.example = example; plan.asDmy = fmt(E.parseDate(example, 'dmy')); plan.asMdy = fmt(E.parseDate(example, 'mdy'));
      plan.mixed = !!(dmy && mdy);
    }
    return plan;
  }
  const fmt = (ms) => (ms == null ? '' : isoDay(ms) + (hhmm(ms) ? ' ' + hhmm(ms) : ''));
  // One cell -> { state, ms, date, time, flags }. order is the column's day/month order.
  function readDate(v, order, today) {
    const flags = [];
    if (v == null || (typeof v === 'string' && !v.trim())) return { state: 'missing', ms: null, date: '', time: '', flags };
    let ms = null;
    if (v instanceof Date) ms = isNaN(v) ? null : Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes());
    else if (typeof v === 'number' || (typeof v === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(v))) {
      const n = +v; if (n > 20000 && n < 80000) { ms = Math.round((n - 25569) * DAY); flags.push('date_serial'); }
    } else {
      const s = String(v).trim(); ms = E.parseDate(s, order);
      const m = SLASH_D.exec(s);
      if (ms == null && m && E.parseDate(s, order === 'dmy' ? 'mdy' : 'dmy') != null) flags.push('date_misfit');
      if ((m && m[3].length === 2) || (!m && /^\d{1,2}[-\s][a-z]{3}[a-z]*\.?[-\s,]+\d{2}\b(?!\d)/i.test(s))) flags.push('date_two_digit_year');
    }
    if (ms == null) return { state: 'unreadable', ms: null, date: '', time: '', flags: flags.filter((f) => f === 'date_misfit').concat('date_unreadable') };
    const y = new Date(ms).getUTCFullYear();
    if (today != null && ms >= Math.floor(today / DAY) * DAY + DAY) flags.push('date_future');
    if (y < 1970) flags.push('date_early');
    return { state: 'ok', ms, date: isoDay(ms), time: hhmm(ms), flags };
  }

  /* ---------- MRN ---------- */
  function readMrn(v) {
    const flags = [];
    if (blank(v)) return { state: 'missing', mrn: '', flags: ['mrn_missing'] };
    if (typeof v === 'number') {
      if (!isFinite(v) || !Number.isInteger(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER) return { state: 'suspect', mrn: '', flags: ['mrn_scientific'] };
      flags.push('mrn_number_cell');
    } else if (typeof v === 'string' && /^\s*[-+]?\d+(\.\d+)?e[-+]?\d+\s*$/i.test(v)) return { state: 'suspect', mrn: '', flags: ['mrn_scientific'] };
    const mrn = RT.mrn(v);
    if (!mrn) return { state: 'missing', mrn: '', flags: ['mrn_missing'] };
    if (typeof v === 'string' && v.trim() !== mrn) flags.push('mrn_trailing_zero'); // "12345.0" became "12345
    if (/[^A-Za-z0-9]/.test(mrn)) flags.push('mrn_unusual');
    return { state: 'ok', mrn, flags };
  }

  /* ---------- modality ---------- */
  // Column values: a value naming exactly one of CTA, MRA, DSA gives that modality; any other filled value gives Other.
  // fixes audit FA-9: "CT HEAD ANGIOGRAM", "CT BRAIN ANGIOGRAPHY", "MR HEAD ANGIOGRAPHY": body-region words may stand between CT/MR and ANGIO
  const REGION = '(?:(?:HEAD|BRAIN|NECK|CEREBRAL|INTRACRANIAL|CRANIAL|CIRCLE\\s+OF\\s+WILLIS|COW|AND|&|\\/|W\\/?O?|WITH(?:OUT)?|CONTRAST|IV)\\s*[-,\\/]?\\s*){0,5}';
  const CT_ANGIO = new RegExp('\\bCT\\s*-?\\s*' + REGION + 'ANGIO\\w*|COMPUTED\\s+TOMOGRAPH\\w*\\s+' + REGION + 'ANGIO\\w*', 'gi');
  const MR_ANGIO = new RegExp('\\bMRI?\\s*-?\\s*' + REGION + 'ANGIO\\w*|MAGNETIC\\s+RESONANCE\\s+' + REGION + 'ANGIO\\w*', 'gi');
  const COL_RE = {
    CTA: { test: (s) => /\bCTA\b/i.test(s) || new RegExp(CT_ANGIO.source, 'i').test(s) },
    MRA: { test: (s) => /\bMRA\b|\bTOF\b|TIME[-\s]OF[-\s]FLIGHT/i.test(s) || new RegExp(MR_ANGIO.source, 'i').test(s) },
    DSA: /\bDSA\b|DIGITAL\s+SUBTRACTION|CATHETER\s+ANGIO|CEREBRAL\s+ANGIO|\bANGIOGRAM\b|\bANGIOGRAPHY\b/i,
  };
  // fixes audit FA-10: next to a CTA or MRA name, a bare "angiography" word ("CTA HEAD (ANGIOGRAPHY)", "MRA HEAD (TIME-OF-FLIGHT
  // ANGIOGRAPHY)") describes that exam; only a catheter-angiography name (DSA, digital subtraction, catheter, conventional,
  // cerebral or diagnostic angiogram) is a second kind
  const DSA_NAMED = /\bDSA\b|DIGITAL\s+SUBTRACTION|CATHETER|CONVENTIONAL\s+ANGIO|CEREBRAL\s+ANGIO|DIAGNOSTIC\s+ANGIO|\b(?:4|four)[-\s]?VESSEL\s+ANGIO/i;
  // fix2 audit A N-8: "CT HEAD AND CEREBRAL ANGIOGRAM", "MRI BRAIN AND CEREBRAL ANGIOGRAPHY" name two exams joined by "and"
  const TWO_EXAMS = /(?:\bAND\b|&|\/|\+)\s*(?:CEREBRAL|CATHETER|CONVENTIONAL|DIAGNOSTIC|DIGITAL)\b/i;
  // a plain CT or MRI "without contrast" joined to an angiogram names two exams too (fix2 audit A N-8)
  const TWO_EXAMS_PLAIN = /\b(?:WITHOUT\s+CONTRAST|W\/?O\s+CONTRAST|NON-?\s?CONTRAST|NONCON)\s*(?:\bAND\b|&|\/|\+)\s*ANGIO/i;
  function modalityFromColumn(v) {
    const s = String(v).trim(); const hits = [];
    { const found = (s.match(new RegExp(CT_ANGIO.source, 'gi')) || []).concat(s.match(new RegExp(MR_ANGIO.source, 'gi')) || []);
      if (found.some((w) => TWO_EXAMS.test(w)) || TWO_EXAMS_PLAIN.test(s)) return { modality: 'Unknown', flags: ['modality_conflict_text'] }; }
    if (COL_RE.CTA.test(s)) hits.push('CTA');
    if (COL_RE.MRA.test(s)) hits.push('MRA');
    // "CT angiography" names CTA, not DSA: the catheter-angiography test runs on the value with the CT and MR
    // angiography phrases taken out, so "CTA + DSA" or "CTA head and cerebral angiogram" names two kinds (Phase 7 A10)
    const rest = s.replace(new RegExp(CT_ANGIO.source, 'gi'), ' ').replace(new RegExp(MR_ANGIO.source, 'gi'), ' ');
    if (hits.length ? DSA_NAMED.test(rest) : COL_RE.DSA.test(rest)) hits.push('DSA');
    // a plain CT or MRI joined to a catheter angiogram ("CT HEAD / DIAGNOSTIC CEREBRAL ANGIOGRAM") is two exams (fix2 audit A N-8)
    if (hits.length === 1 && hits[0] === 'DSA' && /\b(?:CT|MRI|MR)\b[^]*?(?:\bAND\b|&|\/|\+)/i.test(s)) return { modality: 'Unknown', flags: ['modality_conflict_text'] };
    if (hits.length === 1) return { modality: hits[0], flags: [] };
    if (hits.length > 1) return { modality: 'Unknown', flags: ['modality_conflict_text'] };
    return { modality: 'Other', flags: ['modality_other'] };
  }
  // Report text: a modality is inferred only when names of exactly one modality appear anywhere in the text.
  // "Angiogram" alone counts as DSA only where it is not part of a CT or MR angiography phrase.
  const TEXT_RE = {
    CTA: /\bCTA\b|\bCT\s*-?\s*angio(?:gra(?:m|phy|phic))?\b|\bcomputed\s+tomograph\w*\s+angiogra\w*/gi,
    MRA: /\bMRA\b|\bMR\s*-?\s*angio(?:gra(?:m|phy|phic))?\b|\bmagnetic\s+resonance\s+angiogra\w*|\btime[-\s]of[-\s]flight\b/gi,
    DSA: /\bDSA\b|\bdigital\s+subtraction\s+angiogra\w*|\bcatheter(?:\s+|-)(?:based\s+)?angiogra\w*|\b(?:cerebral\s+)?angiogra(?:m|phy)\b/gi,
  };
  // Phase 7 A6: words in the COMPARISON, HISTORY or INDICATION part, or right after "compared with", "prior" or
  // "previous", name an earlier exam, not this one, so they are blanked out before the modality is inferred.
  const HEAD = /\b(?:EXAM(?:INATION)?|PROCEDURE|STUDY|TECHNIQUE|findings?|IMPRESSIONS?|CONCLUSIONS?|RESULTS?|REPORT|COMPARISONS?|PRIOR\s+(?:STUDIES|STUDY|EXAMS?|IMAGING)|(?:CLINICAL\s+)?HISTORY|INDICATIONS?|REASON\s+FOR\s+(?:EXAM|STUDY)|RECOMMENDATIONS?|ADDENDUM)\s*:/gi;
  const EARLIER_HEAD = /^(?:COMPARISONS?|PRIOR\s|(?:CLINICAL\s+)?HISTORY|INDICATIONS?|REASON\s+FOR)/i;
  function maskEarlier(text) {
    const heads = []; HEAD.lastIndex = 0; let h; while ((h = HEAD.exec(text))) heads.push({ s: h.index, w: h[0] });
    let out = text;
    heads.forEach((x, i) => { if (!EARLIER_HEAD.test(x.w)) return; const nl = text.indexOf('\n', x.s); const b = Math.min(i + 1 < heads.length ? heads[i + 1].s : text.length, nl < 0 ? text.length : nl); out = out.slice(0, x.s) + ' '.repeat(b - x.s) + out.slice(b); });
    return out;
  }
  const EARLIER_BEFORE = /\b(?:compar\w*|prior|previous|previously|earlier|outside|old)\b[^.\n;:]{0,40}$/i;
  function modalityFromText(text) {
    if (typeof text !== 'string' || !text) return { modality: 'Unknown', flags: ['modality_unknown'], evidence: null };
    text = maskEarlier(text);
    const found = {}; const spans = [];
    const earlier = (i) => EARLIER_BEFORE.test(text.slice(Math.max(0, i - 60), i));
    for (const k of ['CTA', 'MRA']) { TEXT_RE[k].lastIndex = 0; let m; while ((m = TEXT_RE[k].exec(text))) { if (earlier(m.index)) { spans.push([m.index, m.index + m[0].length]); continue; } (found[k] = found[k] || []).push({ start: m.index, end: m.index + m[0].length, text: m[0] }); spans.push([m.index, m.index + m[0].length]); } }
    TEXT_RE.DSA.lastIndex = 0; let m;
    while ((m = TEXT_RE.DSA.exec(text))) { const s = m.index, e = s + m[0].length; if (spans.some(([a, b]) => s < b && e > a) || earlier(s)) continue; (found.DSA = found.DSA || []).push({ start: s, end: e, text: m[0] }); }
    const kinds = Object.keys(found);
    if (kinds.length === 1) return { modality: kinds[0], flags: [], evidence: found[kinds[0]][0] };
    if (kinds.length > 1) return { modality: 'Unknown', flags: ['modality_conflict_text'], evidence: null, named: kinds };
    return { modality: 'Unknown', flags: ['modality_unknown'], evidence: null };
  }

  /* ---------- sources + mappings -> reports ---------- */
  // opts: { mappings: {sourceId: mapping}, include: {sourceId: bool}, dateOrder: 'auto'|'dmy'|'mdy', dateAnswers: {key: 'dmy'|'mdy'}, today: ms }
  // Returns { ok:false, problems } for invalid mappings, { ok:false, asks } when a date column needs its order, or { ok:true, reports, plans }.
  function buildReports(sources, opts) {
    const o = opts || {}; const problems = [], asks = [], plans = {};
    const used = sources.filter((s) => (o.include ? o.include[s.sourceId] !== false : true));
    if (!used.length) return { ok: false, problems: ['Choose at least one sheet to use.'] };
    for (const s of used) { const p = SCH.checkMapping(s.cols, (o.mappings || {})[s.sourceId]); p.forEach((x) => problems.push(`${s.label}: ${x}`)); }
    if (problems.length) return { ok: false, problems };
    for (const s of used) { const p = planDateColumn(s, o.mappings[s.sourceId].date, o); plans[s.sourceId] = p; if (!p.order) asks.push(p); }
    if (asks.length) return { ok: false, asks };
    const today = o.today != null ? o.today : Date.now();
    const reports = []; let order = 0;
    used.forEach((s, sIdx) => {
      const mp = o.mappings[s.sourceId]; const J = (k) => (mp[k] ? s.cols.indexOf(mp[k]) : -1);
      const jm = J('mrn'), jd = J('date'), jr = J('report'), jx = J('modality'); const plan = plans[s.sourceId];
      for (const row of s.rows) {
        const c = row.cells; const warnings = [];
        const M = readMrn(c[jm]); warnings.push(...M.flags);
        const D = readDate(c[jd], plan.order, today); warnings.push(...D.flags);
        if (D.state === 'missing') warnings.push('date_missing');
        const raw = c[jr]; const text = raw == null ? '' : typeof raw === 'string' ? raw : String(raw);
        const textState = text.trim() ? 'ok' : 'missing';
        if (textState === 'missing') warnings.push('text_missing');
        else { if (text.trim().length < 20) warnings.push('text_short'); if (text.length === 32767) warnings.push('text_excel_limit'); }
        let X;
        const mraw = jx >= 0 ? c[jx] : null;
        if (jx >= 0 && !blank(mraw)) X = Object.assign(modalityFromColumn(mraw), { source: 'column', evidence: null });
        else { X = modalityFromText(textState === 'ok' ? text : ''); X.source = X.modality === 'Unknown' ? 'none' : 'inferred'; }
        warnings.push(...X.flags);
        reports.push({
          reportId: 'R' + sha256((s.fileSha256 || s.sourceId) + '|' + s.sheet + '|' + row.excelRow).slice(0, 12),
          sourceId: s.sourceId, sourceIndex: sIdx, sourceLabel: s.label, fileName: s.fileName, fileSha256: s.fileSha256, sheet: s.sheet, excelRow: row.excelRow, loadOrder: order++,
          mrnRaw: c[jm] == null ? '' : c[jm], mrn: M.mrn, mrnState: M.state,
          dateRaw: c[jd] == null ? '' : c[jd], dateMs: D.ms, date: D.date, time: D.time, dateState: D.state, dateOrder: plan.order, dateHow: plan.how,
          modalityRaw: mraw == null ? '' : mraw, modality: X.modality, modalitySource: X.source, modalityEvidence: X.evidence || null,
          text, textState, textLength: text.length, textSha256: textState === 'ok' ? sha256(text) : '',
          duplicateOf: null, dupKind: null, related: [], warnings: [...new Set(warnings)],
        });
      }
    });
    return { ok: true, reports, plans };
  }

  const api = { sourcesFromBook, guessMapping, preview, planDateColumn, readDate, readMrn, modalityFromColumn, modalityFromText, buildReports, dateKey, isoDay };
  ALA.ingest = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
