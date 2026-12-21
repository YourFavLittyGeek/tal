/* Test-only page hooks. build.py adds this file and the made-up fixture tables to index.test.html, never to the product page.
   It gives the UI tests a way to fill the page: RTApp.loadSample(), and hidden buttons the tests click. */
(function () {
  const A = window.RTApp, S = A.S, RT = window.RT, ALA = window.ALA;
  const prefer = (tool, inp) => inp.key === 'list' ? [] : ({ labs: inp.key === 'main' ? ['Lab export'] : ['MRI dates'], merge: inp.key === 'main' ? ['Cohort'] : ['PHQ-9 survey'], diff: inp.key === 'main' ? ['Cohort v2'] : ['Cohort v1'], tvsplit: inp.key === 'main' ? ['Cohort'] : ['Medications'], index: ['Diagnoses'], exposure: inp.key === 'main' ? ['Stroke events', 'Cohort'] : inp.key === 'other' ? ['Medication orders', 'Medications'] : ['Encounters'], tte: inp.key === 'main' ? ['Cohort'] : [], pdc: ['Pharmacy fills'], harmonize: ['Cohort'], logic: ['Cohort'], dupes: ['Patient registry'], medsnorm: ['Medications'], phenotype: ['Cohort'], comorb: inp.key === 'main' ? ['Diagnoses'] : inp.key === 'icd' ? [] : ['Cohort'], riskscores: ['Cohort'], scales: ['PHQ-9 survey'], textmine: ['MRI reports'], testchoose: ['Cohort'], psm: ['Cohort'], sens: ['Cohort'], redcap: ['Cohort'], statsexport: ['Cohort'], deid: inp.key === 'main' ? ['MRI reports'] : [], lastenc: inp.key === 'main' ? ['Encounters'] : [] })[tool.id] || [];
  const EXAMPLES = {
    phenotype: { needs: ['Cohort', 'Diagnoses'], params: { crit: [{ label: 'Hypertension code', table: 'Diagnoses', col: 'ICD-10 Code', test: 'code', value: 'I10', n: 1 }, { label: 'Hypertension flag', table: 'Cohort', col: 'Hypertension', test: 'yes' }], idx: 'Index Date' } },
    sens: { needs: ['Cohort'], params: { out: 'ICH at follow-up', exp: 'Anticoagulant', covs: ['Age', 'Hypertension'], vars: [{ label: 'No covariates', kind: 'nocov' }, { label: 'Without implausible ages', kind: 'exclge', col: 'Age', value: '120' }, { label: 'Poor outcome (mRS 3 or more)', kind: 'ocut', col: 'mRS 90 days', value: '3' }] } },
    psm: { needs: ['Cohort'], params: { trt: 'Anticoagulant', covs: ['Age', 'Sex', 'Hypertension', 'Diabetes'] } },
    tvsplit: { needs: ['Cohort', 'Medications'], params: { ev: 'ICH at follow-up' } },
    // the sample Cohort writes sex as F, M, Female or Male; TAL no longer guesses which values mean female (second-pass fix M6)
    riskscores: { needs: ['Cohort'], params: { female: 'F, Female', male: 'M, Male' } },
  };
  const PIPE_TEMPLATES = [
    { name: 'Labs around the MRI date, then a cohort file', start: 'Lab export', steps: [{ tool: 'labs', inputs: { other: 'MRI dates' }, params: { before: 90, after: 30 } }, { tool: 'merge', inputs: { other: 'Cohort' }, params: { how: 'left' } }, { tool: 'riskscores', params: { female: 'F, Female', male: 'M, Male' } }, { tool: 'statsexport', params: { base: 'labs_cohort' } }] },
    { name: 'Cohort: comorbidity, drugs and follow-up time', start: 'Cohort', steps: [{ tool: 'harmonize', params: { cols: ['Smoking status', 'Race', 'Diabetes', 'Heart failure', 'Sex'] } }, { tool: 'exposure', params: { drugs: 'apixaban\nrivaroxaban\ndabigatran\nedoxaban\nwarfarin', label: 'DOAC or warfarin' }, inputs: { other: 'Medications' } }, { tool: 'tte', params: { edate: '' } }, { tool: 'logic' }] },
    { name: 'MRI reports: findings, then de-identify', start: 'MRI reports', steps: [{ tool: 'textmine' }, { tool: 'deid', params: { shift: true, scrub: ['Report Text'] } }] },
    { name: 'Matched analysis with sensitivity checks', start: 'Cohort', steps: [{ tool: 'harmonize', params: { cols: ['Diabetes', 'Heart failure', 'Sex'] } }, { tool: 'psm', params: { trt: 'Anticoagulant', covs: ['Age', 'Sex', 'Hypertension', 'Diabetes'] } }, { tool: 'sens', params: { out: 'ICH at follow-up', exp: 'Anticoagulant', covs: ['Age', 'Hypertension'], vars: [{ label: 'Unadjusted', kind: 'nocov' }, { label: 'Without implausible ages', kind: 'exclge', col: 'Age', value: '120' }, { label: 'Poor outcome (mRS 3 or more)', kind: 'ocut', col: 'mRS 90 days', value: '3' }] } }] },
  ];

  A.templates.splice(0, A.templates.length, ...PIPE_TEMPLATES);
  function loadSample() {
    const sw = RT.sampleWorkspace(); const had = new Set(S.ws.order);
    for (const [n, t] of Object.entries(sw.tables)) if (!S.ws.tables[n]) { S.ws.tables[n] = t; if (!had.has(n)) S.ws.order.push(n); S.ws.source[n] = 'fixture'; }
    if (!S.ws.start || !S.ws.tables[S.ws.start]) S.ws.start = 'Lab export';
    prefill(); if (S.view === 'home') A.go('data'); else A.render();
  }
  // the tables each tool is tested with
  function prefill() { for (const t of RT.tools) { const st = S.toolState[t.id] || (S.toolState[t.id] = { inputs: {}, params: {} }); for (const i of t.inputs) if (!st.inputs[i.key]) { const n = prefer(t, i).find((x) => S.ws.tables[x]); if (n) st.inputs[i.key] = n; } } }
  A.loadSample = loadSample; A.prefillSample = prefill;
  const sha = (b) => (window.SGS && window.SGS.util ? window.SGS.util.sha256(JSON.stringify(b)) : null);
  const ala = (books, msg) => { ALA.ui.reset(false); for (const { file, book } of books) ALA.ui.addBook(book, { ...file, sha256: sha(book) }); ALA._state.msg = msg; ALA._state.step = 'columns'; if (S.view === 'view') A.render(); };
  ALA.ui.loadSample = () => ala(ALA.sample.books(), 'Loaded the made-up example.');
  ALA.ui.loadFindingsSample = () => ala(ALA.sample.findingsBooks(), 'Loaded the made-up findings example.');
  ALA.ui.loadTreatmentSample = () => ala(ALA.sample.treatmentBooks(), 'Loaded the made-up treatment example.');
  const add = (attrs, fn) => { const b = document.createElement('button'); b.hidden = true; b.type = 'button'; for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v); b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); document.body.appendChild(b); };
  add({ 'data-act': 'sample' }, loadSample);
  add({ 'data-act': 'sampletext' }, () => { const f = document.getElementById('rt-toolform'); if (S.tool === 'numcheck') f.querySelector('[data-p=text]').value = RT.SAMPLE_TEXT.numcheck; else { f.querySelector('[data-p=body]').value = RT.SAMPLE_TEXT.body; f.querySelector('[data-p=refs]').value = RT.SAMPLE_TEXT.refs; } });
  add({ 'data-act': 'example' }, () => { const exm = EXAMPLES[S.tool]; if (!exm || !exm.needs.every((n) => S.ws.tables[n])) return; const st = S.toolState[S.tool]; st.inputs.main = exm.needs[0]; st.params = JSON.parse(JSON.stringify(exm.params)); A.render(); });
  add({ 'data-ala': 'sample' }, () => ALA.ui.loadSample()); add({ 'data-ala': 'sample-findings' }, () => ALA.ui.loadFindingsSample()); add({ 'data-ala': 'sample-treatment' }, () => ALA.ui.loadTreatmentSample());
  // Labs: the fixture workbook goes through the same path as a table picked from Data, with its raw Excel cells
  const book = () => { const s = window.makeSample(); return { name: 'fixture.xlsx', order: Object.keys(s), sheets: Object.fromEntries(Object.entries(s).map(([n, aoa]) => [n, { rows: window.materialize(aoa), offset: 0 }])) }; };
  add({ id: 'useSample' }, () => window.LabsUI.open(book()));
})();
