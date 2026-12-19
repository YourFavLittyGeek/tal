/* ALA matching: which aneurysm descriptions in a patient's exams are the same aneurysm (Phase 3).
   Works inside one patient only, exam by exam in date order. Each aneurysm described in an exam (a "lesion" from the
   Phase 2 reader) is an observation. An observation joins an earlier aneurysm only when the match is confident:
   the locations agree and the pairing is one to one (exactly one earlier aneurysm fits it, and it is the only
   observation in this exam that fits that aneurysm). Every other fit is "uncertain": the observation starts its own
   aneurysm record, the possible link is kept with its reasons, and both records are marked for review. A match is
   never forced. Sizes never decide a match; a large size difference is only flagged.
   Reviewer decisions (link same / link different) are applied beside the machine verdict, never over it, and only
   when they carry reviewer initials. Nothing here reads treatment or computes growth (timeline.js, pretreat.js). */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const AN = ALA.anatomy || (isNode ? require('./anatomy.js') : null);
  const VERSION = 'match-1.1.1'; // 1.1.1: count_list_mismatch reaches the aneurysm (FA-7)

  // Lesion statuses that describe this patient's aneurysm in this exam (or its history). Negated, family, ruled-out
  // and recommendation-only wording are not observations.
  const OBS_STATUS = new Set(['present', 'uncertain', 'post-treatment', 'historical', 'not-seen-now']);
  // Different arteries that can name one aneurysm (a junction described from either side). A fit across these is never
  // confident: it is "uncertain".
  const NEAR_ARTERY = [['ICA', 'MCA'], ['ICA', 'ACA'], ['ACOM', 'ACA'], ['Basilar', 'PCA'], ['Basilar', 'SCA'], ['Basilar', 'AICA'], ['Basilar', 'VBJ'], ['Vertebral', 'VBJ'], ['Vertebral', 'PICA']];
  // Different segments of one artery that sit next to each other and can be written either way.
  const NEAR_SEGMENT = { ICA: [['ophthalmic', 'paraclinoid'], ['ophthalmic', 'clinoid'], ['ophthalmic', 'supraclinoid'], ['ophthalmic', 'superior hypophyseal'], ['paraclinoid', 'superior hypophyseal'], ['paraclinoid', 'clinoid'], ['supraclinoid', 'clinoid'], ['cavernous', 'clinoid'], ['cavernous', 'paraclinoid'], ['PCOM', 'communicating'], ['AChA', 'communicating'], ['supraclinoid', 'PCOM'], ['supraclinoid', 'AChA'], ['supraclinoid', 'terminus']],
    MCA: [['M1', 'bifurcation'], ['M1', 'trifurcation'], ['bifurcation', 'trifurcation'], ['bifurcation', 'M2'], ['trifurcation', 'M2']],
    ACA: [['A1', 'A2'], ['A2', 'A3'], ['A3', 'genu']], Basilar: [['tip', 'junction']], Vertebral: [['V4', 'junction']] };
  const pairIn = (list, a, b) => (list || []).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const LATERAL = (s) => s === 'R' || s === 'L';
  const sideWord = (s) => AN.SIDE_LABEL[s] || s;

  // Compare two locations. Returns { verdict: 'match' | 'partial' | 'uncertain' | 'different', reasons[], rule }.
  // 'partial' is a fit where one description is less specific (segment named in one only); it becomes a confident link
  // only when the pairing is one to one, and it is flagged.
  function compareLoc(a, b) {
    if (!a || !b || !a.artery || !b.artery) return { verdict: 'uncertain', rule: 'MT-LOC-NONE', reasons: ['the location is not stated in at least one of the two descriptions'] };
    const midline = AN.MIDLINE.has(a.artery) || AN.MIDLINE.has(b.artery);
    if (a.artery !== b.artery) {
      if (LATERAL(a.side) && LATERAL(b.side) && a.side !== b.side) return { verdict: 'different', rule: 'MT-SIDE-DIFF', reasons: [`different sides (${sideWord(a.side)} and ${sideWord(b.side)})`] };
      if (pairIn(NEAR_ARTERY, a.artery, b.artery)) return { verdict: 'uncertain', rule: 'MT-ART-NEAR', reasons: [`neighbouring vessels (${AN.label(a)} and ${AN.label(b)}) can name one aneurysm at their junction`] };
      return { verdict: 'different', rule: 'MT-ART-DIFF', reasons: [`different arteries (${a.artery} and ${b.artery})`] };
    }
    const reasons = [];
    // side
    if (a.side !== b.side) {
      if (LATERAL(a.side) && LATERAL(b.side)) {
        if (!midline) return { verdict: 'different', rule: 'MT-SIDE-DIFF', reasons: [`different sides (${sideWord(a.side)} and ${sideWord(b.side)})`] };
        return { verdict: 'uncertain', rule: 'MT-SIDE-MIDLINE', reasons: [`a midline vessel described on the ${sideWord(a.side)} in one exam and on the ${sideWord(b.side)} in the other`] };
      }
      if (a.side === 'unknown' || b.side === 'unknown') return { verdict: 'uncertain', rule: 'MT-SIDE-ONE', reasons: ['the side is stated in only one of the two descriptions'] };
      return { verdict: 'uncertain', rule: 'MT-SIDE-OTHER', reasons: [`sides written differently (${sideWord(a.side)} and ${sideWord(b.side)})`] };
    }
    // segment and branch
    for (const k of ['segment', 'branch']) {
      const x = a[k] || '', y = b[k] || '';
      if (x && y && x !== y) {
        if (k === 'segment' && pairIn(NEAR_SEGMENT[a.artery], x, y)) return { verdict: 'uncertain', rule: 'MT-SEG-NEAR', reasons: [`neighbouring ${a.artery} segments (${x} and ${y})`] };
        return { verdict: 'different', rule: k === 'segment' ? 'MT-SEG-DIFF' : 'MT-BRANCH-DIFF', reasons: [`different ${k}s of the ${a.artery} (${x} and ${y})`] };
      }
      if (!!x !== !!y) reasons.push(`the ${k} (${x || y}) is named in only one of the two descriptions`);
    }
    if (reasons.length) return { verdict: 'partial', rule: 'MT-LOC-PARTIAL', reasons };
    return { verdict: 'match', rule: 'MT-LOC-SAME', reasons: [a.segment || a.branch ? `same location (${AN.label(a)})` : `same side and artery, no segment named in either (${AN.label(a)})`] };
  }

  const spec = (l) => (!l ? 0 : l.specificity === 'segment' ? 3 : l.specificity === 'artery' ? 2 : 1) + (l && l.side !== 'unknown' ? 0.5 : 0);
  const pairKey = (a, b) => (a < b ? a + '~' + b : b + '~' + a);

  // Usable review decisions (D9: initials required). Returns { links: Map(pairKey -> decision), ignored[] }.
  function readReviews(reviews) {
    const links = new Map(); const ignored = [];
    for (const r of reviews || []) {
      if (!r || r.kind !== 'link') continue;
      if (!r.reviewer || !String(r.reviewer).trim()) { ignored.push({ review: r, reason: 'no reviewer initials' }); continue; }
      if (!['same', 'different'].includes(r.decision) || !r.a || !r.b) { ignored.push({ review: r, reason: 'link review needs a, b and decision same or different' }); continue; }
      // Phase 5 audit P5-4: two aneurysms of one report are never joined here, so such a merge is listed, not dropped silently
      if (r.decision === 'same' && String(r.a).split(':')[0] === String(r.b).split(':')[0]) { ignored.push({ review: r, reason: 'a merge of two aneurysms described in the same report is not applied: one report that names two aneurysms is read as two' }); continue; }
      links.set(pairKey(r.a, r.b), r);
    }
    return { links, ignored };
  }

  // Observations of one exam: aneurysm lesions with an observation status.
  function observations(entry, x, report) {
    if (!x) return [];
    const out = [];
    for (const L of x.lesions || []) {
      if (L.kind !== 'aneurysm' || !OBS_STATUS.has(L.status)) continue;
      const ms = (x.measurements || []).filter((m) => m.lesionId === L.lesionId && m.status === 'kept');
      out.push({ obsId: `${entry.reportId}:${L.lesionId}`, reportId: entry.reportId, lesionId: L.lesionId, date: entry.date, examLabel: entry.examLabel, modality: entry.modality, orderUnknown: !!entry.orderUnknown,
        status: L.status, certainty: L.certainty, location: L.location || null, locationLabel: AN.label(L.location), treatedWords: L.treatedWords || [], lesionFlags: (L.flags || []).slice(),
        measIds: ms.map((m) => m.measId), current: ms.filter((m) => m.time !== 'prior' && m.time !== 'historical'), prior: ms.filter((m) => m.time === 'prior' || m.time === 'historical'),
        statements: (x.statements || []).filter((s) => s.lesionId === L.lesionId), sentenceIdx: L.mentions && L.mentions[0] ? L.mentions[0].sentenceIdx : null, trackId: null });
    }
    return out;
  }
  const largest = (o) => { const v = []; for (const m of o.current) for (const x of m.valuesMm) if (x != null) v.push(x); return v.length ? Math.max(...v) : null; };

  // Match one patient's exams. `entries` are cohort timeline entries in date order (only counted, dated exams are used).
  function patient(p, pIndex, extractionById, reviews) {
    const R = readReviews(reviews);
    const exams = p.timeline.filter((e) => e.counted && e.date);
    const tracks = []; const allObs = []; const links = [];
    const pid = 'P' + String(pIndex + 1).padStart(4, '0');
    // Phase 5 audit P5-5: a track started because a reviewer separated it from an earlier one remembers that track
    // (splitFrom). A later exam that fits both parts follows the later part, so one separation gives two aneurysms,
    // not one per exam. Only reviewer decisions set splitFrom, so the software result is unchanged.
    const byTrack = (id) => tracks.find((T) => T.trackId === id);
    const ancestors = (T) => { const out = new Set(); const st = [...(T.splitFrom || [])]; while (st.length) { const id = st.pop(); if (out.has(id)) continue; out.add(id); const U = byTrack(id); if (U) st.push(...(U.splitFrom || [])); } return out; };
    const newTrack = (o) => { const T = { trackId: `${pid}-A${tracks.length + 1}`, obs: [o], location: o.location, firstDate: o.date, firstExam: o.examLabel, possibleSameAs: [], laterMaybe: [], flags: [] }; o.trackId = T.trackId; o.linkVerdict = 'first'; tracks.push(T); return T; };
    for (const e of exams) {
      const obs = observations(e, extractionById.get(e.reportId), null);
      allObs.push(...obs);
      if (!obs.length) continue;
      const before = tracks.slice(); // aneurysms known before this exam; two lesions of one report are never joined here
      // machine verdict for every observation against every earlier aneurysm (its most specific location so far)
      const V = obs.map((o) => before.map((T) => {
        const v = compareLoc(o.location, T.location);
        // a lesion the report calls new, at the site of an aneurysm already described: not confident
        const callsNew = o.statements.some((s) => s.kind === 'new' && s.scope === 'one');
        let verdict = v.verdict; const reasons = v.reasons.slice(); let rule = v.rule;
        if (callsNew && (verdict === 'match' || verdict === 'partial')) { verdict = 'uncertain'; rule = 'MT-NEW-CONFLICT'; reasons.push('the report calls this aneurysm new, but an earlier exam describes an aneurysm at this site'); }
        // reviewer decision on this observation and any observation already in the aneurysm
        let review = null; for (const q of T.obs) { const r = R.links.get(pairKey(o.obsId, q.obsId)); if (r) { review = r; break; } }
        return { o, T, machine: verdict, rule, reasons, review, verdict: review ? (review.decision === 'same' ? 'reviewed-same' : 'reviewed-different') : verdict };
      }));
      const fits = (v) => v.verdict === 'match' || v.verdict === 'partial' || v.verdict === 'reviewed-same';
      const fitAtStart = new Map(); for (const r of V) for (const v of r) fitAtStart.set(v, fits(v)); // one-to-one is judged on the verdicts before any is changed, so the result does not depend on the order of lesions
      obs.forEach((o, i) => {
        const row = V[i];
        const reviewedSame = row.filter((v) => v.verdict === 'reviewed-same');
        let link = null;
        if (reviewedSame.length === 1) link = reviewedSame[0];
        else if (reviewedSame.length > 1) { for (const v of reviewedSame) { v.verdict = 'uncertain'; v.reasons.push('reviewer decisions join this observation to more than one aneurysm'); } }
        else {
          const cand = row.filter(fits);
          if (cand.length === 1) {
            const T = cand[0].T; const others = V.map((r) => r.find((v) => v.T === T)).filter((v, j) => j !== i && v && fitAtStart.get(v));
            if (!others.length) link = cand[0];
            else { cand[0].verdict = 'uncertain'; cand[0].reasons.push('another aneurysm in this exam fits the same earlier aneurysm'); }
          } else if (cand.length > 1) {
            const later = cand.filter((v) => { const up = ancestors(v.T); return cand.every((w) => w === v || up.has(w.T.trackId)); });
            const others = later.length === 1 ? V.map((r) => r.find((v) => v.T === later[0].T)).filter((v, j) => j !== i && v && fitAtStart.get(v)) : [];
            if (later.length === 1 && !others.length) { link = later[0]; link.followsSplit = true; link.reasons.push('a reviewer separated an earlier exam of this aneurysm; this later exam fits both parts and follows the later part'); }
            else for (const v of cand) { v.verdict = 'uncertain'; v.reasons.push('more than one earlier aneurysm fits this description'); }
          }
        }
        // partial fits stay confident only when no other aneurysm of the patient has ever been described on that artery and side
        if (link && link.verdict === 'partial') {
          const up = link.followsSplit ? ancestors(link.T) : new Set();
          const same = before.filter((T) => T !== link.T && !up.has(T.trackId) && T.location && o.location && T.location.artery === o.location.artery && T.location.side === o.location.side);
          if (same.length) { link.verdict = 'uncertain'; link.reasons.push('another aneurysm of this patient was described on the same artery and side'); link = null; }
        }
        // same artery, other side, and the earlier aneurysm is not described on its own side in this exam: possibly a
        // left/right error in one report, so the two records are kept apart but marked as possibly the same
        if (!link) for (const v of row) {
          if (v.verdict !== 'different' || v.rule !== 'MT-SIDE-DIFF') continue;
          const seenNow = V.some((r) => { const w = r.find((x) => x.T === v.T); return w && fitAtStart.get(w); });
          if (!seenNow) { v.verdict = 'uncertain'; v.rule = 'MT-SIDE-SWAP'; v.reasons.push('same artery on the other side, and the earlier aneurysm is not described in this exam: possible left/right error'); }
        }
        if (link) {
          const T = link.T; T.obs.push(o); o.trackId = T.trackId; o.linkVerdict = link.verdict === 'reviewed-same' ? 'reviewed' : link.verdict; o.linkReasons = link.reasons; o.linkRule = link.rule;
          if (spec(o.location) > spec(T.location)) T.location = o.location;
          if (link.verdict === 'partial') o.linkFlags = ['location_more_specific_in_one_exam'];
          if (link.followsSplit) o.linkFlags = (o.linkFlags || []).concat('follows_reviewer_split');
          const untreated = (q) => q.status !== 'post-treatment' && !(q.treatedWords || []).length; // a treated sac or residual neck is not compared
          const prevSize = (() => { for (let k = T.obs.length - 2; k >= 0; k--) { const s = untreated(T.obs[k]) ? largest(T.obs[k]) : null; if (s != null) return s; } return null; })(); const sz = untreated(o) ? largest(o) : null;
          if (prevSize != null && sz != null && Math.max(prevSize, sz) >= 2 * Math.min(prevSize, sz)) { o.linkFlags = (o.linkFlags || []).concat('size_differs_twofold'); }
        } else { const T = newTrack(o); const split = row.filter((v) => v.verdict === 'reviewed-different' && (v.machine === 'match' || v.machine === 'partial')).map((v) => v.T.trackId); if (split.length) T.splitFrom = split; }
        for (const v of row) {
          if (v.verdict === 'different' || v.verdict === 'reviewed-different') continue;
          if (link && v === link) { links.push({ from: v.T.trackId, obsId: o.obsId, verdict: o.linkVerdict, machine: v.machine, rule: v.rule, reasons: v.reasons, reviewer: v.review ? v.review.reviewer : '' }); continue; }
          if (v.verdict === 'uncertain') {
            const own = tracks.find((T) => T.trackId === o.trackId);
            links.push({ from: v.T.trackId, obsId: o.obsId, verdict: 'uncertain', machine: v.machine, rule: v.rule, reasons: v.reasons, toTrack: own ? own.trackId : '' });
            // only an observation that joined no aneurysm makes two records "possibly the same"; an observation that
            // joined one aneurysm confidently and only loosely fits another changes neither record
            if (!link && own && own !== v.T) { if (!own.possibleSameAs.includes(v.T.trackId)) own.possibleSameAs.push(v.T.trackId); if (!v.T.laterMaybe.includes(own.trackId)) v.T.laterMaybe.push(own.trackId); }
          }
        }
      });
    }
    for (const T of tracks) {
      T.label = AN.label(T.location);
      T.definite = T.obs.some((o) => o.status === 'present' || o.status === 'post-treatment');
      T.nExams = new Set(T.obs.map((o) => o.reportId)).size;
      T.lastDate = T.obs[T.obs.length - 1].date;
      if (T.possibleSameAs.length) T.flags.push('match_uncertain');
      if (T.laterMaybe.length) T.flags.push('later_description_may_be_this');
      if (T.obs.some((o) => (o.linkFlags || []).includes('location_more_specific_in_one_exam'))) T.flags.push('location_more_specific_in_one_exam');
      if (T.obs.some((o) => (o.linkFlags || []).includes('size_differs_twofold'))) T.flags.push('size_differs_twofold');
      if (!T.location || !T.location.artery) T.flags.push('location_unknown');
      if (T.obs.some((o) => (o.lesionFlags || []).includes('count_list_mismatch'))) T.flags.push('count_list_mismatch');
      if (T.obs.some((o) => o.status === 'uncertain')) T.flags.push('uncertain_wording');
    }
    return { pid, exams, tracks, observations: allObs, links, ignoredReviews: R.ignored };
  }

  const api = { VERSION, compareLoc, patient, observations, readReviews, pairKey, OBS_STATUS };
  ALA.match = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
