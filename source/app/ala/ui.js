/* ALA page (Imaging group): Files -> Columns -> Data quality -> Patients -> Findings (Phase 2).
   GUI only: every rule lives in schema.js, ingest.js, validate_input.js, cohort.js and, for findings,
   text.js, anatomy.js, context.js, entities.js, measure.js, statements.js and extract.js.
   State is kept in this module's memory only: nothing is written to localStorage or anywhere else,
   so reloading the page clears the import (decision D6). Report text is shown as text, never as HTML.
   Phase 5: steps 8 to 10 (dashboard, timelines, physician review) use review.js and stats.js; review decisions stay in
   memory and leave the page only in a review session file the user saves (D6).
   Phase 6: steps 11 and 12 (research export, validation against expert labels) use export.js, pseudo.js and reference.js. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  if (!root.RTApp || !root.RT || !ALA.ingest) return;
  const RT = root.RT, esc = RT.esc, SCH = ALA.schema, ING = ALA.ingest, VAL = ALA.validate, COH = ALA.cohort;
  const PAGE = 50, ROWS_SHOWN = 200;
  const TRT = ALA.treatment || null, POT = ALA.posttreat || null;

  const S = { files: [], sources: [], mappings: {}, include: {}, role: {}, procMap: {}, dateAnswers: {}, step: 'files', built: null, asks: null, problems: null, busy: '', msg: '', pat: { q: '', filter: 'all', page: 0, sel: null }, fd: { q: '', state: 'all', flag: '', page: 0, sel: null }, lg: { q: '', cat: 'all', page: 0, sel: null }, issuesAll: false };
  ALA._state = S; // for tests

  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4"/><circle cx="12" cy="12" r="2.6"/></svg>';
  const CSS = `.ala .ala-steps button[disabled]{opacity:.4;cursor:not-allowed}
.ala .ala-map{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:10px 0}
.ala .ala-src{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-top:12px}
.ala .ala-src.off{opacity:.6}
.ala .ala-src h3{margin:0 0 4px;font-size:15px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ala .ala-prob{color:var(--bad);font-size:13px;margin:6px 0 0}
.ala .ala-ask{border:1px solid color-mix(in srgb,var(--orange) 45%,transparent);border-radius:12px;padding:12px 14px;margin-top:12px}
.ala .ala-tl td.wrap{white-space:normal;max-width:420px}
.ala .ala-tl tr.nc td{color:var(--mute)}
.ala pre.ala-text{white-space:pre-wrap;word-break:break-word;font-family:var(--mono);font-size:12.5px;line-height:1.45;margin:8px 0 0;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--field);max-height:360px;overflow:auto}
.ala pre.ala-text mark{background:color-mix(in srgb,var(--accent) 25%,transparent);color:inherit;border-radius:3px}
.ala .ala-lvl-error{color:var(--bad)}.ala .ala-lvl-warn{color:var(--orange)}.ala .ala-lvl-info{color:var(--mute)}
.ala .ala-plist tr{cursor:pointer}.ala .ala-plist tr[aria-selected=true] td{background:var(--sel)}
.ala .ala-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.ala details summary{cursor:pointer}
.ala pre.ala-text mark.m-an{background:color-mix(in srgb,var(--accent) 28%,transparent)}
.ala pre.ala-text mark.m-sz{background:color-mix(in srgb,var(--green,#3a3) 30%,transparent)}
.ala pre.ala-text mark.m-st{background:color-mix(in srgb,var(--orange) 30%,transparent)}
.ala pre.ala-text mark.m-off{background:color-mix(in srgb,var(--mute) 22%,transparent)}
.ala .ala-sen{font-size:12.5px;line-height:1.45;margin:2px 0 0;color:var(--mute)}
.ala .ala-sen mark{background:color-mix(in srgb,var(--accent) 25%,transparent);color:var(--ink,inherit);border-radius:3px}
.ala .ala-fl{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 0}
.ala .ala-fl button{font-size:12px}
.ala .ala-key{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;margin:8px 0 0}
.ala .ala-key mark{padding:0 4px;border-radius:3px;color:inherit}
.ala tr.tl-pre td{background:color-mix(in srgb,var(--accent) 8%,transparent)}
.ala tr.tl-post td{background:color-mix(in srgb,var(--green,#3a3) 10%,transparent)}
.ala tr.tl-tx td{background:color-mix(in srgb,var(--orange) 14%,transparent)}
.ala tr.tl-unc td{background:color-mix(in srgb,var(--mute) 12%,transparent)}
.ala .ala-ph{display:inline-block;padding:0 6px;border-radius:6px;font-size:12px}
.ala .ala-ph.tl-pre{background:color-mix(in srgb,var(--accent) 18%,transparent)}
.ala .ala-ph.tl-post{background:color-mix(in srgb,var(--green,#3a3) 22%,transparent)}
.ala .ala-ph.tl-tx{background:color-mix(in srgb,var(--orange) 26%,transparent)}
.ala .ala-ph.tl-unc{background:color-mix(in srgb,var(--mute) 22%,transparent)}
.ala .ala-dash tr.dash-ch td{background:var(--sel)}
.ala .ala-dash td.wrap{white-space:normal;max-width:460px}`;
  function ensureCss() { if (typeof document === 'undefined' || document.getElementById('ala-css')) return; const st = document.createElement('style'); st.id = 'ala-css'; st.textContent = CSS; document.head.appendChild(st); }

  const fmtN = (n) => (n == null ? '' : Number(n).toLocaleString('en-US'));
  const plural = (n, a, b) => `${fmtN(n)} ${n === 1 ? a : b || a + 's'}`;
  const warnLi = (c) => `<li class="ala-lvl-${SCH.level(c)}">${esc(SCH.warnText(c))}</li>`;
  const tile = (v, label) => `<div class="rt-tile"><b>${esc(v)}</b><span>${esc(label)}</span></div>`;
  const cut = (t, n) => { const s = String(t == null ? '' : t); return s.length > n ? s.slice(0, n) + '…' : s; };
  const cellText = (v) => (v == null ? '' : String(v));
  function reset(keepSources) { S.inputGen = (S.inputGen || 0) + 1; S.built = null; S.asks = null; S.problems = null; S.pat = { q: '', filter: 'all', page: 0, sel: null }; S.fd = { q: '', state: 'all', flag: '', page: 0, sel: null }; S.lg = { q: '', cat: 'all', page: 0, sel: null }; S.pt = { q: '', cat: 'all', page: 0, sel: null }; S.issuesAll = false; S.relabel = null; if (S.rv && S.rv.an) { S.rv.an = ''; S.rv.item = ''; S.rv.anchor = ''; S.rv.note = 'The data changed, so the aneurysms are numbered again at the next build; choose the aneurysm to review again.'; } if (S.ex) S.ex.preview = null; if (S.va) S.va.result = null; if (!keepSources) { S.ex = null; S.va = null; S.sources = []; S.files = []; S.mappings = {}; S.include = {}; S.role = {}; S.procMap = {}; if (ALA.review) { S.review = ALA.review.create(); S.rv = { an: '', item: '', msg: '', err: '', auditAll: false }; S.tl = { q: '', page: 0, sel: null }; } } }

  /* ---------- loading files ---------- */
  async function fileSha(file) {
    try { if (root.crypto && root.crypto.subtle && file.arrayBuffer) { const d = await root.crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''); } } catch (e) { /* no fingerprint */ }
    return null;
  }
  function addBook(book, file) {
    S.inputGen = (S.inputGen || 0) + 1; // fixes audit FC-1: a build that started before this file came in is set aside
    if (file.sha256 && S.files.some((f) => f.sha256 === file.sha256)) { S.msg = `${file.name} has the same content as a file already loaded, so it was not added again.`; return 0; }
    const list = ING.sourcesFromBook(book, file); const skipped = []; let added = 0;
    for (const s of list) {
      if (S.sources.some((x) => x.sourceId === s.sourceId)) { skipped.push(s.sheet); continue; }
      added++;
      const twin = S.sources.find((x) => x.contentHash === s.contentHash); if (twin) s.identicalTo = twin.label;
      S.sources.push(s); const g = ING.guessMapping(s.cols, s.rows); S.mappings[s.sourceId] = g;
      // Phase 4: a sheet with no report-like column but a procedure-like column starts as a procedures table (D5)
      const pg = TRT ? TRT.guessProcMapping(s.cols) : null; S.procMap[s.sourceId] = pg || {};
      S.role[s.sourceId] = TRT && !g.report && pg && pg.mrn && pg.date && pg.procedure ? 'procedures' : 'reports';
      if (S.role[s.sourceId] === 'procedures') { S.include[s.sourceId] = true; continue; }
      S.include[s.sourceId] = s.headerless || !!(g.mrn && g.report); // a sheet with no MRN-like or report-like column starts unticked; one with no header row starts ticked so its columns can be chosen
    }
    if (skipped.length) {
      const m = `${file.name}: ${skipped.length === 1 ? `sheet "${skipped[0]}" was` : `${skipped.length} sheets (${skipped.map((x) => `"${x}"`).join(', ')}) were`} not added again, because a sheet with the same file name, size and content is already loaded.`;
      S.msg = S.msg ? `${S.msg} ${m}` : m;
    }
    if (added) S.files.push({ name: file.name, size: file.size, sha256: file.sha256, sheets: added });
    // fix2 audit C N1: timelines built before this file came in do not hold it, so they are set aside
    if (added && S.built) { S.built = null; const m = `${file.name} came in after the timelines were built, so those timelines were set aside. Press "Check and build timelines" again to build from every file.`; S.msg = S.msg ? `${S.msg} ${m}` : m; if (S.step !== 'files' && S.step !== 'columns') S.step = 'columns'; }
    return added || (skipped.length ? -1 : 0);
  }
  async function loadFiles(fileList, redraw) {
    const files = [...fileList]; if (!files.length) return;
    reset(true); S.msg = '';
    for (const f of files) {
      S.busy = `Reading ${f.name}…`; redraw();
      try {
        const sha = await fileSha(f);
        const book = await root.TalRead.readFile(f, { mode: 'iso', onProgress: (p) => { if (p && p.pct != null) { S.busy = `Reading ${f.name}… ${p.pct}%`; } } });
        const n = addBook(book, { name: f.name, size: f.size, sha256: sha });
        if (!n && !S.msg) S.msg = `${f.name}: no sheet with a header row and data was found.`;
      } catch (e) { S.msg = `${f.name} could not be read: ${e && e.message ? e.message : e}`; }
    }
    S.busy = ''; if (S.sources.length) S.step = 'columns'; redraw();
  }
  // a table already in TAL's Data list, read like a file with one sheet
  const dataNames = () => (root.RTApp ? root.RTApp.S.ws.order.filter((n) => root.RTApp.S.ws.tables[n]) : []);
  async function addDataTable(name) {
    const t = root.RTApp && root.RTApp.S.ws.tables[name]; if (!t) return;
    reset(true); S.msg = '';
    let sha = null; try { const b = RT.csvBytes(t); sha = await fileSha({ arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }); } catch (e) { sha = null; }
    const n = addBook({ order: [name], sheets: { [name]: { rows: [t.cols, ...t.rows], offset: 0 } } }, { name: `${name} (table in Data)`, size: null, sha256: sha });
    if (!n && !S.msg) S.msg = `${name}: no header row and data were found.`;
    if (S.sources.length) S.step = 'columns';
  }
  // files that belong together (a crosswalk or a label template is saved as one file per table): one or more .xlsx/.csv, or the .zip as saved
  async function readSet(fileList) {
    const book = { order: [], sheets: {} }; const shas = [];
    for (const f of fileList) {
      shas.push(await fileSha(f));
      const inner = /\.zip$/i.test(f.name || '') ? root.XlsxW.unbundle(await f.arrayBuffer()).map((x) => new File([x.data], x.name)) : [f];
      for (const g of inner) { const b = await root.TalRead.readFile(g, { mode: 'iso' }); for (const n of b.order) if (!book.sheets[n]) { book.order.push(n); book.sheets[n] = b.sheets[n]; } }
    }
    return { book, name: fileList.map((f) => f.name).join(', '), sha: shas.filter(Boolean).join(', ') || null };
  }

  /* ---------- building ---------- */
  // Phase 7 C4: an import of BIG_BUILD reports or more is built in steps, with the page showing how far it is and the
  // Build button locked meanwhile; a smaller import is built at once, as before (the result is the same either way)
  const BIG_BUILD = 2000;
  // fixes audit FC-1: what a build was made from. A stepped build whose files, sheets, mappings, roles, ticks or date
  // answers changed while it ran is set aside, not shown, so the page never pairs one set of files with another's results
  function inputsKey() {
    return JSON.stringify([S.inputGen || 0, S.sources.map((s) => [s.sourceId, s.label, s.rows ? s.rows.length : 0]), S.mappings, S.include, S.role, S.procMap, S.dateAnswers, RT.dateOrder]);
  }
  const STALE_MSG = 'The files or settings changed while the timelines were being built, so that build was set aside. Press "Check and build timelines" again to build from what is loaded now.';
  // fix2 audit C N4: after Clear all nothing is loaded, so the page asks for files, not for a new build
  const STALE_EMPTY_MSG = 'Everything was cleared while the timelines were being built, so that build was set aside. Add files to start again.';
  function buildStart() {
    S.problems = null; S.asks = null; S.built = null;
    // Phase 4: an optional procedures table (D5) is read apart from the reports
    const isProc = (s) => S.role[s.sourceId] === 'procedures';
    const procSrcs = S.sources.filter((s) => isProc(s) && S.include[s.sourceId] !== false);
    const pProblems = [], pAsks = [], pPlans = {};
    for (const s of procSrcs) { const pr = TRT.checkProcMapping(s.cols, S.procMap[s.sourceId]); pr.forEach((x) => pProblems.push(`${s.label} (procedures table): ${x}`)); }
    if (!pProblems.length) for (const s of procSrcs) { const pl = ING.planDateColumn(s, S.procMap[s.sourceId].date, { dateOrder: RT.dateOrder, dateAnswers: S.dateAnswers }); pPlans[s.sourceId] = pl; if (!pl.order) pAsks.push(pl); }
    const incReports = Object.assign({}, S.include); for (const s of S.sources) if (isProc(s)) incReports[s.sourceId] = false;
    const r = ING.buildReports(S.sources, { mappings: S.mappings, include: incReports, dateOrder: RT.dateOrder, dateAnswers: S.dateAnswers, today: Date.now() });
    if (!r.ok || pProblems.length || pAsks.length) { const pr = (r.problems || []).concat(pProblems); S.problems = pr.length ? pr : null; const as = (r.asks || []).concat(pAsks); S.asks = as.length ? as : null; return null; }
    // fixes audit FC-8: a sheet with a header row and no data rows gives no analysis (and so nothing to export)
    if (!r.reports.length) { S.problems = ['No reports were read: the sheets chosen for reports have a header row but no data rows. Add a file or sheet that holds reports, or tick another sheet on step 2.']; return null; }
    let events = [], procRows = [];
    for (const s of procSrcs) { const t = TRT.fromTable(s, S.procMap[s.sourceId], pPlans[s.sourceId], Date.now()); events = events.concat(t.events); procRows = procRows.concat(t.rows); }
    const found = VAL.check(r.reports); const cohort = COH.build(r.reports);
    const quality = VAL.summary(S.sources.filter((s) => !isProc(s)), incReports, r.reports, cohort, found);
    return { r, events, procRows, procSrcs, pPlans, found, cohort, quality };
  }
  function buildFinish(C, extraction, extractionError) {
    const { r, events, procRows, procSrcs, pPlans, found, cohort, quality } = C;
    // Phase 3: the same aneurysm across exams, size comparisons, pretreatment categories and the treatment boundary
    let longit = null, longitError = '';
    // Phase 4: treatment type and date, and the analysis after treatment, run inside the same step
    if (extraction && ALA.pretreat) { try { longit = ALA.pretreat.run(cohort, extraction, { events }); } catch (e) { longitError = e && e.message ? e.message : String(e); } }
    // Phase 5: longitMachine is the software result; review decisions that re-run the analysis go into longit only
    S.built = { reports: r.reports, plans: Object.assign({}, r.plans, pPlans), found, cohort, quality, extraction, extractionError, longit, longitError, longitMachine: longit, longitMachineError: longitError, procedures: { sources: procSrcs.map((s) => s.label), rows: procRows, events }, at: new Date() };
    S.relabel = null;
    if (S.review && ALA.review && ALA.review.engineReviews(S.review).length) rerunLongit();
    rvSelGuard();
    S.step = 'quality';
  }
  function build(redraw) {
    if (S.building) return null;
    const syncBuild = (C) => {
      // Phase 2: read aneurysm findings from each report's text (no comparison across exams yet)
      let extraction = null, extractionError = '';
      if (ALA.extract) { try { extraction = ALA.extract.cohort(C.r.reports); } catch (e) { extractionError = e && e.message ? e.message : String(e); } }
      buildFinish(C, extraction, extractionError);
    };
    // the number of rows ticked for the build decides whether it is built in steps (checked again on the reports read)
    const rowsIn = S.sources.filter((s) => S.include[s.sourceId] !== false && S.role[s.sourceId] !== 'procedures').reduce((t, s) => t + (s.rows ? s.rows.length : 0), 0);
    if (!redraw || rowsIn < BIG_BUILD || !ALA.extract || !ALA.extract.cohortChunked) { const C = buildStart(); if (C) syncBuild(C); return null; }
    const pause = () => new Promise((ok) => setTimeout(ok, 0));
    S.building = true; S.buildBusy = `Building: checking ${fmtN(rowsIn)} rows…`; redraw();
    return (async () => {
      await pause();
      const key0 = inputsKey(); const STALE = {}; const stale = () => inputsKey() !== key0;
      const setAside = () => { S.building = false; S.buildBusy = ''; S.built = null; const sm = S.sources.length ? STALE_MSG : STALE_EMPTY_MSG; S.msg = (S.msg && S.msg !== STALE_MSG && S.msg !== STALE_EMPTY_MSG ? S.msg + ' ' : '') + sm; if (S.step !== 'files' && S.step !== 'columns') S.step = S.sources.length ? 'columns' : 'files'; };
      let C = null;
      try { C = buildStart(); } finally { if (!C) { S.building = false; S.buildBusy = ''; } }
      if (!C) return;
      const n = C.r.reports.length;
      S.buildBusy = `Building: reading the findings of report 0 of ${fmtN(n)}…`; redraw(); await pause();
      if (stale()) return setAside();
      let extraction = null, extractionError = '';
      try { extraction = await ALA.extract.cohortChunked(C.r.reports, (i, all) => { if (stale()) throw STALE; S.buildBusy = `Building: reading the findings of report ${fmtN(i)} of ${fmtN(all)}…`; redraw(); }, pause); }
      catch (e) { if (e === STALE) return setAside(); extractionError = e && e.message ? e.message : String(e); }
      if (stale()) return setAside();
      S.buildBusy = `Building: following each aneurysm across ${fmtN(n)} reports…`; redraw(); await pause();
      if (stale()) return setAside();
      try { buildFinish(C, extraction, extractionError); } finally { S.building = false; S.buildBusy = ''; }
    })();
  }

  /* ---------- views ---------- */
  function filesHtml() {
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">1. Files</h2>
      <p class="small muted" style="margin:0 0 10px">One or more Excel (.xlsx, .xls) or CSV files with one radiology report per row: MRN, exam date, report text, and a modality column if there is one. Every sheet is offered; you choose which to use. The files themselves are only read, never changed.</p>
      <div class="ala-row"><label class="rt-btn pri"><input type="file" id="ala-file" multiple accept=".xlsx,.xls,.xlsm,.csv,.tsv,.txt" style="display:none">Choose files</label>
      ${dataNames().length ? `<select class="rt-in" id="ala-data" style="width:auto" aria-label="Use a table in Data"><option value="">or use a table in Data…</option>${dataNames().map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select>` : ''}${S.files.length ? '<button class="rt-btn dan sm" data-ala="clear">Clear all</button>' : ''}</div>
      ${S.busy ? `<p class="small" style="margin:10px 0 0">${esc(S.busy)}</p>` : ''}
      ${S.files.length ? `<div class="rt-tw" style="margin-top:12px"><table><tr><th>File</th><th>Size</th><th>Sheets</th><th>File fingerprint (SHA-256, first 16)</th></tr>${S.files.map((f) => `<tr><td>${esc(f.name)}</td><td class="n">${f.size != null ? fmtN(Math.round(f.size / 1024)) + ' KB' : ''}</td><td class="n">${f.sheets}</td><td><code>${esc(f.sha256 ? f.sha256.slice(0, 16) : 'not available')}</code></td></tr>`).join('')}</table></div>` : ''}
      <p class="small muted" style="margin:12px 0 0">ALA keeps nothing after the page is closed or reloaded. Findings are read from each report, followed across exams before treatment, and, for treated aneurysms, after treatment. An optional procedures table (MRN, date, procedure) gives treatment dates; choose "Procedures table" for that sheet on step 2.</p></div>`;
  }
  function selectHtml(src, key, label, required) {
    const cur = S.mappings[src.sourceId][key] || '';
    return `<label class="rt-f"><b>${esc(label)}${required ? '' : ' (optional)'}</b><select data-ala-map="${esc(src.sourceId)}" data-key="${key}"><option value="">${required ? 'Choose…' : 'None'}</option>${src.cols.map((c) => `<option ${c === cur ? 'selected' : ''} value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label>`;
  }
  function procSelectHtml(src, f) {
    const cur = (S.procMap[src.sourceId] || {})[f.key] || '';
    return `<label class="rt-f"><b>${esc(f.label)}${f.required ? '' : ' (optional)'}</b><select data-ala-pmap="${esc(src.sourceId)}" data-key="${f.key}"><option value="">${f.required ? 'Choose…' : 'None'}</option>${src.cols.map((c) => `<option ${c === cur ? 'selected' : ''} value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label>`;
  }
  const roleHtml = (s) => TRT ? `<label class="rt-f" style="margin:8px 0 0;max-width:320px"><b>This sheet holds</b><select data-ala-role="${esc(s.sourceId)}"><option value="reports" ${S.role[s.sourceId] !== 'procedures' ? 'selected' : ''}>Radiology reports</option><option value="procedures" ${S.role[s.sourceId] === 'procedures' ? 'selected' : ''}>Procedures table (optional): MRN, date, procedure</option></select></label>` : '';
  function procSourceHtml(s) {
    const on = S.include[s.sourceId] !== false; const mp = S.procMap[s.sourceId] || {}; const probs = on ? TRT.checkProcMapping(s.cols, mp) : [];
    const J = (k) => (mp[k] ? s.cols.indexOf(mp[k]) : -1); const pv = s.rows.slice(0, 5);
    return `<div class="ala-src ${on ? '' : 'off'}"><h3><label><input type="checkbox" data-ala-inc="${esc(s.sourceId)}" ${on ? 'checked' : ''}> ${esc(s.label)}</label> <span class="rt-badge">procedures table</span></h3>
      <p class="small muted" style="margin:0">${s.headerless ? 'No header row' : `Header on spreadsheet row ${s.headerRow}`} · ${plural(s.rows.length, 'data row')}. Each row is one procedure. Only a row that names an aneurysm treatment (coiling, clipping, flow diversion, an intrasaccular device, parent artery occlusion, or embolization or surgery at an aneurysm site) counts. A diagnostic angiogram, another procedure or another target is not counted, and a name that is not recognised is listed to check. A row whose procedure or status says planned, cancelled, attempted or not done is not counted as treatment. With no location, a row names no single aneurysm and is kept for review.</p>
      ${roleHtml(s)}
      ${on ? `<div class="ala-map">${TRT.PROC_FIELDS.map((f) => procSelectHtml(s, f)).join('')}</div>${probs.map((p) => `<p class="ala-prob">${esc(p)}</p>`).join('')}
      <div class="rt-tw"><table><tr><th>Row</th><th>MRN</th><th>Date</th><th>Procedure</th><th>Location</th><th>Status</th></tr>${pv.map((r) => `<tr><td class="n">${r.excelRow}</td>${['mrn', 'date', 'procedure', 'location', 'status'].map((k) => `<td>${esc(cut(cellText(J(k) >= 0 ? r.cells[J(k)] : ''), 80))}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p class="small muted" style="margin:6px 0 0">Not used.</p>'}</div>`;
  }
  function columnsHtml() {
    if (!S.sources.length) return '<div class="rt-card"><p class="muted" style="margin:0">Load a file first.</p></div>';
    const srcs = S.sources.map((s) => {
      if (S.role[s.sourceId] === 'procedures') return procSourceHtml(s);
      const on = S.include[s.sourceId] !== false; const probs = on ? SCH.checkMapping(s.cols, S.mappings[s.sourceId]) : [];
      const pv = ING.preview(s, S.mappings[s.sourceId], 5);
      return `<div class="ala-src ${on ? '' : 'off'}"><h3><label><input type="checkbox" data-ala-inc="${esc(s.sourceId)}" ${on ? 'checked' : ''}> ${esc(s.label)}</label></h3>
        <p class="small muted" style="margin:0">${s.headerless ? 'No header row' : `Header on spreadsheet row ${s.headerRow}`} · ${plural(s.rows.length, 'data row')}${s.blankRows ? ` · ${plural(s.blankRows, 'blank row')} skipped` : ''}</p>
        ${roleHtml(s)}
        ${s.headerless ? `<p class="rt-warnbox small" style="margin:8px 0 0">The first filled row holds data (a number, a date or a long text), not column names, so it is read as a report. Columns are named Column 1, Column 2 and so on; choose each one below.</p>` : ''}
        ${s.encoding === 'windows-1252' ? `<p class="rt-warnbox small" style="margin:8px 0 0">This text file is not saved as UTF-8, so it was read as Windows-1252 (the usual "CSV" from Excel on Windows). Check accented letters and quote marks in the preview; if they look wrong, save the file again as "CSV UTF-8" and load it again.</p>` : ''}
        ${s.identicalTo ? `<p class="rt-warnbox small" style="margin:8px 0 0">${esc(SCH.warnText('source_identical'))} (${esc(s.identicalTo)}). Every report in it will show as an exact duplicate; untick one of them unless that is what you want.</p>` : ''}
        ${on ? `<div class="ala-map">${selectHtml(s, 'mrn', 'MRN', true)}${selectHtml(s, 'date', 'Exam date', true)}${selectHtml(s, 'report', 'Report text', true)}${selectHtml(s, 'modality', 'Modality', false)}</div>
        ${probs.map((p) => `<p class="ala-prob">${esc(p)}</p>`).join('')}
        <div class="rt-tw"><table><tr><th>Row</th><th>MRN</th><th>Exam date</th><th>Modality</th><th>Report (start)</th></tr>${pv.map((r) => `<tr><td class="n">${r.excelRow}</td><td>${esc(cellText(r.mrn))}</td><td>${esc(cellText(r.date))}</td><td>${esc(cellText(r.modality))}</td><td>${esc(cut(r.report, 110))}</td></tr>`).join('')}</table></div>
        <p class="small muted" style="margin:6px 0 0">Preview of the first ${pv.length} rows exactly as read.</p>` : '<p class="small muted" style="margin:6px 0 0">Not used.</p>'}</div>`;
    }).join('');
    const answered = Object.entries(S.dateAnswers);
    const asks = S.asks ? `<div class="ala-ask"><b>Day/month order needed</b><p class="small" style="margin:4px 0 8px">These date columns hold dates like 03/04/2022 that could be read two ways. Choose the order for each column; the answer is used for every date in that column and named in the data-quality report.</p>
      ${S.asks.map((a) => `<div style="margin:8px 0"><div class="small"><b>${esc(a.sourceLabel)}</b>, column "${esc(a.column)}": ${a.mixed ? 'some dates only fit day first and others only month first, for example' : 'for example'} <code>${esc(a.example)}</code> is ${esc(a.asDmy || 'not a date')} read day first, or ${esc(a.asMdy || 'not a date')} read month first.</div>
      <div class="ala-row" style="margin-top:6px"><button class="rt-btn sm" data-ala-date="${esc(a.key)}" data-v="dmy">Day first</button><button class="rt-btn sm" data-ala-date="${esc(a.key)}" data-v="mdy">Month first</button></div></div>`).join('')}</div>` : '';
    const ansHtml = answered.length ? `<p class="small muted" style="margin:10px 0 0">Your date answers: ${answered.map(([k, v]) => `${esc(k.split('|').slice(1).join('|'))} (${v === 'dmy' ? 'day first' : 'month first'})`).join(', ')}. <button class="rt-btn sm" data-ala="clear-dates">Ask again</button></p>` : '';
    const probs = S.problems ? `<div class="rt-warnbox" style="margin-top:12px">${S.problems.map((p) => `<div>${esc(p)}</div>`).join('')}</div>` : '';
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">2. Columns</h2><p class="small muted" style="margin:0">TAL guessed each column from its name. Check every sheet, then build the patient timelines.</p>${srcs}${asks}${probs}${ansHtml}
      <div class="ala-row" style="margin-top:14px"><button class="rt-btn pri" data-ala="build" ${S.building || S.busy ? 'disabled' : ''}>Check and build timelines</button>${S.buildBusy ? `<span class="small" role="status" aria-live="polite">${esc(S.buildBusy)}</span>` : ''}</div></div>`;
  }
  function qualityHtml() {
    const B = S.built; if (!B) return '<div class="rt-card"><p class="muted" style="margin:0">Build the timelines first (step 2).</p></div>';
    const q = B.quality; const exams = B.cohort.patients.reduce((a, p) => a + p.nExams, 0);
    const kv = (rows) => `<div class="rt-tw"><table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${esc(v)}</td></tr>`).join('')}</table></div>`;
    const issues = q.issues; const shown = S.issuesAll ? issues : issues.slice(0, ROWS_SHOWN);
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">3. Data quality</h2>
      <div class="rt-tiles">${tile(fmtN(q.reports), 'reports read')}${tile(fmtN(q.patients.total), 'patients (by MRN)')}${tile(fmtN(exams), 'exams counted')}${tile(fmtN(issues.length), 'reports to check')}${tile(q.dates.first ? `${q.dates.first} to ${q.dates.last}` : 'none', 'exam dates')}</div>
      <p class="small muted" style="margin:8px 0 0">Every number is counted from the rows you loaded. Built ${esc(B.at.toLocaleString())} with ALA schema ${esc(SCH.VERSION.schema)}, rules ${esc(SCH.VERSION.rules)}.</p>
      <div class="ala-row" style="margin-top:10px"><button class="rt-btn" data-ala="save-quality">Save data-quality report (.zip)</button><span class="small muted">The saved report has file and sheet names, counts, reasons and spreadsheet row numbers: no MRN column and no report text. A file or sheet name is copied as it is, so rename a file whose name holds an MRN before loading it.</span></div></div>
    <div class="rt-card"><h3 style="margin:0 0 8px">Patients and MRNs</h3>${kv([['MRN usable', fmtN(q.mrn.ok)], ['MRN missing (not given to any patient)', fmtN(q.mrn.missing)], ['MRN unreadable, Excel number format (not given to any patient)', fmtN(q.mrn.unreadable)], ['Groups of MRNs differing only in zeros, case or punctuation (kept apart)', fmtN(q.mrn.nearGroups)], ['Patients with 2 or more counted exams', fmtN(q.patients.withTwoOrMoreExams)], ['Patients with 1 counted exam', fmtN(q.patients.withOneExam)], ['Patients with no counted exam', fmtN(q.patients.withNoCountedExam)], ['Counted exams per patient (min / median / max)', q.patients.examsPerPatient ? `${q.patients.examsPerPatient.min} / ${q.patients.examsPerPatient.median} / ${q.patients.examsPerPatient.max}` : '']])}
      <p class="small muted" style="margin:8px 0 0">MRNs are matched exactly as TAL reads them: leading zeros and letter case are kept, and a trailing ".0" on digits is dropped. MRNs that look alike are flagged, never merged.</p></div>
    <div class="rt-card"><h3 style="margin:0 0 8px">Exam dates</h3>${kv([['Readable', fmtN(q.dates.ok)], ['Missing', fmtN(q.dates.missing)], ['Unreadable', fmtN(q.dates.unreadable)]])}
      <div class="rt-tw" style="margin-top:8px"><table><tr><th>Sheet</th><th>Date column</th><th>Order used</th><th>How</th></tr>${Object.values(B.plans).map((p) => `<tr><td>${esc(p.sourceLabel)}</td><td>${esc(p.column)}</td><td>${p.order === 'dmy' ? 'day first' : 'month first'}</td><td>${esc(p.how)}</td></tr>`).join('')}</table></div></div>
    <div class="rt-card"><h3 style="margin:0 0 8px">Modality</h3><div class="rt-tw"><table><tr><th>Modality (how it was found)</th><th>Reports</th></tr>${Object.entries(q.modality).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${fmtN(v)}</td></tr>`).join('')}</table></div>
      <p class="small muted" style="margin:8px 0 0">"column": from the modality column. "inferred": no column value, and names of exactly one of CTA, MRA or DSA appear in the report; the matching words are highlighted in the patient timeline. Otherwise Unknown. Other: a column value that is not CTA, MRA or DSA, kept as typed.</p></div>
    <div class="rt-card"><h3 style="margin:0 0 8px">Duplicates</h3>${kv([['Exact duplicates (same patient, day and text; kept, not counted twice)', fmtN(q.duplicates.exact)], ['Exact duplicates whose modality differs from the original (check which is right)', fmtN(q.duplicates.modalityConflicts || 0)], ['Same patient and day, different text (groups; both counted)', fmtN(q.duplicates.sameDayGroups)], ['Same patient and text on another date (groups)', fmtN(q.duplicates.sameTextOtherDateGroups)], [`Same text (${VAL.OTHER_PATIENT_MIN}+ characters) under different MRNs (groups)`, fmtN(q.duplicates.sameTextOtherPatientGroups)]])}</div>
    <div class="rt-card"><h3 style="margin:0 0 8px">Not counted as an exam, and why</h3>${Object.keys(q.exclusionReasons).length ? kv(Object.entries(q.exclusionReasons).map(([k, v]) => [k, fmtN(v)])) : '<p class="small muted" style="margin:0">Every report was counted.</p>'}</div>
    <div class="rt-card"><h3 style="margin:0 0 8px">Reports to check (${fmtN(issues.length)})</h3>
      ${issues.length ? `<div class="rt-tw"><table><tr><th>Sheet</th><th>Row</th><th>Warnings</th></tr>${shown.map((x) => `<tr><td>${esc(x.source)}</td><td class="n">${x.excelRow}</td><td class="wrap" style="white-space:normal">${x.codes.map((c) => `<span class="ala-lvl-${SCH.level(c)}">${esc(SCH.warnText(c))}</span>`).join('<br>')}</td></tr>`).join('')}</table></div>
      ${issues.length > shown.length ? `<p class="small" style="margin:8px 0 0">Showing ${fmtN(shown.length)} of ${fmtN(issues.length)}. <button class="rt-btn sm" data-ala="issues-all">Show all</button></p>` : ''}` : '<p class="small muted" style="margin:0">No warnings.</p>'}</div>`;
  }
  const FILTERS = [['all', 'All patients'], ['multi', '2 or more exams'], ['one', '1 exam'], ['none', 'No counted exam'], ['warn', 'With warnings'], ['sameday', 'Same-day exams']];
  function patientsHtml() {
    const B = S.built; if (!B) return '<div class="rt-card"><p class="muted" style="margin:0">Build the timelines first (step 2).</p></div>';
    const q = S.pat.q.trim().toLowerCase();
    const f = { all: () => true, multi: (p) => p.nExams >= 2, one: (p) => p.nExams === 1, none: (p) => p.nExams === 0, warn: (p) => p.nWarnings > 0, sameday: (p) => p.sameDayExams }[S.pat.filter] || (() => true);
    const list = B.cohort.patients.filter((p) => f(p) && (!q || p.mrn.toLowerCase().includes(q)));
    const pages = Math.max(1, Math.ceil(list.length / PAGE)); if (S.pat.page >= pages) S.pat.page = pages - 1;
    const pageList = list.slice(S.pat.page * PAGE, S.pat.page * PAGE + PAGE);
    const sel = S.pat.sel != null ? B.cohort.patients.find((p) => p.mrn === S.pat.sel) : null;
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">4. Patients</h2>
      <div class="ala-row"><label class="rt-f" style="flex:1 1 220px"><b>Find MRN</b><input type="text" id="ala-q" value="${esc(S.pat.q)}" autocomplete="off"></label>
      <label class="rt-f" style="flex:0 1 220px"><b>Show</b><select id="ala-filter">${FILTERS.map(([k, l]) => `<option value="${k}" ${k === S.pat.filter ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
      <p class="small muted" style="margin:8px 0">${plural(list.length, 'patient')} of ${fmtN(B.cohort.patients.length)}. Click a patient to see the timeline.</p>
      <div class="rt-tw ala-plist"><table><tr><th>MRN</th><th>Exams</th><th>Reports</th><th>First exam</th><th>Last exam</th><th>Days between</th><th>Modalities</th><th>Warnings</th></tr>
      ${pageList.map((p) => `<tr data-ala-pat="${esc(p.mrn)}" aria-selected="${sel && sel.mrn === p.mrn}" tabindex="0"><td>${esc(p.mrn)}</td><td class="n">${p.nExams}</td><td class="n">${p.nReports}</td><td>${esc(p.firstDate)}</td><td>${esc(p.lastDate)}</td><td class="n">${p.spanDays == null ? '' : fmtN(p.spanDays)}</td><td>${esc(Object.entries(p.modalities).map(([k, v]) => `${k} ${v}`).join(', '))}</td><td class="n">${p.nWarnings || ''}</td></tr>`).join('')}</table></div>
      ${pages > 1 ? `<div class="ala-row" style="margin-top:8px"><button class="rt-btn sm" data-ala="prev" ${S.pat.page ? '' : 'disabled'}>Previous</button><span class="small">Page ${S.pat.page + 1} of ${pages}</span><button class="rt-btn sm" data-ala="next" ${S.pat.page < pages - 1 ? '' : 'disabled'}>Next</button></div>` : ''}</div>
      ${sel ? timelineHtml(sel) : ''}`;
  }
  function markEvidence(text, ev) {
    if (!ev) return esc(text);
    return esc(text.slice(0, ev.start)) + '<mark>' + esc(text.slice(ev.start, ev.end)) + '</mark>' + esc(text.slice(ev.end));
  }
  // one line per exam in the timeline: what was read from this report alone (no comparison)
  function findingLine(r) {
    const EX = S.built && S.built.extraction; const x = EX && EX.byId.get(r.reportId); if (!x) return '';
    const an = x.lesions.filter((l) => l.kind === 'aneurysm');
    const words = an.length ? an.map((l) => { const sz = x.measurements.filter((m) => m.lesionId === l.lesionId && m.status === 'kept' && m.time === 'current'); return `${ALA.anatomy.label(l.location)}${l.status !== 'present' ? ' (' + l.status + ')' : ''}${sz.length ? ' ' + sz.map(sizeText).join(', ') : ''}`; }).join('; ') : x.stateLabel;
    return `<br><span class="small">Read: ${esc(words)}</span> <button class="rt-btn sm" data-ala-open="${esc(r.reportId)}">Findings</button>`;
  }
  function timelineHtml(p) {
    const byId = S.built.cohort.byId;
    const rows = p.timeline.map((e) => {
      const r = byId.get(e.reportId);
      const rel = r.related.map((x) => { const o = byId.get(x.reportId); return o ? `${x.kind === 'exact' ? 'Exact duplicate' : x.kind === 'same-day-different-text' ? 'Same day as' : x.kind === 'same-text-other-date' ? 'Same text as' : 'Same text under another MRN as'}: ${o.sourceLabel} row ${o.excelRow}` : ''; }).filter(Boolean);
      const modNote = r.modalitySource === 'column' ? `from column: "${cellText(r.modalityRaw)}"` : r.modalitySource === 'inferred' ? `inferred from the words "${r.modalityEvidence.text}" (characters ${r.modalityEvidence.start + 1} to ${r.modalityEvidence.end})` : 'not found';
      return `<tr class="${e.counted ? '' : 'nc'}"><td class="n">${esc(e.examLabel || (e.examNo ? String(e.examNo) : '–'))}</td><td>${esc(e.date || 'undated')}${e.time ? ' ' + esc(e.time) : ''}${e.sameDay ? ` <span class="rt-badge">${e.orderUnknown ? 'same day, order not known' : 'same day'}</span>` : ''}</td><td class="n">${e.daysFromFirst == null ? '' : fmtN(e.daysFromFirst)}</td><td class="n">${e.daysFromPrevious == null ? '' : fmtN(e.daysFromPrevious)}</td><td>${esc(r.modality)}</td>
        <td class="wrap">${esc(r.sourceLabel)}, row ${r.excelRow}${e.note ? `<br><span class="small muted">${esc(e.note)}</span>` : ''}${findingLine(r)}</td>
        <td class="wrap">${r.warnings.length || rel.length ? `<ul class="small" style="margin:0;padding-left:16px">${r.warnings.map(warnLi).join('')}${rel.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        <details><summary class="small">Original report (${fmtN(r.textLength)} characters)</summary><div class="small muted" style="margin-top:6px">Report ID ${esc(r.reportId)} · date as typed: "${esc(cellText(r.dateRaw))}" (${esc(r.dateOrder === 'dmy' ? 'day first' : 'month first')}, ${esc(r.dateHow)}) · MRN as typed: "${esc(cellText(r.mrnRaw))}" · modality ${esc(modNote)} · text SHA-256 ${esc(r.textSha256 ? r.textSha256.slice(0, 16) : 'none')}</div><pre class="ala-text">${markEvidence(r.text, r.modalitySource === 'inferred' ? r.modalityEvidence : null)}</pre></details></td></tr>`;
    }).join('');
    return `<div class="rt-card"><h3 style="margin:0 0 4px">Timeline: MRN ${esc(p.mrn)}</h3>
      <p class="small muted" style="margin:0 0 10px">${plural(p.nExams, 'counted exam')} · ${plural(p.nReports, 'report')}${p.nUndated ? ` · ${fmtN(p.nUndated)} undated` : ''}${p.nExactDuplicates ? ` · ${plural(p.nExactDuplicates, 'exact duplicate')}` : ''}. Every report is listed in exam-date order; undated reports come last and are not placed in order. Grey rows are not counted as exams. Exams on the same day without their own times share a number with letters (2a, 2b), since their order is not known.</p>
      <div class="rt-tw ala-tl" style="max-height:none"><table><tr><th>Exam</th><th>Date</th><th>Days from first</th><th>Days since previous</th><th>Modality</th><th>Source</th><th>Warnings and report</th></tr>${rows}</table></div></div>`;
  }

  /* ---------- Phase 2: findings read from each report ---------- */
  const STATE_ORDER = ['described', 'uncertainOnly', 'postTreatment', 'negatedOnly', 'infundibulumOnly', 'otherOnly', 'none', 'noText'];
  // Plain words for the flags kept on single findings (report-level flags use ALA.extract.FLAG_TEXT)
  const ITEM_FLAG = {
    location_unknown: 'no artery named', side_unknown: 'side not written', side_on_midline_vessel: 'a side is written for a midline vessel', two_vessels: 'two vessels named, junction not resolved',
    extracranial: 'neck vessel (outside the head)', split_from_bilateral: 'from "bilateral", read as one right and one left', same_location_count: 'count stated for one site', count_list_mismatch: 'listed aneurysms do not match the stated count', plural_count_unclear: 'plural, number not stated',
    which_aneurysm_unclear: 'could mean more than one aneurysm', may_duplicate_other_lesion: 'may be the same as another aneurysm here', other_side_same_vessel: 'same vessel also named on the other side',
    alternative_reading: 'written as one reading or another ("versus", "or")', post_treatment_wording: 'residual, recurrence or remnant wording', treated_words: 'treatment words nearby (coiled, clipped...)',
    not_counted_infundibulum: 'infundibulum, not counted as an aneurysm', not_counted_junctional: 'junctional dilatation, not counted', also_described_as_uncertain: 'also described with doubt in this report', outpouching_possible_aneurysm: 'outpouching that may be an aneurysm (possible)', location_from_count_phrase: 'site taken from the count phrase ("two right MCA aneurysms: ...")', side_from_count_phrase: 'side taken from the count phrase',
    refers_to_all: 'refers to all aneurysms ("both", "all")', range: 'a range (from - to)', two_aneurysms_one_phrase: 'one size written for two aneurysms', two_aneurysms_equally_close: 'two aneurysms equally close',
    no_aneurysm_in_sentence: 'no aneurysm word in the sentence', mention_negated: 'size next to "no aneurysm"', mention_family: 'size in a family history', mention_hypothetical: 'size in a rule-out phrase',
    mention_indication: 'size in the clinical history', mention_uncertain: 'size of an uncertain finding', infundibulum_size: 'size of an infundibulum, not an aneurysm', size_outside_usual_range: 'under 0.5 mm or over 60 mm: check it',
    several_aneurysms_in_sentence: 'more than one aneurysm in the sentence',
    non_cerebral: 'aneurysm outside the brain, not counted', decimal_comma: 'decimal comma read as a point (4,5 = 4.5)', respectively: 'paired by "respectively" in the order written',
    respectively_not_paired: '"respectively", but the numbers of sizes and aneurysms differ', one_of_several: 'named as one of several ("the largest at...")', ratio_nearby: 'a ratio is written nearby',
  };
  const itemFlags = (fl) => (fl && fl.length ? fl.map((f) => `<span class="rt-badge">${esc(ITEM_FLAG[f] || f)}</span>`).join(' ') : '');
  const TIME_LABEL = { current: 'this exam', prior: 'earlier exam (as written)', historical: 'history' };
  const SCOPE_LABEL = { one: 'one aneurysm', all: 'all aneurysms in the report', report: 'the whole exam', unclear: 'not clear which aneurysm' };
  const MEAS_STATUS = { kept: 'kept as an aneurysm size', excluded: 'left out: not an aneurysm size', context: 'kept for review, not used (absent, family, rule-out or history wording)', unlinked: 'not given to an aneurysm' };
  const EX_LABEL = { EXTRACRANIAL: 'aneurysm or vessel outside the brain', MALFORMATION: 'AVM, fistula or other malformation', PARENCHYMA: 'brain finding (lesion, white matter, edema)', HEMORRHAGE: 'bleed or hematoma', INFARCT: 'infarct', CYST: 'cyst', MASS: 'mass or other lesion', VESSEL: 'vessel size', STENOSIS: 'stenosis', TECHNIQUE: 'technique (slice, series)', DEVICE: 'device (coil, stent, catheter)', SHIFT: 'other anatomy', SECTION: 'technique section' };
  const mm = (v) => (v == null ? '?' : String(Math.round(v * 100) / 100));
  function sizeText(m) {
    let t = m.valuesMm.map(mm).join(' x ') + ' mm';
    // a range keeps both ends (range.fromMm, range.toMm); its single value is left empty on purpose (ALA2-18)
    if (m.range) t = `${m.valuesMm.length > 1 ? m.valuesMm.slice(0, -1).map(mm).join(' x ') + ' x ' : ''}${mm(m.range.fromMm)} to ${mm(m.range.toMm)} mm`;
    if (m.approx) t = `${m.approx} ${t}`;
    return t;
  }
  function dimText(m) {
    if (m.dimType === 'labelled' && m.dims) return m.dims.join(' x ');
    return (ALA.measure && ALA.measure.DIM_LABEL[m.dimType]) || m.dimType;
  }
  // the sentence that holds a finding, with the finding's words marked
  function senHtml(x, span) {
    const t = x.text; const a = span.start - x.start, b = span.end - x.start;
    return `<p class="ala-sen">${esc(t.slice(0, a))}<mark>${esc(t.slice(a, b))}</mark>${esc(t.slice(b))}</p>`;
  }
  // whole report with every finding marked; where two overlap, the first one is marked
  function markAll(text, ex) {
    const spans = [];
    for (const m of ex.mentions) spans.push({ ...m.span, c: m.countable && ['present', 'uncertain', 'post-treatment', 'not-seen-now'].includes(m.status) ? 'm-an' : 'm-off', t: `${m.mentionId}: ${m.status}` });
    for (const m of ex.measurements) spans.push({ ...m.span, c: m.status === 'kept' ? 'm-sz' : 'm-off', t: `${m.measId}: ${m.status}` });
    for (const s of ex.statements) spans.push({ ...s.span, c: 'm-st', t: `${s.stmtId}: ${s.kind}` });
    spans.sort((a, b) => a.start - b.start || b.end - a.end);
    let out = '', at = 0;
    for (const sp of spans) { if (sp.start < at) continue; out += esc(text.slice(at, sp.start)) + `<mark class="${sp.c}" title="${esc(sp.t)}">${esc(text.slice(sp.start, sp.end))}</mark>`; at = sp.end; }
    return out + esc(text.slice(at));
  }

  function findingsHtml() {
    const B = S.built; if (!B) return '<div class="rt-card"><p class="muted" style="margin:0">Build the timelines first (step 2).</p></div>';
    if (!B.extraction) return `<div class="rt-card"><p class="ala-prob" style="margin:0">${esc(B.extractionError ? 'Findings could not be read: ' + B.extractionError : 'The findings reader is not part of this build.')}</p></div>`;
    const EX = B.extraction, SUM = EX.summary, FT = ALA.extract.FLAG_TEXT, ST = ALA.extract.STATE;
    const reps = B.reports.filter((r) => EX.byId.has(r.reportId));
    const q = S.fd.q.trim().toLowerCase();
    const list = reps.filter((r) => { const x = EX.byId.get(r.reportId); return (S.fd.state === 'all' || x.state === S.fd.state) && (!S.fd.flag || (x.flags || []).includes(S.fd.flag)) && (!q || String(r.mrn || '').toLowerCase().includes(q)); })
      .sort((a, b) => String(a.mrn || '').localeCompare(String(b.mrn || '')) || (a.dateMs == null) - (b.dateMs == null) || (a.dateMs || 0) - (b.dateMs || 0) || a.loadOrder - b.loadOrder);
    const pages = Math.max(1, Math.ceil(list.length / PAGE)); if (S.fd.page >= pages) S.fd.page = pages - 1;
    const pageList = list.slice(S.fd.page * PAGE, S.fd.page * PAGE + PAGE);
    const L = SUM.lesions, M = SUM.measurements;
    const flagRows = Object.entries(SUM.flags).sort((a, b) => b[1] - a[1]);
    const sel = S.fd.sel ? reps.find((r) => r.reportId === S.fd.sel) : null;
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">5. Findings</h2>
      <p class="small muted" style="margin:0 0 10px">Read from each report's own text, one report at a time. This step reads each report on its own: comparing exams, size change and treatment are in the steps after it. Every finding keeps the sentence it came from and the rule that read it. A report with no aneurysm words is shown as "no aneurysm wording found", never as "no aneurysm". Exact duplicate reports are read but counted once.</p>
      <div class="rt-tiles">${tile(fmtN(SUM.reportsWithText), 'reports read')}${tile(fmtN(SUM.byState.described || 0), 'reports with an aneurysm described')}${tile(fmtN(L.counted), 'aneurysms described as present')}${tile(fmtN(L.uncertain), 'uncertain aneurysm findings')}${tile(fmtN(L.postTreatment + L.historical + L.notSeenNow), 'after treatment, history or not seen now')}${tile(fmtN(M.kept), 'sizes given to an aneurysm')}${tile(fmtN(M.unlinked), 'sizes not given to one aneurysm')}${tile(fmtN(M.excluded + M.context), 'numbers left out or kept only for review')}${tile(fmtN(SUM.statements.total), 'stated changes (as written)')}</div>
      <details style="margin-top:10px"><summary class="small">Reading by report (${fmtN(SUM.reportsWithText)} reports)</summary><div class="rt-tw" style="margin-top:6px"><table><tr><th>Reading</th><th>Reports</th></tr>${STATE_ORDER.filter((k) => SUM.byState[k]).map((k) => `<tr><td>${esc(ST[k])}</td><td class="n">${fmtN(SUM.byState[k])}</td></tr>`).join('')}</table></div></details>
      ${flagRows.length ? `<p class="small" style="margin:10px 0 0"><b>To check</b> (click to show those reports)</p><div class="ala-fl">${flagRows.map(([f, n]) => `<button class="rt-btn sm" data-ala-flag="${esc(f)}" aria-pressed="${S.fd.flag === f}" title="${esc(FT[f] || f)}">${esc(FT[f] || f)} · ${fmtN(n)}</button>`).join('')}${S.fd.flag ? '<button class="rt-btn sm" data-ala-flag="">Show all</button>' : ''}</div>` : ''}
      <div class="ala-row" style="margin-top:12px"><label class="rt-f" style="flex:1 1 200px"><b>Find MRN</b><input type="text" id="ala-fq" value="${esc(S.fd.q)}" autocomplete="off"></label>
      <label class="rt-f" style="flex:0 1 260px"><b>Reading</b><select id="ala-fstate"><option value="all">All reports</option>${STATE_ORDER.map((k) => `<option value="${k}" ${k === S.fd.state ? 'selected' : ''}>${esc(ST[k])}</option>`).join('')}</select></label></div>
      <p class="small muted" style="margin:8px 0">${plural(list.length, 'report')}${S.fd.flag ? ` with: ${esc(FT[S.fd.flag] || S.fd.flag)}` : ''}. Click a report to see what was read and why.</p>
      <div class="rt-tw ala-plist"><table><tr><th>MRN</th><th>Date</th><th>Modality</th><th>Reading</th><th>Aneurysms</th><th>Sizes kept</th><th>To check</th></tr>
      ${pageList.map((r) => { const x = EX.byId.get(r.reportId); const an = x.lesions.filter((l) => l.kind === 'aneurysm'); return `<tr data-ala-rep="${esc(r.reportId)}" aria-selected="${!!(sel && sel.reportId === r.reportId)}" tabindex="0"><td>${esc(r.mrn || '(no MRN)')}</td><td>${esc(r.date || 'undated')}</td><td>${esc(r.modality)}</td><td>${esc(x.stateLabel)}${x.duplicate ? ' <span class="rt-badge">exact duplicate</span>' : ''}</td><td class="n">${an.length || ''}</td><td class="n">${x.measurements.filter((m) => m.status === 'kept').length || ''}</td><td class="small">${esc((x.flags || []).map((f) => FT[f] || f).join('; '))}</td></tr>`; }).join('')}</table></div>
      ${pages > 1 ? `<div class="ala-row" style="margin-top:8px"><button class="rt-btn sm" data-ala="fprev" ${S.fd.page ? '' : 'disabled'}>Previous</button><span class="small">Page ${S.fd.page + 1} of ${pages}</span><button class="rt-btn sm" data-ala="fnext" ${S.fd.page < pages - 1 ? '' : 'disabled'}>Next</button></div>` : ''}</div>
      ${sel ? reportFindingsHtml(sel, EX.byId.get(sel.reportId)) : ''}`;
  }

  function reportFindingsHtml(r, x) {
    const sen = (i) => x.sentences[i];
    const SL = ALA.context.STATUS_LABEL, AL = ALA.anatomy.label;
    const measById = new Map(x.measurements.map((m) => [m.measId, m])); const stById = new Map(x.statements.map((s) => [s.stmtId, s]));
    const lesRows = x.lesions.map((l) => {
      const first = l.mentions[0];
      const sizes = (l.measIds || []).map((id) => measById.get(id)).filter((m) => m && m.status === 'kept').map((m) => `${esc(sizeText(m))} <span class="muted">(${esc(dimText(m))}, ${esc(TIME_LABEL[m.time] || m.time)})</span>`).join('<br>');
      const sts = (l.stmtIds || []).map((id) => stById.get(id)).filter(Boolean).map((s) => `${esc(s.kind)}${s.degree ? ' (' + esc(s.degree) + ')' : ''}`).join('<br>');
      return `<tr><td>${esc(l.lesionId)}</td><td class="wrap">${esc(AL(l.location))}${l.location ? `<div class="small muted">${esc(l.location.rules.concat(l.location.sideRule ? [l.location.sideRule] : []).join(' · '))}</div>` : ''}</td><td>${esc(l.kind)}${l.counted ? '' : ' <span class="rt-badge">not counted</span>'}</td><td class="wrap">${esc(SL[l.status] || l.status)}<div class="small muted">certainty: ${esc(l.certainty)}</div></td><td class="wrap">${sizes || '<span class="muted">no size linked</span>'}</td><td class="wrap">${sts}</td><td class="wrap">${esc((l.morphology || []).join(', '))}</td>
        <td class="wrap">${itemFlags(l.flags)}${l.mentions.length > 1 ? `<div class="small muted">${plural(l.mentions.length, 'mention')} grouped (${esc(l.mentions.map((m) => m.groupRule || '').filter(Boolean).join(', ') || 'same site')})</div>` : ''}${first ? senHtml(sen(first.sentenceIdx), first.span) : ''}</td></tr>`;
    }).join('');
    const mentRows = x.mentions.map((m) => `<tr><td>${esc(m.mentionId.split('-').pop())}</td><td>${esc(m.raw)}</td><td class="wrap">${esc(SL[m.status] || m.status)}${m.statusAsWritten ? `<div class="small muted">as written: ${esc(m.statusAsWritten)}</div>` : ''}<div class="small muted">${esc(m.contextRule || '')}${m.cues && m.cues.length ? ' · ' + esc(m.cues.map((c) => (c.text ? '"' + c.text + '"' : c.note || '')).join(', ')) : ''}</div></td><td>${esc(m.certainty)}</td><td class="wrap">${esc(AL(m.location))}<div class="small muted">${esc(m.linkRule || '')}</div></td><td>${esc(m.lesionId || '—')}</td><td class="wrap">${itemFlags(m.flags)}${senHtml(sen(m.sentenceIdx), m.span)}</td></tr>`).join('');
    const measRows = x.measurements.map((m) => `<tr><td>${esc(m.measId.split('-').pop())}</td><td>${esc(m.raw)}</td><td>${m.status === 'kept' || m.status === 'unlinked' ? esc(sizeText(m)) : ''}</td><td class="wrap">${esc(dimText(m))}<div class="small muted">${esc(m.dimRule)}</div></td><td>${esc(TIME_LABEL[m.time] || m.time)}<div class="small muted">${esc(m.timeRule)}</div></td><td class="wrap">${esc(MEAS_STATUS[m.status] || m.status)}${m.status === 'excluded' ? `<div class="small muted">${esc(EX_LABEL[m.excludeRule.replace('MS-EX-', '')] || m.excludeRule)}${m.excludeWords ? ': "' + esc(m.excludeWords) + '"' : ''} · ${esc(m.excludeRule)}</div>` : ''}</td><td class="wrap">${esc(m.lesionId || '—')}${m.linkReason ? `<div class="small muted">${esc(m.linkReason)} · ${esc(m.linkRule)}</div>` : ''}</td><td class="wrap">${itemFlags(m.flags)}${senHtml(sen(m.sentenceIdx), m.span)}</td></tr>`).join('');
    const stRows = x.statements.map((s) => `<tr><td>${esc(s.stmtId.split('-').pop())}</td><td>${esc(s.raw)}</td><td>${esc(s.kind)}${s.degree ? ` (${esc(s.degree)})` : ''}<div class="small muted">${esc(s.rule)}</div></td><td class="wrap">${esc(SCOPE_LABEL[s.scope] || s.scope)}${s.lesionId ? ' · ' + esc(s.lesionId) : ''}<div class="small muted">${esc(s.scopeReason)}</div></td><td class="wrap">${itemFlags(s.flags)}${senHtml(sen(s.sentenceIdx), s.span)}</td></tr>`).join('');
    const secs = x.sections.length ? x.sections.map((s) => s.label || s.name).join(', ') : 'none found';
    return `<div class="rt-card"><h3 style="margin:0 0 4px">Report ${esc(r.reportId)} · MRN ${esc(r.mrn || '(no MRN)')} · ${esc(r.date || 'undated')}</h3>
      <p class="small muted" style="margin:0 0 8px">${esc(r.sourceLabel)}, row ${r.excelRow} · ${esc(r.modality)} · reading: ${esc(x.stateLabel)} · ${plural(x.sentences.length, 'sentence')} · headings: ${esc(secs)} · reader ${esc(x.version.extract)}</p>
      ${x.flags && x.flags.length ? `<ul class="small" style="margin:0 0 8px;padding-left:18px">${x.flags.map((f) => `<li class="ala-lvl-warn">${esc(ALA.extract.FLAG_TEXT[f] || f)}</li>`).join('')}</ul>` : ''}
      <h4 style="margin:10px 0 4px">Aneurysms in this report</h4>
      ${x.lesions.length ? `<div class="rt-tw ala-tl"><table><tr><th>ID</th><th>Where</th><th>Kind</th><th>Status</th><th>Sizes kept</th><th>Stated change</th><th>Shape words</th><th>To check and source sentence</th></tr>${lesRows}</table></div>` : '<p class="small muted" style="margin:0">None. This does not mean the exam shows no aneurysm, only that none was described as present, uncertain, treated or earlier.</p>'}
      ${x.measurements.length ? `<h4 style="margin:12px 0 4px">Numbers with mm or cm</h4><div class="rt-tw ala-tl"><table><tr><th>ID</th><th>As written</th><th>In mm</th><th>Dimension</th><th>Which exam</th><th>Use</th><th>Aneurysm</th><th>To check and source sentence</th></tr>${measRows}</table></div>` : ''}
      ${x.statements.length ? `<h4 style="margin:12px 0 4px">Changes stated by the radiologist</h4><p class="small muted" style="margin:0 0 4px">These are the report's own words. They are kept apart from any size change worked out later.</p><div class="rt-tw ala-tl"><table><tr><th>ID</th><th>Words</th><th>Kind</th><th>About</th><th>To check and source sentence</th></tr>${stRows}</table></div>` : ''}
      ${x.mentions.length ? `<details style="margin-top:12px"><summary class="small">Every aneurysm word, including absent, family and rule-out (${fmtN(x.mentions.length)})</summary><div class="rt-tw ala-tl" style="margin-top:6px"><table><tr><th>#</th><th>Words</th><th>Status and cue</th><th>Certainty</th><th>Location</th><th>Aneurysm</th><th>To check and source sentence</th></tr>${mentRows}</table></div></details>` : ''}
      <details style="margin-top:12px" open><summary class="small">Original report (${fmtN(r.textLength)} characters, text SHA-256 ${esc(r.textSha256 ? r.textSha256.slice(0, 16) : 'none')})</summary>
      <div class="ala-key"><span><mark class="m-an">aneurysm</mark></span><span><mark class="m-sz">size kept</mark></span><span><mark class="m-st">stated change</mark></span><span><mark class="m-off">read, not used</mark></span></div>
      <pre class="ala-text">${markAll(r.text, x)}</pre></details></div>`;
  }

  /* ---------- Phase 3: aneurysms across exams ---------- */
  const PHASE_LABEL = { pre: 'before treatment', post: 'after treatment', uncertain: 'not known', treatment: 'treatment exam' };
  const LINK_LABEL = { first: 'first description', match: 'same site', partial: 'same site (named more fully in one exam)', reviewed: 'joined by a reviewer' };
  const TFLAG = { negative_exam_after: 'a later exam states no aneurysm', count_list_mismatch: 'listed aneurysms do not match the stated count', match_uncertain: 'may be the same as another record (match uncertain)', later_description_may_be_this: 'a later description may be this aneurysm', location_more_specific_in_one_exam: 'location named more fully in one exam', size_differs_twofold: 'size differs twofold between linked exams', location_unknown: 'location not stated', uncertain_wording: 'described with uncertain wording in at least one exam', first_described_later: 'first described on a later exam', size_not_linked: 'a size in a report is not given to one aneurysm', negative_exam_between: 'an exam in between states no aneurysm' };
  // Phase 7 C6: comparison notes in plain words
  const CFLAG = { largest_value_used: 'largest of several values used', approximate_size: 'a size is approximate', no_dimension_named: 'no dimension named (single sizes compared with each other)', size_outside_usual_range: 'a size is outside the usual range', same_day_size_differs: 'another exam that day gives a different size', comparison_allowed_by_reviewer: 'comparison allowed by a reviewer', different_dimensions: 'different dimensions' };
  const pw = (n, one, many) => (n === 1 ? one : many);
  const signed = (v, u) => (v == null ? '' : (v > 0 ? '+' : '') + v + u);
  function longitHtml() {
    const B = S.built; if (!B) return '<div class="rt-card"><p class="muted" style="margin:0">Build the timelines first (step 2).</p></div>';
    if (!B.longit) return `<div class="rt-card"><p class="ala-prob" style="margin:0">${esc(B.longitError ? 'Aneurysms could not be followed across exams: ' + B.longitError : B.extraction ? 'The across-exams step is not part of this build.' : 'Findings were not read, so aneurysms cannot be followed across exams.')}</p></div>`;
    const LG = B.longit, SU = LG.summary, CAT = ALA.pretreat.CAT;
    const rows = []; for (const p of LG.patients) for (const a of p.aneurysms) rows.push({ p, a });
    const q = S.lg.q.trim().toLowerCase();
    const list = rows.filter(({ p, a }) => (!q || String(p.mrn).toLowerCase().includes(q)) && (S.lg.cat === 'all' || (S.lg.cat === 'review' ? a.needsReview.length > 0 : S.lg.cat === 'none' ? !a.category : a.categoryKey === S.lg.cat)));
    const pages = Math.max(1, Math.ceil(list.length / PAGE)); if (S.lg.page >= pages) S.lg.page = pages - 1;
    const pageList = list.slice(S.lg.page * PAGE, S.lg.page * PAGE + PAGE);
    const sel = S.lg.sel ? rows.find(({ a, p }) => a.aneurysmId === S.lg.sel && p.mrn === S.lg.selMrn) : null;
    const catOpts = Object.keys(CAT).map((k) => `<option value="${k}" ${S.lg.cat === k ? 'selected' : ''}>${CAT[k].n}. ${esc(CAT[k].label)}</option>`).join('');
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">6. Aneurysms across exams</h2>
      <p class="small muted" style="margin:0 0 10px">Each aneurysm is followed across a patient's exams by its location. A link is made only when the location fits one earlier aneurysm and nothing else fits; otherwise the descriptions stay apart and are marked for review. Sizes are compared only for the same aneurysm, the same dimension (maximum with maximum, neck with neck) and the same modality (CTA, MRA or DSA). No growth threshold is used: an increase in mm is a number, not clinically confirmed growth. The radiologist's own words are kept apart from computed changes. Sizes after treatment, and exams whose timing against treatment is not known, are never used for growth. Treatment type and what the reports say after treatment are on step 7.</p>
      <div class="rt-tiles">${tile(fmtN(SU.patientsWithAneurysm), pw(SU.patientsWithAneurysm, 'patient with an aneurysm described', 'patients with an aneurysm described'))}${tile(fmtN(SU.aneurysms), pw(SU.aneurysms, 'aneurysm followed', 'aneurysms followed'))}${tile(fmtN(SU.needsReview), pw(SU.needsReview, 'aneurysm with something to review', 'aneurysms with something to review'))}${tile(fmtN(SU.matchUncertain), pw(SU.matchUncertain, 'uncertain match', 'uncertain matches'))}${tile(fmtN(SU.patientsTreatmentFound), pw(SU.patientsTreatmentFound, 'patient with treatment found', 'patients with treatment found'))}${tile(`${fmtN(SU.comparable)} of ${fmtN(SU.comparisons)}`, 'size comparisons that are comparable')}</div>
      <div class="rt-tw" style="margin-top:10px"><table><tr><th>Category</th><th>Aneurysms (a treated aneurysm counts only as Treated here; the dashboard counts its category before treatment)</th><th>Meaning</th></tr>${Object.keys(CAT).map((k) => `<tr><td>${CAT[k].n}. ${esc(CAT[k].label)}</td><td class="n">${fmtN(SU.byCategory[CAT[k].label])} of ${fmtN(SU.aneurysms)}</td><td class="small wrap">${esc(CAT[k].def)}</td></tr>`).join('')}<tr><td>Not categorised</td><td class="n">${fmtN(SU.uncategorised)} of ${fmtN(SU.aneurysms)}</td><td class="small wrap">Only uncertain wording, history, or not seen now: never counted as an aneurysm with a result.</td></tr></table></div>
      <div class="ala-row" style="margin-top:12px"><label class="rt-f" style="flex:1 1 200px"><b>Find MRN</b><input type="text" id="ala-lq" value="${esc(S.lg.q)}" autocomplete="off"></label>
      <label class="rt-f" style="flex:0 1 300px"><b>Show</b><select id="ala-lcat"><option value="all">All aneurysms</option><option value="review" ${S.lg.cat === 'review' ? 'selected' : ''}>Something to review</option>${catOpts}<option value="none" ${S.lg.cat === 'none' ? 'selected' : ''}>Not categorised</option></select></label></div>
      <p class="small muted" style="margin:8px 0">${plural(list.length, 'aneurysm')}. Click one to see its exams, sizes, statements and treatment evidence.</p>
      <div class="rt-tw ala-plist"><table><tr><th>MRN</th><th>Aneurysm</th><th>Where</th><th>Exams</th><th>Treatment</th><th>Category</th><th>To review</th></tr>
      ${pageList.map(({ p, a }) => `<tr data-ala-an="${esc(a.aneurysmId)}" data-mrn="${esc(p.mrn)}" aria-selected="${!!(sel && sel.a === a)}" tabindex="0"><td>${esc(p.mrn)}</td><td>${esc(anName(p.mrn, a))}</td><td class="wrap">${esc(a.label)}</td><td class="n">${a.nExams}</td><td class="wrap">${esc(a.treatment)}</td><td class="wrap">${esc(a.category || 'not categorised')}</td><td class="n">${a.needsReview.length || ''}</td></tr>`).join('')}</table></div>
      ${pages > 1 ? `<div class="ala-row" style="margin-top:8px"><button class="rt-btn sm" data-ala="lprev" ${S.lg.page ? '' : 'disabled'}>Previous</button><span class="small">Page ${S.lg.page + 1} of ${pages}</span><button class="rt-btn sm" data-ala="lnext" ${S.lg.page < pages - 1 ? '' : 'disabled'}>Next</button></div>` : ''}
      <p class="small muted" style="margin:8px 0 0">Matching ${esc(LG.version.match)} · treatment boundary ${esc(LG.version.timeline)} · pretreatment ${esc(LG.version.pretreat)}. Results come from synthetic tests only and are not clinically validated.</p></div>
      ${sel ? aneurysmHtml(sel.p, sel.a) : ''}`;
  }

  function aneurysmHtml(p, a) {
    const PA = a.pretreatment; const rep = (id) => S.built.reports.find((r) => r.reportId === id);
    const obsRows = a.observations.map((o) => `<tr><td>${esc(o.date)}</td><td>${esc(o.modality)}</td><td class="wrap">${esc(ALA.context.STATUS_LABEL[o.status] || o.status)}${o.treatedWords && o.treatedWords.length ? `<div class="small muted">treatment words: ${esc(o.treatedWords.join(', '))}</div>` : ''}</td>
      <td class="wrap">${o.current.map((m) => `${esc(sizeText(m))} <span class="muted">(${esc(dimText(m))})</span>`).join('<br>') || '<span class="muted">no size</span>'}${o.prior.length ? `<div class="small muted">earlier size given in this report: ${o.prior.map((m) => esc(sizeText(m))).join(', ')}</div>` : ''}</td>
      <td class="wrap">${o.statements.map((s) => esc(s.kind) + (s.scope !== 'one' ? ' <span class="muted">(' + esc(s.scope) + ')</span>' : '')).join('<br>')}</td>
      <td class="wrap">${esc(PHASE_LABEL[o.phase] || o.phase)}${o.phaseReviewer ? ` <span class="rt-badge">reviewed ${esc(o.phaseReviewer)}</span>` : ''}<div class="small muted">${esc(o.phaseWhy || '')}</div></td>
      <td class="wrap">${esc(LINK_LABEL[o.linkVerdict] || o.linkVerdict || '')}${o.linkRule ? `<div class="small muted">${esc(o.linkRule)}</div>` : ''}</td>
      <td><button class="rt-btn sm" data-ala-open="${esc(o.reportId)}">Open report</button></td></tr>`).join('');
    const cmp = PA.comparisons.map((c) => `<tr><td>${esc(c.key)}</td><td>${esc(c.fromDate)} ${esc(c.fromModality)}</td><td>${esc(c.toDate)} ${esc(c.toModality)}</td><td>${esc(JSON.stringify(c.from))} → ${esc(JSON.stringify(c.to))} mm</td><td class="n">${c.comparable ? esc(signed(c.deltaMm, ' mm')) : ''}</td><td class="n">${c.comparable && c.pct != null ? esc(signed(c.pct, '%')) : ''}</td><td class="wrap">${c.comparable ? 'compared' + (c.approvedBy ? ` (allowed by reviewer ${esc(c.approvedBy)})` : '') : 'not comparable: ' + esc(c.whyNot)}${c.flags.length ? `<div class="small muted">${esc(c.flags.map((f) => CFLAG[f] || f).join('; '))}</div>` : ''}</td></tr>`).join('');
    const ex = PA.explicit.map((s) => { const x = S.built.extraction.byId.get(s.reportId); return `<tr><td>${esc(s.date)}</td><td>"${esc(s.raw)}"</td><td>${esc(s.kind)}${s.degree ? ' (' + esc(s.degree) + ')' : ''}${s.scope === 'report' ? ' <span class="muted">(whole exam)</span>' : ''}${s.hedged ? `<div class="small ala-lvl-warn">hedged ("${esc(s.hedge)}"): not used as a direction</div>` : ''}${(s.flags || []).includes('no_aneurysm_word') ? `<div class="small muted">${esc(s.scopeReason || 'a sentence with no aneurysm word')}</div>` : ''}</td><td class="small wrap">${esc(s.rule || '')}${x && x.sentences[s.sentenceIdx] ? senHtml(x.sentences[s.sentenceIdx], s.span) : ''}</td></tr>`; }).join('');
    const prov = a.provisional ? `<p class="small" style="margin:8px 0 0"><b>Provisional (for review only, not counted):</b> ${esc(a.provisional.category)}. ${esc(a.provisional.note)}</p>` : '';
    const bd = a.boundary;
    return `<div class="rt-card"><h3 style="margin:0 0 4px">${esc(anName(p.mrn, a))} · MRN ${esc(p.mrn)} · ${esc(a.label)}</h3>
      <p class="small muted" style="margin:0 0 8px">${plural(a.nExams, 'exam')}, ${esc(a.firstDate)} to ${esc(a.lastDate)} · ${esc(a.treatment)}${a.flags.length ? ' · ' + esc(a.flags.map((f) => TFLAG[f] || f).join('; ')) : ''}</p>
      <p style="margin:0 0 4px"><b>Category:</b> ${esc(a.category || 'not categorised')}</p><p class="small muted" style="margin:0 0 8px">${esc(a.categoryReason)}</p>
      ${a.categoryKey === 'treated' ? `<p class="small" style="margin:0 0 8px"><b>Before treatment:</b> ${esc(PA.category)} (${plural(PA.nPreExams, 'exam')} before treatment). ${esc(PA.reasons.join('; '))}</p>` : ''}${prov}
      ${a.needsReview.length ? `<ul class="small" style="margin:8px 0;padding-left:18px">${a.needsReview.map((t) => `<li class="ala-lvl-warn">${esc(t)}</li>`).join('')}</ul>` : ''}
      <h4 style="margin:10px 0 4px">Exams</h4><div class="rt-tw ala-tl"><table><tr><th>Date</th><th>Modality</th><th>Status</th><th>Sizes</th><th>Stated change</th><th>Against treatment</th><th>Link</th><th></th></tr>${obsRows}</table></div>
      <h4 style="margin:12px 0 4px">Size comparisons (computed)</h4>${cmp ? `<div class="rt-tw ala-tl"><table><tr><th>Dimension</th><th>From</th><th>To</th><th>Sizes</th><th>Change</th><th>Change %</th><th>Use</th></tr>${cmp}</table></div>` : '<p class="small muted" style="margin:0">No two exams before treatment give a size for the same dimension.</p>'}
      ${PA.sizesNotUsed && PA.sizesNotUsed.length ? `<p class="small muted" style="margin:6px 0 0">Sizes not used: ${PA.sizesNotUsed.map((k) => esc(k.date + ': ' + k.why)).join('; ')}</p>` : ''}
      <h4 style="margin:12px 0 4px">Radiologist statements (as written)</h4>${ex ? `<div class="rt-tw ala-tl"><table><tr><th>Date</th><th>Words</th><th>Kind</th><th>Rule and source sentence</th></tr>${ex}</table></div>` : '<p class="small muted" style="margin:0">None about this aneurysm before treatment.</p>'}
      ${PA.reportedPairs.length ? `<div class="small" style="margin:6px 0 0">Earlier and current size given in one report:${PA.reportedPairs.map((x) => { const xr = S.built.extraction.byId.get(x.reportId); return `<div>${esc(`${x.date}: ${x.prior} → ${x.current} mm`)} <span class="muted">${esc(x.rule || '')}</span>${xr && xr.sentences[x.sentenceIdx] ? senHtml(xr.sentences[x.sentenceIdx], x.span) : ''}</div>`; }).join('')}</div>` : ''}
      ${PA.sameDaySizes && PA.sameDaySizes.length ? `<p class="small ala-lvl-warn" style="margin:6px 0 0">Same-day sizes differ: ${PA.sameDaySizes.map((d) => esc(`${d.date} ${d.key}: ${d.values.map((v) => JSON.stringify(v)).join(' and ')} mm (${d.modalities.join(', ')})`)).join('; ')}</p>` : ''}
      ${PA.conflicts.length ? `<p class="small ala-lvl-warn" style="margin:6px 0 0">Disagreements: ${PA.conflicts.map((c) => esc(c.date + ': ' + c.why)).join('; ')}</p>` : ''}
      ${PA.unappliedStatements.length ? `<p class="small ala-lvl-warn" style="margin:6px 0 0">Not applied to this aneurysm: ${PA.unappliedStatements.map((u) => esc(`${u.date}: "${u.raw}" (${u.why})`)).join('; ')}</p>` : ''}
      <h4 style="margin:12px 0 4px">Treatment evidence</h4><p class="small" style="margin:0">${esc(bd.why || 'No treatment of this aneurysm found in these reports. This does not mean it was never treated.')}</p>
      ${a.treatmentSummary && bd.kind !== 'none' ? treatmentLine(a) : ''}
      ${bd.evidence.length ? `<ul class="small" style="margin:4px 0;padding-left:18px">${bd.evidence.map((q) => `<li>${esc(q.date || 'no date')}: "${esc(q.raw)}" · ${esc(q.rule)}${q.typeLabel ? ' · ' + esc(q.typeLabel) : ''}${q.source && q.source !== 'report words' ? ' · ' + esc(q.source) : ''}${q.why ? ' · ' + esc(q.why) : ''}</li>`).join('')}</ul>` : ''}
      ${bd.maybe.length ? `<p class="small muted" style="margin:4px 0 0">Other treatment wording that may concern this aneurysm: ${bd.maybe.map((m) => esc((m.date || 'no date') + ': ' + m.why)).join('; ')}</p>` : ''}</div>`;
  }

  /* ---------- Phase 4: treatment and after treatment ---------- */
  function treatmentLine(a) {
    const T = a.treatmentSummary;
    return `<div class="small" style="margin:6px 0 0"><b>Treatment:</b> ${esc(T.typeLabel || 'type not stated')}${T.group && T.group !== 'not stated' ? ` (${esc(T.group)})` : ''} · first treatment ${esc(T.firstDate || 'date not known')}${T.nProcedures > 1 ? ` · ${T.nProcedures} procedure dates: ${esc(T.procedureDates.join(', '))}` : ''} · retreatment: ${esc(T.retreatment)}${T.staged ? ' · staged wording' : ''}${T.typeBasis ? `<div class="muted">type from ${esc(T.typeBasis)}</div>` : ''}${T.disagreements.length ? `<div class="ala-lvl-warn">${esc(T.disagreements.join('; '))}</div>` : ''}</div>`;
  }
  function postHtml() {
    const B = S.built; if (!B) return '<div class="rt-card"><p class="muted" style="margin:0">Build the timelines first (step 2).</p></div>';
    if (!B.longit || !POT) return `<div class="rt-card"><p class="ala-prob" style="margin:0">${esc(B.longitError ? 'The analysis after treatment could not run: ' + B.longitError : 'The analysis after treatment is not part of this build.')}</p></div>`;
    const LG = B.longit, PS = LG.summary.post, PC = POT.POSTCAT;
    const rows = []; for (const p of LG.patients) for (const a of p.aneurysms) if (a.posttreatment) rows.push({ p, a });
    const n = PS.treated; const of = (k) => `${fmtN(k)} of ${fmtN(n)}`;
    const q = S.pt.q.trim().toLowerCase();
    const list = rows.filter(({ p, a }) => (!q || String(p.mrn).toLowerCase().includes(q)) && (S.pt.cat === 'all' || (S.pt.cat === 'review' ? a.posttreatment.needsReview.length > 0 : S.pt.cat === 'retreat' ? ['performed', 'staged'].includes(a.posttreatment.retreatment) : S.pt.cat === 'stable' ? a.posttreatment.stable : a.posttreatment.categoryKey === S.pt.cat)));
    const pages = Math.max(1, Math.ceil(list.length / PAGE)); if (S.pt.page >= pages) S.pt.page = pages - 1;
    const pageList = list.slice(S.pt.page * PAGE, S.pt.page * PAGE + PAGE);
    const sel = S.pt.sel ? rows.find(({ a, p }) => a.aneurysmId === S.pt.sel && p.mrn === S.pt.selMrn) : null;
    const PR = B.procedures || { rows: [], sources: [] }; const used = PR.rows.filter((r) => r.used).length;
    const opts = Object.keys(PC).map((k) => `<option value="${k}" ${S.pt.cat === k ? 'selected' : ''}>${esc(PC[k].label)}</option>`).join('');
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">7. After treatment</h2>
      <p class="small muted" style="margin:0 0 10px">Treated aneurysms only. The treatment type comes from words that name it (or from the procedures table); "treated" alone is "type not stated". Each follow-up exam's words are read for occlusion, residual filling, recanalization and recurrence. An exam that does not mention occlusion is missing information, never complete occlusion. Residual filling is not recurrence, and a new aneurysm at another site is never called recurrence. The procedure report's own result is kept apart as the immediate result. Exams whose timing against treatment is not known are listed and not counted. Sizes after treatment are listed only.</p>
      <div class="rt-tiles">${tile(fmtN(n), 'treated aneurysms')}${tile(of(PS.byPostCategory[PC.complete.label]), PC.complete.label)}${tile(of(PS.byPostCategory[PC.residual.label]), PC.residual.label)}${tile(of(PS.byPostCategory[PC.recur.label]), PC.recur.label)}${tile(of(PS.retreatment), 'Retreatment (two treatment dates)')}${tile(of(PS.stable), POT.EXTRA.stable)}${tile(of(PS.byPostCategory[PC.uncertain.label]), PC.uncertain.label)}</div>
      <div class="rt-tw" style="margin-top:10px"><table><tr><th>Latest status after treatment</th><th>Aneurysms</th><th>Meaning</th></tr>${Object.keys(PC).map((k) => `<tr><td>${esc(PC[k].label)}</td><td class="n">${of(PS.byPostCategory[PC[k].label])}</td><td class="small wrap">${esc(PC[k].def)}</td></tr>`).join('')}
      <tr><td>Retreatment</td><td class="n">${of(PS.retreatment)}</td><td class="small wrap">Two or more treatment dates for the aneurysm (performed or staged). ${fmtN(PS.retreatmentWordsOnly)} more have retreatment words with no second date. Counted beside the latest status, not instead of it.</td></tr>
      <tr><td>${esc(POT.EXTRA.stable)}</td><td class="n">${of(PS.stable)}</td><td class="small wrap">The same status on two follow-ups in a row, or a residual stated stable, with no later enlargement or recurrence. Counted beside the latest status.</td></tr>
      <tr><td>Recurrence stated at any follow-up</td><td class="n">${of(PS.recurrenceEver)}</td><td class="small wrap">Recanalization or recurrence stated on at least one follow-up, even if a later exam or retreatment changed the status.</td></tr></table></div>
      <div class="rt-tw" style="margin-top:10px"><table><tr><th>Treatment type</th><th>Aneurysms</th></tr>${Object.entries(PS.byType).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${of(v)}</td></tr>`).join('')}${Object.entries(PS.byGroup).map(([k, v]) => `<tr><td class="muted">${esc(TRT.GROUP_LABEL[k] || k)} (group)</td><td class="n">${of(v)}</td></tr>`).join('')}</table></div>
      <p class="small muted" style="margin:8px 0 0">${PR.sources.length ? `Procedures table: ${esc(PR.sources.join(', '))} · ${plural(used, 'row')} used as treatment, ${plural(PR.rows.length - used, 'row')} not used${PR.rows.some((r) => r.review) ? `, ${plural(PR.rows.filter((r) => r.review).length, 'row')} to check` : ''}${PR.rows.some((r) => !r.used) ? ` (${esc([...new Set(PR.rows.filter((r) => !r.used).map((r) => r.why))].join('; '))})` : ''}.` : 'No procedures table was used. Without one, a treatment date is known only from a procedure report or a full date written in a report; otherwise it is "not known" and goes to review (D5).'}</p>
      <div class="ala-row" style="margin-top:12px"><label class="rt-f" style="flex:1 1 200px"><b>Find MRN</b><input type="text" id="ala-pq" value="${esc(S.pt.q)}" autocomplete="off"></label>
      <label class="rt-f" style="flex:0 1 300px"><b>Show</b><select id="ala-pcat"><option value="all">All treated aneurysms</option><option value="review" ${S.pt.cat === 'review' ? 'selected' : ''}>Something to review</option>${opts}<option value="retreat" ${S.pt.cat === 'retreat' ? 'selected' : ''}>Retreatment</option><option value="stable" ${S.pt.cat === 'stable' ? 'selected' : ''}>${esc(POT.EXTRA.stable)}</option></select></label></div>
      <p class="small muted" style="margin:8px 0">${plural(list.length, 'treated aneurysm')}. Click one to see its treatment and every exam after it.</p>
      <div class="rt-tw ala-plist"><table><tr><th>MRN</th><th>Aneurysm</th><th>Where</th><th>Treatment</th><th>First treatment</th><th>Latest status</th><th>Follow-ups</th><th>To review</th></tr>
      ${pageList.map(({ p, a }) => `<tr data-ala-pt="${esc(a.aneurysmId)}" data-mrn="${esc(p.mrn)}" aria-selected="${!!(sel && sel.a === a)}" tabindex="0"><td>${esc(p.mrn)}</td><td>${esc(anName(p.mrn, a))}</td><td class="wrap">${esc(a.label)}</td><td class="wrap">${esc(a.treatmentSummary ? a.treatmentSummary.typeLabel : '')}</td><td>${esc(a.treatmentSummary && a.treatmentSummary.firstDate ? a.treatmentSummary.firstDate : 'not known')}</td><td class="wrap">${esc(a.posttreatment.category)}</td><td class="n">${a.posttreatment.followups.length}</td><td class="n">${a.posttreatment.needsReview.length || ''}</td></tr>`).join('')}</table></div>
      ${pages > 1 ? `<div class="ala-row" style="margin-top:8px"><button class="rt-btn sm" data-ala="pprev" ${S.pt.page ? '' : 'disabled'}>Previous</button><span class="small">Page ${S.pt.page + 1} of ${pages}</span><button class="rt-btn sm" data-ala="pnext" ${S.pt.page < pages - 1 ? '' : 'disabled'}>Next</button></div>` : ''}
      <p class="small muted" style="margin:8px 0 0">Treatment ${esc(LG.version.treatment || '')} · after treatment ${esc(LG.version.posttreat || '')} · treatment boundary ${esc(LG.version.timeline)}. Results come from synthetic tests only and are not clinically validated.</p></div>
      ${sel ? postDetailHtml(sel.p, sel.a) : ''}`;
  }
  function postDetailHtml(p, a) {
    const R = a.posttreatment; const T = a.treatmentSummary;
    const fRow = (q) => { const x = S.built.extraction.byId.get(q.reportId); const r = S.built.reports.find((z) => z.reportId === q.reportId);
      const words = q.findings.filter((f) => f.kind in POT.STATUS_LABEL || f.kind === 'retreat-recommended').map((f) => `<div>"${esc(f.raw)}" · ${esc(POT.STATUS_LABEL[f.kind] || 'retreatment recommended')}${f.hedged ? ' <span class="ala-lvl-warn">(hedged or limited)</span>' : ''}${f.change ? ' · ' + esc(f.change) : ''} <span class="muted">${esc(f.rule)}${f.noAneurysmWord ? ' · ' + esc(f.how) : ''}</span>${x && x.sentences[f.sentenceIdx] ? senHtml(x.sentences[f.sentenceIdx], f.span) : ''}</div>`).join('');
      return `<tr><td>${esc(q.date)}</td><td>${esc(q.modality)}</td><td class="wrap">${esc(PHASE_LABEL[q.phase] || q.phase)}<div class="small muted">${esc(q.phaseWhy || '')}</div></td><td class="wrap"><b>${esc(q.statusLabel)}</b>${q.change ? ' (' + esc(q.change) + ')' : ''}${q.episode > 1 ? `<div class="small muted">after treatment ${q.episode}</div>` : ''}</td><td class="wrap small">${words || '<span class="muted">no occlusion words</span>'}</td><td>${r ? `<button class="rt-btn sm" data-ala-open="${esc(q.reportId)}">Open report</button>` : ''}</td></tr>`; };
    const tbl = (list) => `<div class="rt-tw ala-tl"><table><tr><th>Date</th><th>Modality</th><th>Against treatment</th><th>Status</th><th>Words</th><th></th></tr>${list.map(fRow).join('')}</table></div>`;
    return `<div class="rt-card"><h3 style="margin:0 0 4px">${esc(anName(p.mrn, a))} · MRN ${esc(p.mrn)} · ${esc(a.label)}</h3>
      ${T ? treatmentLine(a) : ''}
      <p style="margin:8px 0 4px"><b>Latest status after treatment:</b> ${esc(R.category)}</p><p class="small muted" style="margin:0 0 8px">${esc(R.categoryReason)}${R.stable ? ` · stable: ${esc(R.stableWhy)}` : ''}${R.recurrenceEver ? ' · recurrence stated at a follow-up' : ''}</p>
      ${R.needsReview.length ? `<ul class="small" style="margin:8px 0;padding-left:18px">${R.needsReview.map((t) => `<li class="ala-lvl-warn">${esc(t)}</li>`).join('')}</ul>` : ''}
      <h4 style="margin:10px 0 4px">Immediate result (procedure report)</h4>${R.immediate.length ? tbl(R.immediate) : '<p class="small muted" style="margin:0">No procedure report for this aneurysm.</p>'}
      <h4 style="margin:10px 0 4px">Follow-up exams</h4>${R.followups.length ? tbl(R.followups) : '<p class="small muted" style="margin:0">No exam after the treatment.</p>'}
      ${R.timingUnknown.length ? `<h4 style="margin:10px 0 4px">Timing against treatment not known (not counted)</h4>${tbl(R.timingUnknown)}` : ''}
      ${R.notTied.length ? `<p class="small ala-lvl-warn" style="margin:6px 0 0">Not tied to one aneurysm: ${R.notTied.map((z) => esc(`${z.date}: "${z.raw}" (${z.why})`)).join('; ')}</p>` : ''}
      ${R.retreatRecommended.length ? `<p class="small" style="margin:6px 0 0"><b>Retreatment recommended:</b> ${R.retreatRecommended.map((z) => esc(`${z.date}: "${z.raw}"`)).join('; ')}</p>` : ''}
      ${R.other.length ? `<p class="small" style="margin:6px 0 0"><b>Other findings:</b> ${R.other.map((z) => esc(`${z.date}: ${z.negated ? 'no ' : ''}${z.label} ("${z.raw}")${z.hedged ? ', hedged' : ''}`)).join('; ')}</p>` : ''}
      ${R.sizes.length ? `<p class="small" style="margin:6px 0 0"><b>Sizes after treatment (listed only, never compared):</b> ${R.sizes.map((z) => esc(`${z.date} ${z.modality}: ${z.raw}`)).join('; ')}</p>` : ''}
      ${R.newElsewhere.length ? `<p class="small muted" style="margin:6px 0 0">${R.newElsewhere.map((z) => esc(`${z.trackId} (${z.label}) first described ${z.firstDate}: ${z.note}`)).join('; ')}</p>` : ''}</div>`;
  }

  /* ---------- Phase 5: physician review, dashboard and timelines ---------- */
  // Review decisions live in S.review (memory only, D6). Decisions about links, an exam's place against treatment and
  // size comparisons re-run the analysis into S.built.longit; S.built.longitMachine is the software result and is never changed.
  // Other decisions are shown beside the software value and change only the "after review" column of the dashboard.
  const REV = ALA.review || null, ST = ALA.stats || null;
  S.review = REV ? REV.create() : null;
  S.rv = { an: '', item: '', msg: '', err: '', auditAll: false };
  S.tl = { q: '', page: 0, sel: null };
  S.dash = {};
  const PH_CLASS = { pre: 'tl-pre', post: 'tl-post', treatment: 'tl-tx', uncertain: 'tl-unc' };
  const FIELD_ORDER = ['identification', 'location', 'side', 'pretreatCategory', 'growth', 'treatment', 'treatmentDate', 'treatmentType', 'postStatus'];
  const VALUE_WORD = { same: 'same aneurysm (merge)', different: 'different aneurysm (split)', allow: 'comparison allowed', pre: 'before treatment', post: 'after treatment', treatment: 'treatment exam', uncertain: 'not known' };
  const showV = (v) => (v == null || v === '' ? 'none' : Array.isArray(v) ? v.join(' x ') + ' mm' : VALUE_WORD[v] || String(v));
  // Phase 7 B3: after a review decision re-ran the analysis, an aneurysm is shown with the same ID as in the export
  // (named after the software aneurysm it shares most exams with; a part split off it is A1b; a new one N1)
  const anName = (mrn, a) => { const R = S.relabel && S.relabel.get(`${mrn}|${a.aneurysmId}`); return R ? `${String(a.aneurysmId).replace(/-[^-]*$/, '')}-${R.lab}` : a.aneurysmId; };
  const setRelabel = () => { S.relabel = S.built && ALA.exporter && ALA.exporter.relabelOf ? ALA.exporter.relabelOf(S.built) : null; };
  // Phase 7 C1: the chosen aneurysm is kept with its first exam (anchor). When a new build or a review decision gives its
  // ID to another aneurysm, the choice is cleared and the page says so, instead of moving to the other aneurysm.
  function rvSelGuard() {
    if (!S.rv || !S.rv.an) return;
    const row = S.built && S.built.longit ? anRows(S.built.longit).find((x) => x.key === S.rv.an) : null;
    if (!row || (S.rv.anchor && REV.anchorOf(row.a) !== S.rv.anchor)) { S.rv.an = ''; S.rv.item = ''; S.rv.anchor = ''; S.rv.note = 'The list of aneurysms changed (a new build or a review decision renumbered them), so the aneurysm chosen before is no longer selected. Choose it again.'; }
  }
  function rerunLongit() {
    const B = S.built; if (!B || !B.extraction || !ALA.pretreat || !REV) return;
    const reviews = REV.engineReviews(S.review, B);
    if (!reviews.length) { B.longit = B.longitMachine; B.longitError = B.longitMachineError || ''; }
    else {
      try { B.longit = ALA.pretreat.run(B.cohort, B.extraction, { events: B.procedures.events, reviews }); B.longitError = ''; }
      catch (e) { B.longit = null; B.longitError = e && e.message ? e.message : String(e); }
    }
    setRelabel(); rvSelGuard();
    relockIfExamsChanged();
  }
  // the exam IDs (Exam ID and Report ID pairs) the export would write now, as one string; '' when they cannot be made
  function examsKey() {
    try { const ex = exportNow().crosswalk.find((q) => q.name === PS.EXAMS_SHEET); return ex ? JSON.stringify(ex.table.rows.map((r) => [r[0], r[2]])) : '[]'; } catch (e) { return ''; }
  }
  // a saved crosswalk stays valid only while the export's exam IDs are the ones it was saved or loaded with
  function relockIfExamsChanged() {
    const X = S.ex; if (!X || !X.pseudo || !X.cw || !S.built || X.cwFor !== S.built.at || !X.cwExams) return;
    if (examsKey() !== X.cwExams) { X.cwFor = null; X.cwExams = ''; X.msg = 'A review decision changed the exam IDs the export would write, so the saved crosswalk no longer matches. Save the crosswalk again before exporting. The study IDs stay the same.'; }
  }
  const resolved = () => (S.built && S.built.longit && REV ? REV.resolve(S.review, S.built.longit, S.built) : null);
  const anRows = (LG) => { const out = []; if (LG) for (const p of LG.patients) for (const a of p.aneurysms) out.push({ p, a, key: `${p.mrn}|${a.aneurysmId}` }); return out; };
  // a value with its software value beside it when a reviewer changed it; warn: a review warning (review-1.3.0 L4)
  // on this value, shown beside it as a "check" badge (fix4: the warning was listed only on the review page)
  function revVal(machine, dec, conflict, warn) {
    if (conflict) return `${esc(showV(machine))} <span class="rt-badge">review decision not used</span>`;
    if (!dec) return esc(showV(machine));
    return `<b>${esc(showV(dec.value))}</b> <span class="rt-badge">reviewed ${esc(dec.reviewer)}</span>${warn ? ` ${warnBadge(warn)}` : ''}<div class="small muted">software: ${esc(showV(machine))}</div>`;
  }
  const warnOf = (res, mrn, aneurysmId, field) => (res && res.warnings ? res.warnings.find((w) => w.mrn === mrn && w.aneurysmId === aneurysmId && w.field === field) || null : null);
  const warnBadge = (w) => `<span class="rt-badge ala-lvl-warn" title="${esc(w.why)}">check</span><div class="small ala-lvl-warn">check: earlier than ${w.dates.length === 1 ? 'an exam' : `${w.dates.length} exams`} with no treatment words (${esc(w.dates.join(', '))}); compare with the procedure record</div>`;
  const pctOf = (n, d) => (d ? ` (${Math.round((n / d) * 1000) / 10}%)` : '');
  const ofText = (n, d) => (d == null ? fmtN(n) : `${fmtN(n)} of ${fmtN(d)}${pctOf(n, d)}`);

  /* dashboard (spec section 9) */
  function dashHtml() {
    const B = S.built; if (!B) return '<div class="rt-card"><p class="muted" style="margin:0">Build the timelines first (step 2).</p></div>';
    if (!ST || !REV) return '<div class="rt-card"><p class="ala-prob" style="margin:0">The dashboard is not part of this build.</p></div>';
    if (!B.longit) return `<div class="rt-card"><p class="ala-prob" style="margin:0">${esc(B.longitError ? 'The analysis could not run: ' + B.longitError : 'Findings were not read, so there is nothing to count.')}</p></div>`;
    const D = ST.dashboard(B, S.review);
    const row = (r) => { const ch = r.machine !== r.reviewed || (r.of && r.of.machine !== r.of.reviewed);
      return `<tr class="${ch ? 'dash-ch' : ''}"><td>${esc(r.label)}</td><td class="n">${esc(ofText(r.machine, r.of ? r.of.machine : null))}</td><td class="n">${esc(ofText(r.reviewed, r.of ? r.of.reviewed : null))}${ch ? ' <span class="rt-badge">changed by review</span>' : ''}</td><td class="small wrap">${esc(r.def)}${r.of ? ` Out of ${esc(r.of.label)}.` : ''}</td></tr>`; };
    const head = '<tr><th>Measure</th><th>Software</th><th>After review</th><th>Definition</th></tr>';
    const R = D.review;
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">8. Cohort dashboard</h2>
      <p class="small muted" style="margin:0 0 10px">Every number is counted from the imported reports: patients once per MRN, aneurysms once per aneurysm ID. "Software" is the analysis as the program made it and never changes. "After review" applies the reviewer decisions now in force (step 10). Merging or separating aneurysms, an exam's place against treatment and an allowed size comparison re-run the analysis; rejecting an aneurysm leaves it out of the after-review counts; every other decision changes only its own value, so a reviewed treatment or treatment date does not recompute the category before treatment or which exams count as before treatment. Percentages use the denominator shown. These counts come from text reading tested on made-up reports only; they are not clinically validated.</p>
      <div class="rt-tiles">${tile(fmtN(D.reviewed.patients), 'patients')}${tile(fmtN(D.reviewed.reports), 'reports')}${tile(fmtN(D.reviewed.aneurysms), 'aneurysms after review')}${tile(fmtN(D.reviewed.treatedAneurysms), 'treated aneurysms after review')}${tile(fmtN(R.active), 'review decisions in force')}${tile(fmtN(D.reviewed.reportsToReview), 'reports to review')}</div>
      <h3 style="margin:14px 0 6px;font-size:15px">Cohort</h3><div class="rt-tw ala-dash"><table>${head}${D.cohort.map(row).join('')}</table></div>
      <h3 style="margin:14px 0 6px;font-size:15px">Before treatment</h3><p class="small muted" style="margin:0 0 6px">One category per aneurysm, counted from the exams before treatment, so a treated aneurysm is counted here too (step 6 lists it only as Treated). No growth threshold is used; an increase in mm is a number, not confirmed growth. A single exam is never "No documented interval change".</p>
      <div class="rt-tw ala-dash"><table>${head}${D.pre.map(row).join('')}</table></div>
      <p class="small" style="margin:6px 0 0">Growth suspected by the software: ${esc(plural(D.growth.suspected.machine, 'aneurysm'))} before treatment, treated aneurysms included (after review: ${esc(fmtN(D.growth.suspected.reviewed))}). Reviewer confirmed suspected growth for ${esc(fmtN(D.growth.confirmed))} and rejected it for ${esc(fmtN(D.growth.rejected))}.</p>
      <h3 style="margin:14px 0 6px;font-size:15px">After treatment</h3><p class="small muted" style="margin:0 0 6px">Treated aneurysms only, by the latest follow-up that reports on occlusion. Retreatment and stability are counted beside the latest status.</p>
      <div class="rt-tw ala-dash"><table>${head}${D.post.map(row).join('')}</table></div>
      <p class="small muted" style="margin:10px 0 0">Review: ${plural(R.decisions, 'decision')} made, ${fmtN(R.active)} in force, ${plural(R.aneurysmsReviewed, 'aneurysm')} with a reviewed value, ${fmtN(R.rejected)} rejected as not an aneurysm${R.orphans ? `, ${plural(R.orphans, 'decision')} whose item is not in the current data` : ''}${R.conflicts ? `, ${plural(R.conflicts, 'conflict')} not used` : ''}${R.notApplied ? `, ${plural(R.notApplied, 'decision')} with no effect` : ''}${R.warnings ? `, ${plural(R.warnings, 'reviewed value')} used with a warning to check` : ''}.${R.unsaved ? ' Some decisions are not saved in a review session file yet.' : ''} Statistics ${esc(D.version)} · review ${esc(REV.VERSION)}.</p></div>`;
  }

  /* timelines (spec section 10) */
  function tlHtml() {
    const B = S.built; if (!B) return '<div class="rt-card"><p class="muted" style="margin:0">Build the timelines first (step 2).</p></div>';
    if (!B.longit) return `<div class="rt-card"><p class="ala-prob" style="margin:0">${esc(B.longitError ? 'The analysis could not run: ' + B.longitError : 'Findings were not read, so there are no aneurysm timelines.')}</p></div>`;
    const byMrn = new Map(B.longit.patients.map((p) => [p.mrn, p]));
    const pats = B.cohort.patients.filter((p) => byMrn.has(p.mrn) && byMrn.get(p.mrn).aneurysms.length);
    const q = S.tl.q.trim().toLowerCase(); const list = pats.filter((p) => !q || String(p.mrn).toLowerCase().includes(q));
    const pages = Math.max(1, Math.ceil(list.length / PAGE)); if (S.tl.page >= pages) S.tl.page = pages - 1;
    const pageList = list.slice(S.tl.page * PAGE, S.tl.page * PAGE + PAGE);
    const sel = S.tl.sel != null ? pats.find((p) => p.mrn === S.tl.sel) : null;
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">9. Timelines</h2>
      <p class="small muted" style="margin:0 0 10px">Patients with at least one aneurysm described. Click one for the patient timeline and a separate timeline for each aneurysm. Rows are coloured by their place against treatment: <span class="ala-ph tl-pre">before treatment</span> <span class="ala-ph tl-tx">treatment</span> <span class="ala-ph tl-post">after treatment</span> <span class="ala-ph tl-unc">not known</span>. Reviewed values are shown with the software value beside them.</p>
      <label class="rt-f" style="max-width:320px"><b>Find MRN</b><input type="text" id="ala-tq" value="${esc(S.tl.q)}" autocomplete="off"></label>
      <p class="small muted" style="margin:8px 0">${plural(list.length, 'patient')}.</p>
      <div class="rt-tw ala-plist"><table><tr><th>MRN</th><th>Aneurysms</th><th>Reports</th><th>First exam</th><th>Last exam</th></tr>
      ${pageList.map((p) => `<tr data-ala-tl="${esc(p.mrn)}" aria-selected="${!!(sel && sel.mrn === p.mrn)}" tabindex="0"><td>${esc(p.mrn)}</td><td class="n">${byMrn.get(p.mrn).aneurysms.length}</td><td class="n">${p.nReports}</td><td>${esc(p.firstDate)}</td><td>${esc(p.lastDate)}</td></tr>`).join('')}</table></div>
      ${pages > 1 ? `<div class="ala-row" style="margin-top:8px"><button class="rt-btn sm" data-ala="tprev" ${S.tl.page ? '' : 'disabled'}>Previous</button><span class="small">Page ${S.tl.page + 1} of ${pages}</span><button class="rt-btn sm" data-ala="tnext" ${S.tl.page < pages - 1 ? '' : 'disabled'}>Next</button></div>` : ''}</div>
      ${sel ? patTlHtml(sel, byMrn.get(sel.mrn), resolved()) : ''}`;
  }
  function examCells(r, res) {
    const E = res && res.exams.get(r.reportId) || {};
    return { date: revVal(r.date || 'undated', E.examDate), modality: revVal(r.modality, E.modality) };
  }
  function measCell(m, res) {
    const M = res && res.measurements.get(m.measId) || {};
    const size = M.size ? revVal(m.valuesMm, M.size) : esc(sizeText(m));
    const dim = M.dimension ? revVal(m.dimType, M.dimension) : esc(dimText(m));
    return `${size} <span class="muted">(${dim})</span>`;
  }
  function reportDetails(r, label) {
    const x = S.built.extraction && S.built.extraction.byId.get(r.reportId);
    return `<details><summary class="small">${esc(label || 'Original report')} (${fmtN(r.textLength)} characters)</summary><div class="small muted" style="margin-top:6px">Report ID ${esc(r.reportId)} · ${esc(r.sourceLabel)}, row ${r.excelRow}</div><pre class="ala-text">${x ? markAll(r.text, x) : esc(r.text)}</pre></details>`;
  }
  function patTlHtml(cp, lp, res) {
    const B = S.built; const byId = new Map(B.reports.map((r) => [r.reportId, r]));
    const obsBy = new Map(); for (const a of lp.aneurysms) for (const o of a.observations) { const l = obsBy.get(o.reportId) || []; l.push({ a, o }); obsBy.set(o.reportId, l); }
    const txRows = [];
    for (const a of lp.aneurysms) for (const q of (a.boundary && a.boundary.evidence) || []) if (q.date) txRows.push({ date: q.date, a, q });
    // Phase 7 C7: a report with no aneurysm finding linked may still be where a treatment was read
    const txBy = new Map(); for (const a of lp.aneurysms) for (const q of (a.boundary && a.boundary.evidence) || []) if (q.reportId) { const l = txBy.get(q.reportId) || []; if (!l.includes(a)) l.push(a); txBy.set(q.reportId, l); }
    const rows = [];
    for (const e of cp.timeline) {
      const r = byId.get(e.reportId); if (!r) continue; const hits = obsBy.get(r.reportId) || []; const ec = examCells(r, res);
      rows.push({ date: r.date || '9999', html: `<tr class="${hits.length === 1 ? PH_CLASS[hits[0].o.phase] || '' : ''}"><td>${ec.date}</td><td>${ec.modality}</td>
        <td class="wrap">${hits.length ? hits.map(({ a, o }) => `<div><b>${esc(anName(lp.mrn, a))}</b> ${esc(a.label)}: ${esc(ALA.context.STATUS_LABEL[o.status] || o.status)}${o.statements.length ? ' · ' + esc(o.statements.map((s) => s.kind).join(', ')) : ''}</div>`).join('') : txBy.has(r.reportId) ? `<span class="muted">no aneurysm finding linked from this report; treatment of ${esc(txBy.get(r.reportId).map((a) => anName(lp.mrn, a)).join(', '))} read from it</span>` : '<span class="muted">no aneurysm finding linked from this report</span>'}</td>
        <td class="wrap">${hits.map(({ a, o }) => o.current.map((m) => `<div>${esc(anName(lp.mrn, a))}: ${measCell(m, res)}</div>`).join('')).join('') || '<span class="muted">none</span>'}</td>
        <td class="wrap">${hits.map(({ a, o }) => `<div><span class="ala-ph ${PH_CLASS[o.phase] || ''}">${esc(anName(lp.mrn, a))}: ${esc(PHASE_LABEL[o.phase] || o.phase)}</span>${o.phaseReviewer ? ` <span class="rt-badge">reviewed ${esc(o.phaseReviewer)}</span>` : ''}</div>`).join('')}</td>
        <td>${reportDetails(r)}</td></tr>` });
    }
    for (const t of txRows) rows.push({ date: t.date, html: `<tr class="tl-tx"><td>${esc(t.date)}</td><td>${esc(t.q.source && t.q.source !== 'report words' ? t.q.source : 'treatment')}</td><td class="wrap"><b>${esc(anName(lp.mrn, t.a))}</b> treatment${t.q.typeLabel ? ': ' + esc(t.q.typeLabel) : ''}</td><td></td><td><span class="ala-ph tl-tx">treatment</span></td><td class="small wrap">"${esc(t.q.raw)}" · ${esc(t.q.rule)}</td></tr>` });
    rows.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    return `<div class="rt-card"><h3 style="margin:0 0 4px">Patient timeline: MRN ${esc(cp.mrn)}</h3>
      <p class="small muted" style="margin:0 0 8px">${plural(lp.aneurysms.length, 'aneurysm')} · ${plural(cp.nReports, 'report')}. Each exam once, with what it says about each aneurysm; treatment rows come from the treatment evidence. Undated reports come last.</p>
      <div class="rt-tw ala-tl ala-tlp"><table><tr><th>Date</th><th>Modality</th><th>Finding</th><th>Measurement</th><th>Phase</th><th>Evidence</th></tr>${rows.map((x) => x.html).join('')}</table></div></div>
      ${lp.aneurysms.map((a) => anTlHtml(lp, a, res, byId)).join('')}`;
  }
  function anTlHtml(p, a, res, byId) {
    const A = res && res.aneurysms.get(`${p.mrn}|${a.aneurysmId}`); const F = A ? A.fields : {};
    const rows = a.observations.map((o) => { const r = byId.get(o.reportId); const ec = r ? examCells(r, res) : { date: esc(o.date), modality: esc(o.modality) };
      return { date: o.date || '9999', html: `<tr class="${PH_CLASS[o.phase] || ''}"><td>${ec.date}</td><td>${ec.modality}</td><td class="wrap">${esc(ALA.context.STATUS_LABEL[o.status] || o.status)}${o.statements.length ? `<div class="small">stated: ${esc(o.statements.map((s) => s.kind).join(', '))}</div>` : ''}<div class="small muted">${esc(LINK_LABEL[o.linkVerdict] || o.linkVerdict || '')}</div></td>
        <td class="wrap">${o.current.map((m) => `<div>${measCell(m, res)}</div>`).join('') || '<span class="muted">no size</span>'}</td>
        <td class="wrap">${o.phaseMachine && o.phaseReviewer ? revVal(o.phaseMachine, { value: o.phase, reviewer: o.phaseReviewer }) : esc(PHASE_LABEL[o.phase] || o.phase)}<div class="small muted">${esc(o.phaseWhy || '')}</div></td>
        <td>${r ? reportDetails(r) : ''}</td></tr>` }; });
    for (const q of (a.boundary && a.boundary.evidence) || []) rows.push({ date: q.date || '9999', html: `<tr class="tl-tx"><td>${esc(q.date || 'no date')}</td><td>${esc(q.source && q.source !== 'report words' ? q.source : 'treatment')}</td><td class="wrap">Treatment${q.typeLabel ? ': ' + esc(q.typeLabel) : ''}</td><td></td><td><span class="ala-ph tl-tx">treatment</span></td><td class="small wrap">"${esc(q.raw)}" · ${esc(q.rule)}${q.why ? ' · ' + esc(q.why) : ''}</td></tr>` });
    rows.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    const f = (k) => (F[k] ? revVal(F[k].machine, F[k].decision, F[k].conflict, warnOf(res, p.mrn, a.aneurysmId, k)) : '');
    return `<div class="rt-card"><h3 style="margin:0 0 4px">Aneurysm timeline: ${esc(anName(p.mrn, a))} · ${esc(a.label)}</h3>
      <div class="rt-tw" style="margin:0 0 8px"><table><tr><th>Identification</th><th>Laterality</th><th>Before treatment</th><th>Treatment</th><th>Latest after treatment</th></tr>
      <tr><td class="wrap">${f('identification')}</td><td>${f('side')}</td><td class="wrap">${f('pretreatCategory')}</td><td class="wrap">${f('treatment')}<div class="small">${f('treatmentType')} · ${f('treatmentDate')}</div></td><td class="wrap">${a.boundary && a.boundary.kind !== 'none' ? f('postStatus') : '<span class="muted">no treatment found</span>'}</td></tr></table></div>
      <div class="rt-tw ala-tl"><table><tr><th>Date</th><th>Modality</th><th>Finding</th><th>Measurement</th><th>Phase</th><th>Evidence</th></tr>${rows.map((x) => x.html).join('')}</table></div>
      <div class="ala-row" style="margin-top:8px"><button class="rt-btn sm" data-ala-rvgo="${esc(`${p.mrn}|${a.aneurysmId}`)}">Review this aneurysm</button></div></div>`;
  }

  /* review (spec section 8) */
  // The items a reviewer can decide for one aneurysm. value: select value; spec builds the decision.
  function reviewItems(p, a) {
    const B = S.built; const byId = new Map(B.reports.map((r) => [r.reportId, r])); const M = REV.aneurysmMachine(a); const out = [];
    const anT = { type: 'aneurysm', anchor: REV.anchorOf(a) }; const ctx = { label: `${anName(p.mrn, a)} ${a.label}`, nPreExams: M.nPreExams };
    for (const k of FIELD_ORDER) { if (['postStatus'].includes(k) && !(a.boundary && a.boundary.kind !== 'none')) continue;
      out.push({ value: 'an|' + k, group: 'This aneurysm', label: REV.FIELDS['value|' + k].label, kind: 'value', field: k, target: anT, machineValue: M[k], context: ctx }); }
    for (const o of a.observations) {
      const r = byId.get(o.reportId); const when = `${o.date || 'undated'} ${o.modality}`;
      out.push({ value: 'phase|' + o.obsId, group: `Exam ${when}`, label: 'Place against treatment', kind: 'phase', field: 'phase', target: { obs: o.obsId }, machineValue: o.phaseMachine || o.phase, context: ctx });
      if (r) { out.push({ value: 'modality|' + r.reportId, group: `Exam ${when}`, label: 'Exam modality', kind: 'value', field: 'modality', target: { type: 'exam', reportId: r.reportId }, machineValue: r.modality, context: ctx });
        out.push({ value: 'examDate|' + r.reportId, group: `Exam ${when}`, label: 'Exam date', kind: 'value', field: 'examDate', target: { type: 'exam', reportId: r.reportId }, machineValue: r.date || 'undated', context: ctx }); }
      for (const m of o.current) { out.push({ value: 'size|' + m.measId, group: `Exam ${when}`, label: `Measurement ${sizeText(m)}`, kind: 'value', field: 'size', target: { type: 'measurement', measId: m.measId }, machineValue: m.valuesMm, context: ctx });
        out.push({ value: 'dimension|' + m.measId, group: `Exam ${when}`, label: `Dimension of ${sizeText(m)}`, kind: 'value', field: 'dimension', target: { type: 'measurement', measId: m.measId }, machineValue: m.dimType, context: ctx }); }
      if (o.obsId !== REV.anchorOf(a)) out.push({ value: 'split|' + o.obsId, group: 'Separate or merge', label: `Separate from the ${when} exam on (this exam and later exams that fit become a separate aneurysm)`, kind: 'link', field: 'link', target: { a: o.obsId, b: REV.anchorOf(a) }, machineValue: o.linkVerdict, fixed: 'different', context: ctx });
    }
    // two aneurysms described in one report are never merged (Phase 5 audit P5-4), so that merge is not offered
    const repsOf = (x) => new Set(x.observations.map((o) => o.reportId));
    for (const b of p.aneurysms) if (b !== a && ![...repsOf(b)].some((r) => repsOf(a).has(r))) out.push({ value: 'merge|' + b.aneurysmId, group: 'Separate or merge', label: `Merge ${anName(p.mrn, b)} (${b.label}) into this aneurysm`, kind: 'link', field: 'link', target: { a: REV.anchorOf(b), b: REV.anchorOf(a) }, machineValue: b.observations[0].linkVerdict || 'kept apart', fixed: 'same', context: ctx });
    for (const c of (a.pretreatment && a.pretreatment.comparisons) || []) if (!c.comparable && c.fromObs && c.toObs) out.push({ value: `compare|${c.fromObs}|${c.toObs}|${c.key}`, group: 'Size comparisons', label: `Allow ${c.key}: ${c.fromDate} ${c.fromModality} to ${c.toDate} ${c.toModality}`, kind: 'compare', field: 'compare', target: { from: c.fromObs, to: c.toObs, key: c.key }, machineValue: 'not comparable: ' + c.whyNot, fixed: 'allow', context: ctx });
    return out;
  }
  function valueInput(it) {
    const F = REV.FIELDS[`${it.kind}|${it.field}`];
    if (it.fixed) return `<input type="hidden" id="ala-rvval" value="${esc(it.fixed)}"><p class="small" style="margin:0"><b>Decision:</b> ${esc(showV(it.fixed))}</p>`;
    if (F.choices) return `<label class="rt-f" style="max-width:420px"><b>Reviewed value</b><select id="ala-rvval"><option value="">Choose…</option>${F.choices.map((c) => `<option value="${esc(c)}">${esc(showV(c))}</option>`).join('')}</select></label>`;
    const hint = F.input === 'sizes' ? 'mm, like 6 or 6 x 4' : F.input === 'date' ? 'YYYY-MM-DD' : F.input === 'date-or-unknown' ? 'YYYY-MM-DD or unknown' : 'at most 120 characters';
    return `<label class="rt-f" style="max-width:420px"><b>Reviewed value (${esc(hint)})</b><input type="text" id="ala-rvval" autocomplete="off"></label>`;
  }
  function reviewHtml() {
    const B = S.built; if (!B) return '<div class="rt-card"><p class="muted" style="margin:0">Build the timelines first (step 2).</p></div>';
    if (!REV) return '<div class="rt-card"><p class="ala-prob" style="margin:0">Review is not part of this build.</p></div>';
    rvSelGuard();
    const R = S.review; const res = resolved(); const rows = anRows(B.longit);
    const selRow = rows.find((x) => x.key === S.rv.an) || null;
    const items = selRow ? reviewItems(selRow.p, selRow.a) : []; const it = items.find((x) => x.value === S.rv.item) || null;
    const act = [...REV.active(R).values()];
    const groups = []; for (const x of items) { if (!groups.includes(x.group)) groups.push(x.group); }
    const A = selRow && res ? res.aneurysms.get(selRow.key) : null;
    const audit = S.rv.auditAll ? R.audit : R.audit.slice(-100);
    const ignored = B.longit ? B.longit.patients.flatMap((p) => p.ignoredReviews.map((x) => ({ mrn: p.mrn, x }))) : [];
    const what = (d) => { const t = d.target || {}; return t.type === 'aneurysm' ? `aneurysm first seen in exam ${t.anchor}` : t.type === 'exam' ? `exam ${t.reportId}` : t.type === 'measurement' ? `measurement ${t.measId}` : d.kind === 'link' ? `${t.a} and ${t.b}` : d.kind === 'phase' ? `exam finding ${t.obs}` : d.kind === 'compare' ? `${t.key}: ${t.from} to ${t.to}` : ''; };
    const fieldLabel = (d) => (REV.FIELDS[`${d.kind}|${d.field}`] || {}).label || d.field;
    return `<div class="rt-card"><h2 style="margin:0 0 6px;font-size:17px">10. Physician review</h2>
      <p class="small muted" style="margin:0 0 10px">Each decision keeps the software value beside the reviewed value, with your initials, the time and a reason. The software result is never changed: the dashboard shows both. Decisions about merging or separating aneurysms, an exam's place against treatment, or allowing a size comparison re-run the analysis; other decisions change only the reviewed value. A reason is required except when you confirm what the software found.</p>
      <div class="ala-row"><label class="rt-f" style="flex:0 1 220px"><b>Your initials</b><input type="text" id="ala-ini" value="${esc(R.reviewer)}" maxlength="8" autocomplete="off" placeholder="e.g. ST"></label><button class="rt-btn sm" data-ala="rv-ini">Set initials</button></div>
      <p class="small muted" style="margin:6px 0 0">Initials are typed once per session and saved with each decision. They are a label in the audit trail, not a proven identity: anyone using this page can type any initials.</p>
      <div class="rt-warnbox small" style="margin:10px 0 0">${esc(REV.IDENTIFIABLE)} Nothing is kept in the browser: closing or reloading the page drops decisions that are not saved.</div>
      <div class="ala-row" style="margin-top:10px"><button class="rt-btn" data-ala="rv-save" ${R.decisions.length ? '' : 'disabled'}>Save review session (.json)</button><label class="rt-btn" style="cursor:pointer">Load review session<input type="file" id="ala-rvfile" accept=".json,application/json" style="display:none"></label>
      <span class="small ${REV.unsaved(R) ? 'ala-lvl-warn' : 'muted'}">${plural(R.decisions.length, 'decision')}, ${fmtN(act.length)} in force${REV.unsaved(R) ? ' · not saved yet' : ''}</span></div>
      ${S.rv.msg ? `<p class="small" style="margin:8px 0 0">${esc(S.rv.msg)}</p>` : ''}${S.rv.err ? `<p class="ala-prob">${esc(S.rv.err)}</p>` : ''}</div>
      <div class="rt-card"><h3 style="margin:0 0 6px">Review an aneurysm</h3>
      <p class="small muted" style="margin:0 0 6px">Aneurysm IDs are numbered for each build: after a new file or a new build the same aneurysm can get another number. Decisions are kept with the aneurysm's first exam, not its number.</p>${S.rv.note ? `<p class="small ala-lvl-warn" style="margin:0 0 6px">${esc(S.rv.note)}</p>` : ''}
      ${B.longit ? `<label class="rt-f" style="max-width:520px"><b>Aneurysm</b><select id="ala-rvan"><option value="">Choose…</option>${rows.map((x) => `<option value="${esc(x.key)}" ${x.key === S.rv.an ? 'selected' : ''}>${esc(`${x.p.mrn} · ${anName(x.p.mrn, x.a)} · ${x.a.label}${x.a.needsReview.length ? ' · to review' : ''}`)}</option>`).join('')}</select></label>` : `<p class="ala-prob">${esc(B.longitError || 'No aneurysms to review.')}</p>`}
      ${selRow ? `${selRow.a.needsReview.length ? `<ul class="small" style="margin:8px 0;padding-left:18px">${selRow.a.needsReview.map((t) => `<li class="ala-lvl-warn">${esc(t)}</li>`).join('')}</ul>` : ''}
      ${A ? `<div class="rt-tw" style="margin-top:8px"><table><tr><th>Item</th><th>Software</th><th>After review</th></tr>${FIELD_ORDER.filter((k) => A.fields[k]).map((k) => `<tr><td>${esc(REV.FIELDS['value|' + k].label)}</td><td class="wrap">${esc(showV(A.fields[k].machine))}</td><td class="wrap">${A.fields[k].conflict ? '<span class="ala-lvl-warn">review decision not used (see "Not used" below)</span>' : A.fields[k].decision ? `<b>${esc(showV(A.fields[k].reviewed))}</b> · ${esc(A.fields[k].decision.reviewer)} · ${esc(A.fields[k].decision.reason || 'agrees with the software (no reason needed)')}${(() => { const wn = warnOf(res, A.mrn, A.aneurysmId, k); return wn ? ` ${warnBadge(wn)}` : ''; })()}` : '<span class="muted">not reviewed</span>'}</td></tr>`).join('')}</table></div>` : ''}
      <label class="rt-f" style="max-width:520px;margin-top:10px"><b>What to review</b><select id="ala-rvitem"><option value="">Choose…</option>${groups.map((g) => `<optgroup label="${esc(g)}">${items.filter((x) => x.group === g).map((x) => `<option value="${esc(x.value)}" ${x.value === S.rv.item ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      ${it ? `<p class="small" style="margin:8px 0"><b>Software value:</b> ${esc(showV(it.machineValue))}${(() => { const d = REV.find(R, it.kind, it.field, it.target); return d ? ` · <b>in force:</b> ${esc(showV(d.value))} (${esc(d.reviewer)}, ${esc(d.decisionId)})` : ''; })()}</p>
        ${valueInput(it)}<label class="rt-f" style="max-width:520px;margin-top:8px"><b>Reason</b><textarea id="ala-rvwhy" rows="2" maxlength="500"></textarea></label>
        <div class="ala-row" style="margin-top:8px"><button class="rt-btn pri" data-ala="rv-decide">Save decision</button></div>` : ''}
      <div class="ala-row" style="margin-top:10px"><button class="rt-btn sm" data-ala-tl="${esc(selRow.p.mrn)}">Open timeline</button></div>` : ''}</div>
      <div class="rt-card"><h3 style="margin:0 0 6px">Decisions in force</h3>
      ${act.length ? `<label class="rt-f" style="max-width:520px"><b>Reason for withdrawing</b><input type="text" id="ala-wdwhy" autocomplete="off"></label>
      <div class="rt-tw ala-tl" style="margin-top:8px"><table><tr><th>ID</th><th>MRN</th><th>Item</th><th>About</th><th>Software</th><th>Reviewed</th><th>By</th><th>Reason</th><th></th></tr>${act.map((d) => `<tr><td>${esc(d.decisionId)}</td><td>${esc(d.mrn)}</td><td>${esc(fieldLabel(d))}</td><td class="small wrap">${esc(d.context && d.context.label ? d.context.label : '')}<div class="muted">${esc(what(d))}</div></td><td class="wrap">${esc(showV(d.machineValue))}</td><td class="wrap"><b>${esc(showV(d.value))}</b>${(() => { const wn = res && res.warnings ? res.warnings.find((x) => x.decisions.some((y) => y.decisionId === d.decisionId)) : null; return wn ? ` ${warnBadge(wn)}` : ''; })()}</td><td>${esc(d.reviewer)}</td><td class="small wrap">${esc(d.reason || 'agrees with the software (no reason needed)')}</td><td><button class="rt-btn sm" data-ala-wd="${esc(d.decisionId)}">Withdraw</button></td></tr>`).join('')}</table></div>
      <p class="small muted" style="margin:6px 0 0">After a withdrawal the software value applies again; an earlier decision on the same item does not come back.</p>` : '<p class="small muted" style="margin:0">No decisions yet.</p>'}
      ${res && (res.orphans.length || res.conflicts.length || res.notApplied.length) ? `<h4 style="margin:12px 0 4px">Not used</h4><ul class="small" style="margin:0;padding-left:18px">${res.orphans.concat(res.notApplied).map((o) => `<li class="ala-lvl-warn">${esc(o.decision.decisionId)} (${esc(fieldLabel(o.decision))}): ${esc(o.why)}</li>`).join('')}${res.conflicts.map((c) => `<li class="ala-lvl-warn">${esc(c.mrn)} ${esc(anName(c.mrn, c))} ${esc(c.field)}: ${esc(c.why)} (${esc(c.decisions.map((d) => d.decisionId).join(', '))})</li>`).join('')}</ul>` : ''}
      ${res && res.warnings && res.warnings.length ? `<h4 style="margin:12px 0 4px">Used, but check</h4><ul class="small" style="margin:0;padding-left:18px">${res.warnings.map((w) => `<li class="ala-lvl-warn">${esc(w.mrn)} ${esc(anName(w.mrn, w))} ${esc(w.field)}: ${esc(w.why)} (${esc(w.decisions.map((d) => d.decisionId).join(', '))})</li>`).join('')}</ul>` : ''}
      ${ignored.length ? `<h4 style="margin:12px 0 4px">Ignored by the analysis</h4><ul class="small" style="margin:0;padding-left:18px">${ignored.map(({ mrn, x }) => `<li>${esc(mrn)}: ${esc(x.reason || '')}</li>`).join('')}</ul>` : ''}</div>
      <div class="rt-card"><h3 style="margin:0 0 6px">Audit trail</h3><p class="small muted" style="margin:0 0 6px">Every decision, withdrawal, initials change, save and load, in order. Entries are never edited or removed.</p>
      ${R.audit.length ? `<div class="rt-tw ala-tl"><table><tr><th>#</th><th>Time</th><th>By</th><th>Action</th><th>Item</th><th>MRN</th><th>Software value</th><th>Before</th><th>Value</th><th>Reason or note</th></tr>${audit.map((e) => `<tr><td class="n">${esc(e.seq)}</td><td class="small">${esc(e.at)}</td><td>${esc(e.reviewer || '')}</td><td>${esc(e.action)}${e.decisionId ? ' ' + esc(e.decisionId) : ''}${e.notHonoured ? `<div class="ala-lvl-warn small">not used: ${esc(e.notHonoured)}</div>` : ''}</td><td class="small wrap">${e.kind ? esc(fieldLabel(e)) + '<div class="muted">' + esc(what(e)) + '</div>' : ''}</td><td>${esc(e.mrn || '')}</td><td class="small wrap">${e.action === 'decide' || e.action === 'withdraw' ? esc(showV(e.machineValue)) : ''}</td><td class="small wrap">${e.effectiveBefore !== undefined ? esc(showV(e.effectiveBefore)) + ` <span class="muted">(${esc(e.effectiveBeforeSource)})</span>` : ''}</td><td class="small wrap">${e.value !== undefined ? esc(showV(e.value)) : ''}</td><td class="small wrap">${esc(e.reason || e.note || '')}</td></tr>`).join('')}</table></div>
      ${R.audit.length > audit.length ? `<p class="small" style="margin:6px 0 0">Showing the last ${fmtN(audit.length)} of ${fmtN(R.audit.length)}. <button class="rt-btn sm" data-ala="rv-auditall">Show all</button></p>` : ''}` : '<p class="small muted" style="margin:0">Nothing yet.</p>'}</div>`;
  }
  function rvDecide(wrap) {
    S.rv.msg = ''; S.rv.err = ''; rvSelGuard();
    const row = anRows(S.built.longit).find((x) => x.key === S.rv.an); if (!row) { S.rv.err = S.rv.note || 'Choose an aneurysm first.'; return; }
    const it = reviewItems(row.p, row.a).find((x) => x.value === S.rv.item); if (!it) { S.rv.err = 'Choose what to review.'; return; }
    const v = wrap.querySelector('#ala-rvval'), w = wrap.querySelector('#ala-rvwhy');
    const r = REV.decide(S.review, { kind: it.kind, field: it.field, target: it.target, value: v ? v.value : '', reason: w ? w.value : '', machineValue: it.machineValue, mrn: row.p.mrn, context: it.context });
    if (!r.ok) { S.rv.err = r.error; return; }
    if (it.kind !== 'value') { rerunLongit(); if (it.kind === 'link') { S.rv.item = ''; const still = anRows(S.built.longit).find((x) => x.key === S.rv.an); if (!still) S.rv.an = ''; } }
    S.rv.msg = `Saved ${r.decision.decisionId}: ${REV.FIELDS[`${it.kind}|${it.field}`].label} is now "${showV(r.decision.value)}" (software: "${showV(it.machineValue)}").${it.kind !== 'value' ? ' The analysis was re-run with this decision.' : ''}`;
  }
  function rvWithdraw(wrap, id) {
    S.rv.msg = ''; S.rv.err = '';
    const d = S.review.decisions.find((x) => x.decisionId === id); const w = wrap.querySelector('#ala-wdwhy');
    const r = REV.withdraw(S.review, id, w ? w.value : ''); if (!r.ok) { S.rv.err = r.error; return; }
    if (d && d.kind !== 'value') rerunLongit();
    S.rv.msg = `Withdrew ${id}. The software value applies again.`;
  }
  async function rvSave(api) {
    S.rv.msg = ''; S.rv.err = '';
    const ip = REV.initialsProblem(S.review.reviewer); if (ip) { S.rv.err = `Type your initials before saving: ${ip}`; return; }
    const text = REV.toSession(S.review, { files: S.files });
    // Phase 5 audit P5-2: the decisions count as saved only when the save is confirmed; a cancelled save changes nothing
    let r = null;
    try { r = await api.save(`ala-review-session-IDENTIFIABLE-${new Date().toISOString().slice(0, 10)}.json`, text, 'application/json'); }
    catch (e) { r = { ok: false, msg: `Could not save: ${e && e.message ? e.message : e}` }; }
    if (r && r.ok === true) { REV.markSaved(S.review); S.rv.msg = 'Review session file saved. It is identifiable: keep it where identifiable research data may be kept.'; }
    else { const why = r && r.msg ? r.msg : 'The file was not saved.'; REV.saveFailed(S.review, why); S.rv.err = `Not saved: ${why} The decisions are still only on this page.`; }
  }
  async function rvLoad(file) {
    S.rv.msg = ''; S.rv.err = '';
    if (REV.unsaved(S.review)) { S.rv.err = 'There are decisions not saved yet. Save the current review session first, then load another.'; return; }
    let text; try { text = await file.text(); } catch (e) { S.rv.err = 'The file could not be read.'; return; }
    const r = REV.fromSession(text, { files: S.files }); if (!r.ok) { S.rv.err = r.error; return; }
    S.review = r.store; rerunLongit();
    S.rv.msg = `Loaded ${plural(r.store.decisions.length, 'decision')}${r.lastReviewer ? ` (last saved by ${r.lastReviewer})` : ''}. Type your initials again before making new decisions.${r.skipped.length ? ` Not used: ${r.skipped.map((s) => `${s.decisionId || '?'} (${s.why})`).join('; ')}.` : ''}${r.warnings.length ? ' ' + r.warnings.join(' ') : ''}`;
  }

  /* ---------- Phase 6: research exports and the validation workflow ---------- */
  // export.js, pseudo.js and reference.js hold every rule; this part only asks, shows and saves.
  // The crosswalk (study ID to MRN) and the reference labels stay in this module's memory (D6) and leave
  // the page only in files the user saves.
  const EX = ALA.exporter || null, PS = ALA.pseudo || null, RF = ALA.reference || null;
  const today = () => new Date().toISOString().slice(0, 10);
  function exState() {
    if (!S.ex) S.ex = { pseudo: false, excerpts: 'none', identAck: false, cw: null, cwFor: null, csv: 'Patients', msg: '', err: '', preview: null };
    if (!S.va) S.va = { frac: '0.5', labels: null, labelsName: '', labelSha: null, predicted: 'definite', growth: RF ? RF.GROWTH_DEFAULT.slice() : [], set: 'test', result: null, msg: '', err: '' };
    return S.ex;
  }
  // the MRNs that need a study ID: every patient of the reports, and patients named only in the procedures table
  const cohortMrns = () => {
    if (!S.built || !S.built.cohort) return [];
    const out = S.built.cohort.patients.map((p) => String(p.mrn)); const seen = new Set(out);
    for (const e of (S.built.procedures && S.built.procedures.events) || []) { const m = String(e.mrn == null ? '' : e.mrn).trim(); if (m && !seen.has(m)) { seen.add(m); out.push(m); } }
    return out;
  };
  // the study IDs are ready when every patient of this build has one and the crosswalk was saved (or loaded) for this build
  function cwMissing() { const X = exState(); return X.cw ? cohortMrns().filter((m) => !X.cw.patients.has(m)).length : cohortMrns().length; }
  function idsReady() {
    const X = exState(); if (!X.pseudo) return !!(X.identAck && S.built && X.identFor === S.built.at);
    return !!(X.cw && !cwMissing() && !PS.unsaved(X.cw) && X.cwFor === S.built.at);
  }
  function exportNow() {
    const X = exState();
    return EX.build(S.built, S.review || null, { pseudonymize: X.pseudo, excerpts: X.excerpts, crosswalk: X.pseudo ? X.cw : null, files: S.files, dateAnswers: S.dateAnswers });
  }
  function idFns() {
    const X = exState(); const set = new Set(cohortMrns());
    if (X.pseudo) return { pid: (m) => PS.studyId(X.cw, m) || '(no study ID)', toMrn: (x) => X.cw.byId.get(String(x).trim().toUpperCase()) || '', anId: (m, aid) => `${PS.studyId(X.cw, m)}-${String(aid).split('-').pop()}` };
    return { pid: (m) => String(m), toMrn: (x) => (set.has(String(x).trim()) ? String(x).trim() : ''), anId: (m, aid) => aid };
  }
  const withLabel = (sheets, label, all) => sheets.map((s) => ({ name: s.name, table: s.name === 'About' && !all ? s.table : Object.assign({}, s.table, { label }) }));
  async function saveBook(api, name, sheets) {
    let r = null;
    try { const b = await RT.bundle(EX.xlsxTables(sheets), name); r = await api.save(b.name, b.data, b.mime); } // one sheet per file; several tables are a .zip
    catch (e) { r = { ok: false, msg: `Could not save: ${e && e.message ? e.message : e}` }; }
    return r && r.ok === true ? { ok: true } : { ok: false, msg: (r && r.msg) || 'The file was not saved.' };
  }

  function exportHtml() {
    const X = exState();
    if (!EX || !PS) return '<div class="rt-card"><p class="small muted" style="margin:0">The export modules are not in this build.</p></div>';
    const nPat = cohortMrns().length, miss = cwMissing();
    const unsavedRv = S.review && REV && REV.unsaved(S.review);
    const cwLine = !X.cw ? 'No study IDs yet. Make new ones, or load a crosswalk you saved before so the same patients keep the same study IDs.'
      : `${plural(X.cw.patients.size, 'patient')} in the crosswalk${X.cw.loaded ? ` (${fmtN(X.cw.loaded)} loaded from ${esc(X.cw.loadedFrom || 'a file')})` : ''}${X.cw.made ? `, ${fmtN(X.cw.made)} made on this page` : ''}. ${miss ? `${plural(miss, 'patient')} of this import ${miss === 1 ? 'has' : 'have'} no study ID yet.` : 'Every patient of this import has a study ID.'} ${PS.unsaved(X.cw) ? '<b>New study IDs are not saved yet.</b>' : X.cwFor === S.built.at ? 'Saved for this build.' : 'Save the crosswalk for this build before exporting (it lists this build\'s exam IDs).'}`;
    const noAn = !(S.built && S.built.longit); // Phase 7 B8: no analysis result, nothing to export
    if (X.preview && X.previewKey !== previewKey()) X.preview = null; // Phase 7 C8: a review decision or a rebuild since
    const ready = idsReady() && !noAn;
    const sheetNames = X.preview ? X.preview.map((p) => p[0]) : ['Patients', 'Aneurysms', 'Exam findings', 'Treatment events', 'Post-treatment findings', 'Review decisions', 'Data-quality warnings'];
    return `<div class="rt-card"><h2 class="rt-h2" style="margin-top:0">Identifiers</h2>
      <div class="ala-row"><label class="small"><input type="radio" name="ala-exid" data-ala-exid="ident" ${X.pseudo ? '' : 'checked'}> By MRN (default)</label>
      <label class="small"><input type="radio" name="ala-exid" data-ala-exid="pseudo" ${X.pseudo ? 'checked' : ''}> Pseudonymized: random study IDs with a separate key</label></div>
      <p class="small muted" style="margin:6px 0 0">${X.pseudo ? `Every file is labelled "${esc(PS.LABEL)}". Study IDs are random, not made from the MRN. The crosswalk from study ID to MRN is a separate file: keep the two files apart.` : 'This export holds MRNs, file names and report IDs. Keep it only where identifiable research data may be kept.'}</p>
      ${X.pseudo ? '' : `<label class="small" style="display:block;margin-top:8px"><input type="checkbox" id="ala-exack" ${X.identAck && S.built && X.identFor === S.built.at ? 'checked' : ''}> I understand this export holds MRNs.</label>`}
      <label class="rt-f" style="max-width:360px;margin-top:10px"><b>Report sentences</b><select id="ala-exexc"><option value="none" ${X.excerpts === 'none' ? 'selected' : ''}>Not included (default)</option><option value="sentences" ${X.excerpts === 'sentences' ? 'selected' : ''}>Include the evidence sentence of each finding</option></select></label>
      ${X.excerpts === 'sentences' ? `<p class="small ala-lvl-warn" style="margin:6px 0 0">Report sentences can hold names, places and other identifiers. ${X.pseudo ? 'The patient\'s MRN, record numbers written after an MRN label (5 or more digits, or letters and digits), phone and SSN-shaped numbers and runs of 6 or more digits are taken out; names, places, shorter numbers and shorter accession numbers are not. The export\'s About file lists the exact rules.' : ''} Include them only if your approval allows it.</p>` : ''}</div>
      ${X.pseudo ? `<div class="rt-card"><h2 class="rt-h2" style="margin-top:0">Crosswalk (study ID to MRN)</h2><p class="small" style="margin:0">${cwLine}</p>
        <div class="ala-row" style="margin-top:10px"><button class="rt-btn" data-ala="ex-make" ${miss ? '' : 'disabled'}>${X.cw ? 'Make study IDs for the new patients' : 'Make new study IDs'}</button>
        <label class="rt-btn" style="cursor:pointer">Load a saved crosswalk<input type="file" id="ala-cwfile" accept=".zip,.xlsx,.xls" multiple style="display:none"></label>
        <button class="rt-btn" data-ala="ex-cwsave" ${X.cw && !miss ? '' : 'disabled'}>Save crosswalk (.zip)</button></div>
        <p class="small muted" style="margin:6px 0 0">The crosswalk is IDENTIFIABLE. The .zip holds one Excel file each for About, Patients and Exams. Load the .zip, or the Patients and Exams files together, next time to keep the same study IDs.</p></div>` : ''}
      <div class="rt-card"><h2 class="rt-h2" style="margin-top:0">Export</h2>
        ${unsavedRv ? '<p class="small ala-lvl-warn" style="margin:0 0 8px">Some review decisions are not saved in a review session file. The export can still be made, and its About file says so; save the review session (step 10) to keep them.</p>' : ''}
        <p class="small" style="margin:0">${fmtN(nPat)} patients. Software values and reviewed values are kept in separate columns: a software result is never shown as a physician-confirmed finding.</p>
        <div class="ala-row" style="margin-top:10px"><button class="rt-btn pri" data-ala="ex-save" ${ready ? '' : 'disabled'}>Save all tables, one file each (.zip)</button>
        <label class="rt-f" style="flex:0 1 240px"><b>One table as CSV</b><select id="ala-excsv">${sheetNames.filter((n) => n !== 'About').map((n) => `<option ${n === X.csv ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <button class="rt-btn" data-ala="ex-csv" ${ready ? '' : 'disabled'}>Save table as CSV</button><button class="rt-btn sm" data-ala="ex-preview" ${ready ? '' : 'disabled'}>Show tables</button></div>
        ${ready ? '' : `<p class="small muted" style="margin:6px 0 0">${noAn ? (S.built && S.built.longitMachine ? 'The analysis with the review decisions could not run, so there is nothing to export. Withdraw the last review decision on step 10, then come back.' : 'The analysis is not available, so there is nothing to export. Press "Check and build timelines" again.') : X.pseudo ? 'Make or load study IDs and save the crosswalk first.' : 'Tick the box above first.'}</p>`}
        ${X.err ? `<p class="ala-prob">${esc(X.err)}</p>` : ''}${X.msg ? `<p class="small" style="margin:8px 0 0">${esc(X.msg)}</p>` : ''}
        ${X.preview ? `<div class="rt-tablewrap" style="margin-top:10px"><table class="rt-table"><thead><tr><th>Table</th><th>Rows</th></tr></thead><tbody>${X.preview.map(([n, k]) => `<tr><td>${esc(n)}</td><td>${fmtN(k)}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
  }

  function exMake() {
    const X = exState(); X.err = ''; X.msg = '';
    if (!X.cw) X.cw = PS.create();
    const before = X.cw.patients.size;
    try { PS.assign(X.cw, cohortMrns()); } catch (e) { X.err = e && e.message ? e.message : String(e); return; }
    X.preview = null;
    X.msg = `Made ${plural(X.cw.patients.size - before, 'study ID')}. Save the crosswalk next.`;
  }
  async function exCwSave(api) {
    const X = exState(); X.err = ''; X.msg = '';
    let out; try { out = exportNow(); } catch (e) { X.err = e && e.message ? e.message : String(e); return; }
    const r = await saveBook(api, `ala-crosswalk-IDENTIFIABLE-${today()}`, out.crosswalk);
    if (r.ok) { PS.markSaved(X.cw); X.cwFor = S.built.at; X.cwExams = examsKey(); X.msg = 'Crosswalk saved. It is identifiable: keep it apart from the export.'; }
    else X.err = `Crosswalk not saved: ${r.msg} The export stays locked until it is saved.`;
  }
  async function exCwLoad(files) {
    const X = exState(); X.err = ''; X.msg = '';
    if (X.cw && PS.unsaved(X.cw)) { X.err = 'There are study IDs not saved yet. Save the crosswalk first, then load another.'; return; }
    let set; try { set = await readSet(files); } catch (e) { X.err = `The crosswalk file could not be read. ${e && e.message ? e.message : ''}`.trim(); return; }
    const r = PS.fromBook(set.book); if (!r.ok) { X.err = r.error; return; }
    r.cw.loadedFrom = set.name || ''; X.cw = r.cw; X.preview = null;
    const miss = cwMissing();
    let same = false;
    if (!miss) {
      try { const ex = exportNow().crosswalk.find((q) => q.name === PS.EXAMS_SHEET); same = ex ? PS.examsMatch(r.cw, ex.table) : !(r.cw.exams && r.cw.exams.size); } catch (e) { same = false; }
    }
    X.cwFor = !miss && same ? S.built.at : null; X.cwExams = X.cwFor ? examsKey() : '';
    X.msg = `Loaded ${plural(r.cw.patients.size, 'study ID')}.${miss ? ` ${plural(miss, 'patient')} of this import ${miss === 1 ? 'is' : 'are'} not in it: make study IDs for them and save the crosswalk again.` : same ? ' It lists the exam IDs of this build.' : ' Its exam IDs are not the ones of this build (the import changed since it was saved), so save the crosswalk again before exporting. The study IDs stay the same.'}`;
  }
  // what the sheet list depends on: the build, the analysis in use and the review trail (Phase 7 C8)
  function previewKey() { const B = S.built; return [B ? +B.at : 0, B && B.longit === B.longitMachine ? 'm' : 'r', S.review ? S.review.seq : 0, S.review && S.review.decisions ? S.review.decisions.length : 0].join('|'); }
  async function exSave(api, csv) {
    const X = exState(); X.err = ''; X.msg = '';
    if (!idsReady()) { X.err = 'The study IDs are not ready.'; return; }
    let out; try { out = exportNow(); } catch (e) { X.err = e && e.message ? e.message : String(e); return; }
    X.preview = out.sheets.map((s) => [s.name, s.table.rows.length]); X.previewKey = previewKey();
    const tag = out.pseudonymized ? 'PSEUDONYMIZED' : 'IDENTIFIABLE';
    if (csv) {
      const sh = out.sheets.find((s) => s.name === X.csv); if (!sh) { X.err = 'That table is not in this export.'; return; }
      let r = null; try { r = await api.save(`ala-${X.csv.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${tag}-${today()}.csv`, EX.csvOf(sh, RT), 'text/csv'); } catch (e) { r = { ok: false, msg: e && e.message ? e.message : String(e) }; }
      if (r && r.ok === true) X.msg = `Saved the ${X.csv} table as CSV (${out.label}). Its first line is the label.`; else X.err = `Not saved: ${(r && r.msg) || 'The file was not saved.'}`;
      return;
    }
    const r = await saveBook(api, `ala-export-${tag}-${today()}`, out.sheets);
    if (r.ok) X.msg = `Export saved (${out.label}). Run record SHA-256 ${out.manifestSha.slice(0, 16)}….`; else X.err = `Not saved: ${r.msg}`;
  }

  function validHtml() {
    exState(); const V = S.va, X = S.ex;
    if (!RF || !EX || !PS) return '<div class="rt-card"><p class="small muted" style="margin:0">The validation module is not in this build.</p></div>';
    const madeUp = RF.isMadeUp(S.built, S.files);
    const ready = idsReady();
    const L = V.labels; const res = V.result;
    const rows = res && res.ok ? res.rows.filter((r) => r[0] === V.set) : [];
    const pct = (v) => (typeof v === 'number' ? (Math.round(v * 1000) / 10).toFixed(1) + '%' : esc(v == null ? '' : v));
    const val = (r) => (/mm\)$/.test(r[2]) && typeof r[5] === 'number' ? `${r[5]} mm` : r[2] === 'F1' && typeof r[5] === 'number' ? (Math.round(r[5] * 1000) / 1000).toFixed(3) : pct(r[5]));
    return `<div class="rt-card"><p class="rt-warnbox small" style="margin:0">${esc(RF.NOT_VALIDATION)}${madeUp ? ` <b>${esc(RF.MADE_UP)}</b>` : ''}</p>
      <h2 class="rt-h2">1. Blinded template</h2>
      <p class="small" style="margin:0">A file for the expert to fill in: patients, their set and exam dates, with no software result. Each patient is put in the development or the test set at random. Choose settings on the development set; report the test set. ${X.pseudo ? 'It uses the study IDs, so make or load them on the Export page first.' : 'It uses MRNs (the default; the Export page can switch to study IDs).'}</p>
      <div class="ala-row" style="margin-top:10px"><label class="rt-f" style="flex:0 1 200px"><b>Share of patients in the test set</b><input type="number" id="ala-vafrac" min="0" max="1" step="0.05" value="${esc(V.frac)}"></label>
      <button class="rt-btn" data-ala="va-tpl" ${ready ? '' : 'disabled'}>Save blinded template (.zip)</button></div>
      ${ready ? '' : `<p class="small muted" style="margin:6px 0 0">${X.pseudo ? 'Make or load study IDs and save the crosswalk on the Export page first.' : 'Tick "I understand this export holds MRNs" on the Export page first.'}</p>`}
      <h2 class="rt-h2">2. Reference labels</h2>
      <div class="ala-row"><label class="rt-btn" style="cursor:pointer${ready ? '' : ';opacity:.5;pointer-events:none'}">Load the filled-in labels<input type="file" id="ala-vafile" accept=".zip,.xlsx,.xls,.csv" multiple style="display:none" ${ready ? '' : 'disabled'}></label>
      ${L ? `<span class="small">${esc(V.labelsName)}: ${plural(L.patients.size, 'patient')}, ${plural(L.rows.length, 'reference aneurysm')}.</span>` : ''}</div>
      ${L && L.errors.length ? `<ul class="small" style="margin:8px 0 0">${L.errors.map((e) => `<li class="ala-lvl-error">${esc(e)}</li>`).join('')}</ul>` : ''}
      ${L && L.warnings.length ? `<details style="margin-top:6px"><summary class="small">${plural(L.warnings.length, 'warning')}</summary><ul class="small">${L.warnings.map((e) => `<li class="ala-lvl-warn">${esc(e)}</li>`).join('')}</ul></details>` : ''}
      <h2 class="rt-h2">3. Compare</h2>
      <div class="ala-row"><label class="rt-f" style="flex:0 1 300px"><b>Software aneurysms counted</b><select id="ala-vapred"><option value="definite" ${V.predicted === 'definite' ? 'selected' : ''}>Described with definite wording at least once (default)</option><option value="all" ${V.predicted === 'all' ? 'selected' : ''}>Every aneurysm followed, uncertain wording included</option></select></label></div>
      <p class="small" style="margin:8px 0 2px"><b>Pretreatment categories counted as suspected enlargement</b></p>
      <div class="ala-row">${ST.PRE.map((c) => `<label class="small"><input type="checkbox" data-ala-vg="${esc(c)}" ${V.growth.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div>
      <div class="ala-row" style="margin-top:10px"><button class="rt-btn pri" data-ala="va-run" ${L && L.ok && V.growth.length ? '' : 'disabled'}>Compare with the software</button>
      ${res && res.ok ? `<label class="rt-f" style="flex:0 1 180px"><b>Set shown</b><select id="ala-vaset">${['test', 'development', 'all'].map((s) => `<option ${s === V.set ? 'selected' : ''}>${s}</option>`).join('')}</select></label><button class="rt-btn" data-ala="va-save">Save results (.zip)</button>` : ''}</div>
      ${V.err ? `<p class="ala-prob">${esc(V.err)}</p>` : ''}${V.msg ? `<p class="small" style="margin:8px 0 0">${esc(V.msg)}</p>` : ''}
      ${res && res.ok ? `<p class="small muted" style="margin:8px 0 0">Software results before any review decision. ${V.set === 'test' ? '' : 'Report the test set; the development set is for choosing settings.'}</p>
        <div class="rt-tablewrap" style="margin-top:6px"><table class="rt-table"><thead><tr><th>Area</th><th>Measure</th><th>n / N</th><th>Value</th><th>95% CI</th><th>Note</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${r[4] === '' ? esc(r[3]) : `${esc(r[3])} / ${esc(r[4])}`}</td><td>${val(r)}</td><td>${typeof r[6] === 'number' ? `${pct(r[6])} to ${pct(r[7])}` : ''}</td><td class="wrap">${esc(r[8] || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
  }
  async function vaTemplate(api) {
    const V = S.va; V.err = ''; V.msg = '';
    if (!idsReady()) { V.err = 'The study IDs are not ready.'; return; }
    const raw = String(V.frac == null ? '' : V.frac).trim(); const f = Number(raw);
    if (!raw || !(f > 0 && f < 1)) { V.err = 'The test share must be a number more than 0 and less than 1, so both sets have patients.'; return; }
    const nAll = S.built.cohort.patients.length, nTest = Math.round(f * nAll);
    if (nTest < 1 || nTest > nAll - 1) { V.err = `With ${plural(nAll, 'patient')}, a test share of ${raw} leaves one set empty. Choose a share that puts at least one patient in each set.`; return; }
    const label = S.ex.pseudo ? PS.LABEL : EX.IDENT_LABEL;
    const sheets = RF.template(S.built, idFns(), { testFraction: f, label }).map((s) => ({ name: s.name, table: Object.assign({}, s.table, s.label ? { label: s.label } : {}) }));
    const r = await saveBook(api, `ala-reference-template-${S.ex.pseudo ? 'PSEUDONYMIZED' : 'IDENTIFIABLE'}-${today()}`, sheets);
    if (r.ok) V.msg = 'Blinded template saved. Fill it in without looking at the software results, then load it in step 2: choose the filled-in labels file together with the set assignment file from the same .zip.'; else V.err = `Not saved: ${r.msg}`;
  }
  async function vaLoad(files) {
    const V = S.va; V.err = ''; V.msg = ''; V.result = null;
    let set; try { set = await readSet(files); } catch (e) { V.err = `The labels file could not be read. ${e && e.message ? e.message : ''}`.trim(); return; }
    V.labels = RF.readLabels(set.book, idFns()); V.labelsName = set.name || 'labels'; V.labelSha = set.sha;
    if (!V.labels.ok) V.err = 'The labels were not loaded. Fix the problems listed and load the file again.';
  }
  function vaRun() {
    const V = S.va; V.err = ''; V.msg = '';
    const r = RF.evaluate(S.built, V.labels, { predicted: V.predicted, growthPositive: V.growth.slice(), anId: idFns().anId });
    if (!r.ok) { V.err = (r.errors || []).join(' '); V.result = null; return; }
    V.result = r;
  }
  async function vaSave(api) {
    const V = S.va; V.err = ''; V.msg = '';
    if (!V.result) return;
    // the results file carries the same patient IDs as the export, so it needs the same tick or saved crosswalk
    if (!idsReady()) { V.err = 'The patient IDs are not ready: tick the box or save the crosswalk on the Export page, then save the results.'; return; }
    const label = S.ex.pseudo ? PS.LABEL : EX.IDENT_LABEL;
    const sheets = withLabel(RF.tables(V.result, V.labels, { madeUp: RF.isMadeUp(S.built, S.files), labelSha: V.labelSha, now: new Date().toISOString() }), label, true);
    const r = await saveBook(api, `ala-validation-results-${S.ex.pseudo ? 'PSEUDONYMIZED' : 'IDENTIFIABLE'}-${today()}`, sheets);
    if (r.ok) V.msg = 'Results saved.'; else V.err = `Not saved: ${r.msg}`;
  }

  /* ---------- page ---------- */
  function draw(main, api) {
    ensureCss();
    const st = S.step; const can = { files: true, columns: S.sources.length > 0, quality: !!S.built, patients: !!S.built, findings: !!S.built, longit: !!S.built, post: !!S.built, dash: !!S.built, tl: !!S.built, review: !!S.built, export: !!S.built, valid: !!S.built };
    const tabs = [['files', '1. Files'], ['columns', '2. Columns'], ['quality', '3. Data quality'], ['patients', '4. Patients'], ['findings', '5. Findings'], ['longit', '6. Across exams'], ['post', '7. After treatment']].concat(REV && ST ? [['dash', '8. Dashboard'], ['tl', '9. Timelines'], ['review', '10. Review']] : []).concat(EX && PS && REV && ST ? [['export', '11. Export']] : [], RF && EX && PS && ST ? [['valid', '12. Validation']] : []);
    const body = st === 'files' ? filesHtml() : st === 'columns' ? columnsHtml() : st === 'quality' ? qualityHtml() : st === 'findings' ? findingsHtml() : st === 'longit' ? longitHtml() : st === 'post' ? postHtml() : st === 'dash' ? dashHtml() : st === 'tl' ? tlHtml() : st === 'review' ? reviewHtml() : st === 'export' ? exportHtml() : st === 'valid' ? validHtml() : patientsHtml();
    const fid = typeof document !== 'undefined' && document.activeElement && ['ala-q', 'ala-fq', 'ala-lq', 'ala-pq', 'ala-tq'].includes(document.activeElement.id) ? document.activeElement.id : null;
    const focus = fid ? document.activeElement.selectionStart : null;
    main.innerHTML = `<div class="ala"><div class="rt-toolhead"><span class="rt-bigic c-teal">${ICON}</span><div style="flex:1 1 400px"><p class="rt-kick"><span class="dot c-teal"></span>Imaging</p><h1 class="rt-h1">Aneurysm Longitudinal Analysis</h1>
      <p class="rt-lede" style="margin:0">Import radiology reports (and, if you have one, a procedures table), check MRNs, dates and duplicates, review the aneurysm findings read from each report, follow each aneurysm across exams with size changes, statements and a pretreatment category with no growth threshold, and read each treated aneurysm's treatment type and date and what the follow-up reports say: occlusion, residual filling, recurrence and retreatment. Then see the cohort dashboard, patient and aneurysm timelines, and review each result with your initials and a reason; the software result is kept beside every reviewed value. Save a pseudonymized research export with a separate crosswalk, and compare the software with expert reference labels.</p></div></div>
      <div class="rt-tabs ala-steps" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-ala-step="${k}" aria-selected="${st === k}" ${can[k] ? '' : 'disabled'}>${esc(l)}</button>`).join('')}</div>
      ${S.msg ? `<p class="rt-warnbox small" style="margin:0 0 12px">${esc(S.msg)}</p>` : ''}${body}</div>`;
    const wrap = main.firstElementChild; const redraw = () => { const f = main.firstElementChild; if (f && f.classList && f.classList.contains('ala')) draw(main, api); }; // fixes audit FC-5: a stepped build's progress never paints over another TAL tool
    if (focus != null) { const q = wrap.querySelector('#' + fid); if (q) { q.focus(); try { q.setSelectionRange(focus, focus); } catch (e) { /* ok */ } } }
    wrap.addEventListener('click', async (ev) => {
      const t = ev.target.closest('[data-ala],[data-ala-step],[data-ala-date],[data-ala-pat],[data-ala-rep],[data-ala-flag],[data-ala-open],[data-ala-an],[data-ala-pt],[data-ala-tl],[data-ala-rvgo],[data-ala-wd]'); if (!t || t.disabled) return;
      if (t.dataset.alaTl != null) { S.tl.sel = S.step === 'tl' && S.tl.sel === t.dataset.alaTl ? null : t.dataset.alaTl; S.step = 'tl'; return redraw(); }
      if (t.dataset.alaRvgo != null) { S.rv.an = t.dataset.alaRvgo; S.rv.item = ''; S.rv.msg = ''; S.rv.err = ''; S.rv.note = ''; { const rw = S.built && S.built.longit ? anRows(S.built.longit).find((x) => x.key === S.rv.an) : null; S.rv.anchor = rw ? REV.anchorOf(rw.a) : ''; } S.step = 'review'; return redraw(); } // fixes audit FC-2, FC-3: the timeline button keeps the chosen aneurysm's first exam too, like the list
      if (t.dataset.alaWd != null) { rvWithdraw(wrap, t.dataset.alaWd); return redraw(); }
      if (t.dataset.alaStep) { S.step = t.dataset.alaStep; return redraw(); }
      if (t.dataset.alaDate) { S.dateAnswers[t.dataset.alaDate] = t.dataset.v; const pr = build(redraw); if (pr && pr.then) { pr.then(redraw, redraw); return; } return redraw(); }
      if (t.dataset.alaPat != null) { S.pat.sel = S.pat.sel === t.dataset.alaPat ? null : t.dataset.alaPat; return redraw(); }
      if (t.dataset.alaAn != null) { const same = S.lg.sel === t.dataset.alaAn && S.lg.selMrn === t.dataset.mrn; S.lg.sel = same ? null : t.dataset.alaAn; S.lg.selMrn = same ? null : t.dataset.mrn; return redraw(); }
      if (t.dataset.alaPt != null) { const same = S.pt.sel === t.dataset.alaPt && S.pt.selMrn === t.dataset.mrn; S.pt.sel = same ? null : t.dataset.alaPt; S.pt.selMrn = same ? null : t.dataset.mrn; return redraw(); }
      if (t.dataset.alaRep != null) { S.fd.sel = S.fd.sel === t.dataset.alaRep ? null : t.dataset.alaRep; return redraw(); }
      if (t.dataset.alaFlag != null) { S.fd.flag = S.fd.flag === t.dataset.alaFlag ? '' : t.dataset.alaFlag; S.fd.page = 0; return redraw(); }
      if (t.dataset.alaOpen != null) { S.fd = { q: '', state: 'all', flag: '', page: 0, sel: t.dataset.alaOpen }; const rr = S.built && S.built.reports.find((x) => x.reportId === t.dataset.alaOpen); if (rr && rr.mrn) S.fd.q = String(rr.mrn); S.step = 'findings'; return redraw(); }
      const a = t.dataset.ala;
      if (a && a !== 'clear') S.clearArmed = '';
      if (a === 'clear') {
        const lost = [S.ex && S.ex.cw && PS && PS.unsaved(S.ex.cw) ? 'study IDs not saved in a crosswalk file (save it in step 11)' : '', S.review && REV && REV.unsaved(S.review) ? 'review decisions not saved in a review session file (save it in step 10)' : ''].filter(Boolean);
        // armed only for what the warning named: anything new that is not saved gets its own warning
        if (lost.length && S.clearArmed !== lost.join('|')) { S.clearArmed = lost.join('|'); S.msg = `There ${lost.length === 1 ? 'is something' : 'are two things'} not saved: ${lost.join(', and ')}. Press Clear all again to drop ${lost.length === 1 ? 'it' : 'both'}, or save first.`; return redraw(); }
        S.clearArmed = ''; reset(false); S.msg = ''; S.dateAnswers = {}; S.step = 'files'; return redraw();
      }
      if (a === 'tprev') { S.tl.page = Math.max(0, S.tl.page - 1); return redraw(); }
      if (a === 'tnext') { S.tl.page++; return redraw(); }
      if (a === 'rv-ini') { const v = wrap.querySelector('#ala-ini'); const r = REV.setReviewer(S.review, v ? v.value : ''); S.rv.err = r.ok ? '' : r.error; S.rv.msg = r.ok ? `Initials set to ${S.review.reviewer}.` : ''; return redraw(); }
      if (a === 'rv-decide') { rvDecide(wrap); return redraw(); }
      if (a === 'rv-save') { await rvSave(api); return redraw(); }
      if (a === 'ex-make') { exMake(); return redraw(); }
      if (a === 'ex-cwsave') { await exCwSave(api); return redraw(); }
      if (a === 'ex-save') { await exSave(api, false); return redraw(); }
      if (a === 'ex-csv') { await exSave(api, true); return redraw(); }
      if (a === 'ex-preview') { const X = exState(); X.err = ''; try { X.preview = exportNow().sheets.map((q) => [q.name, q.table.rows.length]); X.previewKey = previewKey(); } catch (e) { X.err = e && e.message ? e.message : String(e); } return redraw(); }
      if (a === 'va-tpl') { await vaTemplate(api); return redraw(); }
      if (a === 'va-run') { vaRun(); return redraw(); }
      if (a === 'va-save') { await vaSave(api); return redraw(); }
      if (a === 'rv-auditall') { S.rv.auditAll = true; return redraw(); }
      if (a === 'clear-dates') { S.dateAnswers = {}; reset(true); return redraw(); }
      // fix2 audit C N1: no build while a file is still being read
      if (a === 'build' && S.busy) { S.msg = 'A file is still being read. Build the timelines once every file has been read.'; return redraw(); }
      if (a === 'build') { S.msg = ''; const pr = build(redraw); if (pr && pr.then) { pr.then(redraw, redraw); return; } return redraw(); }
      if (a === 'issues-all') { S.issuesAll = true; return redraw(); }
      if (a === 'prev') { S.pat.page = Math.max(0, S.pat.page - 1); return redraw(); }
      if (a === 'next') { S.pat.page++; return redraw(); }
      if (a === 'save-quality' && S.built) {
        try { const b = await RT.bundle(VAL.qualityTables(S.built.quality, S.built.plans), `ala-data-quality-${today()}`); await api.save(b.name, b.data, b.mime); }
        catch (e) { api.toast(`Could not save: ${e && e.message ? e.message : e}`); }
      }
    });
    wrap.addEventListener('keydown', (ev) => { const t = ev.target.closest && ev.target.closest('[data-ala-pat],[data-ala-rep],[data-ala-an],[data-ala-pt],[data-ala-tl]'); if (t && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); t.click(); } });
    wrap.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.id === 'ala-file') { loadFiles(t.files, redraw); return; }
      if (t.id === 'ala-rvfile') { const f = t.files && t.files[0]; t.value = ''; if (f) rvLoad(f).then(redraw); return; }
      if (t.id === 'ala-data') { const n = t.value; t.value = ''; if (n) addDataTable(n).then(redraw); return; }
      if (t.id === 'ala-cwfile') { const f = [...(t.files || [])]; t.value = ''; if (f.length) exCwLoad(f).then(redraw); return; }
      if (t.id === 'ala-vafile') { const f = [...(t.files || [])]; t.value = ''; if (f.length) vaLoad(f).then(redraw); return; }
      if (t.dataset.alaExid) { const X = exState(); X.pseudo = t.dataset.alaExid === 'pseudo'; X.identAck = false; X.identFor = null; X.preview = null; X.msg = ''; X.err = ''; S.va.labels = null; S.va.result = null; return redraw(); }
      if (t.id === 'ala-exack') { const X = exState(); X.identAck = t.checked; X.identFor = t.checked && S.built ? S.built.at : null; return redraw(); }
      if (t.id === 'ala-exexc') { exState().excerpts = t.value === 'sentences' ? 'sentences' : 'none'; exState().preview = null; return redraw(); }
      if (t.id === 'ala-excsv') { exState().csv = t.value; return redraw(); }
      if (t.id === 'ala-vafrac') { exState(); S.va.frac = t.value; return; }
      if (t.id === 'ala-vapred') { exState(); S.va.predicted = t.value === 'all' ? 'all' : 'definite'; S.va.result = null; return redraw(); }
      if (t.id === 'ala-vaset') { S.va.set = t.value; return redraw(); }
      if (t.dataset.alaVg != null) { exState(); const g = S.va.growth.filter((x) => x !== t.dataset.alaVg); if (t.checked) g.push(t.dataset.alaVg); S.va.growth = g; S.va.result = null; return redraw(); }
      if (t.id === 'ala-rvan') { S.rv.an = t.value; S.rv.item = ''; S.rv.msg = ''; S.rv.err = ''; S.rv.note = ''; const rw = S.built && S.built.longit ? anRows(S.built.longit).find((x) => x.key === t.value) : null; S.rv.anchor = rw ? REV.anchorOf(rw.a) : ''; return redraw(); }
      if (t.id === 'ala-rvitem') { S.rv.item = t.value; S.rv.msg = ''; S.rv.err = ''; return redraw(); }
      if (t.dataset.alaMap) { S.mappings[t.dataset.alaMap][t.dataset.key] = t.value; reset(true); return redraw(); }
      if (t.dataset.alaInc) { S.include[t.dataset.alaInc] = t.checked; reset(true); return redraw(); }
      if (t.dataset.alaRole) { S.role[t.dataset.alaRole] = t.value; reset(true); return redraw(); }
      if (t.dataset.alaPmap) { S.procMap[t.dataset.alaPmap][t.dataset.key] = t.value; reset(true); return redraw(); }
      if (t.id === 'ala-pcat') { S.pt.cat = t.value; S.pt.page = 0; return redraw(); }
      if (t.id === 'ala-filter') { S.pat.filter = t.value; S.pat.page = 0; return redraw(); }
      if (t.id === 'ala-fstate') { S.fd.state = t.value; S.fd.page = 0; return redraw(); }
      if (t.id === 'ala-lcat') { S.lg.cat = t.value; S.lg.page = 0; return redraw(); }
    });
    wrap.addEventListener('input', (ev) => { if (ev.target.id === 'ala-q') { S.pat.q = ev.target.value; S.pat.page = 0; redraw(); } if (ev.target.id === 'ala-fq') { S.fd.q = ev.target.value; S.fd.page = 0; redraw(); } if (ev.target.id === 'ala-lq') { S.lg.q = ev.target.value; S.lg.page = 0; redraw(); } if (ev.target.id === 'ala-pq') { S.pt.q = ev.target.value; S.pt.page = 0; redraw(); } if (ev.target.id === 'ala-tq') { S.tl.q = ev.target.value; S.tl.page = 0; redraw(); } });
  }

  root.RTApp.registerView('ala', { label: 'Aneurysm Longitudinal Analysis', icon: 'layers', group: 'imaging', desc: 'Radiology reports by MRN: import, data checks, findings per report, each aneurysm followed across exams, treatment type and date, and what follow-up reports say after treatment, cohort dashboard and physician review with an audit trail, pseudonymized research exports and comparison with expert labels', render: draw });
  ALA.ui = { draw, build, addBook, addDataTable, reset, rerunLongit, state: S };
})(typeof window !== 'undefined' ? window : globalThis);
