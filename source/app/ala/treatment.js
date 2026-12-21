/* ALA treatment (Phase 4): the kind of treatment, when it happened, and whether the report is the procedure itself.
   Spec section 5. Every result keeps the exact words and the rule that read them. Nothing here decides the treatment
   boundary on its own: timeline.js uses these readings.
   Rules:
   - Type comes only from words that name it (clip, coil, stent-assisted, balloon-assisted, flow diverter / Pipeline,
     stent, intrasaccular device, embolization, craniotomy...). Words that name a surgical and an endovascular type in the
     same clause give "several types named", for review. "Treated" alone gives "type not stated".
   - When:
       'this-exam'  the report is the procedure: past-tense performing words ("was performed", "were deployed",
                    "successful coil embolization"), or a PROCEDURE heading, in a report that is not a CTA or MRA, with no
                    history wording. Its date is the exam date (source "procedure report").
       'earlier'    history wording ("status post", "history of", "prior coiling", "previously clipped", "in 2019",
                    "2 years ago"), device seen on imaging ("coil mass", "clip artifact", "the coiled aneurysm"), or the
                    history or comparison section. The date is NOT known unless a full date is written next to it.
       'not-stated' neither.
   - A full written date ("2019-06-01", "June 1, 2019") next to the words is kept as a stated date. A year, a month and
     year, a day/month order that cannot be told, or "N years ago" is kept as an approximate date and never sets the
     boundary.
   - Attempted or aborted procedures are not counted as treatment, and hedged wording just before the treatment words
     ("possible prior coiling") is not either: both are kept for review (timeline.js makes them "may concern").
   - Retreatment and staged wording are flagged.
   Procedures table (D5): optional rows of MRN, date and procedure, with an optional location and status. Each row is
   read with the same type rules; a planned, cancelled or aborted row is not treatment. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const AN = ALA.anatomy || (isNode ? require('./anatomy.js') : null);
  const ING = ALA.ingest || (isNode ? require('./ingest.js') : null);
  const VERSION = 'treatment-1.3.0';

  const TYPES = {
    clipping: { label: 'Microsurgical clipping', group: 'surgical' },
    'surgical-other': { label: 'Other surgical procedure', group: 'surgical' },
    'surgery-unspecified': { label: 'Unspecified surgery', group: 'surgical' },
    coiling: { label: 'Coil embolization', group: 'endovascular' },
    'stent-assisted-coiling': { label: 'Stent-assisted coiling', group: 'endovascular' },
    'balloon-assisted-coiling': { label: 'Balloon-assisted coiling', group: 'endovascular' },
    'flow-diversion': { label: 'Flow diversion', group: 'endovascular' },
    stent: { label: 'Stent placement', group: 'endovascular' },
    'endovascular-other': { label: 'Other endovascular treatment', group: 'endovascular' },
    'endovascular-unspecified': { label: 'Unspecified catheter-based intervention', group: 'endovascular' },
    unspecified: { label: 'Treatment, type not stated', group: 'not stated' },
    several: { label: 'Several types named', group: 'not stated' },
  };
  const GROUP_LABEL = { surgical: 'Surgical', endovascular: 'Endovascular', 'not stated': 'Not stated' };
  // Endovascular types, most specific first. Rule ID TR-TYPE-<type>.
  const ENDO = [
    ['flow-diversion', /\bflow[- ]?diver(?:t|sion)\w*|\bpipeline(?:\s+(?:embolization\s+)?(?:device|flex|shield))?\b|\bPED\b|\bsurpass\b|\bFRED\b|\bsilk\s+(?:flow|stent|device)|\bp64\b/i],
    ['stent-assisted-coiling', /\bstent[- ](?:assisted|supported)\b|\bstent\w*\b[^.;]{0,40}\bcoil\w*|\bcoil\w*\b[^.;]{0,40}\bstent\w*/i],
    ['balloon-assisted-coiling', /\bballoon[- ](?:assisted|remodel+ing)\b/i],
    ['endovascular-other', /\bWEB\b|\bwoven\s+endobridge\b|\bintrasaccular\b|\bonyx\b|\bliquid\s+embolic\b/],
    ['coiling', /\bcoil\w*/i],
    ['stent', /\bstent\w*/i],
    ['endovascular-unspecified', /\bemboli[sz]\w*|\bendovascular\w*/i],
  ];
  const SURG = [
    ['clipping', /\bclip(?:s|ped|ping)?\b/i],
    ['surgical-other', /\b(?:wrap(?:ped|ping)?|trap(?:ped|ping)|bypass|excis\w+|ligat(?:ed|ion))\b/i],
    ['surgery-unspecified', /\bcraniotomy\b|\bsurg(?:ery|ical(?:ly)?)\b|\boperat(?:ed|ion|ive)\b|\bresect\w*/i],
  ];
  const UNSPEC = /\b(?:treated|repaired|treatment|secured)\b/i;
  // Procedures table only (ALA4-06): rows that are not aneurysm treatment
  const DIAGNOSTIC = /\bdiagnostic\b|\b(?:cerebral\s+|catheter\s+|carotid\s+|spinal\s+|four[- ]vessel\s+|4[- ]vessel\s+|six[- ]vessel\s+|6[- ]vessel\s+)?(?:angiogra\w*|arteriogra\w*)\b|\bDSA\b|\bCTA\b|\bMRA\b|\bMRI\b|\bCT\b|\bimaging\b|\bconsult\w*\b/i;
  const OTHER_PROC = /\b(?:lumbar\s+(?:puncture|drain)|LP|EVD|ventriculostomy|external\s+ventricular\s+drain\w*|(?:ventriculo-?peritoneal|VP|lumbo-?peritoneal|LP)\s+shunt|shunt\w*|endarterectomy|thrombectomy|thrombolysis|tPA|biops\w*|tumou?r|meningioma|AVM|arteriovenous|fistula|dAVF|ha?ematoma|evacuation|hemicraniectomy|craniectomy|decompressi\w*|tracheostomy|PEG|gastrostomy|central\s+line|venous\s+sinus|vertebroplasty|kyphoplasty|epistaxis|middle\s+meningeal|MMA|carotid\s+(?:artery\s+)?(?:stent\w*|angioplast\w*)|CAS|CEA|angioplasty|atheroscler\w*|stenos[ie]s|ICAD)\b/i; // carotid artery stenting added (ALA4F-07); atherosclerosis and stenosis added (ALA4F2-08)
  const PAO = /\bparent\s+(?:artery|vessel)\s+(?:occlusion|sacrifice)\b|\bvessel\s+sacrifice\b/i;
  const GENERIC = new Set(['endovascular-unspecified', 'surgery-unspecified', 'stent', 'unspecified']);

  // Type named in one stretch of text.
  function classify(t) {
    const s = String(t || '');
    let endo = null, surg = null;
    for (const [k, re] of ENDO) { const m = s.match(re); if (m) { endo = { type: k, words: m[0] }; break; } }
    for (const [k, re] of SURG) { const m = s.match(re); if (m) { surg = { type: k, words: m[0] }; break; } }
    if (endo && surg) return { type: 'several', label: TYPES.several.label, group: 'not stated', types: [endo.type, surg.type], words: `${endo.words}; ${surg.words}`, rule: 'TR-TYPE-SEVERAL' };
    const h = endo || surg;
    if (h) return { type: h.type, label: TYPES[h.type].label, group: TYPES[h.type].group, types: [h.type], words: h.words, rule: 'TR-TYPE-' + h.type };
    const u = s.match(UNSPEC);
    return { type: 'unspecified', label: TYPES.unspecified.label, group: 'not stated', types: [], words: u ? u[0] : '', rule: 'TR-TYPE-unspecified' };
  }

  // History wording anywhere in the clause, or right before the treatment words.
  const HIST_ANY = /\b(?:status\s+post|s\/p|history\s+of|h\/o|hx\s+of|in\s+the\s+past|(?:years?|months?|weeks?|days?)\s+ago|remote(?:ly)?)\b|\b(?:in|on|from|during|since)\s+(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:19|20)\d{2}\b/i;
  const HIST_NEAR = /\b(?:prior|previous(?:ly)?|old|known|earlier|former(?:ly)?|post-?)\s*(?:\w+[\s-]+){0,2}$/i;
  const DEVICE_SEEN = /\b(?:coil\s+(?:mass|pack|ball|artifacts?|loops?|compaction)|clip\s+artifacts?|surgical\s+clips?|aneurysm\s+clips?|(?:the|a|this|that)\s+(?:coiled|clipped|treated|stented|embolized)\b|(?:coiled|clipped|treated|embolized)\s+(?:\w+\s+){0,3}aneurysm|in\s+(?:stable|unchanged|expected|good|satisfactory)\s+position|(?:remains?|is|are)\s+in\s+place|in\s+place\b|post-?(?:coiling|clipping|embolization|treatment|procedur\w*|operative|surgical)\s+(?:change|appearance|artifact|state))/i;
  const PERFORMED = /\b(?:was|were|has\s+been|have\s+been)\s+(?:then\s+|subsequently\s+|successfully\s+|uneventfully\s+|safely\s+)*(?:performed|deployed|placed|delivered|inserted|detached|implanted|completed|carried\s+out|coiled|clipped|embolized|treated|secured)\b|\bsuccessful(?:ly)?\b|\b(?:deployment|placement|detachment)\s+of\b|\bwe\s+(?:performed|deployed|placed|treated)\b/i;
  const PROC_HEAD = /\b(?:procedures?(?:\s+performed)?|operations?|interventions?)\b/i;
  const ATTEMPT = /\b(?:attempt(?:ed|s)?|abort(?:ed)?|unsuccessful(?:ly)?|failed|abandon(?:ed)?|could\s+not\s+be\s+(?:coiled|clipped|treated|catheteri[sz]ed|accessed|reached|performed)|was\s+not\s+(?:possible|feasible|performed)|not\s+(?:treated|coiled)\s+because)\b/i;
  const HEDGE = /\b(?:possibl[ey]|probabl[ey]|presum(?:ed|ably)|question(?:able|ably)|suspect(?:ed)?|likely|may\s+have|might\s+have|appears?\s+to\s+have|cannot\s+(?:be\s+)?exclude\w*|uncertain|unclear)\b|\?/i;
  const RETREAT = /\bre-?treat\w*|\bre-?coil\w*|\bre-?embolization|\bre-?clip\w*|\badditional\s+coil(?:s|ing)?\b|\brepeat\s+(?:coil\w*|embolization|treatment|clipping|procedure)|\bsecond\s+(?:treatment|procedure|coiling|embolization)\b/i;
  const STAGED = /\bstaged\b|\b(?:first|second|1st|2nd)\s+stage\b|\bstage\s+(?:1|2|one|two|I|II)\b/i;

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  const pad = (n) => String(n).padStart(2, '0');
  const okDay = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
  // A date written in the text. Returns { date: 'YYYY-MM-DD' | '', approx: text | '', state: 'stated' | 'approximate' | '', raw } or null.
  function writtenDate(t) {
    const s = String(t || ''); let m;
    if ((m = s.match(/\b((?:19|20)\d{2})-(\d{1,2})-(\d{1,2})\b/)) && okDay(+m[1], +m[2], +m[3])) return { date: `${m[1]}-${pad(m[2])}-${pad(m[3])}`, state: 'stated', raw: m[0] };
    const mon = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
    if ((m = s.match(new RegExp(`\\b${mon}\\s+(\\d{1,2}),?\\s+((?:19|20)\\d{2})\\b`, 'i'))) && okDay(+m[3], MONTHS[m[1].toLowerCase()], +m[2])) return { date: `${m[3]}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(m[2])}`, state: 'stated', raw: m[0] };
    if ((m = s.match(new RegExp(`\\b(\\d{1,2})\\s+${mon},?\\s+((?:19|20)\\d{2})\\b`, 'i'))) && okDay(+m[3], MONTHS[m[2].toLowerCase()], +m[1])) return { date: `${m[3]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}`, state: 'stated', raw: m[0] };
    if ((m = s.match(/\b(\d{1,2})[/.](\d{1,2})[/.]((?:19|20)\d{2})\b/))) {
      const a = +m[1], b = +m[2], y = +m[3];
      if (a > 12 && b <= 12 && okDay(y, b, a)) return { date: `${y}-${pad(b)}-${pad(a)}`, state: 'stated', raw: m[0] };
      if (b > 12 && a <= 12 && okDay(y, a, b)) return { date: `${y}-${pad(a)}-${pad(b)}`, state: 'stated', raw: m[0] };
      if (a === b && okDay(y, a, b)) return { date: `${y}-${pad(a)}-${pad(b)}`, state: 'stated', raw: m[0] };
      return { date: '', state: 'approximate', raw: m[0], why: 'day/month order of the written date cannot be told' };
    }
    if ((m = s.match(new RegExp(`\\b${mon},?\\s+((?:19|20)\\d{2})\\b`, 'i')))) return { date: '', state: 'approximate', raw: m[0], why: 'only a month and year are written' };
    if ((m = s.match(/\b(?:in|on|from|during|since|of)\s+((?:19|20)\d{2})\b/i))) return { date: '', state: 'approximate', raw: m[0], why: 'only a year is written' };
    if ((m = s.match(/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|several|a\s+few)\s+(?:years?|months?|weeks?|days?)\s+ago\b/i))) return { date: '', state: 'approximate', raw: m[0], why: 'written as time before the exam' };
    return null;
  }

  // Reads one treatment wording in a clause. clauseText: the clause; at: index of the treatment words in the clause.
  // ctx: { section, sectionLabel, modality, reportDate }.
  function describe(clauseText, at, ctx) {
    const c = String(clauseText || ''); const o = ctx || {};
    const before = c.slice(0, Math.max(0, at || 0));
    const T = classify(c);
    const out = { type: T.type, typeLabel: T.label, group: T.group, types: T.types, typeWords: T.words, typeRule: T.rule, when: 'not-stated', whenRule: '', whenWhy: '', hedged: false, attempted: false, retreat: false, staged: false, written: null };
    out.written = writtenDate(c);
    if (ATTEMPT.test(c)) { out.attempted = true; out.whenRule = 'TR-ATTEMPTED'; out.whenWhy = 'attempted, aborted or not possible: not treatment'; return out; }
    const after = c.slice(Math.max(0, at || 0)).match(/^\S+\s*\?/);
    if (!DEVICE_SEEN.test(c) && (HEDGE.test(before.slice(-45)) || after)) { out.hedged = true; out.whenRule = 'TR-HEDGED'; out.whenWhy = 'uncertain wording ("possible", "probably", "?"): not taken as treatment'; }
    out.retreat = RETREAT.test(c); out.staged = STAGED.test(c);
    const hist = o.section === 'history' || o.section === 'comparison' || HIST_ANY.test(c) || HIST_NEAR.test(before) || DEVICE_SEEN.test(c);
    const proc = PERFORMED.test(c) || (o.sectionLabel && PROC_HEAD.test(o.sectionLabel) && o.section !== 'history');
    const noninvasive = o.modality === 'CTA' || o.modality === 'MRA';
    const writtenOther = out.written && out.written.state === 'stated' && o.reportDate && out.written.date !== o.reportDate;
    if (hist || writtenOther || (out.written && out.written.state === 'approximate')) { out.when = 'earlier'; out.whenRule = o.section === 'history' || o.section === 'comparison' ? 'TR-WHEN-SECTION' : DEVICE_SEEN.test(c) ? 'TR-WHEN-DEVICE' : 'TR-WHEN-HISTORY'; out.whenWhy = o.section === 'history' || o.section === 'comparison' ? `written in the ${o.section} section` : DEVICE_SEEN.test(c) ? 'treatment device or treated aneurysm seen on this exam' : 'history wording ("status post", "prior", a past date)'; }
    else if (proc && !noninvasive && !out.hedged) { out.when = 'this-exam'; out.whenRule = PERFORMED.test(c) ? 'TR-WHEN-PERFORMED' : 'TR-WHEN-PROC-HEADING'; out.whenWhy = PERFORMED.test(c) ? 'written as performed in this report' : 'under a procedure heading'; }
    else if (proc && noninvasive) { out.when = 'not-stated'; out.whenRule = 'TR-WHEN-NONINVASIVE'; out.whenWhy = `performing words in a ${o.modality} report, which is not a procedure: date not known`; }
    return out;
  }

  /* ---------- per-aneurysm summary ---------- */
  // records: treatment records of one aneurysm (kind 'treated'), each with { date, source, type, typeLabel, group, retreat, staged, ... }.
  function summarize(records, boundary) {
    const R = (records || []).filter((q) => q.kind === 'treated');
    const dated = R.filter((q) => q.date && q.source !== 'report words');
    const dates = [...new Set(dated.map((q) => q.date))].sort();
    const S = { firstDate: boundary && boundary.kind === 'known' ? boundary.date : '', firstDateState: boundary ? (boundary.kind === 'known' ? 'known' : boundary.kind === 'unknown' ? 'unknown' : 'none') : 'none',
      type: '', typeLabel: 'not stated', group: 'not stated', typeBasis: '', typesNamed: [], procedureDates: dates, nProcedures: dates.length, retreatment: 'none found', retreatmentDates: [], staged: false, disagreements: [], sources: [...new Set(R.map((q) => q.source))] };
    if (!R.length) { S.typeLabel = ''; return S; }
    // the first treatment's records: those on the first known date, or (no dated record) every record, since nothing tells them apart
    const firstSet = dates.length ? R.filter((q) => q.date === dates[0] && q.source !== 'report words') : R;
    const named = (set) => [...new Set(set.flatMap((q) => (q.type === 'several' ? q.types : q.type && q.type !== 'unspecified' ? [q.type] : [])))];
    const firstNamed = named(firstSet); S.typesNamed = named(R);
    // records of an unknown date may describe the first treatment too: use them only when the dated record names no type
    let basis = firstNamed, basisWhy = dates.length ? `the record(s) dated ${dates[0]}` : 'records with no date';
    if (!basis.length && dates.length) { basis = named(R.filter((q) => !q.date || q.source === 'report words')); basisWhy = `records with no date (the record dated ${dates[0]} names no type)`; }
    // a general type ("coiling") and a more specific one of the same family ("stent-assisted coiling") are one treatment
    const FAMILY = { coiling: ['stent-assisted-coiling', 'balloon-assisted-coiling'], stent: ['stent-assisted-coiling', 'flow-diversion'], 'endovascular-unspecified': ['coiling', 'stent-assisted-coiling', 'balloon-assisted-coiling', 'flow-diversion', 'stent', 'endovascular-other'], 'surgery-unspecified': ['clipping', 'surgical-other'] };
    const kept = basis.filter((t) => !basis.some((u) => u !== t && (FAMILY[t] || []).includes(u)));
    if (kept.length === 1) { S.type = kept[0]; S.typeLabel = TYPES[kept[0]].label; S.group = TYPES[kept[0]].group; S.typeBasis = basisWhy; }
    else if (kept.length > 1) {
      S.type = 'several'; S.typeLabel = TYPES.several.label; const groups = [...new Set(kept.map((t) => TYPES[t].group))]; S.group = groups.length === 1 ? groups[0] : 'not stated'; S.typeBasis = basisWhy;
      S.disagreements.push(`the records for the first treatment name different types: ${kept.map((t) => TYPES[t].label).join(', ')}`);
    } else { S.type = 'unspecified'; S.typeLabel = TYPES.unspecified.label; S.typeBasis = 'no record names the type'; }
    S.staged = R.some((q) => q.staged);
    if (dates.length > 1) { S.retreatmentDates = dates.slice(1); S.retreatment = S.staged ? 'staged' : 'performed'; }
    else if (R.some((q) => q.retreat)) S.retreatment = 'words only';
    return S;
  }

  /* ---------- procedures table (D5) ---------- */
  const PROC_FIELDS = [
    { key: 'mrn', label: 'MRN', required: true },
    { key: 'date', label: 'Procedure date', required: true },
    { key: 'procedure', label: 'Procedure', required: true },
    { key: 'location', label: 'Aneurysm location', required: false },
    { key: 'side', label: 'Side', required: false },
    { key: 'status', label: 'Status', required: false },
  ];
  const NOT_DONE = /\b(?:plan(?:ned|s)?|schedul\w*|cancel+ed|cancel+ation|postponed|deferred|abort(?:ed)?|attempt(?:ed)?|unsuccessful|failed|not\s+(?:done|performed)|declined|recommend\w*|proposed|pending)\b/i;
  function guessProcMapping(cols) {
    const pick = (res, not) => { for (const re of res) for (const c of cols) if (re.test(c) && !(not && not.test(c))) return c; return ''; };
    return { mrn: pick([/^\s*mrn\s*$/i, /(^|[^a-z])mrn([^a-z]|$)/i, /medical\s*record/i, /patient\s*(id|number|no)\b/i]), date: pick([/(procedure|treatment|surgery|operation)\s*date|date\s*of\s*(procedure|treatment|surgery)/i, /^\s*date\s*$/i, /date/i], /birth|\bdob\b/i), procedure: pick([/^\s*procedure\s*$/i, /procedure|treatment|intervention|operation/i], /date|status/i), location: pick([/location|site|aneurysm/i], /date/i), side: pick([/^\s*(side|laterality)\s*$/i]), status: pick([/status/i]) };
  }
  function checkProcMapping(cols, mp) {
    const p = []; const m = mp || {};
    for (const f of PROC_FIELDS) { if (f.required && !m[f.key]) p.push(`choose the ${f.label} column`); if (m[f.key] && !cols.includes(m[f.key])) p.push(`the ${f.label} column "${m[f.key]}" is not in this sheet`); }
    const used = PROC_FIELDS.map((f) => m[f.key]).filter(Boolean); if (new Set(used).size !== used.length) p.push('one column is chosen for two fields');
    return p;
  }
  // One procedures sheet -> { events, rows } (rows: every row with what was read and why it was or was not used).
  // plan: the date column plan from ingest.planDateColumn (its order must be set).
  function fromTable(src, mp, plan, today) {
    const J = (k) => (mp[k] ? src.cols.indexOf(mp[k]) : -1);
    const jm = J('mrn'), jd = J('date'), jp = J('procedure'), jl = J('location'), js = J('side'), jt = J('status');
    const events = [], rows = [];
    for (const row of src.rows) {
      const c = row.cells; const M = ING.readMrn(c[jm]); const D = ING.readDate(c[jd], plan.order, today);
      const proc = c[jp] == null ? '' : String(c[jp]); const status = jt >= 0 && c[jt] != null ? String(c[jt]) : '';
      const locText = [js >= 0 && c[js] != null ? String(c[js]) : '', jl >= 0 && c[jl] != null ? String(c[jl]) : ''].filter(Boolean).join(' ');
      const where = `${src.label}, row ${row.excelRow}`;
      const r = { where, excelRow: row.excelRow, mrn: M.mrn, date: D.date, dateState: D.state, procedure: proc, status, location: null, locationText: locText, type: '', typeLabel: '', used: false, why: '' };
      if (M.state !== 'ok') { r.why = 'MRN missing or not readable'; rows.push(r); continue; }
      if (!proc.trim()) { r.why = 'procedure is blank'; rows.push(r); continue; }
      if (NOT_DONE.test(status) || NOT_DONE.test(proc)) { r.why = 'planned, cancelled, attempted or not done: not treatment'; rows.push(r); continue; }
      const T = classify(proc);
      // ALA4-06 (the project owner's default, Dec 17): only a row that names an aneurysm treatment counts. A diagnostic or other
      // procedure, or another target, is listed as not used; a name that is not recognised is not used and sent to review.
      if (T.type === 'unspecified' && PAO.test(proc)) Object.assign(T, { type: 'endovascular-other', label: TYPES['endovascular-other'].label, group: 'endovascular', types: ['endovascular-other'], words: proc.match(PAO)[0], rule: 'TR-TYPE-endovascular-other' });
      r.type = T.type; r.typeLabel = T.label;
      const aneurysmWord = /\baneurysm\w*/i.test(proc);
      if (!aneurysmWord && OTHER_PROC.test(proc)) { r.why = 'another procedure or another target (' + proc.match(OTHER_PROC)[0] + '): not aneurysm treatment'; rows.push(r); continue; }
      if (T.type === 'unspecified' && (DIAGNOSTIC.test(proc) || !/\b(?:treat\w*|repair\w*|secur\w*)\b/i.test(proc) || !aneurysmWord)) {
        if (DIAGNOSTIC.test(proc)) r.why = 'diagnostic or other procedure: not aneurysm treatment';
        else { r.why = 'procedure not recognised as an aneurysm treatment: not used, check it'; r.review = true; }
        rows.push(r); continue;
      }
      // AN.locate returns a list of location phrases; only a cell that names exactly one artery is used as a location
      const one = (t) => { const Ls = AN.locate(t, 0, t.length).filter((L) => L && L.artery); return Ls.length === 1 ? Ls[0] : Ls.length > 1 ? 'several' : null; };
      let L1 = locText.trim() ? one(locText) : null; if (!L1) L1 = one(proc);
      if (L1 && L1 !== 'several') r.location = L1;
      // plain "embolization", "surgery", "stent" or "craniotomy" counts only when the row names an aneurysm or an aneurysm site
      if (GENERIC.has(T.type) && !aneurysmWord && !r.location) { r.why = `${T.label.toLowerCase()} with no aneurysm or aneurysm site named: not used, check it`; r.review = true; rows.push(r); continue; }
      const whys = [];
      if (D.state !== 'ok') whys.push('date missing or not readable: kept as a treatment with no date');
      if (!r.location) whys.push(L1 === 'several' ? 'names more than one aneurysm location: kept, but tied to no single aneurysm' : 'no aneurysm location: kept, but it names no single aneurysm');
      r.why = whys.join('; ');
      r.used = true;
      events.push({ eventId: `${src.sourceId}:${row.excelRow}`, mrn: M.mrn, date: D.state === 'ok' ? D.date : '', location: r.location, source: 'procedures table', procedure: proc, type: T.type, typeLabel: T.label, group: T.group, types: T.types, typeWords: T.words, retreat: RETREAT.test(proc), staged: STAGED.test(proc), where });
      rows.push(r);
    }
    return { events, rows };
  }

  const api = { VERSION, TYPES, GROUP_LABEL, PERFORMED, DEVICE_SEEN, classify, describe, writtenDate, summarize, PROC_FIELDS, guessProcMapping, checkProcMapping, fromTable, RETREAT, STAGED, HEDGE, ATTEMPT };
  ALA.treatment = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
