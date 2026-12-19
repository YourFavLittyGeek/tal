/* ALA Phase 5: physician review decisions and the audit trail. No DOM and no storage of any kind.
   Rules (spec section 8, decisions D6 and D9, invariants in tool-audits/ala-phase0-architecture.md section 7):
   - A review decision is kept beside the machine value, never over it. The machine value is copied into the decision
     when it is made, and the analysis itself is always re-run from the reports, so a decision cannot change a stored
     machine value.
   - Effective value = the reviewed value when there is an active decision, otherwise the machine value.
   - Reviewer initials are required for every decision (D9). They are a label in the audit trail, not a proven identity.
   - A reason is required for every decision except a confirmation that agrees with the machine value.
   - A blank is never accepted as a value, so a missing value can never become 0, untreated or occluded.
   - Every action is added to an audit trail. Entries are frozen and never edited or removed; withdrawing a decision is
     a new entry, and the withdrawn decision stays in the list.
   - Decisions leave the page only in a review session file that the user saves (D6). The file is labelled as
     identifiable (it holds MRNs). Report text is never written into it.
   Decision kinds:
     link    : two observations (obsId a and b) are the same aneurysm ('same', a merge) or different ('different', a split)
     phase   : one observation's place against treatment ('pre', 'post', 'treatment', 'uncertain')
     compare : allow one size comparison the rules call not comparable ('allow')
     value   : a corrected or confirmed value shown beside the machine value; it does not re-run the analysis
   Observation, report and measurement IDs are made from the file fingerprint, sheet and row, so a decision still finds
   its target when the same files are loaded again.
   Phase 5 audit fixes (review-1.1.0): decision IDs never repeat (P5-1); a session file counts as saved only once the
   page confirms the save (P5-2); a confirmation needs no reason only when the software already found the same (P5-3);
   two aneurysms first described in one report are not merged (P5-4); a loaded file is checked against its own audit
   trail, so a decision or withdrawal with no matching entry is not used (P5-6); and a decision replaced by a later
   decision that cannot be used does not come back (P5-7). Low items (review-1.2.0): a decision whose patient number does
   not match the patient of its target is not used (P5-8); a reviewed treatment date, type or status on an aneurysm with
   no treatment, and confirmed growth on a category that is not an enlargement, are listed as not used (P5-10). Low gaps (review-1.3.0): a size decision is checked against its measurement's
   patient (L1); a loaded decision that names no patient, or whose patient differs from its audit entry, is not used (L2);
   a reviewed treatment date earlier than an exam that still describes the aneurysm untreated is used with a warning (L4);
   growth rejected while the category is an enlargement is listed as not used (L5). An aneurysm is found by the observation it was first described in
   (its anchor), so a decision follows that observation through a merge or a split. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  if (isNode && !(root.SGS && root.SGS.util && root.SGS.util.sha256)) { require('../sgs/src/sgs.js'); require('../sgs/src/util/sha256.js'); }
  const sha256 = (s) => root.SGS.util.sha256(String(s));
  const VERSION = 'review-1.4.1'; // 1.4.1: fixes audit FB-6 wording
  const FORMAT = 'ala-review-session';
  const FORMAT_VERSION = 1;
  const IDENTIFIABLE = 'IDENTIFIABLE: this review session file holds MRNs and review decisions about named patients. Keep it where identifiable research data may be kept. It holds no report text.';
  const INITIALS_RE = /^[A-Z][A-Z.-]{0,7}$/;

  const CAT_LABELS = ['Possible interval enlargement', 'Quantitative increase', 'No documented interval change', 'Possible decrease', 'Indeterminate', 'Insufficient longitudinal data', 'New aneurysm'];
  const STABLE = 'No documented interval change';
  const GROWTH_CATS = ['Possible interval enlargement', 'Quantitative increase'];
  const POST_LABELS = ['Complete occlusion reported', 'Residual filling', 'Recanalization or recurrence', 'Uncertain or insufficient follow-up'];
  const TYPE_LABELS = ['Microsurgical clipping', 'Other surgical procedure', 'Unspecified surgery', 'Coil embolization', 'Stent-assisted coiling', 'Balloon-assisted coiling', 'Flow diversion', 'Stent placement', 'Other endovascular treatment', 'Unspecified catheter-based intervention', 'Treatment, type not stated'];
  const DIMS = ['max', 'height', 'width', 'length', 'neck', 'unspecified'];
  const MODALITIES = ['CTA', 'MRA', 'DSA', 'Unknown'];

  // What can be reviewed. target: what the decision is about. input: how the value is checked.
  const FIELDS = {
    'link|link': { target: 'pair', choices: ['same', 'different'], label: 'Same aneurysm or not', engine: true },
    'phase|phase': { target: 'obs', choices: ['pre', 'post', 'treatment', 'uncertain'], label: 'Place against treatment', engine: true },
    'compare|compare': { target: 'comparison', choices: ['allow'], label: 'Allow a size comparison', engine: true },
    'value|identification': { target: 'aneurysm', choices: ['confirmed', 'rejected'], label: 'Aneurysm identification', confirm: 'confirmed', agrees: (m) => m === 'aneurysm (definite wording)' },
    'value|location': { target: 'aneurysm', input: 'text', label: 'Anatomical location' },
    'value|side': { target: 'aneurysm', choices: ['right', 'left', 'bilateral', 'midline', 'unknown'], label: 'Laterality' },
    'value|pretreatCategory': { target: 'aneurysm', choices: CAT_LABELS, label: 'Pretreatment category' },
    'value|growth': { target: 'aneurysm', choices: ['confirmed', 'rejected'], label: 'Suspected growth before treatment' },
    'value|treatment': { target: 'aneurysm', choices: ['confirmed', 'rejected'], label: 'Treatment of this aneurysm', confirm: 'confirmed', agrees: (m) => /^treatment found/.test(m) },
    'value|treatmentDate': { target: 'aneurysm', input: 'date-or-unknown', label: 'Treatment date' },
    'value|treatmentType': { target: 'aneurysm', choices: TYPE_LABELS, label: 'Treatment type' },
    'value|postStatus': { target: 'aneurysm', choices: POST_LABELS, label: 'Latest status after treatment' },
    'value|modality': { target: 'exam', choices: MODALITIES, label: 'Exam modality' },
    'value|examDate': { target: 'exam', input: 'date', label: 'Exam date' },
    'value|size': { target: 'measurement', input: 'sizes', label: 'Measurement (mm)' },
    'value|dimension': { target: 'measurement', choices: DIMS, label: 'Measurement dimension' },
  };

  const pairKey = (a, b) => (a < b ? a + '~' + b : b + '~' + a);
  function targetKey(kind, t) {
    t = t || {};
    if (kind === 'link') return t.a && t.b ? 'pair:' + pairKey(String(t.a), String(t.b)) : '';
    if (kind === 'phase') return t.obs ? 'obs:' + t.obs : '';
    if (kind === 'compare') return t.from && t.to && t.key ? `cmp:${t.from}~${t.to}~${t.key}` : '';
    if (t.type === 'aneurysm') return t.anchor ? 'an:' + t.anchor : '';
    if (t.type === 'exam') return t.reportId ? 'exam:' + t.reportId : '';
    if (t.type === 'measurement') return t.measId ? 'meas:' + t.measId : '';
    return '';
  }
  const keyOf = (d) => `${d.kind}|${d.field}|${targetKey(d.kind, d.target)}`;

  function deepFreeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const k of Object.keys(o)) deepFreeze(o[k]); } return o; }
  const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const show = (v) => (v == null ? 'none' : Array.isArray(v) ? v.join(' x ') : String(v));
  // P5-3: a confirmation agrees with the software only when the software value already says the same thing
  function agreesWith(kind, field, value, machineValue) { const F = FIELDS[`${kind}|${field}`]; return !!(F && F.confirm && value === F.confirm && typeof F.agrees === 'function' && F.agrees(show(machineValue))); }
  const reportOf = (obsId) => String(obsId == null ? '' : obsId).split(':')[0];
  // P5-1: the next decision ID is above every number already used in this session (decisions, audit trail and decisions
  // in a loaded file that were not used), so withdrawing one decision can never touch another
  function nextDecisionId(store) {
    const pre = `D${store.sessionId.slice(1, 7)}-`; const used = new Set(store.reservedIds || []);
    for (const d of store.decisions) used.add(String(d.decisionId));
    for (const e of store.audit) if (e.decisionId != null) used.add(String(e.decisionId));
    let max = 0; for (const id of used) if (id.startsWith(pre)) { const n = Number(id.slice(pre.length)); if (Number.isInteger(n) && n > max) max = n; }
    let n = max + 1; while (used.has(pre + n)) n++;
    return pre + n;
  }

  function realDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s)); if (!m) return false;
    const y = +m[1], mo = +m[2], d = +m[3]; if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1) return false;
    const dt = new Date(Date.UTC(y, mo - 1, d)); return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  }
  // Sizes typed as "6", "6 x 4" or "7 x 5 x 4" (mm). Every number must be above 0; a blank is refused.
  function parseSizes(s) {
    const t = String(s == null ? '' : s).trim(); if (!t) return null;
    const parts = t.split(/\s*[x×*]\s*/i); if (parts.length > 3) return null;
    const v = parts.map((p) => (/^\d+(?:\.\d+)?$/.test(p) ? Number(p) : NaN));
    return v.every((x) => Number.isFinite(x) && x > 0 && x < 200) ? v : null;
  }

  function normInitials(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function initialsProblem(s) {
    const t = normInitials(s);
    if (!t) return 'Type your initials first. They are required for every review decision.';
    if (!INITIALS_RE.test(t)) return 'Initials are 1 to 8 letters (dots and hyphens allowed), starting with a letter.';
    return '';
  }

  // Check one value for a field. Returns { value } or { error }.
  function checkValue(kind, field, value) {
    const F = FIELDS[`${kind}|${field}`]; if (!F) return { error: `"${kind} ${field}" cannot be reviewed` };
    if (value == null || (typeof value === 'string' && !value.trim())) return { error: 'A value is required; a blank is never taken as a value.' };
    if (F.choices) { const v = String(value).trim(); return F.choices.includes(v) ? { value: v } : { error: `"${v}" is not one of: ${F.choices.join(', ')}` }; }
    if (F.input === 'text') { const v = String(value).trim().replace(/\s+/g, ' '); return v.length <= 120 ? { value: v } : { error: 'At most 120 characters.' }; }
    if (F.input === 'date') { const v = String(value).trim(); return realDate(v) ? { value: v } : { error: 'Type a real date as YYYY-MM-DD.' }; }
    if (F.input === 'date-or-unknown') { const v = String(value).trim().toLowerCase() === 'unknown' ? 'unknown' : String(value).trim(); return v === 'unknown' || realDate(v) ? { value: v } : { error: 'Type a real date as YYYY-MM-DD, or "unknown".' }; }
    if (F.input === 'sizes') { if (Array.isArray(value)) value = value.join(' x '); const v = parseSizes(value); return v ? { value: v } : { error: 'Type sizes in mm above 0, like 6 or 6 x 4 or 7 x 5 x 4.' }; }
    return { error: 'unknown input' };
  }

  function create(opts) {
    opts = opts || {};
    const now = opts.now || (() => new Date().toISOString());
    return { version: VERSION, sessionId: opts.sessionId || 'S' + sha256(now() + Math.random()).slice(0, 12), createdAt: now(), reviewer: '', decisions: [], audit: [], seq: 0, savedSeq: 0, now };
  }
  function log(store, entry) {
    store.seq++;
    const e = deepFreeze(Object.assign({ seq: store.seq, at: store.now() }, clone(entry)));
    store.audit.push(e); return e;
  }

  function setReviewer(store, initials) {
    const p = initialsProblem(initials); if (p) return { ok: false, error: p };
    const t = normInitials(initials); if (t === store.reviewer) return { ok: true };
    log(store, { action: 'reviewer-set', reviewer: t, note: store.reviewer ? `was ${store.reviewer}` : '' });
    store.reviewer = t; return { ok: true };
  }

  // Active decisions: the latest decision for each kind, field and target that has not been withdrawn.
  // a withdrawal from a loaded file that did not check out (P5-6) is kept in the trail but not honoured
  function withdrawnIds(store) { const s = new Set(); for (const e of store.audit) if (e.action === 'withdraw' && !e.notHonoured) s.add(e.decisionId); return s; }
  function active(store) {
    const gone = withdrawnIds(store); const m = new Map();
    for (const d of store.decisions) { if (gone.has(d.decisionId)) m.delete(d.key); else m.set(d.key, d); }
    return m;
  }
  function find(store, kind, field, target) { return active(store).get(`${kind}|${field}|${targetKey(kind, target)}`) || null; }
  function effective(machineValue, decision) { return decision ? { value: decision.value, source: 'reviewed', decision } : { value: machineValue, source: 'machine', decision: null }; }

  // Make a decision. d: { kind, field, target, value, reason, machineValue, mrn, context: { label, nPreExams } }.
  function decide(store, d) {
    const ip = initialsProblem(store.reviewer); if (ip) return { ok: false, error: ip };
    if (!d || !FIELDS[`${d.kind}|${d.field}`]) return { ok: false, error: 'This item cannot be reviewed.' };
    const F = FIELDS[`${d.kind}|${d.field}`];
    const tk = targetKey(d.kind, d.target); if (!tk || (F.target !== 'pair' && F.target !== 'obs' && F.target !== 'comparison' && (d.target || {}).type !== F.target)) return { ok: false, error: 'The decision does not name what it is about.' };
    if (d.kind === 'link' && d.target.a === d.target.b) return { ok: false, error: 'An observation cannot be linked with itself.' };
    const cv = checkValue(d.kind, d.field, d.value); if (cv.error) return { ok: false, error: cv.error };
    // P5-4: the analysis never joins two aneurysms of one report, so such a merge would be accepted and do nothing
    if (d.kind === 'link' && cv.value === 'same' && reportOf(d.target.a) === reportOf(d.target.b)) return { ok: false, error: 'These two aneurysms are described in the same report, so they are not merged: a report that names two aneurysms is read as two. If the report describes one aneurysm twice, reject the identification of the extra one instead.' };
    const ctx = d.context || {};
    // invariant: an aneurysm with fewer than two exams before treatment is never stable
    if (d.field === 'pretreatCategory' && cv.value === STABLE && !(ctx.nPreExams >= 2)) return { ok: false, error: 'An aneurysm with fewer than two exams before treatment cannot be "No documented interval change".' };
    const reason = String(d.reason == null ? '' : d.reason).trim().replace(/\s+/g, ' ');
    const agrees = agreesWith(d.kind, d.field, cv.value, d.machineValue);
    if (!reason && !agrees) return { ok: false, error: 'A reason is required for this decision.' };
    if (reason.length > 500) return { ok: false, error: 'A reason is at most 500 characters.' };
    const key = `${d.kind}|${d.field}|${tk}`;
    const before = active(store).get(key) || null;
    const machine = clone(d.machineValue);
    const decision = deepFreeze({ decisionId: nextDecisionId(store), key, kind: d.kind, field: d.field, target: clone(d.target), value: cv.value, machineValue: machine, reason, reviewer: store.reviewer, at: store.now(), mrn: d.mrn == null ? '' : String(d.mrn), context: { label: String(ctx.label || ''), nPreExams: ctx.nPreExams == null ? null : ctx.nPreExams }, supersedes: before ? before.decisionId : '', reviewModule: VERSION });
    store.decisions.push(decision);
    log(store, { action: 'decide', decisionId: decision.decisionId, reviewer: store.reviewer, kind: d.kind, field: d.field, target: decision.target, mrn: decision.mrn, machineValue: machine, effectiveBefore: before ? before.value : machine, effectiveBeforeSource: before ? 'reviewed' : 'machine', value: cv.value, reason, supersedes: decision.supersedes });
    return { ok: true, decision };
  }

  function withdraw(store, decisionId, reason) {
    const ip = initialsProblem(store.reviewer); if (ip) return { ok: false, error: ip };
    const d = store.decisions.find((x) => x.decisionId === decisionId); if (!d) return { ok: false, error: 'No such decision.' };
    if (!active(store).has(d.key) || active(store).get(d.key) !== d) return { ok: false, error: 'This decision is not active.' };
    const r = String(reason == null ? '' : reason).trim().replace(/\s+/g, ' '); if (!r) return { ok: false, error: 'A reason is required to withdraw a decision.' };
    log(store, { action: 'withdraw', decisionId, reviewer: store.reviewer, kind: d.kind, field: d.field, target: d.target, mrn: d.mrn, machineValue: d.machineValue, effectiveBefore: d.value, effectiveBeforeSource: 'reviewed', value: d.machineValue, reason: r });
    // an earlier decision on the same item does not come back: after a withdrawal the machine value applies
    return { ok: true };
  }

  // Review decisions in the form the analysis reads (match.js, timeline.js, pretreat.js).
  // Phase 5 audit P5-8: given the built data, a decision whose MRN does not match the patient of its exams is left out
  function reportMrns(built) { const m = new Map(); for (const r of (built && built.reports) || []) m.set(r.reportId, r.mrn); return m; }
  function engineIds(d) { return d.kind === 'link' ? [d.target.a, d.target.b] : d.kind === 'phase' ? [d.target.obs] : d.kind === 'compare' ? [d.target.from, d.target.to] : []; }
  function mrnMismatch(d, rm) {
    if (!d.mrn || !rm || !rm.size) return '';
    const ids = d.kind === 'value' ? (d.target.type === 'aneurysm' ? [d.target.anchor] : d.target.type === 'exam' ? [d.target.reportId + ':'] : d.target.type === 'measurement' ? [String(d.target.measId).replace(/-S\d+$/, '') + ':'] : []) : engineIds(d);
    const pts = [...new Set(ids.map((id) => rm.get(reportOf(id))).filter((x) => x != null))];
    return pts.length && pts.some((m) => m !== d.mrn) ? `it names patient ${d.mrn}, but ${d.kind === 'value' && d.target.type === 'aneurysm' ? 'this aneurysm belongs' : d.kind === 'value' && d.target.type === 'measurement' ? 'this measurement belongs' : 'its exams belong'} to patient ${pts.join(', ')}; it is not used` : '';
  }
  function engineReviews(store, built) {
    const out = []; const rm = built ? reportMrns(built) : null;
    for (const d of active(store).values()) {
      if (rm && mrnMismatch(d, rm)) continue;
      if (d.kind === 'link') out.push({ kind: 'link', a: d.target.a, b: d.target.b, decision: d.value, reviewer: d.reviewer, reason: d.reason, decisionId: d.decisionId });
      else if (d.kind === 'phase') out.push({ kind: 'phase', obs: d.target.obs, phase: d.value, reviewer: d.reviewer, reason: d.reason, decisionId: d.decisionId });
      else if (d.kind === 'compare') out.push({ kind: 'compare', from: d.target.from, to: d.target.to, key: d.target.key, reviewer: d.reviewer, reason: d.reason, decisionId: d.decisionId });
    }
    return out;
  }

  /* ---------- machine values of an aneurysm, exam or measurement ---------- */
  const SIDE = { R: 'right', L: 'left', bilateral: 'bilateral' };
  function aneurysmMachine(a) {
    const treated = a.boundary && a.boundary.kind !== 'none';
    const pre = a.categoryKey === 'treated' ? a.pretreatment.category : (a.category || 'not categorised');
    return {
      identification: a.definite ? 'aneurysm (definite wording)' : 'uncertain or historical wording only',
      location: a.label || 'location not stated',
      side: a.location && SIDE[a.location.side] ? SIDE[a.location.side] : 'unknown',
      pretreatCategory: pre,
      growth: ['Possible interval enlargement', 'Quantitative increase'].includes(pre) ? `suspected (${pre})` : 'not suspected by the software',
      treatment: treated ? (a.boundary.kind === 'unknown' ? 'treatment found, date not known' : 'treatment found') : 'no treatment found in these reports',
      treatmentDate: a.treatmentSummary && a.treatmentSummary.firstDate ? a.treatmentSummary.firstDate : (treated ? 'not known' : 'none'),
      treatmentType: a.treatmentSummary ? (a.treatmentSummary.typeLabel || 'type not stated') : 'none',
      postStatus: a.posttreatment ? a.posttreatment.category : 'none',
      nPreExams: a.observations.filter((o) => o.phase === 'pre').length,
    };
  }
  const anchorOf = (a) => (a.observations && a.observations.length ? a.observations[0].obsId : null);

  // Resolve value decisions against an analysis result. Returns per-aneurysm fields with machine, reviewed and effective
  // values, plus decisions whose target is not found (orphans) and conflicts. Nothing in `longit` or `built` is changed.
  function resolve(store, longit, built) {
    const act = [...active(store).values()];
    const byAnchorObs = new Map(); const obsToAn = new Map(); const examIds = new Set(); const measIds = new Set();
    const out = { aneurysms: new Map(), exams: new Map(), measurements: new Map(), orphans: [], conflicts: [], engine: [], notApplied: [], warnings: [] };
    const anOf = new Map();
    if (longit) for (const p of longit.patients) for (const a of p.aneurysms) {
      const k = `${p.mrn}|${a.aneurysmId}`; byAnchorObs.set(anchorOf(a), k); anOf.set(k, a);
      for (const o of a.observations) obsToAn.set(o.obsId, { k, p, a });
      const M = aneurysmMachine(a); const fields = {};
      for (const f of Object.keys(M)) if (f !== 'nPreExams') fields[f] = { machine: M[f], reviewed: null, effective: M[f], source: 'machine', decision: null };
      out.aneurysms.set(k, { mrn: p.mrn, aneurysmId: a.aneurysmId, anchor: anchorOf(a), nPreExams: M.nPreExams, fields, decisions: [] });
    }
    const rm = reportMrns(built);
    if (built) { for (const r of built.reports || []) examIds.add(r.reportId); if (built.extraction && built.extraction.byId) for (const x of built.extraction.byId.values()) for (const m of x.measurements || []) measIds.add(m.measId); }
    const engineObsKnown = (id) => obsToAn.has(id);
    for (const d of act) {
      if (d.kind !== 'value') {
        const ids = d.kind === 'link' ? [d.target.a, d.target.b] : d.kind === 'phase' ? [d.target.obs] : [d.target.from, d.target.to];
        const mm = mrnMismatch(d, rm);
        if (longit && !ids.every(engineObsKnown)) out.orphans.push({ decision: d, why: 'an observation it names is not in the current data' });
        else if (mm) out.notApplied.push({ decision: d, why: mm });
        else if (longit && d.kind === 'link' && d.value === 'same' && obsToAn.get(d.target.a).k !== obsToAn.get(d.target.b).k) out.notApplied.push({ decision: d, why: 'the analysis did not join these two exam findings, so this merge has no effect' });
        else if (longit && d.kind === 'link' && d.value === 'different' && obsToAn.get(d.target.a).k === obsToAn.get(d.target.b).k) out.notApplied.push({ decision: d, why: 'these two exam findings are still in one aneurysm, so this separation has no effect' });
        else out.engine.push(d);
        continue;
      }
      const t = d.target;
      const mmv = mrnMismatch(d, rm); if (mmv && (t.type !== 'aneurysm' || obsToAn.has(t.anchor))) { out.notApplied.push({ decision: d, why: mmv }); continue; }
      if (t.type === 'aneurysm') {
        const hit = obsToAn.get(t.anchor); if (!hit) { out.orphans.push({ decision: d, why: 'the exam this aneurysm was first described in is not in the current data' }); continue; }
        out.aneurysms.get(hit.k).decisions.push(d);
      } else if (t.type === 'exam') {
        if (built && !examIds.has(t.reportId)) { out.orphans.push({ decision: d, why: 'the report is not in the current data' }); continue; }
        const e = out.exams.get(t.reportId) || {}; e[d.field] = d; out.exams.set(t.reportId, e);
      } else if (t.type === 'measurement') {
        if (built && built.extraction && !measIds.has(t.measId)) { out.orphans.push({ decision: d, why: 'the measurement is not in the current data' }); continue; }
        const e = out.measurements.get(t.measId) || {}; e[d.field] = d; out.measurements.set(t.measId, e);
      }
    }
    // after a merge two decisions on the same field can land on one aneurysm: neither is applied, both are shown
    for (const A of out.aneurysms.values()) {
      const byField = new Map(); for (const d of A.decisions) { const l = byField.get(d.field) || []; l.push(d); byField.set(d.field, l); }
      for (const [f, list] of byField) {
        const F = A.fields[f]; if (!F) continue;
        if (list.length > 1) { out.conflicts.push({ mrn: A.mrn, aneurysmId: A.aneurysmId, field: f, decisions: list, why: 'two decisions on this item now apply to one aneurysm (after a merge); neither is used until one is withdrawn' }); F.conflict = true; continue; }
        const d = list[0];
        // P5-3: a reasonless confirmation is used only while the software value still says the same thing
        if (FIELDS[`value|${f}`] && FIELDS[`value|${f}`].confirm === d.value && !String(d.reason || '').trim() && !agreesWith('value', f, d.value, F.machine)) { out.conflicts.push({ mrn: A.mrn, aneurysmId: A.aneurysmId, field: f, decisions: list, why: 'this confirmation has no reason and the software value does not say the same, so it is not used; decide again with a reason' }); F.conflict = true; continue; }
        if (f === 'pretreatCategory' && d.value === STABLE && !(A.nPreExams >= 2)) { out.conflicts.push({ mrn: A.mrn, aneurysmId: A.aneurysmId, field: f, decisions: list, why: 'this aneurysm now has fewer than two exams before treatment, so it cannot be "No documented interval change"; the decision is not used' }); F.conflict = true; continue; }
        F.reviewed = d.value; F.effective = d.value; F.source = 'reviewed'; F.decision = d;
      }
      // Phase 5 audit P5-10: a reviewed value that cannot count is listed, not dropped silently
      const unuse = (f, why) => { const F = A.fields[f]; out.conflicts.push({ mrn: A.mrn, aneurysmId: A.aneurysmId, field: f, decisions: [F.decision], why }); F.reviewed = null; F.effective = F.machine; F.source = 'machine'; F.decision = null; F.conflict = true; };
      const T = A.fields.treatment; const treated = T.source === 'reviewed' ? T.effective === 'confirmed' : /^treatment found/.test(String(T.machine));
      if (!treated) for (const f of ['postStatus', 'treatmentDate', 'treatmentType']) if (A.fields[f] && A.fields[f].source === 'reviewed') unuse(f, `this aneurysm has no treatment found or confirmed${T.source === 'reviewed' ? ' (a reviewer rejected it)' : ''}, so a reviewed ${FIELDS['value|' + f].label.toLowerCase()} cannot count and is not used; confirm the treatment first, or withdraw this decision`);
      const G = A.fields.growth; const cat = A.fields.pretreatCategory.effective;
      if (G.source === 'reviewed' && G.effective === 'confirmed' && !GROWTH_CATS.includes(cat)) unuse('growth', `growth is confirmed, but the category before treatment is "${cat}", which is not an enlargement, so the confirmation is not used; change the category too, or withdraw this decision`);
      // L5 (mirror of P5-10): growth rejected while the category still says enlargement would be counted both ways
      if (G.source === 'reviewed' && G.effective === 'rejected' && GROWTH_CATS.includes(cat)) unuse('growth', `growth is rejected, but the category before treatment is still "${cat}", which is an enlargement, so the rejection is not used; change the category too, or withdraw this decision`);
      // L4: a reviewed treatment date earlier than an exam that still describes this aneurysm as present and untreated
      // (no treatment words, not after treatment) is used, with a warning to check it
      const TD = A.fields.treatmentDate; const an = anOf.get(`${A.mrn}|${A.aneurysmId}`);
      if (an && TD && TD.source === 'reviewed' && /^\d{4}-\d\d-\d\d$/.test(String(TD.effective))) {
        const later = an.observations.filter((o) => o.date && o.date > TD.effective && o.status === 'present' && !(o.treatedWords || []).length && o.phase !== 'post');
        if (later.length) out.warnings.push({ mrn: A.mrn, aneurysmId: A.aneurysmId, field: 'treatmentDate', decisions: [TD.decision], dates: later.map((o) => o.date), why: `the reviewed treatment date ${TD.effective} is earlier than ${later.length === 1 ? 'an exam' : `${later.length} exams`} (${later.map((o) => o.date).join(', ')}) that ${later.length === 1 ? 'describes' : 'describe'} this aneurysm with no treatment words; the date is used, but check it against the procedure record` });
      }
    }
    return out;
  }

  /* ---------- review session file (D6) ---------- */
  function checksum(obj) { return sha256(JSON.stringify([obj.decisions, obj.audit])); }
  function toSession(store, info) {
    info = info || {};
    log(store, { action: 'session-saved', reviewer: store.reviewer, note: `${plural(store.decisions.length, 'decision')}, ${plural(store.audit.length + 1, 'audit entry')}` }); // fixes audit FB-6
    const body = { format: FORMAT, formatVersion: FORMAT_VERSION, label: IDENTIFIABLE, reviewModule: VERSION, sessionId: store.sessionId, createdAt: store.createdAt, savedAt: store.now(),
      lastReviewer: store.reviewer, initialsNote: 'Initials are a label in the audit trail, not a proven identity.', sourceFiles: (info.files || []).map((f) => ({ name: f.name, sha256: f.sha256 || null })),
      decisions: store.decisions.map(clone), audit: store.audit.map(clone) };
    body.checksum = checksum(body);
    // P5-2: the store counts as saved only when the page confirms the file was written (markSaved)
    store.pendingSaveSeq = store.seq;
    return JSON.stringify(body, null, 1);
  }
  function markSaved(store) {
    if (store.pendingSaveSeq == null) return { ok: false, error: 'No review session file was being saved.' };
    store.savedSeq = store.pendingSaveSeq; store.pendingSaveSeq = null; return { ok: true };
  }
  function saveFailed(store, msg) {
    if (store.pendingSaveSeq == null) return { ok: false };
    store.pendingSaveSeq = null;
    log(store, { action: 'session-save-not-done', reviewer: store.reviewer, note: `the review session file was not saved${msg ? ` (${String(msg).slice(0, 200)})` : ''}; decisions are still only on this page` });
    return { ok: true };
  }
  // Load a session file. Every decision is checked again; one that fails is listed and not used, never dropped silently.
  // P5-6: the checksum is not a signature (anyone can recompute it), so the file is also checked against its own audit
  // trail. A decision is used only when the trail has its "decide" entry, made under the initials set at that time and
  // matching the decision; a withdrawal is honoured only when it was made the same way, with a reason, after the
  // decision. Missing or repeated entry numbers are reported. A change that keeps the whole trail consistent cannot be found.
  const plural = (n, w) => `${n} ${n === 1 ? w : (/[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's')}`;
  function ranges(nums) { const out = []; let i = 0; while (i < nums.length) { let j = i; while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++; out.push(i === j ? String(nums[i]) : `${nums[i]} to ${nums[j]}`); i = j + 1; } return out.join(', '); }
  function decisionProblem(d) {
    if (!d || typeof d !== 'object') return 'not a decision';
    if (initialsProblem(d.reviewer)) return 'no valid reviewer initials';
    const F = FIELDS[`${d.kind}|${d.field}`]; if (!F) return 'unknown kind of decision';
    if (!targetKey(d.kind, d.target)) return 'it names no target';
    // L2: a loaded decision must name its patient, so it can be checked against the reports
    if (typeof d.mrn !== 'string' || !d.mrn.trim()) return 'it names no patient (no MRN), so it cannot be checked against the loaded reports';
    const cv = checkValue(d.kind, d.field, d.value); if (cv.error) return cv.error;
    if (d.kind === 'link' && cv.value === 'same' && reportOf(d.target.a) === reportOf(d.target.b)) return 'it merges two aneurysms described in the same report';
    if (d.field === 'pretreatCategory' && cv.value === STABLE && !((d.context || {}).nPreExams >= 2)) return 'a single-exam aneurysm cannot be stable';
    if (!String(d.reason || '').trim() && !agreesWith(d.kind, d.field, cv.value, d.machineValue)) return 'no reason';
    return '';
  }
  function entryMatches(e, d) {
    if (e.kind !== d.kind || e.field !== d.field || targetKey(e.kind, e.target) !== targetKey(d.kind, d.target)) return false;
    const a = checkValue(e.kind, e.field, e.value), b = checkValue(d.kind, d.field, d.value);
    if (a.error || JSON.stringify(a.value) !== JSON.stringify(b.value)) return false;
    return normInitials(e.reviewer) === normInitials(d.reviewer) && String(e.reason || '').trim() === String(d.reason || '').trim() && String(e.mrn || '') === String(d.mrn || '');
  }
  function fromSession(text, info) {
    info = info || {};
    let o; try { o = JSON.parse(String(text)); } catch (e) { return { ok: false, error: 'This file is not a review session file (it is not JSON).' }; }
    if (!o || o.format !== FORMAT) return { ok: false, error: 'This file is not an ALA review session file.' };
    if (o.formatVersion !== FORMAT_VERSION) return { ok: false, error: `This review session file has format version ${o.formatVersion}; this page reads version ${FORMAT_VERSION}.` };
    if (!Array.isArray(o.decisions) || !Array.isArray(o.audit)) return { ok: false, error: 'The review session file has no decision list or no audit trail.' };
    const warnings = [];
    if (o.checksum !== checksum(o)) warnings.push('The file was changed after it was saved (its checksum does not match). Each decision and withdrawal was checked against the audit trail before use; a change that keeps the audit trail consistent cannot be found.');
    const have = new Set((info.files || []).map((f) => f.sha256).filter(Boolean)); const was = (o.sourceFiles || []).map((f) => f.sha256).filter(Boolean);
    if (was.length && have.size && !was.every((h) => have.has(h))) warnings.push('The session was saved with files that are not all loaded now. Decisions whose report is not loaded are listed as not found.');
    const store = create({ now: info.now, sessionId: typeof o.sessionId === 'string' && /^S[0-9a-f]{12}$/.test(o.sessionId) ? o.sessionId : undefined });
    store.createdAt = typeof o.createdAt === 'string' ? o.createdAt : store.createdAt;

    // audit entries, in number order; numbers must run 1, 2, 3 ... with none missing or repeated
    const entries = []; let badEntries = 0;
    for (const e of o.audit) {
      if (!e || typeof e !== 'object' || typeof e.action !== 'string' || !Number.isInteger(Number(e.seq)) || Number(e.seq) < 1) { badEntries++; continue; }
      const c = clone(e); delete c.notHonoured; c.seq = Number(c.seq); entries.push(c);
    }
    entries.sort((x, y) => x.seq - y.seq);
    const count = new Map(); for (const e of entries) count.set(e.seq, (count.get(e.seq) || 0) + 1);
    const maxSeq = entries.length ? entries[entries.length - 1].seq : 0;
    // Phase 7 B9: an entry number far above the number of entries cannot come from this page (each entry takes the next
    // number), so the file is refused rather than read; gaps are counted from the numbers present, not one by one
    if (maxSeq > 10 * (entries.length + badEntries) + 1000) return { ok: false, error: `This session file was not loaded: its audit trail has ${plural(entries.length, 'entry')}, but one is numbered ${maxSeq < 1e9 ? maxSeq.toLocaleString('en-US') : 'more than 1,000,000,000'}. A session file from this page numbers its entries 1, 2, 3 and so on, so the file was changed by hand or damaged. Load an earlier saved copy.` };
    const gaps = []; let nMissing = 0; let prev = 0;
    for (const k of [...count.keys()].sort((x, y) => x - y)) { if (k > prev + 1) { gaps.push(k - 1 === prev + 1 ? String(prev + 1) : `${prev + 1} to ${k - 1}`); nMissing += k - 1 - prev; } prev = k; }
    const missingText = gaps.length > 10 ? `${gaps.slice(0, 10).join(', ')} and ${plural(gaps.length - 10, 'more range')}` : gaps.join(', ');
    const repeated = [...count].filter(([, n]) => n > 1).map(([k]) => k);
    if (nMissing || repeated.length || badEntries) warnings.push(`The audit trail in this file is not complete: ${[nMissing ? `${nMissing === 1 ? 'entry' : 'entries'} ${missingText} ${nMissing === 1 ? 'is' : 'are'} missing` : '', repeated.length ? `entry number ${ranges(repeated)} is used more than once` : '', badEntries ? `${plural(badEntries, 'entry')} could not be read` : ''].filter(Boolean).join('; ')}. A withdrawal or another entry may have been removed or added by hand, so check each decision before relying on it.`);

    // walk the trail: which initials were set when each decision or withdrawal was made
    let cur = ''; const decideEntry = new Map(); const withdrawals = [];
    for (const e of entries) {
      if (e.action === 'reviewer-set') cur = initialsProblem(e.reviewer) ? '' : normInitials(e.reviewer);
      else if (e.action === 'session-loaded') cur = '';
      else if (e.action === 'decide') { const id = String(e.decisionId); if (decideEntry.has(id)) decideEntry.get(id).repeated = true; else decideEntry.set(id, { e, ok: !!cur && normInitials(e.reviewer) === cur, repeated: false }); }
      else if (e.action === 'withdraw') withdrawals.push({ e, by: cur });
    }

    const skipped = []; const seen = new Set(); const cand = []; const lost = []; const fileIds = new Set();
    for (const d of o.decisions) {
      const id = d && typeof d === 'object' ? String(d.decisionId) : '';
      if (id) fileIds.add(id);
      let prob = seen.has(id) && id ? 'repeated decision ID' : decisionProblem(d);
      const de = id ? decideEntry.get(id) : null;
      if (!prob) {
        if (!de) prob = 'it has no "decide" entry in the audit trail (it may have been added by hand)';
        else if (de.repeated) prob = 'the audit trail has more than one entry for this decision ID';
        else if (!de.ok) prob = 'its audit entry was not made under the initials set at that time';
        else if (!entryMatches(de.e, d)) prob = 'it does not match its entry in the audit trail (it may have been edited)';
      }
      // a decision that cannot be used still replaces the earlier decisions on its item (P5-7)
      if (prob) { skipped.push({ decisionId: d && d.decisionId, why: prob }); if (de && de.ok && !de.repeated) { const k = targetKey(de.e.kind, de.e.target); if (k) lost.push({ key: `${de.e.kind}|${de.e.field}|${k}`, seq: de.e.seq, id }); } continue; }
      seen.add(id); cand.push({ d, seq: de.e.seq, key: `${d.kind}|${d.field}|${targetKey(d.kind, d.target)}` });
    }
    // decide entries whose decision is not in the file: the decision was removed from the file
    const removed = [];
    for (const [id, de] of decideEntry) if (!fileIds.has(id)) { removed.push(id); if (de.ok && !de.repeated) { const k = targetKey(de.e.kind, de.e.target); if (k) lost.push({ key: `${de.e.kind}|${de.e.field}|${k}`, seq: de.e.seq, id }); } }
    if (removed.length) warnings.push(`${removed.length === 1 ? `Decision ${removed[0]} is` : `Decisions ${removed.join(', ')} are`} in the audit trail but not in the file's decision list, so ${removed.length === 1 ? 'it is' : 'they are'} not used.`);
    const used = [];
    for (const c of cand) {
      const l = lost.find((x) => x.key === c.key && x.seq > c.seq);
      if (l) { skipped.push({ decisionId: c.d.decisionId, why: `it was replaced by ${l.id}, which cannot be used, so the software value applies to this item` }); continue; }
      used.push(c);
    }
    used.sort((x, y) => x.seq - y.seq);
    for (const { d } of used) {
      const cv = checkValue(d.kind, d.field, d.value);
      store.decisions.push(deepFreeze({ decisionId: String(d.decisionId), key: `${d.kind}|${d.field}|${targetKey(d.kind, d.target)}`, kind: d.kind, field: d.field, target: clone(d.target), value: cv.value, machineValue: clone(d.machineValue), reason: String(d.reason || '').trim(), reviewer: normInitials(d.reviewer), at: String(d.at || ''), mrn: String(d.mrn || ''), context: clone(d.context || {}), supersedes: String(d.supersedes || ''), reviewModule: String(d.reviewModule || '') }));
    }
    // withdrawals of decisions that are used must check out; others change nothing
    const usedSeq = new Map(used.map((c) => [String(c.d.decisionId), c.seq])); const notHonoured = [];
    for (const { e, by } of withdrawals) {
      const id = String(e.decisionId); if (!usedSeq.has(id)) continue;
      const why = !by || normInitials(e.reviewer) !== by ? 'it was not made under the initials set at that time' : !String(e.reason || '').trim() ? 'it has no reason' : e.seq <= usedSeq.get(id) ? 'it comes before the decision it withdraws' : '';
      if (why) { e.notHonoured = why; notHonoured.push(`${id} (entry ${e.seq}: ${why})`); }
    }
    if (notHonoured.length) warnings.push(`${notHonoured.length === 1 ? 'A withdrawal in the file was' : `${notHonoured.length} withdrawals in the file were`} not used: ${notHonoured.join('; ')}. ${notHonoured.length === 1 ? 'That decision stays' : 'Those decisions stay'} in force; withdraw again on this page if that is what you want.`);
    for (const e of entries) store.audit.push(deepFreeze(e));
    store.seq = maxSeq;
    store.reservedIds = [...new Set([...fileIds, ...decideEntry.keys()])];
    log(store, { action: 'session-loaded', reviewer: '', note: `${plural(store.decisions.length, 'decision')} loaded${skipped.length ? `, ${skipped.length} not used (${skipped.map((x) => `${x.decisionId || '?'}: ${x.why}`).join('; ')})` : ''}${notHonoured.length ? `, ${plural(notHonoured.length, 'withdrawal')} not used` : ''}`, fileSessionId: String(o.sessionId || ''), fileSavedAt: String(o.savedAt || '') });
    store.savedSeq = store.seq;
    return { ok: true, store, warnings, skipped, notHonoured, lastReviewer: typeof o.lastReviewer === 'string' ? o.lastReviewer : '' };
  }
  const unsaved = (store) => store.decisions.length > 0 && store.audit.some((e) => e.seq > store.savedSeq && (e.action === 'decide' || e.action === 'withdraw'));

  const api = { VERSION, FORMAT, FORMAT_VERSION, IDENTIFIABLE, FIELDS, CAT_LABELS, POST_LABELS, TYPE_LABELS, DIMS, MODALITIES, create, setReviewer, initialsProblem, normInitials, checkValue, parseSizes, decide, withdraw, active, find, effective, engineReviews, aneurysmMachine, anchorOf, resolve, toSession, markSaved, saveFailed, fromSession, unsaved, agreesWith, pairKey, targetKey, show };
  ALA.review = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
