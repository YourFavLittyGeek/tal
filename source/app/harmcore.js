/* TAL harmonizer core: approval, provenance, validation and the only path that writes harmonized output.
   Modules (all pure functions, testable in node):
     Coding engine     transform(): one column of input cells -> output values, never mixing types
     Validator         validate(): blocking errors and warnings, with the checks that passed
     Approval control  mappingVersion(), dataPrint(), mapPrint(), approvalState(), approve()
     Transformation    run() / execute(): writes output only for a current, valid approval
   Grouping, missing kinds, lists and ranges stay in harmon.js (RTHarm). Everything runs in the browser; nothing is sent anywhere. */
(function (root) {
  const H = root.RTHarm || require('./harmon.js');
  const C = {};
  C.ENGINE = 'tal-harmonizer-engine-4';

  /* ---------- fingerprints ---------- */
  // a 64-bit string hash (two 32-bit lanes of the cyrb53 mix). Used to name versions, not for security.
  const hash = (str) => {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  };
  C.hash = hash;
  const sortKeys = (x) => (Array.isArray(x) ? x.map(sortKeys) : x && typeof x === 'object' ? Object.keys(x).sort().reduce((o, k) => { o[k] = sortKeys(x[k]); return o; }, {}) : x);
  const stable = (x) => JSON.stringify(sortKeys(x));
  C.stable = stable;

  // the parts of a recipe that decide the result, plus the grouping settings and the engine version.
  // Approval, history, earlier-work snapshot, code-style helper and identity are not part of the mapping.
  C.canonical = (recipe, opt = {}) => {
    const r = H.tidyRecipe(recipe || {});
    const k = { ...r }; for (const f of ['approval', 'approved', 'history', 'prev', 'rev', 'rid', 'cstyle', 'lib', 'kind', 'origin']) delete k[f];
    k.groups = r.groups.map((g) => ({ ...g, values: g.values.slice().sort() }));
    return { engine: C.ENGINE, recipe: k, fuzzy: opt.fuzzy || 'normal', num9: !!opt.num9 };
  };
  C.mappingVersion = (recipe, opt) => 'm' + hash(stable(C.canonical(recipe, opt)));
  // the data a column holds: every distinct cell exactly as read (empty and missing kept apart) with its count, and the row count
  C.dataPrint = (cells) => {
    const m = new Map(); for (const c of cells) { const k = c == null ? '\u0000null' : String(c); m.set(k, (m.get(k) || 0) + 1); }
    return 'd' + hash(stable({ rows: cells.length, values: [...m].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)) }));
  };
  // the resolved mapping: each distinct entry, where it goes and the code it gets, with the output settings
  C.resolved = (res) => {
    const out = [];
    for (const g of res.groups || []) {
      const kind = g.unsorted ? 'pile' : g.missing ? 'missing' : g.multi ? 'multi' : 'category';
      const code = g.unsorted ? '' : g.ocode !== '' && g.ocode != null ? String(g.ocode) : g.code && g.values.length ? String(g.values[0][0]) : '';
      out.push(['group', kind, g.name, code, g.mtype || '', g.empty || 0, g.space || 0]);
      for (const v of g.values) out.push(['entry', String(v[0]), kind, g.name]);
    }
    return { kind: res.kind, output: res.output, missingOut: res.missingOut, multiOut: res.multiOut, pileRule: res.pileRule, multiPartial: res.multiPartial, ref: res.ref || null, seps: res.seps || [], cuts: res.cuts || [], period: res.period || null, rows: out };
  };
  C.mapPrint = (res) => 'p' + hash(stable(C.resolved(res)));

  /* ---------- coding engine ---------- */
  const codeOfGroup = (g) => (g.ocode !== '' && g.ocode != null ? H.codeValue(g.ocode) : g.code && g.values.length ? H.codeValue(g.values[0][0]) : null);
  C.codeOf = codeOfGroup;
  // which categories each cell belongs to: {cats}, {miss, g}, or {pile, unk}. Pure.
  C.classify = (cells, res) => {
    const G = res.groups; const MG = G.filter((g) => g.missing); const mg = MG[0] || null;
    const blankG = MG.find((g) => g.empty) || mg; const spaceG = MG.find((g) => g.space) || blankG;
    const gOf = new Map(); for (const g of G) for (const v of g.values) gOf.set(v[0], g);
    const known = res.multiPartial === 'known';
    const one = (s) => {
      if (s == null || s === '') return { miss: true, g: blankG };
      const t = H.clean(s); if (!t) return { miss: true, g: spaceG };
      if (res.kind !== 'multi') { const g = gOf.get(t); if (!g || g.unsorted) return { pile: true, unk: [t] }; if (g.missing) return { miss: true, g }; return { cats: [g] }; }
      const parts = H.splitCell(s, res.seps); const set = []; const unk = []; let firstMiss = null;
      for (const p of parts) { const g = gOf.get(H.clean(p)); if (!g || g.unsorted) { if (!unk.includes(p)) unk.push(p); } else if (g.missing) { if (!firstMiss) firstMiss = g; } else if (!set.includes(g)) set.push(g); }
      if (unk.length && (!known || !set.length)) return { pile: true, unk };
      if (!set.length) return { miss: true, g: firstMiss || blankG };
      set.sort((a, b) => G.indexOf(a) - G.indexOf(b));
      return unk.length ? { cats: set, unk } : { cats: set };
    };
    return cells.map(one);
  };
  // output values for one column. Never writes a category name into a code column, and never writes an unsorted entry as typed.
  C.transform = (cells, res, X0) => {
    const X = X0 || C.classify(cells, res); const G = res.groups; const out = res.output || 'name';
    const real = G.filter((g) => !g.missing && !g.unsorted && !g.multi);
    const multiG = G.find((g) => g.multi) || (res.multiTarget ? G.find((g) => g.name === res.multiTarget) : null);
    const nameOf = (g) => (g.code && /^[-+]?\d+$/.test(g.name) ? Number(g.name) : g.name); // a number code left unnamed stays a number
    const nameOut = (x) => {
      if (x.pile) return null;
      if (x.miss) return res.missingOut === 'name' && x.g ? x.g.name : null;
      if (x.cats.length === 1) return nameOf(x.cats[0]);
      return res.multiOut === 'list' || !multiG ? x.cats.map((g) => g.name).join('; ') : multiG.name;
    };
    const codeOut = (x) => {
      if (x.pile) return null;
      if (x.miss) return x.g && x.g.ocode !== '' && x.g.ocode != null ? H.codeValue(x.g.ocode) : null;
      if (x.cats.length === 1) return codeOfGroup(x.cats[0]);
      return multiG ? codeOfGroup(multiG) : null;
    };
    const names = X.map(nameOut);
    const codes = out === 'code' || out === 'both' ? X.map(codeOut) : null;
    const dummies = [];
    if (out === 'dummies') {
      const ref = res.ref && real.some((g) => g.name === res.ref) ? res.ref : null;
      real.filter((g) => g.name !== ref && (g.n > 0 || res.kind !== 'words')).forEach((g) => dummies.push([g.name, X.map((x) => (x.pile || x.miss ? null : x.cats.includes(g) ? 1 : 0))]));
    }
    const separate = res.pileRule === 'separate' ? X.map((x, i) => (x.pile ? H.clean(cells[i]) : x.unk ? x.unk.join('; ') : null)) : null;
    return { X, names, codes, main: out === 'code' ? codes : names, extra: out === 'both' ? codes : null, dummies, separate, rows: cells.length };
  };

  /* ---------- validator ---------- */
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  C.validate = (cells, res, tr0, opt = {}) => {
    const errors = [], warnings = [], passed = [];
    const E = (id, msg) => errors.push({ id, msg }), W = (id, msg) => warnings.push({ id, msg }), P = (id, msg) => passed.push({ id, msg });
    if (res.kind === 'keep') { P('keep', 'This column is left as it is.'); return { errors, warnings, passed, keep: true }; }
    const tr = tr0 || C.transform(cells, res); const G = res.groups; const out = res.output || 'name';
    // rows: every row is accounted for exactly once, and the output has as many rows as the input
    const nCat = tr.X.filter((x) => x.cats).length, nMiss = tr.X.filter((x) => x.miss).length, nPile = tr.X.filter((x) => x.pile).length;
    if (tr.main.length !== cells.length || nCat + nMiss + nPile !== cells.length) E('rows', `The result has ${tr.main.length} rows for ${cells.length} rows in the table.`);
    else P('rows', `All ${cells.length} rows are accounted for: ${nCat} in a category, ${nMiss} missing, ${nPile} not sorted. No row is added or lost.`);
    // entries: every distinct entry sits in exactly one group
    const where = new Map(); let twice = 0;
    for (const g of G) for (const v of g.values) { if (where.has(v[0]) && where.get(v[0]) !== g) twice++; where.set(v[0], g); }
    let lost = 0; const seen = new Set();
    for (const c of cells) {
      if (c == null) continue; const parts = res.kind === 'multi' ? H.splitCell(c, res.seps) : [H.clean(c)];
      for (const p of parts) { const k = H.clean(p); if (!k || seen.has(k)) continue; seen.add(k); if (!where.has(k)) lost++; }
    }
    if (twice) E('twice', `${plural(twice, 'entry is', 'entries are')} in two groups at once.`);
    if (lost) E('lost', `${plural(lost, 'entry is', 'entries are')} in no group.`);
    if (!twice && !lost) P('entries', `Every one of the ${seen.size} different entries is in exactly one group.`);
    // suggestions must be confirmed
    if (res.unsure) E('unconfirmed', `${plural(res.unsure, 'entry was', 'entries were')} placed by a suggestion (close spelling, short form, word order, ready-made list or a limit such as <5) and not confirmed yet.`);
    else P('unconfirmed', 'No entry is placed by an unconfirmed suggestion.');
    // what is left over needs a decision
    const pile = G.find((g) => g.unsorted && g.n > 0);
    if (pile) {
      const ent = pile.values.length;
      if (res.pileRule === 'block') E('unsorted', `${plural(ent, 'entry', 'entries')} (${plural(nPile, 'row', 'rows')}) ${ent === 1 ? 'is' : 'are'} not sorted. Sort ${ent === 1 ? 'it' : 'them'}, or choose to leave ${ent === 1 ? 'it' : 'them'} blank with a reason or keep ${ent === 1 ? 'it' : 'them'} in a separate column.`);
      else if (res.pileRule === 'blank' && !res.pileWhy) E('pilewhy', 'Unsorted entries are set to be left blank: write the reason first.');
      else if (res.pileRule === 'blank') W('excluded', `${plural(nPile, 'row is', 'rows are')} left blank because ${plural(ent, 'entry is', 'entries are')} not sorted. Reason: ${res.pileWhy}`);
      else W('separate', `${plural(nPile, 'row is', 'rows are')} blank in the result; their text is kept in a separate column.`);
    } else P('unsorted', 'Every entry is sorted.');
    // codes
    const real = G.filter((g) => !g.missing && !g.unsorted && !g.multi);
    const live = real.filter((g) => g.n > 0 || (res.kind !== 'words' && res.kind !== 'multi'));
    const multiG = G.find((g) => g.multi && g.n > 0);
    if (out === 'code' || out === 'both') {
      const none = live.filter((g) => codeOfGroup(g) == null).map((g) => g.name);
      if (multiG && codeOfGroup(multiG) == null) none.push(multiG.name);
      if (none.length) E('nocode', `${plural(none.length, 'category has', 'categories have')} no code: ${none.slice(0, 6).join(', ')}${none.length > 6 ? '…' : ''}.`);
      const seenC = new Map(), dup = [];
      for (const g of [...live, ...(multiG ? [multiG] : []), ...G.filter((x) => x.missing)]) { const c = g.missing ? (g.ocode !== '' ? g.ocode : null) : codeOfGroup(g); if (c == null) continue; const k = String(c); const was = seenC.get(k); if (was && !(was.missing && g.missing) && !dup.includes(k)) dup.push(k); if (!was) seenC.set(k, g); }
      if (dup.length) { E('dupcode', `Two categories share the code ${dup.join(', ')}.`); errors[errors.length - 1].codes = dup.map(String); }
      const types = new Set(); for (const v of tr.codes) if (v != null) types.add(typeof v);
      if (types.size > 1) E('mixed', 'The codes mix numbers and letters, so the code column would hold two types. Use only numbers or only letters.');
      if (res.kind === 'multi' && res.multiOut === 'list' && tr.X.some((x) => x.cats && x.cats.length > 1)) E('multicode', 'Rows with several answers would get several codes in one cell. Give "More than one" its own code, or use 0/1 columns.');
      if (!none.length && !dup.length && types.size <= 1) P('codes', 'Every category has its own code, and the code column holds one type.');
    }
    if (res.missingOut === 'name' && out !== 'code') W('missname', 'Missing entries are written as their kind (for example "Unknown"), so in the result they look like answers. Choose blank if that is not what you want.');
    if (res.missingOut === 'name' && out === 'code') W('missnamecode', 'In the code column, missing entries get their own code or stay blank.');
    // missing: only entries found missing by a rule, or put there by you
    const MOK = new Set(['blank', 'notstated', 'misscode', 'recipe']);
    const odd = G.filter((g) => g.missing).flatMap((g) => g.values.filter((v) => !MOK.has(v[2])));
    if (odd.length) E('missconv', `${plural(odd.length, 'entry was', 'entries were')} made missing without a missing rule or your choice: ${odd.slice(0, 4).map((v) => v[0]).join(', ')}.`);
    else P('missing', `Missing entries are kept apart${res.missSplit ? ' by kind' : ''} and never become an answer or a zero.`);
    // several answers per cell
    if (res.kind === 'multi') {
      if (res.partialCells) W('partial', `${plural(res.partialCells, 'row has', 'rows have')} a known answer next to an unsorted one. ${res.multiPartial === 'known' ? 'The known answers are used and the rest is listed' : 'Those rows count as not sorted'}.`);
      if (res.partialMissing) W('partialmiss', `${plural(res.partialMissing, 'row has', 'rows have')} a missing part next to an answer; the answer is used.`);
      P('multi', 'Rows with several answers are counted once each.');
    }
    // numbers
    if (res.kind === 'numbers') {
      const cuts = res.cuts || [];
      if (cuts.some((x) => !Number.isFinite(x)) || cuts.some((x, i) => i && x <= cuts[i - 1])) E('cuts', 'The range limits must be numbers in increasing order.');
      else P('cuts', `Range limits are valid; a value equal to a limit goes into the higher range.`);
      const empty = real.filter((g) => !g.n).map((g) => g.name);
      if (empty.length) W('emptybins', `${plural(empty.length, 'range has', 'ranges have')} no rows: ${empty.slice(0, 4).join(', ')}.`);
      if (res.collapsed) W('collapsed', `${plural(res.collapsed, 'cut point was', 'cut points were')} dropped because tied values gave the same cut twice (or the lowest value).`);
      if (res.range && cuts.some((x) => x <= res.range[0] || x > res.range[1])) W('outside', 'A range limit is outside the values in this column.');
    }
    if (out === 'dummies' && res.ref && !real.some((g) => g.name === res.ref)) W('ref', 'The reference category no longer exists, so every category gets a 0/1 column.');
    if (!cells.length) W('norows', 'The column has no rows.');
    if (opt.determinism) {
      const a = C.transform(cells, res); const b = C.transform(cells, res);
      if (stable([a.main, a.extra, a.dummies, a.separate]) !== stable([b.main, b.extra, b.dummies, b.separate])) E('determinism', 'Running the same mapping twice gave different results.');
      else P('determinism', 'Running the same mapping twice gives the same result.');
    }
    return { errors, warnings, passed };
  };

  /* ---------- approval and execution ---------- */
  const groupOpt = (opt, recipe) => ({ recipe, fuzzy: opt.fuzzy, num9: !!opt.num9, colName: opt.col, parseDate: opt.parseDate });
  // where a column stands: none (never approved), legacy (an old approved flag with no record), edited (mapping changed since),
  // otherdata (approved on other data), changed (same recipe and data but the result moved, e.g. a newer engine), invalid, current
  C.stateOf = (cells, recipe, res, opt = {}) => {
    const r = recipe ? H.tidyRecipe(recipe) : null; const a = r ? r.approval : null;
    const version = C.mappingVersion(r || {}, opt), data = C.dataPrint(cells), map = C.mapPrint(res);
    const validation = C.validate(cells, res, null, opt);
    let state = 'current', why = '';
    if (!a) { state = r && r.approved ? 'legacy' : 'none'; why = state === 'legacy' ? 'Approved in an earlier version of TAL, before approvals were tied to a mapping version. Review and approve again.' : 'Not approved yet.'; }
    else if (a.version !== version) { state = 'edited'; why = 'The mapping changed after it was approved.'; }
    else if (a.data !== data) { state = 'otherdata'; why = 'Approved on a different table (the values in this column are not the ones that were approved).'; }
    else if (a.map !== map) { state = 'changed'; why = 'The same recipe now gives a different result (settings or TAL itself changed).'; }
    else if (opt.col && a.column && a.column !== opt.col) { state = 'otherdata'; why = `Approved for the column "${a.column}".`; }
    else if (validation.errors.length) { state = 'invalid'; why = 'The approved mapping no longer passes validation.'; }
    return { state, why, version, data, map, validation };
  };
  C.approvalState = (recipe, cells, opt = {}) => { const res = H.groupColumn(cells, groupOpt(opt, recipe)); return { ...C.stateOf(cells, recipe, res, opt), res }; };
  // the approval record to store with the recipe; null while there are blocking errors
  C.approvalRecord = (cells, recipe, opt = {}) => {
    const r = H.tidyRecipe(recipe || {});
    const res = H.groupColumn(cells, groupOpt(opt, r));
    const v = C.validate(cells, res, null, { ...opt, determinism: true });
    if (v.errors.length) return { ok: false, errors: v.errors, validation: v };
    return { ok: true, validation: v, approval: { version: C.mappingVersion(r, opt), data: C.dataPrint(cells), map: C.mapPrint(res), column: opt.col || '', rows: cells.length, at: opt.at || new Date().toISOString(), engine: C.ENGINE,
      validation: { errors: 0, warnings: v.warnings.length, list: [...v.passed.map((x) => 'Passed: ' + x.msg), ...v.warnings.map((x) => 'Warning: ' + x.msg)] } } };
  };
  C.approve = (recipe, cells, opt = {}) => {
    const r = H.tidyRecipe(recipe || {});
    const rec = C.approvalRecord(cells, r, opt); if (!rec.ok) return rec;
    const out = { ...r, approved: true, approval: rec.approval };
    out.history = [...(r.history || []), { rev: r.rev || 0, version: rec.approval.version, at: rec.approval.at, note: `Approved on ${rec.approval.rows} rows`, approved: true }].slice(-20);
    return { ok: true, recipe: out, validation: rec.validation };
  };
  // the recipe with every current suggestion confirmed (the user's "All correct")
  C.confirmAll = (recipe, cells, opt = {}) => { const res = H.groupColumn(cells, groupOpt(opt, recipe)); const r = H.tidyRecipe(H.recipeFrom({ ...res, recipe }, { pinAll: true })); r.approval = null; r.approved = false; return r; };
  // run one column: group, validate, and write output only when the approval is current and valid
  C.run = (cells, recipe, opt = {}) => {
    const res = opt.res || H.groupColumn(cells, groupOpt(opt, recipe));
    const st = C.stateOf(cells, recipe, res, opt);
    if (res.kind === 'keep' || st.state !== 'current') return { res, ...st, ok: false, exec: null };
    const tr = C.transform(cells, res);
    // integrity after running: same rows, every row classified, and the result matches the approved mapping
    const bad = tr.main.length !== cells.length || tr.X.length !== cells.length || C.mapPrint(res) !== st.map;
    if (bad) return { res, ...st, ok: false, state: 'failed', why: 'The result did not pass the integrity check, so nothing was written.', exec: null };
    return { res, ...st, ok: true, exec: tr };
  };
  C.execute = (cells, recipe, opt = {}) => { const r = C.run(cells, recipe, { ...opt, res: null }); return r.ok ? { ok: true, state: r.state, vals: r.exec.main, extra: r.exec.extra, dummies: r.exec.dummies, separate: r.exec.separate, validation: r.validation } : { ok: false, state: r.state, why: r.why, validation: r.validation }; };
  // what a mapping would write, approved or not. Reads only; the input is never changed.
  C.preview = (cells, recipe, opt = {}) => { const res = H.groupColumn(cells, groupOpt(opt, recipe)); const tr = C.transform(cells, res); return { res, vals: tr.main, extra: tr.extra, dummies: tr.dummies, separate: tr.separate }; };

  C.wquantile = (pairs, p, sorted) => H.wquantile(pairs, p, sorted);

  /* ---------- versions ---------- */
  // record an edit: a new revision when the mapping changed, with the earlier recipe kept for the last few versions
  C.recordEdit = (before, after, note, opt = {}) => {
    if (!after || typeof after !== 'object') return after;
    const b = before ? H.tidyRecipe(before) : null;
    const vb = b ? C.mappingVersion(b, opt) : null, va = C.mappingVersion(after, opt);
    const out = { ...after };
    out.rid = out.rid || (b && b.rid) || 'r' + hash(`${opt.col || ''}|${opt.at || Date.now()}|${Math.random()}`).slice(0, 10);
    if (vb === va) { out.rev = out.rev || (b ? b.rev : 0); out.history = out.history || (b ? b.history : []); return out; }
    const hist = (b ? b.history : []).map((h, i, all) => (i < all.length - 5 ? { ...h, recipe: undefined } : h)).map((h) => { const x = { ...h }; if (!x.recipe) delete x.recipe; return x; });
    if (b && b.groups.length) hist.push({ rev: b.rev || 0, version: vb, at: opt.at || new Date().toISOString(), note: String(note || 'Edited').slice(0, 160), approved: !!b.approval, recipe: { ...b, history: [], prev: null, approval: null } });
    out.rev = (b ? b.rev || 0 : 0) + 1; out.history = hist.slice(-20);
    return out;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  root.RTHarmCore = C;
})(typeof window !== 'undefined' ? window : globalThis);
