/* ALA Phase 5: dashboard counts. No DOM. Every number is counted from the imported reports and the analysis run on
   them; nothing is an example value. Each count has its denominator and a plain definition.
   - Patient-level counts use a set of distinct MRNs, so a patient is counted once however many aneurysms or reports.
   - Aneurysm-level counts use a set of distinct patient + aneurysm IDs, so each aneurysm is counted once.
   - Two columns: "Software" is the analysis with no review decision; "After review" is the analysis re-run with the
     reviewer's link, phase and comparison decisions, with reviewed values used in place of machine values where a
     reviewer gave one (effective value = reviewed value, else machine value). The software column never changes when
     a decision is made.
   - Missing is never negative: "no treatment found" is not "untreated", and no occlusion words is not occlusion. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const REV = ALA.review || (isNode ? require('./review.js') : null);
  const VERSION = 'stats-1.2.1'; // 1.2.1: fixes audit FC-4
  const PRE = ['Possible interval enlargement', 'Quantitative increase', 'No documented interval change', 'Possible decrease', 'Indeterminate', 'Insufficient longitudinal data', 'New aneurysm', 'not categorised'];
  const PRE_DEF = {
    'Possible interval enlargement': 'A radiologist statement of enlargement before treatment. Not confirmed growth.',
    'Quantitative increase': 'Comparable sizes (same aneurysm, dimension and modality) are larger before treatment; no statement of enlargement. Not confirmed growth; no threshold is used.',
    'No documented interval change': 'Two or more exams before treatment state or show no change. This is not proof of no growth.',
    'Possible decrease': 'A statement or comparable sizes show a decrease before treatment.',
    Indeterminate: 'The evidence conflicts, cannot be compared, or the match with another aneurysm is uncertain.',
    'Insufficient longitudinal data': 'Fewer than two exams before treatment, or no usable statement or comparison. A single exam is never called stable.',
    'New aneurysm': 'Called new by the report, or an earlier CTA, MRA or DSA of this patient states no aneurysm (here or anywhere), with no later pre-treatment exam yet. An aneurysm whose earlier exams are only silent is "first described" and goes to review instead of being called new.',
    'not categorised': 'Described only with uncertain wording, as history, or as not seen now.',
  };
  const POST = ['Complete occlusion reported', 'Residual filling', 'Recanalization or recurrence', 'Uncertain or insufficient follow-up'];
  const POST_DEF = {
    'Complete occlusion reported': 'The latest follow-up that reports on occlusion says it is complete. A report that does not mention occlusion is not counted as complete.',
    'Residual filling': 'The latest follow-up that reports on occlusion describes residual filling. Residual filling is not recurrence.',
    'Recanalization or recurrence': 'The latest follow-up that reports on occlusion describes recanalization or recurrence.',
    'Uncertain or insufficient follow-up': 'No follow-up exam, only uncertain wording, or no occlusion words after treatment.',
  };

  // One aneurysm's values. eff: resolved fields from review.resolve (or null for the software column).
  function anValues(a, eff) {
    const M = REV.aneurysmMachine(a); const F = eff ? eff.fields : null;
    const val = (f) => (F && F[f] && F[f].source === 'reviewed' ? F[f].effective : M[f]);
    const rejected = F && F.identification && F.identification.source === 'reviewed' && F.identification.effective === 'rejected';
    const treatedMachine = a.boundary && a.boundary.kind !== 'none';
    const tx = F && F.treatment && F.treatment.source === 'reviewed' ? F.treatment.effective === 'confirmed' : treatedMachine;
    const pre = val('pretreatCategory');
    const postM = a.posttreatment ? a.posttreatment.category : null;
    const post = !tx ? null : F && F.postStatus && F.postStatus.source === 'reviewed' ? F.postStatus.effective : postM || 'Uncertain or insufficient follow-up';
    const growthConfirmed = F && F.growth && F.growth.source === 'reviewed' ? F.growth.effective : '';
    const preUncertainExams = a.observations.some((o) => o.phase === 'uncertain');
    // Phase 5 audit P5-9: after review, a reviewed treatment date fills the "unknown treatment date" gap (and a
    // reviewed "unknown" opens it); a treatment the reviewer rejected has no date to miss
    const rDate = F && F.treatmentDate && F.treatmentDate.source === 'reviewed' ? F.treatmentDate.effective : null;
    const dateGap = tx && (rDate != null ? rDate === 'unknown' : (a.boundary && a.boundary.kind === 'unknown') || (!treatedMachine && !!F));
    // Low gap L3: a treatment confirmed only by a reviewer has no follow-up analysis at all, so it is incomplete too
    const incomplete = pre === 'Insufficient longitudinal data' || preUncertainExams || dateGap || (tx && (!a.posttreatment || !a.posttreatment.followups.length));
    return { rejected, tx, pre, post, growthConfirmed, retreat: !!(a.posttreatment && ['performed', 'staged'].includes(a.posttreatment.retreatment)), stable: !!(a.posttreatment && a.posttreatment.stable), incomplete, definite: !!a.definite, review: a.needsReview.length > 0, reviewed: !!(F && Object.values(F).some((x) => x.source === 'reviewed')) };
  }

  // Counts for one column. longit: analysis result; res: review.resolve(...) result or null.
  function column(built, longit, res) {
    const P = new Set(), PA = new Set(), PM = new Set(), PT = new Set(), PNT = new Set(), PI = new Set(), AN = new Set(), AD = new Set(), AR = new Set(), ARV = new Set(), ATX = new Set();
    const pre = {}; for (const k of PRE) pre[k] = new Set();
    const post = {}; for (const k of POST) post[k] = new Set();
    const retreat = new Set(), stablePost = new Set(), growthYes = new Set(), growthNo = new Set(), rejected = new Set();
    const reviewReports = new Set();
    for (const r of built.cohort.patients) P.add(r.mrn);
    for (const x of built.quality ? built.quality.issues : []) reviewReports.add(x.reportId);
    if (longit) for (const p of longit.patients) {
      let nDef = 0, anyTx = false, anyInc = false, nKept = 0;
      for (const a of p.aneurysms) {
        const k = `${p.mrn}|${a.aneurysmId}`; const eff = res ? res.aneurysms.get(k) : null; const v = anValues(a, eff);
        if (v.rejected) { rejected.add(k); continue; }
        nKept++; AN.add(k); if (v.definite) { AD.add(k); nDef++; }
        if (v.review) { AR.add(k); for (const o of a.observations) reviewReports.add(o.reportId); for (const id of a.looseReportIds || []) reviewReports.add(id); } // fixes audit FC-4: and an exam whose size names no aneurysm
        if (v.reviewed) ARV.add(k);
        pre[PRE.includes(v.pre) ? v.pre : 'not categorised'].add(k);
        if (v.growthConfirmed === 'confirmed') growthYes.add(k); else if (v.growthConfirmed === 'rejected') growthNo.add(k);
        if (v.tx) { anyTx = true; ATX.add(k); post[POST.includes(v.post) ? v.post : 'Uncertain or insufficient follow-up'].add(k); if (v.retreat) retreat.add(k); if (v.stable) stablePost.add(k); }
        if (v.incomplete) anyInc = true;
      }
      if (nKept) PA.add(p.mrn);
      if (nDef > 1) PM.add(p.mrn);
      if (nKept) { if (anyTx) PT.add(p.mrn); else PNT.add(p.mrn); }
      if (anyInc) PI.add(p.mrn);
    }
    // Phase 7 B1: an aneurysm named only in a report with no usable date is not analysed; such patients are counted
    // here, not as patients with no aneurysm
    const PU = new Set();
    for (const p of built.cohort.patients) {
      if (PA.has(p.mrn) || !built.extraction) continue;
      if ((p.timeline || []).some((e) => { if (e.date) return false; const x = built.extraction.byId.get(e.reportId); return x && (x.state === 'described' || x.state === 'uncertainOnly'); })) PU.add(p.mrn);
    }
    const n = (s) => s.size;
    return {
      patientsUndatedOnly: n(PU),
      patients: n(P), reports: built.reports.length, patientsWithAneurysm: n(PA), patientsMultiple: n(PM), patientsTreated: n(PT), patientsNotTreated: n(PNT), patientsIncomplete: n(PI),
      aneurysms: n(AN), aneurysmsDefinite: n(AD), aneurysmsToReview: n(AR), aneurysmsReviewed: n(ARV), aneurysmsRejected: n(rejected), reportsToReview: n(reviewReports), treatedAneurysms: n(ATX),
      pre: Object.fromEntries(PRE.map((k) => [k, n(pre[k])])), post: Object.fromEntries(POST.map((k) => [k, n(post[k])])), retreatment: n(retreat), stablePost: n(stablePost), growthConfirmed: n(growthYes), growthRejected: n(growthNo),
      // the sets themselves, for the count checks in the tests
      _sets: { P, PA, PT, PNT, AN, ATX },
    };
  }

  // The dashboard: software and after-review columns, with denominators and definitions.
  function dashboard(built, store) {
    if (!built) return null;
    const machine = column(built, built.longitMachine || built.longit, null);
    const res = store && built.longit ? REV.resolve(store, built.longit, built) : null;
    const reviewed = column(built, built.longit, res);
    const C = (key, label, of, ofLabel, def) => ({ key, label, machine: machine[key], reviewed: reviewed[key], of: of ? { machine: machine[of], reviewed: reviewed[of], label: ofLabel } : null, def });
    const cohort = [
      C('patients', 'Patients imported', null, '', 'Distinct MRNs with at least one report. A report with no usable MRN is not given to any patient.'),
      C('reports', 'Reports read', null, '', 'Every report row read from the chosen sheets, including duplicates and rows not counted as an exam.'),
      C('aneurysms', 'Aneurysms identified', null, '', 'Distinct aneurysms followed across exams, counted once each. Includes those described only with uncertain wording; after review, aneurysms the reviewer rejected are left out.'),
      C('aneurysmsDefinite', 'Aneurysms described as definite at least once', 'aneurysms', 'aneurysms', 'Described at least once without uncertain wording.'),
      C('patientsWithAneurysm', 'Patients with an aneurysm described', 'patients', 'patients', 'Counted once per patient. Includes patients whose only aneurysm is described with uncertain wording (for example "cannot be excluded").'),
      C('patientsUndatedOnly', 'Patients with an aneurysm only in undated reports', 'patients', 'patients', 'An aneurysm is described only in reports with no usable exam date. These reports are not analysed, so these patients are not in the counts below; they are not patients with no aneurysm.'),
      C('patientsMultiple', 'Patients with more than one aneurysm', 'patientsWithAneurysm', 'patients with an aneurysm', 'Two or more aneurysms described as definite.'),
      C('patientsTreated', 'Patients with treatment found', 'patientsWithAneurysm', 'patients with an aneurysm', 'At least one of the patient\'s aneurysms has treatment found (or confirmed by a reviewer).'),
      C('patientsNotTreated', 'Patients with no treatment found', 'patientsWithAneurysm', 'patients with an aneurysm', 'No treatment found in these reports. This does not mean the patient was never treated.'),
      C('patientsIncomplete', 'Patients with incomplete longitudinal information', 'patientsWithAneurysm', 'patients with an aneurysm', 'At least one aneurysm has insufficient data before treatment, an exam whose place against treatment is not known, an unknown treatment date, or no follow-up after treatment. After review, a reviewed treatment date fills an unknown date, but it does not re-run which exams count as before treatment.'),
      C('reportsToReview', 'Reports to review', 'reports', 'reports', 'Reports with a data-quality warning, or an exam of an aneurysm with something to review. Counted once per report.'),
      C('aneurysmsToReview', 'Aneurysms with something to review', 'aneurysms', 'aneurysms', 'The analysis lists at least one uncertain item for the aneurysm.'),
    ];
    // Phase 5 audit P5-11: say on each row which decisions recompute the category
    const PRE_NOTE = ' After review: merging or separating aneurysms, an exam\'s place against treatment and an allowed size comparison re-run the analysis; a reviewed treatment, treatment date or other value does not re-run this category, so change the category itself if it no longer fits.';
    const pre = PRE.map((k) => ({ label: k, machine: machine.pre[k], reviewed: reviewed.pre[k], of: { machine: machine.aneurysms, reviewed: reviewed.aneurysms, label: 'aneurysms' }, def: PRE_DEF[k] + PRE_NOTE }));
    const post = POST.map((k) => ({ label: k, machine: machine.post[k], reviewed: reviewed.post[k], of: { machine: machine.treatedAneurysms, reviewed: reviewed.treatedAneurysms, label: 'treated aneurysms' }, def: POST_DEF[k] }));
    post.push({ label: 'Retreatment', machine: machine.retreatment, reviewed: reviewed.retreatment, of: { machine: machine.treatedAneurysms, reviewed: reviewed.treatedAneurysms, label: 'treated aneurysms' }, def: 'A second treatment of the same aneurysm on a later date (performed or staged). Retreatment words with no second date are not counted. Counted beside the latest status, not instead of it.' });
    post.push({ label: 'Stable after treatment', machine: machine.stablePost, reviewed: reviewed.stablePost, of: { machine: machine.treatedAneurysms, reviewed: reviewed.treatedAneurysms, label: 'treated aneurysms' }, def: 'The same status on two follow-ups in a row, or a residual stated stable. Counted beside the latest status.' });
    const growth = { confirmed: reviewed.growthConfirmed, rejected: reviewed.growthRejected, suspected: { machine: machine.pre['Possible interval enlargement'] + machine.pre['Quantitative increase'], reviewed: reviewed.pre['Possible interval enlargement'] + reviewed.pre['Quantitative increase'] } };
    const review = store ? { active: REV.active(store).size, decisions: store.decisions.length, audit: store.audit.length, aneurysmsReviewed: reviewed.aneurysmsReviewed, rejected: reviewed.aneurysmsRejected, orphans: res ? res.orphans.length : 0, conflicts: res ? res.conflicts.length : 0, notApplied: res ? res.notApplied.length : 0, warnings: res && res.warnings ? res.warnings.length : 0, unsaved: REV.unsaved(store) } : null;
    return { version: VERSION, cohort, pre, post, growth, review, machine, reviewed, resolved: res };
  }

  const api = { VERSION, PRE, POST, PRE_DEF, POST_DEF, column, dashboard, anValues };
  ALA.stats = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
