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
  RT.mrn = (v) => E.normMrn(v);
  RT.truthy = (v) => {
    if (v == null) return null; if (typeof v === 'boolean') return v; if (typeof v === 'number') return v !== 0;
    const s = String(v).trim().toLowerCase(); if (!s) return null;
    if (/^(y|yes|true|t|1|present|positive|pos|\+)$/.test(s)) return true;
    if (/^(n|no|false|f|0|absent|negative|neg|-|none)$/.test(s)) return false;
    return null;
  };
  RT.groupBy = (list, keyf) => { const m = new Map(); for (const r of list) { const k = keyf(r); (m.get(k) || m.set(k, []).get(k)).push(r); } return m; };
  RT.lines = (s) => String(s || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  RT.guessCol = (cols, re, not) => { for (const c of cols) if (re.test(String(c)) && !(not && not.test(String(c)))) return c; return ''; };
  RT.isDateCol = (t, j) => { let n = 0, d = 0; for (const r of t.rows.slice(0, 200)) { const v = r[j]; if (RT.blank(v)) continue; n++; if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) d++; else if (typeof v === 'object' && v && 'd' in v) d++; } return n > 0 && d / n > 0.8; };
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
      if (p.type === 'cols' && (!v || !v.length) && t && p.guess) v = t.cols.filter((c) => p.guess.test(c) && !(p.not && p.not.test(c)));
      if (p.type === 'col' && v && t && RT.ci(t, v) < 0) { const g = p.guess ? RT.guessCol(t.cols, p.guess, p.not) : ''; v = g || (p.need ? v : ''); }
      if (p.type === 'cols' && v && t) v = v.filter((c) => RT.ci(t, c) >= 0);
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
  // expand code lists like "I42.5-I42.9, I43, F00-F03" into prefixes without dots
  RT.codeList = (s) => {
    const out = [];
    for (let part of String(s).split(/[,;\s]+/)) {
      part = part.replace(/\./g, '').toUpperCase(); if (!part) continue;
      const m = part.match(/^([A-Z]*)(\d+)([A-Z0-9]*)[-–]([A-Z]*)(\d+)$/);
      if (m && (!m[4] || m[4] === m[1]) && !m[3] && m[2].length === m[5].length) { for (let k = +m[2]; k <= +m[5]; k++) out.push(m[1] + String(k).padStart(m[2].length, '0')); }
      else out.push(part.replace(/[-–]$/, ''));
    }
    return out;
  };
  RT.codeNorm = (c) => RT.str(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
  RT.codeHit = (code, prefixes) => { const c = RT.codeNorm(code); return !!c && prefixes.some((p) => c.startsWith(p)); };

  if (typeof module !== 'undefined' && module.exports) module.exports = RT; else root.RT = RT;
})(typeof window !== 'undefined' ? window : globalThis);
