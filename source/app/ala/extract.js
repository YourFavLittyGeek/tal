/* ALA extraction: runs text, context, anatomy, entities, measure and statements on each report and sums the results.
   Phase 2 only. Nothing here matches aneurysms across reports, computes size change, reads treatment or decides
   growth: those are Phases 3 and 4. A report with no aneurysm words is "no aneurysm wording found", never
   "no aneurysm". The report text is read, never changed. Every finding keeps character offsets into the original text,
   and each run checks that the text at those offsets is exactly the words shown (provenance check). */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const req = (n, f) => ALA[n] || (isNode ? require(f) : null);
  const TX = req('text', './text.js'), AN = req('anatomy', './anatomy.js'), CX = req('context', './context.js'), EN = req('entities', './entities.js'), MS = req('measure', './measure.js'), SM = req('statements', './statements.js');
  const VERSION = { extract: 'extract-1.2.0', text: TX.VERSION, context: CX.VERSION, anatomy: AN.VERSION, entities: EN.VERSION, measure: MS.VERSION, statements: SM.VERSION };

  // Report-level reading, a named state. Never "negative".
  const STATE = {
    described: 'aneurysm described',
    uncertainOnly: 'only uncertain aneurysm wording',
    postTreatment: 'only post-treatment, history or not-seen-now wording',
    negatedOnly: 'aneurysm stated as absent',
    infundibulumOnly: 'only infundibulum or junctional dilatation',
    otherOnly: 'aneurysm words only in history, family, ruled-out or recommendation context, or for an aneurysm outside the brain',
    error: 'could not be read (the error is recorded; check this report by hand)',
    none: 'no aneurysm wording found',
    noText: 'no report text',
  };

  function report(r) {
    const text = r && typeof r.text === 'string' ? r.text : '';
    if (!text.trim()) return { reportId: r.reportId, state: 'noText', stateLabel: STATE.noText, sentences: [], sections: [], mentions: [], lesions: [], measurements: [], statements: [], flags: [], version: VERSION };
    const split = TX.split(text);
    const { mentions, lesions } = EN.find(text, split, r.reportId);
    const measurements = MS.find(text, split, mentions, lesions, r.reportId);
    const statements = SM.find(text, split, mentions, lesions, r.reportId);
    // attach sizes and statements to lesions (same report only)
    for (const L of lesions) { L.measIds = measurements.filter((m) => m.lesionId === L.lesionId).map((m) => m.measId); L.stmtIds = statements.filter((s) => s.lesionId === L.lesionId).map((s) => s.stmtId); }
    const aneu = lesions.filter((L) => L.kind === 'aneurysm');
    let state = 'none';
    if (aneu.some((L) => L.status === 'present')) state = 'described';
    else if (aneu.some((L) => L.status === 'uncertain')) state = 'uncertainOnly';
    else if (aneu.some((L) => ['post-treatment', 'historical', 'not-seen-now'].includes(L.status))) state = 'postTreatment';
    else if (aneu.length) state = 'otherOnly'; // aneurysm named only in a recommendation
    else if (mentions.some((m) => m.countable && m.status === 'negated')) state = 'negatedOnly';
    else if (lesions.length) state = 'infundibulumOnly';
    else if (mentions.length) state = 'otherOnly';
    const flags = [];
    if (aneu.some((L) => L.flags.includes('location_unknown'))) flags.push('location_unknown');
    if (aneu.some((L) => L.flags.includes('side_unknown'))) flags.push('side_unknown');
    if (measurements.some((m) => m.status === 'unlinked') && aneu.some((L) => ['present', 'uncertain', 'post-treatment', 'not-seen-now'].includes(L.status))) flags.push('size_not_linked');
    if (measurements.some((m) => m.flags.includes('size_outside_usual_range'))) flags.push('size_outside_usual_range');
    if (mentions.some((m) => m.flags.includes('which_aneurysm_unclear'))) flags.push('which_aneurysm_unclear');
    if (mentions.some((m) => m.flags.includes('plural_count_unclear'))) flags.push('count_unclear');
    if (lesions.some((L) => L.flags.includes('other_side_same_vessel'))) flags.push('sides_disagree');
    if (lesions.some((L) => L.flags.includes('may_duplicate_other_lesion'))) flags.push('may_duplicate');
    if (aneu.some((L) => L.status === 'present' && L.certainty !== 'explicit')) flags.push('qualified_certainty');
    if (aneu.some((L) => L.counted && !measurements.some((m) => m.lesionId === L.lesionId && m.status === 'kept'))) flags.push('measurement_unavailable');
    if (measurements.some((m) => m.status === 'kept' && m.dimType === 'unspecified' && m.n === 1)) flags.push('dimension_unclear');
    // "No aneurysm" and a described aneurysm in the same report (ALA2-19). Not raised when the "no" is about other, new,
    // additional or residual aneurysms, a size limit ("none larger than 3 mm"), an exception ("other than the known..."), or a prior exam.
    const senOf = (i) => split.sentences.find((q) => q.idx === i) || { start: 0, text: '' };
    const absent = mentions.filter((m) => m.countable && m.status === 'negated' && (() => {
      const q = senOf(m.sentenceIdx); const before = text.slice(Math.max(q.start, m.span.start - 40), m.span.start);
      return !/\b(?:other|additional|new|further|second|another|residual|recurrent|separate|more|de\s+novo)\b/i.test(before) && !/\b(?:except|other\s+than|apart\s+from|aside\s+from|besides|in\s+addition\s+to|(?:larger|greater|bigger)\s+than|over\s+\d|prior|previous(?:ly)?)\b/i.test(q.text);
    })());
    if (absent.length && aneu.some((L) => L.counted)) flags.push('absent_and_present');
    if (mentions.some((m) => m.nonCerebral)) flags.push('non_cerebral');
    if (measurements.some((m) => m.flags.includes('decimal_comma'))) flags.push('decimal_comma');
    if (measurements.some((m) => m.flags.includes('respectively_not_paired'))) flags.push('respectively_not_paired');
    // provenance check: the words kept with each finding must be exactly the words at its offsets in the original text
    for (const x of [].concat(mentions, measurements, statements)) {
      if (text.slice(x.span.start, x.span.end) !== x.raw) throw new Error(`provenance check failed in report ${r.reportId}`);
    }
    for (const se of split.sentences) if (text.slice(se.start, se.end) !== se.text) throw new Error(`sentence offsets wrong in report ${r.reportId}`);
    return { reportId: r.reportId, state, stateLabel: STATE[state], sections: split.sections, sentences: split.sentences, mentions, lesions, measurements, statements, flags, version: VERSION };
  }

  // Every report with text. Exact duplicates are read too (their reading is the same) but marked, so counts can leave them out.
  function cohort(reports, onProgress) {
    const byId = new Map(); const t0 = Date.now();
    reports.forEach((r, i) => {
      // one report that cannot be read is recorded with its error and does not stop the others (ALA2-26). The error
      // message names the rule that failed, never the report text.
      let x; try { x = report(r); } catch (e) { x = { reportId: r.reportId, state: 'error', stateLabel: STATE.error, error: String(e && e.message || e), sections: [], sentences: [], mentions: [], lesions: [], measurements: [], statements: [], flags: ['read_error'], version: VERSION }; }
      x.duplicate = !!r.duplicateOf; byId.set(r.reportId, x); if (onProgress && i % 500 === 0) onProgress(i, reports.length); });
    return { byId, ms: Date.now() - t0, version: VERSION, summary: summarize(reports, byId) };
  }
  // Phase 7 C4: the same reading in chunks, waiting on pause() between chunks so a page can show progress and stay
  // responsive. The result is the same as cohort() (same reports, same order).
  async function cohortChunked(reports, onProgress, pause, chunk) {
    const byId = new Map(); const t0 = Date.now(); const n = chunk || 250;
    for (let i = 0; i < reports.length; i++) {
      const r = reports[i];
      let x; try { x = report(r); } catch (e) { x = { reportId: r.reportId, state: 'error', stateLabel: STATE.error, error: String(e && e.message || e), sections: [], sentences: [], mentions: [], lesions: [], measurements: [], statements: [], flags: ['read_error'], version: VERSION }; }
      x.duplicate = !!r.duplicateOf; byId.set(r.reportId, x);
      if ((i + 1) % n === 0) { if (onProgress) onProgress(i + 1, reports.length); if (pause) await pause(); }
    }
    return { byId, ms: Date.now() - t0, version: VERSION, summary: summarize(reports, byId) };
  }

  function summarize(reports, byId) {
    const S = { reportsWithText: 0, reportsDuplicates: 0, byState: {}, lesions: { total: 0, counted: 0, uncertain: 0, postTreatment: 0, historical: 0, notSeenNow: 0, infundibulum: 0, locationUnknown: 0, sideUnknown: 0, explicit: 0, qualified: 0 },
      mentions: { total: 0, byStatus: {} }, measurements: { total: 0, kept: 0, excluded: 0, context: 0, unlinked: 0, byDim: {}, prior: 0, outsideRange: 0, excludedBy: {} }, statements: { total: 0, byKind: {}, byScope: {} }, flags: {} };
    for (const r of reports) {
      const x = byId.get(r.reportId); if (!x || x.state === 'noText') continue;
      if (r.duplicateOf) { S.reportsDuplicates++; continue; } // exact duplicates are not counted twice
      S.reportsWithText++; S.byState[x.state] = (S.byState[x.state] || 0) + 1;
      for (const f of x.flags) S.flags[f] = (S.flags[f] || 0) + 1;
      for (const m of x.mentions) { S.mentions.total++; S.mentions.byStatus[m.status] = (S.mentions.byStatus[m.status] || 0) + 1; }
      for (const L of x.lesions) {
        S.lesions.total++;
        if (L.kind !== 'aneurysm') { S.lesions.infundibulum++; continue; }
        if (L.counted) { S.lesions.counted++; if (L.certainty === 'explicit') S.lesions.explicit++; else S.lesions.qualified++; if (!L.location) S.lesions.locationUnknown++; else if (L.location.side === 'unknown') S.lesions.sideUnknown++; }
        else if (L.status === 'uncertain') S.lesions.uncertain++; else if (L.status === 'post-treatment') S.lesions.postTreatment++; else if (L.status === 'historical') S.lesions.historical++; else if (L.status === 'not-seen-now') S.lesions.notSeenNow++;
      }
      for (const m of x.measurements) {
        S.measurements.total++; S.measurements[m.status]++;
        if (m.status === 'kept') { S.measurements.byDim[m.dimType] = (S.measurements.byDim[m.dimType] || 0) + 1; if (m.time === 'prior') S.measurements.prior++; if (m.flags.includes('size_outside_usual_range')) S.measurements.outsideRange++; }
        if (m.status === 'excluded') { const k = m.excludeRule.replace('MS-EX-', ''); S.measurements.excludedBy[k] = (S.measurements.excludedBy[k] || 0) + 1; }
      }
      for (const s of x.statements) { S.statements.total++; S.statements.byKind[s.kind] = (S.statements.byKind[s.kind] || 0) + 1; S.statements.byScope[s.scope] = (S.statements.byScope[s.scope] || 0) + 1; }
    }
    return S;
  }

  const FLAG_TEXT = {
    location_unknown: 'An aneurysm with no artery named.', side_unknown: 'An aneurysm whose side is not written.', size_not_linked: 'A size that could not be given to one aneurysm.',
    size_outside_usual_range: 'A size under 0.5 mm or over 60 mm (kept as written; check it).', which_aneurysm_unclear: 'An aneurysm word that could mean more than one aneurysm.',
    sides_disagree: 'The same vessel is named on the right in one place and on the left in another.', may_duplicate: 'Two aneurysm descriptions that may be the same aneurysm.',
    qualified_certainty: 'An aneurysm described with "probable", "likely" or similar.', measurement_unavailable: 'An aneurysm described as present with no size linked to it.',
    dimension_unclear: 'A single size with no dimension named (maximum, height, width, neck...).',
    count_unclear: 'Plural wording ("aneurysms", "both aneurysms") where the number of aneurysms is not clear.',
    absent_and_present: 'The report says "no aneurysm" in one place and describes an aneurysm in another.',
    non_cerebral: 'An aneurysm outside the brain (for example aortic) is named; it is not counted.',
    decimal_comma: 'A size written with a decimal comma ("4,5 mm") was read as 4.5 mm.',
    respectively_not_paired: '"Respectively" with a number of sizes that does not match the number of aneurysms; sizes not paired.',
    read_error: 'This report could not be read; the error is recorded.',
  };

  const api = { VERSION, STATE, FLAG_TEXT, report, cohort, cohortChunked, summarize };
  ALA.extract = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
