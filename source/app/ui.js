{
  const $ = (id) => document.getElementById(id);
  const E = window.LabEngine;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const colName = (i) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const seed0 = (() => { try { return crypto.getRandomValues(new Uint32Array(1))[0]; } catch (e) { return Date.now() >>> 0; } })();
  const prng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const S = { mode: 'match', labWin: {}, lab: null, aBook: null, dBook: null, labCfg: {}, rules: {}, res: null, ran: false, runStamp: '', key: null, recipe: null, ptIdx: 0, dateAns: {} };
  const LAB_KEYS = [['mrn', 'MRN', 1], ['lab', 'Lab name'], ['value', 'Result value', 1], ['unit', 'Unit'], ['range', 'Normal range'], ['date', 'Result date', 1]];
  const D_KEYS = [['mrn', 'MRN', 1], ['dob', 'Birth date'], ['age', 'Age (if no birth date)'], ['sex', 'Sex', 1]];
  const TEXT = { lab: { anchor: 'Anchor date', word: 'anchor date' } };
  const amodeVal = () => (document.querySelector('input[name=amode]:checked') || {}).value || 'sheet';
  const modeVal = () => (amodeVal() === 'none' ? 'clean' : 'match');
  const COLORS = ['#8fd3ff', '#ff5c8a', '#7be0b0', '#ffcf70', '#b9a6ff', '#5fe0d6', '#ff9f5a', '#f3f8fd', '#9fb8ff', '#e6a3ff'];
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nonEmpty = (r) => r && r.some((c) => c != null && String(c).trim() !== '');

  /* ---------- reading files ---------- */
  // big files are read in the background (see reader.js); progress goes to the element given
  async function readFile(file, statusId) {
    const el = statusId && $(statusId);
    const book = await window.TalRead.readFile(file, { mode: 'raw', onProgress: (p) => { if (el) el.textContent = `Reading ${file.name}… ${p.pct || 0}%`; } });
    return { name: file.name, order: book.order, sheets: book.sheets };
  }
  // a table that is already in TAL's Data list, in the shape of a read file
  function talBook(name) {
    const t = window.RTApp && window.RTApp.S.ws.tables[name]; if (!t) return null;
    return { name, order: [name], sheets: { [name]: { rows: [t.cols, ...t.rows], offset: 0 } } };
  }
  const talNames = () => (window.RTApp ? window.RTApp.S.ws.order.filter((n) => window.RTApp.S.ws.tables[n]) : []);
  // the pickers "or use a table in Data" for the lab, anchor and age-and-sex files; called each time the Labs page opens
  function fillTal() {
    const names = talNames();
    for (const id of ['labTal', 'aTal', 'dTal']) { const el = $(id); el.innerHTML = '<option value="">or use a table in Data…</option>' + names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join(''); el.hidden = !names.length; }
  }
  window.LabsUI = { refresh: fillTal, open: (book) => setLabBook(book) };
  function colOptions(headers, sel, optional) {
    const opts = [`<option value="-1">${optional ? '(none)' : 'Choose a column'}</option>`];
    const n = Math.max(headers.length, 1);
    for (let i = 0; i < n; i++) opts.push(`<option value="${i}"${i === sel ? ' selected' : ''}>${colName(i)} · ${esc(headers[i] ?? '(blank)')}</option>`);
    return opts.join('');
  }
  const findCol = (headers, name) => (name == null ? -1 : headers.findIndex((h) => String(h ?? '').trim().toLowerCase() === String(name).trim().toLowerCase()));
  const dateOrder = () => $('dateOrder').value;
  const pd = (v) => E.parseDate(v, dateOrder());

  /* ---------- step 1: lab sheet ---------- */
  function setLabBook(book) {
    S.lab = { book, sheet: null, header: 0, map: {} };
    let best = book.order[0];
    for (const n of book.order) if (/lab|result/i.test(n)) { best = n; break; }
    $('labSheet').innerHTML = book.order.map((n) => `<option>${esc(n)}</option>`).join('');
    $('labSheet').value = best;
    $('labStatus').innerHTML = `<span class="file">${esc(book.name)}</span> <span class="mute">· ${book.order.length} sheet${book.order.length > 1 ? 's' : ''}</span>`;
    selectLabSheet(best, true);
    $('labSetup').hidden = false;
    S.loaded = true;
    document.querySelectorAll('#labView .chip').forEach((c) => c.classList.remove('off'));
    syncMode();
    $('runTop').disabled = false;
    buildAnchorSources(true);
    buildDemoSources(true);
    if (S.recipe) applyRecipe(S.recipe, true);
  }
  function selectLabSheet(name, guess) {
    const sh = S.lab.book.sheets[name];
    S.lab.sheet = name;
    S.lab.header = E.guessHeaderRow(sh.rows);
    S.lab.map = E.guessColumns(sh.rows[S.lab.header] || [], LAB_KEYS.map((k) => k[0]));
    $('labHeader').value = S.lab.header + 1 + sh.offset;
    renderLabMap();
    if (guess) S.labCfg = {};
    buildLabList();
  }
  const labRows = () => S.lab.book.sheets[S.lab.sheet].rows;
  const labOffset = () => S.lab.book.sheets[S.lab.sheet].offset;
  function renderLabMap() {
    const hdr = labRows()[S.lab.header] || [];
    $('labMap').innerHTML = LAB_KEYS.map(([k, label, req]) => `<label class="f"><b>${label}${req ? '' : ' <span class="mute">(optional)</span>'}</b><select data-k="${k}">${colOptions(hdr, S.lab.map[k], !req)}</select></label>`).join('');
    $('singleWrap').hidden = S.lab.map.lab >= 0;
    checkDates();
    renderLabPreview();
    checkLab();
  }
  function checkDates() {
    const m = S.lab.map;
    if (m.date < 0) { $('dateMsg').textContent = ''; return; }
    const vals = labRows().slice(S.lab.header + 1).map((r) => r && r[m.date]);
    const d = E.detectDateOrder(vals);
    const msg = { dmy: 'Text dates in this file look day-first (some start with a number over 12).', mdy: 'Text dates in this file look month-first (US).', mixed: 'Careful: some text dates look day-first and others month-first. Check the file.', unknown: d.strict ? (dateOrder() === 'auto' ? `${d.strict} text dates (like ${d.example}) could be read either way. When you run, TAL asks once whether this column is day first or month first.` : `${d.strict} text dates (like ${d.example}) could be read either way; they are read ${dateOrder() === 'dmy' ? 'day first' : 'month first (US)'}, as you chose.`) : '', none: '' }[d.order];
    $('dateMsg').textContent = msg;
    if (dateOrder() === 'auto' && (d.order === 'dmy' || d.order === 'mdy')) $('dateOrder').dataset.detected = d.order;
  }
  function checkLab() {
    const m = S.lab.map, rows = labRows();
    const miss = LAB_KEYS.filter(([k, , req]) => req && m[k] < 0).map(([, l]) => l);
    const el = $('labCheck');
    if (miss.length) { el.className = 'check bad'; el.textContent = `I couldn't find a column for: ${miss.join(', ')}. Pick it under "Change sheet or columns".`; $('labCols').open = true; setChip(1, 'warn'); return false; }
    let n = 0, badD = 0, badV = 0;
    for (let i = S.lab.header + 1; i < rows.length; i++) { const r = rows[i]; if (!nonEmpty(r)) continue; n++; if (pd(r[m.date]) == null) badD++; const v = E.parseValue(r[m.value]); if (v.kind === 'text' || v.kind === 'blank') badV++; }
    el.className = 'check' + (badD > n * 0.2 || badV > n * 0.3 ? ' bad' : ' good');
    const hdr = rows[S.lab.header] || [];
    const found = LAB_KEYS.filter(([k]) => m[k] >= 0).map(([k, l]) => `${l}: ${hdr[m[k]] ?? colName(m[k])}`).join(' · ');
    el.textContent = `Sheet "${S.lab.sheet}", ${n} result rows. ${n - badD} have a readable date${badD ? `, ${badD} don't` : ''}; ${n - badV} have a number${badV ? `, ${badV} are text or blank` : ''}.${badD > n * 0.2 ? ' Many dates are unreadable: check the date column and the header row.' : ''} Columns found: ${found}.`;
    if (badD > n * 0.2) $('labCols').open = true;
    setChip(1, 'done');
    return true;
  }
  function renderLabPreview() {
    const rows = labRows();
    const hdr = rows[S.lab.header] || [];
    const keys = LAB_KEYS.filter(([k]) => S.lab.map[k] >= 0);
    const body = rows.slice(S.lab.header + 1, S.lab.header + 7);
    $('labPreview').innerHTML = keys.length ? `<table class="stack"><thead><tr>${keys.map(([k, l]) => `<th>${l}<br><span class="mute">${esc(hdr[S.lab.map[k]])}</span></th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${keys.map(([k]) => `<td>${esc(show(r[S.lab.map[k]], k === 'date'))}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="note">Pick the columns above to see a preview.</p>';
  }
  function show(v, isDate) {
    if (isDate) { const ms = pd(v); return ms == null ? (v ?? '') + (v ? '  (unreadable)' : '') : E.fmtDate(ms, true); }
    return v ?? '';
  }

  /* ---------- step 2: cleaning: one row per lab with its units and range ---------- */
  const AN = (id) => E.ANALYTES.find((a) => a.id === id);
  const outName = (c, n) => c.out || (c.analyte ? AN(c.analyte).name : n) || '(no name)';
  const fmtN = (x) => (x == null || x === '' ? '' : String(+Number(x).toPrecision(6)));
  /* ---------- step 2, unit review (Dec 2026): 2a lab names, 2b units, 2c limits and output names ----------
     2a: every lab name found, with its rows, and Keep or Leave out (TAL suggests one, with the reason).
     2b: for each kept lab, every unit found (spellings of one unit grouped), and Keep as the standard unit,
         Convert (only with a factor that has a listed source) or Leave out. Run waits until every unit has a choice.
     2c: plausibility limits and the name in the output, for kept names. */
  const ACT_LABEL = { default: 'Keep', convert: 'Convert', exclude: 'Leave out' };
  // TAL's suggestion for a lab name: one file usually holds one lab, so a name that reads as another lab is suggested out
  function nameSuggest(n) {
    const counts = S.labCounts || new Map();
    const sp = E.specimenOf(n);
    if (sp) return { keep: false, why: `${sp} test; its units and ranges differ from blood` };
    const an = E.detectAnalyte(n);
    const per = new Map(); let known = 0;
    for (const [nm, k] of counts) { const x = E.detectAnalyte(nm); if (x && !E.specimenOf(nm)) { per.set(x, (per.get(x) || 0) + k); known += k; } }
    if (!an) return per.size && S.lab.map.lab >= 0 ? { keep: false, why: 'not recognised as a lab TAL knows' } : { keep: true, why: '' };
    const a = AN(an);
    if (/%/.test(n) && a.unit !== '%') return { keep: false, why: `"%" in the name, but ${a.name} is reported in ${a.unit}` };
    const main = [...per.entries()].sort((x, y) => y[1] - x[1])[0];
    if (main && main[0] !== an && main[1] >= known * 0.8) return { keep: false, why: `reads as ${a.name}, while most rows are ${AN(main[0]).name}` };
    return { keep: true, why: '' };
  }
  // kept names grouped by the lab they become in the output, with every unit group found
  function unitGroups() {
    const out = new Map();
    for (const n of S.labNames || []) {
      const c = S.labCfg[n]; if (!c.include) continue;
      const lab = outName(c, n); const a = c.analyte ? AN(c.analyte) : null;
      const L = out.get(lab) || out.set(lab, { lab, a, names: [], groups: new Map() }).get(lab);
      if (!L.a && a) L.a = a;
      L.names.push(n);
      for (const [u, k] of S.labUnits.get(n) || new Map()) {
        const g = E.unitGroup(u, a);
        const G = L.groups.get(g.key) || L.groups.set(g.key, { ...g, rows: 0, spell: new Map(), ex: null }).get(g.key);
        G.rows += k; G.spell.set(u, (G.spell.get(u) || 0) + k);
        const ex = (S.labUnitEx.get(n) || new Map()).get(u); if (G.ex == null && ex != null) G.ex = ex;
      }
    }
    for (const L of out.values()) {
      L.list = [...L.groups.values()].sort((x, y) => y.rows - x.rows);
      const known = L.list.filter((g) => g.key !== '');
      L.std = L.a ? L.a.unit : (S.labStd[L.lab] && L.groups.has(S.labStd[L.lab]) ? L.groups.get(S.labStd[L.lab]).label : known.length ? known[0].label : '');
      L.stdKey = L.a ? L.a.unit : (known.find((g) => g.label === L.std) || {}).key;
      // a lab TAL doesn't know: a unit of the same kind as your standard unit converts by the metric prefixes
      if (!L.a) for (const g of L.list) { if (g.key === '' || g.key === L.stdKey) { g.convert = null; continue; } const u0 = [...g.spell.keys()][0]; g.convert = E.unitGroup(u0, null, L.std).convert; }
    }
    return [...out.values()];
  }
  // TAL's suggestion for one unit of one lab, and why; act '' means TAL can't suggest, so you choose
  function unitSuggest(L, g) {
    const a = L.a;
    if (!a) {
      if (g.key === '') return { act: '', why: 'no unit in the file: choose' };
      if (g.key === L.stdKey) return { act: 'default', why: 'the most common unit for this lab' };
      if (g.convert) return { act: '', why: `same kind of unit as ${L.std}, so an exact conversion is offered: choose` };
      return { act: 'exclude', why: `a different kind of unit from ${L.std}, so TAL can't convert it` };
    }
    if (g.how === 'nounit') return { act: 'default', why: `${a.name} has no unit` };
    if (g.key === a.unit || g.how === 'same') return { act: 'default', why: 'same unit' + (g.spell.size > 1 ? ', other spellings' : '') };
    if (g.how === 'convert' && g.convert) return { act: 'convert', why: 'a known conversion' };
    if (g.how === 'convert') return { act: 'exclude', why: 'TAL has no conversion with a listed source for this unit' };
    if (g.how === 'notconv' && g.convert) return { act: '', why: `same kind of unit, so an exact conversion is offered; check these rows are the same test${a.id === 'hgb' && /^mg\//.test(g.unit) ? ' (hemoglobin in mg/dL is often plasma free hemoglobin, a different test)' : ''}: choose` };
    if (a.id === 'egfr' && g.key === 'mL/min') return { act: '', why: 'mL/min is usually a creatinine clearance, not an eGFR (mL/min/1.73m²): choose' };
    if (g.how === 'notconv') return { act: 'exclude', why: `a real unit, but not one ${a.name} can be converted from` };
    if (g.how === 'missing') return { act: '', why: 'no unit in the file: choose' };
    if (g.guess) return { act: '', why: `looks like a misspelling of ${g.guess}: choose` };
    return { act: '', why: 'TAL does not know this unit: choose' };
  }
  const chosenAct = (L, g) => { const u = (S.unitCh[L.lab] || {})[g.key]; return u != null ? { act: u, mine: true } : { act: unitSuggest(L, g).act, mine: false }; };
  function buildLabList() {
    const rows = labRows();
    const m = S.lab.map;
    const counts = new Map(), units = new Map(), uex = new Map();
    const single = $('singleName').value.trim() || 'Lab';
    let blankVal = 0;
    for (let i = S.lab.header + 1; i < rows.length; i++) {
      const r = rows[i]; if (!nonEmpty(r)) continue;
      // the project owner, Dec 18 2026: rows with a blank result value are removed first, so they are not in the name or unit counts
      if (m.value >= 0 && (r[m.value] == null || String(r[m.value]).trim() === '')) { blankVal++; continue; }
      const n = m.lab >= 0 ? String(r[m.lab] ?? '').trim() : single;
      counts.set(n, (counts.get(n) || 0) + 1);
      const u = m.unit >= 0 ? String(r[m.unit] ?? '').trim() : '';
      const um = units.get(n) || units.set(n, new Map()).get(n);
      um.set(u, (um.get(u) || 0) + 1);
      const ue = uex.get(n) || uex.set(n, new Map()).get(n);
      if (!ue.has(u)) { const v = E.parseValue(r[m.value]); if (v.kind === 'num' || v.kind === 'censored') ue.set(u, v.num); }
    }
    const names = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
    S.blankVal = blankVal;
    S.labCounts = counts; S.labNames = names; S.labUnits = units; S.labUnitEx = uex;
    S.unitCh = S.unitCh || {}; S.labStd = S.labStd || {};
    const cfg = {};
    for (const n of names) { const an = E.detectAnalyte(n); cfg[n] = S.labCfg[n] || { include: nameSuggest(n).keep, analyte: an, out: '', min: null, max: null }; }
    S.labCfg = cfg;
    renderLabList();
  }
  function renderNames() {
    const names = S.labNames, cfg = S.labCfg;
    const aOpts = (sel) => `<option value="">Not recognised</option>` + E.ANALYTES.map((a) => `<option value="${a.id}"${a.id === sel ? ' selected' : ''}>${esc(a.name)} (${esc(a.unit)})</option>`).join('');
    const nk = names.filter((n) => cfg[n].include).length;
    $('nameSum').textContent = (S.blankVal ? `${S.blankVal} row${S.blankVal === 1 ? '' : 's'} with a blank value ${S.blankVal === 1 ? 'was' : 'were'} removed first. ` : '') + `${names.length} lab name${names.length === 1 ? '' : 's'} found; keeping ${nk}, leaving out ${names.length - nk}${names.length - nk ? ` (${names.filter((n) => !cfg[n].include).reduce((t, n) => t + S.labCounts.get(n), 0)} rows)` : ''}.`;
    $('nameList').innerHTML = `<thead><tr><th>Name in the export</th><th>Rows</th><th>TAL reads it as</th><th>Your choice</th></tr></thead><tbody>` +
      names.map((n, i) => {
        const c = cfg[n]; const sg = nameSuggest(n); const sp = E.specimenOf(n);
        const sugTxt = sg.keep === c.include ? `TAL's suggestion${sg.why ? ': ' + sg.why : ''}` : `TAL suggests ${sg.keep ? 'keep' : 'leave out'}${sg.why ? ': ' + sg.why : ''}`;
        return `<tr data-i="${i}" class="${c.include ? '' : 'out'}"><td class="wrap-c">${esc(n || '(blank)')}${sp ? `<span class="pill ${sp === 'other fluid' ? 'fluid' : esc(sp)}">${esc(sp)}</span>` : ''}</td><td>${S.labCounts.get(n)}</td>` +
          `<td><select data-f="analyte" aria-label="Lab type for ${esc(n)}">${aOpts(c.analyte)}</select></td>` +
          `<td><select data-f="keep" aria-label="Keep or leave out ${esc(n)}"><option value="1"${c.include ? ' selected' : ''}>Keep</option><option value="0"${c.include ? '' : ' selected'}>Leave out</option></select><span class="src">${esc(sugTxt)}</span></td></tr>`;
      }).join('') + '</tbody>';
  }
  function renderUnits() {
    const Ls = unitGroups();
    let open = 0;
    const html = Ls.map((L) => {
      const a = L.a;
      const stdSel = !a && L.list.filter((g) => g.key !== '').length > 1
        ? ` <label class="small">Standard unit: <select data-f="std" data-lab="${esc(L.lab)}">${L.list.filter((g) => g.key !== '').map((g) => `<option value="${esc(g.key)}"${g.key === L.stdKey ? ' selected' : ''}>${esc(g.label)}</option>`).join('')}</select></label>` : '';
      const rows = L.list.map((g) => {
        const sg = unitSuggest(L, g); const ch = chosenAct(L, g);
        if (!ch.act) open++;
        const to = L.std || 'no unit';
        const opts = [['', 'Choose…'], ['default', `Keep as ${to}${g.key === L.stdKey || g.how === 'nounit' ? '' : ' (number not changed)'}`]];
        if (g.convert) opts.push(['convert', `Convert to ${to} (${g.convert.text.replace(/ \(.*\)$/, '')})`]);
        opts.push(['exclude', 'Leave out']);
        const spell = [...g.spell.entries()].sort((x, y) => y[1] - x[1]).map(([u, k]) => `${u ? '"' + esc(u) + '"' : '(blank)'} ${k}`).join(', ');
        let what = '';
        if (ch.act === 'convert' && g.convert) what = `${g.ex != null ? `${fmtN(g.ex)} ${esc(g.label)} → ${fmtN(g.convert.example(g.ex))} ${esc(to)}. ` : ''}Source: ${esc(g.convert.src)}`;
        else if (ch.act === 'default') what = g.key === L.stdKey || g.how === 'nounit' ? 'Used as it is.' : `The number is kept and read as ${esc(to)}${g.ex != null ? ` (${fmtN(g.ex)} stays ${fmtN(g.ex)} ${esc(to)})` : ''}. Marked for review.`;
        else if (ch.act === 'exclude') what = `${g.rows} row${g.rows === 1 ? '' : 's'} left out, counted in the report.`;
        const note = ch.mine ? (sg.act && sg.act !== ch.act ? `Your choice (TAL suggested ${ACT_LABEL[sg.act].toLowerCase()}: ${esc(sg.why)})` : 'Your choice') : sg.act ? `TAL's suggestion: ${esc(sg.why)}` : `<span class="bad">${esc(sg.why)}</span>`;
        return `<tr data-lab="${esc(L.lab)}" data-key="${esc(g.key)}" class="${ch.act ? '' : 'need'}"><td class="wrap-c"><b>${esc(g.label)}</b>${g.spell.size > 1 || (g.key && [...g.spell.keys()][0] !== g.label) ? `<br><span class="mute small">${spell}</span>` : ''}</td><td>${g.rows}</td>` +
          `<td><select data-f="uact" aria-label="Choice for unit ${esc(g.label)} of ${esc(L.lab)}">${opts.map(([v, t]) => `<option value="${v}"${v === ch.act ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select><span class="src">${note}</span></td><td class="wrap-c small">${what}</td></tr>`;
      }).join('');
      return `<div class="ulab"><h4>${esc(L.lab)} <span class="mute small">${a ? `standard unit ${esc(a.unit)}` : 'not a lab TAL knows'}${L.names.length > 1 ? ` · from ${L.names.length} names` : ''}</span>${stdSel}</h4><div class="scroll"><table class="labs stack units-t"><thead><tr><th>Unit in the file</th><th>Rows</th><th>Your choice</th><th>What happens</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
    }).join('');
    $('unitList').innerHTML = Ls.length ? html : '<p class="note">Keep at least one lab name above.</p>';
    $('unitSum').innerHTML = open ? `<span class="bad">${open} unit${open === 1 ? '' : 's'} still need${open === 1 ? 's' : ''} your choice before cleaning can run.</span>` : Ls.length ? '<span class="ok">Every unit has a choice.</span>' : '';
    S.unitOpen = open;
  }
  function renderLabList() {
    const names = S.labNames, cfg = S.labCfg;
    const plaus = $('plaus').checked;
    renderNames();
    renderUnits();
    $('labList').innerHTML = `<thead><tr><th>Name in the export</th><th>Plausibility limits (catch impossible values)</th><th>Name in your output</th></tr></thead><tbody>` +
      names.map((n, i) => {
        const c = cfg[n]; if (!c.include) return '';
        const a = c.analyte ? AN(c.analyte) : null;
        const lim = a ? S.rules[a.id] || {} : {};
        const dLo = a && plaus ? lim.min ?? a.min : '', dHi = a && plaus ? lim.max ?? a.max : '';
        const u = a ? a.unit : '';
        const src = a ? (plaus ? (/^judgement/i.test(a.src) ? 'Built-in limit: judgement, wide limit to catch errors' : 'Built-in limit, source: ' + a.src) : 'Built-in limits are off') : 'No built-in limit for this lab; type one to use it';
        const own = c.min != null || c.max != null;
        return `<tr data-i="${i}"><td class="wrap-c">${esc(n || '(blank)')}</td>` +
          `<td class="rng"><span class="row" style="gap:6px;flex-wrap:nowrap"><input class="w" type="number" step="any" data-f="min" placeholder="${esc(fmtN(dLo)) || 'lowest'}" value="${esc(fmtN(c.min))}" aria-label="Lowest value to keep for ${esc(n)}"><span>to</span><input class="w" type="number" step="any" data-f="max" placeholder="${esc(fmtN(dHi)) || 'highest'}" value="${esc(fmtN(c.max))}" aria-label="Highest value to keep for ${esc(n)}"><span class="mute small">${esc(u)}</span></span><span class="src">${own ? 'Your limit' + (a && plaus ? ` (built-in ${fmtN(dLo)} to ${fmtN(dHi)})` : '') : esc(src)}</span></td>` +
          `<td><input type="text" data-f="out" aria-label="Output name for ${esc(n)}" value="${esc(outName(c, n))}"></td></tr>`;
      }).join('') + '</tbody>';
    setChip(2, names.some((n) => cfg[n].include) && !S.unitOpen ? 'done' : 'warn');
    renderLabWin();
    changed();
  }
  function nameChange(e) {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const n = S.labNames[+tr.dataset.i]; const c = S.labCfg[n]; const f = e.target.dataset.f;
    if (f === 'keep') { c.include = e.target.value === '1'; renderLabList(); return; }
    if (f === 'analyte') { S.mapHistory = [...(S.mapHistory || []), { name: n, from: c.analyte ? AN(c.analyte).name : 'not recognised', to: e.target.value ? AN(e.target.value).name : 'not recognised', at: new Date().toISOString() }]; const oldName = outName(c, n); c.analyte = e.target.value; if (!c.out || c.out === oldName) c.out = ''; c.min = null; c.max = null; renderLabList(); return; }
    if (f === 'out') {
      const old = outName(c, n); c.out = e.target.value.trim(); const nw = outName(c, n);
      // unit choices belong to the lab in the output; carry them to the new name when no other kept name still uses the old one
      if (old !== nw && S.unitCh[old] && !S.labNames.some((m) => m !== n && S.labCfg[m].include && outName(S.labCfg[m], m) === old)) { S.unitCh[nw] = { ...S.unitCh[old], ...(S.unitCh[nw] || {}) }; delete S.unitCh[old]; }
      renderLabList(); return;
    }
    if (f === 'min' || f === 'max') { const v = e.target.value.trim(); c[f] = v === '' || isNaN(+v) ? null : +v; renderLabList(); return; }
  }
  // the full list of conversions TAL can use, with factors and sources (Dec 19 2026)
  $('convTable').innerHTML = `<thead><tr><th>Lab</th><th>Standard unit</th><th>From</th><th>Factor</th><th>Example</th><th>Source</th></tr></thead><tbody>` +
    E.conversionTable().map((r) => `<tr><td>${esc(r.lab)}</td><td>${esc(r.std)}</td><td class="wrap-c">${esc(r.from)}</td><td>${esc(r.factor)}</td><td class="wrap-c small">${esc(r.example)}</td><td class="wrap-c small">${esc(r.src)}</td></tr>`).join('') + '</tbody>';
  $('nameList').addEventListener('change', nameChange);
  $('labList').addEventListener('change', nameChange);
  $('unitList').addEventListener('change', (e) => {
    const f = e.target.dataset.f;
    if (f === 'std') { S.labStd[e.target.dataset.lab] = e.target.value; renderLabList(); return; }
    if (f !== 'uact') return;
    const tr = e.target.closest('tr[data-lab]'); if (!tr) return;
    const lab = tr.dataset.lab, key = tr.dataset.key;
    S.unitCh[lab] = { ...(S.unitCh[lab] || {}) };
    if (e.target.value) S.unitCh[lab][key] = e.target.value; else delete S.unitCh[lab][key];
    renderLabList();
  });
  // the choices the engine gets: every unit group of every kept lab, with your choice or TAL's suggestion
  function unitChoicesCfg() {
    const out = {};
    for (const L of unitGroups()) {
      const units = {};
      for (const g of L.list) { const ch = chosenAct(L, g); if (ch.act) units[g.key] = ch.act; }
      out[L.lab] = { units, ...(L.a ? {} : { defaultUnit: L.std }) };
    }
    return out;
  }
  $('plaus').addEventListener('change', () => { if (S.lab) renderLabList(); });
  // a different window for some labs, keyed by output name, since that is how labs are grouped
  function outNames() { return [...new Set((S.labNames || []).filter((n) => S.labCfg[n].include).map((n) => outName(S.labCfg[n], n)))]; }
  function renderLabWin() {
    const names = outNames();
    const b0 = $('before').value, a0 = $('after').value;
    $('labWinTable').innerHTML = names.length ? `<thead><tr><th>Lab</th><th>Days before</th><th>Days after</th></tr></thead><tbody>${names.map((nm) => { const w = S.labWin[nm] || {}; return `<tr data-n="${esc(nm)}"><td>${esc(nm)}</td><td><input class="w" type="number" min="0" step="1" data-f="before" placeholder="${esc(b0)}" value="${w.before ?? ''}" aria-label="Days before for ${esc(nm)}"></td><td><input class="w" type="number" min="0" step="1" data-f="after" placeholder="${esc(a0)}" value="${w.after ?? ''}" aria-label="Days after for ${esc(nm)}"></td></tr>`; }).join('')}</tbody>` : '<tbody><tr><td class="note">Tick a lab in step 2 first.</td></tr></tbody>';
    const n = Object.keys(labWindows()).length;
    $('winAdv').querySelector('summary').textContent = 'A different window for some labs' + (n ? ` (${n} set)` : '');
    if ($('testerBox').open) buildTestLabs();
  }
  $('labWinTable').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-n]'); if (!tr) return;
    const nm = tr.dataset.n, f = e.target.dataset.f, v = e.target.value.trim();
    const w = (S.labWin[nm] = S.labWin[nm] || {});
    w[f] = v === '' ? null : Math.max(0, Math.round(+v) || 0);
    if (w.before == null && w.after == null) delete S.labWin[nm];
    renderLabWin(); changed();
  });
  function labWindows() {
    const keep = new Set(outNames());
    const out = {};
    for (const [nm, w] of Object.entries(S.labWin)) if (keep.has(nm) && (w.before != null || w.after != null)) out[nm] = { before: w.before, after: w.after };
    return out;
  }

  /* ---------- step 3: anchors ---------- */
  function buildAnchorSources(guess) {
    const lb = S.lab.book;
    const others = lb.order.filter((n) => n !== S.lab.sheet);
    const opts = [];
    if (others.length) opts.push(`<option value="same">Another sheet in ${esc(lb.name)}</option>`);
    opts.push('<option value="file">A separate file</option>');
    $('aSrc').innerHTML = opts.join('');
    $('aSrc').value = others.length ? 'same' : 'file';
    if (guess) S.aBook = null;
    anchorSourceChanged();
  }
  function anchorBook() { return $('aSrc').value === 'same' ? S.lab.book : S.aBook; }
  function anchorSourceChanged() {
    const same = $('aSrc').value === 'same';
    $('aFileRow').hidden = same;
    const book = anchorBook();
    if (!book) { $('aSheetSel').innerHTML = ''; $('aMap').innerHTML = '<p class="note">Choose the file with the anchor dates.</p>'; $('aDates').innerHTML = ''; $('aCount').textContent = ''; S.anc = null; setChip(3, 'warn'); changed(); return; }
    const names = book.order.filter((n) => !(same && n === S.lab.sheet));
    $('aSheetSel').innerHTML = names.map((n) => `<option>${esc(n)}</option>`).join('');
    const want = /anchor|index|radiol|mri|scan|imag|start|drug|med|event|date|cohort|visit|surg|proc/i;
    $('aSheetSel').value = names.find((n) => want.test(n) && !/demog|key/i.test(n)) || names.find((n) => !/demog|key/i.test(n)) || names[0];
    $('aSheetWrap').hidden = names.length < 2 && !same;
    selectAnchorSheet();
  }
  function dateLikeCols(sh, header) {
    const hdr = sh.rows[header] || [];
    const body = sh.rows.slice(header + 1, header + 60).filter(nonEmpty);
    const out = [];
    for (let j = 0; j < hdr.length; j++) {
      const vals = body.map((r) => r[j]).filter((v) => v != null && v !== '');
      const ok = vals.filter((v) => pd(v) != null).length;
      if ((vals.length && ok / vals.length >= 0.6) || /date|time/i.test(String(hdr[j] ?? ''))) out.push(j);
    }
    return out;
  }
  function selectAnchorSheet() {
    const book = anchorBook();
    const sh = book.sheets[$('aSheetSel').value];
    if (!sh) return;
    const header = E.guessHeaderRow(sh.rows);
    const g = E.guessColumns(sh.rows[header] || [], ['mrn', 'adate', 'alabel']);
    S.anc = { sheet: $('aSheetSel').value, header, map: { mrn: g.mrn, alabel: g.alabel }, dates: g.adate >= 0 ? [g.adate] : [] };
    $('aHeader').value = header + 1 + sh.offset;
    renderAnchorMap();
  }
  function aSheet() { return anchorBook().sheets[S.anc.sheet]; }
  function renderAnchorMap() {
    const sh = aSheet();
    const hdr = sh.rows[S.anc.header] || [];
    $('aMap').innerHTML = `<label class="f"><b>MRN</b><select data-k="mrn">${colOptions(hdr, S.anc.map.mrn, false)}</select></label><label class="f"><b>Label <span class="mute">(optional)</span></b><select data-k="alabel">${colOptions(hdr, S.anc.map.alabel, true)}</select></label>`;
    const cand = [...new Set([...dateLikeCols(sh, S.anc.header), ...S.anc.dates])].filter((j) => j !== S.anc.map.mrn).sort((a, b) => a - b);
    $('aDates').innerHTML = cand.length ? cand.map((j) => `<label class="chk"><input type="checkbox" data-j="${j}"${S.anc.dates.includes(j) ? ' checked' : ''}> ${colName(j)} · ${esc(hdr[j] ?? '(blank)')}</label>`).join('') : '<p class="note">No date columns found on this sheet. Check the sheet and the header row.</p>';
    countAnchors();
  }
  function countAnchors() {
    const sh = aSheet(); const m = S.anc.map;
    const el = $('aCount');
    const hdr = sh.rows[S.anc.header] || [];
    const nm = (j) => `"${hdr[j] ?? colName(j)}"`;
    if (m.mrn < 0 || !S.anc.dates.length) {
      $('aFound').textContent = '';
      el.className = 'check bad'; el.textContent = `On sheet "${S.anc.sheet}" I couldn't find ${m.mrn < 0 ? 'an MRN column' : 'a date column'}. Pick it under "Change columns".`;
      $('aCols').open = true; S.ancSeveral = 0; setChip(3, 'warn'); changed(); return;
    }
    $('aFound').innerHTML = `Sheet <b>${esc(S.anc.sheet)}</b> · matched by MRN in column <b>${esc(nm(m.mrn))}</b> · anchor date from <b>${esc(S.anc.dates.map(nm).join(' and '))}</b>`;
    let ok = 0, bad = 0; const pts = new Set(); const perPt = new Map();
    for (let i = S.anc.header + 1; i < sh.rows.length; i++) {
      const r = sh.rows[i]; if (!nonEmpty(r)) continue;
      for (const j of S.anc.dates) {
        const v = r[j]; if (S.anc.dates.length > 1 && (v == null || String(v).trim() === '')) continue;
        const d = pd(v);
        if (d == null) bad++; else { ok++; const p = E.normMrn(r[m.mrn]); pts.add(p); const set = perPt.get(p) || perPt.set(p, new Set()).get(p); set.add(j + '|' + d); }
      }
    }
    S.ancSeveral = [...perPt.values()].filter((x) => x.size > 1).length;
    const labM = new Set(); const lr = labRows(); const lm = S.lab.map.mrn;
    if (lm >= 0) for (let i = S.lab.header + 1; i < lr.length; i++) if (lr[i]) labM.add(E.normMrn(lr[i][lm]));
    const both = [...pts].filter((p) => labM.has(p)).length;
    el.className = 'check ' + (ok && both ? 'good' : 'bad');
    el.textContent = `${ok} anchor date${ok === 1 ? '' : 's'} for ${pts.size} patient${pts.size === 1 ? '' : 's'}${bad ? `; ${bad} date${bad === 1 ? '' : 's'} can't be read and will be skipped` : ''}. ${both} of these patients are in the lab file.${!both && ok ? ' None match: check that both MRN columns hold the same kind of number.' : ''}`;
    if (bad > ok || (!both && ok)) $('aCols').open = true;
    setChip(3, ok && both ? 'done' : 'warn');
    changed();
  }

  /* ---------- step 5: demographics for eGFR ---------- */
  function buildDemoSources(guess) {
    const lb = S.lab.book;
    const others = lb.order.filter((n) => n !== S.lab.sheet);
    const opts = [];
    if (others.length) opts.push(`<option value="same">A sheet in ${esc(lb.name)}</option>`);
    opts.push('<option value="file">A separate file</option>');
    $('dSrc').innerHTML = opts.join('');
    $('dSrc').value = others.length ? 'same' : 'file';
    if (guess) S.dBook = null;
    demoSourceChanged();
  }
  function demoBook() { return $('dSrc').value === 'same' ? S.lab.book : S.dBook; }
  function demoSourceChanged() {
    const same = $('dSrc').value === 'same';
    $('dFileRow').hidden = same;
    const book = demoBook();
    if (!book) { $('dSheetSel').innerHTML = ''; $('dMap').innerHTML = ''; $('dCount').textContent = 'Choose the file with age and sex.'; S.demo = null; changed(); return; }
    const names = book.order.filter((n) => !(same && n === S.lab.sheet));
    $('dSheetSel').innerHTML = names.map((n) => `<option>${esc(n)}</option>`).join('');
    $('dSheetSel').value = names.find((n) => /demog|patient|age|sex|birth/i.test(n)) || names[0];
    selectDemoSheet();
  }
  function selectDemoSheet() {
    const sh = demoBook().sheets[$('dSheetSel').value];
    if (!sh) return;
    const header = E.guessHeaderRow(sh.rows);
    S.demo = { sheet: $('dSheetSel').value, header, map: E.guessColumns(sh.rows[header] || [], D_KEYS.map((k) => k[0])) };
    $('dHeader').value = header + 1 + sh.offset;
    renderDemoMap();
  }
  function dSheet() { return demoBook().sheets[S.demo.sheet]; }
  function renderDemoMap() {
    const hdr = dSheet().rows[S.demo.header] || [];
    $('dMap').innerHTML = D_KEYS.map(([k, l, req]) => `<label class="f"><b>${l}</b><select data-k="${k}">${colOptions(hdr, S.demo.map[k], !req)}</select></label>`).join('');
    countDemo();
  }
  function countDemo() {
    const m = S.demo.map, sh = dSheet(), el = $('dCount');
    if (m.mrn < 0 || m.sex < 0 || (m.dob < 0 && m.age < 0)) { el.className = 'check bad'; el.textContent = 'Pick the MRN, sex, and either birth date or age.'; changed(); return; }
    let n = 0, ok = 0;
    for (let i = S.demo.header + 1; i < sh.rows.length; i++) { const r = sh.rows[i]; if (!nonEmpty(r)) continue; n++; const sx = /^(f|m|female|male|woman|man|w)$/i.test(String(r[m.sex] ?? '').trim()); const ag = m.dob >= 0 ? pd(r[m.dob]) != null : r[m.age] != null && r[m.age] !== ''; if (sx && ag) ok++; }
    el.className = 'check ' + (ok ? 'good' : 'bad');
    el.textContent = `${ok} of ${n} patients have a readable sex and ${m.dob >= 0 ? 'birth date' : 'age'}.`;
    changed();
  }

  /* ---------- step chips ---------- */
  function setChip(n, state) {
    const c = document.querySelector(`.chip[data-s="${n}"]`); if (!c) return;
    c.classList.toggle('done', state === 'done'); c.classList.toggle('warn', state === 'warn');
    c.querySelector('i').textContent = state === 'done' ? '✓' : state === 'warn' ? '!' : '';
    c.setAttribute('aria-label', `${c.textContent.trim()}${state === 'done' ? ', ready' : state === 'warn' ? ', needs attention' : ''}`);
  }

  /* ---------- diagram ---------- */
  function drawViz() {
    const svg = $('vizSvg');
    const W = svg.clientWidth || 600, H = svg.clientHeight || 230;
    const before = Math.max(0, +$('before').value || 0), after = Math.max(0, +$('after').value || 0);
    const span = Math.max(before, after, 3);
    const lo = -before - span * 0.7 - 1, hi = after + span * 0.7 + 1;
    const x = (d) => 24 + ((d - lo) / (hi - lo)) * (W - 48);
    const yAxis = H - 58;
    const amode = amodeVal();
    const offs = [-before - Math.max(2, Math.round(span * 0.4)), -Math.round(before * 0.6), -Math.round(before * 0.15) - 0.6, Math.round(after * 0.45) + 0.4, after, after + Math.max(2, Math.round(span * 0.5))];
    const vals = [212, 188, 240, 175, 226, 260];
    const pts = offs.map((d, i) => ({ d, v: vals[i], inW: d >= -before && d <= after }));
    const pickM = $('pick').value;
    const inW = pts.filter((p) => p.inW);
    let chosen = [];
    if (amode === 'none') chosen = [];
    else if (pickM === 'nearest') { const b = [...inW].sort((a, c) => Math.abs(a.d) - Math.abs(c.d) || ($('prefer').value === 'before' ? a.d - c.d : c.d - a.d))[0]; chosen = b ? [b] : []; }
    else if (pickM === 'first') chosen = inW.slice(0, 1);
    else if (pickM === 'last') chosen = inW.slice(-1);
    else if (pickM === 'min') chosen = inW.length ? [inW.reduce((a, c) => (c.v < a.v ? c : a))] : [];
    else if (pickM === 'max') chosen = inW.length ? [inW.reduce((a, c) => (c.v > a.v ? c : a))] : [];
    else chosen = inW;
    const anchorName = amode === 'fixed' ? 'Fixed date' : TEXT.lab.anchor;
    let g = '';
    if (amode !== 'none') {
      g += `<rect x="${x(-before)}" y="22" width="${Math.max(2, x(after) - x(-before))}" height="${yAxis - 22}" rx="10" fill="#8fd3ff" fill-opacity=".14" stroke="#8fd3ff" stroke-opacity=".5"/>`;
      g += `<text x="${x(-before) + 8}" y="40" fill="#8fd3ff" font-size="13">${before} day${before === 1 ? '' : 's'} before</text>`;
      g += `<text x="${x(after) - 8}" y="40" fill="#8fd3ff" font-size="13" text-anchor="end">${after} after</text>`;
      g += `<line x1="${x(0)}" x2="${x(0)}" y1="14" y2="${yAxis + 8}" stroke="#ffffff" stroke-width="2"/>`;
      g += `<text x="${x(0)}" y="${yAxis + 28}" fill="#ffffff" font-size="14" font-weight="600" text-anchor="middle">${esc(anchorName)}</text>`;
    }
    g += `<line x1="16" x2="${W - 16}" y1="${yAxis}" y2="${yAxis}" stroke="#5f84a8" stroke-width="1.5"/>`;
    const single = chosen.length === 1;
    pts.forEach((p) => {
      const isC = chosen.includes(p);
      const cx = x(p.d), cy = yAxis - 22 - ((p.v - 160) / 110) * (yAxis - 80);
      const col = amode === 'none' ? '#8fd3ff' : isC ? '#ff5c8a' : p.inW ? '#8fd3ff' : '#5f84a8';
      g += `<line x1="${cx}" x2="${cx}" y1="${cy}" y2="${yAxis}" stroke="${col}" stroke-opacity=".5"/>`;
      if (amode !== 'none' && !p.inW) g += `<circle cx="${cx}" cy="${cy}" r="6" fill="none" stroke="${col}" stroke-width="2"/>`;
      else g += `<circle cx="${cx}" cy="${cy}" r="${isC ? 9 : 6}" fill="${col}"/>`;
      if (isC) g += `<circle cx="${cx}" cy="${cy}" r="14" fill="none" stroke="#ff5c8a" stroke-width="2"/>`;
      g += `<text x="${cx}" y="${cy - (isC ? 20 : 14)}" fill="${amode === 'none' || p.inW ? '#f3f8fd' : '#7d9ab6'}" font-size="12" font-weight="${isC ? 700 : 400}" text-anchor="middle">${p.v}${isC && single ? ' picked' : ''}</text>`;
    });
    if (amode !== 'none' && ['mean', 'median'].includes(pickM) && inW.length) {
      const vs = inW.map((p) => p.v).sort((a, b) => a - b);
      const v = pickM === 'mean' ? vs.reduce((s, a) => s + a, 0) / vs.length : vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2;
      const cy = yAxis - 22 - ((v - 160) / 110) * (yAxis - 80);
      g += `<line x1="${x(-before)}" x2="${x(after)}" y1="${cy}" y2="${cy}" stroke="#ff5c8a" stroke-width="2" stroke-dasharray="6 5"/><text x="${x(after) + 6}" y="${cy + 4}" fill="#ff5c8a" font-size="12">${pickM} ${Math.round(v)}</text>`;
    }
    g += `<text x="16" y="${H - 6}" fill="#a8c2db" font-size="12">earlier</text><text x="${W - 16}" y="${H - 6}" fill="#a8c2db" font-size="12" text-anchor="end">later</text>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = g;
    const capByPick = { nearest: 'the one nearest the anchor', first: 'the first one in the window', last: 'the last one in the window', min: 'the lowest one in the window', max: 'the highest one in the window', mean: 'the mean of all in the window', median: 'the median of all in the window', all: 'every one in the window' };
    $('vizCap').textContent = amode === 'none' ? 'Clean only: every usable result is kept; nothing is matched to a date.' : `Example: filled dots fall inside the window, hollow dots outside. Your table gets ${capByPick[pickM]} (ringed in pink).`;
  }
  new ResizeObserver(() => { drawViz(); if (S.res) { drawCoverage(); drawTimeline(); } }).observe($('vizSvg'));

  /* ---------- run ---------- */
  let timer = null;
  function changed() {
    drawViz();
    $('preferWrap').hidden = $('pick').value !== 'nearest';
    setChip(4, $('egfr').checked && !(S.demo && S.demo.map.mrn >= 0) ? 'warn' : S.res ? 'done' : '');
    winMsg();
    oneSummary();
    testStale();
    if (S.ran) {
      clearTimeout(timer);
      if (bigData()) { $('runMsg').innerHTML = '<span class="mute">Settings changed. Press Run to update the results.</span>'; markStale(); }
      else timer = setTimeout(() => doRun(true), 400);
    }
  }
  // above this many lab rows, results update only when Run is pressed, so the page never freezes on each change
  const BIG = 40000;
  function bigData() { const sh = S.lab && S.lab.book && S.lab.book.sheets[S.lab.sheet]; return !!(sh && sh.rows.length > BIG); }
  function markStale() { const r = $('results'); if (r) r.classList.add('stale'); }
  function config() {
    const amode = amodeVal();
    const lm = S.lab.map;
    if (lm.mrn < 0 || lm.value < 0 || lm.date < 0) return { err: 'In step 1, pick the MRN, result value and result date columns.', step: 1 };
    if (!Object.values(S.labCfg).some((c) => c.include)) return { err: 'In step 2, keep at least one lab name.', step: 2 };
    renderUnits();
    if (S.unitOpen) return { err: `In step 2, choose what to do with ${S.unitOpen} unit${S.unitOpen === 1 ? '' : 's'} marked "Choose…". Cleaning runs once every unit has a choice.`, step: 2 };
    const cfg = {
      labRows: labRows(), labHeader: S.lab.header, labRowOffset: labOffset(), labMap: S.lab.map, labs: S.labCfg, singleLabName: $('singleName').value.trim() || 'Lab', dateOrder: dateOrder(), dateOrders: { ...S.dateAns },
      anchorMode: amode, before: Math.max(0, +$('before').value || 0), after: Math.max(0, +$('after').value || 0), labWin: labWindows(), pick: $('pick').value, prefer: $('prefer').value,
      calendar: $('calendar').checked, dup: { exact: $('dedupe').checked, perDay: $('perDay').checked, keep: $('dayKeep').value }, conflict: $('conflict').value, multi: $('multi').value, plausibility: $('plaus').checked, censored: $('censored').value, rules: S.rules,
      censAgg: $('censAgg').value, restore: S.restore || [], mapHistory: S.mapHistory || [],
      unitChoices: unitChoicesCfg(), unitReview: true, nameReview: true, keepLeftOut: $('keepOut').checked,
      kbase: $('kbase').value, kLook: $('kLook').value.trim() === '' ? null : Math.max(0, +$('kLook').value || 0),
      extra: { on: $('extra').checked, days: Math.max(1, +$('fuDays').value || 7) },
      deid: { on: $('deid').checked, prefix: $('prefix').value.trim(), digits: Math.min(8, Math.max(2, +$('digits').value || 4)), shift: $('shift').checked, shiftMax: Math.max(1, +$('shiftMax').value || 30), key: S.key ? S.key.rows : null },
      random: prng(seed0),
    };
    if (amode === 'sheet') {
      if (!S.anc || !anchorBook()) return { err: 'In step 3, choose where the anchor dates are.', step: 3 };
      if (S.anc.map.mrn < 0 || !S.anc.dates.length) return { err: 'In step 3, pick the MRN column and tick a date column.', step: 3 };
      const hdr = aSheet().rows[S.anc.header] || [];
      Object.assign(cfg, { anchorRows: aSheet().rows, anchorHeader: S.anc.header, anchorRowOffset: aSheet().offset, anchorMap: { mrn: S.anc.map.mrn, dates: S.anc.dates.map((j) => ({ col: j, name: String(hdr[j] ?? colName(j)).trim() })), label: S.anc.map.alabel } });
    } else if (amode === 'fixed') {
      const d = E.parseDate($('fixedDate').value);
      if (d == null) return { err: 'In step 3, enter the date.', step: 3 };
      Object.assign(cfg, { fixedDate: d, fixedLabel: $('fixedLabel').value.trim() });
    }
    if ($('egfr').checked) {
      if (!S.demo || !demoBook()) return { err: 'In step 4, under Extras, choose where age and sex are, or untick eGFR.', step: 4 };
      const m = S.demo.map;
      if (m.mrn < 0 || m.sex < 0 || (m.dob < 0 && m.age < 0)) return { err: 'In step 4, under Extras, pick the MRN, sex, and birth date or age columns.', step: 4 };
      Object.assign(cfg, { egfr: true, demo: { rows: dSheet().rows, header: S.demo.header, map: m } });
    }
    return cfg;
  }
  // Second pass (Dec 2026, "stop, ask, save answer"): a date column that could be read either way stops the run; these
  // buttons ask once per column, and the answer is kept in S.dateAns (saved in the setup file) and named in the log.
  function dateAskHtml(e) {
    return `<span class="err">${esc(e.message)}</span>${e.dateAsk.map((a) => `<div style="margin:6px 0">Dates in <b>${esc(a.name)}</b>, like <b>${esc(a.example)}</b>${a.mixed ? ' (some dates in this column fit each order, so some stay unreadable either way)' : ''}: <button class="btn alt" type="button" data-dkey="${esc(a.key)}" data-dord="dmy">Day first${a.dmy ? ` (${esc(a.dmy)})` : ''}</button> <button class="btn alt" type="button" data-dkey="${esc(a.key)}" data-dord="mdy">Month first${a.mdy ? ` (${esc(a.mdy)})` : ''}</button></div>`).join('')}`;
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-dkey]'); if (!b) return;
    S.dateAns = { ...S.dateAns, [b.dataset.dkey]: b.dataset.dord === 'dmy' ? 'dmy' : 'mdy' };
    if (b.closest('#tMsg')) { $('tMsg').textContent = 'Answer kept. Press the button again.'; return; }
    doRun(false);
  });
  function doRun(auto) {
    const cfg = config();
    if (cfg.err) { $('runMsg').innerHTML = `<span class="err">${esc(cfg.err)}</span>`; if (!auto) { goStep(cfg.step > 3 ? 4 : cfg.step); $('recipeMsg').hidden = false; $('recipeMsg').innerHTML = `<span class="err">${esc(cfg.err)}</span>`; if (cfg.step >= 4) $('moreBox').open = true; } return; }
    $('runMsg').innerHTML = '<span class="mute">Working…</span>'; $('recipeMsg').hidden = true;
    setTimeout(() => {
      try {
        const t0 = performance.now();
        S.res = E.run(cfg);
        const now = new Date();
        S.runStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
        S.ran = true;
        renderResults();
        $('runMsg').innerHTML = `<span class="ok">Done in ${Math.max(1, Math.round(performance.now() - t0))} ms.</span> <span class="mute">${bigData() ? 'Press Run again after you change a setting.' : 'Results update as you change settings.'}</span>`;
        if (S.res.nConf) $('runMsg').innerHTML += ` <span>${S.res.nConf} picked result${S.res.nConf > 1 ? 's' : ''} had a second, different value at the same time. <button type="button" class="btn alt" data-conf="1">Choose which to use</button></span>`;
        if (!auto && $('autoTal').checked && window.RT) toData(true);
        if (!auto) { goStep(4); $('results').scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' }); }
      } catch (e) {
        if (e.dateAsk) { $('runMsg').innerHTML = dateAskHtml(e); if (!auto) goStep(4); }
        else $('runMsg').innerHTML = `<span class="err">Something went wrong: ${esc(e.message)}</span>`;
      }
    }, 20);
  }
  function bar(label, n, total, pink, widthPct) {
    const pct = widthPct != null ? widthPct : total ? Math.round((n / total) * 100) : 0;
    return `<div class="b"><span>${esc(label)}</span><div class="track"><div class="fill${pink ? ' p' : ''}" style="width:${pct}%"></div></div><span>${n}${total ? ` <span class="mute">/ ${total}</span>` : ''}</span></div>`;
  }
  const word = () => (S.res && (S.res.mode === 'fixed' || (S.res.multi !== 'each' && !S.res.multiType)) ? 'patient' : 'anchor date');
  function renderResults() {
    const R = S.res;
    $('results').hidden = false;
    $('results').classList.remove('stale');
    const used = R.recs.filter((r) => !r.excluded && typeof r.row === 'number').length;
    const raw = R.recs.filter((r) => typeof r.row === 'number').length;
    const flagged = R.recs.filter((r) => r.flags.length).length;
    const nLabs = R.labs.length;
    if (R.mode === 'none') {
      $('resHead').textContent = `${used} clean results across ${nLabs} lab${nLabs === 1 ? '' : 's'}`;
      $('resSub').textContent = `${raw - used} rows were left out and ${flagged} rows carry a flag. Nothing was matched to a date.`;
    } else {
      const M = R.missing;
      $('resHead').textContent = `${R.wide.length} ${word()}s, one value per lab: ${M.cells - M.na} of ${M.cells} filled`;
      $('resSub').textContent = `Window ${E.winText(R.defW)}${Object.keys(labWindows()).length ? ', with some labs on their own window' : ''}. ${R.full} ${word()}s have every lab. ${raw - used} lab rows were left out by cleaning and ${flagged} carry a flag.`;
    }
    const tiles = [[raw, 'lab rows read'], [used, 'rows used'], [flagged, 'rows with a flag']];
    if (R.mode !== 'none') tiles.push([R.wide.length, word() + 's'], [R.nPatients, 'patients']);
    if (R.egfr) tiles.push([R.egfr.made, 'eGFR values calculated']);
    $('tiles').innerHTML = tiles.map(([n, l]) => `<div class="tile"><b>${n}</b><span>${esc(l)}</span></div>`).join('');
    renderReview(R);
    const perLab = new Map(); for (const r of R.recs) { const c = perLab.get(r.lab) || perLab.set(r.lab, [0, 0]).get(r.lab); c[1]++; if (!r.excluded) c[0]++; }
    $('matchBars').innerHTML = R.mode === 'none' ? `<h3>Rows used per lab</h3>${R.labs.map((l) => { const c = perLab.get(l) || [0, 0]; return bar(l, c[0], c[1]); }).join('')}` :
      `<h3>Filled per lab</h3>${R.labs.map((l) => bar(l, R.stats[l].hit, R.stats[l].anchors)).join('')}`;
    const ex = Object.entries(R.exCounts).sort((a, b) => b[1] - a[1]);
    const mx = Math.max(1, ...ex.map((e) => e[1]));
    const conv = Object.entries(R.noteCounts).filter(([k]) => /converted/.test(k)).reduce((s, [, n]) => s + n, 0);
    const refBad = R.recs.filter((r) => r.refBad).length;
    $('exBars').innerHTML = `<h3>Left out by cleaning, and why</h3>${ex.length ? ex.map(([k, n]) => bar(k, n, 0, true, Math.max(4, Math.round((n / mx) * 100)))).join('') : '<p class="note">Nothing was left out.</p>'}${conv ? `<p class="note" style="margin-top:10px">${conv} values were converted to a common unit.</p>` : ''}${refBad ? `<p class="note">${refBad === 1 ? '1 row has a reference range that doesn\'t' : refBad + ' rows have reference ranges that don\'t'} fit the unit. They're in the Flagged rows table.</p>` : ''}`;
    $('saveKey').hidden = !R.deid;
    $('saveNote').textContent = `Each Excel file has one sheet. "Save main table" is ${R.mode === 'none' ? 'the clean results' : `one row per ${word()} that has a value`}${R.deid ? ', with study IDs' : ', by MRN'}. "Save all tables" is a .zip with one file per table: ${R.mode === 'none' ? '' : 'every matched value with its date and flags, the missing-data report, coverage by lab and by window size, results per MRN, '}the plausibility limits used, every kept row, the flagged rows, a methods paragraph, a data dictionary and a log of every rule applied.`;
    $('log').innerHTML = R.log.map((l) => `<li>${esc(l)}</li>`).join('') + `<li>Run at ${esc(S.runStamp)}.</li>`;
    $('saveMsg').textContent = '';
    $('covWrap').hidden = R.mode === 'none';
    renderMissing(R);
    renderMrnCov(R);
    renderPlaus(R);
    $('t-pt').hidden = R.mode === 'none';
    if (R.mode === 'none' && $('t-pt').getAttribute('aria-selected') === 'true') selectTab('t-over');
    drawCoverage();
    if (R.mode !== 'none') renderWinTable(R);
    buildPtList();
    S.tables = E.tables(R);
    const cur = $('tabSel').value;
    $('tabSel').innerHTML = S.tables.map((t, i) => `<option value="${i}">${esc(t.name)} (${t.rows.length} rows)</option>`).join('');
    const keep = S.tables.findIndex((t) => cur && S.tables[+cur] && t.name === S.tables[+cur].name);
    $('tabSel').value = String(Math.max(0, keep));
    renderTablePreview();
    renderMethods();
  }

  // Labs second pass: what to check before saving, with every number opening the rows behind it
  function renderReview(R) {
    const box = $('revBox'); if (!box) return;
    const S0 = R.summary || { counts: {}, labels: {} };
    const show = E.REVIEW_KEYS.filter((k) => ['imported', 'accepted', 'review', 'excluded'].includes(k.key) || S0.counts[k.key]);
    box.innerHTML = `<h3 style="margin-top:0">Check before saving</h3><p class="note">Every row is counted here. ${R.keepLeftOut ? 'The saved files keep every row, the left-out ones too.' : 'The saved files hold only the rows that were kept; tick "Also save the left-out rows" in step 2 to keep the others for checking.'} Accepted rows are used as they are; rows that need review are used, but check the reason; excluded rows are never used in numbers. Press a number to see its rows.</p>` +
      `<div class="revgrid">${show.map((k) => `<button type="button" class="btn alt revbtn" data-rk="${k.key}"${S.revKey === k.key ? ' aria-pressed="true"' : ''}><b>${S0.counts[k.key] ?? 0}</b> ${esc(k.label)}</button>`).join('')}</div>` +
      ((R.idAttn || []).length ? `<p class="note"><b>Patient IDs needing attention:</b> ${R.idAttn.map((g) => `${esc(g.why)} (${g.count || g.ids.length}${R.deid ? '' : ': ' + esc(g.ids.slice(0, 6).join(', ')) + ((g.count || g.ids.length) > 6 ? ', …' : '')})`).join('; ')}</p>` : '') +
      `<div id="revRows"></div>`;
    if (S.revKey) renderRevRows(R, S.revKey);
  }
  function renderRevRows(R, key) {
    const el = $('revRows'); if (!el) return;
    const rows = E.reviewRows(R, key);
    const cap = 300;
    const idOf = (r) => (R.deid ? R.pid(r.mrn) : r.mrn);
    el.innerHTML = `<h4>${esc((E.REVIEW_KEYS.find((k) => k.key === key) || {}).label || '')}: ${rows.length} rows${rows.length > cap ? ` (first ${cap} shown; all are in the Clean rows detail sheet)` : ''}</h4>` +
      `<div class="scroll"><table class="stack"><thead><tr><th>Row</th><th>${R.deid ? 'Study ID' : 'Patient ID'}</th><th>Lab</th><th>Original value</th><th>Original unit</th><th>Clean value</th><th>Status</th><th>Reason</th><th></th></tr></thead><tbody>` +
      rows.slice(0, cap).map((r) => {
        const canRestore = r.excluded === 'outside plausibility limit';
        const act = canRestore ? `<input type="text" data-rr="${esc(String(r.row))}" placeholder="reason (required)" aria-label="Reason to restore row ${esc(String(r.row))}"> <button type="button" class="btn alt" data-restore="${esc(String(r.row))}">Restore</button>` : r.restored ? `<button type="button" class="btn alt" data-unrestore="${esc(String(r.row))}">Undo restore</button>` : '';
        return `<tr><td>${esc(String(r.row))}</td><td>${esc(idOf(r))}</td><td>${esc(r.lab)}</td><td>${esc(R.deid && r.kind === 'text' ? '[text removed]' : String(r.rawValue ?? ''))}</td><td>${esc(String(r.rawUnit ?? ''))}</td><td>${esc(r.num == null ? '' : r.qual + r.num)} ${esc(r.unit || '')}</td><td>${esc(r.status || '')}</td><td class="wrap-c">${esc(R.deid ? E.scrubText(r.reason || '') : r.reason || '')}</td><td>${act}</td></tr>`;
      }).join('') + '</tbody></table></div>';
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rk]');
    if (b && S.res) { S.revKey = S.revKey === b.dataset.rk ? '' : b.dataset.rk; renderReview(S.res); return; }
    const rb = e.target.closest('[data-restore]');
    if (rb && S.res) {
      const row = rb.dataset.restore; const inp = [...document.querySelectorAll('[data-rr]')].find((x) => x.dataset.rr === row); const why = inp ? inp.value.trim() : '';
      if (!why) { if (inp) { inp.classList.add('err'); inp.focus(); } $('runMsg').innerHTML = '<span class="err">Type a reason before restoring a value.</span>'; return; }
      const rec = S.res.recs.find((r) => String(r.row) === row);
      S.restore = [...(S.restore || []).filter((x) => String(x.row) !== row), { row, reason: why, lab: rec ? rec.labOrig : '', value: rec ? String(rec.rawValue ?? '').trim() : '' }];
      doRun(); return;
    }
    const ub = e.target.closest('[data-unrestore]');
    if (ub && S.res) { S.restore = (S.restore || []).filter((x) => String(x.row) !== ub.dataset.unrestore); doRun(); }
  });
  // the project owner, Dec 18 2026 round 2: per MRN, how many results the lab file has, after cleaning, and inside the window
  function renderMrnCov(R) {
    const M = R.mrnCov;
    $('mrnWrap').hidden = !M;
    if (!M) return;
    const L1 = R.labs.length === 1;
    const t = R.labs.map((l) => { const x = M.tot[l]; return `${L1 ? '' : esc(l) + ': '}${x.anyRaw} have a result in the lab file, ${x.anyClean} after cleaning, ${x.anyWin} inside the window`; }).join('; ');
    $('mrnNote').textContent = `${M.nAnchorMrn} MRN${M.nAnchorMrn === 1 ? '' : 's'} in the anchor dates. ${t}. ${M.notInLab} ${M.notInLab === 1 ? 'is' : 'are'} not in the lab file at all, and ${M.labOnly} MRN${M.labOnly === 1 ? '' : 's'} in the lab file ${M.labOnly === 1 ? 'has' : 'have'} no anchor date. Results are counted once per date and value. The MRN coverage sheet in the workbook lists every MRN.`;
    const only = $('mrnZero').checked;
    const rows = M.rows.filter((r) => !only || (r.inAnchor && R.labs.every((l) => !r.per[l].win)));
    const cap = 200;
    const head = R.labs.flatMap((l) => (L1 ? ['In the lab file', 'After cleaning', 'Inside the window'] : [`${l}: lab file`, `${l}: clean`, `${l}: window`]));
    $('mrnTable').innerHTML = `<thead><tr><th>${R.deid ? 'Study ID' : 'MRN'}</th><th>Anchor file</th><th>Lab file</th>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>` +
      rows.slice(0, cap).map((r) => `<tr><td>${esc(r.id)}</td><td>${r.inAnchor ? 'Yes' : 'No'}</td><td>${r.inLab ? 'Yes' : '<span class="bad">No</span>'}</td>${R.labs.map((l) => `<td>${r.per[l].raw}</td><td>${r.per[l].clean}</td><td>${r.per[l].win || (r.inAnchor ? '<span class="bad">0</span>' : 0)}</td>`).join('')}</tr>`).join('') + '</tbody>';
    $('mrnMore').textContent = rows.length > cap ? `Showing the first ${cap} of ${rows.length}. All are in the MRN coverage sheet.` : '';
  }
  $('mrnZero').addEventListener('change', () => { if (S.res) renderMrnCov(S.res); });
  function renderPlaus(R) {
    const P = E.plausRows(R);
    $('plWrap').hidden = !P.length;
    $('plTable').innerHTML = `<thead><tr><th>Lab</th><th>Range kept</th><th>Used</th><th>Where it comes from</th><th>Rows removed</th></tr></thead><tbody>` +
      P.map((r) => `<tr><td>${esc(r.lab)}</td><td>${r.lo ?? '…'} to ${r.hi ?? '…'} ${esc(r.unit)}</td><td>${r.used ? 'Yes' : 'No, built-in limits are off'}</td><td class="wrap-c small">${esc(r.src)}</td><td>${r.removed}${r.removed ? ` (${r.below} below, ${r.above} above)` : ''}${r.restored ? `; ${r.restored} restored by you` : ''}</td></tr>`).join('') + '</tbody>';
  }
  function renderWinTable(R) {
    const W = E.windowCoverage(R);
    $('winTable').innerHTML = `<thead><tr><th>Window</th>${R.labs.map((l) => `<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>` +
      W.rows.map((r) => `<tr${r.mine ? ' class="tot"' : ''}><td>${esc(r.label)}</td>${R.labs.map((l) => `<td>${r.per[l].n} (${r.per[l].pct === '' ? '0' : r.per[l].pct}%)</td>`).join('')}</tr>`).join('') + '</tbody>';
  }
  function renderMissing(R) {
    const M = R.missing;
    $('missWrap').hidden = !M;
    if (!M) return;
    const p = (n, t) => (t ? (Math.round((n / t) * 1000) / 10).toFixed(1) : '0.0') + '%';
    const why = M.reasons.filter((k) => M.per.some((x) => x.why[k]));
    $('missNote').textContent = `${M.na} of ${M.cells} lab cells are empty (${p(M.na, M.cells)}). ${M.rowsAny} of ${M.rows} ${word()}s are missing at least one lab.`;
    const cleanTxt = (x) => Object.entries(x.cleanWhy || {}).map(([k, n]) => `${n} ${k}`).join(', ');
    $('missTable').innerHTML = `<thead><tr><th>Lab</th><th>Filled</th><th>Missing</th><th>%</th>${why.map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>` +
      M.per.map((x) => `<tr><td>${esc(x.lab)}</td><td>${x.have}</td><td>${x.na}</td><td>${p(x.na, x.total)}</td>${why.map((k) => `<td${k === M.reasons[3] && x.why[k] ? ` title="${esc(cleanTxt(x))}"` : ''}>${x.why[k] || ''}</td>`).join('')}</tr>`).join('') +
      `<tr class="tot"><td>All labs</td><td>${M.cells - M.na}</td><td>${M.na}</td><td>${p(M.na, M.cells)}</td>${why.map((k) => `<td>${M.per.reduce((t, x) => t + (x.why[k] || 0), 0) || ''}</td>`).join('')}</tr></tbody>`;
  }

  /* ---------- coverage chart ---------- */
  function drawCoverage() {
    const R = S.res;
    if (!R || R.mode === 'none') return;
    const svg = $('covSvg');
    const W = svg.clientWidth || 700, H = svg.clientHeight || 280;
    const cur = Math.max(R.defW.before, R.defW.after);
    const maxD = Math.max(14, Math.min(120, cur * 3 + 7));
    const cov = E.coverage(R, maxD);
    const L = 44, Rr = 16, T = 14, B = 36;
    const x = (d) => L + (d / maxD) * (W - L - Rr), y = (p) => T + (1 - p) * (H - T - B);
    let g = '';
    for (const p of [0, 0.25, 0.5, 0.75, 1]) g += `<line x1="${L}" x2="${W - Rr}" y1="${y(p)}" y2="${y(p)}" stroke="#24527f" stroke-width="1"/><text x="${L - 8}" y="${y(p) + 4}" fill="#a8c2db" font-size="12" text-anchor="end">${p * 100}%</text>`;
    const step = maxD <= 30 ? 5 : maxD <= 60 ? 10 : 20;
    for (let d = 0; d <= maxD; d += step) g += `<text x="${x(d)}" y="${H - 16}" fill="#a8c2db" font-size="12" text-anchor="middle">${d}</text>`;
    g += `<text x="${(L + W - Rr) / 2}" y="${H - 2}" fill="#a8c2db" font-size="12" text-anchor="middle">days allowed on each side of the ${'anchor date'}</text>`;
    g += `<line x1="${x(cur)}" x2="${x(cur)}" y1="${T}" y2="${H - B}" stroke="#f3f8fd" stroke-dasharray="4 4"/><text x="${x(cur) + 6}" y="${T + 12}" fill="#f3f8fd" font-size="12">your window reaches ${cur} day${cur === 1 ? '' : 's'}</text>`;
    const labs = R.labs;
    labs.forEach((l, i) => {
      const c = COLORS[i % COLORS.length];
      const pts = cov[l].map((p, d) => `${x(d).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
      g += `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round"${i % 2 ? ' stroke-dasharray="7 4"' : ''}/>`;
      g += `<circle cx="${x(cur)}" cy="${y(cov[l][cur])}" r="4.5" fill="${c}"/>`;
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = g;
    $('covLegend').innerHTML = labs.map((l, i) => `<span><b style="background:${COLORS[i % COLORS.length]}"></b>${esc(l)} ${Math.round(cov[l][cur] * 100)}%</span>`).join('');
    // the most useful widening
    const gain = labs.map((l) => ({ l, now: cov[l][cur], wider: cov[l][Math.min(maxD, cur + 7)] })).sort((a, b) => b.wider - b.now - (a.wider - a.now))[0];
    const n = R.stats[gain.l].anchors;
    $('covNote').textContent = gain && gain.wider - gain.now > 0.005 ? `Allowing 7 more days on each side would add ${Math.round((gain.wider - gain.now) * n)} ${word()}s with a ${gain.l} result. The dot on each line is where your window is now; the curves treat the window as the same on both sides.` : 'Widening the window by a week would add few results. The dot on each line is where your window is now.';
  }

  /* ---------- patient check ---------- */
  function buildPtList() {
    const R = S.res;
    if (!R || R.mode === 'none') return;
    const only = $('ptGaps').checked;
    const allPt = R.wide.map((w, i) => ({ w, i, a: R.anchors[i] })).filter((x) => !only || R.labs.some((l) => !(x.w.cells[l] || {}).n));
    // a list of tens of thousands of choices is slow to draw; the first 1,500 are enough to check by eye
    S.ptList = allPt.length > 1500 ? allPt.slice(0, 1500) : allPt;
    S.ptMore = allPt.length - S.ptList.length;
    $('ptMoreNote').hidden = !S.ptMore;
    $('ptMoreNote').textContent = S.ptMore ? `Showing the first ${S.ptList.length.toLocaleString()} of ${allPt.length.toLocaleString()}. Every one is in the saved files.` : '';
    if (S.ptIdx >= S.ptList.length) S.ptIdx = 0;
    $('ptSel').innerHTML = S.ptList.map((x, k) => `<option value="${k}">${esc(x.w.id)} · ${esc(E.fmtDate(x.w.date))}${x.w.type ? ' · ' + esc(x.w.type) : ''}${x.w.label ? ' · ' + esc(R.deid ? E.scrubText(x.w.label) : x.w.label) : ''} · ${R.labs.filter((l) => (x.w.cells[l] || {}).n).length}/${R.labs.length} labs</option>`).join('') || '<option>No anchors to show</option>';
    $('ptSel').value = String(S.ptIdx);
    drawTimeline();
  }
  function drawTimeline() {
    const R = S.res;
    if (!R || R.mode === 'none' || !S.ptList || !S.ptList.length) { $('tlSvg').innerHTML = ''; $('ptTable').innerHTML = ''; return; }
    const { w, a } = S.ptList[S.ptIdx];
    const svg = $('tlSvg');
    const W = svg.clientWidth || 700;
    const labs = R.labs;
    const rowH = 54, T = 34, B = 34, L = Math.min(170, Math.max(110, W * 0.2));
    const H = T + labs.length * rowH + B;
    const maxB = Math.max(...labs.map((l) => R.winOf(l).before)), maxA = Math.max(...labs.map((l) => R.winOf(l).after), R.extra ? R.extra.fu : 0);
    const pad = Math.max(3, Math.round((maxB + maxA) * 0.35));
    const lo = -maxB - pad, hi = maxA + pad;
    const x = (d) => L + ((Math.max(lo, Math.min(hi, d)) - lo) / (hi - lo)) * (W - L - 18);
    let g = `<line x1="${x(0)}" x2="${x(0)}" y1="${T - 18}" y2="${H - B + 6}" stroke="#f3f8fd" stroke-width="2"/><text x="${x(0)}" y="${T - 22}" fill="#f3f8fd" font-size="13" font-weight="600" text-anchor="middle">${esc(TEXT.lab.anchor)} ${esc(E.fmtDate(w.date))}</text>`;
    const step = hi - lo <= 20 ? 2 : hi - lo <= 50 ? 5 : 10;
    for (let d = Math.ceil(lo / step) * step; d <= hi; d += step) g += `<line x1="${x(d)}" x2="${x(d)}" y1="${H - B}" y2="${H - B + 5}" stroke="#5f84a8"/><text x="${x(d)}" y="${H - B + 19}" fill="#a8c2db" font-size="11" text-anchor="middle">${d > 0 ? '+' : ''}${d}</text>`;
    g += `<text x="${W - 18}" y="${H - 2}" fill="#a8c2db" font-size="11" text-anchor="end">days from the ${'anchor date'}</text>`;
    const rowsOut = [];
    const dayStart = (ms) => Math.floor(ms / E.DAY) * E.DAY;
    labs.forEach((l, i) => {
      const yc = T + i * rowH + rowH / 2;
      const win = R.winOf(l);
      g += `<text x="10" y="${yc - 2}" fill="#f3f8fd" font-size="13" font-weight="600">${esc(l.length > 22 ? l.slice(0, 21) + '…' : l)}</text><text x="10" y="${yc + 14}" fill="#a8c2db" font-size="11">${esc(R.labUnit[l] || '')}</text>`;
      g += `<rect x="${x(-win.before)}" y="${yc - 18}" width="${Math.max(3, x(win.after) - x(-win.before))}" height="36" rx="8" fill="#8fd3ff" fill-opacity=".12" stroke="#8fd3ff" stroke-opacity=".4"/>`;
      if (R.extra) g += `<rect x="${x(0.5)}" y="${yc + 14}" width="${Math.max(2, x(R.extra.fu) - x(0.5))}" height="4" rx="2" fill="#ffcf70" fill-opacity=".55"/>`;
      g += `<line x1="${L}" x2="${W - 18}" y1="${yc}" y2="${yc}" stroke="#24527f"/>`;
      const cell = w.cells[l] || {};
      const picked = new Set(cell.picked || []);
      const recs = R.recs.filter((r) => r.mrn === a.mrn && r.lab === l && r.date != null);
      const pts = recs.map((r) => ({ r, d: R.cal ? Math.round((dayStart(r.date) - dayStart(a.date)) / E.DAY) : (r.date - a.date) / E.DAY })).filter((p) => p.d >= lo && p.d <= hi).sort((p, q) => p.d - q.d);
      let lastX = -99, alt = 0;
      for (const p of pts) {
        const cx = x(p.d + (R.cal ? ((p.r.date % E.DAY) / E.DAY - 0.5) * 0.6 : 0));
        const isP = picked.has(p.r);
        const exd = !!p.r.excluded;
        const tip = `${E.fmtDate(R.sd(a.mrn, p.r.date), true)}: ${p.r.num ?? (R.deid ? 'text' : p.r.rawValue)}${p.r.qual ? ' (' + p.r.qual + ')' : ''}${exd ? ' · left out: ' + p.r.excluded : ''}${isP ? ' · picked' : ''}`;
        if (exd) g += `<g><title>${esc(tip)}</title><path d="M${cx - 5},${yc - 5}L${cx + 5},${yc + 5}M${cx + 5},${yc - 5}L${cx - 5},${yc + 5}" stroke="#7d9ab6" stroke-width="2"/></g>`;
        else g += `<g><title>${esc(tip)}</title><circle cx="${cx}" cy="${yc}" r="${isP ? 7 : 5}" fill="${isP ? '#ff5c8a' : '#8fd3ff'}"/>${isP ? `<circle cx="${cx}" cy="${yc}" r="12" fill="none" stroke="#ff5c8a" stroke-width="2"/>` : ''}</g>`;
        alt = cx - lastX < 34 ? 1 - alt : 0; lastX = cx;
        const lbl = exd ? '' : `${p.r.num}${isP ? ' picked' : ''}`;
        if (lbl) g += `<text x="${cx}" y="${alt ? yc + 26 : yc - 13}" fill="${isP ? '#ff5c8a' : '#dbe8f5'}" font-size="11" font-weight="${isP ? 700 : 400}" text-anchor="middle">${esc(lbl)}</text>`;
      }
      const hidden = recs.length - pts.length;
      if (hidden) g += `<text x="${W - 18}" y="${yc - 8}" fill="#7d9ab6" font-size="11" text-anchor="end">+${hidden} further away</text>`;
      if (!cell.n) g += `<text x="${x(0) + 8}" y="${yc - 22 > T - 10 ? yc - 21 : yc + 30}" fill="#ffcf70" font-size="11">${esc(cell.near != null ? `none in window; nearest ${Math.abs(Math.round(cell.near))} d ${cell.near < 0 ? 'before' : 'after'}` : 'no results')}</text>`;
      rowsOut.push([l, cell.n ? (Array.isArray(cell.picked) && R.pickM === 'all' ? cell.value : `${cell.value ?? ''}${cell.qual ? ' (' + cell.qual + ')' : ''}`) : 'none in window', cell.days ?? '', cell.n || 0, R.extra ? [cell.peak, cell.low].map((v) => v ?? '–').join(' / ') : null, cell.aki != null ? `stage ${cell.aki}` : cell.pltFall != null ? `${cell.pltFall}% fall` : '']);
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.style.height = H + 'px';
    svg.innerHTML = g;
    const head = ['Lab', 'Picked value', 'Days from anchor', 'Values in window', ...(R.extra ? [`Highest / lowest day 1-${R.extra.fu}`, 'Flag'] : [])];
    $('ptTable').innerHTML = `<table class="stack"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rowsOut.map((r) => `<tr>${r.slice(0, head.length).map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="note" style="margin-top:8px">Pink ringed dots are picked, blue dots are other usable results, and crosses were left out (hover or tap for the reason). The shaded band is the window${R.extra ? '; the amber line is the follow-up period' : ''}.</p>`;
  }
  $('ptSel').addEventListener('change', (e) => { S.ptIdx = +e.target.value || 0; drawTimeline(); });
  $('ptPrev').addEventListener('click', () => { if (!S.ptList?.length) return; S.ptIdx = (S.ptIdx - 1 + S.ptList.length) % S.ptList.length; $('ptSel').value = String(S.ptIdx); drawTimeline(); });
  $('ptNext').addEventListener('click', () => { if (!S.ptList?.length) return; S.ptIdx = (S.ptIdx + 1) % S.ptList.length; $('ptSel').value = String(S.ptIdx); drawTimeline(); });
  $('ptGaps').addEventListener('change', () => { S.ptIdx = 0; buildPtList(); });

  /* ---------- tables and methods ---------- */
  function renderTablePreview() {
    const t = S.tables[+$('tabSel').value || 0];
    if (!t) return;
    const n = Math.min(15, t.rows.length);
    $('prevTitle').textContent = `${t.name}: first ${n} of ${t.rows.length} rows`;
    const cell = (c) => (c && typeof c === 'object' && 'd' in c ? E.fmtDate(c.d, c.t) : c);
    $('preview').innerHTML = `<table class="stack"><thead><tr>${t.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.slice(0, n).map((r) => `<tr>${r.map((c) => `<td${String(cell(c) ?? '').length > 60 ? ' class="wrap-c"' : ''}>${esc(cell(c))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  $('tabSel').addEventListener('change', renderTablePreview);
  function methods() { return E.methodsText(S.res, { anchorWord: $('anchorWord').value.trim() || TEXT.lab.word, date: S.runStamp.slice(0, 10) }); }
  function renderMethods() { $('methods').textContent = methods(); }
  $('anchorWord').addEventListener('input', () => { if (S.res) renderMethods(); });
  function selectTab(id) {
    document.querySelectorAll('.tabbar [role=tab]').forEach((b) => { const on = b.id === id; b.setAttribute('aria-selected', on); $(b.getAttribute('aria-controls')).hidden = !on; });
    if (id === 't-pt') drawTimeline();
    if (id === 't-over') drawCoverage();
  }
  document.querySelectorAll('.tabbar [role=tab]').forEach((b) => b.addEventListener('click', () => selectTab(b.id)));

  /* ---------- saving ---------- */
  const stamp = () => S.runStamp.replace(/[-:]/g, '').replace(' ', '-');
  async function saveBytes(filename, data, msgOk, mime) {
    const msg = $('saveMsg');
    let dl = null;
    const inClaude = !!(window.claude && window.claude.use);
    if (inClaude) { try { dl = await window.claude.use('downloads'); } catch (e) { dl = null; } }
    if (dl) {
      try { await dl.save({ filename, data }); msg.innerHTML = `<span class="ok">${esc(msgOk)}</span>`; }
      catch (e) { msg.innerHTML = e && e.code === 'declined' ? 'Save cancelled.' : `<span class="err">The file was not saved${e && e.code ? ` (${esc(e.code)})` : ''}.</span>`; }
      return;
    }
    if (inClaude) { msg.innerHTML = '<span class="err">Saving files is not available in this view.</span> Open this page on claude.ai in a browser on your computer, or use the offline copy of this page.'; return; }
    // offline copy opened from a file: a normal browser download
    const url = URL.createObjectURL(new Blob([data], { type: mime || 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    msg.innerHTML = `<span class="ok">${esc(msgOk)}</span>`;
  }
  const XMIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  // one sheet per file: a table is one .xlsx (part files only above Excel's row limit); several tables are a .zip of such files
  const base = () => `${S.res.mode === 'none' ? 'lab-clean' : 'lab-matched'}-${stamp()}`;
  async function saveTables(tables, name, okMsg) {
    let last = -1; $('saveMsg').textContent = 'Building the file…';
    try {
      const b = await window.XlsxW.bundle(tables, name, { onProgress: (f) => { const p = Math.round(f * 100); if (p !== last) { last = p; $('saveMsg').textContent = `Building the file… ${p}%`; } } });
      await saveBytes(b.name, b.data, okMsg + (b.files.length > 1 ? ` The .zip holds ${b.files.length} Excel files with one sheet each.` : ''), b.mime);
    } catch (e) { $('saveMsg').innerHTML = `<span class="err">The file was not saved: ${esc(e.message)}</span>`; }
  }
  const idNote = () => (S.res.deid ? ' It has study IDs, no MRNs. Save the ID key separately.' : ' Patients are identified by MRN.');
  const allTables = () => E.tables(S.res, { methods: methods() });
  $('saveData').addEventListener('click', async () => { if (S.res) { const t = (S.tables || allTables())[0]; await saveTables([t], base(), `Saved "${t.name}".` + idNote()); } });
  $('saveAll').addEventListener('click', async () => { if (S.res) await saveTables(allTables(), base(), 'Saved every table.' + idNote()); });
  $('saveShown').addEventListener('click', async () => { if (S.res) { const t = S.tables[+$('tabSel').value || 0]; await saveTables([t], `${base()}-${window.XlsxW.slug(t.name)}`, `Saved "${t.name}".` + idNote()); $('shownMsg').innerHTML = $('saveMsg').innerHTML; } });
  // the main table as CSV: quick even for very large results
  const csvText = (v) => { if (v && typeof v === 'object' && 'd' in v) return E.fmtDate(v.d, v.t); return v == null ? '' : String(v); };
  $('saveCsv').addEventListener('click', () => {
    if (!S.res) return;
    const t = (S.tables || allTables())[0];
    saveBytes(`${base()}.csv`, window.XlsxW.csvBytes(t.head, t.rows, csvText), `Saved "${t.name}" as CSV.` + idNote(), 'text/csv');
  });
  // inside TAL: hand the main table to the other tools and the pipeline
  $('sendTal').hidden = !window.RT;
  $('autoTalWrap').hidden = !window.RT;
  $('autoTal').addEventListener('change', () => { if ($('autoTal').checked && S.res) toData(); });
  $('sendTal').addEventListener('click', () => toData());
  // auto: the table added by the last automatic run is replaced, so repeated runs do not pile up
  function toData(auto) {
    if (!S.res || !window.RT) return;
    const t = (S.tables || E.tables(S.res))[0];
    const rows = t.rows.map((r) => r.map((v) => (v && typeof v === 'object' && 'd' in v ? E.fmtDate(v.d, v.t) : v)));
    const table = { cols: t.head.map(String), rows }, W = window.RTApp && window.RTApp.S.ws.tables; let name = null;
    if (auto && S.autoTable && W && W[S.autoTable.name] === S.autoTable.table) { name = S.autoTable.name; W[name] = table; } else name = window.RT.addTable ? window.RT.addTable(`Labs · ${t.name}`, table, 'Labs') : null;
    S.autoTable = name ? { name, table: W[name] } : null;
    $('saveMsg').innerHTML = name ? `<span class="ok">Added "${esc(name)}" to your tables. Pick it in any tool or as a pipeline start.</span>` : '<span class="err">Could not add the table.</span>';
  }
  $('saveKey').addEventListener('click', async () => {
    if (!S.res || !S.res.key) return;
    const data = await window.XlsxW.build([{ name: 'Key', head: ['MRN', 'Study ID', 'Date shift (days)', 'Status'], rows: S.res.key.map((k) => [k.mrn, k.id, k.shift, k.status]), meta: { freezeCols: 0 } }]);
    saveBytes(`id-key-${stamp()}-KEEP-SEPARATE.xlsx`, data, 'Key saved. Keep it apart from the cleaned data, in approved storage. To keep the same study IDs next time, load it under Extras, De-identify.', XMIME);
  });

  $('runMsg').addEventListener('click', (e) => { if (!e.target.closest('[data-conf]')) return; const c = $('conflict'), pg = c.closest('[data-page]'); if (pg) goStep(+pg.dataset.page); $('oneAdv').open = true; c.focus(); c.scrollIntoView({ block: 'center' }); });
  /* ---------- setups (recipes): settings only, never data ---------- */
  function recipe() {
    const hdr = labRows()[S.lab.header] || [];
    const named = (h, i) => (i >= 0 ? String(h[i] ?? '') : null);
    const r = {
      app: 'lab-cleaner', version: 5, mode: S.mode, saved: S.runStamp || '',
      unitChoices: S.unitCh || {}, labStd: S.labStd || {}, keepLeftOut: $('keepOut').checked,
      labColumns: Object.fromEntries(LAB_KEYS.map(([k]) => [k, named(hdr, S.lab.map[k])])), dateOrder: dateOrder(), dateOrders: { ...S.dateAns },
      labs: Object.fromEntries((S.labNames || []).map((n) => [n, S.labCfg[n]])),
      anchor: { mode: document.querySelector('input[name=amode]:checked').value, multi: $('multi').value, fixedDate: $('fixedDate').value, fixedLabel: $('fixedLabel').value },
      window: { before: +$('before').value, after: +$('after').value, labWin: S.labWin, pick: $('pick').value, prefer: $('prefer').value, calendar: $('calendar').checked },
      cleaning: { dedupe: $('dedupe').checked, perDay: $('perDay').checked, dayKeep: $('dayKeep').value, conflict: $('conflict').value, plausibility: $('plaus').checked, censored: $('censored').value, limits: S.rules, censAgg: $('censAgg').value, restore: S.restore || [] },
      extra: { on: $('extra').checked, days: +$('fuDays').value, egfr: $('egfr').checked, kbase: $('kbase').value, kLook: $('kLook').value },
      mapHistory: S.mapHistory || [],
      deid: { on: $('deid').checked, prefix: $('prefix').value, digits: +$('digits').value, shift: $('shift').checked, shiftMax: +$('shiftMax').value },
      methodsAnchorWord: $('anchorWord').value,
    };
    if (S.anc && anchorBook()) { const ah = aSheet().rows[S.anc.header] || []; r.anchor.sheet = S.anc.sheet; r.anchor.mrn = named(ah, S.anc.map.mrn); r.anchor.label = named(ah, S.anc.map.alabel); r.anchor.dates = S.anc.dates.map((j) => String(ah[j] ?? '')); }
    if (S.demo && demoBook()) { const dh = dSheet().rows[S.demo.header] || []; r.demo = { sheet: S.demo.sheet, columns: Object.fromEntries(D_KEYS.map(([k]) => [k, named(dh, S.demo.map[k])])) }; }
    return r;
  }
  $('saveRecipe').addEventListener('click', () => {
    if (!S.lab) return;
    const data = new TextEncoder().encode(JSON.stringify(recipe(), null, 2));
    saveBytes(`lab-cleaner-setup-${stamp() || 'new'}.json`, data, 'Setup saved. It holds settings and column names only, no patient data. Load it next time with "Load setup".', 'application/json');
  });
  const setVal = (id, v) => { if (v != null && $(id)) { if ($(id).type === 'checkbox') $(id).checked = !!v; else $(id).value = v; } };
  function applyRecipe(r, withFile) {
    const notes = [];
    if (r.mode === 'clean') { const el = document.querySelector('input[name=amode][value="none"]'); if (el) el.checked = true; }
    setVal('dateOrder', r.dateOrder);
    S.dateAns = Object.fromEntries(Object.entries(r.dateOrders && typeof r.dateOrders === 'object' ? r.dateOrders : {}).filter(([, v]) => v === 'dmy' || v === 'mdy'));
    const W = r.window || {}; setVal('before', W.before); setVal('after', W.after); setVal('pick', W.pick); setVal('prefer', W.prefer); setVal('calendar', W.calendar);
    const C = r.cleaning || {}; if ((r.version || 1) >= 3) setVal('dedupe', C.dedupe); setVal('perDay', C.perDay); setVal('dayKeep', C.dayKeep); setVal('conflict', C.conflict); setVal('plaus', C.plausibility); setVal('censored', C.censored); if (C.limits) S.rules = C.limits;
    // version 4 (Labs second pass): older setups get the safe defaults (no means over censored values, no restorations)
    setVal('censAgg', C.censAgg || 'block'); S.restore = Array.isArray(C.restore) ? C.restore.filter((x) => x && x.row != null && String(x.reason || '').trim()) : [];
    if (Array.isArray(r.mapHistory)) S.mapHistory = r.mapHistory.slice();
    const X = r.extra || {}; setVal('extra', X.on); setVal('fuDays', X.days); setVal('egfr', X.egfr); setVal('kbase', X.kbase || 'recent'); setVal('kLook', X.kLook ?? '');
    const D = r.deid || {}; setVal('deid', D.on); setVal('prefix', D.prefix); setVal('digits', D.digits); setVal('shift', D.shift); setVal('shiftMax', D.shiftMax);
    setVal('anchorWord', r.methodsAnchorWord);
    const A = r.anchor || {};
    if (A.mode && r.mode !== 'clean') { const el = document.querySelector(`input[name=amode][value="${A.mode}"]`); if (el) el.checked = true; }
    setVal('multi', A.multi); setVal('fixedDate', A.fixedDate); setVal('fixedLabel', A.fixedLabel);
    if (W.labWin) S.labWin = { ...W.labWin };
    syncMode();
    if (withFile && S.lab) {
      const hdr = labRows()[S.lab.header] || [];
      for (const [k] of LAB_KEYS) { const want = (r.labColumns || {})[k]; if (want != null) { const j = findCol(hdr, want); if (j >= 0) S.lab.map[k] = j; else if (k !== 'lab') notes.push(`column "${want}"`); } }
      renderLabMap();
      for (const [n, c] of Object.entries(r.labs || {})) {
        S.labCfg[n] = { include: !!c.include, analyte: c.analyte || '', out: c.out || '', min: c.min ?? null, max: c.max ?? null, ...(c.unitFix ? { unitFix: c.unitFix } : {}) };
        // setups from version 2 kept a window per lab on the lab itself
        if (c.before != null || c.after != null) S.labWin[outName(S.labCfg[n], n)] = { before: c.before ?? null, after: c.after ?? null };
      }
      // version 5 (unit review): your unit choices per lab. An older setup's unit resolutions ("read this unit as X, reason")
      // become "Keep" when X is the lab's standard unit; any other resolution is left for you to choose again.
      S.unitCh = {}; S.labStd = r.labStd && typeof r.labStd === 'object' ? { ...r.labStd } : {};
      const VA = new Set(['default', 'convert', 'exclude']);
      for (const [lab, m] of Object.entries(r.unitChoices && typeof r.unitChoices === 'object' ? r.unitChoices : {})) S.unitCh[lab] = Object.fromEntries(Object.entries(m || {}).filter(([, v]) => VA.has(v)));
      let oldFix = 0;
      for (const [n, c] of Object.entries(S.labCfg)) {
        if (!c.unitFix) continue;
        const a = c.analyte ? AN(c.analyte) : null; const lab = outName(c, n);
        for (const [u, f] of Object.entries(c.unitFix)) {
          if (!f || !String(f.reason || '').trim()) continue;
          const key = E.unitGroup(u, a).key;
          if (a && f.unit && E.normUnit(f.unit) === a.unit && !(S.unitCh[lab] || {})[key]) { S.unitCh[lab] = { ...(S.unitCh[lab] || {}), [key]: 'default' }; oldFix++; }
          else notes.push(`the unit resolution for ${u ? '"' + u + '"' : 'blank units'} of ${n} (choose it again in step 2)`);
        }
      }
      setVal('keepOut', !!r.keepLeftOut);
      buildLabList();
      if (A.mode === 'sheet' && A.sheet && anchorBook() && anchorBook().sheets[A.sheet]) {
        $('aSheetSel').value = A.sheet; selectAnchorSheet();
        const ah = aSheet().rows[S.anc.header] || [];
        if (A.mrn) { const j = findCol(ah, A.mrn); if (j >= 0) S.anc.map.mrn = j; }
        S.anc.map.alabel = A.label ? findCol(ah, A.label) : -1;
        if (A.dates) { const js = A.dates.map((d) => findCol(ah, d)).filter((j) => j >= 0); if (js.length) S.anc.dates = js; else notes.push('anchor date columns'); }
        renderAnchorMap();
      }
      if (r.demo && demoBook() && demoBook().sheets[r.demo.sheet]) {
        $('dSheetSel').value = r.demo.sheet; selectDemoSheet();
        const dh = dSheet().rows[S.demo.header] || [];
        for (const [k, v] of Object.entries(r.demo.columns || {})) if (v != null) S.demo.map[k] = findCol(dh, v);
        renderDemoMap();
      }
      S.recipe = null;
      $('recipeMsg').hidden = false;
      $('recipeMsg').innerHTML = notes.length ? `<span class="err">Setup applied, but I couldn't find: ${esc(notes.join(', '))}.</span> Check those in the steps below.` : '<span class="ok">Setup applied to this file.</span> Check the steps, then press Run.';
    } else {
      $('recipeMsg').hidden = false;
      $('recipeMsg').innerHTML = '<span class="ok">Setup loaded.</span> Now choose the lab file; the column choices will be applied to it.';
    }
    changed();
  }
  $('recipeLoad').addEventListener('click', () => $('recipeFile').click());
  $('recipeFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const r = JSON.parse(await f.text());
      if (!r || r.app !== 'lab-cleaner') throw new Error('This is not a setup file from this page.');
      S.recipe = r;
      applyRecipe(r, !!S.lab);
    } catch (err) { $('recipeMsg').hidden = false; $('recipeMsg').innerHTML = `<span class="err">Couldn't use that file: ${esc(err.message)}</span>`; }
  });

  /* ---------- ID key ---------- */
  $('keyPick').addEventListener('click', () => $('keyFile').click());
  $('keyFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const book = await readFile(f);
      const name = book.order.find((n) => /key/i.test(n)) || book.order[0];
      const rows = book.sheets[name].rows;
      const h = E.guessHeaderRow(rows);
      const m = E.guessColumns(rows[h] || [], ['mrn', 'kid', 'kshift']);
      if (m.mrn < 0 || m.kid < 0) throw new Error('it needs an MRN column and a Study ID column');
      const out = [];
      for (let i = h + 1; i < rows.length; i++) { const r = rows[i]; if (!nonEmpty(r)) continue; if (r[m.mrn] != null && r[m.kid] != null) out.push({ mrn: r[m.mrn], id: r[m.kid], shift: m.kshift >= 0 ? r[m.kshift] : null }); }
      const ids = new Set(out.map((k) => String(k.id)));
      if (ids.size !== out.length) throw new Error('some study IDs appear twice');
      S.key = { name: f.name, rows: out };
      $('keyMsg').innerHTML = `<span class="ok">Using ${out.length} IDs from ${esc(f.name)}.</span>`;
      $('keyClear').hidden = false;
      changed();
    } catch (err) { $('keyMsg').innerHTML = `<span class="err">Couldn't use that key: ${esc(err.message)}.</span>`; }
  });
  $('keyClear').addEventListener('click', () => { S.key = null; $('keyMsg').textContent = ''; $('keyClear').hidden = true; changed(); });

  /* ---------- events ---------- */
  async function loadLabFile(file) {
    if (!file) return;
    $('labStatus').textContent = 'Reading ' + file.name + '…';
    try { setLabBook(await readFile(file, 'labStatus')); } catch (e) { $('labStatus').innerHTML = `<span class="err">Couldn't read that file: ${esc(e.message)}</span>`; }
  }
  $('labPick').addEventListener('click', () => $('labFile').click());
  $('labFile').addEventListener('change', (e) => { loadLabFile(e.target.files[0]); e.target.value = ''; });
  const drop = $('drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); loadLabFile(e.dataTransfer.files[0]); });
  $('labTal').addEventListener('change', (e) => { const b = talBook(e.target.value); e.target.value = ''; if (b) setLabBook(b); });
  $('aTal').addEventListener('change', (e) => { const b = talBook(e.target.value); e.target.value = ''; if (b) { S.aBook = b; $('aFileName').textContent = b.name; anchorSourceChanged(); } });
  $('dTal').addEventListener('change', (e) => { const b = talBook(e.target.value); e.target.value = ''; if (b) { S.dBook = b; $('dFileName').textContent = b.name; demoSourceChanged(); } });
  $('labSheet').addEventListener('change', (e) => { selectLabSheet(e.target.value, true); buildAnchorSources(false); buildDemoSources(false); });
  $('labHeader').addEventListener('change', (e) => {
    const sh = S.lab.book.sheets[S.lab.sheet];
    S.lab.header = Math.min(sh.rows.length - 1, Math.max(0, (+e.target.value || 1) - 1 - sh.offset));
    S.lab.map = E.guessColumns(sh.rows[S.lab.header] || [], LAB_KEYS.map((k) => k[0]));
    renderLabMap(); buildLabList();
  });
  $('dateOrder').addEventListener('change', () => { renderLabMap(); if (S.anc && anchorBook()) renderAnchorMap(); if (S.demo && demoBook()) countDemo(); changed(); });
  $('labMap').addEventListener('change', (e) => { const k = e.target.dataset.k; if (!k) return; S.lab.map[k] = +e.target.value; renderLabMap(); if (k === 'lab') S.labCfg = {}; buildLabList(); });
  $('singleName').addEventListener('change', () => { S.labCfg = {}; buildLabList(); });
  $('aSrc').addEventListener('change', anchorSourceChanged);
  $('aSheetSel').addEventListener('change', selectAnchorSheet);
  $('aPick').addEventListener('click', () => $('aFile').click());
  $('aFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    $('aFileName').textContent = 'Reading…';
    try { S.aBook = await readFile(f); $('aFileName').textContent = f.name; anchorSourceChanged(); }
    catch (err) { $('aFileName').innerHTML = `<span class="err">Couldn't read that file: ${esc(err.message)}</span>`; }
  });
  $('aHeader').addEventListener('change', (e) => {
    const sh = aSheet();
    S.anc.header = Math.min(sh.rows.length - 1, Math.max(0, (+e.target.value || 1) - 1 - sh.offset));
    const g = E.guessColumns(sh.rows[S.anc.header] || [], ['mrn', 'adate', 'alabel']);
    S.anc.map = { mrn: g.mrn, alabel: g.alabel }; S.anc.dates = g.adate >= 0 ? [g.adate] : [];
    renderAnchorMap();
  });
  $('aMap').addEventListener('change', (e) => { const k = e.target.dataset.k; if (!k) return; S.anc.map[k] = +e.target.value; renderAnchorMap(); });
  $('aDates').addEventListener('change', (e) => {
    const j = +e.target.dataset.j; if (isNaN(j)) return;
    S.anc.dates = e.target.checked ? [...new Set([...S.anc.dates, j])].sort((a, b) => a - b) : S.anc.dates.filter((x) => x !== j);
    countAnchors();
  });
  $('dSrc').addEventListener('change', demoSourceChanged);
  $('dSheetSel').addEventListener('change', selectDemoSheet);
  $('dPick').addEventListener('click', () => $('dFile').click());
  $('dFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    $('dFileName').textContent = 'Reading…';
    try { S.dBook = await readFile(f); $('dFileName').textContent = f.name; demoSourceChanged(); }
    catch (err) { $('dFileName').innerHTML = `<span class="err">Couldn't read that file: ${esc(err.message)}</span>`; }
  });
  $('dHeader').addEventListener('change', (e) => {
    const sh = dSheet();
    S.demo.header = Math.min(sh.rows.length - 1, Math.max(0, (+e.target.value || 1) - 1 - sh.offset));
    S.demo.map = E.guessColumns(sh.rows[S.demo.header] || [], D_KEYS.map((k) => k[0]));
    renderDemoMap();
  });
  $('dMap').addEventListener('change', (e) => { const k = e.target.dataset.k; if (!k) return; S.demo.map[k] = +e.target.value; countDemo(); });
  function syncToggles() {
    const m = document.querySelector('input[name=amode]:checked').value;
    $('aSheet').hidden = m !== 'sheet'; $('aFixed').hidden = m !== 'fixed';
    $('deidOpts').hidden = !$('deid').checked;
    $('deidSum').textContent = `Study IDs in place of MRNs, optional (${$('deid').checked ? 'on' : 'off'})`;
    $('shiftOpts').hidden = !$('shift').checked;
    $('extraOpts').hidden = !$('extra').checked;
    $('egfrOpts').hidden = !$('egfr').checked;
    $('perDayOpts').hidden = !$('perDay').checked;
    $('multiWrap').hidden = m !== 'sheet';
    if (S.lab) renderLabWin();
  }
  // clean only (no anchor date) or clean + match; the window tester is a panel inside step 3
  function syncMode() {
    const prev = S.mode;
    S.mode = modeVal();
    const clean = S.mode === 'clean';
    $('cleanOnlyBox').hidden = !clean;
    $('matchBox').hidden = clean;
    $('runTop').disabled = !S.loaded;
    if (S.ran && prev && prev !== S.mode) { S.res = null; S.ran = false; $('results').hidden = true; $('runMsg').textContent = 'Settings changed: press Run.'; }
    if (S.loaded && $('testerBox').open) buildTestLabs();
    syncToggles();
    drawViz();
    if (S.loaded) changed();
  }
  /* ---------- the four steps: one shown at a time ---------- */
  S.page = 1;
  function goStep(n) {
    n = Math.max(1, Math.min(4, +n || 1));
    if (n > 1 && !S.loaded) n = 1;
    S.page = n;
    document.querySelectorAll('#labView section.step[data-page]').forEach((sec) => { sec.hidden = +sec.dataset.page !== n; });
    document.querySelectorAll('#labView .chip[data-s]').forEach((c) => c.setAttribute('aria-selected', String(+c.dataset.s === n)));
    $('results').hidden = !(n === 4 && S.res);
    if (n === 4 && S.res) requestAnimationFrame(() => { drawCoverage(); drawTimeline(); });
    if (n === 3) drawViz();
    const top = document.querySelector('#labView .rail');
    if (top && top.getBoundingClientRect && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start' });
  }
  $('labView') ? $('labView').addEventListener('click', (e) => { const b = e.target.closest('[data-step]'); if (b) { e.preventDefault(); goStep(b.dataset.step); } }) : document.addEventListener('click', (e) => { const b = e.target.closest('[data-step]'); if (b) goStep(b.dataset.step); });
  $('testerBox').addEventListener('toggle', () => { if ($('testerBox').open && S.loaded) buildTestLabs(); });

  function winMsg() {
    const b = Math.max(0, Math.round(+$('before').value || 0)), a = Math.max(0, Math.round(+$('after').value || 0));
    $('winMsg').textContent = `Results ${E.winText({ before: b, after: a })} count. Use 0 on one side for before only or after only.`;
    document.querySelectorAll('#presets button').forEach((p) => p.setAttribute('aria-pressed', String(+p.dataset.b === b && +p.dataset.a === a)));
  }
  $('presets').addEventListener('click', (e) => {
    const p = e.target.closest('button[data-b]'); if (!p) return;
    $('before').value = p.dataset.b; $('after').value = p.dataset.a;
    renderLabWin(); changed();
  });
  function oneSummary() {
    const amode = amodeVal();
    if (amode === 'none') return;
    const b = Math.max(0, +$('before').value || 0), a = Math.max(0, +$('after').value || 0);
    const pick = $('pick').value;
    const PK = { nearest: 'the one nearest the anchor date', first: 'the first', last: 'the last', min: 'the lowest', max: 'the highest', mean: 'the mean', median: 'the median', all: 'every value' };
    let t = `Each ${amode === 'fixed' ? 'patient' : 'anchor date'} gets one value per lab: ${PK[pick]} ${pick === 'nearest' ? '' : 'inside the window '}from ${E.winText({ before: b, after: a }).replace(/^from /, '')}.`;
    if (pick === 'all') t = `Every value ${E.winText({ before: b, after: a })} is listed.`;
    if (amode === 'sheet' && S.ancSeveral) {
      const mv = $('multi').value;
      t += ` ${S.ancSeveral} patient${S.ancSeveral === 1 ? ' has' : 's have'} more than one anchor date; ${mv === 'first' ? 'the earliest is used' : mv === 'last' ? 'the latest is used' : 'each date gets its own row'}.`;
    }
    t += ' Repeats are dealt with here, after the anchor is known.';
    $('oneSummary').textContent = t;
  }
  document.querySelectorAll('input[name=amode]').forEach((r) => r.addEventListener('change', syncMode));
  ['before', 'after', 'pick', 'prefer', 'calendar', 'dedupe', 'perDay', 'dayKeep', 'conflict', 'censored', 'multi', 'fixedDate', 'fixedLabel', 'prefix', 'digits', 'shiftMax', 'fuDays', 'deid', 'shift', 'extra', 'egfr', 'censAgg', 'kbase', 'kLook'].forEach((id) => $(id).addEventListener('change', () => { syncToggles(); changed(); }));
  ['before', 'after'].forEach((id) => $(id).addEventListener('input', () => { drawViz(); winMsg(); oneSummary(); renderLabWin(); }));
  $('runBtn').addEventListener('click', () => doRun(false));
  $('runTop').addEventListener('click', () => doRun(false));
  $('anchorWord').addEventListener('change', () => ($('anchorWord').dataset.touched = '1'));

  /* ---------- window tester: a separate tool, reports only ---------- */
  const tModeVal = () => document.querySelector('input[name=tmode]:checked').value;
  const tShapeVal = () => (document.querySelector('input[name=tshape]:checked').value === 'equal' ? 'equal' : $('tSide').value);
  S.tLim = {}; S.tUse = {};
  function buildTestLabs() {
    const names = outNames();
    for (const n of names) if (S.tUse[n] == null) S.tUse[n] = true;
    const find = tModeVal() === 'find';
    $('tLabs').innerHTML = names.length ? `<thead><tr><th>Count it</th><th>Lab</th>${find ? '<th>Its own limit (% missing, optional)</th>' : ''}</tr></thead><tbody>` + names.map((n) => `<tr data-n="${esc(n)}"><td><input type="checkbox" data-f="use" aria-label="Count ${esc(n)}"${S.tUse[n] ? ' checked' : ''}></td><td>${esc(n)}</td>${find ? `<td><input class="w" type="number" min="0" max="100" step="any" data-f="lim" value="${S.tLim[n] ?? ''}" placeholder="none" aria-label="Largest percent missing for ${esc(n)}"> %</td>` : ''}</tr>`).join('') + '</tbody>' : '<tbody><tr><td class="note">Tick at least one lab in step 2.</td></tr></tbody>';
    $('tLabsNote').textContent = find ? 'Untick a lab that doesn\'t matter for this study. Give a lab its own limit if it matters more; leave it empty to use only the overall limit.' : 'Untick a lab that doesn\'t matter for this study. The overall figure counts only the ticked labs.';
  }
  $('tLabs').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-n]'); if (!tr) return;
    const n = tr.dataset.n;
    if (e.target.dataset.f === 'use') S.tUse[n] = e.target.checked;
    else { const v = e.target.value.trim(); if (v === '' || isNaN(+v)) delete S.tLim[n]; else S.tLim[n] = Math.max(0, Math.min(100, +v)); }
    testStale();
  });
  function syncTest() {
    const find = tModeVal() === 'find', eq = document.querySelector('input[name=tshape]:checked').value === 'equal';
    const side = $('tSide').value;
    $('tCompare').hidden = find; $('tFind').hidden = !find;
    $('tUneq').hidden = eq;
    $('tFixWrap').hidden = eq || side === 'free';
    $('tFixLbl').textContent = side === 'fixA' ? 'Days after (fixed)' : 'Days before (fixed)';
    if (!find) {
      const want = eq ? '30, 60, 90, 180' : side === 'free' ? '30/30, 90/0, 0/90, 90/30, 90/90' : '0, 14, 30, 60, 90';
      if (!$('tList').dataset.touched || $('tList').dataset.shape !== (eq ? 'equal' : side)) { $('tList').value = want; $('tList').dataset.touched = ''; }
      $('tList').dataset.shape = eq ? 'equal' : side;
      $('tListLbl').textContent = eq ? 'Windows to compare (days on each side)' : side === 'free' ? 'Windows to compare (days before / days after)' : side === 'fixB' ? 'Days after to compare' : 'Days before to compare';
      $('tListNote').textContent = side === 'free' && !eq ? 'Write each window as before/after, separated with commas. For example 90/0 is 90 days before only.' : 'Separate with commas.';
    }
    $('tRun').textContent = find ? 'Find my window' : 'Compare';
    buildTestLabs();
    testStale();
  }
  function testStale() { if (S.tDone) { $('tMsg').textContent = 'Settings changed: press the button again.'; S.tDone = false; } }
  document.querySelectorAll('input[name=tmode], input[name=tshape]').forEach((r) => r.addEventListener('change', syncTest));
  ['tSide', 'tFix', 'tAllOn', 'tAllMax', 'tMaxDays'].forEach((id) => $(id).addEventListener('change', syncTest));
  $('tList').addEventListener('input', () => { $('tList').dataset.touched = '1'; testStale(); });
  function testRun() {
    const cfg = config();
    if (cfg.err) { $('tMsg').innerHTML = `<span class="err">${esc(cfg.err)}</span>`; return null; }
    Object.assign(cfg, { before: 0, after: 0, labWin: {}, pick: 'nearest', extra: { on: false }, deid: { on: false }, egfr: false, multi: $('multi').value });
    let R; try { R = E.run(cfg); } catch (e) { $('tMsg').innerHTML = e.dateAsk ? dateAskHtml(e) : `<span class="err">${esc(e.message)}</span>`; return null; }
    if (R.mode === 'none' || !R.wide.length) { $('tMsg').innerHTML = '<span class="err">No anchor dates matched the lab file. Check step 3.</span>'; return null; }
    return R;
  }
  const fp = (x) => (Math.round(x * 10) / 10).toFixed(1) + '%';
  const wTxt = (b, a) => (b === a ? `${b} days before and after` : !a ? `${b} days before only` : !b ? `${a} days after only` : `${b} days before, ${a} after`);
  function useBtn(b, a) { return `<button class="btn alt" type="button" data-use="${b}/${a}">Use this window</button>`; }
  $('tRun').addEventListener('click', () => {
    $('tMsg').innerHTML = '<span class="mute">Working…</span>';
    setTimeout(() => {
      try {
        const R = testRun(); if (!R) return;
        const use = outNames().filter((n) => S.tUse[n] && R.labs.includes(n));
        if (!use.length) { $('tMsg').innerHTML = '<span class="err">Tick at least one lab to count.</span>'; return; }
        const find = tModeVal() === 'find';
        const shape = tShapeVal();
        const fixed = Math.max(0, Math.round(+$('tFix').value || 0));
        const G = Math.max(1, Math.min(730, Math.round(+$('tMaxDays').value || 365)));
        const T = E.windowTester(R, { maxDays: find ? G : 730, labs: use });
        const unit = word2(R);
        const head = `<p class="note">${R.wide.length} ${unit}s × ${use.length} lab${use.length === 1 ? '' : 's'} = ${R.wide.length * use.length} cells. A cell is missing when no usable result falls inside the window.</p>`;
        let html = '';
        if (!find) {
          const items = $('tList').value.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
          const wins = [];
          for (const it of items) {
            let b, a;
            if (shape === 'free') { const m = it.match(/^(\d+)\s*\/\s*(\d+)$/); if (!m) continue; b = +m[1]; a = +m[2]; }
            else { const n = Math.round(+it); if (!isFinite(n) || n < 0) continue; b = shape === 'equal' ? n : shape === 'fixB' ? fixed : n; a = shape === 'equal' ? n : shape === 'fixB' ? n : fixed; }
            if (b > 730 || a > 730) continue;
            if (!wins.some((w) => w.b === b && w.a === a)) wins.push({ b, a });
          }
          if (!wins.length) { $('tMsg').innerHTML = `<span class="err">${shape === 'free' ? 'Write windows like 30/30, 90/0.' : 'Write numbers of days, like 30, 60, 90.'}</span>`; return; }
          const rs = wins.map((w) => T.at(w.b, w.a));
          const mx = Math.max(1, ...rs.map((r) => r.pct));
          html += `<div class="tres"><h3>Missing data by window</h3>${head}<div class="bars tbars">${rs.map((r) => `<div class="b"><span>${esc(wTxt(r.before, r.after))}</span><div class="track"><div class="fill p" style="width:${Math.max(r.pct ? 2 : 0, Math.round((r.pct / mx) * 100))}%"></div></div><span>${fp(r.pct)}</span></div>`).join('')}</div>` +
            `<div class="scroll"><table class="miss"><thead><tr><th>Window</th><th>All ticked labs</th>${use.map((l) => `<th>${esc(l)}</th>`).join('')}<th></th></tr></thead><tbody>${rs.map((r) => `<tr><td>${esc(wTxt(r.before, r.after))}</td><td><b>${fp(r.pct)}</b> <span class="mute">(${r.na})</span></td>${use.map((l) => `<td>${fp(r.byLab[l].pct)}</td>`).join('')}<td>${useBtn(r.before, r.after)}</td></tr>`).join('')}</tbody></table></div>` +
            floorNote(T, use) + '</div>';
        } else {
          const lim = { overall: $('tAllOn').checked && $('tAllMax').value !== '' ? Math.max(0, +$('tAllMax').value) : null, labs: {}, use };
          for (const l of use) if (S.tLim[l] != null) lim.labs[l] = S.tLim[l];
          if (lim.overall == null && !Object.keys(lim.labs).length) { $('tMsg').innerHTML = '<span class="err">Set an overall limit or a limit for at least one lab.</span>'; return; }
          const f = T.find(shape, lim, fixed);
          const limTxt = [lim.overall != null ? `no more than ${lim.overall}% missing across ${use.length === outNames().length ? 'all labs' : 'the ticked labs'}` : '', ...Object.entries(lim.labs).map(([l, m]) => `${l} no more than ${m}%`)].filter(Boolean).join('; ');
          const shapeTxt = shape === 'equal' ? 'equal days before and after' : shape === 'fixB' ? `${fixed} days before, fixed` : shape === 'fixA' ? `${fixed} days after, fixed` : 'before and after free';
          const tableAt = (r) => `<div class="scroll"><table class="miss"><thead><tr><th>Lab</th><th>Missing</th><th>Your limit</th></tr></thead><tbody>${use.map((l) => { const x = r.byLab[l]; const m = lim.labs[l]; const ok = m == null || x.pct <= m + 1e-9; return `<tr><td>${esc(l)}</td><td class="${m == null ? '' : ok ? 'ok' : 'no'}">${fp(x.pct)} <span class="mute">(${x.na} of ${x.total})</span></td><td>${m == null ? '' : m + '%'}</td></tr>`; }).join('')}<tr class="tot"><td>All ticked labs</td><td class="${lim.overall == null ? '' : r.pct <= lim.overall + 1e-9 ? 'ok' : 'no'}">${fp(r.pct)} <span class="mute">(${r.na} of ${r.total})</span></td><td>${lim.overall == null ? '' : lim.overall + '%'}</td></tr></tbody></table></div>`;
          if (f.best) {
            const r = f.best;
            html += `<div class="tres"><h3>Smallest window that meets your limits: ${esc(wTxt(r.before, r.after))}</h3><p class="note">Limits: ${esc(limTxt)}. Searched ${esc(shapeTxt)}, up to ${G} days.</p>${head}${tableAt(r)}<p style="margin-top:12px">${useBtn(r.before, r.after)}</p>${floorNote(T, use)}</div>`;
          } else {
            const w = f.widest;
            const bl = f.blockers.map((x) => x.lab ? `${x.lab}: ${fp(x.pct)} missing even at the widest window (limit ${x.max}%)${x.none > 0.05 ? `; ${fp(x.none)} of ${unit}s have no usable ${x.lab} result at any date` : ''}` : `All ticked labs together: ${fp(x.pct)} missing even at the widest window (limit ${x.max}%)${f.heavy.length ? `; the labs missing most are ${f.heavy.slice(0, 3).map((h) => `${h.lab} (${fp(h.pct)})`).join(', ')}` : ''}`);
            html += `<div class="tres"><h3>No window up to ${G} days meets your limits</h3><p class="note">Limits: ${esc(limTxt)}. Searched ${esc(shapeTxt)}.</p><ul>${bl.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p>The best you can reach is ${esc(wTxt(w.before, w.after))}, with ${fp(w.pct)} missing overall. Raising a limit, unticking a lab that doesn't matter, or a longer search may help.</p>${tableAt(w)}<p style="margin-top:12px">${useBtn(w.before, w.after)}</p></div>`;
          }
        }
        $('tOut').innerHTML = html;
        S.tDone = true;
        $('tMsg').innerHTML = '<span class="ok">Done.</span> <span class="mute">Nothing was saved or changed.</span>';
      } catch (err) { $('tMsg').innerHTML = `<span class="err">Something went wrong: ${esc(err.message)}</span>`; }
    }, 20);
  });
  function floorNote(T, use) {
    const fl = use.map((l) => ({ l, p: T.floor(l) })).filter((x) => x.p > 0.05);
    if (!fl.length) return '';
    return `<p class="note" style="margin-top:10px">Some cells stay empty at any window, because there is no usable result at all: ${fl.map((x) => `${esc(x.l)} ${fp(x.p)}`).join(', ')}.</p>`;
  }
  const word2 = (R) => (R.mode === 'fixed' || (R.multi !== 'each' && !R.multiType) ? 'patient' : 'anchor date');
  $('tOut').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-use]'); if (!b) return;
    const [bb, aa] = b.dataset.use.split('/');
    $('before').value = bb; $('after').value = aa;
    syncMode(); renderLabWin(); changed();
    $('recipeMsg').hidden = false;
    $('recipeMsg').innerHTML = `<span class="ok">Window set to ${esc(wTxt(+bb, +aa))}.</span> Press Run in step 4 when ready.`;
    $('testerBox').open = false; $('winH').scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' });
  });
  syncTest();
  syncToggles();
  drawViz();
}
