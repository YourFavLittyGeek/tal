/* ALA Phase 6: validation against expert reference labels (spec section 13). No DOM.
   - Reference labels live in their own file, filled in by an expert from a blinded template that holds patients, a
     random patient-level set and exam dates only: no software result is in it. Labels are never mixed into the
     analysis and the analysis never reads them.
   - Sets are assigned per patient (development or test), so one patient's aneurysms and exams are never split across
     sets; a patient labelled in two sets stops the run (leakage).
   - Metrics compare the software column only (the analysis with no review decision) with the labels, with Wilson 95%
     intervals, per set and for all labelled patients. Nothing is tuned here: the one choice (which software categories
     count as "suspected growth") should be fixed on the development set and reported on the test set.
   - Results are always called agreement with the loaded labels, never clinical validation; on made-up data they are
     labelled "made-up data: not a validation". No result is ever invented: a metric with no cases says "no cases". */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const req = (n, f) => ALA[n] || (isNode ? require(f) : null);
  const PT = req('pretreat', './pretreat.js'), ST = req('stats', './stats.js'), REV = req('review', './review.js');
  const VERSION = 'reference-1.4.2'; // 1.4.2: fix2 audit B N-1, B N-4; 1.4.1: fixes audit FB-1, FC-9
  const SHEET = 'Reference labels';
  const ASSIGN_SHEET = 'Set assignment';
  const COLS = ['Patient', 'Set', 'Annotator', 'Reference aneurysm', 'Present', 'Side', 'Artery', 'Segment', 'Pretreatment size mm', 'Size date', 'Dimension', 'Enlargement before treatment', 'Treated', 'Treatment type', 'Treatment date', 'Latest post-treatment status', 'Residual filling ever', 'Recurrence or recanalization ever', 'Exam dates describing this aneurysm', 'Notes'];
  const SETS = ['development', 'test'];
  const GROWTH_DEFAULT = ['Possible interval enlargement', 'Quantitative increase'];
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const NOT_VALIDATION = 'Agreement between the software and the loaded reference labels. This is not a clinical validation.';
  const MADE_UP = 'Made-up data: not a validation.';

  // ---------- small helpers ----------
  const str = (v) => String(v == null ? '' : v).trim();
  const low = (v) => str(v).toLowerCase();
  function yesNo(v, extra) {
    const s = low(v); if (!s) return '';
    if (/^(y|yes|true|1)$/.test(s)) return 'yes';
    if (/^(n|no|false|0)$/.test(s)) return 'no';
    if (extra && extra.test(s)) return extra === NA ? 'not assessable' : 'unknown';
    return null;
  }
  const NA = /^(not assessable|n\/?a|na|cannot assess|not applicable)$/;
  const UNK = /^(unknown|unk|not known|\?)$/;
  function side(v) { const s = low(v); if (!s) return ''; if (/^(l|left)$/.test(s)) return 'L'; if (/^(r|right)$/.test(s)) return 'R'; if (/^(b|bilateral|both)$/.test(s)) return 'B'; if (/^(m|midline)$/.test(s)) return 'M'; if (UNK.test(s)) return 'unknown'; return null; }
  const ART = [[/^(mca|middle ?cerebral)/, 'MCA'], [/^(acom|acomm|acoa|anterior ?communicating)/, 'ACOM'], [/^(pcom|pcomm|pcoa|posterior ?communicating)/, 'PCOM'], [/^(ica|internal ?carotid|carotid)/, 'ICA'], [/^(aca|anterior ?cerebral|pericallosal)/, 'ACA'], [/^(pca|posterior ?cerebral)/, 'PCA'], [/^(basilar|ba\b|basilar ?tip)/, 'Basilar'], [/^(vbj|vertebrobasilar)/, 'VBJ'], [/^(vertebral|va)$/, 'Vertebral'], [/^pica|posterior ?inferior/, 'PICA'], [/^aica|anterior ?inferior/, 'AICA'], [/^sca|superior ?cerebellar/, 'SCA'], [/^vertebral/, 'Vertebral']];
  function artery(v) {
    // punctuation read as a space first ("BA-tip", "BA/SCA" are basilar), then with it removed ("A-Com", "M.C.A.")
    const spaced = low(v).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim(); if (!spaced) return '';
    const joined = low(v).replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
    // "ICA-PCOM", "ICA/P-comm", "ICA-P.Com": a posterior communicating aneurysm, written with its parent artery; checked
    // on both readings before anything else, so "ICA P comm" is not read as ICA
    for (const s of [spaced, joined]) if (/^(ica|internal ?carotid|carotid) ?(p ?comm?|p ?coa|posterior ?communicating)/.test(s)) return 'PCOM';
    for (const s of [spaced, joined]) for (const [re, k] of ART) if (re.test(s)) return k;
    return null;
  }
  function dateOf(v) {
    if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
    if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10);
    const s = str(v); if (!s) return ''; return DATE_RE.test(s) ? s : null;
  }
  const dayDiff = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 864e5);
  // Wilson score interval, 95%
  function wilson(k, n) {
    if (!n) return { value: null, lo: null, hi: null };
    const z = 1.959963984540054, p = k / n, z2 = z * z;
    const c = (p + z2 / (2 * n)) / (1 + z2 / n), h = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
    return { value: p, lo: Math.max(0, c - h), hi: Math.min(1, c + h) };
  }
  const sha = (t) => (root.SGS && root.SGS.util && root.SGS.util.sha256 ? root.SGS.util.sha256(t) : isNode ? require('crypto').createHash('sha256').update(String(t)).digest('hex') : '');
  const assignSum = (pairs) => 'sum-' + sha(pairs.map(([p, s]) => `${p}\t${s}`).sort().join('\n')).slice(0, 16);
  // the same, with the patients written in capitals, so study IDs typed in small letters still check
  const assignSumCI = (pairs) => assignSum(pairs.map(([p, s]) => [String(p).toUpperCase(), s]));
  // what the set-assignment check can and cannot do, in words (the template's Instructions and the results' About)
  const ASSIGN_LIMIT = 'The "Set assignment" sheet and its checksum find a patient moved between sets by mistake. They are not a lock: someone who changes both sheets and works out the checksum again, or who deletes the sheet from a file that was not made by this template, is not stopped. Keep the saved template as the record of the assignment.';
  function randomUnit(rng) { const b = rng ? rng(4) : (root.crypto && root.crypto.getRandomValues ? root.crypto.getRandomValues(new Uint8Array(4)) : new Uint8Array(require('crypto').randomBytes(4))); return ((b[0] << 24 >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3]) / 4294967296; }

  // ---------- template ----------
  // ids: { pid(mrn) } gives the patient as written in the template (study ID or MRN)
  function template(built, ids, opts) {
    opts = opts || {};
    const frac = opts.testFraction == null ? 0.5 : Math.max(0, Math.min(1, Number(opts.testFraction)));
    const pats = built.cohort.patients.map((p) => ({ p, r: randomUnit(opts.rng) })).sort((a, b) => a.r - b.r);
    const nTest = Math.round(frac * pats.length);
    const set = new Map(pats.map((x, i) => [x.p.mrn, i < nTest ? 'test' : 'development']));
    const rows = built.cohort.patients.map((p) => [ids.pid(p.mrn), set.get(p.mrn)].concat(COLS.slice(2).map(() => ''))).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const exams = { cols: ['Patient', 'Exam date', 'Modality', 'Exam no.'], rows: [] };
    for (const p of built.cohort.patients) for (const e of p.timeline || []) exams.rows.push([ids.pid(p.mrn), e.date || 'no usable date', e.modality || '', e.examLabel || '']);
    exams.rows.sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
    const instr = { cols: ['Item', 'Text'], rows: [
      ['Purpose', 'Expert reference labels for checking the software. Fill this in from the reports and images, without looking at the software results.'],
      ['Blinded', 'This file holds patients, their set and their exam dates only. It holds no software result.'],
      ['One row', 'One row per aneurysm. Copy the patient row for a second aneurysm. For a patient with no aneurysm, write "no" in Present and leave the rest blank.'],
      ['Set', 'Each patient was given development or test at random. Do not change it, and never put one patient in two sets. Choose settings on the development set; report results on the test set. The "Set assignment" sheet keeps the assignment: leave that sheet as it is, so a moved patient can be found when the labels are loaded.'],
      ['Not labelled yet', 'A row with only Patient, Set, Annotator or Notes filled in is read as not labelled: that row is left out, and a patient with no labelled row is left out of the comparison.'],
      ['Set assignment check', ASSIGN_LIMIT],
      ['Reference aneurysm', 'Your own name for the aneurysm within the patient, for example A, B.'],
      ['Present', 'yes or no.'], ['Side', 'left, right, bilateral, midline or unknown.'],
      ['Artery', 'ICA, MCA, ACA, ACOM, PCOM, PCA, basilar, vertebral, PICA, AICA, SCA or VBJ.'], ['Segment', 'Optional, for example bifurcation, ophthalmic, M1.'],
      ['Pretreatment size mm', 'One number in mm before treatment, with its date in Size date (YYYY-MM-DD) and the dimension in Dimension (max, height, width, neck), if known.'],
      ['Enlargement before treatment', 'yes, no or not assessable.'], ['Treated', 'yes, no or unknown.'],
      ['Treatment type', `One of: ${(REV ? REV.TYPE_LABELS : []).join(', ')}.`], ['Treatment date', 'YYYY-MM-DD.'],
      ['Latest post-treatment status', `One of: ${ST.POST.join(', ')}.`],
      ['Residual filling ever, Recurrence or recanalization ever', 'yes, no or unknown.'],
      ['Exam dates describing this aneurysm', 'Dates (YYYY-MM-DD) of the exams that describe this aneurysm, separated by semicolons. Used to check the matching of one aneurysm across exams.'],
      ['Test fraction', String(frac)], ['Module', VERSION],
    ] };
    const label = opts.label || '';
    const pairs = built.cohort.patients.map((p) => [String(ids.pid(p.mrn)), set.get(p.mrn)]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const assign = { cols: ['Patient', 'Set'], rows: pairs.concat([['Checksum', assignSum(pairs)]]) };
    return [{ name: 'Instructions', table: instr, label }, { name: SHEET, table: { cols: COLS, rows }, label }, { name: 'Exams', table: exams, label }, { name: ASSIGN_SHEET, table: assign, label }];
  }

  // true when the workbook still carries the template's Instructions sheet (its Module row names this module)
  function fromTemplate(book) {
    const ins = book && book.sheets ? book.sheets.Instructions : null;
    return !!(ins && ins.rows && ins.rows.some((r) => r && low(r[0]) === 'module' && /^reference-/.test(str(r[1]))));
  }
  // ---------- reading the labels ----------
  // book: a workbook read by TalRead; ids: { toMrn(patientAsWritten) -> mrn or '' }
  function readLabels(book, ids) {
    const errors = [], warnings = [];
    const sh = book && book.sheets ? book.sheets[SHEET] || book.sheets[(book.order || [])[0]] : null;
    if (!sh || !sh.rows || !sh.rows.length) return { ok: false, errors: ['No "Reference labels" sheet was found.'], warnings };
    // the label row written by the template comes first; find the header row
    let hi = sh.rows.findIndex((r) => (r || []).map(low).includes('patient') && (r || []).map(low).includes('present'));
    if (hi < 0) return { ok: false, errors: ['The sheet needs the columns of the template (at least Patient and Present).'], warnings };
    const head = sh.rows[hi].map(str); const ix = {}; for (const c of COLS) ix[c] = head.findIndex((h) => h.toLowerCase() === c.toLowerCase());
    const g = (r, c) => (ix[c] >= 0 ? r[ix[c]] : '');
    const patients = new Map(); const rows = []; const notLabelled = [];
    sh.rows.slice(hi + 1).forEach((r, i) => {
      r = r || []; const line = hi + i + 2;
      if (!r.some((v) => str(v))) return;
      const who = str(g(r, 'Patient')); if (!who) { errors.push(`row ${line}: no patient`); return; }
      // the value written is not repeated: in a pseudonymized run it could be an MRN typed in by mistake
      const mrn = ids.toMrn(who); if (!mrn) { warnings.push(`row ${line}: the patient written there is not in this import; row not used`); return; }
      // only a label counts: the annotator's initials or a note alone do not make a row labelled
      if (COLS.slice(2).every((c) => c === 'Annotator' || c === 'Notes' || !str(g(r, c)))) { notLabelled.push(line); return; }
      const setRaw = low(g(r, 'Set')); const set = setRaw === 'dev' ? 'development' : setRaw;
      if (set && !SETS.includes(set)) { errors.push(`row ${line}: set "${g(r, 'Set')}" is not development or test`); return; }
      const P = patients.get(mrn) || { mrn, who, sets: new Set(), refs: [], none: false, lines: [] }; patients.set(mrn, P); P.lines.push(line);
      if (set) P.sets.add(set);
      const present = yesNo(g(r, 'Present'));
      const bad = (c, why) => errors.push(`row ${line}: ${c} ${why}`);
      if (present === null || present === '') { bad('Present', 'must be yes or no'); return; }
      if (present === 'no') { P.none = true; return; }
      const L = { line, patient: who, mrn, ref: str(g(r, 'Reference aneurysm')) || `row ${line}`, side: side(g(r, 'Side')), artery: artery(g(r, 'Artery')), segment: low(g(r, 'Segment')), annotator: str(g(r, 'Annotator')) };
      if (L.side === null) bad('Side', `"${g(r, 'Side')}" is not left, right, bilateral, midline or unknown`);
      if (L.artery === null) bad('Artery', `"${g(r, 'Artery')}" is not an artery this tool knows`);
      const sz = str(g(r, 'Pretreatment size mm')); L.size = sz ? Number(sz.replace(/\s*mm$/i, '')) : null; if (sz && !(L.size > 0 && L.size < 100)) bad('Pretreatment size mm', 'must be a number of mm');
      L.sizeDate = dateOf(g(r, 'Size date')); if (L.sizeDate === null) bad('Size date', 'must be YYYY-MM-DD');
      L.dim = low(g(r, 'Dimension'));
      L.growth = yesNo(g(r, 'Enlargement before treatment'), NA); if (L.growth === null) bad('Enlargement before treatment', 'must be yes, no or not assessable');
      L.treated = yesNo(g(r, 'Treated'), UNK); if (L.treated === null) bad('Treated', 'must be yes, no or unknown');
      L.type = str(g(r, 'Treatment type'));
      L.txDate = dateOf(g(r, 'Treatment date')); if (L.txDate === null) bad('Treatment date', 'must be YYYY-MM-DD');
      const post = str(g(r, 'Latest post-treatment status')); L.post = post ? ST.POST.find((k) => k.toLowerCase() === post.toLowerCase()) || null : ''; if (L.post === null) bad('Latest post-treatment status', `must be one of: ${ST.POST.join(', ')}`);
      L.residual = yesNo(g(r, 'Residual filling ever'), UNK); if (L.residual === null) bad('Residual filling ever', 'must be yes, no or unknown');
      L.recur = yesNo(g(r, 'Recurrence or recanalization ever'), UNK); if (L.recur === null) bad('Recurrence or recanalization ever', 'must be yes, no or unknown');
      const ds = str(g(r, 'Exam dates describing this aneurysm')); L.dates = ds ? ds.split(/[;,\s]+/).filter(Boolean).map(dateOf) : [];
      if (L.dates.some((d) => d === null)) { bad('Exam dates describing this aneurysm', 'must be dates YYYY-MM-DD separated by semicolons'); L.dates = L.dates.filter(Boolean); }
      if (P.refs.some((x) => x.ref === L.ref)) bad('Reference aneurysm', `"${L.ref}" is used twice for this patient`);
      P.refs.push(L); rows.push(L);
    });
    for (const P of patients.values()) {
      if (P.sets.size > 1) errors.push(`patient ${P.who} is in both the development and the test set (rows ${P.lines.join(', ')}): one patient must stay in one set, or results leak between sets`);
      if (P.none && P.refs.length) errors.push(`patient ${P.who} has a "no aneurysm" row and aneurysm rows (rows ${P.lines.join(', ')})`);
      P.set = P.sets.size === 1 ? [...P.sets][0] : P.sets.size ? 'conflict' : 'unassigned';
      if (P.set === 'unassigned') warnings.push(`patient ${P.who} has no set; counted in "all" only`);
    }
    if (notLabelled.length) warnings.push(`${notLabelled.length} row${notLabelled.length === 1 ? '' : 's'} not labelled yet (only Patient, Set, Annotator or Notes filled in) left out: row${notLabelled.length === 1 ? '' : 's'} ${notLabelled.slice(0, 20).join(', ')}${notLabelled.length > 20 ? ', …' : ''}`);
    // the template's random assignment, when the file still has it
    const as = book.sheets[ASSIGN_SHEET];
    if (as && as.rows && as.rows.length) {
      const hr = as.rows.findIndex((r) => (r || []).map(low)[0] === 'patient' && (r || []).map(low)[1] === 'set');
      const body = hr < 0 ? [] : as.rows.slice(hr + 1).filter((r) => r && str(r[0]));
      const sumRow = body.find((r) => low(r[0]) === 'checksum'); const pairs = body.filter((r) => low(r[0]) !== 'checksum').map((r) => [str(r[0]), low(r[1])]);
      if (hr < 0 || !sumRow || ![assignSum(pairs), assignSumCI(pairs)].includes(str(sumRow[1]))) errors.push('The "Set assignment" sheet was changed after the template was saved, so moved patients cannot be checked. Use the sheet as the template saved it.');
      else {
        const byWho = new Map(pairs.map(([p, s]) => [ids.toMrn(p) || ids.toMrn(p.toUpperCase()) || p, s]));
        for (const P of patients.values()) {
          const want = byWho.get(P.mrn);
          if (want && SETS.includes(P.set) && P.set !== want) errors.push(`patient ${P.who} is in the ${P.set} set here but was given the ${want} set by the template: keep the template's set`);
          if (want && P.set === 'unassigned') { P.set = want; const w = warnings.indexOf(`patient ${P.who} has no set; counted in "all" only`); if (w >= 0) warnings.splice(w, 1); }
        }
      }
    } else if (fromTemplate(book)) errors.push('This file was made by the template but its "Set assignment" sheet is gone or renamed, so moved patients cannot be checked. Use the sheet as the template saved it.');
    else if (patients.size) warnings.push('This file has no "Set assignment" sheet, so a patient moved between sets cannot be found.');
    if (!patients.size && !errors.length) errors.push('No labelled patient of this import was found.');
    return { ok: !errors.length, errors, warnings, patients, rows };
  }

  // ---------- comparing ----------
  // the software files a posterior communicating aneurysm as ICA with segment PCOM (anatomy.js); the template lists PCOM
  // as its own artery, so both are compared on the same terms. A reference "ICA" also agrees with an ICA-PCOM aneurysm.
  function artAgrees(refArt, loc) {
    if (!refArt || !loc || !loc.artery) return false;
    const soft = loc.artery === 'ICA' && loc.segment === 'PCOM' ? 'PCOM' : loc.artery;
    return refArt === soft || (refArt === 'ICA' && loc.artery === 'ICA');
  }
  // Phase 7 B10: two named arteries that do not agree are two aneurysms, whatever exams they share (a reference PCOM
  // aneurysm and a software ICA aneurysm with no segment named are not called different)
  // fixes audit FB-1: a junction aneurysm may be named by either parent artery, so these neighbours are not called two
  // aneurysms (they pair if their exams and side fit, and the pair still shows "artery agrees: no"): the vertebrobasilar
  // junction and the basilar or vertebral artery; a basilar-SCA, basilar-AICA or vertebral-PICA junction and its parent
  // artery; an A1 or A2 aneurysm (the "A1-A2 junction") and the anterior communicating artery
  // fix2 audit B N-1: a software basilar or vertebral aneurysm with a named segment ("tip", "trunk", "V4") and a software
  // ACOM aneurysm against a reference A3 (pericallosal) aneurysm are not junctions, so they stay two aneurysms; the
  // reference segment, where given, must point to the junction too
  function junctionNeighbours(refArt, loc, refSeg) {
    const a = loc.artery, seg = String(loc.segment || ''); const rs = String(refSeg || '').toLowerCase();
    const refAtJunction = !rs || /\b(?:origin|junction|basilar|vertebral|a1|a2|acom|anterior communicating)\b/.test(rs);
    if (a === 'VBJ') return refArt === 'Basilar' || refArt === 'Vertebral';
    if (refArt === 'VBJ') return a === 'Basilar' || a === 'Vertebral';
    if ((a === 'SCA' || a === 'AICA') && /basilar junction/.test(seg)) return refArt === 'Basilar';
    if (a === 'PICA' && /vertebral junction/.test(seg)) return refArt === 'Vertebral';
    if (a === 'Basilar') return (refArt === 'SCA' || refArt === 'AICA') && (!seg || /SCA|AICA|junction/i.test(seg)) && refAtJunction;
    if (a === 'Vertebral') return refArt === 'PICA' && (!seg || /PICA|junction/i.test(seg)) && refAtJunction;
    if (a === 'ACA' && /^A[12]$/.test(seg)) return refArt === 'ACOM';
    if (a === 'ACOM') return refArt === 'ACA' && (!rs || /\b(?:a1|a2|acom|anterior communicating|junction)\b/.test(rs));
    return false;
  }
  function artDiffers(refArt, loc, refSeg) {
    if (!refArt || !loc || !loc.artery || artAgrees(refArt, loc)) return false;
    if (junctionNeighbours(refArt, loc, refSeg)) return false;
    return !(refArt === 'PCOM' && loc.artery === 'ICA' && !loc.segment);
  }
  const SOFT_SIDE = { L: 'L', R: 'R', M: 'M', midline: 'M', B: 'B', bilateral: 'B' };
  function sideAgrees(refSide, loc) { return !!(refSide && refSide !== 'unknown' && loc && SOFT_SIDE[loc.side] === refSide); }
  function sideOpposite(refSide, loc) { const s = loc ? SOFT_SIDE[loc.side] : null; return (refSide === 'L' && s === 'R') || (refSide === 'R' && s === 'L'); }
  function predOf(a, mode) { return mode === 'all' || a.definite; }
  function softSize(a, date, dim) {
    const o = a.observations.find((x) => x.date === date); if (!o || !PT) return null;
    const m = PT.sizesOf(o).map; if (!m.size) return null;
    const pick = dim && m.get(dim) ? m.get(dim) : m.get('max') || m.get('single size (no dimension named)') || [...m.values()][0];
    const v = Array.isArray(pick.value) ? Math.max(...pick.value) : pick.value; return typeof v === 'number' ? v : null;
  }
  const typeEq = (ref, soft) => { const r = low(ref), s = low(soft); if (!r || !s) return null; const k = (x) => (/coil/.test(x) ? 'coil' : /clip/.test(x) ? 'clip' : /flow/.test(x) ? 'flow' : /web|intrasaccular/.test(x) ? 'web' : /stent/.test(x) ? 'stent' : x); return k(r) === k(s); };

  function evaluate(built, labels, opts) {
    opts = Object.assign({ predicted: 'definite', growthPositive: GROWTH_DEFAULT }, opts || {});
    const L = built.longitMachine || built.longit; if (!L) return { ok: false, errors: ['The analysis did not run, so there is nothing to compare.'] };
    if (!labels || !labels.ok) return { ok: false, errors: (labels && labels.errors) || ['No labels.'] };
    const anId = opts.anId || ((mrn, aid) => aid);
    const byMrn = new Map(L.patients.map((p) => [p.mrn, p]));
    const C = {}; const mk = () => ({ tp: 0, fp: 0, fn: 0, pp: [0, 0, 0, 0], nAgree: 0, nPat: 0, art: [0, 0], side: [0, 0], seg: [0, 0], err: [], noSoftSize: 0, mt: [0, 0, 0], gr: { tp: 0, fp: 0, fn: 0, tn: 0, naPos: 0, naNeg: 0 }, tx: { tp: 0, fp: 0, fn: 0, tn: 0 }, ty: [0, 0], td: [0, 0, 0], oc: [0, 0], rs: { tp: 0, fp: 0, fn: 0, tn: 0 }, rc: { tp: 0, fp: 0, fn: 0, tn: 0 }, ties: 0 });
    for (const s of ['development', 'test', 'all']) C[s] = mk();
    const pairs = [];
    const bin = (o, ref, soft) => { if (ref === 'yes' && soft) o.tp++; else if (ref === 'yes') o.fn++; else if (ref === 'no' && soft) o.fp++; else if (ref === 'no') o.tn++; };
    for (const P of labels.patients.values()) {
      const sets = ['all'].concat(SETS.includes(P.set) ? [P.set] : []);
      const sp = byMrn.get(P.mrn); const preds = sp ? sp.aneurysms.filter((a) => predOf(a, opts.predicted)) : [];
      const allSoft = sp ? sp.aneurysms : [];
      // greedy one-to-one matching on shared exam dates, artery and side
      const cand = [];
      for (const r of P.refs) for (const a of preds) {
        const dates = new Set(a.observations.map((o) => o.date).filter(Boolean)); const shared = r.dates.filter((d) => dates.has(d)).length;
        const ae = artAgrees(r.artery, a.location);
        const se = sideAgrees(r.side, a.location);
        if (!shared && !ae) continue;
        if (artDiffers(r.artery, a.location, r.segment)) continue;
        // left against right is two aneurysms (a miss and an extra), never one found on the wrong side
        if (sideOpposite(r.side, a.location)) continue;
        // artery agreement outranks shared exam dates: several aneurysms of one patient share the same exams, so a shared date alone cannot tell them apart
        cand.push({ r, a, score: (ae ? 1000 : 0) + 2 * shared + (se ? 1 : 0), shared });
      }
      cand.sort((x, y) => y.score - x.score || (x.r.ref < y.r.ref ? -1 : x.r.ref > y.r.ref ? 1 : 0) || (x.a.aneurysmId < y.a.aneurysmId ? -1 : 1));
      const usedR = new Set(), usedA = new Set(), match = new Map(); let ties = 0;
      for (const c of cand) {
        if (usedR.has(c.r) || usedA.has(c.a)) continue;
        if (cand.some((d) => d !== c && d.score === c.score && !usedA.has(d.a) && !usedR.has(d.r) && (d.r === c.r || d.a === c.a))) ties++;
        usedR.add(c.r); usedA.add(c.a); match.set(c.r, c);
      }
      for (const s of sets) {
        const X = C[s]; X.nPat++; X.ties += ties;
        X.tp += match.size; X.fn += P.refs.length - match.size; X.fp += preds.length - match.size;
        const refPos = P.refs.length > 0, predPos = preds.length > 0;
        X.pp[refPos && predPos ? 0 : !refPos && predPos ? 1 : refPos ? 2 : 3]++;
        if (P.refs.length === preds.length) X.nAgree++;
      }
      for (const r of P.refs) {
        const m = match.get(r); const a = m ? m.a : null; const pt = a ? a.posttreatment : null;
        const softTx = !!(a && a.boundary && a.boundary.kind !== 'none');
        const softGrowth = !!(a && opts.growthPositive.includes(a.categoryKey === 'treated' ? a.pretreatment.category : a.category));
        const ss = a && r.size != null && r.sizeDate ? softSize(a, r.sizeDate, r.dim) : null;
        for (const s of sets) {
          const X = C[s];
          if (a) {
            if (r.artery) { X.art[1]++; if (artAgrees(r.artery, a.location)) X.art[0]++; }
            if (r.side && r.side !== 'unknown') { X.side[1]++; if (sideAgrees(r.side, a.location)) X.side[0]++; }
            if (r.segment) { X.seg[1]++; if (a.location && low(a.location.segment) === r.segment) X.seg[0]++; }
            if (r.size != null && r.sizeDate) { if (ss == null) X.noSoftSize++; else X.err.push(Math.abs(ss - r.size)); }
          }
          for (const d of r.dates) {
            if (a && a.observations.some((o) => o.date === d)) X.mt[0]++;
            else if (allSoft.some((b) => b !== a && b.observations.some((o) => o.date === d))) X.mt[1]++;
            else X.mt[2]++;
          }
          if (r.growth === 'not assessable') { if (softGrowth) X.gr.naPos++; else X.gr.naNeg++; } else bin(X.gr, r.growth, softGrowth);
          if (r.treated === 'yes' || r.treated === 'no') bin(X.tx, r.treated, softTx);
          if (r.treated === 'yes' && softTx) {
            const te = typeEq(r.type, a.treatmentSummary && a.treatmentSummary.typeLabel); if (te != null) { X.ty[1]++; if (te) X.ty[0]++; }
            const sd = a.treatmentSummary && a.treatmentSummary.firstDate; if (r.txDate && sd && DATE_RE.test(sd)) { X.td[2]++; if (sd === r.txDate) X.td[0]++; if (dayDiff(sd, r.txDate) <= 30) X.td[1]++; }
            if (r.post && pt) { X.oc[1]++; if (pt.category === r.post) X.oc[0]++; }
          }
          if (r.residual === 'yes' || r.residual === 'no') bin(X.rs, r.residual, !!(pt && pt.followups.some((q) => /^residual/.test(q.status || ''))));
          if (r.recur === 'yes' || r.recur === 'no') bin(X.rc, r.recur, !!(pt && pt.recurrenceEver));
        }
        pairs.push([P.who, SETS.includes(P.set) ? P.set : P.set, r.ref, a ? anId(P.mrn, a.aneurysmId) : '(no software aneurysm matched)', m ? m.shared : '', a && r.artery ? (artAgrees(r.artery, a.location) ? 'yes' : 'no') : '', a && r.side && r.side !== 'unknown' ? (sideAgrees(r.side, a.location) ? 'yes' : 'no') : '', ss == null ? '' : ss, r.size == null ? '' : r.size]);
      }
      for (const a of preds) if (![...match.values()].some((m) => m.a === a)) pairs.push([P.who, P.set, '(no reference aneurysm)', anId(P.mrn, a.aneurysmId), '', '', '', '', '']);
    }
    // the results table
    const rows = [];
    const small = (n) => (n && n < 30 ? 'fewer than 30 cases: the interval is wide' : '');
    const prop = (set, area, name, k, n, note) => { const w = wilson(k, n); rows.push([set, area, name, k, n, w.value == null ? 'no cases' : round(w.value), w.lo == null ? '' : round(w.lo), w.hi == null ? '' : round(w.hi), [note || '', small(n)].filter(Boolean).join('; ')]); };
    const binRows = (set, area, o, names) => { prop(set, area, names[0] || 'Sensitivity', o.tp, o.tp + o.fn); prop(set, area, 'Positive predictive value (PPV)', o.tp, o.tp + o.fp); if (names[1] !== false) { prop(set, area, 'Specificity', o.tn, o.tn + o.fp); prop(set, area, 'Negative predictive value (NPV)', o.tn, o.tn + o.fn); } };
    for (const s of ['test', 'development', 'all']) {
      const X = C[s]; if (!X.nPat) { rows.push([s, 'All', 'Labelled patients', 0, '', 'no cases', '', '', 'no labelled patient in this set']); continue; }
      rows.push([s, 'All', 'Labelled patients', X.nPat, '', '', '', '', '']);
      prop(s, 'Detection (aneurysms)', 'Sensitivity', X.tp, X.tp + X.fn, 'reference aneurysms matched by a software aneurysm');
      prop(s, 'Detection (aneurysms)', 'Positive predictive value (PPV)', X.tp, X.tp + X.fp, 'software aneurysms matched by a reference aneurysm');
      rows.push([s, 'Detection (aneurysms)', 'F1', '', '', X.tp + X.fp + X.fn ? round((2 * X.tp) / (2 * X.tp + X.fp + X.fn)) : 'no cases', '', '', 'no interval is given for F1']);
      const pp = X.pp; prop(s, 'Patients with an aneurysm', 'Sensitivity', pp[0], pp[0] + pp[2]); prop(s, 'Patients with an aneurysm', 'Specificity', pp[3], pp[3] + pp[1]); prop(s, 'Patients with an aneurysm', 'Positive predictive value (PPV)', pp[0], pp[0] + pp[1]); prop(s, 'Patients with an aneurysm', 'Negative predictive value (NPV)', pp[3], pp[3] + pp[2]);
      prop(s, 'Number of aneurysms', 'Same number per patient', X.nAgree, X.nPat);
      prop(s, 'Localization (matched aneurysms)', 'Artery agrees', X.art[0], X.art[1]); prop(s, 'Localization (matched aneurysms)', 'Side agrees', X.side[0], X.side[1]); prop(s, 'Localization (matched aneurysms)', 'Segment agrees', X.seg[0], X.seg[1]);
      const e = X.err.slice().sort((a, b) => a - b);
      rows.push([s, 'Measurement (matched, same date)', 'Mean absolute error (mm)', '', e.length, e.length ? round(e.reduce((a, b) => a + b, 0) / e.length) : 'no cases', '', '', 'reference size against the software size of the same exam date; no interval given']);
      rows.push([s, 'Measurement (matched, same date)', 'Median absolute error (mm)', '', e.length, e.length ? round(e.length % 2 ? e[(e.length - 1) / 2] : (e[e.length / 2 - 1] + e[e.length / 2]) / 2) : 'no cases', '', '', '']);
      rows.push([s, 'Measurement (matched, same date)', 'Largest absolute error (mm)', '', e.length, e.length ? round(e[e.length - 1]) : 'no cases', '', '', '']);
      prop(s, 'Measurement (matched, same date)', 'Within 1 mm', e.filter((x) => x <= 1 + 1e-9).length, e.length);
      rows.push([s, 'Measurement (matched, same date)', 'Reference sizes with no software size that day', X.noSoftSize, '', '', '', '', '']);
      const mt = X.mt[0] + X.mt[1] + X.mt[2];
      prop(s, 'Matching across exams (reference exam dates)', 'Correct', X.mt[0], mt, 'the matched software aneurysm is described on that exam'); prop(s, 'Matching across exams (reference exam dates)', 'Incorrect', X.mt[1], mt, 'that exam was given to another software aneurysm'); prop(s, 'Matching across exams (reference exam dates)', 'Unmatched', X.mt[2], mt, 'no software aneurysm on that exam');
      binRows(s, `Enlargement before treatment (positive: ${opts.growthPositive.join(' or ')})`, X.gr, []);
      rows.push([s, 'Enlargement before treatment', 'Reference "not assessable"', X.gr.naPos + X.gr.naNeg, '', '', '', '', `${X.gr.naPos} called positive by the software, ${X.gr.naNeg} not; left out of the four measures above`]);
      binRows(s, 'Treatment detection', X.tx, []);
      prop(s, 'Treatment (both treated)', 'Type agrees', X.ty[0], X.ty[1]); prop(s, 'Treatment (both treated)', 'Date the same', X.td[0], X.td[2]); prop(s, 'Treatment (both treated)', 'Date within 30 days', X.td[1], X.td[2]);
      prop(s, 'After treatment (both treated)', 'Latest status agrees', X.oc[0], X.oc[1]);
      binRows(s, 'Residual filling ever', X.rs, [undefined, false]); binRows(s, 'Recurrence or recanalization ever', X.rc, [undefined, false]);
      if (X.ties) rows.push([s, 'Matching', 'Ties broken by name order', X.ties, '', '', '', '', 'two candidate pairs were equally good; check these in Matched pairs']);
    }
    const growth = ['test', 'development', 'all'].map((s) => { const g = C[s].gr; return [s, g.tp, g.fn, g.fp, g.tn, g.naPos, g.naNeg]; });
    return { ok: true, version: VERSION, rows, pairs, growth, counts: C, settings: { predicted: opts.predicted, growthPositive: opts.growthPositive.slice() } };
  }
  const round = (x) => Math.round(x * 1000) / 1000;

  function isMadeUp(built, files) {
    const mrns = built.cohort.patients.map((p) => String(p.mrn));
    return (mrns.length > 0 && mrns.every((m) => /^SYN/i.test(m))) || (files || []).some((f) => /SYNTHETIC|MADE-UP/i.test(f.name || ''));
  }

  function tables(result, labels, meta) {
    meta = meta || {};
    const about = { cols: ['Item', 'Value'], rows: [['Result', NOT_VALIDATION]].concat(meta.madeUp ? [['Data', MADE_UP]] : [], [
      ['Software column', 'The analysis with no review decision. Reviewed values are not compared here.'],
      ['Predicted aneurysms', result.settings.predicted === 'all' ? 'every aneurysm the software followed, uncertain wording included' : 'aneurysms described with definite wording at least once'],
      ['Suspected growth counts as positive', result.settings.growthPositive.join(', ')],
      ['Matching', 'Each reference aneurysm is matched to at most one software aneurysm of the same patient: the same artery counts first (several aneurysms of one patient appear on the same exams, so a shared date alone cannot tell them apart), then the number of shared exam dates, then the same side; best pair first. A posterior communicating aneurysm (filed by the software as ICA, PCOM segment) agrees with a reference PCOM or ICA; a midline software side agrees with a reference midline. A pair needs a shared date or the same artery, and is never made when both name an artery and the arteries differ, or when one side is left and the other right: each of those is counted as one missed and one extra aneurysm. One exception: a junction aneurysm may be named by either artery, so a vertebrobasilar junction aneurysm and a basilar or vertebral one, a basilar-SCA, basilar-AICA or vertebral-PICA junction aneurysm and its parent artery (a basilar or vertebral aneurysm with no other segment named), and an A1 or A2 aneurysm and an anterior communicating one can pair; such a pair shows "Artery agrees: no". A reference ICA with no segment agrees with any software ICA aneurysm.'],
      ['Unmatched aneurysms', 'A reference aneurysm with no software match counts as missed, and as software-negative for growth, treatment, residual filling and recurrence.'],
      ['Intervals', 'Wilson 95% score intervals for proportions. No interval is given for F1 or for errors in mm.'],
      ['Sets', 'Sets are per patient. Report the test set; the development set is for choosing settings.'],
      ['Set assignment check', ASSIGN_LIMIT],
      ['Labels', `${labels.patients.size} labelled patients, ${labels.rows.length} reference aneurysms. Label file SHA-256: ${meta.labelSha || 'not available'}.`],
      ['Module', VERSION], ...Object.entries(allVersions()).filter(([n]) => n !== 'reference').map(([n, v]) => ['Rule version: ' + n, v]), ['Exported', meta.now || ''],
    ], (labels.warnings || []).map((w) => ['Label warning', w])) };
    return [
      { name: 'About', table: about },
      { name: 'Results', table: { cols: ['Set', 'Area', 'Measure', 'Numerator', 'Denominator', 'Value', '95% CI low', '95% CI high', 'Note'], rows: result.rows } },
      { name: 'Growth confusion', table: { cols: ['Set', 'Reference yes, software positive', 'Reference yes, software negative', 'Reference no, software positive', 'Reference no, software negative', 'Reference not assessable, software positive', 'Reference not assessable, software negative'], rows: result.growth } },
      { name: 'Matched pairs', table: { cols: ['Patient', 'Set', 'Reference aneurysm', 'Software aneurysm', 'Shared exam dates', 'Artery agrees', 'Side agrees', 'Software size on the size date (mm)', 'Reference size (mm)'], rows: result.pairs } },
    ];
  }

  const api = { VERSION, SHEET, ASSIGN_SHEET, ASSIGN_LIMIT, COLS, SETS, GROWTH_DEFAULT, NOT_VALIDATION, MADE_UP, wilson, artery, artAgrees, artDiffers, junctionNeighbours, sideAgrees, sideOpposite, template, readLabels, evaluate, isMadeUp, tables };
  // Phase 7 C9: one list of every rule version in this build; fixes audit FC-9: the list lives in schema.js only
  function allVersions() { return ALA.schema.allVersions(); }
  ALA.reference = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
