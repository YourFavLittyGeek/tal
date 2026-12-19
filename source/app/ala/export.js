/* ALA Phase 6: research exports (spec section 11) and the run record that goes with them. No DOM.
   build(built, store, opts) returns the sheets of one export workbook, the crosswalk sheets (pseudonymized exports
   only) and a manifest. Rules kept here:
   - Pseudonymized is the default (D8): patients are given by random study IDs (pseudo.js), the MRN-to-study-ID
     crosswalk is a separate file, and the file names, sheets and spreadsheet rows of each report move to the crosswalk.
     Every sheet is labelled "Pseudonymized — not de-identified". Identifiable exports say IDENTIFIABLE instead.
   - Software results are never exported as confirmed: every software column says "software", every reviewed value
     says who reviewed it, and the two are side by side; a value a reviewer did not change is not called reviewed.
   - One row per patient in Patients (a patient is never counted twice) and one row per aneurysm in Aneurysms
     (aneurysms are never combined). Counts come from stats.js, the same code as the dashboard.
   - Report sentences are left out unless the user asks for them; when asked for, only the sentences used as evidence
     are exported, and in a pseudonymized export the patient's MRN and long numbers are taken out of them.
   - Missing is never negative: "no treatment found" stays that, never "untreated". */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const req = (n, f) => ALA[n] || (isNode ? require(f) : null);
  const REV = req('review', './review.js'), ST = req('stats', './stats.js'), PS = req('pseudo', './pseudo.js'), PT = req('pretreat', './pretreat.js');
  const VERSION = 'export-1.4.2'; // 1.4.2: fix2 audit B N-3; 1.4.1: fixes audit FB-4, FB-5, FB-7, FC-9
  const IDENT_LABEL = 'IDENTIFIABLE — contains MRNs and report locations';
  const FIELD_ORDER = ['identification', 'location', 'side', 'pretreatCategory', 'growth', 'treatment', 'treatmentDate', 'treatmentType', 'postStatus'];
  const FLABEL = { identification: 'Aneurysm identification', location: 'Location', side: 'Laterality', pretreatCategory: 'Pretreatment category', growth: 'Suspected growth before treatment', treatment: 'Treatment', treatmentDate: 'Treatment date', treatmentType: 'Treatment type', postStatus: 'Latest status after treatment' };
  const SIDE = { L: 'left', R: 'right', B: 'bilateral', M: 'midline' };
  const PLACE = { pre: 'before treatment', post: 'after treatment', treatment: 'treatment exam', uncertain: 'not known' };
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const yn = (b) => (b ? 'yes' : 'no');
  const j = (a, sep) => (a || []).filter((x) => x != null && x !== '').join(sep || '; ');
  const show = (v) => (v == null || v === '' ? '' : Array.isArray(v) ? v.join(' x ') + ' mm' : String(v));
  const mm = (v) => (typeof v === 'number' ? `${v} mm` : show(v));

  // Phase 7 B3: `${mrn}|${aneurysmId}` of the analysis used -> { lab, from } (empty when no review decision re-ran it)
  function relabelOf(built) {
    const num = (aid) => String(aid).split('-').pop();
    const relabel = new Map();
    const LR = built.longit, LS = built.longitMachine;
    if (LR && LS && LR !== LS) {
      const swBy = new Map(LS.patients.map((p) => [String(p.mrn), p.aneurysms]));
      for (const p of LR.patients) {
        const swA = swBy.get(String(p.mrn)) || [];
        const cand = p.aneurysms.map((a, i) => {
          const mine = new Set(a.observations.map((o) => o.obsId));
          const ov = swA.map((s) => ({ s, n: s.observations.filter((o) => mine.has(o.obsId)).length })).filter((x) => x.n > 0);
          ov.sort((x, y) => y.n - x.n);
          return { a, i, best: ov.length ? ov[0] : null, from: ov.map((x) => num(x.s.aneurysmId)) };
        });
        const owner = new Map(); // software number -> re-run aneurysm with the most shared exams (first on a tie)
        for (const c of cand) if (c.best) { const b = num(c.best.s.aneurysmId); const o = owner.get(b); if (!o || c.best.n > o.best.n) owner.set(b, c); }
        // fixes audit FB-4: the part that keeps the software aneurysm's first exam keeps its number (its aneurysm-level
        // review decisions are attached to that exam); a part split off it is "b", "c"
        for (const sw of swA) { const a0 = sw.observations && sw.observations.length ? sw.observations[0].obsId : null; const c = a0 && cand.find((x) => x.a.observations.some((o) => o.obsId === a0)); if (c && c.best && num(c.best.s.aneurysmId) === num(sw.aneurysmId)) owner.set(num(sw.aneurysmId), c); }
        const used = new Map(); let r = 0;
        for (const c of cand) {
          let lab;
          if (!c.best) lab = `N${++r}`; // fixes audit FB-7: "N" for a new aneurysm, so a pseudonymized ID never reads like an exam ID (-R1)
          else { const b = num(c.best.s.aneurysmId); if (owner.get(b) === c) lab = b; else { const k = (used.get(b) || 0) + 1; used.set(b, k); lab = `${b}${String.fromCharCode(97 + k)}`; } }
          relabel.set(`${p.mrn}|${c.a.aneurysmId}`, { lab, from: c.from });
        }
      }
    }
    return relabel;
  }

  // ---------- identifiers ----------
  function idMaker(built, opts) {
    const pseudo = opts.pseudonymize !== false;
    const cw = opts.crosswalk || null;
    if (pseudo && !cw) throw new Error('A pseudonymized export needs a crosswalk.');
    const reports = new Map(built.reports.map((r) => [r.reportId, r]));
    const pid = (mrn) => (pseudo ? PS.studyId(cw, mrn) || '(no study ID)' : String(mrn));
    const hasId = (mrn) => !pseudo || !!PS.studyId(cw, mrn);
    // exam reference: the report's place in the patient's timeline in a pseudonymized export (no file or row in it)
    const examRef = new Map(); const examRows = []; let u = 0;
    for (const p of built.cohort.patients) (p.timeline || []).forEach((e, i) => {
      const ref = pseudo ? `${pid(p.mrn)}-R${i + 1}` : e.reportId; examRef.set(e.reportId, ref);
      const r = reports.get(e.reportId) || {};
      examRows.push([ref, pid(p.mrn), e.reportId, r.fileName || '', r.sheet || '', r.excelRow == null ? '' : r.excelRow, r.sourceLabel || '']);
    });
    for (const r of built.reports) if (!examRef.has(r.reportId)) { const ref = pseudo ? `U${++u}` : r.reportId; examRef.set(r.reportId, ref); examRows.push([ref, '', r.reportId, r.fileName || '', r.sheet || '', r.excelRow == null ? '' : r.excelRow, r.sourceLabel || '']); }
    const ex = (rid) => (rid ? examRef.get(rid) || (pseudo ? '(not in this import)' : rid) : '');
    // aneurysm label: the study ID and the aneurysm's number, so the patient index (P0001, MRN order) is not exported
    // Phase 7 B3: after a review decision re-ran the analysis, each re-run aneurysm is named after the software aneurysm
    // it shares most exams with (A1); a second part split off it is A1b, A1c; one with no software exam is R1. So one ID
    // names one aneurysm in every sheet, and "From software aneurysm" says where each re-run aneurysm came from.
    const num = (aid) => String(aid).split('-').pop();
    const relabel = relabelOf(built);
    // which: 'machine' for the analysis with no review decision (the software-only sheet), otherwise the analysis used
    const anId = (mrn, aid, which) => {
      const R = which === 'machine' ? null : relabel.get(`${mrn}|${aid}`);
      const n = R ? R.lab : num(aid);
      return pseudo ? `${pid(mrn)}-${n}` : R ? `${String(aid).replace(/-[^-]*$/, '')}-${n}` : aid;
    };
    const fromSw = (mrn, aid) => { const R = relabel.get(`${mrn}|${aid}`); return R ? R.from.map((n) => anId(mrn, n.startsWith('A') ? `${String(aid).replace(/-[^-]*$/, '')}-${n}` : n, 'machine')).join(', ') || 'none (no exam of a software aneurysm)' : ''; };
    const label = (mrn, aid, which) => anId(mrn, aid, which).split('-').pop();
    const trackMap = new Map(), trackMapM = new Map();
    if (built.longitMachine) for (const p of built.longitMachine.patients) for (const a of p.aneurysms) trackMapM.set(a.aneurysmId, anId(p.mrn, a.aneurysmId, 'machine'));
    if (built.longit) for (const p of built.longit.patients) for (const a of p.aneurysms) trackMap.set(a.aneurysmId, anId(p.mrn, a.aneurysmId));
    // procedures-table rows: numbered per patient in the order of the procedures table, from the import alone, so a review
    // decision that re-runs the analysis cannot change which row is T1 or T2 (the crosswalk keeps matching the export)
    const evRef = new Map(); const evN = new Map();
    const addEv = (mrn, id) => { const k = pid(mrn); const n = (evN.get(k) || 0) + 1; evN.set(k, n); const ref = `${k}-T${n}`; evRef.set(id, ref); examRows.push([ref, k, id, '', '', '', 'procedures table row']); };
    if (pseudo) for (const e of (built.procedures && built.procedures.events) || []) if (e.eventId && !evRef.has(e.eventId) && hasId(e.mrn)) addEv(e.mrn, e.eventId);
    const evId = (mrn, id) => { if (!pseudo) return id; if (!evRef.has(id)) addEv(mrn, id); return evRef.get(id); };
    // IDs inside text written by the analysis or the review (report IDs, observation and measurement IDs, aneurysm IDs)
    const tr = (s, mrn, which) => {
      if (s == null) return '';
      let t = typeof s === 'string' ? s : JSON.stringify(s);
      if (!pseudo) return t;
      const TM = which === 'machine' ? trackMapM : trackMap;
      t = t.replace(/R[0-9a-f]{12}/g, (x) => examRef.get(x) || 'R?').replace(/P\d{4,}-A\d+/g, (x) => TM.get(x) || trackMapM.get(x) || 'A?');
      return mrn != null ? PS.scrub(t, mrn, pid(mrn)) : t;
    };
    const crosswalkExams = { cols: ['Exam ID', 'Study ID', 'Report ID', 'File', 'Sheet', 'Excel row', 'Source'], rows: examRows };
    return { pseudo, cw, pid, hasId, ex, anId, evId, tr, crosswalkExams, reports, relabeled: relabel.size > 0, fromSw, label };
  }

  // the evidence sentence of a report, or '' when sentences are not exported
  function sentenceOf(built, opts, ids, rid, idx, mrn) {
    if (opts.excerpts !== 'sentences' || idx == null || !built.extraction) return '';
    const x = built.extraction.byId.get(rid); const s = x && x.sentences ? x.sentences.find((q) => q.idx === idx) || x.sentences[idx] : null;
    if (!s) return '';
    return ids.pseudo ? PS.scrub(s.text, mrn, ids.pid(mrn)) : s.text;
  }

  // ---------- per-aneurysm details (from the analysis result, not re-derived) ----------
  function sizesText(o) {
    if (!PT || !o.current) return '';
    const sz = PT.sizesOf(o); return [...sz.map.values()].map((v) => `${v.key}: ${mm(v.value)}${v.conflict ? ' (two sizes in one exam)' : ''}`).join('; ');
  }
  function cmpText(c) {
    const fr = `${c.fromDate || '?'} ${c.fromModality || ''}`.trim(), to = `${c.toDate || '?'} ${c.toModality || ''}`.trim();
    return `${fr} to ${to}, ${c.key}: ${mm(c.from)} to ${mm(c.to)}${c.comparable ? `${c.deltaMm != null ? ` (${c.deltaMm > 0 ? '+' : ''}${Math.round(c.deltaMm * 10) / 10} mm)` : ''}${c.approvedBy ? `, comparison allowed by ${c.approvedBy}` : ''}` : `, not compared: ${c.whyNot}`}`;
  }
  const residualEver = (pt) => !!pt && pt.followups.some((q) => /^residual/.test(q.status || ''));

  function aneurysmRows(built, L, res, ids, opts, withReview, rerunBy, which) {
    const rows = [];
    const T = (x, mrn) => ids.tr(x, mrn, which);
    if (!L) return rows;
    for (const p of L.patients) for (const a of p.aneurysms) {
      const k = `${p.mrn}|${a.aneurysmId}`; const eff = res ? res.aneurysms.get(k) : null;
      const M = REV.aneurysmMachine(a); const F = eff ? eff.fields : {};
      const v = ST.anValues(a, withReview ? eff : null);
      const pre = a.observations.filter((o) => o.phase === 'pre');
      const pt = a.posttreatment; const ts = a.treatmentSummary;
      const fieldCells = [];
      for (const f of FIELD_ORDER) {
        const x = F[f]; const w = res && res.warnings ? res.warnings.find((q) => q.mrn === p.mrn && q.aneurysmId === a.aneurysmId && q.field === f) : null;
        fieldCells.push(show(M[f]));
        if (withReview) fieldCells.push(x && x.conflict ? 'decision not used (see Review decisions)' : x && x.source === 'reviewed' ? `${ids.tr(show(x.effective), p.mrn)} (reviewed ${x.decision.reviewer}, ${x.decision.decisionId})${w ? '; check: ' + ids.tr(w.why) : ''}` : '');
      }
      const ev = [];
      if (opts.excerpts === 'sentences') {
        for (const o of a.observations) { const s = sentenceOf(built, opts, ids, o.reportId, o.sentenceIdx, p.mrn); if (s) ev.push(`${ids.ex(o.reportId)}: ${s}`); }
      }
      const fieldRev = !eff ? '' : Object.values(eff.fields).some((x) => x.source === 'reviewed') ? `reviewed: ${Object.entries(eff.fields).filter(([, x]) => x.source === 'reviewed').map(([f]) => FLABEL[f] || f).join(', ')}` : '';
      const rr = rerunBy ? rerunBy.get(String(p.mrn)) || [] : [];
      const rerunText = rr.length ? `analysis re-run with ${rr.length === 1 ? 'review decision' : 'review decisions'} ${rr.join(', ')} for this patient` : '';
      const revStatus = !withReview ? '' : [fieldRev, rerunText].filter(Boolean).join('; ') || 'not reviewed';
      rows.push([ids.pid(p.mrn), ids.anId(p.mrn, a.aneurysmId, which), ...(withReview && ids.showFrom ? [ids.fromSw(p.mrn, a.aneurysmId)] : []), a.nExams, a.firstDate || '', a.lastDate || '', j([...new Set(a.observations.map((o) => o.modality).filter(Boolean))], ', '),
        a.location ? a.location.artery || '' : '', a.location ? a.location.segment || '' : '', a.location ? SIDE[a.location.side] || 'unknown' : 'unknown',
        ...fieldCells,
        pre.length, j(pre.map((o) => { const s = sizesText(o); return s ? `${o.date || 'no date'} ${o.modality || ''}: ${s}` : ''; })),
        j(((a.pretreatment && a.pretreatment.comparisons) || []).map(cmpText)), j(pre.map((o) => o.date)), T(j((a.pretreatment && a.pretreatment.reasons) || [])),
        ts ? j(ts.procedureDates, ', ') : '', ts ? ts.retreatment || '' : '', ts ? yn(ts.staged) : '', ts ? j(ts.sources, ', ') : '',
        pt ? pt.followups.length : '', pt && pt.latest ? pt.latest.date || '' : '', pt && pt.latest ? pt.latest.statusLabel || '' : '', pt ? T(pt.categoryReason || '') : '',
        pt ? yn(residualEver(pt)) : '', pt ? yn(pt.recurrenceEver) : '', pt ? yn(pt.stable) : '',
        yn(v.incomplete), a.definite ? 'definite wording at least once' : 'uncertain or historical wording only', T(j(a.needsReview), p.mrn),
        ...(withReview ? [revStatus] : []), ...(opts.excerpts === 'sentences' ? [j(ev, ' | ')] : [])]);
    }
    return rows;
  }
  // sw names where the values come from: 'software', or, after a review decision re-ran the analysis, the re-run
  const SW_RERUN = 'software re-run with review decisions';
  function aneurysmCols(opts, withReview, sw, relabeled) {
    sw = sw || 'software';
    const fc = []; for (const f of FIELD_ORDER) { fc.push(`${FLABEL[f]} (${sw})`); if (withReview) fc.push(`${FLABEL[f]} (reviewed)`); }
    return ['Patient', 'Aneurysm', ...(withReview && relabeled ? ['From software aneurysm'] : []), 'Exams', 'First exam', 'Last exam', 'Modalities', `Artery (${sw})`, `Segment (${sw})`, `Side (${sw})`, ...fc,
      `Exams before treatment (${sw})`, `Sizes before treatment (${sw})`, `Size comparisons (${sw})`, 'Measurement dates before treatment', `Pretreatment category reasons (${sw})`,
      `Treatment dates (${sw})`, `Retreatment (${sw})`, `Staged (${sw})`, 'Treatment found in', 'Follow-up exams after treatment', 'Latest follow-up date', `Latest status after treatment (${sw})`, `Status reason (${sw})`,
      `Residual filling ever (${sw})`, `Recurrence or recanalization ever (${sw})`, `Stable after treatment (${sw})`, 'Incomplete information', 'Wording (confidence)', `Items to review (${sw})`,
      ...(withReview ? ['Review status'] : []), ...(opts.excerpts === 'sentences' ? ['Evidence sentences'] : [])];
  }

  // ---------- the workbook ----------
  function build(built, store, opts) {
    opts = Object.assign({ pseudonymize: true, excerpts: 'none' }, opts || {});
    if (!built || !built.cohort) throw new Error('Nothing is built yet.');
    if (!REV || !ST || !PS) throw new Error('The review, stats and pseudonym modules are needed.');
    const ids = idMaker(built, opts);
    const label = ids.pseudo ? PS.LABEL : IDENT_LABEL;
    const now = (opts.now || (() => new Date().toISOString()))();
    const L = built.longit, LM = built.longitMachine || built.longit;
    // Phase 7 B8: with no analysis result there is nothing true to write (counts would read as 0)
    if (!L) throw new Error(LM ? 'The analysis with the review decisions could not run, so there is nothing to export. Withdraw the last review decision on step 10 (or see the message there), then save the export.' : 'The analysis is not available, so there is nothing to export. Build again before saving an export.'); // fixes audit FB-6
    const res = store && L ? REV.resolve(store, L, built) : null;
    // decisions in force that the analysis could not use (an observation not in this data, no effect, or a conflict)
    const notUsed = new Map(); if (res) { for (const x of res.orphans) notUsed.set(x.decision.decisionId, `not used: ${x.why}`); for (const x of res.notApplied) notUsed.set(x.decision.decisionId, `not used: ${x.why}`); for (const x of res.conflicts) for (const d of x.decisions) notUsed.set(d.decisionId, `not used: ${x.why}`); }
    const dash = ST.dashboard(built, store);
    const act = store ? REV.active(store) : new Map();
    // the decisions that re-ran the analysis, per patient (links, an exam's place against treatment, size comparisons)
    // (only decisions the analysis used; the columns say "re-run" only when such a decision exists)
    const rerunBy = new Map();
    if (L && LM && L !== LM) for (const d of act.values()) if ((d.kind === 'link' || d.kind === 'phase' || d.kind === 'compare') && !notUsed.has(d.decisionId)) { const k = String(d.mrn || ''); if (!rerunBy.has(k)) rerunBy.set(k, []); rerunBy.get(k).push(d.decisionId); }
    const reran = rerunBy.size > 0;
    const SW = reran ? SW_RERUN : 'software';

    // Cohort summary (statistical summary: both columns, with denominators and definitions)
    const pc = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : '');
    const sumRows = [];
    const addRow = (grp, r) => sumRows.push([grp, r.label, r.machine, r.of ? r.of.machine : '', r.of ? pc(r.machine, r.of.machine) : '', r.reviewed, r.of ? r.of.reviewed : '', r.of ? pc(r.reviewed, r.of.reviewed) : '', r.of ? r.of.label : '', r.def || '']);
    dash.cohort.forEach((r) => addRow('Cohort', r)); dash.pre.forEach((r) => addRow('Before treatment (aneurysms)', r)); dash.post.forEach((r) => addRow('After treatment (treated aneurysms)', r));
    sumRows.push(['Growth', 'Suspected growth (software category)', dash.growth.suspected.machine, dash.machine.aneurysms, pc(dash.growth.suspected.machine, dash.machine.aneurysms), dash.growth.suspected.reviewed, dash.reviewed.aneurysms, pc(dash.growth.suspected.reviewed, dash.reviewed.aneurysms), 'aneurysms', 'Possible interval enlargement plus Quantitative increase. Not confirmed growth.']);
    sumRows.push(['Growth', 'Growth confirmed by a reviewer', '', '', '', dash.growth.confirmed, dash.reviewed.aneurysms, pc(dash.growth.confirmed, dash.reviewed.aneurysms), 'aneurysms', 'A reviewer decided the suspected growth is confirmed. Only reviewer decisions count here; the software never confirms growth.']);
    sumRows.push(['Growth', 'Suspected growth rejected by a reviewer', '', '', '', dash.growth.rejected, dash.reviewed.aneurysms, pc(dash.growth.rejected, dash.reviewed.aneurysms), 'aneurysms', '']);
    const summary = { cols: ['Group', 'Measure', 'Software', 'Software denominator', 'Software %', 'After review', 'After review denominator', 'After review %', 'Denominator is', 'Definition'], rows: sumRows };

    // Patients: one row per imported patient
    const perP = (LL, rr, withReview) => {
      const m = new Map(); if (!LL) return m;
      for (const p of LL.patients) {
        const s = { n: 0, def: 0, susp: 0, tx: 0, txRej: 0, first: '', posts: [], inc: 0, rev: 0, items: 0, rej: 0 };
        for (const a of p.aneurysms) {
          const eff = rr ? rr.aneurysms.get(`${p.mrn}|${a.aneurysmId}`) : null; const v = ST.anValues(a, withReview ? eff : null);
          if (v.rejected) { s.rej++; continue; }
          s.n++; if (v.definite) s.def++;
          if (['Possible interval enlargement', 'Quantitative increase'].includes(v.pre)) s.susp++;
          if (v.incomplete) s.inc++; if (v.review) s.items++; if (v.reviewed) s.rev++;
          if (withReview && eff && eff.fields.treatment && eff.fields.treatment.source === 'reviewed' && eff.fields.treatment.effective === 'rejected') s.txRej++;
          if (v.tx) {
            s.tx++;
            const td = withReview && eff && eff.fields.treatmentDate.source === 'reviewed' ? eff.fields.treatmentDate.effective : (a.treatmentSummary && a.treatmentSummary.firstDate) || '';
            if (DATE_RE.test(td) && (!s.first || td < s.first)) s.first = td;
            s.posts.push(`${ids.label(p.mrn, a.aneurysmId, withReview ? '' : 'machine')}: ${v.post}`);
          }
        }
        m.set(p.mrn, s);
      }
      return m;
    };
    const sw = perP(LM, null, false), rv = perP(L, res, true);
    const qByReport = new Map(); for (const x of (built.quality && built.quality.issues) || []) qByReport.set(x.reportId, x);
    // Phase 7 B1: an undated report is not analysed, but what it says is not "no aneurysm" or "no treatment"
    const undatedSays = (tl) => { const o = { aneu: 0, tx: 0 }; for (const e of tl) { if (e.date || !built.extraction) continue; const x = built.extraction.byId.get(e.reportId); if (!x) continue;
      if (x.state === 'described' || x.state === 'uncertainOnly') o.aneu++; else if (x.state === 'postTreatment') o.tx++; } return o; };
    const txText = (s, u) => {
      const ua = u && u.aneu ? `${u.aneu} undated report${u.aneu === 1 ? '' : 's'} describing an aneurysm, not analysed` : '';
      const ut = u && u.tx ? `${u.tx} undated report${u.tx === 1 ? '' : 's'} with treatment or history wording, not analysed` : '';
      const add = (t) => [t].concat([ua, ut].filter(Boolean)).join('; ');
      if (!s || !s.n) return ua ? `aneurysm described only in an undated report: not known (${[ua, ut].filter(Boolean).join('; ')})` : ut ? `no aneurysm described in dated reports (${ut})` : 'no aneurysm described';
      const rj = s.txRej ? `treatment rejected by the reviewer for ${s.txRej} aneurysm${s.txRej === 1 ? '' : 's'}` : '';
      return add(s.tx ? [`treatment found for ${s.tx} of ${s.n} aneurysm${s.n === 1 ? '' : 's'}`, rj].filter(Boolean).join('; ') : rj ? `no treatment after review (${rj})` : ut ? 'no treatment found in dated reports' : 'no treatment found in these reports');
    };
    const patRows = built.cohort.patients.map((p) => {
      const a = sw.get(p.mrn), b = rv.get(p.mrn);
      const tl = p.timeline || []; const counted = tl.filter((e) => e.counted); const u = undatedSays(tl);
      const unk = (x) => (!x || !x.n) && u.aneu > 0; const nA = (x) => (unk(x) ? '' : x ? x.n : 0); // blank, never 0, when only an undated report describes an aneurysm
      const undated = tl.filter((e) => !e.date).length;
      const fu = a && a.first ? counted.filter((e) => e.date && e.date > a.first).length : '';
      const warn = tl.filter((e) => qByReport.has(e.reportId)).length;
      const nDec = [...act.values()].filter((d) => d.mrn === String(p.mrn)).length;
      const gaps = [undated ? `${undated} report${undated === 1 ? '' : 's'} with no usable date` : '', b && b.inc ? `${b.inc} aneurysm${b.inc === 1 ? '' : 's'} with incomplete information` : '', warn ? `${warn} report${warn === 1 ? '' : 's'} with a data-quality warning` : ''].filter(Boolean);
      return [ids.pid(p.mrn), nA(a), nA(b), unk(a) ? '' : a ? a.susp : 0, unk(b) ? '' : b ? b.susp : 0, txText(a, u), txText(b, u), a ? a.first : '', b ? b.first : '', a ? j(a.posts) : '', b ? j(b.posts) : '',
        counted.length, tl.length, fu, gaps.length ? `incomplete: ${gaps.join('; ')}` : 'no gap found', b ? b.items : 0, nDec ? `${nDec} decision${nDec === 1 ? '' : 's'} in force${b && b.rej ? `, ${b.rej} aneurysm${b.rej === 1 ? '' : 's'} rejected` : ''}` : 'not reviewed'];
    });
    const patients = { cols: ['Patient', 'Aneurysms (software)', 'Aneurysms (after review)', 'Aneurysms with suspected enlargement before treatment (software)', 'Aneurysms with suspected enlargement before treatment (after review)', 'Treatment status (software)', 'Treatment status (after review)', 'First treatment date (software)', 'First treatment date (after review)', 'Latest status after treatment, per treated aneurysm (software)', 'Latest status after treatment, per treated aneurysm (after review)', 'Exams counted', 'Reports', 'Exams after first treatment (software)', 'Data completeness', 'Aneurysms with items to review', 'Review status'], rows: patRows };

    // Aneurysms
    ids.showFrom = reran && ids.relabeled;
    const aneurysms = { cols: aneurysmCols(opts, true, SW, ids.showFrom), rows: aneurysmRows(built, L, res, ids, opts, true, rerunBy) };
    const softwareOnly = reran ? { cols: aneurysmCols(opts, false, 'software'), rows: aneurysmRows(built, LM, null, ids, opts, false, null, 'machine') } : null;

    // Exam-level findings: one row per aneurysm per exam, and one row for each counted report with no aneurysm
    const exRows = []; const seen = new Set();
    // the software-only place of each exam, from the analysis with no review decision (same observation ID)
    const placeOnly = new Map(); if (reran && LM) for (const p of LM.patients) for (const a of p.aneurysms) for (const o of a.observations) placeOnly.set(o.obsId, o.phaseMachine);
    const place = (v) => PLACE[v] || v || '';
    // Phase 7 B4: a reviewed exam date, modality or size sits beside the software value (blank when no decision applies)
    const byWho = (d) => `(reviewed ${d.reviewer}, ${d.decisionId})`;
    const exRev = (rid, f) => { const d = res && res.exams.get(rid) ? res.exams.get(rid)[f] : null; return d && !notUsed.has(d.decisionId) ? `${show(d.value)} ${byWho(d)}` : ''; };
    const sizeRev = (o) => j((o.measIds || []).map((id) => { const M = res && res.measurements.get(id); if (!M) return ''; const parts = [];
      if (M.size && !notUsed.has(M.size.decisionId)) parts.push(`${show(M.size.value)} ${byWho(M.size)}`);
      if (M.dimension && !notUsed.has(M.dimension.decisionId)) parts.push(`dimension ${show(M.dimension.value)} ${byWho(M.dimension)}`);
      return parts.length ? `${id.split('-').pop()}: ${parts.join(', ')}` : ''; }));
    if (L) for (const p of L.patients) for (const a of p.aneurysms) for (const o of a.observations) {
      seen.add(o.reportId);
      exRows.push([ids.pid(p.mrn), ids.anId(p.mrn, a.aneurysmId), ids.ex(o.reportId), o.examLabel || '', o.date || '', exRev(o.reportId, 'examDate'), o.modality || '', exRev(o.reportId, 'modality'), reran ? (placeOnly.has(o.obsId) ? place(placeOnly.get(o.obsId)) : 'not in the analysis with no review decision') : place(o.phaseMachine), ...(reran ? [place(o.phaseMachine)] : []), o.phaseReviewer ? `${PLACE[o.phase] || o.phase} (reviewed ${o.phaseReviewer})` : '',
        o.status || '', o.certainty || '', o.locationLabel || '', sizesText(o), sizeRev(o), j((o.statements || []).map((s) => s.raw || s.text || s.kind)), j((o.treatedWords || []).map((w) => (w && w.raw) || w)), o.linkVerdict || '',
        ...(opts.excerpts === 'sentences' ? [sentenceOf(built, opts, ids, o.reportId, o.sentenceIdx, p.mrn)] : [])]);
    }
    for (const p of built.cohort.patients) for (const e of p.timeline || []) {
      if (seen.has(e.reportId)) continue;
      const x = built.extraction ? built.extraction.byId.get(e.reportId) : null;
      exRows.push([ids.pid(p.mrn), '', ids.ex(e.reportId), e.examLabel || '', e.date || '', exRev(e.reportId, 'examDate'), e.modality || '', exRev(e.reportId, 'modality'), '', ...(reran ? [''] : []), '', x ? `no aneurysm followed (${x.stateLabel || x.state})` : 'not read', '', '', '', '', '', '', '', ...(opts.excerpts === 'sentences' ? [''] : [])]);
    }
    const exams = { cols: ['Patient', 'Aneurysm', 'Exam', 'Exam no.', 'Exam date (software)', 'Exam date (reviewed)', 'Modality (software)', 'Modality (reviewed)', 'Place against treatment (software)', ...(reran ? [`Place against treatment (${SW_RERUN})`] : []), 'Place against treatment (reviewed)', 'Described as (software)', 'Wording (software)', 'Location as written (software)', 'Sizes (software)', 'Sizes (reviewed)', 'Statements (software)', 'Treatment words (software)', `Match to the aneurysm (${SW})`, ...(opts.excerpts === 'sentences' ? ['Evidence sentence'] : [])], rows: exRows };

    // Treatment events: the evidence each aneurysm's treatment rests on, and procedures-table rows tied to no aneurysm
    const txRows = []; const usedEv = new Set();
    // Phase 7 B2: report words give no treatment date, so that row's Treatment date is "not known" (its exam date is in
    // Exam date). B4/B7: the reviewed treatment date and type sit beside the software values, and Review status says
    // when a reviewer rejected or changed the aneurysm's treatment.
    const fRev = (F) => (F && F.source === 'reviewed' && F.decision ? `${ids.tr(show(F.effective))} ${byWho(F.decision)}` : '');
    if (L) for (const p of L.patients) for (const a of p.aneurysms) {
      const eff = res ? res.aneurysms.get(`${p.mrn}|${a.aneurysmId}`) : null; const F = eff ? eff.fields : {};
      const T = F.treatment && F.treatment.source === 'reviewed' && F.treatment.decision ? F.treatment : null;
      const st = T ? `treatment ${T.effective === 'rejected' ? 'rejected' : 'confirmed'} by ${T.decision.reviewer} (${T.decision.decisionId})` : [fRev(F.treatmentDate) ? 'treatment date reviewed' : '', fRev(F.treatmentType) ? 'treatment type reviewed' : ''].filter(Boolean).join('; ') || 'not reviewed';
      for (const e of (a.boundary && a.boundary.evidence) || []) {
        if (e.eventId) usedEv.add(e.eventId);
        const txDate = e.source === 'report words' ? 'not known (report words give no treatment date)' : e.date || '';
        txRows.push([ids.pid(p.mrn), ids.anId(p.mrn, a.aneurysmId), e.source || '', e.eventId ? ids.evId(p.mrn, e.eventId) : ids.ex(e.reportId), e.examDate || '', txDate, fRev(F.treatmentDate), e.written && typeof e.written === 'object' ? e.written.raw || e.written.date || '' : e.written || '', e.when || '', e.typeLabel || '', fRev(F.treatmentType), yn(e.retreat), yn(e.staged), e.kind || '', e.rule || '', ids.tr(e.why || ''), st,
          ...(opts.excerpts === 'sentences' ? [e.reportId ? sentenceOf(built, opts, ids, e.reportId, e.sentenceIdx, p.mrn) : ''] : [])]);
      }
    }
    let procNoId = 0;
    for (const e of (built.procedures && built.procedures.events) || []) {
      if (usedEv.has(e.eventId)) continue;
      if (!ids.hasId(e.mrn)) { procNoId++; continue; }
      txRows.push([ids.pid(e.mrn), '', 'procedures table', ids.evId(e.mrn, e.eventId), '', e.date || '', '', '', '', e.typeLabel || e.procedure || '', '', yn(e.retreat), yn(e.staged), 'not tied to an aneurysm', '', 'no aneurysm of this patient fits this procedure row', '', ...(opts.excerpts === 'sentences' ? [''] : [])]);
    }
    const treatment = { cols: ['Patient', 'Aneurysm', 'Source (software)', 'Exam or procedure row', 'Exam date (software)', 'Treatment date (software)', 'Treatment date (reviewed)', 'Date as written (software)', 'When (software)', 'Type (software)', 'Type (reviewed)', 'Retreatment (software)', 'Staged (software)', 'Kind (software)', 'Rule (software)', `Why (${SW})`, 'Review status', ...(opts.excerpts === 'sentences' ? ['Evidence sentence'] : [])], rows: txRows };

    // Post-treatment findings: each exam after (or at) treatment, per treated aneurysm
    const ptRows = [];
    if (L) for (const p of L.patients) for (const a of p.aneurysms) {
      const pt = a.posttreatment; if (!pt) continue;
      // fixes audit FB-5: the place comes from the analysis in use, so a place a reviewer set says so, with the software's place
      const obsOf = (rid) => (a.observations || []).find((o) => o.reportId === rid);
      const setBy = (q) => { const o = obsOf(q.reportId); const rv = (o && o.phaseReviewer) || q.reviewer; return rv ? `reviewer ${ids.tr(rv, p.mrn)} (software: ${PLACE[o && o.phaseMachine] || (o && o.phaseMachine) || 'not listed'})` : 'software'; };
      const listed = new Set();
      const add = (q, place) => { listed.add(q.reportId); ptRows.push([ids.pid(p.mrn), ids.anId(p.mrn, a.aneurysmId), ids.ex(q.reportId), q.date || '', q.modality || '', place, setBy(q), q.statusLabel || q.status || '', q.change || '', q.episode == null ? '' : q.episode, j((q.findings || []).map((f) => `${f.kind}: ${f.raw}${f.negated ? ' (negated)' : ''}${f.hedged ? ' (uncertain)' : ''}`)),
        ...(opts.excerpts === 'sentences' ? [j((q.findings || []).map((f) => sentenceOf(built, opts, ids, q.reportId, f.sentenceIdx, p.mrn)).filter((x, i, A) => x && A.indexOf(x) === i), ' | ')] : [])]); };
      for (const q of pt.immediate || []) add(q, 'treatment exam (immediate result)');
      for (const q of pt.followups || []) add(q, 'follow-up after treatment');
      for (const q of pt.timingUnknown || []) add(q, 'place against treatment not known (not counted)');
      // an exam the software placed at or after treatment that a reviewer moved out of it is still listed, not dropped
      for (const o of a.observations || []) {
        // fix2 audit B N-3: also an exam the software placed "not known" (listed here as not counted) that a reviewer moved to before treatment
        if (listed.has(o.reportId) || !o.phaseReviewer || !['post', 'treatment', 'uncertain'].includes(o.phaseMachine) || ['post', 'treatment'].includes(o.phase) || (o.phaseMachine === 'uncertain' && o.phase === 'uncertain')) continue;
        listed.add(o.reportId);
        ptRows.push([ids.pid(p.mrn), ids.anId(p.mrn, a.aneurysmId), ids.ex(o.reportId), o.date || '', o.modality || '', o.phase === 'pre' ? 'moved to before treatment by a reviewer (not counted here)' : 'place against treatment not known (set by a reviewer; not counted)', `reviewer ${ids.tr(o.phaseReviewer, p.mrn)} (software: ${PLACE[o.phaseMachine] || o.phaseMachine})`, '', '', '', '', ...(opts.excerpts === 'sentences' ? [''] : [])]);
      }
    }
    const post = { cols: ['Patient', 'Aneurysm', 'Exam', 'Exam date (software)', 'Modality (software)', 'Place', 'Place set by', `Status (${SW})`, `Change (${SW})`, 'Episode', `Findings (${SW})`, ...(opts.excerpts === 'sentences' ? ['Evidence sentences'] : [])], rows: ptRows };

    // Review decisions and audit trail
    const gone = new Set(); if (store) for (const e of store.audit) if (e.action === 'withdraw' && !e.notHonoured) gone.add(e.decisionId);
    const warnBy = new Map(); if (res) for (const w of res.warnings || []) for (const d of w.decisions || []) warnBy.set(d.decisionId || d, `used, check: ${w.why}`);
    const tgt = (d) => { const t = d.target || {}; return ids.tr(Object.entries(t).filter(([k]) => k !== 'type').map(([k, v]) => `${k} ${v}`).join(', '), d.mrn); };
    const decRows = store ? store.decisions.map((d) => {
      const inForce = act.get(d.key) === d;
      const status = gone.has(d.decisionId) ? 'withdrawn' : !inForce ? 'replaced by a later decision' : notUsed.get(d.decisionId) || warnBy.get(d.decisionId) || 'in force';
      const F = REV.FIELDS[`${d.kind}|${d.field}`];
      return [d.decisionId, d.reviewer, d.at, F ? F.label : d.field, d.target && d.target.type ? d.target.type : d.kind, tgt(d), d.mrn ? ids.pid(d.mrn) : '', ids.tr(show(d.machineValue), d.mrn), ids.tr(show(d.value), d.mrn), ids.tr(d.reason, d.mrn), d.supersedes || '', status];
    }) : [];
    const decisions = { cols: ['Decision', 'Reviewer', 'Time', 'Item', 'About', 'Target', 'Patient', 'Software value', 'Reviewed value', 'Reason', 'Replaces', 'Status'], rows: decRows };
    const audRows = store ? store.audit.map((e) => [e.seq, e.at, e.action, e.decisionId || '', e.reviewer || '', e.kind || '', e.field || '', e.target ? tgt({ target: e.target, mrn: e.mrn }) : '', e.mrn ? ids.pid(e.mrn) : '', e.effectiveBefore != null ? ids.tr(show(e.effectiveBefore), e.mrn) : '', e.value != null ? ids.tr(show(e.value), e.mrn) : '', ids.tr(e.reason || e.note || '', e.mrn)]) : [];
    const audit = { cols: ['Entry', 'Time', 'Action', 'Decision', 'Reviewer', 'Kind', 'Item', 'Target', 'Patient', 'Value before', 'Value after', 'Reason or note'], rows: audRows };

    // Data-quality warnings
    const SCH = ALA.schema || (isNode ? require('./schema.js') : null);
    const wt = (c) => (SCH && SCH.warnText ? SCH.warnText(c) : c);
    const rep = ids.reports;
    const pOf = (rid) => { const r = rep.get(rid); return r && r.mrn ? ids.pid(r.mrn) : ''; };
    const qRows = [];
    for (const x of (built.quality && built.quality.issues) || []) for (const c of x.codes || []) qRows.push([ids.ex(x.reportId), pOf(x.reportId), ...(ids.pseudo ? [] : [x.source || '', x.excelRow == null ? '' : x.excelRow]), 'warning', c, wt(c)]);
    for (const x of (built.quality && built.quality.exclusions) || []) qRows.push([ids.ex(x.reportId), pOf(x.reportId), ...(ids.pseudo ? [] : [x.source || '', x.excelRow == null ? '' : x.excelRow]), 'not counted as an exam', '', x.reason || '']);
    const quality = { cols: ['Exam', 'Patient', ...(ids.pseudo ? [] : ['Source', 'Excel row']), 'Kind', 'Code', 'Meaning'], rows: qRows };

    // manifest and About
    const VERS = allVersions(); delete VERS.exporter;
    VERS.export = VERSION;
    const files = (opts.files || []).map((f) => ({ name: f.name, sha256: f.sha256 || '' }));
    const manifest = {
      tool: 'TAL Aneurysm Longitudinal Analysis', exportedAt: now, label, versions: VERS,
      settings: { identifiers: ids.pseudo ? 'pseudonymized (random study IDs; crosswalk saved separately)' : 'identifiable (MRNs)', excerpts: opts.excerpts === 'sentences' ? 'evidence sentences' : 'none', growthThreshold: 'none (D3)', compareModalities: 'same modality only unless a reviewer allows a comparison (D4)', dateAnswers: Object.entries(opts.dateAnswers || {}).map(([k, v]) => ({ column: ids.pseudo ? '(column)' : k, order: v })) },
      inputs: files.map((f) => ({ name: ids.pseudo ? '(in crosswalk)' : f.name, sha256: f.sha256 })),
      counts: { patients: built.cohort.patients.length, reports: built.reports.length, aneurysms: aneurysms.rows.length, examRows: exRows.length, procedureRowsWithNoStudyId: procNoId },
      review: store ? { reviewer: store.reviewer || '', decisions: store.decisions.length, inForce: act.size, auditEntries: store.audit.length, unsaved: REV.unsaved(store), analysisRerun: reran } : null,
    };
    const sha = root.SGS && root.SGS.util && root.SGS.util.sha256 ? root.SGS.util.sha256 : (isNode ? (s) => require('crypto').createHash('sha256').update(String(s)).digest('hex') : null);
    const manifestText = JSON.stringify(manifest);
    const manifestSha = sha ? sha(manifestText) : '';
    const aboutRows = [
      ['Label', label], ['Tool', manifest.tool], ['Exported', now],
      ['Software results', 'Every column marked "software" is the result of rules applied to report text. It is not a diagnosis and has not been confirmed by a physician unless a reviewed value with initials stands beside it.'],
      ['Reviewed values', store && act.size ? `${act.size} review decision${act.size === 1 ? '' : 's'} in force${REV.unsaved(store) ? '; some decisions were not saved in a review session file when this export was made' : ''}.` : 'No review decisions.'],
      ['Analysis re-run', reran ? `Review decisions about links, an exam's place against treatment or size comparisons re-ran the analysis. The Aneurysms, Exam findings, Treatment events and Post-treatment findings sheets show the re-run: the columns that come from it say "(${SW_RERUN})", and the Review status of each aneurysm names the decisions it used. In Exam findings, "Place against treatment (software)" is each exam's place in the analysis with no review decision, and "Place against treatment (${SW_RERUN})" its place in the re-run. The "Aneurysms (software only)" sheet is the analysis with no review decision, and the "(software)" columns of the Patients and Cohort summary sheets come from it.` : 'No review decision re-ran the analysis.'],
      ['Identifiers', manifest.settings.identifiers + (ids.pseudo ? '. Study IDs are random and are not made from MRNs. Exam IDs are the study ID and the report\'s place in the patient\'s timeline; procedures-table rows are the study ID and T with the row\'s place among that patient\'s rows in the procedures table. File names, sheets and spreadsheet rows are in the crosswalk only.' : '.')],
      ['Not de-identified', ids.pseudo ? 'Dates, places and rare findings are kept, so this export can still point to a person. Handle it as identifiable research data under your approvals.' : 'This export contains MRNs and file locations.'],
      ['Report sentences', opts.excerpts === 'sentences' ? `Evidence sentences are included${ids.pseudo ? `. ${PS.SCRUB_TEXT} Other identifiers (names, places, dates, accession numbers with fewer than 6 digits) may remain` : ''}.` : 'Not included.'],
      ...(procNoId ? [['Procedures table', `${procNoId} procedures-table row${procNoId === 1 ? '' : 's'} of patients with no study ID ${procNoId === 1 ? 'was' : 'were'} left out of Treatment events.`]] : []),
      ['Growth threshold', 'None. A size increase is a quantitative increase, not confirmed growth.'],
      ['Counts', 'One row per patient in Patients; one row per aneurysm in Aneurysms. Counts in the Cohort summary use the same code as the dashboard.'],
      ...Object.entries(VERS).map(([k, v]) => [`Module ${k}`, v]),
      ...files.map((f, i) => [`Input file ${i + 1}`, `${ids.pseudo ? '(name in crosswalk)' : f.name} sha256 ${f.sha256 || 'not available'}`]),
      ['Run record (manifest) SHA-256', manifestSha], ['Run record (manifest)', manifestText],
    ];
    const about = { cols: ['Item', 'Value'], rows: aboutRows };
    const methods = { cols: ['Topic', 'Text'], rows: methodsRows(ids.pseudo) };

    const sheets = [{ name: 'About', table: about }, { name: 'Cohort summary', table: summary }, { name: 'Patients', table: patients }, { name: 'Aneurysms', table: aneurysms }];
    if (softwareOnly) sheets.push({ name: 'Aneurysms (software only)', table: softwareOnly });
    sheets.push({ name: 'Exam findings', table: exams }, { name: 'Treatment events', table: treatment }, { name: 'Post-treatment findings', table: post }, { name: 'Review decisions', table: decisions }, { name: 'Audit trail', table: audit }, { name: 'Data-quality warnings', table: quality }, { name: 'Methods and definitions', table: methods });
    // every sheet but About starts with the label row, so a sheet saved on its own still says what it is
    // cells are text, numbers or empty: anything else is written out as text so it can never reach a sheet as an object
    const cell = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? yn(v) : v);
    for (const s of sheets) s.table = Object.assign({ cols: s.table.cols, rows: s.table.rows.map((r) => r.map(cell)) }, s.name !== 'About' ? { label } : {});
    const crosswalk = ids.pseudo ? PS.tables(ids.cw, ids.crosswalkExams) : null;
    return { version: VERSION, label, pseudonymized: ids.pseudo, sheets, crosswalk, manifest, manifestSha };
  }

  function methodsRows(pseudo) {
    const R = [];
    R.push(['Purpose', 'ALA reads radiology report text by MRN, follows each intracranial aneurysm across exams, and reports what the reports say before and after treatment. It reports report findings; it does not measure images.']);
    R.push(['Import', 'Reports are read from the chosen sheets. Each report keeps its file, sheet and row. Duplicates, rows with no usable MRN or date, and other data problems are listed in Data-quality warnings and are never silently dropped.']);
    R.push(['Findings per report', 'Sentences are split, aneurysm words and locations are read with fixed rules (anatomy, context, entities, measure and statements modules). Uncertain wording ("possible", "cannot exclude") and history are kept apart from definite wording.']);
    R.push(['Across exams', 'Aneurysms in one patient are matched across exams by location and side. A report that names two aneurysms is read as two. Uncertain matches are listed for review.']);
    R.push(['Sizes', 'Sizes are compared only for the same aneurysm, the same dimension and the same modality, unless a reviewer allows a comparison. A single size with no dimension named is compared only with another single size with no dimension named (flagged "no dimension named"). A size written as a limit ("less than 3 mm"), a size from an exam that describes only a possible aneurysm, a size from an earlier exam quoted in the report, and a size given to no single aneurysm are not compared; the last goes to review. No growth threshold is used: a larger number is a "Quantitative increase", not confirmed growth.']);
    for (const k of ST.PRE) R.push([`Before treatment: ${k}`, ST.PRE_DEF[k]]);
    R.push(['Treatment', 'Treatment is taken only from clear sentences that tie a treatment that already happened to one aneurysm, or from the procedures table. Everything else goes to review. "No treatment found" means none was found in these reports, not that the patient was untreated.']);
    for (const k of ST.POST) R.push([`After treatment: ${k}`, ST.POST_DEF[k]]);
    R.push(['Missing data', 'A missing statement is never read as negative: no occlusion words is not occlusion, and a single exam is never called stable.']);
    R.push(['Software and review', 'Software values are kept unchanged. A reviewer\'s value needs initials and, when it differs from the software, a reason. Both are exported side by side, and the audit trail lists every decision and withdrawal.']);
    R.push(['Identifiers', pseudo ? 'Patients are given random study IDs (not a hash of the MRN). The MRN-to-study-ID crosswalk is a separate file. Pseudonymized is not de-identified.' : 'This export uses MRNs.']);
    R.push(['Limits', 'Rules can miss or misread unusual wording, abbreviations, negation and reports that describe more than one aneurysm. Results have not been validated against expert labels unless a validation run is reported separately. Tests used made-up reports only.']);
    return R;
  }

  // a CSV of one sheet; text that a spreadsheet would run as a formula is prefixed with an apostrophe
  function csvOf(sheet, RT) {
    const g = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);
    const t = sheet.table; const rows = t.label ? [[t.label]].concat([t.cols], t.rows.map((r) => r.map(g))) : [t.cols].concat(t.rows.map((r) => r.map(g)));
    return RT.toCsv({ cols: rows[0], rows: rows.slice(1) });
  }
  // workbook tables for RT.toXlsx: the label goes in the first row of each sheet
  function xlsxTables(sheets) {
    return sheets.map((s) => (s.table.label ? { name: s.name, table: { cols: [s.table.label], rows: [s.table.cols].concat(s.table.rows) } } : { name: s.name, table: s.table }));
  }

  // Phase 7 C9: one list of every rule version in this build; fixes audit FC-9: the list lives in schema.js only
  const allVersions = () => ALA.schema.allVersions();
  const api = { VERSION, allVersions, IDENT_LABEL, FIELD_ORDER, FLABEL, build, csvOf, xlsxTables, methodsRows, relabelOf };
  ALA.exporter = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
