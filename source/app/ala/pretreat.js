/* ALA pretreatment analysis (Phase 3): size comparisons between an aneurysm's pre-treatment exams and its
   pretreatment category (spec 4.4, 4.5; decisions D3 and D4).
   - Only pre-treatment exams of one aneurysm are used (timeline.js decides the phase). Post-treatment and "not known"
     exams are never used in a growth comparison; their sizes stay visible in the timeline.
   - A computed comparison needs the same aneurysm (confident match or reviewer decision), the same dimension
     (maximum with maximum, neck with neck, a plain single size with a plain single size; never neck with sac), and
     the same modality (CTA, MRA or DSA). Different modalities, an unknown modality, several sizes with no dimension
     names, a range, two different sizes for one dimension in one report, or two exams on one day are shown with the
     reason they are not compared. A reviewer decision with initials can allow a comparison (D4).
   - Change (mm) = latest - previous; change (%) = (latest - previous) / previous x 100. No growth threshold (D3):
     any increase between comparable sizes is a "quantitative increase", which is never called growth.
   - Radiologist statements (enlarged, stable, decreased, new, hard to compare) are kept apart from computed changes
     and the category says which one it rests on. A statement about "the aneurysms" or one whose aneurysm is unclear is
     never applied to one aneurysm; it is listed for review.
   - One exam is never "stable". Missing never means negative.
   Phase 3 audit fixes: hedged statements set no direction and go to review; sizes of different dimensions get a "not
   comparable" row with the reason; "New aneurysm" needs "new" wording or an earlier CTA, MRA or DSA that states no
   aneurysm, otherwise "first described" and review; same-day sizes that differ are flagged; a reported pair keeps its
   sentence. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const MT = ALA.match || (isNode ? require('./match.js') : null);
  const TL = ALA.timeline || (isNode ? require('./timeline.js') : null);
  const TR = ALA.treatment || (isNode ? require('./treatment.js') : null);
  const PO = ALA.posttreat || (isNode ? require('./posttreat.js') : null);
  const VERSION = 'pretreat-1.3.3'; // 1.3.3: fix2 audit A N-2 (time_unclear sizes), A N-5; 1.3.2: fixes audit FC-4; 1.3.1: fixes audit FA-3, FA-5, FA-6, FA-7, FA-11

  const CAT = {
    enlarge: { n: 1, label: 'Possible interval enlargement', def: 'A radiologist statement documents enlargement (or the report gives an earlier and a larger current size for this aneurysm). Not confirmed growth.' },
    quant: { n: 2, label: 'Quantitative increase', def: 'Comparable sizes (same aneurysm, same dimension, same modality) are larger on a later pre-treatment exam. No threshold is applied, so any increase counts; this is a number, not clinically confirmed growth.' },
    stable: { n: 3, label: 'No documented interval change', def: 'Reports state the aneurysm is stable or unchanged across at least two exams, or comparable sizes are equal. This is not proof of no growth.' },
    decrease: { n: 4, label: 'Possible decrease', def: 'A statement or comparable sizes document a decrease; needs interpretation.' },
    indet: { n: 5, label: 'Indeterminate', def: 'The evidence conflicts (for example "stable" with a larger size, or increases and decreases), the sizes cannot be compared, or the aneurysm may be the same as another record (uncertain match).' },
    insufficient: { n: 6, label: 'Insufficient longitudinal data', def: 'Too few pre-treatment exams, or no sizes or statements to compare. Never read as stable.' },
    newAn: { n: 7, label: 'New aneurysm', def: 'Called new by the report, or an earlier CTA, MRA or DSA of this patient states no aneurysm, with no later pre-treatment exam yet. An aneurysm whose earlier exams are only silent is "first described" and sent to review instead.' },
    treated: { n: 8, label: 'Treated', def: 'Treatment of this aneurysm is found; the pretreatment analysis stops at the treatment boundary and its result is given separately.' },
  };
  const MODS = new Set(['CTA', 'MRA', 'DSA']);
  const DIR_OF_KIND = { enlarged: '+', decreased: '-', 'stable or unchanged': '0', 'no enlargement stated': '0' };
  const round = (v, d) => { const k = Math.pow(10, d); return Math.round(v * k) / k; };

  // Sizes of one observation by dimension key. A key with two different values in one report is not usable.
  function sizesOf(o) {
    const map = new Map(); const add = (key, v, m, note) => { const cur = map.get(key); if (!cur) map.set(key, { key, value: v, measIds: [m.measId], approx: m.approx || '', flags: m.flags.slice(), note, values: Array.isArray(v) ? v : [v], conflict: false }); else { cur.measIds.push(m.measId); if (JSON.stringify(cur.value) !== JSON.stringify(v)) cur.conflict = true; } };
    const skipped = [];
    for (const m of o.current) {
      if (m.range || m.valuesMm.some((v) => v == null)) { skipped.push({ measId: m.measId, why: m.range ? 'a range of sizes, not one size' : 'size could not be converted to mm' }); continue; }
      if (m.dimType === 'labelled' && Array.isArray(m.dims)) { m.dims.forEach((d, i) => add(d, m.valuesMm[i], m, 'labelled')); continue; }
      if (m.n === 1) { add(m.dimType === 'unspecified' ? 'single size (no dimension named)' : m.dimType, m.valuesMm[0], m, m.dimType === 'unspecified' ? 'unlabelled' : 'labelled'); continue; }
      if (['max', 'height', 'width', 'length', 'neck', 'dome'].includes(m.dimType)) { skipped.push({ measId: m.measId, why: `${m.n} numbers labelled ${m.dimType}` }); continue; }
      add(`${m.n} sizes, no dimension names`, m.valuesMm.slice(), m, 'unlabelled');
    }
    return { map, skipped };
  }
  // fixes audit FA-5: a size that can take part in a comparison (not a limit, not from a possible-aneurysm exam)
  const usableSize = (o, so, key) => { const v = so.map.get(key); return !!v && o.status !== 'uncertain' && !BOUND.test(v.approx || '') && !v.flags.includes('time_unclear'); };
  const isMulti = (key) => /sizes, no dimension names$/.test(key);
  // fixes audit FA-4: every limit wording that measure.js reads ("at most", "no larger than", "2 mm or less"...)
  const BOUND = /^(?:less than|greater than|more than|under|over|at least|at most|sub|below|smaller than|larger than|less than or equal to|greater than or equal to|(?:no|not) (?:more|larger|greater|bigger|longer|wider) than|or less|or more|<|>|<=|>=|=<|=>|≤|≥)$/;

  // Compare two observations' sizes for one key.
  function compare(p, q, sp, sq, key, approvals) {
    const a = sp.map.get(key), b = sq.map.get(key);
    const c = { key, fromObs: p.obsId, toObs: q.obsId, fromDate: p.date, toDate: q.date, fromModality: p.modality, toModality: q.modality, from: a.value, to: b.value, fromMeas: a.measIds, toMeas: b.measIds, comparable: true, whyNot: '', deltaMm: null, pct: null, dir: '', flags: [], approvedBy: '' };
    const appr = approvals.get(`${p.obsId}~${q.obsId}~${key}`);
    const no = (why) => { c.comparable = false; c.whyNot = why; };
    if (a.conflict || b.conflict) no('two different sizes for this dimension in one report');
    else if (p.date === q.date) no('two exams on the same day');
    else if (isMulti(key)) no('several sizes with no dimension names: which one is the maximum is not known');
    // Phase 7 A4: "less than 2 mm", "<3 mm", "greater than 25 mm" are limits, not measured sizes
    else if (BOUND.test(a.approx) || BOUND.test(b.approx)) no(`one size is a limit ("${BOUND.test(a.approx) ? a.approx : b.approx}"), not a measured size`);
    // fix2 audit A N-2: a size whose wording leaves open whether it is this exam's size or an earlier one is shown, not compared
    else if (a.flags.includes('time_unclear') || b.flags.includes('time_unclear')) no('the wording leaves open whether one size is from this exam or an earlier one');
    // Phase 7 A11: a size from an exam that describes only a possible aneurysm is shown, not compared by default
    else if (p.status === 'uncertain' || q.status === 'uncertain') no('one exam describes only a possible aneurysm');
    else if (!MODS.has(p.modality) || !MODS.has(q.modality)) no(`modality not known for both exams (${p.modality} and ${q.modality})`);
    else if (p.modality !== q.modality) no(`different modalities (${p.modality} and ${q.modality}): not compared by default`);
    if (!c.comparable && appr && !(a.conflict || b.conflict) && p.date !== q.date) { c.comparable = true; c.approvedBy = appr.reviewer; c.flags.push('comparison_allowed_by_reviewer'); c.whyNotMachine = c.whyNot; c.whyNot = ''; }
    if (c.comparable) {
      const fv = isMulti(key) ? Math.max(...a.value) : a.value, tv = isMulti(key) ? Math.max(...b.value) : b.value;
      if (isMulti(key)) c.flags.push('largest_value_used');
      c.deltaMm = round(tv - fv, 2); c.pct = fv > 0 ? round((tv - fv) / fv * 100, 1) : null;
      c.dir = c.deltaMm > 0 ? '+' : c.deltaMm < 0 ? '-' : '0';
      if (a.approx || b.approx) c.flags.push('approximate_size');
      if (a.note === 'unlabelled') c.flags.push('no_dimension_named');
      if ([].concat(a.flags, b.flags).includes('size_outside_usual_range')) c.flags.push('size_outside_usual_range');
    }
    return c;
  }

  // Explicit evidence in one observation: statements about this aneurysm, and the report's own earlier and current size.
  function explicitOf(o) {
    const st = []; const unapplied = [];
    for (const s of o.statements) {
      if (s.scope !== 'one') continue;
      st.push({ stmtId: s.stmtId, kind: s.kind, dir: DIR_OF_KIND[s.kind] || '', raw: s.raw, degree: s.degree, sentenceIdx: s.sentenceIdx, rule: s.rule, span: s.span, hedged: !!s.hedged, hedge: s.hedge || '', flags: (s.flags || []).slice(), scopeReason: s.scopeReason || '' });
    }
    const pairs = [];
    // fixes audit FA-3: only a size the report gives as the earlier size ("previously 3 mm") pairs; a size in history wording does not
    const prior = new Map(); for (const m of o.prior) if (m.time !== 'historical' && m.n === 1 && m.valuesMm[0] != null && !m.range && !BOUND.test(m.approx || '') && !m.flags.includes('time_unclear')) (prior.get(m.dimType) || prior.set(m.dimType, []).get(m.dimType)).push(m);
    for (const m of o.current) {
      if (m.n !== 1 || m.valuesMm[0] == null || m.range || BOUND.test(m.approx || '') || m.flags.includes('time_unclear')) continue;
      const ps = prior.get(m.dimType) || []; if (ps.length !== 1) continue;
      const pm = ps[0]; const d = round(m.valuesMm[0] - pm.valuesMm[0], 2);
      // the source sentence and words are kept, so the pair is shown with what the report wrote (ALA3-09)
      const sp = pm.sentenceIdx === m.sentenceIdx ? { start: Math.min(pm.span.start, m.span.start), end: Math.max(pm.span.end, m.span.end) } : m.span;
      pairs.push({ priorMeas: pm.measId, currentMeas: m.measId, prior: pm.valuesMm[0], current: m.valuesMm[0], deltaMm: d, pct: pm.valuesMm[0] > 0 ? round(d / pm.valuesMm[0] * 100, 1) : null, dir: d > 0 ? '+' : d < 0 ? '-' : '0', rule: 'PT-REPORTED-PAIR', sentenceIdx: m.sentenceIdx, priorSentenceIdx: pm.sentenceIdx, span: sp, priorRaw: pm.raw, currentRaw: m.raw });
    }
    return { st, pairs, unapplied };
  }

  // Statements in a report that could be about this aneurysm but are not tied to it.
  function unappliedIn(x, o) {
    return (x.statements || []).filter((s) => (s.scope === 'all' || s.scope === 'unclear') && DIR_OF_KIND[s.kind] !== undefined).map((s) => ({ stmtId: s.stmtId, kind: s.kind, scope: s.scope, raw: s.raw, hedged: !!s.hedged, sentenceIdx: s.sentenceIdx, span: s.span, why: s.scope === 'all' ? 'said about all or both aneurysms; not applied to one aneurysm without review' : s.scopeReason || 'which aneurysm it is about is not clear' }));
  }

  // The pretreatment assessment over a set of pre-treatment observations (date order).
  function assess(obs, T, ctx) {
    const exams = obs.filter((o, i, a) => a.findIndex((q) => q.reportId === o.reportId) === i);
    const res = { nPreExams: exams.length, category: '', categoryKey: '', basis: '', reasons: [], comparisons: [], explicit: [], reportedPairs: [], conflicts: [], unappliedStatements: [], flags: [], sameDaySizes: [] };
    const sizes = new Map(obs.map((o) => [o.obsId, sizesOf(o)]));
    // computed comparisons: each size against the latest earlier pre-treatment exam with the same dimension and the same
    // modality (comparable), and also against the exam just before it when that one is another modality (shown, not compared)
    for (let i = 0; i < obs.length; i++) {
      const q = obs[i]; const sq = sizes.get(q.obsId);
      for (const key of sq.map.keys()) {
        let same = null, last = null, sameAny = null;
        for (let j = i - 1; j >= 0; j--) { const p = obs[j]; if (p.date === q.date && p.reportId !== q.reportId) { if (!last && sizes.get(p.obsId).map.has(key)) last = p; continue; } const sp = sizes.get(p.obsId); if (!sp.map.has(key)) continue; if (!last) last = p; if (MODS.has(p.modality) && p.modality === q.modality) { if (!sameAny) sameAny = p; if (!same && usableSize(p, sp, key)) same = p; } if (same && last) break; }
        const done = new Set();
        for (const p of [same, sameAny, last]) { if (!p || done.has(p.obsId)) continue; done.add(p.obsId); res.comparisons.push(compare(p, q, sizes.get(p.obsId), sq, key, ctx.approvals)); }
        // a reviewer-allowed comparison against any earlier exam
        for (let j = i - 1; j >= 0; j--) { const p = obs[j]; if (done.has(p.obsId) || !ctx.approvals.has(`${p.obsId}~${q.obsId}~${key}`) || !sizes.get(p.obsId).map.has(key)) continue; done.add(p.obsId); res.comparisons.push(compare(p, q, sizes.get(p.obsId), sq, key, ctx.approvals)); }
      }
    }
    // an exam with sizes but no comparison row (every size is another dimension than the earlier exam's): one row that says
    // the dimensions differ, so the exclusion has a reason (ALA3-05). Different dimensions are never compared.
    for (let i = 1; i < obs.length; i++) {
      const q = obs[i]; const sq = sizes.get(q.obsId);
      if (!sq.map.size || res.comparisons.some((c) => c.toObs === q.obsId)) continue;
      let p = null; for (let j = i - 1; j >= 0; j--) if (obs[j].date < q.date && sizes.get(obs[j].obsId).map.size) { p = obs[j]; break; }
      if (!p) continue;
      const sp = sizes.get(p.obsId); const pk = [...sp.map.keys()], qk = [...sq.map.keys()];
      const vals = (S, ks) => (ks.length === 1 ? S.map.get(ks[0]).value : ks.map((k) => S.map.get(k).value));
      res.comparisons.push({ key: `${pk.join(' + ')} vs ${qk.join(' + ')}`, fromObs: p.obsId, toObs: q.obsId, fromDate: p.date, toDate: q.date, fromModality: p.modality, toModality: q.modality, from: vals(sp, pk), to: vals(sq, qk), fromMeas: [].concat(...pk.map((k) => sp.map.get(k).measIds)), toMeas: [].concat(...qk.map((k) => sq.map.get(k).measIds)), comparable: false, whyNot: `different dimensions (${pk.join(', ')} and ${qk.join(', ')}): not compared`, deltaMm: null, pct: null, dir: '', flags: ['different_dimensions'], approvedBy: '' });
    }
    // two exams on one day giving different sizes for one dimension: flagged, and so is any comparison from one of them (ALA3-08)
    for (let i = 0; i < obs.length; i++) for (let j = i + 1; j < obs.length; j++) {
      const a = obs[i], b = obs[j]; if (a.date !== b.date || a.reportId === b.reportId) continue;
      const sa = sizes.get(a.obsId), sb = sizes.get(b.obsId);
      for (const key of sa.map.keys()) {
        if (!sb.map.has(key) || JSON.stringify(sa.map.get(key).value) === JSON.stringify(sb.map.get(key).value)) continue;
        res.sameDaySizes.push({ date: a.date, key, obs: [a.obsId, b.obsId], values: [sa.map.get(key).value, sb.map.get(key).value], modalities: [a.modality, b.modality] });
        for (const c of res.comparisons) if (c.key === key && (c.fromObs === a.obsId || c.fromObs === b.obsId) && c.toDate !== a.date && !c.flags.includes('same_day_size_differs')) c.flags.push('same_day_size_differs');
      }
    }
    // explicit evidence. A hedged statement ("questionable", "cannot be excluded", "probably") is kept and shown but sets no
    // direction; it is a disagreement when the sizes or another statement point another way (ALA3-02)
    const hedgedAt = new Map(); // obsId -> Set of hedged directions
    const dirAt = new Map(); // obsId -> Set of explicit directions
    for (const o of obs) {
      const E = explicitOf(o);
      for (const s of E.st) { res.explicit.push(Object.assign({ obsId: o.obsId, date: o.date, reportId: o.reportId }, s)); if (s.dir) { const M = s.hedged ? hedgedAt : dirAt; (M.get(o.obsId) || M.set(o.obsId, new Set()).get(o.obsId)).add(s.dir); } }
      // fixes audit FA-6: an exam that describes only a possible aneurysm gives its reported pair as shown, not as a direction
      for (const pr of E.pairs) { const poss = o.status === 'uncertain'; res.reportedPairs.push(Object.assign({ obsId: o.obsId, date: o.date, reportId: o.reportId }, pr, poss ? { notUsed: 'the exam describes only a possible aneurysm' } : {})); if (poss) { if (!res.flags.includes('pair_from_possible_exam')) res.flags.push('pair_from_possible_exam'); continue; } (dirAt.get(o.obsId) || dirAt.set(o.obsId, new Set()).get(o.obsId)).add(pr.dir); }
      const x = ctx.extractionById.get(o.reportId); if (x) for (const u of unappliedIn(x, o)) res.unappliedStatements.push(Object.assign({ obsId: o.obsId, date: o.date, reportId: o.reportId }, u));
      // "difficult to compare" said of the whole exam applies to every aneurysm in it (it only stops a category, never sets a direction)
      if (x) for (const s of x.statements || []) if (s.scope === 'report' && s.kind === 'hard to compare') res.explicit.push({ obsId: o.obsId, date: o.date, reportId: o.reportId, stmtId: s.stmtId, kind: s.kind, dir: '', raw: s.raw, degree: s.degree, sentenceIdx: s.sentenceIdx, rule: s.rule, span: s.span, scope: 'report' });
    }
    // per exam: explicit directions against computed directions for comparisons ending at that exam
    const cmp = res.comparisons.filter((c) => c.comparable);
    const Eplus = [], Eminus = [], Ezero = [], Cplus = [], Cminus = [], Czero = [];
    for (const o of obs) {
      const ex = dirAt.get(o.obsId) || new Set();
      const cd = new Set(cmp.filter((c) => c.toObs === o.obsId).map((c) => c.dir));
      if (cd.size && res.explicit.some((s) => s.obsId === o.obsId && s.kind === 'hard to compare')) res.conflicts.push({ obsId: o.obsId, date: o.date, why: 'the report says comparison is difficult, but the sizes were compared' });
      if (ex.size > 1) res.conflicts.push({ obsId: o.obsId, date: o.date, why: `statements in this report point different ways (${[...ex].map(dirWord).join(', ')})` });
      for (const d of ex) for (const e of cd) if (d !== e) res.conflicts.push({ obsId: o.obsId, date: o.date, why: `the report says ${dirWord(d)}, the sizes show ${dirWord(e)}` });
      const hx = hedgedAt.get(o.obsId) || new Set();
      for (const h of hx) {
        for (const e of cd) if (h !== e) res.conflicts.push({ obsId: o.obsId, date: o.date, why: `the report says possibly ${dirWord(h)} (hedged), the sizes show ${dirWord(e)}` });
        for (const d of ex) if (h !== d) res.conflicts.push({ obsId: o.obsId, date: o.date, why: `the report says ${dirWord(d)}, and also possibly ${dirWord(h)} (hedged)` });
      }
      if (ex.has('+')) Eplus.push(o); if (ex.has('-')) Eminus.push(o); if (ex.has('0')) Ezero.push(o);
      if (cd.has('+')) Cplus.push(o); if (cd.has('-')) Cminus.push(o); if (cd.has('0')) Czero.push(o);
    }
    const conflictAt = new Set(res.conflicts.map((c) => c.obsId));
    const okE = (L) => L.filter((o) => !conflictAt.has(o.obsId));
    const nNotComp = res.comparisons.filter((c) => !c.comparable).length;
    // sizes that cannot enter any comparison (a range, a unit not read) are listed with their reason, never dropped silently
    res.sizesNotUsed = []; for (const o of obs) for (const k of sizes.get(o.obsId).skipped) res.sizesNotUsed.push(Object.assign({ obsId: o.obsId, date: o.date }, k));
    const nHard = res.explicit.filter((s) => s.kind === 'hard to compare').length;
    const anyNew = res.explicit.some((s) => s.kind === 'new');
    const nHedged = res.explicit.filter((s) => s.hedged).length;
    const set = (k, basis, why) => { res.categoryKey = k; res.category = CAT[k].label; res.basis = basis; res.reasons.push(why); };
    if (!exams.length) set('insufficient', 'none', ctx.nUnknown ? `no exam is certainly before treatment (${ctx.nUnknown} exam(s) with timing "not known")` : 'no pre-treatment exam of this aneurysm');
    else if (okE(Eplus).length) set('enlarge', 'radiologist statement', `enlargement documented on ${okE(Eplus).map((o) => o.date).join(', ')}`);
    else if (okE(Cplus).length && !Cminus.length) set('quant', 'computed sizes', `comparable sizes larger on ${okE(Cplus).map((o) => o.date).join(', ')} (no threshold applied)`);
    else if (res.conflicts.length) set('indet', 'conflict', res.conflicts.map((c) => `${c.date}: ${c.why}`).join('; '));
    else if (Cplus.length && Cminus.length) set('indet', 'computed sizes', 'comparable sizes go up on one exam and down on another');
    else if (Eminus.length || Cminus.length) set('decrease', Eminus.length ? 'radiologist statement' : 'computed sizes', `decrease documented on ${[...new Set(Eminus.concat(Cminus).map((o) => o.date))].join(', ')}`);
    else if ((Ezero.length && exams.length >= 2) || Czero.length) set('stable', Ezero.length && exams.length >= 2 ? 'radiologist statement' : 'computed sizes', Ezero.length && exams.length >= 2 ? `stable or unchanged stated on ${Ezero.map((o) => o.date).join(', ')}` : 'comparable sizes are equal');
    else if (exams.length === 1 && ctx.isNew) set('newAn', ctx.isNewBasis, ctx.isNewWhy);
    else if (exams.length >= 2 && nHedged) set('indet', 'hedged statement', `the only statement about change is hedged (${res.explicit.filter((s) => s.hedged).map((s) => `${s.date}: "${s.raw}", ${s.hedge}`).join('; ')}); it is not used as a direction`);
    else if (exams.length >= 2 && (nNotComp || nHard || res.sizesNotUsed.length)) set('indet', 'not comparable', nHard ? 'the report says comparison is difficult' : 'sizes exist but none can be compared (' + [...new Set(res.comparisons.filter((c) => !c.comparable).map((c) => c.whyNot).concat(res.sizesNotUsed.map((k) => k.why)))].join('; ') + ')');
    else set('insufficient', 'none', exams.length === 1 ? (Ezero.length ? 'only one pre-treatment exam: "stable" in one report is never enough for this category' : 'only one pre-treatment exam') : 'no sizes or statements that can be compared');
    if (exams.length === 1 && (res.categoryKey === 'enlarge' || res.categoryKey === 'decrease')) res.flags.push('compared_with_exam_not_in_data');
    if (anyNew && exams.length > 1) res.flags.push('called_new_when_first_seen');
    if (Cplus.length && Cminus.length) res.flags.push('mixed_directions');
    if (cmp.some((c) => c.flags.includes('approximate_size'))) res.flags.push('approximate_size');
    if (cmp.some((c) => c.flags.includes('no_dimension_named'))) res.flags.push('no_dimension_named');
    if (cmp.some((c) => c.approvedBy)) res.flags.push('comparison_allowed_by_reviewer');
    if (res.unappliedStatements.length) res.flags.push('statement_not_applied');
    if (nHedged) res.flags.push('hedged_statement');
    if (res.explicit.some((s) => (s.flags || []).includes('no_aneurysm_word'))) res.flags.push('statement_without_aneurysm_word');
    if (res.sameDaySizes.length) res.flags.push('same_day_sizes_differ');
    if (res.comparisons.some((c) => c.flags.includes('different_dimensions'))) res.flags.push('different_dimensions');
    // net change first to last comparable size (shown only; the category uses exam-to-exam comparisons)
    return res;
  }
  // Does this report explicitly say there is no aneurysm, in general ("No intracranial aneurysm") or at this site?
  function saysNoAneurysmHere(x, loc) {
    if (!x) return false;
    const senText = (m) => ((x.sentences || [])[m.sentenceIdx] || {}).text || '';
    // "no residual aneurysm", "no aneurysm larger than 3 mm" do not say the site was free of aneurysm
    // fixes audit FA-11: "No new aneurysm.", "No additional aneurysm.", "No other aneurysm is seen." speak of other aneurysms
    // fix2 audit A N-5: the "other" or "new" word must stand just before this aneurysm word; "No intracranial aneurysm and no other
    // vascular abnormality is seen." still says there is no aneurysm
    const beforeIt = (m) => { const sn = (x.sentences || [])[m.sentenceIdx]; return sn && m.span ? sn.text.slice(0, Math.max(0, m.span.start - sn.start)) : senText(m); };
    return (x.mentions || []).some((m) => m.status === 'negated' && m.countable !== false && !/\b(?:residual|remnant|recurren\w*|regrowth|filling|larger\s+than|greater\s+than|over\s+\d|>\s*\d)/i.test(senText(m)) && !/\b(?:new|other|additional|further|second|another|separate|more)\s+(?:[\w-]+\s+){0,2}$/i.test(beforeIt(m)) && (!m.location || !m.location.artery || (loc && m.location.artery === loc.artery && (!['R', 'L'].includes(m.location.side) || m.location.side === loc.side))));
  }
  const dirWord = (d) => (d === '+' ? 'larger' : d === '-' ? 'smaller' : 'unchanged');

  function reviewMaps(reviews) {
    const approvals = new Map(); const ignored = [];
    for (const R of reviews || []) {
      if (!R || R.kind !== 'compare') continue;
      if (!R.reviewer || !String(R.reviewer).trim()) { ignored.push({ review: R, reason: 'no reviewer initials' }); continue; }
      if (!R.from || !R.to || !R.key) { ignored.push({ review: R, reason: 'compare review needs from, to and key' }); continue; }
      approvals.set(`${R.from}~${R.to}~${R.key}`, R);
    }
    return { approvals, ignored };
  }

  // Run matching, treatment boundary and pretreatment analysis for every patient.
  // cohortBuilt: ALA.cohort.build(...) result; extraction: ALA.extract.cohort(...) result;
  // opts: { events: [{ eventId, mrn, date, obs | location, source }], reviews: [{ kind: 'link' | 'phase' | 'compare', ..., reviewer }] }
  function run(cohortBuilt, extraction, opts) {
    opts = opts || {};
    const byId = extraction.byId; const reportsById = cohortBuilt.byId;
    const RV = reviewMaps(opts.reviews);
    const patients = [];
    cohortBuilt.patients.forEach((p, pi) => {
      const M = MT.patient(p, pi, byId, opts.reviews);
      const evs = (opts.events || []).filter((E) => E.mrn === p.mrn);
      const TLr = TL.patient(M, byId, reportsById, evs, opts.reviews);
      const firstExamDate = M.exams.length ? M.exams[0].date : '';
      const readings = new Map(); // post-treatment findings per report, read once
      const aneurysms = M.tracks.map((T) => {
        const ordered = T.obs.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        const pre = ordered.filter((o) => o.phase === 'pre');
        const earlier = M.exams.filter((e) => e.date < T.firstDate); const earlierExams = earlier.length;
        const callsNew = ordered.length && ordered[0].statements.some((s) => s.kind === 'new' && s.scope === 'one');
        // "New aneurysm" needs the report's own "new" wording, or an earlier CTA, MRA or DSA that explicitly says there is
        // no aneurysm (here or anywhere). An earlier exam that is only silent (a head CT, an MRI brain, or a vessel study that
        // does not mention it) is missing data, not absence: the aneurysm is "first described" and sent to review (ALA3-04, Q1 default).
        const negEarlier = earlier.filter((e) => MODS.has(e.modality) && saysNoAneurysmHere(byId.get(e.reportId), T.location));
        const firstDescribed = !T.possibleSameAs.length && !callsNew && earlierExams > 0 && !negEarlier.length;
        const isNew = !T.possibleSameAs.length && (callsNew || negEarlier.length > 0);
        const ctx = { nUnknown: ordered.filter((o) => o.phase === 'uncertain').length, approvals: RV.approvals, extractionById: byId, isNew, isNewBasis: callsNew ? 'radiologist statement' : 'earlier exam states no aneurysm', isNewWhy: callsNew ? 'the report calls this aneurysm new' : `first described on ${T.firstDate}; an earlier ${negEarlier.map((e) => e.modality + ' (' + e.date + ')').join(', ')} states no aneurysm` };
        const preA = assess(pre, T, ctx);
        const A = { aneurysmId: T.trackId, patientIndex: M.pid, location: T.location, label: T.label, firstDate: T.firstDate, lastDate: T.lastDate, nExams: T.nExams, definite: T.definite,
          observations: ordered, boundary: T.boundary, treatment: T.treatment, treatmentSummary: T.treatmentSummary || null, posttreatment: null, pretreatment: preA, provisional: null, possibleSameAs: T.possibleSameAs, laterMaybe: T.laterMaybe, flags: T.flags.slice(), category: '', categoryKey: '', categoryReason: '', needsReview: [] };
        // exams with no phase because of an unknown treatment date or wording not tied to one aneurysm: the result if they were pre-treatment
        const unk = ordered.filter((o) => o.phase === 'uncertain');
        if (unk.length) { const prov = ordered.filter((o) => o.phase === 'pre' || (o.phase === 'uncertain' && !/^same day/.test(o.phaseWhy))); A.provisional = Object.assign(assess(prov, T, ctx), { note: 'If the exams marked "not known" were before treatment. For review only; not counted.' }); }
        if (!T.definite && T.boundary.kind === 'none') { A.category = ''; A.categoryKey = ''; A.categoryReason = T.obs.every((o) => o.status === 'uncertain') ? 'not categorised: described only with uncertain wording ("possible", "cannot exclude")' : 'not categorised: described only as history or not seen now'; }
        else if (T.boundary.kind !== 'none') { A.category = CAT.treated.label; A.categoryKey = 'treated'; A.categoryReason = `${T.treatment}; pretreatment result: ${preA.category}`; }
        else if (T.possibleSameAs.length) { A.category = CAT.indet.label; A.categoryKey = 'indet'; A.categoryReason = `may be the same aneurysm as ${T.possibleSameAs.join(', ')} (match uncertain); review needed`; }
        else { A.category = preA.category; A.categoryKey = preA.categoryKey; A.categoryReason = preA.reasons.join('; '); }
        // review list: every uncertain item is visible
        if (T.possibleSameAs.length) A.needsReview.push(`match uncertain with ${T.possibleSameAs.join(', ')}`);
        if (T.laterMaybe.length) A.needsReview.push(`a later description may be this aneurysm (${T.laterMaybe.join(', ')})`);
        if (unk.length) A.needsReview.push(`${unk.length} exam(s) with no treatment phase: ${unk.map((o) => o.date).join(', ')}`);
        if (T.boundary.kind === 'unknown') A.needsReview.push('treatment date not known');
        if (preA.conflicts.length) A.needsReview.push('statements and sizes disagree');
        if (preA.unappliedStatements.length) A.needsReview.push('a statement about change could not be tied to one aneurysm');
        if (!T.definite) A.needsReview.push('never described as a definite aneurysm');
        if (T.flags.includes('location_unknown')) A.needsReview.push('location not stated');
        if (T.flags.includes('count_list_mismatch')) A.needsReview.push('the report gives a count of aneurysms on one artery, but the aneurysms it then lists do not all fit that artery or name a segment; check the records from that report');
        if (T.flags.includes('size_differs_twofold')) A.needsReview.push('size differs twofold between linked exams');
        if (firstDescribed && A.categoryKey !== 'treated') { A.flags.push('first_described_later'); A.needsReview.push(`first described on ${T.firstDate}; the ${earlierExams} earlier exam(s) do not describe it, but none is a CTA, MRA or DSA that states no aneurysm, so it is not called new`); }
        if (preA.explicit.some((st) => st.hedged)) A.needsReview.push('a statement about change is hedged ("questionable", "cannot be excluded", "probably"); not used as a direction');
        // Phase 4: what the reports say after treatment (treated aneurysms only)
        for (const z of T.boundary.review || []) if (!A.needsReview.includes(z)) A.needsReview.push(z);
        if (T.boundary.kind !== 'none') { A.posttreatment = PO.assess({ M, T, byId, reportsById, readings }); for (const z of A.posttreatment.needsReview) if (!A.needsReview.includes(z)) A.needsReview.push(z); }
        // fixes audit FA-5, FA-6: a size left out of comparison as a limit or as a possible aneurysm is checked by a reviewer
        // fix2 audit A N-2: a size whose time the wording leaves open ("Seen today with history of a 3 mm ...", "recurrence of a 7 mm ...")
        { const tu = []; for (const o of ordered) for (const m of [].concat(o.current || [], o.prior || [])) if ((m.flags || []).includes('time_unclear')) tu.push(`${o.date || 'undated'}: ${m.raw}`);
          if (tu.length) { A.flags.push('size_time_unclear'); A.needsReview.push(`the wording leaves open whether a size is from this exam or an earlier one, so it is not compared (${[...new Set(tu)].join('; ')}); check the sentence`); } }
        { const lim = preA.comparisons.filter((c) => !c.comparable && /is a limit|only a possible aneurysm/.test(c.whyNot)); if (lim.length) A.needsReview.push(`a size is a limit or comes from an exam that describes only a possible aneurysm, so it is not compared (${[...new Set(lim.map((c) => `${c.fromDate} to ${c.toDate}`))].join('; ')})`); }
        if (preA.flags.includes('pair_from_possible_exam')) A.needsReview.push('an exam that describes only a possible aneurysm reports an earlier and a current size; not used as a direction');
        if (preA.sameDaySizes.length) A.needsReview.push(`two exams on one day give different sizes: ${preA.sameDaySizes.map((d) => `${d.date} ${d.key} ${d.values.map((v) => JSON.stringify(v)).join(' and ')} mm`).join('; ')}`);
        // Phase 7 C2: a size the report gives to no single aneurysm is never compared, so it goes to review on every
        // aneurysm of that exam (one of them may have changed size)
        const loose = [];
        for (const o of ordered) { const x = byId.get(o.reportId); const um = x ? (x.measurements || []).filter((m) => m.status === 'unlinked' && m.time !== 'prior' && m.time !== 'historical') : []; if (um.length) loose.push(`${o.date || 'undated'}: ${um.map((m) => m.raw).join(', ')}`); }
        // fixes audit FC-4: the same for an exam of this patient that no aneurysm's track holds ("Again seen at the right
        // MCA bifurcation, now 6 mm." has no aneurysm word, so the exam has no description of its own)
        { const anyOwn = new Set(M.tracks.flatMap((t2) => t2.obs.map((o) => o.reportId)));
          for (const e of M.exams) { if (anyOwn.has(e.reportId)) continue; const x = byId.get(e.reportId); const um = x ? (x.measurements || []).filter((m) => m.status === 'unlinked' && m.time !== 'prior' && m.time !== 'historical') : []; if (um.length) { loose.push(`${e.date || 'undated'} (an exam that names no aneurysm): ${um.map((m) => m.raw).join(', ')}`); (A.looseReportIds = A.looseReportIds || []).push(e.reportId); } } }
        // Phase 7 A9: a CTA, MRA or DSA between two exams that describe this aneurysm before treatment, which itself says
        // there is no aneurysm (anywhere, or at this site), contradicts the track; the result stands but goes to review
        if (pre.length >= 1) {
          const own = new Set(ordered.map((o) => o.reportId)); const d1 = pre[pre.length - 1].date;
          // fixes audit FA-11: an exam after the last description, before any treatment, that says there is no aneurysm here
          const after = T.boundary.kind === 'none' ? M.exams.filter((e) => e.date > d1 && !own.has(e.reportId) && MODS.has(e.modality) && saysNoAneurysmHere(byId.get(e.reportId), T.location)) : [];
          if (after.length) { A.flags.push('negative_exam_after'); A.needsReview.push(`a later exam states no aneurysm (${after.map((e) => `${e.modality} ${e.date}`).join(', ')}); check whether the aneurysm is still there and which report is right`); }
        }
        if (pre.length >= 2) {
          const own = new Set(ordered.map((o) => o.reportId)); const d0 = pre[0].date, d1 = pre[pre.length - 1].date;
          const between = M.exams.filter((e) => e.date > d0 && e.date < d1 && !own.has(e.reportId) && MODS.has(e.modality) && saysNoAneurysmHere(byId.get(e.reportId), T.location));
          if (between.length) { A.flags.push('negative_exam_between'); A.needsReview.push(`an exam between two exams that describe this aneurysm states no aneurysm (${between.map((e) => `${e.modality} ${e.date}`).join(', ')}); check whether it is the same aneurysm and which report is right`); }
        }
        if (loose.length) { A.flags.push('size_not_linked'); A.needsReview.push(`a size in the report is not given to one aneurysm, so it is not compared (${loose.join('; ')}); check which aneurysm it belongs to`); }
        return A;
      });
      patients.push({ mrn: p.mrn, patientIndex: M.pid, nExams: M.exams.length, firstExamDate, aneurysms, links: M.links, treatmentWords: TLr.events, treatmentNotes: TLr.notes, ignoredReviews: M.ignoredReviews.concat(TLr.ignoredReviews) });
    });
    const summary = summarize(patients); summary.post = PO.summarize(patients);
    return { version: { pretreat: VERSION, match: MT.VERSION, timeline: TL.VERSION, treatment: TR.VERSION, posttreat: PO.VERSION }, patients, ignoredReviews: RV.ignored, summary };
  }

  function summarize(patients) {
    const S = { patients: patients.length, patientsWithAneurysm: 0, patientsMultiple: 0, patientsTreatmentFound: 0, aneurysms: 0, uncategorised: 0, byCategory: {}, preByCategory: {}, needsReview: 0, matchUncertain: 0, comparisons: 0, comparable: 0, notComparable: 0, examsByPhase: { pre: 0, post: 0, uncertain: 0, treatment: 0 } };
    for (const k of Object.keys(CAT)) { S.byCategory[CAT[k].label] = 0; if (k !== 'treated') S.preByCategory[CAT[k].label] = 0; }
    for (const p of patients) {
      if (p.aneurysms.length) S.patientsWithAneurysm++;
      if (p.aneurysms.filter((a) => a.definite).length > 1) S.patientsMultiple++;
      if (p.aneurysms.some((a) => a.boundary.kind !== 'none')) S.patientsTreatmentFound++;
      for (const a of p.aneurysms) {
        S.aneurysms++; if (a.category) S.byCategory[a.category]++; else S.uncategorised++;
        if (a.categoryKey === 'treated') S.preByCategory[a.pretreatment.category]++;
        if (a.needsReview.length) S.needsReview++; if (a.possibleSameAs.length) S.matchUncertain++;
        for (const c of a.pretreatment.comparisons) { S.comparisons++; if (c.comparable) S.comparable++; else S.notComparable++; }
        for (const o of a.observations) S.examsByPhase[o.phase] = (S.examsByPhase[o.phase] || 0) + 1;
      }
    }
    return S;
  }

  const api = { VERSION, CAT, run, assess, sizesOf, compare, summarize };
  ALA.pretreat = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
