/* TAL core: tables, dates, files, tool registry and the pipeline runner.
   A table is { cols: [names], rows: [[values]] }. Every tool takes tables in and gives a table out,
   so it can run alone or as a step in a pipeline. Nothing here sends or stores data. */
(function (root) {
  const E = root.LabEngine || (typeof require !== 'undefined' ? require('./engine.js') : null);
  const RT = { tools: [], byId: {}, E };
  const DAY = 86400000;
  RT.DAY = DAY;
  RT.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  RT.round = (x, d = 2) => (x == null || !isFinite(x) ? x : Math.round(x * 10 ** d) / 10 ** d);
  RT.blank = (v) => v == null || (typeof v === 'string' && v.trim() === '');
  RT.str = (v) => (v == null ? '' : typeof v === 'object' && 'd' in v ? RT.iso(v.d, v.t) : String(v));
  RT.lc = (v) => RT.str(v).trim().toLowerCase();
  RT.table = (cols, rows) => ({ cols: cols.map(String), rows: rows || [] });
  RT.ci = (t, name) => { if (name == null || name === '') return -1; const n = String(name).trim().toLowerCase(); return t.cols.findIndex((c) => String(c).trim().toLowerCase() === n); };
  RT.col = (t, name) => { const i = RT.ci(t, name); if (i < 0) throw new Error(`Column "${name}" is not in the table.`); return i; };
  RT.copy = (t) => ({ cols: [...t.cols], rows: t.rows.map((r) => [...r]) });
  RT.uniq = (name, taken) => { let n = name, i = 2; const has = (x) => taken.some((c) => String(c).toLowerCase() === x.toLowerCase()); while (has(n)) n = `${name} (${i++})`; return n; };
  RT.addCol = (t, name, vals) => { const n = RT.uniq(name, t.cols); t.cols.push(n); t.rows.forEach((r, i) => { r[t.cols.length - 1] = vals[i]; }); return n; };
  RT.num = (v) => {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v == null) return null;
    const s = String(v).trim().replace(/,(?=\d{3}\b)/g, '');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
    return +s;
  };
  RT.dateOrder = 'auto';
  RT.date = (v) => {
    if (v == null || v === '') return null;
    if (typeof v === 'object' && 'd' in v) return v.d;
    if (v instanceof Date) return isNaN(v) ? null : Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes());
    if (typeof v === 'number') return v > 1 && v < 110000 ? E.serialToMs(v) : null;
    return E.parseDate(v, RT.dateOrder);
  };
  RT.iso = (ms, withTime) => (ms == null ? '' : E.fmtDate(ms, withTime && ms % DAY !== 0));
  RT.dayOf = (ms) => Math.floor(ms / DAY) * DAY;
  RT.days = (a, b) => Math.round((RT.dayOf(b) - RT.dayOf(a)) / DAY);
  // Patient IDs (shared fix A, Dec 2026; same rule as Sheet merger): trimmed only; leading zeros kept ("00123" is not "123");
  // letter case kept; numbers never rounded; a trailing ".0" on an all-digit text ID is dropped. Blank gives ''. Tools never match ''.
  RT.mrn = (v) => { if (v == null) return ''; if (typeof v === 'number') return isFinite(v) ? String(v) : ''; return RT.str(v).trim().replace(/^(\d+)\.0+$/, '$1'); };
  RT.truthy = (v) => {
    if (v == null) return null; if (typeof v === 'boolean') return v; if (typeof v === 'number') return v !== 0;
    const s = String(v).trim().toLowerCase(); if (!s) return null;
    if (/^(y|yes|true|t|1|present|positive|pos|\+)$/.test(s)) return true;
    if (/^(n|no|false|f|0|absent|negative|neg|-|none)$/.test(s)) return false;
    return null;
  };
  RT.groupBy = (list, keyf) => { const m = new Map(); for (const r of list) { const k = keyf(r); (m.get(k) || m.set(k, []).get(k)).push(r); } return m; };
  RT.lines = (s) => String(s || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  // re may be one pattern or a list tried in order (shared fix C: a specific name is preferred to a column that only contains a word)
  RT.guessCol = (cols, re, not) => { for (const r of Array.isArray(re) ? re : [re]) for (const c of cols) if (r.test(String(c)) && !(not && not.test(String(c)))) return c; return ''; };
  // shared fix E (Dec 2026): a cell counts as a date when TAL's date reader can read it (ISO, US or day-first text, month names,
  // date-times, Excel dates). Plain numbers and digit-only text are never counted, so IDs and values are not taken for dates.
  RT.dateText = (v) => { if (v == null) return false; if (typeof v === 'object') return v instanceof Date ? !isNaN(v) : 'd' in v; if (typeof v !== 'string') return false; const s = v.trim(); if (!/\D/.test(s) || /^[-+]?\d*\.?\d+$/.test(s)) return false; return RT.date(s) != null; };
  RT.isDateCol = (t, j, share = 0.8) => { let n = 0, d = 0; for (const r of t.rows) { const v = r[j]; if (RT.blank(v)) continue; if (++n > 200) { n--; break; } if (RT.dateText(v)) d++; } return n > 0 && d / n >= share; };
  RT.hasTime = (v) => (v && typeof v === 'object' && 'd' in v ? !!v.t : /\d{1,2}:\d{2}/.test(RT.str(v)));
  // shared fix G: values that differ only in case, spacing or punctuation, and one-letter values that are the start of exactly one other value
  RT.variants = (values) => {
    const ds = [...new Set(values.filter((v) => !RT.blank(v)).map((v) => RT.str(v).trim()))]; const key = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const g = RT.groupBy(ds, key); const out = [...g.values()].filter((l) => l.length > 1);
    const used = new Set(out.flat());
    for (const x of ds) if (/^[a-z]$/i.test(x) && !used.has(x)) { const m = ds.filter((y) => y.length > 1 && key(y).startsWith(x.toLowerCase()) && !used.has(y)); const k = new Set(m.map(key)); if (k.size === 1) { out.push([x, ...m]); used.add(x); m.forEach((y) => used.add(y)); } }
    return out;
  };
  RT.variantNote = (label, groups) => (groups.length ? `${label}: possible spelling or case variants are kept as separate values: ${groups.slice(0, 6).map((l) => l.map((x) => `"${x}"`).join(' / ')).join('; ')}${groups.length > 6 ? `; and ${groups.length - 6} more` : ''}. Category harmonizer can merge them if they mean the same.` : '');
  // shared fix F: a column that is mostly numbers but holds some text ("90+"); gives the text values and their counts, or null
  RT.textInNumbers = (values, share = 0.8) => { const nb = values.filter((v) => !RT.blank(v)); if (nb.length < 3) return null; const bad = nb.filter((v) => RT.num(v) == null); if (!bad.length || (nb.length - bad.length) / nb.length < share) return null; const m = new Map(); bad.forEach((v) => { const k = RT.str(v).trim(); m.set(k, (m.get(k) || 0) + 1); }); return [...m]; };
  RT.listCounts = (pairs, max = 5) => pairs.slice(0, max).map(([k, n]) => `"${k}"${n > 1 ? ` (${n} rows)` : ''}`).join(', ') + (pairs.length > max ? `, and ${pairs.length - max} more` : '');
  RT.distinct = (t, j) => { const m = new Map(); for (const r of t.rows) { const k = RT.str(r[j]).trim(); m.set(k, (m.get(k) || 0) + 1); } return m; };

  /* ---------- reading files into tables ---------- */
  function aoaToTable(aoa) {
    while (aoa.length && !(aoa[aoa.length - 1] || []).some((c) => !RT.blank(c))) aoa.pop();
    const h = E.guessHeaderRow(aoa);
    const cols = (aoa[h] || []).map((c, j) => (RT.blank(c) ? `Column ${j + 1}` : String(c).trim()));
    const fixed = []; cols.forEach((c) => fixed.push(RT.uniq(c, fixed)));
    const n = fixed.length, rows = [];
    for (let i = h + 1; i < aoa.length; i++) {
      const r = aoa[i]; aoa[i] = null;
      if (!r || !r.some((c) => !RT.blank(c))) continue;
      const o = r.length === n ? r : r.slice(0, n);
      while (o.length < n) o.push(null);
      for (let j = 0; j < n; j++) { const v = o[j]; if (typeof v === 'string') o[j] = v.trim(); else if (v === undefined) o[j] = null; }
      rows.push(o);
    }
    return { cols: fixed, rows };
  }
  RT.aoaToTable = aoaToTable;
  // opts.onProgress({stage, pct}) is called while a big file is read
  RT.readFile = async (file, opts) => {
    if (!root.TalRead) throw new Error('The spreadsheet reader did not load. Reload the page.');
    const book = await root.TalRead.readFile(file, { mode: 'iso', onProgress: opts && opts.onProgress });
    const base = String(file.name || 'file').replace(/\.[^.]+$/, '');
    const out = [];
    for (const n of book.order) { const t = aoaToTable(book.sheets[n].rows); book.sheets[n] = null; if (t.cols.length) out.push({ name: book.order.length > 1 ? `${base} · ${n}` : base, ...t }); }
    return out;
  };
  // changes the rows in place (no second copy); callers pass tables made just for this
  RT.fromAoa = (aoa) => { const rows = aoa.slice(1); for (const r of rows) for (let j = 0; j < r.length; j++) { const v = r[j]; if (v && typeof v === 'object' && 'd' in v) r[j] = RT.iso(v.d, v.t); } return { cols: aoa[0].map(String), rows }; };

  /* ---------- saving ---------- */
  const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/;
  const isoCell = (v) => { if (typeof v === 'string' && v.length >= 10 && v.length <= 16) { const m = ISO_RE.exec(v); if (m) return { d: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)), t: !!m[4] }; } return v; };
  // no copy of the rows: date text is turned into Excel dates while the file is written
  RT.toSheet = (name, t) => ({ name: String(name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet', head: t.cols, rows: t.rows, conv: isoCell, meta: { freezeCols: 1 } });
  RT.toXlsx = async (named, opts) => { const seen = []; return root.XlsxW.build(named.map(({ name, table }) => { const s = RT.toSheet(name, table); s.name = RT.uniq(s.name, seen).slice(0, 31); seen.push(s.name); return s; }), opts); };
  RT.toCsv = (t) => { const q = (v) => { const s = RT.str(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; return '﻿' + [t.cols, ...t.rows].map((r) => r.map(q).join(',')).join('\r\n'); };
  RT.save = async (filename, data, mime) => {
    const inClaude = !!(root.claude && root.claude.use);
    if (inClaude) {
      let dl = null; try { dl = await root.claude.use('downloads'); } catch (e) { dl = null; }
      if (!dl) return { ok: false, msg: 'Saving files is not available in this view. Open this page on claude.ai in a browser on your computer, or use the offline copy.' };
      try { await dl.save({ filename, data: typeof data === 'string' ? new TextEncoder().encode(data) : data }); return { ok: true, msg: `Saved ${filename}.` }; }
      catch (e) { return { ok: false, msg: e && e.code === 'declined' ? 'Save cancelled.' : `The file was not saved${e && e.code ? ` (${e.code})` : ''}.` }; }
    }
    const url = URL.createObjectURL(new Blob([data], { type: mime || 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { ok: true, msg: `Saved ${filename} to your Downloads folder.` };
  };

  /* ---------- tool registry ---------- */
  RT.GROUPS = [
    { id: 'lab', name: 'Lab data', color: 'blue' },
    { id: 'combine', name: 'Combine and compare', color: 'indigo' },
    { id: 'cohort', name: 'Cohort and follow-up', color: 'purple' },
    { id: 'clean', name: 'Clean and recode', color: 'teal' },
    { id: 'clinical', name: 'Clinical variables', color: 'pink' },
    { id: 'analysis', name: 'Analysis', color: 'orange' },
    { id: 'setup', name: 'Setup and export', color: 'green' },
    { id: 'writing', name: 'Writing', color: 'yellow' },
    { id: 'figures', name: 'Figures', color: 'red' },
  ];
  RT.tool = (def) => { def.params = def.params || []; def.inputs = def.inputs || []; def.pipe = def.pipe !== false && def.inputs.some((i) => i.key === 'main'); RT.tools.push(def); RT.byId[def.id] = def; return def; };

  // fill defaults and guess empty column choices from the input tables
  RT.resolve = (tool, params, inputs) => {
    const P = {};
    for (const p of tool.params) {
      let v = params && params[p.key] !== undefined ? params[p.key] : p.def;
      const t = inputs[p.of || 'main'];
      if (p.type === 'col' && (v == null || v === '') && t && p.guess) v = RT.guessCol(t.cols, p.guess, p.not) || '';
      if (p.type === 'cols' && (!v || (!v.length && !p.emptyOk)) && t && p.guess) v = t.cols.filter((c) => p.guess.test(c) && !(p.not && p.not.test(c))); // emptyOk: a list you emptied stays empty
      // shared fix B (Dec 2026): a saved column that is not in the table stops the run with a clear message; it is never swapped for a guess or dropped.
      // Tools marked strictCols (Sheet merger, Version diff) give their own message.
      if (p.type === 'col' && v && t && RT.ci(t, v) < 0 && !tool.strictCols) throw new Error(`Column "${v}" (${p.label}) is not in the table. Choose it again.`);
      if (p.type === 'cols' && v && v.length && t && !tool.strictCols) { const gone = v.filter((c) => RT.ci(t, c) < 0); if (gone.length) throw new Error(`${gone.length === 1 ? 'Column' : 'Columns'} ${gone.map((c) => `"${c}"`).join(', ')} (${p.label}) ${gone.length === 1 ? 'is' : 'are'} not in the table. Choose again.`); }
      if (p.type === 'num' && v !== '' && v != null) v = +v;
      if (p.type === 'list' && !Array.isArray(v)) v = p.def ? JSON.parse(JSON.stringify(p.def)) : [];
      if (p.need && p.type === 'col' && !v) throw new Error(`Choose the column for "${p.label}".`);
      P[p.key] = v;
    }
    return P;
  };
  RT.runTool = (tool, inputs, params, ctx) => {
    for (const i of tool.inputs) if (i.need !== false && !inputs[i.key]) throw new Error(`Choose a table for "${i.label}".`);
    const P = RT.resolve(tool, params, inputs);
    const t0 = Date.now();
    const out = tool.run(inputs, P, ctx || {}) || {};
    out.ms = Date.now() - t0; out.params = P; if (inputs.main && out.table && inputs.main.cols.every((x, j) => out.table.cols[j] === x) && out.table.cols.length > inputs.main.cols.length) out.inCols = inputs.main.cols.length; out.extras = out.extras || []; out.report = out.report || []; out.log = out.log || [];
    return out;
  };

  /* ---------- pipeline ---------- */
  // ws.tables: { name: table }. steps: [{ id, tool, params, inputs: { main: '@prev' | '@step:<id>' | tableName, ... } }]
  RT.stepInput = (ws, steps, results, i, ref) => {
    if (!ref) return null;
    if (ref === '@prev') { for (let k = i - 1; k >= 0; k--) if (results[k] && results[k].table) return results[k].table; return ws.start ? ws.tables[ws.start] || null : null; }
    if (ref.startsWith('@step:')) { const id = ref.slice(6); const k = steps.findIndex((s) => s.id === id); return k >= 0 && k < i && results[k] ? results[k].table : null; }
    if (ref.startsWith('@extra:')) { const [, id, name] = ref.match(/^@extra:([^:]+):(.*)$/) || []; const k = steps.findIndex((s) => s.id === id); const x = k >= 0 && results[k] ? results[k].extras.find((e) => e.name === name) : null; return x ? x.table : null; }
    return ws.tables[ref] || null;
  };
  RT.runPipeline = (ws, steps, upTo, onStep, override) => {
    const results = [];
    const last = upTo == null ? steps.length - 1 : upTo;
    for (let i = 0; i <= last; i++) {
      const s = steps[i], tool = RT.byId[s.tool];
      if (s.off) { results[i] = results[i - 1] ? { ...results[i - 1], skipped: true, report: [], log: ['Step turned off; its input passes through.'] } : { table: RT.stepInput(ws, steps, results, i, '@prev'), skipped: true, extras: [], report: [], log: [] }; if (onStep) onStep(i, results[i]); continue; }
      const inputs = {};
      for (const inp of tool.inputs) inputs[inp.key] = RT.stepInput(ws, steps, results, i, (s.inputs || {})[inp.key] || (inp.key === 'main' ? '@prev' : ''));
      let params = s.params || {};
      if (override && override.step === i) params = { ...params, [override.key]: override.value };
      try {
        const ctx = { ws, steps, index: i, results, rerun: (stepIdx, key, value) => { const r = RT.runPipeline(ws, steps, i - 1, null, { step: stepIdx, key, value }); const bad = r.find((x) => x && x.error); if (bad) throw new Error(bad.error); return RT.stepInput(ws, steps, r, i, (s.inputs || {}).main || '@prev'); } };
        const out = RT.runTool(tool, inputs, params, ctx);
        out.rowsIn = inputs.main ? inputs.main.rows.length : null;
        results[i] = out;
      } catch (e) {
        results[i] = { error: e.message || String(e), extras: [], report: [], log: [] };
        if (onStep) onStep(i, results[i]);
        break;
      }
      if (onStep) onStep(i, results[i]);
    }
    return results;
  };

  /* ---------- small helpers for tools ---------- */
  RT.tiles = (items) => ({ type: 'tiles', items });
  RT.text = (s) => ({ type: 'text', text: s });
  RT.note = (s) => ({ type: 'note', text: s });
  RT.bars = (title, items, unit) => ({ type: 'bars', title, items, unit });
  RT.svg = (title, svg) => ({ type: 'svg', title, svg });
  RT.copyBlock = (title, text) => ({ type: 'copy', title, text });
  RT.fmt = (x, d = 2) => (x == null || x === '' || !isFinite(x) ? '' : (+x).toFixed(d));
  // expand code lists like "I42.5-I42.9, I43, F00-F03" into prefixes without dots.
  // Shared fix I (Dec 2026): ranges that can't be listed one by one ("A00-B99", "I60-I69.9", "C7A-C7B", "I1-I15") become
  // { lo, hi } ranges compared code by code; text that still can't be read is kept in .bad so tools can stop and name it.
  RT.codeList = (s) => {
    const out = []; out.bad = [];
    for (let part of String(s == null ? '' : s).split(/[,;\s]+/)) {
      part = part.replace(/\./g, '').toUpperCase(); if (!part) continue;
      const m = part.match(/^([A-Z]*)(\d+)([A-Z0-9]*)[-–]([A-Z]*)(\d+)$/);
      if (m && (!m[4] || m[4] === m[1]) && !m[3] && m[2].length === m[5].length) { if (+m[2] > +m[5]) { out.bad.push(part); continue; } for (let k = +m[2]; k <= +m[5]; k++) out.push(m[1] + String(k).padStart(m[2].length, '0')); continue; }
      const r = part.match(/^([A-Z0-9]+)[-–]([A-Z0-9]+)$/);
      if (r) { let hi = r[2]; if (!/^[A-Z]/.test(hi) && /^[A-Z]/.test(r[1])) hi = r[1].match(/^[A-Z]+/)[0] + hi; if (r[1] <= hi || r[1].slice(0, hi.length) <= hi) { out.push({ lo: r[1], hi, text: part }); continue; } out.bad.push(part); continue; }
      if (/[-–]./.test(part) || !/^[A-Z0-9]+[-–]?$/.test(part)) { out.bad.push(part); continue; }
      out.push(part.replace(/[-–]$/, ''));
    }
    return out;
  };
  RT.codeNorm = (c) => RT.str(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const inRange = (c, p) => c.slice(0, p.lo.length) >= p.lo && c.slice(0, p.hi.length) <= p.hi;
  const hitOne = (c, prefixes) => !!c && prefixes.some((p) => (typeof p === 'string' ? c.startsWith(p) : inRange(c, p)));
  // shared fix I: a cell with several codes ("I10; C78.0", "C78.0, I10") is read code by code as well as whole
  RT.codeHit = (code, prefixes) => { const s = RT.str(code); if (hitOne(RT.codeNorm(s), prefixes)) return true; const parts = s.split(/[\s,;|/]+/); return parts.length > 1 && parts.some((x) => hitOne(RT.codeNorm(x), prefixes)); };
  RT.codeText = (list) => list.map((p) => (typeof p === 'string' ? p : p.text)).join(', ');

  if (typeof module !== 'undefined' && module.exports) module.exports = RT; else root.RT = RT;
})(typeof window !== 'undefined' ? window : globalThis);
