/* TAL app: sidebar, themes, data workspace, tool pages and the interactive pipeline.
   Everything runs in this browser tab. Tables live in memory only and are gone when the tab closes. */
(function () {
  const RT = window.RT, $ = (id) => document.getElementById(id), esc = RT.esc;
  const GC = Object.fromEntries(RT.GROUPS.map((g) => [g.id, g]));
  const ICONS = {
    upload: '<path d="M12 15V4M7 9l5-5 5 5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>', target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
    merge: '<path d="M6 4v5a5 5 0 0 0 5 5h7M18 14l-3-3m3 3-3 3M6 20v-4"/>', diff: '<path d="M8 4v10M3 9h10M13 20h8"/>', split: '<path d="M4 12h6l4-6h6M14 18h6M10 12l4 6"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>', pill: '<rect x="3" y="9" width="18" height="7" rx="3.5" transform="rotate(-30 12 12)"/><path d="m9 7 5 9"/>',
    tag: '<path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.5" cy="8.5" r="1.3"/>', equal: '<path d="M5 9h14M5 15h14"/>', check: '<path d="m5 12 4 4 10-10"/>', flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>', twins: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M3 19c1-3 3-4 5-4s4 1 5 4M11 19c1-3 3-4 5-4s4 1 5 4"/>',
    layers: '<path d="m12 4 8 4-8 4-8-4z"/><path d="m4 12 8 4 8-4M4 16l8 4 8-4"/>', heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4-4"/>', compass: '<circle cx="12" cy="12" r="8"/><path d="m15 9-2 4-4 2 2-4z"/>', scale: '<path d="M12 4v16M6 20h12M4 9l4-4 4 4M12 5l4 0 4 4M2 13a3 3 0 0 0 6 0L5 8zM16 13a3 3 0 0 0 6 0l-3-5z"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>', form: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>', export: '<path d="M12 3v12M8 7l4-4 4 4M5 14v5h14v-5"/>',
    shield: '<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z"/><path d="m9 12 2 2 4-4"/>', book: '<path d="M5 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H5zM19 4h-4a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h4z"/>', hash: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>', quote: '<path d="M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6"/>',
    chart: '<path d="M4 20V4M4 20h16"/><path d="m7 15 4-5 3 3 5-6"/>',
    home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>', table: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M9 5v14"/>', flow: '<rect x="3" y="4" width="7" height="5" rx="1.5"/><rect x="14" y="15" width="7" height="5" rx="1.5"/><path d="M6.5 9v3a3 3 0 0 0 3 3h4.5"/>',
    flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7.5 15h9"/>', plus: '<path d="M12 5v14M5 12h14"/>', play: '<path d="M7 5v14l11-7z"/>', up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
    grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    power: '<path d="M12 3v8M6.5 6.5a8 8 0 1 0 11 0"/>', save: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', chev: '<path d="m6 9 6 6 6-6"/>', open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>',
  };
  const ic = (name, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${ICONS[name] || ICONS.check}</svg>`;
  const toolIc = (t, cls = 'ic') => `<span class="${cls} c-${GC[t.group].color}">${ic(t.icon)}</span>`;
  const uid = () => Math.random().toString(36).slice(2, 9);
  const fmtN = (n) => (n == null ? '' : Number(n).toLocaleString('en-US'));
  const dims = (t) => (t ? `${fmtN(t.rows.length)} rows × ${t.cols.length} columns` : '');

  /* ---------------- state ---------------- */
  const S = {
    ws: { tables: {}, order: [], source: {}, start: '' },
    view: 'home', tool: null, toolState: {}, toolOut: {}, dataSel: '', navOpen: {},
    pipe: { steps: [], results: [], sel: null, peek: null, adding: null, name: 'My pipeline' },
  };
  const wsAdd = (name, table, source) => { const n = RT.uniq(String(name).slice(0, 60) || 'Table', S.ws.order); S.ws.tables[n] = table; S.ws.order.push(n); S.ws.source[n] = source || 'loaded'; if (!S.ws.start) S.ws.start = n; return n; };
  const tableNames = () => S.ws.order.filter((n) => S.ws.tables[n]);

  /* ---------------- page hook for other modules (figures) ----------------
     RTApp.registerView(id, { label, icon, group, desc, render(mainEl, api) })
     adds a sidebar item under its group and a page. render() gets an empty <main>
     element and the api below. Tables are shared, so views must not change them;
     use api.addTable() to keep a new table in Data. */
  const VIEWS = {};
  const viewApi = {
    names: () => tableNames(),
    tables: () => Object.fromEntries(tableNames().map((n) => [n, S.ws.tables[n]])),
    table: (n) => S.ws.tables[n] || null,
    pipelineResult: () => { const r = [...S.pipe.results].reverse().find((x) => x && x.table && !x.error); return r ? r.table : null; },
    addTable: (name, table, source) => { const k = wsAdd(name, table, source || 'figures'); renderSide(); return k; },
    save: async (name, data, mime) => { const r = await RT.save(name, data, mime); toast(r.msg); return r; },
    toast: (m) => toast(m), go: (k) => go(k), theme: () => document.documentElement.getAttribute('data-rt-theme'),
  };
  function registerView(id, def) {
    if (!id || !def || typeof def.render !== 'function') throw new Error('registerView needs an id and a render function');
    VIEWS[id] = { id, label: def.label || id, icon: def.icon || 'chart', group: def.group || 'figures', desc: def.desc || '', render: def.render };
    if (started) render();
  }

  /* ---------------- theme ---------------- */
  let themePref = 'auto';
  try { themePref = localStorage.getItem('rt-theme') || 'auto'; } catch (e) { /* storage blocked */ }
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  const applyTheme = () => {
    const host = document.documentElement.getAttribute('data-theme');
    const eff = themePref === 'auto' ? (host === 'light' || host === 'dark' ? host : mq && !mq.matches ? 'light' : 'dark') : themePref;
    document.documentElement.setAttribute('data-rt-theme', eff);
    document.querySelectorAll('#rt-theme button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === themePref)));
  };
  if (mq && mq.addEventListener) mq.addEventListener('change', applyTheme);
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  /* ---------------- toast ---------------- */
  let toastT = 0;
  const toast = (msg) => { let el = $('rt-toast'); if (!el) { el = document.createElement('div'); el.id = 'rt-toast'; el.className = 'rt-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); } el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 4200); };

  /* ---------------- sidebar ---------------- */
  // the Labs page hands its result to the other tools with this
  RT.addTable = (name, table, source) => { const n = wsAdd(name, table, source); try { renderSide(); } catch (e) { /* sidebar redraws on the next visit */ } return n; };
  function renderSide() {
    const q = ($('rt-q').value || '').trim().toLowerCase();
    const cur = S.view === 'tool' ? 'tool:' + S.tool : S.view === 'view' ? 'view:' + S.viewId : S.view;
    const item = (key, icon, label, cnt, colorCls) => `<button class="rt-item" data-go="${key}" ${cur === key ? 'aria-current="page"' : ''}><span class="ic ${colorCls}">${ic(icon)}</span><span>${esc(label)}</span>${cnt != null ? `<span class="cnt">${cnt}</span>` : ''}</button>`;
    let h = '';
    if (!q) h += item('home', 'home', 'Home', null, 'c-indigo') + item('data', 'table', 'Data', tableNames().length || null, 'c-teal') + item('pipeline', 'flow', 'Pipeline', S.pipe.steps.length || null, 'c-blue');
    for (const g of RT.GROUPS) {
      const tools = RT.tools.filter((t) => t.group === g.id && t.nav !== false && (!q || (t.name + ' ' + t.desc).toLowerCase().includes(q)));
      const labHit = g.id === 'lab' && (!q || 'labs clean match anchor date window lab cleaner'.includes(q) || q.includes('lab'));
      const views = Object.values(VIEWS).filter((v) => v.group === g.id && (!q || (v.label + ' ' + v.desc).toLowerCase().includes(q)));
      if (!tools.length && !views.length && !labHit) continue;
      const open = q || S.navOpen[g.id] !== false;
      h += `<h4 role="button" tabindex="0" data-grp="${g.id}" aria-expanded="${open}"><span class="gi c-${g.color}">${ic(GICON[g.id] || 'list')}</span>${esc(g.name)}<span class="car">${ic('chev', 'width="12" height="12"')}</span></h4>`;
      if (open && labHit) h += `<div class="rt-item" role="button" tabindex="0" data-go="lab" ${cur === 'lab' ? 'aria-current="page"' : ''}><span class="ic c-${g.color}">${ic('flask')}</span><span>Labs: clean and match</span><button class="plus" data-addstep="labs" title="Add to pipeline" aria-label="Add Labs to the pipeline">${ic('plus')}</button></div>`;
      if (open) for (const v of views) h += `<div class="rt-item" role="button" tabindex="0" data-go="view:${v.id}" ${cur === 'view:' + v.id ? 'aria-current="page"' : ''}><span class="ic c-${g.color}">${ic(v.icon)}</span><span>${esc(v.label)}</span></div>`;
      if (open) for (const t of tools) h += `<div class="rt-item" role="button" tabindex="0" data-go="tool:${t.id}" ${cur === 'tool:' + t.id ? 'aria-current="page"' : ''}>${toolIc(t)}<span>${esc(t.name)}</span>${t.pipe ? `<button class="plus" data-addstep="${t.id}" title="Add to pipeline" aria-label="Add ${esc(t.name)} to the pipeline">${ic('plus')}</button>` : ''}</div>`;
    }
    if (q && !h) h = '<p class="muted small" style="padding:8px 10px">No tool matches.</p>';
    const nav = $('rt-nav'), st = nav.scrollTop;
    nav.innerHTML = h; nav.scrollTop = st;
    const c = nav.querySelector('[aria-current=page]');
    if (c && c.scrollIntoView && c.getBoundingClientRect) { const r = c.getBoundingClientRect(), n = nav.getBoundingClientRect(); if (n.height && (r.top < n.top || r.bottom > n.bottom)) c.scrollIntoView({ block: 'nearest' }); }
  }

  /* ---------------- routing ---------------- */
  function go(key) {
    if (key.startsWith('tool:')) { S.view = 'tool'; S.tool = key.slice(5); } else if (key.startsWith('view:')) { S.view = 'view'; S.viewId = key.slice(5); } else S.view = key;
    document.body.classList.remove('nav-open');
    render(); window.scrollTo({ top: 0 });
  }
  function render() {
    renderSide();
    const main = $('rt-main'), lab = $('labView');
    const isLab = S.view === 'lab';
    lab.hidden = !isLab; main.hidden = isLab;
    if (isLab) { if (window.LabsUI) window.LabsUI.refresh(); return; }
    main.className = 'rt-main';
    if (S.view === 'home') main.innerHTML = homeHtml();
    else if (S.view === 'data') main.innerHTML = dataHtml();
    else if (S.view === 'pipeline') main.innerHTML = pipeHtml();
    else if (S.view === 'tool') main.innerHTML = toolHtml(RT.byId[S.tool]);
    else if (S.view === 'view') { const v = VIEWS[S.viewId]; main.innerHTML = ''; if (!v) main.innerHTML = '<p>Page not found.</p>'; else { try { v.render(main, viewApi); } catch (e) { main.innerHTML = `<div class="rt-card"><p class="rt-err" style="margin:0">${esc(v.label)} could not open: ${esc(e.message || String(e))}</p></div>`; } } }
    afterRender();
  }
  function afterRender() {
    if (S.view === 'tool') { const o = S.toolOut[S.tool]; if (o) drawResult($('rt-res'), o, 'tool'); }
    if (S.view === 'pipeline') drawPanel();
    if (S.view === 'data') drawDataPreview();
  }

  /* ---------------- home ---------------- */
  const GICON = { lab: 'flask', combine: 'merge', cohort: 'calendar', clean: 'sliders', clinical: 'heart', analysis: 'scale', setup: 'layers', writing: 'book', figures: 'chart', imaging: 'eye' };
  function homeHtml() {
    const nViews = Object.keys(VIEWS).length, nt = tableNames().length, ns = S.pipe.steps.length;
    const quick = [['go', 'data', 'open', 'indigo', 'Import data', 'Excel or CSV files'], ['go', 'pipeline', 'flow', 'blue', 'Pipeline', 'Chain tools into one run'], ['go', 'lab', 'flask', 'blue', 'Labs', 'Clean labs, match to anchor dates']];
    if (VIEWS.figdata) quick.push(['go', 'view:figdata', 'chart', 'red', 'Figures', 'Check a table before plotting']);
    const qt = ([k, key, icon, color, label, sub]) => `<button class="rt-qt" data-${k}="${key}"><span class="ic c-${color}">${ic(icon)}</span><span><b>${esc(label)}</b><small>${esc(sub)}</small></span></button>`;
    const tt = (key, icHtml, name, desc, pipe) => `<button class="rt-tt" data-go="${key}" title="${esc(desc || '')}">${icHtml}<span>${esc(name)}</span>${pipe ? `<i class="pipe" aria-label="Can be a pipeline step">${ic('flow')}</i>` : ''}</button>`;
    const secs = RT.GROUPS.map((g) => {
      const views = Object.values(VIEWS).filter((v) => v.group === g.id), tools = RT.tools.filter((t) => t.group === g.id && t.nav !== false);
      const items = views.map((v) => tt('view:' + v.id, `<span class="ic c-${g.color}">${ic(v.icon)}</span>`, v.label, v.desc, false)).join('')
        + (g.id === 'lab' ? tt('lab', `<span class="ic c-${g.color}">${ic('flask')}</span>`, 'Labs: clean and match', 'Clean lab results, then match them to anchor dates if you want. Also a pipeline step.', true) : '')
        + tools.map((t) => tt('tool:' + t.id, toolIc(t), t.name, t.desc, t.pipe)).join('');
      if (!items) return '';
      const k = views.length + tools.length + (g.id === 'lab' ? 1 : 0);
      return `<section class="rt-gbox" style="--gc:var(--${g.color})"><h2 class="rt-gh"><span class="ic c-${g.color}">${ic(GICON[g.id] || 'list')}</span>${esc(g.name)}<span class="cnt">${k}</span></h2><div class="rt-tlist">${items}</div></section>`;
    }).join('');
    return `<header class="rt-dash"><h1 class="rt-h1">TAL</h1><p class="rt-lede">Clean, link and analyse research data, one tool at a time or as a pipeline.</p></header>
      <div class="rt-qgrid">${quick.map(qt).join('')}</div>
      <div class="rt-stats"><span class="rt-stat">${ic('list')}<b>${RT.tools.filter((t) => t.nav !== false).length + nViews + 1}</b> tools</span><span class="rt-stat">${ic('table')}<b>${nt}</b> ${nt === 1 ? 'table' : 'tables'} loaded</span><span class="rt-stat">${ic('flow')}<b>${ns}</b> pipeline ${ns === 1 ? 'step' : 'steps'}</span><span class="rt-stat">${ic('flow')} marks tools that can be pipeline steps</span></div>
      <div class="rt-gboard">${secs}</div>`;
  }

  /* ---------------- data ---------------- */
  function dataHtml() {
    const names = tableNames();
    return `<p class="rt-kick"><span class="dot c-teal"></span>Data</p><h1 class="rt-h1">Your tables</h1>
      <p class="rt-lede">Import files here to use them in any tool, or import a file inside a tool; both ways put the table in this list. Every sheet of a file becomes its own table. Results you keep from tools appear here too.</p>
      <div class="rt-card"><div class="rt-drop" id="rt-drop"><div style="flex:1 1 260px"><b>Drop Excel or CSV files here</b><div class="muted small">.xlsx, .xls and .csv. Each sheet becomes its own table; the header row is found for you.</div></div>
      <label class="rt-btn pri" style="cursor:pointer">${ic('plus')}Choose files<input type="file" id="rt-file" accept=".xlsx,.xls,.xlsm,.csv,.txt,.tsv" multiple hidden></label></div>
      <div class="rt-row" style="margin-top:12px"><label class="rt-f" style="flex:0 1 260px"><b>Read dates written like 03/04/2024 as</b><select id="rt-dorder"><option value="auto" ${RT.dateOrder !== 'mdy' && RT.dateOrder !== 'dmy' ? 'selected' : ''}>Work it out per column; ask when unclear</option><option value="mdy" ${RT.dateOrder === 'mdy' ? 'selected' : ''}>Month/day/year (US) for every column</option><option value="dmy" ${RT.dateOrder === 'dmy' ? 'selected' : ''}>Day/month/year for every column</option></select></label>${dateAnsHtml()}<span class="rt-sp"></span><span id="rt-loadmsg" class="small"></span></div></div>
      ${names.length ? `<div class="rt-tables">${names.map((n) => `<button class="rt-tcard" data-dsel="${esc(n)}" aria-pressed="${S.dataSel === n}"><b>${esc(n)}</b><span>${dims(S.ws.tables[n])}</span><br><span class="from">${esc(S.ws.source[n] || '')}</span></button>`).join('')}</div>
      <div class="rt-card" id="rt-dprev" style="margin-top:16px"></div>` : `<p class="muted" style="margin-top:16px">No tables yet. Import an Excel or CSV file to start.</p>`}`;
  }
  function drawDataPreview() {
    const box = $('rt-dprev'); if (!box) return;
    const n = S.dataSel && S.ws.tables[S.dataSel] ? S.dataSel : tableNames()[0]; if (!n) return; S.dataSel = n;
    document.querySelectorAll('[data-dsel]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dsel === n)));
    const t = S.ws.tables[n];
    box.innerHTML = `<div class="rt-row" style="margin-bottom:10px"><h2 class="rt-h2" style="margin:0">${esc(n)}</h2><span class="muted small">${dims(t)}</span><span class="rt-sp"></span>
      <button class="rt-btn sm" data-act="pipestart" data-t="${esc(n)}">${ic('flow')}Start a pipeline here</button>
      <button class="rt-btn sm" data-act="savetable" data-t="${esc(n)}">${ic('save')}Save .xlsx</button>
      <button class="rt-btn sm" data-act="rename" data-t="${esc(n)}">Rename</button>
      <button class="rt-btn sm dan" data-act="droptable" data-t="${esc(n)}">Remove</button></div>${tableHtml(t, 200)}`;
  }
  async function loadFiles(files) {
    const msg = $('rt-loadmsg'); const d = $('rt-dorder'); if (d) RT.dateOrder = d.value;
    let added = 0;
    for (const f of files) {
      try { if (msg) msg.textContent = `Reading ${f.name}…`; const ts = await RT.readFile(f, { onProgress: (p) => { if (msg) msg.textContent = `Reading ${f.name}… ${p.pct || 0}%`; } }); for (const t of ts) { S.dataSel = wsAdd(t.name, { cols: t.cols, rows: t.rows }, f.name); added++; } }
      catch (e) { toast(`Could not read ${f.name}: ${e.message}`); }
    }
    render(); toast(added ? `Added ${added} table${added > 1 ? 's' : ''}. Nothing left this computer.` : 'No tables were added.');
  }
  // Import inside a tool, a pipeline step or the figure page: the file becomes tables in Data and is chosen where it was imported.
  // where: 'inp:<input>' (tool page), 'sinp:<input>' (pipeline step), 'start' (pipeline start), 'fig', or 'list' (a table picker inside a settings row, el)
  const ACCEPT = '.xlsx,.xls,.xlsm,.csv,.txt,.tsv';
  const importBtn = (where, label, name) => `<label class="rt-btn sm rt-import" title="Excel or CSV. The table is also added to Data.">${ic('upload')}${esc(label || 'Import file')}<input type="file" data-import="${esc(where)}" accept="${ACCEPT}" multiple hidden aria-label="${esc(name || label || 'Import file')}"></label>`;
  let importing = false;
  async function importInto(files, where, el) {
    if (importing) { toast('Another file is still being read.'); return; }
    if (S.view === 'tool' && $('rt-toolform')) { const st = tState(S.tool); st.params = { ...st.params, ...readForm($('rt-toolform'), RT.byId[S.tool]) }; } else if (S.view === 'pipeline') saveStepForm();
    const at = { view: S.view, tool: S.tool, step: P.sel };
    let li = null; if (where === 'list' && el) { const row = el.closest('[data-li]'), list = el.closest('[data-k=list]'); li = { key: list.dataset.p, i: [...list.children].indexOf(row) }; }
    const got = []; importing = true;
    try {
      for (const f of files) {
        try { toast(`Reading ${f.name}…`); const ts = await RT.readFile(f, { onProgress: (p) => toast(`Reading ${f.name}… ${p.pct || 0}%`) }); for (const t of ts) got.push(wsAdd(t.name, { cols: t.cols, rows: t.rows }, f.name)); if (!ts.length) toast(`${f.name} has no rows to import.`); }
        catch (e) { toast(`Could not read ${f.name}: ${e.message}`); }
      }
    } finally { importing = false; }
    if (!got.length) return;
    const n = got[0]; S.dataSel = n; const [kind, key] = where.split(':');
    const same = S.view === at.view && S.tool === at.tool;
    if (kind === 'inp') setInp(at.tool, key, n);
    else if (kind === 'sinp') { const i = stepIndex(at.step); if (i >= 0) setSinp(i, key, n); }
    else if (kind === 'start') { S.ws.start = n; P.results = []; }
    else if (kind === 'fig') S.figTable = n;
    else if (li) { const i = stepIndex(at.step), prm = at.view === 'tool' ? tState(at.tool).params : i >= 0 ? P.steps[i].params : null; if (prm && prm[li.key] && prm[li.key][li.i]) { prm[li.key][li.i] = { ...prm[li.key][li.i], table: n, col: '' }; if (at.view !== 'tool') stale(i); } }
    if (same) { if (S.view === 'pipeline') refreshFlow(); else render(); } else renderSide();
    toast(got.length > 1 ? `Imported ${got.length} tables. "${n}" is chosen; pick another from the list if you need it.` : `Imported "${n}" (${dims(S.ws.tables[n])}).`);
  }
  // choose a table for an input; column choices made for the earlier table are cleared
  function setInp(toolId, key, v) { const st = tState(toolId); st.inputs[key] = v; for (const p of RT.byId[toolId].params) if ((p.type === 'col' || p.type === 'cols') && (p.of || 'main') === key) delete st.params[p.key]; }
  function setSinp(i, key, v) { const s = P.steps[i]; s.inputs[key] = v; for (const p of stepTool(s).params) if ((p.type === 'col' || p.type === 'cols') && (p.of || 'main') === key) delete s.params[p.key]; stale(i); }

  /* ---------------- tables ---------------- */
  function tableHtml(t, max = 100, newFrom) {
    if (!t) return '<p class="muted">No table.</p>';
    const rows = t.rows.slice(0, max);
    const isNum = t.cols.map((_, j) => rows.length && rows.every((r) => r[j] == null || r[j] === '' || typeof r[j] === 'number'));
    const head = `<tr><th class="idx">#</th>${t.cols.map((c, j) => `<th title="${esc(c)}" class="${newFrom != null && j >= newFrom ? 'new' : ''}">${esc(c)}</th>`).join('')}</tr>`;
    const body = rows.map((r, i) => `<tr><td class="idx">${i + 1}</td>${t.cols.map((_, j) => { const v = RT.str(r[j]); return `<td class="${isNum[j] ? 'n' : ''}" title="${esc(v.length > 40 ? v.slice(0, 500) : '')}">${esc(v.length > 120 ? v.slice(0, 120) + '…' : v)}</td>`; }).join('')}</tr>`).join('');
    return `<div class="rt-tw"><table>${head}${body}</table></div>${t.rows.length > max ? `<p class="muted small" style="margin:6px 0 0">Showing the first ${max} of ${fmtN(t.rows.length)} rows. Saved files hold every row.</p>` : ''}`;
  }

  /* ---------------- forms ---------------- */
  // ctx: { inputs: {main, other} tables, prefix, keys (show setting keys) }
  function colOpts(t, v, allowNone = true) {
    const cols = t ? t.cols : []; let o = allowNone ? `<option value="">(none)</option>` : '';
    for (const c of cols) o += `<option ${String(c) === String(v) ? 'selected' : ''}>${esc(c)}</option>`;
    if (v && t && RT.ci(t, v) < 0) o += `<option selected value="${esc(v)}">${esc(v)} (not in table)</option>`;
    return o;
  }
  function guessFor(p, inputs) { const t = inputs[p.of || 'main']; if (p.type === 'col' && t && p.guess) return RT.guessCol(t.cols, p.guess, p.not) || ''; if (p.type === 'cols' && t && p.guess) return RT.guessCols(t.cols, p.guess, p.not); return p.def; }
  function paramVal(p, params, inputs) { const v = params[p.key]; if (v !== undefined && !(p.type === 'col' && v === '' && params['__set_' + p.key] !== true)) return v; const g = guessFor(p, inputs); return g === undefined ? (p.type === 'cols' || p.type === 'multi' || p.type === 'list' ? [] : '') : JSON.parse(JSON.stringify(g)); }
  const ADVOPEN = {}; // which "Advanced settings" boxes the user opened
  document.addEventListener('toggle', (e) => { const d = e.target && e.target.dataset; if (d && d.adv) ADVOPEN[d.adv] = e.target.open; }, true);
  function formHtml(tool, params, inputs, opt = {}) {
    let h = '', adv = '';
    for (const p of tool.params) {
      const h0 = h; if (p.adv) h = '';
      if (p.hide || (p.ifIn && !inputs[p.ifIn]) || (p.ifNoIn && inputs[p.ifNoIn])) { h = h0; continue; }
      const v = paramVal(p, params, inputs); const t = inputs[p.of || 'main'];
      const id = `f-${opt.prefix || 'x'}-${p.key}`; const key = opt.keys ? `<span class="key">setting key: ${esc(p.key)}</span>` : '';
      const help = p.help ? `<span class="help">${esc(p.help)}</span>` : '';
      const lab = `<b>${esc(p.label)}${p.need ? '' : ''}</b>`;
      const d = `data-p="${p.key}"`;
      if (p.type === 'col') h += `<label class="rt-f" for="${id}">${lab}<select id="${id}" ${d} data-k="col">${colOpts(t, v)}</select>${help}${key}</label>`;
      else if (p.type === 'cols') h += `<div class="rt-f wide">${lab}<div class="rt-picks" ${d} data-k="cols">${(t ? t.cols : []).map((c) => `<label class="rt-pick"><input type="checkbox" value="${esc(c)}" ${(v || []).some((x) => String(x).toLowerCase() === String(c).toLowerCase()) ? 'checked' : ''}>${esc(c)}</label>`).join('') || '<span class="muted small">Choose a table first.</span>'}${tool.strictCols && t ? (v || []).filter((x) => RT.ci(t, x) < 0).map((x) => `<label class="rt-pick"><input type="checkbox" value="${esc(x)}" checked>${esc(x)} (not in this table)</label>`).join('') : ''}</div>${help}${key}</div>`; // tools with strictCols show a saved column that is missing, so it is not dropped silently
      else if (p.type === 'multi') h += `<div class="rt-f wide">${lab}<div class="rt-picks" ${d} data-k="cols">${p.options.map(([val, l]) => `<label class="rt-pick"><input type="checkbox" value="${esc(val)}" ${(v || []).includes(val) ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div>${help}${key}</div>`;
      else if (p.type === 'select') h += `<label class="rt-f" for="${id}">${lab}<select id="${id}" ${d} data-k="text">${p.options.map(([val, l]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${help}${key}</label>`;
      else if (p.type === 'bool') h += `<div class="rt-f"><label class="rt-chk"><input type="checkbox" ${d} data-k="bool" ${v ? 'checked' : ''}>${esc(p.label)}</label>${help}${key}</div>`;
      else if (p.type === 'textarea') h += `<label class="rt-f wide" for="${id}">${lab}<textarea id="${id}" ${d} data-k="text" rows="${p.rows || 4}" spellcheck="false">${esc(v)}</textarea>${help}${key}</label>`;
      else if (p.type === 'list') h += `<div class="rt-f wide">${lab}${help}${key}<div class="rt-list" ${d} data-k="list">${(v || []).map((row, i) => listRowHtml(p, row, i, inputs)).join('')}</div><div><button type="button" class="rt-btn sm" data-listadd="${p.key}">${ic('plus')}Add a row</button></div></div>`;
      else h += `<label class="rt-f" for="${id}">${lab}<input id="${id}" ${d} data-k="${p.type === 'num' ? 'num' : 'text'}" type="${p.type === 'num' ? 'number' : p.type === 'date' ? 'date' : 'text'}" value="${esc(v ?? '')}" ${p.type === 'num' ? 'step="any"' : ''}>${help}${key}</label>`;
      if (p.adv) { adv += h; h = h0; }
    }
    return `<div class="rt-form">${h}</div>${adv ? `<details class="rt-adv" data-adv="${esc(tool.id)}" ${ADVOPEN[tool.id] ? 'open' : ''}><summary>Advanced settings</summary><div class="rt-form">${adv}</div></details>` : ''}`;
  }
  function listRowHtml(p, row, i, inputs) {
    const f = p.fields.map((fd) => {
      const v = row[fd.key] ?? ''; const a = `data-lf="${fd.key}"`;
      let ctl;
      if (fd.type === 'select') ctl = `<select ${a}>${fd.options.map(([val, l]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      else if (fd.type === 'col') ctl = `<select ${a}>${colOpts(inputs.main, v)}</select>`;
      else if (fd.type === 'table') ctl = `<select ${a} data-ltable="1" aria-label="${esc(fd.label)}"><option value="">(choose)</option>${tableNames().map((n) => `<option ${n === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>${importBtn('list')}`;
      else if (fd.type === 'tcol') ctl = `<select ${a}>${colOpts(S.ws.tables[row.table], v)}</select>`;
      else ctl = `<input ${a} type="${fd.type === 'num' ? 'number' : 'text'}" value="${esc(v)}">`;
      return fd.type === 'table' ? `<div class="rt-f"><span>${esc(fd.label)}</span>${ctl}</div>` : `<label class="rt-f"><span>${esc(fd.label)}</span>${ctl}</label>`;
    }).join('');
    return `<div class="rt-li" data-li="${i}">${f}<button type="button" class="rt-ib" data-listdel="${p.key}" data-i="${i}" aria-label="Remove this row">${ic('x')}</button></div>`;
  }
  function readForm(root, tool) {
    const P = {};
    root.querySelectorAll('[data-p]').forEach((el) => {
      const k = el.dataset.p, kind = el.dataset.k;
      if (kind === 'cols') P[k] = [...el.querySelectorAll('input:checked')].map((x) => x.value);
      else if (kind === 'bool') P[k] = el.checked;
      else if (kind === 'num') P[k] = el.value === '' ? '' : +el.value;
      else if (kind === 'list') P[k] = [...el.querySelectorAll('[data-li]')].map((li) => { const o = {}; li.querySelectorAll('[data-lf]').forEach((x) => { o[x.dataset.lf] = x.value; }); return o; });
      else P[k] = el.value;
      if (kind === 'col') P['__set_' + k] = true;
    });
    return P;
  }

  /* ---------------- tool page ---------------- */
  const tState = (id) => S.toolState[id] || (S.toolState[id] = { inputs: {}, params: {} });
  function toolInputs(tool, st) {
    const I = {};
    for (const i of tool.inputs) { let n = st.inputs[i.key]; if (n === undefined) { n = defaultInput(tool, i); st.inputs[i.key] = n; } I[i.key] = n ? S.ws.tables[n] || null : null; }
    return I;
  }
  // which loaded table fits this input best: the one that has the columns the tool looks for. A table is only suggested; the list shows the choice.
  function fits(tool, inp, t) { let s = 0; for (const p of tool.params) if (p.type === 'col' && p.guess && (p.of || 'main') === inp.key && RT.guessCol(t.cols, p.guess, p.not)) s += p.need ? 3 : 1; return s; }
  function defaultInput(tool, inp) {
    const names = tableNames(); if (!names.length || inp.need === false) return '';
    const mainT = inp.key === 'main' ? '' : (S.toolState[tool.id] || { inputs: {} }).inputs.main;
    if (inp.key !== 'main' && tool.id === 'merge') { const o = names.filter((n) => n !== mainT); return o.length === 1 ? o[0] : ''; } // Sheet merger: the second table is chosen for you only when there is one candidate
    const order = [...names].reverse(); if (S.dataSel && S.ws.tables[S.dataSel]) order.unshift(S.dataSel);
    let best = '', bs = -1;
    for (const n of order) { if (n === mainT) continue; const s = fits(tool, inp, S.ws.tables[n]); if (s > bs) { bs = s; best = n; } }
    return best;
  }
  function toolHtml(tool) {
    if (!tool) return '<p>Tool not found.</p>';
    const g = GC[tool.group], st = tState(tool.id), I = toolInputs(tool, st);
    const names = tableNames();
    const inputsH = tool.inputs.length ? `<h3 class="rt-h3" style="margin-top:0">Tables</h3><div class="rt-inputs">${tool.inputs.map((i) => `<div class="rt-f" data-dropto="inp:${i.key}"><b>${esc(i.label)}</b><div class="rt-pickrow"><select data-inp="${i.key}" aria-label="${esc(i.label)}">${i.need === false ? '<option value="">(none)</option>' : names.length ? (st.inputs[i.key] ? '' : '<option value="" selected>(choose a table)</option>') : '<option value="">(import a file)</option>'}${names.map((n) => `<option ${st.inputs[i.key] === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>${importBtn('inp:' + i.key, '', `Import file for ${i.label}`)}</div><span class="help">${I[i.key] ? dims(I[i.key]) : ''}</span></div>`).join('')}</div>${!names.length && tool.inputs.some((i) => i.need !== false) ? `<p class="rt-warnbox">No tables yet. Import an Excel or CSV file above, drop one on the table box, or <button class="rt-btn sm" data-go="data">open Data</button> to import several at once.</p>` : ''}<h3 class="rt-h3">Settings</h3>` : '';
    return `<div class="rt-toolhead"><span class="rt-bigic c-${g.color}">${ic(tool.icon)}</span><div style="flex:1 1 400px"><p class="rt-kick"><span class="dot c-${g.color}"></span>${esc(g.name)}</p><h1 class="rt-h1">${esc(tool.name)}</h1><p class="rt-lede" style="margin:0">${esc(tool.desc)}</p></div>
      ${tool.pipe ? `<button class="rt-btn" data-addstep="${tool.id}">${ic('flow')}Add to pipeline</button>` : ''}</div>
      <div class="rt-card" id="rt-toolform">${inputsH}${formHtml(tool, st.params, I, { prefix: tool.id })}
      <div class="rt-runbar"><button class="rt-btn pri" data-act="runtool">${ic('play')}Run</button><span class="rt-status" id="rt-tstatus"></span></div></div>
      <div id="rt-res"></div>`;
  }
  // Second pass (Dec 2026, "stop, ask, save answer"): when a date column could be read either way the run stops and these
  // buttons ask once per column. The answer goes in RT.dateAnswers, is saved in the pipeline file and named in the run notes.
  function dateAskHtml(ask, where, i) {
    if (!ask || !ask.length) return '';
    return `<div class="rt-dask" style="margin-top:10px">${ask.map((a) => `<div class="rt-row" style="gap:8px;flex-wrap:wrap;margin:6px 0"><span>Dates in <b>${esc(a.name)}</b>, like <b>${esc(a.example)}</b>${a.mixed ? ' (this column also holds dates that fit each order, so some will stay unreadable either way)' : ''}:</span>
      <button class="rt-btn sm" data-act="dateans" data-col="${esc(a.name)}" data-o="dmy" data-where="${where}" data-i="${i == null ? '' : i}">Day first${a.dmy ? ` (${esc(a.dmy)})` : ''}</button>
      <button class="rt-btn sm" data-act="dateans" data-col="${esc(a.name)}" data-o="mdy" data-where="${where}" data-i="${i == null ? '' : i}">Month first${a.mdy ? ` (${esc(a.mdy)})` : ''}</button></div>`).join('')}</div>`;
  }
  function dateAnsHtml() {
    const e = Object.entries(RT.dateAnswers || {}).filter(([, v]) => v === 'dmy' || v === 'mdy');
    if (!e.length) return '';
    return `<span class="small" id="rt-dans" style="margin-left:10px">Your date answers: ${e.map(([k, v]) => `${esc(k)} ${v === 'dmy' ? 'day first' : 'month first'}`).join('; ')} <button class="rt-btn sm" data-act="dateclear">Clear</button></span>`;
  }
  /* ---------- big runs go to the background (bg.js), with a bar that shows the time and a Cancel button ---------- */
  const rowsOf = (ts) => ts.reduce((n, t) => n + (t && t.rows ? t.rows.length : 0), 0);
  const inBg = (n) => window.TalBg && n >= window.TalBg.from && typeof Worker !== 'undefined';
  const usedTables = (o) => { const txt = JSON.stringify(o), T = {}; for (const [k, t] of Object.entries(S.ws.tables)) if (txt.includes(JSON.stringify(k).slice(1, -1))) T[k] = t; return T; };
  function bgBar(label) {
    let el = $('rt-bg'); if (!el) { el = document.createElement('div'); el.id = 'rt-bg'; el.className = 'rt-bgbar'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = `<span class="rt-spin"></span><span id="rt-bgtext"></span><button class="rt-btn sm" data-act="bgcancel">Cancel</button>`;
    const t0 = Date.now(); let step = ''; const tick = () => { const x = $('rt-bgtext'); if (x) x.textContent = `${label}${step} · ${Math.round((Date.now() - t0) / 1000)} s`; }; tick(); const h = setInterval(tick, 500);
    return { step: (x) => { step = x; tick(); }, end: () => { clearInterval(h); el.remove(); } };
  }
  const onToolPage = (id) => S.view === 'tool' && S.tool === id && $('rt-tstatus');
  async function runToolBg(tool, I, st, n) {
    if (window.TalBg.busy()) { toast('A run is still going. Wait for it or cancel it first.'); return true; }
    const bar = bgBar(`${tool.name}: ${fmtN(n)} rows`); $('rt-tstatus').textContent = 'Running in the background. You can keep using TAL.';
    try {
      const out = await window.TalBg.run({ kind: 'tool', tool: tool.id, inputs: I, params: st.params, ws: { tables: usedTables(st.params) } });
      S.toolOut[tool.id] = out;
      if (onToolPage(tool.id)) { $('rt-tstatus').innerHTML = `<span class="rt-okt">Done in ${RT.fmt(out.ms / 1000, 1)} s.</span>`; drawResult($('rt-res'), out, 'tool'); } else toast(`${tool.name} is done. Open the tool to see the result.`);
    } catch (e) {
      if (e && e.fallback) return false;
      if (e && e.cancelled) { if (onToolPage(tool.id)) $('rt-tstatus').textContent = 'Cancelled. Nothing was changed.'; toast('Run cancelled.'); } else if (onToolPage(tool.id)) toolErr(e); else toast(`${tool.name} stopped: ${e.message || e}`);
    } finally { bar.end(); }
    return true;
  }
  function toolErr(e) {
    $('rt-tstatus').innerHTML = `<span class="rt-err">${esc(e.message || String(e))}</span>`;
    if (e.dateAsk) { const box = $('rt-res'); box.innerHTML = `<div class="rt-card"><p class="rt-err" style="margin:0">${esc(e.message)}</p>${dateAskHtml(e.dateAsk, 'tool')}</div>`; }
  }
  function runToolPage(stay, onPage) {
    const tool = RT.byId[S.tool], st = tState(tool.id), form = $('rt-toolform');
    st.params = { ...st.params, ...readForm(form, tool) };
    const I = toolInputs(tool, st); const status = $('rt-tstatus'); const nRows = rowsOf(Object.values(I));
    if (!onPage && inBg(nRows)) { runToolBg(tool, I, st, nRows).then((ok) => { if (!ok && onToolPage(tool.id)) runToolPage(stay, true); }); return; }
    try {
      status.innerHTML = 'Running…';
      const out = RT.runTool(tool, I, st.params, { ws: S.ws });
      S.toolOut[tool.id] = out; status.innerHTML = `<span class="rt-okt">Done in ${out.ms} ms.</span>`;
      drawResult($('rt-res'), out, 'tool'); if (!stay) $('rt-res').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { toolErr(e);
    }
  }


  /* harmonizer: one editable table per column */
  const HOWCLS = { rule: 'ok', typo: 'stale', spelling: 'stale', yours: 'ok', unmatched: 'err', check: 'stale', rare: 'stale' };
  function mapEditHtml(b) {
    const HOW = RT.HARM_HOW || {};
    const top = `<div class="rt-maptop"><p class="small" style="margin:0">Each value below shows what it becomes. Type in any "Becomes" box to change it, or pick from the list; type (blank) to empty it. The results update and your changes are kept with this tool or step.</p>
      <div class="rt-row"><label class="rt-btn sm">${ic('drop')}Load a mapping file<input type="file" accept=".json,.csv,.tsv,.txt" data-mapload="1" hidden></label><button type="button" class="rt-btn sm" data-mapreset="1">${ic('power')}Undo my changes and templates</button></div></div>`;
    return top + b.cols.map((c, bi) => {
      const p = c.profile;
      const facts = [[p.rows, 'rows'], [p.empty, 'empty'], [p.blankCodes, 'missing codes made blank'], [p.notStated, 'not stated'], [p.unmatched, 'with no match']].filter(([v], i) => i === 0 || v).map(([v, l]) => `${fmtN(v)} ${l}`).join(' · ');
      const rows = c.rows.map(([raw, n, to, how, why, miss], ri) => `<tr data-mr="${ri}" data-q="${esc(String(raw).toLowerCase())}" class="${miss ? 'miss' : ''}"><td>${esc(raw)}</td><td class="n">${fmtN(n)}</td><td><input class="rt-mapin" data-mapto="${bi}:${ri}" list="rt-dl-${bi}" value="${esc(miss ? '' : to === '' ? '(blank)' : to)}" placeholder="${miss ? 'No match: type a group' : ''}" aria-label="What ${esc(raw)} becomes"></td><td><span class="rt-badge ${HOWCLS[how] || ''}">${esc(HOW[how] || how)}</span><div class="small muted">${esc(why || '')}</div></td></tr>`).join('');
      return `<details class="rt-map" ${bi < 3 || c.profile.unmatched ? 'open' : ''}><summary><b>${esc(c.col)}</b> <span class="small muted">${esc(c.kindName)} · ${fmtN(p.distinctBefore)} → ${fmtN(p.distinctAfter)} values${p.unmatched ? ` · <span class="rt-err">${fmtN(p.unmatched)} rows with no match</span>` : ''}</span></summary>
        <div class="rt-maphd"><label class="small">Template <select data-maptpl="${bi}">${tplOptions(b, c)}</select></label><span class="small muted">${esc(c.kindWhy || '')}</span></div>
        ${tplEditorHtml(c, bi)}
        <p class="small muted" style="margin:4px 0 8px">${facts}</p>
        <div class="rt-mapcats">${c.counts.map(([k, n]) => `<span class="rt-in-chip${k === '(no match)' ? ' miss' : ''}">${esc(k)} <b>${fmtN(n)}</b></span>`).join('')}</div>
        ${c.rows.length > 8 ? `<input class="rt-mapq" data-mapfilter="${bi}" placeholder="Filter values" aria-label="Filter values in ${esc(c.col)}">` : ''}
        <div class="rt-tw"><table><tr><th>Value as written</th><th>Rows</th><th>Becomes</th><th>How and why</th></tr>${rows}</table></div>
        <datalist id="rt-dl-${bi}">${[...new Set([...c.cats, ...c.counts.map((x) => x[0]).filter((x) => !/^\(/.test(x))])].map((x) => `<option value="${esc(x)}">`).join('')}<option value="(blank)"></datalist>
        ${c.more ? `<p class="small muted">Showing the first 300 of ${fmtN(c.rows.length + c.more)} values. All of them are in the Value map tab.</p>` : ''}</details>`;
    }).join('');
  }

  /* ===== harmonizer, generic flow: pick columns, see groups, edit by tapping ===== */
  const HSEL = {}, HHIST = {}, HREDO = {}, HPICKHINT = { text: '', codes: 'Number codes', numbers: 'Numbers, nothing to group', dates: 'Dates, nothing to group', unique: 'Almost every row is different (IDs or free text)', empty: 'Empty or only missing' };
  const hKeyOf = (b) => b.cols.map((c) => c.col).join('\u0001');
  const hSel = (b) => Math.max(0, Math.min(HSEL[hKeyOf(b)] || 0, b.cols.length - 1));
  const MYREC = 'tal-harm-recipes';
  const myRecs = () => { try { const a = JSON.parse(localStorage.getItem(MYREC) || '[]'); return Array.isArray(a) ? a.filter((x) => x && x.recipe) : []; } catch (x) { return []; } };
  const saveMyRecs = (a) => { try { localStorage.setItem(MYREC, JSON.stringify(a)); return true; } catch (x) { return false; } };
  function hPickHtml(b) {
    const ok = (c) => ['text', 'codes', 'numbers', 'dates'].includes(c.hint);
    const good = b.cols.filter(ok), rest = b.cols.filter((c) => !ok(c));
    const what = (c) => (c.hint === 'text' ? `${fmtN(c.distinct)} entries${c.groups != null && c.groups < c.distinct ? `, about ${fmtN(c.groups)} groups` : ''}${c.multi ? ', several answers per cell' : ''}` : esc(HPICKHINT[c.hint] || ''));
    const row = (c) => `<label class="rt-hpc"><input type="checkbox" data-hpc value="${esc(c.col)}"><span><b>${esc(c.col)}</b><small>${what(c)}${c.empty ? ` · ${fmtN(c.empty)} empty` : ''}</small><small class="muted">${esc(c.examples.join(' · '))}</small></span></label>`;
    return `<div class="rt-hpick"><p style="margin:0 0 4px"><b>Pick the columns to turn into categories.</b></p><p class="small muted" style="margin:0 0 10px">Words, numbers and dates all work. Nothing changes until you pick.</p>
      <div class="rt-hpcs">${good.map(row).join('')}</div>
      ${rest.length ? `<details class="rt-hmorecols"><summary class="small">Other columns (${rest.length})</summary><div class="rt-hpcs">${rest.map(row).join('')}</div></details>` : ''}
      <div class="rt-row" style="margin-top:10px"><button type="button" class="rt-btn pri" data-hpickgo="1">${ic('play')}Start with the chosen columns</button></div></div>`;
  }
  const HSTEP = {};
  const hStepKey = (b, c) => `${hKeyOf(b)}\u0002${c.col}`;
  const hStep = (b, c) => HSTEP[hStepKey(b, c)] || (c.approved ? 3 : 1);
  const HKINDS = [['words', 'Words: sort into categories'], ['multi', 'Several answers in one cell'], ['numbers', 'Numbers: group into ranges'], ['dates', 'Dates: group into periods'], ['keep', 'Leave this column as it is']];
  const hReal = (c) => c.groups.filter((g) => !g.missing && !g.unsorted && !g.multi);
  const hRange = (c, g) => (g.lo == null ? '' : c.kind === 'dates' ? `${RT.iso(g.lo)} to ${RT.iso(g.hi)}` : `lowest ${+g.lo.toFixed(4)}, highest ${+g.hi.toFixed(4)}`);
  function hGroupHtml(g, gi, c) {
    const binned = c.kind === 'numbers' || c.kind === 'dates';
    const vals = g.values.slice(0, 300);
    const chips = binned ? '' : vals.map(([raw, n, how, note], vi) => { const chk = RTHarm.CHECK_HOWS.has(how); return `<button type="button" class="rt-hchip${chk ? ' chk' : ''}" data-hchip="${gi}:${vi}" aria-pressed="false" ${vi >= 24 ? 'hidden' : ''} title="${esc((RT.HARM_GHOW[how] || how) + (note ? `: ${note}` : ''))}">${esc(raw)} <b>${fmtN(n)}</b>${chk ? '<i>?</i>' : ''}</button>`; }).join('');
    const q = (g.name + ' ' + vals.map((v) => v[0]).join(' ')).toLowerCase();
    const head = g.unsorted ? `<div class="rt-hgh"><b class="rt-hpilet">${esc(g.name)}</b><span class="n">${fmtN(g.values.length)} ${g.values.length === 1 ? 'entry' : 'entries'}, ${fmtN(g.n)} ${c.kind === 'multi' ? 'answers' : 'rows'}</span></div>`
      : `<div class="rt-hgh"><input class="rt-hname" data-hgname="${gi}" value="${esc(g.name)}" aria-label="Name of this category"><span class="n">${fmtN(g.n)} rows</span>${g.isNew ? '<span class="rt-badge">new</span>' : ''}</div>`;
    const more = !binned && g.values.length > 24 ? `<button type="button" class="rt-btn sm" data-hmorev="${gi}">Show all ${fmtN(Math.min(g.values.length, 300))}</button>` : '';
    const foot = g.unsorted ? `<div class="rt-hgf">${binned ? `<button type="button" class="rt-btn sm" data-hpilemiss="${gi}">Make them Missing</button>` : `<button type="button" class="rt-btn sm" data-hselall="${gi}">Select all</button><button type="button" class="rt-btn sm" data-hpileother="${gi}">Put all in Other</button><button type="button" class="rt-btn sm" data-hpilenew="${gi}">Each its own category</button>`}</div>`
      : binned || g.multi ? '' : `<div class="rt-hgf">${g.values.length ? `<button type="button" class="rt-btn sm" data-hselall="${gi}">Select all</button>` : ''}${g.values.length > 1 && !g.missing ? `<button type="button" class="rt-btn sm" data-hsplit="${gi}">Split</button>` : ''}</div>`;
    const note = g.unsorted ? `<p class="small" style="margin:4px 0 6px">${binned ? `These stay as written: ${esc(g.values.slice(0, 6).map((v) => v[0]).join(', '))}${g.values.length > 6 ? '…' : ''}` : 'Tap entries, then pick the category they belong to.'}</p>`
      : g.multi ? '<p class="small muted" style="margin:4px 0 0">Rows with more than one answer.</p>'
      : binned ? `<p class="small muted" style="margin:4px 0 0">${esc(hRange(c, g)) || 'No rows yet'}</p>`
      : !g.n && !g.missing ? '<p class="small muted" style="margin:4px 0 0">No rows yet. Move entries here or leave it empty.</p>' : '';
    return `<div class="rt-hgrp${g.missing ? ' miss' : ''}${g.unsorted ? ' pile' : ''}" data-gi="${gi}" data-q="${esc(q)}" ${gi >= 40 ? 'hidden' : ''}>${head}${note}
      ${chips ? `<div class="rt-hchips">${chips}${more}${g.values.length > 300 ? `<span class="small muted">and ${fmtN(g.values.length - 300)} more (see the Change log tab)</span>` : ''}</div>` : ''}
      ${g.empty ? `<p class="small muted" style="margin:6px 0 0">Includes ${fmtN(g.empty)} empty cells.</p>` : ''}${foot}</div>`;
  }
  const HVIEW = {};
  const hView = (b, c) => ((c.kind === 'words' || c.kind === 'multi') && HVIEW[hStepKey(b, c)]) || 'cards';
  const hCoded = (c) => c.output === 'code' || c.output === 'both';
  // categories that get codes, in the order shown
  const hCodeCats = (c) => { const used = c.kind === 'words' || c.kind === 'multi'; return c.groups.map((g, gi) => [g, gi]).filter(([g]) => !g.missing && !g.unsorted && !g.multi && (!used || g.n > 0)); };
  const hStyleOf = (c) => RTHarm.tidyStyle(c.cstyle) || RTHarm.tidyStyle({ style: hCodeCats(c).length === 2 ? '10' : 'num', one: (hCodeCats(c)[1] || [{}])[0].name || '' });
  // the earlier categories, kept when a setting changes
  function hPrevHtml(c) {
    if (!c.prev || !c.prev.recipe) return '';
    const n = c.prev.recipe.groups.filter((g) => !g.missing).length;
    return `<div class="rt-hprev small"><span>Your earlier ${n ? `${fmtN(n)} ${n === 1 ? 'category is' : 'categories are'}` : 'work is'} kept${c.prev.note ? ` (${esc(c.prev.note)})` : ''}.</span><span class="rt-row"><button type="button" class="rt-btn sm" data-hrestore="1">${ic('up')}Bring them back</button><button type="button" class="rt-btn sm" data-hprevdrop="1">Dismiss</button></span></div>`;
  }
  // missing answers: one group, or kept apart by kind, each with its own code
  function hMissHtml(c, withCodes) {
    const MG = c.groups.filter((g) => g.missing); if (!MG.length && !c.missSplit) return '';
    const coded = hCoded(c);
    const sets = [['unknown=9;declined=7;notappl=6;*=8', 'Unknown 9, Declined 7, Not applicable 6, other missing 8'], ['unknown=99;declined=77;notappl=66;*=88', '99, 77, 66, 88'], ['unknown=-9;declined=-7;notappl=-6;*=-8', '-9, -7, -6, -8'], ['*=', 'All blank']];
    const mg = MG[0];
    return `<div class="rt-hmiss"><b class="small">Missing answers</b>
      <label class="small rt-hchk"><input type="checkbox" data-hmsplit ${c.missSplit ? 'checked' : ''}>Keep the kinds apart: Unknown, Declined, Not recorded, Blank</label>
      ${withCodes && coded && !c.missSplit ? `<div class="rt-hsch"><span class="small">Missing becomes</span>${RTHarm.MISS_CODES.map(([v, l]) => `<button type="button" class="rt-btn sm${mg && (mg.ocode || '') === v ? ' on' : ''}" data-hmcode="${esc(v)}">${esc(l)}</button>`).join('')}</div>` : ''}
      ${withCodes && coded && c.missSplit ? `<div class="rt-hsch"><span class="small">Codes for the kinds</span>${sets.map(([v, l]) => `<button type="button" class="rt-btn sm" data-hmset="${esc(v)}">${esc(l)}</button>`).join('')}</div>` : ''}
      ${withCodes && c.output !== 'code' && mg ? `<label class="small">${coded ? 'In the name column, missing is ' : 'Missing is written as '}<select data-hmissout><option value="blank" ${c.missingOut !== 'name' ? 'selected' : ''}>blank cells</option><option value="name" ${c.missingOut === 'name' ? 'selected' : ''}>${c.missSplit ? 'the name of its kind' : `"${esc(mg.name)}"`}</option></select></label>` : ''}
      ${c.missSplit ? `<p class="small muted">${MG.map((g) => `${esc(g.name)} ${fmtN(g.n)}`).join(' · ') || 'No missing rows.'}. Move entries between kinds on the Categories step.</p>` : ''}</div>`;
  }
  // a table of the categories: order, name, code, rows, delete and merge
  function hCatTableHtml(c) {
    const coded = hCoded(c);
    const items = c.groups.map((g, gi) => [g, gi]).filter(([g]) => !g.unsorted && !g.multi);
    const reals = items.filter(([g]) => !g.missing);
    const okMove = (g) => !g.missing && (g.n > 0 || !(c.kind === 'words' || c.kind === 'multi'));
    const pile = c.groups.find((g) => g.unsorted);
    const row = ([g, gi]) => {
      const pos = reals.findIndex(([, i]) => i === gi); const movable = okMove(g);
      const up = movable && reals.slice(0, pos).some(([x]) => okMove(x)), dn = movable && reals.slice(pos + 1).some(([x]) => okMove(x));
      const merge = items.filter(([x, i]) => i !== gi && !!x.missing === !!g.missing).map(([x, i]) => `<option value="${i}">${esc(x.name)}</option>`).join('');
      return `<tr${g.missing ? ' class="miss"' : ''}><td class="rt-hord">${g.missing ? '' : `<button type="button" class="rt-btn sm" data-hup="${gi}" ${up ? '' : 'disabled'} aria-label="Move ${esc(g.name)} up">${ic('up')}</button><button type="button" class="rt-btn sm" data-hdn="${gi}" ${dn ? '' : 'disabled'} aria-label="Move ${esc(g.name)} down">${ic('down')}</button>`}</td>
        <td><input class="rt-hname" data-hgname="${gi}" value="${esc(g.name)}" aria-label="Name of this category">${g.missing ? '<small class="muted">missing</small>' : ''}</td>
        ${coded ? `<td><input class="rt-hgcode" data-hgcode="${gi}" value="${esc(g.ocode || '')}" placeholder="${g.missing ? 'blank' : 'code'}" aria-label="Code for ${esc(g.name)}"></td>` : ''}
        <td class="n">${fmtN(g.n)}</td><td class="n">${fmtN(g.values.length)}</td>
        <td class="rt-hact">${merge ? `<select data-hmerge="${gi}" aria-label="Merge ${esc(g.name)} into"><option value="">Merge into…</option>${merge}</select>` : ''}${g.missing ? '' : `<button type="button" class="rt-btn sm" data-hdel="${gi}" aria-label="Delete ${esc(g.name)}">Delete</button>`}</td></tr>`;
    };
    return `<div class="rt-tw"><table class="rt-t rt-hctab"><thead><tr><th>Order</th><th>Category</th>${coded ? '<th>Code</th>' : ''}<th>Rows</th><th>Entries</th><th></th></tr></thead><tbody>${items.map(row).join('')}</tbody></table></div>
      ${pile && pile.n ? `<p class="small">${fmtN(pile.values.length)} ${pile.values.length === 1 ? 'entry is' : 'entries are'} not sorted yet. <button type="button" class="rt-btn sm" data-hview="entries">Sort them</button></p>` : ''}
      <p class="small muted">Delete sends a category's entries back to be sorted again. Merge moves them into another category.</p>`;
  }
  // every entry with a category picker
  function hEntriesHtml(c) {
    const targets = c.groups.map((g, gi) => [g, gi]).filter(([g]) => !g.unsorted && !g.multi);
    const opts = (gi) => targets.map(([g, i]) => `<option value="${i}" ${i === gi ? 'selected' : ''}>${esc(g.missing ? `${g.name} (missing)` : g.name)}</option>`).join('');
    const rows = [];
    c.groups.forEach((g, gi) => { if (g.multi) return; g.values.forEach(([raw, n, how, note], vi) => rows.push({ raw, n, how, note, gi, vi, g })); });
    const total = rows.length; if (rows.length > 3000) { rows.sort((a, b) => b.n - a.n); rows.length = 3000; }
    const kindOf = (r) => (r.g.unsorted ? 'pile' : r.g.missing ? 'miss' : RTHarm.CHECK_HOWS.has(r.how) ? 'guess' : 'ok');
    const counts = { pile: 0, guess: 0, miss: 0 }; for (const r of rows) { const k = kindOf(r); if (counts[k] != null) counts[k]++; }
    const def = counts.pile ? 'pile' : counts.guess ? 'guess' : 'all';
    const LIM = 400;
    const tr = (r, k) => { const kd = kindOf(r); const show = (def === 'all' || def === kd) && k < LIM; return `<tr data-ek="${kd}" data-q="${esc(String(r.raw).toLowerCase())}" ${show ? '' : 'hidden'}><td>${esc(r.raw)}${kd === 'guess' ? ' <i class="rt-hq">?</i>' : ''}</td><td class="n">${fmtN(r.n)}</td>
      <td><select data-hpickto="${r.gi}:${r.vi}" aria-label="Category for ${esc(r.raw)}">${r.g.unsorted ? '<option value="" selected>Not sorted yet</option>' : ''}${opts(r.gi)}<option value="new">A new category of its own</option></select></td><td class="small muted">${esc(RT.HARM_GHOW[r.how] || r.how)}${r.note ? `<br>${esc(r.note)}` : ''}${kd === 'guess' ? ` <button type="button" class="rt-btn sm" data-hconfirm="${r.gi}:${r.vi}">Confirm</button>` : ''}</td></tr>`; };
    let k = 0; const body = rows.map((r) => { const kd = kindOf(r); const h = tr(r, (def === 'all' || def === kd) ? k : LIM); if (def === 'all' || def === kd) k++; return h; }).join('');
    return `<div class="rt-hset rt-hefil"><label class="small">Show <select data-hefilter><option value="all" ${def === 'all' ? 'selected' : ''}>All ${fmtN(rows.length)} entries</option><option value="pile" ${def === 'pile' ? 'selected' : ''}>Not sorted yet (${fmtN(counts.pile)})</option><option value="guess" ${def === 'guess' ? 'selected' : ''}>Suggestions to confirm (${fmtN(counts.guess)})</option><option value="miss">Missing (${fmtN(counts.miss)})</option></select></label>
      <input class="rt-mapq" data-hefind="1" placeholder="Find an entry" aria-label="Find an entry"></div>
      <div class="rt-tw"><table class="rt-t rt-hetab"><thead><tr><th>Entry</th><th>Rows</th><th>Category</th><th>How it matched</th></tr></thead><tbody>${body}</tbody></table></div>
      <p class="small muted" data-hemore-note>${rows.length > LIM ? `The first ${LIM} that match are shown. Type to find others.` : ''}${total > rows.length ? ` This table holds the ${fmtN(rows.length)} most common of ${fmtN(total)} entries; use the Cards view for the rest.` : ''}</p>`;
  }
  // the code style panel: numbers with a start and a step, 1 and 0, letters, or your own
  function hStyleHtml(c) {
    const cats = hCodeCats(c); if (!cats.length) return '';
    const cs = hStyleOf(c); const names = cats.map(([g]) => g.name);
    const sc = RTHarm.styleCodes(names, cs);
    const preview = cs.style === 'own' ? 'Type each code in the list below.' : names.map((n, i) => `${esc(n)} = <b>${esc(sc.codes[i])}</b>`).join(', ');
    return `<div class="rt-hstyle"><div class="rt-row"><label class="small">Code style <select data-hcs="style"><option value="num" ${cs.style === 'num' ? 'selected' : ''}>Numbers</option>${names.length === 2 ? `<option value="10" ${cs.style === '10' ? 'selected' : ''}>1 and 0</option>` : ''}<option value="abc" ${cs.style === 'abc' ? 'selected' : ''}>Letters</option><option value="own" ${cs.style === 'own' ? 'selected' : ''}>My own codes</option></select></label>
      ${cs.style === 'num' ? `<label class="small">Start at <input class="rt-hnum" data-hcs="start" value="${esc(cs.start)}" inputmode="decimal"></label><label class="small">Step <input class="rt-hnum" data-hcs="step" value="${esc(cs.step)}" inputmode="decimal"></label>` : ''}
      ${cs.style === '10' ? `<label class="small">This one is 1 <select data-hcs="one">${names.map((n) => `<option value="${esc(n)}" ${n.toLowerCase() === cs.one.toLowerCase() ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
      ${cs.style === 'abc' ? `<label class="small">Use <select data-hcs="letters"><option value="first" ${cs.letters === 'first' ? 'selected' : ''}>The first letter</option><option value="firstn" ${cs.letters === 'firstn' ? 'selected' : ''}>The first letters</option><option value="seq" ${cs.letters === 'seq' ? 'selected' : ''}>A, B, C in order</option></select></label>${cs.letters === 'firstn' ? `<label class="small">How many <input class="rt-hnum" data-hcs="n" value="${esc(cs.n)}" inputmode="numeric"></label>` : ''}` : ''}</div>
      <p class="small" data-hcsprev>${preview}</p>
      <p class="small rt-hwarn" data-hcsclash ${sc.clash.length ? '' : 'hidden'}>Two categories would get ${esc(sc.clash.join(', '))}. Pick more letters or type your own codes.</p>
      ${cs.style === 'own' ? '' : `<button type="button" class="rt-btn sm pri" data-hcsapply="1">${ic('check')}Use these codes</button>`}</div>`;
  }
  function hCatsHtml(b, c) {
    if (c.kind === 'keep') return `<p class="small">This column is left as it is. Pick another way to read it above to change it.</p>${c.typeAdvice && c.typeAdvice.why ? `<p class="small rt-hadvice"><b>TAL's advice:</b> ${esc(c.typeAdvice.why)}</p>` : ''}`;
    const real = hReal(c), mg = c.groups.find((g) => g.missing);
    let top = '';
    if (c.kind === 'numbers') {
      top = `<div class="rt-hset"><label class="small rt-f">Ranges start at<input data-hcuts value="${esc((c.cuts || []).join(', '))}" placeholder="For example 18, 40, 65" inputmode="decimal"></label>
        <div class="rt-row">${RTHarm.BIN_PRESETS.map(([id, l]) => `<button type="button" class="rt-btn sm${c.binPreset === id && c.binsAuto ? ' on' : ''}" data-hbin="${id}">${esc(l)}</button>`).join('')}</div>
        <p class="small muted">${c.range ? `Values run from ${+c.range[0].toFixed(4)} to ${+c.range[1].toFixed(4)}. ` : ''}${c.binsAuto ? 'TAL suggested these ranges. Type your own numbers to change them.' : 'Each range starts at a number you typed.'}</p></div>`;
    } else if (c.kind === 'dates') {
      top = `<div class="rt-hset"><label class="small">Group by <select data-hperiod>${RTHarm.PERIODS.map(([v, l]) => `<option value="${v}" ${c.period === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label class="small rt-f">Dates that start a new period<input data-hdcuts value="${esc((c.dcuts || []).join(', '))}" placeholder="YYYY-MM-DD, separated by commas"></label></div>`;
    } else {
      const libs = c.libs || [];
      const autoLbl = c.src === 'auto' ? (c.srcAuto ? `Suggested by TAL: ${c.listName}` : 'Suggested by TAL: spelling groups') : 'Suggested by TAL';
      top = `<div class="rt-hset"><label class="small">Categories from <select data-hsrc><option value="auto" ${c.src === 'auto' ? 'selected' : ''}>${esc(autoLbl)}</option><option value="groups" ${c.src === 'groups' ? 'selected' : ''}>Group the spellings</option>
        <optgroup label="Ready-made lists">${libs.map(([id, n]) => `<option value="${esc(id)}" ${c.src === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup><option value="mine" ${c.src === 'mine' ? 'selected' : ''}>My own categories</option></select></label>
        ${c.srcUsed === 'mine' && !real.length ? '<p class="small"><b>Type your categories.</b> TAL then sorts every entry into one of them.</p>' : ''}
        <div class="rt-hadd"><input data-hcatadd placeholder="${c.srcUsed === 'mine' && !real.length ? 'For example Never, Former, Current' : 'Add categories, separated by commas'}" aria-label="New categories"><button type="button" class="rt-btn sm" data-hcataddgo="1">${ic('plus')}Add</button></div>
        ${c.kind === 'multi' ? `<div class="rt-hseps"><span class="small">Answers are split at</span>${RTHarm.SEP_CHOICES.map(([v, l]) => `<label class="small"><input type="checkbox" data-hsep value="${esc(v)}" ${(c.seps || []).includes(v) ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div>
          <label class="small">A row with more than one answer becomes <select data-hmultiout><option value="label" ${c.multiOut !== 'list' ? 'selected' : ''}>One category: ${esc(c.multiTarget || c.multiLabel || 'More than one')}</option><option value="list" ${c.multiOut === 'list' ? 'selected' : ''}>All its categories, listed</option></select></label>
          <p class="small muted">${fmtN(c.multiN || 0)} rows have more than one answer.</p>` : ''}
        <label class="small rt-hchk"><input type="checkbox" data-hordered ${c.ordered ? 'checked' : ''}>These categories have an order (like mild, moderate, severe)</label></div>`;
    }
    const codes = c.codes ? `<div class="rt-hcodes"><b>This column uses number codes.</b><p class="small" style="margin:2px 0 8px">Type what each code means, for example 1 = Yes. TAL never guesses codes.</p>${c.codes.map(([k, n, label]) => `<label class="rt-hcode"><span><b>${esc(k)}</b> <small class="muted">${fmtN(n)} rows</small></span><input data-hcode="${esc(k)}" value="${esc(label !== k ? label : '')}" placeholder="What ${esc(k)} means" aria-label="What code ${esc(k)} means"></label>`).join('')}</div>` : '';
    const warn = c.unsure ? `<div class="rt-hwarn small"><span>${fmtN(c.unsure)} marked <b>?</b> ${c.unsure === 1 ? 'is a suggestion' : 'are suggestions'} and ${c.unsure === 1 ? 'needs' : 'need'} your confirmation. Tap to move any that are wrong.</span><button type="button" class="rt-btn sm" data-hok="1">Confirm all</button></div>` : '';
    const moveOpts = c.groups.map((g, gi) => (g.unsorted || g.multi ? '' : `<option value="${gi}">${esc(g.missing ? `${g.name} (missing)` : g.name)}</option>`)).join('') + '<option value="new">A new category of its own</option>' + (mg ? '' : '<option value="miss">Missing</option>');
    const view = hView(b, c);
    const views = c.kind === 'words' || c.kind === 'multi' ? `<div class="rt-hview" role="tablist">${[['cards', 'Cards'], ['cats', 'Category table'], ['entries', 'All entries']].map(([v, l]) => `<button type="button" role="tab" data-hview="${v}" aria-selected="${view === v}">${l}</button>`).join('')}</div>` : '';
    if (view !== 'cards') return `${hPrevHtml(c)}${top}${codes}${warn}${views}${view === 'cats' ? hCatTableHtml(c) : hEntriesHtml(c)}${hMissHtml(c, false)}`;
    return `${hPrevHtml(c)}${top}${codes}${warn}${views}
      ${c.groups.length > 8 ? `<input class="rt-mapq" data-hfilter="1" placeholder="Find an entry or category" aria-label="Find an entry or category">` : ''}
      <div class="rt-hgrps">${c.groups.map((g, gi) => hGroupHtml(g, gi, c)).join('')}</div>
      ${c.groups.length > 40 ? `<div class="rt-row"><button type="button" class="rt-btn sm" data-hmoreg="1">Show all ${fmtN(c.groups.length)}</button></div>` : ''}
      <div class="rt-hmove" hidden><span class="small" data-hmovelbl></span><select data-hmoveto aria-label="Move the chosen entries to"><option value="">Move to…</option>${moveOpts}</select><button type="button" class="rt-btn sm" data-hmovecancel="1">Cancel</button></div>
      ${hMissHtml(c, false)}
      <details class="rt-hhelp small muted"><summary>How to edit</summary>Tap entries, then choose where they go. Type in a name to rename it. Give two categories the same name to merge them. The Category table lets you delete, merge and reorder; All entries lets you pick a category for each entry.</details>`;
  }
  function hCodesHtml(b, c) {
    const real = hReal(c), coded = c.output === 'code' || c.output === 'both';
    const binned = c.kind === 'numbers' || c.kind === 'dates';
    const items = c.groups.map((g, gi) => [g, gi]).filter(([g]) => !g.unsorted && (g.n || (binned && !g.missing)));
    const first = items.findIndex(([g]) => !g.missing && !g.multi), lastI = items.length - 1 - [...items].reverse().findIndex(([g]) => !g.missing && !g.multi);
    const dupSet = new Set(c.dup || []);
    const row = ([g, gi], k) => `<div class="rt-hcrow${g.missing ? ' miss' : ''}${coded && g.ocode !== '' && dupSet.has(String(g.ocode)) ? ' dup' : ''}">${coded ? `<input class="rt-hgcode" data-hgcode="${gi}" value="${esc(g.ocode || '')}" placeholder="${g.missing ? 'blank' : g.code ? esc(g.values[0][0]) : 'code'}" aria-label="Code for ${esc(g.name)}">` : ''}
      <span class="rt-hcn"><b>${esc(g.name)}</b><small class="muted">${fmtN(g.n)} rows${g.missing ? ', missing' : ''}</small></span>
      ${!g.missing && !g.multi && (c.kind === 'words' || c.kind === 'multi') ? `<span class="rt-hord"><button type="button" class="rt-btn sm" data-hup="${gi}" ${k > first ? '' : 'disabled'} aria-label="Move ${esc(g.name)} up">${ic('up')}</button><button type="button" class="rt-btn sm" data-hdn="${gi}" ${k < lastI ? '' : 'disabled'} aria-label="Move ${esc(g.name)} down">${ic('down')}</button></span>` : ''}</div>`;
    const mg = c.groups.find((g) => g.missing);
    return `<div class="rt-hset"><label class="small">Write the result as <select data-hout><option value="name" ${c.output === 'name' ? 'selected' : ''}>Names only (Female, Male)</option><option value="code" ${c.output === 'code' ? 'selected' : ''}>Codes only (1/0, F/M, 0 to 6)</option><option value="both" ${c.output === 'both' ? 'selected' : ''}>Names, plus a code column</option><option value="dummies" ${c.output === 'dummies' ? 'selected' : ''}>A 0/1 column for each category</option></select></label>
      ${coded ? hStyleHtml(c) : ''}
      ${coded && c.schemes && c.schemes.length ? `<div class="rt-hsch"><span class="small">Quick picks</span>${c.schemes.map((s, i) => `<button type="button" class="rt-btn sm" data-hscheme="${i}">${esc(s.label)}</button>`).join('')}</div>` : ''}
      ${c.output === 'dummies' ? `<label class="small">Leave out as the reference <select data-href><option value="">None: keep every category</option>${real.map((g) => `<option value="${esc(g.name)}" ${c.ref === g.name ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label><p class="small muted">Each category gets its own column with 1 or 0. Missing rows stay blank.</p>` : ''}
      ${hMissHtml(c, true)}</div>
      ${c.noCode ? `<p class="small rt-hwarn">${fmtN(c.noCode)} ${c.noCode === 1 ? 'category has' : 'categories have'} no code yet, so the name is written there.</p>` : ''}
      ${c.dup && c.dup.length ? `<p class="small rt-hwarn">Two categories share the code ${esc(c.dup.join(', '))}. Give each its own code before you approve.</p>` : ''}
      <div class="rt-hclist">${items.map(row).join('')}</div>
      <div class="rt-row"><span class="small muted">Sort the categories</span><button type="button" class="rt-btn sm" data-hsort="rows">Most rows first</button><button type="button" class="rt-btn sm" data-hsort="az">A to Z</button></div>
      <p class="small muted">Use the arrows to set the order. Number and letter codes follow it. Type in any box to change one code.</p>`;
  }
  const HSTATE = { current: ['ok', 'Approved and applied', 'This exact mapping is approved for this table and the result is written.'], none: ['', 'Not approved', 'Nothing is written to this column until you approve it.'],
    legacy: ['warn', 'Approved in an earlier version of TAL', 'Approvals are now tied to the exact mapping and table. Look it over and approve again. The column is unchanged until then.'],
    edited: ['warn', 'Changed since approval', 'The column is unchanged until you approve the new version.'], otherdata: ['warn', 'Approved on other data', 'This mapping was approved on a different table. The column is unchanged until you approve it here.'],
    changed: ['warn', 'Result changed since approval', 'The same recipe now gives a different result. The column is unchanged until you approve again.'], invalid: ['bad', 'Fails validation', 'The column is unchanged.'], failed: ['bad', 'Integrity check failed', 'Nothing was written.'] };
  function hValHtml(c) {
    const v = c.validation; if (!v) return '';
    const li = (x, cls) => `<li class="${cls}">${esc(x.msg)}</li>`;
    return `<div class="rt-hval">${v.errors.length ? `<b class="small">Blocking errors (${fmtN(v.errors.length)})</b><ul class="rt-hchecks small">${v.errors.map((x) => li(x, 'bad')).join('')}</ul>` : '<p class="small good">No blocking errors.</p>'}
      ${v.warnings.length ? `<b class="small">Warnings (${fmtN(v.warnings.length)})</b><ul class="rt-hchecks small">${v.warnings.map((x) => li(x, 'warn')).join('')}</ul>` : ''}
      <details class="small"><summary>Checks that passed (${fmtN(v.passed.length)})</summary><ul class="rt-hchecks small">${v.passed.map((x) => li(x, 'good')).join('')}</ul></details></div>`;
  }
  function hPolicyHtml(c) {
    const pile = c.groups.find((g) => g.unsorted && g.n);
    const multi = c.kind === 'multi';
    if (!pile && !multi && c.pileRule === 'block') return '';
    return `<div class="rt-hset rt-hpolicy"><b class="small">Decisions</b>
      <label class="small">Entries not sorted into a category <select data-hpile><option value="block" ${c.pileRule === 'block' ? 'selected' : ''}>Must be sorted before approval</option><option value="blank" ${c.pileRule === 'blank' ? 'selected' : ''}>Leave those rows blank (give a reason)</option><option value="separate" ${c.pileRule === 'separate' ? 'selected' : ''}>Leave blank and keep the text in a separate column</option></select></label>
      ${c.pileRule === 'blank' || c.pileRule === 'separate' ? `<label class="small rt-f">Reason<input data-hpilewhy value="${esc(c.pileWhy || '')}" placeholder="For example: free text that cannot be classified"></label>` : ''}
      ${multi ? `<label class="small">A row with a known answer and an unsorted one <select data-hpartial><option value="cell" ${c.multiPartial !== 'known' ? 'selected' : ''}>Counts as not sorted</option><option value="known" ${c.multiPartial === 'known' ? 'selected' : ''}>Uses the known answers; the rest is listed</option></select></label><p class="small muted">${fmtN(c.partialCells || 0)} ${c.partialCells === 1 ? 'row has' : 'rows have'} both.</p>` : ''}</div>`;
  }
  function hReviewHtml(b, c) {
    const coded = c.output === 'code' || c.output === 'both';
    const items = c.groups.filter((g) => !g.unsorted && (g.n || !g.missing));
    const ex = (g) => (c.kind === 'numbers' || c.kind === 'dates' ? hRange(c, g) : g.values.slice(0, 3).map((v) => v[0]).join(', ') + (g.values.length > 3 ? ` and ${fmtN(g.values.length - 3)} more` : ''));
    const others = (c.allCols || []).filter((x) => x !== c.col);
    const OUT = { name: 'names', code: 'codes', both: 'names plus a code column', dummies: 'a 0/1 column for each category' };
    const saved = myRecs();
    const st = HSTATE[c.state] || ['', c.state, ''];
    const errs = c.validation ? c.validation.errors.length : 0;
    const pv = c.preview || { rows: c.total, sorted: 0, missing: 0, pile: 0 };
    const quick = [];
    if (c.unsure) quick.push(`<button type="button" class="rt-btn sm" data-hok="1">Confirm all ${fmtN(c.unsure)} suggestions</button><button type="button" class="rt-btn sm" data-hstep="1">Look at them</button>`);
    if (c.unsortedEntries) quick.push(`<button type="button" class="rt-btn sm" data-hstep="1">Sort the ${fmtN(c.unsortedEntries)} not sorted</button>`);
    if (c.validation && c.validation.errors.some((e) => e.id === 'nocode' || e.id === 'dupcode' || e.id === 'mixed')) quick.push('<button type="button" class="rt-btn sm" data-hstep="2">Fix the codes</button>');
    const approve = c.state === 'current' ? `<span class="rt-badge ok">${ic('check')}Approved</span><button type="button" class="rt-btn sm" data-hunapprove="1">Remove approval</button>`
      : `<button type="button" class="rt-btn pri" data-happrove="1" ${c.proposal ? '' : 'disabled'}>${ic('check')}Approve this version</button>${c.proposal ? '' : `<span class="small muted">${errs ? `Fix ${errs === 1 ? 'the blocking error' : `the ${fmtN(errs)} blocking errors`} first.` : ''}</span>`}`;
    return `<div class="rt-hstate ${st[0]}"><b>${esc(st[1])}</b><span class="small">${esc(c.why && c.state !== 'none' && c.state !== 'current' ? c.why : st[2])}</span>${c.version ? `<span class="small muted">Mapping version ${esc(c.version)}${c.approvedAt ? `, approved ${esc(c.approvedAt.slice(0, 16).replace('T', ' '))} UTC` : ''}</span>` : ''}</div>
      <p class="small">Preview: of ${fmtN(pv.rows)} rows, ${fmtN(pv.sorted)} go into a category, ${fmtN(pv.missing)} are missing and ${fmtN(pv.pile)} are not sorted. This column will be written as <b>${esc(OUT[c.output] || 'names')}</b>${c.state === 'current' ? '' : ' once approved'}.</p>
      <div class="rt-tw"><table class="rt-t rt-hrev"><thead><tr>${coded ? '<th>Code</th>' : ''}<th>Category</th><th>Rows</th><th>%</th><th>Entries</th></tr></thead><tbody>${items.map((g) => `<tr${g.missing ? ' class="miss"' : ''}>${coded ? `<td><b>${esc(g.ocode !== '' ? g.ocode : g.missing ? '(blank)' : g.code ? g.values[0][0] : '-')}</b></td>` : ''}<td>${esc(g.name)}${g.missing ? ' <small class="muted">missing</small>' : ''}</td><td>${fmtN(g.n)}</td><td>${c.total ? RT.round((g.n / c.total) * 100, 1) : 0}</td><td class="small">${esc(ex(g))}</td></tr>`).join('')}</tbody></table></div>
      ${hPolicyHtml(c)}
      ${hValHtml(c)}
      ${quick.length ? `<div class="rt-row">${quick.join('')}</div>` : ''}
      <div class="rt-row rt-happr">${approve}</div>
      <p class="small muted">Approving records this exact version for this table. TAL then writes the result; the original table is never changed. Any later edit, a different table or a new setting needs a new approval.</p>
      ${others.length ? `<details class="rt-hcopy"><summary class="small">Use these categories and codes for other columns</summary><div class="rt-hpcs">${others.map((x) => `<label class="rt-hpc"><input type="checkbox" data-hcopy value="${esc(x)}"><span><b>${esc(x)}</b></span></label>`).join('')}</div><div class="rt-row"><button type="button" class="rt-btn sm" data-hcopygo="1">${ic('copy')}Use for the ticked columns</button></div><p class="small muted">Each column needs its own approval.</p></details>` : ''}
      ${hHistHtml(c)}
      <div class="rt-hrec"><div class="rt-hrech"><b class="small">Recipe</b><details class="rt-hinfo"><summary aria-label="About recipes">i</summary><p class="small muted">A recipe holds your categories, the entries in each, the codes, the order, the approval and earlier versions, so the next export is done the same way. It holds values from this table: check that none identifies a person before sharing it.</p></details></div>
        <div class="rt-row"><button type="button" class="rt-btn sm" data-hsavefile="1">${ic('save')}Save file</button><button type="button" class="rt-btn sm" data-hkeep="1">${ic('lock')}Keep in browser</button>
        <label class="rt-btn sm">${ic('upload')}Load file<input type="file" accept=".json,.csv,.tsv,.txt" data-hload="1" hidden></label>
        ${saved.length ? `<select class="rt-hsaved" data-husesaved aria-label="Use a kept recipe"><option value="">Use a kept recipe…</option>${saved.map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join('')}</select>` : ''}</div></div>`;
  }
  // earlier versions of this column's recipe: inspectable, and the last few can be brought back
  function hHistHtml(c) {
    const h = (c.history || []).slice().reverse(); if (!h.length) return '';
    return `<details class="rt-hhist"><summary class="small">Earlier versions (${fmtN(h.length)})</summary><ul class="small">${h.map((x, k) => `<li>Version ${fmtN(x.rev)}${x.approved ? ' (approved)' : ''}: ${esc(x.note || '')} <span class="muted">${esc((x.at || '').slice(0, 16).replace('T', ' '))} · ${esc(x.version || '')}</span>${x.recipe ? ` <button type="button" class="rt-btn sm" data-hver="${h.length - 1 - k}">Bring back</button>` : ''}</li>`).join('')}</ul></details>`;
  }
  function hGroupsHtml(b) {
    const si = hSel(b), c = b.cols[si], st = hStep(b, c);
    const tabs = b.cols.length > 1 ? `<div class="rt-htabs" role="tablist">${b.cols.map((x, i) => `<button type="button" role="tab" data-hsel="${i}" aria-selected="${i === si}">${esc(x.col)}${x.state === 'current' ? ` ${ic('check')}` : x.unsortedEntries || x.unsure || (x.validation && x.validation.errors.length) ? ' <i>?</i>' : ''}</button>`).join('')}</div>` : '';
    const real = hReal(c), mg = c.groups.find((g) => g.missing);
    const KW = { numbers: 'ranges', dates: 'periods' }[c.kind] || 'categories';
    const sum = c.kind === 'keep' ? 'Left as it is' : `${fmtN(c.distinct)} entries → ${fmtN(real.length)} ${KW}${c.unsortedEntries ? `, ${fmtN(c.unsortedEntries)} not sorted` : ''}${mg ? `, Missing ${fmtN(mg.n)}` : ''}`;
    const STEPS = [[1, 'Categories'], [2, 'Codes'], [3, 'Review']];
    const body = st === 1 ? hCatsHtml(b, c) : st === 2 ? hCodesHtml(b, c) : hReviewHtml(b, c);
    const nav = `<div class="rt-row rt-hfoot">${st > 1 ? `<button type="button" class="rt-btn sm" data-hstep="${st - 1}">Back</button>` : ''}<button type="button" class="rt-btn sm" data-hundo="1">${ic('up')}Undo</button><button type="button" class="rt-btn sm" data-hredo="1">${ic('down')}Redo</button><button type="button" class="rt-btn sm" data-hreset="1">${ic('power')}Start over</button><span class="rt-sp"></span>${st < 3 && c.kind !== 'keep' ? `<button type="button" class="rt-btn pri sm" data-hstep="${st + 1}">Next: ${st === 1 ? 'codes' : 'review'}</button>` : ''}</div>`;
    return `<div class="rt-hg">${tabs}<div class="rt-hcard">
      <div class="rt-hhead">${b.cols.length > 1 ? `<span class="small muted">Column ${si + 1} of ${b.cols.length}</span>` : ''}<h3 class="rt-h3" style="margin:2px 0">${esc(c.col)}</h3><p class="small muted" style="margin:0">${sum} · ${fmtN(c.total)} rows</p></div>
      <div class="rt-hkind"><label class="small">Read as <select data-hkind>${HKINDS.map(([v, l]) => `<option value="${v}" ${c.kind === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${c.kindSet ? '' : '<span class="small muted">TAL\'s guess</span>'}</div>
      ${c.kind === 'keep' ? '' : `<div class="rt-hsteps" role="tablist">${STEPS.map(([n, l]) => `<button type="button" role="tab" data-hstep="${n}" aria-selected="${st === n}"><span>${n}</span>${l}</button>`).join('')}</div>`}
      <div class="rt-hbody">${body}</div>${nav}
      ${b.cols.length > 1 ? `<div class="rt-row rt-hnav"><button type="button" class="rt-btn" data-hnav="-1" ${si ? '' : 'disabled'}>Previous column</button><span class="rt-sp"></span><button type="button" class="rt-btn" data-hnav="1" ${si < b.cols.length - 1 ? '' : 'disabled'}>Next column</button></div>` : ''}
      </div></div>`;
  }
  const hHistKey = (box) => (box.dataset.where === 'tool' ? `tool:${S.tool}` : `step:${P.sel}`);
  function hRedraw(box, focusTop) { drawResult(box, box._out, box.dataset.where, box._title); if (focusTop) { const el = box.querySelector('.rt-hg'); if (el) el.scrollIntoView({ block: 'start' }); } }
  // settings saved before Dec 15: the first edit or approval saves the migrated recipes and a record of the migration in the step.
  // Every earlier setting is kept in the step as it was, and a copy of the whole original step is kept in the record.
  function migSeed(box, tg) {
    const m = box && box._out && box._out.migration;
    if (!tg || tg.params.recipes || !m || !m.recipes || !Object.keys(m.recipes).length) return;
    const original = {}; for (const [k, v] of Object.entries(tg.params)) if (k !== 'recipes' && k !== 'migration') original[k] = JSON.parse(JSON.stringify(v === undefined ? null : v));
    tg.params.migration = { ...JSON.parse(JSON.stringify(m.record)), at: new Date().toISOString(), original };
    tg.params.recipes = JSON.parse(JSON.stringify(m.recipes));
    const cols = Array.isArray(tg.params.cols) ? tg.params.cols.slice() : [];
    for (const c of Object.keys(m.recipes)) if (!cols.some((x) => String(x).toLowerCase() === c.toLowerCase())) cols.push(c);
    tg.params.cols = cols;
  }
  function hEdit(el, fn, msg, keepAppr) {
    const box = el.closest('#rt-res,#rt-pres'); const tg = mapTarget(box);
    if (!tg) { toast('Open this step in the pipeline to change it.'); return; }
    migSeed(box, tg);
    const b = box._out.report.find((x) => x.type === 'groups'); if (!b) return;
    const c = b.cols[hSel(b)];
    const before = JSON.stringify(tg.params.recipes || null);
    const recipes = { ...(tg.params.recipes || {}) };
    const cur = recipes[c.col] ? RTHarm.tidyRecipe(recipes[c.col]) : null;
    const r = fn({ c, b, cur, full: (o) => RTHarm.recipeFrom(c, o), recipes, params: tg.params });
    if (r === false) return;
    // an edit never carries an approval forward: the old record stays only so the engine can report "changed since approval" (its mapping version no longer matches)
    if (r && typeof r === 'object' && !keepAppr) r.approved = false;
    if (r === null) delete recipes[c.col];
    else if (r !== undefined) recipes[c.col] = RTHarm.tidyRecipe(keepAppr ? r : RTHarmCore.recordEdit(cur, RTHarm.tidyRecipe(r), msg || 'Edited', { col: c.col, fuzzy: tg.params.fuzzy, num9: !!tg.params.num9 }));
    tg.params.recipes = Object.keys(recipes).length ? recipes : null;
    const hk = hHistKey(box); (HHIST[hk] = HHIST[hk] || []).push(before); if (HHIST[hk].length > 40) HHIST[hk].shift(); HREDO[hk] = [];
    const y = window.scrollY; tg.rerun(); window.scrollTo(0, y);
    if (msg) toast(msg);
  }
  function hSetCols(box, cols) {
    if (box.dataset.where === 'tool') { const st = tState(S.tool); st.params = { ...st.params, ...readForm($('rt-toolform'), RT.byId[S.tool]), cols }; render(); runToolPage(true); return; }
    if (box.dataset.where === 'step') { saveStepForm(); const i = stepIndex(P.sel); if (i < 0) return; P.steps[i].params.cols = cols; stale(i); refreshFlow(); runPipe(i); return; }
    toast('Open this step in the pipeline to change it.');
  }
  const hPressed = (card) => [...card.querySelectorAll('.rt-hchip[aria-pressed=true]')].map((x) => x.dataset.hchip.split(':').map(Number));
  function hMoveBar(card) {
    const sel = hPressed(card); const bar = card.querySelector('.rt-hmove'); if (!bar) return;
    bar.hidden = !sel.length;
    if (sel.length) { const box = card.closest('#rt-res,#rt-pres'); const b = box._out.report.find((x) => x.type === 'groups'); const c = b.cols[hSel(b)]; const n = sel.reduce((a, [gi, vi]) => a + c.groups[gi].values[vi][1], 0); bar.querySelector('[data-hmovelbl]').textContent = `${sel.length} ${sel.length === 1 ? 'entry' : 'entries'} (${fmtN(n)} rows)`; }
  }
  // move spellings between groups of a recipe
  function hMove(R, c, sel, target) {
    const raws = sel.map(([gi, vi]) => c.groups[gi].values[vi][0]); const set = new Set(raws);
    for (const g of R.groups) g.values = g.values.filter((v) => !set.has(v));
    if (target === 'new') R.groups.push({ name: raws[0], values: raws });
    else if (target === 'miss') hMissTarget(R).values.push(...raws);
    else R.groups[+target].values.push(...raws);
    return R;
  }

  // where entries go when they are made Missing
  function hMissTarget(R) {
    let m = R.missSplit ? R.groups.find((g) => g.missing && g.mtype === 'unknown') || R.groups.find((g) => g.missing) : R.groups.find((g) => g.missing);
    if (!m) { m = R.missSplit ? { name: 'Unknown', missing: true, mtype: 'unknown', values: [] } : { name: 'Missing', missing: true, values: [] }; R.groups.push(m); }
    return m;
  }
  // the column as it is now, kept when a setting would replace the categories
  const hSnap = (c, note) => { const r = RTHarm.tidyRecipe(RTHarm.recipeFrom(c)); r.prev = null; return { note, recipe: r }; };
  const hReadStyle = (panel, c) => { const cs = { ...hStyleOf(c) }; panel.querySelectorAll('[data-hcs]').forEach((x) => { cs[x.dataset.hcs] = x.value; }); return RTHarm.tidyStyle(cs); };
  function hStylePreview(panel) {
    const box = panel.closest('#rt-res,#rt-pres'); const b = box._out.report.find((x) => x.type === 'groups'); const c = b.cols[hSel(b)];
    const cs = hReadStyle(panel, c); const names = hCodeCats(c).map(([g]) => g.name); const sc = RTHarm.styleCodes(names, cs);
    const pv = panel.querySelector('[data-hcsprev]'); if (pv) pv.innerHTML = cs.style === 'own' ? 'Type each code in the list below.' : names.map((n, i) => `${esc(n)} = <b>${esc(sc.codes[i])}</b>`).join(', ');
    const cl = panel.querySelector('[data-hcsclash]'); if (cl) { cl.hidden = !sc.clash.length; cl.textContent = `Two categories would get ${sc.clash.join(', ')}. Pick more letters or type your own codes.`; }
  }
  function hEntFilter(card) {
    const f = (card.querySelector('[data-hefilter]') || {}).value || 'all'; const q = ((card.querySelector('[data-hefind]') || {}).value || '').trim().toLowerCase();
    let k = 0; card.querySelectorAll('.rt-hetab tbody tr').forEach((tr) => { const ok = (f === 'all' || tr.dataset.ek === f) && (!q || tr.dataset.q.includes(q)); tr.hidden = !ok || k >= 400; if (ok) k++; });
  }

  /* harmonizer templates: ready-made ones, the user's own (kept in this browser), and an editor */
  const MYTPL = 'tal-harm-templates';
  const myTpls = () => { try { const a = JSON.parse(localStorage.getItem(MYTPL) || '[]'); return Array.isArray(a) ? a.filter((t) => t && Array.isArray(t.cats)) : []; } catch (x) { return []; } };
  const saveMyTpls = (a) => { try { localStorage.setItem(MYTPL, JSON.stringify(a)); return true; } catch (x) { return false; } };
  function tplOptions(b, c) {
    const cur = c.tpl || {}; const mine = myTpls();
    const isPre = (id) => !c.chosen ? false : cur.id === id && !cur.edited;
    let h = `<option value="auto" ${!c.chosen ? 'selected' : ''}>Guess from the column (${esc(c.chosen ? 'off' : cur.name || '')})</option><optgroup label="Ready-made">${b.premade.map(([id, l]) => `<option value="pre:${esc(id)}" ${isPre(id) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</optgroup>`;
    if (mine.length) h += `<optgroup label="My templates">${mine.map((t, i) => `<option value="my:${i}" ${c.chosen && cur.edited && cur.name === t.name ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>`;
    if (c.chosen && cur.edited && !mine.some((t) => t.name === cur.name)) h += `<option value="cur" selected>${esc(cur.name)} (edited, not saved)</option>`;
    h += `<optgroup label="New"><option value="new:groups">New template from this column's groups</option><option value="new:empty">New empty template</option></optgroup>`;
    return h;
  }
  function tplExamples(c) { const m = new Map(); for (const [raw, n, to] of c.rows) if (to) { if (!m.has(to)) m.set(to, []); m.get(to).push([raw, n]); } return m; }
  function tplCatRow(cat, ex) {
    const e = (ex || []).slice(0, 6).map(([r, n]) => `${r} (${fmtN(n)})`).join(', ');
    return `<div class="rt-tcat" data-tcat data-from="${esc(JSON.stringify(cat.from || []))}"><input data-tc-name value="${esc(cat.name)}" aria-label="Category name" placeholder="Category name"><input data-tc-words value="${esc((cat.words || []).join(', '))}" aria-label="Spellings for ${esc(cat.name)}" placeholder="Other spellings, separated by commas"><button type="button" class="rt-btn sm" data-tcdel="1" aria-label="Remove ${esc(cat.name)}">${ic('power')}Remove</button>${e ? `<div class="small muted rt-tex">In this column: ${esc(e)}</div>` : ''}</div>`;
  }
  function tplEditorHtml(c, bi) {
    const t = c.tpl || { cats: [] }; if (t.base === 'skip') return '';
    const ex = tplExamples(c);
    const sel = (key, val, opts) => `<select data-${key}>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(val || '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `<details class="rt-tpl" ${c.chosen ? 'open' : ''}><summary class="small"><b>Edit this template</b> <span class="muted">${fmtN(t.cats.length)} categories</span></summary>
      <div class="rt-tplbody" data-tpled="${bi}" data-base="${esc(t.base || '')}" data-std="${esc(t.std || '')}" data-id="${esc(t.id || '')}">
      <p class="small muted">${t.base ? `The built-in ${esc(t.name.split(':')[0].toLowerCase())} rules still run. Rename a category to change what it is called, give two categories the same name to merge them, and add spellings to catch more values. Spellings you add are checked first.` : 'Each category takes the spellings listed next to it. Case, spacing, accents and small typos are ignored, and a spelling also matches when it appears as whole words inside a value. Give two categories the same name to merge them.'}</p>
      <label class="small rt-f">Template name<input data-tname value="${esc(t.name || '')}"></label>
      <div class="rt-tcats">${t.cats.map((cat) => tplCatRow(cat, ex.get(cat.name))).join('')}</div>
      <div class="rt-row"><button type="button" class="rt-btn sm" data-tcadd="1">${ic('plus')}Add a category</button></div>
      <div class="rt-tplopts"><label class="small">Values that fit no category ${sel('trest', t.rest, [['', 'Flag them for review'], ['group', 'Group their spellings'], ['keep', 'Keep them as written'], ['Other', 'Call them Other'], ['blank', 'Make them blank']])}</label>
      <label class="small">Values that fit several categories ${sel('tsev', t.several, [['', t.base === 'race' ? 'Use the race rule above' : 'Pick the best fit'], ['label', 'Give them one label'], ['list', 'List every category']])}</label>
      <label class="small">Label for several <input data-tsevl value="${esc(t.severalLabel || '')}" placeholder="${t.base === 'race' ? 'More than one race' : 'More than one'}"></label></div>
      <div class="rt-row"><button type="button" class="rt-btn pri sm" data-tapply="1">${ic('check')}Apply changes</button><button type="button" class="rt-btn sm" data-tsave="1">${ic('save')}Save to my templates</button><button type="button" class="rt-btn sm" data-tfile="1">${ic('save')}Save template file</button><label class="rt-btn sm">${ic('drop')}Load a template file<input type="file" accept=".json" data-tload="${bi}" hidden></label>${myTpls().some((x) => x.name === t.name) ? `<button type="button" class="rt-btn sm" data-tforget="1">${ic('power')}Remove from my templates</button>` : ''}</div>
      <p class="small muted">My templates are kept in this browser and hold only category names and spellings. Keep patient details out of them.</p></div></details>`;
  }
  function readTplEditor(ed) {
    const cats = [...ed.querySelectorAll('[data-tcat]')].map((r) => ({ name: r.querySelector('[data-tc-name]').value.trim(), from: JSON.parse(r.dataset.from || '[]'), words: r.querySelector('[data-tc-words]').value.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean) })).filter((x) => x.name);
    const t = RTHarm.tidyTemplate({ name: ed.querySelector('[data-tname]').value.trim() || 'My template', base: ed.dataset.base || null, std: ed.dataset.std || '', id: ed.dataset.id || '', cats, rest: ed.querySelector('[data-trest]').value, several: ed.querySelector('[data-tsev]').value, severalLabel: ed.querySelector('[data-tsevl]').value.trim() });
    t.edited = true; return t;
  }
  function tplFromGroups(c) {
    const ex = tplExamples(c); const cats = [];
    for (const [to, list] of ex) { if (cats.length >= 80) break; cats.push({ name: to, from: to === 'Unknown' || /^unknown/i.test(to) ? [to] : [], words: list.map((x) => x[0]).filter((r) => RTHarm.norm(r) !== RTHarm.norm(to)).slice(0, 40) }); }
    const t = RTHarm.tidyTemplate({ name: `${c.col} template`, base: null, cats, rest: '' }); t.edited = true; return t;
  }
  const setTpl = (params, col, t) => { const all = { ...(params.tpl || {}) }; if (t) all[col] = t; else delete all[col]; params.tpl = all; if (params.kinds) { const k = { ...params.kinds }; delete k[col]; params.kinds = k; } };
  function mapTarget(box) {
    const where = box && box.dataset.where;
    if (where === 'tool') { const st = tState(S.tool); return { params: st.params, rerun: () => runToolPage(true) }; }
    if (where === 'step') { const i = stepIndex(P.sel); if (i < 0) return null; const s = P.steps[i]; return { params: s.params, rerun: () => { stale(i); runPipe(i); } }; }
    return null;
  }
  function mapEdit(el, change) {
    const box = el.closest('#rt-res,#rt-pres'); const tg = mapTarget(box);
    if (!tg) { toast('Open this step in the pipeline to change its mapping.'); return; }
    const blk = box._out.report.find((x) => x.type === 'mapedit');
    change(tg.params, blk);
    const focus = el.dataset.mapto; const y = window.scrollY;
    tg.rerun();
    window.scrollTo(0, y);
    if (focus) { const [bi, ri] = focus.split(':').map(Number); const nb = document.querySelector(`#rt-res [data-mapto="${bi}:${ri + 1}"],#rt-pres [data-mapto="${bi}:${ri + 1}"]`); if (nb) nb.focus({ preventScroll: true }); }
  }
  const setMap = (params, col, from, to) => { const m = (Array.isArray(params.map) ? params.map : []).filter((r) => !(String(r.col).toLowerCase() === String(col).toLowerCase() && String(r.from) === String(from))); m.push({ col, from, to }); params.map = m; };
  /* ---------------- results ---------------- */
  // Drug at event (Dec 2026): a keep-or-exclude list in the results; Apply writes the choices that differ from the default into the tool's setting and runs again
  function chooseHtml(b) {
    const max = 400, rows = b.rows.slice(0, max);
    return `<div class="rt-choose" data-choosep="${esc(b.param)}"><h3 class="rt-h3" style="margin-top:0">${esc(b.title)}</h3>${b.help ? `<p class="small muted" style="margin:0 0 6px">${esc(b.help)}</p>` : ''}
      <div class="rt-tw"><table class="rt-t"><thead><tr><th>Choice</th>${b.heads.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((r) => `<tr><td><select data-choosek="${esc(r.key)}" data-choosed="${esc(r.def || 'keep')}" aria-label="Keep or exclude ${esc(r.key)}"><option value="keep" ${r.choice === 'keep' ? 'selected' : ''}>Keep</option><option value="exclude" ${r.choice === 'exclude' ? 'selected' : ''}>Exclude</option></select></td>${r.cells.map((c) => `<td>${esc(c == null ? '' : typeof c === 'number' ? fmtN(c) : c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${b.heads.length + 1}" class="muted">Nothing matched.</td></tr>`}</tbody></table></div>
      ${b.rows.length > max ? `<p class="muted small" style="margin:6px 0 0">Showing the first ${max} of ${fmtN(b.rows.length)}. Type the rest in the setting, one per line: value | keep or exclude.</p>` : ''}
      ${rows.length ? `<div class="rt-row" style="margin-top:8px"><button class="rt-btn sm pri" data-chooseapply="${esc(b.param)}">${ic('play')}Apply choices and run again</button></div>` : ''}</div>`;
  }
  function chooseApply(box, card, key) {
    const norm = (k) => String(k).toLowerCase().replace(/\s+/g, ' ').trim();
    const cur = (where) => { const st = where === 'tool' ? tState(S.tool) : P.steps[stepIndex(P.sel)]; return st && st.params ? String(st.params[key] || '') : ''; };
    const lines = new Map(); for (const l of cur(box.dataset.where).split(/\r?\n/)) { const t = l.trim(); const k = t.lastIndexOf('|'); if (t && k > 0) lines.set(norm(t.slice(0, k)), t); }
    card.querySelectorAll('select[data-choosek]').forEach((sel) => { const k = sel.dataset.choosek; if (sel.value === sel.dataset.choosed) lines.delete(norm(k)); else lines.set(norm(k), `${k.replace(/\s+/g, ' ').trim()} | ${sel.value}`); }); // DA-12: a name with a line break stays on one line
    const text = [...lines.values()].join('\n');
    if (box.dataset.where === 'tool') { const st = tState(S.tool); st.params = { ...st.params, ...readForm($('rt-toolform'), RT.byId[S.tool]), [key]: text }; render(); runToolPage(true); return; }
    if (box.dataset.where === 'step') { saveStepForm(); const i = stepIndex(P.sel); if (i < 0) return; P.steps[i].params[key] = text; stale(i); refreshFlow(); runPipe(i); return; }
    toast('Open this step in the pipeline to change it.');
  }
  function drawResult(box, out, where, title) {
    if (!box) return;
    if (out.error) { box.innerHTML = `<div class="rt-card"><p class="rt-err" style="margin:0">${esc(out.error)}</p></div>`; return; }
    const tool = out.tool || RT.byId[S.tool];
    const tabs = out.table ? [['main', out.tableName || 'Result'], ...out.extras.map((e, i) => ['x' + i, e.name])] : [];
    const st = box.dataset.tab || 'main';
    const rep = out.report.length ? `<div class="rt-rep">${out.report.map(repHtml).join('')}</div>` : '';
    const log = out.log && out.log.length ? `<details style="margin-top:10px"><summary class="small muted">What was done (${out.log.length})</summary><ol class="small">${out.log.map((l) => `<li>${esc(l)}</li>`).join('')}</ol></details>` : '';
    box.innerHTML = `<div class="rt-card" style="margin-top:16px">${title ? `<h2 class="rt-h2">${esc(title)}</h2>` : ''}${rep}${log}
      ${tabs.length ? `<div class="rt-tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" data-rtab="${k}" aria-selected="${k === st}">${esc(n)}</button>`).join('')}</div><div id="rt-rtable"></div>
      <div class="rt-row" style="margin-top:12px"><button class="rt-btn" data-act="savexlsx" data-where="${where}">${ic('save')}Save shown table (.xlsx)</button><button class="rt-btn" data-act="savecsv" data-where="${where}">${ic('save')}Save shown table (.csv)</button><button class="rt-btn" data-act="saveout" data-where="${where}" title="A .zip with one Excel file per table and one for the settings">${ic('save')}Save all tables, one file each (.zip)</button><button class="rt-btn" data-act="keep" data-where="${where}">${ic('table')}Keep shown table in Data</button><span class="rt-sp"></span><span class="small muted" id="rt-savemsg"></span></div>` : ''}</div>`;
    const pick = () => { const k = box.dataset.tab || 'main'; const t = k === 'main' ? out.table : out.extras[+k.slice(1)]?.table; const nf = k === 'main' && out.inCols ? out.inCols : null; const el = box.querySelector('#rt-rtable'); if (el) el.innerHTML = tableHtml(t, 150, nf); };
    box.querySelectorAll('[data-rtab]').forEach((b) => b.onclick = () => { box.dataset.tab = b.dataset.rtab; box.querySelectorAll('[data-rtab]').forEach((x) => x.setAttribute('aria-selected', String(x === b))); pick(); });
    box._out = out; box._title = title; box.dataset.where = where; if (out.report.some((x) => x && x.type === 'groups')) { const mo = box.querySelector('[data-hmissout]'); const b = out.report.find((x) => x.type === 'groups'); if (mo) mo.value = b.cols[hSel(b)].missingOut || 'blank'; } if (where === 'peek') box.querySelectorAll('[data-mapto],[data-maptpl],[data-mapload],[data-mapreset],.rt-tpl input,.rt-tpl select,.rt-tpl button,.rt-hg button,.rt-hg input,.rt-hg select,.rt-hpick input,.rt-hpick button,.rt-choose select,.rt-choose button').forEach((x) => { x.disabled = true; }); pick();
  }
  const shownTable = (box) => { const out = box._out, k = box.dataset.tab || 'main'; return k === 'main' ? [out.tableName || 'Result', out.table] : [out.extras[+k.slice(1)].name, out.extras[+k.slice(1)].table]; };
  function repHtml(b) {
    if (!b) return '';
    if (b.type === 'tiles') return `<div class="rt-tiles">${b.items.filter((x) => x && x[1]).map(([v, l]) => `<div class="rt-tile"><b>${esc(typeof v === 'number' ? fmtN(v) : v)}</b><span>${esc(l)}</span></div>`).join('')}</div>`;
    if (b.type === 'note') return b.text ? `<p class="rt-note">${esc(b.text)}</p>` : '';
    if (b.type === 'text') return `<p>${esc(b.text)}</p>`;
    if (b.type === 'bars') { const mx = Math.max(1, ...b.items.map((x) => +x[1] || 0)); return `<div class="rt-bars"><h3 class="rt-h3" style="margin-top:0">${esc(b.title || '')}</h3>${b.items.map(([l, v]) => `<div class="b"><span title="${esc(l)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l)}</span><div class="rt-track"><div class="rt-fill" style="width:${((+v || 0) / mx) * 100}%"></div></div><span>${esc(typeof v === 'number' ? fmtN(v) : v)}${esc(b.unit || '')}</span></div>`).join('')}</div>`; }
    if (b.type === 'svg') return `<div><h3 class="rt-h3" style="margin-top:0">${esc(b.title || '')}</h3>${b.svg}</div>`;
    if (b.type === 'copy') return `<div class="rt-copy"><div class="rt-row" style="margin-bottom:6px"><b>${esc(b.title)}</b><span class="rt-sp"></span><button class="rt-btn sm" data-copy="1">${ic('copy')}Copy</button></div><pre>${esc(b.text)}</pre></div>`;
    if (b.type === 'pick') return `<div class="rt-pickbox"><span class="muted small">Recommended test</span><b>${esc(b.main)}</b><div class="small">${esc(b.why || '')}</div><div class="small muted" style="margin-top:4px">Alternative: ${esc(b.alt || '')}</div></div>`;
    if (b.type === 'mapedit') return mapEditHtml(b);
    if (b.type === 'groups') return hGroupsHtml(b);
    if (b.type === 'choose') return chooseHtml(b);
    if (b.type === 'hpick') return hPickHtml(b);
    if (b.type === 'files') return `<div class="rt-row">${b.files.map((f, i) => `<button class="rt-btn" data-file="${i}">${ic('save')}${esc(f.label || f.name)}</button>`).join('')}</div>`;
    if (b.type === 'km') return chartBox(b.title, kmSvg(b));
    if (b.type === 'forest') return chartBox(b.title, forestSvg(b));
    if (b.type === 'love') return chartBox(b.title, loveSvg(b));
    if (b.type === 'hist2') return chartBox(b.title, histSvg(b));
    if (b.type === 'stack') return chartBox(b.title, stackSvg(b));
    if (b.type === 'qq') return chartBox(b.title, qqSvg(b));
    return '';
  }
  const chartBox = (title, svg) => `<div><h3 class="rt-h3" style="margin-top:0">${esc(title || '')}</h3>${svg}</div>`;
  const PAL = ['var(--accent)', 'var(--pink)', 'var(--green)', 'var(--orange)', 'var(--purple)', 'var(--teal)'];
  function kmSvg(b) {
    const W = 640, H = 260, L = 46, R = 14, T = 10, B = 34; const last = (c) => c.steps.reduce((m, x) => (x.t > m ? x.t : m), 0); const tmax = Math.max(1, ...b.curves.map(last));
    const X = (t) => L + (t / tmax) * (W - L - R), Y = (s) => T + (1 - s) * (H - T - B);
    let g = `<line class="ax" x1="${L}" y1="${Y(0)}" x2="${W - R}" y2="${Y(0)}"/><line class="ax" x1="${L}" y1="${T}" x2="${L}" y2="${Y(0)}"/>`;
    for (const s of [0, 0.25, 0.5, 0.75, 1]) g += `<text x="${L - 6}" y="${Y(s) + 4}" text-anchor="end">${Math.round(s * 100)}%</text><line x1="${L}" x2="${W - R}" y1="${Y(s)}" y2="${Y(s)}" stroke="var(--line)" />`;
    for (let k = 0; k <= 4; k++) g += `<text x="${X((tmax * k) / 4)}" y="${H - 12}" text-anchor="middle">${RT.round((tmax * k) / 4, 0)}</text>`;
    g += `<text x="${W - R}" y="${H - 1}" text-anchor="end">${esc(b.unit || 'time')}</text>`;
    b.curves.forEach((c, i) => { let d = `M${X(0)} ${Y(1)}`, s = 1; for (const p of c.steps) { d += ` H${X(p.t)} V${Y(p.s)}`; s = p.s; } d += ` H${X(last(c))}`; g += `<path d="${d}" fill="none" stroke="${PAL[i % 6]}" stroke-width="2.2"/>`; });
    const leg = b.curves.length > 1 ? `<div class="rt-legend">${b.curves.map((c, i) => `<span><i style="background:${PAL[i % 6]}"></i>${esc(c.name)}</span>`).join('')}</div>` : '';
    return `<svg class="rt-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kaplan-Meier curve">${g}</svg>${leg}`;
  }
  function qqSvg(b) {
    const W = 640, H = 300, L = 40, R = 12, T = 10, B = 34, all = b.groups.flatMap((g) => g.pts), m = Math.max(2.5, ...all.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])))) * 1.05;
    const X = (v) => L + ((v + m) / (2 * m)) * (W - L - R), Y = (v) => T + ((m - v) / (2 * m)) * (H - T - B);
    let g = `<line class="ax" x1="${L}" y1="${Y(-m)}" x2="${W - R}" y2="${Y(-m)}"/><line class="ax" x1="${L}" y1="${T}" x2="${L}" y2="${Y(-m)}"/><line x1="${X(-m)}" y1="${Y(-m)}" x2="${X(m)}" y2="${Y(m)}" stroke="var(--line2)" stroke-dasharray="4 3"/>`;
    for (let v = -Math.floor(m); v <= m; v += m > 5 ? 2 : 1) g += `<text x="${X(v)}" y="${H - 18}" text-anchor="middle">${v}</text><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    g += `<text x="${W - R}" y="${H - 3}" text-anchor="end">Expected if normal (SDs from the mean); up = your data</text>`;
    b.groups.forEach((x, i) => { for (const p of x.pts) g += `<circle cx="${RT.round(X(p[0]), 1)}" cy="${RT.round(Y(p[1]), 1)}" r="3" fill="${PAL[i % 6]}" fill-opacity=".75"/>`; });
    return `<svg class="rt-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Normality plot">${g}</svg><div class="rt-legend">${b.groups.map((x, i) => `<span><i style="background:${PAL[i % 6]}"></i>${esc(x.name)}</span>`).join('')}</div>`;
  }
  function forestSvg(b) {
    const rows = b.rows.filter((r) => isFinite(r[1]) && isFinite(r[2]) && isFinite(r[3])); if (!rows.length) return '<p class="muted small">No estimates to plot.</p>';
    const W = 640, rowH = 30, T = 10, H = T + rows.length * rowH + 30, L = 220, R = 16; const tr = (x) => (b.log ? Math.log(Math.max(x, 1e-6)) : x);
    let lo = Math.min(...rows.map((r) => tr(r[2])), tr(b.log ? 1 : 0)), hi = Math.max(...rows.map((r) => tr(r[3])), tr(b.log ? 1 : 0)); const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
    const X = (x) => L + ((tr(x) - lo) / (hi - lo)) * (W - L - R);
    let g = `<line x1="${X(b.log ? 1 : 0)}" x2="${X(b.log ? 1 : 0)}" y1="${T - 4}" y2="${H - 26}" stroke="var(--line2)" stroke-dasharray="4 3"/>`;
    rows.forEach((r, i) => { const y = T + i * rowH + rowH / 2; g += `<text x="8" y="${y + 4}" style="fill:var(--ink)">${esc(String(r[0]).slice(0, 30))}</text><line x1="${X(r[2])}" x2="${X(r[3])}" y1="${y}" y2="${y}" stroke="var(--accent)" stroke-width="2"/><rect x="${X(r[1]) - 5}" y="${y - 5}" width="10" height="10" fill="${i ? 'var(--accent)' : 'var(--pink)'}"/><text x="${W - R}" y="${y - 7}" text-anchor="end">${RT.fmt(r[1])} (${RT.fmt(r[2])}–${RT.fmt(r[3])})</text>`; });
    const ticks = b.log ? [0.25, 0.5, 1, 2, 4, 8, 16].filter((v) => tr(v) >= lo && tr(v) <= hi) : [lo, (lo + hi) / 2, hi];
    for (const v of ticks) g += `<text x="${X(b.log ? v : v)}" y="${H - 8}" text-anchor="middle">${RT.round(v, 2)}</text>`;
    return `<svg class="rt-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Forest plot">${g}</svg>`;
  }
  function loveSvg(b) {
    const rows = b.rows; const W = 640, rowH = 24, T = 8, H = T + rows.length * rowH + 30, L = 200, R = 16; const mx = Math.max(0.3, ...rows.flatMap((r) => [Math.abs(+r[1] || 0), Math.abs(+r[2] || 0)])) * 1.1;
    const X = (x) => L + (Math.abs(x) / mx) * (W - L - R);
    let g = `<rect x="${X(0)}" y="${T}" width="${X(0.1) - X(0)}" height="${H - T - 30}" fill="color-mix(in srgb,var(--green) 14%,transparent)"/><line x1="${X(0.1)}" x2="${X(0.1)}" y1="${T}" y2="${H - 30}" stroke="var(--green)" stroke-dasharray="4 3"/>`;
    rows.forEach((r, i) => { const y = T + i * rowH + rowH / 2; g += `<text x="8" y="${y + 4}" style="fill:var(--ink)">${esc(String(r[0]).slice(0, 26))}</text><line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="var(--line)"/>`; if (r[1] !== '') g += `<circle cx="${X(+r[1])}" cy="${y}" r="5" fill="none" stroke="var(--orange)" stroke-width="2"/>`; if (r[2] !== '') g += `<circle cx="${X(+r[2])}" cy="${y}" r="5" fill="var(--accent)"/>`; });
    for (const v of [0, 0.1, 0.2, 0.3, 0.5, 1].filter((v) => v <= mx)) g += `<text x="${X(v)}" y="${H - 10}" text-anchor="middle">${v}</text>`;
    return `<svg class="rt-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Balance plot">${g}</svg><div class="rt-legend"><span><i style="background:transparent;border:2px solid var(--orange)"></i>Before matching</span><span><i style="background:var(--accent)"></i>After matching</span><span><i style="background:color-mix(in srgb,var(--green) 30%,transparent)"></i>Under 0.1</span></div>`;
  }
  function histSvg(b) {
    const W = 640, H = 220, L = 30, R = 10, mid = 100, n = b.a.length; const mx = Math.max(1, ...b.a, ...b.b); const bw = (W - L - R) / n;
    let g = `<line class="ax" x1="${L}" x2="${W - R}" y1="${mid}" y2="${mid}"/>`;
    b.a.forEach((v, i) => { const h = (v / mx) * 86; g += `<rect x="${L + i * bw + 1}" y="${mid - h}" width="${bw - 2}" height="${h}" fill="var(--accent)" rx="2"/>`; });
    b.b.forEach((v, i) => { const h = (v / mx) * 86; g += `<rect x="${L + i * bw + 1}" y="${mid}" width="${bw - 2}" height="${h}" fill="var(--orange)" rx="2"/>`; });
    for (const v of [0, 0.25, 0.5, 0.75, 1]) g += `<text x="${L + v * (W - L - R)}" y="${H - 6}" text-anchor="middle">${v}</text>`;
    return `<svg class="rt-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Propensity score histogram">${g}</svg><div class="rt-legend"><span><i style="background:var(--accent)"></i>Treated</span><span><i style="background:var(--orange)"></i>Untreated</span></div>`;
  }
  function stackSvg(b) {
    const W = 640, rowH = 28, T = 6, L = 210, R = 10, H = T + b.rows.length * rowH + 6; const cols = ['var(--accent)', 'var(--orange)', 'var(--green)', 'var(--line2)'];
    let g = '';
    b.rows.forEach((r, i) => { const tot = r.slice(1).reduce((a, x) => a + x, 0) || 1; let x = L; const y = T + i * rowH; g += `<text x="8" y="${y + 17}" style="fill:var(--ink)">${esc(String(r[0]).slice(0, 28))}</text>`; r.slice(1).forEach((v, k) => { const w = (v / tot) * (W - L - R); if (w > 0) g += `<rect x="${x}" y="${y + 4}" width="${w}" height="18" fill="${cols[k]}"><title>${esc(b.keys[k])}: ${v}</title></rect>${w > 22 ? `<text x="${x + w / 2}" y="${y + 17}" text-anchor="middle" style="fill:#fff;font-weight:600">${v}</text>` : ''}`; x += w; }); });
    return `<svg class="rt-chart" viewBox="0 0 ${W} ${H}" role="img">${g}</svg><div class="rt-legend">${b.keys.map((k, i) => `<span><i style="background:${cols[i]}"></i>${esc(k)}</span>`).join('')}</div>`;
  }

  /* ---------------- pipeline ---------------- */
  const P = S.pipe;
  const stepTool = (s) => RT.byId[s.tool];
  function addStep(toolId, at) {
    const t = RT.byId[toolId]; if (!t || !t.pipe) return;
    const s = { id: uid(), tool: toolId, params: toolId === 'exposure' ? { rules: 'new' } : {}, inputs: {}, off: false };
    for (const i of t.inputs) if (i.key !== 'main') s.inputs[i.key] = defaultInput(t, i) || '';
    const k = at == null ? P.steps.length : at; P.steps.splice(k, 0, s); P.results = P.results.slice(0, k); P.sel = s.id; P.peek = null; P.adding = null;
    return s;
  }
  function stale(fromIdx) { P.results = P.results.slice(0, Math.max(0, fromIdx)); }
  function stepIndex(id) { return P.steps.findIndex((s) => s.id === id); }
  function stepInputsFor(i) { // the tables a step will see, for building its form
    const s = P.steps[i], t = stepTool(s); const I = {};
    for (const inp of t.inputs) {
      const ref = s.inputs[inp.key] || (inp.key === 'main' ? '@prev' : '');
      let tab = RT.stepInput(S.ws, P.steps, P.results, i, ref);
      if (!tab && ref === '@prev') tab = guessUpstream(i);
      I[inp.key] = tab;
    }
    return I;
  }
  // when earlier steps have not run yet, show the columns they would add: run them quickly if cheap, else fall back
  function guessUpstream(i) { for (let k = i - 1; k >= 0; k--) if (P.results[k] && P.results[k].table) return P.results[k].table; return S.ws.tables[S.ws.start] || null; }
  function sumParams(s) {
    const t = stepTool(s); const bits = [];
    for (const p of t.params) { const v = s.params[p.key]; if (p.hide || v === undefined || v === '' || (Array.isArray(v) && !v.length) || p.type === 'textarea' || p.type === 'list') continue; if (p.type === 'select') bits.push((p.options.find((o) => String(o[0]) === String(v)) || [])[1]); else if (p.type === 'bool') { if (v) bits.push(p.label.split(/[(:]/)[0].toLowerCase()); } else if (p.type === 'cols' || p.type === 'multi') bits.push(`${v.length} chosen`); else if (p.type !== 'col') bits.push(`${p.label.split(/[(:]/)[0].trim().toLowerCase()} ${v}`); }
    const other = t.inputs.find((x) => x.key === 'other'); const o = other ? s.inputs.other : '';
    const oname = o ? (o.startsWith('@step:') ? `output of step ${stepIndex(o.slice(6)) + 1}` : o.startsWith('@extra:') ? `"${o.split(':').slice(2).join(':')}" from step ${stepIndex(o.split(':')[1]) + 1}` : o) : '';
    return [...bits].filter(Boolean).slice(0, 4).join(' · ') || 'default settings';
  }
  // short name for where a step's table comes from, for the chips on each card
  function srcName(ref, i) {
    if (!ref || ref === '@prev') return i === 0 ? (S.ws.start || 'start table') : `step ${i} result`;
    if (ref.startsWith('@step:')) return `step ${stepIndex(ref.slice(6)) + 1} result`;
    if (ref.startsWith('@extra:')) { const [, id, ...nm] = ref.split(':'); return `step ${stepIndex(id) + 1}: ${nm.join(':')}`; }
    return ref;
  }
  function inChips(s, i) {
    const t = stepTool(s), I = s.inputs || {};
    const main = `<span class="rt-in-chip ${!I.main || I.main === '@prev' ? 'flow' : ''}" title="Main table for this step">${ic('table', 'width="11" height="11"')}${esc(srcName(I.main, i))}</span>`;
    const others = t.inputs.filter((x) => x.key !== 'main').map((x) => I[x.key] ? `<span class="rt-in-chip" title="${esc(x.label)}">+ ${esc(srcName(I[x.key], i))}</span>` : (x.need === false ? '' : `<span class="rt-in-chip miss" title="${esc(x.label)}">+ choose a table</span>`)).join('');
    return `<div class="rt-ins">${main}${others}</div>`;
  }
  function pipeHtml() {
    const names = tableNames();
    const map = `<nav class="rt-map" aria-label="Pipeline map"><button class="rt-mapn" data-peek="start" ${P.peek === 'start' ? 'aria-current="true"' : ''}><span class="ic c-teal">${ic('table')}</span>${esc(S.ws.start || 'Start table')}</button>${P.steps.map((s, i) => { const t = stepTool(s), r = P.results[i]; return `<span class="rt-mapa ${r && !r.error ? 'ok' : ''}"></span><button class="rt-mapn ${s.off ? 'off' : ''} ${r && r.error ? 'err' : ''}" data-sel="${s.id}" ${P.sel === s.id ? 'aria-current="true"' : ''}>${toolIc(t)}${i + 1}. ${esc(t.name)}</button>`; }).join('')}<span class="rt-mapa"></span><button class="rt-mapn" data-act="addend">${ic('plus', 'width="14" height="14"')}Add step</button></nav>`;
    const nodes = P.steps.map((s, i) => {
      const t = stepTool(s), r = P.results[i], g = GC[t.group];
      const badge = s.off ? '<span class="rt-badge">off</span>' : r ? (r.error ? '<span class="rt-badge err">error</span>' : `<span class="rt-badge ok">${fmtN(r.table ? r.table.rows.length : 0)} rows</span>`) : '<span class="rt-badge stale">not run</span>';
      const link = `<div class="rt-link"><span class="wire ${r && !r.error ? 'ok' : ''}" style="border-top-color:${r && !r.error ? 'var(--accent)' : 'var(--line2)'}"></span>${r && r.table && !r.error ? `<button class="lab" data-peek="${s.id}" ${P.peek === s.id ? 'aria-current="true"' : ''}>${ic('eye', 'width="12" height="12" style="vertical-align:-1px"')} ${dims(r.table)}${r.extras.length ? ` · +${r.extras.length} side table${r.extras.length > 1 ? 's' : ''}` : ''}</button>` : '<span></span>'}<button class="rt-add" data-addat="${i + 1}" title="Insert a step here" aria-label="Insert a step after step ${i + 1}">${ic('plus')}</button></div>`;
      return `<div class="rt-node ${s.off ? 'off' : ''}" data-sel="${s.id}" data-i="${i}" style="--gc:var(--${g.color})" ${P.sel === s.id ? 'aria-current="true"' : ''}>
        <span class="ic c-${g.color}">${ic(t.icon)}</span>
        <div><div class="t">${i + 1}. ${esc(t.name)}${badge}</div>${inChips(s, i)}<div class="s">${esc(sumParams(s))}</div></div>
        <div class="acts"><button class="rt-ib" data-act="runto" data-i="${i}" title="Run up to this step" aria-label="Run up to step ${i + 1}">${ic('play')}</button><button class="rt-ib" data-act="up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move step ${i + 1} up">${ic('up')}</button><button class="rt-ib" data-act="down" data-i="${i}" ${i < P.steps.length - 1 ? '' : 'disabled'} aria-label="Move step ${i + 1} down">${ic('down')}</button><span class="rt-ib handle" title="Drag to move this step. With a keyboard, use the arrow buttons or Alt with the up and down arrow keys." aria-hidden="true">${ic('grip')}</span></div>
      </div>${link}`;
    }).join('');
    const templ = PIPE_TEMPLATES.map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join('');
    return `<div class="rt-sticky"><div class="rt-row"><div><p class="rt-kick"><span class="dot c-blue"></span>Pipeline</p><h1 class="rt-h1" style="margin:0;font-size:24px">${esc(P.name)}</h1></div><span class="rt-sp"></span>
      <button class="rt-btn pri" data-act="runall" ${P.steps.length ? '' : 'disabled'}>${ic('play')}Run all</button>
      <button class="rt-btn" data-act="saveall" ${P.results.some((r) => r && r.table) ? '' : 'disabled'}>${ic('save')}Save results</button>
      <select class="rt-in" id="rt-templ" style="width:auto;min-height:36px" aria-label="Start from a template"><option value="">Start from a template…</option>${templ}</select>
      <button class="rt-btn" data-act="savepipe" ${P.steps.length ? '' : 'disabled'} title="Settings only, no data">Save pipeline</button>
      <label class="rt-btn" style="cursor:pointer">Load pipeline<input type="file" id="rt-pipefile" accept=".json" hidden></label>
      <button class="rt-btn dan" data-act="clearpipe" ${P.steps.length ? '' : 'disabled'}>Clear</button></div>${map}</div>
      <div class="rt-pipe"><div>
        <div class="rt-start" data-dropto="start"><b class="small muted" style="text-transform:uppercase;letter-spacing:.05em">Start with</b>
          <select class="rt-in" id="rt-start">${names.length ? names.map((n) => `<option ${n === S.ws.start ? 'selected' : ''}>${esc(n)}</option>`).join('') : '<option value="">No tables loaded</option>'}</select>
          ${importBtn('start', '', 'Import the start table')}<span class="small muted">${S.ws.tables[S.ws.start] ? dims(S.ws.tables[S.ws.start]) : ''}</span></div>
        <div class="rt-link"><span class="wire ok" style="border-top-color:var(--accent)"></span>${S.ws.tables[S.ws.start] ? `<button class="lab" data-peek="start" ${P.peek === 'start' ? 'aria-current="true"' : ''}>${ic('eye', 'width="12" height="12" style="vertical-align:-1px"')} ${dims(S.ws.tables[S.ws.start])}</button>` : '<span></span>'}<button class="rt-add" data-addat="0" title="Insert a step here" aria-label="Insert a first step">${ic('plus')}</button></div>
        <div class="rt-flow" id="rt-flow">${nodes}</div>
        ${P.steps.length ? '' : '<p class="muted small" style="padding:4px 8px">Add the first step with the + button, a template above, or drag a tool here from the sidebar. Each step works on the table that comes out of the step before it.</p>'}
        <div style="padding:8px 0 0 20px"><button class="rt-btn" data-act="addend">${ic('plus')}Add a step</button></div>
      </div><div class="rt-panel" id="rt-panel"></div></div>`;
  }
  function drawPanel() {
    const box = $('rt-panel'); if (!box) return;
    if (P.adding != null) { box.innerHTML = pickerHtml(); const q = $('rt-pq'); if (q) q.focus(); return; }
    if (P.peek) {
      const r = P.peek === 'start' ? { table: S.ws.tables[S.ws.start], extras: [], report: [], log: [] } : P.results[stepIndex(P.peek)];
      const title = P.peek === 'start' ? `Start table: ${S.ws.start}` : `Data after step ${stepIndex(P.peek) + 1}: ${stepTool(P.steps[stepIndex(P.peek)]).name}`;
      if (!r || !r.table) { box.innerHTML = '<div class="rt-card"><p class="muted">Run the pipeline to see the data here.</p></div>'; return; }
      box.innerHTML = '<div id="rt-pres"></div>'; drawResult($('rt-pres'), { ...r, tool: null }, 'peek', title); return;
    }
    const i = stepIndex(P.sel);
    if (i < 0) { box.innerHTML = `<div class="rt-card"><h2 class="rt-h2">How the pipeline works</h2><ol class="small" style="padding-left:18px;margin:6px 0 0;line-height:1.7"><li>Pick the table to start with.</li><li>Add steps. Each step takes the table from the step above and passes its result down.</li><li>Click a step to change its settings; click the line between steps to see the data at that point.</li><li>Drag a step card to move it; a blue line shows where it will land. On a phone, drag the grip on the right or hold the card. Drag tools in from the sidebar to add them. The arrows still work. Turn a step off to skip it.</li><li>The small tags on each card show which tables the step uses.</li><li>Run all, or run up to one step, then save every result, one Excel file per table.</li></ol><p class="small muted" style="margin-top:10px">Steps that need a second table (for example the anchor dates or a diagnosis list) can use any loaded table or a side table from an earlier step.</p></div>`; return; }
    const s = P.steps[i], t = stepTool(s), g = GC[t.group], I = stepInputsFor(i), r = P.results[i];
    const other = t.inputs.filter((x) => x.key !== 'main');
    const srcOpts = (cur, optional) => { let o = optional ? '<option value="">(none)</option>' : ''; o += `<optgroup label="Loaded tables">${tableNames().map((n) => `<option value="${esc(n)}" ${cur === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`; const up = P.steps.slice(0, i).map((x, k) => { const tk = stepTool(x); const ex = (P.results[k] && P.results[k].extras) || []; return `<option value="@step:${x.id}" ${cur === '@step:' + x.id ? 'selected' : ''}>Step ${k + 1} output (${esc(tk.name)})</option>${ex.map((e) => `<option value="@extra:${x.id}:${esc(e.name)}" ${cur === `@extra:${x.id}:${e.name}` ? 'selected' : ''}>Step ${k + 1}: ${esc(e.name)}</option>`).join('')}`; }).join(''); if (up) o += `<optgroup label="Earlier steps">${up}</optgroup>`; return o; };
    box.innerHTML = `<div class="rt-card"><div class="rt-row" style="align-items:flex-start"><span class="rt-bigic c-${g.color}" style="width:40px;height:40px">${ic(t.icon)}</span><div style="flex:1"><p class="rt-kick">Step ${i + 1} · ${esc(g.name)}</p><h2 class="rt-h2" style="margin:0">${esc(t.name)}</h2></div>
      <button class="rt-ib" data-act="toggle" data-i="${i}" title="${s.off ? 'Turn this step on' : 'Turn this step off (its input passes through)'}" aria-label="${s.off ? 'Turn on' : 'Turn off'}">${ic('power')}</button><button class="rt-ib" data-act="dup" data-i="${i}" title="Duplicate this step" aria-label="Duplicate">${ic('copy')}</button><button class="rt-ib" data-go="tool:${t.id}" title="Open the tool's own page" aria-label="Open tool page">${ic('open')}</button><button class="rt-ib" data-act="del" data-i="${i}" title="Remove this step" aria-label="Remove step">${ic('x')}</button></div>
      <p class="small muted" style="margin:8px 0 12px">${esc(t.desc)}</p>
      <div class="rt-inputs"><div class="rt-f" data-dropto="sinp:main"><b>${esc((t.inputs.find((x) => x.key === 'main') || {}).label || 'Input')}</b><div class="rt-pickrow"><select data-sinp="main" aria-label="Main table"><option value="@prev" ${!s.inputs.main || s.inputs.main === '@prev' ? 'selected' : ''}>Result of the step above</option>${srcOpts(s.inputs.main && s.inputs.main !== '@prev' ? s.inputs.main : '', false)}</select>${importBtn('sinp:main')}</div><span class="help">${I.main ? dims(I.main) : 'Run earlier steps to see their columns.'}</span></div>
      ${other.map((x) => `<div class="rt-f" data-dropto="sinp:${x.key}"><b>${esc(x.label)}</b><div class="rt-pickrow"><select data-sinp="${x.key}" aria-label="${esc(x.label)}">${s.inputs[x.key] || x.need === false ? '' : '<option value="" selected>(choose a table)</option>'}${srcOpts(s.inputs[x.key] || '', x.need === false)}</select>${importBtn('sinp:' + x.key, '', `Import file for ${x.label}`)}</div><span class="help">${I[x.key] ? dims(I[x.key]) : ''}</span></div>`).join('')}</div>
      <div id="rt-sform">${formHtml(t, s.params, I, { prefix: s.id, keys: P.steps.some((x) => x.tool === 'sens') })}</div>
      <div class="rt-runbar"><button class="rt-btn pri" data-act="runto" data-i="${i}">${ic('play')}Run up to here</button><span class="rt-status small">${r ? (r.error ? `<span class="rt-err">${esc(r.error)}</span>` : `<span class="rt-okt">Ran in ${r.ms || 0} ms.</span>`) : 'Not run since the last change.'}</span></div>${r && r.dateAsk ? dateAskHtml(r.dateAsk, 'pipe', i) : ''}</div>
      <div id="rt-pres"></div>`;
    if (r && !r.error) drawResult($('rt-pres'), { ...r, tool: t }, 'step', 'Output of this step');
  }
  function pickerHtml() {
    const q = (P.pickq || '').toLowerCase();
    return `<div class="rt-card"><div class="rt-row"><h2 class="rt-h2" style="margin:0">Add a step ${P.adding < P.steps.length ? `before step ${P.adding + 1}` : 'at the end'}</h2><span class="rt-sp"></span><button class="rt-ib" data-act="closepick" aria-label="Close">${ic('x')}</button></div>
      <div class="rt-search" style="margin:12px 0"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${ICONS.search}</svg><input id="rt-pq" placeholder="Search tools" value="${esc(P.pickq || '')}" aria-label="Search tools"></div>
      <div class="rt-picker">${RT.GROUPS.map((g) => { const ts = RT.tools.filter((t) => t.group === g.id && t.pipe && (!q || (t.name + ' ' + t.desc).toLowerCase().includes(q))); return ts.length ? `<div class="grp"><b><i class="c-${g.color}"></i>${esc(g.name)}</b><div class="opts">${ts.map((t) => `<button class="opt" data-pickadd="${t.id}">${toolIc(t)}<span>${esc(t.name)}<small>${esc(t.desc.split('. ')[0].slice(0, 110))}</small></span></button>`).join('')}</div></div>` : ''; }).join('')}</div>
      <p class="small muted" style="margin:10px 0 0">The test chooser, search builder and writing checkers work on their own pages, not as steps.</p></div>`;
  }
  function saveStepForm() {
    const i = stepIndex(P.sel); if (i < 0) return; const box = $('rt-sform'); if (!box) return;
    const s = P.steps[i]; const before = JSON.stringify(s.params); s.params = { ...s.params, ...readForm(box, stepTool(s)) };
    if (JSON.stringify(s.params) !== before) { stale(i); refreshFlow(); }
  }
  function refreshFlow() { const sc = window.scrollY; const keep = $('rt-panel') && $('rt-panel').scrollTop; $('rt-main').innerHTML = pipeHtml(); drawPanel(); window.scrollTo(0, sc); if (keep && $('rt-panel')) $('rt-panel').scrollTop = keep; renderSide(); }
  function runPipe(upTo) {
    saveStepForm();
    const n = rowsOf([S.ws.tables[S.ws.start], ...Object.values(usedTables(P.steps))]);
    if (S.ws.tables[S.ws.start] && inBg(n)) { runPipeBg(upTo, n); return; }
    runPipeHere(upTo);
  }
  async function runPipeBg(upTo, n) {
    if (window.TalBg.busy()) { toast('A run is still going. Wait for it or cancel it first.'); return; }
    const sig = () => JSON.stringify([S.ws.start, P.steps]), was = sig(), total = (upTo == null ? P.steps.length : upTo + 1), bar = bgBar(`Pipeline: ${fmtN(n)} rows`); bar.step(` · step 1 of ${total}`);
    try {
      const res = await window.TalBg.run({ kind: 'pipe', ws: { start: S.ws.start, tables: { ...usedTables(P.steps), [S.ws.start]: S.ws.tables[S.ws.start] } }, steps: P.steps, upTo }, (k) => bar.step(` · step ${Math.min(k + 1, total)} of ${total}`));
      if (sig() !== was) toast('The pipeline was changed while it ran, so that result was not used. Run it again.'); else showPipe(res);
    } catch (e) {
      if (e && e.fallback) runPipeHere(upTo); else toast(e && e.cancelled ? 'Run cancelled.' : `The pipeline stopped: ${e.message || e}`);
    } finally { bar.end(); }
  }
  function runPipeHere(upTo) {
    if (!S.ws.tables[S.ws.start]) { toast('Choose or import a start table first.'); return; }
    const res = RT.runPipeline(S.ws, P.steps, upTo, null);
    showPipe(res);
  }
  function showPipe(res) {
    P.results = res; const err = res.findIndex((r) => r && r.error);
    if (err >= 0) { P.sel = P.steps[err].id; P.peek = null; toast(`Step ${err + 1} stopped: ${res[err].error}`); }
    else { const last = res.length - 1; toast(`Ran ${res.length} step${res.length > 1 ? 's' : ''}. ${res[last] && res[last].table ? dims(res[last].table) + ' at the end.' : ''}`); if (!P.sel && P.steps[last]) P.sel = P.steps[last].id; }
    if (S.view === 'pipeline') refreshFlow();
  }
  // step lists only: no table or column names, so each step suggests the tables and columns that fit your own data
  const PIPE_TEMPLATES = [
    { name: 'Labs around an anchor date, then a cohort file', steps: [{ tool: 'labs', params: { before: 90, after: 30 } }, { tool: 'merge', params: { how: 'left' } }, { tool: 'statsexport' }] },
    { name: 'Cohort: categories, drug exposure, follow-up time, checks', steps: [{ tool: 'harmonize' }, { tool: 'exposure', params: { rules: 'new' } }, { tool: 'tte' }, { tool: 'logic' }] },
    { name: 'Reports: findings, then de-identify', steps: [{ tool: 'textmine' }, { tool: 'deid' }] },
    { name: 'Matched analysis with sensitivity checks', steps: [{ tool: 'harmonize' }, { tool: 'psm' }, { tool: 'sens' }] },
  ];
  function loadTemplate(k) {
    const tp = PIPE_TEMPLATES[k]; if (!tp) return;
    if (tp.start && S.ws.tables[tp.start]) S.ws.start = tp.start;
    P.steps = tp.steps.map((x) => ({ id: uid(), tool: x.tool, params: JSON.parse(JSON.stringify(x.params || {})), inputs: { ...(x.inputs || {}) }, off: false }));
    for (const s of P.steps) { const t = stepTool(s); for (const i of t.inputs) if (i.key !== 'main' && s.inputs[i.key] === undefined) s.inputs[i.key] = defaultInput(t, i) || ''; }
    P.results = []; P.sel = P.steps[0].id; P.peek = null; P.adding = null; P.name = tp.name;
    toast(tableNames().length ? 'Template added. Check the tables and settings of each step, then run it.' : 'Template added. Import your start table, then check each step.');
    refreshFlow();
  }
  // second pass: the date setting and the per-column date answers are saved with the pipeline (settings only, no data)
  const dateAnsClean = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => typeof k === 'string' && (v === 'dmy' || v === 'mdy')));
  function pipeJson() { return JSON.stringify({ kind: 'research-toolkit-pipeline', version: 1, name: P.name, start: S.ws.start, note: 'Settings only. No data is stored in this file.', dateOrder: RT.dateOrder, dateAnswers: dateAnsClean(RT.dateAnswers), steps: P.steps.map((s) => ({ tool: s.tool, off: s.off, inputs: Object.fromEntries(Object.entries(s.inputs).map(([k, v]) => [k, v && v.startsWith('@step:') ? '@step:' + (stepIndex(v.slice(6)) + 1) : v && v.startsWith('@extra:') ? `@extra:${stepIndex(v.split(':')[1]) + 1}:${v.split(':').slice(2).join(':')}` : v])), params: Object.fromEntries(Object.entries(s.params).filter(([k]) => !k.startsWith('__'))) })) }, null, 2); }
  function loadPipeJson(text) {
    const j = JSON.parse(text); if (j.kind !== 'research-toolkit-pipeline' || !Array.isArray(j.steps)) throw new Error('This file is not a saved pipeline.');
    const OLD = { recode: 'harmonize', 'harmonize-v1': 'harmonize' };
    // DA-8: an Exposure windows step saved with no settings used the older defaults; it keeps the older rules (Drug at event saves "rules" or "drugs")
    for (const x of j.steps) if (x && x.tool === 'exposure' && x.params && typeof x.params === 'object' && x.params.drugs === undefined && x.params.rules === undefined && x.params.look === undefined) x.params.look = 90; else if (x && x.tool === 'exposure' && !x.params) x.params = { look: 90 };
    const steps = j.steps.filter((x) => x && (OLD[x.tool] || (RT.byId[x.tool] && RT.byId[x.tool].pipe))).map((x) => { const p0 = x.params && typeof x.params === 'object' ? x.params : {}; return { id: uid(), tool: OLD[x.tool] || RT.byId[x.tool].id, off: !!x.off, params: OLD[x.tool] ? { ...p0, legacyTool: x.tool } : p0, inputs: x.inputs && typeof x.inputs === 'object' ? { ...x.inputs } : {} }; });
    for (const s of steps) for (const [k, v] of Object.entries(s.inputs)) { if (typeof v !== 'string') { delete s.inputs[k]; continue; } const m = v.match(/^@(step|extra):(\d+)(?::(.*))?$/); if (m) { const ref = steps[+m[2] - 1]; s.inputs[k] = ref ? (m[1] === 'step' ? '@step:' + ref.id : `@extra:${ref.id}:${m[3]}`) : ''; } }
    P.steps = steps; P.results = []; P.name = String(j.name || 'Loaded pipeline').slice(0, 80); P.sel = steps[0] ? steps[0].id : null; P.peek = null;
    if (j.start && S.ws.tables[j.start]) S.ws.start = j.start;
    if (j.dateOrder === 'auto' || j.dateOrder === 'dmy' || j.dateOrder === 'mdy') RT.dateOrder = j.dateOrder;
    if (j.dateAnswers) RT.dateAnswers = { ...RT.dateAnswers, ...dateAnsClean(j.dateAnswers) };
  }

  /* ---------------- saving ---------------- */
  const stamp = () => new Date().toISOString().slice(0, 10);
  // writing a big workbook takes a while: show how far along it is
  const xlsxProg = () => { const m = $('rt-savemsg'); let last = -1; return { onProgress: (f) => { const p = Math.round(f * 100); if (p !== last && m) { last = p; m.textContent = `Preparing the file… ${p}%`; } } }; };
  async function saveBytes(name, data, mime) { const r = await RT.save(name, data, mime); toast(r.msg); const m = $('rt-savemsg'); if (m) m.textContent = r.msg; }
  // One sheet per file, always. Several tables are saved as a .zip with one Excel file each. A table marked sep (an ID key) is never
  // packed with the data: it has to be saved on its own.
  async function saveTables(named, base) {
    const keep = named.filter((x) => !x.sep), held = named.filter((x) => x.sep);
    const b = await RT.bundle(keep, base, xlsxProg());
    const r = await RT.save(b.name, b.data, b.mime);
    const msg = r.msg + (r.ok && b.files.length > 1 ? ` It holds ${b.files.length} Excel files with one sheet each.` : '') + (r.ok && held.length ? ` ${held.map((x) => `"${x.name}"`).join(', ')} is not in it: open that tab and save it on its own.` : '');
    toast(msg); const m = $('rt-savemsg'); if (m) m.textContent = msg;
  }
  const slug = (n) => window.XlsxW.slug(n);
  async function saveOut(box) {
    const out = box._out; const sheets = [{ name: out.tableName || 'Result', table: out.table }, ...out.extras];
    const t = out.tool || RT.byId[S.tool]; const settings = out.params ? Object.entries(out.params).filter(([k]) => !k.startsWith('__')).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : v]) : [];
    if (settings.length) sheets.push({ name: 'Settings', table: RT.table(['Setting', 'Value'], settings) });
    await saveTables(sheets, `${(t ? t.id : 'result')}-${stamp()}`);
  }
  async function saveAllPipe() {
    const sheets = []; P.results.forEach((r, i) => { if (!r || !r.table || r.skipped) return; const t = stepTool(P.steps[i]); sheets.push({ name: `step ${i + 1} ${t.name}`, table: r.table }); r.extras.forEach((e) => sheets.push({ name: `step ${i + 1} ${e.name}`, table: e.table, sep: e.sep })); });
    const last = [...P.results].reverse().find((r) => r && r.table);
    if (last) sheets.unshift({ name: 'Final table', table: last.table });
    sheets.push({ name: 'Pipeline steps', table: RT.table(['Step', 'Tool', 'On', 'Rows out', 'Settings'], P.steps.map((s, i) => [i + 1, stepTool(s).name, s.off ? 'off' : 'on', P.results[i] && P.results[i].table ? P.results[i].table.rows.length : '', JSON.stringify(Object.fromEntries(Object.entries(s.params).filter(([k]) => !k.startsWith('__'))))])) });
    await saveTables(sheets, `pipeline-${stamp()}`);
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('button,[data-act],[data-go],[data-sel],[data-grp],[data-dsel],[data-peek]'); if (!el) return;
    const d = el.dataset;
    if (d.chooseapply) { const box = el.closest('#rt-res,#rt-pres'), card = el.closest('[data-choosep]'); if (box && card) chooseApply(box, card, d.chooseapply); return; }
    if (d.addstep) { e.stopPropagation(); addStep(d.addstep); S.view = 'pipeline'; render(); toast(`Added ${RT.byId[d.addstep].name} to the pipeline.`); return; }
    if (d.go && el.tagName !== 'H4') { go(d.go); return; }
    if (d.grp) { S.navOpen[d.grp] = el.getAttribute('aria-expanded') === 'false'; renderSide(); return; }
    if (d.dsel) { S.dataSel = d.dsel; drawDataPreview(); return; }
    if (d.copy) { const pre = el.closest('.rt-copy').querySelector('pre'); try { await navigator.clipboard.writeText(pre.textContent); toast('Copied.'); } catch (x) { const r = document.createRange(); r.selectNodeContents(pre); getSelection().removeAllRanges(); getSelection().addRange(r); toast('Selected: press Ctrl+C or Cmd+C to copy.'); } return; }
    if (d.file != null) { const box = el.closest('#rt-res,#rt-pres'); const out = box && box._out; const blk = out && out.report.find((b) => b.type === 'files'); const f = blk && blk.files[+d.file]; if (f) await saveBytes(f.name, f.data, f.mime); return; }
    if (d.tcadd) { const ed = el.closest('[data-tpled]'); const div = document.createElement('div'); div.innerHTML = tplCatRow({ name: '', from: [], words: [] }); ed.querySelector('.rt-tcats').appendChild(div.firstElementChild); ed.querySelector('.rt-tcats [data-tcat]:last-child [data-tc-name]').focus(); return; }
    if (d.tcdel) { el.closest('[data-tcat]').remove(); return; }
    if (d.tapply) { const ed = el.closest('[data-tpled]'); const t = readTplEditor(ed); mapEdit(el, (params, blk) => setTpl(params, blk.cols[+ed.dataset.tpled].col, t)); toast('Template applied.'); return; }
    if (d.tsave) { const ed = el.closest('[data-tpled]'); const t = readTplEditor(ed); const mine = myTpls(); const i = mine.findIndex((x) => x.name === t.name); const keep = { ...t }; delete keep.edited; delete keep.id; if (i >= 0) mine[i] = keep; else mine.push(keep); if (!saveMyTpls(mine)) { toast('This browser would not keep it. Use "Save template file" instead.'); return; } mapEdit(el, (params, blk) => setTpl(params, blk.cols[+ed.dataset.tpled].col, t)); toast(`Saved "${t.name}" to My templates. Pick it from the Template list on any column.`); return; }
    if (d.tfile) { const ed = el.closest('[data-tpled]'); const t = readTplEditor(ed); await saveBytes(`${t.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'template'}.json`, new TextEncoder().encode(RTHarm.templateToJson(t)), 'application/json'); return; }
    if (d.tforget) { const ed = el.closest('[data-tpled]'); const name = ed.querySelector('[data-tname]').value.trim(); saveMyTpls(myTpls().filter((x) => x.name !== name)); el.remove(); toast(`Removed "${name}" from My templates. This column keeps using it until you pick another.`); return; }
    if (d.hsel != null || d.hnav) { const box = el.closest('#rt-res,#rt-pres'); const b = box._out.report.find((x) => x.type === 'groups'); HSEL[hKeyOf(b)] = d.hnav ? hSel(b) + +d.hnav : +d.hsel; hRedraw(box, !!d.hnav); return; }
    if (d.hchip) { el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true')); hMoveBar(el.closest('.rt-hcard')); return; }
    if (d.hselall) { const g = el.closest('.rt-hgrp'); const chips = [...g.querySelectorAll('.rt-hchip')]; const on = !chips.every((x) => x.getAttribute('aria-pressed') === 'true'); chips.forEach((x) => x.setAttribute('aria-pressed', String(on))); hMoveBar(el.closest('.rt-hcard')); return; }
    if (d.hmovecancel) { const card = el.closest('.rt-hcard'); card.querySelectorAll('.rt-hchip[aria-pressed=true]').forEach((x) => x.setAttribute('aria-pressed', 'false')); hMoveBar(card); return; }
    if (d.hmorev) { el.closest('.rt-hgrp').querySelectorAll('.rt-hchip[hidden]').forEach((x) => { x.hidden = false; }); el.remove(); return; }
    if (d.hmoreg) { el.closest('.rt-hcard').querySelectorAll('.rt-hgrp[hidden]').forEach((x) => { x.hidden = false; }); el.remove(); return; }
    if (d.hsplit) { const gi = +d.hsplit; hEdit(el, ({ full }) => { const R = full(); const g = R.groups[gi]; R.groups.splice(gi, 1, ...g.values.map((v) => ({ name: v, values: [v] }))); return R; }, 'Each entry is now its own category.'); return; }
    if (d.hstep) { const box = el.closest('#rt-res,#rt-pres'); const b = box._out.report.find((x) => x.type === 'groups'); const c = b.cols[hSel(b)]; HSTEP[hStepKey(b, c)] = +d.hstep; hRedraw(box, true); return; }
    if (d.hcataddgo) { const inp = el.closest('.rt-hadd').querySelector('[data-hcatadd]'); const names = inp.value.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean); if (!names.length) { toast('Type one or more categories, separated by commas.'); inp.focus(); return; } hEdit(el, ({ c, full }) => { const R = full(); if (c.srcUsed === 'groups') R.src = 'mine'; let n = 0; for (const nm of names) if (!R.groups.some((g) => !g.unsorted && !g.multi && g.name.toLowerCase() === nm.toLowerCase())) { R.groups.push({ name: nm, values: [] }); n++; } return n ? R : false; }, names.length === 1 ? `Added "${names[0]}".` : `Added ${names.length} categories.`); return; }
    if (d.hpileother) { const gi = +d.hpileother; hEdit(el, ({ full }) => { const R = full(); const vals = R.groups[gi].values.slice(); let o = R.groups.find((g) => !g.missing && !g.unsorted && !g.multi && g.name.toLowerCase() === 'other'); if (!o) { o = { name: 'Other', values: [] }; R.groups.push(o); } o.values.push(...vals); R.groups[gi].values = []; return R; }, 'Moved them to Other.'); return; }
    if (d.hpilenew) { const gi = +d.hpilenew; hEdit(el, ({ full }) => { const R = full(); for (const v of R.groups[gi].values) R.groups.push({ name: v, values: [v] }); R.groups[gi].values = []; return R; }, 'Each one is now its own category.'); return; }
    if (d.hpilemiss) { const gi = +d.hpilemiss; hEdit(el, ({ c, full }) => { const R = full(); const vals = c.groups[gi].values.map((v) => v[0]); hMissTarget(R).values.push(...vals); return R; }, 'Moved them to Missing.'); return; }
    if (d.hbin) { const id = d.hbin; hEdit(el, ({ c, full }) => { const R = full(); return { ...R, binPreset: id, cuts: [], groups: R.groups.filter((g) => g.missing), prev: hSnap(c, 'before you changed the ranges') }; }); return; }
    if (d.hview) { const box = el.closest('#rt-res,#rt-pres'); const b = box._out.report.find((x) => x.type === 'groups'); const c = b.cols[hSel(b)]; HVIEW[hStepKey(b, c)] = d.hview; hRedraw(box); return; }
    if (d.hdel != null) { const gi = +d.hdel; let nm = ''; hEdit(el, ({ c, full }) => { const g = c.groups[gi]; if (!g || g.unsorted || g.multi) return false; nm = g.name; const R = full(); R.groups.splice(gi, 1); if (g.missing && R.missSplit && !R.groups.some((x) => x.missing)) R.missSplit = false; return R; }, 'Deleted. Its entries go back to be sorted again.'); return; }
    if (d.hrestore) { hEdit(el, ({ c }) => { if (!c.prev || !c.prev.recipe) return false; return { ...c.prev.recipe, prev: hSnap(c, 'the categories you had before bringing these back') }; }, 'Brought back your earlier categories.'); return; }
    if (d.hprevdrop) { hEdit(el, ({ full }) => { const R = full(); R.prev = null; return R; }, undefined, true); return; }
    if (d.hmset != null) { const map = {}; for (const kv of d.hmset.split(';')) { const [k, v] = kv.split('='); map[k] = v == null ? '' : v; }
      // empty cells and spaces-only cells stay blank unless a set names them; every other kind gets its own code or the shared one (*)
      hEdit(el, ({ full }) => { const R = full(); for (const g of R.groups) if (g.missing && g.mtype) g.code = map[g.mtype] != null ? map[g.mtype] : g.mtype === 'blank' || g.mtype === 'space' ? '' : map['*'] || ''; return R; }, 'Codes set for the missing kinds. Empty cells stay blank.'); return; }
    if (d.hcsapply) { const panel = el.closest('.rt-hstyle'); hEdit(el, ({ c, full }) => { const cs = hReadStyle(panel, c); const cats = hCodeCats(c); const sc = RTHarm.styleCodes(cats.map(([g]) => g.name), cs); const R = full(); const on = new Set(cats.map(([, gi]) => gi)); c.groups.forEach((g, gi) => { if (!g.missing && !g.unsorted && !g.multi) R.groups[gi].code = on.has(gi) ? sc.codes[cats.findIndex(([, i]) => i === gi)] : ''; }); R.cstyle = cs; return R; }, 'Codes set. Type in any box to change one.'); return; }
    if (d.hsort) { const how = d.hsort; hEdit(el, ({ c, full }) => { const R = full(); const pos = []; c.groups.forEach((g, gi) => { if (!g.missing && !g.unsorted && !g.multi) pos.push(gi); }); const items = pos.map((gi) => [R.groups[gi], c.groups[gi]]); items.sort((a, b) => (how === 'az' ? a[1].name.localeCompare(b[1].name) : b[1].n - a[1].n)); pos.forEach((gi, k) => { R.groups[gi] = items[k][0]; }); R.ordered = true; return R; }, how === 'az' ? 'Sorted A to Z.' : 'Sorted by rows, most first.'); return; }
    if (d.hscheme != null) { const k = +d.hscheme; hEdit(el, ({ c, full }) => { const s = c.schemes[k]; if (!s) return false; const R = full(); let i = 0; const used = c.kind === 'words' || c.kind === 'multi'; c.groups.forEach((g, gi) => { if (!g.missing && !g.unsorted && !g.multi) R.groups[gi].code = !used || g.n > 0 ? s.codes[i++] || '' : ''; }); return R; }, 'Codes set. Change any box to adjust.'); return; }
    if (d.hmcode != null) { const v = d.hmcode; hEdit(el, ({ full }) => { const R = full(); let m = R.groups.find((g) => g.missing); if (!m) { m = { name: 'Missing', missing: true, values: [] }; R.groups.push(m); } m.code = v; return R; }); return; }
    if (d.happrove) { const box = el.closest('#rt-res,#rt-pres'); const b = box._out.report.find((x) => x.type === 'groups'); const si = hSel(b); const c0 = b.cols[si];
      if (!c0.proposal) { const n = c0.validation ? c0.validation.errors.length : 0; toast(n ? `Fix ${n === 1 ? 'the blocking error' : `the ${n} blocking errors`} first.` : 'This column cannot be approved yet.'); return; }
      hEdit(el, () => { const R = RTHarm.tidyRecipe(c0.proposed); R.approved = true; R.approval = c0.proposal; R.history = [...(R.history || []), { rev: R.rev || 0, version: c0.proposal.version, at: c0.proposal.at, note: `Approved on ${c0.proposal.rows} rows`, approved: true }].slice(-20); return R; }, si < b.cols.length - 1 ? `Approved and applied "${c0.col}". Next column.` : `Approved and applied "${c0.col}".`, true); if (si < b.cols.length - 1) { HSEL[hKeyOf(b)] = si + 1; const nb = box._out.report.find((x) => x.type === 'groups'); if (nb) hRedraw(box, true); } return; }
    if (d.hcopygo) { const card = el.closest('.rt-hcopy'); const to = [...card.querySelectorAll('[data-hcopy]:checked')].map((x) => x.value); if (!to.length) { toast('Tick at least one column.'); return; } const box = el.closest('#rt-res,#rt-pres'); const tg = mapTarget(box); if (!tg) { toast('Open this step in the pipeline to change it.'); return; } migSeed(box, tg); const b = box._out.report.find((x) => x.type === 'groups'); const c = b.cols[hSel(b)]; const hk = hHistKey(box); (HHIST[hk] = HHIST[hk] || []).push(JSON.stringify(tg.params.recipes || null)); const R = RTHarm.tidyRecipe(RTHarm.recipeFrom(c)); const recipes = { ...(tg.params.recipes || {}), [c.col]: R }; for (const col of to) recipes[col] = { ...JSON.parse(JSON.stringify(R)), approved: false, approval: null, history: [], rev: 0, rid: '' }; tg.params.recipes = recipes; const cols = b.cols.map((x) => x.col); for (const col of to) if (!cols.includes(col)) cols.push(col); hSetCols(box, cols); toast(`Used for ${to.length} more ${to.length === 1 ? 'column' : 'columns'}. Check and approve each one.`); return; }
    if (d.hver != null) { const k = +d.hver; hEdit(el, ({ c }) => { const h = (c.history || [])[k]; if (!h || !h.recipe) return false; return { ...h.recipe, history: c.history, rev: c.rev, rid: c.rid, prev: null }; }, 'Brought back that version. Approve it to apply it.'); return; }
    if (d.hunapprove) { hEdit(el, ({ full }) => full(), 'Approval removed. The column is no longer changed.'); return; }
    if (d.hok) { hEdit(el, ({ full }) => full({ pinAll: true }), 'Every suggestion is confirmed. Approve the column when it looks right.'); return; }
    if (d.hconfirm) { const [gi, vi] = d.hconfirm.split(':').map(Number); hEdit(el, ({ c, full }) => { const v = c.groups[gi] && c.groups[gi].values[vi]; if (!v) return false; const R = full(); R.groups[gi].values.push(v[0]); return R; }, 'Confirmed.'); return; }
    if (d.hreset) { hEdit(el, ({ b, c }) => { delete HSTEP[hStepKey(b, c)]; delete HVIEW[hStepKey(b, c)]; return { groups: [], prev: hSnap(c, 'before Start over') }; }, 'This column is back to what TAL suggests.'); return; }
    if (d.hundo || d.hredo) { const box = el.closest('#rt-res,#rt-pres'); const tg = mapTarget(box); const hk = hHistKey(box); const from = d.hundo ? HHIST : HREDO, to = d.hundo ? HREDO : HHIST; const h = from[hk]; if (!tg || !h || !h.length) { toast(d.hundo ? 'Nothing to undo.' : 'Nothing to redo.'); return; } (to[hk] = to[hk] || []).push(JSON.stringify(tg.params.recipes || null)); const r = JSON.parse(h.pop()); tg.params.recipes = r; const y = window.scrollY; tg.rerun(); window.scrollTo(0, y); return; }
    if (d.hkeep) { const box = el.closest('#rt-res,#rt-pres'); const b = box._out.report.find((x) => x.type === 'groups'); const c = b.cols[hSel(b)]; const R = RTHarm.tidyRecipe(RTHarm.recipeFrom(c)); R.prev = null; const mine = myRecs(); const i = mine.findIndex((x) => x.name === c.col); const item = { name: c.col, recipe: R }; if (i >= 0) mine[i] = item; else mine.push(item); toast(saveMyRecs(mine) ? `Kept the "${c.col}" recipe in this browser. Pick it from "Use a kept recipe" on any column.` : 'This browser would not keep it. Use "Save the recipe file" instead.'); hRedraw(box); return; }
    if (d.hsavefile) { const box = el.closest('#rt-res,#rt-pres'); const b = box._out.report.find((x) => x.type === 'groups'); if (b && b.file) await saveBytes(b.file.name, b.file.data, b.file.mime); return; }
    if (d.hup != null || d.hdn != null) { const gi = +(d.hup != null ? d.hup : d.hdn), step = d.hup != null ? -1 : 1; hEdit(el, ({ c, full }) => { const R = full(); const ok = (g) => !g.missing && !g.unsorted && !g.multi && (g.n > 0 || !(c.kind === 'words' || c.kind === 'multi')); let to = gi + step; while (to >= 0 && to < c.groups.length && !ok(c.groups[to])) to += step; if (to < 0 || to >= c.groups.length) return false; [R.groups[gi], R.groups[to]] = [R.groups[to], R.groups[gi]]; if (c.srcUsed === 'groups') R.ordered = true; return R; }); return; }
    if (d.hpickgo) { const box = el.closest('#rt-res,#rt-pres'); const cols = [...box.querySelectorAll('[data-hpc]:checked')].map((x) => x.value); if (!cols.length) { toast('Tick at least one column.'); return; } hSetCols(box, cols); return; }
    if (d.mapreset) { mapEdit(el, (params) => { params.map = []; params.kinds = null; params.tpl = null; }); toast('Back to the built-in rules.'); return; }
    if (d.rtab) return;
    if (d.peek) { saveStepForm(); P.peek = P.peek === d.peek ? null : d.peek; P.adding = null; refreshFlow(); return; }
    if (d.addat != null) { saveStepForm(); P.adding = +d.addat; P.peek = null; P.pickq = ''; refreshFlow(); return; }
    if (d.pickadd) { addStep(d.pickadd, P.adding); refreshFlow(); return; }
    if (d.listadd) { const box = el.closest('.rt-f'); const list = box.querySelector('[data-k=list]'); const tool = S.view === 'tool' ? RT.byId[S.tool] : stepTool(P.steps[stepIndex(P.sel)]); const p = tool.params.find((x) => x.key === d.listadd); const inputs = S.view === 'tool' ? toolInputs(tool, tState(tool.id)) : stepInputsFor(stepIndex(P.sel)); const div = document.createElement('div'); div.innerHTML = listRowHtml(p, {}, list.children.length, inputs); list.appendChild(div.firstElementChild); return; }
    if (d.listdel) { el.closest('[data-li]').remove(); if (S.view === 'pipeline') saveStepForm(); return; }
    const act = d.act;
    if (!act && d.sel) { if (e.target.closest('.rt-ib')) return; saveStepForm(); P.sel = d.sel; P.peek = null; P.adding = null; refreshFlow(); return; }
    switch (act) {
      case 'runtool': runToolPage(); break;
      case 'saveout': await saveOut(el.closest('#rt-res,#rt-pres')); break;
      case 'savexlsx': { const [n, t] = shownTable(el.closest('#rt-res,#rt-pres')); await saveTables([{ name: n, table: t }], `${slug(n)}-${stamp()}`); break; }
      case 'savecsv': { const box = el.closest('#rt-res,#rt-pres'); const [n, t] = shownTable(box); await saveBytes(`${slug(n)}-${stamp()}.csv`, RT.csvBytes(t), 'text/csv'); break; }
      case 'keep': { const box = el.closest('#rt-res,#rt-pres'); const [n, t] = shownTable(box); const tn = box._out.tool ? box._out.tool.name : 'Result'; const k = wsAdd(`${tn}: ${n}`, RT.copy(t), 'kept result'); toast(`Kept as "${k}" in Data. It can now be used by any tool.`); renderSide(); break; }
      case 'savetable': await saveTables([{ name: d.t, table: S.ws.tables[d.t] }], slug(d.t)); break;
      case 'droptable': { delete S.ws.tables[d.t]; S.ws.order = S.ws.order.filter((x) => x !== d.t); if (S.ws.start === d.t) { S.ws.start = tableNames()[0] || ''; P.results = []; }
        for (const st of Object.values(S.toolState)) for (const k of Object.keys(st.inputs)) if (st.inputs[k] === d.t) delete st.inputs[k]; // tools and steps that used it ask again
        P.steps.forEach((s, i) => { for (const k of Object.keys(s.inputs)) if (s.inputs[k] === d.t) { s.inputs[k] = k === 'main' ? '@prev' : ''; stale(i); } });
        S.dataSel = ''; render(); break; }
      case 'rename': { const box = $('rt-dprev'); const h = box.querySelector('h2'); h.innerHTML = `<input class="rt-in" id="rt-rn" value="${esc(d.t)}" style="width:min(360px,60vw)"> <button class="rt-btn sm pri" data-act="rename2" data-t="${esc(d.t)}">Save name</button>`; $('rt-rn').focus(); break; }
      case 'rename2': { const nn = ($('rt-rn').value || '').trim(); if (!nn || nn === d.t) { drawDataPreview(); break; } if (S.ws.tables[nn]) { toast('A table already has that name.'); break; } S.ws.tables[nn] = S.ws.tables[d.t]; delete S.ws.tables[d.t]; S.ws.order = S.ws.order.map((x) => (x === d.t ? nn : x)); S.ws.source[nn] = S.ws.source[d.t]; if (S.ws.start === d.t) S.ws.start = nn; for (const s of P.steps) for (const k of Object.keys(s.inputs)) if (s.inputs[k] === d.t) s.inputs[k] = nn; for (const st of Object.values(S.toolState)) for (const k of Object.keys(st.inputs)) if (st.inputs[k] === d.t) st.inputs[k] = nn;
        const inLists = (tool, params) => { for (const p of tool ? tool.params : []) if (p.type === 'list' && Array.isArray(params[p.key])) for (const f of p.fields) if (f.type === 'table') for (const row of params[p.key]) if (row[f.key] === d.t) row[f.key] = nn; }; // tables named inside settings rows (Phenotype builder)
        for (const s of P.steps) inLists(stepTool(s), s.params); for (const [id, st] of Object.entries(S.toolState)) inLists(RT.byId[id], st.params);
        S.dataSel = nn; render(); break; }
      case 'pipestart': S.ws.start = d.t; P.results = []; go('pipeline'); break;
      case 'runall': runPipe(); break;
      case 'bgcancel': window.TalBg.cancel(); break;
      case 'runto': runPipe(+d.i); break;
      case 'dateans': { RT.dateAnswers = { ...RT.dateAnswers, [d.col]: d.o === 'dmy' ? 'dmy' : 'mdy' }; toast(`Dates in "${d.col}" will be read ${d.o === 'dmy' ? 'day first' : 'month first'}. Saved with the pipeline.`); if (d.where === 'pipe') runPipe(+d.i); else runToolPage(true); break; }
      case 'dateclear': RT.dateAnswers = {}; toast('Date answers cleared. TAL will ask again where a column could be read either way.'); render(); break;
      case 'saveall': await saveAllPipe(); break;
      case 'addend': saveStepForm(); P.adding = P.steps.length; P.peek = null; P.pickq = ''; refreshFlow(); break;
      case 'closepick': P.adding = null; refreshFlow(); break;
      case 'up': case 'down': { saveStepForm(); const i = +d.i, j = act === 'up' ? i - 1 : i + 1; [P.steps[i], P.steps[j]] = [P.steps[j], P.steps[i]]; stale(Math.min(i, j)); refreshFlow(); break; }
      case 'toggle': { const i = +d.i; P.steps[i].off = !P.steps[i].off; stale(i); refreshFlow(); break; }
      case 'dup': { saveStepForm(); const i = +d.i; const c = JSON.parse(JSON.stringify(P.steps[i])); c.id = uid(); P.steps.splice(i + 1, 0, c); stale(i + 1); P.sel = c.id; refreshFlow(); break; }
      case 'del': { const i = +d.i; const id = P.steps[i].id; P.steps.splice(i, 1); for (const s of P.steps) for (const k of Object.keys(s.inputs)) if ((s.inputs[k] || '').includes(id)) s.inputs[k] = k === 'main' ? '@prev' : ''; stale(i); P.sel = null; refreshFlow(); break; }
      case 'clearpipe': P.steps = []; P.results = []; P.sel = null; P.peek = null; P.name = 'My pipeline'; refreshFlow(); break;
      case 'savepipe': await saveBytes(`pipeline-settings-${stamp()}.json`, pipeJson(), 'application/json'); break;
      case 'menu': { const o = document.body.classList.toggle('nav-open'); document.querySelectorAll('.rt-top [data-act=menu]').forEach((b) => b.setAttribute('aria-expanded', String(o))); break; }
      case 'theme': themePref = d.t; try { localStorage.setItem('rt-theme', themePref); } catch (x) { /* ignore */ } applyTheme(); break;
      default: break;
    }
  });
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && el.matches('[role=button][data-go],[role=button][data-grp]')) { e.preventDefault(); el.click(); }
    if (e.key === 'Escape') { if (document.body.classList.contains('nav-open')) document.body.classList.remove('nav-open'); else if (S.view === 'pipeline' && (P.adding != null || P.peek)) { P.adding = null; P.peek = null; refreshFlow(); } }
    if (S.view === 'pipeline' && el.classList && el.classList.contains('rt-node') && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const i = +el.dataset.i; const j = e.key === 'ArrowUp' ? i - 1 : i + 1; if (j < 0 || j >= P.steps.length) return; [P.steps[i], P.steps[j]] = [P.steps[j], P.steps[i]]; stale(Math.min(i, j)); refreshFlow(); const n = document.querySelector(`.rt-node[data-i="${j}"]`); if (n) n.focus(); }
  });
  document.addEventListener('change', async (e) => {
    const el = e.target;
    if (el.dataset.import) { const f = [...el.files]; el.value = ''; if (f.length) await importInto(f, el.dataset.import, el); return; }
    if (el.id === 'rt-file') { await loadFiles([...el.files]); el.value = ''; return; }
    if (el.id === 'rt-dorder') { RT.dateOrder = el.value; return; }
    if (el.id === 'rt-start') { S.ws.start = el.value; P.results = []; refreshFlow(); return; }
    if (el.id === 'rt-templ') { if (el.value !== '') loadTemplate(+el.value); return; }
    if (el.id === 'rt-pipefile') { const f = el.files[0]; el.value = ''; if (!f) return; try { loadPipeJson(await f.text()); refreshFlow(); toast('Pipeline loaded. Check each step\'s tables, then run it.'); } catch (x) { toast(x.message); } return; }
    if (el.dataset.hgname) { const gi = +el.dataset.hgname, v = el.value.trim(); if (!v) { el.value = el.defaultValue; return; } hEdit(el, ({ c, full }) => { const R = full(); const other = c.groups.find((g, i) => i !== gi && g.name.toLowerCase() === v.toLowerCase()); R.groups[gi].name = v; if (other) toast(`Merged into "${other.name}".`); return R; }); return; }
    if (el.dataset.hmoveto != null && el.matches('[data-hmoveto]')) { const v = el.value; if (!v) return; const card = el.closest('.rt-hcard'); const sel = hPressed(card); if (!sel.length) return; hEdit(el, ({ c, full }) => hMove(full(), c, sel, v)); return; }
    if (el.matches('[data-hpile]')) { const v = el.value; hEdit(el, ({ full }) => { const R = full(); R.pileRule = v; return R; }, v === 'block' ? 'Unsorted entries must be sorted before approval.' : 'Write the reason, then approve.'); return; }
    if (el.matches('[data-hpilewhy]')) { const v = el.value.trim().slice(0, 300); hEdit(el, ({ full }) => { const R = full(); R.pileWhy = v; return R; }); return; }
    if (el.matches('[data-hpartial]')) { const v = el.value; hEdit(el, ({ full }) => { const R = full(); R.multiPartial = v; return R; }); return; }
    if (el.matches('[data-hout]')) { const v = el.value; hEdit(el, ({ full }) => { const R = full(); R.output = v; return R; }); return; }
    if (el.matches('[data-hgcode]')) { const gi = +el.dataset.hgcode, v = el.value.trim(); hEdit(el, ({ full }) => { const R = full(); R.groups[gi].code = v; return R; }); return; }
    if (el.matches('[data-hmissout]')) { const v = el.value; hEdit(el, ({ full }) => { const R = full(); R.missingOut = v; return R; }); return; }
    if (el.matches('[data-hkind]')) { const v = el.value; hEdit(el, ({ c, full }) => { const R = full(); return { ...R, type: v, src: 'auto', cuts: [], binPreset: null, dcuts: [], groups: R.groups.filter((g) => g.missing && g.values.length), prev: hSnap(c, 'before you changed how the column is read') }; }); return; }
    if (el.matches('[data-hsrc]')) { const v = el.value; hEdit(el, ({ c, full }) => { const R = full(); return { ...R, src: v, groups: R.groups.filter((g) => g.missing), prev: hSnap(c, 'before you changed where the categories come from') }; }, v === 'mine' ? 'Type your categories, then tap Add. Your earlier ones are kept.' : 'Your earlier categories are kept if you want them back.'); return; }
    if (el.matches('[data-hmerge]')) { const gi = +el.dataset.hmerge, to = el.value; if (to === '') return; hEdit(el, ({ c, full }) => { const R = full(); const ti = +to; if (!R.groups[ti] || ti === gi) return false; R.groups[ti].values.push(...R.groups[gi].values); const src = R.groups[gi]; R.groups[ti].also = [...(R.groups[ti].also || []), src.std || src.name, src.name, ...(src.also || [])]; R.groups.splice(gi, 1); return R; }, 'Merged.'); return; }
    if (el.matches('[data-hpickto]')) { const [gi, vi] = el.dataset.hpickto.split(':').map(Number); const v = el.value; if (v === '') return; hEdit(el, ({ c, full }) => hMove(full(), c, [[gi, vi]], v)); return; }
    if (el.matches('[data-hefilter]')) { hEntFilter(el.closest('.rt-hcard')); return; }
    if (el.matches('select[data-hcs]')) { const panel = el.closest('.rt-hstyle'); hEdit(el, ({ c, full }) => { const R = full(); R.cstyle = hReadStyle(panel, c); return R; }, undefined, true); return; }
    if (el.matches('[data-hmsplit]')) { const on = el.checked; hEdit(el, ({ full }) => { const R = full(); const MG = R.groups.filter((g) => g.missing); const rest = R.groups.filter((g) => !g.missing); const code = (MG.find((g) => g.code) || {}).code || '';
      if (on) { const by = new Map(RTHarm.MISS_TYPES.map(([t, nm]) => [t, { name: nm, missing: true, mtype: t, code, values: [] }])); for (const g of MG) for (const v of g.values) by.get(RTHarm.missType(v)).values.push(v); R.groups = [...rest, ...by.values()]; }
      else R.groups = [...rest, { name: 'Missing', missing: true, code, values: MG.flatMap((g) => g.values) }];
      R.missSplit = on; return R; }, on ? 'Missing answers are now kept apart by kind.' : 'Missing answers are one group again.'); return; }
    if (el.matches('[data-hsep]')) { const seps = [...el.closest('.rt-hseps').querySelectorAll('[data-hsep]:checked')].map((x) => x.value); hEdit(el, ({ full }) => { const R = full(); R.seps = seps; return R; }); return; }
    if (el.matches('[data-hmultiout]')) { const v = el.value; hEdit(el, ({ full }) => { const R = full(); R.multiOut = v; return R; }); return; }
    if (el.matches('[data-hordered]')) { const v = el.checked; hEdit(el, ({ full }) => { const R = full(); R.ordered = v; return R; }); return; }
    if (el.matches('[data-hcuts]')) { const cuts = el.value.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean).map(Number); if (cuts.some((x) => !Number.isFinite(x))) { toast('Type numbers only, separated by commas.'); return; } hEdit(el, ({ c, full }) => { const R = full(); return { ...R, cuts, binPreset: null, groups: R.groups.filter((g) => g.missing), prev: hSnap(c, 'before you changed the ranges') }; }); return; }
    if (el.matches('[data-hperiod]')) { const v = el.value; hEdit(el, ({ c, full }) => { const R = full(); return { ...R, period: v, groups: R.groups.filter((g) => g.missing), prev: hSnap(c, 'before you changed the periods') }; }, v === 'cuts' ? 'Type the dates that start each period below.' : undefined); return; }
    if (el.matches('[data-hdcuts]')) { const d = el.value.split(/[,;]+/).map((x) => x.trim()).filter(Boolean); const bad = d.filter((x) => RT.date(x) == null); if (bad.length) { toast(`Could not read ${bad[0]} as a date.`); return; } const iso = d.map((x) => RT.iso(RT.date(x))); hEdit(el, ({ c, full }) => { const R = full(); return { ...R, period: 'cuts', dcuts: iso, groups: R.groups.filter((g) => g.missing), prev: hSnap(c, 'before you changed the periods') }; }); return; }
    if (el.matches('[data-href]')) { const v = el.value; hEdit(el, ({ full }) => { const R = full(); R.ref = v; return R; }); return; }
    if (el.dataset.hcode != null && el.matches('[data-hcode]')) { const k = el.dataset.hcode, v = el.value.trim(); hEdit(el, ({ full }) => { const R = full(); const gi = R.groups.findIndex((g) => !g.unsorted && g.values.includes(k)); const name = v || k; if (gi >= 0 && R.groups[gi].values.length === 1) R.groups[gi].name = name; else { if (gi >= 0) R.groups[gi].values = R.groups[gi].values.filter((x) => x !== k); R.groups.push({ name, values: [k] }); } return R; }); return; }
    if (el.matches('[data-husesaved]')) { const x = myRecs()[+el.value]; if (!x) return; hEdit(el, ({ c }) => ({ ...x.recipe, approved: false, approval: null, prev: hSnap(c, 'before you used a kept recipe') }), `Used the kept "${x.name}" recipe. Look it over, then approve it for this table.`); return; }
    if (el.matches('[data-hload]')) { const f = el.files[0]; el.value = ''; if (!f) return; let list; try { list = RTHarm.recipesFromText(await f.text()); } catch (x) { toast(`That file could not be read as a recipe: ${x.message}`); return; } if (!list.length) { toast('That file has no groups in it.'); return; } hEdit(el, ({ c, b, recipes }) => { let n = 0; for (const x of list) { const col = b.cols.find((y) => x.column && y.col.toLowerCase() === String(x.column).toLowerCase()); if (col) { recipes[col.col] = { ...x.recipe, approved: false, approval: null }; n++; } } if (!n) recipes[c.col] = { ...list[0].recipe, approved: false, approval: null }; }, 'Recipe loaded. Look it over, then approve it for this table.'); return; }
    if (el.dataset.mapto) { const [bi, ri] = el.dataset.mapto.split(':').map(Number); mapEdit(el, (params, blk) => { const c = blk.cols[bi], raw = c.rows[ri][0]; const v = el.value.trim(); setMap(params, c.col, raw, /^\(?blank\)?$/i.test(v) || v === '' ? '' : v); }); return; }
    if (el.dataset.maptpl) { const bi = +el.dataset.maptpl, v = el.value; mapEdit(el, (params, blk) => { const c = blk.cols[bi]; let t = null; if (v.startsWith('pre:')) t = RTHarm.premade(v.slice(4)); else if (v.startsWith('my:')) { t = myTpls()[+v.slice(3)]; if (t) t = { ...RTHarm.tidyTemplate(t), edited: true }; } else if (v === 'new:groups') t = tplFromGroups(c); else if (v === 'new:empty') t = { ...RTHarm.tidyTemplate({ name: `${c.col} template`, base: null, cats: [], rest: 'group' }), edited: true }; else if (v === 'cur') return; setTpl(params, c.col, t); }); return; }
    if (el.dataset.tload) { const bi = +el.dataset.tload; const f = el.files[0]; el.value = ''; if (!f) return; let list; try { list = RTHarm.templateFromText(await f.text()); } catch (x) { toast(`That file could not be read as a template: ${x.message}`); return; } mapEdit(el, (params, blk) => { const c = blk.cols[bi]; const t = list.find((x) => x.column && String(x.column).toLowerCase() === c.col.toLowerCase()) || list[0]; setTpl(params, c.col, { ...t, edited: true }); }); const mine = myTpls(); for (const t of list) { const i = mine.findIndex((x) => x.name === t.name); if (i >= 0) mine[i] = t; else mine.push(t); } saveMyTpls(mine); toast(`Loaded ${list.length === 1 ? `the "${list[0].name}" template` : `${list.length} templates`} and added ${list.length === 1 ? 'it' : 'them'} to My templates.`); return; }
    if (el.dataset.mapkind) { const bi = +el.dataset.mapkind; mapEdit(el, (params, blk) => { params.kinds = { ...(params.kinds || {}), [blk.cols[bi].col]: el.value }; }); return; }
    if (el.dataset.mapload) { const f = el.files[0]; el.value = ''; if (!f) return; let rows; try { rows = RTHarm.mapFromText(await f.text()); } catch (x) { toast(`That file could not be read as a mapping: ${x.message}`); return; } if (!rows.length) { toast('That file has no mapping rows.'); return; } mapEdit(el, (params, blk) => { const one = blk.cols.length === 1 ? blk.cols[0].col : null; for (const r of rows) setMap(params, r.col === '*' && one ? one : r.col, r.from, r.to); }); toast(`Loaded ${rows.length} mapping rows.`); return; }
    if (el.dataset.inp) { const st = tState(S.tool); st.params = { ...st.params, ...readForm($('rt-toolform'), RT.byId[S.tool]) }; setInp(S.tool, el.dataset.inp, el.value); render(); return; }
    if (el.dataset.sinp) { saveStepForm(); setSinp(stepIndex(P.sel), el.dataset.sinp, el.value); refreshFlow(); return; }
    if (el.dataset.ltable) { const li = el.closest('[data-li]'); const tc = li.querySelector('[data-lf=col]'); if (tc) tc.innerHTML = colOpts(S.ws.tables[el.value], ''); }
    if (S.view === 'pipeline' && el.closest('#rt-sform')) saveStepForm();
    if (S.view === 'tool' && el.closest('#rt-toolform')) { const st = tState(S.tool); st.params = { ...st.params, ...readForm($('rt-toolform'), RT.byId[S.tool]) }; }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'rt-q') renderSide();
    if (e.target.dataset && e.target.dataset.hefind) { hEntFilter(e.target.closest('.rt-hcard')); return; }
    if (e.target.matches && e.target.matches('input[data-hcs]')) { hStylePreview(e.target.closest('.rt-hstyle')); return; }
    if (e.target.dataset && e.target.dataset.hfilter) { const q = e.target.value.trim().toLowerCase(); const card = e.target.closest('.rt-hcard'); card.querySelectorAll('.rt-hgrp').forEach((g, i) => { g.hidden = q ? !g.dataset.q.includes(q) : i >= 40; }); }
    if (e.target.dataset && e.target.dataset.mapfilter) { const q = e.target.value.trim().toLowerCase(); e.target.closest('.rt-map').querySelectorAll('tr[data-mr]').forEach((tr) => { tr.hidden = q && !tr.dataset.q.includes(q); }); }
    if (e.target.id === 'rt-pq') { P.pickq = e.target.value; const pos = e.target.selectionStart; drawPanel(); const q = $('rt-pq'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } }
  });
  // drag and drop of files onto the data page
  document.addEventListener('dragover', (e) => { const drop = e.target.closest && e.target.closest('#rt-drop,[data-dropto]'); if (drop) { e.preventDefault(); drop.classList.add('over'); } });
  document.addEventListener('dragleave', (e) => { const drop = e.target.closest && e.target.closest('#rt-drop,[data-dropto]'); if (drop) drop.classList.remove('over'); });
  document.addEventListener('drop', async (e) => {
    const drop = e.target.closest && e.target.closest('#rt-drop,[data-dropto]'); if (drop) { e.preventDefault(); drop.classList.remove('over'); const f = [...e.dataTransfer.files]; if (f.length) { if (drop.dataset.dropto) await importInto(f, drop.dataset.dropto, drop); else await loadFiles(f); } }
  });

  /* Pipeline drag and drop with pointer events, so it works with a mouse, a pen and touch.
     Mouse: drag a step card anywhere. Touch: drag the grip on the right of the card, or hold the card for a moment.
     Tools can also be dragged in from the sidebar or the "Add a step" list. Up and down buttons stay for keyboards. */
  const DND = { on: false };
  function dndSource(e) {
    if (S.view !== 'pipeline' || e.button > 0) return null;
    const t = e.target;
    const node = t.closest && t.closest('#rt-flow .rt-node');
    if (node) {
      const onGrip = !!t.closest('.handle');
      if (!onGrip && t.closest('button,select,input,textarea,a,label')) return null;
      return { kind: 'move', from: +node.dataset.i, el: node, grip: onGrip, label: (node.querySelector('.t') || node).textContent.replace(/\s+/g, ' ').trim() };
    }
    const item = t.closest && (t.closest('#rt-nav .rt-item[data-go^="tool:"]') || t.closest('#rt-nav .rt-item[data-go="lab"]') || t.closest('.rt-picker [data-pickadd]'));
    if (item && !t.closest('.plus')) {
      const id = item.dataset.pickadd || (item.dataset.go === 'lab' ? 'labs' : item.dataset.go.slice(5));
      const tool = RT.byId[id]; if (!tool || !tool.pipe) return null;
      return { kind: 'add', tool: id, el: item, grip: false, label: tool.name };
    }
    return null;
  }
  function dndSlots() {
    const nodes = [...document.querySelectorAll('#rt-flow .rt-node')];
    return nodes.map((n) => n.getBoundingClientRect());
  }
  function dndIndex(y) {
    const r = DND.rects; if (!r.length) return 0;
    for (let k = 0; k < r.length; k++) if (y < r[k].top + r[k].height / 2) return k;
    return r.length;
  }
  function dndOverFlow(x, y) {
    const f = $('rt-flow'); if (!f) return false;
    const b = f.getBoundingClientRect(); const pad = 48;
    return x >= b.left - pad && x <= b.right + pad && y >= b.top - pad && y <= b.bottom + pad + 40;
  }
  function dndBegin(x, y) {
    DND.on = true; DND.rects = dndSlots();
    document.body.classList.add('rt-dragging');
    if (DND.src.kind === 'move') DND.src.el.classList.add('drag');
    const g = document.createElement('div'); g.className = 'rt-ghost'; g.textContent = DND.src.kind === 'add' ? `Add: ${DND.src.label}` : DND.src.label; document.body.appendChild(g); DND.ghost = g;
    const line = document.createElement('div'); line.className = 'rt-dropline'; line.setAttribute('aria-hidden', 'true'); document.body.appendChild(line); DND.line = line;
    try { DND.src.el.setPointerCapture && DND.src.el.setPointerCapture(DND.pid); } catch (err) { /* ignore */ }
    dndMove(x, y);
  }
  function dndMove(x, y) {
    DND.x = x; DND.y = y;
    DND.ghost.style.transform = `translate(${x + 12}px, ${y + 10}px)`;
    const over = dndOverFlow(x, y); DND.over = over;
    const f = $('rt-flow');
    if (!over || !f) { DND.line.hidden = true; DND.idx = null; return; }
    DND.rects = dndSlots();
    const k = dndIndex(y), r = DND.rects, fb = f.getBoundingClientRect();
    let top;
    if (!r.length) top = fb.top + 4; else if (k === 0) top = r[0].top - 7; else if (k >= r.length) top = r[r.length - 1].bottom + 7; else top = (r[k - 1].bottom + r[k].top) / 2;
    const same = DND.src.kind === 'move' && (k === DND.src.from || k === DND.src.from + 1);
    DND.idx = k; DND.line.style.cssText = `top:${top - 2}px;left:${fb.left}px;width:${fb.width}px`; DND.line.hidden = same;
  }
  function dndScroll() {
    if (!DND.on) return;
    const m = 70, h = window.innerHeight;
    const dy = DND.y < m ? -Math.ceil((m - DND.y) / 5) : DND.y > h - m ? Math.ceil((DND.y - (h - m)) / 5) : 0;
    if (dy) { window.scrollBy(0, dy); dndMove(DND.x, DND.y); }
    DND.raf = requestAnimationFrame(dndScroll);
  }
  function dndEnd(commit) {
    clearTimeout(DND.hold);
    if (DND.raf) cancelAnimationFrame(DND.raf);
    const was = DND.on, src = DND.src, idx = DND.idx, over = DND.over;
    if (DND.ghost) DND.ghost.remove(); if (DND.line) DND.line.remove();
    if (src && src.el) src.el.classList.remove('drag');
    document.body.classList.remove('rt-dragging');
    Object.keys(DND).forEach((k) => delete DND[k]); DND.on = false;
    if (!was) return false;
    DND.justDragged = Date.now();
    if (!commit || !over || idx == null) return true;
    saveStepForm();
    if (src.kind === 'move') {
      let to = idx; if (to > src.from) to--;
      if (to === src.from) return true;
      const [st] = P.steps.splice(src.from, 1); P.steps.splice(to, 0, st); stale(Math.min(src.from, to)); P.sel = st.id;
      refreshFlow(); toast(`Moved to step ${to + 1}.`);
    } else {
      const st = addStep(src.tool, idx); if (st) { stale(idx); refreshFlow(); toast(`Added ${RT.byId[src.tool].name} as step ${idx + 1}.`); }
    }
    return true;
  }
  document.addEventListener('pointerdown', (e) => {
    if (DND.on || DND.src) return;
    const src = dndSource(e); if (!src) return;
    if (e.pointerType === 'touch' && !src.grip && src.kind === 'move') {
      // touch on the card: a short hold starts the drag, so normal scrolling still works
      DND.src = src; DND.pid = e.pointerId; DND.sx = e.clientX; DND.sy = e.clientY; DND.touchHold = true;
      DND.hold = setTimeout(() => { if (DND.src === src) { if (navigator.vibrate) try { navigator.vibrate(15); } catch (err) { /* ignore */ } dndBegin(DND.sx, DND.sy); DND.raf = requestAnimationFrame(dndScroll); } }, 380);
      return;
    }
    if (e.pointerType === 'touch' && src.kind === 'add') return; // sidebar on touch: use the + button
    DND.src = src; DND.pid = e.pointerId; DND.sx = e.clientX; DND.sy = e.clientY;
  });
  document.addEventListener('pointermove', (e) => {
    if (!DND.src || e.pointerId !== DND.pid) return;
    if (!DND.on) {
      const d = Math.hypot(e.clientX - DND.sx, e.clientY - DND.sy);
      if (DND.touchHold) { if (d > 10) { clearTimeout(DND.hold); delete DND.src; delete DND.touchHold; } return; }
      if (d < 6) return;
      dndBegin(e.clientX, e.clientY); DND.raf = requestAnimationFrame(dndScroll);
    } else { e.preventDefault(); dndMove(e.clientX, e.clientY); }
  }, { passive: false });
  document.addEventListener('pointerup', (e) => { if (!DND.src || (DND.pid != null && e.pointerId !== DND.pid)) return; if (DND.on) e.preventDefault(); dndEnd(true); });
  document.addEventListener('pointercancel', () => { if (DND.src) dndEnd(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && DND.on) { dndEnd(false); toast('Drag cancelled.'); } });
  // a drag ends with a click on the card; skip that click so it does not also select or open things
  document.addEventListener('click', (e) => { if (DND.justDragged && Date.now() - DND.justDragged < 350) { e.stopPropagation(); e.preventDefault(); delete DND.justDragged; } }, true);
  document.addEventListener('touchmove', (e) => { if (DND.on) e.preventDefault(); }, { passive: false });
  // touch: suppress the long-press menu on step cards while a hold may start a drag
  document.addEventListener('contextmenu', (e) => { if (DND.touchHold || DND.on) e.preventDefault(); });

  /* ---------------- start ---------------- */
  document.addEventListener('DOMContentLoaded', init);
  if (document.readyState !== 'loading') init();
  let started = false;
  function init() {
    if (started) return; started = true;
    applyTheme();
    const back = document.createElement('div'); back.className = 'rt-backbar';
    back.innerHTML = `<button class="rt-btn sm" data-go="home">← Toolkit home</button><span class="small muted">The full lab cleaner has its own steps, window tester and timelines. Its match step is also in the pipeline as "Match labs to anchor date".</span>`;
    $('labView').prepend(back);
    render();
  }
  // Built-in Figures page: shows how the figure engine reads a table. The figure editor registers its own page later.
  if (window.SGS && window.SGS.data) registerView('figdata', {
    label: 'Figure data check', icon: 'chart', group: 'figures', desc: 'How the figure engine reads each column: role, levels, missing values and a fingerprint',
    render(main, api) {
      const SG = window.SGS, names = api.names(); const sel = S.figTable && api.table(S.figTable) ? S.figTable : names[0];
      let body = '';
      if (sel) {
        try {
          const ref = SG.data.describeTable(api.table(sel), { kind: 'toolkit-table', name: sel, step: null }); const flags = RT.figFlags ? RT.figFlags(api.table(sel), ref) : [];
          body = `<div class="rt-tiles"><div class="rt-tile"><b>${fmtN(ref.nRows)}</b><span>rows</span></div><div class="rt-tile"><b>${ref.columns.length}</b><span>columns</span></div><div class="rt-tile"><b>${esc(ref.fingerprint.value.slice(0, 12))}</b><span>table fingerprint (SHA-256, first 12)</span></div></div>
            <div class="rt-tw" style="margin-top:12px"><table><tr><th>Column</th><th>Read as</th><th>Missing</th><th>Levels or note</th><th>TAL's check</th></tr>${ref.columns.map((c, k) => { const lv = c.levels ? RT.natSort(c.levels) : null; return `<tr><td>${esc(c.name)}</td><td>${esc(c.role)}</td><td class="n">${c.nMissing}</td><td>${esc(lv ? lv.slice(0, 8).join(', ') + (lv.length > 8 ? ` … (${lv.length})` : '') : c.nNonNumeric ? `${c.nNonNumeric} text entries left out of numbers` : c.coding ? 'coded 1 = event, 0 = other' : '')}</td><td class="small">${esc(flags[k] || '')}</td></tr>`; }).join('')}</table></div>
            ${flags.some(Boolean) ? `<p class="rt-warnbox small" style="margin-top:8px">${flags.filter(Boolean).length} column${flags.filter(Boolean).length > 1 ? 's are' : ' is'} read differently by the figure engine and the rest of TAL (see "TAL's check"). The engine's reading has not been changed yet; fix the column in TAL or check the plot.</p>` : ''}`;
        } catch (e) { body = `<p class="rt-err">${esc(e.message)}</p>`; }
      }
      main.innerHTML = `<div class="rt-toolhead"><span class="rt-bigic c-red">${ic('chart')}</span><div style="flex:1 1 400px"><p class="rt-kick"><span class="dot c-red"></span>Figures</p><h1 class="rt-h1">Figure data check</h1><p class="rt-lede" style="margin:0">Shows how the figure engine reads a table before you plot it: each column's type, its levels and missing values, and a fingerprint that later ties a figure to this exact data. The figure editor itself is still being built.</p></div></div>
        <div class="rt-card"><div class="rt-f" style="max-width:460px" data-dropto="fig"><b>Table</b><div class="rt-pickrow"><select id="rt-figt" aria-label="Table">${names.length ? names.map((n) => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('') : '<option value="">No tables loaded</option>'}</select>${importBtn('fig')}</div></div>
        ${body}
        <p class="small muted" style="margin:12px 0 0">Figure engine ${esc(SG.VERSION.app)} · statistics ${esc(SG.VERSION.stats)} · figure spec ${esc(SG.VERSION.schema)}</p></div>`;
      const s = main.querySelector('#rt-figt'); if (s) s.onchange = () => { S.figTable = s.value; render(); };
    },
  });
  window.RTApp = { S, go, render, runPipe, loadTemplate, templates: PIPE_TEMPLATES, importInto, toast, addStep, pipeJson, loadPipeJson, registerView, views: VIEWS, _dnd: { state: DND, end: dndEnd } };
})();
