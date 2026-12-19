/* ALA measurements: sizes written in a report (single, 2D, 3D, approximate, ranges, mm or cm), their dimension type
   (maximum, height, width, length, depth, neck, dome, or unspecified), whether they are the current or a prior
   size, and which aneurysm mention they belong to, with the reason. Phase 2.
   Rules: the largest number is never assumed to be the aneurysm; the first of several dimensions is never assumed to be
   the maximum; numbers next to other findings (hematoma, infarct, cyst, vessel calibre, slice thickness, devices...)
   are recorded as excluded with the reason; cm is turned into mm only when the unit is written; sizes outside the usual
   range are flagged, never corrected. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const TX = ALA.text || (isNode ? require('./text.js') : null);
  const VERSION = 'measure-1.3.2'; // 1.3.1: fixes audit FA-2, FA-4, FA-12, FA-13, FA-14; 1.3.2: fix2 audit A N-2, N-4, N-6

  const UNIT_ALT = '(?:mm|millimet(?:er|re)s?|cm|centimet(?:er|re)s?)\\b';
  const X = '\\s*(?:x|×|\\*|by)\\s*';
  // N [unit] x N [unit] x N unit | N-N unit | N to N unit | N unit. Unit may follow each number or only the last.
  const SIZE_RE = new RegExp(
    `(?:(?<approx>less\\s+than\\s+or\\s+equal\\s+to|greater\\s+than\\s+or\\s+equal\\s+to|no\\s+(?:more|larger|greater|bigger|longer|wider)\\s+than|not\\s+(?:more|larger|greater|bigger|longer|wider)\\s+than|at\\s+most|smaller\\s+than|larger\\s+than|below|<=|>=|=<|=>|approximately|approx\\.?|about|around|roughly|nearly|almost|up\\s+to|at\\s+least|less\\s+than|greater\\s+than|more\\s+than|under|over|sub-|sub\\s+|~|<|>|≤|≥)\\s*)?` +
    `(?<n1>\\d+(?:\\.\\d+|,\\d{1,2}(?!\\d))?|\\.\\d+)(?:\\s*(?<u1>${UNIT_ALT}))?(?:${X}(?<n2>\\d+(?:\\.\\d+|,\\d{1,2}(?!\\d))?|\\.\\d+)(?:\\s*(?<u2>${UNIT_ALT}))?)?(?:${X}(?<n3>\\d+(?:\\.\\d+|,\\d{1,2}(?!\\d))?|\\.\\d+)(?:\\s*(?<u3>${UNIT_ALT}))?)?` +
    `(?:(?<rsep>\\s*(?:-|–)\\s*|\\s+to\\s+)(?<r>\\d+(?:\\.\\d+|,\\d{1,2}(?!\\d))?|\\.\\d+)(?:\\s*(?<ru>${UNIT_ALT}))?)?`, 'gi');
  const unitOf = (u) => (!u ? '' : /^c/i.test(u) ? 'cm' : 'mm');

  // Labels near a number. Rule ID MS-DIM-<type>.
  const DIM = [
    ['neck', /\bneck\b/i], ['dome', /\bdome\b|\bfundus\b|\bsac\b(?!\s+filling)/i], ['height', /\bheight\b|\btall\b|\bhigh\b/i], ['width', /\bwidth\b|\bwide\b(?!-?\s*neck)|\btransverse\b|\bTV\b/i],
    ['length', /\blength\b|\blong\b|\bcraniocaudal\b|\bcc\b/i], ['depth', /\bdepth\b|\bdeep\b|\banteroposterior\b|\bAP\b/],
    ['max', /\b(?:maxim(?:al|um)|max\.?|greatest|largest|longest)\s+(?:diameter|dimension|size|extent|measurement)\b|\bmaximally\b|\bin\s+(?:greatest|maximal|maximum)\s+(?:diameter|dimension)\b/i],
  ];
  // Other findings whose numbers are not aneurysm sizes. Rule ID MS-EX-<id>.
  // Order matters: the first kind whose word is closer to the number than any aneurysm word wins.
  const EXCLUDE = [
    ['EXTRACRANIAL', /\b(?:aort(?:a|ic)|AAA|abdominal|thoracic|ventricular\s+aneurysm|cardiac|coronary|popliteal|splenic|renal\s+arter(?:y|ies)|iliac|femoral|mesenteric|hepatic\s+arter(?:y|ies))\b/i],
    ['HEMORRHAGE', /\b(?:hematoma|haematoma|hemorrhage|haemorrhage|bleed|blood\s+products|clot)\b/i],
    ['INFARCT', /\b(?:infarct(?:ion|s)?|ischemi[ac]|stroke|lacun(?:e|ar))\b/i],
    ['CYST', /\b(?:cyst|cystic)\b/i],
    ['MASS', /\b(?:mass|tumou?r|meningioma|(?:micro|macro)?adenoma|granuloma|nodule|lesion\s+in\s+the\s+(?:lung|thyroid|liver)|lymph\s+node|schwannoma|metastas[ie]s)\b/i],
    ['MALFORMATION', /\b(?:AVM|arteriovenous\s+malformation|nidus|malformation|cavernoma|fistula|DAVF|developmental\s+venous\s+anomaly|DVA|varix)\b/i],
    ['VESSEL', /\b(?:ectasia|ectatic|dolichoectasia|dolichoectatic|calib(?:er|re)|lumen|luminal|hypoplastic|vessel\s+diameter|diameter\s+of\s+the\s+(?:parent|vessel|artery|ICA|MCA|basilar|vertebral)|parent\s+(?:artery|vessel)\s+(?:measures|diameter)|(?:arter(?:y|ies)|vessels?|segments?|ICA|MCA|ACA|PCA|basilar|vertebral|[AMPV][1-4])\s+(?:segment\s+)?(?:is|are|measures|measuring|measured|diameter))\b/i],
    ['STENOSIS', /\b(?:stenosis|narrowing|occlusion)\b/i],
    ['PARENCHYMA', /\b(?:white\s+matter|hyperintens\w*|hypointens\w*|hyperdens\w*|hypodens\w*|lesion|focus|foci|enhancement|o?edema|calcification|gliosis|encephalomalacia|lobe)\b/i],
    ['TECHNIQUE', /\b(?:slice|slices|thickness|collimation|section(?:s)?|reconstruction|kVp|mAs|mGy|DLP|CTDI|pitch|matrix|FOV|field\s+of\s+view|series|image)\b/i],
    ['DEVICE', /\b(?:coil|coils|stent|stents|flow\s+divert(?:er|ing)|pipeline|catheter|microcatheter|sheath|balloon|clip|clips|wire|French|Fr\b|device)\b/i],
    ['SHIFT', /\b(?:midline\s+shift|herniation|ventric\w*|sinus(?:es)?|orbits?|globes?|sella|pituitary)\b/i],
  ];
  // words of the aneurysm itself: a device or technique word farther away than one of these does not take the number
  const PART = /\b(?:neck|dome|sac|fundus|remnant|residual|recurrence|aneurysm\w*)\b/gi;
  const PRIOR_BEFORE = /\b(?:previously|prior|on\s+(?:the\s+)?(?:prior|previous)|earlier|formerly|previous(?:ly)?\s+(?:measur(?:ed|ing)|reported\s+as)|previous\s+(?:measurement|size|diameter|exam\w*|study|scan)|baseline|was|from|compared\s+(?:to|with))\b/i;
  const CURRENT_BEFORE = /\b(?:now|currently|presently|today|on\s+(?:the\s+)?(?:current|present|today's)|at\s+present|is\s+now|now\s+measur(?:es|ing))\b/i;
  const PRIOR_AFTER_CMP = /^\s*(?:\)|,)?\s*(?:\(?\s*(?:previously|prior|before|earlier|on\s+(?:the\s+)?(?:prior|previous|earlier|last)|in\s+(?:the\s+)?(?:prior|previous|earlier)|at\s+baseline)\b)/i;
  const PRIOR_AFTER = /^\s*(?:\)|,)?\s*(?:\(?\s*(?:previously|prior|on\s+(?:the\s+)?prior|on\s+(?:the\s+)?previous(?:\s+\w+)?|before|was\s+previously|(?:was|were)\s+(?:seen|noted|reported|described|measured)\s+(?:on|in)\s+(?:the\s+)?(?:prior|previous))\b)(?!\s*(?:measur\w*\s+|of\s+|at\s+)?(?:approximately\s+|about\s+|(?:less|greater|more|smaller|larger)\s+than\s+|under\s+|over\s+|below\s+|up\s+to\s+|at\s+(?:least|most)\s+|[<>≤≥]=?\s*)?[\d.]+\s*(?:mm|cm|x|×))/i;
  // "4 mm on the 2019 study": prior only when the same clause also says now / today / currently
  const DATED_AFTER = /^\s*(?:\)|,)?\s*(?:on|in)\s+(?:the\s+)?(?:(?:19|20)\d\d|\w+\s+(?:19|20)\d\d)(?:\s+(?:study|exam|examination|scan|CTA|MRA|MRI|CT|angiogram|DSA|imaging))?\b/i;

  let seq = 0;
  function find(text, split, mentions, lesions, reportId) {
    const out = []; seq = 0; curSplit = split;
    for (const sen of split.sentences) {
      const ments = mentions.filter((m) => m.sentenceIdx === sen.idx);
      for (const cl of TX.clauses(sen)) {
        const seg = text.slice(cl.start, cl.end); SIZE_RE.lastIndex = 0; let m;
        while ((m = SIZE_RE.exec(seg))) {
          if (m[0].length === 0) { SIZE_RE.lastIndex++; continue; }
          const G = m.groups; let raw = m[0];
          // "from 4 mm to 6 mm" (after from, increased, grew...) is a change between two sizes, not a range: keep only the first size here; the second is read next. "3 mm to 4 mm" alone stays a range.
          if (G.rsep && /to/i.test(G.rsep) && (G.u1 || G.u2 || G.u3) && /\b(?:from|increas\w*|decreas\w*|grown|grew|enlarg\w*|chang\w*|progress\w*|went)\b[^.;]{0,30}$/i.test(seg.slice(0, m.index))) { raw = raw.slice(0, raw.length - (G.rsep.length + G.r.length + (G.ru ? raw.length - raw.replace(/\s*(?:mm|millimet(?:er|re)s?|cm|centimet(?:er|re)s?)$/i, '').length : 0))).replace(/\s+$/, ''); SIZE_RE.lastIndex = m.index + raw.length; G.rsep = G.r = G.ru = undefined; }
          const s = cl.start + m.index, e = s + raw.length;
          const nums = [G.n1, G.n2, G.n3].filter((v) => v != null); const units = [G.u1, G.u2, G.u3].map(unitOf);
          const rangeTo = G.r; const rangeUnit = unitOf(G.ru);
          const unitSet = [...new Set(units.concat(rangeUnit).filter(Boolean))];
          if (!unitSet.length) continue; // a number with no mm or cm is not a size (series, image, percent, years...)
          const prev = text.slice(Math.max(cl.start, s - 2), s); if (/[\d.]$/.test(prev)) continue;
          if (/^\s*(?:%|years?|y\/o|yo|days?|months?)/i.test(text.slice(e, e + 8))) continue;
          if (/^\s*\/\s*(?:s|sec|second|min|minute|h|hr|hour)\b|^\s*(?:per\s+(?:second|sec|minute|min|hour)|Hg)\b/i.test(text.slice(e, e + 12))) continue; // a speed or pressure (cm/s, mm Hg), not a size
          const unit = unitSet.length === 1 ? unitSet[0] : 'mixed';
          const comma = nums.concat(G.r || []).some((v) => v.includes(',')); const values = nums.map((v) => Number(v.replace(',', '.'))); const k = unit === 'cm' ? 10 : unit === 'mm' ? 1 : null;
          // mixed units ("6 mm x 0.4 cm"): convert each number by its own unit
          const valuesMm = unit === 'mixed' ? values.map((v, i) => (units[i] === 'cm' ? v * 10 : units[i] === 'mm' ? v : null)) : values.map((v) => (k == null ? null : round(v * k)));
          const meas = { measId: `${reportId}-S${++seq}`, reportId, sentenceIdx: sen.idx, section: sen.section, span: { start: s, end: e }, raw, values, unit, valuesMm: valuesMm.map(round), n: values.length,
            approx: G.approx ? G.approx.toLowerCase().replace(/\s+/g, ' ').replace(/^sub[- ]?$/, 'sub') : '', range: rangeTo != null ? { from: values[values.length - 1], to: Number(rangeTo.replace(',', '.')), fromMm: null, toMm: round(Number(rangeTo.replace(',', '.')) * (rangeUnit === 'cm' || (!rangeUnit && unit === 'cm') ? 10 : 1)) } : null,
            dimType: 'unspecified', dimRule: 'MS-DIM-NONE', time: 'current', timeRule: 'MS-TIME-DEFAULT', status: 'kept', excludeRule: '', excludeWords: '', mentionId: null, lesionId: null, linkReason: '', linkRule: '', flags: [], rule: 'MS-SIZE' };
          // a range ("3 to 4 mm", "2-3mm") is one size known only between two ends: its single value is left empty so the low end
          // is never used as the size by mistake (ALA2-18); both ends are kept in range.fromMm and range.toMm
          if (meas.range) { meas.flags.push('range'); meas.range.fromMm = meas.valuesMm[meas.valuesMm.length - 1]; if (meas.n === 1) meas.valuesMm = [null]; }
          // fixes audit FA-4: "2 mm or less", "3 mm or smaller", "5 mm or more" are limits too
          if (!meas.approx) { const om = text.slice(e, Math.min(cl.end, e + 16)).match(/^\s*or\s+(less|smaller|under|below|more|larger|greater|over|above)\b/i); if (om) meas.approx = /^(?:less|smaller|under|below)$/i.test(om[1]) ? 'or less' : 'or more'; }
          // fix2 audit A N-6: "now 6 mm, larger than 4 mm on the prior exam", "smaller than 5 mm previously": the second size is the
          // earlier size named in a comparison, not a limit
          if (/^(?:larger|smaller|bigger) than$/.test(meas.approx) && (PRIOR_AFTER_CMP.test(text.slice(e, Math.min(cl.end, e + 40))) || /\b(?:now|currently|measures|measuring)\b[^.;]*[\d.]\s*(?:mm|cm)\W*$/i.test(text.slice(Math.max(cl.start, s - 50), s)))) { meas.approx = ''; meas.flags.push('comparison_wording'); }
          const cmpWording = meas.flags.includes('comparison_wording');
          if (comma) meas.flags.push('decimal_comma'); // "4,5 mm" read as 4.5 mm; flagged so it can be checked
          if (unit === 'cm') meas.rule = 'MS-SIZE-CM';
          dimension(text, cl, meas);
          timing(text, cl, meas);
          if (cmpWording && meas.time !== 'prior') { meas.time = 'prior'; meas.timeRule = 'MS-TIME-CMP'; }
          exclusion(text, cl, meas, ments);
          link(text, sen, cl, meas, ments, mentions, lesions);
          if (meas.status === 'kept') {
            const vals = meas.valuesMm.filter((v) => v != null).concat(meas.range ? [meas.range.fromMm, meas.range.toMm].filter((v) => v != null) : []); const big = Math.max(...vals); const small = Math.min(...vals);
            if (big > 60 || small < 0.5) meas.flags.push('size_outside_usual_range');
          }
          out.push(meas);
        }
      }
      respectively(sen, out.filter((x) => x.sentenceIdx === sen.idx), ments);
    }
    return out;
  }
  // "a right MCA aneurysm and a left ICA aneurysm, measuring 4 mm and 2 mm respectively": k sizes and k aneurysms in
  // the sentence are paired in the order written (MS-LINK-RESPECTIVELY, ALA2-03). Only when the counts match exactly.
  function respectively(sen, sizes, ments) {
    if (!/\brespectively\b/i.test(sen.text)) return;
    const use = sizes.filter((x) => x.status !== 'excluded' && x.section !== 'technique');
    const sites = ments.filter((x) => x.countable && x.lesionId && !x.countHeading).sort((a, b) => a.span.start - b.span.start).filter((x, i, a) => a.findIndex((y) => y.lesionId === x.lesionId) === i);
    if (use.length < 2 || use.length !== sites.length) { for (const m of use) if (!m.flags.includes('respectively_not_paired')) m.flags.push('respectively_not_paired'); return; }
    use.sort((a, b) => a.span.start - b.span.start).forEach((m, i) => {
      const x = sites[i]; m.mentionId = x.mentionId; m.lesionId = x.lesionId; m.linkRule = 'MS-LINK-RESPECTIVELY'; m.linkReason = '"respectively": sizes and aneurysms are paired in the order written';
      m.flags = m.flags.filter((f) => !/^two_aneurysms|which_aneurysm_unclear|no_aneurysm_in_sentence/.test(f)); m.flags.push('respectively');
      if (m.status === 'unlinked') m.status = 'kept';
      if (['negated', 'family', 'hypothetical', 'indication'].includes(x.status)) m.status = 'context';
    });
  }
  // the words of sentence i (the sentence before an "It measures"): a bare list line ("Left PCOM aneurysm.") has no verb, and "it" after a list is not linked
  let curSplit = null; const textOfSentence = (text, mentions, i) => { const q = curSplit && curSplit.sentences.find((x) => x.idx === i); return q ? q.text : ''; };
  const round = (v) => (v == null ? null : Math.round(v * 1000) / 1000);

  function dimension(text, cl, meas) {
    const before = text.slice(Math.max(cl.start, meas.span.start - 40), meas.span.start); const after = text.slice(meas.span.end, Math.min(cl.end, meas.span.end + 40));
    // 3D or 2D with an explicit order "(height x width x depth)"
    const order = after.match(/^\s*\(?\s*((?:height|width|depth|length|neck|dome|AP|TV|transverse|craniocaudal|CC)(?:\s*(?:x|×|by|,)\s*(?:height|width|depth|length|neck|dome|AP|TV|transverse|craniocaudal|CC)){1,2})\s*\)?/i);
    if (order && meas.n > 1) {
      const names = order[1].split(/\s*(?:x|×|by|,)\s*/i).map((w) => ({ ap: 'depth', tv: 'width', transverse: 'width', craniocaudal: 'length', cc: 'length' }[w.toLowerCase()] || w.toLowerCase()));
      if (names.length === meas.n) { meas.dimType = 'labelled'; meas.dims = names; meas.dimRule = 'MS-DIM-ORDER'; return; }
    }
    // a label right before ("neck of 3 mm", "neck measuring 3 mm", "maximal diameter 7 mm") or right after ("3 mm neck")
    const nearBefore = before.split(/[,;(]|\band\b|\bwith\b/i).pop(); const nearAfter = after.split(/[,;)]|\band\b|\bwith\b/i)[0];
    const lab = (s) => { for (const [k, re] of DIM) if (re.test(s)) return k; return null; };
    const a = lab(nearAfter.slice(0, 22)); const b = lab(nearBefore.slice(-34));
    const k = a || b;
    if (k) { meas.dimType = k; meas.dimRule = 'MS-DIM-' + k.toUpperCase() + (a ? '-AFTER' : '-BEFORE'); }
    else if (meas.n > 1) { meas.dimType = meas.n === 3 ? '3D unlabelled' : '2D unlabelled'; meas.dimRule = 'MS-DIM-MULTI'; }
    if (/\baspect\s+ratio|ratio\b/i.test(nearBefore + nearAfter)) { meas.flags.push('ratio_nearby'); }
  }

  function timing(text, cl, meas) {
    // Phase 7 A3: a size written in the COMPARISON section describes the earlier exam, never this one
    if (meas.section === 'comparison') { meas.time = 'prior'; meas.timeRule = 'MS-TIME-COMPARISON-SECTION'; return; }
    const before = text.slice(cl.start, meas.span.start); const after = text.slice(meas.span.end, Math.min(cl.end, meas.span.end + 30));
    // "from 4 mm to 6 mm": first is prior, second is current
    const fromTo = before.match(/\bfrom\s*$/i);
    if (fromTo) { meas.time = 'prior'; meas.timeRule = 'MS-TIME-FROM'; return; }
    if (/\bto\s*$/i.test(before) && /\bfrom\s+(?:(?:an?|the|its)\s+)?(?:(?:previous|prior|earlier|baseline|initial|original|last)\s+)?(?:(?:measurement|size|diameter)\s+of\s+)?(?:approximately\s+|about\s+)?[\d.]+\s*(?:mm|cm)?\s+to\s*$/i.test(before)) /* fix2 audit A N-4: "from previous 4 mm to 6 mm" */ { meas.time = 'current'; meas.timeRule = 'MS-TIME-TO'; return; }
    if (PRIOR_AFTER.test(after)) { meas.time = 'prior'; meas.timeRule = 'MS-TIME-PRIOR-AFTER'; return; }
    // "measured 4 mm on the 2019 study and now measures 5 mm": a dated size is prior when a current size follows (ALA2-07)
    if (DATED_AFTER.test(after) && CURRENT_BEFORE.test(text.slice(meas.span.end, cl.end))) { meas.time = 'prior'; meas.timeRule = 'MS-TIME-DATED'; return; }
    // nearest cue before the number wins
    const tail = before.slice(-70); let pi = -1, ci = -1, m;
    // "previously coiled", "prior clipping" speak of the treatment, not of an earlier size
    const pr = new RegExp(PRIOR_BEFORE.source, 'gi'); while ((m = pr.exec(tail))) { if (/^(?:previously|prior|earlier)\s+(?:coiled|clipped|treated|embolized|embolised|stented|repaired|coiling|clipping|treatment|embolization|surgery|craniotomy|intervention)\b/i.test(tail.slice(m.index))) continue; if (/^from\b/i.test(tail.slice(m.index)) && !/^from\s+(?:approximately\s+|about\s+|~\s*)?[\d.]/i.test(tail.slice(m.index)) && !/^from\s+(?:an?\s+|the\s+|its\s+)?(?:previous|prior|earlier|baseline|initial|original|last)\b/i.test(tail.slice(m.index)) && !/\b(?:up|down|increased|decreased|grown|grew|enlarged|changed|reduced|enlarging|increasing)\s*$/i.test(tail.slice(0, m.index))) continue; /* "located 2 mm from the M1 origin, measures 5 mm" (FA-14) */ pi = m.index; }
    const cr = new RegExp(CURRENT_BEFORE.source, 'gi'); while ((m = cr.exec(tail))) ci = m.index;
    if (pi > ci && pi >= 0) {
      const w = tail.slice(pi).match(/^\w+/)[0].toLowerCase();
      // "which was 4 mm" alone is not a prior size; "now 5 mm, was 4 mm" is (ALA2-07)
      if (w === 'was' && !/\b(?:previously|prior|earlier)\b/i.test(tail) && !CURRENT_BEFORE.test(text.slice(cl.start, cl.end))) return;
      meas.time = 'prior'; meas.timeRule = 'MS-TIME-PRIOR-BEFORE';
    } else if (ci >= 0) { meas.time = 'current'; meas.timeRule = 'MS-TIME-CURRENT'; }
  }

  function exclusion(text, cl, meas, ments) {
    if (meas.section === 'technique') { meas.status = 'excluded'; meas.excludeRule = 'MS-EX-SECTION'; meas.excludeWords = 'technique section'; return; }
    // fixes audit FA-14: a change amount ("less than 1 mm interval change", "an increase of more than 1 mm", "over 1 mm larger
    // than prior") or a distance ("located less than 2 mm from the M1 origin") is not a size of the aneurysm
    { const bef = text.slice(Math.max(cl.start, meas.span.start - 40), meas.span.start), aft = text.slice(meas.span.end, Math.min(cl.end, meas.span.end + 40));
      const Q = '(?:approximately\\s+|about\\s+|nearly\\s+|almost\\s+|less\\s+than\\s+|more\\s+than\\s+|greater\\s+than\\s+|over\\s+|under\\s+|up\\s+to\\s+|within\\s+|<\\s*|>\\s*)*$';
      const change = new RegExp('\\b(?:(?:increase|decrease|change|growth|enlargement|reduction|difference)\\s+(?:in\\s+size\\s+)?(?:of|by)|(?:grown|grew|increased|decreased|enlarged|shrunk|changed|expanded)\\s+(?:in\\s+size\\s+)?by)\\s+' + Q, 'i').test(bef)
        || /^\s*(?:of\s+)?(?:interval\s+)?(?:change|increase|decrease|growth|enlargement|difference)\b|^\s*(?:larger|smaller|bigger|greater)\s+than\b/i.test(aft);
      const distance = new RegExp('\\b(?:located|situated|lies|lying|positioned|arising)\\s+' + Q, 'i').test(bef) && /^\s*(?:away\s+)?(?:from|of|distal\s+to|proximal\s+to)\b/i.test(aft);
      if (change || distance) { meas.status = 'excluded'; meas.excludeRule = change ? 'MS-EX-CHANGE' : 'MS-EX-DISTANCE'; meas.excludeWords = (change ? 'a change amount' : 'a distance'); return; } }
    const w0 = Math.max(cl.start, meas.span.start - 60); const win = text.slice(w0, Math.min(cl.end, meas.span.end + 60));
    // brain aneurysm mentions only: an aortic aneurysm word does not protect its own size (ALA2-10)
    const inClause = ments.filter((x) => x.span.start >= cl.start && x.span.end <= cl.end && !x.nonCerebral);
    // words inside a mention's own words ("right cervical ICA", "basilar artery") are its location, not another finding (ALA2-05)
    const own = inClause.flatMap((x) => [x.span].concat(x.location ? [{ start: x.location.start, end: x.location.end }] : []));
    // brackets that do not hold the size ("4 mm (series 5, image 30)") speak of something else (ALA2-16)
    const parens = []; { const re = /\([^()]*\)/g; let p; const seg = text.slice(cl.start, cl.end); while ((p = re.exec(seg))) parens.push({ start: cl.start + p.index, end: cl.start + p.index + p[0].length }); }
    const inParenNotSize = (pos) => parens.some((p) => pos >= p.start && pos < p.end && !(meas.span.start >= p.start && meas.span.end <= p.end));
    const dist = (a, b) => (b <= meas.span.start ? meas.span.start - b : a >= meas.span.end ? a - meas.span.end : 0);
    // distance to the aneurysm phrase (its location words included), as in linking (ALA2-02)
    const dAn = inClause.length ? Math.min(...inClause.map((x) => { const p = x.location && x.linkRule !== 'EN-LOC-ALTERNATIVE' ? { start: Math.min(x.span.start, x.location.start), end: Math.max(x.span.end, x.location.end) } : x.span; return dist(p.start, p.end); })) : Infinity;
    let dPart = Infinity; { const re = new RegExp(PART.source, 'gi'); let p; const seg = text.slice(cl.start, cl.end); while ((p = re.exec(seg))) dPart = Math.min(dPart, dist(cl.start + p.index, cl.start + p.index + p[0].length)); }
    for (const [id, re0] of EXCLUDE) {
      const re = new RegExp(re0.source, 'gi'); let m; let best = null;
      while ((m = re.exec(win))) {
        const pos = w0 + m.index; const end = pos + m[0].length;
        if (own.some((o) => pos >= o.start && pos < o.end)) continue;
        if (inParenNotSize(pos)) continue;
        const d = dist(pos, end); if (!best || d < best.d) best = { d, w: m[0] };
      }
      if (!best) continue;
      // a device or technique word is beaten by a word of the aneurysm itself ("1 mm neck remnant persists at the clip") (ALA2-15)
      const dA = id === 'DEVICE' || id === 'TECHNIQUE' ? Math.min(dAn, dPart) : dAn;
      if (best.d < dA) { meas.status = 'excluded'; meas.excludeRule = 'MS-EX-' + id; meas.excludeWords = best.w; return; }
    }
  }

  // Link to the mention it describes. Same clause first (closest, and not across another mention), then same sentence
  // when it has one mention, then "it / the aneurysm" sentences when the report describes exactly one aneurysm.
  function link(text, sen, cl, meas, ments, mentions, lesions) {
    if (meas.status === 'excluded') return;
    const usable = (x) => (x.countable || x.kind === 'infundibulum') && !x.countHeading;
    const inClause = ments.filter((x) => x.span.start >= cl.start && x.span.end <= cl.end && usable(x));
    // distance to the whole phrase (location words and aneurysm word): "a 3 mm left PCOM aneurysm" is next to its own phrase
    // a mention that only borrowed its location from the other reading ("aneurysm versus infundibulum") is measured from its own word (audit case C6)
    const ph = (x) => (x.linkRule === 'EN-LOC-ALTERNATIVE' || !x.location ? { start: x.span.start, end: x.span.end } : { start: Math.min(x.span.start, x.location.start), end: Math.max(x.span.end, x.location.end) });
    const dist = (x) => { const p = ph(x); return p.end <= meas.span.start ? meas.span.start - p.end : p.start >= meas.span.end ? p.start - meas.span.end : 0; };
    // "bilateral MCA aneurysms, right 4 mm and left 3 mm": a side word right next to the size picks one of the two
    const sideNear = (() => {
      const b = text.slice(Math.max(cl.start, meas.span.start - 14), meas.span.start); const a = text.slice(meas.span.end, Math.min(cl.end, meas.span.end + 18));
      const mb = text.slice(Math.max(cl.start, meas.span.start - 24), meas.span.start).match(/\b(right|left|rt|lt)\s*(?::|at|measuring|measures|of)?\s*(?:approximately\s+|about\s+)?$/i); const ma = a.match(/^\s*(?:\(\s*(right|left)\s*\)|(?:on\s+the\s+|,\s*)(right|left)\b)/i);
      const w = (mb && mb[1]) || (ma && (ma[1] || ma[2])); return w ? (/^r/i.test(w) ? 'R' : 'L') : '';
    })();
    let pick = null, why = '', rule = '';
    if (inClause.length) {
      const sorted = inClause.slice().sort((a, b) => dist(a) - dist(b));
      const twins = sorted.length > 1 && sorted[0].span.start === sorted[1].span.start ? sorted.filter((x) => x.span.start === sorted[0].span.start) : null;
      if (twins && sideNear && twins.filter((x) => x.location && x.location.side === sideNear).length === 1) { pick = twins.find((x) => x.location.side === sideNear); why = `the side word next to the size ("${sideNear === 'R' ? 'right' : 'left'}") picks one of the aneurysms named together`; rule = 'MS-LINK-SIDE-WORD'; }
      else if (twins && twins.every((x) => x.location && x.linkRule !== 'EN-LOC-ALTERNATIVE') && !twins[0].splitFromBilateral) {
        // "Aneurysms of the right MCA (4 mm) and left ICA (2 mm)", "Two aneurysms: right MCA 3 mm and left ICA 5 mm":
        // one plural word with a list of sites; the size belongs to the site written just before it (ALA2-04, ALA2-13)
        const prevSite = twins.filter((x) => x.location.end <= meas.span.start).sort((a, b) => b.location.end - a.location.end)[0];
        const gapOk = prevSite && meas.span.start - prevSite.location.end <= 14 && /^\s*(?:\(\s*)?(?:measuring\s+|,\s*)?$/i.test(text.slice(prevSite.location.end, meas.span.start));
        if (gapOk) { pick = prevSite; why = 'the size is written right after this site in a list of sites'; rule = 'MS-LINK-LIST'; }
        else meas.flags.push('two_aneurysms_one_phrase');
      }
      else if (twins) { meas.flags.push('two_aneurysms_one_phrase'); }
      else if (sorted.length > 1 && dist(sorted[0]) === dist(sorted[1])) { meas.flags.push('two_aneurysms_equally_close'); }
      else {
        // "an M1 segment aneurysm measuring 2 mm and a bifurcation aneurysm ...": a size written right after "measuring" belongs
        // to the aneurysm phrase just before it, even when the next aneurysm's words start closer (Phase 7 A8)
        const before = sorted.filter((x) => ph(x).end <= meas.span.start).sort((a, b) => ph(b).end - ph(a).end)[0];
        const glued = before && /^\s*,?\s*(?:which\s+|that\s+)?(?:measuring|measures|measured)\s+(?:approximately\s+|about\s+|up\s+to\s+|roughly\s+)?$/i.test(text.slice(ph(before).end, meas.span.start));
        if (glued && before !== sorted[0]) { pick = before; why = 'the size follows "measuring" right after this aneurysm'; rule = 'MS-LINK-MEASURING'; }
        else { pick = sorted[0]; why = 'nearest aneurysm word in the same clause'; rule = 'MS-LINK-CLAUSE'; }
      }
      // a mention split from "bilateral MCA aneurysms" shares its words with its twin: the size cannot be given to one side
      if (pick && (rule === 'MS-LINK-SIDE-WORD' || rule === 'MS-LINK-LIST')) { /* chosen by side word or list order */ }
      else if (pick && pick.splitFromBilateral) { meas.flags.push('two_aneurysms_one_phrase'); pick = null; why = ''; }
      else if (pick && sorted.filter((x) => x.span.start === pick.span.start).length > 1) { meas.flags.push('two_aneurysms_one_phrase'); pick = null; why = ''; }
    } else {
      const inSen = ments.filter(usable);
      const one = inSen.filter((x, i, a) => a.findIndex((y) => y.span.start === x.span.start) === i);
      if (one.length === 1 && inSen.length === 1) { pick = inSen[0]; why = 'the only aneurysm word in the same sentence'; rule = 'MS-LINK-SENTENCE'; }
      else if (!inSen.length) {
        const counted = lesions.filter((L) => L.kind === 'aneurysm' && ['present', 'uncertain', 'not-seen-now', 'post-treatment'].includes(L.status));
        const refers = /\b(?:it|this|the\s+(?:aneurysm|sac|dome|neck|lesion|outpouching)|which|measur(?:es|ing)|diameter|neck|dome|height|width|size)\b/i.test(sen.text);
        const prevM = mentions.filter((x) => x.sentenceIdx === sen.idx - 1 && usable(x) && x.lesionId);
        const prevOne = prevM.filter((x, i, a) => a.findIndex((y) => y.lesionId === x.lesionId) === i);
        const sideM = sen.text.match(/^\s*(?:the\s+)?(right|left)(?:-sided|\s+one|\s+side)?\s+(?:measures|measuring|is|was|at|aneurysm\s+measures)\b/i);
        const sideL = sideM ? counted.filter((L) => L.location && L.location.side === (/^r/i.test(sideM[1]) ? 'R' : 'L')) : [];
        if (counted.length === 1 && refers) { pick = counted[0].mentions[0]; why = 'the report describes one aneurysm, and this sentence refers to it'; rule = 'MS-LINK-ONLY-ONE'; }
        // "The right MCA aneurysm is unchanged. It measures 3 mm.": "it" is the one aneurysm of the sentence before (audit case L3)
        else if (/^\s*(?:it|this|this\s+aneurysm|the\s+aneurysm)\s+(?:now\s+|currently\s+)?(?:measures|measured|is|has)\b/i.test(sen.text) && prevOne.length === 1 && /\b(?:is|are|was|were|remains?|measures|measured|appears?|has|have|demonstrates?|shows?|noted|seen|identified|unchanged|stable)\b/i.test(mentions.find((x) => x.sentenceIdx === sen.idx - 1) ? textOfSentence(text, mentions, sen.idx - 1) : '')) { pick = prevOne[0]; why = '"it" in this sentence refers to the only aneurysm of the sentence before'; rule = 'MS-LINK-PREV-SENTENCE'; }
        // "Bilateral ICA aneurysms. The right measures 5 mm.": exactly one aneurysm on that side (audit case B3)
        else if (sideL.length === 1) { pick = sideL[0].mentions.find((x) => x.location && x.location.side === sideL[0].location.side) || sideL[0].mentions[0]; why = `"the ${sideM[1].toLowerCase()}" names the only aneurysm on that side`; rule = 'MS-LINK-SIDE-ONLY'; }
        else if (counted.length > 1) meas.flags.push('which_aneurysm_unclear');
        else meas.flags.push('no_aneurysm_in_sentence');
      } else meas.flags.push('which_aneurysm_unclear');
    }
    if (!pick) { meas.status = 'unlinked'; meas.linkReason = meas.flags.includes('no_aneurysm_in_sentence') ? 'no aneurysm word in this sentence, and the report does not describe exactly one aneurysm' : 'more than one aneurysm could be meant'; meas.linkRule = 'MS-LINK-NONE'; return; }
    meas.mentionId = pick.mentionId; meas.lesionId = pick.lesionId || null; meas.linkReason = why; meas.linkRule = rule;
    // a size inside a negated, family, hypothetical or history context is kept for review but not used as a size
    if (['negated', 'family', 'hypothetical', 'indication'].includes(pick.status)) { meas.status = 'context'; meas.flags.push('mention_' + pick.status); }
    // fixes audit FA-2: "History of right MCA aneurysm, which now measures 5 mm": a size with its own current-time word stays current
    // also "measuring 5 mm today", "which measures 5 mm on this exam", "current size 5 mm"
    // fix2 audit A N-2: "Seen today with history of a 3 mm X aneurysm": the time reader took "today" as this exam's time, but the
    // history words come after it, right before the size; the size is kept as a history size, marked time_unclear (to review)
    if (pick.status === 'historical' && meas.timeRule === 'MS-TIME-CURRENT') {
      const lim0 = sen || cl; const tB = text.slice(Math.max(lim0.start, meas.span.start - 60), meas.span.start); const tA = text.slice(meas.span.end, Math.min(lim0.end, meas.span.end + 40));
      const td = tB.match(/\b(?:on\s+)?today(?:'s)?\b/i);
      if (td && !/\bcurrent(?:ly)?\b|\bnow\b|\bat\s+present\b/i.test(tB.slice(td.index + td[0].length)) && !/^\W*(?:\w+\W+){0,2}?(?:today|currently|now|at\s+present)\b/i.test(tA)
        && /\b(?:history|h\/o|hx|known|status\s+post|s\/p|previously|prior|remote)\b/i.test(tB.slice(td.index + td[0].length))) { meas.time = 'historical'; meas.timeRule = 'MS-TIME-HIST'; meas.flags.push('time_unclear'); }
    }
    if (pick.status === 'historical' && meas.timeRule !== 'MS-TIME-CURRENT' && meas.time !== 'prior') {
      const lim = sen || cl; const tailB = text.slice(Math.max(lim.start, meas.span.start - 40), meas.span.start); const tailA = text.slice(meas.span.end, Math.min(lim.end, meas.span.end + 40));
      // fixes audit FA-12: "Status post coiling of the X aneurysm, which shows a 2 mm neck remnant": a remnant or residual size is this exam's
      const remnant = /^\s*(?:\w+\s+){0,2}?(?:remnant|residual|residuum|recurrence|regrowth|filling)\b/i.test(tailA) || /\b(?:residual|remnant|recurrence|recanali[sz]ation)\s+(?:\w+\s+){0,3}?(?:measur\w*|of|is|was)?\s*(?:approximately\s+|about\s+)?$/i.test(tailB);
      // fix2 audit A N-2: "History of a 3 mm aneurysm, here today for follow-up": a "today" after a comma, the aneurysm word or
      // "here"/"for" speaks of the visit, not of the size
      const mA = tailA.match(/^\W*(?:\w+\W+){0,2}?(?:today|currently|at\s+present|on\s+(?:this|the\s+(?:current|present)|today's)\s+(?:exam\w*|study|scan|CTA|MRA|imaging))\b/i);
      const nowA = !!mA && !/,|\baneurysm|\bhere\b|\bfor\b|\bseen\b/i.test(mA[0].replace(/(?:today|currently|at\s+present|on\s+\S+(?:\s+\S+)?\s+\S+)$/i, ''));
      const nowHere = remnant || /\bcurrent(?:ly)?\s+(?:size|measur\w*|diameter)\b|\b(?:on\s+)?today(?:'s)?\b/i.test(tailB) || nowA;
      // "Given the history of X aneurysm, the 5 mm X aneurysm is again seen": the size sits on a later, non-history mention of the same aneurysm
      const own = (ments || []).find((x) => x !== pick && x.countable && x.status === 'present' && x.sentenceIdx === meas.sentenceIdx && (() => { const g = (x.location && x.location.start < x.span.start ? x.location.start : x.span.start) - meas.span.end; return g >= 0 && /^\s*(?:(?:right|left|bilateral|the)\s+)*$/i.test(text.slice(meas.span.end, meas.span.end + g)); })());
      // fix2 audit A N-2: "Seen today with history of a 3 mm X aneurysm": the "today" word comes before the history words, so the
      // size stays a history size; it is marked time_unclear and goes to review. "recurrence of a 7 mm aneurysm" may give the
      // first size or the recurrence: shown as this exam's size, marked time_unclear, never compared
      const tdy = tailB.match(/\b(?:on\s+)?today(?:'s)?\b/i);
      const histAfterToday = !!tdy && !/^\W*(?:\w+\W+){0,2}?(?:today|currently|at\s+present|on\s+(?:this|the\s+(?:current|present)|today's)\s+(?:exam\w*|study|scan|CTA|MRA|imaging))\b/i.test(tailA) && !/\bcurrent(?:ly)?\s+(?:size|measur\w*|diameter)\b/i.test(tailB) && /\b(?:history|h\/o|hx|known|status\s+post|s\/p|previously|prior|remote|recurrence)\b/i.test(tailB.slice(tdy.index + tdy[0].length));
      const remnantOf = !/^\s*(?:\w+\s+){0,2}?(?:remnant|residual|residuum|recurrence|regrowth|filling)\b/i.test(tailA) && /\b(?:residual|remnant|recurrence|recanali[sz]ation)\s+of\s+(?:an?\s+|the\s+)?(?:approximately\s+|about\s+)?$/i.test(tailB);
      if (own) { meas.mentionId = own.mentionId; meas.lesionId = own.lesionId || meas.lesionId; meas.linkReason = why + '; the size is written on the later description of the same aneurysm'; }
      else if (nowHere && histAfterToday) { meas.time = 'historical'; meas.timeRule = 'MS-TIME-HIST'; if (!meas.flags.includes('time_unclear')) meas.flags.push('time_unclear'); }
      else if (nowHere) { meas.time = 'current'; meas.timeRule = 'MS-TIME-CURRENT'; if (remnantOf) meas.flags.push('time_unclear'); } else { meas.time = 'historical'; meas.timeRule = 'MS-TIME-HIST'; }
    }
    // a size of an aneurysm that is not seen now can only be an earlier size (ALA2-20)
    if (pick.status === 'not-seen-now' && meas.time === 'current') { meas.time = 'prior'; meas.timeRule = 'MS-TIME-NOTSEEN'; }
    if (pick.kind === 'infundibulum') meas.flags.push('infundibulum_size');
    if ((pick.flags || []).includes('alternative_reading')) meas.flags.push('alternative_reading');
    if (pick.status === 'uncertain') meas.flags.push('mention_uncertain');
  }

  const DIM_LABEL = { max: 'maximum diameter', height: 'height', width: 'width', length: 'length', depth: 'depth', neck: 'neck', dome: 'dome', unspecified: 'dimension not stated', '2D unlabelled': 'two dimensions, not labelled', '3D unlabelled': 'three dimensions, not labelled', labelled: 'labelled dimensions' };
  const api = { VERSION, find, DIM_LABEL };
  ALA.measure = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
